import * as THREE from "three";
import { LIMB } from "../character/emotes/EmotePose";
import type { SeatLife, SeatPose, SeatReaction, Vec3, VehicleController, VehicleDefinition, VehicleMotion, VehicleSeatPlace } from "../../../server/shared/vehicleContract";
import { riderFit, type RiderPoints } from "./riderFit";
import { motionState, selectMotion, type MotionInput } from "./vehicleMotions";

/**
 * What a body does on its own with what its vehicle does. Everything comes from what each screen already knows of the ride,
 * so nothing travels for it. It only moves hips, trunk and head: hands and feet are solved afterwards and stay where they hold.
 * Its space is the hips of the rider: +x their left, +y up, +z ahead, in metres of a rider of size 1.
 */
const { clamp, smoothstep } = THREE.MathUtils;

// ---- which reactions, and how much ----
/** Only what can happen to who goes like this in a vehicle like this. */
export function reactionsFor(controller: VehicleController, pose: SeatPose, driver = true): SeatReaction[] {
	return ["lean", "push", "bumps", ...(controller === "creature" ? ["gait" as const] : []), ...(pose === "stand" || pose === "crouch" ? ["balance" as const] : []), ...(driver ? ["look" as const, "work" as const] : []), "breath"];
}
/** A cabin holds the body more than a saddle or a board. */
const LOOSE: Record<VehicleController, number> = { motorbike: 0.9, wheeled: 0.8, tracked: 0.7, helicopter: 0.7, plane: 0.7, boat: 0.9, hover: 1, creature: 1 };
export function lifeFor(controller: VehicleController, pose: SeatPose, driver = true): SeatLife {
	const held = LOOSE[controller] * (pose === "recline" ? 0.8 : 1);
	return Object.fromEntries(reactionsFor(controller, pose, driver).map((r) => [r, r === "gait" || r === "breath" || r === "work" ? 1 : Number(held.toFixed(2))]));
}
/** For what is new: a vehicle that already says how its people move keeps it, and an old one is never touched. */
export function withLife(definition: VehicleDefinition): VehicleDefinition {
	return { ...definition, seats: definition.seats.map((s) => s.life ? s : { ...s, life: lifeFor(definition.controller, s.pose, s.id === "driver") }) };
}
export const livesOn = (seat: VehicleSeatPlace): SeatLife | undefined => seat.life && !seat.life.off ? seat.life : undefined;

// ---- room around the head ----
/** Metres the head can move without touching anything. */
export interface LifeRoom { up: number; side: number; fore: number; back: number; inside: boolean }
const OPEN: LifeRoom = { up: 0.06, side: 0.3, fore: 0.3, back: 0.3, inside: false };
const rooms = new WeakMap<VehicleSeatPlace, { glb?: THREE.Object3D; look: VehicleDefinition["look"]; room: LifeRoom }>();
export function lifeRoom(definition: VehicleDefinition, seat: VehicleSeatPlace, glb?: THREE.Object3D): LifeRoom {
	const known = rooms.get(seat); if (known && known.glb === glb && known.look === definition.look) return known.room;
	const k = seat.body?.scale ?? 1, turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (seat.yaw ?? 0) * Math.PI / 180), head = new THREE.Vector3(0, 0.9 * k, 0).add(new THREE.Vector3(...seat.position));
	let near = definition, room = OPEN;
	if (definition.look.kind === "parts") {
		const parts = definition.look.parts.filter((p) => { const reach = Math.hypot(...p.size) / 2 + 0.85 * k, dy = p.position[1] - head.y, dz = p.position[2] - head.z; return Math.min(Math.hypot(p.position[0] - head.x, dy, dz), p.mirror ? Math.hypot(-p.position[0] - head.x, dy, dz) : Infinity) < reach; });
		near = { ...definition, look: { kind: "parts", parts } };
	}
	if (near.look.kind === "glb" ? glb : near.look.kind === "parts" && near.look.parts.length) {
		const hits = (by: THREE.Vector3) => { by.applyQuaternion(turn); const out = new Map<string, number>(); for (const i of riderFit(near, { ...seat, position: seat.position.map((n, axis) => n + by.getComponent(axis)) as Vec3 }, glb)) if (i.body === "head") out.set(i.part, Math.max(i.depth, out.get(i.part) ?? 0)); return out; };
		const rest = hits(new THREE.Vector3()), free = (...by: Vec3) => [...hits(new THREE.Vector3(...by))].every(([part, depth]) => depth <= (rest.get(part) ?? 0) + 0.004);
		const most = (full: number, steps: number[], ok: (m: number) => boolean) => { for (const s of steps) if (ok(full * s)) return full * s; return 0; };
		const up = most(OPEN.up, [1, 0.4], (m) => free(0, m, 0)), inside = up < OPEN.up || !free(0, 0.18, 0) || !free(0, 0.36, 0);
		// Riders do not count glass as a wall; whoever goes under a roof does not put the head out of the window either.
		const side = inside ? 0.12 : OPEN.side, along = inside ? 0.18 : OPEN.fore, steps = [1, 0.5, 0.2];
		room = { up, inside, side: most(side, steps, (m) => free(m, 0, 0) && free(-m, 0, 0)), fore: most(along, steps, (m) => free(0, 0, -m)), back: most(along, steps, (m) => free(0, 0, m)) };
	}
	rooms.set(seat, { glb, look: definition.look, room }); return room;
}

