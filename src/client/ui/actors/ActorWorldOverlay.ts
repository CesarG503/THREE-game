import * as THREE from "three";
import { ACTOR_OBJECT_TYPE } from "../../../../server/shared/actorContract";
import { pickFloor, pickStandable } from "../../actors/actorPath";
import { createCameraRaycast } from "../../camera/CameraRaycast";
import { button, el } from "./actorUi";

export interface WorldHandle {
	id: string;
	/** Text inside the marker. */
	text: string;
	title: string;
	kind: "stop" | "pass" | "place" | "use" | "insert";
	at: THREE.Vector3;
	selected?: boolean;
	onPick?(): void;
	/** Follows the floor under the pointer. `done` closes the drag as one undo step. */
	onDrag?(point: THREE.Vector3, done: boolean): void;
	onDelete?(): void;
}
export interface WorldLine { id: string; path: THREE.Vector3[]; ok: boolean; dashed?: boolean }
export interface WorldPick {
	hint: string;
	onFloor?(point: THREE.Vector3): void;
	/** Returns why that object is not the one, or nothing when it is. */
	onObject?(object: THREE.Object3D): string | void;
	/** The floor must have room for a character of this size. */
	standing?: number;
	/** Markers keep working while this is on: drag, insert and select without leaving it. */
	free?: boolean;
	/** Extra controls next to the hint. */
	controls?(): HTMLElement[];
	/** Finished by "Listo", Esc or because something else took over. */
	onEnd?(): void;
}

const LINE_WIDTH = 0.13;
const LIFT = 0.07;
const GESTURE = "actor-route";
const DRAG_PIXELS = 4;
/** Every how many frames it looks for walls in front of the markers. */
const BEHIND_FRAMES = 12;
const MARK_HEIGHT = 34;
/** Who keeps its exact spot when two markers meet. */
const RANK = { stop: 0, pass: 0, place: 1, use: 2, insert: 3 };

