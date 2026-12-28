import * as THREE from "three";
import { VEHICLE_LIMITS, type Vec3, type VehicleDefinition, type VehicleLook } from "../../../../server/shared/vehicleContract";
import { SceneViewCamera, type SceneViewName, type SceneViewPose } from "../../editor/scene/SceneViewCamera";
import { PrefabService } from "../../editor/prefabs/PrefabService";
import { PrefabSerializer } from "../../editor/prefabs/PrefabSerializer";
import type { PlatformPrefabDto } from "../../editor/prefabs/PrefabTypes";
import { uploadAsset } from "../../platform/api";
import { TestDrive } from "../../vehicles/TestDrive";
import { placeModel, readModelTree, readVehicleFile, suggestRig } from "../../vehicles/VehicleModel";
import { freshVehicle, type VehicleTemplate } from "../../vehicles/vehicleTemplates";
import { PrefabThumbnails } from "../../editor/prefabs/PrefabThumbnails";
import { fitModel, roundVec, withSupports, VehicleDraft, type VehicleDocument, type VehicleSelection } from "./vehicleDraft";
import { documentFrom, download, fileName, readVehiclePackage, VEHICLE_CATEGORY, vehicleGlb, vehiclePayload, vehicleProperties } from "./vehicleFiles";
import { VehicleStage, type GizmoMode, type GizmoMove, type RigAid } from "./VehicleStage";
import { VehicleStudioView } from "./VehicleStudioView";

export type StudioArea = "design" | "rig" | "drive" | "seats" | "cameras";
const AREA_AIDS: Record<StudioArea, RigAid[]> = { design: [], rig: ["chassis", "wheels", "com"], drive: [], seats: ["seats"], cameras: ["cameras"] };
const AREAS: StudioArea[] = ["design", "rig", "drive", "seats", "cameras"];
const MAX_FILE = 25 * 1024 * 1024;
type GlbLook = Extract<VehicleLook, { kind: "glb" }>;

/** Import, shape, rig, drive and save vehicles. It borrows the game's canvas while open; the map behind is not touched until the creator asks. */
export class VehicleStudio {
	draft!: VehicleDraft;
	area: StudioArea = "design";
	selection: VehicleSelection | null = null;
	mode: GizmoMode = "translate";
	snap = true;
	symmetry = true;
	home = false;
	busy = "";
	warnings: string[] = [];
	library: PlatformPrefabDto[] = [];
	private saved = new Map<string, Promise<PlatformPrefabDto["data"] | null>>();
	/** Placed vehicle being edited, if it was opened from the map. */
	targetId: string | null = null;
	/** Camera of the rig being looked through. */
	through: string | null = null;
	private aidChoice = new Map<RigAid, boolean>();
	private stage: VehicleStage | null = null;
	private lens: THREE.PerspectiveCamera | null = null;
	private view3d: SceneViewCamera | null = null;
	private ui: VehicleStudioView | null = null;
	private drive: TestDrive | null = null;
	private driveScene: THREE.Scene | null = null;
	private events: AbortController | null = null;
	private explorerWasVisible = false;
	private down: { x: number; y: number; id: number } | null = null;
	private before: VehicleDefinition | null = null;
	private insets = "";
	private modelDirty = false;
	private guidesDirty = false;
	private uiDirty = false;
	private pose: SceneViewPose | null = null;
	private shape = "";
	private startedAt = 0;

	constructor(private game: any) {}
	get active() { return !!this.stage; }
	get driving() { return !!this.drive; }
	get testDrive() { return this.drive; }
	get definition() { return this.draft.definition; }
	get modelTree() { return this.stage?.tree ?? []; }
	get modelReady() { return !!this.stage?.visual?.model; }
	get loadError(): string | undefined { return this.stage?.visual?.userData.vehicleError; }
	get model() { return this.stage?.visual?.model ?? null; }
	get needsRestart() { return !!this.drive?.needsRestart(this.draft.document); }
	private get canvas(): HTMLCanvasElement { return this.game.sceneManager.renderer.domElement; }

