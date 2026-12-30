import * as THREE from "three";
import type { VehicleCamera, VehicleDefinition, VehicleFeel, VehicleSeatId } from "../../../server/shared/vehicleContract";
import { ENGINES, type GearState, type VehicleGearbox } from "../../../server/shared/vehicleGearbox";
import { normalizeCameraProfiles, type CameraProfile } from "../camera/cameraProfiles";
import { VehicleAudio, type EngineSignal } from "./VehicleAudio";
import { VehiclesInTheWay } from "./vehiclesInTheWay";
import { vehicleComfort } from "./vehicleComfort";
import { vehicleDefinition, vehicleFloor } from "./vehicleDefinition";
import type { CraftState } from "./craftForces";
import { VehicleDust } from "./VehicleDust";
import { seeThroughGlass } from "./vehicleParts";
import { vehicleUp } from "./VehicleGravity";
import { VEHICLE_SURFACES, VehicleSurfaces } from "./vehicleSurface";
import type { VehicleHit, WheelState } from "./WheeledPhysics";

const clamp = THREE.MathUtils.clamp, RAD = Math.PI / 180;
export interface DriveFrame { speed: number; verticalSpeed: number; maxSpeed: number; throttle: number; grounded: boolean; wheels: readonly WheelState[] | null; skidding: boolean; /** How much the boost pushes, 0 to 1. */ turbo?: number; /** Its gearbox. Absent when it has none. */ gears?: Readonly<GearState>; box?: Readonly<VehicleGearbox>; craft?: Readonly<CraftState> | null }

/** What tells the driver that it is fast, heavy or sliding. Reads the real state of the vehicle and never changes it. */
export class VehicleFeedback {
	readonly audio = new VehicleAudio();
	readonly dust: VehicleDust;
	private foam: VehicleDust;
	readonly surfaces: VehicleSurfaces;
	private chosen = new WeakMap<THREE.Object3D, string>();
	private vehicle: THREE.Object3D | null = null;
	private seat: VehicleSeatId | null = null;
	private inTheWay = new VehiclesInTheWay();
	private push = 0;
	private shake = 0;
	private shakeAge = 0;
	private turbo = 0;
	private kick = 0; private nod = 0; private buzz = 0; private popped = 0;
	private lookingOut: THREE.Object3D | null = null;
	private lastSpeed = 0;
	private lastFall = 0;
	private wasGrounded = true;
	private dustDebt = 0;
	private signal: EngineSignal = { speed: 0, maxSpeed: 1, throttle: 0, slip: 0, airborne: false };
	private view = new THREE.Quaternion();
	private viewReady = false;
	private tmp = new THREE.Vector3();
	private turn = new THREE.Quaternion();
	private euler = new THREE.Euler();

	/** The gears of what somebody else drives. */
	gearsOf: (vehicle: THREE.Object3D, dt: number, speed: number, throttle: number) => { gears: Readonly<GearState>; box: Readonly<VehicleGearbox> } | undefined = () => undefined;
	/** Engine and horn of any vehicle, told by whoever knows. */
	heard: (vehicle: THREE.Object3D) => { on: boolean; horn: boolean } = () => ({ on: true, horn: false });

	constructor(private game: any, scene: THREE.Scene) {
		this.dust = new VehicleDust(scene); this.foam = new VehicleDust(scene, true);
		this.surfaces = new VehicleSurfaces(() => scene.children);
	}

