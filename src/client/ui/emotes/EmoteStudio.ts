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
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { PolygonModelSkin } from "../../character/models/polygon/PolygonModelSkin";
import type { EmoteBend, EmoteClip, EmoteJoint, EmoteKey, EmoteStyle, EmoteStyleParams } from "../../character/emotes/emote.types";
import { EMOTE_BENDS, EMOTE_JOINTS, EMOTE_JOINT_LABELS, EMOTE_STYLES } from "../../character/emotes/emote.types";
import { DEFAULT_WHEEL_IDS, EMOTE_LIBRARY } from "../../character/emotes/EmoteLibrary";
import { STYLE_PARAM_RANGES, resolveStyleParams } from "../../character/emotes/EmoteStyles";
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
import { getMap, listMaps, type PlatformMap } from "../../platform/api";
import { savePlatformMapForRoom } from "../../platform/mapRuntime";
import { ensureViperTheme } from "../viperTheme";

const STYLE_ID = "emote-studio-style";
const DEG = 180 / Math.PI;

/** Studio preview shows every joint (unset values are the neutral pose). */
const FULL_USAGE: EmoteUsage = {
	axes: new Map(EMOTE_JOINTS.filter((j) => j !== "body").map((j) => [j, [...AXES]] as [EmoteJoint, Axis[]])),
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
	{ kind: "body", joint: "body", color: 0xffffff, label: "Altura" },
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

const CSS = `
#emote-studio { position: fixed; inset: 0; z-index: 9500; display: none; flex-direction: column;
	background: var(--viper-bg, #090b0e); color: var(--viper-text, #f1f5f9); font: 13px var(--viper-font-ui, system-ui, sans-serif); }
#emote-studio.open { display: flex; }
#emote-studio button { font: inherit; color: inherit; cursor: pointer; }
#emote-studio input, #emote-studio select { font: inherit; color: inherit; background: #0f141c; border: 1px solid #263040; border-radius: 6px; padding: 4px 6px; min-width: 0; }
#emote-studio input[type=range] { padding: 0; accent-color: var(--viper-accent, #00d2ff); }
#emote-studio .es-top { display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-bottom: 1px solid #1c2430; background: #0c1017; }
#emote-studio .es-title { font-family: var(--viper-font-display, inherit); font-weight: 700; letter-spacing: .12em; text-transform: uppercase; font-size: 16px; }
#emote-studio .es-status { margin-left: auto; min-width: 0; color: var(--viper-muted, #9aa4b2); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#emote-studio .es-top .es-btn { white-space: nowrap; flex-shrink: 0; }
#emote-studio .es-btn { background: #141b26; border: 1px solid #263040; border-radius: 8px; padding: 6px 10px; }
#emote-studio .es-btn:hover { border-color: var(--viper-accent, #00d2ff); }
#emote-studio .es-btn.primary { background: color-mix(in srgb, var(--viper-accent, #00d2ff) 22%, #0c1017); border-color: var(--viper-accent, #00d2ff); }
#emote-studio .es-btn.danger:hover { border-color: var(--viper-danger, #ff3b47); color: var(--viper-danger, #ff3b47); }
#emote-studio .es-btn:disabled { opacity: .4; cursor: default; }
#emote-studio .es-body { flex: 1; display: flex; min-height: 0; }
#emote-studio .es-side { width: 250px; overflow-y: auto; padding: 10px; border-right: 1px solid #1c2430; display: flex; flex-direction: column; gap: 12px; background: #0b0f15; }
#emote-studio .es-inspector { width: 320px; overflow-y: auto; padding: 10px; border-left: 1px solid #1c2430; display: flex; flex-direction: column; gap: 12px; background: #0b0f15; }
#emote-studio h4 { margin: 0 0 6px; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--viper-muted, #9aa4b2); }
#emote-studio .es-list { display: flex; flex-direction: column; gap: 4px; }
#emote-studio .es-row { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 8px; border: 1px solid transparent; background: #111824; }
#emote-studio .es-row.sel { border-color: var(--viper-accent, #00d2ff); }
#emote-studio .es-row .es-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
#emote-studio .es-row .es-ico { font-size: 18px; width: 22px; text-align: center; }
#emote-studio .es-mini { background: none; border: none; padding: 2px 4px; color: var(--viper-muted, #9aa4b2); }
#emote-studio .es-mini:hover { color: var(--viper-text, #fff); }
#emote-studio .es-empty { color: var(--viper-muted, #9aa4b2); font-size: 12px; line-height: 1.4; }
#emote-studio .es-view { flex: 1; position: relative; min-width: 0; }
#emote-studio .es-view canvas { display: block; width: 100%; height: 100%; }
#emote-studio .es-hint { position: absolute; left: 12px; top: 10px; font-size: 12px; color: var(--viper-muted, #9aa4b2); pointer-events: none; text-shadow: 0 1px 4px #000; }
#emote-studio .es-legend { position: absolute; left: 12px; bottom: 10px; display: flex; gap: 10px; font-size: 11px; color: var(--viper-muted, #9aa4b2); pointer-events: none; }
#emote-studio .es-legend i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 4px; vertical-align: -1px; }
#emote-studio .es-field { display: grid; grid-template-columns: 96px 1fr 52px; align-items: center; gap: 6px; margin-bottom: 6px; }
#emote-studio .es-field.two { grid-template-columns: 96px 1fr; }
#emote-studio .es-field label { color: var(--viper-muted, #9aa4b2); font-size: 12px; }
#emote-studio .es-field output { text-align: right; font-variant-numeric: tabular-nums; font-size: 12px; }
#emote-studio .es-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; }
#emote-studio .es-chip { padding: 4px 8px; border-radius: 999px; border: 1px solid #263040; background: #111824; font-size: 12px; }
#emote-studio .es-chip.on { border-color: var(--viper-accent, #00d2ff); color: var(--viper-accent, #00d2ff); }
#emote-studio .es-actions { display: flex; flex-wrap: wrap; gap: 6px; }
#emote-studio .es-card { background: #0f141c; border: 1px solid #1c2430; border-radius: 10px; padding: 10px; }
#emote-studio .es-timeline { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-top: 1px solid #1c2430; background: #0c1017; }
#emote-studio .es-time { font-variant-numeric: tabular-nums; width: 108px; color: var(--viper-muted, #9aa4b2); }
#emote-studio .es-track { flex: 1; position: relative; height: 38px; border-radius: 8px; background: #111824; border: 1px solid #1c2430; cursor: pointer; }
#emote-studio .es-tick { position: absolute; top: 0; bottom: 0; width: 1px; background: #1c2430; }
#emote-studio .es-key { position: absolute; top: 50%; width: 14px; height: 14px; margin: -7px 0 0 -7px; transform: rotate(45deg); background: #3a4a60; border: 1px solid #6b7c93; cursor: ew-resize; }
#emote-studio .es-key.sel { background: var(--viper-accent, #00d2ff); border-color: #fff; }
#emote-studio .es-head { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; background: var(--viper-danger, #ff3b47); pointer-events: none; }
`;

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
	private timeEl!: HTMLSpanElement;
	private playBtn!: HTMLButtonElement;
	private statusEl!: HTMLSpanElement;
	private undoBtn!: HTMLButtonElement;
	private redoBtn!: HTMLButtonElement;

	private renderer: THREE.WebGLRenderer | null = null;
	private scene = new THREE.Scene();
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
		ensureViperTheme();
		if (!document.getElementById(STYLE_ID)) {
			const style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = CSS;
			document.head.appendChild(style);
		}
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
			this.undoStack = [];
			this.redoStack = [];
			this.ensureViewport();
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
		this.renderer?.forceContextLoss();
		this.renderer = null;
		this.root.remove();
	}

	// ---------------------------------------------------------------------
	// Layout
	// ---------------------------------------------------------------------

	private buildLayout() {
		const top = el("div", "es-top");
		const title = el("span", "es-title", "Estudio de emotes");
		this.undoBtn = button("↶ Deshacer", () => this.undo());
		this.redoBtn = button("↷ Rehacer", () => this.redo());
		const test = button("▶ Probar en mi personaje", () => this.testInGame());
		const save = button("💾 Guardar en el mapa", () => void this.saveToPlatform(), "primary");
		this.statusEl = el("span", "es-status", "");
		const closeBtn = button("Cerrar", () => this.close());
		top.append(title, this.undoBtn, this.redoBtn, test, save, this.statusEl, closeBtn);

		const body = el("div", "es-body");
		this.sideEl = el("div", "es-side");
		this.viewEl = el("div", "es-view");
		this.inspectorEl = el("div", "es-inspector");
		const hint = el("div", "es-hint", "Arrastra los puntos para posar · arrastra el fondo para girar la cámara · rueda para acercar");
		const legend = el("div", "es-legend");
		legend.innerHTML = `<span><i style="background:#00d2ff"></i>Manos</span><span><i style="background:#ffb020"></i>Pies</span><span><i style="background:#ff5fa2"></i>Cabeza</span><span><i style="background:#5be37d"></i>Torso</span><span><i style="background:#fff"></i>Altura</span>`;
		this.viewEl.append(hint, legend);
		body.append(this.sideEl, this.viewEl, this.inspectorEl);

		const timeline = el("div", "es-timeline");
		this.playBtn = button("▶", () => this.togglePlay());
		this.playBtn.style.width = "38px";
		const rewind = button("⏮", () => this.setPlayhead(0, true));
		this.timeEl = el("span", "es-time", "0.00 / 0.00 s");
		this.trackEl = el("div", "es-track");
		this.trackEl.addEventListener("pointerdown", (e) => this.onTrackDown(e));
		this.trackEl.addEventListener("pointermove", (e) => this.onTrackMove(e));
		this.trackEl.addEventListener("pointerup", (e) => this.onTrackUp(e));
		const addKey = button("+ Pose", () => this.addKeyAtPlayhead(), "primary");
		const dupKey = button("Duplicar", () => this.duplicateKey());
		const delKey = button("Borrar pose", () => this.deleteKey(), "danger");
		timeline.append(this.playBtn, rewind, this.timeEl, this.trackEl, addKey, dupKey, delKey);

		this.root.append(top, body, timeline);
	}

	private ensureViewport() {
		if (this.renderer) return;
		const renderer = new THREE.WebGLRenderer({ antialias: true });
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		renderer.outputColorSpace = THREE.SRGBColorSpace;
		this.renderer = renderer;
		this.viewEl.prepend(renderer.domElement);

		this.scene.background = new THREE.Color(0x10141b);
		this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a1f28, 1.4));
		const sun = new THREE.DirectionalLight(0xffffff, 1.6);
		sun.position.set(2, 4, 3);
		this.scene.add(sun);
		const grid = new THREE.GridHelper(6, 24, 0x2a3546, 0x18202c);
		this.scene.add(grid);
		const disc = new THREE.Mesh(new THREE.CircleGeometry(0.8, 40), new THREE.MeshBasicMaterial({ color: 0x00d2ff, transparent: true, opacity: 0.07 }));
		disc.rotation.x = -Math.PI / 2;
		disc.position.y = 0.002;
		this.scene.add(disc);

		this.camera.position.set(1.6, 1.5, 3.1);
		const controls = new OrbitControls(this.camera, renderer.domElement);
		controls.target.set(0, 0.95, 0);
		controls.enableDamping = true;
		controls.minDistance = 1.2;
		controls.maxDistance = 8;
		controls.update();
		this.controls = controls;

		const skin = new PolygonModelSkin(this.scene, false);
		skin.setVisible(true);
		const url = this.game?.character?.polygonModelSkin?.skinUrl || skin.skinUrl;
		skin.applySkinTexture(url);
		if (skin.model) skin.model.rotation.y = 0;
		this.skin = skin;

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

	private setStatus(text: string) {
		this.statusEl.textContent = text;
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
			: { id, name: "Nuevo emote", icon: "✨", duration: 1.5, loop: false, style: "cartoon", keys: [{ t: 0, joints: {} }, { t: 0.75, joints: { armR: { z: -2.4 } } }, { t: 1.5, joints: {} }] };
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

	private renderImport(): HTMLElement {
		const box = el("div");
		box.append(el("h4", "", "Importar de otro mapa"));
		if (this.importMaps === null) {
			if (this.importState === "idle") void this.loadImportMaps();
			box.append(el("div", "es-empty", this.importState === "error" ? "No se pudo cargar la lista de mapas." : "Cargando mapas…"));
			return box;
		}
		const pick = document.createElement("select");
		pick.style.width = "100%";
		pick.append(new Option(this.importMaps.length ? "Elige un mapa…" : "No hay otros mapas tuyos ni publicados", ""));
		for (const map of this.importMaps) pick.append(new Option(map.name, map.slug));
		pick.value = this.importSource?.slug ?? "";
		pick.onchange = () => void this.pickImportMap(pick.value);
		box.append(pick);

		const source = this.importSource;
		if (!source) return box;
		if (this.importState === "loading") {
			box.append(el("div", "es-empty", "Leyendo emotes…"));
			return box;
		}
		if (this.importState === "error") {
			box.append(el("div", "es-empty", "No se pudo abrir ese mapa."));
			return box;
		}
		if (!source.clips.length) {
			box.append(el("div", "es-empty", "Ese mapa no tiene emotes propios."));
			return box;
		}
		const list = el("div", "es-list");
		list.style.marginTop = "6px";
		for (const clip of source.clips) {
			const row = el("div", "es-row");
			const name = el("span", "es-name", clip.name);
			name.title = "Copiar a este mapa";
			name.onclick = () => this.importClips([clip], source.name);
			row.append(el("span", "es-ico", clip.icon), name, el("span", "es-mini", "+"));
			list.append(row);
		}
		box.append(list);
		if (source.clips.length > 1) {
			const all = button(`Importar los ${source.clips.length}`, () => this.importClips(source.clips, source.name));
			all.style.marginTop = "6px";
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
			this.selectKey(existing);
			return;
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
		this.playBtn.textContent = this.playing ? "⏸" : "▶";
	}

	private setPlayhead(t: number, pause = false) {
		const clip = this.clip;
		this.playhead = clip ? THREE.MathUtils.clamp(t, 0, clip.duration) : 0;
		if (pause) {
			this.playing = false;
			this.playBtn.textContent = "▶";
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
		this.controls?.update();
		this.renderer?.render(this.scene, this.camera);
	};

	/** Neutral pose, then the clip's pose at the playhead, then the handles on top. */
	private poseSkin() {
		const skin = this.skin;
		if (!skin?.model) return;
		for (const joint of EMOTE_JOINTS) jointGroup(skin, joint)?.rotation.set(0, 0, 0);
		skin.pivotGroup.position.set(0, 0.9, 0);
		skin.upperBodyGroup.position.set(0, 0, 0);
		const clip = this.clip;
		if (clip) {
			writePose(skin, samplePose(clip, this.keysOf(clip), FULL_USAGE, this.playhead), 1);
		} else {
			writePose(skin, { joints: {}, bends: { elbowR: 0, elbowL: 0, kneeR: 0, kneeL: 0 } }, 1);
		}
		skin.model.updateMatrixWorld(true);
		this.placeHandles();
	}

	private placeHandles() {
		const key = this.selectedKey;
		const editable = !!key && !this.playing && Math.abs(this.playhead - key.t) < 0.005;
		for (const h of HANDLES) {
			const mesh = this.handles.get(h.kind)!;
			mesh.visible = editable;
			if (!editable) continue;
			mesh.position.copy(this.handlePoint(h.kind));
			const selected = h.joint === this.selectedJoint;
			mesh.scale.setScalar(selected ? 1.35 : 1);
			(mesh.material as THREE.MeshBasicMaterial).opacity = selected ? 1 : 0.75;
		}
	}

	/** World position of a handle for the current pose. */
	private handlePoint(kind: HandleKind): THREE.Vector3 {
		const skin = this.skin;
		const key = this.selectedKey;
		const limb = LIMB_OF[kind];
		if (limb) {
			const group = jointGroup(skin, HANDLES.find((h) => h.kind === kind)!.joint)!;
			return group.localToWorld(limbTip(limb.isArm, key?.[limb.bend] ?? 0));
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
		if (!kind || !this.selectedKey) return;
		e.preventDefault();
		e.stopPropagation();
		const handle = HANDLES.find((h) => h.kind === kind)!;
		this.selectedJoint = handle.joint;
		const point = this.handlePoint(kind);
		const normal = this.camera.getWorldDirection(new THREE.Vector3());
		this.dragging = { kind, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point), startY: point.y, startLift: this.selectedKey.lift ?? 0 };
		this.plantRef = kind === "body" ? { R: this.handlePoint("footR"), L: this.handlePoint("footL") } : null;
		if (this.controls) this.controls.enabled = false;
		this.renderer?.domElement.setPointerCapture(e.pointerId);
		this.pushUndo();
		this.renderInspector();
	}

	private onViewMove(e: PointerEvent) {
		const canvas = this.renderer?.domElement;
		if (!this.dragging) {
			if (canvas) canvas.style.cursor = this.pickHandle(e) ? "grab" : "";
			return;
		}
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
		this.renderer?.domElement.releasePointerCapture?.(e.pointerId);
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
		this.setPlayhead(this.trackTime(e), true);
		this.selectedKey = clip.keys.find((k) => Math.abs(k.t - this.playhead) < 0.02) || this.selectedKey;
		this.renderTimeline();
		this.renderInspector();
	}

	private onTrackMove(e: PointerEvent) {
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

	private renderSide() {
		const side = this.sideEl;
		side.replaceChildren();

		const mine = el("div");
		mine.append(el("h4", "", "Emotes de este mapa"));
		const list = el("div", "es-list");
		if (!this.config.clips.length) list.append(el("div", "es-empty", "Todavía no hay emotes propios. Crea uno nuevo o parte de una plantilla."));
		for (const clip of this.config.clips) {
			const row = el("div", `es-row${clip.id === this.clipId ? " sel" : ""}`);
			const name = el("span", "es-name", clip.name);
			name.title = "Editar";
			name.onclick = () => this.selectClip(clip.id);
			const del = button("✕", () => this.deleteClip(clip.id), "es-mini");
			del.title = "Borrar emote";
			row.append(el("span", "es-ico", clip.icon), name, del);
			list.append(row);
		}
		mine.append(list);
		const newBtn = button("+ Nuevo emote", () => this.createClip(), "primary");
		newBtn.style.marginTop = "6px";
		newBtn.style.width = "100%";
		mine.append(newBtn);

		const templates = el("div");
		templates.append(el("h4", "", "Plantillas (se copian)"));
		const tlist = el("div", "es-list");
		for (const clip of EMOTE_LIBRARY) {
			const row = el("div", "es-row");
			const name = el("span", "es-name", clip.name);
			name.title = "Crear una copia editable";
			name.onclick = () => this.createClip(clip);
			row.append(el("span", "es-ico", clip.icon), name, el("span", "es-mini", "+"));
			tlist.append(row);
		}
		templates.append(tlist);

		const wheelBox = el("div");
		wheelBox.append(el("h4", "", `Rueda del mapa (tecla B) · máx. ${EMOTE_CONFIG_LIMITS.maxWheel}`));
		const wheel = this.currentWheel();
		const wlist = el("div", "es-list");
		wheel.forEach((id, i) => {
			const clip = this.clipById(id);
			if (!clip) return;
			const row = el("div", "es-row");
			const up = button("▲", () => this.setWheel(swap(wheel, i, i - 1)), "es-mini");
			const down = button("▼", () => this.setWheel(swap(wheel, i, i + 1)), "es-mini");
			const remove = button("✕", () => this.setWheel(wheel.filter((w) => w !== id)), "es-mini");
			up.disabled = i === 0;
			down.disabled = i === wheel.length - 1;
			row.append(el("span", "es-mini", String((i + 1) % 10)), el("span", "es-ico", clip.icon), el("span", "es-name", clip.name), up, down, remove);
			wlist.append(row);
		});
		wheelBox.append(wlist);
		const add = document.createElement("select");
		add.style.width = "100%";
		add.style.marginTop = "6px";
		add.append(new Option("+ Añadir a la rueda…", ""));
		for (const clip of [...EMOTE_LIBRARY, ...this.config.clips]) {
			if (!wheel.includes(clip.id)) add.append(new Option(`${clip.icon} ${clip.name}`, clip.id));
		}
		add.disabled = wheel.length >= EMOTE_CONFIG_LIMITS.maxWheel;
		add.onchange = () => {
			if (add.value) this.setWheel([...wheel, add.value]);
		};
		wheelBox.append(add);

		side.append(mine, wheelBox, this.renderImport(), templates);
	}

	private renderInspector() {
		const box = this.inspectorEl;
		box.replaceChildren();
		const clip = this.clip;
		if (!clip) {
			box.append(el("div", "es-empty", "Elige un emote de la lista o crea uno nuevo para empezar."));
			return;
		}

		// --- Emote settings
		const emote = el("div", "es-card");
		emote.append(el("h4", "", "Emote"));
		emote.append(
			// Name and icon only show in the side list: re-rendering the inspector here would drop the focus on Tab.
			textField("Nombre", clip.name, EMOTE_CONFIG_LIMITS.maxName, (v) => { this.editClip((c) => (c.name = v || "Emote")); this.renderSide(); }),
			textField("Icono", clip.icon, EMOTE_CONFIG_LIMITS.maxIcon, (v) => { this.editClip((c) => (c.icon = v || "✨")); this.renderSide(); }),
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
			checkField("En bucle", clip.loop, (v) => {
				this.editClip((c) => (c.loop = v), true);
				if (v) this.setStatus("En bucle: el final vuelve solo a la pose 1");
			}),
			selectField("Estilo", EMOTE_STYLES.map((s) => [s.id, s.label]), clip.style, (v) => this.editClip((c) => (c.style = v as EmoteStyle), true)),
		);
		const params = resolveStyleParams(clip.styleParams);
		const usedStyles = new Set<EmoteStyle>([clip.style, ...clip.keys.map((k) => k.style).filter((s): s is EmoteStyle => !!s)]);
		for (const [name, range] of Object.entries(STYLE_PARAM_RANGES) as [keyof EmoteStyleParams, (typeof STYLE_PARAM_RANGES)[keyof EmoteStyleParams]][]) {
			if (!usedStyles.has(range.style)) continue;
			emote.append(
				rangeField(range.label, params[name], range.min, range.max, range.step, (v) => (range.step >= 1 ? String(v) : v.toFixed(2)), (v) =>
					this.editClip((c) => {
						c.styleParams = { ...(c.styleParams || {}), [name]: v };
					}),
				),
			);
		}
		box.append(emote);

		// --- Selected pose
		const key = this.selectedKey;
		const pose = el("div", "es-card");
		const keys = this.keysOf(clip);
		pose.append(el("h4", "", key ? `Pose ${keys.indexOf(key) + 1} de ${keys.length}` : "Pose"));
		if (!key) {
			pose.append(el("div", "es-empty", "Haz clic en un rombo de la línea de tiempo, o pulsa “+ Pose”."));
			box.append(pose);
			return;
		}
		const timeField = rangeField("Tiempo", key.t, 0, clip.duration, 0.01, (v) => `${v.toFixed(2)} s`, (v) => {
			if (clip.keys.some((k) => k !== key && Math.abs(k.t - v) < 0.02)) return;
			this.editKey((k) => (k.t = round(v, 3)));
			this.setPlayhead(key.t);
			this.renderTimeline();
		});
		timeField.dataset.role = "key-time";
		pose.append(
			timeField,
			selectField("Hacia la siguiente", [["", "Estilo del emote"], ...EMOTE_STYLES.map((s) => [s.id, s.label] as [string, string])], key.style || "", (v) =>
				this.editKey((k) => (v ? (k.style = v as EmoteStyle) : delete k.style), true),
			),
		);

		const chips = el("div", "es-chips");
		for (const joint of EMOTE_JOINTS) {
			const chip = button(EMOTE_JOINT_LABELS[joint], () => {
				this.selectedJoint = joint;
				this.renderInspector();
			}, `es-chip${joint === this.selectedJoint ? " on" : ""}`);
			chips.append(chip);
		}
		pose.append(chips);

		const joint = this.selectedJoint;
		const jointBox = el("div");
		jointBox.dataset.role = "joint-fields";
		this.fillJointFields(jointBox, key, joint);
		pose.append(jointBox);

		const actions = el("div", "es-actions");
		actions.append(
			button("⇋ Espejo", () => this.mirrorSelected()),
			button("Copiar pose", () => this.copyPose()),
			button("Pegar pose", () => this.pastePose()),
			button(`Reiniciar ${EMOTE_JOINT_LABELS[joint].toLowerCase()}`, () => this.resetJoint(joint)),
			button("Pose neutra", () => this.resetPose(), "danger"),
		);
		pose.append(actions);
		box.append(pose);

		const help = el("div", "es-empty", "Consejo: arrastra las manos y los pies en el visor y los codos y rodillas se doblan solos. Usa los deslizadores para el giro fino. Ctrl+Z deshace, Espacio reproduce.");
		box.append(help);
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
				checkField("Pies fijos", this.plantFeet, (v) => {
					this.plantFeet = v;
				}),
			);
			return;
		}
		const labels: Record<Axis, string> = { x: "Adelante / atrás", y: "Girar", z: "Lado" };
		for (const axis of AXES) {
			const value = (key.joints[joint]?.[axis] ?? 0) * DEG;
			container.append(
				rangeField(labels[axis], value, -225, 225, 1, (v) => `${Math.round(v)}°`, (v) =>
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
	}

	/** Live update of the slider values while a handle is dragged. */
	private refreshJointFields() {
		const box = this.inspectorEl.querySelector<HTMLElement>('[data-role="joint-fields"]');
		if (box && this.selectedKey) this.fillJointFields(box, this.selectedKey, this.selectedJoint);
		this.inspectorEl.querySelectorAll(".es-chip").forEach((chip, i) => chip.classList.toggle("on", EMOTE_JOINTS[i] === this.selectedJoint));
	}

	private refreshKeyTimeField() {
		const field = this.inspectorEl.querySelector<HTMLElement>('[data-role="key-time"]');
		const key = this.selectedKey;
		if (!field || !key) return;
		const input = field.querySelector("input");
		const out = field.querySelector("output");
		if (input) input.value = String(key.t);
		if (out) out.textContent = `${key.t.toFixed(2)} s`;
	}

	private renderTimeline() {
		const track = this.trackEl;
		track.replaceChildren();
		const clip = this.clip;
		if (!clip) {
			this.timeEl.textContent = "—";
			return;
		}
		const steps = Math.min(40, Math.ceil(clip.duration / 0.25));
		for (let i = 1; i < steps; i++) {
			const tick = el("div", "es-tick");
			tick.style.left = `${((i * 0.25) / clip.duration) * 100}%`;
			track.append(tick);
		}
		this.keysOf(clip).forEach((key, i) => {
			const diamond = el("div", `es-key${key === this.selectedKey ? " sel" : ""}`);
			diamond.style.left = `${(key.t / clip.duration) * 100}%`;
			diamond.dataset.keyIndex = String(i);
			diamond.title = `Pose ${i + 1} · ${key.t.toFixed(2)} s${key.style ? ` · ${EMOTE_STYLES.find((s) => s.id === key.style)?.label}` : ""}`;
			track.append(diamond);
		});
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
		this.timeEl.textContent = `${this.playhead.toFixed(2)} / ${clip.duration.toFixed(2)} s`;
	}

	// ---------------------------------------------------------------------
	// Edits
	// ---------------------------------------------------------------------

	/** Every inspector edit goes through here: undo point (once per gesture), then commit. */
	private lastEditTarget: string | null = null;

	private editClip(change: (clip: EmoteClip) => void, rerender = false) {
		const clip = this.clip;
		if (!clip) return;
		this.undoOnce(`clip:${clip.id}`);
		change(clip);
		const normalized = normalizeEmoteClip(clip);
		if (normalized) {
			clip.duration = normalized.duration;
		}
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
		this.setStatus("Guardando…");
		try {
			const saved = await savePlatformMapForRoom(mapId, this.game.saveMap());
			if (saved) this.game.activePlatformMap = saved;
			this.unsaved = false;
			this.setStatus("Guardado en el mapa ✓");
		} catch (err: any) {
			this.setStatus(`No se pudo guardar: ${err?.message || err}`);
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
			else this.close();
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
		}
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
	const b = el("button", extra.startsWith("es-") ? extra : `es-btn${extra ? ` ${extra}` : ""}`, label);
	b.type = "button";
	b.addEventListener("click", (e) => {
		e.preventDefault();
		onClick();
	});
	return b;
}

function rangeField(label: string, value: number, min: number, max: number, step: number, fmt: (v: number) => string, onInput: (v: number) => void): HTMLDivElement {
	const row = el("div", "es-field");
	const input = document.createElement("input");
	input.type = "range";
	input.min = String(min);
	input.max = String(max);
	input.step = String(step);
	input.value = String(value);
	const out = el("output", "", fmt(value));
	input.addEventListener("input", () => {
		const v = Number(input.value);
		out.textContent = fmt(v);
		onInput(v);
	});
	row.append(el("label", "", label), input, out);
	return row;
}

function textField(label: string, value: string, max: number, onChange: (v: string) => void): HTMLDivElement {
	const row = el("div", "es-field two");
	const input = document.createElement("input");
	input.type = "text";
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
	input.checked = value;
	input.style.justifySelf = "start";
	input.addEventListener("change", () => onChange(input.checked));
	row.append(el("label", "", label), input);
	return row;
}

function selectField(label: string, options: [string, string][], value: string, onChange: (v: string) => void): HTMLDivElement {
	const row = el("div", "es-field two");
	const select = document.createElement("select");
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