	private sizeNote = "";
	private pictures: PrefabThumbnails | null = null;
	/** Puts a real picture of the template over its drawing as soon as it is ready. */
	picture(element: HTMLElement, template: VehicleTemplate) {
		this.pictures ??= new PrefabThumbnails(() => this.game.sceneManager.renderer, () => false);
		this.pictures.observe(element, `template:${template.id}`, vehiclePayload(template).objects as any); return element;
	}
	/** The list comes without what each vehicle is made of: the first ones are asked for once, when they are shown. */
	savedPicture(element: HTMLElement, prefab: PlatformPrefabDto, at: number) {
		this.pictures ??= new PrefabThumbnails(() => this.game.sceneManager.renderer, () => false);
		const key = `vehicle:${prefab.id}:${prefab.version}`;
		if (at >= 12) return element;
		if (!this.saved.has(key)) this.saved.set(key, prefab.data ? Promise.resolve(prefab.data) : PrefabService.getPrefab(prefab.id, prefab.version).then((full) => full.data ?? full.currentVersion?.data ?? null).catch(() => null));
		void this.saved.get(key)!.then((data) => { if (data && this.home && this.active) this.pictures?.observe(element, key, data.objects); });
		return element;
	}
	toggle() { if (this.active) void this.leave(); else this.open(); }
	/** Opens on the last draft, on a placed vehicle or on the start page. */
	open(target?: THREE.Object3D) {
		if (this.active || this.game.gameMode !== "editor" || !this.game.constructionMenu || this.game.character?.isDead) return;
		if (window.innerWidth <= 900) { this.game.showToast?.("Vehicles Studio necesita una pantalla más ancha", "info"); return; }
		if (this.game.actorStudio?.active) this.game.actorStudio.close();
		this.game.vehicleSystem?.dismount?.(true);
		this.game.observerCamera?.close(); this.game.editorView?.close(); this.game.interaction?.cancelGesture();
		if (this.game.constructionMenu.isVisible) this.game.constructionMenu.toggle();
		if (document.pointerLockElement) document.exitPointerLock();
		this.explorerWasVisible = !!this.game.editorExplorer?.isVisible;
		if (this.explorerWasVisible) this.game.editorExplorer.toggleVisibility();
		this.game.inputManager?.reset(); document.body.classList.add("viper-vehicle-studio");

		const recovered = target ? null : VehicleDraft.recover();
		this.targetId = target?.userData.uuid ?? null; this.home = !target && !recovered; this.area = "design"; this.selection = null; this.through = null; this.startedAt = performance.now();
		this.lens = new THREE.PerspectiveCamera(60, 1, 0.05, 400); this.lens.position.set(3.4, 1.7, -4);
		this.stage = new VehicleStage(this.lens, this.canvas, { move: (move) => this.dragged(move), done: () => { this.before = null; this.draft.endGesture(); this.refresh(); }, loaded: (error) => this.modelLoaded(error) });
		this.view3d = new SceneViewCamera({ camera: this.lens, canvas: this.canvas, inViewport: (node) => node === this.canvas, depthAt: (ray) => this.stage?.depthAt(ray) ?? null, onChange: () => { this.uiDirty = true; } });
		this.ui = new VehicleStudioView(this); this.ui.mount();
		this.view3d.open(this.pose ?? undefined);
		this.load(target ? documentFrom(target.userData as any) : recovered ?? documentFrom({ logicProperties: { ...freshVehicle("buggy").logic, vehicle: freshVehicle("buggy").definition } }), !this.pose);
		this.listen();
		this.game.interaction?.sync();
		void this.refreshLibrary();
	}
	private listen() {
		this.events = new AbortController();
		const options = { capture: true, signal: this.events.signal }, own = (e: Event) => e.target === this.canvas;
		window.addEventListener("pointerdown", (e) => {
			if (!own(e)) return;
			(document.activeElement as HTMLElement | null)?.blur?.();
			if (this.driving) { this.down = { x: e.clientX, y: e.clientY, id: e.pointerId }; this.canvas.setPointerCapture?.(e.pointerId); e.stopImmediatePropagation(); return; }
			if (e.button === 0 && !this.view3d?.owns(e) && !this.stage?.overGizmo) this.down = { x: e.clientX, y: e.clientY, id: e.pointerId };
		}, options);
		window.addEventListener("pointermove", (e) => { if (this.driving && this.down?.id === e.pointerId) { this.drive!.look(e.movementX, e.movementY); e.stopImmediatePropagation(); } }, options);
		window.addEventListener("pointerup", (e) => {
			const down = this.down; this.down = null;
			if (!down || this.driving || down.id !== e.pointerId || this.stage?.dragging || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
			this.pick(e.clientX, e.clientY, e.shiftKey || e.ctrlKey);
		}, options);
		window.addEventListener("pointercancel", () => { this.down = null; }, options);
		// The map behind also listens to the mouse on this canvas.
		for (const type of ["mousedown", "mouseup", "mousemove", "click", "dblclick", "contextmenu"]) window.addEventListener(type, (e) => { if (!own(e)) return; if (type === "dblclick" && !this.driving) this.frameSelection(); if (type === "contextmenu") e.preventDefault(); e.stopImmediatePropagation(); }, options);
		window.addEventListener("wheel", (e) => { if (own(e) && this.driving) e.stopImmediatePropagation(); }, options);
		window.addEventListener("keyup", (e) => { if (this.driving && this.drive!.key(e.code, false)) e.stopImmediatePropagation(); }, options);
		window.addEventListener("blur", () => this.drive?.release(), options);
		window.addEventListener("resize", () => { this.uiDirty = true; }, options);
		window.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); e.stopImmediatePropagation(); } }, options);
		window.addEventListener("drop", (e) => { const file = e.dataTransfer?.files[0]; if (!file) return; e.preventDefault(); e.stopImmediatePropagation(); void this.openFile(file); }, options);
	}
	/** Asks only when leaving would lose the link with the map; the draft itself is always kept. */
	async leave() {
		if (this.driving) { this.stopDrive(); return; }
		if (this.targetId && this.draft.dirty && await this.ui!.ask("¿Aplicar los cambios al vehículo del mapa?", "Si no, quedan guardados como borrador del Studio.", "Aplicar", "Salir sin aplicar")) this.applyToMap(false);
		this.close();
	}
	close() {
		if (!this.active) return;
		this.stopDrive();
		this.events?.abort(); this.events = null; this.pose = this.view3d!.pose; this.view3d!.close(); this.view3d = null;
		this.ui!.dispose(); this.ui = null; this.stage!.dispose(); this.stage = null; this.lens = null; this.shape = "";
		this.game.sceneManager.setViewportInsets(null); this.insets = ""; this.canvas.style.cursor = "";
		document.body.classList.remove("viper-vehicle-studio");
		if (this.explorerWasVisible && !this.game.editorExplorer?.isVisible) this.game.editorExplorer?.toggleVisibility();
		this.game.inputManager?.reset(); this.game.interaction?.sync();
	}
	dispose() { this.close(); }

	// ---- document ----
	load(document: VehicleDocument, frame = true) {
		this.stopDrive(); this.stage!.clearVehicle(); this.shape = "";
		this.draft = new VehicleDraft(document, () => this.refresh()); this.selection = null; this.through = null; this.warnings = []; this.mode = "translate";
		this.refresh(); this.apply(); if (frame) { this.pose = null; this.view3d!.setPose({ position: new THREE.Vector3(3.6, 1.8, -4.2), yaw: Math.PI - 0.72, pitch: -0.3, pivotDistance: 5 }); this.frameAll(); this.view3d!.update(1); }
	}
	start(id: string) { const { definition, logic } = freshVehicle(id); this.targetId = null; this.home = false; this.load({ definition, logic }); this.draft.edit(() => {}); }
	refresh() { this.modelDirty = this.guidesDirty = this.uiDirty = true; }
	private apply() {
		if (!this.stage) return;
		if (this.modelDirty) {
			this.modelDirty = false;
			const valid = this.selection && this.exists(this.selection); if (!valid) this.selection = null;
			const { size, look, wheels } = this.definition, shape = JSON.stringify([size, look, wheels]);
			if (shape !== this.shape) { this.shape = shape; this.stage.show(this.definition); }
			this.drive?.tune(this.draft.document);
		}
		if (this.guidesDirty && !this.driving) { this.guidesDirty = false; this.stage.guides(this.definition, this.aids, this.selection); this.placeGizmo(); }
	}
	private exists({ kind, ids }: VehicleSelection) {
		const d = this.definition, has = (list: { id: string }[]) => ids.some((id) => list.some((item) => item.id === id));
		return kind === "part" ? has(this.draft.parts) : kind === "wheel" ? has(d.wheels) : kind === "seat" ? has(d.seats) : kind === "camera" ? has(d.cameras) : kind === "node" ? d.look.kind === "glb" : true;
	}

	// ---- view state ----
	setArea(area: StudioArea) {
		this.home = false; this.area = area; if (area !== "cameras") this.lookThrough(null);
		const fits: Record<StudioArea, string[]> = { design: ["part", "node"], rig: ["wheel", "chassis", "com"], drive: ["wheel", "com"], seats: ["seat"], cameras: ["camera"] };
		if (this.selection && !fits[area].includes(this.selection.kind)) this.selection = null;
		if (this.selection?.kind !== "part") this.mode = "translate";
		this.guidesDirty = this.uiDirty = true;
	}
	get aids(): Set<RigAid> { return new Set((["chassis", "wheels", "seats", "cameras", "com"] as RigAid[]).filter((aid) => this.aidShown(aid) && (aid !== "com" && aid !== "chassis" || this.definition.controller === "wheeled"))); }
	aidShown(aid: RigAid) { return this.aidChoice.get(aid) ?? AREA_AIDS[this.area].includes(aid); }
	toggleAid(aid: RigAid) { this.aidChoice.set(aid, !this.aidShown(aid)); this.guidesDirty = this.uiDirty = true; }
	select(kind: VehicleSelection["kind"] | null, id = "", add = false) {
		if (!kind) this.selection = null;
		else if (add && this.selection?.kind === kind && (kind === "part" || kind === "node")) { const ids = this.selection.ids.includes(id) ? this.selection.ids.filter((x) => x !== id) : [...this.selection.ids, id]; this.selection = ids.length ? { kind, ids } : null; }
		else this.selection = { kind, ids: [id] };
		if (kind !== "part") this.mode = kind === "chassis" ? this.mode === "rotate" ? "translate" : this.mode : kind === "camera" && this.mode !== "scale" ? this.mode : "translate";
		this.guidesDirty = this.uiDirty = true;
	}
	setMode(mode: GizmoMode) { if (this.modes.includes(mode)) { this.mode = mode; this.guidesDirty = this.uiDirty = true; } }
	get modes(): GizmoMode[] { const kind = this.selection?.kind; return kind === "part" ? ["translate", "rotate", "scale"] : kind === "chassis" ? ["translate", "scale"] : kind === "camera" ? ["translate", "rotate"] : ["translate"]; }
	setSnap(on: boolean) { this.snap = on; this.guidesDirty = this.uiDirty = true; }
	setSymmetry(on: boolean) { this.symmetry = on; this.uiDirty = true; }
	showHome(on: boolean) { this.home = on; this.uiDirty = true; if (on) void this.refreshLibrary(); }
	lookFrom(view: SceneViewName) { this.lookThrough(null); this.view3d?.lookFrom(view); }
	lookThrough(id: string | null) {
		if (this.through === id) return;
		if (!this.through && id) this.pose = this.view3d!.pose;
		this.through = id; this.uiDirty = true;
		if (!id && this.lens) { this.lens.fov = 60; if (this.pose) this.view3d!.setPose(this.pose); this.pose = null; }
	}
	frameAll() { const [x, y, z] = this.definition.size; this.lookThrough(null); this.view3d?.focus(new THREE.Box3(new THREE.Vector3(-x / 2, -y / 2, -z / 2), new THREE.Vector3(x / 2, y / 2, z / 2)), { margin: 1.35 }); }
	/** Growing the vehicle keeps it whole in view, and drops the note about its size. */
	resize(length: number) { this.draft.resize(length); if (this.sizeNote) { this.warnings = this.warnings.filter((w) => w !== this.sizeNote); this.sizeNote = ""; } this.frameAll(); }
	frameSelection() {
		const at = this.selectionPlace(); if (!at || !this.selection) { this.frameAll(); return; }
		const size = this.selection.kind === "part" && this.selection.ids.length === 1 ? Math.max(...this.draft.parts.find((p) => p.id === this.selection!.ids[0])!.size) : 0.9;
		this.view3d?.focus(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...at.position), new THREE.Vector3().setScalar(Math.max(0.4, size))), { margin: 2 });
	}
	private pick(clientX: number, clientY: number, add: boolean) {
		if (this.home || this.through) return;
		const rect = this.canvas.getBoundingClientRect(), hit = this.stage!.pick((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2, this.lens!, this.definition.look.kind);
		if (!hit) { if (!add) this.select(null); return; }
		let id = hit.ids[0];
		if (hit.kind === "wheel") { id = this.definition.wheels.find((w) => w.id === id)?.id ?? this.definition.wheels[Number(id)]?.id; if (this.area !== "drive") this.area = "rig"; }
		else if ((hit.kind === "part" || hit.kind === "node") && this.area !== "design") { if (this.area === "cameras" || this.area === "seats") return; this.area = "design"; }
		this.select(hit.kind, id, add);
	}

	// ---- handles ----
	private selectionPlace(): { position: Vec3; rotation?: Vec3; quaternion?: THREE.Quaternion } | null {
		const s = this.selection, d = this.definition; if (!s) return null;
		if (s.kind === "part") { const parts = this.draft.parts.filter((p) => s.ids.includes(p.id)); if (parts.length === 1) return parts[0]; return parts.length ? { position: roundVec([0, 1, 2].map((i) => parts.reduce((sum, p) => sum + p.position[i], 0) / parts.length)) } : null; }
		if (s.kind === "wheel") return d.wheels.find((w) => w.id === s.ids[0]) ? { position: d.wheels.find((w) => w.id === s.ids[0])!.position } : null;
		if (s.kind === "seat") { const seat = d.seats.find((x) => x.id === s.ids[0]); return seat ? { position: seat.position } : null; }
		if (s.kind === "chassis") return { position: d.chassis.center };
		if (s.kind === "com") return { position: d.handling.centerOfMass };
		if (s.kind === "camera") { const c = d.cameras.find((x) => x.id === s.ids[0]); return c?.kind === "mount" ? { position: c.position, quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(c.pitch * Math.PI / 180, c.yaw * Math.PI / 180, 0, "YXZ")) } : null; }
		return null;
	}
	private placeGizmo() { this.stage!.attach(this.through || this.home ? null : this.selectionPlace(), this.mode, this.selection?.kind === "part" && this.selection.ids.length === 1 ? "local" : "world", this.snap); }
	private dragged(move: GizmoMove) {
		const s = this.selection; if (!s) return;
		const before = this.before ??= this.definition, key = `drag:${s.kind}`;
		if (s.kind === "part") {
			const single = s.ids.length === 1, factor = Math.max(0.02, single ? 1 : Math.cbrt(Math.abs(move.scale[0] * move.scale[1] * move.scale[2]))), old = new Map(before.look.kind === "parts" ? before.look.parts.map((p) => [p.id, p]) : []);
			this.draft.editParts(s.ids, (part) => {
				const from = old.get(part.id); if (!from) return;
				if (this.mode === "scale") { part.size = roundVec(from.size.map((n, i) => Math.max(0.01, n * Math.abs(single ? move.scale[i] : factor)))); if (!single) part.position = roundVec(new THREE.Vector3(...from.position).sub(move.start).multiplyScalar(factor).add(move.start).toArray()); return; }
				part.position = roundVec(new THREE.Vector3(...from.position).applyMatrix4(move.delta).toArray());
				if (this.mode === "rotate") { const e = new THREE.Euler().setFromQuaternion(move.turned.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...(from.rotation.map(THREE.MathUtils.degToRad) as Vec3))))); part.rotation = roundVec([e.x, e.y, e.z].map(THREE.MathUtils.radToDeg), 2); }
			}, key);
			return;
		}
		if (s.kind === "wheel") { this.draft.editWheel(s.ids[0], (w) => { w.position = roundVec(move.position); }, this.symmetry, key); return; }
		this.draft.edit(({ definition: d }) => {
			if (s.kind === "seat") { const seat = d.seats.find((x) => x.id === s.ids[0]); if (seat) seat.position = roundVec(move.position); }
			else if (s.kind === "com") d.handling.centerOfMass = roundVec(move.position);
			else if (s.kind === "chassis") { if (this.mode === "scale") d.chassis.size = roundVec(before.chassis.size.map((n, i) => Math.max(0.1, n * Math.abs(move.scale[i])))); else d.chassis.center = roundVec(move.position); }
			else if (s.kind === "camera") { const c = d.cameras.find((x) => x.id === s.ids[0]); if (!c) return; if (this.mode === "rotate") { const e = new THREE.Euler().setFromQuaternion(move.quaternion, "YXZ"); c.pitch = Math.round(THREE.MathUtils.radToDeg(e.x)); c.yaw = Math.round(THREE.MathUtils.radToDeg(e.y)); } else c.position = roundVec(move.position); }
		}, key);
	}
	/** From the panels: numbers, copies and deletes. */
	duplicate() { if (this.selection?.kind !== "part") return; const ids = this.draft.duplicateParts(this.selection.ids); if (ids.length) this.selection = { kind: "part", ids }; else this.ui?.toast(`Un vehículo admite hasta ${VEHICLE_LIMITS.parts} piezas.`); this.refresh(); }
	remove() {
		const s = this.selection; if (!s) return;
		if (s.kind === "part") this.draft.removeParts(s.ids);
		else if (s.kind === "node") this.hideNodes(s.ids, true);
		else if (s.kind === "wheel") { if (this.definition.controller === "wheeled" && this.definition.wheels.length <= 3) { this.ui?.toast("Un vehículo de este tipo necesita al menos tres ruedas."); return; } this.draft.edit((d) => { d.definition.wheels = d.definition.wheels.filter((w) => w.id !== s.ids[0]); }); }
		else if (s.kind === "seat") { if (s.ids[0] === "driver") { this.ui?.toast("El asiento del conductor no se puede quitar."); return; } this.draft.edit((d) => { d.definition.seats = d.definition.seats.filter((x) => x.id !== s.ids[0]); }); }
		else if (s.kind === "camera") this.draft.edit((d) => { d.definition.cameras = d.definition.cameras.filter((x) => x.id !== s.ids[0]); });
		else return;
		if (s.kind !== "node") this.selection = null; this.refresh();
	}
	hideNodes(ids: string[], hide: boolean) { this.draft.edit((d) => { const look = d.definition.look as GlbLook; look.hidden = hide ? [...new Set([...look.hidden, ...ids])] : look.hidden.filter((ref) => !ids.includes(ref)); }); }
	/** The chosen piece of the file becomes a wheel that turns. */
	nodeAsWheel(ref: string) {
		const node = this.modelTree.find((n) => n.ref === ref); if (!node) return;
		const size = node.box.max.map((v, i) => v - node.box.min[i]), at = roundVec(node.box.max.map((v, i) => (v + node.box.min[i]) / 2)), id = `rueda-${Date.now().toString(36)}`;
		if (Math.max(size[1], size[2]) > Math.min(size[1], size[2]) * 1.6) this.ui?.toast("Esa pieza no es redonda: puede que incluya más que la rueda.");
		this.draft.edit((d) => { d.definition.wheels = d.definition.wheels.filter((w) => w.node !== ref).slice(0, VEHICLE_LIMITS.wheels - 1); const front = at[2] < 0; d.definition.wheels.push({ id, node: ref, position: at, radius: Math.max(size[1], size[2]) / 2, width: Math.max(0.03, size[0]), steer: front, drive: !front, handbrake: !front, style: "none", color: "#c9d1d9" }); });
		this.setArea("rig"); this.select("wheel", id);
	}

	// ---- files ----
	async openFile(file: File) {
		try {
			if (/\.(json|viper)$/i.test(file.name)) { this.home = false; this.targetId = null; this.load(readVehiclePackage(await file.text())); return; }
			if (!/\.glb$/i.test(file.name)) { this.ui?.toast("Elegí un modelo .glb o un vehículo .viper.json."); return; }
			if (file.size > MAX_FILE) { this.ui?.toast(`El modelo pesa ${(file.size / 1048576).toFixed(0)} MB. El límite es 25 MB.`); return; }
			await this.importModel(file.name.replace(/\.glb$/i, ""), await file.arrayBuffer(), async () => ({ assetId: (await uploadAsset(file, { kind: "MODEL", name: file.name } as any) as any).id as string }));
		} catch (error: any) { this.setBusy(""); this.ui?.toast(error?.message || "No se pudo abrir el archivo."); }
	}
	/** One of the game's own models, without uploading anything. */
	async openGameModel(path: string, name: string) {
		try { await this.importModel(name, await fetch(path).then((r) => { if (!r.ok) throw new Error("No se pudo leer el modelo."); return r.arrayBuffer(); }), async () => ({ path })); } catch (error: any) { this.setBusy(""); this.ui?.toast(error?.message || "No se pudo abrir el modelo."); }
	}
	private async importModel(name: string, data: ArrayBuffer, store: () => Promise<{ assetId: string } | { path: string }>) {
		this.setBusy("Leyendo el modelo…");
		const timeout = new Promise<never>((_, no) => setTimeout(() => no(new Error("El modelo tarda demasiado en abrirse. Probá con uno más simple.")), 30000));
		const source = await Promise.race([readVehicleFile(data).catch(() => { throw new Error("El archivo está dañado, usa una compresión que el juego no lee o pide otros archivos."); }), timeout]);
		source.updateMatrixWorld(true);
		const box = new THREE.Box3().setFromObject(source);
		if (box.isEmpty() || ![...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite)) throw new Error("El modelo no tiene nada que dibujar.");
		const fit = fitModel(box.getSize(new THREE.Vector3()), box.getCenter(new THREE.Vector3()));
		const look: GlbLook = { kind: "glb", path: "", rotation: fit.rotation, scale: fit.scale, offset: fit.offset, hidden: [], tints: {} }, { wheels, warnings } = suggestRig(readModelTree(placeModel(source, look)), fit.size);
		this.setBusy("Guardando el modelo…");
		const place = await store();
		if (!this.active) return;
		const wheeled = wheels.length !== 2 && fit.size[0] > fit.size[2] * 0.36, base = freshVehicle(wheeled ? "buggy" : "cafe"), [, y] = fit.size;
		if (wheeled && wheels.length < 3) wheels.length = 0;
		this.home = false; this.targetId = null;
		this.load({ logic: base.logic, definition: { ...base.definition, name: name.slice(0, 60), size: fit.size, look: { ...look, path: undefined, ...place } as GlbLook, wheels: wheels.map((w) => ({ ...w, style: "none" })), profile: "arcade",
			chassis: { center: [0, y * 0.1, 0], size: [fit.size[0] * 0.8, y * 0.65, fit.size[2] * 0.92] }, handling: { ...base.definition.handling, centerOfMass: [0, -y * 0.25, 0] }, cameras: wheeled ? [{ id: "seguimiento", name: "Seguimiento", kind: "chase", position: [0, 1.1, Math.max(4, fit.size[2] * 1.9)], pitch: -9, yaw: 0, fov: 68 }] : [],
			seats: [{ id: "driver", position: [0, y * (wheeled ? -0.1 : 0.22), wheeled ? 0 : 0.1], pose: wheeled ? "sit" : "ride" }] } });
		this.draft.setProfile("arcade");
		if (wheeled && !wheels.length) for (const w of this.definition.wheels) this.draft.editWheel(w.id, (x) => { x.style = "road"; }, false);
		this.sizeNote = fit.note ?? ""; this.warnings = [...(fit.note ? [fit.note] : []), ...warnings]; this.setBusy(""); this.setArea("rig");
	}
	redetectWheels() {
		const { wheels, warnings } = suggestRig(this.modelTree, this.definition.size); this.warnings = warnings;
		if (wheels.length) this.draft.edit((d) => { const found = wheels.map((w) => ({ ...w, style: "none" as const })); d.definition.wheels = d.definition.controller === "wheeled" && found.length < 3 ? withSupports(found, d.definition.size) : found; }); else this.ui?.toast("No encontré ruedas separadas en el modelo.");
		this.uiDirty = true;
	}
	private modelLoaded(error?: string) { if (error) this.ui?.toast(error); this.guidesDirty = this.uiDirty = true; }
	private setBusy(text: string) { this.busy = text; this.uiDirty = true; }

	// ---- save and share ----
	async refreshLibrary() { try { this.library = (await PrefabService.listPrefabs("mine", VEHICLE_CATEGORY)).slice(0, 40); } catch { this.library = []; } this.uiDirty = true; }
	async openPrefab(prefab: PlatformPrefabDto) {
		this.setBusy("Abriendo…");
		try { const full = prefab.data ? prefab : await PrefabService.getPrefab(prefab.id, prefab.version), data = full.data ?? full.currentVersion?.data, object = data?.objects.find((o) => o.type === "motorbike"); if (!object) throw new Error("Ese prefab no tiene un vehículo."); this.home = false; this.targetId = null; this.load(documentFrom(object, prefab.id)); }
		catch (error: any) { this.ui?.toast(error?.message || "No se pudo abrir."); } finally { this.setBusy(""); }
	}
	async save(asNew = false): Promise<PlatformPrefabDto | null> {
		if (this.busy) return null;
		this.setBusy("Guardando…");
		const saving = this.draft.document;
		try {
			const data = vehiclePayload(saving), id = asNew ? undefined : saving.prefabId, name = saving.definition.name;
			const saved = id ? await PrefabService.updatePrefab(id, { name, data, category: VEHICLE_CATEGORY, notes: "Editado en Vehicles Studio" }) : await PrefabService.createPrefab(name, data, { category: VEHICLE_CATEGORY });
			if (this.draft.document === saving) this.draft.markSaved(saved.id); else this.draft.document = { ...this.draft.document, prefabId: saved.id };
			this.ui?.toast(saved.storageStatus === "server" ? "Guardado en tu biblioteca" : "Guardado solo en este navegador: no hay conexión con tu cuenta.");
			void this.game.editorExplorer?.loadLibraryPrefabs?.(); void this.refreshLibrary();
			return saved;
		} catch (error: any) { this.ui?.toast(error?.message || "No se pudo guardar. Tu borrador sigue acá."); return null; } finally { this.setBusy(""); }
	}
	/** Leaves the studio with the vehicle in hand. */
	async placeOnMap() {
		const saved = this.draft.dirty || !this.draft.document.prefabId ? await this.save() : await PrefabService.getPrefab(this.draft.document.prefabId).catch(() => null);
		if (!saved || !this.active) return;
		const data = vehiclePayload(this.draft.document);
		this.explorerWasVisible = true; this.close();
		await this.game.editorExplorer?.placePrefab({ ...saved, data });
	}
	applyToMap(close = true) {
		const object = this.game.sceneManager.scene.children.find((o: any) => o.userData.uuid === this.targetId);
		if (!object) { this.targetId = null; this.ui?.toast("Ese vehículo ya no está en el mapa."); this.uiDirty = true; return; }
		const { userData: u } = object, [x, y, z] = this.definition.size, low = (o: { definition: VehicleDefinition }) => o.definition.controller === "wheeled" ? Math.min(...o.definition.wheels.map((w) => w.position[1] - w.radius)) : -o.definition.size[1] / 2;
		// It keeps standing where it stood, however tall it is now.
		const lift = new THREE.Vector3(0, low(documentFrom(u)) - low(this.draft.document), 0).applyQuaternion(object.quaternion), pos = object.position.clone().add(lift);
		// In this order: a change of selection makes the recorder forget what it was told to expect.
		this.game.editorSelection?.clear?.("scene"); this.game.objectEdits?.expect?.([object]);
		this.game._loadSingleMapObject({ type: "motorbike", uuid: u.uuid, color: u.color ?? 0xffffff, originalScale: { x, y, z }, pos: { x: pos.x, y: pos.y, z: pos.z }, rot: { x: object.rotation.x, y: object.rotation.y, z: object.rotation.z }, texturePath: u.texturePath, logicProperties: vehicleProperties(this.draft.document), customName: u.customName, parentId: u.parentId, order: u.order, authorId: u.authorId, invisible: u.invisible, opacity: u.opacity });
		const made = this.game.sceneManager.scene.children.find((o: any) => o.userData.uuid === this.targetId);
		if (made) this.game.broadcastObjectUpdate(made);
		this.draft.markSaved(); if (close) this.close(); else this.uiDirty = true;
	}
	exportPackage() { const { name } = this.definition; download(PrefabSerializer.exportToPackageJson(vehiclePayload(this.draft.document), "VIPER Vehicles Studio"), `${fileName(name)}.viper.json`, "application/json"); if (this.definition.look.kind === "glb" && this.definition.look.assetId) this.ui?.toast("El paquete apunta al modelo de tu cuenta: quien lo abra necesita permiso para verlo."); }
	async exportModel() { try { this.setBusy("Exportando…"); download(await vehicleGlb(this.stage!.visual!, this.definition.name), `${fileName(this.definition.name)}.glb`, "model/gltf-binary"); } catch { this.ui?.toast("No se pudo exportar el modelo."); } finally { this.setBusy(""); } }

	// ---- test drive ----
	startDrive(spot?: string) {
		if (this.home || this.busy) return;
		if (this.drive) { this.drive.start(this.draft.document, spot); this.uiDirty = true; return; }
		this.lookThrough(null); this.pose = this.view3d!.pose; this.view3d!.close(); this.stage!.attach(null, "translate", "world", false);
		const scene = this.driveScene = new THREE.Scene(); scene.background = new THREE.Color("#a9cfe8"); scene.fog = new THREE.Fog("#a9cfe8", 90, 260);
		const sun = new THREE.DirectionalLight("#fff1d6", 2.5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 70 }); sun.shadow.normalBias = 0.04; sun.name = "sol";
		scene.add(new THREE.HemisphereLight("#e6f3ff", "#6d7a55", 1.7), sun, sun.target);
		this.lens!.up.set(0, 1, 0); this.lens!.near = 0.08; this.lens!.far = 500;
		this.drive = new TestDrive(scene, this.lens!, this.game.sceneManager.renderer, this.game.character);
		this.drive.start(this.draft.document, spot); if (this.area !== "cameras") this.area = "drive"; this.uiDirty = true;
	}
	stopDrive() {
		if (!this.drive) return;
		this.drive.dispose(); this.drive = null;
		this.driveScene!.traverse((o: any) => { if (o.isLight) { o.shadow?.map?.dispose(); o.dispose?.(); } }); this.driveScene = null; this.down = null;
		if (this.lens) { this.lens.fov = 60; this.lens.near = 0.05; this.lens.far = 400; this.lens.updateProjectionMatrix(); }
		this.view3d?.open(this.pose ?? undefined); this.pose = null; this.refresh();
	}

	// ---- frame and keys ----
	/** Takes the frame over while open. The game's own loop skips its world, never its network. */
	frame(rawDt: number): boolean {
		if (!this.stage || !this.lens) return false;
		const dt = Math.min(0.25, rawDt), { renderer } = this.game.sceneManager;
		this.game.sceneManager.updateAdaptiveRenderScale?.(rawDt);
		this.apply();
		if (this.uiDirty) { this.uiDirty = false; this.ui!.render(); const insets = this.ui!.insets(), key = JSON.stringify(insets); if (key !== this.insets) { this.insets = key; this.game.sceneManager.setViewportInsets(insets); } }
		const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
		if (Math.abs(this.lens.aspect - aspect) > 0.001) { this.lens.aspect = aspect; this.lens.updateProjectionMatrix(); }
		if (this.drive) {
			this.drive.update(dt);
			const at = this.drive.object?.position, sun = this.driveScene!.getObjectByName("sol") as THREE.DirectionalLight;
			if (at) { sun.target.position.copy(at); sun.position.copy(at).add(SUN); }
			const message = this.drive.message; if (message) this.ui!.toast(message);
			this.ui!.showDrive(this.drive.readout);
		} else if (this.through) this.lookFromRig();
		else { this.view3d!.update(dt); const { yaw, pitch } = this.view3d!.orientation; this.ui!.showOrientation(yaw, pitch, this.view3d!.view); }
		renderer.setRenderTarget(null); renderer.render(this.driveScene ?? this.stage.scene, this.lens);
		return true;
	}
	private lookFromRig() {
		const c = this.definition.cameras.find((x) => x.id === this.through), lens = this.lens!;
		if (!c) { this.lookThrough(null); return; }
		if (c.kind === "mount") { lens.position.set(...c.position); lens.rotation.set(c.pitch * Math.PI / 180, c.yaw * Math.PI / 180, 0, "YXZ"); }
		else { const away = Math.abs(c.position[2]), pitch = -c.pitch * Math.PI / 180, target = new THREE.Vector3(c.position[0], c.position[1], 0); lens.position.set(target.x, target.y + Math.sin(pitch) * away, Math.cos(pitch) * away); lens.lookAt(target); }
		if (lens.fov !== c.fov) { lens.fov = c.fov; lens.updateProjectionMatrix(); }
	}
	handleKey(event: KeyboardEvent): boolean {
		if (!this.active) return false;
		const { code } = event, command = event.ctrlKey || event.metaKey;
		if (this.ui!.handleKey(event)) return true;
		if (command && code === "KeyZ") { if (event.shiftKey) this.draft.redo(); else this.draft.undo(); return true; }
		if (command && code === "KeyY") { this.draft.redo(); return true; }
		if (command && code === "KeyS") { if (!event.repeat) void this.save(); return true; }
		if (this.driving) {
			if (code === "Escape") { this.stopDrive(); return true; }
			if (!event.repeat) { if (code === "KeyR") { this.drive!.start(this.draft.document); this.uiDirty = true; return true; } if (code === "KeyC" || code === "Tab") { this.drive!.nextCamera(); return true; } if (code === "KeyG") { this.drive!.switchSeat(); return true; } }
			if (!command) this.drive!.key(code, true);
			return !command;
		}
		if (this.home) { if (code === "Escape") { this.showHome(false); return true; } return !command && code !== "Tab" && code !== "Enter" && code !== "Space"; }
		if (this.view3d!.flying && this.view3d!.handleKey(event)) return true;
		if (code === "Escape") { if (this.through) this.lookThrough(null); else if (this.selection) this.select(null); else void this.leave(); return true; }
		if (command && code === "KeyD") { this.duplicate(); return true; }
		if (!command && !event.repeat) {
			if (code === "KeyW") { this.setMode("translate"); return true; } if (code === "KeyE") { this.setMode("rotate"); return true; } if (code === "KeyR") { this.setMode("scale"); return true; }
			if (code === "KeyF") { this.frameSelection(); return true; } if (code === "KeyP") { this.startDrive(); return true; }
			if (code === "Delete" || code === "Backspace") { this.remove(); return true; }
			const n = Number(code.replace("Digit", "")); if (n >= 1 && n <= AREAS.length) { this.setArea(AREAS[n - 1]); return true; }
		}
		// A focused button keeps its own Enter, Space and Tab.
		if (["Tab", "Enter"].includes(code) || (code === "Space" && (document.activeElement as HTMLElement | null)?.tagName === "BUTTON")) return false;
		if (this.view3d!.handleKey(event)) return true;
		return !command;
	}
	get minutesOpen() { return (performance.now() - this.startedAt) / 60000; }
	portrait() { const { renderer } = this.game.sceneManager; return this.stage!.portrait(() => { renderer.render(this.stage!.scene, this.lens!); return this.canvas.toDataURL("image/jpeg", 0.8); }); }
}
const SUN = new THREE.Vector3(-14, 26, -12);