	// ---- cameras of the rig ----
	private get cameras(): VehicleCamera[] {
		return (this.vehicle && vehicleDefinition(this.vehicle)?.cameras.filter((camera) => !camera.seat || camera.seat === this.seat)) || [];
	}
	get camera(): VehicleCamera | null { const list = this.cameras; return list.find((c) => c.id === this.chosen.get(this.vehicle!)) ?? list[0] ?? null; }
	/** The following camera in the terms the game's camera already understands. A map that sets its own vehicle camera goes first. */
	get profile(): CameraProfile | null { const camera = this.camera; return camera && this.vehicle ? cameraProfile(camera, vehicleDefinition(this.vehicle)!.feel) : null; }
	mount(vehicle: THREE.Object3D, seat: VehicleSeatId) {
		if (this.game.cameraController) this.game.cameraController.passVehicle = vehicleDefinition(vehicle) ? (other: THREE.Object3D) => this.inTheWay.passes(vehicle, other) : null;
		this.vehicle = vehicle; this.seat = seat; this.push = this.shake = this.turbo = 0; this.viewReady = false; this.lastFall = 0; this.wasGrounded = true;
		this.lastSpeed = vehicle.userData.vehicleMotion?.speed ?? 0;
		const camera = this.camera, controller = this.game.cameraController;
		if (camera?.kind !== "chase" || !controller) return;
		controller.phi = clamp(-camera.pitch * RAD, controller.minPhi ?? -1, controller.maxPhi ?? 1.4);
		// The view starts behind the vehicle, whatever side the rider got on from. On walls and ceilings the camera finds it by itself.
		const front = new THREE.Vector3(0, 0, -1).applyQuaternion(vehicle.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(vehicle.quaternion);
		if (up.y > 0.8) controller.theta = Math.atan2(front.x, front.z);
	}
	/** Clear windows from the seat, tinted again as soon as the view leaves it. */
	private windows() {
		const inside = this.vehicle && this.camera?.kind === "mount" ? this.vehicle : null; if (inside === this.lookingOut) return;
		if (this.lookingOut) seeThroughGlass(this.lookingOut, false); if (inside) seeThroughGlass(inside, true); this.lookingOut = inside;
	}
	dismount() { this.vehicle = this.seat = null; this.windows(); if (this.game.cameraController) this.game.cameraController.passVehicle = null; }
	/** Tab. False when the vehicle has one camera or none, so that the game keeps doing what it did. */
	cycleCamera(): boolean {
		const list = this.cameras;
		if (list.length < 2) return false;
		this.pick(list[(list.indexOf(this.camera!) + 1) % list.length].id);
		return true;
	}
	pick(id: string) {
		if (!this.vehicle) return;
		this.chosen.set(this.vehicle, id); this.viewReady = false;
		if (this.game.playerConfigManager?.refreshRoleCamera) this.game.playerConfigManager.refreshRoleCamera();
		else this.game.cameraController?.applyProfile(this.profile);
	}

	/** Looking from a seat with doors or a cabin around it. */
	private get indoors() { const d = vehicleDefinition(this.vehicle!); return this.camera?.kind === "mount" && (!!d?.doors?.length || d?.controller === "helicopter" || d?.controller === "plane"); }
	/** After every step of the driven vehicle. */
	drive(dt: number, frame: DriveFrame) {
		if (!this.vehicle || dt <= 0) return;
		const definition = vehicleDefinition(this.vehicle), feel = definition?.feel, wheels = frame.wheels;
		const slip = wheels ? wheels.reduce((most, w) => (w.contact ? Math.max(most, w.slip) : most), 0) : frame.skidding ? 0.8 : 0;
		Object.assign(this.signal, { speed: frame.speed, maxSpeed: frame.maxSpeed, throttle: frame.throttle, slip, airborne: !frame.grounded, power: frame.craft?.power, gears: frame.gears, box: frame.box, turbo: frame.turbo ?? 0, loose: !!wheels?.some((w) => w.contact && w.slip > 0.25 && this.surfaces.at(w.ground) !== "road") });
		this.turbo = frame.turbo ?? 0;
		if (!feel) return;
		if (this.turbo > 0.3 && feel.dust && definition) this.flames(dt, definition);
		const pull = clamp((frame.speed - this.lastSpeed) / dt, -30, 30);
		this.push += (pull - this.push) * (1 - Math.exp(-5 * dt));
		if (Math.abs(frame.speed - this.lastSpeed) > 5) this.knock(Math.abs(frame.speed - this.lastSpeed) / 14, feel.impacts);
		if (frame.grounded && !this.wasGrounded && this.lastFall < -3) { this.knock((-this.lastFall - 3) / 11, feel.impacts); if (feel.dust) this.burst(wheels); }
		if (frame.gears && frame.box) this.engine(dt, frame.gears, frame.box, frame.throttle, definition!);
		this.lastSpeed = frame.speed; this.wasGrounded = frame.grounded; this.lastFall = frame.grounded ? 0 : frame.verticalSpeed;
		this.shakeAge += dt; this.shake *= Math.exp(-7 * dt);
		if (feel.dust && wheels) this.trail(dt, wheels, frame);
		if (feel.dust && frame.craft?.wet && definition) this.wake(dt, frame.speed, definition);
	}
	/** What an engine with gears does to whoever sits on it: the nod of each change, the buzz near the red and the flame of a bang. */
	private engine(dt: number, gears: Readonly<GearState>, box: Readonly<VehicleGearbox>, throttle: number, definition: VehicleDefinition) {
		const red = ENGINES[box.engine].red;
		if (gears.cut > 0 && gears.since <= dt * 1.5) this.nod = gears.shove > 0 ? 1.6 : gears.blip > 0 ? 0.6 : 1;
		this.nod *= Math.exp(-7 * dt);
		const wanted = gears.limiter ? 1 : throttle > 0 ? clamp((gears.revs - red + 0.12) / 0.2, 0, 0.7) : 0; this.buzz += (wanted - this.buzz) * (1 - Math.exp(-12 * dt));
		const bang = this.audio.pops(this.vehicle!); if (bang !== this.popped) { this.popped = bang; if (definition.feel.dust) for (let i = 0; i < 2; i++) this.flames(0.03, definition); }
	}
	/** A blow against something: heard and felt by who is on board, with a puff where it touched. */
	hit(vehicle: THREE.Object3D, hit: VehicleHit) {
		const feel = vehicleDefinition(vehicle)?.feel;
		if (!feel || vehicle !== this.vehicle || hit.into < 2.5) return;
		// Leaning on a wall keeps touching it: only a blow harder than what is still shaking counts.
		const strength = clamp(hit.into / 14, 0, 1);
		if (strength <= this.shake + 0.05) return;
		this.knock(strength, feel.impacts);
		if (feel.dust) for (let i = 0; i < Math.ceil(strength * 5); i++) this.dust.emit(hit.point, hit.normal, this.tmp.set(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).multiplyScalar(4), "#cfc8ba", 0.3 + strength * 0.3);
	}
	private knock(strength: number, wanted: number) {
		strength = clamp(strength, 0, 1);
		if (strength < 0.06) return;
		this.shake = Math.max(this.shake, strength * wanted); this.shakeAge = 0;
		this.audio.hit(strength);
	}
	private trail(dt: number, wheels: readonly WheelState[], frame: DriveFrame) {
		this.dustDebt = Math.min(3, this.dustDebt + dt * 34);
		if (this.dustDebt < 1) return;
		const up = vehicleUp(this.vehicle!);
		for (let i = 0; i < wheels.length && this.dustDebt >= 1; i++) {
			const wheel = wheels[(i + Math.floor(this.shakeAge * 60)) % wheels.length];
			if (!wheel.contact) continue;
			const loose = VEHICLE_SURFACES[this.surfaces.at(wheel.ground)].dust, sliding = wheel.slip > 0.42 && Math.abs(frame.speed) > 3;
			if (!sliding && !(loose && Math.abs(frame.speed) > 5 && Math.random() < 0.5)) continue;
			this.tmp.set(0, 0, 0.6 * Math.sign(frame.speed || 1)).applyQuaternion(this.vehicle!.quaternion).multiplyScalar(1 + Math.abs(frame.speed) * 0.05);
			this.dust.emit(wheel.point, up, this.tmp, loose ?? "#dfe4e8", 0.3 + Math.min(0.35, Math.abs(frame.speed) * 0.012));
			this.dustDebt--;
		}
	}
	/** Two or three sparks a frame from behind: with thirty cars boosting at once they are still a handful of points. */
	private flames(dt: number, { size }: VehicleDefinition) {
		this.dustDebt = Math.min(3, this.dustDebt + dt * 55);
		const up = vehicleUp(this.vehicle!), turn = this.vehicle!.quaternion;
		for (; this.dustDebt >= 1; this.dustDebt--) this.dust.emit(new THREE.Vector3((Math.random() - 0.5) * size[0] * 0.3, -size[1] * 0.12, size[2] * 0.52).applyQuaternion(turn).add(this.vehicle!.position), up, this.tmp.set((Math.random() - 0.5) * 0.8, 0.2, 5 - Math.abs(this.lastSpeed)).applyQuaternion(turn), Math.random() < 0.7 ? "#ffb347" : "#fff0b0", 0.17, 0.34);
	}
	/** Foam at the stern and at both sides of the bow. */
	private wake(dt: number, speed: number, definition: VehicleDefinition) {
		const { chassis: { center, size } } = definition, surface = vehicleFloor(definition) + 0.05;
		this.dustDebt = Math.min(4, this.dustDebt + dt * Math.min(44, Math.abs(speed) * 3));
		const up = vehicleUp(this.vehicle!), turn = this.vehicle!.quaternion;
		for (; this.dustDebt >= 1; this.dustDebt--) {
			const stern = Math.random() < 0.6, side = Math.random() < 0.5 ? -1 : 1;
			const at = new THREE.Vector3(center[0] + side * size[0] * (stern ? 0.3 : 0.5), surface, center[2] + size[2] * (stern ? 0.52 : -0.12)).applyQuaternion(turn).add(this.vehicle!.position);
			this.tmp.set(side * (stern ? 0.5 : 1.6), 0, 1).applyQuaternion(turn).multiplyScalar(0.4 + Math.abs(speed) * 0.05);
			this.foam.emit(at, up, this.tmp, "#f4fbfd", 0.4 + Math.min(0.4, Math.abs(speed) * 0.025), 1.4);
		}
	}
	private burst(wheels: readonly WheelState[] | null) {
		const up = vehicleUp(this.vehicle!);
		for (const wheel of wheels ?? []) if (wheel.contact) for (let i = 0; i < 2; i++) this.dust.emit(wheel.point, up, this.tmp.set(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(3), VEHICLE_SURFACES[this.surfaces.at(wheel.ground)].dust ?? "#cfc8ba", 0.45, 0.6);
	}

	/** Once per frame. `others` are the vehicles that other players drive. */
	update(dt: number, camera: THREE.Camera | undefined, others: readonly THREE.Object3D[]) {
		this.dust.update(dt); this.foam.update(dt); this.windows();
		const driven: Parameters<VehicleAudio["update"]>[0] = [];
		const add = (vehicle: THREE.Object3D, own: boolean, signal: EngineSignal) => { const feel = vehicleDefinition(vehicle)?.feel; if (feel && vehicle.visible) driven.push({ vehicle, feel, own, signal: Object.assign(signal, this.heard(vehicle)), inside: vehicle === this.vehicle && this.indoors }); };
		if (this.vehicle && this.seat === "driver") { this.surfaces.update(dt); add(this.vehicle, true, this.signal); }
		for (const vehicle of others) {
			const speed = vehicle.userData.vehicleMotion?.speed ?? 0;
			// Only its speed arrives: gaining it is gas, losing it is not.
			const was = vehicle.userData.heardSpeed ?? speed, gain = (speed - was) / Math.max(dt, 1e-3); vehicle.userData.heardSpeed = speed;
			const gas = vehicle.userData.heardGas = (vehicle.userData.heardGas ?? 0.5) + ((gain < -1.5 ? 0 : Math.min(1, Math.abs(speed) / 8)) - (vehicle.userData.heardGas ?? 0.5)) * (1 - Math.exp(-8 * dt)), throttle = Math.min(1, Math.abs(speed) / 8);
			add(vehicle, vehicle === this.vehicle, { speed, maxSpeed: vehicle.userData.logicProperties?.maxSpeed ?? 22, throttle, ...(this.gearsOf(vehicle, dt, speed, gas) ?? {}), gas, slip: 0, airborne: false, power: vehicle.userData.vehicleMotion?.power });
		}
		this.audio.update(driven, camera, dt);
	}

	/** Looking through their own eyes nobody sees their own head, but they do see their hands. Only for the frame being drawn; null when the camera is somewhere else. */
	hideOwnHead(): (() => void) | null {
		if (!this.vehicle || this.camera?.kind !== "mount" || this.game.cameraController?.mode === "free-fly") return null;
		const character = this.game.character, skin = character?.polygonModelSkin, head: THREE.Object3D | undefined = skin?.headGroup, lens = this.game.cameraController?.camera;
		if (!head?.visible || !lens || character.getActiveModelGroup?.() !== character.polygonModelSkin.model) return null;
		// The group turns at the neck: the eyes are a quarter of a metre over it.
		if (lens.position.distanceTo(head.getWorldPosition(this.tmp).addScaledVector(vehicleUp(this.vehicle), 0.25)) > 0.75) return null;
		// The chest would cover the instruments: only the arms and legs stay.
		const hidden = [head, ...(skin.upperBodyGroup?.children ?? [])].filter((part: THREE.Object3D, i, all) => part.visible && part !== skin.leftArmGroup && part !== skin.rightArmGroup && all.indexOf(part) === i);
		for (const part of hidden) part.visible = false;
		return () => { for (const part of hidden) part.visible = true; };
	}
	private glanceYaw = 0; private glancePitch = 0; private glanceIdle = 0;
	/** Turning the head in the cabin. It comes back to the road on its own once the vehicle moves. */
	glance(dx: number, dy: number) {
		if (!this.vehicle || this.camera?.kind !== "mount") return;
		this.glanceIdle = 0; this.glanceYaw = clamp(this.glanceYaw - dx * 0.0022, -2.1, 2.1); this.glancePitch = clamp(this.glancePitch - dy * 0.0022, -0.9, 0.7);
	}
	/** After the game's camera has decided where it goes: fixed cameras take over, and weight and knocks are added on top. */
	afterCamera(dt: number) {
		const vehicle = this.vehicle, camera: THREE.PerspectiveCamera | undefined = this.game.cameraController?.camera, view = this.camera;
		if (!vehicle || !camera || !view || this.game.cameraController.mode === "free-fly") return;
		const definition = vehicleDefinition(vehicle)!, comfort = vehicleComfort(), feel = definition.feel;
		const mounted = view.kind === "mount" && (!this.game.playerConfigManager || this.game.cameraController.activeProfileId === `vehicle-${view.id}`);
		if (!mounted) this.glanceYaw = this.glancePitch = 0;
		else if ((this.glanceIdle += dt) > 1.4 && Math.abs(this.signal.speed) > 3) { const back = Math.exp(-dt * 3); this.glanceYaw *= back; this.glancePitch *= back; }
		if (mounted) {
			const size = vehicle.userData.originalScale ?? { x: definition.size[0], y: definition.size[1], z: definition.size[2] };
			camera.position.set(view.position[0] * size.x / definition.size[0], view.position[1] * size.y / definition.size[1], view.position[2] * size.z / definition.size[2]).applyQuaternion(vehicle.quaternion).add(vehicle.position);
			this.turn.copy(vehicle.quaternion).multiply(Q.setFromEuler(this.euler.set(clamp(view.pitch * RAD + this.glancePitch, -1.5, 1.5), view.yaw * RAD + this.glanceYaw, 0, "YXZ")));
			// Bumps are felt, the chatter of every pebble is not.
			if (!this.viewReady) { this.view.copy(this.turn); this.viewReady = true; } else this.view.slerp(this.turn, 1 - Math.exp(-dt / 0.045));
			camera.quaternion.copy(this.view);
			const fov = view.fov + 8 * feel.camera * comfort.fov * clamp(Math.abs(this.signal.speed) / 40, 0, 1);
			if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
		}
		// The lens opens at once and stays a little open, on top of what speed already does; whoever turned speed zoom off never sees it. Only the lens: a new layer of effects would stop the picture to be prepared.
		this.kick += ((this.turbo > 0.05 ? 1 : 0) - this.kick) * (1 - Math.exp(-2.2 * dt));
		if (this.turbo > 0.01) { const fov = camera.fov + (8 + 9 * (1 - this.kick)) * this.turbo * comfort.fov * feel.camera; camera.fov += (fov - camera.fov) * (1 - Math.exp(-9 * dt)); camera.updateProjectionMatrix(); }
		const lag = clamp(this.push * 0.014 * feel.camera * comfort.shake, -0.32, 0.32) * (mounted ? 0.12 : 1);
		const jolt = this.shake * comfort.shake * Math.sin(this.shakeAge * 34) * (mounted ? 0.05 : 0.16);
		// Tenths of a degree and millimetres: felt, never read as a shaking picture.
		const sway = feel.camera * comfort.shake;
		if (sway && (this.nod > 0.01 || this.buzz > 0.02)) camera.quaternion.multiply(this.turn.setFromEuler(this.euler.set((-this.nod * 0.011 + this.buzz * 0.0011 * Math.sin(this.shakeAge * 97)) * sway, 0, this.buzz * 0.0009 * Math.sin(this.shakeAge * 83) * sway, "YXZ")));
		if (lag) camera.position.add(this.tmp.set(0, 0, lag).applyQuaternion(vehicle.quaternion));
		if (Math.abs(jolt) > 0.0005) camera.position.addScaledVector(vehicleUp(vehicle), jolt);
		camera.updateMatrixWorld();
	}
	dispose() { this.dismount(); this.audio.dispose(); this.dust.dispose(); this.foam.dispose(); }
}
const Q = new THREE.Quaternion();
/** A camera of the rig in the terms the game's camera already understands. */
export function cameraProfile(camera: VehicleCamera, feel: VehicleFeel): CameraProfile | null {
	const chase = camera.kind === "chase", [x, y, z] = camera.position, comfort = vehicleComfort();
	return normalizeCameraProfiles([{
		id: `vehicle-${camera.id}`, name: camera.name, style: "third-person", behavior: "modern", distance: chase ? Math.abs(z) : 5, height: chase ? Math.max(0.5, y) : 1.2, shoulder: chase ? x : 0, fov: camera.fov, smoothing: 0.12, speedFov: chase ? 16 * feel.camera * comfort.fov : 0,
		transition: "smooth", transitionSeconds: 0.35, orientationMode: "auto", orientationReference: "target-heading", recenterDelaySeconds: 0.9, recenterSpeed: 4, recenterDeadZoneDeg: 1, maxAngularLagDeg: 20, anticipationSeconds: 0.12 * feel.camera, collisionResponse: "pull-in", collisionMinDistance: 1.5, collisionRecoverSpeed: 5,
	}])[0] ?? null;
	}
