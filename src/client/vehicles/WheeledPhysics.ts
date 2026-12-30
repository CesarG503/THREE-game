import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { massFactor, normalizeVehicle, type VehicleCraft, type VehicleDefinition } from '../../../server/shared/vehicleContract';
import type { BikeControls } from './MotorbikePhysics';
import { applyCraft, newCraftState, type CraftBody, type CraftState, type WaterQuery } from './craftForces';
import { vehicleGravity, vehicleUp } from './VehicleGravity';

/**
 * Everything that is not the historical motorcycle: a rigid body on springs, moved by its own fixed steps. Helicopters, boats and
 * planes are the same body with other forces on it (`craftForces`), so contacts, crashes, recovery and sleep are written once.
 *
 * The game steps Rapier once per frame however long the frame was, so a dynamic chassis (and Rapier's own vehicle
 * controller, which lets the world integrate it) covers a fraction of the ground at 15 FPS. As with the motorcycle,
 * the body is kinematic and every force is integrated here, 120 times per second of real time.
 */
export interface WheeledControls extends BikeControls { throttle?: number; brake?: number; handbrake?: boolean; /** Up or more power, for craft. */ lift?: number; /** Someone at the controls, with fuel. */ engine?: boolean; /** Boost: extra m/s² and m/s of top speed, already eased in. */ surge?: { power: number; speed: number }; /** How hard this gear pushes and where it runs out. */ gear?: { pull: number; limit: number; /** m/s² taken away by the engine with the gas let go. */ hold: number } }
/** The hardest contact of a step. */
export interface VehicleHit { /** m/s it changed the speed of this vehicle, straight against the other thing. */ into: number; other: RAPIER.Collider | THREE.Object3D; point: THREE.Vector3; normal: THREE.Vector3 }
/** Another vehicle close enough to touch. */
export interface Neighbour {
  vehicle: THREE.Object3D; mass: number;
  /** Moves with these same physics on this device, so it takes its half of the blow here. */
  rigid: boolean;
  /** m/s, for the ones somebody else moves. */
  velocity?: THREE.Vector3;
  /** Tells whoever looks after it that it was pushed. Not there for what another player drives: theirs answers on their side. */
  pushed?: (change: THREE.Vector3) => void;
}
export interface WheelState {
  contact: boolean;
  /** Metres from the parked position: + pushed up, − hanging. */
  length: number;
  spin: number;
  steer: number;
  /** 0 rolling, 1 fully sliding. */
  slip: number;
  /** Newtons. */
  load: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  ground: RAPIER.Collider | null;
}
interface Rig {
  definition: VehicleDefinition;
  scale: THREE.Vector3;
  com: THREE.Vector3;
  chassis: THREE.Vector3;
  half: THREE.Vector3;
  mass: number;
  inverseInertia: THREE.Vector3;
  /** What meets walls and ground besides the chassis, from the origin of the vehicle. */
  contacts: { at: THREE.Vector3; shape: RAPIER.Cuboid }[];
  wheels: { at: THREE.Vector3; radius: number; mass: number; steer: boolean; drive: boolean; handbrake: boolean; pair: number; omega: number; bump: number; droop: number; compression: number; rebound: number }[];
  wheelbase: number;
  driveMass: number;
  handbrakes: boolean;
  craft?: VehicleCraft;
  /** Degrees become radians here; `inner` are the rollers that only need one look at the ground. */
  tracks?: { turn: number; pivot: number; gauge: number; inner: boolean[] };
  /** It stands on the corners of its body (skids, keel) and not on wheels: they grip, they do not roll. */
  skids: boolean;
  rolling: number;
  /** What its weight leaves of the engine, the brakes and the steering. */
  ease: number;
  /** Everything that sticks out, wheels too: what two vehicles touch each other with. */
  bumper: { centre: THREE.Vector3; shape: RAPIER.Cuboid; reach: number };
}
interface State {
  rig: Rig; raw: unknown; body: RAPIER.RigidBody;
  position: THREE.Vector3; rotation: THREE.Quaternion;
  lastPosition: THREE.Vector3; lastRotation: THREE.Quaternion;
  shownPosition: THREE.Vector3; shownRotation: THREE.Quaternion;
  velocity: THREE.Vector3; angular: THREE.Vector3; acceleration: THREE.Vector3;
  frame: THREE.Quaternion;
  time: number; steer: number; speed: number; grounded: boolean; jumpTime: number; downTime: number; stillTime: number; reversing: boolean; crashLatch: number;
  wheels: WheelState[];
  craft: CraftState; hull: CraftBody;
}

const STEP = 1 / 120, GRAVITY = 22, PEAK_SLIP = 0.14, CRASH_SPEED = 9, SOLID = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const ROUND = [0, -0.6, 0.6], CENTRE = [0];
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const bodyUp = new THREE.Vector3(), bodyForward = new THREE.Vector3(), com = new THREE.Vector3(), arm = new THREE.Vector3(), relative = new THREE.Vector3(), along = new THREE.Vector3(), across = new THREE.Vector3(), origin = new THREE.Vector3();
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const set = (out: THREE.Vector3, v: RAPIER.Vector) => out.set(v.x, v.y, v.z);

export class WheeledPhysics {
  private states = new WeakMap<THREE.Object3D, State>();
  private startPower = new WeakMap<THREE.Object3D, number>();
  private initial = new WeakMap<THREE.Object3D, THREE.Vector3>();
  private departing = new WeakMap<THREE.Object3D, { collider: RAPIER.Collider; remaining: number }>();
  /** Share of the tyre's grip that a surface leaves. Only surfaces configured on purpose answer something other than 1. */
  surfaceGrip: (ground: RAPIER.Collider) => number = () => 1;
  water: WaterQuery = () => null;
  /** The vehicles around one. Asked once for each step. */
  neighbours: (vehicle: THREE.Object3D, reach: number) => Neighbour[] = () => [];
  constructor(private world: RAPIER.World) {}

