import * as THREE from 'three';
import { LimbBender } from '../character/models/bending/LimbBender';
import { foldLimb, HIP, LIMB, limbTip, solveLimb } from '../character/emotes/EmotePose';
import type { SeatPose, VehicleDefinition, VehicleSeatPlace } from '../../../server/shared/vehicleContract';
import { riderPoints, riderWheel, type RiderPoints } from './riderFit';
import { handHeld, holdLimb, lifeLimb, lifeSetup, livesOn, openHand, RideSense, RiderLife, type LifeLimb, type LifeSetup } from './riderLife';

export type RiderContext = { vehicle: THREE.Object3D; definition: VehicleDefinition; seat: VehicleSeatPlace; frame?: THREE.Matrix4 | null };

const UP = new THREE.Vector3(0, 1, 0), POLY_HIP = new THREE.Vector3(0, 0.7, 0);
type Layer = { baseQ: THREE.Quaternion; baseP: THREE.Vector3; wroteQ: THREE.Quaternion; wroteP: THREE.Vector3 };

/** Procedural riding pose layered on the existing avatars; snapshots restore every edited joint. */
export class RiderPose {
  private rest = new Map<THREE.Object3D, { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3; visible: boolean }>();
  private bent = new Set<THREE.Mesh>();
  private glbBindPose = new Map<THREE.Object3D, THREE.Quaternion>();
  private time = 0;
  private punchTime = 0;
  private fittedSeat?: VehicleSeatPlace;
  private fittedDefinition?: VehicleDefinition;
  private points?: RiderPoints;
  private fittedGlb?: THREE.Object3D | null;
  private wheelCenter?: readonly number[];
  private scaled = false; private veiled = false;
  private target = new THREE.Vector3();
  private grip = new THREE.Vector3();
  private readonly wheelAxis = new THREE.Vector3(0, 0.45, 1).normalize();
  private setup: LifeSetup | null = null;
  private living = new RiderLife();
  private sense = new RideSense();
  private limbs = { handL: lifeLimb(true), handR: lifeLimb(true), footL: lifeLimb(false), footR: lifeLimb(false) };
  private holds = [this.limbs.handL, this.limbs.handR, this.limbs.footL, this.limbs.footR];
  private airL = false;
  private airR = false;
  private layers = new Map<THREE.Object3D, Layer>();
  private bones: { model?: THREE.Object3D; spine?: THREE.Object3D; head?: THREE.Object3D } = {};
  private inverse = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private tip = new THREE.Vector3();
  private swing = new THREE.Euler();

  private remember(node: THREE.Object3D | null | undefined) {
    if (node && !this.rest.has(node)) {
      this.rest.set(node, {
        position: node.position.clone(),
        quaternion: node.quaternion.clone(),
        scale: node.scale.clone(),
        visible: node.visible
      });
    }
  }

  private setRotation(node: THREE.Object3D | null | undefined, x: number, y = 0, z = 0) {
    if (!node) return;
    this.remember(node);
    node.quaternion.setFromEuler(new THREE.Euler(x, y, z));
  }