function ribbon(path: THREE.Vector3[], dashed: boolean): THREE.BufferGeometry {
	const positions: number[] = [];
	const side = new THREE.Vector3();
	for (let i = 0; i + 1 < path.length; i++) {
		if (dashed && i % 4 > 1) continue;
		const a = path[i]!, b = path[i + 1]!;
		side.set(b.z - a.z, 0, a.x - b.x);
		if (side.lengthSq() < 1e-8) continue;
		side.setLength(LINE_WIDTH / 2);
		const quad = [[a, 1], [b, 1], [b, -1], [a, 1], [b, -1], [a, -1]] as const;
		for (const [point, sign] of quad) positions.push(point.x + side.x * sign, point.y + LIFT, point.z + side.z * sign);
	}
	// Arrow in the middle: which way the actor walks.
	const mid = path[Math.floor(path.length / 2)], before = path[Math.floor(path.length / 2) - 1];
	if (mid && before) {
		const forward = new THREE.Vector3().subVectors(mid, before).setY(0);
		if (forward.lengthSq() > 1e-8) {
			forward.setLength(0.34);
			side.set(forward.z, 0, -forward.x).multiplyScalar(0.62);
			for (const p of [[mid.x + forward.x, mid.z + forward.z], [mid.x + side.x, mid.z + side.z], [mid.x - side.x, mid.z - side.z]]) positions.push(p[0]!, mid.y + LIFT + 0.01, p[1]!);
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	return geometry;
}

/** Markers, lines and clicks on the map while a creator edits an actor or a place. Only exists while editing. */
export class ActorWorldOverlay {
	private root = el("div", { attrs: { id: "viper-actor-overlay" } });
	private hintText = el("span");
	private hintControls = el("div", { class: "va-hint-controls" });
	private hint = el("div", { class: "va-hintbar" }, el("div", { class: "va-hint-top" }, this.hintText, button("Listo", () => this.endPick(), { class: "primary" })), this.hintControls);
	private nodes = new Map<string, { node: HTMLButtonElement; handle: WorldHandle; width: number }>();
	private lines = new Map<string, { mesh: THREE.Mesh; key: string }>();
	private group = new THREE.Group();
	private okMaterial = new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthTest: false });
	private badMaterial = new THREE.MeshBasicMaterial({ color: 0xff4d5a, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false });
	private arrow: THREE.ArrowHelper;
	private pickMode: WorldPick | null = null;
	private dragging: { id: string; x: number; y: number; moved: boolean; last: THREE.Vector3 | null } | null = null;
	private events = new AbortController();
	private frame = 0;
	private projected = new THREE.Vector3();
	private raycaster = new THREE.Raycaster();

	constructor(private game: any) {
		this.group.renderOrder = 900;
		this.group.userData.isEditorVisualAid = true;
		this.group.userData.ignoreRaycast = true;
		this.arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 1, 0xffd166, 0.32, 0.24);
		this.arrow.visible = false;
		for (const part of [this.arrow.line, this.arrow.cone]) { (part.material as THREE.Material).depthTest = false; part.raycast = () => {}; }
		this.group.add(this.arrow);
		game.sceneManager.scene.add(this.group);
		this.hint.hidden = true;
		document.body.append(this.root, this.hint);
		const options = { capture: true, signal: this.events.signal };
		for (const type of ["pointerdown", "mousedown", "click"] as const) window.addEventListener(type, (event) => this.onCanvas(event as MouseEvent), options);
	}
	private get cut() { return this.game.actorStudio?.isOpen ? this.game.actorStudio.section : this.game.actorDirector; }
	get isDragging() { return !!this.dragging; }
	get picking() { return !!this.pickMode; }
	get busyPicking() { return !!this.pickMode && !this.pickMode.free; }
	/** The controls next to the hint say what is on now. */
	refreshControls() { const controls = this.pickMode?.controls?.() ?? []; this.hintControls.hidden = !controls.length; this.hintControls.replaceChildren(...controls); }

	setHandles(handles: WorldHandle[]) {
		const wanted = new Set(handles.map((handle) => handle.id));
		for (const [id, { node }] of this.nodes) if (!wanted.has(id) && this.dragging?.id !== id) { node.remove(); this.nodes.delete(id); }
		for (const handle of handles) {
			let entry = this.nodes.get(handle.id);
			if (!entry) { entry = { node: this.createNode(handle.id), handle, width: 36 }; this.nodes.set(handle.id, entry); this.root.append(entry.node); }
			entry.handle = handle;
			entry.node.className = `va-mark ${handle.kind}${handle.selected ? " sel" : ""}${entry.node.classList.contains("behind") ? " behind" : ""}`;
			entry.node.textContent = handle.text;
			entry.node.title = handle.title;
			entry.node.setAttribute("aria-label", handle.title);
			entry.width = entry.node.offsetWidth || entry.width;
		}
		this.project();
	}
	setLines(lines: WorldLine[]) {
		const wanted = new Set(lines.map((line) => line.id));
		for (const [id, { mesh }] of this.lines) if (!wanted.has(id)) { mesh.geometry.dispose(); this.group.remove(mesh); this.lines.delete(id); }
		for (const line of lines) {
			const key = `${line.dashed}${line.path.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`).join()}`;
			let entry = this.lines.get(line.id);
			if (!entry) {
				const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.okMaterial);
				mesh.frustumCulled = false; mesh.renderOrder = 900; mesh.raycast = () => {};
				this.group.add(mesh);
				entry = { mesh, key: "" };
				this.lines.set(line.id, entry);
			}
			entry.mesh.material = line.ok ? this.okMaterial : this.badMaterial;
			if (entry.key !== key) { entry.key = key; entry.mesh.geometry.dispose(); entry.mesh.geometry = ribbon(line.path, !!line.dashed); }
		}
	}
	/** Which way the actor will face while using a place. */
	setFacing(at: THREE.Vector3 | null, yaw = 0) {
		this.arrow.visible = !!at;
		if (at) { this.arrow.position.copy(at).y += 1; this.arrow.setDirection(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw))); }
	}

	/** The next clicks on the map go to `mode` instead of selecting or building. */
	pick(mode: WorldPick): boolean {
		this.endPick();
		if (!this.game.interaction?.begin(GESTURE, () => this.finishPick())) return false;
		this.pickMode = mode;
		this.hintText.textContent = mode.hint;
		this.hint.classList.remove("warn");
		this.hint.hidden = false;
		this.refreshControls();
		document.body.classList.add("viper-actor-picking");
		return true;
	}
	endPick() { if (this.pickMode) { this.game.interaction?.end(GESTURE); this.finishPick(); } }
	private finishPick() { const mode = this.pickMode; this.pickMode = null; this.hint.hidden = true; document.body.classList.remove("viper-actor-picking"); mode?.onEnd?.(); }

	private rayAt(event: MouseEvent): THREE.Ray {
		const rect = this.game.sceneManager.renderer.domElement.getBoundingClientRect();
		this.raycaster.setFromCamera(new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1), this.game.sceneManager.camera);
		return this.raycaster.ray;
	}
	private onCanvas(event: MouseEvent) {
		if (event.button !== 0 || event.target !== this.game.sceneManager.renderer.domElement) return;
		if (this.game.actorStudio?.isOpen && (event.altKey || this.game.actorStudio.camera?.navigating)) return;
		if (!this.pickMode) { this.selectActorUnder(event); return; }
		event.preventDefault();
		event.stopImmediatePropagation();
		if (event.type !== "pointerdown") return;
		const ray = this.rayAt(event), mode = this.pickMode;
		let reason = "";
		if (mode.onObject) {
			const hit = this.objectUnder();
			if (hit) reason = mode.onObject(hit) || ""; else reason = "Hacé clic sobre un objeto que hayas construido";
		} else {
			const from = this.cut?.floorRay(ray) ?? ray;
			const floor = mode.standing ? pickStandable(this.game.world, from, mode.standing) : pickFloor(this.game.world, from);
			if (floor.point) mode.onFloor?.(floor.point); else reason = floor.reason;
		}
		this.hint.classList.toggle("warn", !!reason);
		if (this.pickMode === mode) this.hintText.textContent = reason || mode.hint;
	}

	/** The map object under the pointer. Guide lines and the reach of a light are drawn, but they are not there to be clicked. */
	objectAt(event: MouseEvent): THREE.Object3D | null { this.rayAt(event); return this.objectUnder(); }
	private objectUnder(): THREE.Object3D | null {
		for (const { object: hit } of this.raycaster.intersectObjects(this.game.sceneManager.scene.children, true)) {
			if (hit.userData.ignoreRaycast || !(hit as THREE.Mesh).isMesh) continue;
			let object: THREE.Object3D | null = hit;
			while (object && !object.userData.isEditableMapObject) object = object.parent;
			if (object && !this.cut?.isCutAway(object)) return object;
		}
		return null;
	}

	/** With a block in hand a click builds. Clicking a character always means the character, so it wins. */
	private selectActorUnder(event: MouseEvent) {
		if (event.type === "click" ? !this.selectedByPointer : event.type !== "pointerdown" && !this.selectedByPointer) return;
		if (event.type === "pointerdown") {
			this.selectedByPointer = false;
			if (event.altKey && this.game.actorStudio?.isOpen) return; // Alt + drag turns the Studio camera
			const { game } = this;
			if (game.gameMode !== "editor" || !game.inventoryManager?.getCurrentItem?.() || game.interaction?.blocksScene || game.interaction?.isGizmoInteracting?.(event)) return;
			this.rayAt(event);
			const hit = this.objectUnder();
			if (hit?.userData.mapObjectType !== ACTOR_OBJECT_TYPE) return;
			this.selectedByPointer = true;
			game.editorSelection?.selectSingle(hit.userData.groupId || hit.userData.uuid, "scene");
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		if (event.type === "click") this.selectedByPointer = false;
	}
	private selectedByPointer = false;

	private createNode(id: string): HTMLButtonElement {
		const node = el("button", { class: "va-mark" });
		const handle = () => this.nodes.get(id)?.handle;
		node.addEventListener("pointerdown", (event) => {
			if (event.button !== 0 || (this.game.actorStudio?.isOpen && (event.altKey || this.game.actorStudio.camera?.navigating))) return;
			event.stopPropagation();
			this.dragging = { id, x: event.clientX, y: event.clientY, moved: false, last: null };
			node.setPointerCapture(event.pointerId);
		});
		node.addEventListener("pointermove", (event) => {
			const drag = this.dragging, current = handle();
			if (drag?.id !== id || !current?.onDrag || this.busyPicking) return;
			if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_PIXELS) return;
			drag.moved = true;
			const ray = this.rayAt(event), floor = pickFloor(this.game.world, this.cut?.floorRay(ray) ?? ray);
			node.classList.toggle("bad", !floor.point);
			if (floor.point) { drag.last = floor.point; current.onDrag(floor.point, false); }
		});
		const finish = () => {
			const drag = this.dragging;
			if (drag?.id !== id) return;
			this.dragging = null;
			node.classList.remove("bad");
			if (drag.last) handle()?.onDrag?.(drag.last, true);
		};
		node.addEventListener("pointerup", finish);
		node.addEventListener("pointercancel", finish);
		let dragged = false;
		node.addEventListener("pointerdown", () => { dragged = false; });
		node.addEventListener("pointermove", () => { if (this.dragging?.id === id && this.dragging.moved) dragged = true; });
		node.addEventListener("click", (event) => { event.stopPropagation(); node.blur(); if (!dragged) handle()?.onPick?.(); });
		node.addEventListener("keydown", (event) => {
			// Escape and Ctrl+Z / Ctrl+Y belong to the editor, also right after clicking a marker.
			if (event.key === "Escape" || event.ctrlKey || event.metaKey) return;
			event.stopPropagation();
			if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); handle()?.onDelete?.(); }
		});
		return node;
	}

	/** Every frame, after the camera moved. */
	project() {
		const camera = this.game.sceneManager.camera, rect = this.game.sceneManager.renderer.domElement.getBoundingClientRect();
		const placed: { x: number; y: number; w: number }[] = [];
		const cast = this.game.actorStudio?.isOpen && !this.game.actorDirector?.active ? createCameraRaycast(this.game) : undefined, look = this.frame++ % BEHIND_FRAMES === 0;
		const order = [...this.nodes.values()].sort((a, b) => RANK[a.handle.kind] - RANK[b.handle.kind]);
		for (const { node, handle, width } of order) {
			this.projected.copy(handle.at).project(camera);
			let visible = this.projected.z < 1 && Math.abs(this.projected.x) < 1.1 && Math.abs(this.projected.y) < 1.1;
			const x = rect.left + ((this.projected.x + 1) / 2) * rect.width;
			let y = rect.top + ((1 - this.projected.y) / 2) * rect.height;
			const covered = () => placed.some((other) => Math.abs(other.x - x) < (other.w + width) / 2 && Math.abs(other.y - y) < MARK_HEIGHT);
			// Labels step aside so every number stays readable; a "+" without room waits until there is some.
			if (visible && this.dragging?.id !== handle.id) {
				if (handle.kind === "insert") visible = !covered();
				else for (let i = 1, at = y; i < 9 && covered(); i++) y = at + MARK_HEIGHT * (i % 2 ? -1 : 1) * Math.ceil(i / 2);
			}
			node.style.display = visible ? "" : "none";
			if (!visible) continue;
			placed.push({ x, y, w: width });
			if (look || !cast) {
				// A little above the floor, or the floor itself would hide it.
				const { position } = camera, to = handle.at.clone().sub(position).setY(handle.at.y + 0.3 - position.y), length = to.length(), hit = cast?.(position, to.divideScalar(length || 1), length);
				node.classList.toggle("behind", typeof hit === "number" && hit < length - 0.3);
			}
			node.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
		}
	}
	clear() { this.endPick(); this.dragging = null; this.setHandles([]); this.setLines([]); this.setFacing(null); }
	dispose() {
		this.clear();
		this.events.abort();
		this.group.removeFromParent();
		this.arrow.dispose();
		this.okMaterial.dispose(); this.badMaterial.dispose();
		this.root.remove(); this.hint.remove();
	}
}