  /** In the order of the definition. Null when it has not moved yet or does not stand on wheels. */
  wheels(vehicle: THREE.Object3D): readonly WheelState[] | null { const state = this.states.get(vehicle); return state && !state.rig.skids ? state.wheels : null; }
  craft(vehicle: THREE.Object3D): Readonly<CraftState> | null { const state = this.states.get(vehicle); return state?.rig.craft ? state.craft : null; }
  velocity(vehicle: THREE.Object3D) { return this.states.get(vehicle)?.velocity.clone(); }
  angularVelocity(vehicle: THREE.Object3D) { return this.states.get(vehicle)?.angular.clone(); }
  /** Smoothed, in the vehicle's space: +x right, −z forward. */
  localAcceleration(vehicle: THREE.Object3D) { return this.states.get(vehicle)?.acceleration; }
  /** Wheels down and still long enough to stop simulating it. */
  /** It starts already moving, with its engine running: for a test that begins in the air. */
  launch(vehicle: THREE.Object3D, velocity: THREE.Vector3, power = 0) { this.initial.set(vehicle, velocity.clone()); this.startPower.set(vehicle, power); }
  resting(vehicle: THREE.Object3D) { return (this.states.get(vehicle)?.stillTime ?? 0) > 0.4; }
  surfaceSupported(vehicle: THREE.Object3D) { return this.states.get(vehicle)?.grounded === true; }
  releaseRider(vehicle: THREE.Object3D, collider: RAPIER.Collider, seconds = 0.4) { this.departing.set(vehicle, { collider, remaining: seconds }); }
  reset(vehicle: THREE.Object3D, velocity?: number[]) {
    this.states.delete(vehicle);
    // Without one it starts from its speed: never from what an earlier word left waiting.
    if (velocity) this.initial.set(vehicle, new THREE.Vector3().fromArray(velocity)); else this.initial.delete(vehicle);
  }
  applyImpulse(vehicle: THREE.Object3D, force: THREE.Vector3) {
    const state = this.states.get(vehicle);
    if (!state) return void this.initial.set(vehicle, (this.initial.get(vehicle) ?? new THREE.Vector3()).add(force));
    const up = vehicleUp(vehicle), lift = force.dot(up), rising = state.velocity.dot(up);
    if (lift > 0.1) {
      state.velocity.addScaledVector(up, rising < lift ? lift - rising : lift * 0.5);
      state.jumpTime = 0.2;
    }
    state.velocity.add(force.clone().projectOnPlane(up));
    state.stillTime = 0;
  }
  dispose() {}