// ---- what is felt ----
export interface RideSignals {
	/** m/s ahead. */
	speed: number;
	/** -1 to 1, left is positive. */
	steer: number;
	/** m/s the seat goes up. */
	vertical: number;
	/** Radians per second, left is positive. */
	turn: number;
	/** How high its right side and its nose are: 0 is level, 1 straight up. */
	tilt: number;
	nose: number;
	/** What the vehicle's own body is being moved with, and the time it was really moved: it stops far away and out of sight. */
	motion?: MotionInput;
	clock?: number;
}
/** Reads the ride from where the seat is, frame after frame: the same for who drives, who goes along and whoever sees them from another computer. */
export class RideSense {
	private at = new THREE.Vector3(); private was = new THREE.Vector3(); private ahead = new THREE.Vector3(); private wasAhead = new THREE.Vector3();
	private up = new THREE.Vector3(); private right = new THREE.Vector3(); private q = new THREE.Quaternion(); private frameQ = new THREE.Quaternion(); private known = false;
	readonly signals: RideSignals = { speed: 0, steer: 0, vertical: 0, turn: 0, tilt: 0, nose: 0 };
	reset() { this.known = false; }
	read(vehicle: THREE.Object3D, seat: VehicleSeatPlace, frame: THREE.Matrix4 | null | undefined, speed: number, steer: number, gravityUp: THREE.Vector3, dt: number): RideSignals {
		const s = this.signals; if (dt < 1e-4) return s;
		vehicle.updateWorldMatrix(true, false); this.at.fromArray(seat.position); vehicle.getWorldQuaternion(this.q);
		if (frame) { this.at.applyMatrix4(frame); this.q.multiply(this.frameQ.setFromRotationMatrix(frame)); }
		vehicle.localToWorld(this.at); this.up.set(0, 1, 0).applyQuaternion(this.q); this.ahead.set(0, 0, -1).applyQuaternion(this.q); this.right.set(1, 0, 0).applyQuaternion(this.q);
		s.speed = Number.isFinite(speed) ? speed : 0; s.steer = Number.isFinite(steer) ? clamp(steer, -1, 1) : 0;
		// Placed somewhere else at once is not a blow.
		if (this.known && this.at.distanceTo(this.was) < 3 + 90 * dt) { s.vertical = (this.at.dot(this.up) - this.was.dot(this.up)) / dt; s.turn = clamp(Math.asin(clamp(this.wasAhead.cross(this.ahead).dot(this.up), -1, 1)) / dt, -8, 8); } else s.vertical = s.turn = 0;
		s.tilt = this.right.dot(gravityUp); s.nose = this.ahead.dot(gravityUp); s.motion = vehicle.userData.visualInput; s.clock = vehicle.userData.visualClock;
		this.was.copy(this.at); this.wasAhead.copy(this.ahead); this.known = true; return s;
	}
}

// ---- pieces that move with time ----
/** Damped spring, solved exactly for the whole step: it gives the same at 30 and at 120 frames. */
class Spring {
	x = 0; v = 0;
	constructor(private w: number, private z: number) {}
	to(target: number, dt: number) {
		const { w, z } = this, d = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt), c = Math.cos(d * dt), s = Math.sin(d * dt), x = this.x - target;
		this.x = target + e * (x * c + (this.v + z * w * x) / d * s); this.v = e * (this.v * c - (z * w * this.v + w * w * x) / d * s); return this.x;
	}
	reset() { this.x = this.v = 0; }
}
const ease = (from: number, to: number, tau: number, dt: number) => from + (to - from) * (1 - Math.exp(-dt / tau));
/** Slow and never the same twice in a row, without chance: 1 at most. */
const wander = (t: number) => Math.sin(t) * 0.55 + Math.sin(t * 1.73 + 1.3) * 0.3 + Math.sin(t * 0.61 + 4) * 0.15;

