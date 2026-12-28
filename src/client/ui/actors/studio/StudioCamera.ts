import * as THREE from "three";
import { axisAngles, fitBox, type StudioAxis, type Insets } from "./studioViews";
import { ActorShotDirector } from "../../../camera/ActorShotDirector";
import { createCameraRaycast } from "../../../camera/CameraRaycast";

export type StudioCameraMode = "free" | "orbit" | "follow" | "pov";
export interface StudioSubject { position: THREE.Vector3; yaw: number; height: number; model: THREE.Object3D | null }
export interface StudioCameraSettings {
	/** Metres per second. */
	speed: number;
	sensitivity: number;
	/** W and S keep the height instead of going where the camera looks. */
	level: boolean;
	/** Eases in and out of the movement for an instant. */
	smooth: boolean;
	/** Stops at walls instead of flying through them. */
	solid: boolean;
}
export interface StudioPose { position: THREE.Vector3; quaternion: THREE.Quaternion; fov: number }
interface Hooks {
	subject(): StudioSubject | null;
	/** A gizmo or a marker is being used: the camera stays still. */
	blocked(event?: PointerEvent | WheelEvent): boolean;
}

const STORAGE_KEY = "viper.actorStudio.camera";
const FOV = 60;
const RADIANS_PER_PIXEL = 0.0022;
const MAX_PITCH = THREE.MathUtils.degToRad(89);
const START_TAU = 0.06;
const STOP_TAU = 0.04;
const WHEEL_TAU = 0.09;
/** Seconds a wall in between takes to bring the camera closer. */
const WALL_TAU = 0.05;
const FOLLOW_TAU = 0.12;
const FAST = 4;
const EMPTY_DISTANCE = 10;
const MIN_ORBIT = 1;
const MAX_ORBIT = 60;
const LENS_RADIUS = 0.35;
/** Degrees tried around the character, closest to the current view first. */
const FOCUS_TURNS = [0, 30, -30, 60, -60, 90, -90, 135, -135, 180];
const MOVE_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE"];
const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
const UP = new THREE.Vector3(0, 1, 0);
const { clamp } = THREE.MathUtils;

/**
 * The creator's camera while Actors Studio is open. `position`, `yaw` and `pitch` are the truth and the scene camera
 * only receives them: a shot being previewed may move the scene camera, and nothing of that comes back here.
 */
export class StudioCamera {
	readonly settings: StudioCameraSettings = { speed: 8, sensitivity: 1, level: false, smooth: true, solid: false };
	onChange: (() => void) | null = null;
	private camera: THREE.PerspectiveCamera;
	private canvas: HTMLCanvasElement;
	private saved: (StudioPose & { up: THREE.Vector3; near: number; far: number; zoom: number; view: any }) | null = null;
	private events: AbortController | null = null;
	private currentMode: StudioCameraMode = "free";
	private suspended = false;

	private position = new THREE.Vector3();
	private yaw = 0;
	private pitch = 0;
	/** What orbit and follow turn around. */
	private target = new THREE.Vector3();
	private distance = EMPTY_DISTANCE;
	/** Where the wheel is taking the orbit. */
	private wantedDistance = EMPTY_DISTANCE;
	private followYaw: number | null = null;
	private sinceSight = 0;
	private blend: { position: THREE.Vector3; quaternion: THREE.Quaternion; elapsed: number; seconds: number } | null = null;

	private keys = new Set<string>();
	private touchKeys = new Set<string>();
	private velocity = new THREE.Vector3();
	/** Wheel travel still to be covered. */
	private pending = new THREE.Vector3();
	private gesture: { kind: "look" | "pan" | "orbit"; pointer: number; x: number; y: number; depth: number; pivot: THREE.Vector3; reach: number } | null = null;
	private swallowClick = false;
	private insets = { left: 0, right: 0, top: 0, bottom: 0 };
	private free: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
	private currentAxis: StudioAxis | null = null;
	private freePose: { position: THREE.Vector3; yaw: number; pitch: number } | null = null;
	private releasedPointer: number | null = null;
	private hidden: { model: THREE.Object3D; visible: boolean } | null = null;

