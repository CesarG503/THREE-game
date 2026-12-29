import * as THREE from "three";

export type SceneViewName = "free" | "top" | "bottom" | "front" | "back" | "left" | "right";
export interface SceneViewSettings { speed: number; sensitivity: number; smooth: boolean; invertY: boolean; device: "auto" | "mouse" | "touchpad" }
export interface SceneViewPose { position: THREE.Vector3; yaw: number; pitch: number; pivotDistance: number }
export interface SceneViewHost {
	camera: THREE.PerspectiveCamera;
	direct?: boolean;
	anchored?(): boolean;
	onTap?(x: number, y: number): void;
	canvas: HTMLElement;
	/** The canvas or something drawn over it that belongs to the scene, like a route marker. */
	inViewport(target: EventTarget | null): boolean;
	/** Distance to solid geometry along a ray, or null. */
	depthAt(ray: THREE.Ray): number | null;
	/** Settings, view name or flying changed. */
	onChange?(): void;
	onContext?(x: number, y: number): void;
}
type Gesture = "fly" | "pan" | "orbit" | "zoom";

const RAD = Math.PI / 180;
const MAX_PITCH = 89.9 * RAD;
const FOV = 60;
const EASE_SECONDS = 0.03;
const WHEEL_SECONDS = 0.045;
const MOVE_SECONDS = 0.22;
const RUN = 3;
const LOCK_PIXELS = 3;
const FLY_KEYS: Record<string, [number, number, number]> = { KeyW: [0, 0, 1], KeyS: [0, 0, -1], KeyA: [-1, 0, 0], KeyD: [1, 0, 0], KeyE: [0, 1, 0], KeyQ: [0, -1, 0] };
const ARROWS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown"]);
const MODIFIERS = new Set(["ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight"]);
const VIEWS: Record<Exclude<SceneViewName, "free">, { yaw: number | null; pitch: number }> = {
	top: { yaw: null, pitch: -MAX_PITCH }, bottom: { yaw: null, pitch: MAX_PITCH },
	front: { yaw: 0, pitch: 0 }, back: { yaw: Math.PI, pitch: 0 }, right: { yaw: Math.PI / 2, pitch: 0 }, left: { yaw: -Math.PI / 2, pitch: 0 },
};
const clamp = THREE.MathUtils.clamp;

/**
 * Moves the camera the way Unity's Scene View does. It has no body, no gravity and no subject: it goes through
 * walls and works the same on an empty map. Yaw 0 looks at -Z; there is never any roll.
 */
export class SceneViewCamera {
	private saved: { position: THREE.Vector3; quaternion: THREE.Quaternion; up: THREE.Vector3; fov: number; near: number; far: number; zoom: number } | null = null;
	private position = new THREE.Vector3();
	private yaw = 0;
	private pitch = 0;
	private distance = 10;
	/** The pivot was chosen (focus or orbit) and has not been left behind by flying. */
	private pivotChosen = false;
	private viewName: SceneViewName = "free";
	private freeAngles = { yaw: 0, pitch: -0.4 };
	private values: SceneViewSettings = { speed: 6, sensitivity: 0.15, smooth: true, invertY: false, device: "auto" };
	private gesture: Gesture | null = null;
	private freeFlight = false;
	hand = false;
	private detectedDevice: "mouse" | "touchpad" = "mouse";
	private wheelSamples: number[] = [];
	private lastWheel = -Infinity;
	private turnVelocity = new THREE.Vector2();
	private button = -1;
	private pointer = -1;
	private travelled = 0;
	private moveX = 0;
	private moveY = 0;
	private maxMovement = 0;
	private panDepth = 10;
	private downAt = 0;
	private downYaw = 0;
	private downPitch = 0;
	private downPosition = new THREE.Vector3();
	private downX = 0;
	private downY = 0;
	private usedFlyKey = false;
	private lock: "none" | "asked" | "on" = "none";
	private skipMove = false;
	/** The browser still sends mouseup, click and contextmenu after a gesture is over. */
	private swallow = new Set<string>();
	private keys = new Set<string>();
	private velocity = new THREE.Vector3();
	private wheel = new THREE.Vector3();
	private transition: { from: SceneViewPose; to: SceneViewPose; elapsed: number; duration: number } | null = null;
	private events: AbortController | null = null;