/** Goes with the legs: the same motion, at the same pace and from the same moment as the vehicle plays it. */
class Gait {
	phase = 0; rate = 0; running = 0; amount = 0;
	private active?: VehicleMotion; private previous?: MotionInput["previous"]; private elapsed = 0; private landing = 0; private clock?: number;
	reset() { this.phase = this.rate = this.running = this.amount = this.elapsed = this.landing = 0; this.active = undefined; this.previous = undefined; this.clock = undefined; }
	private seconds(m: VehicleMotion, clips?: readonly THREE.AnimationClip[]) { const { play } = m; return Math.max(0.05, play.kind === "poses" ? play.duration : play.kind === "clip" ? clips?.filter((c) => c.name === play.clip)[play.index ?? 0]?.duration ?? 1 : 1); }
	step(motions: readonly VehicleMotion[] | undefined, clips: readonly THREE.AnimationClip[] | undefined, input: MotionInput, clock: number | undefined, dt: number) {
		const by = clock === undefined ? dt : this.clock === undefined ? 0 : Math.max(0, clock - this.clock), speed = Math.abs(input.speed); this.clock = clock;
		let moving = input.ridden && input.grounded && speed > 0.15, run = speed / Math.max(0.01, input.maxSpeed) > 0.42;
		if (!motions?.length) { this.rate = clamp(speed / 2.2, 0.8, 2.6); this.phase = (this.phase + by * this.rate) % 1; }
		else if (by > 0) {
			let state = motionState({ ...input, previous: this.previous });
			const land = motions.find((m) => m.when === "land");
			if (state === "land") this.landing = land ? Math.min(1.2, this.seconds(land, clips) / land.speed) : 0;
			else if (this.previous === "land" && this.landing > 0 && (state === "idle" || state === "walk" || state === "run")) { this.landing -= by; if (this.landing > 0) state = "land"; }
			this.previous = state; const motion = selectMotion(motions, state);
			if (motion !== this.active) { this.active = motion; this.elapsed = 0; }
			if (motion) { const pace = motion.speed * (motion.pace ? Math.max(0.1, speed / Math.max(0.01, input.maxSpeed)) : 1), long = this.seconds(motion, clips); this.elapsed += by * pace; this.phase = this.elapsed / long % 1; this.rate = pace / long; }
			moving = state === "walk" || state === "run"; run = state === "run";
		} else { moving = this.previous === "walk" || this.previous === "run"; run = this.previous === "run"; }
		this.amount = ease(this.amount, moving ? 1 : 0, 0.18, dt); this.running = ease(this.running, run ? 1 : 0, 0.22, dt);
	}
}

/** How much each posture gives: radians multiply, metres down and up for the hips. */
const GIVES: Record<SeatPose, { pitch: number; roll: number; dip: number; rise: number }> = {
	sit: { pitch: 0.75, roll: 0.8, dip: 0.022, rise: 0.014 }, recline: { pitch: 0.4, roll: 0.5, dip: 0.012, rise: 0.006 }, ride: { pitch: 1, roll: 1, dip: 0.055, rise: 0.045 },
	stand: { pitch: 1.05, roll: 1.15, dip: 0.17, rise: 0.04 }, crouch: { pitch: 0.9, roll: 1, dip: 0.12, rise: 0.06 }, hang: { pitch: 1, roll: 1, dip: 0, rise: 0 },
};
/** Everything about a seat that does not change while riding. */
export interface LifeSetup { life: SeatLife; controller: VehicleController; pose: SeatPose; driver: boolean; /** Radians the trunk already leans. */ lean: number; scale: number; room: LifeRoom; motions?: readonly VehicleMotion[]; clips?: readonly THREE.AnimationClip[]; seed: number }
export function lifeSetup(definition: VehicleDefinition, seat: VehicleSeatPlace, glb?: THREE.Object3D): LifeSetup | null {
	const life = livesOn(seat); if (!life) return null;
	return { life, controller: definition.controller, pose: seat.pose, driver: seat.id === "driver", lean: (seat.body?.lean ?? (seat.pose === "recline" ? -25 : 0)) * Math.PI / 180, scale: seat.body?.scale ?? 1, room: lifeRoom(definition, seat, glb), motions: definition.motions, clips: glb?.animations, seed: seat.id.length * 1.7 + (seat.id.at(-1) === "3" ? 5 : 0) };
}
/** An arm or a leg that holds on to something. `root` is where it hangs from with the body at rest; `limit`, how far it reaches. */
export interface LifeLimb { on: boolean; arm: boolean; root: THREE.Vector3; target: THREE.Vector3; limit: number }
export const lifeLimb = (arm: boolean): LifeLimb => ({ on: false, arm, root: new THREE.Vector3(), target: new THREE.Vector3(), limit: 0 });
const REACH = { arm: LIMB.arm.a + LIMB.arm.b - 0.003, leg: LIMB.leg.a + LIMB.leg.b - 0.003 };
/** What was already too far stays exactly as far. */
export const holdLimb = (limb: LifeLimb) => { limb.limit = Math.max(limb.arm ? REACH.arm : REACH.leg, limb.root.distanceTo(limb.target)); };
const HEAD = 0.9, SHOULDERS = new THREE.Vector3(0, 0.5625, 0), STILL = new THREE.Quaternion();

