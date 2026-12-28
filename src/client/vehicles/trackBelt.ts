import * as THREE from "three";
import type { VehicleTracks, VehicleWheel } from "../../../server/shared/vehicleContract";
import { shareVehicleGeometry } from "./vehicleParts";

const plate = () => shareVehicleGeometry("track plate", () => { const g = new THREE.BoxGeometry(1, 1, 1), grouser = new THREE.BoxGeometry(1, 0.9, 0.24).translate(0, 0.8, 0), all = new THREE.BufferGeometry(); for (const name of ["position", "normal"]) all.setAttribute(name, new THREE.Float32BufferAttribute([...g.toNonIndexed().getAttribute(name).array, ...grouser.toNonIndexed().getAttribute(name).array], 3)); return all; });
const material = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.8, metalness: 0.25, flatShading: true });
/** How thick the belt of a roller is. The roller of the physics reaches the ground: the belt is drawn inside that measure, never under the floor. */
export const beltThickness = (radius: number) => Math.min(0.1, radius * 0.3);
interface Point { z: number; y: number; angle: number; /** Metres from the first one. */ at: number }

/** The line around the outside of all the rollers of one side, clockwise seen from the right. */
export function beltPath(rollers: readonly Pick<VehicleWheel, "position" | "radius">[], thick: number): Point[] {
	const cloud = rollers.flatMap(({ position: [, y, z], radius }) => Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2, r = radius - thick * 0.75; return [z + Math.cos(a) * r, y + Math.sin(a) * r] as const; })).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const half = (list: typeof cloud) => { const out: (readonly [number, number])[] = []; for (const p of list) { while (out.length > 1) { const [a, b] = [out[out.length - 2], out[out.length - 1]]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; out.pop(); } out.push(p); } return out.slice(0, -1); };
	const hull = [...half(cloud), ...half([...cloud].reverse())]; let at = 0;
	return hull.map(([z, y], i) => { const next = hull[(i + 1) % hull.length], point = { z, y, angle: Math.atan2(next[1] - y, next[0] - z), at }; at += Math.hypot(next[0] - z, next[1] - y); return point; }).concat({ z: hull[0][0], y: hull[0][1], angle: 0, at });
}

/** One belt: a single drawing whose plates go round. It costs nothing while it does not move. */
export class TrackBelt {
	readonly mesh: THREE.InstancedMesh;
	private path: Point[];
	private count: number;
	private low: number;
	private last = "";
	private matrix = new THREE.Matrix4(); private turn = new THREE.Quaternion(); private place = new THREE.Vector3(); private size = new THREE.Vector3();
	constructor(private rollers: { wheel: VehicleWheel; index: number }[], tracks: VehicleTracks) {
		const thick = beltThickness(rollers[0].wheel.radius); this.path = beltPath(rollers.map((r) => r.wheel), thick);
		const long = this.path[this.path.length - 1].at, pitch = Math.max(0.13, thick * 1.9); this.count = Math.min(72, Math.max(12, Math.round(long / pitch)));
		this.low = Math.min(...rollers.map(({ wheel }) => wheel.position[1]));
		this.size.set(tracks.width, thick * 0.6, (long / this.count) * 0.93);
		this.mesh = new THREE.InstancedMesh(plate(), material, this.count); this.mesh.setColorAt(0, new THREE.Color()); for (let i = 0; i < this.count; i++) this.mesh.setColorAt(i, new THREE.Color(tracks.color));
		this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.name = "track-belt"; this.mesh.userData.sharedMaterial = true;
		this.pose(null); this.mesh.computeBoundingSphere(); this.mesh.boundingSphere!.radius += 0.5;
	}
	/** `lift` turns metres of the ground into metres of the design. */
	pose(states: readonly { length: number; spin: number }[] | null, lift = 1) {
		const own = this.rollers.map(({ index, wheel }) => ({ z: wheel.position[2], up: (states?.[index]?.length ?? 0) * lift })).sort((a, b) => a.z - b.z), first = this.rollers[0], spin = (states?.[first.index]?.spin ?? 0) * first.wheel.radius;
		const key = `${spin.toFixed(3)} ${own.map((r) => r.up.toFixed(3)).join()}`; if (key === this.last) return; this.last = key;
		const long = this.path[this.path.length - 1].at, step = long / this.count, start = ((spin % long) + long) % long, x = this.rollers.reduce((sum, r) => sum + r.wheel.position[0], 0) / this.rollers.length;
		for (let i = 0, k = 0; i < this.count; i++) {
			const s = (start + i * step) % long; if (this.path[k].at > s) k = 0;
			while (k < this.path.length - 2 && this.path[k + 1].at <= s) k++;
			const a = this.path[k], b = this.path[k + 1], t = (s - a.at) / (b.at - a.at || 1), z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t;
			// The bottom follows the rollers over the ground; the top stays with the body.
			const j = own.findIndex((r) => r.z >= z), l = j < 0 ? own[own.length - 1] : own[Math.max(0, j - 1)], r = j < 0 ? l : own[j], up = l === r ? l.up : l.up + (r.up - l.up) * (z - l.z) / (r.z - l.z);
			this.place.set(x, y + (y < this.low ? up : up * 0.4), z); this.turn.setFromAxisAngle(X, -a.angle);
			this.mesh.setMatrixAt(i, this.matrix.compose(this.place, this.turn, this.size));
		}
		this.mesh.instanceMatrix.needsUpdate = true;
	}
	dispose() { this.mesh.dispose(); }
}
const X = new THREE.Vector3(1, 0, 0);
