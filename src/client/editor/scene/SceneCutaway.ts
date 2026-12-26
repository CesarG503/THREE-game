import * as THREE from "three";

export interface SceneLevel { y: number; name: string }

/** Finds the storeys of what is built and lifts off what is above one of them, only while a frame is drawn. */
export class SceneCutaway {
	private boxes: { object: THREE.Object3D; box: THREE.Box3 }[] = [];
	private age = 0;
	private hidden: THREE.Object3D[] = [];
	private fogState: { fog: THREE.Fog | THREE.FogExp2; a: number; b?: number } | null = null;
	private _levels: SceneLevel[] = [{ y: 0, name: "Planta baja" }];
	level = 0;
	/** Lifts what is above the current level. */
	enabled = false;
	/** Draws without fog. */
	clearAir = false;

	constructor(private scene: () => THREE.Scene) {}

	get levels(): SceneLevel[] { return this._levels.map((level) => ({ ...level })); }
	get floor(): number { return this._levels[this.level]!.y; }

	/** Looks for storeys again from this ground height. */
	reset(floorY: number) {
		this.level = 0;
		this._levels = [{ y: floorY, name: "Planta baja" }];
		this.refresh();
		const heights = this.boxes.filter(({ box }) => { const s = box.getSize(new THREE.Vector3()); return s.y < 0.6 && s.x * s.z >= 4 && box.max.y >= floorY + 1.9; }).map(({ box }) => box.max.y).sort((a, b) => a - b);
		const groups: number[][] = [];
		for (const y of heights) { const group = groups[groups.length - 1]; if (group && y - group[0]! <= 0.5) group.push(y); else groups.push([y]); }
		for (const group of groups) { const y = group.reduce((a, b) => a + b, 0) / group.length; if (y - this._levels[this._levels.length - 1]!.y >= 1.9) this._levels.push({ y, name: `Planta ${this._levels.length}` }); }
	}
	update(dt: number) { this.age += Math.max(0, dt); if (this.enabled && this.age >= 0.5) this.refresh(); }
	private refresh() {
		this.age = 0; this.boxes = [];
		for (const object of this.scene().children) {
			const type = object.userData.mapObjectType || "";
			if (!object.userData.isEditableMapObject || type === "viper_actor" || type === "spawn_point" || type.startsWith("logic_")) continue;
			let light = false; object.traverse((child) => { if ((child as THREE.Light).isLight) light = true; }); if (light) continue;
			const box = new THREE.Box3().setFromObject(object); if (!box.isEmpty()) this.boxes.push({ object, box });
		}
	}
	isCutAway(object: THREE.Object3D): boolean {
		if (!this.enabled) return false;
		for (const item of this.boxes) if (item.box.min.y >= this.floor + 1.9) for (let at: THREE.Object3D | null = object; at; at = at.parent) if (at === item.object) return true;
		return false;
	}
	/** The same ray, starting below what is lifted off, so the floor drawn under the pointer is the one it finds. */
	floorRay(ray: THREE.Ray): THREE.Ray {
		const result = ray.clone(), cut = this.floor + 1.9;
		if (this.enabled && result.origin.y > cut && result.direction.y < 0) result.origin.copy(result.at((cut - 0.001 - result.origin.y) / result.direction.y, new THREE.Vector3()));
		return result;
	}
	beforeRender(also: (THREE.Object3D | null | undefined)[] = []) {
		if (this.fogState || this.hidden.length) return;
		const hide = (object: THREE.Object3D) => { object.visible = false; this.hidden.push(object); };
		for (const object of also) if (object?.visible) hide(object);
		if (this.enabled) for (const { object, box } of this.boxes) if (object.visible && box.min.y >= this.floor + 1.9) hide(object);
		const { fog } = this.scene();
		if (!this.clearAir) return;
		if (fog instanceof THREE.Fog) { this.fogState = { fog, a: fog.near, b: fog.far }; fog.near = 1e9; fog.far = 1e9 + 1; }
		else if (fog instanceof THREE.FogExp2) { this.fogState = { fog, a: fog.density }; fog.density = 0; }
	}
	afterRender() {
		for (const object of this.hidden) object.visible = true;
		this.hidden = [];
		const state = this.fogState;
		if (!state) return;
		if (state.fog instanceof THREE.Fog) { state.fog.near = state.a; state.fog.far = state.b!; } else state.fog.density = state.a;
		this.fogState = null;
	}
	clear() { this.afterRender(); this.boxes = []; this.enabled = false; }
}