/** The body itself: what it feels goes to springs, and what the springs say, to hips, trunk and head. */
export class RiderLife {
	/** Radians and metres. Whoever draws it reads `off`, `turn` and `head`, after `place`. */
	pitch = 0; roll = 0; yaw = 0; lift = 0; side = 0; headYaw = 0; headPitch = 0; /** How open the arms that hold nothing are. */ arms = 0; swingPitch = 0; swingRoll = 0;
	readonly off = new THREE.Vector3(); readonly turn = new THREE.Quaternion(); readonly head = new THREE.Quaternion();
	private t = 0; private started = false; private v1 = 0; private v2 = 0; private u1 = 0; private u2 = 0; private spin = 0;
	private springs = { pitch: new Spring(9, 0.55), roll: new Spring(7.5, 0.6), yaw: new Spring(9, 0.75), hips: new Spring(15, 0.45), side: new Spring(7, 0.7), nod: new Spring(6.5, 0.5), look: new Spring(6, 0.85), arms: new Spring(8, 0.6) };
	private gait = new Gait(); private euler = new THREE.Euler(0, 0, 0, "YXZ"); private step = new THREE.Vector3(); private maxLift = 1; private hanging = false;
	private plain: MotionInput = { speed: 0, maxSpeed: 22, grounded: true, ridden: true };

	reset() { this.t = 0; this.started = false; this.v1 = this.v2 = this.u1 = this.u2 = this.spin = 0; for (const s of Object.values(this.springs)) s.reset(); this.gait.reset(); this.pitch = this.roll = this.yaw = this.lift = this.side = this.headYaw = this.headPitch = this.arms = this.swingPitch = this.swingRoll = 0; this.off.set(0, 0, 0); this.turn.identity(); this.head.identity(); }

