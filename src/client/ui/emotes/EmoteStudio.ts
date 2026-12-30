/**
 * Emote studio: lets map creators build their own emotes and dances.
 *
 * - 3D viewport with the player's own skin: drag the hands, feet, head, chest and body handles
 *   to pose (two-segment IK bends elbows and knees on its own); orbit with the mouse.
 * - Key-pose timeline: add, duplicate, delete and drag poses in time; scrub and play.
 * - Motion styles with tuning (overshoot, bounces, weight, fps), per emote or per pose.
 * - Built-in emotes as templates; mirror, copy and paste poses; undo / redo.
 * - The map's B wheel: which emotes appear and in which order.
 *
 * Everything is stored in the map's `gameConfig.emotes` (see emoteConfig.ts) and sent to the room
 * like the rest of the game config. Nothing here touches the existing editors.
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { PolygonModelSkin } from "../../character/models/polygon/PolygonModelSkin";
import type { EmoteBend, EmoteClip, EmoteJoint, EmoteKey, EmoteStyle, EmoteStyleParams } from "../../character/emotes/emote.types";
import { EMOTE_BENDS, EMOTE_JOINTS, EMOTE_JOINT_LABELS, EMOTE_STYLES } from "../../character/emotes/emote.types";
import { DEFAULT_WHEEL_IDS, EMOTE_LIBRARY } from "../../character/emotes/EmoteLibrary";
import { STYLE_PARAM_RANGES, resolveStyleParams, styleEase } from "../../character/emotes/EmoteStyles";
import {
	EMOTE_CONFIG_LIMITS,
	findEmote,
	getMapEmotes,
	newCustomEmoteId,
	normalizeEmoteClip,
	normalizeMapEmotesConfig,
	setMapEmotes,
	type MapEmotesConfig,
} from "../../character/emotes/emoteConfig";
import { AXES, HIP, aimJoint, jointGroup, limbTip, mirrorKey, samplePose, solveLimb, sortedKeys, writePose, type Axis, type EmoteUsage } from "../../character/emotes/EmotePose";
import { deleteEmoteFromLibrary, getMap, listEmoteLibrary, listMaps, saveEmoteToLibrary, type LibraryEmote, type PlatformMap } from "../../platform/api";
import { getStoredAuth } from "../../platform/auth";
import { savePlatformMapForRoom } from "../../platform/mapRuntime";
import { trackEngine } from "../../platform/telemetry";
import { createVpIcon, type VpIconName } from "@viper/ui-engine/core";
import { createVpBadge, createVpButton, syncVpRange } from "@viper/ui-components";
import { EMOTE_ICON_IDS, EMOTE_ICON_LABELS, emoteIconId, emoteIconNode } from "../../character/emotes/emoteIcons";
import { EMOTE_CAMERA_EASES, EMOTE_CAMERA_LIMITS, sampleEmoteCamera, type EmoteCameraKey } from "../../character/emotes/EmoteCamera";
import { frameSubjects, type CameraShot } from "../../camera/CameraFraming";
import { CHARACTER_LIGHT_LOOKS, CHARACTER_LIGHT_LOOK_IDS, type CharacterLightLook } from "../../fx/characterLightLooks";

const DEG = 180 / Math.PI;

/** Studio preview shows every joint, the whole-body turn included (unset values are the neutral pose). */
const FULL_USAGE: EmoteUsage = {
	axes: new Map(EMOTE_JOINTS.map((j) => [j, [...AXES]] as [EmoteJoint, Axis[]])),
	lift: true,
	bends: [...EMOTE_BENDS],
};

type HandleKind = "handR" | "handL" | "footR" | "footL" | "head" | "torso" | "body";

const HANDLES: { kind: HandleKind; joint: EmoteJoint; color: number; label: string }[] = [
	{ kind: "handR", joint: "armR", color: 0x00d2ff, label: "Mano der." },
	{ kind: "handL", joint: "armL", color: 0x00d2ff, label: "Mano izq." },
	{ kind: "footR", joint: "legR", color: 0xffb020, label: "Pie der." },
	{ kind: "footL", joint: "legL", color: 0xffb020, label: "Pie izq." },
	{ kind: "head", joint: "head", color: 0xff5fa2, label: "Cabeza" },
	{ kind: "torso", joint: "torso", color: 0x5be37d, label: "Torso" },
	{ kind: "body", joint: "body", color: 0xffffff, label: "Cuerpo y altura" },
];

const LIMB_OF: Partial<Record<HandleKind, { bend: EmoteBend; isArm: boolean }>> = {
	handR: { bend: "elbowR", isArm: true },
	handL: { bend: "elbowL", isArm: true },
	footR: { bend: "kneeR", isArm: false },
	footL: { bend: "kneeL", isArm: false },
};

const HANDLE_PRIORITY: HandleKind[] = ["handR", "handL", "footR", "footL", "torso", "head", "body"];

const BEND_OF_JOINT: Partial<Record<EmoteJoint, EmoteBend>> = { armR: "elbowR", armL: "elbowL", legR: "kneeR", legL: "kneeL" };

/** Points the head and torso handles sit on, in their joint's own space. */
const HEAD_POINT = new THREE.Vector3(0, 0.225, 0.5);
const TORSO_POINT = new THREE.Vector3(0, 1.28, 0);
const BODY_POINT = new THREE.Vector3(0, 0.02, 0.38);



/** One color per motion style, used on the style cards, the pose chips and the timeline segments. */
const STYLE_COLORS: Record<EmoteStyle, string> = { smooth: "#38bdf8", cartoon: "#f472b6", elastic: "#a3e635", heavy: "#f59e0b", stopmotion: "#a78bfa" };

const STYLE_INFO: Record<EmoteStyle, string> = {
	smooth: "Suave: entra y sale de cada pose sin prisa.",
	cartoon: "Caricatura: toma impulso y se pasa un poco antes de llegar.",
	elastic: "Elástico: llega rebotando, como un resorte.",
	heavy: "Pesado: arranca lento y los brazos y la cabeza llegan tarde.",
	stopmotion: "Stop-motion: avanza a saltos, cuadro por cuadro.",
};

/** Same colors as the handles in the viewport. */
const JOINT_COLORS: Record<EmoteJoint, string> = { head: "#ff5fa2", torso: "#5be37d", armR: "#00d2ff", armL: "#00d2ff", legR: "#ffb020", legL: "#ffb020", body: "#e2e8f0" };

const JOINT_HELP: Record<EmoteJoint, string> = {
	head: "Arrastra el punto rosa para mirar hacia otro lado.",
	torso: "Inclina y gira el pecho con el punto verde.",
	armR: "Arrastra la mano: el codo se dobla solo.",
	armL: "Arrastra la mano: el codo se dobla solo.",
	legR: "Arrastra el pie: la rodilla se dobla sola.",
	legL: "Arrastra el pie: la rodilla se dobla sola.",
	body: "Sube, baja, inclina o gira todo el cuerpo.",
};

const LEGEND: { label: string; joints: EmoteJoint[]; color: string }[] = [
	{ label: "Manos", joints: ["armR", "armL"], color: "#00d2ff" },
	{ label: "Pies", joints: ["legR", "legL"], color: "#ffb020" },
	{ label: "Cabeza", joints: ["head"], color: "#ff5fa2" },
	{ label: "Torso", joints: ["torso"], color: "#5be37d" },
	{ label: "Cuerpo", joints: ["body"], color: "#e2e8f0" },
];

/** Front view of the character: its right side is on the viewer's left. */
const BODY_MAP: { joint: EmoteJoint; rect?: [number, number, number, number]; ellipse?: [number, number, number, number] }[] = [
	{ joint: "head", rect: [35, 3, 26, 25] },
	{ joint: "torso", rect: [31, 31, 34, 42] },
	{ joint: "armR", rect: [15, 31, 14, 42] },
	{ joint: "armL", rect: [67, 31, 14, 42] },
	{ joint: "legR", rect: [32, 76, 15, 46] },
	{ joint: "legL", rect: [49, 76, 15, 46] },
	{ joint: "body", ellipse: [48, 131, 36, 7] },
];

const EMOJI_CHOICES = ["👋", "👏", "🕺", "💃", "🤖", "😂", "👉", "🙇", "🙌", "🤔", "💪", "🏆", "😎", "🎉", "✨", "🔥", "❤️", "😍", "😭", "😡", "🤯", "🥳", "🤘", "✌️", "👍", "👎", "🙏", "🫶", "💥", "⭐", "🎵", "🎤", "🎸", "🥁", "⚽", "🏀", "🚀", "👑", "💀", "👻", "🐍", "🦖", "🐸", "🍕", "⚡", "🌈", "🧊", "🎯"];

const CAMERA_VIEWS: { id: string; label: string; pos: [number, number, number] }[] = [
	{ id: "front", label: "Frente", pos: [0, 1.3, 4.2] },
	{ id: "three", label: "3/4", pos: [2.1, 1.6, 3.6] },
	{ id: "side", label: "Lado", pos: [4.2, 1.3, 0] },
];
const STUDIO_TARGET = new THREE.Vector3(0, 0.95, 0);

const GUIDE_KEY = "viper.emoteStudio.guideSeen";
const COLLAPSE_KEY = "viper.emoteStudio.collapsed";

/** Folded inspector sections; by default the number sliders start folded (posing is done by dragging). */
function readCollapsed(): string[] {
	try {
		const raw = localStorage.getItem(COLLAPSE_KEY);
		const list = raw ? JSON.parse(raw) : ["fine"];
		return Array.isArray(list) ? list.filter((v): v is string => typeof v === "string") : ["fine"];
	} catch {
		return ["fine"];
	}
}

function writeCollapsed(list: string[]) {
	try {
		localStorage.setItem(COLLAPSE_KEY, JSON.stringify(list));
	} catch {
		// Ignore: folding just is not remembered.
	}
}

type SideTab = "mine" | "wheel" | "library" | "templates" | "import";
const SIDE_TABS: [SideTab, VpIconName, string][] = [
	["mine", "sparkles", "Emotes"],
	["wheel", "disc", "Rueda"],
	["library", "briefcase", "Biblioteca"],
	["templates", "book", "Plantillas"],
	["import", "download", "Importar"],
];

interface UndoEntry {
	config: string;
	clipId: string | null;
	keyIndex: number;
}

export class EmoteStudio {
	private game: any;
	private root: HTMLDivElement;
	private sideEl!: HTMLDivElement;
	private inspectorEl!: HTMLDivElement;
	private viewEl!: HTMLDivElement;
	private trackEl!: HTMLDivElement;
	private rulerEl!: HTMLDivElement;
	private timeEl!: HTMLDivElement;
	private playBtn!: HTMLButtonElement;
	private loopBtn!: HTMLButtonElement;
	private statusEl!: HTMLDivElement;
	private subEl!: HTMLDivElement;
	private viewSegEl!: HTMLDivElement;
	private badgeEl!: HTMLDivElement;
	private legendEl!: HTMLDivElement;
	private tipEl!: HTMLDivElement;
	private sideTab: SideTab = "mine";
	private emojiOpen = false;
	private view: string | null = "three";
	private camTween: { from: THREE.Vector3; to: THREE.Vector3; fromTarget: THREE.Vector3; t: number } | null = null;
	private shadow: THREE.Mesh | null = null;
	private scrubbing: number | null = null;
	/** Last pose drawn in the viewport (handles follow it, also between two poses). */
	private lastPose: ReturnType<typeof samplePose> | null = null;
	/** Inspector sections the creator folded (remembered between sessions). */
	private collapsed = new Set<string>(readCollapsed());
	private guideEl!: HTMLDivElement;
	private dialogEl: HTMLDivElement | null = null;
	/** Pose selected during the current scrub, to re-render the panels only when it changes. */
	private scrubKey: EmoteKey | null | undefined = undefined;
	private undoBtn!: HTMLButtonElement;
	private redoBtn!: HTMLButtonElement;
	/** Cinematic camera: look through the emote's camera (on) or move freely to set up a shot (off). */
	private cameraView = false;
	private selectedCamKey: EmoteCameraKey | null = null;
	/** Height of the studio character, the unit of the emote camera's character space. */
	private studioHeight = 1.9;

	private renderer: THREE.WebGLRenderer | null = null;
	private scene = new THREE.Scene();
	private defaultStudioLights: THREE.Light[] = [];
	private presentationLights: THREE.Light[] = [];
	private presentationTexture: THREE.CanvasTexture | null = null;
	private camera = new THREE.PerspectiveCamera(38, 1, 0.05, 50);
	private controls: OrbitControls | null = null;
	private skin: any = null;
	private handles = new Map<HandleKind, THREE.Mesh>();
	private raycaster = new THREE.Raycaster();
	private resizeObserver: ResizeObserver | null = null;
	private frame = 0;
	private lastTime = 0;

	private config: MapEmotesConfig = { version: 1, clips: [] };
	/** "Importar de otro mapa": maps the account can read (published or own), loaded on first render. */
	private importMaps: PlatformMap[] | null = null;
	private importState: "idle" | "loading" | "error" = "idle";
	private importSource: { slug: string; name: string; clips: EmoteClip[] } | null = null;
	/** Personal library (account-wide), loaded the first time its tab is shown. */
	private library: LibraryEmote[] | null = null;
	private libraryState: "idle" | "loading" | "saving" | "error" = "idle";
	private libraryError = "";
	private clipId: string | null = null;
	private selectedKey: EmoteKey | null = null;
	private selectedJoint: EmoteJoint = "armR";
	private playhead = 0;
	private playing = false;
	private clipboard: EmoteKey | null = null;
	private undoStack: UndoEntry[] = [];
	private redoStack: UndoEntry[] = [];
	private dragging: { kind: HandleKind; plane: THREE.Plane; startY: number; startLift: number } | null = null;
	/** "Pies fijos": changing the height bends the knees so the feet stay where they were. */
	private plantFeet = true;
	private plantRef: { R: THREE.Vector3; L: THREE.Vector3 } | null = null;
	private keyDrag: { key: EmoteKey; pointerId: number } | null = null;
	private syncTimer = 0;
	private unsaved = false;
	isOpen = false;

	private keyHandler = (e: KeyboardEvent) => this.onKey(e);

	constructor(game: any) {
		this.game = game;
		this.root = document.createElement("div");
		this.root.id = "emote-studio";
		this.buildLayout();
		document.body.appendChild(this.root);
	}

	// ---------------------------------------------------------------------
	// Open / close
	// ---------------------------------------------------------------------

	open(clipId?: string) {
		if (!this.isOpen) {
			this.isOpen = true;
			this.root.classList.add("open");
			document.exitPointerLock?.();
			if (this.game) this.game.activeEmoteOverlay = this;
			if (this.game?.interaction) this.game.interaction.sync();
			else if (this.game?.cameraController) this.game.cameraController.isUIOpen = true;
			document.addEventListener("keydown", this.keyHandler, true);
			document.addEventListener("keyup", this.blockKey, true);
			this.config = structuredClone(getMapEmotes(this.game));
			// The map list is read again on every open, so new or newly published maps show up.
			this.importMaps = null;
			this.importSource = null;
			this.importState = "idle";
			this.library = null;
			this.libraryState = "idle";
			this.undoStack = [];
			this.redoStack = [];
			this.ensureViewport();
			let seen = false;
			try {
				seen = localStorage.getItem(GUIDE_KEY) === "1";
			} catch {
				// Storage blocked: show the guide.
			}
			this.showGuide(!seen);
			this.lastTime = performance.now();
			this.frame = requestAnimationFrame(this.tick);
		}
		const target = (clipId && this.config.clips.find((c) => c.id === clipId)) || this.config.clips[0] || null;
		this.selectClip(target ? target.id : null);
	}

