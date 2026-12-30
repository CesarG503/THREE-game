import { VehicleFeedback } from './VehicleFeedback';
import { vehicleHudSelection } from './vehicleHudSelection';
import { keyName, GEAR_KEYS, OPERATION_KEYS, USE_NAMES, vehicleComfort, vehicleSignalKey } from './vehicleComfort';
import { validTrail } from './vehicleMotions';
import { engineAllows, engineOn, holdsExit, leaveWheel, operationNotice, operationOf, parked, receiveOperation, shareOperation, tickOperation, toggleEngine, toggleParking, validOperation } from './vehicleOperation';
import { isTextInput } from '../input/keyboardGuards';
import type { PadState } from '../input/InputManager';
import { VehicleEvents } from './vehicleEvents';
import { byKind } from '../map/byKind';
import { motorbikeBodies, MotorbikePhysics, type BikeControls } from './MotorbikePhysics';
import { VehicleDamageEffects } from './VehicleDamageEffects';
import { VehicleDurability, isMotorbikeBroken } from './VehicleDurability';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { consumeFuel } from '../items/Fuel';
import { normalizeMotorbikeSettings, MAX_PASSENGER_YAW } from './MotorbikeSettings';
import { RiderPose } from './RiderPose';
import { VehicleFall } from './VehicleFall';
import { massFactor, VEHICLE_LIMITS, VEHICLE_SEATS, type VehicleLink } from '../../../server/shared/vehicleContract';
import { decidedSeats, isVehicleSeat, resolveVehicleSeats, type VehicleSeat } from './VehicleSeats';
import { WaterSurfaces } from './WaterSurfaces';
import { freeSeat, seatFrom, isOccupied, isRigid, vehicleBlocker, vehicleFamily, seatField, seatPose, seatTurn, seatPosition, seatFrame, vehicleDefinition, vehicleNoun, vehicleSeats } from './vehicleDefinition';
import { WheeledPhysics, type Neighbour, type VehicleHit } from './WheeledPhysics';
import { VehicleBoost } from './VehicleBoost';
import { VehicleBody, lampsFromState, validLampState } from './VehicleBody';
import type { VehicleLamps } from './vehicleParts';
import type { VehicleVisual } from './VehicleModel';
import { linkSources, validLinkControls, type LinkControls, type LinkValues, type VehicleLinkState } from './vehicleLinks';
import { hasHorn, virtualRevs } from './VehicleAudio';
import { VehicleGears } from './VehicleGears';
import { normalizeImpact } from '../../../server/shared/vehicleGameplay';
import type { MotorbikeVisual } from './MotorbikeModel';
import { advanceVehicleGravity, beginVehicleGravity, vehicleGravity, vehicleHeading, vehicleUp, receiveVehicleGravity, syncVehicleGravity } from './VehicleGravity';
import { getGravityQuaternion } from '../utils/GravityOrientation';
import { TireTrackManager } from './TireTrackManager';
import { SpeedLinesEffect } from './SpeedLinesEffect';
import { VehicleShaders } from './vehicleShaders';
import { VehicleSpeedTrails } from './VehicleSpeedTrails';
import { VehicleTronWall } from './VehicleTronWall';
import { VehicleStuntTracker } from './VehicleStuntTracker';

const FORWARD = new THREE.Vector3(0, 0, -1);

/** Physical model-nose heading from local -Z, independent of signed travel speed. */
export function getMotorbikeHeading(bike: THREE.Object3D): number {
  return vehicleHeading(bike);
}

/** Metres its body reaches beyond that of a motorcycle or a buggy: one gets on a plane next to its cabin, not to its centre. */
const reachOf = (bike: THREE.Object3D) => { const chassis = vehicleDefinition(bike)?.chassis.size; return chassis ? Math.max(0, Math.max(chassis[0], chassis[2]) / 2 - 1.5) : 0; };
/** Metres to the side of a big body, plus what separates a rider from a small one: next to a dragon's leg one is next to the dragon, however high its middle is. */
const besideOf = (bike: THREE.Object3D, from: THREE.Vector3) => {
  const chassis = reachOf(bike) > 0 ? vehicleDefinition(bike)?.chassis : null; if (!chassis) return Infinity;
  const at = from.clone().sub(bike.position).applyQuaternion(bike.quaternion.clone().invert()), out = (v: number, i: number) => Math.max(0, Math.abs(v - chassis.center[i]) - chassis.size[i] / 2);
  return Math.hypot(out(at.x, 0), out(at.y, 1), out(at.z, 2)) + 1.2;
};

export class VehicleSystem {
  mounted: MotorbikeVisual | null = null;
  lastDriven: MotorbikeVisual | null = null;
  seat: VehicleSeat | null = null;
  get isDriver() { return this.mounted !== null && this.seat === 'driver'; }
  get isPassenger() { return this.mounted !== null && this.seat !== null && this.seat !== 'driver'; }
  get passengerRecovery() { return this.isPassenger && this.recoverySensors.has(this.mounted!); }
  private get playerId(): string { return this.game.networkManager?.playerId || 'local'; }
  speed = 0;
  private verticalSpeed = 0;
  private steering = 0;
  private lean = 0;
  private grounded = true;
  private wasJumpDown = false;
  private jumpCooldown = 0;
  private vehicleJetpackActive = false;
  private vehicleJetpackVFX = 'Humo y Fuego';
  private padContacts = new WeakMap<MotorbikeVisual, Map<THREE.Object3D, { inside: boolean; cooldown: number }>>();
  private damageEffects: VehicleDamageEffects;
  private projectileHits = new WeakMap<object, Set<MotorbikeVisual>>();
  private durability: VehicleDurability;
  private controller: RAPIER.KinematicCharacterController;
  private pose = new RiderPose();
  private bikePhysics: MotorbikePhysics;
  readonly wheeled: WheeledPhysics;
  private fall = new VehicleFall();
  private coasting = new Map<MotorbikeVisual, { speed: number; verticalSpeed: number; local: boolean }>();
  private wasSensor = false;
  private recoverySensors = new WeakMap<MotorbikeVisual, boolean>();
  private hud: HTMLDivElement | null = null;
  private fuelBar: HTMLProgressElement | null = null;
  private readout: HTMLDivElement | null = null;
  private lastRiderPosition = new THREE.Vector3();
  private lastBikeYaw = 0;
  private lastSeatSwitchTime = 0;
  private remoteMotionSamples = new WeakMap<MotorbikeVisual, { state: any; age: number }>();
  tireTracks: TireTrackManager;
  speedLines: SpeedLinesEffect;
  speedTrails: VehicleSpeedTrails;
  private shaders: VehicleShaders;
  private beforeDraw?: () => void;
  private prepare: (renderer: THREE.WebGLRenderer, camera: THREE.Camera) => void;
  tronWalls: VehicleTronWall;
  stunts: VehicleStuntTracker;
  readonly feedback: VehicleFeedback;
  readonly water: WaterSurfaces;
  readonly boost = new VehicleBoost();
  readonly body: VehicleBody;
  /** When each vehicle was last told to the others after a push. */
  private pushSent = new WeakMap<MotorbikeVisual, number>();
  isSkidding = false;
  private braking = false;
  private signalKeys = new Set<string>();
  private signalEvents = new AbortController();
  private lightEvent: KeyboardEvent | null = null;
  private signalHeld = new Set<string>();
  /** The gamepad as read this frame, only while on board. */
  private pad: PadState | null = null;
  readonly gears = new VehicleGears();
  private turboLatch = false;
  private turboWas = false;
  private vehicleEvents = new VehicleEvents(signal => { this.game.actorSystem?.shareVehicleSignal(signal); this.game.emitSignal?.(signal); }, vehicle => {
    const driving = vehicle === this.mounted && this.isDriver;
    return { lights: driving && this.body.wanted, turbo: driving && !!this.boost.of(vehicle) && this.boost.state(vehicle).active, doors: this.body.heldDoors(vehicle).length };
  });
  private playerSeats = (bike: THREE.Object3D) => VEHICLE_SEATS.map(seat => bike.userData[seatField(seat)] ?? '');

  constructor(private game: any) {
    this.speedLines = new SpeedLinesEffect(game);
    this.damageEffects = new VehicleDamageEffects(game.sceneManager?.scene ?? game.scene ?? new THREE.Scene());
    this.durability = new VehicleDurability(game, bike => this.damageEffects.hit(bike));
    this.bikePhysics = new MotorbikePhysics(game.world);
    this.wheeled = new WheeledPhysics(game.world);
    this.controller = game.world.createCharacterController(0.025);
    this.controller.enableSnapToGround(0.3);
    this.controller.setMaxSlopeClimbAngle(Math.PI / 4);
    this.controller.setMinSlopeSlideAngle(Math.PI / 3);
    const scene = game.sceneManager?.scene ?? game.scene ?? new THREE.Scene();
    this.tireTracks = new TireTrackManager(scene);
    this.speedTrails = new VehicleSpeedTrails(scene);
    this.shaders = new VehicleShaders(scene, this.tireTracks.material(1), game.sceneManager?.heldBack);
    this.beforeDraw = game.sceneManager?.addRenderUpdater?.(() => this.shaders.before(this.bikes, this.mounted));
    this.prepare = (renderer, camera) => { const { polygonModelSkin: skin, glbModel } = game.character ?? {}; const bikes = this.bikes; this.shaders.drew(renderer, camera, bikes, skin?.model ?? glbModel?.model); this.feedback.audio.warm(bikes); };
    game.sceneManager?.afterDraw?.add(this.prepare);
    this.tronWalls = new VehicleTronWall(scene, game.world, game);
    this.stunts = new VehicleStuntTracker(this.game);
    this.feedback = new VehicleFeedback(game, scene);
    this.body = new VehicleBody(scene, this.playerSeats);
    this.feedback.gearsOf = (vehicle, dt, speed, throttle) => { const props = vehicle.userData.logicProperties; return this.gears.follow(vehicle, dt, speed, props?.maxSpeed ?? 22, props?.reverseSpeed ?? 6, throttle); };
    this.feedback.heard = vehicle => ({ on: engineOn(vehicle, vehicle === this.mounted && this.isDriver || !!vehicle.userData.vehicleDriver), horn: vehicle === this.mounted && this.isDriver ? this.horn : !!vehicle.userData.vehicleDriver && vehicle.userData.vehicleLinkRemote?.horn === true });
    this.bindSignalKeys();
    this.wheeled.surfaceGrip = this.feedback.surfaces.grip;
    this.water = new WaterSurfaces(() => scene.children, () => game.proceduralTerrain);
    this.wheeled.water = this.water.heightAt;
    this.wheeled.neighbours = (vehicle, reach) => this.neighbours(vehicle as MotorbikeVisual, reach);
    if (typeof document !== 'undefined') {
      this.hud = document.createElement('div');
      this.hud.id = 'motorbike-hud';
      this.hud.style.cssText = 'display:none;position:fixed;bottom:145px;left:50%;transform:translateX(-50%);max-width:90vw;padding:12px 18px;border:1px solid #43d9d066;border-radius:12px;background:#10212ee8;color:#eefaff;text-align:center;font:13px system-ui;pointer-events:none;z-index:100';
      this.readout = document.createElement('div');
      this.fuelBar = document.createElement('progress');
      this.fuelBar.setAttribute('aria-label', 'Combustible de la motocicleta');
      this.fuelBar.style.cssText = 'display:block;width:100%;height:9px;margin-top:9px;accent-color:#43d9d0';
      this.hud.append(this.readout, this.fuelBar);
      document.body.appendChild(this.hud);
    }
  }

  private bindSignalKeys() {
    if (typeof document !== 'undefined' && typeof window !== 'undefined') {
      const signal = this.signalEvents.signal;
      document.addEventListener('keydown', event => {
        if (event.code === vehicleComfort().lightsKey) this.lightEvent = event;
        const input = this.game.inputManager;
        if (!this.isDriver || !input?.enabled || input.isPaused || this.paused || this.game.interaction?.blocksScene ||
            (input.movementCheckCallback ? input.movementCheckCallback() : input.uiCheckCallback?.()) || isTextInput(event.target) || isTextInput(document.activeElement) || event.ctrlKey || event.metaKey || event.altKey) return;
        // The existing game handler owns plain L; only its modified form is handled here.
        if (event.code === vehicleComfort().lightsKey && !event.shiftKey) { this.signalHeld.add(event.code); return; }
        if (event.repeat && !this.signalKeys.has(event.code)) return;
        if (this.signalKey(event.code, true, event.shiftKey)) { event.preventDefault(); event.stopImmediatePropagation(); }
      }, { capture: true, signal });
      document.addEventListener('keyup', event => { this.signalKey(event.code, false, event.shiftKey); if (event.code === this.lightEvent?.code) this.lightEvent = null; }, { capture: true, signal });
      window.addEventListener('blur', () => this.releaseSignalKeys(), { signal });
      const looking = () => !!this.mounted && !!document.pointerLockElement && !this.paused && !this.game.interaction?.blocksScene;
      document.addEventListener('mousemove', event => { if (looking()) this.feedback.glance(event.movementX || 0, event.movementY || 0); }, { signal });
      // What is pointed at in the cabin answers to the click; anything else keeps meaning what it meant.
      document.addEventListener('mousedown', event => { if (event.button === 0 && looking() && this.pressControl(0, 0)) { event.preventDefault(); event.stopImmediatePropagation(); } }, { capture: true, signal });
      document.addEventListener('mouseup', event => { if (event.button === 0) this.releaseControl(); }, { capture: true, signal });
    }
  }

  private get bikes(): MotorbikeVisual[] {
    return byKind(this.game.sceneManager.scene.children, 'motorbike', this.game.animationFrameId) as MotorbikeVisual[];
  }
  private physicsOf(bike: MotorbikeVisual): MotorbikePhysics | WheeledPhysics { return isRigid(bike) ? this.wheeled : this.bikePhysics; }
  private get paused() {
    return !this.game.inputManager.enabled || this.game.cameraController?.isUIOpen || this.game.cameraController?.isPaused;
  }
  nearest(): MotorbikeVisual | null {
    const character = this.game.character;
    if (character.isDead || this.paused || this.fall.active) return null;
    const position = character.getPosition();
    let nearest: MotorbikeVisual | null = null;
    let distance = 9;
    for (const bike of this.bikes) {
      // Distance first: with thirty parked vehicles nearly all of them end here.
      const { x, y, z } = bike.position, below = y - position.y;
      let away = position.distanceTo(bike.position);
      // Characters walk along the bottom of a lake: from there one still gets back on the boat overhead.
      if (away < 16 && below > 0 && vehicleDefinition(bike)?.controller === 'boat' && this.water.heightAt(position.x, y, position.z) !== null) away = Math.hypot(position.x - x, position.z - z);
      const candidate = Math.max(0, Math.min(away - reachOf(bike), besideOf(bike, position))) ** 2;
      if (candidate >= distance || !bike.visible || bike.userData.invisible || !bike.userData.rigidBody?.isValid()) continue;
      if (this.recoverySensors.has(bike) || !freeSeat(bike)) continue;
      // Interacting through a wall should not mount a vehicle.
      const origin = position.clone().add(character.getGravityUpVector().multiplyScalar(0.8));
      const direction = bike.position.clone().sub(origin);
      const hit = this.game.world.castRay(new RAPIER.Ray(origin, direction.normalize()), origin.distanceTo(bike.position), true,
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, character.collider, bike.userData.rigidBody);
      if (hit) continue;
      nearest = bike;
      distance = candidate;
    }
    return nearest;
  }

  nearestMountHoldTime(): number | null {
    const bike = this.nearest();
    if (!bike) return null;
    bike.userData.logicProperties = Object.assign(bike.userData.logicProperties ?? {}, normalizeMotorbikeSettings(bike.userData.logicProperties));
    return bike.userData.logicProperties.holdTime;
  }

