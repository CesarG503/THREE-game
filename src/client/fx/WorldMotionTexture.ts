/**
 * World Motion (prototype): a Viper Motion screen shown on the surface of a map object.
 *
 * It plugs into the existing texture pipeline: an object's texture path `motion:<presetId>` is loaded by
 * MapAssetManager like any image. The image is the screen's composed frame (poster), drawn by the same renderer
 * and rasterizer as the Studio's PNG export, so occlusion, lighting and UV mapping are the world's own. It is a
 * still frame first; then, when the screen has an ambient loop, that loop is sampled once into a frame atlas and
 * the texture animates by moving its window over the atlas (no DOM work per frame, one upload shared by every
 * surface). At most MAX_ANIMATED screens animate; the rest stay still. Reduced motion keeps them still.
 * Live screens: `motion:hud` shows the map's HUD composition (the one designed with game data: countdown,
 * phase, last signal). It stays mounted offscreen once, shared by every surface that shows it, and is redrawn
 * only when that data visibly changes (at most twice a second). The data comes from MotionGameFeed, the same
 * derivation the HUD over the screen uses, so a wall shows the same round state.
 * Presentation only: it reads a screen preset and the game's authorized feed, never game state, physics or rules.
 */
import * as THREE from "three";
import type { MotionComposition } from "../ui/studio/ViperMotion";
import type { MotionLiveFrame } from "../ui/studio/MotionFrameExport";
import { MotionGameFeed } from "../managers/screens/MotionGameFeed";

/** Texture path id of the map's live HUD screen (reserved: preset ids from the server never take it). */
export const WORLD_MOTION_LIVE_HUD = "hud";

export const worldMotionPrefix = "motion:";
const PRESET_ID = /^(?:template:[a-z0-9_]{1,80}|[A-Za-z0-9_-]{1,120})$/;

/** The screen preset id of a `motion:` texture path, or null. */
export function readWorldMotionTexture(path: string | null | undefined): string | null {
	if (typeof path !== "string" || !path.startsWith(worldMotionPrefix)) return null;
	const id = path.slice(worldMotionPrefix.length);
	return PRESET_ID.test(id) ? id : null;
}

export function worldMotionTexturePath(presetId: string): string {
	if (!PRESET_ID.test(presetId)) throw new Error("Pantalla no válida.");
	return worldMotionPrefix + presetId;
}

let currentMapId: () => string | undefined = () => undefined;
let currentHud: () => MotionComposition | null | undefined = () => null;
/** The game tells which map is open (map-scoped screens resolve with its access) and where its HUD composition is. */
export function configureWorldMotion(mapId: () => string | undefined, hud?: () => MotionComposition | null | undefined): void {
	currentMapId = mapId;
	if (hud) currentHud = hud;
}

/** Renders the screen's composed frame into a texture (16:9, 1024×576). Rejects when the screen has no composition. */
export async function loadWorldMotionTexture(path: string): Promise<THREE.Texture> {
	const presetId = readWorldMotionTexture(path);
	if (!presetId) throw new Error("Textura Motion no válida.");
	if (presetId === WORLD_MOTION_LIVE_HUD) return liveHudTexture();
	const { resolveScreenPreset } = await import("../managers/screens/ScreenExperiencePlayer");
	const experience = await resolveScreenPreset(presetId, { mapId: currentMapId() });
	if (!experience?.motion) throw new Error("La pantalla no tiene composición Viper Motion.");
	const context = experience.kind === "TRANSITION" ? "transition" : "loading";
	// Loaded on use: the Motion renderer stays out of the game's startup bundle.
	const { renderMotionFramePng } = await import("../ui/studio/MotionFrameExport");
	const png = await renderMotionFramePng(experience.motion, { context, width: 1024, height: 576 });
	const image = new Image();
	const url = URL.createObjectURL(png);
	try { image.src = url; await image.decode(); } finally { URL.revokeObjectURL(url); }
	const texture = new THREE.Texture(image);
	texture.wrapS = THREE.RepeatWrapping;
	texture.wrapT = THREE.RepeatWrapping;
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.userData.worldMotion = presetId;
	texture.needsUpdate = true;
	const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (!reduced && animated.size + pendingAnimations < MAX_ANIMATED) void animate(texture, experience.motion, context);
	return texture;
}

const MAX_ANIMATED = 4;
interface Animated { cols: number; rows: number; frames: number; periodMs: number; last: number }
const animated = new Map<THREE.Texture, Animated>();
let pendingAnimations = 0;
let ticker: ReturnType<typeof setInterval> | null = null;
let epoch = 0;