	close() {
		if (!this.isOpen) return;
		this.flushSync();
		this.isOpen = false;
		this.playing = false;
		this.root.classList.remove("open");
		if (this.game?.activeEmoteOverlay === this) this.game.activeEmoteOverlay = null;
		if (this.game?.interaction) this.game.interaction.sync();
		else if (this.game?.cameraController) this.game.cameraController.isUIOpen = false;
		document.removeEventListener("keydown", this.keyHandler, true);
		document.removeEventListener("keyup", this.blockKey, true);
		cancelAnimationFrame(this.frame);
	}

	/** Escape through InteractionCoordinator closes the studio. */
	hide() {
		this.close();
	}

	/** Esc: closes the dialog or the guide first; with unsaved changes it asks before leaving. */
	onEscape() {
		if (this.dialogEl) {
			this.dialogEl.remove();
			this.dialogEl = null;
		} else if (this.guideEl?.classList.contains("open")) this.showGuide(false);
		else this.requestClose();
	}

	dispose() {
		this.close();
		this.resizeObserver?.disconnect();
		this.controls?.dispose();
		this.skin?.model?.traverse((child: any) => {
			child.geometry?.dispose?.();
			const mats = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
			mats.forEach((m: any) => m.dispose?.());
		});
		for (const handle of this.handles.values()) {
			handle.geometry.dispose();
			(handle.material as THREE.Material).dispose();
		}
		this.renderer?.dispose();
		this.presentationTexture?.dispose();
		this.renderer?.forceContextLoss();
		this.renderer = null;
		this.root.remove();
	}

	// ---------------------------------------------------------------------
	// Layout
	// ---------------------------------------------------------------------

	private buildLayout() {
		const top = el("div", "es-top");
		const brand = el("div", "es-brand");
		const titles = el("div");
		this.subEl = el("div", "es-sub", "");
		titles.append(el("div", "es-title", "Estudio de emotes"), this.subEl);
		const logo = el("div", "es-logo vp-panel");
		logo.append(createVpIcon("sparkles", { size: 22 }));
		brand.append(logo, titles);
		this.undoBtn = ibutton("undo", "", () => this.undo(), "icon");
		this.undoBtn.title = "Deshacer (Ctrl+Z)";
		this.redoBtn = ibutton("redo", "", () => this.redo(), "icon");
		this.redoBtn.title = "Rehacer (Ctrl+Y)";
		this.statusEl = el("div", "es-status");
		this.statusEl.setAttribute("role", "status");
		this.setStatus("Todo guardado", "success");
		const test = ibutton("user", "Probar en mi personaje", () => this.testInGame(), "ghost");
		const save = ibutton("save", "Guardar en el mapa", () => void this.saveToPlatform(), "primary");
		const closeBtn = ibutton("close", "", () => this.requestClose(), "icon");
		closeBtn.title = "Cerrar (Esc)";
		const help = ibutton("help", "Ayuda", () => this.showGuide(!this.guideEl.classList.contains("open")), "ghost");
		help.title = "Cómo se hace un emote";
		top.append(brand, el("div", "es-sep"), this.undoBtn, this.redoBtn, help, el("div", "es-spacer"), this.statusEl, test, save, closeBtn);

		const body = el("div", "es-body");
		this.sideEl = el("div", "es-side");
		this.viewEl = el("div", "es-view");
		this.inspectorEl = el("div", "es-inspector");

		// Viewport overlays: how to pose, camera views, what is being edited, and the handle colors.
		const tl = el("div", "es-ov tl");
		tl.append(createVpBadge({ text: "Arrastra los puntos para posar · fondo: girar · rueda: zoom", size: "compact" }));
		const tr = el("div", "es-ov tr");
		this.viewSegEl = el("div", "es-seg vp-tabs");
		for (const view of CAMERA_VIEWS) {
			const b = plain(view.label, () => this.setView(view.id), "vp-tab");
			b.dataset.view = view.id;
			b.title = `Vista: ${view.label}`;
			this.viewSegEl.append(b);
		}
		tr.append(this.viewSegEl);
		const tc = el("div", "es-ov tc");
		this.badgeEl = el("div", "es-badge");
		tc.append(this.badgeEl);
		this.legendEl = el("div", "es-ov bl es-legend");
		this.tipEl = el("div", "es-tip");
		this.guideEl = this.buildGuide();
		this.viewEl.append(tl, tr, tc, this.legendEl, this.tipEl, this.guideEl);
		body.append(this.sideEl, this.viewEl, this.inspectorEl);

		const timeline = el("div", "es-timeline");
		const transport = el("div", "es-transport");
		this.playBtn = createVpButton({
			className: "es-play", variant: "accent", size: "sm", onClick: () => this.togglePlay(),
		});
		const rewind = ibutton("prev", "", () => this.setPlayhead(0, true), "icon");
		rewind.title = "Al principio";
		this.loopBtn = ibutton("repeat", "", () => this.toggleLoop(), "icon es-loop");
		this.loopBtn.title = "En bucle";
		this.timeEl = el("div", "es-time", "—");
		transport.append(this.playBtn, rewind, this.loopBtn, this.timeEl);

		const wrap = el("div", "es-trackwrap");
		this.rulerEl = el("div", "es-ruler");
		const lane = el("div", "es-lane");
		this.trackEl = el("div", "es-track");
		lane.append(this.trackEl);
		wrap.append(this.rulerEl, lane);
		this.trackEl.title = "Clic o arrastre: ir a otro momento · Doble clic: pose nueva ahí";
		this.trackEl.addEventListener("dblclick", (e) => {
			if ((e.target as HTMLElement).dataset.keyIndex !== undefined) return;
			this.setPlayhead(this.trackTime(e as unknown as PointerEvent), true);
			this.addKeyAtPlayhead();
		});
		for (const target of [this.trackEl, this.rulerEl]) {
			target.addEventListener("pointerdown", (e) => this.onTrackDown(e));
			target.addEventListener("pointermove", (e) => this.onTrackMove(e));
			target.addEventListener("pointerup", (e) => this.onTrackUp(e));
			target.addEventListener("pointercancel", (e) => this.onTrackUp(e));
		}

		const actions = el("div", "es-key-actions");
		const addKey = createVpButton({
			icon: "add", label: "Pose", variant: "accent", size: "sm",
			title: "Añadir una pose donde está la línea roja",
			onClick: () => this.addKeyAtPlayhead(),
		});
		const dupKey = ibutton("copy", "Duplicar", () => this.duplicateKey());
		dupKey.title = "Copiar la pose elegida un poco más adelante";
		const delKey = ibutton("delete", "Borrar", () => this.deleteKey(), "danger");
		delKey.title = "Borrar la pose elegida";
		actions.append(addKey, dupKey, delKey);
		timeline.append(transport, wrap, actions);

		this.root.append(top, body, timeline);
	}

	private buildGuide(): HTMLDivElement {
		const guide = el("div", "es-guide vp-surface");
		const head = el("div", "es-guide-head");
		head.append(el("div", "es-guide-title", "Cómo hacer un emote"), ibutton("check", "Entendido", () => this.showGuide(false), "primary"));
		const steps: [string, string][] = [
			["Posa", "Arrastra los puntos de colores del muñeco."],
			["Avanza en el tiempo", "Clic en la línea de tiempo y vuelve a posar: ahí nace otra pose."],
			["Mira y prueba", "Dale a Reproducir, elige un estilo y pruébalo en tu personaje."],
		];
		const list = el("div", "es-guide-steps");
		steps.forEach(([title, text], i) => {
			const step = el("div", "es-guide-step");
			const body = el("div");
			body.append(el("b", "", title), el("span", "", text));
			step.append(el("i", "", String(i + 1)), body);
			list.append(step);
		});
		guide.append(head, list);
		return guide;
	}

	private showGuide(show: boolean) {
		this.guideEl.classList.toggle("open", show);
		if (!show) {
			try {
				localStorage.setItem(GUIDE_KEY, "1");
			} catch {
				// Private mode: the guide shows again next time.
			}
		}
	}

	/** Close button and Esc: ask first when the map has emote changes that were not saved. */
	private requestClose() {
		if (!this.unsaved || this.dialogEl) {
			this.close();
			return;
		}
		const back = el("div", "es-dialog-back");
		const dialog = el("div", "es-dialog vp-modal");
		dialog.setAttribute("role", "alertdialog");
		dialog.setAttribute("aria-modal", "true");
		dialog.setAttribute("aria-label", "¿Guardar antes de salir?");
		dialog.append(
			el("div", "es-dialog-title", "¿Guardar antes de salir?"),
			el("div", "es-note", "Tus emotes ya están en este mapa, pero todavía no se guardaron. Si sales sin guardar, se pierden al recargar el mapa."),
		);
		const actions = el("div", "es-dialog-actions");
		const done = () => {
			back.remove();
			this.dialogEl = null;
		};
		actions.append(
			button("Seguir editando", done, "ghost"),
			button("Salir sin guardar", () => {
				done();
				this.close();
			}, "danger"),
			ibutton("save", "Guardar y salir", async () => {
				done();
				await this.saveToPlatform();
				if (!this.unsaved) this.close();
			}, "primary"),
		);
		dialog.append(actions);
		back.append(dialog);
		back.addEventListener("pointerdown", (e) => {
			if (e.target === back) done();
		});
		this.dialogEl = back;
		this.root.append(back);
	}

	/** The pose under the playhead becomes the edited one; between two poses nothing is selected. */
	private syncKeyToPlayhead() {
		const clip = this.clip;
		if (!clip) return;
		let key = clip.keys.find((k) => Math.abs(k.t - this.playhead) < 0.005) ?? null;
		if (key && key === this.loopCloser(clip)) {
			key = this.keysOf(clip)[0];
			this.playhead = key.t;
			this.renderPlayhead();
		}
		if (key === this.selectedKey) return;
		this.selectedKey = key;
		this.renderInspector();
		this.renderTimeline();
	}

	private toggleLoop() {
		const clip = this.clip;
		if (!clip) return;
		const on = !clip.loop;
		this.editClip((c) => (c.loop = on), true);
		if (on) this.setStatus("En bucle: el final vuelve solo a la pose 1");
	}

	private setView(id: string) {
		const view = CAMERA_VIEWS.find((v) => v.id === id);
		if (!view || !this.controls) return;
		this.view = id;
		this.camTween = { from: this.camera.position.clone(), to: new THREE.Vector3(...view.pos), fromTarget: this.controls.target.clone(), t: 0 };
		this.renderViewSeg();
	}