  interact(): boolean {
    if (this.game.checkpointSystem?.recovery?.active) return false;
    if (this.mounted) {
      this.dismount();
      return true;
    }
    const bike = this.nearest();
    if (!bike) return false;
    const character = this.game.character;
    if (character.getGravityUpVector().dot(vehicleUp(bike)) < 0.99 || this.game.gravityQteActive) return false;
    if (bike.userData.vehicleToppled) {
      if (isOccupied(bike)) return false;
      if (!this.physicsOf(bike).rightBike(bike, character.collider)) {
        this.show(`No hay espacio para enderezar ${vehicleNoun(bike)}.`);
        return false;
      }
      this.startCoasting(bike, 0, 0, true);
      bike.userData.vehicleMotion = { speed: 0, verticalSpeed: 0, lean: 0 };
      this.game.broadcastObjectUpdate?.(bike);
      if (this.game.networkManager?.isConnected) this.game.networkManager.sendPlayerAction('motorbikePark', this.networkStateFor(bike, 0, 0, 0, 0));
      this.vehicleEvents.fire(bike, 'recovered');
      this.show('Listo, de pie · Pulsa F otra vez para subir');
      return true;
    }
    if (operationOf(bike)?.doors === 'manual' && !isOccupied(bike) && !isMotorbikeBroken(bike.userData.logicProperties)) {
      const seat = seatFrom(bike, character.getPosition().clone().sub(bike.position).applyQuaternion(bike.quaternion.clone().invert())), door = seat && vehicleDefinition(bike)!.doors?.find(d => d.seat === seat);
      if (door && !this.body.heldDoors(bike).includes(door.id)) {
        this.vehicleEvents.watch(bike);
        this.body.setDoor(bike, door.id, true);
        this.vehicleEvents.check(bike);
        if (this.game.networkManager?.isConnected) this.game.networkManager.sendPlayerAction('motorbikePark', this.networkStateFor(bike, 0, 0, 0, 0));
        this.game.showToast?.('Puerta abierta · F para subir');
        return true;
      }
    }
    return this.mountBike(bike);
  }

  // Spawn assignment names the exact vehicle. Never interact with another
  // player's nearest motorcycle or rely on the proximity/hold UI here.
  mountAtSpawn(bike: MotorbikeVisual) {
    if (!bike?.userData.rigidBody?.isValid() || this.mounted || !bike.visible ||
        isOccupied(bike) || this.game.character.isDead) return false;
    this.fall.reset(this.game.character);
    return this.mountBike(bike);
  }

  forgetSpawnBike(bike: MotorbikeVisual) {
    if (this.mounted === bike) this.dismount(true, false, true);
    if (this.lastDriven === bike) this.lastDriven = null;
    this.coasting.delete(bike);
    this.tronWalls.clearBike(bike);
    this.endBikeTracks(bike);
  }

  private mountBike(bike: MotorbikeVisual) {
    const character = this.game.character;
    if (isMotorbikeBroken(bike.userData.logicProperties)) {
      this.show('Averiado · Durabilidad 0');
      return false;
    }
    const blocked = vehicleBlocker(bike);
    if (blocked) {
      this.show(blocked);
      return false;
    }
    const settings = normalizeMotorbikeSettings(bike.userData.logicProperties);
    const seat = seatFrom(bike, character.getPosition().clone().sub(bike.position).applyQuaternion(bike.quaternion.clone().invert()));
    if (!seat) {
      this.show('No quedan asientos libres.');
      return false;
    }
    this.vehicleEvents.watch(bike);
    this.mounted = bike;
    this.body.resetControls(); this.releaseSignalKeys();
    this.game.cameraController?.setCollisionIgnoreRoot?.(bike); // the camera arm must not hit the bike it follows
    this.lastSeatSwitchTime = Date.now();
    this.seat = seat;
    if (this.isDriver) this.lastDriven = bike;
    bike.userData.logicProperties = Object.assign(bike.userData.logicProperties ?? {}, settings);
    bike.userData[seatField(seat)] = this.playerId;
    bike.userData.rigidBody.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    const motion = this.coasting.get(bike);
    this.speed = motion?.speed ?? bike.userData.vehicleMotion?.speed ?? 0;
    this.verticalSpeed = motion?.verticalSpeed ?? bike.userData.vehicleMotion?.verticalSpeed ?? 0;
    if (this.isDriver) this.coasting.delete(bike);
    this.steering = this.lean = 0;
    this.grounded = true;
    this.wasJumpDown = false;
    this.jumpCooldown = 0;
    this.vehicleJetpackActive = false;
    this.wasSensor = character.collider.isSensor();
    character.collider.setSensor(true);
    character.isFlying = character.isClimbing = character.isUsingJetpack = character.isSuperman = false;
    character.verticalVelocity = 0;
    character.momentum.set(0, 0, 0);
    character.isMounted = true;
    this.lastBikeYaw = getMotorbikeHeading(bike);
    if (!this.isPassenger) this.game.cameraController?.setYawConstraint?.(null);
    this.feedback.mount(bike, seat);
    this.game.playerConfigManager?.refreshRoleCamera?.();
    character.polygonModelSkin?.update?.(0, false);
    this.syncRider(0);
    this.sendSeat();
    this.vehicleEvents.fire(bike, 'mount');
    this.vehicleEvents.check(bike);
    return true;
  }

  switchSeat(): boolean {
    if (!this.mounted || this.paused || this.game.character.isDead) return false;
    const now = Date.now();
    if (now - this.lastSeatSwitchTime < 250) return false;
    const bike = this.mounted;
    const seats = vehicleSeats(bike), from = seats.indexOf(this.seat!);
    if (seats.length < 2) {
      this.show('Este vehículo tiene un solo asiento activo.');
      return false;
    }
    const target = [...seats.slice(from + 1), ...seats.slice(0, from)].find(seat => !bike.userData[seatField(seat)]);
    if (!target) {
      this.show('Los otros asientos están ocupados. F: bajar');
      return false;
    }
    const wasDriver = this.isDriver;
    this.vehicleEvents.watch(bike);
    this.body.resetControls(); this.releaseSignalKeys();
    this.lastSeatSwitchTime = now;
    delete bike.userData[seatField(this.seat!)];
    this.pose.reset(this.game.character);
    this.seat = target;
    if (this.isDriver) this.lastDriven = bike;
    if (this.isPassenger) this.game.hud?.updateVehicle?.(null);
    bike.userData[seatField(target)] = this.playerId;
    if (this.isDriver) {
      this.game.cameraController?.setYawConstraint?.(null);
      const motion = this.coasting.get(bike);
      this.speed = motion?.speed ?? this.speed;
      this.verticalSpeed = motion?.verticalSpeed ?? this.verticalSpeed;
      this.coasting.delete(bike);
    } else if (wasDriver) {
      this.lastBikeYaw = getMotorbikeHeading(bike);
      this.startCoasting(bike, this.speed, this.verticalSpeed, true);
      this.endBikeTracks(bike);
      this.isSkidding = false;
    }
    this.feedback.mount(bike, target);
    this.steering = this.lean = 0;
    this.wasJumpDown = Boolean(this.game.inputManager?.keys?.jump);
    this.syncRider(0);
    this.sendSeat();
    this.vehicleEvents.fire(bike, 'seat');
    this.vehicleEvents.check(bike);
    return true;
  }

  private sendSeat() {
    if (this.game.networkManager?.isConnected) {
      this.game.networkManager.sendPlayerAction('motorbikeSeat', this.getNetworkState());
    }
  }