	constructor(private game: any, private hooks: Hooks) {
		this.camera = game.sceneManager.camera;
		this.canvas = game.sceneManager.renderer.domElement;
		try { this.accept(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}")); } catch { /* private mode: defaults */ }
	}
	get active() { return this.saved !== null; }
	get mode() { return this.currentMode; }
	get navigating() { return !!this.gesture || [...MOVE_KEYS, ...ARROWS].some((key) => this.keys.has(key) || this.touchKeys.has(key)); }
	get flying() { return this.gesture?.kind === "look"; }
	get axis() { return this.currentAxis; }
	get yawPitch() { return { yaw: this.yaw, pitch: this.pitch }; }

	// ---- life ----
	open() {
		if (this.active) return;
		const { camera } = this;
		this.saved = {
			position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov, up: camera.up.clone(),
			near: camera.near, far: camera.far, zoom: camera.zoom, view: camera.view ? { ...camera.view } : null,
		};
		this.currentMode = "free";
		this.currentAxis = null;
		this.freePose = null;
		this.suspended = false;
		this.position.copy(camera.position);
		this.takeAngles(camera.quaternion);
		this.prepareLens();
		this.events = new AbortController();
		// A wheel listener on window is passive unless it says otherwise.
		const options = { capture: true, passive: false, signal: this.events.signal };
		const on = (types: string[], handler: (event: any) => void) => { for (const type of types) window.addEventListener(type, handler, options); };
		on(["pointerdown"], this.onPointerDown);
		on(["pointermove"], this.onPointerMove);
		on(["pointerup"], this.onPointerUp);
		on(["mousedown", "mousemove", "mouseup", "click", "auxclick"], this.onMouse);
		on(["wheel"], this.onWheel);
		on(["contextmenu"], this.onContextMenu);
		on(["keydown"], this.onKeyDown);
		on(["keyup"], (event: KeyboardEvent) => this.keys.delete(event.code));
		on(["pointercancel"], () => this.releaseInput());
		// Focus leaving a button also passes by here: only the window itself counts.
		on(["blur"], (event: Event) => { if (event.target === window) this.releaseInput(); });
		document.addEventListener("visibilitychange", () => { if (document.hidden) this.releaseInput(); }, { signal: this.events.signal });
		this.write();
		this.onChange?.();
	}
	close() {
		const { saved, camera } = this;
		if (!saved) return;
		this.afterRender();
		this.releaseInput();
		this.events?.abort();
		this.events = null;
		this.saved = null;
		this.suspended = false;
		this.blend = null;
		this.swallowClick = false;
		camera.position.copy(saved.position);
		camera.quaternion.copy(saved.quaternion);
		camera.up.copy(saved.up);
		camera.fov = saved.fov; camera.near = saved.near; camera.far = saved.far; camera.zoom = saved.zoom;
		camera.view = saved.view;
		camera.updateProjectionMatrix();
		camera.updateMatrixWorld();
		this.onChange?.();
	}
	dispose() { this.close(); this.onChange = null; }
	/** Another camera of the Studio takes over; this one waits exactly where it is. */
	suspend() {
		if (!this.active || this.suspended) return;
		this.afterRender();
		this.releaseInput();
		this.suspended = true;
	}
	resume() {
		if (!this.active || !this.suspended) return;
		this.suspended = false;
		this.startBlend();
		this.prepareLens();
	}
	private prepareLens() {
		const { camera } = this;
		camera.up.copy(UP);
		camera.zoom = 1;
		camera.near = Math.min(camera.near, 0.05);
		camera.far = Math.max(camera.far, 2000);
		this.setInsets(this.insets);
	}
	/** Pixels covered by panels: the optical centre moves to the middle of what is left, at the same scale. */
	setInsets(insets: { left: number; right: number; top: number; bottom: number }) {
		this.insets = insets;
		if (!this.active || this.suspended) return;
		const { width, height } = this.canvas.getBoundingClientRect();
		if (!width || !height) return;
		this.camera.setViewOffset(width, height, (insets.right - insets.left) / 2, (insets.bottom - insets.top) / 2, width, height);
	}
	setFree(insets: Insets) { this.free = { ...insets }; }

	// ---- settings ----
	configure(patch: Partial<StudioCameraSettings>) {
		this.accept(patch);
		try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings)); } catch { /* private mode */ }
		this.onChange?.();
	}
	private accept(patch: any) {
		const { settings } = this;
		if (Number.isFinite(patch?.speed)) settings.speed = clamp(patch.speed, 0.2, 200);
		if (Number.isFinite(patch?.sensitivity)) settings.sensitivity = clamp(patch.sensitivity, 0.2, 4);
		if (typeof patch?.level === "boolean") settings.level = patch.level;
		if (typeof patch?.smooth === "boolean") settings.smooth = patch.smooth;
		if (typeof patch?.solid === "boolean") settings.solid = patch.solid;
	}

	// ---- modes ----
	setMode(mode: StudioCameraMode): boolean {
		const subject = this.hooks.subject();
		if (mode !== "free" && !subject) return false;
		if (mode === this.currentMode) return true;
		this.afterRender();
		this.currentAxis = null;
		this.freePose = null;
		if (mode === "free") { this.toFree(); return true; }
		this.startBlend();
		this.stopTravel();
		if (mode !== "pov") {
			if (this.currentMode === "pov") { this.target.copy(this.chest(subject!)); this.distance = this.wantedDistance = 4; this.yaw = subject!.yaw; this.pitch = -0.2; }
			else this.aimAt(this.chest(subject!));
			this.yaw = this.openSide(subject!);
			this.followYaw = null;
		} else { this.yaw = subject!.yaw + Math.PI; this.pitch = 0; }
		this.currentMode = mode;
		this.onChange?.();
		return true;
	}
	private toFree() {
		this.blend = null;
		this.currentMode = "free";
		this.onChange?.();
	}
	/** Frames the character from the side the camera is on; indoors, from the nearest side with room to see it. */
	focus(): boolean {
		const subject = this.hooks.subject();
		if (!subject) return false;
		if (this.currentMode === "pov") this.toFree();
		if (this.currentAxis) {
			const half = subject.height * 0.3;
			this.frameBox(new THREE.Box3(subject.position.clone().add(new THREE.Vector3(-half, 0, -half)), subject.position.clone().add(new THREE.Vector3(half, subject.height, half))));
			return true;
		}
		this.startBlend();
		this.stopTravel();
		this.target.copy(this.chest(subject));
		this.wantedDistance = Math.max(2, subject.height * 2.2);
		this.yaw = this.openSide(subject);
		this.distance = this.room(subject, this.wantedDistance);
		this.placeAround();
		return true;
	}
	private pivot() {
		const subject = this.hooks.subject();
		if (subject) {
			const point = this.chest(subject), local = point.clone().sub(this.position).applyQuaternion(this.rotation().invert());
			const projected = point.clone().project(this.camera);
			if (local.z < 0 && Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1) return point;
		}
		const rect = this.canvas.getBoundingClientRect();
		const ray = this.rayAt(rect.left + rect.width / 2, rect.top + rect.height / 2);
		return ray.at(this.surfaceAt(ray), new THREE.Vector3());
	}
	setAxis(axis: StudioAxis) {
		if (this.currentMode !== "free") { this.position.copy(this.camera.position); this.takeAngles(this.camera.quaternion); this.toFree(); }
		const pivot = this.pivot();
		if (!this.currentAxis) this.freePose = { position: this.position.clone(), yaw: this.yaw, pitch: this.pitch };
		this.startBlend(); this.stopTravel();
		const distance = Math.max(this.position.distanceTo(pivot), axis === "top" || axis === "bottom" ? 14 : 8);
		({ yaw: this.yaw, pitch: this.pitch } = axisAngles(axis, this.yaw, MAX_PITCH));
		this.position.copy(pivot).addScaledVector(this.forward(), -distance);
		this.currentAxis = axis; this.onChange?.();
	}
	/** Back from an axis view to where the creator was. Already looking freely, nothing moves. */
	perspective(): boolean {
		if (!this.currentAxis) return false;
		const pivot = this.pivot(), saved = this.freePose;
		this.startBlend(); this.stopTravel();
		if (saved) { this.position.copy(saved.position); this.yaw = saved.yaw; this.pitch = saved.pitch; }
		else { const distance = this.position.distanceTo(pivot); this.yaw += Math.PI / 4; this.pitch = -Math.PI / 6; this.position.copy(pivot).addScaledVector(this.forward(), -distance); }
		this.freePose = null; this.currentAxis = null; this.onChange?.();
		return !!saved;
	}
	frameBox(box: THREE.Box3, options: { pitch?: number; minimum?: number } = {}) {
		if (box.isEmpty()) return;
		if (this.currentMode !== "free") this.toFree();
		this.startBlend(); this.stopTravel();
		if (options.pitch !== undefined && !this.currentAxis) this.pitch = clamp(options.pitch, -MAX_PITCH, MAX_PITCH);
		const { width, height } = this.canvas.getBoundingClientRect();
		if (!width || !height) return;
		this.camera.updateProjectionMatrix();
		this.position.copy(fitBox(box, this.rotation(), this.camera, width, height, this.free, clamp(options.minimum ?? 2, 2, 900)).position);
	}
	private chest(subject: StudioSubject) { return subject.position.clone().addScaledVector(UP, subject.height * 0.55); }
	/** The direction closest to the current one from which the character can be seen whole. */
	private openSide(subject: StudioSubject): number {
		const start = this.yaw, enough = Math.min(this.wantedDistance, subject.height * 1.4);
		let best = { yaw: start, room: 0 };
		for (const turn of FOCUS_TURNS) {
			this.yaw = start + THREE.MathUtils.degToRad(turn);
			const room = this.room(subject, this.wantedDistance);
			if (room > best.room + 0.05) best = { yaw: this.yaw, room };
			if (room >= enough) break;
		}
		this.yaw = start;
		return best.yaw;
	}
	/** How far the camera can go back from the character before a wall gets in between. */
	private room(subject: StudioSubject, wanted: number, back = this.forward().negate()): number {
		const own = subject.height * 0.3; // past its own body
		const hit = createCameraRaycast(this.game)?.(this.chest(subject).addScaledVector(back, own), back, wanted - own + LENS_RADIUS);
		return typeof hit === "number" ? clamp(own + hit - LENS_RADIUS, Math.min(wanted, subject.height * 0.45), wanted) : wanted;
	}
	private aimAt(target: THREE.Vector3) {
		this.target.copy(target);
		const away = this.position.clone().sub(target), length = away.length();
		this.distance = this.wantedDistance = clamp(length, MIN_ORBIT, MAX_ORBIT);
		if (length > 1e-3) {
			this.yaw = Math.atan2(away.x, away.z);
			this.pitch = clamp(-Math.asin(clamp(away.y / length, -1, 1)), -MAX_PITCH, MAX_PITCH);
		}
	}
	private placeAround() { this.position.copy(this.target).addScaledVector(this.forward(), -this.distance); }

	// ---- pose ----
	private rotation() { return new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ")); }
	private forward() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.rotation()); }
	private takeAngles(quaternion: THREE.Quaternion) {
		const angles = new THREE.Euler().setFromQuaternion(quaternion, "YXZ");
		this.yaw = angles.y;
		this.pitch = clamp(angles.x, -MAX_PITCH, MAX_PITCH);
	}
	pose(): StudioPose { return { position: this.position.clone(), quaternion: this.rotation(), fov: FOV }; }
	/** Long flights and wide turns take longer: the picture has to stay readable all the way. */
	static blendSeconds(metres: number, radians: number) { return clamp(Math.max(metres * 0.03, radians * 0.27), 0.3, 0.85); }
	private startBlend() {
		const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
		this.blend = still ? null : { position: this.camera.position.clone(), quaternion: this.camera.quaternion.clone(), elapsed: 0, seconds: 0 };
	}
	/** The creator took the controls: go on from what is on screen. */
	private interruptBlend() {
		if (!this.blend) return;
		this.blend = null;
		if (this.currentMode !== "free") return;
		this.position.copy(this.camera.position);
		this.takeAngles(this.camera.quaternion);
	}
	private stopTravel() { this.velocity.set(0, 0, 0); this.pending.set(0, 0, 0); }

	update(dt: number): boolean {
		if (!this.active || this.suspended) return false;
		this.afterRender();
		dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
		const subject = this.hooks.subject();
		if (this.currentMode !== "free" && !subject) this.toFree();
		if (this.currentMode === "free") { this.travel(dt); if (this.gesture?.reach && subject) this.keepClear(subject, this.gesture.pivot, this.gesture.reach, dt); }
		else if (this.currentMode === "pov") {
			this.position.copy(ActorShotDirector.eyes({ ...subject!, scale: subject!.height / 1.8 }, { up: 0, forward: 0 }));
			const turn = subject!.yaw + Math.PI - this.yaw;
			this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt / 0.1));
			this.pitch *= Math.exp(-dt / 0.1);
		} else {
			const chest = this.chest(subject!);
			if (this.currentMode === "follow") {
				this.target.lerp(chest, 1 - Math.exp(-dt / FOLLOW_TAU));
				this.keepInSight(subject!, dt);
			} else this.target.copy(chest);
			const goal = this.room(subject!, this.wantedDistance);
			this.distance += (goal - this.distance) * (1 - Math.exp(-dt / (goal < this.distance ? WALL_TAU : FOLLOW_TAU)));
			this.placeAround();
		}
		if (this.blend) {
			// Known only now: where it goes is decided after the blend starts.
			this.blend.seconds ||= StudioCamera.blendSeconds(this.blend.position.distanceTo(this.position), this.blend.quaternion.angleTo(this.rotation()));
			if ((this.blend.elapsed += dt) >= this.blend.seconds) this.blend = null;
		}
		this.write();
		return true;
	}
	private keepClear(subject: StudioSubject, pivot: THREE.Vector3, reach: number, dt: number) {
		const away = this.position.clone().sub(pivot), length = away.length();
		if (length < 1e-3) return;
		const goal = this.room(subject, reach, away.divideScalar(length));
		this.position.copy(pivot).addScaledVector(away, length + (goal - length) * (1 - Math.exp(-dt / (goal < length ? WALL_TAU : FOLLOW_TAU))));
	}
	/** In a corner or a corridor the camera walks around the character instead of pressing against its back. */
	private keepInSight(subject: StudioSubject, dt: number) {
		if (this.gesture) { this.followYaw = null; return; }
		if ((this.sinceSight += dt) >= 0.3) { this.sinceSight = 0; const open = this.openSide(subject); this.followYaw = open === this.yaw ? null : open; }
		if (this.followYaw !== null) this.yaw += (this.followYaw - this.yaw) * (1 - Math.exp(-dt / 0.35));
	}
	private write() {
		const { camera, blend } = this, rotation = this.rotation();
		if (blend) {
			const t = clamp(blend.elapsed / (blend.seconds || 1), 0, 1), eased = t * t * (3 - 2 * t);
			camera.position.lerpVectors(blend.position, this.position, eased);
			camera.quaternion.slerpQuaternions(blend.quaternion, rotation, eased);
		} else {
			camera.position.copy(this.position);
			camera.quaternion.copy(rotation);
		}
		camera.fov = FOV;
		camera.updateProjectionMatrix();
		camera.updateMatrixWorld();
	}
	private travel(dt: number) {
		const held = (key: string) => Number(this.keys.has(key) || this.touchKeys.has(key));
		const right = held("KeyD") - held("KeyA") + held("ArrowRight") - held("ArrowLeft"), ahead = held("KeyW") - held("KeyS") + held("ArrowUp") - held("ArrowDown"), up = held("KeyE") - held("KeyQ");
		const wanted = new THREE.Vector3();
		if (right || ahead || up) {
			let forward = this.settings.level ? new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)) : this.forward();
			if (Math.abs(this.pitch) > THREE.MathUtils.degToRad(80) && (this.currentAxis === "top" || this.currentAxis === "bottom")) forward = new THREE.Vector3(0, 1, 0).applyQuaternion(this.rotation()).setY(0).normalize();
			wanted.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(right).addScaledVector(forward, ahead).addScaledVector(UP, up);
			const fast = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
			if (wanted.lengthSq() > 1e-8) wanted.normalize().multiplyScalar(this.settings.speed * (fast ? FAST : 1));
		}
		// The exact travel of an exponential approach, so every frame rate covers the same ground.
		const tau = wanted.lengthSq() ? START_TAU : STOP_TAU, decay = this.settings.smooth ? Math.exp(-dt / tau) : 0;
		const step = wanted.clone().multiplyScalar(dt).addScaledVector(this.velocity.clone().sub(wanted), this.settings.smooth ? tau * (1 - decay) : 0);
		this.velocity.lerp(wanted, 1 - decay);
		if (this.velocity.lengthSq() < 1e-6 && !wanted.lengthSq()) this.velocity.set(0, 0, 0);
		const share = 1 - Math.exp(-dt / WHEEL_TAU);
		step.addScaledVector(this.pending, share);
		this.pending.multiplyScalar(1 - share);
		this.advance(step);
	}
	private advance(step: THREE.Vector3) {
		if (!step.lengthSq()) return;
		const cast = this.settings.solid ? createCameraRaycast(this.game) : undefined;
		if (!cast) { this.position.add(step); return; }
		// Axis by axis, so the camera slides along a wall instead of sticking to it.
		for (const axis of ["x", "y", "z"] as const) {
			const length = Math.abs(step[axis]);
			if (length < 1e-6) continue;
			const direction = new THREE.Vector3();
			direction[axis] = Math.sign(step[axis]);
			const hit = cast(this.position.clone(), direction, length + LENS_RADIUS);
			this.position.addScaledVector(direction, hit === null ? length : clamp(hit - LENS_RADIUS, 0, length));
		}
	}

	// ---- drawing ----
	beforeRender() {
		this.afterRender();
		if (!this.active || this.suspended || this.currentMode !== "pov" || this.blend) return;
		const model = this.hooks.subject()?.model;
		if (model) { this.hidden = { model, visible: model.visible }; model.visible = false; }
	}
	afterRender() { if (this.hidden) { this.hidden.model.visible = this.hidden.visible; this.hidden = null; } }

	// ---- input ----
	releaseInput() {
		if (this.gesture?.kind === "look") this.releasedPointer = this.gesture.pointer;
		this.keys.clear();
		this.touchKeys.clear();
		this.stopTravel();
		this.endGesture();
	}
	private endGesture() {
		const { gesture } = this;
		this.gesture = null;
		if (gesture && this.canvas.hasPointerCapture?.(gesture.pointer)) this.canvas.releasePointerCapture(gesture.pointer);
		if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
	}
	private consume(event: Event) { event.preventDefault(); event.stopImmediatePropagation(); }
	private typing() {
		const element = document.activeElement as HTMLElement | null;
		return !!element && (element.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName));
	}
	private rayAt(x: number, y: number): THREE.Ray {
		const rect = this.canvas.getBoundingClientRect(), caster = new THREE.Raycaster();
		caster.setFromCamera(new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2), this.camera);
		return caster.ray;
	}
	private surfaceAt(ray: THREE.Ray): number { return createCameraRaycast(this.game)?.(ray.origin, ray.direction, 500) ?? EMPTY_DISTANCE; }

	private onKeyDown = (event: KeyboardEvent) => {
		if (event.code === "Escape") { this.releaseInput(); return; }
		const moves = MOVE_KEYS.includes(event.code), arrow = ARROWS.includes(event.code), shift = /^Shift/.test(event.code);
		const target = event.target as HTMLElement | null;
		const panel = !!target?.closest?.("#viper-actor-studio, #viper-actor-overlay, input, textarea, select, [contenteditable=true]");
		if (this.suspended || event.ctrlKey || event.metaKey || this.typing() || panel || (!arrow && !shift && !(moves && this.flying))) return;
		if (shift && !this.flying && !ARROWS.some((key) => this.keys.has(key))) { this.keys.add(event.code); return; }
		this.consume(event);
		this.keys.add(event.code);
		if (!moves && !arrow) return;
		if (this.currentMode !== "free") {
			this.position.copy(this.camera.position);
			this.takeAngles(this.camera.quaternion);
			this.toFree();
		} else this.interruptBlend();
	};
	/** For fingers: the same as holding the key. */
	press(code: string, on: boolean) { if (on && !this.suspended) { this.interruptBlend(); this.touchKeys.add(code); } else this.touchKeys.delete(code); }
	private onPointerDown = (event: PointerEvent) => {
		this.swallowClick = false;
		this.releasedPointer = null;
		if (this.suspended || event.target !== this.canvas) return;
		if (this.gesture) { this.consume(event); return; }
		const kind = event.button === 2 ? "look" : event.button === 1 ? "pan" : event.button === 0 && event.altKey ? "orbit" : null;
		if (!kind || this.hooks.blocked(event)) return;
		this.consume(event);
		(document.activeElement as HTMLElement | null)?.blur?.();
		this.interruptBlend();
		this.pending.set(0, 0, 0);
		if (kind === "pan" && this.currentMode !== "free") this.toFree();
		const ray = this.rayAt(event.clientX, event.clientY), pivot = new THREE.Vector3();
		let depth = 0;
		if (kind === "pan") depth = this.surfaceAt(ray) * ray.direction.dot(this.forward());
		if (kind === "orbit") {
			pivot.copy(this.pivot());
		}
		// Seen without a wall in between, it stays that way while it turns; from outside a building it does not jump in.
		let reach = 0;
		if (kind === "orbit" && this.hooks.subject() && pivot.distanceTo(this.chest(this.hooks.subject()!)) < 1e-6 && this.currentMode === "free") {
			const away = this.position.clone().sub(pivot), length = away.length();
			if (length > MIN_ORBIT && this.room(this.hooks.subject()!, length, away.normalize()) >= length - 0.01) reach = length;
		}
		this.gesture = { kind, pointer: event.pointerId, x: event.clientX, y: event.clientY, depth, pivot, reach };
		this.swallowClick = kind === "orbit";
		try { this.canvas.setPointerCapture(event.pointerId); } catch { /* a synthetic pointer has nothing to capture */ }
		this.onChange?.();
	};
	private onPointerMove = (event: PointerEvent) => {
		const { gesture } = this;
		if (!gesture || event.pointerId !== gesture.pointer) return;
		this.consume(event);
		const locked = document.pointerLockElement === this.canvas;
		const dx = locked ? event.movementX : event.clientX - gesture.x, dy = locked ? event.movementY : event.clientY - gesture.y;
		gesture.x = event.clientX;
		gesture.y = event.clientY;
		if ((dx || dy) && gesture.kind !== "pan" && this.currentAxis) {
			// From here on it is a view of its own, and the one from before is no longer what "perspective" means.
			this.currentAxis = null;
			this.freePose = null;
			this.onChange?.();
		}
		if (gesture.kind === "pan") this.pan(dx, dy, gesture.depth);
		else {
			const angle = RADIANS_PER_PIXEL * this.settings.sensitivity;
			if (gesture.kind === "orbit" && this.currentMode === "free") this.turnAround(gesture.pivot, -dx * angle * 1.6, -dy * angle * 1.6);
			else if (this.currentMode !== "pov") {
				this.yaw -= dx * angle;
				this.pitch = clamp(this.pitch - dy * angle, -MAX_PITCH, MAX_PITCH);
			}
			this.lockAtEdge(event, locked);
		}
	};
	/** The mouse only gets locked when it runs out of window, so a normal turn never hides the pointer. */
	private lockAtEdge(event: PointerEvent, locked: boolean) {
		const outside = event.clientX <= 2 || event.clientY <= 2 || event.clientX >= window.innerWidth - 3 || event.clientY >= window.innerHeight - 3;
		if (locked || !outside || event.pointerType !== "mouse") return;
		try {
			// The answer may arrive after the button was released.
			Promise.resolve(this.canvas.requestPointerLock?.() as unknown).then(() => { if (!this.gesture && document.pointerLockElement === this.canvas) document.exitPointerLock(); }, () => {});
		} catch { /* it goes on without the lock */ }
	}
	/** What was grabbed stays under the pointer. */
	private pan(dx: number, dy: number, depth: number) {
		const metres = (2 * depth * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / (this.canvas.getBoundingClientRect().height || 1);
		this.advance(new THREE.Vector3(-dx * metres, dy * metres, 0).applyQuaternion(this.rotation()));
	}
	/** Position and view turn together around the pivot, so nothing jumps when it is not in the centre. */
	private turnAround(pivot: THREE.Vector3, yaw: number, pitch: number) {
		pitch = clamp(this.pitch + pitch, -MAX_PITCH, MAX_PITCH) - this.pitch;
		const offset = this.position.clone().sub(pivot);
		offset.applyAxisAngle(new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), pitch).applyAxisAngle(UP, yaw);
		this.pitch += pitch;
		this.yaw += yaw;
		this.position.copy(pivot).add(offset);
	}
	private onPointerUp = (event: PointerEvent) => {
		if (!this.gesture || event.pointerId !== this.gesture.pointer) {
			if (event.pointerId === this.releasedPointer) this.consume(event);
			return;
		}
		this.consume(event);
		if (this.gesture.kind === "look") { for (const key of MOVE_KEYS) this.keys.delete(key); this.velocity.set(0, 0, 0); }
		this.endGesture();
		this.onChange?.();
	};
	private onMouse = (event: MouseEvent) => {
		if (this.suspended) return;
		if (this.gesture || (this.releasedPointer !== null && event.type === "auxclick" && event.target === this.canvas) || (this.swallowClick && event.type !== "mousemove")) this.consume(event);
		if (event.type === "click") this.swallowClick = false;
	};
	private onContextMenu = (event: Event) => { if (event.target === this.canvas) this.consume(event); };
	private onWheel = (event: WheelEvent) => {
		if (this.suspended || event.target !== this.canvas) return;
		this.consume(event);
		if (this.hooks.blocked(event)) return;
		const pixels = event.deltaY * (event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? 800 : 1);
		const notches = clamp(pixels / 100, -3, 3);
		if (!notches) return;
		if (this.flying || ARROWS.some((key) => this.keys.has(key))) { this.configure({ speed: this.settings.speed * 1.15 ** -notches }); return; }
		if (this.currentMode === "pov") return;
		if (this.currentMode !== "free") { this.wantedDistance = clamp(this.wantedDistance * 1.12 ** notches, MIN_ORBIT, MAX_ORBIT); return; }
		this.interruptBlend();
		const ray = this.rayAt(event.clientX, event.clientY);
		this.pending.addScaledVector(ray.direction, -notches * clamp(this.surfaceAt(ray) * 0.12, 0.3, 5));
	};
}