	update(setup: LifeSetup, signals: RideSignals, dt: number) {
		if (!(dt > 0)) return;
		const { life, controller, pose, driver, room, scale } = setup, much = (r: SeatReaction) => life[r] ?? 0, gives = GIVES[pose], S = this.springs, standing = pose === "stand" || pose === "crouch";
		this.t += dt; const t = this.t + setup.seed;
		// Getting on something that already moves is not a start.
		if (!this.started) { this.v1 = this.v2 = signals.speed; this.u1 = this.u2 = signals.vertical; this.started = true; }
		// Each memory feeds the next one and all of them the springs: a long frame goes through them in short steps.
		const steps = Math.min(16, Math.max(1, Math.ceil(dt * 125 - 0.05))); for (let i = 0; i < steps; i++) this.feel(setup, signals, dt / steps);
		const moving = smoothstep(Math.abs(this.v1), 0.4, 3), idle = 1 - moving, balance = standing ? much("balance") : 0, breath = much("breath"), lung = Math.sin(t * 1.5);
		this.arms = Math.max(0, S.arms.x); this.side = S.side.x; this.yaw = S.yaw.x; this.lift = S.hips.x + breath * 0.003 * lung;
		this.pitch = S.pitch.x + breath * (0.011 * lung * (0.4 + 0.6 * idle) + 0.012 * idle * wander(t * 0.5)); this.roll = S.roll.x + breath * idle * 0.02 * wander(t * 0.37 + 2);
		this.headYaw = S.look.x + (driver ? breath * idle * 0.15 * wander(t * 0.43 + 7) : 0); this.headPitch = S.nod.x - breath * 0.008 * lung;
		if (balance) { this.roll += balance * moving * 0.016 * wander(t * 3.1); this.pitch += balance * moving * 0.014 * wander(t * 2.6 + 3); }
		if (controller === "creature" && much("gait") > 0) {
			const g = this.gait, plain = this.plain; plain.speed = signals.speed; g.step(setup.motions, setup.clips, signals.motion ?? plain, signals.motion && signals.clock, dt);
			// Walking lifts twice in each turn of the legs and galloping once. Nobody is shaken harder than a real saddle does.
			const twice = (1 - g.running) * (1 - smoothstep(g.rate, 1.5, 2.6)), beat = 2 * Math.PI * g.rate * (1 + twice), a = much("gait") * g.amount, high = Math.min(pose === "sit" ? 0.018 : 0.034, 20 / Math.max(1, beat * beat)), p = g.phase * 2 * Math.PI;
			this.lift += a * high * (twice * Math.cos(2 * p) + (1 - twice) * Math.cos(p)); this.pitch += a * ((0.018 + 0.03 * g.running) * Math.sin(p) + 0.07 * g.running) * gives.pitch; this.roll += a * 0.018 * twice * Math.sin(p); this.headPitch -= a * 0.02 * g.running * Math.sin(p + 0.6);
		}
		// The head never goes further than the room there is around it.
		const away = (m: number) => Math.asin(clamp(m / (HEAD * scale), 0, 0.5)), sideways = away(room.side * 0.65);
		this.side = clamp(this.side, -0.05, 0.05) * (room.inside ? 0 : 1); this.roll = clamp(this.roll, -sideways, sideways); this.pitch = clamp(this.pitch, -away(room.back), away(room.fore)); this.yaw = clamp(this.yaw, -0.25, 0.25); this.lift = clamp(this.lift, -0.2, 0.06);
		const gazeMost = clamp(room.side * 0.35 / (0.2475 * scale), 0.1, 0.6); this.headYaw = clamp(this.headYaw, -gazeMost, gazeMost); this.headPitch = clamp(this.headPitch, -0.2, 0.25) * (room.inside ? 0 : 1);
		// Whoever lies back rises when brought forward: the hips give what the roof does not.
		this.maxLift = room.up / scale - Math.max(0, HEAD * (Math.cos(setup.lean + this.pitch) * Math.cos(this.roll) - Math.cos(setup.lean)));
		this.hanging = pose === "hang";
		if (this.hanging) { this.swingPitch = this.pitch * 1.6; this.swingRoll = this.roll * 1.6; this.pitch *= 0.3; this.roll *= 0.25; this.lift = this.side = 0; } else this.swingPitch = this.swingRoll = 0;
		this.level = room.inside ? 1 : 0.72;
	}
	/** From the ride to the springs. */
	private feel({ life, controller, pose, driver }: LifeSetup, signals: RideSignals, dt: number) {
		// The difference between a quick and a slow memory of the speed is the push, without the noise of dividing by each frame.
		this.v1 = ease(this.v1, signals.speed, 0.06, dt); this.v2 = ease(this.v2, this.v1, 0.14, dt); this.u1 = ease(this.u1, signals.vertical, 0.03, dt); this.u2 = ease(this.u2, this.u1, 0.08, dt); this.spin = ease(this.spin, signals.turn, 0.08, dt);
		const much = (r: SeatReaction) => life[r] ?? 0, gives = GIVES[pose], S = this.springs, standing = pose === "stand" || pose === "crouch", { steer } = signals;
		const push = clamp((this.v1 - this.v2) / 0.14 / 9, -1.4, 1.4), raw = (this.u1 - this.u2) / 0.08 / 14, blow = clamp(Math.sign(raw) * Math.max(0, Math.abs(raw) - 0.03), -1, 1.6), curve = clamp(this.v1 * this.spin / 9, -1.4, 1.4), moving = smoothstep(Math.abs(this.v1), 0.4, 3);
		// On top of something one goes into the curve; inside a cabin one is thrown out of it, less if the vehicle banks.
		const into = controller === "motorbike" || controller === "creature" || controller === "hover" || standing, balance = standing ? much("balance") : 0;
		const roll = much("lean") * (into ? -curve * (controller === "motorbike" ? 0.13 : 0.2) : clamp(curve - signals.tilt * 1.09, -1.2, 1.2) * 0.11) * gives.roll + balance * clamp(signals.tilt, -0.5, 0.5) * 0.45;
		const pitch = much("push") * (push > 0 ? -push * 0.15 : -push * 0.2) * gives.pitch + much("bumps") * Math.max(0, blow) * 0.09 * gives.pitch + balance * clamp(signals.nose, -0.5, 0.5) * 0.45;
		S.roll.to(roll, dt); S.pitch.to(pitch, dt); S.hips.to(-much("bumps") * blow * (blow > 0 ? gives.dip : gives.rise) - balance * (0.025 + 0.02 * moving), dt);
		// Standing, the hips go the other way so that the weight stays over the feet; astride, they go with it.
		S.side.to(standing ? roll * 0.14 : pose === "ride" ? -roll * 0.07 : 0, dt);
		// The head is heavier and arrives later.
		S.nod.to(-pitch * 0.5 + much("bumps") * Math.max(0, blow) * 0.1, dt);
		S.yaw.to(driver ? much("work") * steer * Math.abs(steer) * 0.16 : 0, dt); S.look.to(driver ? much("look") * clamp(this.spin * 0.35 + steer * 0.22 * (0.4 + 0.6 * moving), -0.5, 0.5) : 0, dt);
		S.arms.to(balance * (0.35 + 0.65 * Math.min(1, Math.abs(curve) + Math.abs(push) + Math.abs(blow))) * (0.4 + 0.6 * moving), dt);
	}
	private level = 1;