async function animate(texture: THREE.Texture, motion: MotionComposition, context: "loading" | "transition"): Promise<void> {
	const started = epoch;
	pendingAnimations++;
	try {
		const { renderMotionLoopAtlas } = await import("../ui/studio/MotionFrameExport");
		const atlas = await renderMotionLoopAtlas(motion, { context, width: 512, height: 288 }).catch(() => null);
		if (!atlas || started !== epoch) return; // no loop, or the map changed meanwhile
		// The still frame may already be on the graphics card, whose storage keeps its size: free it, or the larger atlas is refused.
		texture.dispose();
		texture.image = atlas.canvas;
		texture.repeat.set(1 / atlas.cols, 1 / atlas.rows);
		texture.needsUpdate = true;
		animated.set(texture, { ...atlas, last: -1 });
		ticker ??= setInterval(step, 1000 / 12);
		step();
	} finally {
		pendingAnimations--;
	}
}

/** Moves each animated screen's window to its current frame: a uniform change, no upload. */
function step(): void {
	const now = performance.now();
	for (const [texture, a] of animated) {
		const frame = Math.floor((now % a.periodMs) / a.periodMs * a.frames);
		if (frame === a.last) continue;
		a.last = frame;
		texture.offset.set((frame % a.cols) / a.cols, 1 - (Math.floor(frame / a.cols) + 1) / a.rows);
	}
}

/** The map's textures were released (map change): stop every animation. */
export function stopWorldMotionAnimations(): void {
	epoch++;
	animated.clear();
	if (ticker) { clearInterval(ticker); ticker = null; }
	live?.frame.dispose();
	live?.texture.dispose();
	live = null;
}

// ─── Live screens ───────────────────────────────────────────────────────────────────────────────────────────

interface LiveScreen { frame: MotionLiveFrame; texture: THREE.CanvasTexture; dirty: boolean; drawing: boolean; last: number }
let live: LiveScreen | null = null;
let livePending: Promise<THREE.Texture> | null = null;
const LIVE_MIN_INTERVAL_MS = 500;

/** Forwards the feed to the live screen and asks for a redraw when the data visibly changed. */
const liveSink = {
	setVariables(variables: Record<string, string>) {
		if (!live) return;
		live.frame.renderer.setVariables(variables);
		requestRedraw();
	},
	setAuthorizedData(snapshot: Record<string, unknown>) {
		live?.frame.renderer.setAuthorizedData?.(snapshot as never);
	},
	dispatchEvent(event: { type: string }) {
		if (!live) return;
		if (live.frame.renderer.dispatchEvent?.(event as never)) requestRedraw();
	},
};

/** Game data for World Motion: the game calls it where it already feeds the Motion HUD. */
export const worldMotionFeed = new MotionGameFeed(liveSink);

function requestRedraw(): void {
	if (!live) return;
	live.dirty = true;
	void redraw(live);
}

async function redraw(screen: LiveScreen): Promise<void> {
	if (screen.drawing || !screen.dirty) return;
	const wait = screen.last + LIVE_MIN_INTERVAL_MS - performance.now();
	screen.drawing = true;
	try {
		if (wait > 0) await new Promise((r) => setTimeout(r, wait));
		if (live !== screen) return;
		screen.dirty = false;
		screen.last = performance.now();
		await screen.frame.redraw();
		redrawCount++;
		if (live === screen) screen.texture.needsUpdate = true;
	} finally {
		screen.drawing = false;
	}
	if (screen.dirty && live === screen) void redraw(screen);
}

async function liveHudTexture(): Promise<THREE.Texture> {
	if (live) return live.texture;
	if (livePending) return livePending;
	const started = epoch;
	livePending = (async () => {
		const composition = currentHud();
		if (!composition) throw new Error("El mapa no tiene un HUD de Viper Motion.");
		const { createMotionLiveFrame } = await import("../ui/studio/MotionFrameExport");
		const frame = await createMotionLiveFrame(composition, { context: "hud", width: 1024, height: 576, variables: { ...worldMotionFeed.variables } });
		if (started !== epoch) {
			frame.dispose();
			throw new Error("El mapa cambió.");
		}
		frame.renderer.setAuthorizedData?.({ ...worldMotionFeed.data } as never);
		await frame.redraw();
		const texture = new THREE.CanvasTexture(frame.canvas);
		texture.colorSpace = THREE.SRGBColorSpace;
		texture.userData.worldMotion = WORLD_MOTION_LIVE_HUD;
		live = { frame, texture, dirty: false, drawing: false, last: performance.now() };
		return texture;
	})();
	try {
		return await livePending;
	} finally {
		livePending = null;
	}
}

/** Live screen state for tests and diagnostics. */
export function worldMotionLiveStats(): { live: boolean; redraws: number } {
	return { live: !!live, redraws: redrawCount };
}
let redrawCount = 0;