	private renderViewSeg() {
		this.viewSegEl.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
			const selected = b.dataset.view === this.view;
			b.classList.toggle("is-active", selected);
			b.setAttribute("aria-pressed", String(selected));
		});
	}

	private ensureViewport() {
		if (this.renderer) return;
		// Transparent canvas: the gradient behind it is the studio backdrop.
		const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
		renderer.setClearColor(0x000000, 0);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		renderer.outputColorSpace = THREE.SRGBColorSpace;
		this.renderer = renderer;
		this.viewEl.prepend(renderer.domElement);

		this.scene.background = null;
		const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x141a24, 1.25);
		this.scene.add(hemi);
		const sun = new THREE.DirectionalLight(0xffffff, 1.7);
		sun.position.set(2, 4, 3);
		this.scene.add(sun);
		const rim = new THREE.DirectionalLight(0x5fe0ff, 1.1);
		rim.position.set(-2.5, 2.2, -3);
		this.scene.add(rim);
		this.defaultStudioLights = [hemi, sun, rim];

		// Stage: a round floor that fades out, a soft grid, an accent ring and a contact shadow.
		const floor = new THREE.Mesh(new THREE.CircleGeometry(2.6, 64), new THREE.MeshBasicMaterial({ map: radialTexture(["rgba(56,74,104,0.55)", "rgba(28,38,56,0.35)", "rgba(10,14,20,0)"]), transparent: true, depthWrite: false }));
		floor.rotation.x = -Math.PI / 2;
		this.scene.add(floor);
		const grid = new THREE.GridHelper(5, 20, 0x3a4a62, 0x223044);
		const gridMat = grid.material as THREE.Material;
		gridMat.transparent = true;
		gridMat.opacity = 0.35;
		gridMat.depthWrite = false;
		grid.position.y = 0.001;
		this.scene.add(grid);
		const ring = new THREE.Mesh(new THREE.RingGeometry(0.74, 0.77, 72), new THREE.MeshBasicMaterial({ color: 0x00d2ff, transparent: true, opacity: 0.45, depthWrite: false }));
		ring.rotation.x = -Math.PI / 2;
		ring.position.y = 0.003;
		this.scene.add(ring);
		const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 40), new THREE.MeshBasicMaterial({ map: radialTexture(["rgba(0,0,0,0.6)", "rgba(0,0,0,0.25)", "rgba(0,0,0,0)"]), transparent: true, depthWrite: false }));
		shadow.rotation.x = -Math.PI / 2;
		shadow.position.y = 0.004;
		this.scene.add(shadow);
		this.shadow = shadow;

		this.camera.position.set(...CAMERA_VIEWS.find((v) => v.id === this.view)!.pos);
		const controls = new OrbitControls(this.camera, renderer.domElement);
		controls.target.copy(STUDIO_TARGET);
		controls.enableDamping = true;
		controls.minDistance = 1.2;
		controls.maxDistance = 8;
		controls.update();
		// Orbiting by hand leaves the preset views.
		controls.addEventListener("start", () => {
			this.camTween = null;
			if (this.cameraView) {
				this.cameraView = false;
				this.renderInspector();
			}
			if (this.view) {
				this.view = null;
				this.renderViewSeg();
			}
		});
		this.controls = controls;
		this.renderViewSeg();

		const skin = new PolygonModelSkin(this.scene, false);
		skin.setVisible(true);
		const url = this.game?.character?.polygonModelSkin?.skinUrl || skin.skinUrl;
		skin.applySkinTexture(url);
		if (skin.model) skin.model.rotation.y = 0;
		this.skin = skin;
		if (skin.model) {
			const size = new THREE.Box3().setFromObject(skin.model).getSize(new THREE.Vector3());
			if (size.y > 0.5 && size.y < 5) this.studioHeight = size.y;
		}

		for (const h of HANDLES) {
			const mesh = new THREE.Mesh(
				new THREE.SphereGeometry(h.kind === "body" ? 0.07 : 0.055, 16, 12),
				new THREE.MeshBasicMaterial({ color: h.color, depthTest: false, transparent: true, opacity: 0.9 }),
			);
			// Hands and feet draw over the head and torso dots, so a hand near the face stays visible.
			mesh.renderOrder = LIMB_OF[h.kind] ? 1001 : 999;
			mesh.userData.kind = h.kind;
			this.scene.add(mesh);
			this.handles.set(h.kind, mesh);
		}

		const canvas = renderer.domElement;
		canvas.addEventListener("pointerdown", (e) => this.onViewDown(e));
		canvas.addEventListener("pointermove", (e) => this.onViewMove(e));
		canvas.addEventListener("pointerup", (e) => this.onViewUp(e));
		canvas.addEventListener("pointercancel", (e) => this.onViewUp(e));
		canvas.addEventListener("pointerleave", (e) => this.showTip(null, e));

		this.resizeObserver = new ResizeObserver(() => this.resize());
		this.resizeObserver.observe(this.viewEl);
		this.resize();
	}

	private resize() {
		if (!this.renderer) return;
		const w = Math.max(1, this.viewEl.clientWidth);
		const h = Math.max(1, this.viewEl.clientHeight);
		this.renderer.setSize(w, h, false);
		this.camera.aspect = w / h;
		this.camera.updateProjectionMatrix();
	}

	// ---------------------------------------------------------------------
	// Data helpers
	// ---------------------------------------------------------------------

	private get clip(): EmoteClip | null {
		return this.config.clips.find((c) => c.id === this.clipId) || null;
	}

	private keysOf(clip: EmoteClip) {
		clip.keys.sort((a, b) => a.t - b.t);
		return clip.keys;
	}

	private snapshot(): UndoEntry {
		const clip = this.clip;
		return {
			config: JSON.stringify(this.config),
			clipId: this.clipId,
			keyIndex: clip && this.selectedKey ? this.keysOf(clip).indexOf(this.selectedKey) : -1,
		};
	}

	/** Call before every change. */
	private pushUndo() {
		this.undoStack.push(this.snapshot());
		if (this.undoStack.length > 80) this.undoStack.shift();
		this.redoStack = [];
		this.updateUndoButtons();
	}

	private restore(entry: UndoEntry) {
		this.selectedCamKey = null;
		this.config = JSON.parse(entry.config);
		this.clipId = entry.clipId;
		const clip = this.clip;
		this.selectedKey = clip ? this.keysOf(clip)[entry.keyIndex] || clip.keys[0] || null : null;
		this.commit();
		this.renderAll();
	}

	private undo() {
		const entry = this.undoStack.pop();
		if (!entry) return;
		this.redoStack.push(this.snapshot());
		this.restore(entry);
	}

	private redo() {
		const entry = this.redoStack.pop();
		if (!entry) return;
		this.undoStack.push(this.snapshot());
		this.restore(entry);
	}

	private updateUndoButtons() {
		this.undoBtn.disabled = this.undoStack.length === 0;
		this.redoBtn.disabled = this.redoStack.length === 0;
	}

	/** Writes the working copy into the map config and schedules a room sync. */
	private commit() {
		this.closeLoop();
		setMapEmotes(this.game, this.config);
		this.unsaved = true;
		this.setStatus("Cambios sin guardar en el mapa");
		window.clearTimeout(this.syncTimer);
		this.syncTimer = window.setTimeout(() => this.flushSync(), 500);
	}

	/**
	 * Looping emotes close on their own: a pose sitting at the very end is kept equal to pose 1,
	 * so the loop never snaps. Without a pose at the end, the player already blends back to pose 1.
	 */
	private closeLoop() {
		const clip = this.clip;
		const closer = clip ? this.loopCloser(clip) : null;
		if (!clip || !closer) return;
		const first = this.keysOf(clip)[0];
		replaceKeyContents(closer, { ...structuredClone(first), t: closer.t, style: undefined });
	}

	/** The pose at the end of a looping emote, which mirrors pose 1 (null when there is none). */
	private loopCloser(clip: EmoteClip): EmoteKey | null {
		if (!clip.loop) return null;
		const keys = this.keysOf(clip);
		const last = keys[keys.length - 1];
		return keys.length >= 2 && last.t >= clip.duration - 0.005 ? last : null;
	}

	private flushSync() {
		window.clearTimeout(this.syncTimer);
		this.syncTimer = 0;
		const panel = this.game?.constructionMenu?.gameConfigPanel;
		if (panel && typeof panel.syncConfig === "function") panel.syncConfig();
	}

	private setStatus(text: string, tone: "success" | "warning" | "danger" | "muted" | "accent" = this.unsaved ? "warning" : "muted") {
		const icons = { success: "checkCircle", warning: "warning", danger: "error", muted: "info", accent: "save" } as const;
		this.statusEl.replaceChildren(createVpBadge({ text, tone, icon: icons[tone] }));
		this.statusEl.dataset.state = this.unsaved ? "dirty" : "clean";
	}

	// ---------------------------------------------------------------------
	// Clip list actions
	// ---------------------------------------------------------------------

	private selectClip(id: string | null) {
		this.clipId = id;
		const clip = this.clip;
		this.selectedKey = clip ? this.keysOf(clip)[0] || null : null;
		this.playhead = this.selectedKey?.t ?? 0;
		this.playing = false;
		this.renderAll();
	}

	private createClip(from?: EmoteClip) {
		if (this.config.clips.length >= EMOTE_CONFIG_LIMITS.maxClips) {
			this.setStatus(`Máximo ${EMOTE_CONFIG_LIMITS.maxClips} emotes por mapa`);
			return;
		}
		this.pushUndo();
		const id = this.addClip(from, from ? `${from.name} (mío)` : undefined);
		this.commit();
		this.selectClip(id);
	}

	/** Copies emotes from another map, under new ids, as one undo step. */
	private importClips(clips: EmoteClip[], mapName: string) {
		const room = EMOTE_CONFIG_LIMITS.maxClips - this.config.clips.length;
		if (room <= 0) {
			this.setStatus(`Máximo ${EMOTE_CONFIG_LIMITS.maxClips} emotes por mapa`);
			return;
		}
		this.pushUndo();
		const ids = clips.slice(0, room).map((clip) => this.addClip(clip, clip.name));
		this.commit();
		this.selectClip(ids[0] ?? null);
		const skipped = clips.length - ids.length;
		this.setStatus(`${ids.length === 1 ? "Importado 1 emote" : `Importados ${ids.length} emotes`} de "${mapName}"${skipped > 0 ? ` (${skipped} no cupieron)` : ""}. Falta guardar.`);
	}

	/** Adds a copy of `from` (or a starter emote) with a fresh id; the caller handles undo and commit. */
	private addClip(from?: EmoteClip, name?: string): string {
		const id = newCustomEmoteId([...EMOTE_LIBRARY.map((c) => c.id), ...this.config.clips.map((c) => c.id)]);
		const clip: EmoteClip = from
			? { ...structuredClone(from), id, name: (name ?? from.name).slice(0, EMOTE_CONFIG_LIMITS.maxName), builtin: undefined }
			: { id, name: "Nuevo emote", icon: "i:shine", duration: 1.5, loop: false, style: "cartoon", keys: [{ t: 0, joints: {} }, { t: 0.75, joints: { armR: { z: -2.4 } } }, { t: 1.5, joints: {} }] };
		delete clip.builtin;
		this.config.clips.push(clip);
		// New emotes go on the wheel right away so the creator can try them.
		const wheel = this.currentWheel();
		if (!wheel.includes(id) && wheel.length < EMOTE_CONFIG_LIMITS.maxWheel) this.config.wheel = [...wheel, id];
		return id;
	}

	private async loadImportMaps() {
		this.importState = "loading";
		try {
			const own = String(this.game?.roomId ?? "");
			const maps = await listMaps("all");
			this.importMaps = maps.filter((m) => m.slug !== own && m.id !== own);
			this.importState = "idle";
		} catch {
			this.importState = "error";
		}
		if (this.isOpen) this.renderSide();
	}

	private async pickImportMap(slug: string) {
		if (!slug) {
			this.importSource = null;
			this.renderSide();
			return;
		}
		const name = this.importMaps?.find((m) => m.slug === slug)?.name ?? slug;
		this.importSource = { slug, name, clips: [] };
		this.importState = "loading";
		this.renderSide();
		try {
			const map = await getMap(slug);
			const data = map.currentVersion?.data as { gameConfig?: { emotes?: unknown } } | null | undefined;
			// Same clamp as any map load: whatever the other map holds is validated before it is shown.
			const clips = normalizeMapEmotesConfig(data?.gameConfig?.emotes).clips;
			if (this.importSource?.slug === slug) this.importSource = { slug, name: map.name || name, clips };
			this.importState = "idle";
		} catch {
			this.importState = "error";
		}
		if (this.isOpen) this.renderSide();
	}

	// --- Personal library ------------------------------------------------

	private async loadLibrary() {
		this.libraryState = "loading";
		try {
			this.library = await listEmoteLibrary();
			this.libraryState = "idle";
		} catch (err: any) {
			this.libraryState = "error";
			this.libraryError = err?.message || String(err);
		}
		if (this.isOpen && this.sideTab === "library") this.renderSide();
	}

	/** Copy of the selected emote into the account; the same name updates the stored copy. */
	private async saveToLibrary() {
		const clip = this.clip;
		if (!clip) return;
		if (!getStoredAuth()) {
			this.setStatus("Inicia sesión para usar tu biblioteca de emotes");
			return;
		}
		this.closeLoop();
		this.setStatus(`Guardando "${clip.name}" en tu biblioteca…`);
		try {
			const saved = await saveEmoteToLibrary(structuredClone(clip));
			const rest = (this.library ?? []).filter((item) => item.id !== saved.id);
			this.library = [saved, ...rest];
			this.setStatus(saved.updated ? `"${saved.name}" actualizado en tu biblioteca` : `"${saved.name}" guardado en tu biblioteca`);
		} catch (err: any) {
			this.setStatus(`No se pudo guardar en la biblioteca: ${err?.message || err}`, "danger");
		}
		if (this.sideTab === "library") this.renderSide();
	}

	private bringFromLibrary(items: LibraryEmote[]) {
		const clips = items.map((item) => normalizeEmoteClip(item.clip)).filter((c): c is EmoteClip => !!c);
		if (!clips.length) {
			this.setStatus("Ese emote de la biblioteca no se pudo leer");
			return;
		}
		this.importClips(clips, "tu biblioteca");
	}

	private async removeFromLibrary(item: LibraryEmote) {
		if (!window.confirm(`¿Borrar "${item.name}" de tu biblioteca? Los mapas donde ya lo usaste no cambian.`)) return;
		try {
			await deleteEmoteFromLibrary(item.id);
			this.library = (this.library ?? []).filter((i) => i.id !== item.id);
			this.setStatus(`"${item.name}" borrado de tu biblioteca`);
		} catch (err: any) {
			this.setStatus(`No se pudo borrar: ${err?.message || err}`, "danger");
		}
		this.renderSide();
	}

	private renderLibrary(): HTMLElement {
		const box = el("div");
		box.append(heading("Mi biblioteca", this.library ? `${this.library.length}/100` : ""));
		const note = el("div", "es-note", "Tus emotes guardados en tu cuenta. Tráelos a cualquier mapa tuyo; cada mapa recibe su propia copia.");
		note.style.marginBottom = "10px";
		box.append(note);
		if (!getStoredAuth()) {
			box.append(el("div", "es-note", "Inicia sesión para guardar emotes en tu cuenta."));
			return box;
		}
		const clip = this.clip;
		if (clip) {
			const keep = ibutton("briefcase", `Guardar "${clip.name}" aquí`, () => void this.saveToLibrary(), "primary");
			keep.style.width = "100%";
			keep.style.marginBottom = "12px";
			keep.title = "Si ya tienes uno con ese nombre, se actualiza";
			box.append(keep);
		}
		if (this.library === null) {
			if (this.libraryState === "idle") void this.loadLibrary();
			box.append(el("div", "es-note", this.libraryState === "error" ? `No se pudo cargar tu biblioteca: ${this.libraryError}` : "Cargando tu biblioteca…"));
			return box;
		}
		if (!this.library.length) {
			box.append(el("div", "es-note", "Todavía no guardaste ningún emote. Elige uno y pulsa el botón de arriba."));
			return box;
		}
		const list = el("div", "es-list");
		for (const item of this.library) {
			const row = el("div", "es-row clickable");
			row.title = "Traer una copia a este mapa";
			row.onclick = () => this.bringFromLibrary([item]);
			const add = el("span", "es-mini");
			add.append(icon18("add", 14));
			const del = plain("", () => void this.removeFromLibrary(item), "es-mini x");
			del.append(icon18("close", 13));
			del.title = "Borrar de mi biblioteca";
			del.addEventListener("click", (e) => e.stopPropagation());
			row.append(icoBox(item.icon, 18), el("span", "es-name", item.name), add, del);
			list.append(row);
		}
		box.append(list);
		return box;
	}

	private renderImport(): HTMLElement {
		const box = el("div");
		box.append(heading("Importar de otro mapa"));
		const note = el("div", "es-note", "Copia emotes de otro mapa tuyo o de uno publicado. Se crean copias: el otro mapa no cambia.");
		note.style.marginBottom = "10px";
		box.append(note);
		if (this.importMaps === null) {
			if (this.importState === "idle") void this.loadImportMaps();
			box.append(el("div", "es-note", this.importState === "error" ? "No se pudo cargar la lista de mapas." : "Cargando mapas…"));
			return box;
		}
		const pick = document.createElement("select");		pick.classList.add("vp-select");
		pick.style.width = "100%";
		pick.append(new Option(this.importMaps.length ? "Elige un mapa…" : "No hay otros mapas tuyos ni publicados", ""));
		for (const map of this.importMaps) pick.append(new Option(map.name, map.slug));
		pick.value = this.importSource?.slug ?? "";
		pick.onchange = () => void this.pickImportMap(pick.value);
		box.append(pick);

		const source = this.importSource;
		if (!source) return box;
		const status = (text: string) => {
			const line = el("div", "es-note", text);
			line.style.marginTop = "10px";
			box.append(line);
			return box;
		};
		if (this.importState === "loading") return status("Leyendo emotes…");
		if (this.importState === "error") return status("No se pudo abrir ese mapa.");
		if (!source.clips.length) return status("Ese mapa no tiene emotes propios.");
		const list = el("div", "es-list");
		list.style.marginTop = "10px";
		for (const clip of source.clips) {
			const row = el("div", "es-row clickable");
			row.title = "Copiar a este mapa";
			row.onclick = () => this.importClips([clip], source.name);
			const plus = el("span", "es-mini");
			plus.append(icon18("add", 14));
			row.append(icoBox(clip.icon, 18), el("span", "es-name", clip.name), plus);
			list.append(row);
		}
		box.append(list);
		if (source.clips.length > 1) {
			const all = button(`Importar los ${source.clips.length}`, () => this.importClips(source.clips, source.name), "primary");
			all.style.marginTop = "8px";
			all.style.width = "100%";
			box.append(all);
		}
		return box;
	}

	private deleteClip(id: string) {
		const clip = this.config.clips.find((c) => c.id === id);
		if (!clip || !window.confirm(`¿Borrar el emote "${clip.name}"? Puedes deshacerlo con Ctrl+Z.`)) return;
		this.pushUndo();
		this.config.clips = this.config.clips.filter((c) => c.id !== id);
		if (this.config.wheel) this.config.wheel = this.config.wheel.filter((w) => w !== id);
		this.commit();
		this.selectClip(this.config.clips[0]?.id ?? null);
	}

	private currentWheel(): string[] {
		if (this.config.wheel?.length) return [...this.config.wheel];
		// Default wheel, resolved against the working copy.
		const ids = [...DEFAULT_WHEEL_IDS, ...this.config.clips.map((c) => c.id)];
		return ids.slice(0, EMOTE_CONFIG_LIMITS.maxWheel);
	}

	private setWheel(ids: string[]) {
		this.pushUndo();
		this.config.wheel = ids.slice(0, EMOTE_CONFIG_LIMITS.maxWheel);
		this.commit();
		this.renderSide();
	}

	private clipById(id: string): EmoteClip | undefined {
		return EMOTE_LIBRARY.find((c) => c.id === id) || this.config.clips.find((c) => c.id === id);
	}

	// ---------------------------------------------------------------------
	// Key actions
	// ---------------------------------------------------------------------

	private selectKey(key: EmoteKey | null) {
		const clip = this.clip;
		// The loop's closing pose is a copy of pose 1: editing goes to pose 1.
		if (key && clip && key === this.loopCloser(clip)) key = this.keysOf(clip)[0];
		this.selectedKey = key;
		if (key) this.setPlayhead(key.t, true);
		this.renderInspector();
		this.renderTimeline();
	}

	private addKeyAtPlayhead() {
		const clip = this.clip;
		if (!clip) return;
		const existing = clip.keys.find((k) => Math.abs(k.t - this.playhead) < 0.02);
		if (existing) {
			// Already on a pose: the new one goes halfway to the next pose (or a bit later at the end).
			const keys = this.keysOf(clip);
			const next = keys[keys.indexOf(existing) + 1];
			const t = next ? (existing.t + next.t) / 2 : Math.min(clip.duration, existing.t + 0.3);
			if (Math.abs(t - existing.t) < 0.04 || (next && Math.abs(next.t - t) < 0.02)) {
				this.selectKey(existing);
				this.setStatus("No hay espacio aquí: arrastra un rombo o alarga la duración");
				return;
			}
			this.playhead = t;
		}
		if (clip.keys.length >= EMOTE_CONFIG_LIMITS.maxKeys) {
			this.setStatus(`Máximo ${EMOTE_CONFIG_LIMITS.maxKeys} poses por emote`);
			return;
		}
		this.pushUndo();
		const key = this.poseAsKey(clip, this.playhead);
		clip.keys.push(key);
		this.commit();
		this.selectKey(key);
	}

	/** The pose the clip shows at `t`, frozen into a new key (only non-neutral values). */
	private poseAsKey(clip: EmoteClip, t: number): EmoteKey {
		const pose = samplePose(clip, this.keysOf(clip), FULL_USAGE, t);
		const key: EmoteKey = { t: round(t, 3), joints: {} };
		for (const joint of EMOTE_JOINTS) {
			const values = pose.joints[joint];
			if (!values) continue;
			const rot: Partial<Record<Axis, number>> = {};
			for (const axis of AXES) if (Math.abs(values[axis] ?? 0) > 1e-4) rot[axis] = round(values[axis]!, 4);
			if (Object.keys(rot).length) key.joints[joint] = rot;
		}
		if (pose.lift && Math.abs(pose.lift) > 1e-4) key.lift = round(pose.lift, 4);
		for (const bend of EMOTE_BENDS) {
			const v = pose.bends[bend] ?? 0;
			if (v > 1e-4) key[bend] = round(v, 4);
		}
		return key;
	}

	private duplicateKey() {
		const clip = this.clip;
		const key = this.selectedKey;
		if (!clip || !key) return;
		const keys = this.keysOf(clip);
		const next = keys[keys.indexOf(key) + 1];
		const t = next ? (key.t + next.t) / 2 : Math.min(clip.duration, key.t + 0.25);
		if (Math.abs(t - key.t) < 0.02) {
			this.setStatus("No hay espacio en el tiempo para duplicar aquí");
			return;
		}
		this.pushUndo();
		const copy: EmoteKey = { ...structuredClone(key), t: round(t, 3) };
		clip.keys.push(copy);
		this.commit();
		this.selectKey(copy);
	}

	private deleteKey() {
		const clip = this.clip;
		const key = this.selectedKey;
		if (!clip || !key) return;
		if (clip.keys.length <= 1) {
			this.setStatus("Un emote necesita al menos una pose");
			return;
		}
		this.pushUndo();
		clip.keys = clip.keys.filter((k) => k !== key);
		this.commit();
		this.selectKey(this.keysOf(clip)[0] || null);
	}

	private mirrorSelected() {
		const key = this.selectedKey;
		if (!key) return;
		this.pushUndo();
		const mirrored = mirrorKey(key);
		replaceKeyContents(key, mirrored);
		this.commit();
		this.renderInspector();
	}

	private copyPose() {
		if (!this.selectedKey) return;
		this.clipboard = structuredClone(this.selectedKey);
		this.setStatus("Pose copiada");
	}

	private pastePose() {
		const key = this.selectedKey;
		if (!key || !this.clipboard) return;
		this.pushUndo();
		replaceKeyContents(key, { ...structuredClone(this.clipboard), t: key.t, style: key.style });
		this.commit();
		this.renderInspector();
	}

	private resetJoint(joint: EmoteJoint) {
		const key = this.selectedKey;
		if (!key) return;
		this.pushUndo();
		delete key.joints[joint];
		const bend = BEND_OF_JOINT[joint];
		if (bend) delete key[bend];
		if (joint === "body") delete key.lift;
		this.commit();
		this.renderInspector();
	}

	private resetPose() {
		const key = this.selectedKey;
		if (!key) return;
		this.pushUndo();
		replaceKeyContents(key, { t: key.t, joints: {}, style: key.style });
		this.commit();
		this.renderInspector();
	}

	// ---------------------------------------------------------------------
	// Playback
	// ---------------------------------------------------------------------

	private togglePlay() {
		const clip = this.clip;
		if (!clip) return;
		this.playing = !this.playing;
		if (this.playing && !clip.loop && this.playhead >= clip.duration - 0.001) this.playhead = 0;
		if (!this.playing) this.syncKeyToPlayhead();
		this.updateBadge();
	}

	private setPlayhead(t: number, pause = false) {
		const clip = this.clip;
		this.playhead = clip ? THREE.MathUtils.clamp(t, 0, clip.duration) : 0;
		if (pause) {
			this.playing = false;
		}
		this.renderPlayhead();
	}

	private tick = (now: number) => {
		if (!this.isOpen) return;
		this.frame = requestAnimationFrame(this.tick);
		const dt = Math.min(0.1, (now - this.lastTime) / 1000);
		this.lastTime = now;
		const clip = this.clip;
		if (clip && this.playing) {
			const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
			let t = this.playhead + dt * speed;
			if (t > clip.duration) t = clip.loop ? t % clip.duration : 0;
			this.playhead = t;
			this.renderPlayhead();
		}
		this.poseSkin();
		this.updateCamera(dt);
		this.renderer?.render(this.scene, this.camera);
	};

	/** Preset view tween (Frente, 3/4, Lado), then the orbit controls' damping. */
	private updateCamera(dt: number) {
		const shot = this.cameraView && this.clip?.camera ? sampleEmoteCamera(this.clip.camera, this.playhead) : null;
		if (shot && this.controls) {
			// Studio character: feet at the origin, facing +Z, so character space is world space times its height.
			const h = this.studioHeight;
			this.camTween = null;
			this.camera.position.set(shot.pos[0] * h, shot.pos[1] * h, shot.pos[2] * h);
			this.controls.target.set(shot.target[0] * h, shot.target[1] * h, shot.target[2] * h);
			this.camera.lookAt(this.controls.target);
			if (Math.abs(this.camera.fov - shot.fov) > 1e-3) {
				this.camera.fov = shot.fov;
				this.camera.updateProjectionMatrix();
			}
		} else if (this.camera.fov !== 38) {
			this.camera.fov = 38;
			this.camera.updateProjectionMatrix();
		}
		const tween = this.camTween;
		if (tween && this.controls) {
			tween.t = Math.min(1, tween.t + dt / 0.35);
			const k = 1 - Math.pow(1 - tween.t, 3);
			this.camera.position.lerpVectors(tween.from, tween.to, k);
			this.controls.target.lerpVectors(tween.fromTarget, STUDIO_TARGET, k);
			if (tween.t >= 1) this.camTween = null;
		}
		if (!shot) this.controls?.update();
		// The contact shadow shrinks and fades as the body goes up.
		const skin = this.skin;
		if (this.shadow && skin?.pivotGroup) {
			const p = skin.pivotGroup.position;
			const up = THREE.MathUtils.clamp(p.y - 0.9, -0.3, 1);
			this.shadow.position.x = p.x;
			this.shadow.position.z = p.z;
			this.shadow.scale.setScalar(1 - Math.max(0, up) * 0.45);
			(this.shadow.material as THREE.MeshBasicMaterial).opacity = 1 - Math.max(0, up) * 0.6;
		}
	}

	/** Neutral pose, then the clip's pose at the playhead, then the handles on top. */
	private poseSkin() {
		const skin = this.skin;
		if (!skin?.model) return;
		for (const joint of EMOTE_JOINTS) jointGroup(skin, joint)?.rotation.set(0, 0, 0);
		skin.pivotGroup.position.set(0, 0.9, 0);
		skin.upperBodyGroup.position.set(0, 0, 0);
		const clip = this.clip;
		if (clip) {
			this.lastPose = samplePose(clip, this.keysOf(clip), FULL_USAGE, this.playhead);
			writePose(skin, this.lastPose, 1);
		} else {
			this.lastPose = null;
			writePose(skin, { joints: {}, bends: { elbowR: 0, elbowL: 0, kneeR: 0, kneeL: 0 } }, 1);
		}
		skin.model.updateMatrixWorld(true);
		this.placeHandles();
	}

	private placeHandles() {
		const key = this.selectedKey;
		// Paused anywhere: dragging a handle between two poses creates a pose there.
		const editable = !!this.clip && !this.playing;
		const onKey = !!key && Math.abs(this.playhead - key.t) < 0.005;
		for (const h of HANDLES) {
			const mesh = this.handles.get(h.kind)!;
			mesh.visible = editable;
			if (!editable) continue;
			mesh.position.copy(this.handlePoint(h.kind));
			const selected = onKey && h.joint === this.selectedJoint;
			mesh.scale.setScalar(selected ? 1.35 : onKey ? 1 : 0.85);
			(mesh.material as THREE.MeshBasicMaterial).opacity = selected ? 1 : onKey ? 0.75 : 0.45;
		}
	}

	/** World position of a handle for the current pose. */
	private handlePoint(kind: HandleKind): THREE.Vector3 {
		const skin = this.skin;
		const key = this.selectedKey;
		const limb = LIMB_OF[kind];
		if (limb) {
			const group = jointGroup(skin, HANDLES.find((h) => h.kind === kind)!.joint)!;
			// Between poses the elbow or knee bend is the blended one that is on screen.
			const bend = key && Math.abs(this.playhead - key.t) < 0.005 ? key[limb.bend] ?? 0 : this.lastPose?.bends[limb.bend] ?? 0;
			return group.localToWorld(limbTip(limb.isArm, bend));
		}
		if (kind === "head") return skin.headGroup.localToWorld(HEAD_POINT.clone());
		if (kind === "torso") return skin.upperBodyGroup.localToWorld(TORSO_POINT.clone());
		return skin.contentGroup.localToWorld(BODY_POINT.clone());
	}

	// ---------------------------------------------------------------------
	// Viewport posing
	// ---------------------------------------------------------------------

	private pickHandle(e: PointerEvent): HandleKind | null {
		if (!this.renderer) return null;
		const rect = this.renderer.domElement.getBoundingClientRect();
		const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
		this.raycaster.setFromCamera(ndc, this.camera);
		const visible = [...this.handles.values()].filter((m) => m.visible);
		const kinds = this.raycaster.intersectObjects(visible, false).map((hit) => hit.object.userData.kind as HandleKind);
		if (!kinds.length) return null;
		// Overlapping handles (a hand on the face): the selected part wins, then hands and feet, then the rest.
		const selected = kinds.find((k) => HANDLES.find((h) => h.kind === k)!.joint === this.selectedJoint);
		return selected ?? [...kinds].sort((a, b) => HANDLE_PRIORITY.indexOf(a) - HANDLE_PRIORITY.indexOf(b))[0];
	}

	private rayPoint(e: PointerEvent, plane: THREE.Plane): THREE.Vector3 | null {
		if (!this.renderer) return null;
		const rect = this.renderer.domElement.getBoundingClientRect();
		const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
		this.raycaster.setFromCamera(ndc, this.camera);
		return this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
	}

	private onViewDown(e: PointerEvent) {
		const kind = this.pickHandle(e);
		const clip = this.clip;
		if (!kind || !clip) return;
		e.preventDefault();
		e.stopPropagation();
		const handle = HANDLES.find((h) => h.kind === kind)!;
		const point = this.handlePoint(kind);
		const onKey = this.selectedKey && Math.abs(this.playhead - this.selectedKey.t) < 0.005;
		if (!onKey && clip.keys.length >= EMOTE_CONFIG_LIMITS.maxKeys) {
			this.setStatus(`Máximo ${EMOTE_CONFIG_LIMITS.maxKeys} poses por emote`);
			return;
		}
		this.pushUndo();
		if (!onKey) {
			// Posing between two poses freezes what is on screen into a new pose at the red line.
			const created = this.poseAsKey(clip, this.playhead);
			clip.keys.push(created);
			this.selectedKey = created;
			this.renderTimeline();
			this.setStatus(`Pose nueva en ${created.t.toFixed(2)} s`);
		}
		if (!this.selectedKey) return;
		this.selectedJoint = handle.joint;
		const normal = this.camera.getWorldDirection(new THREE.Vector3());
		this.dragging = { kind, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point), startY: point.y, startLift: this.selectedKey.lift ?? 0 };
		this.plantRef = kind === "body" ? { R: this.handlePoint("footR"), L: this.handlePoint("footL") } : null;
		if (this.controls) this.controls.enabled = false;
		try {
			this.renderer?.domElement.setPointerCapture(e.pointerId);
		} catch {
			// Pointer already gone: the drag still ends on pointerup.
		}
		this.renderInspector();
	}

	private onViewMove(e: PointerEvent) {
		const canvas = this.renderer?.domElement;
		if (!this.dragging) {
			const hover = this.pickHandle(e);
			if (canvas) canvas.style.cursor = hover ? "grab" : "";
			this.showTip(hover, e);
			return;
		}
		this.showTip(null, e);
		const key = this.selectedKey;
		const point = this.rayPoint(e, this.dragging.plane);
		if (!key || !point) return;
		if (canvas) canvas.style.cursor = "grabbing";
		this.poseFromHandle(key, this.dragging.kind, point);
		this.refreshJointFields();
	}

	private onViewUp(e: PointerEvent) {
		if (!this.dragging) return;
		this.dragging = null;
		this.plantRef = null;
		if (this.controls) this.controls.enabled = true;
		try {
			this.renderer?.domElement.releasePointerCapture?.(e.pointerId);
		} catch {
			// Not captured: nothing to release.
		}
		this.commit();
		this.renderInspector();
	}

	/** IK / aim from a dragged handle into the selected key. */
	private poseFromHandle(key: EmoteKey, kind: HandleKind, world: THREE.Vector3) {
		const skin = this.skin;
		const limb = LIMB_OF[kind];
		if (limb) {
			const joint = HANDLES.find((h) => h.kind === kind)!.joint;
			const group = jointGroup(skin, joint)!;
			const target = group.parent!.worldToLocal(world.clone());
			const { rotation, amount } = solveLimb(group, limb.isArm, target);
			key.joints[joint] = { x: round(rotation.x, 4), y: round(rotation.y, 4), z: round(rotation.z, 4) };
			if (amount > 0.01) key[limb.bend] = round(amount, 4);
			else delete key[limb.bend];
			return;
		}
		if (kind === "head") {
			const target = skin.upperBodyGroup.worldToLocal(world.clone()).sub(skin.headGroup.position);
			const e = aimJoint(HEAD_POINT, target);
			key.joints.head = { x: round(e.x, 4), y: round(e.y, 4), z: round(e.z, 4) };
			return;
		}
		if (kind === "torso") {
			const target = skin.contentGroup.worldToLocal(world.clone()).sub(HIP);
			const twist = key.joints.torso?.y ?? 0;
			const e = aimJoint(TORSO_POINT.clone().sub(HIP), target, twist);
			key.joints.torso = { x: round(e.x, 4), y: round(e.y, 4), z: round(e.z, 4) };
			return;
		}
		if (kind === "body" && this.dragging) {
			const lift = THREE.MathUtils.clamp(this.dragging.startLift + (world.y - this.dragging.startY), EMOTE_CONFIG_LIMITS.minLift, EMOTE_CONFIG_LIMITS.maxLift);
			if (Math.abs(lift) > 1e-4) key.lift = round(lift, 4);
			else delete key.lift;
			this.keepFeet(key);
		}
	}

	/** After a height change, bend the legs so the feet stay on the spots saved in `plantRef`. */
	private keepFeet(key: EmoteKey) {
		const ref = this.plantRef;
		if (!this.plantFeet || !ref) return;
		this.poseSkin();
		this.poseFromHandle(key, "footR", ref.R);
		this.poseFromHandle(key, "footL", ref.L);
	}

	// ---------------------------------------------------------------------
	// Timeline
	// ---------------------------------------------------------------------

	private trackTime(e: PointerEvent): number {
		const clip = this.clip;
		const rect = this.trackEl.getBoundingClientRect();
		const f = THREE.MathUtils.clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
		return clip ? f * clip.duration : 0;
	}

	private onTrackDown(e: PointerEvent) {
		const clip = this.clip;
		if (!clip) return;
		const target = e.target as HTMLElement;
		const index = target.dataset.keyIndex;
		if (index !== undefined) {
			const key = this.keysOf(clip)[Number(index)];
			if (key && key === this.loopCloser(clip)) {
				this.selectKey(key);
				return;
			}
			if (key) {
				this.pushUndo();
				this.keyDrag = { key, pointerId: e.pointerId };
				this.trackEl.setPointerCapture(e.pointerId);
				this.selectKey(key);
			}
			return;
		}
		if (target.dataset.loopEnd) {
			// The ghost marker at the end of a loop stands for pose 1.
			const first = this.keysOf(clip)[0];
			if (first) this.selectKey(first);
			return;
		}
		// Empty track or ruler: drag to scrub, release near a pose to edit it.
		this.scrubbing = e.pointerId;
		try {
			(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		} catch {
			// Synthetic events have no active pointer to capture.
		}
		this.scrubTo(e);
	}

	private scrubTo(e: PointerEvent) {
		const clip = this.clip;
		if (!clip) return;
		this.setPlayhead(this.trackTime(e), true);
		const near = clip.keys.find((k) => Math.abs(k.t - this.playhead) < 0.02);
		if (near) {
			const closer = this.loopCloser(clip);
			const key = near === closer ? this.keysOf(clip)[0] : near;
			this.playhead = key.t;
			this.selectedKey = key;
			this.renderPlayhead();
		} else {
			this.selectedKey = null;
		}
		const selected = this.selectedKey;
		if (selected !== this.scrubKey) {
			this.scrubKey = selected;
			this.renderTimeline();
			this.renderInspector();
		}
	}

	private onTrackMove(e: PointerEvent) {
		if (this.scrubbing !== null && e.pointerId === this.scrubbing) {
			this.scrubTo(e);
			return;
		}
		if (!this.keyDrag || e.pointerId !== this.keyDrag.pointerId) return;
		const clip = this.clip;
		if (!clip) return;
		const t = Math.round(this.trackTime(e) / 0.05) * 0.05;
		const clash = clip.keys.some((k) => k !== this.keyDrag!.key && Math.abs(k.t - t) < 0.02);
		if (!clash) {
			this.keyDrag.key.t = round(t, 3);
			this.setPlayhead(this.keyDrag.key.t);
			this.renderTimeline();
			this.refreshKeyTimeField();
		}
	}

	private onTrackUp(e: PointerEvent) {
		if (this.scrubbing !== null && e.pointerId === this.scrubbing) {
			this.scrubbing = null;
			this.scrubKey = undefined;
			this.renderTimeline();
			this.renderInspector();
			return;
		}
		if (!this.keyDrag || e.pointerId !== this.keyDrag.pointerId) return;
		this.trackEl.releasePointerCapture(e.pointerId);
		this.keyDrag = null;
		this.commit();
		this.renderTimeline();
		this.renderInspector();
	}

	// ---------------------------------------------------------------------
	// Rendering of the panels
	// ---------------------------------------------------------------------

	private renderAll() {
		this.renderSide();
		this.renderInspector();
		this.renderTimeline();
		this.updateUndoButtons();
	}

	private renderTitle() {
		const clip = this.clip;
		this.subEl.replaceChildren();
		if (clip) this.subEl.append(emoteIconNode(clip.icon, 13), document.createTextNode(` ${clip.name}`));
		else this.subEl.textContent = "Ningún emote elegido";
	}

	// --- Left panel ------------------------------------------------------

	private renderSide() {
		const side = this.sideEl;
		side.replaceChildren();
		const tabs = el("div", "es-tabs vp-tabs");
		for (const [id, icon, label] of SIDE_TABS) {
			const tab = plain("", () => {
				this.sideTab = id;
				this.renderSide();
			}, `es-tab${this.sideTab === id ? " on" : ""}`);
			tab.classList.add("vp-tab");
			tab.setAttribute("aria-pressed", String(this.sideTab === id));
			tab.append(icon18(icon), el("span", "", label));
			tabs.append(tab);
		}
		const content = el("div", "es-side-body");
		if (this.sideTab === "mine") content.append(this.renderMine());
		else if (this.sideTab === "wheel") content.append(this.renderWheelTab());
		else if (this.sideTab === "library") content.append(this.renderLibrary());
		else if (this.sideTab === "templates") content.append(this.renderTemplates());
		else content.append(this.renderImport());
		side.append(tabs, content);
		this.renderTitle();
	}

	private renderMine(): HTMLElement {
		const box = el("div");
		box.append(heading("Emotes de este mapa", `${this.config.clips.length}/${EMOTE_CONFIG_LIMITS.maxClips}`));
		const grid = el("div", "es-grid");
		const add = el("div", "es-tile new");
		add.title = "Empezar un emote desde cero";
		const plusIco = el("div", "es-tile-ico");
		plusIco.append(icon18("add", 26));
		add.append(plusIco, el("div", "es-tile-name", "Nuevo emote"));
		add.onclick = () => this.createClip();
		grid.append(add);
		const wheel = this.currentWheel();
		for (const clip of this.config.clips) {
			const tile = el("div", `es-tile${clip.id === this.clipId ? " sel" : ""}`);
			tile.title = "Editar";
			tile.onclick = () => this.selectClip(clip.id);
			tile.append(
				tileIcon(clip.icon),
				el("div", "es-tile-name", clip.name),
				el("div", "es-tile-meta", `${clip.duration.toFixed(1)} s${clip.loop ? " · bucle" : ""}`),
			);
			if (wheel.includes(clip.id)) {
				const badge = el("span", "es-tile-badge", "B");
				badge.title = "Está en la rueda (tecla B)";
				tile.append(badge);
			}
			const del = plain("", () => this.deleteClip(clip.id), "es-tile-x");
			del.append(icon18("close", 13));
			del.title = "Borrar emote";
			del.addEventListener("click", (e) => e.stopPropagation());
			tile.append(del);
			grid.append(tile);
		}
		box.append(grid);
		if (!this.config.clips.length) {
			const note = el("div", "es-note", "Este mapa todavía no tiene emotes propios. Crea uno o copia una plantilla y cámbiala a tu gusto.");
			note.style.marginTop = "12px";
			const templates = ibutton("book", "Ver plantillas", () => {
				this.sideTab = "templates";
				this.renderSide();
			});
			templates.style.marginTop = "10px";
			templates.style.width = "100%";
			box.append(note, templates);
		}
		return box;
	}

	private renderWheelTab(): HTMLElement {
		const box = el("div");
		const wheel = this.currentWheel();
		const max = EMOTE_CONFIG_LIMITS.maxWheel;
		box.append(heading("Rueda del mapa", `${wheel.length}/${max}`));

		// What players see when they press B.
		const ring = el("div", "es-wheel");
		ring.append(el("div", "es-wheel-center", "B"));
		for (let i = 0; i < max; i++) {
			const clip = wheel[i] ? this.clipById(wheel[i]) : undefined;
			const angle = (-90 + (i * 360) / max) * (Math.PI / 180);
			const slot = el("div", `es-wheel-slot${clip ? "" : " empty"}`);
			if (clip) slot.append(emoteIconNode(clip.icon, 20));
			slot.style.left = `${112 + 84 * Math.cos(angle)}px`;
			slot.style.top = `${112 + 84 * Math.sin(angle)}px`;
			if (clip) {
				slot.title = clip.name;
				slot.append(el("small", "", String((i + 1) % 10)));
			}
			ring.append(slot);
		}
		box.append(ring, el("div", "es-note", "Los jugadores la abren con la tecla B y eligen con el ratón o con los números."));

		const list = el("div", "es-list");
		list.style.marginTop = "12px";
		wheel.forEach((id, i) => {
			const clip = this.clipById(id);
			if (!clip) return;
			const row = el("div", "es-row");
			const up = plain("", () => this.setWheel(swap(wheel, i, i - 1)), "es-mini");
			const down = plain("", () => this.setWheel(swap(wheel, i, i + 1)), "es-mini");
			const remove = plain("", () => this.setWheel(wheel.filter((w) => w !== id)), "es-mini x");
			up.append(icon18("arrowUp", 14));
			down.append(icon18("arrowDown", 14));
			remove.append(icon18("close", 13));
			up.title = "Subir";
			down.title = "Bajar";
			remove.title = "Quitar de la rueda";
			up.disabled = i === 0;
			down.disabled = i === wheel.length - 1;
			row.append(el("span", "es-num", String((i + 1) % 10)), icoBox(clip.icon, 18), el("span", "es-name", clip.name), up, down, remove);
			list.append(row);
		});
		box.append(list);

		const add = document.createElement("select");
		add.classList.add("vp-select");
		add.style.width = "100%";
		add.style.marginTop = "8px";
		add.append(new Option(wheel.length >= max ? "La rueda está llena" : "Añadir a la rueda…", ""));
		for (const clip of [...EMOTE_LIBRARY, ...this.config.clips]) {
			if (!wheel.includes(clip.id)) add.append(new Option(emoteIconId(clip.icon) ? clip.name : `${clip.icon} ${clip.name}`, clip.id));
		}
		add.disabled = wheel.length >= max;
		add.onchange = () => {
			if (add.value) this.setWheel([...wheel, add.value]);
		};
		box.append(add);
		return box;
	}

	private renderTemplates(): HTMLElement {
		const box = el("div");
		box.append(heading("Plantillas", `${EMOTE_LIBRARY.length}`));
		const note = el("div", "es-note", "Elige una y se crea una copia tuya en este mapa, lista para cambiarla.");
		note.style.marginBottom = "10px";
		box.append(note);
		const grid = el("div", "es-grid");
		for (const clip of EMOTE_LIBRARY) {
			const tile = el("div", "es-tile");
			tile.title = "Crear una copia editable";
			tile.onclick = () => this.createClip(clip);
			tile.append(
				tileIcon(clip.icon),
				el("div", "es-tile-name", clip.name),
				el("div", "es-tile-meta", `${clip.duration.toFixed(1)} s · ${clip.keys.length} poses`),
				el("div", "es-tile-hover", "Copiar"),
			);
			grid.append(tile);
		}
		box.append(grid);
		return box;
	}

	// --- Right panel -----------------------------------------------------

	private renderInspector() {
		const box = this.inspectorEl;
		box.replaceChildren();
		this.applyPresentation(this.clip?.presentation);
		this.renderLegend();
		this.updateBadge();
		const clip = this.clip;
		if (!clip) {
			const empty = el("div", "es-card es-empty-card");
			const actions = el("div", "es-empty-actions");
			actions.append(
				ibutton("add", "Nuevo emote", () => this.createClip(), "primary"),
				ibutton("book", "Ver plantillas", () => {
					this.sideTab = "templates";
					this.renderSide();
				}),
			);
			const big = el("div", "big");
			big.append(icon18("sparkles", 40));
			empty.append(big, el("div", "es-empty-title", "Empieza un emote"), el("div", "es-note", "Elige uno de la lista, crea uno desde cero o copia una plantilla."), actions);
			box.append(empty);
			return;
		}

		// --- Emote: icon, name, timing, loop
		const emote = el("div", "es-card");
		const emoteChip = createVpBadge({ text: `${clip.duration.toFixed(2)} s${clip.loop ? " · bucle" : ""}`, tone: "accent", size: "compact" });
		const emoteBody = this.foldable(emote, "emote", "Emote", emoteChip);
		const ident = el("div", "es-ident");
		const emojiBtn = plain("", () => {
			this.emojiOpen = !this.emojiOpen;
			this.renderInspector();
		}, "es-emoji-btn");
		emojiBtn.title = "Cambiar el icono";
		emojiBtn.append(emoteIconNode(clip.icon, 26));
		const name = document.createElement("input");
		name.type = "text";
		name.classList.add("vp-input");
		name.classList.add("es-name-input");
		name.value = clip.name;
		name.maxLength = EMOTE_CONFIG_LIMITS.maxName * 2;
		name.placeholder = "Nombre del emote";
		// Only the side list and the title change: re-rendering the inspector here would drop the focus on Tab.
		name.addEventListener("change", () => {
			this.editClip((c) => (c.name = name.value.trim() || "Emote"));
			this.renderSide();
		});
		ident.append(emojiBtn, name);
		emoteBody.append(ident);
		if (this.emojiOpen) emoteBody.append(this.renderEmojiPicker(clip));
		emoteBody.append(
			rangeField("Duración", clip.duration, EMOTE_CONFIG_LIMITS.minDuration, EMOTE_CONFIG_LIMITS.maxDuration, 0.05, (v) => `${v.toFixed(2)} s`, (v) =>
				this.editClip((c) => {
					// A pose sitting at the end (the usual "back to rest", or the loop closer) follows the end.
					const atEnd = c.keys.filter((k) => k.t >= c.duration - 0.005);
					c.duration = v;
					for (const k of c.keys) k.t = Math.min(k.t, v);
					for (const k of atEnd) k.t = v;
				}),
			),
			rangeField("Velocidad", clip.speed ?? 1, 0.25, 3, 0.05, (v) => `×${v.toFixed(2)}`, (v) => this.editClip((c) => (v === 1 ? delete c.speed : (c.speed = v)))),
			switchRow("En bucle", "Se repite y el final vuelve solo a la pose 1", clip.loop, (v) => {
				this.editClip((c) => (c.loop = v), true);
				if (v) this.setStatus("En bucle: el final vuelve solo a la pose 1");
			}),
		);
		const keep = ibutton("briefcase", "Guardar en mi biblioteca", () => void this.saveToLibrary(), "ghost");
		keep.title = "Guarda una copia en tu cuenta para usarla en cualquiera de tus mapas";
		keep.style.width = "100%";
		keep.style.marginTop = "10px";
		emoteBody.append(keep);
		box.append(emote, this.renderCameraCard(clip), this.renderPresentationCard(clip));

		// --- Motion style, with its curve, and the knobs of the styles in use
		const motion = el("div", "es-card");
		const styleChip = createVpBadge({
			text: EMOTE_STYLES.find((s) => s.id === clip.style)?.label ?? "",
			accent: STYLE_COLORS[clip.style], size: "compact",
		});
		const motionBody = this.foldable(motion, "style", "Estilo de movimiento", styleChip);
		const styles = el("div", "es-styles");
		for (const style of EMOTE_STYLES) {
			const card = plain("", () => this.editClip((c) => (c.style = style.id), true), `es-style${clip.style === style.id ? " on" : ""}`);
			card.style.setProperty("--c", STYLE_COLORS[style.id]);
			card.title = STYLE_INFO[style.id];
			card.append(curveSvg(style.id, clip.styleParams), el("span", "", style.label));
			styles.append(card);
		}
		motionBody.append(styles, el("div", "es-style-desc", STYLE_INFO[clip.style]));
		const params = resolveStyleParams(clip.styleParams);
		const usedStyles = new Set<EmoteStyle>([clip.style, ...clip.keys.map((k) => k.style).filter((s): s is EmoteStyle => !!s)]);
		for (const [param, range] of Object.entries(STYLE_PARAM_RANGES) as [keyof EmoteStyleParams, (typeof STYLE_PARAM_RANGES)[keyof EmoteStyleParams]][]) {
			if (!usedStyles.has(range.style)) continue;
			const field = rangeField(range.label, params[param], range.min, range.max, range.step, (v) => (range.step >= 1 ? String(v) : v.toFixed(2)), (v) => {
				this.editClip((c) => {
					c.styleParams = { ...(c.styleParams || {}), [param]: v };
				});
				this.refreshStyleCurves();
			});
			const dot = el("span", "es-dot");
			dot.style.setProperty("--c", STYLE_COLORS[range.style]);
			field.querySelector("label")?.prepend(dot);
			motionBody.append(field);
		}
		box.append(motion);

		// --- Selected pose
		const key = this.selectedKey;
		const pose = el("div", "es-card");
		const keys = this.keysOf(clip);
		const count = this.poseCount(clip);
		if (!key) {
			pose.append(heading("Entre dos poses"), el("div", "es-note", "Lo que ves es la mezcla de las poses de al lado. Arrastra un punto del muñeco para crear una pose aquí, o haz clic en un rombo para editar esa pose."));
			const add = ibutton("add", "Añadir pose aquí", () => this.addKeyAtPlayhead(), "primary");
			add.style.marginTop = "10px";
			add.style.width = "100%";
			pose.append(add);
			box.append(pose, this.renderShortcuts());
			return;
		}
		const pill = el("span", "es-pill", `${key.t.toFixed(2)} s`);
		pill.dataset.role = "key-pill";
		pose.append(heading(`Pose ${keys.indexOf(key) + 1} de ${count}`, pill));
		const timeField = rangeField("Momento", key.t, 0, clip.duration, 0.01, (v) => `${v.toFixed(2)} s`, (v) => {
			if (clip.keys.some((k) => k !== key && Math.abs(k.t - v) < 0.02)) return;
			this.editKey((k) => (k.t = round(v, 3)));
			this.setPlayhead(key.t);
			this.renderTimeline();
			pill.textContent = `${key.t.toFixed(2)} s`;
		});
		timeField.dataset.role = "key-time";
		pose.append(timeField, el("div", "es-label", "Cómo va hacia la siguiente pose"));
		const chips = el("div", "es-chips");
		const addChip = (id: EmoteStyle | "", label: string) => {
			const selected = (key.style || "") === id;
			const chip = createVpButton({
				label, size: "xs", variant: selected ? "tinted" : "secondary",
				accent: id ? STYLE_COLORS[id] : undefined,
				onClick: () => this.editKey((k) => (id ? (k.style = id) : delete k.style), true),
			});
			chip.setAttribute("aria-pressed", String(selected));
			chips.append(chip);
		};
		addChip("", "Como el emote");
		for (const style of EMOTE_STYLES) addChip(style.id, style.label);
		pose.append(chips);

		const joint = this.selectedJoint;
		const map = el("div", "es-bodymap");
		const info = el("div", "es-part-info");
		info.style.setProperty("--c", JOINT_COLORS[joint]);
		info.append(el("b", "", EMOTE_JOINT_LABELS[joint]), el("span", "", JOINT_HELP[joint]));
		map.append(this.bodyMapSvg(), info);
		pose.append(map);

		const fine = el("div", "es-fold");
		const fineBody = this.foldable(fine, "fine", "Ajuste fino con números", null, "es-fold-h");
		const jointBox = el("div");
		jointBox.dataset.role = "joint-fields";
		this.fillJointFields(jointBox, key, joint);
		fineBody.append(jointBox);
		pose.append(fine);

		const actions = el("div", "es-actions");
		const action = (icon: VpIconName, label: string, title: string, run: () => void, extra = "") => {
			const b = button("", run, extra);
			b.title = title;
			b.append(icon18(icon, 16), el("span", "", label));
			actions.append(b);
		};
		action("flip", "Espejo", "Cambiar izquierda por derecha", () => this.mirrorSelected());
		action("copy", "Copiar", "Copiar esta pose", () => this.copyPose());
		action("clipboard", "Pegar", "Pegar la pose copiada aquí", () => this.pastePose());
		action("restart", "Reiniciar", `Reiniciar ${EMOTE_JOINT_LABELS[joint].toLowerCase()}`, () => this.resetJoint(joint));
		action("user", "Neutra", "Volver toda la pose a la posición de reposo", () => this.resetPose(), "danger");
		pose.append(actions);
		box.append(pose, this.renderShortcuts());
	}

	/** Card section whose header folds it; returns the element its content goes into. */
	private foldable(card: HTMLElement, id: string, title: string, summary: HTMLElement | null, headClass = "es-h"): HTMLDivElement {
		const open = !this.collapsed.has(id);
		const head = el("button", `${headClass} es-fold-toggle`);
		head.type = "button";
		head.title = open ? "Ocultar" : "Mostrar";
		head.append(el("span", "", title));
		const right = el("span", "es-fold-right");
		if (summary && !open) right.append(summary);
		right.append(icon18(open ? "arrowUp" : "arrowDown", 15));
		head.append(right);
		head.addEventListener("click", () => {
			if (open) this.collapsed.add(id);
			else this.collapsed.delete(id);
			writeCollapsed([...this.collapsed]);
			const scroll = this.inspectorEl.scrollTop;
			this.renderInspector();
			this.inspectorEl.scrollTop = scroll;
		});
		const body = el("div", "es-fold-body");
		if (!open) body.style.display = "none";
		card.append(head, body);
		return body;
	}

	// ---------------------------------------------------------------------
	// Cinematic camera (optional): shots captured from the free camera, replayed by whoever plays the emote
	// ---------------------------------------------------------------------

	/** The free camera's view as a shot, in character space (character heights). */
	private currentShot(t: number): EmoteCameraKey {
		const h = this.studioHeight;
		const p = this.camera.position;
		const target = this.controls?.target ?? STUDIO_TARGET;
		const r = (v: number) => round(v / h, 3);
		return { t: round(t, 3), pos: [r(p.x), r(p.y), r(p.z)], target: [r(target.x), r(target.y), r(target.z)], fov: round(this.camera.fov, 1) };
	}

	/** Captures the free camera at the playhead: a new shot, or the one already at this moment. */
	private captureShot() {
		const clip = this.clip;
		if (!clip) return;
		const t = this.playhead;
		const keys = clip.camera?.keys ?? [];
		const existing = keys.find((k) => Math.abs(k.t - t) < 0.03);
		if (!existing && keys.length >= EMOTE_CAMERA_LIMITS.maxKeys) {
			this.setStatus(`Máximo ${EMOTE_CAMERA_LIMITS.maxKeys} tomas por emote`);
			return;
		}
		const shot = this.currentShot(existing?.t ?? t);
		this.lastEditTarget = null;
		this.editClip((c) => {
			c.camera ??= { keys: [] };
			const same = c.camera.keys.find((k) => Math.abs(k.t - shot.t) < 0.03);
			if (same) Object.assign(same, { pos: shot.pos, target: shot.target, fov: shot.fov });
			else c.camera.keys.push(shot);
			c.camera.keys.sort((a, b) => a.t - b.t);
			this.selectedCamKey = same ?? shot;
		}, true);
		this.setStatus(existing ? `Toma de ${shot.t.toFixed(2)} s actualizada` : `Toma capturada en ${shot.t.toFixed(2)} s`);
	}

	/** Moves the free camera to frame the character with a shot, keeping the angle it looks from. */
	private frameShot(shot: CameraShot) {
		if (!this.skin?.model || !this.controls) return;
		this.cameraView = false;
		const box = new THREE.Box3().setFromObject(this.skin.model);
		const direction = this.controls.target.clone().sub(this.camera.position);
		const framing = frameSubjects([box], { shot, fov: this.camera.fov, aspect: this.camera.aspect, direction, margin: 0.1, minDistance: 0.6 });
		if (!framing) return;
		this.camTween = null;
		this.camera.position.copy(framing.position);
		this.controls.target.copy(framing.target);
		this.controls.update();
		this.renderInspector();
	}

	/** Buttons and lists are one undo step each; sliders (rerender = false) group a drag into one step. */
	private editCamera(change: (camera: NonNullable<EmoteClip["camera"]>) => void, rerender = true) {
		if (rerender) this.lastEditTarget = null;
		this.editClip((c) => {
			if (!c.camera) return;
			change(c.camera);
			if (!c.camera.keys.length) delete c.camera;
		}, rerender);
		if (!this.clip?.camera) {
			this.cameraView = false;
			this.selectedCamKey = null;
		}
	}

	private renderCameraCard(clip: EmoteClip): HTMLElement {
		const card = el("div", "es-card");
		const cam = clip.camera;
		const chip = el("span", `es-chip${cam ? " on" : ""}`, cam ? `${cam.keys.length} toma${cam.keys.length === 1 ? "" : "s"}` : "Sin cámara");
		const body = this.foldable(card, "camera", "Cámara cinematográfica", chip);
		if (!cam) {
			body.append(el("div", "es-note", "Opcional. Mueve la vista con el ratón, colócala donde quieras y captura la toma. Solo la ve quien hace el emote."));
		}
		const frame = el("div", "es-chips");
		frame.append(el("span", "es-label", "Encuadrar:"));
		for (const [id, label] of [["full", "Cuerpo"], ["torso", "Medio"], ["close", "Primer plano"]] as [CameraShot, string][]) {
			const b = plain(label, () => this.frameShot(id), "es-chip");
			b.title = `Mover la cámara libre para un plano de ${label.toLowerCase()}`;
			frame.append(b);
		}
		body.append(frame);
		const capture = ibutton("target", cam ? "Capturar toma aquí" : "Añadir cámara: capturar esta toma", () => this.captureShot(), "primary");
		capture.style.width = "100%";
		capture.style.marginTop = "8px";
		capture.title = "Guarda la vista actual en el momento del cabezal";
		body.append(capture);
		if (!cam) return card;

		body.append(switchRow("Ver por la cámara", "Apágalo (o arrastra la vista) para mover la cámara libre", this.cameraView, (v) => {
			this.cameraView = v;
			this.renderInspector();
		}));
		cam.keys.forEach((key, i) => {
			const row = el("div", `es-camrow${key === this.selectedCamKey ? " sel" : ""}`);
			const go = plain(`Toma ${i + 1}`, () => {
				this.selectedCamKey = key;
				this.cameraView = true;
				this.setPlayhead(key.t, true);
				this.renderInspector();
				this.renderTimeline();
			}, "es-chip");
			go.title = "Ir a esta toma";
			const label = el("b", "", `${key.t.toFixed(2)} s`);
			const ease = document.createElement("select");
			ease.title = i === 0 ? "La primera toma se ve desde el principio" : "Cómo llega la cámara a esta toma";
			ease.disabled = i === 0;
			for (const e of EMOTE_CAMERA_EASES) ease.append(new Option(e.label, e.id, false, (key.ease ?? "smooth") === e.id));
			ease.addEventListener("change", () => this.editCamera(() => {
				const v = ease.value as NonNullable<EmoteCameraKey["ease"]>;
				if (v === "smooth") delete key.ease;
				else key.ease = v;
				if (v === "custom") key.curve ??= [0.2, 0, 0.1, 1];
				else delete key.curve;
			}));
			const del = plain("", () => this.editCamera((c) => {
				c.keys = c.keys.filter((k) => k !== key);
				if (this.selectedCamKey === key) this.selectedCamKey = null;
			}), "es-chip");
			del.title = "Borrar esta toma";
			del.append(icon18("delete", 13));
			row.append(go, label, ease, del);
			body.append(row);
			if (key === this.selectedCamKey) {
				body.append(rangeField("Zoom (FOV)", key.fov, EMOTE_CAMERA_LIMITS.minFov, EMOTE_CAMERA_LIMITS.maxFov, 1, (v) => `${v}°`, (v) => this.editCamera(() => (key.fov = v), false)));
				if (key.ease === "custom" && key.curve) {
					const curve = key.curve;
					const names = ["Salida (tiempo)", "Salida (avance)", "Llegada (tiempo)", "Llegada (avance)"];
					curve.forEach((value, n) => body.append(rangeField(names[n], value, n % 2 ? -1 : 0, n % 2 ? 2 : 1, 0.01, (v) => v.toFixed(2), (v) => this.editCamera(() => (curve[n] = v), false))));
				}
			}
		});
		const anchor = el("div", "es-chips");
		anchor.style.marginTop = "8px";
		for (const [id, label, title] of [["follow", "Sigue al personaje", "La cámara se mueve con el personaje"], ["start", "Fija", "La cámara se queda donde empezó el emote"]] as const) {
			const b = plain(label, () => this.editCamera((c) => (id === "start" ? (c.anchor = "start") : delete c.anchor)), `es-chip${(cam.anchor ?? "follow") === id ? " on" : ""}`);
			b.title = title;
			anchor.append(b);
		}
		body.append(anchor);
		body.append(rangeField("Órbita", cam.orbit ?? 0, -EMOTE_CAMERA_LIMITS.maxOrbit, EMOTE_CAMERA_LIMITS.maxOrbit, 1, (v) => (v ? `${v}°/s` : "No"), (v) => this.editCamera((c) => (v ? (c.orbit = v) : delete c.orbit), false)));
		const remove = ibutton("delete", "Quitar la cámara", () => this.editCamera((c) => (c.keys = [])), "ghost");
		remove.style.width = "100%";
		remove.style.marginTop = "8px";
		body.append(remove);
		return card;
	}

	private applyPresentation(presentation: EmoteClip["presentation"]) {
		for (const light of this.presentationLights) this.scene.remove(light);
		this.presentationLights = [];
		if (presentation?.light) {
			for (const light of this.defaultStudioLights) this.scene.remove(light);
			const look = CHARACTER_LIGHT_LOOKS[presentation.light];
			const scale = presentation.intensity ?? 1;
			const key = new THREE.DirectionalLight(look.key, look.k * scale); key.position.set(2, 4, 3);
			const fill = new THREE.DirectionalLight(look.fill, look.f * scale); fill.position.set(-2, 1.5, 2);
			const rim = new THREE.DirectionalLight(look.rim, look.r * scale); rim.position.set(-2.5, 2.2, -3);
			const ambient = new THREE.AmbientLight(look.fill, look.ambient * scale);
			this.presentationLights = [key, fill, rim, ambient];
			this.scene.add(...this.presentationLights);
		} else {
			for (const light of this.defaultStudioLights) if (light.parent !== this.scene) this.scene.add(light);
		}
		this.presentationTexture?.dispose();
		this.presentationTexture = null;
		const bg = presentation?.background;
		if (!bg || bg.kind === "none") { this.scene.background = null; return; }
		if (bg.kind === "color" && bg.colors?.[0]) { this.scene.background = new THREE.Color(bg.colors[0]); return; }
		if (bg.kind === "gradient" && bg.colors?.length) {
			const canvas = document.createElement("canvas"); canvas.width = 2; canvas.height = 256;
			const ctx = canvas.getContext("2d");
			if (ctx) { const g = ctx.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, bg.colors[0]); g.addColorStop(1, bg.colors[1] ?? bg.colors[0]); ctx.fillStyle = g; ctx.fillRect(0, 0, 2, 256); this.presentationTexture = new THREE.CanvasTexture(canvas); this.presentationTexture.colorSpace = THREE.SRGBColorSpace; this.scene.background = this.presentationTexture; }
		}
	}

	private renderPresentationCard(clip: EmoteClip): HTMLElement {
		const card = el("div", "es-card");
		const p = clip.presentation;
		const summary = el("span", `es-chip${p ? " on" : ""}`, p?.light ?? p?.background?.kind ?? "Sin cambios");
		const body = this.foldable(card, "presentation", "Presentación", summary);
		body.append(el("div", "es-note", "Solo afecta esta vista del Studio y sus capturas o vídeos."));
		const light = document.createElement("select"); light.append(new Option("Sin cambio", ""));
		const lightNames: Record<CharacterLightLook, string> = { studio: "Estudio", neon: "Neón", sunset: "Atardecer", drama: "Drama", hero: "Héroe" };
		for (const id of CHARACTER_LIGHT_LOOK_IDS) light.append(new Option(lightNames[id], id, false, p?.light === id));
		light.value = p?.light ?? "";
		light.addEventListener("change", () => this.editClip((c) => { c.presentation ??= {}; if (light.value) c.presentation.light = light.value as CharacterLightLook; else delete c.presentation.light; if (!Object.keys(c.presentation).length) delete c.presentation; }, true, "light"));
		body.append(fieldRow("Luz", light));
		body.append(rangeField("Intensidad", p?.intensity ?? 1, 0, 2, 0.05, (v) => v.toFixed(2), (v) => this.editClip((c) => { c.presentation ??= {}; c.presentation.intensity = v; }, false, "intensity")));
		const kind = document.createElement("select");
		kind.className = "vp-select";
		for (const [id, label] of [["none", "Ninguno"], ["color", "Color"], ["gradient", "Degradado"]]) kind.append(new Option(label, id, false, (p?.background?.kind ?? "none") === id));
		kind.value = p?.background?.kind ?? "none";
		kind.addEventListener("change", () => this.editClip((c) => { c.presentation ??= {}; if (kind.value === "none") delete c.presentation.background; else c.presentation.background = { kind: kind.value as "color" | "gradient", colors: p?.background?.colors?.length ? p.background.colors : ["#18243a", "#080b12"] }; if (!Object.keys(c.presentation).length) delete c.presentation; }, true, "background"));
		body.append(fieldRow("Fondo", kind));
		const colorCount = p?.background?.kind === "gradient" ? 2 : 1;
		for (let i = 0; i < colorCount; i++) { const input = document.createElement("input"); input.type = "color"; input.className = "vp-color"; input.value = p?.background?.colors?.[i] ?? (i ? "#080b12" : "#18243a"); input.title = `Color ${i + 1}`; input.addEventListener("input", () => this.editClip((c) => { c.presentation ??= {}; c.presentation.background ??= { kind: kind.value as "color" | "gradient", colors: [] }; c.presentation.background.colors ??= []; c.presentation.background.colors[i] = input.value; }, false, `backgroundColor${i}`)); body.append(fieldRow(`Color ${i + 1}`, input)); }
		return card;
	}

	private renderShortcuts(): HTMLElement {
		const keys = el("div", "es-keys");
		const item = (label: string, ...caps: string[]) => {
			const span = el("span");
			for (const cap of caps) span.append(el("kbd", "", cap));
			span.append(document.createTextNode(label));
			keys.append(span);
		};
		item("reproducir", "Espacio");
		item("pose anterior / siguiente", "←", "→");
		item("deshacer", "Ctrl Z");
		item("borrar pose", "Supr");
		item("duplicar pose", "Ctrl D");
		item("cerrar", "Esc");
		return keys;
	}

	private renderEmojiPicker(clip: EmoteClip): HTMLElement {
		const pop = el("div", "es-emoji-pop");
		const label = (text: string) => {
			const l = el("div", "es-pop-label", text);
			pop.append(l);
		};
		label("Íconos");
		for (const id of EMOTE_ICON_IDS) {
			const value = `i:${id}`;
			const b = plain("", () => {
				this.emojiOpen = false;
				this.editClip((c) => (c.icon = value), true);
			}, `ico${value === clip.icon ? " on" : ""}`);
			b.title = EMOTE_ICON_LABELS[id];
			b.append(emoteIconNode(value, 20));
			pop.append(b);
		}
		label("Emojis");
		for (const emoji of EMOJI_CHOICES) {
			pop.append(
				plain(emoji, () => {
					this.emojiOpen = false;
					this.editClip((c) => (c.icon = emoji), true);
				}, emoji === clip.icon ? "on" : ""),
			);
		}
		const other = document.createElement("input");
		other.type = "text";
		other.classList.add("vp-input");
		other.placeholder = "Otro: escribe o pega un emoji";
		other.maxLength = EMOTE_CONFIG_LIMITS.maxIcon * 2;
		other.addEventListener("change", () => {
			const value = other.value.trim();
			if (!value) return;
			this.emojiOpen = false;
			this.editClip((c) => (c.icon = value), true);
		});
		pop.append(other);
		return pop;
	}

	/** Clickable figure: picks which part the sliders edit (same colors as the viewport handles). */
	private bodyMapSvg(): SVGSVGElement {
		const svg = svgEl("svg", { viewBox: "0 0 96 140" }) as SVGSVGElement;
		for (const part of BODY_MAP) {
			const shape = part.rect
				? svgEl("rect", { x: part.rect[0], y: part.rect[1], width: part.rect[2], height: part.rect[3], rx: 4 })
				: svgEl("ellipse", { cx: part.ellipse![0], cy: part.ellipse![1], rx: part.ellipse![2], ry: part.ellipse![3] });
			shape.classList.add("part");
			if (part.joint === this.selectedJoint) shape.classList.add("on");
			shape.style.setProperty("--c", JOINT_COLORS[part.joint]);
			shape.dataset.joint = part.joint;
			const title = svgEl("title", {});
			title.textContent = EMOTE_JOINT_LABELS[part.joint];
			shape.append(title);
			shape.addEventListener("click", () => {
				this.selectedJoint = part.joint;
				this.renderInspector();
			});
			svg.append(shape);
		}
		return svg;
	}

	private fillJointFields(container: HTMLElement, key: EmoteKey, joint: EmoteJoint) {
		container.replaceChildren();
		if (joint === "body") {
			container.append(
				rangeField("Altura", key.lift ?? 0, EMOTE_CONFIG_LIMITS.minLift, EMOTE_CONFIG_LIMITS.maxLift, 0.01, (v) => v.toFixed(2), (v) => {
					// The feet are measured once per slider gesture, before the first change.
					if (this.plantFeet && !this.plantRef) {
						this.poseSkin();
						this.plantRef = { R: this.handlePoint("footR"), L: this.handlePoint("footL") };
						const clear = () => (this.plantRef = null);
						window.addEventListener("pointerup", clear, { once: true, capture: true });
						window.addEventListener("keyup", clear, { once: true, capture: true });
					}
					this.editKey((k) => {
						if (Math.abs(v) < 1e-4) delete k.lift;
						else k.lift = round(v, 4);
						this.keepFeet(k);
					});
				}),
			);
		}
		const labels: Record<Axis, string> =
			joint === "body"
				? { x: "Inclinar adelante", y: "Girar todo", z: "Inclinar al lado" }
				: joint === "head"
					? { x: "Arriba / abajo", y: "Girar", z: "Ladear" }
					: { x: "Adelante / atrás", y: "Girar", z: "Al lado" };
		const limit = joint === "body" ? 180 : 225;
		for (const axis of AXES) {
			const value = (key.joints[joint]?.[axis] ?? 0) * DEG;
			container.append(
				rangeField(labels[axis], value, -limit, limit, 1, (v) => `${Math.round(v)}°`, (v) =>
					this.editKey((k) => {
						const rot = { ...(k.joints[joint] || {}) };
						if (Math.abs(v) < 0.5) delete rot[axis];
						else rot[axis] = round(v / DEG, 4);
						if (Object.keys(rot).length) k.joints[joint] = rot;
						else delete k.joints[joint];
					}),
				),
			);
		}
		const bend = BEND_OF_JOINT[joint];
		if (bend) {
			const label = bend.startsWith("elbow") ? "Codo" : "Rodilla";
			container.append(
				rangeField(label, (key[bend] ?? 0) * DEG, 0, EMOTE_CONFIG_LIMITS.maxBend * DEG, 1, (v) => `${Math.round(v)}°`, (v) =>
					this.editKey((k) => (v < 0.5 ? delete k[bend] : (k[bend] = round(v / DEG, 4)))),
				),
			);
		}
		if (joint === "body") {
			container.append(
				switchRow("Pies fijos", "Al subir o bajar se doblan las rodillas", this.plantFeet, (v) => {
					this.plantFeet = v;
				}),
			);
		}
	}

	/** Live update of the slider values while a handle is dragged. */
	private refreshJointFields() {
		const box = this.inspectorEl.querySelector<HTMLElement>('[data-role="joint-fields"]');
		if (box && this.selectedKey) this.fillJointFields(box, this.selectedKey, this.selectedJoint);
	}

	private refreshKeyTimeField() {
		const key = this.selectedKey;
		if (!key) return;
		const field = this.inspectorEl.querySelector<HTMLElement>('[data-role="key-time"]');
		const input = field?.querySelector("input");
		const out = field?.querySelector("output");
		if (input) {
			input.value = String(key.t);
			syncVpRange(input);
		}
		if (out) out.textContent = `${key.t.toFixed(2)} s`;
		const pill = this.inspectorEl.querySelector<HTMLElement>('[data-role="key-pill"]');
		if (pill) pill.textContent = `${key.t.toFixed(2)} s`;
	}

	/** The style cards redraw their curve while a style knob is dragged. */
	private refreshStyleCurves() {
		const clip = this.clip;
		if (!clip) return;
		this.inspectorEl.querySelectorAll<HTMLElement>(".es-style").forEach((card, i) => {
			const style = EMOTE_STYLES[i];
			const old = card.querySelector("svg");
			if (style && old) old.replaceWith(curveSvg(style.id, clip.styleParams));
		});
	}

	/** Poses the user edits: the closing pose of a loop is a copy of pose 1 and does not count. */
	private poseCount(clip: EmoteClip): number {
		return clip.keys.length - (this.loopCloser(clip) ? 1 : 0);
	}

	// --- Viewport overlays -----------------------------------------------

	private renderLegend() {
		const box = this.legendEl;
		box.replaceChildren();
		for (const item of LEGEND) {
			const on = item.joints.includes(this.selectedJoint);
			const dot = el("i");
			dot.style.background = item.color;
			const b = createVpButton({
				label: on && item.joints.length > 1 ? EMOTE_JOINT_LABELS[this.selectedJoint] : item.label,
				title: item.joints.length > 1 ? `${item.label}: cambia entre derecha e izquierda` : item.label,
				size: "xs", icon: dot, variant: on ? "tinted" : "secondary", accent: item.color,
				onClick: () => {
					const i = item.joints.indexOf(this.selectedJoint);
					this.selectedJoint = item.joints[(i + 1) % item.joints.length];
					this.renderInspector();
				},
			});
			b.setAttribute("aria-pressed", String(on));
			box.append(b);
		}
	}

	private updateBadge() {
		const badge = this.badgeEl;
		const clip = this.clip;
		this.playBtn.disabled = !clip;
		const action = this.playing ? "Pausar" : "Reproducir";
		if (this.playBtn.getAttribute("aria-label") !== action) {
			this.playBtn.setAttribute("aria-label", action);
			this.playBtn.title = action + " (Espacio)";
			this.playBtn.replaceChildren(createVpIcon(this.playing ? "pause" : "play", { size: 17 }));
		}
		if (!clip) {
			badge.style.display = "none";
			return;
		}
		badge.style.display = "";
		const key = this.selectedKey;
		let text = "Entre dos poses · arrastra un punto para crear una aquí";
		let kind: "muted" | "success" | "accent" = "muted";
		if (this.playing) {
			text = "Reproduciendo";
			kind = "success";
		} else if (key && Math.abs(this.playhead - key.t) < 0.005) {
			text = `Editando la pose ${this.keysOf(clip).indexOf(key) + 1} de ${this.poseCount(clip)}`;
			kind = "accent";
		}
		if (badge.textContent !== text) {
			badge.replaceChildren(createVpBadge({ text, tone: kind, size: "compact" }));
		}
	}

	private showTip(kind: HandleKind | null, e: PointerEvent) {
		if (!kind) {
			this.tipEl.style.display = "none";
			return;
		}
		const rect = this.viewEl.getBoundingClientRect();
		this.tipEl.textContent = HANDLES.find((h) => h.kind === kind)!.label;
		this.tipEl.style.left = `${e.clientX - rect.left}px`;
		this.tipEl.style.top = `${e.clientY - rect.top}px`;
		this.tipEl.style.display = "block";
	}

	// --- Timeline --------------------------------------------------------

	private renderTimeline() {
		const track = this.trackEl;
		track.replaceChildren();
		this.rulerEl.replaceChildren();
		const clip = this.clip;
		this.loopBtn.setAttribute("aria-pressed", String(!!clip?.loop));
		if (!clip) {
			this.timeEl.textContent = "—";
			return;
		}
		const d = clip.duration;
		const pct = (t: number) => `${(t / d) * 100}%`;

		// Ruler and grid
		const step = d <= 1.5 ? 0.25 : d <= 4 ? 0.5 : 1;
		for (let i = 0; i * step <= d + 1e-6; i++) {
			const t = i * step;
			const label = el("span", "", Number.isInteger(t) ? `${t}s` : String(round(t, 2)));
			label.style.left = pct(t);
			this.rulerEl.append(label);
			if (i > 0 && t < d - 1e-6) {
				const line = el("div", "es-gridline");
				line.style.left = pct(t);
				track.append(line);
			}
		}

		// Segments, colored by the style that drives each one
		const keys = this.keysOf(clip);
		const closer = this.loopCloser(clip);
		const styleOf = (key: EmoteKey) => key.style || clip.style;
		for (let i = 0; i < keys.length - 1; i++) {
			const a = keys[i];
			const b = keys[i + 1];
			const bar = el("div", "es-seg-bar");
			bar.style.left = pct(a.t);
			bar.style.width = `${((b.t - a.t) / d) * 100}%`;
			bar.style.setProperty("--c", STYLE_COLORS[styleOf(a)]);
			track.append(bar);
		}
		const last = keys[keys.length - 1];
		if (clip.loop && keys.length > 1 && !closer && last.t < d - 0.005) {
			// The loop blends back to pose 1 after the last pose.
			const bar = el("div", "es-seg-bar loop");
			bar.style.left = pct(last.t);
			bar.style.width = `${((d - last.t) / d) * 100}%`;
			bar.style.setProperty("--c", STYLE_COLORS[styleOf(last)]);
			const ghost = el("div", "es-key ghost");
			ghost.style.left = "100%";
			ghost.title = "El bucle vuelve a la pose 1";
			ghost.dataset.loopEnd = "1";
			const n = el("div", "es-key-n", "↺1");
			n.style.left = "100%";
			track.append(bar, ghost, n);
		}

		keys.forEach((key, i) => {
			const isCloser = key === closer;
			const selected = key === this.selectedKey;
			const diamond = el("div", `es-key${selected ? " sel" : ""}${isCloser ? " ghost" : ""}`);
			diamond.style.left = pct(key.t);
			diamond.dataset.keyIndex = String(i);
			const style = key.style ? ` · ${EMOTE_STYLES.find((s) => s.id === key.style)?.label}` : "";
			diamond.title = isCloser ? "Final del bucle: igual que la pose 1" : `Pose ${i + 1} · ${key.t.toFixed(2)} s${style}`;
			const n = el("div", `es-key-n${selected ? " sel" : ""}`, isCloser ? "↺1" : String(i + 1));
			n.style.left = pct(key.t);
			track.append(diamond, n);
		});
		for (const [i, key] of (clip.camera?.keys ?? []).entries()) {
			const mark = plain("", () => {
				this.selectedCamKey = key;
				this.cameraView = true;
				this.setPlayhead(key.t, true);
				this.renderInspector();
				this.renderTimeline();
			}, `es-camkey${key === this.selectedCamKey ? " sel" : ""}`);
			mark.addEventListener("pointerdown", (e) => e.stopPropagation());
			mark.style.left = pct(key.t);
			mark.title = `Toma ${i + 1} · ${key.t.toFixed(2)} s`;
			mark.setAttribute("aria-label", mark.title);
			mark.append(icon18("eye", 11));
			track.append(mark);
		}
		const head = el("div", "es-head");
		head.dataset.role = "playhead";
		track.append(head);
		this.renderPlayhead();
	}

	private renderPlayhead() {
		const clip = this.clip;
		const head = this.trackEl.querySelector<HTMLElement>('[data-role="playhead"]');
		if (!clip) return;
		if (head) head.style.left = `${(this.playhead / clip.duration) * 100}%`;
		this.timeEl.replaceChildren(document.createTextNode(`${this.playhead.toFixed(2)} s `), el("small", "", `/ ${clip.duration.toFixed(2)} s`));
		this.updateBadge();
	}

	// ---------------------------------------------------------------------
	// Edits
	// ---------------------------------------------------------------------

	/** Every inspector edit goes through here: undo point (once per gesture), then commit. */
	private lastEditTarget: string | null = null;

	/**
	 * `field` keeps separate controls in separate undo steps: a native dropdown may not deliver the pointerup that
	 * ends a coalesced edit, so changing the light and then the background would otherwise undo together.
	 */
	private editClip(change: (clip: EmoteClip) => void, rerender = false, field?: string) {
		const clip = this.clip;
		if (!clip) return;
		this.undoOnce(field ? `clip:${clip.id}:${field}` : `clip:${clip.id}`);
		change(clip);
		const normalized = normalizeEmoteClip(clip);
		if (normalized) {
			clip.duration = normalized.duration;
			clip.presentation = normalized.presentation;
		}
		this.applyPresentation(clip.presentation);
		this.commit();
		this.renderTimeline();
		if (rerender) {
			this.renderSide();
			this.renderInspector();
		}
	}

	private editKey(change: (key: EmoteKey) => void, rerender = false) {
		const key = this.selectedKey;
		if (!key) return;
		this.undoOnce(`key:${this.clipId}`);
		change(key);
		this.commit();
		if (rerender) {
			this.renderInspector();
			this.renderTimeline();
		}
	}

	/** Sliders fire many input events; group them into one undo step until the pointer is released. */
	private undoOnce(target: string) {
		if (this.lastEditTarget === target) return;
		this.lastEditTarget = target;
		this.pushUndo();
		const reset = () => {
			this.lastEditTarget = null;
			window.removeEventListener("pointerup", reset, true);
			window.removeEventListener("keyup", reset, true);
		};
		window.addEventListener("pointerup", reset, true);
		window.addEventListener("keyup", reset, true);
	}

	// ---------------------------------------------------------------------
	// Saving and testing
	// ---------------------------------------------------------------------

	private async saveToPlatform() {
		this.flushSync();
		// Same map id the construction menu's "Guardar en Plataforma" uses.
		const mapId = this.game?.roomId || this.game?.activePlatformMap?.id;
		if (!mapId || typeof this.game?.saveMap !== "function") {
			this.setStatus("Los emotes ya están en este mapa. Para guardarlos usa Construcción > Guardar mapa.");
			return;
		}
		this.setStatus("Guardando…", "accent");
		try {
			const saved = await savePlatformMapForRoom(mapId, this.game.saveMap());
			if (saved) this.game.activePlatformMap = saved;
			this.unsaved = false;
			this.setStatus("Guardado en el mapa", "success");
		} catch (err: any) {
			trackEngine("emotes", "save_failed");
			this.setStatus(`No se pudo guardar: ${err?.message || err}`, "danger");
		}
	}

	private testInGame() {
		const clip = this.clip;
		const skin = this.game?.character?.polygonModelSkin;
		if (!clip || !skin?.emotePlayer) return;
		const stored = findEmote(this.game, clip.id) || clip;
		this.close();
		// Opened from the construction menu: hide it too, or it covers the character.
		const menu = this.game?.constructionMenu;
		if (menu?.isVisible && typeof menu.toggle === "function") menu.toggle();
		skin.emotePlayer.play(stored);
	}

	// ---------------------------------------------------------------------
	// Keyboard
	// ---------------------------------------------------------------------

	/** While the studio is open, the game never sees the keyboard. */
	private blockKey = (e: KeyboardEvent) => {
		e.stopPropagation();
	};

	private onKey(e: KeyboardEvent) {
		e.stopPropagation();
		const target = e.target as HTMLElement;
		const typing = target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA");
		const key = e.key.toLowerCase();
		if (key === "escape") {
			e.preventDefault();
			if (typing) target.blur();
			else this.onEscape();
			return;
		}
		if ((e.ctrlKey || e.metaKey) && key === "d" && !typing) {
			e.preventDefault();
			this.duplicateKey();
			return;
		}
		if ((e.ctrlKey || e.metaKey) && key === "z" && !typing) {
			e.preventDefault();
			if (e.shiftKey) this.redo();
			else this.undo();
			return;
		}
		if ((e.ctrlKey || e.metaKey) && key === "y" && !typing) {
			e.preventDefault();
			this.redo();
			return;
		}
		if (typing) return;
		if (key === " ") {
			e.preventDefault();
			this.togglePlay();
			return;
		}
		if ((key === "delete" || key === "backspace") && this.selectedKey) {
			e.preventDefault();
			this.deleteKey();
			return;
		}
		if (key === "arrowleft" || key === "arrowright") {
			e.preventDefault();
			this.stepPose(key === "arrowright" ? 1 : -1);
		}
	}

	/** ←/→: previous or next pose (the loop closer is skipped, it mirrors pose 1). */
	private stepPose(dir: 1 | -1) {
		const clip = this.clip;
		if (!clip) return;
		const closer = this.loopCloser(clip);
		const keys = this.keysOf(clip).filter((k) => k !== closer);
		if (!keys.length) return;
		const current = this.selectedKey && Math.abs(this.playhead - this.selectedKey.t) < 0.005 ? keys.indexOf(this.selectedKey) : -1;
		let next: EmoteKey | undefined;
		if (current >= 0) next = keys[(current + dir + keys.length) % keys.length];
		else next = dir > 0 ? keys.find((k) => k.t > this.playhead) ?? keys[0] : [...keys].reverse().find((k) => k.t < this.playhead) ?? keys[keys.length - 1];
		this.selectKey(next);
	}
}

