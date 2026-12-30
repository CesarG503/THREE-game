import * as THREE from "three";
import { VEHICLE_LIMITS, type MotionPose, type VehicleDefinition, type VehicleJoint, type VehicleMotion, type VehiclePart, type Vec3 } from "../../../../server/shared/vehicleContract";
import { pathOf } from "../../../../server/shared/vehicleGroups";
import { styleEase } from "../../character/emotes/EmoteStyles";
import { articulate, dropJoint, jointAcross } from "./vehicleExpression";
import { partPiece, type Piece } from "./pieceRoles";
import { roundVec } from "./vehicleDraft";

type Poses = Extract<VehicleMotion["play"], { kind: "poses" }>;
type Named = Piece & { name?: string };
const minus = (a: readonly number[], b: readonly number[]) => a.map((n, i) => n - b[i]) as Vec3, dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, n, i) => sum + n * b[i], 0), far = (a: readonly number[], b: readonly number[]) => Math.hypot(...minus(a, b)), middle = (p: Piece) => p.min.map((n, i) => (n + p.max[i]) / 2) as Vec3;

// ---- the two points of a piece: where it turns, and where it touches or holds ----
/** The point somebody would take it by: the one its creator chose, the next articulation, or its far end. */
export function tipOf(d: VehicleDefinition, joint: VehicleJoint, pieces: readonly Piece[]): Vec3 {
	if (joint.tip) return joint.tip;
	const next = (d.joints ?? []).filter((j) => j.parent === joint.id).sort((a, b) => far(b.pivot, joint.pivot) - far(a.pivot, joint.pivot))[0]; if (next && far(next.pivot, joint.pivot) > 0.05) return next.pivot;
	if (!pieces.length) return [joint.pivot[0], joint.pivot[1] - 0.3, joint.pivot[2]];
	const min = [0, 1, 2].map((i) => Math.min(...pieces.map((p) => p.min[i]))), max = [0, 1, 2].map((i) => Math.max(...pieces.map((p) => p.max[i]))), reach = [0, 1, 2].map((i) => Math.max(max[i] - joint.pivot[i], joint.pivot[i] - min[i])), long = reach.indexOf(Math.max(...reach)), at = min.map((n, i) => (n + max[i]) / 2) as Vec3;
	at[long] = max[long] - joint.pivot[long] >= joint.pivot[long] - min[long] ? max[long] : min[long]; return roundVec(at);
}
const twinPart = (parts: readonly VehiclePart[], p: VehiclePart) => Math.abs(p.position[0]) < 0.03 ? undefined : parts.find((o) => o !== p && o.shape === p.shape && far(o.position, [-p.position[0], p.position[1], p.position[2]]) < 0.03 && far(o.size, p.size) < 0.03);
export interface PointPlaced { joint?: string; why?: string }
/**
 * A point on a piece: from then on it turns there. What was drawn as one limb, a group, goes together; on something that already turns it is
 * a knee, and whatever is beyond the point bends with it. `both` does the same on the other side.
 */