	/** Turns what the body wants into where it goes, as far as the hands and feet that hold on let it. */
	place(limbs: readonly LifeLimb[]) {
		if (!this.settle(1, limbs)) { let low = 0, high = 1; for (let i = 0; i < 8; i++) { const s = (low + high) / 2; if (this.settle(s, limbs)) low = s; else high = s; } this.settle(low, limbs); }
		// Eyes stay near the horizon whatever the trunk does; then they look where it goes.
		this.head.copy(this.turn).slerp(STILL, this.level); this.euler.set(this.headPitch, this.headYaw, 0); this.head.premultiply(HEAD_TURN.setFromEuler(this.euler));
	}
	private settle(s: number, limbs: readonly LifeLimb[]): boolean {
		const { off, step } = this; this.turn.setFromEuler(this.euler.set(this.pitch * s, this.yaw * s, this.roll * s));
		if (this.hanging) off.copy(SHOULDERS).sub(step.copy(SHOULDERS).applyQuaternion(this.turn)); else off.set(this.side * s, Math.min(this.lift, this.maxLift) * s, 0);
		const most = Math.max(0, this.maxLift) + 1e-4;
		// Straight legs pull the hips back down over the feet; arms only stop the trunk.
		for (let i = 0; i < 10; i++) { let far = 0; for (const l of limbs) if (l.on && !l.arm) { step.copy(l.target).sub(l.root).sub(off); const d = step.length(), over = d - l.limit; if (over > 1e-5) { off.addScaledVector(step, over / d); far = Math.max(far, over); } } if (far < 5e-4) break; }
		if (off.y > most && s > 0) return false;
		for (const l of limbs) if (l.on) { step.copy(l.root); if (l.arm) step.applyQuaternion(this.turn); if (step.add(off).distanceTo(l.target) > l.limit + 0.0015) return false; }
		return true;
	}
}
const HEAD_TURN = new THREE.Quaternion();

/** Whether a hand rests on a piece. One left in the air is for balance and goes with the body; in a model of one's own there is no way to tell, so it stays. */
export function handHeld(definition: VehicleDefinition, seat: VehicleSeatPlace, at: Vec3 | undefined): boolean {
	if (!at) return false;
	if (definition.look.kind !== "parts" || seat.body?.grip) return true;
	const p = new THREE.Vector3(), q = new THREE.Quaternion();
	return definition.look.parts.some((part) => [1, ...(part.mirror ? [-1] : [])].some((m) => {
		p.set(at[0] * m, at[1], at[2]).sub(new THREE.Vector3(...part.position)).applyQuaternion(q.setFromEuler(new THREE.Euler(...(part.rotation.map((n) => n * Math.PI / 180) as Vec3))).invert());
		return Math.hypot(...p.toArray().map((n, i) => Math.max(0, Math.abs(n) - part.size[i] / 2))) < 0.13;
	}));
}
/** Where a hand that holds nothing goes: with the trunk, and a little more open. */
export function openHand(out: THREE.Vector3, body: RiderLife, side: number) { return out.applyQuaternion(body.turn).add(body.off).add(OPENED.set(side * 0.07 * body.arms, 0.05 * body.arms, 0)); }
const OPENED = new THREE.Vector3();