// -------------------------------------------------------------------------
// Small DOM helpers (text only, creator data never goes through innerHTML)
// -------------------------------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

function button(label: string, onClick: () => void, extra = ""): HTMLButtonElement {
	const b = createVpButton({
		label: label || undefined, size: "sm", className: ("es-btn " + extra).trim(),
		variant: extra.includes("primary") ? "primary" : extra.includes("danger") ? "danger" : extra.includes("ghost") ? "ghost" : "secondary",
	});
	b.addEventListener("click", (e) => {
		e.preventDefault();
		onClick();
	});
	return b;
}

/** Service icons are independent of creator-provided emote artwork. */
function icon18(name: VpIconName, size = 18): HTMLSpanElement {
	const span = el("span", "es-i");
	span.append(createVpIcon(name, { size }));
	return span;
}

/** Emote icon in a fixed box (line icon or the creator's emoji). */
function icoBox(icon: string, size: number): HTMLSpanElement {
	const box = el("span", "es-ico");
	box.append(emoteIconNode(icon, size));
	return box;
}

function tileIcon(icon: string): HTMLDivElement {
	const box = el("div", "es-tile-ico");
	box.append(emoteIconNode(icon, 28));
	return box;
}

function ibutton(icon: VpIconName, label: string, onClick: () => void, extra = ""): HTMLButtonElement {
	const b = button("", onClick, extra);
	b.append(icon18(icon, extra.includes("icon") ? 17 : 15));
	if (label) b.append(el("span", "", label));
	return b;
}