export function placePoint(d: VehicleDefinition, piece: Named, at: Vec3, both: boolean, holder?: string): PointPlaced {
	const { look } = d; if (look.kind === "motorbike") return { why: "La moto original ya trae sus movimientos." };
	const taken = [...d.wheels, ...(d.doors ?? []), ...(d.rotors ?? []), ...(d.links ?? []), ...(d.chain?.segments ?? [])];
	if (look.kind === "glb") {
		if (d.joints?.some((j) => j.node === piece.id)) { const j = d.joints.find((x) => x.node === piece.id)!; j.pivot = roundVec(at); return { joint: j.id }; }
		if (taken.some((x) => "node" in x && x.node === piece.id)) return { why: "Esa pieza ya se mueve como rueda, puerta u otra parte." };
		const id = articulate(d, [piece], at); if (!id) return { why: `Un vehículo admite hasta ${VEHICLE_LIMITS.joints} puntos de giro.` };
		if (holder) d.joints!.find((j) => j.id === id)!.parent = holder; return { joint: id };
	}
	const part = look.parts.find((p) => p.id === piece.id); if (!part) return { why: "No encontré esa pieza." };
	const twin = twinPart(look.parts, part), mirrored: Vec3 = [-at[0], at[1], at[2]], held = part.follows;
	const one = (p: VehiclePart, point: Vec3): PointPlaced => {
		const joint = d.joints?.find((j) => j.id === p.follows);
		if (p.follows && !joint) return { why: "Esa pieza ya se mueve con otra parte del vehículo." };
		if (joint) {
			if (far(point, joint.pivot) < 0.05) return { joint: joint.id };
			// Solid pieces do not bend in their middle: it goes to the end of the touched one, where it meets the next. The nearest end, never the one it already turns on.
			const box = partPiece(p), centre = p.mirror && point[0] * p.position[0] < 0 ? [-p.position[0], p.position[1], p.position[2]] as Vec3 : p.position, half = box.max.map((n, i) => (n - box.min[i]) / 2), holds = centre.every((n, i) => Math.abs(joint.pivot[i] - n) <= half[i] + 0.02);
			const out = minus(holds ? point : centre, joint.pivot), long = out.map(Math.abs).indexOf(Math.max(...out.map(Math.abs))), sign = Math.sign(out[long]) || 1, near = centre[long] - sign * half[long], end = centre[long] + sign * half[long];
			point = [...point] as Vec3; point[long] = holds || Math.abs(end - point[long]) < Math.abs(near - point[long]) ? end : near;
			const way = minus(point, joint.pivot), own = look.parts.filter((x) => x.follows === joint.id), beyond = own.filter((x) => sign * (x.position[long] - point[long]) > 0);
			if (!beyond.length) return { joint: joint.id, why: "No hay ninguna pieza después de ese punto. Para que se doble ahí, partila en dos piezas." };
			if (beyond.length === own.length) { joint.pivot = roundVec(point); return { joint: joint.id }; }
			if (d.joints!.length >= VEHICLE_LIMITS.joints) return { why: `Un vehículo admite hasta ${VEHICLE_LIMITS.joints} puntos de giro.` };
			let n = 1; const used = [...d.joints!, ...taken]; while (used.some((x) => x.id === `parte-${n}`)) n++; const id = `parte-${n}`;
			for (const x of beyond) x.follows = id;
			for (const j of d.joints!) if (j.parent === joint.id && dot(minus(j.pivot, point), way) > 0) j.parent = id;
			// A joint is written after the one it hangs from.
			d.joints!.splice(d.joints!.indexOf(joint) + 1, 0, { id, ...(beyond[0].name ? { name: beyond[0].name } : {}), pivot: roundVec(point), parent: joint.id }); return { joint: id };
		}
		const limb = pathOf(look, p).slice(-1)[0], own = (limb ? look.parts.filter((x) => !x.follows && pathOf(look, x).slice(-1)[0] === limb) : [p]).filter((x) => x.mirror === p.mirror), had = look.parts.length, named = limb ? look.groups?.find((g) => g.id === limb)?.name : p.name;
		const id = articulate(d, own.map((x) => ({ ...partPiece(x), name: named })), p.mirror && point[0] * p.position[0] < 0 ? [-point[0], point[1], point[2]] : point);
		// Drawn once for both sides it becomes two pieces: with one side at a time, the other stays as it was.
		const across = id && !both && own.every((x) => !x.mirror) && look.parts.length > had ? jointAcross(d, id) : undefined; if (across) { const i = d.joints!.indexOf(across); if (i === d.joints!.length - 1) dropJoint(d, across.id); }
		return id ? { joint: id } : { why: `Un vehículo admite hasta ${VEHICLE_LIMITS.joints} puntos de giro.` };
	};
	const done = one(part, at); if (done.joint && !done.why && both && twin && twin.follows !== part.follows && (held ? !!twin.follows : !twin.follows)) one(twin, mirrored); return done;
}
/** A piece goes with this joint, or stops doing it. */
export function togglePiece(d: VehicleDefinition, joint: string, id: string): void { if (d.look.kind !== "parts") return; const p = d.look.parts.find((x) => x.id === id); if (!p) return; if (p.follows === joint) { const { parent } = d.joints!.find((j) => j.id === joint)!; if (parent) p.follows = parent; else delete p.follows; } else p.follows = joint; }
/** Moving one of the points of a joint; the same on the other side when both are being worked on. */
export function movePoint(d: VehicleDefinition, before: VehicleDefinition, id: string, which: "pivot" | "tip", at: Vec3, both: boolean): void {
	const joint = d.joints?.find((j) => j.id === id), twin = both ? jointAcross(before, id) : undefined, other = twin && d.joints!.find((j) => j.id === twin.id); if (!joint) return;
	joint[which] = roundVec(at); if (other) other[which] = roundVec([-at[0], at[1], at[2]]);
}

