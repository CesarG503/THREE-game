import * as THREE from "three";

/** The value of `vehicleSurface` that turns an object into water a boat can use. Its creator says so: nothing is guessed from a colour or a texture. */
export const WATER = "water";
interface Volume { object: THREE.Object3D; round: boolean }
interface Terrain { waterHeight?(x: number, z: number): number | null }

/**
 * Height of the water anywhere in the map: the lakes and seas of the terrain, and the objects declared as water.
 * The top face of the object is the surface, and it only counts between its bottom and its top.
 */
export class WaterSurfaces {
	private volumes: Volume[] = [];
	private readAt = -Infinity;
	private local = new THREE.Vector3();
	private inverse = new THREE.Quaternion();
	constructor(private objects: () => readonly THREE.Object3D[], private terrain: () => Terrain | null | undefined = () => null, private now = () => performance.now()) {}
	/** The list is read again twice a second; places are read live, so a pool that moves takes its water along. */
	private get list() {
		const now = this.now();
		if (now - this.readAt > 500) {
			this.readAt = now;
			this.volumes = this.objects().filter((o) => o.userData?.logicProperties?.vehicleSurface === WATER && o.userData.originalScale).map((object) => ({ object, round: ["cylinder", "circle"].includes(object.userData.mapObjectType) }));
		}
		return this.volumes;
	}
	forget() { this.readAt = -Infinity; }
	heightAt = (x: number, y: number, z: number): number | null => {
		let height = this.terrain()?.waterHeight?.(x, z) ?? null;
		for (const { object, round } of this.list) {
			if (!object.parent) continue;
			const size = object.userData.originalScale, p = this.local.set(x, y, z).sub(object.position).applyQuaternion(this.inverse.copy(object.quaternion).invert());
			const inside = round ? Math.hypot(p.x, p.z) <= (size.radius ?? size.x / 2) : Math.abs(p.x) <= size.x / 2 && Math.abs(p.z) <= size.z / 2;
			if (!inside || p.y < -size.y / 2 || p.y > size.y / 2 + 3) continue;
			const top = this.local.set(p.x, size.y / 2, p.z).applyQuaternion(object.quaternion).add(object.position).y;
			if (height === null || top > height) height = top;
		}
		return height;
	};
}