	constructor(private host: SceneViewHost) {}

	get active() { return !!this.saved; }
	private get steering() { return this.flying || !!this.host.direct; }
	get pressedKeys(): ReadonlySet<string> { return this.keys; }
	get flying() { return this.freeFlight || this.gesture === "fly"; }
	get dragging() { return this.gesture !== null; }
	get gestureMovement() { return this.maxMovement; }
	get spaceFlight() { return this.freeFlight; }
	get view() { return this.viewName; }
	get settings(): Readonly<SceneViewSettings> { return { ...this.values }; }
	get orientation() { return { yaw: this.yaw, pitch: this.pitch }; }
	get pivot() { return this.position.clone().addScaledVector(this.forward(), this.distance); }
	get pose(): SceneViewPose { return { position: this.position.clone(), yaw: this.yaw, pitch: this.pitch, pivotDistance: this.distance }; }

	open(pose?: SceneViewPose) {
		if (this.saved) return;
		const { camera: c } = this.host;
		this.saved = { position: c.position.clone(), quaternion: c.quaternion.clone(), up: c.up.clone(), fov: c.fov, near: c.near, far: c.far, zoom: c.zoom };
		if (pose) this.setPose(pose);
		else {
			const look = c.getWorldDirection(new THREE.Vector3());
			this.setPose({ position: c.position, yaw: Math.atan2(-look.x, -look.z), pitch: Math.asin(clamp(look.y, -1, 1)), pivotDistance: 10 });
		}
		c.up.set(0, 1, 0);
		this.events = new AbortController();
		const options = { capture: true, passive: false, signal: this.events.signal };
		const on = (type: string, handler: (event: any) => void, target: EventTarget = window) => target.addEventListener(type, handler as EventListener, options);
		on("pointerdown", this.onDown); on("pointermove", this.onMove); on("pointerup", this.onUp); on("pointercancel", this.onUp);
		for (const type of ["mousedown", "mousemove", "mouseup", "click", "auxclick", "contextmenu"]) on(type, this.onMouse);
		on("wheel", this.onWheel); on("keyup", this.onKeyUp); on("blur", this.onBlur);
		on("pointerlockchange", this.onLockChange, document);
		on("pointerlockerror", () => { if (this.lock === "asked") this.lock = "none"; }, document);
		on("visibilitychange", () => { if (document.hidden) this.cancel(); }, document);
		this.write();
	}
	close() {
		if (!this.saved) return;
		this.cancel();
		this.events?.abort();
		this.events = null;
		this.swallow.clear();
		const { camera: c } = this.host, s = this.saved;
		this.saved = null;
		c.position.copy(s.position); c.quaternion.copy(s.quaternion); c.up.copy(s.up);
		c.fov = s.fov; c.near = s.near; c.far = s.far; c.zoom = s.zoom;
		c.updateProjectionMatrix(); c.updateMatrixWorld();
	}
	dispose() { this.close(); }

