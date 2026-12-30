import { hudDesignerKey } from "./vehicleHudDesigner";
import { clipTravel } from "../../vehicles/clipTravel";
import { profileFor } from "../../vehicles/profileFor";
import { settleRoom } from "../../vehicles/vehicleRoom";
import { settleCameras } from "../../vehicles/importCameras";
import { guessFacing, type Facing } from "../../vehicles/modelFront";
import * as THREE from "three";
import { familyProfiles, onSprings, VEHICLE_FAMILIES, VEHICLE_LIMITS, vehicleBlockers, type Vec3, type VehicleController, type VehicleDefinition, type VehicleLook, type MotionPose, type VehicleMotion, type VehiclePart, type VehicleSeatId, type VehicleSignal } from "../../../../server/shared/vehicleContract";
import { SceneViewCamera, type SceneViewName, type SceneViewPose } from "../../editor/scene/SceneViewCamera";
import { PrefabService } from "../../editor/prefabs/PrefabService";
import { PrefabSerializer } from "../../editor/prefabs/PrefabSerializer";
import type { PlatformPrefabDto } from "../../editor/prefabs/PrefabTypes";
import { apiFetch, deleteDrivingProfile, getAssetFileBlob, listDrivingProfiles, renameDrivingProfile, saveDrivingProfile, uploadAsset, type OwnDriving } from "../../platform/api";
import type { VehicleGearbox } from "../../../../server/shared/vehicleGearbox";
import { VehicleAudio } from "../../vehicles/VehicleAudio";
import { DRIVING_LIMITS, readDriving, sameDriving, takeDriving, type DrivingProfile } from "../../../../server/shared/vehicleDriving";
import { getStoredAuth } from "../../platform/auth";
import { TestDrive } from "../../vehicles/TestDrive";
import { analyzeModel, inBasket, UNKNOWN_FRONT, rebody, reportSeatClearance, rigFrom, rigTransferOptions, transferRig, type ModelAnalysis, type RigNote, type RigReport, type RigSource } from "../../vehicles/vehicleRigs";
import { applyHandle, toolsFor, type HandleSpec, type RigTool } from "./VehicleHandles";
import { findNode, placeModel, readModelTree, readVehicleFile, suggestRig, rememberModel, loadVehicleFile, wheelsInBody, freeModel } from "../../vehicles/VehicleModel";
import { baseRefs, inspectImport, prepareWheelImport, readImportModel, separatedWheelRefs, settleSeats, unsupportedMaterialsNotice, type ImportVariant } from "../../vehicles/modelPieces";
import { vehicleFloor } from "../../vehicles/vehicleDefinition";
import { withLife, type RideSignals } from "../../vehicles/riderLife";
import { freshVehicle, VEHICLE_TEMPLATES, type VehicleTemplate } from "../../vehicles/vehicleTemplates";
import { PrefabThumbnails } from "../../editor/prefabs/PrefabThumbnails";
import { across, fitModel, isSupport, roundVec, withSupports, VehicleDraft, type RigPlan, type VehicleDocument, type VehicleSelection } from "./vehicleDraft";
import { documentFrom, download, fileName, followPieces, packedModel, placeOnRig, readGlbRig, readVehiclePackage, rigOnFile, VEHICLE_CATEGORY, vehicleGlb, vehiclePayload, vehicleProperties, withModel } from "./vehicleFiles";
import { REST, VehicleStage, type GizmoMode, type GizmoMove, type RigAid } from "./VehicleStage";
import { modelNotes, vehicleIssues, type VehicleIssue } from "./vehicleChecks";
import { familyName } from "./vehicleHome";
import { USE_NAMES } from "../../vehicles/vehicleComfort";
import { addMotion, addPose, articulate, clippingText, dropChain, dropJoint, dropPose, fitSeat, followInLine, jointName, jointTurn, motionsFromClips, moveSeat, rideShow, setJoint, STATE_NAMES, statesOf } from "./vehicleExpression";
import { clearRole, lightAcross, partPiece, setRole, type Piece, type PieceRole } from "./pieceRoles";
import { VehicleStudioView } from "./VehicleStudioView";
import { movePoint, placePoint, poseHere, reach, startMotion, tipOf, togglePiece, type MotionStart, type ReachBone } from "./rigPoints";
import { chosenGroup, touched } from "../../../../server/shared/vehicleGroups";
import { longBody, longBodyMost, repeatAround, type LongBody } from "../../vehicles/vehicleRepeat";
import { isCabin, lightAhead, lightCabin, type CabinMood } from "../../vehicles/vehicleLighting";

export type StudioArea = "design" | "rig" | "drive" | "seats" | "cameras";
const AREA_AIDS: Record<StudioArea, RigAid[]> = { design: [], rig: ["chassis", "wheels", "com", "rotors", "water", "doors", "lights"], drive: [], seats: ["seats"], cameras: ["cameras"] };
const AREAS: StudioArea[] = ["design", "rig", "drive", "seats", "cameras"];
/** While one thing is being worked on, only its own guides stay. */
const AID_OF: Partial<Record<VehicleSelection["kind"], RigAid>> = { chassis: "chassis", wheel: "wheels", com: "com", rotor: "rotors", door: "doors", propeller: "water", light: "lights", link: "links", joint: "joints", motion: "joints" };
/** Answer of the import dialog: a new body for what is open. */
export const BODY = "body";
const MAX_FILE = 25 * 1024 * 1024;
const hash = (text: string) => { let h = 5381; for (let i = 0; i < text.length; i++) h = (h * 33 ^ text.charCodeAt(i)) >>> 0; return h.toString(36); };
type GlbLook = Extract<VehicleLook, { kind: "glb" }>;

/** Import, shape, rig, drive and save vehicles. It borrows the game's canvas while open; the map behind is not touched until the creator asks. */
const OUTSIDE: SceneViewPose = { position: new THREE.Vector3(3.6, 1.8, -4.2), yaw: Math.PI - 0.72, pitch: -0.3, pivotDistance: 5 };

export class VehicleStudio {
	draft!: VehicleDraft;
	area: StudioArea = "design";
	selection: VehicleSelection | null = null;
	/** What is being done with the chosen thing. */
	private toolId: RigTool["id"] = "place";
	snap = true;
	symmetry = true;
	home = false;
	busy = "";
	/** Notes about the model that were read and put away. */
	private readNotes = new Set<string>();
	library: PlatformPrefabDto[] = [];
	publicLibrary: PlatformPrefabDto[] = [];
	private saved = new Map<string, Promise<PlatformPrefabDto["data"] | null>>();
	/** Placed vehicle being edited, if it was opened from the map. */
	targetId: string | null = null;
	/** Camera of the rig being looked through. */
	through: string | null = null;
	/** Quick settings over the test track. */
	tuning = false;
	/** The test track after dark: it stays as it was left while the Studio is open. */
	night = false;
	/** Left list of parts, folded to give its place to the scene. */
	listOpen = true;
	/** A card being looked at in 3D, without opening it. */
	peek: { document: VehicleDocument; open(): void } | null = null;
	/** Being tried straight from a card. */
	trial: VehicleDocument | null = null;
	demo = false;
	private demoAt = 0;
	isolated: Set<string> | null = null;
	private aidChoice = new Map<RigAid, boolean>();
	private stage: VehicleStage | null = null;
	private lens: THREE.PerspectiveCamera | null = null;
	private view3d: SceneViewCamera | null = null;
	private ui: VehicleStudioView | null = null;
	private drive: TestDrive | null = null;
	private driveScene: THREE.Scene | null = null;
	private events: AbortController | null = null;
	private explorerWasVisible = false;
	private down: { x: number; y: number; id: number; arrows: boolean } | null = null;
	private before: VehicleDefinition | null = null;
	private insets = "";
	private modelDirty = false;
	private guidesDirty = false;
	private uiDirty = false;
	private pose: SceneViewPose | null = null;
	private shape = "";
	private startedAt = 0;
	private awake = 0;
	private seen: number[] = [];
	private stillFor = 0;
	private sized = NaN;
	private sizedDraft: VehicleDraft | null = null;
	lampPreview = false;

	constructor(private game: any) {}
	get active() { return !!this.stage; }
	get driving() { return !!this.drive; }
	get testDrive() { return this.drive; }
	get definition() { return this.draft.definition; }
	get modelTree() { return this.stage?.tree ?? []; }
	get modelReady() { return !!this.stage?.visual?.model; }
	get loadError(): string | undefined { return this.stage?.visual?.userData.vehicleError; }
	get model() { return this.stage?.visual?.model ?? null; }
	get needsRestart() { return !!this.drive?.needsRestart(this.shown); }
	private get canvas(): HTMLCanvasElement { return this.game.sceneManager.renderer.domElement; }

	private pictures: PrefabThumbnails | null = null;
	/** Kept in the browser: what was drawn once is there at once the next time. */
	private get shots() { return this.pictures ??= new PrefabThumbnails(() => this.game.sceneManager.renderer, () => false, { store: "viper-vehicle-pictures-1", scale: 1.75 }); }
	/** Puts a real picture of the template over its drawing as soon as it is ready. */
	picture(element: HTMLElement, template: VehicleTemplate) {
		const objects = vehiclePayload(template).objects as any; this.shots.observe(element, `template:${template.id}:${hash(JSON.stringify(objects))}`, objects); return element;
	}
	/** The one being made, as it is now. */
	draftPicture(element: HTMLElement) { this.shots.observe(element, `draft:${JSON.stringify([this.definition.size, this.definition.look, this.definition.wheels])}`, vehiclePayload(this.draft.document).objects as any); return element; }
	prunePictures() { this.pictures?.prune(); }
	/** The list comes without what each vehicle is made of: it is asked for once, when its card comes into view. */
	savedPicture(element: HTMLElement, prefab: PlatformPrefabDto, about: (text: string) => void) {
		const key = `vehicle:${prefab.id}:${prefab.version}`;
		this.shots.observe(element, key, prefab.data?.objects as any, async () => {
			if (!this.saved.has(key)) this.saved.set(key, PrefabService.getPrefab(prefab.id, prefab.version).then((full) => full.data ?? full.currentVersion?.data ?? null).catch(() => { this.saved.delete(key); return null; }));
			return (await this.saved.get(key))?.objects as any;
		}, { of: (objects) => { try { return familyName(documentFrom(objects.find((o) => o.type === "motorbike") as any).definition); } catch { return ""; } }, show: about });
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

		// Unreadable here is not the same as empty: the object of the map stays as it is.
		let opened: VehicleDocument | null = null;
		if (target) try { opened = documentFrom(target.userData as any); } catch (error: any) { this.game.showToast?.(error.message, "info"); return; }
		const recovered = target ? null : VehicleDraft.recover(), unsaved = !!recovered && VehicleDraft.unsaved;
		this.targetId = target?.userData.uuid ?? null; this.home = !target && !recovered; this.area = "design"; this.selection = null; this.through = null; this.startedAt = performance.now();
		this.lens = new THREE.PerspectiveCamera(60, 1, 0.05, 400); this.lens.position.set(3.4, 1.7, -4);
		this.stage = new VehicleStage(this.lens, this.canvas, { move: (move) => this.dragged(move), done: () => { this.before = null; this.draft.endGesture(); this.refresh(); }, loaded: (error) => this.modelLoaded(error), grip: (id, moved, event) => this.gripped(id, moved, event), hover: (spec) => { this.stage?.yieldGizmo(!!spec); this.canvas.style.cursor = spec ? "grab" : ""; this.wake(); } });
		this.view3d = new SceneViewCamera({ camera: this.lens, canvas: this.canvas, inViewport: (node) => node === this.canvas, depthAt: (ray) => this.stage?.depthAt(ray) ?? null, onChange: () => { this.uiDirty = true; } });
		this.ui = new VehicleStudioView(this); this.ui.mount();
		this.view3d.open(this.pose ?? undefined);
		this.load(opened ?? recovered ?? documentFrom({ logicProperties: { ...freshVehicle("buggy").logic, vehicle: freshVehicle("buggy").definition } }), !this.pose, unsaved);
		this.listen();
		this.game.interaction?.sync();
		void this.refreshLibrary();
	}
	private pointer(e: PointerEvent): [number, number] { const rect = this.canvas.getBoundingClientRect(); return [(e.clientX - rect.left) / rect.width * 2 - 1, 1 - (e.clientY - rect.top) / rect.height * 2]; }
	private listen() {
		this.events = new AbortController();
		const options = { capture: true, signal: this.events.signal }, own = (e: Event) => e.target === this.canvas;
		window.addEventListener("pointerdown", (e) => {
			if (!own(e)) return;
			(document.activeElement as HTMLElement | null)?.blur?.();
			if (this.driving) { const [x, y] = this.pointer(e); if (e.button === 0 && this.drive!.press(x, y)) { e.stopImmediatePropagation(); return; } this.down = { x: e.clientX, y: e.clientY, id: e.pointerId, arrows: false }; this.canvas.setPointerCapture?.(e.pointerId); e.stopImmediatePropagation(); return; }
			if (e.button === 0 && !this.home && !this.view3d?.flying && this.stage?.grips.pointerdown(e)) { this.before = this.definition; this.canvas.style.cursor = "grabbing"; e.stopImmediatePropagation(); return; }
			if (e.button === 0 && !this.view3d?.owns(e)) this.down = { x: e.clientX, y: e.clientY, id: e.pointerId, arrows: !!this.stage?.overGizmo };
		}, options);
		window.addEventListener("pointermove", (e) => { if (e.target === this.canvas) this.wake(2); if (!this.driving && !this.home && (this.stage?.grips.dragging || own(e)) && !e.buttons === !this.stage?.grips.dragging && this.stage?.grips.pointermove(e) && this.stage.grips.dragging) { e.stopImmediatePropagation(); return; } if (this.driving && !e.buttons && own(e)) { const [x, y] = this.pointer(e), use = this.drive!.control(x, y)?.use; this.canvas.style.cursor = use ? "pointer" : ""; this.canvas.title = use ? USE_NAMES[use] : ""; } if (this.driving && this.down?.id === e.pointerId) { this.drive!.look(e.movementX, e.movementY); e.stopImmediatePropagation(); } }, options);
		window.addEventListener("pointerup", (e) => {
			this.drive?.letGo();
			if (this.stage?.grips.pointerup(e)) { this.canvas.style.cursor = ""; e.stopImmediatePropagation(); return; }
			const down = this.down; this.down = null;
			// The arrows cover what is under them: a click that does not drag them is for the piece.
			if (!down || this.driving || down.id !== e.pointerId || (this.stage?.dragging && !down.arrows) || Math.hypot(e.clientX - down.x, e.clientY - down.y) > (down.arrows ? 1 : 5)) return;
			this.pick(e.clientX, e.clientY, e.shiftKey || e.ctrlKey);
		}, options);
		window.addEventListener("pointercancel", () => { this.down = null; this.stage?.grips.cancel(); }, options);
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
		if (this.targetId && this.draft.dirty) {
			const answer = await this.ui!.choose("¿Aplicar los cambios al vehículo del mapa?", "Si no, quedan guardados como borrador del Studio.", [{ id: "apply", label: "Aplicar", primary: true }, { id: "leave", label: "Salir sin aplicar" }, { id: "", label: "Seguir editando" }]);
			if (!answer) return; if (answer === "apply") this.applyToMap(false);
		}
		this.close();
	}
	close() {
		if (!this.active) return;
		this.previewLamp("head", false); if (this.opened) this.openTop(false);
		this.stopDrive();
		this.game.sceneManager.sharpen(false); this.events?.abort(); this.events = null; this.pose = this.view3d!.pose; this.view3d!.close(); this.view3d = null;
		this.ui!.dispose(); this.ui = null; this.stage!.dispose(); this.stage = null; this.lens = null; this.shape = "";
		this.game.sceneManager.setViewportInsets(null); this.insets = ""; this.canvas.style.cursor = "";
		document.body.classList.remove("viper-vehicle-studio");
		if (this.explorerWasVisible && !this.game.editorExplorer?.isVisible) this.game.editorExplorer?.toggleVisibility();
		this.game.inputManager?.reset(); this.game.interaction?.sync();
	}
	dispose() { this.close(); }