function plain(label: string, onClick: () => void, className: string): HTMLButtonElement {
	const b = el("button", className, label);
	b.type = "button";
	b.addEventListener("click", (e) => {
		e.preventDefault();
		onClick();
	});
	return b;
}

/** Section title, with an optional count or badge on the right. */
function heading(title: string, extra?: string | HTMLElement): HTMLDivElement {
	const h = el("div", "es-h");
	h.append(el("span", "", title));
	if (typeof extra === "string") h.append(el("small", "", extra));
	else if (extra) h.append(extra);
	return h;
}

function switchRow(title: string, description: string, value: boolean, onChange: (v: boolean) => void): HTMLDivElement {
	const row = el("div", "es-switch");
	const text = el("div");
	text.append(el("b", "", title), el("span", "", description));
	const toggle = el("button", `es-toggle${value ? " on" : ""}`);
	toggle.type = "button";
	toggle.title = title;
	toggle.setAttribute("role", "switch");
	toggle.setAttribute("aria-checked", String(value));
	toggle.addEventListener("click", (e) => {
		e.preventDefault();
		const next = !toggle.classList.contains("on");
		toggle.classList.toggle("on", next);
		toggle.setAttribute("aria-checked", String(next));
		onChange(next);
	});
	row.append(text, toggle);
	return row;
}