// ---- dragging the end of a piece ----
export interface ReachBone { id: string; pivot: THREE.Vector3; quaternion: THREE.Quaternion; pose?: MotionPose }
const rad = (r: Vec3 | undefined) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...((r ?? [0, 0, 0]).map(THREE.MathUtils.degToRad) as Vec3)));
/** Poses are blended angle by angle: of all the ways to write a turn, the one nearest to what it had. */
export function nearestTurn(q: THREE.Quaternion, old: Vec3 = [0, 0, 0]): Vec3 {
	const e = new THREE.Euler().setFromQuaternion(q), [x, y, z] = [e.x, e.y, e.z].map(THREE.MathUtils.radToDeg), fit = (v: Vec3) => v.map((n, i) => n - Math.round((n - old[i]) / 360) * 360) as Vec3, a = fit([x, y, z]), b = fit([x + 180, 180 - y, z + 180]);
	return far(a, old) <= far(b, old) + 1e-6 ? a : b;
}
/** Turns a row of joints, from the one that holds to the last, so that `tip` goes to `target`. Everything in the vehicle's space; returns the new turn of each. */
export function reach(bones: readonly ReachBone[], tip: THREE.Vector3, target: THREE.Vector3): Record<string, Vec3> {
	const at = bones.map((b) => b.pivot.clone()), now = bones.map((b) => b.quaternion.clone()), end = tip.clone(), turn = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3();
	for (let step = 0; step < 24 && end.distanceToSquared(target) > 1e-8; step++) for (let k = bones.length - 1; k >= 0; k--) {
		a.copy(end).sub(at[k]); b.copy(target).sub(at[k]); if (a.lengthSq() < 1e-8 || b.lengthSq() < 1e-8) continue;
		turn.setFromUnitVectors(a.normalize(), b.normalize()); end.sub(at[k]).applyQuaternion(turn).add(at[k]);
		for (let j = k; j < bones.length; j++) { now[j].premultiply(turn); if (j > k) at[j].sub(at[k]).applyQuaternion(turn).add(at[k]); }
	}
	const out: Record<string, Vec3> = {};
	bones.forEach((bone, k) => {
		// How it rests over the one it hangs from, which may have turned too.
		const rest = bone.quaternion.clone().multiply(rad(bone.pose?.r).invert()); if (k) rest.premultiply(bones[k - 1].quaternion.clone().invert()).premultiply(now[k - 1]);
		out[bone.id] = nearestTurn(rest.invert().multiply(now[k]), bone.pose?.r);
	});
	return out;
}

// ---- the line of time ----
/** What is seen at a moment between two poses, the same way the game blends them. */
export function poseAtTime(play: Poses, t: number, once = false): Record<string, MotionPose> {
	const { keys, duration } = play; let a = keys[0], b = keys[0], time = t, end: number;
	if (once && (time <= keys[0].t || time >= keys[keys.length - 1].t)) return structuredClone(keys[time <= keys[0].t ? 0 : keys.length - 1].joints);
	if (time < keys[0].t) { a = keys[keys.length - 1]; time += duration; end = keys[0].t + duration; } else { const i = keys.reduce((last, k, n) => k.t <= time ? n : last, 0); a = keys[i]; b = keys[i + 1] ?? keys[0]; end = keys[i + 1]?.t ?? keys[0].t + duration; }
	const u = end > a.t ? styleEase(play.style, (time - a.t) / (end - a.t)) : 0, out: Record<string, MotionPose> = {};
	for (const id of new Set([...Object.keys(a.joints), ...Object.keys(b.joints)])) {
		const mix = (key: "r" | "p", digits: number) => { const v = [0, 1, 2].map((i) => Number(THREE.MathUtils.lerp(a.joints[id]?.[key]?.[i] ?? 0, b.joints[id]?.[key]?.[i] ?? 0, u).toFixed(digits))) as Vec3; return v.some(Boolean) ? { [key]: v } : {}; };
		const pose = { ...mix("r", 1), ...mix("p", 4) }; if (Object.keys(pose).length) out[id] = pose;
	}
	return out;
}
/** A new pose where the line was touched, already as it looked there. Returns its place, or -1 when no more fit. */
export function poseHere(play: Poses, t: number, once = false): number {
	if (play.keys.length >= VEHICLE_LIMITS.keys) return -1; const time = Number(THREE.MathUtils.clamp(t, 0, play.duration - 0.01).toFixed(3)), near = play.keys.findIndex((k) => Math.abs(k.t - time) < 0.02); if (near >= 0) return near;
	const key = { t: time, joints: poseAtTime(play, time, once) }; play.keys.push(key); play.keys.sort((a, b) => a.t - b.t); return play.keys.indexOf(key);
}
/** Earlier or later, never past the poses beside it. */
export function timePose(play: Poses, at: number, t: number): void { const low = at ? play.keys[at - 1].t + 0.02 : 0, high = (play.keys[at + 1]?.t ?? play.duration) - 0.02; if (high > low) play.keys[at].t = Number(THREE.MathUtils.clamp(t, low, high).toFixed(3)); }