	// ---- document ----
	load(document: VehicleDocument, frame = true, unsaved = false) {
		this.previewLamp("head", false);
		this.stopDrive(); if (this.opened) this.openTop(false); this.stage!.clearVehicle(); this.shape = ""; this.peek = null; this.isolated = null; this.demo = this.inside = false; this.stage!.body = "solid";
		this.draft = new VehicleDraft(document, () => this.refresh(), undefined, unsaved); this.selection = null; this.through = null; this.readNotes.clear(); this.pending = []; this.toolId = "place";
		this.refresh(); this.apply(); if (frame) { this.pose = null; this.view3d!.setPose({ position: new THREE.Vector3(3.6, 1.8, -4.2), yaw: Math.PI - 0.72, pitch: -0.3, pivotDistance: 5 }); this.frameAll(); this.view3d!.update(1); }
	}
	/** Before opening something else: what was not saved is never dropped without asking. */
	private async letGo(): Promise<boolean> {
		if (!this.draft.dirty) return true;
		const answer = await this.ui!.choose(`«${this.definition.name}» tiene cambios sin guardar`, "Al abrir otro vehículo, el borrador se reemplaza.", [{ id: "save", label: "Guardar y seguir", primary: true }, { id: "drop", label: "Seguir sin guardar" }, { id: "", label: "Cancelar" }]);
		return answer === "save" ? !!await this.save() : answer === "drop";
	}
	async start(id: string) { if (!await this.letGo()) return; const { definition, logic } = freshVehicle(id); this.targetId = null; this.home = false; this.load({ definition, logic }); }
	/** Draws the next frames even if the camera is still. */
	wake(frames = 3) { this.awake = Math.max(this.awake, frames); }
	refresh() { this.modelDirty = this.guidesDirty = this.uiDirty = true; }
	private apply() {
		if (!this.stage) return;
		if (this.modelDirty) {
			this.modelDirty = false; this.followSize();
			const valid = this.selection && this.exists(this.selection); if (!valid) { if (this.lampPreview) this.previewLamp("head", false); this.selection = null; }
			const { size, look, wheels, rotors, craft, chassis, doors, links, joints, motions, chain } = this.shown.definition, shape = JSON.stringify([size, look, wheels, rotors, doors, links, joints, motions, chain, craft?.kind === "hull" ? [craft.draft, chassis] : 0]);
			if (shape !== this.shape) { this.shape = shape; const { body } = this.stage; this.stage.body = "solid"; this.stage.veil(null); this.stage.show(this.shown.definition); this.stage.body = body; if (body !== "solid" || this.isolated) this.stage.veil(this.isolated); }
			this.stage.measureJoints(this.shown.definition); this.showMotion();
			if (!this.trial) this.drive?.tune(this.draft.document);
		}
		if (this.guidesDirty && !this.driving) { this.guidesDirty = false; const bare = !!this.peek || this.demo || this.hudShare !== null, door = !bare && this.selection?.kind === "door" ? this.selection.ids[0] : null; this.stage.plain(bare); if (!this.demo) this.stage.showDoor(this.shown.definition, null); this.stage.guides(this.shown.definition, this.hudShare !== null && this.definition.cameras.find((c) => c.id === this.through)?.kind === "chase" ? new Set<RigAid>(["seats"]) : bare ? new Set() : this.inside ? new Set([...this.aids].filter((aid) => aid !== "seats")) : this.aids, bare ? null : this.selection, this.tool?.id); if (door) this.stage.showDoor(this.shown.definition, door); this.placeGizmo(); }
	}
	private exists({ kind, ids }: VehicleSelection) {
		const d = this.definition, has = (list: { id: string }[]) => ids.some((id) => list.some((item) => item.id === id));
		return kind === "part" ? has(this.draft.parts) : kind === "wheel" ? has(d.wheels) : kind === "seat" ? has(d.seats) : kind === "camera" ? has(d.cameras) : kind === "rotor" ? has(d.rotors ?? []) : kind === "door" ? has(d.doors ?? []) : kind === "light" ? has(d.lights ?? []) : kind === "link" ? has(d.links ?? []) : kind === "joint" ? has(d.joints ?? []) : kind === "motion" ? has(d.motions ?? []) : kind === "chain" ? !!d.chain : kind === "propeller" ? d.craft?.kind === "hull" : kind === "node" ? d.look.kind === "glb" : true;
	}