// ---- the figure of the Studio ----
const AXIS = new THREE.Vector3(0, 0.45, 1).normalize(), v = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2]);
/** The reference points of a body, as they are while it reacts. */
export function livePoints(definition: VehicleDefinition, seat: VehicleSeatPlace, rest: RiderPoints, body: RiderLife, steer = 0, wheel?: Vec3): RiderPoints {
	const k = seat.body?.scale ?? 1, hip = v(seat.position), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (seat.yaw ?? 0) * Math.PI / 180 + Math.PI), back = q.clone().invert();
	const inside = (p: Vec3) => v(p).sub(hip).applyQuaternion(back).divideScalar(k), outside = (p: THREE.Vector3) => p.clone().multiplyScalar(k).applyQuaternion(q).add(hip).toArray() as Vec3;
	const center = seat.body?.grip ?? (seat.id === "driver" ? wheel : undefined), out = { ...rest };
	const parts = ([["shoulderL", "elbowL", "handL", true], ["shoulderR", "elbowR", "handR", true], ["hipL", "kneeL", "footL", false], ["hipR", "kneeR", "footR", false]] as const).map(([from, joint, tip, arm]) => {
		const limb = lifeLimb(arm), given = tip === "handL" || tip === "handR" ? seat.body?.[tip] : undefined; limb.root.copy(inside(rest[from]));
		const at = v(rest[tip]); if (arm && center && (seat.pose === "sit" || given)) { const c = v(center); at.sub(c).applyAxisAngle(AXIS, steer * 2.6).add(c); }
		limb.target.copy(inside(at.toArray() as Vec3));
		limb.on = arm ? seat.pose === "sit" && !given || seat.pose === "hang" || handHeld(definition, seat, given) || seat.pose === "ride" && seat.id === "driver" && !given : seat.pose !== "hang" || !!seat.body?.[tip as "footL" | "footR"];
		holdLimb(limb); return { from, joint, tip, limb, pole: inside(rest[joint]).sub(limb.root), side: Math.sign(limb.root.x) };
	});
	body.place(parts.map((p) => p.limb));
	const swing = new THREE.Quaternion().setFromEuler(new THREE.Euler(body.swingPitch, 0, body.swingRoll));
	for (const { from, joint, tip, limb, pole, side } of parts) {
		const root = limb.root.clone(), target = limb.target.clone(); if (limb.arm) { root.applyQuaternion(body.turn); pole.applyQuaternion(body.turn); } root.add(body.off);
		if (!limb.on) { if (limb.arm) openHand(target, body, side); else { target.sub(limb.root).applyQuaternion(swing).add(root); pole.applyQuaternion(swing); } }
		const { a, b } = limb.arm ? LIMB.arm : LIMB.leg, way = target.sub(root), d = clamp(way.length(), Math.abs(a - b) + 0.01, a + b); way.normalize();
		// A straight limb folds the way knees and elbows do.
		pole.z += limb.arm ? -0.01 : 0.01; pole.addScaledVector(way, -pole.dot(way)).normalize(); const along = (a * a - b * b + d * d) / (2 * d);
		out[from] = outside(root); out[joint] = outside(root.clone().addScaledVector(way, along).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)))); out[tip] = outside(root.addScaledVector(way, d));
	}
	const facing = back.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rest.head.rotation.map((n) => n * Math.PI / 180) as Vec3)))), neck = inside(rest.head.center).sub(new THREE.Vector3(0, 0.225, 0).applyQuaternion(facing)).applyQuaternion(body.turn).add(body.off);
	facing.premultiply(body.head); const e = new THREE.Euler().setFromQuaternion(q.clone().multiply(facing), "XYZ");
	out.head = { center: outside(neck.add(new THREE.Vector3(0, 0.225, 0).applyQuaternion(facing))), size: rest.head.size, rotation: [e.x, e.y, e.z].map(THREE.MathUtils.radToDeg) as Vec3 };
	return out;
}
