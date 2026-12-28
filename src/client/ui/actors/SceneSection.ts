import * as THREE from "three";
import type { DirectorLevel } from "./ActorDirectorView";

export class SceneSection {
	private boxes = new Map<THREE.Object3D, THREE.Box3>();
	private hidden: THREE.Object3D[] = [];
	private boxAge = 0;
	private _levels: DirectorLevel[] = [];
	private _level = 0;
	private _roofsHidden = true;
	active = false;
	onChange: (() => void) | null = null;

	constructor(private game: any) {}
	get levels(): DirectorLevel[] { return this._levels.map(level => ({ ...level })); }
	get level(): number { return this._level; }
	get roofsHidden(): boolean { return this._roofsHidden; }

	open(floorY: number): void {
		this.close();
		this.active = true;
		this._level = 0;
		this._roofsHidden = true;
		this._levels = [{ y: floorY, name: "Planta baja" }];
		this.refreshBoxes(true);
	}
	close(): void {
		this.afterRender();
		this.active = false;
		this.boxes.clear();
	}
	setLevel(i: number): void {
		if (!this.active || !Number.isInteger(i) || i < 0 || i >= this._levels.length || i === this._level) return;
		this.afterRender();
		this._level = i;
		this.onChange?.();
	}
	setRoofsHidden(b: boolean): void {
		if (!this.active || b === this._roofsHidden) return;
		this.afterRender();
		this._roofsHidden = b;
		this.onChange?.();
	}
	update(dt: number): void {
		if (!this.active) return;
		this.boxAge += Math.max(0, dt);
		if (this.boxAge >= 0.5) this.refreshBoxes(false);
	}
	private refreshBoxes(findLevels: boolean): void {
		this.boxAge = 0;
		this.boxes.clear();
		for (const object of this.game.sceneManager.scene.children as THREE.Object3D[]) {
			const type = object.userData.mapObjectType || "";
			if (!object.userData.isEditableMapObject || type === "viper_actor" || type === "spawn_point" || type.startsWith("logic_")) continue;
			let light = false;
			object.traverse(child => { if ((child as THREE.Light).isLight) light = true; });
			if (light) continue;
			const box = new THREE.Box3().setFromObject(object);
			if (!box.isEmpty()) this.boxes.set(object, box);
		}
		if (!findLevels) return;
		const base = this._levels[0]!.y;
		const heights = [...this.boxes.values()].filter(box => {
			const size = box.getSize(new THREE.Vector3());
			return size.y < 0.6 && size.x * size.z >= 4 && box.max.y >= base + 1.9;
		}).map(box => box.max.y).sort((a, b) => a - b);
		const groups: number[][] = [];
		for (const y of heights) {
			const group = groups[groups.length - 1];
			if (group && y - group[0]! <= 0.5) group.push(y);
			else groups.push([y]);
		}
		for (const group of groups) {
			const y = group.reduce((a, b) => a + b, 0) / group.length;
			if (y - this._levels[this._levels.length - 1]!.y >= 1.9) this._levels.push({ y, name: `Planta ${this._levels.length}` });
		}
	}
	isCutAway(object: THREE.Object3D): boolean {
		if (!this.active || !this._roofsHidden) return false;
		for (let current: THREE.Object3D | null = object; current; current = current.parent) {
			const box = this.boxes.get(current);
			if (box && box.min.y >= this._levels[this._level]!.y + 1.9) return true;
		}
		return false;
	}
	beforeRender(): void {
		if (!this.active || !this._roofsHidden || this.hidden.length) return;
		for (const object of this.boxes.keys()) {
			if (object.visible && this.isCutAway(object)) {
				object.visible = false;
				this.hidden.push(object);
			}
		}
	}
	afterRender(): void {
		for (const object of this.hidden) object.visible = true;
		this.hidden = [];
	}
	floorRay(ray: THREE.Ray): THREE.Ray {
		const result = ray.clone();
		if (this.active && this._roofsHidden && result.origin.y > this._levels[this._level]!.y + 1.9 && result.direction.y < 0) {
			result.origin.copy(result.at((this._levels[this._level]!.y + 1.9 - 0.001 - result.origin.y) / result.direction.y, new THREE.Vector3()));
		}
		return result;
	}
}