	// ---- view state ----
	setArea(area: StudioArea) {
		this.home = false; if (this.area !== area) { this.previewLamp("head", false); this.ui?.quiet(); if (this.inside) this.lookInside(false); } this.area = area; if (area !== "cameras") this.lookThrough(null); if (this.pointing) this.point(null);
		const fits: Record<StudioArea, string[]> = { design: ["part", "node"], rig: ["wheel", "chassis", "com", "rotor", "propeller", "door", "light", "link", "joint", "motion", "chain"], drive: [], seats: ["seat"], cameras: ["camera"] };
		if (this.selection && !fits[area].includes(this.selection.kind)) this.selection = null;
		if (area === "seats" && !this.selection && this.definition.seats[0]) this.selection = { kind: "seat", ids: [this.definition.seats[0].id] };
		this.guidesDirty = this.uiDirty = true;
	}
	/** Guides that mean something for this family. */
	get familyAids(): RigAid[] { const { controller, craft, rotors, wheels } = this.definition; return (["chassis", "wheels", "com", "rotors", "water", "doors", "lights", "links", "joints", "seats", "cameras"] as RigAid[]).filter((aid) => aid === "joints" ? !!this.definition.joints?.length : aid === "com" || aid === "chassis" ? controller !== "motorbike" : aid === "rotors" ? !!rotors?.length : aid === "doors" ? !!this.definition.doors?.length : aid === "lights" ? !!this.definition.lights?.length : aid === "links" ? !!this.definition.links?.length : aid === "water" ? craft?.kind === "hull" : aid === "wheels" ? wheels.length > 0 : true); }
	get aids(): Set<RigAid> { return new Set(this.familyAids.filter((aid) => this.aidShown(aid))); }
	get xray() { return this.stage?.xray ?? true; }
	setXray(on: boolean) { if (this.stage) this.stage.xray = on; this.guidesDirty = this.uiDirty = true; }
	setList(open: boolean) { this.listOpen = open; this.uiDirty = true; }
	redraw() { this.uiDirty = true; }
	setTuning(open: boolean) { this.tuning = open; this.uiDirty = true; }
	/** Shows on the vehicle what the pointer is over in the list. */
	hint(kind: "part" | "node" | null, id: string | string[] = "") { this.stage?.hint(this.definition, kind, id); this.wake(); }
	get issues(): VehicleIssue[] { return vehicleIssues(this.definition, this.modelReady ? this.modelTree : []); }
	/** About the file that was imported, always as it is now. */
	get notes(): string[] { return modelNotes(this.modelTree, this.definition).filter((note) => !this.readNotes.has(note)); }
	/** What the import left to be confirmed. It goes away one by one, or with the vehicle. */
	private notesLeft: RigNote[] = []; private notesLook = "";
	private get lookId() { const { look } = this.definition; return JSON.stringify("assetId" in look ? look.assetId : "path" in look ? look.path : look.kind); }
	/** What the last import or change of body left to look at. Undoing it takes its notes away. */
	get pending(): RigNote[] { return this.notesLook === this.lookId ? this.notesLeft : []; }
	set pending(notes: RigNote[]) { this.notesLeft = notes; this.notesLook = this.lookId; }
	/** Goes to the component a note talks about, wherever it is. */
	goTo(go: { kind: VehicleSelection["kind"]; id: string }) { this.setArea(go.kind === "seat" ? "seats" : go.kind === "camera" ? "cameras" : go.kind === "part" || go.kind === "node" ? "design" : "rig"); this.select(go.kind, go.id); this.frameSelection(); }
	/** The other end is the front. Everything placed on the model goes with it. */
	turnAround(quarters = 2, around: "x" | "y" = "y") { const lost = this.draft.turnModel(quarters, around); this.pending = this.pending.filter((x) => x.fix !== "turn"); this.uiDirty = true; if (lost) this.ui?.toast("Con otro frente, los tramos se vuelven a elegir: marcá las piezas y tocá Hacer que se sigan."); }
	settle(note: RigNote) { this.pending = this.pending.filter((x) => x !== note); this.uiDirty = true; }
	putNotesAway() { for (const note of this.notes) this.readNotes.add(note); this.uiDirty = true; }
	aidShown(aid: RigAid) { const only = this.area === "rig" && this.selection && AID_OF[this.selection.kind]; return this.aidChoice.get(aid) ?? (only ? aid === only : AREA_AIDS[this.area].includes(aid)); }
	toggleAid(aid: RigAid) { this.aidChoice.set(aid, !this.aidShown(aid)); this.guidesDirty = this.uiDirty = true; }
	select(kind: VehicleSelection["kind"] | null, id = "", add = false) {
		if (this.selection?.kind === "light" && (kind !== "light" || this.selection.ids[0] !== id)) this.previewLamp("head", false);
		// From one wheel to another the tool stays in the hand.
		if (kind && kind !== this.selection?.kind) this.toolId = "place";
		if (kind !== "motion" || this.selection?.ids[0] !== id) { this.poseAt = 0; this.motionOn = false; }
		if (!kind) this.selection = null;
		else if (add && this.selection?.kind === kind && (kind === "part" || kind === "node")) { const ids = this.selection.ids.includes(id) ? this.selection.ids.filter((x) => x !== id) : [...this.selection.ids, id]; this.selection = ids.length ? { kind, ids } : null; }
		else this.selection = { kind, ids: [id] };
		if (kind === "camera" && !this.through && !this.cameraInSight(id)) this.frameSelection();
		this.showMotion();
		if (kind === "light") this.frameLight(id);
		if (kind === "door") this.faceSide(this.definition.doors?.find((x) => x.id === id)?.hinge[0] ?? 0);
		this.guidesDirty = this.uiDirty = true;
	}
	// ---- motions ----
	/** The pose being shaped, the piece in the hand, and whether it is being played. */
	poseAt = 0; poseJoint: string | null = null; motionOn = false;
	/** Several pieces at once: a group, or a stretch of the list. `add` puts them with what was chosen, or takes them out when all were. */
	selectParts(ids: string[], add = false) {
		const was = add && this.selection?.kind === "part" ? this.selection.ids : [], all = ids.every((x) => was.includes(x)), next = all && was.length ? was.filter((x) => !ids.includes(x)) : [...was, ...ids.filter((x) => !was.includes(x))];
		if (!next.length) { this.select(null); return; }
		this.select("part", next[0]); this.selection = { kind: "part", ids: next }; this.guidesDirty = this.uiDirty = true;
	}
	get chosenGroup(): string | null { const { look } = this.definition; return look.kind === "parts" && this.selection?.kind === "part" ? chosenGroup(look, this.selection.ids) : null; }
	groupSelection() {
		if (this.selection?.kind !== "part") { this.ui?.toast("Elegí las piezas que querés juntar: con Ctrl sumás de a una y con Shift, un tramo de la lista."); return; }
		if (this.chosenGroup) { this.ui?.toast("Ya es un grupo. Sumá otra pieza u otro grupo para juntarlos."); return; }
		const { ids } = this.selection; if (!this.draft.group(ids)) { this.ui?.toast("No entran más grupos uno dentro de otro."); return; }
		this.selection = { kind: "part", ids }; this.refresh();
	}
	renameGroup() { this.ui?.focusOn("group-name"); }
	movePieces(ids: string[], into: string | null, next?: { to: string[]; after: boolean }, alone = false) { if (this.draft.movePieces(ids, into, next, alone)) { this.selection = { kind: "part", ids }; this.refresh(); } else this.ui?.toast("Ahí no puede ir: un grupo no entra en sí mismo, y hay un límite de grupos uno dentro de otro."); }
	ungroupSelection() { const id = this.chosenGroup; if (!id) { this.ui?.toast("Elegí un grupo entero para separarlo."); return; } this.draft.ungroup(id); this.refresh(); }
	get motion(): VehicleMotion | null { return this.selection?.kind === "motion" ? this.definition.motions?.find((m) => m.id === this.selection!.ids[0]) ?? null : null; }
	get posedJoint(): string | null { const { joints } = this.definition, { motion } = this; return motion?.play.kind === "poses" ? (joints?.some((j) => j.id === this.poseJoint) ? this.poseJoint : joints?.[0]?.id ?? null) : null; }
	get clipNames(): string[] { return this.stage?.visual?.clipNames?.() ?? []; }
	measureClip(motion: VehicleMotion): number | undefined { const model = this.stage?.visual?.model, play = motion.play, clip = play.kind === "clip" ? model?.animations.filter(c => c.name === play.clip)[play.index ?? 0] : undefined, result = model && clip ? clipTravel(model, clip) : undefined; if (result?.stride && result.confidence >= 0.8) return result.stride; this.ui?.toast("No pude medir el paso de esta animación."); }
	/** On the vehicle, what the panel is about: still in a pose, or playing. Nothing of this is saved. */
	private showMotion() {
		if (!this.stage) return; const { motion } = this; if (motion?.play.kind === "poses") this.poseAt = Math.min(this.poseAt, motion.play.keys.length - 1);
		this.stage.posed = this.motionOn ? null : this.posedJoint;
		this.stage.motion(!motion || this.demo ? null : motion.play.kind === "poses" && !this.motionOn ? { pose: motion.play.keys[this.poseAt]?.joints ?? {} } : { play: motion.id }); this.wake();
	}
	pickPose(at: number) { this.poseAt = at; this.motionOn = false; this.showMotion(); this.guidesDirty = this.uiDirty = true; }
	pickJoint(id: string) { this.poseJoint = id; this.showMotion(); this.guidesDirty = this.uiDirty = true; }
	playMotion(on: boolean) { this.motionOn = on; this.showMotion(); this.guidesDirty = this.uiDirty = true; }
	private get motionMoves() { const { motion } = this; return !!motion && (this.motionOn || motion.play.kind !== "poses") && !this.driving && !this.home; }
	/** From what is chosen in the design: its shape, and a name whoever builds would recognize. */
	private piecesOf(ids: readonly string[]): (Piece & { name?: string })[] {
		const { look } = this.definition;
		if (look.kind === "parts") return look.parts.filter((p) => ids.includes(p.id)).map((p) => ({ ...partPiece(p), name: p.name }));
		return ids.flatMap((id) => { const n = this.modelTree.find((x) => x.ref === id); return n ? [{ id, min: n.box.min, max: n.box.max, name: look.kind === "glb" ? look.names?.[id] ?? n.name : n.name }] : []; });
	}
	/** The ways of driving this account keeps, once they arrive. */
	private kept: { id: string; name: string; profile: DrivingProfile }[] | null = null; private keptAsked = false; keptError = "";
	/** Those that suit how this vehicle moves. */
	get ownDriving() {
		if (!this.keptAsked) { this.keptAsked = true; void listDrivingProfiles().then((all) => { this.kept = all.flatMap((x) => this.readKept(x)); this.keptError = ""; }, () => { this.keptError = "No pude traer tus perfiles."; }).finally(() => { this.uiDirty = true; this.wake(); }); }
		const now = takeDriving(this.definition, this.draft.logic); return (this.kept ?? []).filter((x) => x.profile.controller === this.definition.controller).map((x) => ({ ...x, on: this.definition.profile === "custom" && sameDriving(now, x.profile) }));
	}
	retryDriving() { this.keptAsked = false; this.keptError = ""; this.uiDirty = true; }
	private readKept(x: OwnDriving) { const profile = readDriving(x.profile); return profile ? [{ id: x.id, name: x.name, profile }] : []; }
	private async changeKept(work: () => Promise<string>) { try { this.ui?.toast(await work()); } catch (error) { this.ui?.toast(error instanceof Error && error.message ? error.message : "No se pudo. Probá de nuevo."); } this.uiDirty = true; this.wake(); }
	useDriving(id: string) { const own = this.kept?.find((x) => x.id === id); if (own) this.draft.useDriving(own.profile); }
	async keepDriving() {
		const profile = takeDriving(this.definition, this.draft.logic); if (!profile || !this.ui) return;
		const name = await this.ui.askName("Guardar como perfil", "Se guarda en tu cuenta y sirve para tus otros vehículos que se mueven igual. El peso y el tamaño siguen siendo de cada uno.", "", DRIVING_LIMITS.name); if (!name) return;
		const same = this.kept?.find((x) => x.name === name && x.profile.controller === profile.controller); if (same && !await this.ui.ask(`Ya tenés un perfil «${name}»`, "Los vehículos que ya lo usan no cambian.", "Reemplazarlo", "Cancelar")) return;
		await this.changeKept(async () => { const [saved] = this.readKept(await saveDrivingProfile(name, profile)); if (saved) { this.kept = [...(this.kept ?? []).filter((x) => x.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)); this.draft.edit((d) => { d.definition.profile = "custom"; }); } return `Perfil «${name}» guardado.`; });
	}
	async renameDriving(id: string) { const own = this.kept?.find((x) => x.id === id), name = own && await this.ui?.askName("Cambiar el nombre", "", own.name, DRIVING_LIMITS.name, "Cambiar"); if (own && name && name !== own.name) await this.changeKept(async () => { own.name = (await renameDrivingProfile(id, name)).name; return "Listo."; }); }
	async dropDriving(id: string) { const own = this.kept?.find((x) => x.id === id); if (own && await this.ui?.ask(`¿Borrar el perfil «${own.name}»?`, "Los vehículos que ya lo usan siguen igual. No se puede deshacer.", "Borrar", "Cancelar")) await this.changeKept(async () => { await deleteDrivingProfile(id); this.kept = this.kept!.filter((x) => x.id !== id); return "Perfil borrado."; }); }
	/** Choosing on the vehicle where a piece turns, or which pieces go with a joint. */
	pointing: "point" | "pieces" | null = null;
	point(on: "point" | "pieces" | null) { this.pointing = on; if (on === "point") { this.selection = null; } this.canvas.style.cursor = on ? "crosshair" : ""; this.guidesDirty = this.uiDirty = true; }
	private jointPieces(id: string): Piece[] { const { look, joints } = this.definition; return this.piecesOf(look.kind === "parts" ? look.parts.filter((p) => p.follows === id).map((p) => p.id) : [joints?.find((j) => j.id === id)?.node ?? ""]); }
	jointTip(id: string): Vec3 { const joint = this.definition.joints!.find((j) => j.id === id)!; return tipOf(this.definition, joint, this.jointPieces(id)); }
	private putPoint(kind: "part" | "node", id: string, ray: THREE.Ray) {
		const [piece] = this.piecesOf([id]); if (!piece) return; const side = kind === "part" && this.draft.parts.find((p) => p.id === id), box = new THREE.Box3(new THREE.Vector3(...piece.min), new THREE.Vector3(...piece.max)), middle = box.getCenter(new THREE.Vector3());
		// The other half of a piece drawn on both sides is not in its box.
		if (side && side.mirror && ray.distanceSqToPoint(middle) > ray.distanceSqToPoint(middle.clone().setX(-middle.x))) middle.setX(-middle.x);
		// In the thickness of the piece, not on its skin: that is where things turn.
		const at = ray.closestPointToPoint(middle, new THREE.Vector3()), holder = kind === "node" ? this.definition.joints?.filter((j) => j.node && j.node !== id && this.within(id, j.node)).slice(-1)[0]?.id : undefined;
		const point = roundVec((Math.abs(at.x) < 0.04 && Math.abs(middle.x) < 0.04 ? at.setX(0) : at).toArray() as Vec3); let done: ReturnType<typeof placePoint> = {}; this.draft.edit((x) => { done = placePoint(x.definition, piece, point, this.symmetry, holder); });
		if (done.why) this.ui?.toast(done.why); if (done.joint) { if (!done.why) this.point(null); this.select("joint", done.joint); }
	}
	startMotion(start: MotionStart, joint?: string) {
		const play = startMotion(this.definition, start, (j) => this.jointTip(j.id), joint ?? this.poseJoint ?? this.definition.joints?.[0]?.id);
		if (!play) { this.ui?.toast(start === "walk" ? "Para caminar hacen falta al menos dos patas que lleguen al piso, cada una con su punto de giro." : "Primero elegí la pieza."); return; }
		if (this.motion?.play.kind === "poses") { const { id } = this.motion; this.draft.edit((x) => { x.definition.motions!.find((m) => m.id === id)!.play = play; }); } else { this.addMotion(play); if (joint) this.pickJoint(joint); }
		this.poseAt = 0; this.playMotion(true);
	}
	private poses(change: (play: Extract<VehicleMotion["play"], { kind: "poses" }>) => void, key = "") { const id = this.motion?.id; this.draft.edit((x) => { const m = x.definition.motions?.find((y) => y.id === id); if (m?.play.kind === "poses") change(m.play); }, key); }
	/** The line of time was touched between two poses. */
	poseHere(t: number) { let at = -1; const once = !!this.motion?.once; this.poses((p) => { at = poseHere(p, t, once); }); if (at < 0) this.ui?.toast(`Un movimiento admite hasta ${VEHICLE_LIMITS.keys} poses.`); else this.pickPose(at); }
	/** Going from button to button with Tab, until the pointer is used again. */
	tabbing = false;
	isBone(joint: string) { return !!this.stage?.isBone(joint); }
	private copied: Record<string, MotionPose> | null = null;
	/** The same keys as in the emote studio. */
	private motionKey(code: string, command: boolean): boolean {
		const play = this.motion?.play; if (play?.kind !== "poses" || this.area !== "rig") return false; const n = play.keys.length;
		if (command) {
			if (code === "KeyC") { this.copied = structuredClone(play.keys[this.poseAt]?.joints ?? {}); this.ui?.toast("Pose copiada. Pegala en otra con Ctrl+V."); return true; }
			if (code === "KeyV" && this.copied) { const { copied } = this; this.poses((p) => { p.keys[this.poseAt].joints = structuredClone(copied); }); this.pickPose(this.poseAt); return true; }
			if (code === "KeyD") { let at = this.poseAt; this.poses((p) => { at = addPose(p, this.poseAt); }); this.pickPose(at); return true; }
			return false;
		}
		// Somebody going through the buttons with the keyboard keeps Space for them.
		if (code === "Space") { if (this.tabbing && document.activeElement?.tagName === "BUTTON") return false; this.playMotion(!this.motionOn); return true; }
		if (code === "ArrowLeft" || code === "ArrowRight") { this.pickPose((this.poseAt + (code === "ArrowRight" ? 1 : n - 1)) % n); return true; }
		if ((code === "Delete" || code === "Backspace") && n > 1) { let at = this.poseAt; this.poses((p) => { at = dropPose(p, this.poseAt); }); this.pickPose(at); return true; }
		return false;
	}
	/** The points of what is chosen: those of one joint, or the end of every piece that can be posed. */
	private rigSpecs(): HandleSpec[] {
		const d = this.definition, s = this.selection, spec = (id: string, kind: "pivot" | "tip", label: string, at: Vec3, color: string): HandleSpec => ({ id, kind, label, at, move: { type: "free" }, color, value: "" });
		if (s?.kind === "joint" && d.joints?.some((j) => j.id === s.ids[0])) { const id = s.ids[0], j = d.joints.find((x) => x.id === id)!; const bone = this.stage?.isBone(id); return [...(bone ? [] : [spec("pivot", "pivot", "Gira acá", j.pivot, "#ff8fd0")]), spec("tip", "tip", "Toca o agarra acá", this.jointTip(id), "#5fd4ff")]; }
		if (s?.kind === "motion" && this.motion?.play.kind === "poses" && !this.motionOn) return (d.joints ?? []).map((j) => ({ ...spec(`tip:${j.id}`, "tip", jointName(d, j.id), this.stage!.carried(j.id, this.jointTip(j.id)), j.id === this.posedJoint ? "#ffffff" : "#5fd4ff"), quiet: true }));
		return [];
	}
	/** How everything stood when a point was taken: each move is measured from there. */
	private taken: { before: VehicleDefinition; bones: ReachBone[]; tip: THREE.Vector3 } | null = null;
	private pullPoint(id: string, delta: Vec3, before: VehicleDefinition, free: boolean, alone: boolean) {
		const s = this.selection!, step = (v: Vec3) => (free ? v : v.map((n) => Math.round(n * 100) / 100)) as Vec3;
		if (s.kind === "joint") { const j = before.joints!.find((x) => x.id === s.ids[0])!, which = id as "pivot" | "tip", from = which === "pivot" ? j.pivot : (this.taken?.before === before ? this.taken : this.taken = { before, bones: [], tip: new THREE.Vector3(...this.jointTip(j.id)) }).tip.toArray(); this.draft.edit((x) => movePoint(x.definition, before, j.id, which, step(from.map((n, i) => n + delta[i]) as Vec3), this.symmetry), `grip:${id}`); return; }
		const joint = id.slice(4), motion = before.motions?.find((m) => m.id === s.ids[0]); if (motion?.play.kind !== "poses") return; const { play } = motion, poseAt = this.poseAt;
		if (this.taken?.before !== before) {
			const row = [joint], up = before.joints!.find((j) => j.id === joint)?.parent; if (up) row.unshift(up); this.poseJoint = joint;
			this.taken = { before, tip: new THREE.Vector3(...this.stage!.carried(joint, this.jointTip(joint))), bones: row.flatMap((x) => { const at = this.stage!.jointAt(x); return at ? [{ id: x, pivot: new THREE.Vector3(...at.position), quaternion: at.quaternion, pose: play.keys[poseAt]?.joints[x] }] : []; }) };
		}
		const { bones, tip } = this.taken, turned = reach(alone ? bones.slice(-1) : bones, tip, tip.clone().add(new THREE.Vector3(...delta)));
		this.poses((p) => { for (const bone of bones) { const old = play.keys[poseAt]?.joints[bone.id] ?? {}; setJoint(p, poseAt, bone.id, turned[bone.id] ? { ...old, r: turned[bone.id] } : old); } }, `grip:${id}`);
	}
	articulate(ids: string[]) {
		const pieces = this.piecesOf(ids), taken = new Set(this.definition.wheels.flatMap((w) => w.node ?? [])); if (pieces.some((p) => taken.has(p.id))) { this.ui?.toast("Esa pieza ya gira como rueda."); return; }
		let id: string | null = null; this.draft.edit((x) => { clearRole(x.definition, ids); id = articulate(x.definition, pieces); });
		if (!id) { this.ui?.toast(`Un vehículo admite hasta ${VEHICLE_LIMITS.joints} piezas articuladas.`); return; }
		this.setArea("rig"); this.select("joint", id);
	}
	/** Copies in a round: teeth, petals, spokes, legs. With `around`, the piece chosen last is the middle and is not copied. */
	repeatAround(ids: string[], count: number, axis: "x" | "y" | "z", around: boolean) {
		const all = this.draft.parts, hub = around && ids.length > 1 ? all.find((p) => p.id === ids.at(-1)) : undefined, chosen = ids.map((id) => all.find((p) => p.id === id)).filter((p): p is VehiclePart => !!p && p !== hub);
		if (!chosen.length) return; if (all.length + chosen.length * (count - 1) > VEHICLE_LIMITS.parts) { this.ui?.toast(`No entran tantas: un vehículo admite hasta ${VEHICLE_LIMITS.parts} piezas.`); return; }
		this.draft.edit((x) => { if (x.definition.look.kind === "parts") x.definition.look.parts.push(...repeatAround(chosen, count, axis, hub?.position ?? [0, 0, 0], new Set(all.map((p) => p.id)))); });
	}
	/** The chosen ring becomes a body of many that follow the head. */
	longBody(ids: string[], shape: LongBody) {
		const all = this.draft.parts, ring = all.filter((p) => ids.includes(p.id)), most = longBodyMost(ring, all.length, shape.gap); if (!ring.length) return;
		if (shape.count > most) { this.ui?.toast(`Así entran hasta ${most} tramos. Elegí menos piezas o acercalos.`); return; }
		this.draft.edit((x) => { const d = x.definition; if (d.look.kind !== "parts") return; clearRole(d, ids); dropChain(d); const made = longBody(d.look.parts.filter((p) => ids.includes(p.id)), shape, new Set(d.look.parts.filter((p) => !ids.includes(p.id)).map((p) => p.id))); d.look.parts = [...d.look.parts.filter((p) => !ids.includes(p.id)), ...made.parts]; d.chain = { segments: made.segments, sway: 0.12, wave: 1 }; });
		this.setArea("rig"); this.select("chain", "chain");
	}
	followInLine(ids: string[]) {
		const pieces = this.piecesOf(ids); let done = false; this.draft.edit((x) => { clearRole(x.definition, ids); done = followInLine(x.definition, pieces); });
		if (!done) { this.ui?.toast(`Elegí entre 3 y ${VEHICLE_LIMITS.segments + 1} piezas, una detrás de otra.`); return; }
		this.setArea("rig"); this.select("chain", "chain");
	}
	addMotion(play: VehicleMotion["play"]) { let id: string | null = null; this.draft.edit((x) => { id = addMotion(x.definition, play); }); if (id) this.select("motion", id); else this.ui?.toast(`Un vehículo admite hasta ${VEHICLE_LIMITS.motions} movimientos.`); }
	/** Every animation of the file whose name says what it is for, at once. */
	addClips() {
		const made = motionsFromClips(this.clipNames, statesOf(this.definition.controller)), have = new Set(this.definition.motions?.map((m) => m.when)), fresh = made.filter((m) => !have.has(m.when));
		if (!fresh.length) { this.ui?.toast("No reconocí para qué sirve cada animación por su nombre: elegila de la lista."); return; }
		this.draft.edit(({ definition: d }) => { const list = d.motions ??= []; for (const m of fresh) { let n = 1; while (list.some((x) => x.id === `movimiento-${n}`)) n++; if (list.length < VEHICLE_LIMITS.motions) list.push({ ...m, id: `movimiento-${n}` }); } });
		this.ui?.toast(`Listo: ${fresh.map((m) => STATE_NAMES[m.when].toLowerCase()).join(", ")}.`);
	}
	/** Moves the hips or shrinks the body until nothing goes through the cabin. */
	fitSeat(id: VehicleSeatId) {
		const found = fitSeat(this.definition, id, this.model ?? undefined); if (!found) { this.ui?.toast("No encontré un lugar mejor. Probá agrandando el vehículo o cambiando la postura."); return; }
		this.draft.edit((x) => { x.definition.seats = x.definition.seats.map((s) => s.id === id ? found.seat : s); });
		const text = clippingText(found.left); this.ui?.toast(text ? `Quedó mejor, pero todavía falta: ${text}` : "Ahora entra entero.");
	}
	/** Without its roof, to work inside. Only for the eye. */
	get opened() { return !!this.stage?.opened; }
	openTop(on: boolean) { const seat = this.definition.seats.find((x) => x.id === this.selection?.ids[0]) ?? this.definition.seats[0]; this.stage?.openAbove(on ? seat ? seat.position[1] + 0.34 : this.definition.size[1] * 0.1 : null); this.game.sceneManager.renderer.localClippingEnabled = on; this.uiDirty = true; this.wake(); }
	get tools(): RigTool[] { return this.area === "drive" ? [] : toolsFor(this.definition, this.selection); }
	get tool(): RigTool | undefined { const { tools } = this; return tools.find((t) => t.id === this.toolId) ?? tools[0]; }
	setTool(id: RigTool["id"]) { if (!this.tools.some((t) => t.id === id)) return; this.toolId = id; this.guidesDirty = this.uiDirty = true; }
	/** Arrows, rings or cubes of the tool in the hand. */
	private get mode(): GizmoMode { return this.tool?.gizmo ?? "translate"; }
	/** Goes around to the side where the door is, without getting closer. */
	faceSide(x: number) { const pose = this.view3d?.pose; if (!pose || this.through || Math.abs(x) < 0.1 || pose.position.x * x > 0) return; this.view3d!.glide({ ...pose, position: pose.position.clone().setX(-pose.position.x), yaw: -pose.yaw }); }
	setSnap(on: boolean) { this.snap = on; this.guidesDirty = this.uiDirty = true; }
	setSymmetry(on: boolean) { this.symmetry = on; this.uiDirty = true; }
	/** What was said about a change stops being true once the change is undone. */
	travel(back: boolean) { this.stage?.grips.cancel(); this.taken = null; this.ui?.quiet(); if (back) this.draft.undo(); else this.draft.redo(); }
	showHome(on: boolean) { if (on) this.previewLamp("head", false); this.closePeek(); this.setDemo(false); this.ui?.quiet(); this.home = on; this.uiDirty = true; if (on) void this.refreshLibrary(); }
	lookFrom(view: SceneViewName) { this.lookThrough(null); this.view3d?.lookFrom(view); }
	lookThrough(id: string | null) {
		if (this.through === id) return;
		if (!this.through && id) this.pose = this.view3d!.pose;
		this.through = id; this.uiDirty = true;
		if (!id && this.lens) { this.lens.fov = 60; if (this.pose) this.view3d!.setPose(this.pose); this.pose = null; }
	}
	/** How much of the height of the screen the picture takes while its instruments are designed; null when they are not. */
	private hudShare: number | null = null;
	private hudBefore: string | null = null;
	/** Designing the instruments, the vehicle is seen with the camera it is driven with and without the marks of the editor. */
	frameHud(tab: "outside" | "interior" | "passenger" | null, share: number) {
		if (tab && this.hudShare === null) this.hudBefore = this.through;
		const { cameras } = this.definition, kind = tab === "interior" ? "mount" : "chase", camera = cameras.find((c) => c.kind === kind) ?? cameras[0];
		this.hudShare = tab ? share : null; this.lookThrough(tab ? camera?.id ?? null : this.hudBefore); this.guidesDirty = true; this.wake();
	}
	frameAll() { const [x, y, z] = this.shown.definition.size; this.lookThrough(null); this.view3d?.focus(new THREE.Box3(new THREE.Vector3(-x / 2, -y / 2, -z / 2), new THREE.Vector3(x / 2, y / 2, z / 2)), { margin: 1.35 }); }
	/** The eye moves away as much as the vehicle grows: whatever was being looked at stays where it was on the screen. */
	resize(length: number) { this.draft.resize(length); }
	/** The view moves back or closer with the size, also when undoing, and keeps where it was looking from. */
	private followSize() {
		if (this.peek) return;
		const now = Math.hypot(...this.definition.size), k = now / this.sized, pose = this.view3d?.pose, same = this.sizedDraft === this.draft; this.sized = now; this.sizedDraft = this.draft;
		if (pose && same && !this.through && Number.isFinite(k) && Math.abs(k - 1) > 1e-4) this.view3d!.setPose({ ...pose, position: pose.position.multiplyScalar(k), pivotDistance: pose.pivotDistance * k });
	}
	/** Where a camera that follows is, behind the vehicle. */
	private chasePoint(id: string) { const c = this.definition.cameras.find((x) => x.id === id); return c?.kind === "chase" ? new THREE.Vector3(c.position[0], c.position[1] + 1, Math.abs(c.position[2])) : null; }
	private cameraInSight(id: string) { const at = this.chasePoint(id)?.project(this.lens!); return !at || (Math.abs(at.x) < 0.7 && Math.abs(at.y) < 0.8 && at.z < 1); }
	private frameLight(id: string) {
		const light = this.definition.lights?.find((x) => x.id === id); if (!light || !this.lens || !this.view3d) return;
		const start = new THREE.Vector3(...light.position), end = new THREE.Vector3(0, 0, -0.9).applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(light.pitch), THREE.MathUtils.degToRad(light.yaw), 0, "YXZ")).add(start), visible = (point: THREE.Vector3) => { const at = point.clone().project(this.lens!); return Math.abs(at.x) < 0.7 && Math.abs(at.y) < 0.8 && at.z > -1 && at.z < 1; };
		if (visible(start) && visible(end)) return;
		const [x, y, z] = this.definition.size; this.view3d.focus(new THREE.Box3(new THREE.Vector3(-x / 2, -y / 2, -z / 2), new THREE.Vector3(x / 2, y / 2, z / 2)).expandByPoint(start).expandByPoint(end), { margin: 1.35 });
	}
	frameSelection() {
		const at = this.selectionPlace(); if (!this.selection || (!at && this.selection.kind !== "camera")) { this.frameAll(); return; }
		const seen = this.selection.kind === "camera" && this.chasePoint(this.selection.ids[0]);
		if (seen) { const [x, y, z] = this.definition.size; this.view3d?.focus(new THREE.Box3(new THREE.Vector3(-x / 2, -y / 2, -z / 2), new THREE.Vector3(x / 2, y / 2, z / 2)).expandByPoint(seen), { margin: 1.25 }); return; }
		const size = this.selection.kind === "part" && this.selection.ids.length === 1 ? Math.max(...this.draft.parts.find((p) => p.id === this.selection!.ids[0])!.size) : 0.9;
		this.view3d?.focus(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...(at?.position ?? [0, 0, 0])), new THREE.Vector3().setScalar(Math.max(0.4, size))), { margin: 2 });
	}
	private within(ref: string, group: string | undefined) { for (let n = this.modelTree.find((x) => x.ref === ref); n; n = this.modelTree.find((x) => x.ref === n!.parent)) if (n.ref === group) return true; return false; }
	private pick(clientX: number, clientY: number, add: boolean) {
		if (this.home || this.through || this.demo) return;
		const rect = this.canvas.getBoundingClientRect(), hit = this.stage!.pick((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2, this.lens!, this.definition.look.kind);
		if (this.pointing && this.area === "rig") {
			if (hit?.kind !== "part" && hit?.kind !== "node") { if (this.pointing === "point" && hit?.kind === "joint") { this.point(null); this.select("joint", hit.ids[0]); } return; }
			if (this.pointing === "pieces" && this.selection?.kind === "joint") { const [joint] = this.selection.ids; if (hit.kind === "part") this.draft.edit((x) => togglePiece(x.definition, joint, hit.ids[0])); return; }
			this.putPoint(hit.kind, hit.ids[0], this.stage!.rayAt((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2, this.lens!)); return;
		}
		if (!hit) { if (!add) this.select(null); return; }
		let id = hit.ids[0];
		// While posing, touching a piece takes it in the hand.
		if (this.selection?.kind === "motion" && this.area === "rig") { const part = hit.kind === "part" ? this.draft.parts.find((p) => p.id === id)?.follows : undefined, joint = this.definition.joints?.find((j) => hit.kind === "joint" ? j.id === id : j.id === part || (hit.kind === "node" && (j.node === id || this.within(id, j.node)))); if (joint) this.pickJoint(joint.id); return; }
		if (hit.kind === "wheel") { id = this.definition.wheels.find((w) => w.id === id)?.id ?? this.definition.wheels[Number(id)]?.id; if (this.area === "drive") return; this.area = "rig"; }
		else if (hit.kind === "part" && this.area === "rig") { const joint = this.draft.parts.find((p) => p.id === id)?.follows; if (joint && this.definition.joints?.some((j) => j.id === joint)) this.select("joint", joint); return; }
		else if ((hit.kind === "part" || hit.kind === "node") && this.area !== "design") { if (this.area !== "rig" || hit.kind !== "node") return; }
		const { look } = this.definition;
		if (hit.kind === "part" && look.kind === "parts") { this.selectParts(touched(look, this.selection?.kind === "part" ? this.selection.ids : [], id), add); return; }
		this.select(hit.kind, id, add);
	}

	// ---- handles ----
	private selectionPlace(): { position: Vec3; rotation?: Vec3; quaternion?: THREE.Quaternion } | null {
		const s = this.selection, d = this.definition; if (!s) return null;
		if (s.kind === "part") { const parts = this.draft.parts.filter((p) => s.ids.includes(p.id)); if (parts.length === 1) return parts[0]; return parts.length ? { position: roundVec([0, 1, 2].map((i) => parts.reduce((sum, p) => sum + p.position[i], 0) / parts.length)) } : null; }
		if (s.kind === "wheel") return d.wheels.find((w) => w.id === s.ids[0]) ? { position: d.wheels.find((w) => w.id === s.ids[0])!.position } : null;
		if (s.kind === "seat") { const seat = d.seats.find((x) => x.id === s.ids[0]); return seat ? { position: seat.position } : null; }
		if (s.kind === "rotor") { const r = d.rotors?.find((x) => x.id === s.ids[0]); return r ? { position: r.position } : null; }
		if (s.kind === "door") { const door = d.doors?.find((x) => x.id === s.ids[0]); return door ? { position: door.hinge } : null; }
		if (s.kind === "light") { const l = d.lights?.find((x) => x.id === s.ids[0]); return l ? { position: l.position, quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(l.pitch * Math.PI / 180, l.yaw * Math.PI / 180, 0, "YXZ")) } : null; }
		if (s.kind === "link") { const l = d.links?.find((x) => x.id === s.ids[0]); return l ? { position: l.pivot } : null; }
		if (s.kind === "joint") { const j = d.joints?.find((x) => x.id === s.ids[0]); return j && !this.stage?.isBone(j.id) ? { position: j.pivot } : null; }
		if (s.kind === "motion") return this.posedJoint && !this.motionOn ? this.stage?.jointAt(this.posedJoint) ?? null : null;
		if (s.kind === "propeller") return d.craft?.kind === "hull" ? { position: d.craft.propeller } : null;
		if (s.kind === "chassis") return { position: d.chassis.center };
		if (s.kind === "com") return { position: d.handling.centerOfMass };
		if (s.kind === "camera") { const c = d.cameras.find((x) => x.id === s.ids[0]); return c?.kind === "mount" ? { position: c.position, quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(c.pitch * Math.PI / 180, c.yaw * Math.PI / 180, 0, "YXZ")) } : null; }
		return null;
	}
	private placeGizmo() { const off = !!this.through || this.home || this.demo || this.inside || !!this.liveSeat; const { tool } = this; this.stage!.grip(off ? null : this.definition, this.selection, tool?.kinds ?? [], off ? [] : this.rigSpecs()); this.stage!.attach(off || !tool?.gizmo ? null : this.selectionPlace(), this.mode, this.selection?.kind === "part" && this.selection.ids.length === 1 ? "local" : "world", this.snap); }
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
			if (s.kind === "seat") { const seat = d.seats.find((x) => x.id === s.ids[0]), old = before.seats.find((x) => x.id === s.ids[0]); if (seat && old) moveSeat(d, seat, old, move.position); }
			else if (s.kind === "joint") { const j = d.joints?.find((x) => x.id === s.ids[0]); if (j) j.pivot = roundVec(move.position); }
			else if (s.kind === "motion") {
				const m = d.motions?.find((x) => x.id === s.ids[0]), was = before.motions?.find((x) => x.id === s.ids[0]), id = this.posedJoint; if (m?.play.kind !== "poses" || was?.play.kind !== "poses" || !id) return; const old = was.play.keys[this.poseAt]?.joints[id] ?? {};
				if (this.mode === "rotate") setJoint(m.play, this.poseAt, id, { ...old, r: jointTurn(old.r, move.turned.clone().invert().multiply(move.quaternion), move.quaternion) });
				else { const by = this.stage!.jointStep(id, new THREE.Vector3(...move.position).sub(move.start)); setJoint(m.play, this.poseAt, id, { ...old, p: by.map((n, i) => n + (old.p?.[i] ?? 0)) as Vec3 }); }
			}
			else if (s.kind === "rotor") { const r = d.rotors?.find((x) => x.id === s.ids[0]); if (r) r.position = roundVec(move.position); }
			else if (s.kind === "door") { const door = d.doors?.find((x) => x.id === s.ids[0]); if (door) door.hinge = roundVec(move.position); }
			else if (s.kind === "link") { const l = d.links?.find((x) => x.id === s.ids[0]); if (l) l.pivot = roundVec(move.position); }
			else if (s.kind === "light") {
				const l = d.lights?.find((x) => x.id === s.ids[0]); if (!l) return; const twin = this.symmetry ? lightAcross(before, before.lights!.find((x) => x.id === l.id)!) : undefined, other = twin && d.lights!.find((x) => x.id === twin.id);
				if (this.mode === "rotate") { const e = new THREE.Euler().setFromQuaternion(move.quaternion, "YXZ"); l.pitch = Math.round(THREE.MathUtils.radToDeg(e.x)); l.yaw = Math.round(THREE.MathUtils.radToDeg(e.y)); if (other) { other.pitch = l.pitch; other.yaw = -l.yaw; } }
				else { l.position = roundVec(move.position); if (other) other.position = [-l.position[0], l.position[1], l.position[2]]; }
			}
			else if (s.kind === "propeller") { if (d.craft?.kind === "hull") d.craft.propeller = roundVec(move.position); }
			else if (s.kind === "com") d.handling.centerOfMass = roundVec(move.position);
			else if (s.kind === "chassis") d.chassis.center = roundVec(move.position);
			else if (s.kind === "camera") { const c = d.cameras.find((x) => x.id === s.ids[0]); if (!c) return; if (this.mode === "rotate") { const e = new THREE.Euler().setFromQuaternion(move.quaternion, "YXZ"); c.pitch = Math.round(THREE.MathUtils.radToDeg(e.x)); c.yaw = Math.round(THREE.MathUtils.radToDeg(e.y)); } else c.position = roundVec(move.position); }
		}, key);
	}
	/** One measure, straight on the vehicle. Shift moves freely; Alt, both sides at once. */
	private gripped(id: string, moved: { delta: Vec3; angle: number }, event: PointerEvent) {
		const s = this.selection, before = this.before; if (!s || !before) return;
		if (s.kind === "joint" || s.kind === "motion") { this.pullPoint(id, moved.delta, before, !this.snap || event.shiftKey, event.altKey); this.apply(); return; }
		this.draft.edit(({ definition }) => applyHandle(definition, before, s, id, moved, { snap: this.snap && !event.shiftKey, symmetry: this.symmetry, fromCenter: event.altKey }, this.model ?? undefined), `grip:${id}`);
		this.apply();
	}
	/** From the panels: numbers, copies and deletes. */
	duplicate() { if (this.selection?.kind !== "part") return; const ids = this.draft.duplicateParts(this.selection.ids); if (ids.length) this.selection = { kind: "part", ids }; else this.ui?.toast(`Un vehículo admite hasta ${VEHICLE_LIMITS.parts} piezas.`); this.refresh(); }
	remove() {
		const s = this.selection; if (!s) return;
		this.ui?.quiet();
		if (s.kind === "part") this.draft.removeParts(s.ids);
		else if (s.kind === "node") this.hideNodes(s.ids, true);
		else if (s.kind === "rotor") this.draft.edit((d) => { d.definition.rotors = d.definition.rotors?.filter((r) => r.id !== s.ids[0]); });
		else if (s.kind === "door") this.draft.edit((d) => { d.definition.doors = d.definition.doors?.filter((r) => r.id !== s.ids[0]); });
		else if (s.kind === "wheel") { this.draft.edit((d) => { d.definition.wheels = d.definition.wheels.filter((w) => w.id !== s.ids[0]); }); }
		else if (s.kind === "light") this.draft.edit((d) => { d.definition.lights = d.definition.lights?.filter((l) => l.id !== s.ids[0]); });
		else if (s.kind === "link") this.draft.edit(({ definition: d }) => { d.links = d.links?.filter((l) => l.id !== s.ids[0]); if (d.look.kind === "parts") for (const p of d.look.parts) if (p.follows === s.ids[0]) delete p.follows; });
		else if (s.kind === "seat") { if (s.ids[0] === "driver") { this.ui?.toast("El asiento del conductor no se puede quitar."); return; } this.draft.edit((d) => { d.definition.seats = d.definition.seats.filter((x) => x.id !== s.ids[0]); }); }
		else if (s.kind === "joint") this.draft.edit((d) => dropJoint(d.definition, s.ids[0]));
		else if (s.kind === "chain") this.draft.edit((d) => dropChain(d.definition));
		else if (s.kind === "motion") this.draft.edit(({ definition: d }) => { d.motions = d.motions?.filter((m) => m.id !== s.ids[0]); if (!d.motions?.length) delete d.motions; });
		else if (s.kind === "camera") this.draft.edit((d) => { d.definition.cameras = d.definition.cameras.filter((x) => x.id !== s.ids[0]); });
		else return;
		if (s.kind !== "node") { if (s.kind === "light") this.previewLamp("head", false); this.selection = null; } this.refresh();
	}
	hideNodes(ids: string[], hide: boolean) { this.draft.edit((d) => { const look = d.definition.look as GlbLook; look.hidden = hide ? [...new Set([...look.hidden, ...ids])] : look.hidden.filter((ref) => !ids.includes(ref)); }); }
	/** The chosen piece of the file becomes a wheel that turns. */
	nodeAsWheel(ref: string) {
		const node = this.modelTree.find((n) => n.ref === ref); if (!node) return;
		const size = node.box.max.map((v, i) => v - node.box.min[i]), at = roundVec(node.box.max.map((v, i) => (v + node.box.min[i]) / 2)), id = `rueda-${Date.now().toString(36)}`;
		if (Math.max(size[1], size[2]) > Math.min(size[1], size[2]) * 1.6) this.ui?.toast("Esa pieza no es redonda: puede que incluya más que la rueda.");
		this.draft.edit((d) => { d.definition.wheels = d.definition.wheels.filter((w) => w.node !== ref).slice(0, VEHICLE_LIMITS.wheels - 1); const front = at[2] < 0, driven = d.definition.wheels.filter((w) => w.drive);
			// The first front wheel was made to pull because nothing else did: a rear one relieves it.
			if (!front && driven.length === 1 && driven[0].position[2] < 0) driven[0].drive = false;
			d.definition.wheels.push({ id, node: ref, position: at, radius: Math.max(size[1], size[2]) / 2, width: Math.max(0.03, size[0]), steer: front, drive: !front, handbrake: !front, style: "none", color: "#c9d1d9" }); });
		this.setArea("rig"); this.select("wheel", id);
	}

	/** The chosen piece of the file spins as a rotor. */
	nodeAsRotor(ref: string) {
		const node = this.modelTree.find((n) => n.ref === ref); if (!node) return;
		const size = node.box.max.map((v, i) => v - node.box.min[i]), thin = size.indexOf(Math.min(...size)), axis = (["x", "y", "z"] as const)[thin], position = roundVec(node.box.max.map((v, i) => (v + node.box.min[i]) / 2)); let id = "";
		this.draft.edit((d) => { const list = d.definition.rotors ??= [], same = list.find((r) => r.axis === axis && !r.node); id = same?.id ?? `rotor-${Date.now().toString(36)}`; const made = { id, axis, position, radius: Math.max(...size) / 2, speed: same?.speed ?? 7, node: ref }; if (same) Object.assign(same, made); else if (list.length < VEHICLE_LIMITS.rotors) list.push(made); else id = ""; });
		if (!id) { this.ui?.toast(`Un vehículo admite hasta ${VEHICLE_LIMITS.rotors} rotores.`); return; }
		this.setArea("rig"); this.select("rotor", id);
	}
	/** Quick fixes of one component. `reset` goes back to what the file says; the rest take their measure from what is around. */
	fixWheel(id: string, how: "fit" | "ground" | "copy" | "mirror" | "reset") {
		const { definition: d } = this, wheel = d.wheels.find((w) => w.id === id); if (!wheel) return;
		const found = how === "fit" || how === "reset" ? analyzeModel(this.modelTree, d.size).wheels : [], near = found.sort((a, b) => Math.hypot(...a.position.map((v, i) => v - wheel.position[i])) - Math.hypot(...b.position.map((v, i) => v - wheel.position[i])))[0];
		if ((how === "fit" || how === "reset") && (!near || Math.hypot(...near.position.map((v, i) => v - wheel.position[i])) > d.size[2] * 0.3)) { this.ui?.toast("No encontré una rueda separada del modelo cerca de esta."); return; }
		if (how === "mirror") {
			if (Math.abs(wheel.position[0]) < 0.05 || across(d.wheels, wheel)) return; if (d.wheels.length >= VEHICLE_LIMITS.wheels) { this.ui?.toast(`Un vehículo admite hasta ${VEHICLE_LIMITS.wheels} ruedas.`); return; }
			const { node: _node, ...rest } = wheel, twin = `rueda-${Date.now().toString(36)}`, position: Vec3 = [-wheel.position[0], wheel.position[1], wheel.position[2]], other = analyzeModel(this.modelTree, d.size).wheels.find((w) => !d.wheels.some((x) => x.node === w.node) && Math.hypot(...w.position.map((v, i) => v - position[i])) < wheel.radius);
			this.draft.edit((x) => { x.definition.wheels.push({ ...structuredClone(rest), id: twin, position, ...(other ? { node: other.node } : {}) }); }); return;
		}
		const floor = Math.min(...d.wheels.filter((w) => w.id !== id).map((w) => w.position[1] - w.radius), Infinity);
		if (how === "copy") this.draft.edit((x) => { for (const w of x.definition.wheels) if (w.id !== id && !isSupport(w)) { const low = w.position[1] - w.radius; w.radius = wheel.radius; w.width = wheel.width; w.position[1] = low + wheel.radius; if (!w.node && !wheel.node) { w.style = wheel.style; w.color = wheel.color; if (wheel.arm) w.arm = true; else delete w.arm; } } });
		else this.draft.editWheel(id, (w) => {
			if (how === "ground") { if (Number.isFinite(floor)) w.position[1] = floor + w.radius; return; }
			w.position = [...near.position]; w.radius = near.radius; w.width = near.width; if (how === "reset") Object.assign(w, { node: near.node, style: "none", steer: near.steer, drive: near.drive, handbrake: near.handbrake });
		}, false);
	}
	fitChassis() { const { definition: d } = this, [w, h, l] = d.size, hidden = new Set(d.look.kind === "glb" ? d.look.hidden : []), shown = this.modelTree.filter((n) => !hidden.has(n.ref)), found = shown.length ? analyzeModel(shown, d.size).chassis : null; this.draft.edit((x) => { x.definition.chassis = found ? { center: found.center, size: found.size } : { center: [0, h * 0.1, 0], size: [w * 0.78, h * 0.65, l * 0.92] }; }); }
	/** One piece, or several at once, and what they do from now on. */
	setRole(ids: string[], role: PieceRole) {
		const { look } = this.definition, tree = this.modelTree;
		if (look.kind === "glb" && (role === "wheel" || role === "rotor")) { if (role === "wheel") this.nodeAsWheel(ids[0]); else this.nodeAsRotor(ids[0]); return; }
		const pieces: Piece[] = look.kind === "parts" ? look.parts.filter((p) => ids.includes(p.id)).map(partPiece) : ids.flatMap((id) => { const n = tree.find((x) => x.ref === id); return n ? [{ id, min: n.box.min, max: n.box.max }] : []; });
		let done: ReturnType<typeof setRole> = {}; this.draft.edit((d) => { done = setRole(d.definition, pieces, role); });
		if (done.note) this.ui?.toast(done.note); if (done.select?.kind === "door") { this.setArea("rig"); this.select("door", done.select.id); }
	}
	/** Moves or lights what is chosen while it is held; nothing of this is saved. */
	tryLink(source: string, at: number | null) { if (at === null) this.stage?.visual?.setLinks(REST); else this.stage?.tryLinks(this.definition, { [source]: at }); this.wake(); }
	previewLamp(signal: VehicleSignal, on: boolean) { this.lampPreview = on; this.tryLamp(signal, on); this.uiDirty = true; }
	private engineTrial: VehicleAudio | null = null;
	hearEngine(box: VehicleGearbox) { (this.engineTrial ??= new VehicleAudio()).listen(box, this.definition.feel.sound, this.definition.feel.soundPitch); }
	tryLamp(signal: VehicleSignal, on: boolean) { this.stage?.visual?.setLamps({ on: on && (signal === "head" || signal === "tail" || signal === "nav"), high: on && signal === "high", braking: on && signal === "brake", reverse: on && signal === "reverse", turn: on && signal === "left" ? -1 : on && signal === "right" ? 1 : 0, cabin: on && signal === "cabin", turbo: on && signal === "turbo", engine: on && signal === "beacon", time: 0 }); this.wake(); }
	/** One click to see it inside at night: the light goes over whoever drives, and what already shines there takes the same colour. */
	lightCabin(mood?: CabinMood) {
		let done = false; this.draft.edit((d) => { done = lightCabin(d.definition, mood); }); if (!done) { this.ui?.toast(`Un vehículo admite hasta ${VEHICLE_LIMITS.lights} focos.`); return; }
		const light = this.definition.lights!.find(isCabin)!; this.setArea("rig"); this.select("light", light.id); this.previewLamp("cabin", true);
	}
	/** Light without a lamp: it starts at the nose. */
	/** Headlights on the nose of the model, measured. */
	lightAhead() {
		const model = this.stage?.visual?.model ?? undefined, root = this.stage?.visual; let done = false; const here = root?.matrixWorld.clone(); if (root) { root.updateMatrixWorld(true); }
		const copy = model && root ? new THREE.Group().add(model.clone()) : undefined; if (copy && here) { copy.children[0].matrixAutoUpdate = false; copy.children[0].matrix.copy(here.invert()).multiply(model!.matrixWorld); }
		this.draft.edit((d) => { done = lightAhead(d.definition, copy); }); if (!done) { this.ui?.toast(`Ya tiene faros, o llegó al máximo de ${VEHICLE_LIMITS.lights} luces.`); return; }
		const light = this.definition.lights!.find((l) => l.signal === "head")!; this.setArea("rig"); this.select("light", light.id); this.previewLamp("head", true);
	}
	addLight() {
		const { size, lights = [] } = this.definition; if (lights.length >= VEHICLE_LIMITS.lights) { this.ui?.toast(`Un vehículo admite hasta ${VEHICLE_LIMITS.lights} focos.`); return; }
		let n = 1; while (lights.some((l) => l.id === `luz-${n}`)) n++; const id = `luz-${n}`;
		this.draft.edit((d) => { (d.definition.lights ??= []).push({ id, signal: "head", position: roundVec([0, 0, -size[2] / 2 - 0.04]), yaw: 0, pitch: -7, color: "#fff2d6", intensity: 60, range: 46, angle: 30 }); }); this.setArea("rig"); this.select("light", id);
	}
	/** The name is only for whoever builds: the file and every link to the piece stay the same. */
	renameNode(ref: string, name: string) { this.draft.edit((d) => { const look = d.definition.look as GlbLook, names = { ...look.names }; if (name.trim()) names[ref] = name.trim(); else delete names[ref]; if (Object.keys(names).length) look.names = names; else delete look.names; }); }
	/** Seats trade places instead of leaving somebody without one. */
	changeRole(from: VehicleSeatId, to: VehicleSeatId) { this.draft.edit((d) => { const a = d.definition.seats.find((s) => s.id === from), b = d.definition.seats.find((s) => s.id === to); if (a) a.id = to; if (b) b.id = from; for (const own of [...d.definition.cameras, ...(d.definition.doors ?? [])]) { if (own.seat === from) own.seat = to; else if (own.seat === to) { if (b) own.seat = from; else delete own.seat; } } }); this.select("seat", to); }
	/** Asks how to go from one way of moving to another, saying first what each one would change. */
	async changeFamily(controller: VehicleController) {
		const { draft, definition: now } = this; if (controller === now.controller) return;
		if (now.look.kind === "motorbike") { this.ui!.toast("La moto original solo se conduce como moto. Usá una plantilla o importá un modelo."); return; }
		const seen = new Set<string>(), options = ([["keep", "Conservar cómo se ve"], ["template", controller === "plane" ? "Ponerle tren de aterrizaje de VIPER" : "Ponerle ruedas de VIPER"], ["manual", "Armar el rig a mano"]] as [RigPlan, string][]).flatMap(([id, label]) => {
			if (id === "template" && !onSprings(controller) && controller !== "plane") return [];
			const next = draft.convert(controller, id).definition, key = JSON.stringify([next.wheels, next.rotors]); if (seen.has(key)) return []; seen.add(key);
			const missing = vehicleBlockers(next); return [{ id, label, notes: [...draft.describe(controller, id), ...missing.map((m) => `Falta para conducirlo: ${m[0].toLowerCase()}${m.slice(1)}`)] }];
		});
		const { name } = VEHICLE_FAMILIES[controller], answer = await this.ui!.plan(`Pasar a ${name.toLowerCase()}`, "Elegí qué hacer con el rig. Con Ctrl+Z vuelve todo como estaba.", options, draft.document.prefabId ? `Hacerlo en una variante y dejar «${now.name}» como está` : "");
		if (!answer || !this.active) return;
		draft.setController(controller, answer.id as RigPlan, answer.extra); this.selection = null;
		if (vehicleBlockers(this.definition).length) { this.setArea("rig"); this.ui!.toast("Falta completar el rig. En Rigging está lo que hace falta."); } else this.ui!.toast(answer.extra ? "Es una variante: al guardar se crea aparte." : `Ahora se mueve como ${name.toLowerCase()}.`);
	}

	// ---- files ----
	async openFile(file: File) {
		try {
			if (!/\.(json|viper|glb)$/i.test(file.name)) { this.ui?.toast("Elegí un modelo .glb o un vehículo .viper.json."); return; }
			if (!await this.letGo()) return;
			if (/\.(json|viper)$/i.test(file.name)) { await this.openPackage(await file.text()); return; }
			if (file.size > MAX_FILE) { this.ui?.toast(`El modelo pesa ${(file.size / 1048576).toFixed(0)} MB. El límite es 25 MB.`); return; }
			await this.importModel(file.name.replace(/\.glb$/i, ""), await file.arrayBuffer(), async () => ({ assetId: (await uploadAsset(file, { kind: "MODEL", name: file.name } as any) as any).id as string }));
		} catch (error: any) { this.setBusy(""); this.ui?.toast(error?.message || "No se pudo abrir el archivo."); }
	}
	private async openPackage(raw: string) {
		const document = readVehiclePackage(raw), { look } = document.definition, model = look.kind === "glb" && look.assetId ? await packedModel(raw) : null;
		if (model && look.kind === "glb") {
			this.setBusy("Guardando el modelo…");
			await readVehicleFile(model).catch(() => { throw new Error("El modelo que trae el paquete no se puede leer."); });
			const name = `${fileName(document.definition.name)}.glb`; look.assetId = (await uploadAsset(new File([model], name, { type: "model/gltf-binary" }), { kind: "MODEL", name } as any) as any).id;
			this.setBusy(""); if (!this.active) return;
		}
		this.home = false; this.targetId = null; this.load(document);
	}
	/** One of the game's own models, without uploading anything. */
	async openGameModel(path: string, name: string) {
		if (!await this.letGo()) return;
		try { await this.importModel(name, await fetch(path).then((r) => { if (!r.ok) throw new Error("No se pudo leer el modelo."); return r.arrayBuffer(); }), async () => ({ path })); } catch (error: any) { this.setBusy(""); this.ui?.toast(error?.message || "No se pudo abrir el modelo."); }
	}
	private async importModel(name: string, data: ArrayBuffer, save: () => Promise<{ assetId: string } | { path: string }>) {
		this.setBusy("Leyendo el modelo…");
		let timer: ReturnType<typeof setTimeout>; const timeout = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("El modelo tarda demasiado en abrirse. Probá con uno más simple.")), 30000); });
		const input = await Promise.race([readImportModel(data).catch(() => { throw new Error("El archivo está dañado, usa una compresión que el juego no lee o pide otros archivos."); }), timeout]).finally(() => clearTimeout(timer)), source = input.scene;
		const store = async (variant: ImportVariant = { source, bytes: data }) => { const filename = `${fileName(name)}.glb`, place = variant.bytes === data ? await save() : { assetId: (await uploadAsset(new File([variant.bytes], filename, { type: "model/gltf-binary" }), { kind: "MODEL", name: filename } as any) as any).id as string }; rememberModel(place, variant.source); return place; };
		source.updateMatrixWorld(true);
		// A stand or a cloth under it is not the vehicle: it is left out of every measure.
		const shape = inspectImport(source), box = new THREE.Box3(), stand = new Set<THREE.Object3D>(shape.base);
		source.traverse((node: any) => { if (node.isMesh && !stand.has(node)) box.expandByObject(node, true); });
		if (box.isEmpty() || ![...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite)) throw new Error("El modelo no tiene nada que dibujar.");
		const fit = fitModel(box.getSize(new THREE.Vector3()), box.getCenter(new THREE.Vector3()), shape.alongX);
		const look: GlbLook = { kind: "glb", path: "", rotation: fit.rotation, scale: fit.scale, offset: fit.offset, hidden: [], tints: {} };
		// Made here: it already knows how it drives. Untouched it is the very same vehicle; changed outside, its rig goes back over its pieces.
		const own = readGlbRig(source);
		if (own?.untouched && own.document.definition.look.kind !== "glb") { this.setBusy(""); if (!this.active) return; this.home = false; this.targetId = null; this.load({ ...own.document }); this.ui?.toast("Lo reconocí: es un vehículo de VIPER y volvió con todo su rig. Podés probarlo ya."); return; }
		const again = own && placeOnRig(source, own.document), tree = again && readModelTree(placeModel(source, again)), back = tree ? rigOnFile(own.document, again, tree) : null;
		if (back) {
			this.setBusy("Guardando el modelo…"); const place = await store(); this.setBusy(""); if (!this.active) return;
			back.definition.look = { ...back.definition.look, path: undefined, ...place } as GlbLook; this.home = false; this.targetId = null; this.load(back);
			const moved = followPieces(back.definition, tree!);
			this.pending = [...(moved ? [`Moví el rig a ${moved === 1 ? "una rueda que cambió" : `${moved} ruedas que cambiaron`} de lugar.`] : []), ...back.lost].map((text) => ({ text }));
			this.ui?.toast(back.lost.length ? `Recuperé su rig. Revisá esto: ${back.lost.join(" ")}` : "Recuperé su rig sobre el modelo cambiado. Podés probarlo ya."); return;
		}
		const prepared = await prepareWheelImport(input, data, !!own), variants = [prepared.original, ...(prepared.separated ? [prepared.separated] : [])], variant = (original = false) => original ? prepared.original : prepared.separated ?? prepared.original;
		const title = name.slice(0, 60), sizes = new Map<string, { size: Vec3; look: GlbLook; analysis: ModelAnalysis }>();
		/** The model as it is, or brought to `length` metres. Each length is read once. */
		const at = (length = fit.size[2], turned = false, original = false) => { const key = `${length}:${turned}:${original}`; let made = sizes.get(key); if (!made) { const k = length / fit.size[2], l: GlbLook = { ...look, scale: look.scale * k, rotation: turned ? [0, look.rotation[1] - 180, 0] : look.rotation, offset: roundVec(look.offset.map((v, i) => (turned && i !== 1 ? -v : v) * k)) }, size = roundVec(fit.size.map((v) => v * k)); const placed = placeModel(variant(original).source, l), all = readModelTree(placed), base = baseRefs(placed, all), tree = all.filter((n) => !base.includes(n.ref)), analysis = analyzeModel(tree, size, title, separatedWheelRefs(tree, !original && prepared.separated ? prepared.wheels : [], placed)); analysis.fused = wheelsInBody(placed, size, new Set([...analysis.wheels.map((w) => w.node!), ...base])); if (base.length) l.hidden = base; sizes.set(key, made = { size, look: l, analysis }); } return made; };
		this.setBusy("");
		const faced = new Map<boolean, Facing>(), facing = (original: boolean) => { let known = faced.get(original); if (!known) { const m = at(undefined, false, original), placed = placeModel(variant(original).source, m.look), hidden = m.look.hidden; faced.set(original, known = guessFacing(placed, readModelTree(placed), fit.size, m.analysis.families[0]?.controller ?? "wheeled", fit.rotation[1] !== 0, new Set(hidden))); } return known; }, backOf = (original: boolean) => facing(original).back;
		const current = !this.home && this.definition.look.kind !== "motorbike" ? this.draft.document : null, reference = (id: string) => (id === BODY ? current! : freshVehicle(id));
		const rig = ({ reference: id, resize, turned, original }: { reference: string; resize: boolean; turned: boolean; original: boolean }, place: Partial<GlbLook> = { assetId: "por-guardar" }) => {
			const ref = reference(id), m = at(id === BODY ? ref.definition.size[2] : resize ? at(undefined, turned, original).analysis.length ?? ref.definition.size[2] : undefined, turned, original), l = { ...m.look, ...place } as GlbLook;
			const made = id === BODY ? rebody(ref, m.analysis, { size: m.size, look: l }) : rigFrom(m.analysis, { name: title, size: m.size, look: l }, ref);
			if (!original && prepared.separated) made.report.found.unshift(`Separé ${prepared.wheels.length} ${prepared.wheels.length === 1 ? "rueda que venía pegada" : "ruedas que venían pegadas"}.`);
			if (prepared.warning) made.report.check.unshift({ text: prepared.warning });
			const materials = unsupportedMaterialsNotice(input.unsupportedMaterials); if (materials) made.report.check.push({ text: materials });
			let lit = false; input.scene.traverse((n) => { lit ||= !!(n as THREE.Light).isLight; }); if (lit) made.report.optional.push("El archivo trae luces de su escena: no iluminan el mapa. Los faros se ponen en Rigging, Luces.");
			// Seats guessed from the reference can end up beside a narrow body, or under it.
			if (id !== BODY && m.analysis.seats.some((s) => s.certainty !== "sure") && made.definition.look.kind === "glb" && !inBasket(made.definition.controller, m.size)) {
				const hull = made.definition.chassis, tall = made.definition.controller === "boat" && hull.size[1] < m.size[1] * 0.75, clearance: { headOutside?: boolean } = {}, moved = settleSeats(placeModel(variant(original).source, l), made.definition.seats, new Set([...made.definition.wheels.flatMap((w) => w.node ?? []), ...(made.definition.rotors ?? []).flatMap((r) => r.node ?? []), ...l.kind === "glb" ? l.hidden : []]), clearance, tall || ["creature", "hover"].includes(made.definition.controller), tall ? hull.center[1] + hull.size[1] / 2 : undefined);
				reportSeatClearance(made.report, clearance.headOutside);
				if (moved) made.report.check.push({ text: `Acerqué a la carrocería ${moved === 1 ? "un asiento que quedaba" : `${moved} asientos que quedaban`} afuera: revisalo.`, go: { kind: "seat", id: "driver" } });
			}
			if (id !== BODY && made.definition.look.kind === "glb" && !inBasket(made.definition.controller, m.size)) {
				const placed = placeModel(variant(original).source, l), apart = [...made.definition.wheels.flatMap((w) => w.node ?? []), ...(made.definition.rotors ?? []).flatMap((r) => r.node ?? []), ...(l.kind === "glb" ? l.hidden : [])].flatMap((x) => findNode(placed, x) ?? []);
				const { note, result } = settleRoom(made.definition, placed, new Set(apart), m.analysis.seats.length > 0 && m.analysis.seats.every((s) => s.certainty === "sure"));
				if (note) { if (result.confidence >= 0.7) made.report.check = made.report.check.filter((x) => !/^Acerqué a la carrocería|la cabeza asoma por el techo/.test(x.text)); made.report.check.push({ text: note, go: { kind: "seat", id: "driver" } }); }
				const drive = profileFor({ controller: made.definition.controller, name: title, size: m.size, mass: made.definition.handling.mass }), named = drive.profile && drive.profile !== made.definition.profile && familyProfiles(made.definition.controller).find((p) => p.id === drive.profile);
				if (named) made.report.optional.push(`${drive.reason}: en Manejo podés probar «${named.name}».`);
				for (const text of settleCameras(made.definition, ref.definition, placed, result.confidence >= 0.7 || result.kind === "asiento" ? result.kind : null, m.size[1])) made.report.check.push({ text });
			}
			if (id !== BODY && facing(original).by === "habit") made.report.check.unshift({ text: UNKNOWN_FRONT, fix: "turn" });
			if (made.definition.controller === "creature" && !input.animations.length && !made.definition.joints?.length) { made.definition.life = { amount: 0.6, pace: 1 }; made.report.found.push("El archivo no trae animaciones: le di vida al cuerpo. Se cambia en Rigging, Vida del cuerpo"); }
			if (made.definition.controller !== "creature" && lightAhead(made.definition, placeModel(variant(original).source, l))) made.report.found.push("Le puse faros en el frente: se prenden con L y se cambian o se quitan en Rigging, Luces");
			if (["creature", "hover"].includes(made.definition.controller) && input.animations.length) { const motions = motionsFromClips(input.animations.map((a) => a.name), statesOf(made.definition.controller)); const placed = placeModel(variant(original).source, l); for (const motion of motions) { if (motion.play.kind !== "clip") continue; const play = motion.play, clip = input.animations.filter((c) => c.name === play.clip)[play.index ?? 0]; if (!clip) continue; const measured = clipTravel(placed, clip); if (measured.stride && measured.confidence >= 0.8 && (motion.when === "walk" || motion.when === "run" || (motion.when === "always" && input.animations.length === 1 && !measured.footBased))) { motion.stride = measured.stride; if (motion.when === "always") motion.when = "walk"; } } if (motions.length) { made.definition.motions = motions; made.report.found.push(motions.length === 1 ? "Una animación" : `${motions.length} animaciones, cada una en su momento`); } }
			const base = l.kind === "glb" ? l.hidden.length : 0;
			if (base) made.report.check.unshift({ text: `Aparté ${base === 1 ? "una pieza que parece una base decorativa" : `${base} piezas que parecen una base decorativa`}: no cuenta para las medidas ni para el choque y queda oculta. Podés mostrarla en Diseño.` });
			return made;
		};
		const picture = (turned: boolean, original: boolean) => { const { look: l, size: [x, y, z] } = at(undefined, turned, original), placed = placeModel(variant(original).source, l); for (const ref of l.kind === "glb" ? l.hidden : []) { const node = findNode(placed, ref); if (node) node.visible = false; } return this.shots.portrait(placed, { x, y, z }).catch(() => ""); };
		
		const answer = await this.ui!.quickRig(title, fit.size, at().analysis, { back: backOf(false), picture, rescaled: !!fit.note }, current?.definition.name ?? "", (id) => reference(id).definition.size[2], rig, prepared.separated ? { count: prepared.wheels.length, analysis: at(undefined, false, true).analysis, back: backOf(true) } : undefined);
		if (!answer || !this.active) { variants.forEach((v) => freeModel(v.source)); return; }
		this.setBusy("Guardando el modelo…");
		const chosen = variant(answer.original); let place: Awaited<ReturnType<typeof store>>;
		try { place = await store(chosen); } catch (error) { variants.forEach((v) => freeModel(v.source)); throw error; }
		variants.filter((v) => v !== chosen).forEach((v) => freeModel(v.source)); this.setBusy("");
		if (!this.active) return;
		const made: RigSource & { report: RigReport; notes?: string[] } = rig(answer, { path: undefined, ...place });
		if (answer.reference === BODY) { this.draft.edit((d) => { d.definition = made.definition; }); this.ui?.toast(made.notes!.join(" ")); }
		else { this.home = false; this.targetId = null; this.load({ definition: withLife(made.definition), logic: made.logic }, true, true); }
		this.pending = [...made.report.clash, ...made.report.check, ...made.report.missing];
		this.setArea("rig");
		if (answer.drive) this.startDrive(); else if (fit.note && answer.reference !== BODY && !answer.resize) this.ui?.toast(fit.note);
	}

	// ---- rig from another vehicle ----
	/** Brings what is asked from a template or from the library. The look is never touched. */
	async transferFrom() {
		const refs = [...VEHICLE_TEMPLATES.map((t) => ({ id: `t:${t.id}`, name: t.name })), ...this.library.map((p) => ({ id: `p:${p.id}`, name: `${p.name} (tuyo)` })), ...this.publicLibrary.map((p) => ({ id: `p:${p.id}`, name: p.name }))], read = async (id: string): Promise<VehicleDocument | null> => {
			if (id.startsWith("t:")) return freshVehicle(id.slice(2));
			const p = [...this.library, ...this.publicLibrary].find((x) => `p:${x.id}` === id); return p ? this.documentOf(p) : null;
		};
		const answer = await this.ui!.transfer(refs, async (id) => { const ref = await read(id).catch(() => null); return ref && rigTransferOptions(this.draft.document, ref); });
		if (!answer || !this.active) return;
		const ref = await read(answer.reference).catch(() => null); if (!ref) { this.ui?.toast("No se pudo leer ese vehículo."); return; }
		const out = transferRig(this.draft.document, ref, answer.parts);
		this.draft.edit((d) => { d.definition = out.definition; d.logic = out.logic; }); this.ui?.toast(["Listo. Ctrl+Z lo deja como estaba.", ...out.notes].join(" "));
	}
	private async documentOf(p: PlatformPrefabDto): Promise<VehicleDocument> {
		const full = p.data ? p : await PrefabService.getPrefab(p.id, p.version), object = (full.data ?? full.currentVersion?.data)?.objects.find((o) => o.type === "motorbike");
		if (!object) throw new Error("Ese prefab no tiene un vehículo."); return documentFrom(object, this.library.some((own) => own.id === p.id) ? p.id : undefined);
	}

	// ---- seeing it before opening it ----
	/** One vehicle at a time, on the same table and with the same renderer as the editor. */
	async peekAt(what: VehicleTemplate | PlatformPrefabDto) {
		const template = "definition" in what; this.setBusy("Abriendo…");
		try {
			const document = template ? freshVehicle(what.id) : await this.documentOf(what); if (!this.active || !this.home) return;
			this.peek = { document: { definition: document.definition, logic: document.logic }, open: () => void (template ? this.start(what.id) : this.openPrefab(what)) }; this.shape = ""; this.selection = null; this.inside = false; this.refresh(); this.view3d!.setPose({ ...OUTSIDE, position: OUTSIDE.position.clone() }); this.frameAll(); this.view3d!.update(1);
		} catch (error: any) { this.ui?.toast(error?.message || "No se pudo abrir."); } finally { this.setBusy(""); }
	}
	/** Sitting where the driver sits, or back outside. */
	inside = false;
	lookInside(on: boolean, seat: VehicleSeatId = "driver") {
		if (!this.view3d) return; this.inside = on; this.guidesDirty = this.uiDirty = true;
		if (!on) { this.view3d.setPose({ ...OUTSIDE, position: OUTSIDE.position.clone() }); this.frameAll(); this.wake(); return; }
		const { seats, size } = this.shown.definition, { position: [x, y, z], yaw = 0 } = (seats.find((q) => q.id === seat) ?? { yaw: 0, position: [0, size[1] * 0.35, size[2] * 0.08] as Vec3 });
		this.view3d.glide({ position: new THREE.Vector3(x, y + 0.66, z), yaw: yaw * Math.PI / 180, pitch: -0.16, pivotDistance: 1.2 }); this.wake();
	}
	closePeek() { if (!this.peek) return; this.peek = null; this.setDemo(false); this.shape = ""; this.refresh(); }
	/** Straight to the track from a card. The draft stays as it was. */
	async tryOut(what: VehicleTemplate | PlatformPrefabDto) {
		this.setBusy("Abriendo…");
		try { const document = "definition" in what ? freshVehicle(what.id) : await this.documentOf(what), { look } = document.definition; if (look.kind === "glb") await loadVehicleFile(look).catch(() => null); this.setBusy(""); if (this.active) this.startDrive(undefined, document); } catch (error: any) { this.setBusy(""); this.ui?.toast(error?.message || "No se pudo abrir."); }
	}
	/** What is on the table or on the track now, whoever it belongs to. */
	get shown(): VehicleDocument { return this.trial ?? this.peek?.document ?? this.draft.document; }
	/** Everything that moves, moving. It shows the rig; nothing here is physics. */
	setDemo(on: boolean) { if (this.demo === on) return; this.demo = on; this.demoAt = 0; this.showMotion(); if (!on) this.stage?.rest(this.shown.definition); this.guidesDirty = this.uiDirty = true; this.wake(); }
	/** The seat whose body is being shown reacting, and what the ride is doing at this moment. */
	liveSeat: VehicleSeatId | null = null; livePhase = "";
	private liveAt = 0; private liveRide: RideSignals = { speed: 0, steer: 0, vertical: 0, turn: 0, tilt: 0, nose: 0 };
	showLife(seat: VehicleSeatId | null) {
		if (this.liveSeat === seat) return; if (seat) { this.setDemo(false); this.lookThrough(null); if (this.inside) this.lookInside(false); }
		this.stage?.stopLive(this.shown.definition); this.liveSeat = seat; this.liveAt = 0; this.livePhase = ""; this.showMotion(); this.guidesDirty = this.uiDirty = true; this.wake();
	}
	private playLife(dt: number) {
		const seat = this.definition.seats.find((x) => x.id === this.liveSeat), here = this.selection?.kind === "seat" && this.selection.ids[0] === this.liveSeat && this.area === "seats" && !this.drive && !this.home && !this.peek && !this.demo && !this.inside && !this.through;
		const phase = seat && here ? rideShow(this.liveAt += dt, this.liveRide) : null; if (!seat || !phase) { this.showLife(null); return; }
		if (phase !== this.livePhase) { this.livePhase = phase; this.uiDirty = true; } this.stage!.live(this.definition, seat, this.liveRide, dt); this.wake(1);
	}
	setBody(body: "solid" | "ghost" | "hidden") { if (!this.stage) return; this.stage.body = body; this.stage.veil(this.isolated); this.uiDirty = true; this.wake(); }
	get body() { return this.stage?.body ?? "solid"; }
	get stage3dHasLamps() { const { look } = this.shown.definition; return look.kind === "parts" ? look.parts.some((p) => p.signal) : look.kind === "glb" && !!look.signals; }
	/** Only the chosen pieces of the file, until asked again. */
	isolate(refs: string[] | null) { this.isolated = refs?.length ? new Set(refs) : null; this.stage?.veil(this.isolated); this.uiDirty = true; this.wake(); }
	redetectWheels() {
		const { wheels } = suggestRig(this.modelTree, this.definition.size);
		if (wheels.length) this.draft.edit((d) => { const found = wheels.map((w) => ({ ...w, style: "none" as const })); d.definition.wheels = d.definition.controller === "wheeled" && found.length < 3 ? withSupports(found, d.definition.size) : found; }); else this.ui?.toast("No encontré ruedas separadas en el modelo.");
		this.uiDirty = true;
	}
	private modelLoaded(error?: string) { this.wake(6); if (this.stage && (this.isolated || this.stage.body !== "solid")) this.stage.veil(this.isolated); if (error) this.ui?.toast(error); this.stage?.recut(); this.showMotion(); this.guidesDirty = this.uiDirty = true; }
	private setBusy(text: string) { this.busy = text; this.uiDirty = true; }

	// ---- save and share ----
	async refreshLibrary() {
		const user = getStoredAuth()?.user.id, owner = (p: PlatformPrefabDto) => p.ownerId ?? p.owner?.id;
		const [mine, published] = await Promise.allSettled([PrefabService.listPrefabs("mine", VEHICLE_CATEGORY), apiFetch<{ prefabs: PlatformPrefabDto[] }>(`/prefabs?scope=public&category=${encodeURIComponent(VEHICLE_CATEGORY)}`)]);
		this.library = mine.status === "fulfilled" ? mine.value.filter((p) => !owner(p) || owner(p) === "local_user" || owner(p) === user) : [];
		const ownIds = new Set(this.library.map((p) => p.id));
		// The server returns at most 100 published entries.
		this.publicLibrary = published.status === "fulfilled" ? published.value.prefabs.filter((p) => p.isPublished && !!owner(p) && owner(p) !== user && !ownIds.has(p.id)) : [];
		this.uiDirty = true;
	}
	async openPrefab(prefab: PlatformPrefabDto) {
		if (this.library.some((p) => p.id === prefab.id) && prefab.id === this.draft.document.prefabId && this.draft.dirty) { this.showHome(false); return; }
		if (!await this.letGo()) return;
		this.setBusy("Abriendo…");
		try { const document = await this.documentOf(prefab); this.home = false; this.targetId = null; this.load(document); }
		catch (error: any) { this.ui?.toast(error?.message || "No se pudo abrir."); } finally { this.setBusy(""); }
	}
	async save(asNew = false): Promise<PlatformPrefabDto | null> {
		this.previewLamp("head", false);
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
		const { userData: u } = object, [x, y, z] = this.definition.size, low = (o: { definition: VehicleDefinition }) => vehicleFloor(o.definition);
		// It keeps standing where it stood, however tall it is now.
		const lift = new THREE.Vector3(0, low(documentFrom(u)) - low(this.draft.document), 0).applyQuaternion(object.quaternion), pos = object.position.clone().add(lift);
		// In this order: a change of selection makes the recorder forget what it was told to expect.
		this.game.editorSelection?.clear?.("scene"); this.game.objectEdits?.expect?.([object]);
		this.game._loadSingleMapObject({ type: "motorbike", uuid: u.uuid, color: u.color ?? 0xffffff, originalScale: { x, y, z }, pos: { x: pos.x, y: pos.y, z: pos.z }, rot: { x: object.rotation.x, y: object.rotation.y, z: object.rotation.z }, texturePath: u.texturePath, logicProperties: vehicleProperties(this.draft.document), customName: u.customName, parentId: u.parentId, order: u.order, authorId: u.authorId, invisible: u.invisible, opacity: u.opacity });
		const made = this.game.sceneManager.scene.children.find((o: any) => o.userData.uuid === this.targetId);
		if (made) this.game.broadcastObjectUpdate(made);
		this.draft.markSaved(); if (close) this.close(); else this.uiDirty = true;
	}
	async exportPackage() {
		const { name, look } = this.definition, save = (text: string) => download(text, `${fileName(name)}.viper.json`, "application/json"), text = PrefabSerializer.exportToPackageJson(vehiclePayload(this.draft.document), "VIPER Vehicles Studio");
		if (look.kind !== "glb" || !look.assetId) { save(text); return; }
		const answer = await this.ui!.plan("Exportar el vehículo", "Se ve gracias a un modelo guardado en tu cuenta. Elegí si viaja con él.", [
			{ id: "whole", label: "Con el modelo", notes: ["Se abre en cualquier cuenta y en cualquier instalación de VIPER", "Quien lo reciba se queda con el archivo del modelo: compartilo solo si es tuyo o su licencia lo permite"] },
			{ id: "link", label: "Sin el modelo", notes: ["Pesa muy poco: usa el modelo guardado en tu cuenta", "Se ve en este mismo VIPER mientras no lo borres; en otra instalación, no"] }], "", ["Cancelar", "Exportar"]);
		if (!answer) return;
		try { this.setBusy("Exportando…"); save(answer.id === "whole" ? await withModel(text, await (await getAssetFileBlob(look.assetId)).arrayBuffer()) : text); } catch (error: any) { this.ui?.toast(error?.message || "No se pudo leer el modelo de tu cuenta."); } finally { this.setBusy(""); }
	}
	async exportModel() { this.setDemo(false); this.setBody("solid"); this.isolate(null); try { this.setBusy("Exportando…"); this.stage!.rest(this.definition); download(await vehicleGlb(this.stage!.visual!, this.definition.name, this.draft.document), `${fileName(this.definition.name)}.glb`, "model/gltf-binary"); } catch { this.ui?.toast("No se pudo exportar el modelo."); } finally { this.setBusy(""); } }

	// ---- test drive ----
	startDrive(spot?: string, trial?: VehicleDocument) {
		this.previewLamp("head", false);
		if (this.busy || (this.home && !trial && !this.peek && !this.drive)) return;
		if (this.opened) this.openTop(false);
		const document = trial ?? this.shown, own = !this.trial && !trial && !this.peek;
		const blocked = vehicleBlockers(document.definition)[0]; if (blocked) { this.ui!.toast(own ? blocked : `Todavía no se puede conducir. ${blocked}`); if (own) this.setArea("rig"); return; }
		this.setDemo(false); if (!own) { this.trial = document; this.tuning = false; }
		if (this.drive) { this.drive.start(document, spot); this.uiDirty = true; return; }
		this.lookThrough(null); this.pose = this.view3d!.pose; this.view3d!.close(); this.stage!.attach(null, "translate", "world", false);
		const scene = this.driveScene = new THREE.Scene(); scene.fog = new THREE.Fog("#a9cfe8", ...(VEHICLE_FAMILIES[document.definition.controller].medium === "land" ? [90, 260] : [220, 900]) as [number, number]);
		const sun = new THREE.DirectionalLight("#fff1d6", 2.5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 70 }); sun.shadow.normalBias = 0.04; sun.name = "sol";
		const sky = new THREE.HemisphereLight("#e6f3ff", "#6d7a55", 1.7); sky.name = "cielo"; scene.add(sky, sun, sun.target); this.setNight(this.night);
		this.lens!.up.set(0, 1, 0); this.lens!.near = 0.08; this.lens!.far = 1000;
		this.drive = new TestDrive(scene, this.lens!, this.game.sceneManager.renderer, this.game.character);
		this.drive.start(document, spot); if (this.night) this.drive.lightUp(); this.uiDirty = true;
	}
	/** Day or moonlight on the test track. After dark whoever drives finds the lights on. */
	setNight(night: boolean) {
		this.night = night; const scene = this.driveScene; if (!scene) return;
		const sun = scene.getObjectByName("sol") as THREE.DirectionalLight, sky = scene.getObjectByName("cielo") as THREE.HemisphereLight, air = night ? "#070b18" : "#a9cfe8";
		scene.background = new THREE.Color(air); scene.fog!.color.set(air);
		sun.color.set(night ? "#93aee0" : "#fff1d6"); sun.intensity = night ? 0.22 : 2.5; sky.color.set(night ? "#5468a0" : "#e6f3ff"); sky.groundColor.set(night ? "#10131c" : "#6d7a55"); sky.intensity = night ? 0.3 : 1.7;
		if (night) this.drive?.lightUp(); this.uiDirty = true; this.wake();
	}
	stopDrive() {
		if (!this.drive) return;
		this.canvas.style.cursor = ""; this.canvas.title = "";
		this.drive.dispose(); this.drive = null; this.trial = null;
		this.driveScene!.traverse((o: any) => { if (o.isLight) { o.shadow?.map?.dispose(); o.dispose?.(); } }); this.driveScene = null; this.down = null;
		if (this.lens) { this.lens.fov = 60; this.lens.near = 0.05; this.lens.far = 400; this.lens.updateProjectionMatrix(); }
		this.view3d?.open(this.pose ?? undefined); this.pose = null; this.refresh();
	}

	// ---- frame and keys ----
	/** Takes the frame over while open. The game's own loop skips its world, never its network. */
	frame(rawDt: number): boolean {
		if (!this.stage || !this.lens) return false;
		const dt = Math.min(0.25, rawDt), { renderer } = this.game.sceneManager;
		if (this.drive || this.awake > 0) this.game.sceneManager.updateAdaptiveRenderScale?.(rawDt);
		if (this.modelDirty || this.guidesDirty) this.wake();
		this.apply();
		if (this.uiDirty) { this.uiDirty = false; this.ui!.render(); this.prunePictures(); this.wake(); const insets = this.ui!.insets(), key = JSON.stringify(insets); if (key !== this.insets) { this.insets = key; this.game.sceneManager.setViewportInsets(insets); } }
		const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
		if (Math.abs(this.lens.aspect - aspect) > 0.001) { this.lens.aspect = aspect; this.lens.updateProjectionMatrix(); }
		if (this.drive) {
			this.drive.update(dt); this.wake(1);
			const at = this.drive.object?.position, sun = this.driveScene!.getObjectByName("sol") as THREE.DirectionalLight;
			if (at) { sun.target.position.copy(at); sun.position.copy(at).add(SUN); }
			const message = this.drive.message; if (message) this.ui!.toast(message);
			this.ui!.showDrive(this.drive.readout);
		} else if (this.home && !this.peek) return true;
		else if (this.through) this.lookFromRig();
		else { this.view3d!.update(dt); const { yaw, pitch } = this.view3d!.orientation; this.ui!.showOrientation(yaw, pitch, this.view3d!.view); }
		if (this.liveSeat) this.playLife(dt);
		if (this.demo && !this.drive) { this.stage.act(this.shown.definition, this.demoAt += dt, dt); this.wake(1); }
		else if (this.motionMoves) { this.stage.visual?.animate?.(dt, { speed: 0, maxSpeed: 10, grounded: true, ridden: true }); this.wake(1); }
		this.stage.grips.update(); this.ui!.labels(this.drive || this.home ? [] : this.stage.grips.places());
		// Nobody moves anything most of the time: the last picture stays and the graphics card rests.
		const seen = this.seen, { lens, canvas } = this, now = [canvas.width, canvas.height, lens.fov, ...lens.position.toArray(), ...lens.quaternion.toArray()];
		if (now.some((n, i) => Math.abs(n - (seen[i] ?? NaN)) > 1e-6 || Number.isNaN(seen[i] ?? NaN))) { this.seen = now; this.wake(); }
		if (this.awake > 0) { this.awake--; this.stillFor = 0; this.game.sceneManager.sharpen(false); }
		else if (this.stillFor < 0.25 && (this.stillFor += rawDt) >= 0.25) this.game.sceneManager.sharpen(true);
		else return true;
		this.seen[0] = canvas.width; this.seen[1] = canvas.height;
		const uncover = this.testDrive?.system.feedback.hideOwnHead();
		renderer.setRenderTarget(null); renderer.render(this.driveScene ?? this.stage.scene, this.lens); uncover?.();
		return true;
	}
	private lookFromRig() {
		const c = this.definition.cameras.find((x) => x.id === this.through), lens = this.lens!;
		if (!c) { this.lookThrough(null); return; }
		if (c.kind === "mount") { lens.position.set(...c.position); lens.rotation.set(c.pitch * Math.PI / 180, c.yaw * Math.PI / 180, 0, "YXZ"); }
		else { const away = Math.abs(c.position[2]), pitch = -c.pitch * Math.PI / 180, target = new THREE.Vector3(c.position[0], c.position[1], 0); lens.position.set(target.x, target.y + Math.sin(pitch) * away, Math.cos(pitch) * away); lens.lookAt(target); }
		const fov = this.hudShare ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(c.fov * Math.PI / 360) / this.hudShare)) : c.fov;
		if (lens.fov !== fov) { lens.fov = fov; lens.updateProjectionMatrix(); }
	}
	handleKey(event: KeyboardEvent): boolean {
		if (!this.active) return false;
		const { code } = event, command = event.ctrlKey || event.metaKey; if (code === "Tab") this.tabbing = true;
		const designer = hudDesignerKey(event); if (designer) return designer.used;
		if (this.ui!.handleKey(event)) return true;
		if (command && code === "KeyZ") { this.travel(!event.shiftKey); return true; }
		if (command && code === "KeyY") { this.travel(false); return true; }
		if (command && code === "KeyS") { if (!event.repeat) void this.save(); return true; }
		if (this.driving) {
			if (code === "Escape") { this.stopDrive(); return true; }
			if (!event.repeat) { if (code === "KeyR") { this.drive!.start(this.shown); this.uiDirty = true; return true; } if (code === "KeyH" && !this.trial) { this.setTuning(!this.tuning); return true; } if (code === "KeyC" || code === "Tab") { this.drive!.nextCamera(); return true; } if (code === "KeyG") { this.drive!.switchSeat(); return true; } if (code === "KeyT") { this.setNight(!this.night); return true; } }
			if (!command) this.drive!.key(code, true);
			return !command;
		}
		if (this.peek) { if (code === "Escape") { this.closePeek(); return true; } if (!command && code === "KeyP") { this.startDrive(); return true; } if (!command && code === "KeyF") { this.frameAll(); return true; } return !command && !["Tab", "Enter", "Space"].includes(code); }
		if (this.home) { if (code === "Escape") { this.showHome(false); return true; } return !command && code !== "Tab" && code !== "Enter" && code !== "Space"; }
		if (this.view3d!.flying && this.view3d!.handleKey(event)) return true;
		if (code === "Escape" && this.pointing) { this.point(null); return true; }
		if (this.motionKey(code, command)) return true;
		if (code === "Escape") { if (this.through) this.lookThrough(null); else if (this.selection) this.select(null); else void this.leave(); return true; }
		if (command && code === "KeyD") { this.duplicate(); return true; }
		if (command && code === "KeyG" && this.area === "design" && this.definition.look.kind === "parts") { if (!event.repeat) { if (event.shiftKey) this.ungroupSelection(); else this.groupSelection(); } return true; }
		if (code === "F2" && this.chosenGroup) { this.renameGroup(); return true; }
		if (!command && !event.repeat) {
			const tool = this.tools.find((t) => code === `Key${t.key}`); if (tool) { this.setTool(tool.id); return true; }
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