  private findExit(): THREE.Vector3 | null {
    const bike = this.mounted!;
    const character = this.game.character;
    const dims = bike.userData.originalScale;
    const definition = vehicleDefinition(bike), own = definition?.seats.find(entry => entry.id === this.seat)?.exit;
    const chosen = own && definition ? [new THREE.Vector3(own[0] * dims.x / definition.size[0], own[1] * dims.y / definition.size[1], own[2] * dims.z / definition.size[2])] : [];
    // Nobody swims: from a boat one steps onto a dock or the shore, unless it is out of fuel or broken.
    const props = bike.userData.logicProperties, afloat = definition?.controller === 'boat' && props.consumableUse > 0 && !isMotorbikeBroken(props);
    const up = vehicleUp(bike), frame = vehicleGravity(bike).frame, down = up.clone().negate();
    const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)].map(axis => axis.applyQuaternion(bike.quaternion));
    const right = axes[0].clone().projectOnPlane(up);
    if (right.lengthSq() < 1e-6) right.crossVectors(up, axes[2]);
    right.normalize();
    const back = new THREE.Vector3().crossVectors(right, up).normalize();
    const extent = (direction: THREE.Vector3) => axes.reduce((sum, axis, i) => sum + Math.abs(axis.dot(direction)) * [dims.x, dims.y, dims.z][i] / 2, 0);
    const x = extent(right) + 0.85, z = extent(back) + 0.85, height = extent(up);
    const offsets = (extra: number) => [right.clone().multiplyScalar(x + extra), right.clone().multiplyScalar(-x - extra), back.clone().multiplyScalar(z + extra), back.clone().multiplyScalar(-z - extra), ...[1, -1].flatMap(sx => [1, -1].map(sz => right.clone().multiplyScalar(sx * (x + extra)).addScaledVector(back, sz * (z + extra))))];
    const candidates = [...chosen.map(offset => offset.applyQuaternion(bike.quaternion)), ...offsets(0), ...offsets(0.8)];
    const reference = bike.position.clone().addScaledVector(up, -height);
    let fallback: THREE.Vector3 | null = null, smallestDrop = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const origin = bike.position.clone().add(candidates[i]).addScaledVector(up, 2);
      const floor = this.game.world.castRayAndGetNormal(new RAPIER.Ray(origin, down), height + 5, true,
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, character.collider, bike.userData.rigidBody);
      if (!floor || floor.normal.x * up.x + floor.normal.y * up.y + floor.normal.z * up.z < 0.7) continue;
      const ground = origin.clone().addScaledVector(up, -floor.timeOfImpact);
      const drop = reference.clone().sub(ground).dot(up);
      if (drop >= 3 || drop < -0.6) continue;
      const wet = afloat ? this.water.heightAt(ground.x, ground.y, ground.z) : null;
      if (wet !== null && wet > ground.y + 0.6) continue;
      const position = ground.clone().addScaledVector(up, Math.max(0, character.capsuleHalfHeight + character.capsuleRadius - character.capsuleCenterOffset) + 0.05);
      const center = position.clone().addScaledVector(up, character.capsuleCenterOffset);
      const blocked = this.game.world.intersectionWithShape(center, frame, character.collider.shape,
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, character.collider);
      if (blocked) continue;
      // Sweep from the vehicle at floor level so a thin wall cannot be crossed.
      const start = center.clone().add(bike.position).sub(ground).addScaledVector(up, -bike.position.clone().sub(ground).dot(up));
      const travel = center.clone().sub(start);
      const obstruction = this.game.world.castShape(start, frame, travel, character.collider.shape, 0, 1, false,
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, character.collider, bike.userData.rigidBody);
      if (obstruction) continue;
      if (i < chosen.length || drop <= 0.35) return position;
      if (drop < smallestDrop) { fallback = position; smallestDrop = drop; }
    }
    if (fallback) return fallback;
    return null;
  }

  dismount(force = false, crashed = false, removing = false): boolean {
    if (!this.mounted) return false;
    const bike = this.mounted;
    const character = this.game.character;
    if (!force && !character.isDead && holdsExit(bike, this.speed)) { this.game.showToast?.('Detené el vehículo para bajar.'); return false; }
    const exit = removing || (force && !crashed && (character.isDead || !bike.parent || !bike.userData.rigidBody?.isValid())) ? null : this.findExit();
    if (!force && !exit) {
      const { medium } = vehicleFamily(bike);
      this.show(medium === 'water' ? 'Acercate a un muelle o a la orilla para bajar.' : medium === 'air' && !this.grounded ? 'Aterrizá para poder bajar.' : `No hay espacio libre para bajar. Mueve ${vehicleNoun(bike)} e intenta de nuevo.`);
      return false;
    }
    this.vehicleEvents.watch(bike);
    if (this.isDriver) leaveWheel(bike);
    const finalState = this.getNetworkState();
    const props = normalizeMotorbikeSettings(bike.userData.logicProperties);
    const exitSpeed = this.speed;
    const velocity = this.physicsOf(bike).velocity(bike) ?? new THREE.Vector3(0, 0, -exitSpeed).applyQuaternion(bike.quaternion);
    this.physicsOf(bike).releaseRider(bike, character.collider);
    const field = seatField(this.seat!);
    if (bike.userData[field] === this.playerId) delete bike.userData[field];
    if (!removing && !bike.userData.vehicleDriver) this.startCoasting(bike, exitSpeed, this.verticalSpeed, !isOccupied(bike));
    if (!removing && finalState && this.game.networkManager?.isConnected) {
      this.game.networkManager.sendPlayerAction('motorbikePark', finalState);
    }
    if (!bike.userData.vehicleDriver) bike.animateMotorbike?.(0, 0, 0);
    this.endBikeTracks(bike);
    this.isSkidding = false;
    this.speedLines.reset();
    this.mounted = null;
    this.body.resetControls(); this.releaseSignalKeys();
    this.game.cameraController?.setCollisionIgnoreRoot?.(null);
    this.game.hud?.updateVehicle?.(null);
    this.seat = null;
    character.isMounted = false;
    this.game.cameraController?.setVehicleSurfaceRotation?.(null);
    if (character.collider?.isValid()) character.collider.setSensor(this.wasSensor);
    if (exit && character.rigidBody?.isValid()) {
      character.rigidBody.setTranslation(exit, true);
      character.rigidBody.setNextKinematicTranslation(exit);
    }
    character.verticalVelocity = 0;
    character.momentum.set(0, 0, 0);
    this.pose.reset(character);
    character.updateModelVisuals();
    if (props.dismountPenaltyEnabled && !character.isDead && (crashed || (!force && Math.abs(exitSpeed) * 3.6 >= props.dismountFallSpeed))) {
      this.fall.start(character, velocity, this.game.sceneManager?.scene);
      const damage = character.maxHealth * props.dismountDamagePercent / 100;
      if (damage > 0) character.takeDamage(damage);
      if (character.isDead) this.fall.reset(character);
    }
    this.feedback.dismount();
    this.speed = this.lean = this.verticalSpeed = 0;
    this.grounded = true;
    this.wasJumpDown = false;
    this.jumpCooldown = 0;
    this.vehicleJetpackActive = false;
    character.isUsingJetpack = false;
    character.isSuperman = false;
    character.noPitchTilt = false;
    this.game.cameraController?.setYawConstraint?.(null);
    if (this.hud) this.hud.style.display = 'none';
    this.stunts?.handleDismount(crashed);
    this.game.playerConfigManager?.refreshRoleCamera?.();
    // A vehicle taken out of the map tells nothing.
    if (!removing) { this.vehicleEvents.fire(bike, 'dismount'); this.vehicleEvents.check(bike); }
    return true;
  }

  /** The lights the vehicles will have, before the first picture: added after it, everything is built again. */
  settleLights() { this.shaders.rush = true; this.body.update(this.bikes, 0, null, null, this.game.sceneManager?.camera); }
  /** Whether a vehicle beside whoever plays, or beside `at`, is still being prepared. */
  arriving(at: THREE.Vector3 | undefined = this.game.character?.getPosition?.()): boolean { return !!at && this.shaders.busy(at, this.bikes, 40); }
  /** The loading screen is over: from here on, one shader at a time. */
  settled() { this.shaders.rush = false; }
  prepareRecovery(carry: boolean) {
    if (this.isDriver) this.lastDriven = this.mounted;
    if (this.mounted && !carry) this.dismount(true);
    else if (this.mounted && this.isDriver) this.vehicleEvents.fire(this.mounted, 'recovered');
    this.fall.reset(this.game.character);
    this.speed = this.verticalSpeed = this.steering = this.lean = 0;
    this.vehicleJetpackActive = this.isSkidding = false;
    this.speedLines.reset();
    if (this.mounted) {
      this.tronWalls.clearBike(this.mounted);
      this.endBikeTracks(this.mounted);
      this.physicsOf(this.mounted).reset(this.mounted, [0, 0, 0]);
    }
  }

  moveRecoveryBike(bike: MotorbikeVisual, position: THREE.Vector3, rotation: THREE.Quaternion, dt: number, park = false, repair = false, landed = true) {
    const body = bike.userData.rigidBody;
    if (!bike.parent || !body?.isValid() || (park && isOccupied(bike))) return false;
    if (!park && (bike !== this.mounted || !this.isDriver)) return false;
    this.coasting.delete(bike);
    bike.userData.vehicleToppled = false;
    bike.userData.vehicleMotion = { speed: 0, verticalSpeed: 0, lean: 0 };
    bike.position.copy(position);
    bike.quaternion.copy(rotation);
    body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    body.setTranslation(position, true);
    body.setNextKinematicTranslation(position);
    body.setRotation(rotation, true);
    body.setNextKinematicRotation(rotation);
    const gravity = vehicleGravity(bike);
    gravity.frame.identity();
    gravity.orientation = "down";
    gravity.start = undefined;
    bike.updateMatrixWorld(true);
    if (repair && landed) this.durability.repairForRecovery(bike);
    if (!park) this.syncRider(dt);
    else if (landed) {
      this.physicsOf(bike).reset(bike, [0, 0, 0]);
      this.startCoasting(bike, 0, 0, true);
      this.game.networkManager?.sendPlayerAction?.("motorbikePark", this.networkStateFor(bike, 0, 0, 0, 0));
      this.vehicleEvents.fire(bike, 'recovered');
    }
    return true;
  }

  /** Returns true while the vehicle owns movement and avatar animation. */
  update(delta: number, recovering = false): boolean {
    // Preserve low-FPS time without feeding a large step to acceleration,
    // steering, fuel or jump logic. Cap tab-resume stalls to limit catch-up.
    const elapsed = Number.isFinite(delta) ? Math.min(0.25, Math.max(0, delta)) : 0;
    const steps = Math.max(1, Math.ceil(elapsed / 0.05));
    let controlsMovement = false;
    this.readPad(elapsed);
    for (let i = 0; i < steps; i++) controlsMovement = this.updateStep(elapsed / steps, recovering) || controlsMovement;
    this.body?.update(this.bikes, elapsed, this.mounted, this.isDriver ? this.ownLamps() : null, this.game.cameraController?.camera ?? this.game.sceneManager?.camera);
    this.updateLinks();
    this.updateVisualMotions(elapsed);
    this.reportEvents();
    this.feedback?.update(elapsed, this.game.cameraController?.camera, this.bikes.filter(bike => !(bike === this.mounted && this.isDriver) && (bike.userData.vehicleDriver || operationOf(bike)?.engine === 'manual' && engineOn(bike))));
    return controlsMovement;
  }

  /** Whoever drives a vehicle, or answers for a parked one, tells what changed. The others only take note. */
  private reportEvents() {
    for (const bike of this.bikes) {
      if (!vehicleDefinition(bike)?.events) continue;
      if (bike === this.mounted && this.isDriver || !bike.userData.vehicleDriver && this.durability.answers(bike)) this.vehicleEvents.check(bike);
      else this.vehicleEvents?.sync(bike);
    }
  }

  /** Buttons that act once, and the camera. What is held is read with the keys. */
  private readPad(dt: number) {
    const input = this.game.inputManager;
    if (this.paused) { if (this.pad) { this.pad = null; input.dropPad?.(); } return; }
    if (!this.mounted) {
      this.pad = null;
      const pad: PadState | null = input.pollPad?.() ?? null;
      if (pad?.pressed.exit && this.nearest()) this.interact();
      return;
    }
    const pad: PadState | null = this.pad = input.pollPad?.() ?? null;
    if (!pad) return;
    if (pad.pressed.exit) { this.interact(); if (!this.mounted) { this.pad = null; input.dropPad?.(); } return; }
    const camera = this.game.cameraController;
    if (camera && (pad.lookX || pad.lookY)) { const reach = 2.6 * dt / (camera.rotationSpeed || 0.004); camera.handleTouchLook?.(pad.lookX * reach, pad.lookY * reach); }
    if (pad.pressed.camera && !(camera?.cycleCameraCallback?.() ?? this.feedback.cycleCamera())) camera?.toggleCameraMode?.();
    if (pad.pressed.lights && this.isDriver) this.body.toggle(this.mounted);
    if (this.isDriver && (pad.pressed.gearUp || pad.pressed.gearDown)) this.gears.ask(this.mounted, pad.pressed.gearUp ? 1 : -1);
  }
  /** In the hands, as strong as the player lets the screen shake. */
  private rumble(strength: number) {
    const wanted = Math.min(1, strength) * vehicleComfort().shake;
    if (this.pad && wanted >= 0.06) this.game.inputManager.rumble?.(wanted);
  }
  /** Held, or one press on and another off, as each player likes. */
  private wantsTurbo(down: boolean) {
    if (vehicleComfort().turboMode !== 'toggle') return down;
    if (down && !this.turboWas) this.turboLatch = !this.turboLatch;
    this.turboWas = down;
    return this.turboLatch;
  }

  private updateStep(dt: number, recovering = false): boolean {

    const envConfig = this.game.environmentConfig;
    const fallDeathEnabled = envConfig ? envConfig.fallDeath !== false : true;
    const fallDeathY = envConfig?.fallDeathY !== undefined ? Number(envConfig.fallDeathY) : -20;
    const fallLimitY = fallDeathEnabled ? fallDeathY : -100;

    // Performance safeguard: Ensure spawn positions are cached and enforce fall limit on all vehicles
    for (const bike of this.bikes) {
      if (!bike.userData.spawnPosition) {
        bike.userData.spawnPosition = bike.position.clone();
        bike.userData.spawnQuaternion = bike.quaternion.clone();
      }

      // A peer can be below the kill plane while their driver is being lifted.
      // Only the driver can reset a driven bike or broadcast its parking position.
      const remoteDriver = bike.userData.vehicleDriver && bike.userData.vehicleDriver !== this.playerId;
      if (bike.position.y < fallLimitY && !remoteDriver && !this.recoverySensors.has(bike) && !(recovering && bike === this.mounted)) {
        this.handleBikeFallDeath(bike);
      }
    }

    this.tireTracks.update(dt);
    const exposed = this.bikes.filter(bike => !(recovering && bike === this.mounted) && !this.recoverySensors.has(bike));
    if (this.awaited?.size) this.settle();
    this.durability.update(exposed, dt);
    this.damageEffects.update(this.bikes, dt);
    this.speedTrails.update(this.bikes, dt, this.game.cameraController?.camera);
    this.tronWalls.update(this.bikes, dt, fallLimitY);
    // Inspector edits also apply to parked motorcycles, which then fall toward their new surface.
    for (const bike of this.bikes) {
      if (bike.userData.vehicleToppled && !isMotorbikeBroken(bike.userData.logicProperties) && (bike.userData.logicProperties?.durability ?? 1) > 0 && bike.userData.logicProperties?.autoStabilize !== false && !this.coasting.has(bike) && !bike.userData.vehicleDriver) this.startCoasting(bike, 0, 0, true);
      const requested = bike.userData.logicProperties?.gravityOrientation;
      if (bike !== this.mounted && !isOccupied(bike) && !this.coasting.has(bike) &&
          requested && requested !== 'inherit' && requested !== vehicleGravity(bike).orientation) {
        this.startCoasting(bike, 0, 0, true);
      }
    }
    for (const bike of this.bikes) tickOperation(bike, dt, isOccupied(bike));
    this.updateCoasting(dt);
    for (const bike of this.bikes) if (bike.userData.logicProperties?.turbo && !(bike === this.mounted && this.isDriver) && !bike.userData.vehicleDriver) this.boost.idle(bike, dt);
    if (recovering) return true;
    if (!this.mounted) {
      this.speedLines.update(dt, 0, null);
      this.stunts.update(null as any, true, false, false, dt, false);
      this.game.hud?.updateVehicle?.(null);
      if (this.hud) this.hud.style.display = 'none';
      const nearby = this.nearest();
      if (nearby?.userData.vehicleToppled) this.show('Volcado · F: poner de pie');
      const falling = this.fall.update(this.game.character, this.controller, this.paused ? 0 : dt);
      if (falling) {
        this.game.character?.particleSystem?.update?.(dt);
      }
      return falling;
    }
    const bike = this.mounted;
    const character = this.game.character;
    const body: RAPIER.RigidBody = bike.userData.rigidBody;
    if (!bike.parent || !body?.isValid() || character.isDead || character.getPosition().distanceTo(this.lastRiderPosition) > 4) {
      this.dismount(true);
      return false;
    }
    const props = normalizeMotorbikeSettings(bike.userData.logicProperties);
    Object.assign(bike.userData.logicProperties, props);
    if (bike.userData.vehicleToppled && !props.autoStabilize) {
      this.dismount(true, true);
      return false;
    }
    if (this.isPassenger) {
      const motion = this.coasting.get(bike) ?? bike.userData.vehicleMotion;
      this.speed = motion?.speed ?? 0;
      this.verticalSpeed = motion?.verticalSpeed ?? 0;
      this.lean = motion?.lean ?? 0;
      const hasRemoteDriver = Boolean(bike.userData.vehicleDriver && bike.userData.vehicleDriver !== this.playerId);
      if (!hasRemoteDriver) {
        this.syncRider(dt);
      }
      const currentSpeedKmh = Math.abs(this.speed) * 3.6;
      this.showSpeed(dt, currentSpeedKmh, props);
      this.show(`Pasajero · ${Math.round(currentSpeedKmh)} km/h\nArmas y construcción disponibles · R cambiar asiento · F bajar\nMayús + R recargar / rotar construcción`, props.consumableUse, props.maxConsumableUse);
      return true;
    }
    this.updateBikeGravity(bike, dt);
    const raw = this.game.inputManager.keys, comfort = vehicleComfort(), pad = this.pad;
    const typed = raw.crouch && (this.signalHeld.has(comfort.lightsKey) || this.signalHeld.has('Comma')) ? { ...raw, crouch: false } : raw;
    const wheeled = isRigid(bike), craft = vehicleDefinition(bike)?.craft, flies = !!craft && (craft.kind === 'rotor' || craft.kind === 'wing');
    // A held down is up in the air and the handbrake on the ground.
    const keys = pad ? { ...typed, forward: typed.forward || pad.throttle > 0, backward: typed.backward || pad.throttle < 0, left: typed.left || pad.steer < 0, right: typed.right || pad.steer > 0,
      jump: typed.jump || (flies || craft?.kind === 'hover' ? pad.a : pad.b), crouch: typed.crouch || (flies || craft?.kind === 'hover' ? pad.b : pad.a), turbo: typed.turbo || pad.x } : typed;
    const throttle = this.paused ? 0 : Number(typed.forward) - Number(typed.backward) || pad?.throttle || 0;
    const running = engineAllows(bike), held = parked(bike);
    const brake = this.paused || keys.crouch || held;
    const jetpack = craft ? null : this.getSelectedJetpack();
    const broken = isMotorbikeBroken(props);
    const jetpackActive = !broken && running && !brake && !this.paused && keys.jump && jetpack && jetpack.consumableUse > 0;
    this.braking = Boolean(brake && !craft) || throttle * this.speed < -1;
    this.vehicleJetpackActive = Boolean(jetpackActive);
    this.vehicleJetpackVFX = jetpack?.particleVFX || 'Humo y Fuego';
    character.isUsingJetpack = this.vehicleJetpackActive;
    character.isSuperman = false;
    character.noPitchTilt = false;
    const drift = !this.paused && keys.crouch && (keys.left || keys.right);
    const driveThrottle = jetpackActive ? Math.max(throttle, 1) : throttle;
    // On wheels Shift is the handbrake: the engine keeps pushing through a slide.
    const surge = this.boost.step(bike, dt, { key: this.wantsTurbo(!this.paused && Boolean(keys.turbo)) && !this.paused, speed: this.speed, grounded: this.grounded || Boolean(craft), able: !broken && running && !held && !this.paused && !jetpackActive && !(brake && !wheeled) && props.consumableUse > 0, fuel: props.consumableUse });
    if (surge?.burn) consumeFuel(bike.userData.logicProperties, dt, surge.burn);
    const ease = wheeled || !vehicleDefinition(bike) ? 1 : massFactor(vehicleDefinition(bike)!);
    const powered = !broken && running && !held && (!brake || (wheeled && !this.paused)) && driveThrottle !== 0 && (jetpackActive || props.consumableUse > 0);
    if (vehicleDefinition(bike)?.links?.length) {
      const lamps = this.ownLamps();
      bike.userData.vehicleLinkControls = { throttle: powered ? driveThrottle : 0, brake: this.braking || craft?.kind === 'wing' && this.grounded && !this.paused && keys.crouch ? 1 : 0, handbrake: held || !this.paused && keys.crouch ? 1 : 0,
        ...(this.boost.of(bike) ? { turbo: this.boost.state(bike).push } : {}), ...(this.body.hasSignal(bike, 'head', 'tail', 'nav') ? { lights: lamps.on ? 1 : 0 } : {}), engine: lamps.engine ? 1 : 0 } satisfies LinkControls;
    }
    // The gears belong to the engine: neither the boost nor a jetpack goes through them.
    const gear = this.gears.step(bike, dt, { speed: this.speed, maxSpeed: props.maxSpeed, reverseSpeed: props.reverseSpeed, throttle: powered || !broken && running && !this.grounded && props.consumableUse > 0 ? driveThrottle : 0, grounded: this.grounded, on: !broken && running && props.consumableUse > 0 });
    const maxForwardSpeed = props.maxSpeed + (jetpackActive ? props.jetpackMaxSpeedBonus : 0) + (surge?.speed ?? 0);
    const geared = gear && !jetpackActive ? driveThrottle > 0 ? gear : { pull: 1, limit: Infinity, hold: gear.hold } : null;
    const targetSpeed = powered ? (driveThrottle > 0 ? Math.min(maxForwardSpeed, (geared?.limit ?? Infinity) + (surge?.speed ?? 0)) : -props.reverseSpeed) : 0;
    const brakeRate = Math.max(3, props.braking * ease * (drift ? props.driftBrakeMultiplier : 1));
    const acceleration = props.acceleration * ease * (geared?.pull ?? 1) + (jetpackActive ? props.jetpackAccelerationBonus : 0) + (surge?.power ?? 0);
    const amount = Math.abs(driveThrottle);
    const rate = brake ? brakeRate : driveThrottle !== 0 && Math.sign(this.speed) !== Math.sign(driveThrottle) && Math.abs(this.speed) > 0.1 ? brakeRate * amount : powered ? acceleration * amount : 3 + (this.speed > 0 ? geared?.hold ?? 0 : 0);
    const effectiveRate = Math.abs(this.speed) > maxForwardSpeed ? Math.max(rate, 9) : rate;
    if (this.grounded && !wheeled) this.speed += Math.sign(targetSpeed - this.speed) * Math.min(Math.abs(targetSpeed - this.speed), effectiveRate * dt);
    if (jetpackActive) this.consumeVehicleJetpack(jetpack, dt);
    else if (craft) { if (!broken && running) consumeFuel(bike.userData.logicProperties, dt, props.fuelConsumption * this.craftLoad(bike, craft.kind)); }
    else if (powered) consumeFuel(bike.userData.logicProperties, dt, props.fuelConsumption);
    const steeringTarget = this.paused ? 0 : THREE.MathUtils.clamp((Number(typed.left) - Number(typed.right) || -(pad?.steer ?? 0)) * comfort.steering, -1, 1);
    this.steering = THREE.MathUtils.lerp(this.steering, steeringTarget, 1 - Math.exp(-10 * dt));
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    const jumpDown = Boolean(keys.jump);
    let jumpImpulse = 0;
    if (!craft && !broken && running && !held && !jetpackActive && !this.paused && jumpDown && !this.wasJumpDown && this.grounded && this.jumpCooldown <= 0 && props.jumpForce > 0) {
      jumpImpulse = props.jumpForce;
      this.verticalSpeed = Math.max(this.verticalSpeed, props.jumpForce);
      this.grounded = false;
      this.jumpCooldown = props.jumpCooldown;
    }
    this.wasJumpDown = jumpDown;
    const speedAbs = Math.abs(this.speed);
    const movingTurn = this.steering * THREE.MathUtils.degToRad(props.turnSpeed) *
      Math.min(speedAbs / (drift ? 2 : 4), 1) * Math.sign(this.speed) * (drift ? props.driftTurnMultiplier : 1);
    const pivotTurn = !broken && brake && speedAbs < 0.35
      ? this.steering * THREE.MathUtils.degToRad(props.stationaryTurnSpeed) * (1 - THREE.MathUtils.clamp(speedAbs / 0.35, 0, 1))
      : 0;
    const motion = this.moveBike(bike, this.speed, this.verticalSpeed, dt, true, {
      accelerating: powered && !!keys.forward && !keys.backward && this.speed > 0,
      steering: this.steering,
      yawRate: movingTurn + pivotTurn,
      jump: jumpImpulse,
      pitch: this.paused || broken ? 0 : -throttle,
      yaw: this.paused || broken || keys.crouch ? 0 : steeringTarget,
      roll: this.paused || broken || !keys.crouch ? 0 : -steeringTarget,
      stabilize: !this.paused && !broken && Boolean(keys.crouch),
      boost: jetpackActive ? props.jetpackAccelerationBonus : 0,
      ...(wheeled ? { engine: !broken && running && props.consumableUse > 0, surge: surge ?? undefined, gear: geared ?? undefined, steering: steeringTarget, throttle: powered ? driveThrottle : 0, handbrake: held || !this.paused && Boolean(keys.crouch),
        brake: held || this.paused || broken || (!powered && throttle < 0 && this.speed > 0.5) ? 1 : 0 } : undefined),
      // In the air Space and Shift are up and down, or more and less engine; W and S lean it or push the hull.
      ...(craft ? { engine: !broken && running && props.consumableUse > 0, throttle: running ? flies && comfort.invertPitch ? -throttle : throttle : 0, // Rolling on the runway W gives engine too: it is what every hand tries first.
        lift: this.paused ? 0 : (keys.jump ? 1 : craft.kind === 'wing' && this.grounded && keys.forward ? typed.forward ? 1 : Math.max(0, throttle) : 0) - Number(keys.crouch),
        brake: craft.kind === 'wing' && this.grounded && (held || !this.paused && keys.crouch) ? 1 : 0 } : undefined),
    });
    // Crash damage can trigger an explosion that kills and dismounts the rider.
    if (this.mounted !== bike || this.game.character.isDead) return false;
    this.speed = motion.speed;
    if (bike.userData.vehicleLinkControls && vehicleDefinition(bike)?.links?.length) bike.userData.vehicleLinkControls.revs = gear ? this.gears.state(bike).revs : virtualRevs(this.speed, maxForwardSpeed, powered ? driveThrottle : 0);
    this.body.steer(this.steering, this.speed);
    if (Math.abs(this.speed) > 2.5) for (const id of this.body.heldDoors(bike)) this.body.setDoor(bike, id, false);
    if (motion.grounded && !this.grounded && this.verticalSpeed < -3) this.rumble((-this.verticalSpeed - 3) / 11);
    this.verticalSpeed = motion.verticalSpeed;
    this.grounded = motion.grounded;
    this.stunts.update(
      bike,
      // Flying is not a jump: only what falls back to the ground scores.
      this.grounded || Boolean(craft),
      Boolean(motion.crashed),
      Boolean(motion.toppled || bike.userData.vehicleToppled),
      dt,
      !this.isPassenger
    );
    if (motion.toppled && !props.autoStabilize) {
      this.dismount(true, true);
      return false;
    }
    const travel = motion.travel;
    if (!wheeled) this.lean = THREE.MathUtils.lerp(this.lean, this.steering * THREE.MathUtils.degToRad(props.maxLean) * Math.min(Math.abs(this.speed) / 10, 1), 1 - Math.exp(-8 * dt));
    bike.userData.vehicleMotion = { speed: this.speed, verticalSpeed: this.verticalSpeed, lean: this.lean, ...(craft ? { power: this.wheeled.craft(bike)?.power ?? 0 } : undefined) };
    if (craft) bike.spinRotors?.(bike.userData.vehicleMotion.power, dt);
    if (wheeled) bike.poseWheels?.(this.wheeled.wheels(bike), this.steering);
    else bike.animateMotorbike?.(travel * Math.sign(this.speed), this.steering, this.lean);
    if (this.vehicleJetpackActive) this.spawnBikeJetpackEffect(bike, this.vehicleJetpackVFX);
    const currentSpeedAbs = Math.abs(this.speed);
    const isPivoting = Boolean(brake && (keys.left || keys.right) && Math.abs(pivotTurn) > 0.05);
    const isSkidding = !this.paused && this.grounded && (
      (keys.crouch && currentSpeedAbs > 1.0) ||
      (drift && currentSpeedAbs > 0.6) ||
      isPivoting
    );
    this.isSkidding = wheeled ? this.markWheels(bike, props.driftMarkDuration ?? 4) : isSkidding;
    if (wheeled) { /* each wheel leaves its own mark */ }
    else if (isSkidding) {
      this.spawnTireTrack(bike, props.driftMarkDuration ?? 4, isPivoting);
    } else {
      this.endBikeTracks(bike);
    }
    this.syncRider(dt);
    const currentSpeedKmh = Math.abs(this.speed) * 3.6;
    this.showSpeed(dt, currentSpeedKmh, props);
    this.feedback.drive(dt, { speed: this.speed, verticalSpeed: this.verticalSpeed, maxSpeed: maxForwardSpeed, throttle: powered ? driveThrottle : 0, grounded: this.grounded, wheels: wheeled ? this.wheeled.wheels(bike) : null, skidding: this.isSkidding && !craft, turbo: surge ? this.boost.state(bike).push : 0, ...(gear ? { gears: this.gears.state(bike), box: this.gears.of(bike)! } : undefined), craft: craft ? this.wheeled.craft(bike) : null });
    const fuel = bike.userData.logicProperties.consumableUse;
    const jetpackFuel = jetpackActive ? ` · Jetpack ${Math.ceil(jetpack.consumableUse)} / ${jetpack.maxConsumableUse}` : '';
    const craftHelp = craft?.kind === 'hover' ? 'W/S avanzar · A/D girar · Espacio subir · Shift bajar' : craft?.kind === 'legs' ? 'W/S avanzar · A/D girar · Espacio saltar' : null;
    this.show(`Conductor · ${Math.round(currentSpeedKmh)} km/h · Combustible ${Math.ceil(fuel)} / ${props.maxConsumableUse}${jetpackFuel}${fuel <= 0 ? ' · SIN COMBUSTIBLE' : ''}\n${craftHelp ?? `W/S acelerar · A/D girar · Shift frenar/drift · Espacio saltar/jetpack · En el aire: W/S inclinar, A/D girar, ${props.landingAssistEnabled ? (props.landingAssistMode === 'inverted-detach' ? 'Shift para aterrizar tras soltarte de cabeza' : 'mantener Shift para aterrizar') : 'Shift+A/D rodar'}`} · R cambiar asiento · F bajar`, fuel, props.maxConsumableUse);
    return true;
  }

  /** Lines and lens of the player's own choice, whatever the vehicle asks for. */
  private showSpeed(dt: number, kmh: number, props: any) {
    const { lines, fov } = vehicleComfort();
    this.speedLines.update(dt, lines ? kmh : 0, fov === 1 ? props : { ...props, speedEffectFovBonus: props.speedEffectFovBonus * fov });
  }

  private networkGravityFrame(state: any) {
    return state.gravityQuaternion ? new THREE.Quaternion().fromArray(state.gravityQuaternion).normalize() : getGravityQuaternion(state.gravityOrientation);
  }

  private pads: THREE.Object3D[] = [];
  private padsFrame: unknown = null;
  /** Read once per frame: walking the whole scene for every vehicle and substep was the most expensive part of a parked town. */
  private gravityPads(): THREE.Object3D[] {
    const frame = this.game.animationFrameId;
    if (frame === undefined || frame !== this.padsFrame) {
      this.padsFrame = frame;
      this.pads.length = 0;
      this.game.sceneManager.scene.traverse((node: THREE.Object3D) => { if (node.userData.mapObjectType === 'gravity_pad') this.pads.push(node); });
    }
    return this.pads;
  }

  private updateBikeGravity(bike: MotorbikeVisual, dt: number) {
    let contacts = this.padContacts.get(bike);
    if (!contacts) { contacts = new Map(); this.padContacts.set(bike, contacts); }
    const body = bike.userData.rigidBody;
    const collider = body.collider(0);
    for (const pad of this.gravityPads()) {
      const props = pad.userData.logicProperties || {};
      const dims = pad.userData.originalScale || { x: 3, y: 0.2, z: 3 };
      const position = pad.getWorldPosition(new THREE.Vector3());
      const rotation = pad.getWorldQuaternion(new THREE.Quaternion());
      const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation);
      const shape = new RAPIER.Cuboid(dims.x / 2, dims.y / 2 + 0.12, dims.z / 2);
      const inside = collider.shape.intersectsShape(bike.position, bike.quaternion, shape, position, rotation);
      const contact = contacts!.get(pad) || { inside: false, cooldown: 0 };
      contact.cooldown = Math.max(0, contact.cooldown - dt);
      if (inside && !contact.inside && contact.cooldown === 0) {
        if (bike.position.clone().sub(position).dot(normal) < 0) normal.negate();
        beginVehicleGravity(bike, props.gravityOrientation ?? 'up', Number(props.transitionDuration ?? 0.8), normal, position.addScaledVector(normal, dims.y / 2));
        contact.cooldown = Math.max(0, Number(props.cooldown ?? 0.35));
      }
      contact.inside = inside;
      contacts!.set(pad, contact);
    }
    const requested = bike.userData.logicProperties.gravityOrientation;
    if (requested && requested !== 'inherit' && requested !== vehicleGravity(bike).orientation) {
      const up = vehicleUp(bike);
      beginVehicleGravity(bike, requested, 0.8, up, bike.position.clone().addScaledVector(up, -bike.userData.originalScale.y / 2));
    }
    if (vehicleGravity(bike).start) {
      advanceVehicleGravity(bike, dt);
      body.setRotation(bike.quaternion, true);
      body.setTranslation(bike.position, true);
      body.setNextKinematicTranslation(bike.position);
    }
  }

  private getSelectedJetpack() {
    const item = this.game.inventoryManager?.getCurrentItem?.() ?? this.game.character?.equippedItem;
    if (!item || item.consumableUse === undefined) return null;
    const isJetpack = item.id === 'jetpack' ||
      (typeof item.id === 'string' && (item.id.startsWith('jetpack_') || item.id.startsWith('jetpack-') || item.id.includes('jetpack'))) ||
      item.equipSlot === 'back' ||
      item.type === 'jetpack' ||
      Boolean(item.particleVFX && item.thrust !== undefined);
    return isJetpack ? item : null;
  }

  private consumeVehicleJetpack(jetpack: any, dt: number) {
    const before = jetpack.consumableUse;
    if (typeof jetpack.consumeFuel === 'function') jetpack.consumeFuel(dt);
    else consumeFuel(jetpack, dt);
    const character = this.game.character;
    character.emit?.('jetpackUpdate', {
      fuel: jetpack.consumableUse,
      maxFuel: jetpack.maxConsumableUse,
      airTime: 0,
      maxAirTime: jetpack.airLimit ?? 0
    });
    character.emit?.('jumpChanged', {
      current: jetpack.consumableUse,
      max: jetpack.maxConsumableUse ?? jetpack.consumableUse,
      type: 'jetpack'
    });
    if (before > 0 && jetpack.consumableUse <= 0) {
      // Empty jetpacks remain equipped for contact refueling.
      this.vehicleJetpackActive = false;
      character.isUsingJetpack = false;
    }
  }

  private spawnBikeJetpackEffect(bike: MotorbikeVisual, vfxType = 'Humo y Fuego') {
    const particleSystem = this.game.character?.particleSystem ?? this.game.networkManager?.particleSystem;
    if (!particleSystem?.spawnJetpackEffect) return;
    const vfx = (vfxType && vfxType !== 'Ninguno') ? vfxType : 'Humo y Fuego';
    const dims = bike.userData.originalScale ?? { x: 0.85, y: 1.25, z: 2.4 };
    const rear = new THREE.Vector3(0, dims.y * 0.15, dims.z * 0.52);
    const rearWorld = rear.applyQuaternion(bike.quaternion).add(bike.position);
    const normal = new THREE.Vector3(0, -0.10, 1).applyQuaternion(bike.quaternion).normalize();
    particleSystem.spawnJetpackEffect(rearWorld, normal, vfx);
  }

  private endBikeTracks(bike: MotorbikeVisual) {
    const baseId = bike.userData.uuid || 'local_bike';
    this.tireTracks.endTrack(baseId);
    this.tireTracks.endTrack(baseId + '_rear');
    this.tireTracks.endTrack(baseId + '_front');
    if (isRigid(bike)) vehicleDefinition(bike)!.wheels.forEach((_, i) => this.tireTracks.endTrack(`${baseId}_${i}`));
  }

  private spawnWheelTrack(
    bike: MotorbikeVisual,
    trackId: string,
    wheelLocal: THREE.Vector3,
    dims: { x: number; y: number; z: number },
    tireWidth: number,
    duration: number,
    isPivoting: boolean
  ) {
    const wheelWorld = wheelLocal.clone().applyQuaternion(bike.quaternion).add(bike.position);

    let groundPos: THREE.Vector3;
    const groundNormal = vehicleUp(bike);
    const rayOrigin = wheelWorld.clone();
    rayOrigin.addScaledVector(groundNormal, 0.25);

    const hit = this.game.world?.castRay?.(
      new RAPIER.Ray(rayOrigin, groundNormal.clone().negate()),
      dims.y * 0.9,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      this.game.character?.collider,
      bike.userData.rigidBody
    );

    if (hit) {
      groundPos = rayOrigin.clone().addScaledVector(groundNormal, -hit.timeOfImpact);
    } else {
      groundPos = wheelWorld.clone().addScaledVector(groundNormal, -dims.y * 0.25);
    }

    let forwardDir: THREE.Vector3;
    if (isPivoting) {
      const signZ = Math.sign(wheelLocal.z);
      const signTurn = Math.sign(this.steering || 1);
      forwardDir = new THREE.Vector3(signZ * signTurn, 0, 0).applyQuaternion(bike.quaternion).normalize();
    } else {
      forwardDir = new THREE.Vector3(0, 0, -Math.sign(this.speed || 1)).applyQuaternion(bike.quaternion).normalize();
    }

    this.tireTracks.addTirePoint(
      trackId,
      groundPos,
      groundNormal,
      forwardDir,
      tireWidth,
      duration
    );
  }

  private spawnTireTrack(bike: MotorbikeVisual, duration = 4, isPivoting = false) {
    const dims = bike.userData.originalScale ?? { x: 0.85, y: 1.25, z: 2.4 };
    const definition = vehicleDefinition(bike);
    if (definition && definition.controller !== 'motorbike') {
      definition.wheels.forEach((wheel, i) => { if (wheel.handbrake) this.spawnWheelTrack(bike, `${bike.userData.uuid || 'local_bike'}_${i}`,
        new THREE.Vector3(wheel.position[0] * dims.x / definition.size[0], wheel.position[1] * dims.y / definition.size[1], wheel.position[2] * dims.z / definition.size[2]), dims, wheel.width, duration, isPivoting); });
      return;
    }
    const tireWidth = Math.max(0.12, Math.min(0.24, dims.x * 0.18));
    const baseId = bike.userData.uuid || 'local_bike';

    // Únicamente la rueda trasera marca la pista en el suelo
    this.spawnWheelTrack(bike, baseId + '_rear', new THREE.Vector3(0, -dims.y * 0.25, dims.z * 0.42), dims, tireWidth, duration, isPivoting);
  }

  /** Every wheel that slides draws its own mark. Returns whether any did. */
  private markWheels(bike: MotorbikeVisual, duration: number): boolean {
    const wheels = this.wheeled.wheels(bike), definition = vehicleDefinition(bike), id = bike.userData.uuid || 'local_bike';
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(bike.quaternion);
    let any = false;
    definition?.wheels.forEach((wheel, i) => {
      const state = wheels?.[i];
      if (state?.contact && state.slip > 0.4) {
        any = true;
        this.tireTracks.addTirePoint(`${id}_${i}`, state.point.clone(), state.normal.clone(), forward, wheel.width, duration);
      } else this.tireTracks.endTrack(`${id}_${i}`);
    });
    return any;
  }

  private startCoasting(bike: MotorbikeVisual, speed: number, verticalSpeed: number, local: boolean) {
    const body: RAPIER.RigidBody = bike.userData.rigidBody;
    if (!bike.parent || !body?.isValid()) return;
    body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    // The render position can be one physics step ahead when F is pressed.
    body.setTranslation(bike.position, true);
    body.setNextKinematicTranslation(bike.position);
    const gravity = vehicleGravity(bike);
    if (!gravity.start && gravity.frame.angleTo(getGravityQuaternion(gravity.orientation)) > 0.0001) {
      gravity.start = gravity.frame.clone();
      gravity.duration = Math.max(0.1, gravity.duration - gravity.elapsed);
      gravity.elapsed = 0;
    }
    this.coasting.set(bike, { speed, verticalSpeed, local });
  }

  private moveBike(bike: MotorbikeVisual, speed: number, verticalSpeed: number, dt: number, hasRider = false, controls: BikeControls = {}) {
    const impact = normalizeImpact(bike.userData.logicProperties?.impact), wheels = isRigid(bike), moving = !wheels && (impact || vehicleDefinition(bike)) ? this.bikePhysics.velocity(bike) : undefined;
    const motion = this.physicsOf(bike).step(bike, speed, verticalSpeed, dt, hasRider ? this.game.character.collider : undefined, controls);
    const hit = wheels ? (motion as { hit?: VehicleHit | null }).hit ?? null : moving ? this.motorbikeHit(bike, moving, speed, dt) : null;
    if (hit) this.feedback.hit(bike, hit);
    if (hit && bike === this.mounted && hit.into >= 2.5) this.rumble(hit.into / 14);
    if (hit && impact) this.takeHit(bike, impact, hit);
    bike.userData.vehicleSurfaceSupported = this.physicsOf(bike).surfaceSupported(bike);
    if (motion.crashed) {
      const props = normalizeMotorbikeSettings(bike.userData.logicProperties);
      // Whoever chose how it takes hits already has this one counted, by how hard it was.
      if (props.dismountPenaltyEnabled && props.durabilityEnabled && !impact) {
        this.durability.damage(bike, props.crashDamageMode === 'fixed' ? props.crashDamageFixed : props.maxDurability * props.crashDamagePercent / 100);
      }
    }
    return motion;
  }

  /** Vehicles around one that can be shoved. The motorcycles of old maps, which never moved, stay as solid as they were. */
  private neighbours(vehicle: MotorbikeVisual, reach: number): Neighbour[] {
    const out: Neighbour[] = [];
    for (const bike of this.bikes) {
      if (bike === vehicle || !bike.visible || this.recoverySensors.has(bike)) continue;
      const size = bike.userData.originalScale, far = reach + Math.hypot(size.x, size.y, size.z) / 2 + 1.5;
      if (vehicle.position.distanceToSquared(bike.position) > far * far) continue;
      const definition = vehicleDefinition(bike);
      if (!definition || !bike.userData.rigidBody?.isValid()) continue;
      const driver = bike.userData.vehicleDriver, own = !driver || (bike === this.mounted && this.isDriver), rigid = definition.controller !== 'motorbike';
      const velocity = own ? rigid ? undefined : this.bikePhysics.velocity(bike) : this.remoteVelocity(bike);
      out.push({ vehicle: bike, rigid, mass: rigid ? definition.handling.mass : 240, velocity, ...(own ? { pushed: (change: THREE.Vector3) => this.pushed(bike, change, rigid) } : undefined) });
    }
    return out;
  }
  private remoteVelocity(bike: MotorbikeVisual) {
    const velocity = this.remoteMotionSamples.get(bike)?.state.velocity;
    return velocity ? new THREE.Vector3().fromArray(velocity) : new THREE.Vector3(0, 0, -(bike.userData.vehicleMotion?.speed ?? 0)).applyQuaternion(bike.quaternion);
  }
  private pushed(bike: MotorbikeVisual, change: THREE.Vector3, rigid: boolean) {
    if (bike === this.mounted && this.isDriver) return;
    // A wheel that only rests against it does not wake a parked car.
    if (rigid) { if (!this.coasting.has(bike) && change.lengthSq() > 0.0025) this.startCoasting(bike, 0, 0, true); }
    else if (change.lengthSq() > 0.25) { this.applyImpulse(bike, change); if (!this.coasting.has(bike)) this.startCoasting(bike, 0, 0, true); }
    const network = this.game.networkManager, now = performance.now();
    if (change.lengthSq() < 0.25 || !network?.isConnected || now - (this.pushSent.get(bike) ?? -1e9) < 200) return;
    this.pushSent.set(bike, now);
    bike.userData.vehicleMover = this.playerId;
    network.sendPlayerAction('motorbikePark', { ...this.networkStateFor(bike, bike.userData.vehicleMotion?.speed ?? 0, 0, 0, 0), pushed: true });
  }
  /** The motorcycle's physics only takes away the speed it cannot keep; what is missing beyond its brakes is the blow. */
  private motorbikeHit(bike: MotorbikeVisual, before: THREE.Vector3, asked: number, dt: number): VehicleHit | null {
    const up = vehicleUp(bike), after = this.bikePhysics.velocity(bike) ?? before, was = Math.min(before.clone().projectOnPlane(up).length(), Math.abs(asked) || Infinity);
    const into = was - after.clone().projectOnPlane(up).length();
    if (into < Math.max(1.5, 70 * dt)) return null;
    const way = before.clone().projectOnPlane(up).normalize(), size = bike.userData.originalScale, nose = bike.position.clone().addScaledVector(way, size.z / 2);
    const other = this.bikes.find(b => b !== bike && vehicleDefinition(b) && !b.userData.vehicleDriver && b.position.distanceTo(nose) < Math.hypot(b.userData.originalScale.x, b.userData.originalScale.z) / 2 + 0.3);
    if (other) {
      const rigid = isRigid(other), mass = rigid ? vehicleDefinition(other)!.handling.mass : 240, change = way.clone().multiplyScalar(into * 1.1 * 240 / (240 + mass));
      if (rigid) this.wheeled.applyImpulse(other, change);
      this.pushed(other, change, rigid);
    }
    return { into, other: other ?? bike, point: nose, normal: way.negate() };
  }
  /** Damage of a real blow: by how much it changed the speed, once for each thing it touches. */
  private takeHit(bike: MotorbikeVisual, impact: NonNullable<ReturnType<typeof normalizeImpact>>, hit: VehicleHit) {
    this.durability.impact(bike, impact, hit);
    const other = hit.other as MotorbikeVisual;
    if (other !== bike && other?.isObject3D && !other.userData.vehicleDriver) {
      const theirs = normalizeImpact(other.userData.logicProperties?.impact), a = vehicleDefinition(bike)?.handling.mass ?? 240, b = vehicleDefinition(other)?.handling.mass ?? 240;
      if (theirs) this.durability.impact(other, theirs, { ...hit, into: hit.into * Math.min(3, a / b), other: bike });
    }
  }
  /** On the test track the pointer is loose: it says what it is over on its own. */
  pointerFree = false;
  /** The lights key. False when there is nothing to turn on, so that the key keeps meaning what it meant. */
  toggleLights() { return this.isDriver && !this.lightEvent?.shiftKey && this.body.toggle(this.mounted); }
  /** Shared by the game keyboard and the driving preview. */
  signalKey(code: string, down: boolean, shift = false): boolean {
    if (!down) { this.signalHeld.delete(code); const had = this.signalKeys.delete(code); return had; }
    if (!this.isDriver) return false;
    if (code === vehicleComfort().lightsKey || code === 'Comma') this.signalHeld.add(code);
    if (this.signalKeys.has(code)) return true;
    if (this.operate(code)) { this.signalKeys.add(code); return true; }
    const action = vehicleSignalKey(code, shift);
    if (!action) return false;
    const both = (code === 'Comma' && this.signalKeys.has('Period')) || (code === 'Period' && this.signalKeys.has('Comma'));
    const handled = this.body.control(this.mounted, both ? 'hazard' : action);
    if (handled) this.signalKeys.add(code);
    return handled;
  }
  private get horn() { if (this.signalKeys.has(vehicleComfort().hornKey)) return true; const feel = this.pad?.horn && this.mounted ? vehicleDefinition(this.mounted)?.feel : undefined; return !!feel && hasHorn(feel); }
  /** The horn, and the keys of whatever its creator left to be done by hand. */
  private operate(code: string): boolean {
    const bike = this.mounted!, definition = vehicleDefinition(bike);
    if (!definition) return false;
    if (code === vehicleComfort().hornKey) return hasHorn(definition.feel);
    if (code === GEAR_KEYS.up || code === GEAR_KEYS.down) return this.gears.ask(bike, code === GEAR_KEYS.up ? 1 : -1);
    if (code === OPERATION_KEYS.door) {
      const door = operationOf(bike)?.doors === 'manual' && Math.abs(this.speed) < 2.5 ? definition.doors?.find(d => d.seat === this.seat) : undefined;
      if (door) this.body.setDoor(bike, door.id, !this.body.heldDoors(bike).includes(door.id));
      return !!door;
    }
    const said = code === OPERATION_KEYS.engine ? toggleEngine(bike) : code === OPERATION_KEYS.parking ? toggleParking(bike) : null;
    if (said) this.game.showToast?.(said);
    return said !== null;
  }
  private aimRay = new THREE.Raycaster();
  private aimed: { id: string; clear: boolean } | null = null;
  /** A switch only says it can be clicked when this vehicle leaves that to its driver. */
  private answers(bike: MotorbikeVisual, use: NonNullable<VehicleLink['use']>): boolean {
    const own = operationOf(bike);
    return use === 'engine' ? own?.engine === 'manual' : use === 'parking' ? !!own?.parkingBrake : use === 'door' ? own?.doors === 'manual' : true;
  }
  /** The control of the cabin the driver points at, within an arm's reach and with nothing in between. `x` and `y` go from -1 to 1. */
  controlAt(x: number, y: number): VehicleLink | null {
    const bike = this.mounted, lens = this.game.cameraController?.camera as THREE.PerspectiveCamera | undefined, links = bike && this.isDriver && this.feedback.camera?.kind === 'mount' ? vehicleDefinition(bike)?.links?.filter(link => link.use && this.answers(bike, link.use)) : undefined;
    if (!bike || !lens || !links?.length) { this.aimed = null; return null; }
    lens.updateMatrixWorld(); this.aimRay.setFromCamera(new THREE.Vector2(x, y), lens);
    const { origin, direction } = this.aimRay.ray, at = new THREE.Vector3(), pivots = new Map<string, THREE.Object3D>();
    bike.traverse(node => { if (node.userData.rig?.[0] === 'link') pivots.set(node.userData.rig[1], node); });
    let best: VehicleLink | null = null, near = 0.08, reach = 0;
    for (const link of links) {
      const node = pivots.get(link.id); if (!node) continue;
      node.getWorldPosition(at).sub(origin); const far = at.length(), angle = at.angleTo(direction);
      if (far <= 1.6 && angle < near) { best = link; near = angle; reach = far; }
    }
    if (!best) { this.aimed = null; return null; }
    if (this.aimed?.id !== best.id) {
      const mine = (node: THREE.Object3D | null) => { for (; node && node !== bike; node = node.parent) if (['link', 'steering'].includes(node.userData.rig?.[0])) return true; return false; };
      pivots.get(best.id)!.getWorldPosition(at).sub(origin); this.aimRay.set(origin, at.normalize()); this.aimRay.far = Math.max(0.01, reach - 0.12);
      this.aimed = { id: best.id, clear: !this.aimRay.intersectObject(bike, true).some(({ object }) => object.visible && !mine(object) && !(object as any).material?.transparent) }; this.aimRay.far = Infinity;
    }
    return this.aimed!.clear ? best : null;
  }
  /** The same as its key, with the same permissions. */
  pressControl(x: number, y: number): boolean {
    const use = this.controlAt(x, y)?.use; if (!use) return false;
    if (use === 'horn') { const feel = vehicleDefinition(this.mounted!)?.feel; if (!feel || !hasHorn(feel)) return false; this.signalKeys.add(vehicleComfort().hornKey); this.clickedHorn = true; return true; }
    return use === 'lights' ? this.body.toggle(this.mounted) : use === 'high' || use === 'hazard' ? this.body.control(this.mounted, use) : this.operate(OPERATION_KEYS[use]);
  }
  private clickedHorn = false;
  releaseControl() { if (this.clickedHorn) { this.clickedHorn = false; this.signalKeys.delete(vehicleComfort().hornKey); } }
  releaseSignalKeys() { this.clickedHorn = false; this.signalKeys.clear(); this.signalHeld.clear(); this.lightEvent = null; this.turboLatch = false; }
  private ownLamps(): VehicleLamps {
    const bike = this.mounted!;
    return { on: this.body.wanted, braking: this.braking, turbo: !!this.boost.of(bike) && this.boost.state(bike).active,
      high: this.body.high, reverse: this.speed < -0.1, turn: this.body.turn, cabin: this.body.wanted || this.body.isDoorOpen(bike), engine: engineOn(bike, true) };
  }
  private updateVisualMotions(dt: number) {
    if (!this.bikes.some(bike => (bike as VehicleVisual).animate)) return;
    const camera = this.game.cameraController?.camera ?? this.game.sceneManager?.camera;
    if (!camera) return;
    camera.updateMatrixWorld();
    const eye = camera.getWorldPosition(new THREE.Vector3()), frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)), position = new THREE.Vector3(), sphere = new THREE.Sphere();
    for (const bike of this.bikes) {
      const visual = bike as VehicleVisual; if (!visual.animate) continue;
      const definition = vehicleDefinition(bike), distance = bike.getWorldPosition(position).distanceTo(eye); sphere.center.copy(position); sphere.radius = Math.max(...(definition?.size ?? [1, 1, 1]));
      if (distance > 90 || !bike.userData.visualChain && !frustum.intersectsSphere(sphere)) continue;
      const own = bike === this.mounted && this.isDriver, data = bike.userData.vehicleMotion, remote = bike.userData.vehicleLinkRemote, speed = own ? this.speed : remote?.speed ?? data?.speed ?? 0, vertical = own ? this.verticalSpeed : data?.verticalSpeed ?? 0;
      const ridden = isOccupied(bike) || own;
      if (!ridden && bike.userData.visualRestOnly && !bike.userData.visualChain) { if ((bike.userData.visualMotionSleep ?? 0.25) >= 0.25) continue; bike.userData.visualMotionSleep += dt; } else bike.userData.visualMotionSleep = 0;
      const pending = (bike.userData.visualMotionTime ?? 0) + dt; if (distance > 40 && pending < 1 / 15) { bike.userData.visualMotionTime = pending; continue; } bike.userData.visualMotionTime = 0;
      const grounded = own ? this.grounded : data?.grounded ?? Math.abs(vertical) < 0.1;
      // Whoever rides it goes with these very steps.
      bike.userData.visualClock = (bike.userData.visualClock ?? 0) + pending;
      visual.animate(pending, bike.userData.visualInput = { speed, maxSpeed: bike.userData.logicProperties?.maxSpeed ?? 22, grounded, rising: vertical > 0.1, jumped: !grounded && vertical > 0.1 && !definition?.craft, ridden, throttle: (own ? bike.userData.vehicleLinkControls : remote?.linkControls)?.throttle ?? 0 });
    }
  }
  /** Instruments sleep outside the camera's neighbourhood or without an occupant. */
  private updateLinks() {
    const camera = this.game.cameraController?.camera ?? this.game.sceneManager?.camera;
    const eye = camera?.getWorldPosition?.(new THREE.Vector3()) ?? this.game.character?.getPosition?.();
    if (!eye) return;
    const position = new THREE.Vector3();
    for (const bike of this.bikes) {
      const visual = bike as VehicleVisual, definition = vehicleDefinition(bike);
      if (!definition?.links?.length || !visual.setLinks || !(isOccupied(bike) || bike === this.mounted && this.isDriver) || bike.getWorldPosition(position).distanceToSquared(eye) >= 1600) continue;
      const props = bike.userData.logicProperties, own = bike === this.mounted && this.isDriver, remote = bike.userData.vehicleDriver ? bike.userData.vehicleLinkRemote : undefined;
      const controls: LinkControls = own ? bike.userData.vehicleLinkControls ?? {} : remote?.linkControls ?? {};
      const speed = own ? this.speed : remote?.speed ?? bike.userData.vehicleMotion?.speed;
      const steering = own ? this.steering : remote?.steering;
      const values: LinkValues = { ...controls, ...(Number.isFinite(speed) ? { speed: Math.abs(speed) } : {}), ...(Number.isFinite(steering) ? { steering } : {}),
        ...(Number.isFinite(props.consumableUse) ? { fuel: props.consumableUse } : {}), ...(Number.isFinite(props.durability) ? { durability: props.durability } : {}),
        altitude: position.y, heading: THREE.MathUtils.radToDeg(getMotorbikeHeading(bike)) };
      if (controls.revs === undefined && typeof controls.throttle === 'number' && Number.isFinite(speed)) values.revs = virtualRevs(speed, props.maxSpeed ?? 22, controls.throttle);
      const power = own ? this.wheeled.craft(bike)?.power : remote?.power;
      if (typeof power === 'number' && Number.isFinite(power)) values.power = power;
      const available = linkSources(definition, props), ranges: VehicleLinkState['ranges'] = {};
      for (const key of Object.keys(values) as (keyof LinkValues)[]) if (!available.some(source => source.id === key)) delete values[key];
      for (const source of available) ranges[source.id] = [source.min, source.max];
      visual.setLinks({ values, ranges });
    }
  }
  /** As good as new, with its boost full. */
  repair(bike: MotorbikeVisual) { this.durability.repairForRecovery(bike); this.boost.refill(bike); }

  private updateCoasting(dt: number) {
    if (dt <= 0) return;
    for (const [bike, state] of this.coasting) {
      const body: RAPIER.RigidBody = bike.userData.rigidBody;
      if (!bike.parent || !body?.isValid() || bike.userData.vehicleDriver || (!isRigid(bike) && isMotorbikeBroken(bike.userData.logicProperties)) || (!isRigid(bike) && bike.userData.logicProperties?.durability !== undefined && bike.userData.logicProperties.durability <= 0)) {
        this.coasting.delete(bike);
        continue;
      }
      this.updateBikeGravity(bike, dt);
      // Same rolling resistance as releasing the throttle while mounted; no engine/fuel use.
      const wheeled = isRigid(bike);
      if (!wheeled) state.speed = Math.sign(state.speed) * Math.max(0, Math.abs(state.speed) - (parked(bike) ? 12 : 3) * dt);
      const motion = this.moveBike(bike, state.speed, state.verticalSpeed, dt, bike === this.mounted, wheeled && parked(bike) ? { brake: 1, handbrake: true } as BikeControls : {});
      state.speed = motion.speed;
      state.verticalSpeed = motion.verticalSpeed;
      const turning = wheeled ? this.wheeled.craft(bike)?.power : undefined;
      bike.userData.vehicleMotion = { speed: state.speed, verticalSpeed: state.verticalSpeed, lean: 0, grounded: motion.grounded, ...(turning === undefined ? undefined : { power: turning }) };
      if (turning !== undefined) bike.spinRotors?.(turning, dt);
      if (wheeled) bike.poseWheels?.(this.wheeled.wheels(bike), 0);
      else bike.animateMotorbike?.(motion.travel * Math.sign(state.speed), 0, 0);
      if (Math.abs(state.speed) < 0.02 && motion.grounded && (!wheeled || this.wheeled.resting(bike)) && !vehicleGravity(bike).start) {
        body.setTranslation(bike.position, true);
        body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        this.coasting.delete(bike);
        if (state.local && !isOccupied(bike) && this.game.networkManager?.isConnected) {
          this.game.networkManager.sendPlayerAction('motorbikePark', this.networkStateFor(bike, 0, 0, 0, 0));
        }
      }
    }
  }

  applyImpulse(bike: MotorbikeVisual, force: THREE.Vector3) {
    if (!bike || !bike.parent) return;

    // Safety guard: Clamp impulse magnitude so no collision or bug can ever launch vehicles at glitch speeds
    let safeForce = force;
    const maxImpulse = 40.0;
    if (safeForce.length() > maxImpulse) {
      safeForce = safeForce.clone().normalize().multiplyScalar(maxImpulse);
    }

    this.physicsOf(bike).applyImpulse(bike, safeForce);

    const gravityUp = vehicleUp(bike);
    const vertForce = safeForce.dot(gravityUp);
    const forward = FORWARD.clone().applyQuaternion(bike.quaternion).projectOnPlane(gravityUp).normalize();
    const forwardPush = safeForce.dot(forward);

    // Its physics already took the push, in every direction.
    if (isRigid(bike) && (bike === this.mounted || this.coasting.has(bike))) {
      if (bike === this.mounted && this.game.networkManager?.isConnected) this.game.networkManager.sendPlayerAction('motorbike', this.getNetworkState());
      return;
    }
    if (bike === this.mounted) {
      if (vertForce > 0.1) {
        const targetVert = Math.min(25, this.verticalSpeed + vertForce);
        this.verticalSpeed = Math.max(this.verticalSpeed, targetVert);
        this.grounded = false;
        this.jumpCooldown = 0.35;
      }
      if (Math.abs(forwardPush) > 0.1) {
        if (forwardPush > 0) {
          this.speed = Math.min(100, Math.max(this.speed + forwardPush * 0.75, forwardPush));
        } else {
          this.speed = Math.max(-30, Math.min(this.speed + forwardPush * 0.75, forwardPush));
        }
      }
      const lateralPlanar = safeForce.clone().projectOnPlane(gravityUp);
      if (lateralPlanar.lengthSq() > 1) {
        const padDir = lateralPlanar.normalize();
        if (padDir.dot(forward) > 0.25) {
          const right = new THREE.Vector3().crossVectors(padDir, gravityUp).normalize();
          const targetRot = new THREE.Quaternion().setFromRotationMatrix(
            new THREE.Matrix4().makeBasis(right, gravityUp, padDir.clone().negate())
          );
          bike.quaternion.rotateTowards(targetRot, 0.2);
        }
      }
      if (this.game.networkManager?.isConnected) {
        this.game.networkManager.sendPlayerAction('motorbike', this.getNetworkState());
      }
      return;
    }

    const cState = this.coasting.get(bike);
    if (cState) {
      if (vertForce > 0.1) cState.verticalSpeed = Math.max(cState.verticalSpeed + vertForce, vertForce);
      if (forwardPush > 0) cState.speed = Math.max(cState.speed + forwardPush * 0.75, forwardPush);
      else cState.speed += forwardPush;
      return;
    }

    const initSpeed = forwardPush > 0 ? forwardPush : 0;
    const initVert = vertForce > 0.1 ? vertForce : 0;
    if (initSpeed > 0.1 || initVert > 0.1) {
      const body: RAPIER.RigidBody = bike.userData.rigidBody;
      if (body?.isValid() && body.bodyType() === RAPIER.RigidBodyType.Fixed) {
        body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
      }
      this.startCoasting(bike, initSpeed, initVert, true);
    }
  }

  private syncRider(dt: number, animate = true) {
    const bike = this.mounted!;
    const character = this.game.character;
    const props = bike.userData.logicProperties;
    syncVehicleGravity(character, bike);
    this.game.cameraController?.setGravityQuaternion?.(vehicleGravity(bike).frame);
    this.game.cameraController?.setVehicleSurfaceRotation?.(bike.quaternion, bike.userData.vehicleSurfaceSupported === true);
    const hipHeight = character.currentType === 'skin' ? 0.625 : 0.7;
    const definition = vehicleDefinition(bike), place = definition?.seats.find(entry => entry.id === this.seat), frame = seatFrame(bike, this.seat!);
    const position = seatPosition(bike, this.seat!, props, hipHeight, undefined, frame).applyQuaternion(bike.quaternion).add(bike.position);
    character.rigidBody.setTranslation(position, true);
    character.rigidBody.setNextKinematicTranslation(position);
    this.lastRiderPosition.copy(position);
    const turn = seatTurn(bike, this.seat!), anchorRotation = frame ? new THREE.Quaternion().setFromRotationMatrix(frame) : null;
    const anchorYaw = anchorRotation ? new THREE.Euler().setFromQuaternion(anchorRotation, 'YXZ').y : 0, bikeHeading = getMotorbikeHeading(bike) + turn + anchorYaw;
    let aimDiff = 0;
    if (this.isPassenger) {
      const cameraCtrl = this.game.cameraController;
      if (cameraCtrl) {
        const deltaBikeYaw = Math.atan2(Math.sin(bikeHeading - this.lastBikeYaw), Math.cos(bikeHeading - this.lastBikeYaw));
        if (Math.abs(deltaBikeYaw) > 0.00001) {
          cameraCtrl.rotateYaw?.(deltaBikeYaw);
        }
        // The yaw constraint is expressed in subject/body heading; the camera
        // controller accounts for its opposite viewing direction internally.
        cameraCtrl.setYawConstraint?.(bikeHeading, MAX_PASSENGER_YAW);
      }

      const aimYaw = character.getAimYaw ? character.getAimYaw() : (character.currentRotation || 0) - Math.PI;
      const targetBodyRot = aimYaw + Math.PI;
      aimDiff = Math.atan2(Math.sin(targetBodyRot - bikeHeading), Math.cos(targetBodyRot - bikeHeading));
      aimDiff = THREE.MathUtils.clamp(aimDiff, -MAX_PASSENGER_YAW, MAX_PASSENGER_YAW);

      // Character base model (pelvis & legs) faces forward along the motorcycle
      character.currentRotation = bikeHeading;
      character.headYaw = aimDiff;
      character.headPitch = character.getAimPitch ? character.getAimPitch() : 0;

      if (animate) {
        this.pose.updatePassengerAnimations(character, dt, character.headPitch, aimDiff);
      }
    } else {
      character.currentRotation = bikeHeading;
      character.headYaw = 0;
      character.headPitch = 0;
      this.game.cameraController?.setYawConstraint?.(null);
      if (character.polygonModelSkin?.setHeadRotation) {
        character.polygonModelSkin.setHeadRotation(0, 0);
      }
      if (character.polygonModelSkin?.heldItemMesh) {
        character.polygonModelSkin.heldItemMesh.visible = false;
      }
    }
    this.lastBikeYaw = bikeHeading;
    character.grounded = true;
    character.isRunning = false;
    character.updateModelVisuals();
    const upright = vehicleGravity(bike).frame.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bikeHeading - turn));
    const tilt = bike.quaternion.clone().multiply(anchorRotation ?? new THREE.Quaternion()).multiply(upright.invert());
    const effectiveLean = this.isPassenger ? (-this.lean * 0.4) : this.lean;
    for (const model of [character.glbModel?.model, character.polygonModel?.model, character.polygonModelSkin?.model]) {
      if (model) model.quaternion.premultiply(tilt);
      if (model) model.rotateZ(character.currentType === 'glb' && model === character.glbModel?.model ? effectiveLean : -effectiveLean);
    }
    const isAttacking = Boolean(this.isPassenger && !this.paused && this.game.inputManager?.keys?.attack);
    // Riding owns the whole body pose; drop any dance at once.
    character.polygonModelSkin?.emotePlayer?.cancel();
    this.pose.apply(character, dt, this.speed, this.steering, props.riderLean, this.isPassenger, bikeHeading, aimDiff, isAttacking, seatPose(bike, this.seat!), definition && place ? { vehicle: bike, definition, seat: place, frame } : undefined);
    if (animate) {
      character.particleSystem?.update?.(dt);
    }
  }

  getNetworkState() {
    const bike = this.mounted;
    if (!bike) return null;
    return {
      ...this.networkStateFor(bike, this.speed, this.verticalSpeed, this.steering, this.lean),
      seat: this.seat,
      seatTimestamp: this.lastSeatSwitchTime
    };
  }

  private networkStateFor(bike: MotorbikeVisual, speed: number, verticalSpeed: number, steering: number, lean: number) {
    return {
      uuid: bike.userData.uuid,
      ...this.durability.state(bike),
      position: { x: bike.position.x, y: bike.position.y, z: bike.position.z },
      yaw: getMotorbikeHeading(bike),
      rotation: bike.quaternion.toArray(),
      toppled: bike.userData.vehicleToppled === true,
      surfaceSupported: bike.userData.vehicleSurfaceSupported === true,
      autoStabilize: bike.userData.logicProperties.autoStabilize !== false,
      landingAssistEnabled: bike.userData.logicProperties.landingAssistEnabled !== false,
      landingAssistMode: bike.userData.logicProperties.landingAssistMode === 'inverted-detach' ? 'inverted-detach' : 'any-airborne',
      velocity: this.physicsOf(bike).velocity(bike)?.toArray(),
      gravityOrientation: vehicleGravity(bike).orientation,
      gravityQuaternion: vehicleGravity(bike).frame.toArray(),
      gravityTransitionRemaining: Math.max(0, vehicleGravity(bike).duration - vehicleGravity(bike).elapsed),
      fuel: bike.userData.logicProperties.consumableUse,
      speed, verticalSpeed, steering, lean,
      ...(bike.chainTrail && (bike !== this.mounted || !this.isDriver || Date.now() < this.trailUntil) ? { trail: bike.chainTrail() } : undefined),
      ...(isRigid(bike) ? { suspension: this.wheeled.wheels(bike)?.map(wheel => Math.round(wheel.length * 1000) / 1000) } : undefined),
      ...(vehicleDefinition(bike)?.craft ? { power: Math.round((this.wheeled.craft(bike)?.power ?? 0) * 100) / 100 } : undefined),
      ...(bike === this.mounted && this.isDriver && this.body.has(bike) ? (() => { const lamps = this.ownLamps(); return { lights: lamps.on, braking: lamps.braking, high: lamps.high, reverse: lamps.reverse, turn: lamps.turn, cabin: lamps.cabin, engine: lamps.engine, flashPhase: (Date.now() / 1000) % (2 / 3) }; })() : undefined),
      ...(bike === this.mounted && this.isDriver && vehicleDefinition(bike)?.links?.length && bike.userData.vehicleLinkControls ? { linkControls: bike.userData.vehicleLinkControls as LinkControls } : undefined),
      ...(operationOf(bike) ? { operation: shareOperation(bike, this.body.heldDoors(bike)) } : undefined),
      ...(bike === this.mounted && this.isDriver && this.horn ? { horn: true } : undefined),
      ...(bike.userData.logicProperties.turbo ? { turbo: this.boost.share(bike) } : undefined),
      jetpackActive: bike === this.mounted && this.vehicleJetpackActive,
      jetpackVFX: bike === this.mounted && this.vehicleJetpackActive ? this.vehicleJetpackVFX : undefined,
      isDrifting: Boolean(bike === this.mounted && this.isSkidding),
      driftMarkDuration: bike.userData.logicProperties?.driftMarkDuration ?? 4,
      riderLean: bike.userData.logicProperties.riderLean,
      seatHeight: bike.userData.logicProperties.seatHeight,
      seatOffsetZ: bike.userData.logicProperties.seatOffsetZ,
      passengerSeatHeight: bike.userData.logicProperties.passengerSeatHeight,
      passengerSeatOffsetZ: bike.userData.logicProperties.passengerSeatOffsetZ
    };
  }

  private validNetworkState(state: any) {
    return state && typeof state.uuid === 'string' && (state.seat === undefined || isVehicleSeat(state.seat)) &&
      (state.gravityTransitionRemaining === undefined || (typeof state.gravityTransitionRemaining === 'number' && Number.isFinite(state.gravityTransitionRemaining) && state.gravityTransitionRemaining >= 0 && state.gravityTransitionRemaining < 1e6)) &&
      (state.gravityOrientation === undefined || ['down', 'up', 'left', 'right', 'front', 'back'].includes(state.gravityOrientation)) &&
      (state.gravityQuaternion === undefined || (Array.isArray(state.gravityQuaternion) && state.gravityQuaternion.length === 4 && state.gravityQuaternion.every((v: any) => typeof v === 'number' && Number.isFinite(v)) && Math.abs(Math.hypot(...state.gravityQuaternion) - 1) < 0.01)) &&
      (state.toppled === undefined || typeof state.toppled === 'boolean') &&
      (state.surfaceSupported === undefined || typeof state.surfaceSupported === 'boolean') &&
      (state.autoStabilize === undefined || typeof state.autoStabilize === 'boolean') &&
      (state.landingAssistEnabled === undefined || typeof state.landingAssistEnabled === 'boolean') &&
      (state.landingAssistMode === undefined || ['any-airborne', 'inverted-detach'].includes(state.landingAssistMode)) &&
      (state.rotation === undefined || (Array.isArray(state.rotation) && state.rotation.length === 4 && state.rotation.every((v: any) => typeof v === 'number' && Number.isFinite(v)) && Math.abs(Math.hypot(...state.rotation) - 1) < 0.01)) &&
      (state.velocity === undefined || (Array.isArray(state.velocity) && state.velocity.length === 3 && state.velocity.every((v: any) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000))) &&
      (state.jetpackActive === undefined || typeof state.jetpackActive === 'boolean') &&
      VehicleBoost.valid(state.turbo) && validLampState(state) && validLinkControls(state.linkControls) && validOperation(state.operation) && validTrail(state.trail) && (state.horn === undefined || typeof state.horn === 'boolean') &&
      (state.jetpackVFX === undefined || typeof state.jetpackVFX === 'string') &&
      (state.suspension === undefined || (Array.isArray(state.suspension) && state.suspension.length <= VEHICLE_LIMITS.wheels && state.suspension.every((v: any) => typeof v === 'number' && Math.abs(v) < 5))) &&
      (state.power === undefined || (typeof state.power === 'number' && state.power >= 0 && state.power <= 1)) &&
      (state.isDrifting === undefined || typeof state.isDrifting === 'boolean') &&
      (state.driftMarkDuration === undefined || (typeof state.driftMarkDuration === 'number' && Number.isFinite(state.driftMarkDuration) && Math.abs(state.driftMarkDuration) < 1e6)) &&
      [state.position?.x, state.position?.y, state.position?.z, state.yaw, state.fuel, state.speed, state.verticalSpeed ?? 0, state.steering, state.lean, state.riderLean, state.seatHeight, state.seatOffsetZ, state.passengerSeatHeight ?? 1.08, state.passengerSeatOffsetZ ?? 0.72]
        .every(value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e6);
  }

  private receiveOperation(bike: MotorbikeVisual, state: any) {
    if (!operationOf(bike) || !state.operation) return;
    receiveOperation(bike, state.operation); this.body.receiveDoors(bike, state.operation.doors);
  }
  /** What the room told of vehicles that were not here yet. */
  private awaited = new Map<string, any>();
  private awaitedBy = '';
  private await(state: any) { const me = this.game.networkManager?.playerId ?? ''; if (me !== this.awaitedBy) { this.awaited.clear(); this.awaitedBy = me; } if (this.awaited.size < 256) this.awaited.set(state.uuid, state); }
  private settle() {
    if (this.awaitedBy !== (this.game.networkManager?.playerId ?? '')) { this.awaited.clear(); return; }
    for (const bike of this.bikes) { const state = this.awaited.get(bike.userData.uuid); if (!state || !bike.userData.rigidBody?.isValid()) continue; this.awaited.delete(state.uuid); if (state.position) this.receivePark('', state); else this.receiveDurability('', state); }
  }
  /** Their body is still in the seat until their next position arrives: solid again in there, it would throw the vehicle aside on this screen only. */
  private letRiderOut(bike: MotorbikeVisual, player: any) {
    const collider = player?.getCollider?.();
    if (collider) this.physicsOf(bike).releaseRider(bike, collider, 1.5);
  }

  /** Somebody who just arrived did not see the way a long body came: for a moment, whoever drives tells it too. */
  private trailUntil = 0;
  private present?: Set<string>;
  private watchArrivals(players: Map<string, unknown>) {
    const present = this.present ??= new Set();
    for (const id of players.keys()) if (!present.has(id)) this.trailUntil = Date.now() + 3000;
    if (players.size !== present.size || this.trailUntil > Date.now()) this.present = new Set(players.keys());
  }
  private takeTrail(bike: MotorbikeVisual, state: any) {
    if (!state.trail?.length || !bike.chainTrail && !vehicleDefinition(bike)?.chain) return;
    const at = new THREE.Vector3(state.position.x, state.position.y, state.position.z), points: THREE.Vector3[] = [];
    for (let i = 0; i < state.trail.length; i += 3) points.push(new THREE.Vector3(state.trail[i], state.trail[i + 1], state.trail[i + 2]).multiplyScalar(0.01).add(at));
    bike.userData.vehicleTrail = points;
  }

  receivePark(playerId: string, state: any) {
    if (!this.validNetworkState(state)) return;
    const bike = this.bikes.find(candidate => candidate.userData.uuid === state.uuid);
    // Told on arrival, before the map has finished loading.
    if (!bike) { if (playerId === '') this.await(state); return; }
    const player = this.game.networkManager?.remotePlayers.get(playerId);
    // A coasting-complete packet has no seat; it cannot release an active rider. At the wheel of another vehicle it is one they pushed.
    if (state.seat === undefined && player?.state.motorbike?.seat !== undefined && player.state.motorbike.uuid === state.uuid) return;
    if (player?.state.motorbike?.uuid === state.uuid) player.state.motorbike = null;
    const field = seatField(state.seat ?? 'driver');
    if (bike.userData[field] && bike.userData[field] !== playerId) return;
    if (bike.userData[field] === playerId) delete bike.userData[field];
    // Named with its seat, whoever sends this has just got off, whether or not the room has already freed the seat.
    if (state.seat !== undefined) this.letRiderOut(bike, player);
    // A departing passenger must never park or rewind a motorcycle that still has a driver.
    if (bike.userData.vehicleDriver || (bike === this.mounted && this.isDriver)) return;
    if (state.pushed === true) bike.userData.vehicleMover = playerId; else delete bike.userData.vehicleMover;
    this.durability.receive(bike, state, playerId);
    this.boost.receive(bike, state.turbo, 0.25);
    this.receiveOperation(bike, state);
    this.remoteMotionSamples.delete(bike);
    receiveVehicleGravity(bike, state.gravityOrientation, this.networkGravityFrame(state), state.gravityTransitionRemaining ?? 0);
    this.applyRemoteTransform(bike, state.position, state.yaw, state.rotation ? new THREE.Quaternion().fromArray(state.rotation) : undefined);
    this.takeTrail(bike, state);
    this.physicsOf(bike).reset(bike, state.velocity);
    bike.userData.vehicleToppled = state.toppled === true;
    bike.userData.vehicleSurfaceSupported = state.surfaceSupported === true;
    if (state.autoStabilize !== undefined) bike.userData.logicProperties.autoStabilize = state.autoStabilize;
    if (state.landingAssistEnabled !== undefined) bike.userData.logicProperties.landingAssistEnabled = state.landingAssistEnabled;
    if (state.landingAssistMode !== undefined) bike.userData.logicProperties.landingAssistMode = state.landingAssistMode;
    bike.userData.logicProperties.consumableUse = Math.max(0, Math.min(state.fuel, bike.userData.logicProperties.maxConsumableUse));
    this.startCoasting(bike, state.speed, state.verticalSpeed ?? 0, bike === this.mounted);
    bike.animateMotorbike?.(0, 0, 0);
    if (bike === this.mounted) this.syncRider(0);
    this.vehicleEvents?.sync(bike);
  }

  handleProjectileCollision(body: RAPIER.RigidBody | null, projectile: { isDead: boolean; damage: number }) {
    if (!body || projectile.isDead) return;
    const bike = motorbikeBodies.get(body);
    if (!bike || bike.userData.rigidBody !== body || !bike.parent) return;
    let hits = this.projectileHits.get(projectile);
    if (!hits) { hits = new Set(); this.projectileHits.set(projectile, hits); }
    if (hits.has(bike)) return;
    hits.add(bike);
    if (!this.durability.damage(bike, projectile.damage)) hits.delete(bike);
  }

  receiveExplosion(playerId: string, state: any) {
    this.durability.receiveExplosion(playerId, state, this.bikes);
  }

  receiveDurability(playerId: string, state: any) {
    if (playerId === '' && typeof state?.uuid === 'string' && !this.bikes.some(bike => bike.userData.uuid === state.uuid)) { this.await(state); return; }
    this.durability.receiveAction(playerId, state, this.bikes);
    const bike = this.bikes.find(candidate => candidate.userData.uuid === state?.uuid);
    if (bike) this.vehicleEvents?.sync(bike);
  }

  /** The server has not answered yet about the seat just taken. A lost answer does not last forever. */
  private seatWaiting(network: { seatAnswer?: { stamp: number } | null }) {
    return (network.seatAnswer?.stamp ?? 0) < this.lastSeatSwitchTime && Date.now() - this.lastSeatSwitchTime < 3000;
  }
  receiveSeat(playerId: string, state: any) {
    if (!this.validNetworkState(state)) return;
    const player = this.game.networkManager?.remotePlayers.get(playerId);
    if (player) {
      const prevTimestamp = player.state?.motorbike?.seatTimestamp;
      if (typeof prevTimestamp === 'number' && typeof state.seatTimestamp === 'number' && state.seatTimestamp < prevTimestamp) {
        return;
      }
      player.state.motorbike = state;
    }
  }

  private applyRemoteTransform(bike: MotorbikeVisual, position: { x: number; y: number; z: number }, yaw: number, rotation?: THREE.Quaternion) {
    bike.position.copy(position as THREE.Vector3);
    bike.quaternion.copy(rotation ?? vehicleGravity(bike).frame.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)));
    const body = bike.userData.rigidBody;
    if (body?.isValid()) {
      body.setTranslation(bike.position, true);
      if (body.isKinematic()) body.setNextKinematicTranslation(bike.position);
      body.setRotation(bike.quaternion, true);
    }
  }

  syncRemote(dt: number) {
    const network = this.game.networkManager;
    if (!network) return;
    this.watchArrivals(network.remotePlayers);
    for (const bike of this.bikes) {
      const remote = [...network.remotePlayers.entries()].filter(([, player]: any) =>
        this.validNetworkState(player.state?.motorbike) && player.state.motorbike.uuid === bike.userData.uuid) as Array<[string, any]>;
      const claims = remote.map(([id, player]) => ({ id, seat: (player.state.motorbike.seat ?? 'driver') as VehicleSeat }));
      if (bike === this.mounted && this.seat) claims.push({ id: this.playerId, seat: this.seat });
      const mine = bike === this.mounted && this.seat ? { id: this.playerId, seat: this.seat, waiting: this.seatWaiting(network) } : undefined;
      const decided = network.vehicleSeats ? decidedSeats(claims, network.vehicleSeats[bike.userData.uuid] ?? {}, vehicleSeats(bike), mine) : null;
      const seats = decided?.seats ?? resolveVehicleSeats(claims, vehicleSeats(bike));
      const previousDriver = bike.userData.vehicleDriver;
      for (const seat of VEHICLE_SEATS) bike.userData[seatField(seat)] = undefined;
      for (const [id, seat] of seats) bike.userData[seatField(seat)] = id;
      if (bike === this.mounted && seats.get(this.playerId) !== this.seat) {
        const assigned = seats.get(this.playerId);
        if (!assigned) {
          this.dismount(true);
          this.show('Alguien se subió antes que vos.');
        } else {
          this.pose.reset(this.game.character);
          this.seat = assigned;
          this.lastSeatSwitchTime = Date.now();
          this.sendSeat();
        }
      }
      // Only the driver controls motion and fuel. A lone passenger owns unpowered coasting.
      const authority = VEHICLE_SEATS.map(seat => bike.userData[seatField(seat)]).find(Boolean);
      const owner = remote.find(([id]) => id === authority)?.[1];
      const body = bike.userData.rigidBody;
      const collider = body?.isValid() && body.numColliders() ? body.collider(0) : null;
      if (owner?.recovery?.active && collider) {
        owner.recoveryBike = bike;
        if (!this.recoverySensors.has(bike)) {
          this.recoverySensors.set(bike, collider.isSensor());
          collider.setSensor(true);
        }
      } else if (this.recoverySensors.has(bike)) {
        collider?.setSensor(this.recoverySensors.get(bike)!);
        this.recoverySensors.delete(bike);
      }
      if (owner) {
        if (bike === this.lastDriven && bike.userData.vehicleDriver) this.lastDriven = null;
        const state = owner.state.motorbike;
        bike.userData.vehicleLinkRemote = state;
        this.durability.receive(bike, state, authority);
        this.coasting.delete(bike);
        const frameDt = Math.max(0, Math.min(dt, 0.1));
        this.boost.receive(bike, state.turbo, dt);
        this.body.receive(bike, lampsFromState(state), state);
        if (bike.userData.vehicleDriver) this.receiveOperation(bike, state);
        let sample = this.remoteMotionSamples.get(bike);
        if (!sample || sample.state !== state) {
          sample = { state, age: 0 };
          this.takeTrail(bike, state);
          this.remoteMotionSamples.set(bike, sample);
        } else {
          sample.age = Math.min(0.1, sample.age + frameDt);
        }
        // Advance the last received target, not the rendered bike plus a correction toward
        // a frozen packet. The latter repeatedly accelerates/brakes between 20 Hz updates.
        const predicted = new THREE.Vector3(0, 0, -state.speed * sample.age)
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), state.yaw).applyQuaternion(this.networkGravityFrame(state))
          .add(new THREE.Vector3(state.position.x, state.position.y, state.position.z));
        predicted.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(this.networkGravityFrame(state)), (state.verticalSpeed ?? 0) * sample.age);
        if (state.velocity) predicted.copy(new THREE.Vector3().fromArray(state.velocity)).multiplyScalar(sample.age).add(new THREE.Vector3(state.position.x, state.position.y, state.position.z));
        const position = bike.position.clone().lerp(predicted, 1 - Math.exp(-15 * frameDt));
        const yaw = getMotorbikeHeading(bike);
        const diff = Math.atan2(Math.sin(state.yaw - yaw), Math.cos(state.yaw - yaw));
        const frame = vehicleGravity(bike).frame.clone().slerp(this.networkGravityFrame(state), 1 - Math.exp(-15 * frameDt));
        receiveVehicleGravity(bike, state.gravityOrientation, frame, state.gravityTransitionRemaining ?? 0);
        // Use vehicle yaw, never passenger aim or an interpolated avatar's old seat offset.
        this.applyRemoteTransform(bike, position, yaw + diff * (1 - Math.exp(-15 * frameDt)), state.rotation ? bike.quaternion.clone().slerp(new THREE.Quaternion().fromArray(state.rotation), 1 - Math.exp(-15 * frameDt)) : undefined);
        bike.userData.vehicleToppled = state.toppled === true;
        bike.userData.vehicleSurfaceSupported = state.surfaceSupported === true;
        if (state.autoStabilize !== undefined) bike.userData.logicProperties.autoStabilize = state.autoStabilize;
        if (state.landingAssistEnabled !== undefined) bike.userData.logicProperties.landingAssistEnabled = state.landingAssistEnabled;
        if (state.landingAssistMode !== undefined) bike.userData.logicProperties.landingAssistMode = state.landingAssistMode;
        bike.userData.vehicleMotion = { speed: state.speed, verticalSpeed: state.verticalSpeed ?? 0, lean: state.lean,
          // Climbing also changes the height: only its driver knows whether it touches the ground.
          ...(typeof state.surfaceSupported === 'boolean' ? { grounded: state.surfaceSupported } : undefined), ...(state.power === undefined ? undefined : { power: state.power }) };
        if (state.power !== undefined) bike.spinRotors?.(state.power, frameDt);
        bike.userData.logicProperties.consumableUse = Math.max(0, Math.min(state.fuel, bike.userData.logicProperties.maxConsumableUse));
        if (isRigid(bike)) this.poseRemoteWheels(bike, state, frameDt);
        else bike.animateMotorbike?.(state.speed * Math.min(dt, 0.05), state.steering, state.lean);
        if (state.jetpackActive) this.spawnBikeJetpackEffect(bike, state.jetpackVFX || 'Humo y Fuego');
        if (state.isDrifting) {
          const remotePivoting = Boolean(Math.abs(state.speed) < 0.35 && Math.abs(state.steering) > 0.05);
          this.spawnTireTrack(bike, state.driftMarkDuration ?? bike.userData.logicProperties?.driftMarkDuration ?? 4, remotePivoting);
        } else {
          this.endBikeTracks(bike);
        }
      } else if (authority === this.playerId && this.isDriver) {
        this.remoteMotionSamples.delete(bike);
        this.coasting.delete(bike);
      } else if (!bike.userData.vehicleDriver && !this.coasting.has(bike) && (previousDriver || (authority === this.playerId && bike.userData.rigidBody?.isKinematic()))) {
        const motion = bike.userData.vehicleMotion;
        if (previousDriver && previousDriver !== this.playerId) this.letRiderOut(bike, network.remotePlayers.get(previousDriver));
        // Whoever lost the connection will never tell where it stops: whoever answers for it now does.
        const orphan = previousDriver && previousDriver !== this.playerId && !network.remotePlayers.has(previousDriver);
        this.startCoasting(bike, motion?.speed ?? 0, motion?.verticalSpeed ?? 0, authority === this.playerId || !!orphan && this.durability.answers(bike));
      }
      for (const [id, player] of remote) {
        const seat = seats.get(id);
        if (!seat) continue;
        const props = normalizeMotorbikeSettings(bike.userData.logicProperties);
        const hip = player.currentType === 'skin' ? 0.625 : 0.7;
        const definition = vehicleDefinition(bike), place = definition?.seats.find(entry => entry.id === seat), frame = seatFrame(bike, seat);
        const position = seatPosition(bike, seat, props, hip, undefined, frame).applyQuaternion(bike.quaternion).add(bike.position);
        syncVehicleGravity(player, bike);
        const turn = seatTurn(bike, seat), anchorRotation = frame ? new THREE.Quaternion().setFromRotationMatrix(frame) : null;
        const anchorYaw = anchorRotation ? new THREE.Euler().setFromQuaternion(anchorRotation, 'YXZ').y : 0;
        const facing = bike.quaternion.clone().multiply(anchorRotation ?? new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
        player.syncVehicleSeat?.(position, getMotorbikeHeading(bike) + turn + anchorYaw, seat, bike.userData.vehicleMotion?.lean ?? this.lean, dt, facing, seatPose(bike, seat), definition && place ? { vehicle: bike, definition, seat: place, frame } : undefined);
      }
      // What somebody else did to it is theirs to tell.
      if ([previousDriver, bike.userData.vehicleDriver].some(id => id && id !== this.playerId)) this.vehicleEvents?.sync(bike);
      if (bike === this.mounted && this.isPassenger) {
        this.lean = bike.userData.vehicleMotion?.lean ?? 0;
        const hasRemoteDriver = Boolean(bike.userData.vehicleDriver && bike.userData.vehicleDriver !== this.playerId);
        this.syncRider(hasRemoteDriver ? dt : 0, hasRemoteDriver);
      }
    }
  }

  private poseRemoteWheels(bike: MotorbikeVisual, state: any, dt: number) {
    const definition = vehicleDefinition(bike)!, poses: Array<{ length: number; spin: number; steer: number }> = bike.userData.remoteWheels ??= [];
    definition.wheels.forEach((wheel, i) => {
      const pose = poses[i] ??= { length: 0, spin: 0, steer: 0 }, ease = 1 - Math.exp(-18 * dt);
      pose.length += ((state.suspension?.[i] ?? 0) - pose.length) * ease;
      pose.steer += ((wheel.steer ? state.steering * THREE.MathUtils.degToRad(definition.handling.steerAngle) * 0.8 : 0) - pose.steer) * ease;
      // A belt goes round at the speed of its own side.
      const t = definition.tracks, turn = t ? state.steering * THREE.MathUtils.degToRad(THREE.MathUtils.lerp(t.pivot, t.turn, Math.min(1, Math.abs(state.speed) / Math.max(1, bike.userData.logicProperties.maxSpeed ?? 12)))) * wheel.position[0] : 0;
      pose.spin += (state.speed + turn) / wheel.radius * dt;
    });
    bike.poseWheels?.(poses, state.steering);
  }

  /** Share of the consumption of its creator that the engine is really asking for. */
  private craftLoad(bike: MotorbikeVisual, kind: 'rotor' | 'hull' | 'wing' | 'hover' | 'legs') {
    const state = this.wheeled.craft(bike);
    return !state ? 0 : kind === 'rotor' ? (state.landed ? 0.1 : 0.7) * state.power : state.power;
  }
  /** What the instruments of each family read. All of it is the state of the physics; nothing is made up. */
  private instruments() {
    const bike = this.mounted, definition = bike ? vehicleDefinition(bike) : null;
    if (!bike || !definition) return undefined;
    const state = this.wheeled.craft(bike), family = vehicleFamily(bike);
    const control = this.pointerFree ? null : this.controlAt(0, 0), notice = control ? `CLIC: ${USE_NAMES[control.use!].toUpperCase()}` : operationNotice(bike, { engine: keyName(OPERATION_KEYS.engine), parking: keyName(OPERATION_KEYS.parking) });
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(bike.quaternion), heading = (Math.atan2(nose.x, -nose.z) * 180 / Math.PI + 360) % 360;
    if (!state) return { family: definition.controller, medium: family.medium, heading, ...(notice ? { status: notice } : {}) };
    let altitude: number | undefined;
    if (family.medium === 'air') {
      const down = vehicleUp(bike).negate(), hit = this.game.world.castRay(new RAPIER.Ray(bike.position, down), 400, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.game.character.collider, bike.userData.rigidBody);
      const water = this.water.heightAt(bike.position.x, bike.position.y - (hit?.timeOfImpact ?? 400), bike.position.z);
      altitude = Math.max(0, Math.min(hit?.timeOfImpact ?? Infinity, water === null ? Infinity : bike.position.y - water) - bike.userData.originalScale.y / 2);
    }
    return { family: definition.controller, medium: family.medium, altitude, climb: this.verticalSpeed, power: state.power, heading,
      status: notice || (definition.controller === 'boat' ? (state.driving || state.wet > 0.1 ? '' : 'FUERA DEL AGUA') : state.stalled && this.speed > 3 ? 'PÉRDIDA' : definition.controller === 'creature' ? '' : this.grounded ? 'EN TIERRA' : 'EN VUELO') };
  }

  private show(message: string, fuel?: number, maxFuel = 1) {
    if (this.game.hud?.updateVehicle) {
      const props = this.mounted?.userData.logicProperties;
      const design = this.mounted ? vehicleDefinition(this.mounted)?.hud : undefined;
      const camera = this.feedback.camera, controller = this.game.cameraController;
      const inside = camera?.kind === 'mount' && controller?.mode !== 'free-fly' && (!this.game.playerConfigManager || controller?.activeProfileId === `vehicle-${camera.id}`);
      const hud = vehicleHudSelection(design, this.isPassenger, inside);
      this.game.hud.updateVehicle((this.isDriver || this.isPassenger && hud) && props && !this.game.character.isDead ? {
        speed: Math.abs(this.speed) * 3.6,
        // The end of the scale is what it can reach: the extra of a jetpack or a turbo only counts for whoever has one.
        maxSpeed: (props.maxSpeed + (!vehicleDefinition(this.mounted!)?.craft && this.getSelectedJetpack() ? props.jetpackMaxSpeedBonus : 0) + (this.boost.of(this.mounted)?.speed ?? 0)) * 3.6,
        fuel: props.consumableUse, maxFuel: props.maxConsumableUse,
        durability: props.durability, maxDurability: props.maxDurability,
        durabilityEnabled: props.durabilityEnabled, jetpack: this.vehicleJetpackActive,
        ...(hud ? { hud } : {}),
        ...(this.boost.of(this.mounted) ? { turbo: this.boost.of(this.mounted)!.mode === 'fuel' ? undefined : this.boost.state(this.mounted!).reserve, turboActive: this.boost.state(this.mounted!).active } : undefined),
        ...this.gears.read(this.mounted),
        ...this.instruments(),
      } : null);
      // Keep transient interaction errors visible; only replace the old driving readout.
      if (fuel !== undefined) {
        if (this.hud) this.hud.style.display = 'none';
        return;
      }
    }
    if (!this.hud || !this.readout || !this.fuelBar) return;
    this.hud.style.display = 'block';
    this.readout.style.whiteSpace = 'pre-line';
    const props = this.mounted?.userData.logicProperties;
    const durability = props?.durabilityEnabled ? `
Durabilidad ${Math.ceil(props.durability)} / ${props.maxDurability}${isMotorbikeBroken(props) ? ' · AVERIADA' : ''}` : '';
    this.readout.textContent = message + durability;
    this.fuelBar.style.display = fuel === undefined ? 'none' : 'block';
    this.fuelBar.max = maxFuel;
    this.fuelBar.value = fuel ?? 0;
  }

  private handleBikeFallDeath(bike: MotorbikeVisual) {
    // 1. Immediately cut all Tron wall segments and destroy all colliders/buffers
    this.tronWalls.clearBike(bike);
    this.endBikeTracks(bike);
    const mine = this.mounted === bike || this.durability.answers(bike);

    // 2. If the local player is mounted on this bike, dismount and trigger fall death
    if (this.mounted === bike) {
      this.dismount(true);
      if (!this.game.character.isDead) {
        if (this.game.deathManager) {
          this.game.deathManager.handleDeath({ cause: "fall", details: "Caída de vehículo" });
        } else {
          this.game.character.currentHealth = 0;
          this.game.character.emit("healthChanged", { current: 0, max: this.game.character.maxHealth });
          this.game.character.respawn();
        }
      }
    }

    // 3. Clear coasting and reset motion properties
    this.coasting.delete(bike);
    bike.userData.vehicleMotion = { speed: 0, verticalSpeed: 0, lean: 0 };
    bike.userData.vehicleToppled = false;
    for (const seat of VEHICLE_SEATS) bike.userData[seatField(seat)] = null;

    // 4. Reset transform back to initial spawn position and orientation
    const spawnPos = bike.userData.spawnPosition ?? new THREE.Vector3(0, 5, 0);
    const spawnQuat = bike.userData.spawnQuaternion ?? new THREE.Quaternion();

    bike.position.copy(spawnPos);
    bike.quaternion.copy(spawnQuat);

    // 5. Reset Rapier rigid body translation, rotation, and velocities
    const body = bike.userData.rigidBody;
    if (body?.isValid()) {
      body.setTranslation(spawnPos, true);
      body.setRotation(spawnQuat, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      body.setNextKinematicTranslation(spawnPos);
      body.setNextKinematicRotation(spawnQuat);
    }

    // 6. Reset physics state and gravity orientation
    this.physicsOf(bike).reset(bike, [0, 0, 0]);
    const gravity = vehicleGravity(bike);
    gravity.orientation = 'down';
    gravity.frame.set(0, 0, 0, 1);
    gravity.start = undefined;

    // 7. Network sync if connected so all clients see the vehicle parked back at spawn
    if (this.game.networkManager?.isConnected) {
      this.game.networkManager.sendPlayerAction('motorbikePark', this.networkStateFor(bike, 0, 0, 0, 0));
    }
    if (mine) this.vehicleEvents.fire(bike, 'recovered');
  }

  dispose() {
    this.vehicleEvents.muted = true;
    this.dismount(true);
    this.signalEvents.abort();
    this.speedLines.dispose();
    this.speedTrails.dispose();
    this.game.sceneManager?.afterDraw?.delete(this.prepare); this.beforeDraw?.(); this.shaders.dispose();
    this.tronWalls.dispose();
    this.tireTracks.dispose();
    this.damageEffects.dispose();
    this.body.dispose();
    this.fall.reset(this.game.character);
    for (const [bike] of this.coasting) {
      const body = bike.userData.rigidBody;
      if (!body?.isValid()) continue;
      body.setTranslation(bike.position, true);
      body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
    this.coasting.clear();
    this.bikePhysics.dispose();
    this.wheeled.dispose();
    this.game.world.removeCharacterController(this.controller);
    this.game.cameraController?.setYawConstraint?.(null);
    this.hud?.remove();
    this.stunts?.dispose();
    this.feedback.dispose();
  }
}