// ---- where to start from ----
export type MotionStart = "walk" | "swing" | "open";
export const MOTION_STARTS: Record<MotionStart, [string, string]> = { walk: ["Caminar", "Las patas se turnan de a pares cruzados"], swing: ["Vaivén", "La pieza elegida va y vuelve"], open: ["Abrir y cerrar", "La pieza elegida se abre y vuelve"] };
type Tips = (joint: VehicleJoint) => Vec3;
/** Limbs that hold the body up: they hang from it and go down to near the lowest point. */
export function legsOf(d: VehicleDefinition, tip: Tips): VehicleJoint[] {
	const ends = (d.joints ?? []).filter((j) => !j.parent).map((j) => { let last = j, low = tip(j); for (let next; (next = d.joints!.find((x) => x.parent === last.id));) { last = next; low = tip(next); } return { j, low: low[1], down: j.pivot[1] - low[1], drift: Math.hypot(low[0] - j.pivot[0], low[2] - j.pivot[2]) }; }), floor = Math.min(...ends.map((e) => e.low));
	return ends.filter((e) => e.down > d.size[1] * 0.12 && e.down > e.drift && e.low - floor < d.size[1] * 0.15).map((e) => e.j);
}
/** Poses ready to be touched up, instead of an empty motion. */
export function startMotion(d: VehicleDefinition, start: MotionStart, tip: Tips, id?: string | null): Poses | null {
	const play = (duration: number, keys: Poses["keys"]): Poses => ({ kind: "poses", duration, style: "smooth", keys });
	if (start === "walk") {
		const legs = legsOf(d, tip); if (legs.length < 2) return null; const mid = legs.reduce((sum, j) => sum + j.pivot[2], 0) / legs.length, deep = Math.max(...legs.map((j) => Math.abs(j.pivot[2] - mid))) > 0.15;
		return play(0.9, [0, 1, 2, 3].map((k) => ({ t: Number((0.9 * k / 4).toFixed(3)), joints: Object.fromEntries(legs.flatMap((j) => {
			const phase = (k + ((j.pivot[0] < 0) === (deep && j.pivot[2] > mid) ? 2 : 0)) % 4, knee = d.joints!.find((x) => x.parent === j.id), out: [string, MotionPose][] = []; const turn = [24, 0, -24, 6][phase], fold = knee ? [0, 0, -14, -40][phase] : 0;
			if (turn) out.push([j.id, { r: [turn, 0, 0] }]); if (knee && fold) out.push([knee.id, { r: [fold, 0, 0] }]); return out;
		})) })));
	}
	const joint = d.joints?.find((j) => j.id === id); if (!joint) return null;
	// What sticks out to a side goes up and down; the rest, forwards and backwards.
	const way = minus(tip(joint), joint.pivot), side = Math.abs(way[0]) > Math.max(Math.abs(way[1]), Math.abs(way[2])), r = (angle: number): MotionPose => ({ r: side ? [0, 0, angle * Math.sign(way[0])] : [angle, 0, 0] });
	return start === "swing" ? play(1, [{ t: 0, joints: { [joint.id]: r(20) } }, { t: 0.5, joints: { [joint.id]: r(-20) } }]) : play(1.6, [{ t: 0, joints: {} }, { t: 0.6, joints: { [joint.id]: r(40) } }, { t: 1, joints: { [joint.id]: r(40) } }]);
}
