import * as THREE from "three";

type Kind = { geometry: THREE.BufferGeometry; material: THREE.Material; cast: boolean; receive: boolean };
type Crowd = Kind & { mesh: THREE.InstancedMesh | null; members: THREE.Mesh[]; idle: number };
/** Two are not worth the trouble; and a kind nobody shows for a while gives its memory back. */
const LEAST = 3, FORGET = 600;

/**
 * Pieces that several vehicles share, the same shape and material, drawn together for the length of one frame.
 * It only stands in while the frame is drawn: the vehicles stay where they are for everything else, moving or not.
 */
export class VehicleCrowd {
	static enabled = true;
	private kinds = new Map<THREE.BufferGeometry, Crowd[]>();
	private shown: THREE.Mesh[] = [];
	private drawn: THREE.InstancedMesh[] = [];
	private sphere = new THREE.Sphere();
	constructor(private scene: THREE.Scene) {}

	/** `frustum`: what the camera sees. A vehicle outside of it is left alone: at most it casts a shadow, and the renderer skips the rest. */
	prepare(frustum: THREE.Frustum): void {
		if (!VehicleCrowd.enabled) return;
		const vehicles: THREE.Object3D[] = [];
		for (const object of this.scene.children) {
			if (!object.visible || object.userData.mapObjectType !== "motorbike" || !object.userData.isEditableMapObject) continue;
			const size = object.userData.originalScale; this.sphere.set(object.position, size ? Math.hypot(size.x, size.y, size.z) * 0.75 : 4);
			if (frustum.intersectsSphere(this.sphere)) vehicles.push(object);
		}
		if (vehicles.length >= LEAST) for (const object of vehicles) { object.updateWorldMatrix(false, true); this.collect(object); }
		for (const list of this.kinds.values()) for (const crowd of list) {
			const { members } = crowd;
			if (members.length < LEAST) { if (++crowd.idle > FORGET) this.forget(crowd); members.length = 0; continue; }
			crowd.idle = 0;
			let { mesh } = crowd;
			if (!mesh || mesh.instanceMatrix.count < members.length) mesh = this.create(crowd, members.length);
			members.forEach((member, i) => { mesh!.setMatrixAt(i, member.matrixWorld); member.visible = false; this.shown.push(member); });
			mesh.count = members.length; mesh.instanceMatrix.needsUpdate = true; mesh.visible = true; this.drawn.push(mesh); members.length = 0;
		}
	}
	finish(): void {
		for (const mesh of this.shown) mesh.visible = true;
		for (const mesh of this.drawn) mesh.visible = false;
		this.shown.length = this.drawn.length = 0;
	}

	private collect(object: THREE.Object3D): void {
		for (const child of object.children) {
			if (!child.visible) continue;
			const mesh = child as THREE.Mesh;
			// Only what is known to be shared, and nothing that draws itself in a way of its own.
			if (mesh.isMesh && mesh.geometry.userData.sharedVehicle && !(mesh as any).isInstancedMesh && !Array.isArray(mesh.material) && mesh.material.visible && mesh.layers.mask === 1 && mesh.renderOrder === 0 && !Object.hasOwn(mesh, "onBeforeRender") && mesh.matrixWorld.determinant() > 0) this.crowd(mesh).members.push(mesh);
			if (child.children.length) this.collect(child);
		}
	}
	private crowd(mesh: THREE.Mesh): Crowd {
		const material = mesh.material as THREE.Material; let list = this.kinds.get(mesh.geometry); if (!list) this.kinds.set(mesh.geometry, list = []);
		let crowd = list.find((c) => c.material === material && c.cast === mesh.castShadow && c.receive === mesh.receiveShadow);
		if (!crowd) list.push(crowd = { geometry: mesh.geometry, material, cast: mesh.castShadow, receive: mesh.receiveShadow, mesh: null, members: [], idle: 0 });
		return crowd;
	}
	private create(crowd: Crowd, count: number): THREE.InstancedMesh {
		this.drop(crowd);
		const mesh = crowd.mesh = new THREE.InstancedMesh(crowd.geometry, crowd.material, Math.ceil(count * 1.5)); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		mesh.name = "vehicle-crowd"; mesh.castShadow = crowd.cast; mesh.receiveShadow = crowd.receive; mesh.frustumCulled = false; mesh.visible = false; mesh.raycast = () => {};
		mesh.userData.ignoreRaycast = mesh.userData.ignorePlacementRaycast = true; this.scene.add(mesh);
		return mesh;
	}
	private drop(crowd: Crowd): void { crowd.mesh?.removeFromParent(); crowd.mesh?.dispose(); crowd.mesh = null; }
	private forget(crowd: Crowd): void {
		this.drop(crowd); const list = this.kinds.get(crowd.geometry); if (!list) return;
		list.splice(list.indexOf(crowd), 1); if (!list.length) this.kinds.delete(crowd.geometry);
	}
	dispose(): void { this.finish(); for (const list of [...this.kinds.values()]) for (const crowd of [...list]) this.forget(crowd); }
}
