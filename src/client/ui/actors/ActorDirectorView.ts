import * as THREE from "three";
import { StudioCamera } from "./studio/StudioCamera";

export type DirectorTilt = "top" | "tilted";
export interface DirectorLevel { y: number; name: string }

/** The bar with the hint covers the top of the picture. */
const HINT_BAR = 110;

type Pose = { position: THREE.Vector3; quaternion: THREE.Quaternion };

export class ActorDirectorView {
	private game: any;
	private camera: THREE.PerspectiveCamera;
	private canvas: HTMLElement;
	private saved: (Pose & { up: THREE.Vector3; fov: number; near: number; far: number; zoom: number }) | null = null;
	private target = new THREE.Vector3();
	private height = 12;
	private maxHeight = 160;
	/** What the wheel asked for and the picture has not reached yet. */
	private wheeling = { x: 0, y: 0, left: 0 };
	private north = new THREE.Vector3(0, 0, -1);
	private start: Pose | null = null;
	private elapsed = 0;
	private boxes: { object: THREE.Object3D; box: THREE.Box3 }[] = [];
	private boxAge = 0;
	private hidden: THREE.Object3D[] = [];
	private fogState: { fog: THREE.Fog | THREE.FogExp2; a: number; b?: number } | null = null;
	private keys = new Set<string>();
	private drag: { x: number; y: number; lastX: number; lastY: number; moved: boolean } | null = null;
	private touches = new Map<number, { x: number; y: number }>();
	private touchPrevious: { x: number; y: number; distance: number } | null = null;
	private reduced = false;
	private seconds = 0.35;
	private _tilt: DirectorTilt = "top";
	private _levels: DirectorLevel[] = [];
	private _level = 0;
	private _roofsHidden = true;
	onChange: (() => void) | null = null;
	/** Pixels covered by the panels of Actors Studio, whose lens is already centred in what is left. */
	insets: { left: number; right: number; top: number; bottom: number } | null = null;
	constructor(game: any) { this.game = game; this.camera = game.sceneManager.camera; this.canvas = game.sceneManager.renderer.domElement; }
	get active(): boolean { return this.saved !== null; }
	get tilt(): DirectorTilt { return this._tilt; }
	get levels(): DirectorLevel[] { return this._levels.map(level => ({ ...level })); }
	get level(): number { return this._level; }
	get roofsHidden(): boolean { return this._roofsHidden; }