/** Paints the part of a range track left of the thumb. */


/** Round gradient for the studio floor and the contact shadow (center, middle, edge colors). */
function radialTexture(stops: [string, string, string]): THREE.CanvasTexture {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 256;
	const ctx = canvas.getContext("2d")!;
	const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
	g.addColorStop(0, stops[0]);
	g.addColorStop(0.55, stops[1]);
	g.addColorStop(1, stops[2]);
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, 256, 256);
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	return texture;
}

function svgEl(tag: string, attrs: Record<string, string | number>): SVGElement {
	const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
	for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
	return node;
}

/** Small drawing of how a style travels from one pose (bottom line) to the next (top line). */
function curveSvg(style: EmoteStyle, params?: EmoteStyleParams): SVGSVGElement {
	const W = 46;
	const H = 28;
	const pad = 4;
	const p = resolveStyleParams(params);
	const steps = Math.min(12, Math.max(2, Math.round(p.fps / 2)));
	const values: [number, number][] = [];
	for (let i = 0; i <= 48; i++) {
		const x = i / 48;
		const u = style === "stopmotion" ? Math.min(1, Math.floor(x * steps) / steps) : x;
		values.push([x, styleEase(style, u, p)]);
	}
	const lo = Math.min(0, ...values.map((v) => v[1]));
	const hi = Math.max(1, ...values.map((v) => v[1]));
	const y = (v: number) => H - pad - ((v - lo) / (hi - lo)) * (H - pad * 2);
	const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}` }) as SVGSVGElement;
	for (const level of [0, 1]) {
		svg.append(svgEl("line", { x1: pad, x2: W - pad, y1: y(level), y2: y(level), stroke: "color-mix(in srgb, var(--vp-muted) 25%, transparent)", "stroke-width": 1, "stroke-dasharray": "2 2" }));
	}
	const points = values.map(([x, v]) => `${(pad + x * (W - pad * 2)).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
	svg.append(svgEl("polyline", { points, fill: "none", stroke: "var(--c)", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }));
	return svg;
}