  private rig(vehicle: THREE.Object3D): Rig {
    const definition: VehicleDefinition = vehicle.userData.vehicleDefinition ?? normalizeVehicle(vehicle.userData.logicProperties?.vehicle ?? { controller: 'wheeled' });
    const size = vehicle.userData.originalScale ?? { x: definition.size[0], y: definition.size[1], z: definition.size[2] };
    const scale = new THREE.Vector3(size.x / definition.size[0], size.y / definition.size[1], size.z / definition.size[2]);
    const point = (v: readonly number[]) => new THREE.Vector3(v[0], v[1], v[2]).multiply(scale);
    const h = definition.handling, centre = point(h.centerOfMass), mass = h.mass;
    const { craft } = definition, chassis = point(definition.chassis.center), half = point(definition.chassis.size).multiplyScalar(0.5);
    const ease = massFactor(definition);
    const spring = (w?: typeof definition.wheels[number], skids = false) => ({ bump: skids ? 0.07 : (w?.suspension?.bump ?? h.bump) * scale.y, droop: skids ? 0.05 : (w?.suspension?.droop ?? h.droop) * scale.y, omega: 2 * Math.PI * (skids ? 3.4 : (w?.suspension?.springHz ?? h.springHz)) * Math.sqrt(ease), compression: w?.suspension?.compression ?? h.compression, rebound: w?.suspension?.rebound ?? h.rebound });
    let wheels = definition.wheels.map(w => ({ ...spring(w), at: point(w.position), radius: w.radius * scale.y, mass: 0, steer: w.steer, drive: w.drive && !craft, handbrake: w.handbrake, pair: -1 }));
    const skids = craft?.kind === 'hull' || craft?.kind === 'hover' || craft?.kind === 'legs' || wheels.length < 3;
    if (skids) {
      // Skids reach the bottom of the vehicle; a hull rests just under its own box.
      const radius = Math.min(0.12, half.y * 0.5), y = (craft?.kind === 'rotor' ? Math.min(-size.y / 2, chassis.y - half.y - 0.04) : chassis.y - half.y - 0.04) + radius;
      wheels = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => ({ ...spring(undefined, true), at: new THREE.Vector3(chassis.x + x * half.x * 0.85, y, chassis.z + z * half.z * 0.75), radius, mass: 0, steer: false, drive: false, handbrake: false, pair: -1 }));
    }
    // Share of the weight on each wheel: the flattest spread that keeps the centre of mass where it is.
    const m = new THREE.Matrix3(), s = [0, 0, 0, 0, 0, 0];
    for (const w of wheels) { const x = w.at.x, z = w.at.z; s[0]++; s[1] += x; s[2] += z; s[3] += x * x; s[4] += x * z; s[5] += z * z; }
    m.set(s[0], s[1], s[2], s[1], s[3], s[4], s[2], s[4], s[5]);
    const spread = Math.abs(m.determinant()) > 1e-6 ? new THREE.Vector3(mass, mass * centre.x, mass * centre.z).applyMatrix3(m.invert()) : new THREE.Vector3(mass / wheels.length, 0, 0);
    let total = 0;
    for (const w of wheels) total += w.mass = Math.max(mass * 0.04, spread.x + spread.y * w.at.x + spread.z * w.at.z);
    for (const w of wheels) w.mass *= mass / total;
    wheels.forEach((w, i) => { w.pair = wheels.findIndex((o, j) => j !== i && Math.abs(o.at.z - w.at.z) < 0.25 && o.at.x * w.at.x < 0); });
    // A sail is tall but weighs nothing: counted as body, the hull could not bring it upright.
    const [ix, iy, iz] = [half.x * 2, Math.max(half.y * 2, craft?.kind === 'hull' ? Math.min(size.y * 0.6, half.x * 2) : size.y * 0.6), half.z * 2];
    const front = Math.min(...wheels.map(w => w.at.z)), back = Math.max(...wheels.map(w => w.at.z));
    const low = chassis.clone().sub(half), high = chassis.clone().add(half);
    if (!skids) definition.wheels.forEach((w, i) => { const { at, radius } = wheels[i], side = w.width * scale.x / 2; low.x = Math.min(low.x, at.x - side); high.x = Math.max(high.x, at.x + side); low.z = Math.min(low.z, at.z - radius); high.z = Math.max(high.z, at.z + radius); });
    const wide = high.clone().sub(low).multiplyScalar(0.5), bumper = { centre: high.clone().add(low).multiplyScalar(0.5), shape: new RAPIER.Cuboid(wide.x, wide.y, wide.z), reach: wide.length() };
    const t = definition.tracks, tracks = t && { turn: t.turn * Math.PI / 180, pivot: t.pivot * Math.PI / 180, gauge: Math.max(0.2, wheels.reduce((sum, w) => sum + Math.abs(w.at.x), 0) / wheels.length), inner: wheels.map(w => wheels.some(o => o.at.x * w.at.x > 0 && o.at.z < w.at.z) && wheels.some(o => o.at.x * w.at.x > 0 && o.at.z > w.at.z)) };
    const contacts = (definition.contacts ?? []).map(c => { const s = point(c.size).multiplyScalar(0.5); return { at: point(c.center), shape: new RAPIER.Cuboid(s.x, s.y, s.z) }; });
    return { ...(tracks ? { tracks } : {}), contacts, ease, bumper, definition, scale, com: centre, chassis, half, mass, wheels, wheelbase: Math.max(0.5, back - front),
      inverseInertia: new THREE.Vector3(12 / (mass * (iy * iy + iz * iz)), 12 / (mass * (ix * ix + iz * iz)), 12 / (mass * (ix * ix + iy * iy))),
      driveMass: wheels.reduce((sum, w) => sum + (w.drive ? w.mass : 0), 0) || mass, handbrakes: wheels.some(w => w.handbrake), craft, skids,
      rolling: craft ? 0.4 : h.engineBrake };
  }

  private state(vehicle: THREE.Object3D, speed: number, verticalSpeed: number): State {
    const body = vehicle.userData.rigidBody as RAPIER.RigidBody, raw = vehicle.userData.logicProperties?.vehicle;
    let state = this.states.get(vehicle);
    if (state && state.body === body && state.raw === raw) return state;
    const rig = this.rig(vehicle), radius = Math.min(rig.half.x, rig.half.y, rig.half.z) * 0.48;
    const collider = body.collider(0);
    collider.setShape(RAPIER.ColliderDesc.roundCuboid(rig.half.x - radius, rig.half.y - radius, rig.half.z - radius, radius).shape);
    collider.setTranslationWrtParent(rig.chassis);
    const wheels = rig.wheels.map((): WheelState => ({ contact: false, length: 0, spin: 0, steer: 0, slip: 0, load: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), ground: null }));
    if (state && state.body === body) {
      // The rig changed while driving: keep the motion.
      state.rig = rig; state.raw = raw; Object.assign(state.hull, { mass: rig.mass, chassis: rig.chassis, half: rig.half, scale: rig.scale });
      if (state.wheels.length !== wheels.length) state.wheels = wheels;
      return state;
    }
    state = {
      rig, raw, body, wheels, position: vehicle.position.clone(), rotation: vehicle.quaternion.clone(), lastPosition: vehicle.position.clone(), lastRotation: vehicle.quaternion.clone(),
      shownPosition: vehicle.position.clone(), shownRotation: vehicle.quaternion.clone(),
      velocity: this.initial.get(vehicle)?.clone() ?? new THREE.Vector3(0, 0, -speed).applyQuaternion(vehicle.quaternion).addScaledVector(vehicleUp(vehicle), verticalSpeed),
      angular: new THREE.Vector3(), acceleration: new THREE.Vector3(), frame: vehicleGravity(vehicle).frame.clone(),
      time: 0, steer: 0, speed, grounded: false, jumpTime: 0, downTime: 0, stillTime: 0, reversing: false, crashLatch: 0, craft: { ...newCraftState(), power: this.startPower.get(vehicle) ?? 0 }, hull: null!,
    };
    const own = state;
    // The same vectors the steps move, under the names the craft forces use.
    own.hull = { velocity: own.velocity, angular: own.angular, rotation: own.rotation, position: own.position, com, up: bodyUp, forward: bodyForward, mass: rig.mass, grounded: false, chassis: rig.chassis, half: rig.half, scale: rig.scale, ground: () => null, push: (impulse, at) => this.push(own, impulse, at) };
    this.initial.delete(vehicle);
    this.states.set(vehicle, state);
    return state;
  }

  /** `impulse` at `arm` from the centre of mass. */
  private push(state: State, impulse: THREE.Vector3, at: THREE.Vector3) {
    state.velocity.addScaledVector(impulse, 1 / state.rig.mass);
    v4.copy(at).cross(impulse).applyQuaternion(q2.copy(state.rotation).invert()).multiply(state.rig.inverseInertia).applyQuaternion(state.rotation);
    state.angular.add(v4);
  }
  /** How much a unit impulse along `direction` at `arm` changes the speed of that point. */
  private give(state: State, direction: THREE.Vector3, at: THREE.Vector3) {
    v4.copy(at).cross(direction).applyQuaternion(q2.copy(state.rotation).invert());
    const i = state.rig.inverseInertia;
    return 1 / state.rig.mass + v4.x * v4.x * i.x + v4.y * v4.y * i.y + v4.z * v4.z * i.z;
  }
  private pointVelocity(state: State, at: THREE.Vector3, ground: RAPIER.Collider | null, out: THREE.Vector3) {
    out.copy(state.angular).cross(at).add(state.velocity);
    const body = ground?.parent();
    if (body && !body.isFixed()) {
      out.sub(set(v3, body.linvel()));
      const spin = set(v3, body.angvel());
      if (spin.lengthSq() > 0) { const c = body.translation(); out.sub(spin.cross(v4.copy(at).add(com).sub(c as THREE.Vector3))); }
    }
    return out;
  }

  step(vehicle: THREE.Object3D, speed: number, verticalSpeed: number, dt: number, excluded?: RAPIER.Collider, controls: WheeledControls = {}) {
    const state = this.state(vehicle, speed, verticalSpeed), { body } = state, gravity = vehicleGravity(vehicle), props = vehicle.userData.logicProperties ?? {};
    // Somebody else placed it (respawn, recovery, network, the editor): that is the truth now.
    if (state.shownPosition.distanceToSquared(vehicle.position) > 1e-8 || state.shownRotation.angleTo(vehicle.quaternion) > 1e-4) {
      state.position.copy(vehicle.position); state.rotation.copy(vehicle.quaternion);
      state.lastPosition.copy(vehicle.position); state.lastRotation.copy(vehicle.quaternion);
      state.stillTime = 0;
    }
    if (state.frame.angleTo(gravity.frame) > 1e-6) {
      q1.copy(gravity.frame).multiply(state.frame.invert());
      state.velocity.applyQuaternion(q1); state.angular.applyQuaternion(q1);
      state.frame.copy(gravity.frame);
      state.stillTime = 0;
    }
    if (Math.abs(speed - state.speed) > 1e-3 && Number.isFinite(speed)) {
      state.velocity.addScaledVector(v1.set(0, 0, -1).applyQuaternion(state.rotation), speed - state.speed);
      state.stillTime = 0;
    }
    const result = { speed: state.speed, verticalSpeed: 0, travel: 0, grounded: state.grounded, crashed: false, hit: null as VehicleHit | null, toppled: vehicle.userData.vehicleToppled === true };
    if (!(dt > 0)) return result;
    const leaving = this.departing.get(vehicle);
    if (leaving && (leaving.remaining -= dt) <= 0) this.departing.delete(vehicle);
    // Rapier leaves one collider out by itself; a function is a call from WASM for every candidate of thirty queries a frame.
    const departed = leaving && leaving.remaining > 0 ? leaving.collider : undefined;
    const skip = excluded ?? departed, filter = departed && departed !== skip ? (other: RAPIER.Collider) => other !== departed : undefined;
    const up = vehicleUp(vehicle), before = v2.copy(state.velocity).clone();
    if (controls.jump && controls.jump > 0 && state.grounded) {
      bodyUp.set(0, 1, 0).applyQuaternion(state.rotation);
      state.velocity.addScaledVector(bodyUp, Math.max(0, controls.jump - state.velocity.dot(bodyUp)));
      state.jumpTime = 0.15;
    }
    const near = this.neighbours(vehicle, state.rig.bumper.reach), idle = !controls.surge && !controls.throttle && !controls.brake && !controls.steering && !controls.jump && !controls.boost && !controls.pitch && !controls.yaw && !controls.roll && !(controls.engine && state.rig.craft);
    if (!idle) state.stillTime = 0;
    state.time += Math.min(dt, 0.25);
    const start = v1.copy(state.position).clone();
    for (; state.time >= STEP; state.time -= STEP) {
      state.lastPosition.copy(state.position); state.lastRotation.copy(state.rotation);
      // Asleep: wheels down, no speed and nobody touching the controls. Waking up is any input, push or move.
      if (state.stillTime > 0.4 && !gravity.start) continue;
      this.hit = null;
      if (this.substep(vehicle, state, up, controls, props, skip, filter, Boolean(gravity.start), near)) result.crashed = true;
      const hit = this.hit as VehicleHit | null; if (hit && hit.into > (result.hit?.into ?? 0)) result.hit = hit;
      result.travel += v3.copy(state.position).sub(state.lastPosition).length();
    }
    if (![state.position, state.velocity, state.angular].every(v => Number.isFinite(v.x + v.y + v.z)) || !Number.isFinite(state.rotation.x + state.rotation.w)) {
      state.position.copy(start); state.rotation.copy(state.lastRotation); state.lastPosition.copy(start);
      state.velocity.set(0, 0, 0); state.angular.set(0, 0, 0);
    }
    const alpha = state.time / STEP;
    vehicle.position.copy(state.lastPosition).lerp(state.position, alpha);
    vehicle.quaternion.copy(state.lastRotation).slerp(state.rotation, alpha);
    state.shownPosition.copy(vehicle.position); state.shownRotation.copy(vehicle.quaternion);
    body.setTranslation(vehicle.position, true); body.setRotation(vehicle.quaternion, true);
    if (body.isKinematic()) { body.setNextKinematicTranslation(vehicle.position); body.setNextKinematicRotation(vehicle.quaternion); }
    v3.copy(state.velocity).sub(before).divideScalar(dt).applyQuaternion(q1.copy(state.rotation).invert());
    state.acceleration.lerp(v3.clampLength(0, 60), 1 - Math.exp(-9 * dt));
    bodyForward.set(0, 0, -1).applyQuaternion(state.rotation);
    const forward = state.velocity.dot(bodyForward);
    state.speed = state.grounded ? forward : Math.sign(forward || 1) * v3.copy(state.velocity).projectOnPlane(up).length();
    if (Math.abs(state.speed) < 0.005) state.speed = 0;
    vehicle.userData.vehicleRecovering = state.downTime > 0.8;
    result.speed = state.speed; result.verticalSpeed = state.velocity.dot(up); result.grounded = state.grounded; result.toppled = vehicle.userData.vehicleToppled === true;
    return result;
  }

  /** The belts on the ground: each roller drags its patch towards how that side wants to move, never harder than the ground lets it. */
  private crawl(state: State, tracks: NonNullable<Rig['tracks']>, turn: number, speed: number, push: number, brake: number, braking: number, throttle: number) {
    const { rig } = state, h = rig.definition.handling, dt = STEP, parked = !throttle && Math.abs(speed) < 0.6 && !brake;
    let bearing = 0; for (const [i, wheel] of rig.wheels.entries()) if (state.wheels[i].contact) bearing += wheel.mass;
    // Low gears: most of the slope is carried by the engine, so a hill slows it down instead of stopping it. The ground still sets the limit.
    const slope = bodyForward.dot(v3.set(0, 1, 0).applyQuaternion(state.frame)); if (push && !brake && slope * push > 0) push += Math.sign(push) * Math.abs(throttle) * GRAVITY * Math.min(0.6, Math.abs(slope)) * 0.85;
    const rate = parked ? 40 : brake > 0 ? braking * brake : push ? 0 : rig.rolling, base = push && !brake ? push * dt * rig.mass / Math.max(bearing, rig.mass * 0.5) : -clamp(state.velocity.dot(bodyForward), -rate * dt, rate * dt);
    // Read before any roller pushes: what one does is not news for the next.
    const spin = state.angular.clone().addScaledVector(bodyUp, -turn), yaw = bodyUp.clone().multiplyScalar(spin.dot(bodyUp)), forces: [THREE.Vector3, THREE.Vector3][] = [];
    rig.wheels.forEach((wheel, i) => {
      const out = state.wheels[i], belt = speed + turn * tracks.gauge * Math.sign(wheel.at.x);
      out.spin += belt / wheel.radius * dt;
      if (!out.contact || out.load <= 0) { out.slip *= 0.9; return; }
      const at = new THREE.Vector3().copy(out.point).sub(com);
      along.copy(bodyForward).projectOnPlane(out.normal).normalize(); across.crossVectors(along, out.normal);
      this.pointVelocity(state, at, out.ground, relative).sub(v3.copy(state.angular).cross(at)).add(v3.copy(spin).cross(at));
      const side = relative.dot(across), twist = v3.copy(yaw).cross(at).dot(along);
      const limit = h.grip * (out.ground ? this.surfaceGrip(out.ground) : 1) * out.load * dt, sliding = smooth(Math.abs(side), 0.6, 3), held = limit * (1 - sliding * (1 - h.slideGrip));
      const x = clamp(wheel.mass * (base - clamp(twist * 0.5, -0.12, 0.12)), -held, held), room = Math.sqrt(Math.max(0, held * held - x * x));
      forces.push([along.clone().multiplyScalar(x).addScaledVector(across, clamp(-side * wheel.mass * 0.5, -room, room)), at]);
      out.slip += (Math.max(sliding, Math.min(1, Math.abs(turn) * 0.35) * smooth(Math.abs(turn), 0.3, 1)) - out.slip) * 0.15;
    });
    for (const [force, at] of forces) this.push(state, force, at);
  }

  private hit: VehicleHit | null = null;
  private note(into: number, other: VehicleHit['other'], point: THREE.Vector3, normal: THREE.Vector3) {
    if (into > 1 && into > (this.hit?.into ?? 0)) this.hit = { into, other, point: new THREE.Vector3().copy(point), normal: normal.clone() };
  }
  /** Two vehicles: the blow is shared by weight, once, whoever looks first. Returns how hard it was. */
  private bump(state: State, near: Neighbour): number {
    const { rig } = state, other = near.rigid ? this.state(near.vehicle, 0, 0) : null, there = near.vehicle;
    const box = other?.rig.bumper, size = there.userData.originalScale;
    const shape = box?.shape ?? new RAPIER.Cuboid(size.x / 2, size.y / 2, size.z / 2);
    const at = rig.bumper.centre.clone().applyQuaternion(state.rotation).add(state.position), place = (box ? box.centre.clone() : new THREE.Vector3()).applyQuaternion(there.quaternion).add(there.position);
    if (at.distanceToSquared(place) > (rig.bumper.reach + (box?.reach ?? size.z)) ** 2) return 0;
    const contact = shape.contactShape(place, there.quaternion, rig.bumper.shape, at, state.rotation, 0);
    if (!contact || contact.distance > 0) return 0;
    const n = set(new THREE.Vector3(), contact.normal1), point = new THREE.Vector3().copy(contact.point2 as THREE.Vector3), mine = point.clone().sub(com);
    const theirs = other ? point.clone().sub(other.rig.com.clone().applyQuaternion(there.quaternion).add(there.position)) : null;
    const speedAt = new THREE.Vector3().copy(state.angular).cross(mine).add(state.velocity);
    if (other && near.pushed) speedAt.sub(theirs!.clone().crossVectors(other.angular, theirs!)).sub(other.velocity); else if (near.velocity) speedAt.sub(near.velocity);
    const into = -speedAt.dot(n);
    let felt = 0;
    if (into > 0) {
      const share = other ? this.give(other, n, theirs!) : 1 / near.mass, j = into * 1.12 / (this.give(state, n, mine) + share);
      const slide = speedAt.addScaledVector(n, into), scrape = slide.length(), blow = n.clone().multiplyScalar(j);
      if (scrape > 1e-3) blow.addScaledVector(slide.divideScalar(scrape), -Math.min(j * 0.25, scrape / (this.give(state, slide, mine) + share)));
      this.push(state, blow, mine);
      // By weight alone: hitting a corner spins the car, and is no softer for it.
      felt = into * near.mass / (rig.mass + near.mass);
      this.note(felt, there, point, n);
      if (near.pushed) {
        const change = blow.clone().negate().divideScalar(near.mass);
        if (other) { this.push(other, blow.negate(), theirs!); other.velocity.clampLength(0, 60); other.stillTime = 0; }
        near.pushed(change);
      }
    }
    // What another player drives does not give way here; a parked one shares the gap.
    const out = Math.min(0.12, -contact.distance);
    state.position.addScaledVector(n, out); com.addScaledVector(n, out);
    return felt;
  }

  /** One 1/120 s step. Returns whether it crashed. */
  private substep(vehicle: THREE.Object3D, state: State, up: THREE.Vector3, controls: WheeledControls, props: any, skip: RAPIER.Collider | undefined, filter: ((c: RAPIER.Collider) => boolean) | undefined, turning: boolean, near: Neighbour[]): boolean {
    const { rig, body } = state, h = rig.definition.handling, dt = STEP, world = this.world;
    const maxSpeed = Number(props.maxSpeed) || 25, reverseSpeed = Number(props.reverseSpeed) || 6, power = (Number(props.acceleration) || 10) * rig.ease, braking = Math.max(3, (Number(props.braking) || 16) * rig.ease), { surge } = controls;
    bodyUp.set(0, 1, 0).applyQuaternion(state.rotation); bodyForward.set(0, 0, -1).applyQuaternion(state.rotation);
    com.copy(rig.com).applyQuaternion(state.rotation).add(state.position);
    state.jumpTime = Math.max(0, state.jumpTime - dt); state.crashLatch = Math.max(0, state.crashLatch - dt);
    const speed = state.velocity.dot(bodyForward), fast = Math.abs(speed), { craft } = rig;
    const { tracks } = rig;
    const throttle = craft ? 0 : clamp(controls.throttle ?? 0, -1, 1), pulled = controls.handbrake === true;
    // Backwards on the stick brakes first and only reverses once it has nearly stopped.
    if (throttle >= 0 || speed > 1) state.reversing = false; else if (speed < 0.4) state.reversing = true;
    const opposed = (throttle < 0 && !state.reversing) || (throttle > 0 && speed < -0.6);
    const brake = rig.skids ? 1 : Math.max(clamp(controls.brake ?? 0, 0, 1), opposed ? Math.abs(throttle) : 0, tracks && pulled ? 1 : 0);
    // A track turns by slowing one side: at full lock a quarter of its speed is gone.
    const top = tracks ? maxSpeed * (1 - 0.25 * Math.abs(state.steer)) : maxSpeed;
    const gearPull = controls.gear?.pull ?? 1, reach = Math.min(top, controls.gear?.limit ?? Infinity);
    const push = opposed || brake > 0.9 || (pulled && !rig.wheels.some(w => w.drive && !w.handbrake)) ? 0
      : throttle > 0 ? throttle * power * gearPull * clamp((reach - speed) / Math.max(1, reach * 0.06), 0, 1) : state.reversing ? throttle * power * 0.7 * clamp((reverseSpeed + speed) / 1, 0, 1) : 0;

    // Steering: less angle the faster it goes, and never more than the tyres can use, measured from where it is really going.
    const w = h.steerAngle + (h.steerAngleFast - h.steerAngle) * Math.sqrt(clamp(fast / maxSpeed, 0, 1));
    const drift = Math.atan2(-state.velocity.dot(v1.crossVectors(bodyForward, bodyUp)), Math.max(fast, 1.5)) * Math.sign(speed || 1);
    const usable = Math.atan(rig.wheelbase * h.grip * GRAVITY / Math.max(speed * speed, 1)) + PEAK_SLIP * 1.3;
    const lock = Math.min(THREE.MathUtils.degToRad(w), usable);
    const counter = speed > 4 && state.grounded ? clamp(drift, -0.7, 0.7) * smooth(Math.abs(drift), 0.05, 0.25) * (0.35 + h.stability * 0.55) : 0;
    const wanted = clamp(clamp(controls.steering ?? 0, -1, 1) * lock + counter, -0.95, 0.95);
    const steered = clamp(controls.steering ?? 0, -1, 1) * (controls.engine === false ? 0 : 1);
    const turnTo = tracks ? state.steer * THREE.MathUtils.lerp(tracks.pivot, tracks.turn, clamp(fast / maxSpeed, 0, 1)) : 0;
    state.steer += ((tracks ? steered : wanted) - state.steer) * (1 - Math.exp(-h.steerResponse * rig.ease * dt * 1.6));

    // Springs. Every wheel is a circle resting on the highest of three points under it, so kerbs lift it progressively.
    let touching = 0, down = v1.set(0, 0, 0).clone();
    rig.wheels.forEach((wheel, i) => {
      const { omega, bump, droop } = wheel, out = state.wheels[i], lift = wheel.radius * 0.6, reach = lift + bump + droop + wheel.radius;
      if ((craft?.kind === 'hover' || craft?.kind === 'legs') && controls.engine === true) { out.contact = false; out.load = 0; out.ground = null; return; }
      out.steer = wheel.steer ? (wheel.at.z <= rig.com.z ? state.steer : -state.steer * 0.35) : 0;
      let best = -Infinity, ground: RAPIER.Collider | null = null;
      if (!turning) for (const side of tracks?.inner[i] ? CENTRE : ROUND) {
        const offset = side * wheel.radius, chord = Math.sqrt(wheel.radius * wheel.radius - offset * offset);
        origin.set(wheel.at.x, wheel.at.y + bump + lift, wheel.at.z + offset).applyQuaternion(state.rotation).add(state.position);
        const hit = world.castRayAndGetNormal(new RAPIER.Ray(origin, v2.copy(bodyUp).negate()), reach, true, SOLID, undefined, skip, body, filter);
        if (!hit) continue;
        set(v3, hit.normal);
        if (v3.dot(bodyUp) < 0.4 || hit.timeOfImpact < 1e-4) continue;
        const height = bump + lift - hit.timeOfImpact + chord;
        if (height > best) { best = height; ground = hit.collider; out.normal.copy(v3); out.point.copy(origin).addScaledVector(bodyUp, -hit.timeOfImpact); }
      }
      out.ground = ground;
      out.contact = best > -droop && state.jumpTime === 0;
      if (!out.contact) { out.length += (-droop - out.length) * (1 - Math.exp(-14 * dt)); out.load = 0; return; }
      arm.copy(out.point).sub(com);
      const closing = -this.pointVelocity(state, arm, ground, relative).dot(out.normal);
      out.length = Math.min(best, out.length + (4 + Math.abs(closing)) * dt, bump + wheel.radius * 0.5);
      const stiffness = wheel.mass * omega * omega;
      const stop = Math.max(0, out.length - bump * 0.7);
      const damping = 2 * wheel.mass * omega * (closing > 0 ? wheel.compression : wheel.rebound);
      out.load = wheel.mass * GRAVITY + stiffness * out.length + stiffness * 9 * stop + damping * closing;
      touching++; down.add(out.normal);
    });
    rig.wheels.forEach((wheel, i) => {
      if (wheel.pair <= i) return;
      const a = state.wheels[i], b = state.wheels[wheel.pair], omega = (wheel.omega + rig.wheels[wheel.pair].omega) / 2, twist = (a.length - b.length) * wheel.mass * omega * omega * h.antiRoll * 0.8;
      if (a.contact) a.load += twist; if (b.contact) b.load -= twist;
    });
    rig.wheels.forEach((wheel, i) => {
      const out = state.wheels[i];
      if (!out.contact) return;
      out.load = clamp(out.load, 0, wheel.mass * GRAVITY * 9);
      this.push(state, v1.copy(out.normal).multiplyScalar(out.load * dt), arm.copy(out.point).sub(com));
    });
    // After the springs: seen before, the damper would take it for a fall and hold the body a centimetre too high.
    state.velocity.addScaledVector(up, -GRAVITY * dt);
    const wasGrounded = state.grounded;
    state.grounded = touching > 0;
    if (touching) down.normalize();
    if (craft && !turning) {
      state.hull.grounded = state.grounded;
      state.hull.ground = (point, reach) => {
        const hit = world.castRayAndGetNormal(new RAPIER.Ray(point, up.clone().negate()), reach, true, SOLID, undefined, skip, body, filter);
        return hit ? { distance: hit.timeOfImpact, normal: new THREE.Vector3().copy(hit.normal as THREE.Vector3) } : null;
      };
      applyCraft(craft, state.hull, state.craft, { engine: controls.engine === true, throttle: clamp(controls.throttle ?? 0, -1, 1), steering: clamp(controls.steering ?? 0, -1, 1), lift: clamp(controls.lift ?? 0, -1, 1), brake }, h, { maxSpeed: maxSpeed + (surge?.speed ?? 0), reverseSpeed, acceleration: power + (surge?.power ?? 0), braking, gravity: GRAVITY }, up, this.water, dt);
      if (craft.kind === 'legs') state.grounded = state.hull.grounded;
      if (state.craft.wet > 0.15) state.grounded = true;
    }

    // Tyres. Two passes so four wheels agree on what is left to stop.
    if (tracks) this.crawl(state, tracks, turnTo, speed, push, brake, braking, throttle);
    const parked = !throttle && fast < 0.6 && !(craft && state.craft.power > 0.02 && !rig.skids), used = rig.wheels.map(() => [0, 0]);
    for (let pass = 0; pass < 2 && !tracks; pass++) rig.wheels.forEach((wheel, i) => {
      const out = state.wheels[i];
      if (!out.contact || out.load <= 0) { if (!pass) { out.slip *= 0.9; out.spin += speed / wheel.radius * dt; } return; }
      arm.copy(out.point).sub(com);
      along.copy(bodyForward).applyQuaternion(q1.setFromAxisAngle(bodyUp, out.steer)).projectOnPlane(out.normal).normalize();
      across.crossVectors(along, out.normal);
      this.pointVelocity(state, arm, out.ground, relative);
      const rolling = relative.dot(along), side = relative.dot(across), locked = pulled && wheel.handbrake;
      const angle = Math.atan2(Math.abs(side), Math.max(Math.abs(rolling), 1.5));
      const sliding = smooth(angle, PEAK_SLIP, PEAK_SLIP * 3.5);
      const rubber = h.grip * (out.ground ? this.surfaceGrip(out.ground) : 1);
      const limit = rubber * out.load * dt * (locked ? h.driftGrip : 1) * (1 - sliding * (1 - h.slideGrip));
      // Real tyres need a little slip angle before they push; standing still they simply hold.
      const bite = Math.max(1 - smooth(fast, 0.5, 3), Math.min(1, angle / PEAK_SLIP));
      let force: number;
      const stopping = -rolling / this.give(state, along, arm);
      if (locked) force = clamp(stopping, -1, 1) === stopping ? stopping : Math.sign(stopping) * Math.min(Math.abs(stopping), wheel.mass * braking * 0.55 * dt);
      else if (brake > 0 || parked) force = Math.sign(stopping) * Math.min(Math.abs(stopping), wheel.mass * (parked ? 40 : braking * brake) * dt);
      else if (push && wheel.drive) force = rig.mass * push * (wheel.mass / rig.driveMass) * dt;
      else force = push ? 0 : Math.sign(stopping) * Math.min(Math.abs(stopping), wheel.mass * rig.rolling * dt);
      if (!push && throttle > 0 && speed > maxSpeed) force = -wheel.mass * rig.rolling * dt;
      const wantedPush = Math.abs(force);
      const tally = used[i];
      // Totals of both passes are what the friction circle limits.
      const isDrive = Boolean(push && wheel.drive && !brake && !locked);
      let x = isDrive ? force : tally[0] + force;
      if (!isDrive) { const most = wheel.mass * (parked ? 40 : locked ? braking * 0.55 : brake > 0 ? braking * brake : rig.rolling) * dt; x = clamp(x, -most, most); }
      let y = tally[1] - side / this.give(state, across, arm);
      y = clamp(y, -limit * bite, limit * bite);
      x = clamp(x, -limit * 0.95, limit * 0.95);
      const room = Math.sqrt(Math.max(0, limit * limit - x * x));
      y = clamp(y, -room, room);
      this.push(state, v1.copy(along).multiplyScalar(x - tally[0]).addScaledVector(across, y - tally[1]), arm);
      tally[0] = x; tally[1] = y;
      if (pass) {
        const spinning = isDrive ? smooth(wantedPush / Math.max(limit, 1e-6), 1, 1.8) : 0, moving = smooth(Math.hypot(rolling, side), 0.8, 3);
        const target = Math.max(sliding, spinning * (fast < maxSpeed * 0.5 ? 1 : 0.4), locked ? 1 : 0) * Math.max(moving, spinning);
        out.slip += (target - out.slip) * 0.15;
        out.spin += locked ? 0 : (rolling / wheel.radius + spinning * Math.sign(push) * 14) * dt;
      }
    });

    // Bounded help, never a hand that holds it upright.
    if (touching > 1 && !pulled && fast > 2 && !rig.skids && !tracks) {
      const limit = h.grip * GRAVITY / fast, target = clamp(speed * Math.tan(state.steer - counter * 0.8) / rig.wheelbase, -limit, limit);
      state.angular.addScaledVector(bodyUp, clamp((target - state.angular.dot(bodyUp)) * h.stability * 5, -9, 9) * dt);
    }
    // A drift opens up to a point; past it the nose stops running away from the direction of travel.
    const yaw = state.angular.dot(bodyUp);
    if (touching > 1 && fast > 2 && yaw * drift < 0 && !rig.skids && !tracks) state.angular.addScaledVector(bodyUp, -yaw * smooth(Math.abs(drift), 0.35, 1) * 14 * dt);
    if (!touching && !craft) {
      v1.set(controls.pitch ?? 0, controls.yaw ?? 0, controls.roll ?? 0);
      const input = v1.lengthSq() > 0;
      if (input) state.angular.lerp(v1.multiplyScalar(3.6 * h.airControl).applyQuaternion(state.rotation), 1 - Math.exp(-5 * h.airControl * dt));
      else {
        // Turn towards the ground it is falling to.
        v1.crossVectors(bodyUp, up).multiplyScalar(9 * h.stability);
        state.angular.addScaledVector(v1, dt).multiplyScalar(1 - 1.6 * h.stability * dt);
      }
      if (controls.stabilize) state.angular.addScaledVector(v1.crossVectors(bodyUp, up), 22 * dt).multiplyScalar(1 - 3 * dt);
    }
    // It pushes the body and not the tyres: a boost that only made the wheels spin would be no boost. It fades before its top speed.
    if (controls.gear?.hold && !craft && state.grounded && speed > 0) state.velocity.addScaledVector(bodyForward, -Math.min(controls.gear.hold * dt, speed));
    if (surge && !craft) state.velocity.addScaledVector(bodyForward, surge.power * clamp((maxSpeed + surge.speed - speed) / 3, 0, 1) * dt);
    if (controls.boost) state.velocity.addScaledVector(bodyForward, controls.boost * dt);
    state.velocity.clampLength(0, 90); state.angular.clampLength(0, 12);

    // Move the centre of mass, then the box: a fast step is swept first so nothing is crossed.
    const shape = body.collider(0).shape;
    // Vehicles touch with all of themselves further down, not only with the box that meets the world.
    const solid = near.length ? (c: RAPIER.Collider) => (!filter || filter(c)) && !near.some(n => n.vehicle.userData.rigidBody === c.parent()) : filter;
    v2.copy(state.velocity).multiplyScalar(dt);
    let crash = 0;
    if (v2.lengthSq() > 0.0064) {
      origin.copy(rig.chassis).applyQuaternion(state.rotation).add(state.position);
      const hit = world.castShape(origin, state.rotation, v2, shape, 0, 1, false, SOLID, undefined, skip, body, solid);
      // Leave it slightly inside: the contact below answers with the real point and normal.
      if (hit && set(v3, hit.normal1).dot(state.velocity) < -0.5) v2.multiplyScalar(Math.min(1, hit.time_of_impact + 0.02 / v2.length()));
    }
    com.add(v2);
    const angle = state.angular.length() * dt;
    if (angle > 1e-9) state.rotation.premultiply(q1.setFromAxisAngle(v1.copy(state.angular).normalize(), angle)).normalize();
    state.position.copy(com).sub(v1.copy(rig.com).applyQuaternion(state.rotation));
    let resting = false;
    // Characters and other kinematic things pass under a wing as before: it is for walls and ground.
    const around = rig.contacts.length ? (c: RAPIER.Collider) => !c.parent()?.isKinematic() && (!solid || solid(c)) : solid;
    const parts = state.downTime > 0.8 && props.autoStabilize !== false ? 0 : rig.contacts.length;
    for (let round = 0; round < 3; round++) {
      let touched = false;
      for (let part = -1; part < parts; part++) {
      const box = part < 0 ? shape : rig.contacts[part].shape;
      origin.copy(part < 0 ? rig.chassis : rig.contacts[part].at).applyQuaternion(state.rotation).add(state.position);
      world.intersectionsWithShape(origin, state.rotation, box, other => {
        const contact = other.contactShape(box, origin, state.rotation, 0);
        // Two faces that only graze have no reliable direction to push: it could send a heavy vehicle sideways on flat ground.
        if (!contact || contact.distance > -1e-4) return true;
        const n = set(new THREE.Vector3(), contact.normal1), prop = other.parent(), dynamic = prop?.isDynamic() ? prop : null;
        touched = true;
        if (n.dot(up) > 0.5) resting = true;
        arm.copy(contact.point2 as THREE.Vector3).sub(com);
        this.pointVelocity(state, arm, other, relative);
        const into = -relative.dot(n);
        const wall = other as any;
        if (wall.isTronWall) vehicle.userData.recentTronCollision = { collider: other, ownerBike: wall.ownerBike, segMid: wall.segMid, hitPos: new THREE.Vector3().copy(contact.point1 as THREE.Vector3), normal: n.clone(), time: performance.now() / 1000 };
        if (into > 0) {
          const soft = part >= 0 && bodyUp.dot(up) < 0.6;
          if (!dynamic && !soft) crash = Math.max(crash, into);
          const j = into * (soft ? 1 : 1.12) / (this.give(state, n, arm) + (dynamic ? 1 / Math.max(dynamic.mass(), 0.1) : 0));
          across.copy(relative).addScaledVector(n, into);
          const scrape = across.length(), friction = scrape > 1e-4 ? Math.min(j * 0.3, scrape / this.give(state, across.divideScalar(scrape), arm)) : 0;
          v1.copy(n).multiplyScalar(j).addScaledVector(across, -friction);
          this.push(state, v1, arm);
          if (!soft) this.note(Math.min(into, j / rig.mass), other, contact.point1 as THREE.Vector3, n);
          if (dynamic) dynamic.applyImpulseAtPoint(v1.negate(), contact.point1, true);
        }
        const out = Math.min(0.25, -contact.distance + 0.001) * (dynamic ? 0.3 : 1);
        state.position.addScaledVector(n, out); com.addScaledVector(n, out); origin.addScaledVector(n, out);
        return true;
      }, SOLID, undefined, skip, body, part < 0 ? solid : around);
      }
      if (!touched) break;
    }
    for (const other of near) crash = Math.max(crash, this.bump(state, other));

    // Lying on its side or roof: it gets up by itself, or waits to be helped.
    const standing = touching >= Math.min(3, rig.wheels.length) && bodyUp.dot(down) > 0.5;
    if (resting && !standing && bodyUp.dot(up) < 0.6 && state.velocity.lengthSq() < 9) state.downTime += dt;
    else if (standing) { state.downTime = 0; vehicle.userData.vehicleToppled = false; }
    if (state.downTime > 0.8) {
      if (props.autoStabilize !== false) this.righten(vehicle, state, up, 2.6 * dt, skip, filter);
      else vehicle.userData.vehicleToppled = true;
    }
    const still = (touching === rig.wheels.length || state.craft.wet > 0.4) && state.velocity.lengthSq() < 0.0016 && state.angular.lengthSq() < 0.0016 && !state.wheels.some(o => o.ground?.parent() && !o.ground.parent()!.isFixed());
    state.stillTime = still && wasGrounded ? state.stillTime + dt : 0;
    if (state.stillTime > 0.4) { state.velocity.set(0, 0, 0); state.angular.set(0, 0, 0); }
    if (crash > CRASH_SPEED && state.crashLatch === 0) { state.crashLatch = 0.6; return true; }
    return false;
  }

  /** Turns it upright a little, rising so its wheels clear the floor. False if something is in the way. */
  private righten(vehicle: THREE.Object3D, state: State, up: THREE.Vector3, angle: number, skip?: RAPIER.Collider, filter?: (c: RAPIER.Collider) => boolean) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(state.rotation).projectOnPlane(up);
    if (forward.lengthSq() < 0.01) forward.set(1, 0, 0).applyQuaternion(state.rotation).cross(up);
    forward.normalize();
    const target = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(forward.clone().cross(up).normalize(), up, forward.clone().negate()));
    const rotation = state.rotation.clone().rotateTowards(target, angle), size = vehicle.userData.originalScale, position = state.position.clone();
    const needed = ['x', 'y', 'z'].reduce((sum, axis, i) => sum + Math.abs(new THREE.Vector3().setComponent(i, 1).applyQuaternion(rotation).dot(up)) * size[axis] / 2, 0);
    const floor = this.world.castRay(new RAPIER.Ray(position, up.clone().negate()), needed + 0.3, true, SOLID, undefined, skip, state.body, filter);
    if (floor) position.addScaledVector(up, clamp(needed + 0.02 - floor.timeOfImpact, 0, 0.12));
    const at = state.rig.chassis.clone().applyQuaternion(rotation).add(position);
    if (this.world.intersectionWithShape(at, rotation, state.body.collider(0).shape, SOLID, undefined, skip, state.body, filter)) {
      // Lift on its own first; the next step tries the turn again.
      state.velocity.addScaledVector(up, 0.4);
      return false;
    }
    state.position.copy(position); state.rotation.copy(rotation);
    state.velocity.set(0, 0, 0); state.angular.set(0, 0, 0);
    return true;
  }

  rightBike(vehicle: THREE.Object3D, excluded?: RAPIER.Collider) {
    const state = this.state(vehicle, 0, 0), up = vehicleUp(vehicle), position = vehicle.position.clone(), rotation = vehicle.quaternion.clone();
    state.position.copy(position); state.rotation.copy(rotation);
    for (let i = 0; i < 40; i++) if (!this.righten(vehicle, state, up, Math.PI / 24, excluded)) {
      state.position.addScaledVector(up, 0.08);
      if (state.position.distanceTo(position) > 2.5) { this.reset(vehicle, [0, 0, 0]); return false; }
    }
    vehicle.position.copy(state.position); vehicle.quaternion.copy(state.rotation);
    state.body.setTranslation(state.position, true); state.body.setRotation(state.rotation, true);
    vehicle.userData.vehicleToppled = false;
    this.reset(vehicle, [0, 0, 0]);
    return true;
  }
}
