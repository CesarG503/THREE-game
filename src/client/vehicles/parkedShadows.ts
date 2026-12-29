import * as THREE from "three";

const REST = 30, ROUND = 12;
interface Seen { place: string; shape: number; since: number; rested: boolean; times: number }

/**
 * Which vehicles stand so still that their shadow can be kept with the one of the houses. Nobody has to say so: it is seen
 * from where they are and, a few of them each frame, from every piece inside. A door that opens or a tail that wags takes it out.
 */
export class ParkedShadows {
	private seen = new Map<THREE.Object3D, Seen>();
	private frame = 0;
	private list: THREE.Object3D[] = [];
	private name = "";
	get shown(): readonly THREE.Object3D[] { return this.list; }
	/** Changes when any of them comes, goes or stops somewhere else. */
	get version(): string { return this.name; }

	update(vehicles: readonly THREE.Object3D[]) {
		this.frame++; const list: THREE.Object3D[] = []; let name = "";
		for (const [i, vehicle] of vehicles.entries()) {
			const { position: p, quaternion: q, scale: s } = vehicle, place = `${p.x},${p.y},${p.z},${q.x},${q.y},${q.z},${q.w},${s.x},${s.y},${s.z}`; let now = this.seen.get(vehicle);
			if (!now) this.seen.set(vehicle, now = { place, shape: this.shape(vehicle), since: this.frame, rested: false, times: 0 });
			let moved = now.place !== place; now.place = place;
			if (!moved && (this.frame + i) % ROUND === 0) { const shape = this.shape(vehicle); moved = shape !== now.shape; now.shape = shape; }
			if (moved) { now.since = this.frame; now.rested = false; } else if (!now.rested && this.frame - now.since > REST) { now.rested = true; now.times++; }
			if (now.rested && vehicle.visible) { list.push(vehicle); name += `${vehicle.id}:${now.times};`; }
		}
		if (this.seen.size > vehicles.length) { const here = new Set(vehicles); for (const vehicle of this.seen.keys()) if (!here.has(vehicle)) this.seen.delete(vehicle); }
		this.list = list; this.name = name;
	}
	/** One number for how it looks to the sun: where every piece is, which show and what they are made of. */
	private shape(root: THREE.Object3D): number {
		let h = 17; const add = (n: number) => { h = (Math.imul(h, 31) + Math.round(n * 2000)) | 0; };
		const walk = (o: THREE.Object3D) => {
			add(o.visible ? 1 : 2); if (!o.visible) return; const mesh = o as THREE.Mesh;
			if (o !== root) { add(o.position.x); add(o.position.y); add(o.position.z); add(o.quaternion.x); add(o.quaternion.y); add(o.quaternion.z); add(o.quaternion.w); add(o.scale.x); add(o.scale.y); add(o.scale.z); }
			if (mesh.isMesh) { add(mesh.geometry.id); add(mesh.castShadow ? 3 : 4); add((mesh.geometry.getAttribute("position") as THREE.BufferAttribute | undefined)?.version ?? 0); for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) add((m as THREE.Material & { id: number }).id); for (const v of mesh.morphTargetInfluences ?? []) add(v); if (mesh.customDepthMaterial) add(this.frame); }
			for (const child of o.children) walk(child);
		}; walk(root); return h;
	}
}