	open(points: THREE.Vector3[], floorY: number): void {
		this.wheeling.left = 0;
		if (this.active) this.close();
		const c = this.camera;
		this.saved = { position: c.position.clone(), quaternion: c.quaternion.clone(), up: c.up.clone(), fov: c.fov, near: c.near, far: c.far, zoom: c.zoom };
		const direction = c.getWorldDirection(new THREE.Vector3());
		const angle = Math.round(Math.atan2(direction.x, -direction.z) / (Math.PI / 2)) * Math.PI / 2;
		this.north.set(Math.sin(angle), 0, -Math.cos(angle));
		this.reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
		this._tilt = "top"; this._level = 0; this._roofsHidden = true;
		this._levels = [{ y: floorY, name: "Planta baja" }];
		this.refreshBoxes(true);
		c.fov = 45; c.zoom = 1; c.near = Math.min(c.near, 0.1); c.far = Math.max(c.far, 2000); c.updateProjectionMatrix();
		this.listen(true); this.frame(points);
	}
	frame(points: THREE.Vector3[]): void {
		if (!this.active) return;
		const floor = this._levels[this._level]!.y;
		const right = new THREE.Vector3().crossVectors(this.north, new THREE.Vector3(0, 1, 0));
		let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
		for (const p of points) { const x = p.dot(right), z = p.dot(this.north); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
		if (!points.length) { minX = -6; maxX = 6; minZ = -6; maxZ = 6; }
		this.target.copy(right.multiplyScalar((minX + maxX) / 2)).addScaledVector(this.north, (minZ + maxZ) / 2); this.target.y = floor;
		// The panel covers part of the picture: the route goes in the part that is left.
		const { width: fullWidth, height: fullHeight } = this.canvas.getBoundingClientRect(), width = fullWidth || 1, { insets } = this;
		const free = insets ? Math.max(0.3, 1 - (insets.left + insets.right) / width) : 1 - Math.min(0.6, (parseFloat(getComputedStyle(document.body).getPropertyValue("--va-panel")) || 0) / width);
		const halfX = Math.max(6, (maxX - minX) * 0.6) / free, halfZ = Math.max(6, (maxZ - minZ) * 0.6) / (insets ? Math.max(0.3, 1 - (insets.top + insets.bottom + 2 * HINT_BAR) / (fullHeight || 1)) : 1);
		const tan = Math.tan(THREE.MathUtils.degToRad(45 / 2));
		const angle = this.angle(), sin = Math.sin(angle), cos = Math.cos(angle);
		this.height = Math.min(400, Math.max(6, (halfX / (tan * this.camera.aspect) + halfZ * cos / sin) * sin, halfZ * (sin / tan + cos)));
		if (!insets) this.target.addScaledVector(new THREE.Vector3().crossVectors(this.north, new THREE.Vector3(0, 1, 0)), (1 - free) * (this.height / sin) * tan * this.camera.aspect);
		this.maxHeight = Math.max(160, this.height); this.transition();
	}
	setTilt(t: DirectorTilt): void { if (!this.active || t === this._tilt) return; this._tilt = t; this.transition(); this.onChange?.(); }
	setLevel(i: number): void { if (!this.active || !Number.isInteger(i) || i < 0 || i >= this._levels.length || i === this._level) return; this._level = i; this.target.y = this._levels[i]!.y; this.transition(); this.onChange?.(); }
	setRoofsHidden(b: boolean): void { if (!this.active || b === this._roofsHidden) return; this.afterRender(); this._roofsHidden = b; this.onChange?.(); }
	private angle(): number { return THREE.MathUtils.degToRad(this._tilt === "top" ? 89.9 : 55); }
	private desired(): Pose {
		const pos = this.target.clone().addScaledVector(this.north, -this.height / Math.tan(this.angle())); pos.y += this.height;
		const matrix = new THREE.Matrix4().lookAt(pos, this.target, this.north);
		return { position: pos, quaternion: new THREE.Quaternion().setFromRotationMatrix(matrix) };
	}
	private transition(): void { this.seconds = StudioCamera.blendSeconds(this.camera.position.distanceTo(this.desired().position), 0); this.start = { position: this.camera.position.clone(), quaternion: this.camera.quaternion.clone() }; this.elapsed = 0; if (this.reduced) this.apply(1); }
	private apply(t: number): void { const end = this.desired(); if (!this.start) return; const eased = t * t * (3 - 2 * t); this.camera.position.lerpVectors(this.start.position, end.position, eased); this.camera.quaternion.slerpQuaternions(this.start.quaternion, end.quaternion, eased); this.camera.updateMatrixWorld(); if (t >= 1) this.start = null; }
	update(dt: number): boolean {
		if (!this.active) return false;
		// Closing a weapon scope animates the lens for a moment after the view opened.
		if (this.camera.fov !== 45) { this.camera.fov = 45; this.camera.updateProjectionMatrix(); }
		this.boxAge += Math.max(0, dt); if (this.boxAge >= 0.5) this.refreshBoxes(false);
		const x = Number(this.keys.has("d") || this.keys.has("arrowright")) - Number(this.keys.has("a") || this.keys.has("arrowleft"));
		const z = Number(this.keys.has("w") || this.keys.has("arrowup")) - Number(this.keys.has("s") || this.keys.has("arrowdown"));
		if (x || z) { const right = new THREE.Vector3().crossVectors(this.north, new THREE.Vector3(0, 1, 0)); this.target.addScaledVector(right, x * this.height * dt).addScaledVector(this.north, z * this.height * dt); if (!this.start) this.start = { position: this.camera.position.clone(), quaternion: this.camera.quaternion.clone() }; this.elapsed = this.seconds; }
		if (this.start) { this.elapsed += Math.max(0, dt); this.apply(Math.min(1, this.elapsed / this.seconds)); }
		else if (this.wheeling.left) {
			const { x: cx, y: cy, left } = this.wheeling, step = Math.abs(left) < 0.002 ? left : left * (1 - Math.exp(-Math.max(0, dt) / 0.09));
			this.wheeling.left -= step; this.zoom(cx, cy, Math.exp(step));
		}
		return true;
	}
	private refreshBoxes(findLevels: boolean): void {
		this.boxAge = 0; this.boxes = [];
		for (const object of this.game.sceneManager.scene.children as THREE.Object3D[]) {
			const type = object.userData.mapObjectType || "";
			if (!object.userData.isEditableMapObject || type === "viper_actor" || type === "spawn_point" || type.startsWith("logic_")) continue;
			let light = false; object.traverse(child => { if ((child as THREE.Light).isLight) light = true; }); if (light) continue;
			const box = new THREE.Box3().setFromObject(object); if (!box.isEmpty()) this.boxes.push({ object, box });
		}
		if (!findLevels) return;
		const base = this._levels[0]!.y;
		const heights = this.boxes.filter(({ box }) => { const s = box.getSize(new THREE.Vector3()); return s.y < 0.6 && s.x * s.z >= 4 && box.max.y >= base + 1.9; }).map(({ box }) => box.max.y).sort((a, b) => a - b);
		const groups: number[][] = []; for (const y of heights) { const group = groups[groups.length - 1]; if (group && y - group[0]! <= 0.5) group.push(y); else groups.push([y]); }
		for (const group of groups) { const y = group.reduce((a, b) => a + b, 0) / group.length; if (y - this._levels[this._levels.length - 1]!.y >= 1.9) this._levels.push({ y, name: `Planta ${this._levels.length}` }); }
	}
	isCutAway(object: THREE.Object3D): boolean { if (!this.active || !this._roofsHidden) return false; return this.boxes.some(item => (item.object === object || this.isDescendant(object, item.object)) && item.box.min.y >= this._levels[this._level]!.y + 1.9); }
	private isDescendant(object: THREE.Object3D, parent: THREE.Object3D): boolean { for (let p = object.parent; p; p = p.parent) if (p === parent) return true; return false; }
	beforeRender(): void {
		if (!this.active || this.fogState || this.hidden.length) return;
		const gizmo = this.game.objectInspector?.transformGizmo?.helper as THREE.Object3D | undefined;
		if (gizmo?.visible) { gizmo.visible = false; this.hidden.push(gizmo); }
		if (this._roofsHidden) for (const { object } of this.boxes) if (object.visible && this.isCutAway(object)) { object.visible = false; this.hidden.push(object); }
		const fog = this.game.sceneManager.scene.fog as THREE.Fog | THREE.FogExp2 | null;
		if (fog instanceof THREE.Fog) { this.fogState = { fog, a: fog.near, b: fog.far }; fog.near = 1e9; fog.far = 1e9 + 1; }
		else if (fog instanceof THREE.FogExp2) { this.fogState = { fog, a: fog.density }; fog.density = 0; }
	}
	afterRender(): void { for (const object of this.hidden) object.visible = true; this.hidden = []; const state = this.fogState; if (state) { if (state.fog instanceof THREE.Fog) { state.fog.near = state.a; state.fog.far = state.b!; } else state.fog.density = state.a; this.fogState = null; } }
	floorRay(ray: THREE.Ray): THREE.Ray { const result = ray.clone(); if (this.active && this._roofsHidden && result.origin.y > this._levels[this._level]!.y + 1.9 && result.direction.y < 0) result.origin.copy(result.at((this._levels[this._level]!.y + 1.9 - 0.001 - result.origin.y) / result.direction.y, new THREE.Vector3())); return result; }
	private ground(x: number, y: number): THREE.Vector3 | null { const rect = this.canvas.getBoundingClientRect(); if (!rect.width || !rect.height) return null; const ndc = new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2); const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera); return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.target.y), new THREE.Vector3()); }
	private zoom(x: number, y: number, factor: number): void { const before = this.ground(x, y); this.height = THREE.MathUtils.clamp(this.height * factor, 6, this.maxHeight); this.start = { position: this.camera.position.clone(), quaternion: this.camera.quaternion.clone() }; this.apply(1); const after = this.ground(x, y); if (before && after) { this.target.add(before.sub(after)); this.start = { position: this.camera.position.clone(), quaternion: this.camera.quaternion.clone() }; this.apply(1); } }
	private pan(x1: number, y1: number, x2: number, y2: number): void { const a = this.ground(x1, y1), b = this.ground(x2, y2); if (a && b) { this.target.add(a.sub(b)); this.start = { position: this.camera.position.clone(), quaternion: this.camera.quaternion.clone() }; this.apply(1); } }
	private stop(e: Event): void { e.preventDefault(); e.stopImmediatePropagation(); }
	private wheel = (e: WheelEvent): void => { if (e.target !== this.canvas) return; this.stop(e); this.wheeling = { x: e.clientX, y: e.clientY, left: THREE.MathUtils.clamp(this.wheeling.left + e.deltaY * 0.001, -1.5, 1.5) }; };
	private down = (e: PointerEvent): void => { if (e.pointerType === "touch") { if (e.target !== this.canvas) return; this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (this.touches.size >= 2) { this.stop(e); this.touchPrevious = this.touchState(); } return; } if (e.target !== this.canvas || (e.button !== 1 && e.button !== 2)) return; this.stop(e); this.drag = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false }; };
	private touchState(): { x: number; y: number; distance: number } | null { const [a, b] = [...this.touches.values()]; return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) } : null; }
	private move = (e: PointerEvent): void => { if (this.touches.has(e.pointerId)) { this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); const next = this.touchState(); if (next && this.touchPrevious) { this.stop(e); this.pan(this.touchPrevious.x, this.touchPrevious.y, next.x, next.y); if (next.distance > 0) this.zoom(next.x, next.y, this.touchPrevious.distance / next.distance); } this.touchPrevious = next; return; } const d = this.drag; if (!d) return; this.stop(e); if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 4) d.moved = true; if (d.moved) this.pan(d.lastX, d.lastY, e.clientX, e.clientY); d.lastX = e.clientX; d.lastY = e.clientY; };
	private up = (e: PointerEvent): void => { if (this.touches.has(e.pointerId)) { if (this.touches.size >= 2) this.stop(e); this.touches.delete(e.pointerId); this.touchPrevious = this.touchState(); } if (this.drag && (e.button === 1 || e.button === 2 || e.type === "pointercancel")) { this.stop(e); this.drag = null; } };
	private context = (e: Event): void => { if (e.target === this.canvas) this.stop(e); };
	private key = (e: KeyboardEvent): void => { const key = e.key.toLowerCase(); if (!["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) return; const el = document.activeElement as HTMLElement | null; const text = !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)); if (e.type === "keyup") { const held = this.keys.delete(key); if (held) this.stop(e); } else if (!text && !e.ctrlKey && !e.metaKey && !e.altKey) { this.keys.add(key); this.stop(e); } };
	private blur = (): void => { this.keys.clear(); this.drag = null; this.touches.clear(); this.touchPrevious = null; };
	private listen(add: boolean): void { const method = add ? "addEventListener" : "removeEventListener"; const options = { capture: true, passive: false }; window[method]("wheel", this.wheel as EventListener, options); window[method]("pointerdown", this.down as EventListener, options); window[method]("pointermove", this.move as EventListener, options); window[method]("pointerup", this.up as EventListener, options); window[method]("pointercancel", this.up as EventListener, options); window[method]("contextmenu", this.context, options); window[method]("keydown", this.key as EventListener, options); window[method]("keyup", this.key as EventListener, options); window[method]("blur", this.blur, options); }
	close(): void { if (!this.saved) return; this.afterRender(); this.listen(false); this.blur(); const c = this.camera, s = this.saved; c.position.copy(s.position); c.quaternion.copy(s.quaternion); c.up.copy(s.up); c.fov = s.fov; c.near = s.near; c.far = s.far; c.zoom = s.zoom; c.updateProjectionMatrix(); c.updateMatrixWorld(); this.saved = null; this.start = null; this.boxes = []; }
	dispose(): void { this.close(); this.onChange = null; }
}