function rangeField(label: string, value: number, min: number, max: number, step: number, fmt: (v: number) => string, onInput: (v: number) => void): HTMLDivElement {
	const row = el("div", "es-field");
	const input = document.createElement("input");
	input.type = "range";
	input.classList.add("vp-range");
	input.min = String(min);
	input.max = String(max);
	input.step = String(step);
	input.value = String(value);
	syncVpRange(input);
	const out = el("output", "", fmt(value));
	input.addEventListener("input", () => {
		const v = Number(input.value);
		syncVpRange(input);
		out.textContent = fmt(v);
		onInput(v);
	});
	row.append(el("label", "", label), input, out);
	return row;
}

function fieldRow(label: string, control: HTMLElement): HTMLDivElement {
	const row = el("div", "es-field two");
	row.append(el("label", "", label), control);
	return row;
}

function textField(label: string, value: string, max: number, onChange: (v: string) => void): HTMLDivElement {
	const row = el("div", "es-field two");
	const input = document.createElement("input");
	input.type = "text";
	input.classList.add("vp-input");
	input.value = value;
	input.maxLength = max * 2;
	input.addEventListener("change", () => onChange(input.value.trim()));
	row.append(el("label", "", label), input);
	return row;
}

function checkField(label: string, value: boolean, onChange: (v: boolean) => void): HTMLDivElement {
	const row = el("div", "es-field two");
	const input = document.createElement("input");
	input.type = "checkbox";
	input.classList.add("vp-check");
	input.checked = value;
	input.style.justifySelf = "start";
	input.addEventListener("change", () => onChange(input.checked));
	row.append(el("label", "", label), input);
	return row;
}