  private rotateBone(node: THREE.Object3D | null | undefined, x: number, y = 0, z = 0) {
    if (!node) return;
    if (!this.glbBindPose.has(node)) {
      this.glbBindPose.set(node, node.quaternion.clone());
    }
    node.quaternion.copy(this.glbBindPose.get(node)!).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)));
  }

  private bend(group: THREE.Group | null | undefined, angle: number, signed = false) {
    group?.children.slice(0, 2).forEach(child => {
      // Only deform the limb and its outer skin layer, never an equipped item's mesh.
      if (child instanceof THREE.Mesh) {
        if (signed) foldLimb(child, angle);
        else LimbBender.bend(child, 'joint', angle);
        this.bent.add(child);
      }
    });
  }

  /** Run the same item/aim animation locally and remotely before layering seated legs. */
  updatePassengerAnimations(avatar: any, dt: number, pitch: number, aimYaw: number) {
    avatar.glbModel?.update?.(dt, false);
    avatar.polygonModel?.update?.(dt, false);
    const skin = avatar.polygonModelSkin;
    if (!skin) return;
    skin.setHeadRotation?.(pitch, aimYaw);
    // Punching is owned by this pose; a previous standing attack must not override weapon aim.
    skin.attackWeight = 0;
    skin.update?.(dt, false, false, false, true, 0, false, false, false);
  }

  apply(
    avatar: any,
    dt: number,
    speed: number,
    steer: number,
    leanDegrees: number,
    passenger = false,
    bikeYaw = avatar.currentRotation || 0,
    aimDiff = 0,
    isAttacking = false,
    pose: SeatPose = 'ride',
    context?: RiderContext
  ) {
    if (this.layers.size) this.unlayer();
    const scale = context?.seat.body?.scale;
    if (scale !== undefined || this.scaled) {
      for (const model of [avatar.glbModel?.model, avatar.polygonModel?.model, avatar.polygonModelSkin?.model]) {
        if (!model) continue;
        if (scale !== undefined) { this.remember(model); model.scale.copy(this.rest.get(model)!.scale).multiplyScalar(scale); }
        else if (this.rest.has(model)) model.scale.copy(this.rest.get(model)!.scale);
      }
      this.scaled = scale !== undefined;
    }
    // Someone inside an opaque body is there for everything but the eyes.
    const hidden = context?.seat.hidden === true;
    if (hidden || this.veiled) {
      for (const model of [avatar.glbModel?.model, avatar.polygonModel?.model, avatar.polygonModelSkin?.model]) {
        if (!model) continue;
        if (hidden) { this.remember(model); model.visible = false; }
        else if (this.rest.has(model)) model.visible = this.rest.get(model)!.visible;
      }
      this.veiled = hidden;
    }
    if (passenger) {
      this.applyPassenger(avatar, dt, bikeYaw, aimDiff, isAttacking);
      if (pose === 'sit' || pose === 'recline') this.sitLegs(avatar);
      this.applyFit(avatar, pose, steer, context, dt, speed, true);
      return;
    }
    this.time += dt;
    this.punchTime = 0;
    const skin = avatar.polygonModelSkin;
    if (skin?.model) {
      this.setRotation(skin.pivotGroup, 0);
      if (skin.pivotGroup) skin.pivotGroup.position.set(0, 0.9, 0);
      this.setRotation(skin.upperBodyGroup, pose === 'sit' ? 0 : THREE.MathUtils.degToRad(leanDegrees));
      if (skin.upperBodyGroup) {
        const hip = new THREE.Vector3(0, 0.625, 0);
        skin.upperBodyGroup.position.copy(hip).sub(hip.clone().applyQuaternion(skin.upperBodyGroup.quaternion));
      }

      // Conductor: Manos firmemente en el manubrio de la moto
      this.setRotation(skin.leftArmGroup, -1.0, -0.08 - steer * 0.12, -0.08);
      this.setRotation(skin.rightArmGroup, -1.0, 0.08 - steer * 0.12, 0.08);
      this.setRotation(skin.leftLegGroup, -1.15, -0.12, -0.22);
      this.setRotation(skin.rightLegGroup, -1.15, 0.12, 0.22);
      if (skin.leftLegGroup) skin.leftLegGroup.position.x = -0.31;
      if (skin.rightLegGroup) skin.rightLegGroup.position.x = 0.31;
      // Chair elbows need a signed fold; preserve the historical ride deformation.
      this.bend(skin.leftArmGroup, -0.5, pose === 'sit');
      this.bend(skin.rightArmGroup, -0.5, pose === 'sit');
      this.bend(skin.leftLegGroup, 1.35);
      this.bend(skin.rightLegGroup, 1.35);

      // Al conducir, cualquier objeto en mano se oculta para que ambas manos estén en el manubrio
      if (skin.heldItemMesh) {
        this.remember(skin.heldItemMesh);
        skin.heldItemMesh.visible = false;
      }
      skin.model.position.addScaledVector(avatar.getGravityUpVector?.() ?? new THREE.Vector3(0, 1, 0), Math.sin(this.time * 18) * Math.min(Math.abs(speed) / 22, 1) * 0.008);
    }

    const polygon = avatar.polygonModel;
    if (polygon) {
      this.setRotation(polygon.polyLeftArm, -1.15, -steer * 0.1, -0.08);
      this.setRotation(polygon.polyRightArm, -1.15, -steer * 0.1, 0.08);
      this.setRotation(polygon.polyLeftLeg, -1.15, 0, -0.2);
      this.setRotation(polygon.polyRightLeg, -1.15, 0, 0.2);
    }

    // The Soldier GLB uses named humanoid bones. Apply from cached rest transforms, never cumulatively.
    avatar.glbModel?.model?.traverse((node: any) => {
      if (!node.isBone) return;
      const name = node.name.toLowerCase();
      if (name.endsWith('leftupleg') || name.endsWith('rightupleg')) this.rotateBone(node, -1.1);
      else if (name.endsWith('leftleg') || name.endsWith('rightleg')) this.rotateBone(node, 1.25);
      else if (name.endsWith('leftforearm') || name.endsWith('rightforearm')) this.rotateBone(node, -0.55);
      else if (name.endsWith('leftarm')) this.rotateBone(node, -0.9, 0, -0.65);
      else if (name.endsWith('rightarm')) this.rotateBone(node, -0.9, 0, 0.65);
    });
    if (pose === 'sit' || pose === 'recline') this.sitLegs(avatar);
    this.applyFit(avatar, pose, steer, context, dt, speed, false);
  }

  /** A point of the vehicle where it is now, in the world. */
  private locate(point: readonly number[], turn: boolean, steer: number, context: RiderContext) {
    this.target.fromArray(point);
    const center = context.seat.body?.grip ?? (context.seat.id === 'driver' ? this.wheelCenter : undefined);
    if (turn && center) {
      this.grip.fromArray(center);
      this.target.sub(this.grip).applyAxisAngle(this.wheelAxis, steer * 2.6).add(this.grip);
    }
    if (context.frame) this.target.applyMatrix4(context.frame);
    return context.vehicle.localToWorld(this.target);
  }

  /** Turns a joint over whatever pose it has. Nobody writes some of them every frame: the base is kept to start from it again. */
  private layer(node: THREE.Object3D | null | undefined, turn: THREE.Quaternion, about?: THREE.Vector3, own = false) {
    if (!node) return;
    let l = this.layers.get(node);
    if (!l) this.layers.set(node, l = { baseQ: new THREE.Quaternion(), baseP: new THREE.Vector3(), wroteQ: new THREE.Quaternion(), wroteP: new THREE.Vector3() });
    l.baseQ.copy(node.quaternion); l.baseP.copy(node.position);
    if (own) node.quaternion.multiply(turn); else node.quaternion.premultiply(turn);
    if (about) node.position.copy(l.baseP).sub(about).applyQuaternion(turn).add(about);
    l.wroteQ.copy(node.quaternion); l.wroteP.copy(node.position);
  }

  /** The joints as they were before the last turn, unless somebody posed them since. */
  private unlayer() {
    for (const [node, l] of this.layers) {
      if (node.quaternion.equals(l.wroteQ)) node.quaternion.copy(l.baseQ);
      if (node.position.equals(l.wroteP)) node.position.copy(l.baseP);
    }
  }

  /** Back to the pose without reactions. */
  private still() {
    this.unlayer(); this.layers.clear(); this.living.reset(); this.sense.reset(); this.setup = null;
  }

  /** The head keeps its own share of the turn: what it does is told in the space of the body, before its neck. */
  private turnHead(trunk: THREE.Object3D | null | undefined, head: THREE.Object3D | null | undefined) {
    if (!trunk || !head) return;
    const base = this.layers.get(trunk)?.baseQ ?? trunk.quaternion;
    this.layer(head, this.q.copy(trunk.quaternion).invert().multiply(this.living.head).multiply(base));
  }

  /** What each hand and foot holds, seen from the hips, before anything moves. */
  private hold(skin: any, pose: SeatPose, steer: number, context: RiderContext, passenger: boolean) {
    const { body } = context.seat, points = this.points!, legs = pose === 'sit' || pose === 'recline', upper: THREE.Object3D | null = skin.upperBodyGroup;
    skin.model.updateWorldMatrix(true, false); context.vehicle.updateWorldMatrix(true, false);
    this.inverse.copy(skin.model.matrixWorld).invert();
    const take = (limb: LifeLimb, group: THREE.Object3D | null, point: readonly number[], given: boolean, air: boolean) => {
      limb.on = false;
      if (!group?.parent) return;
      const { arm } = limb, solved = given || (arm ? pose === 'sit' : legs);
      limb.root.copy(group.position);
      if (arm && upper) limb.root.applyQuaternion(upper.quaternion).add(upper.position);
      limb.root.sub(HIP);
      if (solved) { limb.target.copy(this.locate(point, arm, steer, context)).applyMatrix4(this.inverse).sub(HIP); limb.on = !air; }
      else {
        limbTip(arm, arm ? 0 : this.foldOf(pose, passenger), limb.target).applyQuaternion(group.quaternion);
        if (arm && upper) limb.target.applyQuaternion(upper.quaternion);
        limb.target.add(limb.root);
        limb.on = arm ? pose === 'hang' || (pose === 'ride' && !passenger) : pose !== 'hang';
      }
      holdLimb(limb);
    };
    take(this.limbs.handL, skin.rightArmGroup, points.handL, !!body?.handL, this.airL);
    take(this.limbs.handR, skin.leftArmGroup, points.handR, !!body?.handR, this.airR);
    take(this.limbs.footL, skin.rightLegGroup, points.footL, !!body?.footL, false);
    take(this.limbs.footR, skin.leftLegGroup, points.footR, !!body?.footR, false);
  }
  private foldOf(pose: SeatPose, passenger: boolean) { return pose === 'ride' ? passenger ? 1.4 : 1.35 : pose === 'crouch' ? 1.8 : 0; }

  /** Keeps a limb without a place of its own where the posture left it, folding what is needed and nothing else. */
  private pin(skin: any, group: THREE.Group | null, limb: LifeLimb) {
    if (!group?.parent || !limb.on) return;
    group.parent.worldToLocal(skin.model.localToWorld(this.target.copy(limb.target).add(HIP))).sub(group.position);
    const { a, b } = limb.arm ? LIMB.arm : LIMB.leg, d = THREE.MathUtils.clamp(this.target.length(), Math.abs(a - b) + 0.01, a + b);
    const fold = Math.min(2.5, Math.acos(THREE.MathUtils.clamp((d * d - a * a - b * b) / (2 * a * b), -1, 1)));
    limbTip(limb.arm, fold, this.tip).normalize().applyQuaternion(group.quaternion);
    this.remember(group); group.quaternion.premultiply(this.q.setFromUnitVectors(this.tip, this.target.normalize()));
    this.bend(group, limb.arm ? -fold : fold, true);
  }

  /** Hips, trunk and head do what the ride makes them do. Hands and feet are solved after it. */
  private react(avatar: any, pose: SeatPose, passenger: boolean) {
    const skin = avatar.polygonModelSkin, { living } = this;
    if (skin?.model && skin.pivotGroup && skin.upperBodyGroup) {
      this.layer(skin.upperBodyGroup, living.turn, HIP);
      this.turnHead(skin.upperBodyGroup, skin.headGroup);
      skin.pivotGroup.position.add(living.off);
      if (pose === 'hang') {
        this.q.setFromEuler(this.swing.set(living.swingPitch, 0, living.swingRoll));
        if (!this.limbs.footL.on) skin.rightLegGroup?.quaternion.premultiply(this.q);
        if (!this.limbs.footR.on) skin.leftLegGroup?.quaternion.premultiply(this.q);
      } else if (living.arms && !passenger) {
        const body = this.fittedSeat?.body; this.tip.set(0, 0, 1);
        if (!body?.handL) skin.rightArmGroup?.quaternion.premultiply(this.q.setFromAxisAngle(this.tip, 0.45 * living.arms));
        if (!body?.handR) skin.leftArmGroup?.quaternion.premultiply(this.q.setFromAxisAngle(this.tip, -0.45 * living.arms));
      }
    }
    const trunk = avatar.polygonModel?.polyRightArm?.parent;
    if (trunk) { this.layer(trunk, living.turn, POLY_HIP); this.turnHead(trunk, trunk.children[0]); }
    const model = avatar.glbModel?.model;
    if (model !== this.bones.model) {
      this.bones = { model: model ?? undefined };
      model?.traverse((node: any) => { if (!node.isBone) return; const name = node.name.toLowerCase(); if (name.endsWith('spine')) this.bones.spine ??= node; else if (name.endsWith('head')) this.bones.head ??= node; });
    }
    this.layer(this.bones.spine, living.turn, undefined, true);
    this.layer(this.bones.head, this.q2.copy(living.turn).invert().multiply(living.head), undefined, true);
  }

  private applyFit(avatar: any, pose: SeatPose, steer: number, context: RiderContext | undefined, dt: number, speed: number, passenger: boolean) {
    const alive = !!context && !!livesOn(context.seat);
    if (!alive && (this.setup || this.layers.size)) this.still();
    if (!context) return;
    const { seat, definition, vehicle } = context, body = seat.body, skin = avatar.polygonModelSkin;
    if (pose !== 'sit' && !body && pose === 'ride' && !alive) return;
    const glb = definition.look.kind === 'glb' ? (vehicle as THREE.Object3D & { model?: THREE.Object3D | null }).model : undefined;
    if (this.fittedSeat !== seat || this.fittedDefinition !== definition || this.fittedGlb !== glb) {
      this.fittedSeat = seat; this.fittedDefinition = definition;
      this.fittedGlb = glb; this.points = riderPoints(definition, seat, glb ?? undefined);
      this.wheelCenter = riderWheel(definition, glb ?? undefined)?.center;
      this.setup = lifeSetup(definition, seat, glb ?? undefined);
      if (this.setup) { this.airL = !!body?.handL && !handHeld(definition, seat, body.handL); this.airR = !!body?.handR && !handHeld(definition, seat, body.handR); }
    }
    const points = this.points!;
    const polygon = avatar.polygonModel, polyBody = polygon?.polyRightArm?.parent;
    if (body?.lean !== undefined || pose === 'recline') {
      this.setRotation(polyBody, THREE.MathUtils.degToRad(body?.lean ?? -25));
      if (polyBody) {
        const rest = this.rest.get(polyBody)!;
        polyBody.position.copy(rest.position).sub(this.target.set(0, 0.7, 0)).applyQuaternion(polyBody.quaternion).add(this.target.set(0, 0.7, 0));
      }
    }
    if (body?.head !== undefined) this.setRotation(polyBody?.children[0], THREE.MathUtils.degToRad(body.head));
    if (pose === 'stand' || pose === 'hang') {
      this.setRotation(polygon?.polyLeftLeg, 0); this.setRotation(polygon?.polyRightLeg, 0);
      this.setRotation(polygon?.polyLeftArm, pose === 'hang' ? Math.PI : 0); this.setRotation(polygon?.polyRightArm, pose === 'hang' ? Math.PI : 0);
    } else if (pose === 'crouch') {
      this.setRotation(polygon?.polyLeftLeg, -1); this.setRotation(polygon?.polyRightLeg, -1);
    }
    if ((pose !== 'ride' && pose !== 'sit') || body?.lean !== undefined || body?.head !== undefined) avatar.glbModel?.model?.traverse((node: any) => {
      if (!node.isBone) return;
      const name = node.name.toLowerCase();
      if (name.endsWith('spine') && (body?.lean !== undefined || pose === 'recline')) this.rotateBone(node, THREE.MathUtils.degToRad(body?.lean ?? -25));
      if (name.endsWith('head') && body?.head !== undefined) this.rotateBone(node, THREE.MathUtils.degToRad(body.head));
      if ((pose === 'stand' || pose === 'hang') && (name.endsWith('leftupleg') || name.endsWith('rightupleg') || name.endsWith('leftleg') || name.endsWith('rightleg'))) this.rotateBone(node, 0);
      if ((pose === 'stand' || pose === 'hang') && (name.endsWith('leftarm') || name.endsWith('rightarm'))) this.rotateBone(node, pose === 'hang' ? Math.PI : 0);
      if (pose === 'crouch' && (name.endsWith('leftupleg') || name.endsWith('rightupleg'))) this.rotateBone(node, -1);
      if (pose === 'crouch' && (name.endsWith('leftleg') || name.endsWith('rightleg'))) this.rotateBone(node, 1.8);
    });
    if (this.setup) this.living.update(this.setup, this.sense.read(vehicle, seat, context.frame, speed, steer, avatar.getGravityUpVector?.() ?? UP, dt), dt);
    if (skin?.model) {
      if (body?.lean !== undefined || pose !== 'ride') {
        this.setRotation(skin.upperBodyGroup, THREE.MathUtils.degToRad(body?.lean ?? (pose === 'recline' ? -25 : 0)));
        if (skin.upperBodyGroup) skin.upperBodyGroup.position.set(0, 0.625, 0).sub(this.target.set(0, 0.625, 0).applyQuaternion(skin.upperBodyGroup.quaternion));
      }
      if (body?.head !== undefined) this.setRotation(skin.headGroup, THREE.MathUtils.degToRad(body.head));
      if (pose === 'stand' || pose === 'hang') {
        this.setRotation(skin.leftLegGroup, 0); this.setRotation(skin.rightLegGroup, 0);
        if (skin.leftLegGroup) skin.leftLegGroup.position.x = -0.1125;
        if (skin.rightLegGroup) skin.rightLegGroup.position.x = 0.1125;
        this.bend(skin.leftLegGroup, 0); this.bend(skin.rightLegGroup, 0);
        this.setRotation(skin.leftArmGroup, pose === 'hang' ? Math.PI : 0); this.setRotation(skin.rightArmGroup, pose === 'hang' ? Math.PI : 0);
        this.bend(skin.leftArmGroup, 0); this.bend(skin.rightArmGroup, 0);
      }
      if (pose === 'crouch') { this.setRotation(skin.leftLegGroup, -1); this.setRotation(skin.rightLegGroup, -1); if (skin.leftLegGroup) skin.leftLegGroup.position.x = -0.1125; if (skin.rightLegGroup) skin.rightLegGroup.position.x = 0.1125; this.bend(skin.leftLegGroup, 1.8); this.bend(skin.rightLegGroup, 1.8); }
      if (this.setup) { this.hold(skin, pose, steer, context, passenger); this.living.place(this.holds); this.react(avatar, pose, passenger); }
      skin.model.updateWorldMatrix(true, true);
      vehicle.updateWorldMatrix(true, false);
      const solve = (group: THREE.Group | null, point: readonly number[], arm: boolean, turn: boolean, air?: LifeLimb) => {
        if (!group?.parent) return;
        // A hand that holds nothing goes with the body instead of staying nailed in the air.
        if (air) skin.model.localToWorld(openHand(this.target.copy(air.target), this.living, Math.sign(air.root.x)).add(HIP)); else this.locate(point, turn, steer, context);
        group.parent.worldToLocal(this.target);
        const solution = solveLimb(group, arm, this.target);
        this.remember(group); group.quaternion.setFromEuler(solution.rotation);
        this.bend(group, arm ? -solution.amount : solution.amount, true);
      };
      // Skin names refer to its +Z-facing side, opposite the vehicle's front.
      if (pose === 'sit' || body?.handL) solve(skin.rightArmGroup, points.handL, true, true, this.setup && this.airL ? this.limbs.handL : undefined);
      if (pose === 'sit' || body?.handR) solve(skin.leftArmGroup, points.handR, true, true, this.setup && this.airR ? this.limbs.handR : undefined);
      if (pose === 'sit' || pose === 'recline' || body?.footL) solve(skin.rightLegGroup, points.footL, false, false);
      if (pose === 'sit' || pose === 'recline' || body?.footR) solve(skin.leftLegGroup, points.footR, false, false);
      if (this.setup) {
        if (pose !== 'sit' && !body?.handL) this.pin(skin, skin.rightArmGroup, this.limbs.handL);
        if (pose !== 'sit' && !body?.handR) this.pin(skin, skin.leftArmGroup, this.limbs.handR);
        if (pose !== 'sit' && pose !== 'recline' && !body?.footL) this.pin(skin, skin.rightLegGroup, this.limbs.footL);
        if (pose !== 'sit' && pose !== 'recline' && !body?.footR) this.pin(skin, skin.leftLegGroup, this.limbs.footR);
      }
    } else if (this.setup) { this.living.place([]); this.react(avatar, pose, passenger); }
    if (polygon?.model && (pose === 'sit' || body?.handL || body?.handR)) {
      polygon.model.updateWorldMatrix(true, true); vehicle.updateWorldMatrix(true, false);
      const aim = (group: THREE.Group | null, point: readonly number[]) => {
        if (!group?.parent) return;
        group.parent.worldToLocal(this.locate(point, true, steer, context)); this.target.sub(group.position).normalize();
        this.remember(group); group.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.target);
      };
      if (pose === 'sit' || body?.handL) aim(polygon.polyRightArm, points.handL);
      if (pose === 'sit' || body?.handR) aim(polygon.polyLeftArm, points.handR);
    }
  }

  /** Chair legs: thighs forward and together instead of straddling a saddle. */
  private sitLegs(avatar: any) {
    const skin = avatar.polygonModelSkin, polygon = avatar.polygonModel;
    if (skin?.model) for (const [leg, side] of [[skin.leftLegGroup, -1], [skin.rightLegGroup, 1]] as const) {
      this.setRotation(leg, -1.5, 0, side * 0.04);
      if (leg) leg.position.x = side * 0.13;
      this.bend(leg, 1.1);
    }
    this.setRotation(polygon?.polyLeftLeg, -1.5);
    this.setRotation(polygon?.polyRightLeg, -1.5);
    avatar.glbModel?.model?.traverse((node: any) => {
      if (!node.isBone) return;
      const name = node.name.toLowerCase();
      if (name.endsWith('leftupleg') || name.endsWith('rightupleg')) this.rotateBone(node, -1.5);
      else if (name.endsWith('leftleg') || name.endsWith('rightleg')) this.rotateBone(node, 1.1);
    });
  }

  private applyPassenger(avatar: any, dt: number, bikeYaw: number, aimDiff = 0, isAttacking = false) {
    void bikeYaw;
    const skin = avatar.polygonModelSkin;
    const hasWeapon = !!(skin?.isHoldingWeapon || avatar.equippedItem?.type === 'weapon' || avatar.currentWeaponInstance?.type === 'weapon');
    if (hasWeapon) this.punchTime = 0;
    isAttacking = isAttacking && !hasWeapon;

    if (isAttacking || this.punchTime > 0) {
      this.punchTime += dt * 20;
      if (this.punchTime >= Math.PI * 2) {
        if (isAttacking) {
          this.punchTime %= (Math.PI * 2);
        } else {
          this.punchTime = 0;
        }
      }
    }
    const isPunching = this.punchTime > 0 || isAttacking;
    const punchSwing = isPunching ? (1 - Math.cos(this.punchTime)) * 0.5 : 0;

    if (skin?.model) {
      this.setRotation(skin.pivotGroup, 0);
      if (skin.pivotGroup) skin.pivotGroup.position.set(0, 0.9, 0);

      // Las piernas se mantienen fijas a horcajadas en el asiento trasero
      this.setRotation(skin.leftLegGroup, -1.15, -0.12, -0.22);
      this.setRotation(skin.rightLegGroup, -1.15, 0.12, 0.22);
      if (skin.leftLegGroup) {
        skin.leftLegGroup.position.x = -0.30;
      }
      if (skin.rightLegGroup) {
        skin.rightLegGroup.position.x = 0.30;
      }
      this.bend(skin.leftLegGroup, 1.4);
      this.bend(skin.rightLegGroup, 1.4);

      // El torso superior rota suavemente con el apuntado permitido
      this.setRotation(skin.upperBodyGroup, 0.08, aimDiff, 0);
      // The torso already owns the yaw; do not turn the head a second time.
      if (skin.headGroup) skin.headGroup.rotation.y = 0;
      if (skin.upperBodyGroup) {
        const hip = new THREE.Vector3(0, 0.625, 0);
        skin.upperBodyGroup.position.copy(hip).sub(hip.clone().applyQuaternion(skin.upperBodyGroup.quaternion));
      }

      // The +Z-facing skin names its physical right arm "leftArmGroup" (see setHeldItem).
      // Keep the weapon animation's grip, recoil and reload instead of replacing it with a punch.
      if (!hasWeapon) {
        this.setRotation(skin.rightArmGroup, 0, 0, 0.06);
        this.setRotation(skin.leftArmGroup, -1.8 * punchSwing, 0, -0.06);
        this.bend(skin.rightArmGroup, 0);
        this.bend(skin.leftArmGroup, 0);
      }

      if (skin.heldItemMesh) {
        skin.heldItemMesh.visible = true;
      }
    }

    const polygon = avatar.polygonModel;
    if (polygon) {
      this.setRotation(polygon.polyLeftLeg, -1.15, 0, -0.2);
      this.setRotation(polygon.polyRightLeg, -1.15, 0, 0.2);
      this.setRotation(polygon.polyBody, 0.08, aimDiff, 0);
      this.setRotation(polygon.polyRightArm, 0, 0, 0.06);
      this.setRotation(polygon.polyLeftArm, -1.8 * punchSwing, 0, -0.06);
    }

    avatar.glbModel?.model?.traverse((node: any) => {
      if (!node.isBone) return;
      const name = node.name.toLowerCase();
      if (name.endsWith('leftupleg')) this.rotateBone(node, -1.1, 0, -0.22);
      else if (name.endsWith('rightupleg')) this.rotateBone(node, -1.1, 0, 0.22);
      else if (name.endsWith('leftleg') || name.endsWith('rightleg')) this.rotateBone(node, 1.35);
      else if (name.endsWith('spine') || name.endsWith('spine1')) this.rotateBone(node, 0.04, aimDiff * 0.5, 0);
      else if (name.endsWith('leftarm')) this.rotateBone(node, 0, 0, -0.08);
      else if (name.endsWith('leftforearm')) this.rotateBone(node, 0);
      else if (name.endsWith('rightarm')) {
        const rightRot = -1.75 * punchSwing;
        this.rotateBone(node, rightRot, -0.15, 0.25);
      } else if (name.endsWith('rightforearm')) {
        const forearmRot = -0.15 * punchSwing;
        this.rotateBone(node, forearmRot);
      }
    });
  }

  reset(avatar?: any) {
    this.still();
    for (const [node, rest] of this.rest) {
      node.position.copy(rest.position);
      node.quaternion.copy(rest.quaternion);
      node.scale.copy(rest.scale);
      if (node === avatar?.polygonModelSkin?.heldItemMesh) {
        node.visible = Boolean(avatar?.equippedItem || avatar?.currentWeaponInstance);
      } else {
        node.visible = rest.visible;
      }
    }
    for (const [node, bindQuat] of this.glbBindPose) {
      node.quaternion.copy(bindQuat);
    }
    for (const mesh of this.bent) LimbBender.bend(mesh, 'none', 0);
    this.rest.clear();
    this.bent.clear();
    this.time = 0;
    this.punchTime = 0;
    this.fittedSeat = undefined; this.fittedDefinition = undefined; this.fittedGlb = undefined; this.points = undefined; this.wheelCenter = undefined; this.scaled = false; this.veiled = false;

    if (avatar?.polygonModelSkin?.heldItemMesh) {
      avatar.polygonModelSkin.heldItemMesh.visible = Boolean(avatar?.equippedItem || avatar?.currentWeaponInstance);
    }
  }
}