	setPose(pose: SceneViewPose) {
		this.settle();
		this.position.copy(pose.position);
		this.yaw = pose.yaw;
		this.pitch = clamp(pose.pitch, -MAX_PITCH, MAX_PITCH);
		this.distance = clamp(pose.pivotDistance, 0.3, 2000);
		this.pivotChosen = false;
		this.setView("free");
		if (this.saved) this.write();
	}
	setSettings(next: Partial<SceneViewSettings>) {
		Object.assign(this.values, next);
		this.values.speed = clamp(this.values.speed, 0.2, 200);
		this.values.sensitivity = clamp(this.values.sensitivity, 0.03, 0.6);
		this.host.onChange?.();
	}
	/** Frames a box without turning the camera, unless a `yaw` is asked for. */
	focus(box: THREE.Box3, options: { margin?: number; maxDistance?: number; yaw?: number; /** Part of the screen, around its centre, that no panel covers. */ free?: { x: number; y: number } } = {}) {
		if (box.isEmpty()) return;
		// The closest distance from which the eight corners fit, as seen from the current angle.
		const center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), margin = options.margin ?? 1.15, yaw = options.yaw ?? this.yaw;
		const tall = Math.tan((FOV / 2) * RAD) / margin, wide = tall * this.host.camera.aspect * (options.free?.x ?? 1), high = tall * (options.free?.y ?? 1);
		const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, yaw, 0, "YXZ")).invert();
		let needed = 0;
		for (let i = 0; i < 8; i++) {
			const corner = new THREE.Vector3(i & 1 ? .5 : -.5, i & 2 ? .5 : -.5, i & 4 ? .5 : -.5).multiply(size).applyQuaternion(turn);
			needed = Math.max(needed, corner.z + Math.max(Math.abs(corner.y) / high, Math.abs(corner.x) / wide));
		}
		const distance = clamp(needed, 0.8, Math.max(0.8, options.maxDistance ?? 2000));
		this.moveTo({ ...this.pose, yaw, position: center.addScaledVector(this.forward(yaw, this.pitch), -distance), pivotDistance: distance });
		this.pivotChosen = true;
	}
	travel(at: THREE.Vector3) {
		const distance = clamp(this.position.distanceTo(at) * .4, 3, 14);
		this.moveTo({ ...this.pose, position: at.clone().addScaledVector(this.forward(), -distance), pivotDistance: distance });
		this.pivotChosen = true;
	}

	glide(pose: SceneViewPose, seconds = MOVE_SECONDS) { this.moveTo(pose, seconds); this.pivotChosen = true; }
	orbit(yawRadians: number) { if (this.dragging || this.transition) return; const pivot = this.pivot; this.yaw += yawRadians; this.position.copy(pivot).addScaledVector(this.forward(), -this.distance); if (this.active) this.write(); }
	press(code: string, down: boolean) { if (down) { this.keys.add(code); this.transition = null; } else this.keys.delete(code); }

	lookFrom(name: SceneViewName) {
		if (name === this.viewName) return;
		if (this.viewName === "free") this.freeAngles = { yaw: this.yaw, pitch: this.pitch };
		const target = name === "free" ? { ...this.freeAngles } : VIEWS[name];
		// Coming down from above with the old angle could end under the floor, looking up at it.
		if (name === "free" && this.viewName === "top") target.pitch = Math.min(target.pitch, -.35);
		const yaw = target.yaw ?? Math.round(this.yaw / (Math.PI / 2)) * (Math.PI / 2);
		const pivot = this.pivot;
		this.moveTo({ position: pivot.addScaledVector(this.forward(yaw, target.pitch), -this.distance), yaw, pitch: target.pitch, pivotDistance: this.distance });
		this.pivotChosen = true;
		this.setView(name);
	}
	/** Carries the camera along with something that moves, without touching what the creator is doing with it. */
	translate(delta: THREE.Vector3) {
		this.position.add(delta);
		if (this.transition) { this.transition.from.position.add(delta); this.transition.to.position.add(delta); }
	}
	/** Whether a pointer event is for the camera and not for a tool. */
	owns(event: MouseEvent) {
		if (this.freeFlight && event.button === 0 && !this.host.direct) return false;
		return this.active && (this.dragging || (this.host.inViewport(event.target) && (event.button === 1 || event.button === 2 || (event.button === 0 && (this.host.direct || event.altKey || (this.hand && !event.shiftKey))))));
	}
	/** True when the key was for the camera. The app's own handler asks first, because it hears keys before anyone. */
	handleKey(event: KeyboardEvent): boolean {
		if (!this.active) return false;
		const { code } = event, command = event.ctrlKey || event.metaKey;
		if (code === "Space" && !event.shiftKey && !command) { if (!event.repeat) this.toggleFlight(); return true; }
		if (this.flying && code === "Escape") { this.cancel(); return true; }
		// While flying, Ctrl+S saves and does not go backwards.
		if (ARROWS.has(code) || (this.steering && !command && code in FLY_KEYS)) {
			if (!this.flying && command && !event.repeat) this.choosePivot();
			this.keys.add(code); this.transition = null;
			if (this.gesture === "fly") this.usedFlyKey = true;
			return true;
		}
		if (MODIFIERS.has(code)) { this.keys.add(code); return this.flying; }
		if (!command && ["Equal", "NumpadAdd", "Minus", "NumpadSubtract", "BracketRight", "Slash"].includes(code) && ["+", "=", "-", "Add", "Subtract"].includes(event.key)) {
			const direction = event.key === "-" || event.key === "Subtract" ? -1 : 1;
			if (this.host.anchored?.()) { this.zoomAnchor(direction * this.values.speed * .2); }
			else if (this.flying) this.setSettings({ speed: this.values.speed * Math.pow(1.15, direction) });
			else { this.transition = null; this.wheel.addScaledVector(this.forward(), direction * this.values.speed * .2); }
			return true;
		}
		// With the button held the hand is busy; flying freely leaves the rest of the keyboard for the tools.
		return this.gesture === "fly";
	}
	toggleFlight() {
		if (this.flying) { this.cancel(); return; }
		this.settle(); this.freeFlight = true; this.host.onChange?.(); this.requestLock();
	}

	cancel() {
		const { canvas } = this.host, wasFlying = this.flying;
		this.freeFlight = false;
		this.gesture = null;
		if (this.hand && canvas.style) canvas.style.cursor = "grab";
		this.keys.clear(); this.velocity.set(0, 0, 0); this.turnVelocity.set(0, 0);
		if (canvas.hasPointerCapture?.(this.pointer)) canvas.releasePointerCapture(this.pointer);
		if (this.lock === "on" && document.pointerLockElement === canvas) document.exitPointerLock();
		this.lock = "none";
		if (wasFlying) this.host.onChange?.();
	}

	update(dt: number): boolean {
		if (!this.saved) return false;
		const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25);
		this.advanceTransition(step);
		this.fly(step);
		this.keyboardLook(step);
		this.advanceWheel(step);
		this.write();
		return true;
	}

	private forward(yaw = this.yaw, pitch = this.pitch) { return new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); }
	private right() { return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }
	private setView(name: SceneViewName) { if (this.viewName !== name) { this.viewName = name; this.host.onChange?.(); } }
	private write() {
		const { camera: c } = this.host, far = Math.max(this.saved!.far, 3000);
		c.position.copy(this.position);
		c.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ"));
		// A scope that is still closing or a map that changes its draw distance would leave the lens altered.
		if (c.fov !== FOV || c.zoom !== 1 || c.near !== 0.05 || c.far !== far) { c.fov = FOV; c.zoom = 1; c.near = 0.05; c.far = far; c.updateProjectionMatrix(); }
		c.updateMatrixWorld();
	}

	// ---- moving by itself ----
	private settle() { this.transition = null; this.wheel.set(0, 0, 0); this.velocity.set(0, 0, 0); }
	private moveTo(to: SceneViewPose, duration = MOVE_SECONDS) {
		this.settle();
		const turn = Math.atan2(Math.sin(to.yaw - this.yaw), Math.cos(to.yaw - this.yaw));
		this.transition = { from: this.pose, to: { ...to, yaw: this.yaw + turn }, elapsed: 0, duration: Math.max(0, duration) };
		if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) this.advanceTransition(duration);
	}
	private advanceTransition(dt: number) {
		const move = this.transition;
		if (!move) return;
		move.elapsed += dt;
		const t = Math.min(1, move.duration ? move.elapsed / move.duration : 1), k = t * t * (3 - 2 * t), { from, to } = move, lerp = THREE.MathUtils.lerp;
		// The pivot travels and the camera turns around it, so a change of view reads as an orbit and not as a cut.
		const pivot = (pose: SceneViewPose) => pose.position.clone().addScaledVector(this.forward(pose.yaw, pose.pitch), pose.pivotDistance);
		const at = pivot(from).lerp(pivot(to), k);
		this.yaw = lerp(from.yaw, to.yaw, k); this.pitch = lerp(from.pitch, to.pitch, k); this.distance = lerp(from.pivotDistance, to.pivotDistance, k);
		this.position.copy(at).addScaledVector(this.forward(), -this.distance);
		if (t >= 1) this.transition = null;
	}
	private fly(dt: number) {
		const target = new THREE.Vector3();
		if (this.steering) {
			const input = new THREE.Vector3();
			for (const key of this.keys) { const axis = FLY_KEYS[key]; if (axis) input.add(new THREE.Vector3(...axis)); }
			if (input.lengthSq()) {
				target.addScaledVector(this.right(), input.x).addScaledVector(this.forward(), input.z); target.y += input.y;
				if (target.lengthSq() > 1e-6) target.setLength(this.values.speed * (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") ? RUN : 1));
			}
		} else {
			const x = Number(this.keys.has("ArrowRight")) - Number(this.keys.has("ArrowLeft"));
			const z = Number(this.keys.has("ArrowUp")) - Number(this.keys.has("ArrowDown"));
			const y = Number(this.keys.has("PageUp")) - Number(this.keys.has("PageDown"));
			const ctrl = this.keys.has("ControlLeft") || this.keys.has("ControlRight");
			if (!ctrl) {
				const forward = Math.abs(this.pitch) > 1.5 ? new THREE.Vector3().crossVectors(this.right(), this.forward()) : this.forward(this.yaw, 0);
				target.addScaledVector(this.right(), x).addScaledVector(forward, z); target.y += y;
				if (target.lengthSq()) target.setLength(this.values.speed * (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") ? RUN : 1));
			}
		}
		if (!target.lengthSq() && !this.velocity.lengthSq()) return;
		this.transition = null;
		this.pivotChosen = false;
		if (!this.values.smooth) { this.velocity.copy(target); this.position.addScaledVector(target, dt); return; }
		// Exact integral of the easing: the distance covered is the same at 20 and at 144 frames per second.
		const lag = this.velocity.clone().sub(target), decay = Math.exp(-dt / EASE_SECONDS);
		this.position.addScaledVector(target, dt).addScaledVector(lag, EASE_SECONDS * (1 - decay));
		this.velocity.copy(target).addScaledVector(lag, decay);
		if (!target.lengthSq() && this.velocity.length() < this.values.speed * 0.01) this.velocity.set(0, 0, 0);
	}
	private keyboardLook(dt: number) {
		const orbit = !!this.host.anchored?.() || (!this.steering && (this.keys.has("ControlLeft") || this.keys.has("ControlRight")));
		const active = this.steering || orbit;
		const precision = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") ? .4 : 1;
		const target = new THREE.Vector2(active ? Number(this.keys.has("ArrowRight")) - Number(this.keys.has("ArrowLeft")) : 0, active ? Number(this.keys.has("ArrowDown")) - Number(this.keys.has("ArrowUp")) : 0).multiplyScalar(90 * precision);
		const decay = this.values.smooth ? Math.exp(-dt / EASE_SECONDS) : 0;
		const lag = this.turnVelocity.clone().sub(target);
		const delta = target.clone().multiplyScalar(dt).addScaledVector(lag, this.values.smooth ? EASE_SECONDS * (1 - decay) : 0);
		this.turnVelocity.copy(target).addScaledVector(lag, decay);
		if (delta.lengthSq() < 1e-10) return;
		this.transition = null; const pivot = this.pivot;
		this.turn(delta.x, delta.y);
		if (orbit) this.position.copy(pivot).addScaledVector(this.forward(), -this.distance);
	}

	private zoomAnchor(amount: number) { const pivot = this.pivot; this.distance = clamp(this.distance - amount, 1.2, 200); this.position.copy(pivot).addScaledVector(this.forward(), -this.distance); }
	private advanceWheel(dt: number) {
		if (!this.wheel.lengthSq()) return;
		const part = this.wheel.length() < 0.002 ? 1 : 1 - Math.exp(-dt / WHEEL_SECONDS), move = this.wheel.clone().multiplyScalar(part);
		this.wheel.sub(move);
		this.position.add(move);
		this.distance = clamp(this.distance - move.dot(this.forward()), 0.5, 2000);
	}

	// ---- pointer ----
	private ray(x: number, y: number) {
		const rect = this.host.canvas.getBoundingClientRect(), caster = new THREE.Raycaster();
		caster.setFromCamera(new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2), this.host.camera);
		return caster.ray;
	}
	private stop(event: Event) { event.preventDefault(); event.stopImmediatePropagation(); }
	private onDown = (event: PointerEvent) => {
		this.swallow.clear();
		if (this.host.inViewport(event.target)) this.transition = null;
		if (this.freeFlight) {
			// The left button belongs to the tool, aimed with the centre of the view.
			if (this.lock !== "on" && !this.host.inViewport(event.target)) return;
			if (event.button === 0 && this.host.direct) { this.stop(event); const rect = this.host.canvas.getBoundingClientRect(); this.host.onTap?.(rect.left + rect.width / 2, rect.top + rect.height / 2); this.swallow = new Set(["mousedown", "mouseup", "click"]); } else if (event.button === 0) this.requestLock(); else this.stop(event);
			return;
		}
		if (this.gesture) { this.stop(event); return; }
		if (event.pointerType === "touch" || !this.owns(event)) return;
		this.stop(event);
		(document.activeElement as HTMLElement | null)?.blur?.();
		this.transition = null;
		this.wheel.set(0, 0, 0);
		this.downYaw = this.yaw; this.downPitch = this.pitch; this.downPosition.copy(this.position);
		this.downAt = performance.now(); this.downX = event.clientX; this.downY = event.clientY; this.usedFlyKey = false;
		this.button = event.button; this.pointer = event.pointerId; this.travelled = 0; this.moveX = 0; this.moveY = 0; this.maxMovement = 0; this.skipMove = false;
		this.gesture = this.host.direct ? (this.host.anchored?.() ? "orbit" : event.button === 1 ? "pan" : "fly") : event.button === 2 ? (event.altKey ? "zoom" : "fly") : event.button === 1 || (this.hand && !event.altKey) ? "pan" : "orbit";
		for (const type of ["mousedown", "mouseup", "click", "auxclick", "contextmenu"]) this.swallow.add(type);
		try { this.host.canvas.setPointerCapture?.(event.pointerId); } catch { /* the pointer is already gone */ }
		if (this.gesture === "pan" && this.hand && this.host.canvas.style) this.host.canvas.style.cursor = "grabbing";
		if (this.gesture === "pan") this.panDepth = clamp(this.host.depthAt(this.ray(event.clientX, event.clientY)) ?? this.distance, 0.5, 300);
		if (this.gesture === "orbit" && !this.host.anchored?.()) this.choosePivot();
		if (this.flying) this.host.onChange?.();
	};
	private onMove = (event: PointerEvent) => {
		if (this.freeFlight) {
			if (this.lock !== "on" && !this.host.inViewport(event.target)) return;
			const rect = this.host.canvas.getBoundingClientRect(), dx = event.movementX || 0, dy = event.movementY || 0;
			if (this.skipMove) { this.skipMove = false; return; }
			if (Math.abs(dx) <= rect.width * .6 && Math.abs(dy) <= rect.width * .6) { this.turn(dx * this.values.sensitivity, dy * this.values.sensitivity * (this.values.invertY ? -1 : 1)); this.write(); }
			return;
		}
		if (!this.gesture || (event.pointerId !== this.pointer && this.lock !== "on")) return;
		this.stop(event);
		const { movementX: dx, movementY: dy } = event, rect = this.host.canvas.getBoundingClientRect();
		if (!dx && !dy) return;
		if (this.skipMove) { this.skipMove = false; return; }
		// Browsers sometimes report one huge jump around a pointer lock.
		if (Math.abs(dx) > rect.width * 0.6 || Math.abs(dy) > rect.width * 0.6) return;
		this.travelled += Math.abs(dx) + Math.abs(dy);
		this.moveX += dx; this.moveY += dy; this.maxMovement = Math.max(this.maxMovement, Math.hypot(this.moveX, this.moveY));
		if (this.gesture === "fly") {
			if (this.travelled > LOCK_PIXELS) this.requestLock();
			this.turn(dx * this.values.sensitivity, dy * this.values.sensitivity * (this.values.invertY ? -1 : 1));
			this.pivotChosen = false;
		} else if (this.gesture === "orbit") {
			const pivot = this.pivot, scale = 2 * this.values.sensitivity;
			this.turn(dx * scale, dy * scale);
			this.position.copy(pivot).addScaledVector(this.forward(), -this.distance);
		} else if (this.gesture === "zoom") {
			this.position.addScaledVector(this.forward(), -dy * this.values.speed * .01);
		} else {
			const unit = (2 * this.panDepth * Math.tan((FOV / 2) * RAD)) / (rect.height || 1);
			const up = new THREE.Vector3().crossVectors(this.right(), this.forward());
			this.position.addScaledVector(this.right(), -dx * unit).addScaledVector(up, dy * unit);
		}
		// A click right after a turn aims with the camera as it is now.
		this.write();
	};
	/** Orbiting turns around what is in the middle of the view, unless something was focused before. */
	private choosePivot() {
		if (this.pivotChosen) return;
		const depth = this.host.depthAt(new THREE.Ray(this.position.clone(), this.forward()));
		if (depth !== null && depth >= 0.5 && depth <= 200) this.distance = depth;
		this.pivotChosen = true;
	}
	private turn(x: number, y: number) {
		this.yaw -= x * RAD;
		this.pitch = clamp(this.pitch - y * RAD, -MAX_PITCH, MAX_PITCH);
		this.setView("free");
	}
	private onUp = (event: PointerEvent) => {
		if (this.freeFlight && this.host.direct && event.button === 0) { this.stop(event); return; }
		if (!this.gesture) return;
		this.stop(event);
		if (event.type === "pointercancel" || event.button === this.button) {
			const tap = this.host.direct && this.button === 0 && event.type !== "pointercancel" && performance.now() - this.downAt < 400 && this.maxMovement < 4;
			const context = !this.host.direct && event.type !== "pointercancel" && this.gesture === "fly" && !this.usedFlyKey && performance.now() - this.downAt <= 250 && Math.hypot(event.clientX - this.downX, event.clientY - this.downY) < 4 && this.maxMovement < 4;
			if (tap) { this.yaw = this.downYaw; this.pitch = this.downPitch; this.position.copy(this.downPosition); this.write(); }
			this.cancel(); if (tap) this.host.onTap?.(event.clientX, event.clientY); if (context) this.host.onContext?.(event.clientX, event.clientY);
		}
	};
	/** The game listens to mouse events too: none of them may arrive while the camera has the pointer. */
	private onMouse = (event: MouseEvent) => {
		if ((this.freeFlight && (this.host.direct || event.button !== 0) && event.type !== "mousemove") || this.gesture || (event.type === "contextmenu" && this.host.inViewport(event.target))) { this.stop(event); return; }
		if (event.button === this.button && this.swallow.delete(event.type)) this.stop(event);
	};
	private onWheel = (event: WheelEvent) => {
		if (!this.gesture && !this.host.inViewport(event.target)) return;
		this.stop(event);
		const now = performance.now(), dx = event.deltaX || 0, dy = event.deltaY;
		if (this.values.device === "auto") {
			const wheelDelta = Math.abs((event as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY || 0);
			if (now - this.lastWheel > 500 && wheelDelta && wheelDelta % 120 === 0 && Math.abs(dy) >= 80 && !dx) { this.detectedDevice = "mouse"; this.wheelSamples = []; }
			else if (event.deltaMode === 0 && (dx !== 0 || (Math.abs(dy) < 40 && dy % 100 !== 0 && dy % 120 !== 0))) {
				// No wheel turns in both directions at once, so that counts twice.
				this.wheelSamples = this.wheelSamples.filter((t) => now - t <= 1000); this.wheelSamples.push(now);
				if (dx && dy) this.wheelSamples.push(now);
				if (this.wheelSamples.length >= 4) this.detectedDevice = "touchpad";
			}
		}
		this.lastWheel = now;
		const touchpad = this.values.device === "touchpad" || (this.values.device === "auto" && this.detectedDevice === "touchpad");
		const pixels = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1), notches = clamp(pixels / 100, -3, 3);
		if (!notches && !dx) return;
		if (this.host.anchored?.()) { this.transition = null; this.zoomAnchor(-notches * clamp(this.distance * .16, .25, 60)); this.write(); return; }
		if (this.flying) { this.setSettings({ speed: this.values.speed * Math.pow(1.15, -notches) }); return; }
		if (this.gesture) return;
		this.transition = null;
		if (touchpad) {
			this.wheel.set(0, 0, 0);
			if (event.ctrlKey) {
				const ray = this.ray(event.clientX, event.clientY), depth = this.host.depthAt(ray) ?? this.distance;
				const amount = -pixels * clamp(depth * .0016, .0025, .6);
				this.position.addScaledVector(ray.direction, amount); this.distance = clamp(this.distance - amount * ray.direction.dot(this.forward()), .5, 2000);
			} else if (event.shiftKey) {
				const unit = 2 * this.distance * Math.tan(FOV * RAD / 2) / (this.host.canvas.getBoundingClientRect().height || 1);
				this.position.addScaledVector(this.right(), -dx * unit).addScaledVector(new THREE.Vector3().crossVectors(this.right(), this.forward()), pixels * unit);
			} else {
				this.choosePivot();
				const pivot = this.pivot, scale = 2 * this.values.sensitivity;
				this.turn(dx * scale, pixels * scale);
				this.position.copy(pivot).addScaledVector(this.forward(), -this.distance);
			}
			this.write(); return;
		}
		const ray = this.ray(event.clientX, event.clientY), pending = this.wheel.dot(ray.direction);
		const depth = (this.host.depthAt(ray) ?? this.distance) - pending;
		// The smallest step is never zero, so the wheel also gets through a wall that is right in front.
		this.wheel.addScaledVector(ray.direction, -notches * clamp(depth * 0.16, 0.25, 60));
	};
	private onKeyUp = (event: KeyboardEvent) => { if (this.keys.delete(event.code)) this.stop(event); };
	private onBlur = (event: Event) => { if (event.target === window) this.cancel(); };

	// ---- endless mouse ----
	private requestLock() {
		const { canvas } = this.host;
		if (this.lock !== "none" || !canvas.requestPointerLock) return;
		this.lock = "asked";
		// Without a lock the drag keeps turning with the same movement, only until the edge of the screen.
		try { Promise.resolve(canvas.requestPointerLock() as unknown).catch(() => { if (this.lock === "asked") this.lock = "none"; }); } catch { this.lock = "none"; }
	}
	private onLockChange = (event: Event) => {
		const locked = document.pointerLockElement === this.host.canvas;
		if (locked && !this.flying) { document.exitPointerLock(); this.stop(event); return; }
		if (locked) { this.lock = "on"; this.skipMove = true; this.stop(event); return; }
		// Escape belongs to the browser while the mouse is locked: losing the lock is how it reaches us.
		if (this.lock === "on") { this.lock = "none"; this.cancel(); }
	};
}
