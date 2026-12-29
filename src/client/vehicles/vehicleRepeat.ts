import * as THREE from "three";
import { VEHICLE_LIMITS, type Vec3, type VehicleChain, type VehiclePart } from "../../../server/shared/vehicleContract";

const tidy = (n: number) => Number(n.toFixed(3)) || 0, RAD = THREE.MathUtils.degToRad;
const freeId = (taken: Set<string>, base: string) => { let n = 2, id = base; while (taken.has(id)) id = `${base}-${n++}`; taken.add(id); return id; };
const turnOf = (part: VehiclePart) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...(part.rotation.map(RAD) as Vec3)));
/** The box of some pieces, as they are turned. */
export function boundsOf(parts: readonly VehiclePart[]): THREE.Box3 {
	const box = new THREE.Box3(), corner = new THREE.Vector3();
	for (const p of parts) for (let i = 0; i < 8; i++) { corner.set(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5).multiply(new THREE.Vector3(...p.size)).applyQuaternion(turnOf(p)).add(new THREE.Vector3(...p.position)); box.expandByPoint(corner); if (p.mirror) box.expandByPoint(corner.setX(-corner.x)); }
	return box;
}
/** Teeth, petals, spokes, legs of a spider: the same pieces `count` times around a point. They come back with the first ones left in their place. */
export function repeatAround(parts: readonly VehiclePart[], count: number, axis: "x" | "y" | "z", centre: Vec3, taken: Set<string>, sweep = 360): VehiclePart[] {
	const out: VehiclePart[] = [], way = new THREE.Vector3(Number(axis === "x"), Number(axis === "y"), Number(axis === "z")), middle = new THREE.Vector3(...centre);
	for (let i = 1; i < count; i++) {
		// A full turn does not repeat the first one; an arc ends where it was asked to.
		const turn = new THREE.Quaternion().setFromAxisAngle(way, RAD(sweep) * (Math.abs(sweep) >= 360 ? i / count : i / (count - 1)));
		for (const p of parts) {
			const euler = new THREE.Euler().setFromQuaternion(turn.clone().multiply(turnOf(p))), at = new THREE.Vector3(...p.position).sub(middle).applyQuaternion(turn).add(middle);
			out.push({ ...structuredClone(p), id: freeId(taken, p.id), group: p.group ?? p.id, position: at.toArray().map(tidy) as Vec3, rotation: [euler.x, euler.y, euler.z].map((n) => tidy(THREE.MathUtils.radToDeg(n))) as Vec3 });
		}
	}
	return out;
}
export const longBodyStart = (controller: string, joints: readonly unknown[] = []) => controller === "creature" && joints.length > 0 ? 3 : 10;
export interface LongBody { count: number; gap: number; /** How big the last one is: 1 is as big as the first. */ tail: number }
/** The most that fit: by segments, by pieces and by how far behind the contract lets one be. */
export function longBodyMost(parts: readonly VehiclePart[], total: number, gap: number): number {
	const z = boundsOf(parts).getCenter(new THREE.Vector3()).z; return Math.max(0, Math.min(VEHICLE_LIMITS.segments, Math.floor((VEHICLE_LIMITS.parts - total) / Math.max(1, parts.length)) + 1, Math.floor((60 - z) / Math.max(0.05, gap)) + 1));
}
/** One ring becomes a body as long as wanted: copies in a row behind it, each going where the one ahead went, thinner towards the tail and resting on the same ground. */
export function longBody(parts: readonly VehiclePart[], { count, gap, tail }: LongBody, taken: Set<string>): { parts: VehiclePart[]; segments: VehicleChain["segments"] } {
	const box = boundsOf(parts), middle = box.getCenter(new THREE.Vector3()), floor = box.min.y, segments: VehicleChain["segments"] = [], out: VehiclePart[] = [];
	for (let i = 0; i < count; i++) {
		const id = freeId(taken, `tramo-${i + 1}`), at = tidy(middle.z + i * gap), k = 1 - (1 - tail) * (count > 1 ? i / (count - 1) : 0) ** 2; segments.push({ id, name: `Tramo ${i + 1}`, at });
		for (const p of parts) out.push({ ...structuredClone(p), id: i ? freeId(taken, p.id) : p.id, group: id, follows: id, size: p.size.map((n) => Math.max(0.01, tidy(n * k))) as Vec3, ...(p.bevel ? { bevel: tidy(p.bevel * k) } : {}), position: [tidy(p.position[0] * k), tidy(floor + (p.position[1] - floor) * k), tidy(at + (p.position[2] - middle.z) * k)] });
	}
	return { parts: out, segments };
}