function selectField(label: string, options: [string, string][], value: string, onChange: (v: string) => void): HTMLDivElement {
	const row = el("div", "es-field two");
	const select = document.createElement("select");	select.classList.add("vp-select");
	for (const [id, text] of options) select.append(new Option(text, id, false, id === value));
	select.addEventListener("change", () => onChange(select.value));
	row.append(el("label", "", label), select);
	return row;
}

function round(v: number, digits: number) {
	const f = Math.pow(10, digits);
	return Math.round(v * f) / f;
}

function swap<T>(list: T[], a: number, b: number): T[] {
	if (b < 0 || b >= list.length) return list;
	const next = [...list];
	[next[a], next[b]] = [next[b], next[a]];
	return next;
}

/** Replaces a key's contents in place, so references to it (selection, drag) stay valid. */
function replaceKeyContents(key: EmoteKey, next: EmoteKey) {
	for (const prop of Object.keys(key) as (keyof EmoteKey)[]) delete key[prop];
	Object.assign(key, next);
	if (!key.style) delete key.style;
}

let studio: EmoteStudio | null = null;

/** Opens the shared emote studio for this game (created on first use). */
export function openEmoteStudio(game: any, clipId?: string): EmoteStudio {
	if (!studio || (studio as any).game !== game) {
		studio?.dispose();
		studio = new EmoteStudio(game);
	}
	studio.open(clipId);
	return studio;
}
