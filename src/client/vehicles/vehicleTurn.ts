import * as THREE from "three";
import type { Vec3, VehicleDefinition, VehicleWheel } from "../../../server/shared/vehicleContract";

const middleOf = (d: VehicleDefinition) => d.wheels.reduce((s, w) => s + w.position[2], 0) / (d.wheels.length || 1);
const LETTERS = ["x", "y", "z"] as const;
const tidy = (n: number, digits: number) => Number(n.toFixed(digits)) || 0;
/**
 * A quarter of a turn of an imported model, with everything that was placed on it: wheels, seats, doors, lamps, links,
 * joints, poses, extra boxes. Around `y` it changes which end is the front; around `x` it stands up what came lying.
 * People keep looking ahead: what turns is what they are sitting in.
 */
export function quarterTurn(d: VehicleDefinition, around: "x" | "y" = "y"): void {
	if (d.look.kind !== "glb") return;
	const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(around === "x" ? 1 : 0, around === "y" ? 1 : 0, 0), Math.PI / 2), back = turn.clone().invert();
	const q = ([x, y, z]: Vec3): Vec3 => (around === "y" ? [z, y, -x] : [x, -z, y]).map((n) => tidy(n, 4)) as Vec3, swap = ([x, y, z]: Vec3): Vec3 => (around === "y" ? [z, y, x] : [x, z, y]);
	/** Where an axis ends up, and whether it now points the other way. */
	const axis = (name: "x" | "y" | "z") => { const to = q(LETTERS.map((l) => Number(l === name)) as Vec3), at = to.findIndex((n) => n); return { name: LETTERS[at], flipped: to[at] < 0 }; };
	const { look } = d, radians = (v: Vec3) => new THREE.Euler(...(v.map(THREE.MathUtils.degToRad) as Vec3)), degrees = (e: THREE.Euler) => [e.x, e.y, e.z].map((n) => tidy(THREE.MathUtils.radToDeg(n), 2)) as Vec3;
	look.rotation = degrees(new THREE.Euler().setFromQuaternion(turn.clone().multiply(new THREE.Quaternion().setFromEuler(radians(look.rotation))))); look.offset = q(look.offset);
	const middle = middleOf(d), roles = (w?: VehicleWheel) => w && { steer: w.steer, drive: w.drive, handbrake: w.handbrake }, front = roles(d.wheels.find((w) => w.position[2] < middle - 0.01)) ?? { steer: true, drive: false, handbrake: false }, rear = roles([...d.wheels].sort((a, b) => b.position[2] - a.position[2])[0]) ?? { steer: false, drive: true, handbrake: true };
	d.size = swap(d.size); d.handling.centerOfMass = q(d.handling.centerOfMass);
	for (const box of [d.chassis, ...(d.contacts ?? [])]) { box.center = q(box.center); box.size = swap(box.size); }
	for (const w of d.wheels) w.position = q(w.position);
	for (const s of d.seats) { s.position = q(s.position); if (s.exit) s.exit = q(s.exit); if (s.entry) s.entry = q(s.entry); }
	for (const c of d.cameras) if (c.kind === "mount") c.position = q(c.position);
	for (const door of d.doors ?? []) { const to = axis(door.axis); door.hinge = q(door.hinge); door.axis = to.name; if (to.flipped) door.angle = -door.angle; }
	for (const r of d.rotors ?? []) { const to = axis(r.axis); r.position = q(r.position); r.axis = to.name; if (to.flipped) { if (r.reverse) delete r.reverse; else r.reverse = true; } }
	for (const link of d.links ?? []) { const to = axis(link.axis); link.pivot = q(link.pivot); link.axis = to.name; if (to.flipped && link.motion !== "glow") { link.from = -link.from; link.to = -link.to; } }
	for (const light of d.lights ?? []) {
		light.position = q(light.position);
		if (around === "y") light.yaw = ((light.yaw + 90 + 540) % 360) - 180;
		else { const way = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(light.pitch), THREE.MathUtils.degToRad(light.yaw), 0, "YXZ")).applyQuaternion(turn); light.pitch = tidy(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(way.y, -1, 1))), 1); if (Math.hypot(way.x, way.z) > 1e-3) light.yaw = tidy(THREE.MathUtils.radToDeg(Math.atan2(-way.x, -way.z)), 1); }
	}
	for (const j of d.joints ?? []) { j.pivot = q(j.pivot); if (j.tip) j.tip = q(j.tip); }
	for (const { play } of d.motions ?? []) if (play.kind === "poses") for (const key of play.keys) for (const pose of Object.values(key.joints)) {
		if (pose.p) pose.p = q(pose.p); if (pose.r) pose.r = degrees(new THREE.Euler().setFromQuaternion(turn.clone().multiply(new THREE.Quaternion().setFromEuler(radians(pose.r))).multiply(back)));
	}
	if (d.craft?.kind === "hull") d.craft.propeller = q(d.craft.propeller);
	if (around === "x") return;
	// Steering and traction belong to the end, not to the wheel: the ones now ahead do what the front ones did.
	const ahead = middleOf(d); for (const w of d.wheels) Object.assign(w, w.position[2] < ahead - 0.01 ? front : rear);
}
/** Rows of segments follow the front: with another front they are chosen again. Returns whether there were any. */
export function turnVehicle(d: VehicleDefinition, quarters: number, around: "x" | "y" = "y"): boolean {
	const times = ((Math.round(quarters) % 4) + 4) % 4; for (let i = 0; i < times; i++) quarterTurn(d, around);
	const lost = times > 0 && !!d.chain; if (lost) { for (const s of d.seats) if (d.chain!.segments.some((x) => x.id === s.anchor)) delete s.anchor; delete d.chain; } return lost;
}
