import * as THREE from "three";
import type { Vec3, VehicleController } from "../../../server/shared/vehicleContract";
import { findNode, type ModelTreeNode } from "./VehicleModel";
import { frontOf } from "./vehicleRigs";

/** How it was decided: by the names of its pieces, by its shape, or only by what files usually do. */
export interface Facing { back: boolean; by: "names" | "shape" | "habit" }
const SLICES = 8;
/** Half width and top of the body in slices from front (-z) to back, as parts of its size. */
function profile(placed: THREE.Object3D, size: Vec3, skip: ReadonlySet<string>) {
	const wide = Array(SLICES).fill(0) as number[], top = Array(SLICES).fill(0) as number[], out = new Set(Array.from(skip, (ref) => findNode(placed, ref))), corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], p = new THREE.Vector3();
	placed.updateWorldMatrix(true, true);
	placed.traverse((node) => {
		const mesh = node as THREE.Mesh; if (!mesh.isMesh) return; for (let n: THREE.Object3D | null = mesh; n; n = n.parent) if (out.has(n)) return;
		const at = mesh.geometry.getAttribute("position"), index = mesh.geometry.index, count = index?.count ?? at?.count ?? 0;
		for (let face = 0; face + 2 < count; face += 3) {
			for (let k = 0; k < 3; k++) corners[k].fromBufferAttribute(at, index ? index.getX(face + k) : face + k).applyMatrix4(mesh.matrixWorld);
			// A long triangle crosses several slices: its surface is sampled as finely as it is long.
			const long = Math.max(...corners.map((c) => c.z)) - Math.min(...corners.map((c) => c.z)), steps = Math.min(SLICES * 2, Math.max(1, Math.ceil((long / size[2]) * SLICES * 2)));
			for (let i = 0; i <= steps; i++) for (let j = 0; i + j <= steps; j++) {
				p.copy(corners[0]).multiplyScalar(1 - (i + j) / steps).addScaledVector(corners[1], i / steps).addScaledVector(corners[2], j / steps);
				const slice = Math.max(0, Math.min(SLICES - 1, Math.floor((p.z / size[2] + 0.5) * SLICES))); wide[slice] = Math.max(wide[slice], (2 * Math.abs(p.x)) / size[0]); top[slice] = Math.max(top[slice], p.y / size[1] + 0.5);
			}
		}
	});
	return { wide, top };
}
const centre = (list: number[]) => list.reduce((s, v, i) => s + v * (i + 0.5), 0) / (list.reduce((s, v) => s + v, 0) || 1) / SLICES - 0.5;
/** Which end the shape says is the front: positive is the back one, near zero that it does not say. */
function lean(controller: VehicleController, { wide, top }: ReturnType<typeof profile>): number {
	const last = SLICES - 1;
	// Wings and cabins go ahead of a thin tail; a bow is narrower than a stern; the bars of a motorcycle are over its front wheel; a gun reaches past the body; a hood is lower than what is behind it.
	// The fin of a plane goes first: a jet carries its wings at the back.
	if (controller === "plane" && Math.abs(top[0] - top[last]) > 0.2) return top[0] - top[last];
	if (controller === "plane" || controller === "helicopter") return Math.abs(centre(wide)) > 0.05 ? centre(wide) : 0;
	if (controller === "boat") return Math.abs(wide[0] - wide[last]) > 0.15 ? wide[0] - wide[last] : 0;
	if (controller === "motorbike") { const at = (wide.indexOf(Math.max(...wide)) + 0.5) / SLICES - 0.5; return Math.abs(at) > 0.05 ? at : 0; }
	if (controller === "tracked" && Math.min(wide[0], wide[last]) < 0.25 && Math.max(wide[0], wide[last]) > 0.6) return wide[last] < wide[0] ? 1 : -1;
	if (controller === "wheeled" || controller === "tracked") return Math.abs(top[0] - top[last]) > 0.14 ? top[0] - top[last] : 0;
	return 0;
}
/** A skeleton says where its head and its tail are, whatever its pieces are called. */
function boned(placed: THREE.Object3D, size: Vec3): boolean | null {
	placed.updateWorldMatrix(true, true); const ends = { head: [] as number[], tail: [] as number[] }, p = new THREE.Vector3();
	placed.traverse((n) => { if (!(n as THREE.Bone).isBone) return; const end = /head|jaw|snout|skull|cabeza/i.test(n.name) ? ends.head : /tail|cola\b|pelvis|hips?\b/i.test(n.name) ? ends.tail : null; end?.push(n.getWorldPosition(p).z); });
	if (!ends.head.length || !ends.tail.length) return null;
	const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length, apart = mean(ends.head) - mean(ends.tail);
	return Math.abs(apart) > size[2] * 0.12 ? apart > 0 : null;
}
/** `sideways`: it came long on X, where files follow no custom; along Z the front of a glTF is +Z. */
export function guessFacing(placed: THREE.Object3D, tree: readonly ModelTreeNode[], size: Vec3, controller: VehicleController, sideways: boolean, skip: ReadonlySet<string> = new Set()): Facing {
	const named = frontOf(tree, size); if (named) return { back: named === "back", by: "names" };
	const bones = boned(placed, size); if (bones !== null) return { back: bones, by: "names" };
	const shape = lean(controller, profile(placed, size, skip)); if (shape) return { back: shape > 0, by: "shape" };
	return { back: !sideways, by: "habit" };
}
