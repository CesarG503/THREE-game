import type {
	DeathScreenConfig,
	DeathScreenElement,
} from "../../types/experienceMode.types";
import { createDefaultDeathScreenElements } from "../../types/experienceMode.types";
import type { MapScreenPresetSlot, MapScreensConfig, ScreenPresetKind } from "../../types/screenExperience.types";
import type { ScreenPlaybackRole } from "../../managers/screens/ScreenExperiencePlayer";
import { sanitizeColor } from "../../utils/sanitize";
import { StudioTokens } from "../studio/StudioTokens";
import { renderStudioIcon } from "../studio/StudioIcons";
import { isValidDeathPresetName } from "./deathLibraryHelpers.mjs";
import {
	createMotionRenderer,
	type MotionRenderer,
} from "../studio/MotionCompositionRenderer";
import {
	MOTION_CONTEXT_VARIABLES,
	MOTION_FONTS,
	MOTION_LAYER_METADATA_KEYS,
	MOTION_LAYER_TYPES,
	MOTION_LIMITS,
	closestMotionFont,
	validateMotionJson,
	type MotionComposition,
	type MotionLayer,
	type MotionRuntimeContext,
} from "../studio/ViperMotion";

export interface DeathTemplateMeta {
	readonly id: string;
	readonly name: string;
	readonly accent: string;
	readonly description: string;
}

export const DEATH_TEMPLATE_CATALOG: readonly DeathTemplateMeta[] = [
	// Destacadas: las mejores composiciones Viper Motion hasta la 1.0, primero en la galería.
	{ id: "vibora-segunda-senal", name: "Señal víbora · Segunda señal", accent: "#c8ff4b", description: "Rejilla en ola, dial y trazos al estilo de las demos de Anime.js" },
	{ id: "acta-caida", name: "Acta de una caída", accent: "#a32328", description: "Papel crema, grabados circulares y titular editorial" },
	{ id: "senal-perdida", name: "Señal perdida", accent: "#b8ff65", description: "Transmisión cortada, osciloscopio y verde fósforo" },
	{ id: "classic", name: "Cinemática VIPER", accent: "#00d2ff", description: "Mundo visible y jerarquía amplia" },
	{ id: "tactical", name: "Táctica", accent: "#ff4d5b", description: "Datos de combate y claridad" },
	{ id: "minimal", name: "Minimal", accent: "#ffffff", description: "Impacto directo y limpio" },
	{ id: "arcade", name: "Arcade", accent: "#ffc857", description: "Energía y color" },
	{ id: "racing", name: "Velocidad", accent: "#20d6ff", description: "Ritmo de competición" },
	{ id: "ultima-luz", name: "Última luz", accent: "#d9ad76", description: "Cinemática cálida y pausada" },
	{ id: "protocolo-fractura", name: "Protocolo fractura", accent: "#6ceaff", description: "Geometría y cubos 3D" },
	{ id: "orbita-impacto", name: "Órbita de impacto", accent: "#8ddaff", description: "Movimiento circular sobre el mundo" },
	{ id: "punto-final", name: "Punto final", accent: "#f4e8ce", description: "Editorial y tipografía cinética" },
	{ id: "eclipse-orbital", name: "Eclipse · Órbita", accent: "#f4be8d", description: "Círculo profundo y formación cálida" },
	{ id: "eclipse-tunnel", name: "Eclipse · Túnel", accent: "#78e9f7", description: "Perspectiva frontal y avance continuo" },
	{ id: "eclipse-dispersion", name: "Eclipse · Dispersión", accent: "#d86f61", description: "Fragmentos cercanos y lejanos" },
	{ id: "colapso-orbital", name: "Eclipse · Colapso orbital", accent: "#f5d3a7", description: "Forma, gira, colapsa y estalla" },
	{ id: "tunel-cinetico", name: "Eclipse · Túnel cinético", accent: "#8be7fb", description: "Viaje repetido por la profundidad" },
	{ id: "reconstruccion", name: "Eclipse · Reconstrucción", accent: "#a7efe2", description: "Fragmentos que se unen y desintegran" },
	{ id: "edicion-especial", name: "Edición especial", accent: "#c81e1e", description: "Portada de periódico sobre papel crema" },
	{ id: "marcador-arcade", name: "Marcador arcade", accent: "#ff006e", description: "Amarillo eléctrico, cascada y ola tipográfica" },
	{ id: "cartel-suizo", name: "Cartel suizo", accent: "#d90429", description: "Bloque rojo, rejilla modular y líneas con máscara" },
	{ id: "diana", name: "Diana", accent: "#d62828", description: "Cartel de tiro al blanco sobre papel crema con anillos y mira" },
	{ id: "bauhaus", name: "Bauhaus", accent: "#e63928", description: "Composición geométrica de primarios con cascada, morph y órbita" },
	{ id: "plano-tecnico", name: "Plano técnico", accent: "#facc15", description: "Plano azul de ingeniería con cotas, ruta animada y titular descifrado" },
	{ id: "supernova_lluvia_estelar", name: "Supernova · Lluvia estelar", accent: "#ffcd72", description: "Dos mundos colisionan; una onda de luz expande fragmentos 3D mientras caen estrellas" },
	{ id: "fuegos_artificiales", name: "Fuegos artificiales", accent: "#ff8c42", description: "Tres estallidos cromáticos escalonados, lluvia estelar y cubos 3D durante el respawn" },
] as const;

export type ScreenCardSlotId = "death" | "hud" | MapScreenPresetSlot;

export interface ScreenCardDescriptor {
	slotId: ScreenCardSlotId;
	slotClass: string;
	slotLabel: string;
	appliedName: string;
	statusBadge?: string;
	statusTone?: "active" | "muted" | "accent";
	context: MotionRuntimeContext;
	composition: MotionComposition | null;
	variables: Record<string, string>;
	fallbackBackdrop?: string;
	fallbackLabel: string;
	canPlay: boolean;
	playDisabledHint?: string;
	onChange: (trigger: HTMLButtonElement) => void;
	onCustomize: (trigger: HTMLButtonElement) => void;
	onPlay: (trigger: HTMLButtonElement) => void;
}

export interface ScreenSlotDescriptor {
	key: MapScreenPresetSlot;
	label: string;
	kind: ScreenPresetKind;
	role: ScreenPlaybackRole;
	context: "loading" | "transition";
}

export const MAP_SCREEN_SLOTS: readonly ScreenSlotDescriptor[] = [
	{ key: "loadingPresetId", label: "Carga", kind: "LOADING", role: "loading", context: "loading" },
	{ key: "transitionInPresetId", label: "Entrada", kind: "TRANSITION", role: "transition_in", context: "transition" },
	{ key: "transitionOutPresetId", label: "Salida", kind: "TRANSITION", role: "transition_out", context: "transition" },
];

const SUPPORTED_V1_STYLE_KEYS = new Set([
	"fontSize", "fontWeight", "fontFamily", "color", "textAlign", "textTransform",
	"letterSpacing", "lineHeight", "backgroundColor", "borderColor", "borderWidth",
	"borderRadius", "opacity", "padding", "boxShadow", "textShadow", "rotation",
	"scaleX", "scaleY", "gradient", "filter", "clipPath",
]);
const SUPPORTED_V2_STYLE_KEYS = new Set([
	...SUPPORTED_V1_STYLE_KEYS,
	"fontStyle", "perspective", "mixBlendMode", "zIndex", "transformOrigin",
]);
const VALID_V1_LAYER_TYPES = new Set<string>(MOTION_LAYER_TYPES.filter((t) => t !== "vector"));
const VALID_MOTION_ACTIONS = new Set<string>(["respawn", "spectate", "restart", "lobby"]);
const SAFE_LAYER_ID = /^[a-z][a-z0-9_-]{0,63}$/;
const FORBIDDEN_STYLE_VALUE = /url\s*\(|expression\s*\(|@import|javascript:|data:/i;

function clampPercent(value: unknown, fallback: number): number {
	const num = typeof value === "number" && Number.isFinite(value) ? value : fallback;
	return Math.max(0, Math.min(100, num));
}

function sanitizeLayerId(raw: unknown, index: number, used: Set<string>): string {
	let id = typeof raw === "string" ? raw.toLowerCase().replace(/[^a-z0-9_-]+/g, "_") : "";
	if (!/^[a-z]/.test(id)) id = `layer_${id || index}`;
	id = id.slice(0, 56);
	let candidate = id;
	let seq = 2;
	while (used.has(candidate) || !SAFE_LAYER_ID.test(candidate)) {
		candidate = `${id.slice(0, 50)}_${seq++}`;
	}
	used.add(candidate);
	return candidate;
}

function sanitizeDeathContent(content: unknown): string {
	if (typeof content !== "string") return "";
	const allowed = MOTION_CONTEXT_VARIABLES.death;
	const cleaned = content
		.slice(0, MOTION_LIMITS.contentLength)
		.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (match, token: string) => (allowed.has(token) ? match : ""));
	return cleaned;
}

function sanitizeLayerStyle(rawStyle: unknown, v2 = false): Record<string, string | number> {
	if (!rawStyle || typeof rawStyle !== "object") return {};
	const allowed = v2 ? SUPPORTED_V2_STYLE_KEYS : SUPPORTED_V1_STYLE_KEYS;
	const out: Record<string, string | number> = {};
	for (const [rawKey, value] of Object.entries(rawStyle as Record<string, unknown>)) {
		const key = v2 && rawKey === "blendMode" ? "mixBlendMode" : rawKey;
		if (!allowed.has(key)) continue;
		if (typeof value === "number" && Number.isFinite(value)) {
			out[key] = Math.max(-4000, Math.min(4000, value));
		} else if (typeof value === "string" && value.length <= 200 && !FORBIDDEN_STYLE_VALUE.test(value)) {
			if (key === "fontFamily" && v2 && !Object.prototype.hasOwnProperty.call(MOTION_FONTS, value) && !/^var\(--vm-[a-z][a-z0-9_-]*\)$/.test(value)) {
				out[key] = closestMotionFont(value);
			} else {
				out[key] = value;
			}
		}
	}
	return out;
}

/**
 * Legacy `screen.elements` are a view of `motion.layers` only when they share at least one layer id with it.
 * A composition authored directly in Viper Motion (vectors, groups, tracks by id) can sit next to stale default
 * elements; rebuilding its layers from them would delete every layer and orphan the timeline (data loss).
 */
export function elementsDescribeMotionLayers(
	elements: readonly { id?: string }[],
	layers: readonly { id: string }[] | undefined,
): boolean {
	if (!layers || layers.length === 0) return true;
	const ids = new Set(elements.map((element) => element.id));
	return layers.some((layer) => ids.has(layer.id));
}

function mapElementsToMotionLayers(
	elements: readonly DeathScreenElement[],
	preserveSafeIds: boolean,
	prevLayers?: readonly MotionLayer[],
	v2 = false,
): MotionLayer[] {
	const used = new Set<string>();
	const prevById = new Map<string, MotionLayer>();
	for (const prev of prevLayers || []) prevById.set(prev.id, prev);
	const layers: MotionLayer[] = [];
	for (let i = 0; i < elements.length && layers.length < MOTION_LIMITS.layers; i++) {
		const el = elements[i]!;
		if (el.visible === false) continue;
		if (!VALID_V1_LAYER_TYPES.has(el.type) && !(v2 && String(el.type) === "vector")) continue;
		const id = preserveSafeIds && typeof el.id === "string" && SAFE_LAYER_ID.test(el.id) && !used.has(el.id)
			? (used.add(el.id), el.id)
			: sanitizeLayerId(el.id, i, used);
		const layer: MotionLayer = {
			id,
			type: el.type,
			content: sanitizeDeathContent(el.content ?? el.text ?? ""),
			x: clampPercent(el.x, 50),
			y: clampPercent(el.y, 50),
			width: clampPercent(el.width, 40),
			height: clampPercent(el.height, 10),
			style: sanitizeLayerStyle(el.style, v2),
		};
		if (el.action && VALID_MOTION_ACTIONS.has(el.action)) {
			layer.action = el.action;
		}
		if (v2) {
			const prev = prevById.get(id);
			if (prev) {
				for (const key of MOTION_LAYER_METADATA_KEYS) {
					if (prev[key] !== undefined) {
						(layer as unknown as Record<string, unknown>)[key] = structuredClone(prev[key]);
					}
				}
			}
		}
		layers.push(layer);
	}
	return layers;
}

/**
 * Builds a validated MotionComposition for a DeathScreenConfig thumbnail:
 * - If `screen.motion` exists, clones it and derives layers from `screen.elements` (like `sync()`).
 * - Otherwise synthesizes a v1 composition (`compatibleTypes: ["death"]`) from `screen.elements`.
 * Returns `null` if validation fails, without logging console errors.
 */
export function buildDeathThumbnailComposition(screen: DeathScreenConfig): MotionComposition | null {
	try {
		const rawMotion = screen.motion as MotionComposition | undefined;
		if (rawMotion && typeof rawMotion === "object") {
			const clone = structuredClone(rawMotion);
			if (Array.isArray(screen.elements) && screen.elements.length > 0 && Array.isArray(clone.layers) && elementsDescribeMotionLayers(screen.elements, clone.layers)) {
				clone.layers = mapElementsToMotionLayers(screen.elements, true, clone.layers, clone.schemaVersion === 2);
			}
			const syncedCheck = validateMotionJson(clone, { context: "death" });
			if (syncedCheck.composition) return syncedCheck.composition;

			const originalCheck = validateMotionJson(rawMotion, { context: "death" });
			if (originalCheck.composition) return originalCheck.composition;
		}

		const elements = Array.isArray(screen.elements) && screen.elements.length > 0
			? screen.elements
			: createDefaultDeathScreenElements(
				"classic",
				screen.accentColor || "#ff3b47",
				screen.backgroundColor || "rgba(13, 15, 23, 0.92)",
				screen.title || "HAS MUERTO",
				screen.message || "Reapareciendo...",
			);
		const layers = mapElementsToMotionLayers(elements, false);
		const useVoxel = screen.background?.animation?.type === "voxel_cubes" && screen.background.animation.enabled;
		const synthetic: MotionComposition = {
			schemaVersion: 1,
			name: (screen.title || "Pantalla de muerte").trim().slice(0, 80) || "Pantalla de muerte",
			compatibleTypes: ["death"],
			durationMs: 2500,
			backgroundPreset: useVoxel ? "bg_voxel_cubes" : "bg_3d_vignette",
			layers,
			timeline: [],
		};
		const checked = validateMotionJson(synthetic, { context: "death" });
		return checked.composition ?? null;
	} catch {
		return null;
	}
}

/** Builds a validated poster/preview composition for any of the 21 built-in death templates. */
export function buildDeathTemplateComposition(
	template: DeathTemplateMeta,
	motionTemplates: Record<string, unknown>,
): MotionComposition | null {
	try {
		const preset = motionTemplates[template.id];
		if (preset) {
			const checked = validateMotionJson(preset, { context: "death" });
			return checked.composition ?? null;
		}
		const elements = createDefaultDeathScreenElements(
			template.id as Parameters<typeof createDefaultDeathScreenElements>[0],
			template.accent,
			"rgba(13, 15, 23, 0.92)",
			"HAS MUERTO",
			"Reapareciendo...",
		);
		const synthetic: MotionComposition = {
			schemaVersion: 1,
			name: template.name.slice(0, 80),
			compatibleTypes: ["death"],
			durationMs: 2500,
			backgroundPreset: "bg_3d_vignette",
			layers: mapElementsToMotionLayers(elements, false),
			timeline: [],
		};
		const checked = validateMotionJson(synthetic, { context: "death" });
		return checked.composition ?? null;
	} catch {
		return null;
	}
}

export function validateCompositionQuietly(
	composition: unknown,
	context: MotionRuntimeContext,
): MotionComposition | null {
	if (!composition || typeof composition !== "object") return null;
	try {
		const checked = validateMotionJson(composition, { context });
		return checked.composition ?? null;
	} catch {
		return null;
	}
}

function prefersReducedMotion(): boolean {
	return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

function compositionHasAnimation(comp: MotionComposition): boolean {
	return (comp.timeline && comp.timeline.length > 0) || Boolean(comp.backgroundTimeline && comp.backgroundTimeline.length > 0);
}

/**
 * Backdrops come from map data (death colors, preset metadata, palettes). `background` accepts url(),
 * so only plain colors or gradients made of colors reach it; anything else falls back to the default.
 */
export function safeBackdrop(value: unknown, fallback = "#0b0e16"): string {
	if (typeof value !== "string") return fallback;
	const text = value.trim();
	if (!text || text.length > 300) return fallback;
	if (sanitizeColor(text, "") === text) return text;
	const gradient = /^(?:linear|radial)-gradient\((.*)\)$/i.exec(text);
	if (!gradient || /url\s*\(|image|var\s*\(|[;{}<>\\"'`]/i.test(gradient[1]!)) return fallback;
	const functions = gradient[1]!.match(/[a-z-]+\s*\(/gi) ?? [];
	return functions.every((fn) => /^(?:rgba?|hsla?)\s*\($/i.test(fn)) ? text : fallback;
}

/** Coordinates mounted 16:9 poster thumbnails and ensures at most one hover/focus preview plays at once. */
export class ScreenThumbnailRegistry {
	private disposers = new Set<() => void>();
	private disposerByHost = new WeakMap<HTMLElement, () => void>();
	private activePreview: { stop: () => void; owner: HTMLElement } | null = null;

	public mountThumbnail(
		host: HTMLElement,
		options: {
			composition: MotionComposition | null;
			context: MotionRuntimeContext;
			variables: Record<string, string>;
			fallbackLabel: string;
			fallbackBackdrop?: string;
			interactiveTrigger?: HTMLElement;
		},
	): () => void {
		const previousDispose = this.disposerByHost.get(host);
		if (previousDispose) {
			this.disposerByHost.delete(host);
			previousDispose();
		}

		host.replaceChildren();
		host.style.background = safeBackdrop(options.fallbackBackdrop);

		const validComp = options.composition
			? validateCompositionQuietly(options.composition, options.context)
			: null;

		if (!validComp) {
			host.appendChild(this.createNeutralFallback(options.fallbackLabel));
			return () => {};
		}

		const viewport = document.createElement("div");
		viewport.className = "viper-em-thumb-viewport";
		viewport.style.cssText = `
			position:absolute;top:0;left:0;width:1920px;height:1080px;
			transform-origin:top left;pointer-events:none;overflow:hidden;
		`;

		const posterLayer = document.createElement("div");
		posterLayer.style.cssText = "position:absolute;inset:0;";
		const previewLayer = document.createElement("div");
		previewLayer.style.cssText = "position:absolute;inset:0;display:none;";
		viewport.append(posterLayer, previewLayer);
		host.appendChild(viewport);

		let posterRenderer: MotionRenderer | null = null;
		try {
			posterRenderer = createMotionRenderer(validComp, {
				context: options.context,
				mode: "poster",
				variables: options.variables,
			});
			posterLayer.appendChild(posterRenderer.element);
			posterRenderer.start();
		} catch {
			posterRenderer?.dispose();
			posterRenderer = null;
			host.replaceChildren(this.createNeutralFallback(options.fallbackLabel));
			return () => {};
		}

		const updateScale = () => {
			const width = host.clientWidth || host.getBoundingClientRect().width;
			if (width > 0) {
				viewport.style.transform = `scale(${width / 1920})`;
			}
		};
		updateScale();
		const rafId = typeof requestAnimationFrame === "function" ? requestAnimationFrame(updateScale) : 0;

		let ro: ResizeObserver | null = null;
		if (typeof ResizeObserver !== "undefined") {
			ro = new ResizeObserver(() => updateScale());
			ro.observe(host);
		}

		let previewRenderer: MotionRenderer | null = null;
		let hovered = false;
		let focused = false;
		let disposed = false;

		const stopPreview = () => {
			if (previewRenderer) {
				previewRenderer.dispose();
				previewRenderer = null;
			}
			previewLayer.replaceChildren();
			previewLayer.style.display = "none";
			posterLayer.style.visibility = "visible";
			host.dataset.previewPlaying = "false";
			if (this.activePreview?.owner === host) {
				this.activePreview = null;
			}
		};

		const startPreview = () => {
			if (disposed || prefersReducedMotion() || !compositionHasAnimation(validComp)) return;
			if (this.activePreview?.owner === host && previewRenderer) return;
			if (this.activePreview && this.activePreview.owner !== host) {
				this.activePreview.stop();
			}
			try {
				const renderer = createMotionRenderer(validComp, {
					context: options.context,
					mode: "preview",
					variables: options.variables,
				});
				previewLayer.replaceChildren(renderer.element);
				previewLayer.style.display = "block";
				posterLayer.style.visibility = "hidden";
				renderer.start();
				renderer.preview?.play();
				previewRenderer = renderer;
				host.dataset.previewPlaying = "true";
				this.activePreview = { stop: stopPreview, owner: host };
			} catch {
				stopPreview();
			}
		};

		const trigger = options.interactiveTrigger ?? host;
		const onEnter = () => { hovered = true; startPreview(); };
		const onLeave = () => { hovered = false; if (!focused) stopPreview(); };
		const onFocus = () => { focused = true; startPreview(); };
		const onBlur = () => { focused = false; if (!hovered) stopPreview(); };

		trigger.addEventListener("mouseenter", onEnter);
		trigger.addEventListener("mouseleave", onLeave);
		trigger.addEventListener("focus", onFocus);
		trigger.addEventListener("blur", onBlur);

		const dispose = () => {
			if (disposed) return;
			disposed = true;
			if (this.disposerByHost.get(host) === dispose) {
				this.disposerByHost.delete(host);
			}
			if (rafId && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
			ro?.disconnect();
			ro = null;
			trigger.removeEventListener("mouseenter", onEnter);
			trigger.removeEventListener("mouseleave", onLeave);
			trigger.removeEventListener("focus", onFocus);
			trigger.removeEventListener("blur", onBlur);
			stopPreview();
			posterRenderer?.dispose();
			posterRenderer = null;
			this.disposers.delete(dispose);
		};

		this.disposers.add(dispose);
		this.disposerByHost.set(host, dispose);
		return dispose;
	}

	private createNeutralFallback(label: string): HTMLElement {
		const fallback = document.createElement("div");
		fallback.className = "viper-em-thumb-fallback";
		fallback.style.cssText = `
			position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
			padding:12px;text-align:center;
			background:radial-gradient(circle at 50% 35%, rgba(0,210,255,0.08), rgba(9,11,14,0.82) 75%);
			color:${StudioTokens.colors.textSecondary};font-size:12px;font-weight:600;
			letter-spacing:0.2px;user-select:none;
		`;
		const text = document.createElement("span");
		text.textContent = label;
		text.style.cssText = "max-width:100%;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;";
		fallback.appendChild(text);
		return fallback;
	}

	public stopAllPreviews(): void {
		this.activePreview?.stop();
		this.activePreview = null;
	}

	public dispose(): void {
		this.stopAllPreviews();
		for (const dispose of [...this.disposers]) dispose();
		this.disposers.clear();
	}
}

export interface RenderedScreenCard {
	element: HTMLElement;
	thumbHost: HTMLElement;
	nameEl: HTMLElement;
	badgeEl: HTMLElement;
	playBtn: HTMLButtonElement;
}

export function createScreenCard(
	descriptor: ScreenCardDescriptor,
	registry: ScreenThumbnailRegistry,
): RenderedScreenCard {
	const card = document.createElement("article");
	card.className = `viper-em-card map-screen-slot ${descriptor.slotClass}`;
	card.dataset.slotId = descriptor.slotId;
	card.style.cssText = `
		display:flex;flex-direction:column;gap:8px;min-width:0;
		background:#1e2027;border:1px solid #2d303b;border-radius:8px;padding:10px;
		transition:border-color 0.15s ease, background 0.15s ease;
	`;

	// Header row: slot label + subtle badge
	const header = document.createElement("div");
	header.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0;";

	const slotTitle = document.createElement("span");
	slotTitle.textContent = descriptor.slotLabel;
	slotTitle.style.cssText = "font-size:12px;font-weight:700;color:#00d2ff;letter-spacing:0.2px;";

	const badgeEl = document.createElement("span");
	badgeEl.className = "viper-em-card-badge";
	applyBadgeStyle(badgeEl, descriptor.statusBadge, descriptor.statusTone);
	header.append(slotTitle, badgeEl);

	// 16:9 Thumbnail stage (focusable for keyboard hover-preview, not a button so control count stays clean)
	const thumbHost = document.createElement("div");
	thumbHost.className = "viper-em-thumb-stage";
	thumbHost.tabIndex = 0;
	thumbHost.setAttribute("role", "img");
	thumbHost.setAttribute("aria-label", `Miniatura de ${descriptor.slotLabel}: ${descriptor.appliedName}`);
	thumbHost.style.cssText = `
		position:relative;width:100%;aspect-ratio:16 / 9;border-radius:6px;overflow:hidden;
		border:1px solid ${StudioTokens.colors.borderNormal};background:#090b0e;flex-shrink:0;
	`;
	registry.mountThumbnail(thumbHost, {
		composition: descriptor.composition,
		context: descriptor.context,
		variables: descriptor.variables,
		fallbackLabel: descriptor.fallbackLabel,
		fallbackBackdrop: descriptor.fallbackBackdrop,
	});

	// Applied name
	const nameEl = document.createElement("div");
	nameEl.className = "viper-em-card-name";
	nameEl.textContent = descriptor.appliedName;
	nameEl.title = descriptor.appliedName;
	nameEl.style.cssText = `
		font-size:13px;font-weight:700;color:${StudioTokens.colors.textPrimary};
		white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:18px;
	`;

	// Actions row: Cambiar · Personalizar · ▶ Probar
	const actions = document.createElement("div");
	actions.style.cssText = "display:flex;align-items:center;gap:6px;margin-top:auto;flex-wrap:wrap;";

	const changeBtn = document.createElement("button");
	changeBtn.type = "button";
	changeBtn.dataset.action = "change";
	changeBtn.textContent = "Cambiar";
	changeBtn.setAttribute("aria-label", `Cambiar pantalla de ${descriptor.slotLabel}`);
	changeBtn.style.cssText = `
		flex:1 1 auto;padding:6px 9px;border-radius:5px;cursor:pointer;
		background:#262a35;border:1px solid #3c4254;color:#f1f5f9;
		font-size:11.5px;font-weight:600;white-space:nowrap;
	`;
	changeBtn.onclick = () => descriptor.onChange(changeBtn);

	const customizeBtn = document.createElement("button");
	customizeBtn.type = "button";
	customizeBtn.dataset.action = "customize";
	customizeBtn.textContent = "Personalizar";
	customizeBtn.setAttribute("aria-label", `Personalizar pantalla de ${descriptor.slotLabel}`);
	customizeBtn.style.cssText = `
		flex:1 1 auto;padding:6px 9px;border-radius:5px;cursor:pointer;
		background:#162231;border:1px solid #00d2ff66;color:#00d2ff;
		font-size:11.5px;font-weight:700;white-space:nowrap;
	`;
	customizeBtn.onclick = () => descriptor.onCustomize(customizeBtn);

	const playBtn = document.createElement("button");
	playBtn.type = "button";
	playBtn.dataset.action = "play";
	playBtn.innerHTML = `${renderStudioIcon("play", 11, "currentColor")} <span>Probar</span>`;
	playBtn.setAttribute("aria-label", `Probar pantalla de ${descriptor.slotLabel}`);
	playBtn.disabled = !descriptor.canPlay;
	if (!descriptor.canPlay && descriptor.playDisabledHint) {
		playBtn.title = descriptor.playDisabledHint;
	}
	playBtn.style.cssText = `
		display:inline-flex;align-items:center;justify-content:center;gap:4px;
		padding:6px 10px;border-radius:5px;border:none;
		background:#2a9d8f;color:#ffffff;font-size:11.5px;font-weight:700;
		cursor:${descriptor.canPlay ? "pointer" : "not-allowed"};
		opacity:${descriptor.canPlay ? "1" : "0.42"};white-space:nowrap;
	`;
	playBtn.onclick = () => {
		if (!playBtn.disabled) descriptor.onPlay(playBtn);
	};

	actions.append(changeBtn, customizeBtn, playBtn);
	card.append(header, thumbHost, nameEl, actions);

	return { element: card, thumbHost, nameEl, badgeEl, playBtn };
}

export function applyBadgeStyle(
	badgeEl: HTMLElement,
	text?: string,
	tone: "active" | "muted" | "accent" = "muted",
): void {
	if (!text) {
		badgeEl.style.display = "none";
		badgeEl.textContent = "";
		return;
	}
	badgeEl.style.display = "inline-flex";
	badgeEl.textContent = text;
	const styles = tone === "active"
		? "background:rgba(16,185,129,0.14);color:#10b981;border:1px solid rgba(16,185,129,0.35);"
		: tone === "accent"
			? "background:rgba(0,210,255,0.12);color:#00d2ff;border:1px solid rgba(0,210,255,0.38);"
			: "background:#252834;color:#94a3b8;border:1px solid #35394a;";
	badgeEl.style.cssText = `
		display:inline-flex;align-items:center;padding:2px 7px;border-radius:999px;
		font-size:10px;font-weight:700;white-space:nowrap;${styles}
	`;
}

export interface DeathTemplateGalleryOptions {
	templates: readonly DeathTemplateMeta[];
	motionTemplates: Record<string, unknown>;
	activeTemplateName?: string | null;
	variables: Record<string, string>;
	returnFocusTo?: HTMLElement | null;
	onSelect: (templateId: string) => void;
	onClose?: () => void;
	libraryActions?: {
		isMine(id: string): boolean; isPublished(id: string): boolean;
		publish(id: string, on: boolean): Promise<void>; rename(id: string, name: string): Promise<void>;
		duplicate(id: string): Promise<void>; remove(id: string): Promise<void>;
		refresh?(): Promise<void>;
	};
}

export interface DeathTemplateGalleryHandle {
	close(): void;
}

/** Accessible modal gallery displaying the 21 death templates with 16:9 poster thumbnails. */
export function openDeathTemplateGallery(options: DeathTemplateGalleryOptions): DeathTemplateGalleryHandle {
	const registry = new ScreenThumbnailRegistry();
	const returnFocus = options.returnFocusTo ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);

	const overlay = document.createElement("div");
	overlay.className = "viper-death-template-gallery-modal";
	overlay.setAttribute("role", "dialog");
	overlay.setAttribute("aria-modal", "true");
	overlay.setAttribute("aria-label", "Galería de plantillas de pantalla de muerte");
	overlay.style.cssText = `
		position:fixed;inset:0;z-index:10040;
		background:rgba(4,7,12,0.84);backdrop-filter:blur(6px);
		display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;
		font-family:${StudioTokens.typography.fontFamily};color:${StudioTokens.colors.textPrimary};
	`;

	const styleEl = document.createElement("style");
	styleEl.textContent = `
		.viper-death-template-gallery-modal button:focus-visible,
		.viper-death-template-gallery-modal [tabindex]:focus-visible {
			outline: 2px solid #00d2ff !important;
			outline-offset: 2px !important;
		}
		.viper-death-gallery-card:hover {
			border-color: #00d2ff !important;
			background: #1d232f !important;
		}
	`;
	overlay.appendChild(styleEl);

	const dialog = document.createElement("div");
	dialog.style.cssText = `
		width:min(1180px, 96vw);max-height:88vh;display:flex;flex-direction:column;
		background:${StudioTokens.colors.surface1};border:1px solid ${StudioTokens.colors.borderNormal};
		border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,0.75);overflow:hidden;
	`;

	// Header
	const header = document.createElement("div");
	header.style.cssText = `
		display:flex;align-items:center;justify-content:space-between;gap:12px;
		padding:14px 18px;border-bottom:1px solid ${StudioTokens.colors.borderSubtle};
		background:${StudioTokens.colors.surface2};flex-shrink:0;
	`;
	const titleGroup = document.createElement("div");
	titleGroup.style.cssText = "display:flex;flex-direction:column;gap:3px;";
	const heading = document.createElement("h3");
	heading.textContent = "Plantillas de pantalla de muerte";
	heading.style.cssText = "margin:0;font-size:15px;font-weight:700;color:#f1f5f9;";
	const subtitle = document.createElement("span");
	subtitle.textContent = "Pasa el cursor o enfoca una tarjeta para previsualizarla. Selecciónala para aplicarla; podrás personalizar textos, colores y fondo en el Studio.";
	subtitle.style.cssText = `font-size:12px;color:${StudioTokens.colors.textSecondary};`;
	titleGroup.append(heading, subtitle);

	const closeBtn = document.createElement("button");
	closeBtn.type = "button";
	closeBtn.setAttribute("aria-label", "Cerrar galería de plantillas");
	closeBtn.title = "Cerrar (Esc)";
	closeBtn.innerHTML = renderStudioIcon("x", 16);
	closeBtn.style.cssText = `
		display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;
		border-radius:6px;border:1px solid ${StudioTokens.colors.borderNormal};
		background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};cursor:pointer;
	`;

	header.append(titleGroup, closeBtn);

	// Body grid
	const body = document.createElement("div");
	body.style.cssText = `
		padding:16px 18px;overflow-y:auto;flex:1;
		display:grid;grid-template-columns:repeat(auto-fill, minmax(260px, 1fr));gap:12px;
	`;

	let closed = false;
	const focusableInModal = (): HTMLElement[] =>
		Array.from(overlay.querySelectorAll<HTMLElement>("button:not([disabled]), [tabindex]:not([tabindex='-1'])"))
			.filter((el) => el.offsetParent !== null);

	const onKeyDown = (e: KeyboardEvent) => {
		if (closed) return;
		if (e.key === "Escape") {
			e.preventDefault();
			e.stopImmediatePropagation();
			close();
			return;
		}
		if (e.key === "Tab") {
			const items = focusableInModal();
			if (!items.length) return;
			const first = items[0]!;
			const last = items[items.length - 1]!;
			const active = document.activeElement as HTMLElement | null;
			const inside = Boolean(active && overlay.contains(active));
			if (!inside || (e.shiftKey && active === first) || (!e.shiftKey && active === last)) {
				e.preventDefault();
				(e.shiftKey ? last : first).focus();
			}
		}
	};

	const close = () => {
		if (closed) return;
		closed = true;
		window.removeEventListener("keydown", onKeyDown, true);
		registry.dispose();
		overlay.remove();
		if (returnFocus?.isConnected) returnFocus.focus();
		options.onClose?.();
	};

	closeBtn.onclick = close;
	overlay.onclick = (e) => {
		if (e.target === overlay) close();
	};

	const firstCardRefs: HTMLButtonElement[] = [];
	for (const template of options.templates) {
		const isCurrent = Boolean(
			options.activeTemplateName &&
			options.activeTemplateName.trim().toLowerCase() === template.name.trim().toLowerCase(),
		);
		const card = document.createElement("button");
		card.type = "button";
		card.className = "viper-death-gallery-card";
		card.dataset.templateId = template.id;
		card.setAttribute("aria-label", `Previsualizar ${template.name}. Seleccionar para aplicar: ${template.description}`);
		card.style.cssText = `
			display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:8px;cursor:pointer;
			text-align:left;color:#f1f5f9;
			background:${isCurrent ? StudioTokens.colors.surfaceActive : StudioTokens.colors.surface2};
			border:1px solid ${isCurrent ? StudioTokens.colors.accent : StudioTokens.colors.borderNormal};
			transition:border-color 0.14s ease, background 0.14s ease;
		`;

		const thumb = document.createElement("div");
		thumb.style.cssText = `
			position:relative;width:100%;aspect-ratio:16 / 9;border-radius:5px;overflow:hidden;
			border:1px solid ${template.accent}44;background:#090b0e;pointer-events:none;
		`;
		const comp = buildDeathTemplateComposition(template, options.motionTemplates);
		registry.mountThumbnail(thumb, {
			composition: comp,
			context: "death",
			variables: options.variables,
			fallbackLabel: template.name,
			fallbackBackdrop: `linear-gradient(145deg, ${template.accent}2b, #0b0e17 65%)`,
			interactiveTrigger: card,
		});

		const metaRow = document.createElement("div");
		metaRow.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;";
		const nameEl = document.createElement("strong");
		nameEl.textContent = template.name;
		nameEl.style.cssText = "font-size:12.5px;font-weight:700;color:#f1f5f9;";
		metaRow.appendChild(nameEl);

		if (isCurrent) {
			const pill = document.createElement("span");
			pill.textContent = "Aplicada";
			applyBadgeStyle(pill, "Aplicada", "accent");
			metaRow.appendChild(pill);
		}
		if (template.id.startsWith("lib:") && options.libraryActions) {
			const pill = document.createElement("span");
			applyBadgeStyle(pill, options.libraryActions.isPublished(template.id) ? "Pública" : "Privada", options.libraryActions.isPublished(template.id) ? "active" : "muted");
			metaRow.appendChild(pill);
		}

		const descEl = document.createElement("span");
		descEl.textContent = template.description;
		descEl.style.cssText = `font-size:11px;color:${StudioTokens.colors.textSecondary};line-height:1.35;`;

		card.append(thumb, metaRow, descEl);
		card.onclick = () => {
			options.onSelect(template.id);
			close();
		};
		firstCardRefs.push(card);
		const library = options.libraryActions;
		if (template.id.startsWith("lib:") && library?.isMine(template.id)) {
			const wrap = document.createElement("div"); wrap.style.cssText = "display:flex;flex-direction:column;gap:6px;min-width:0;";
			const row = document.createElement("div"); row.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;";
			const status = document.createElement("span"); status.setAttribute("role", "status"); status.style.cssText = "font-size:11px;color:#94a3b8;min-height:14px;";
			const actionButton = (label: string, run: () => Promise<void>, refresh = true) => {
				const button = document.createElement("button"); button.type = "button"; button.textContent = label; button.setAttribute("aria-label", `${label}: ${template.name}`);
				button.style.cssText = "padding:4px 7px;border:1px solid #35394a;border-radius:5px;background:#252834;color:#e2e8f0;font-size:10px;cursor:pointer;";
				button.onclick = async (event) => { event.stopPropagation(); try { status.textContent = refresh ? "Guardando…" : ""; await run(); if (refresh) { status.textContent = "Acción completada."; await library.refresh?.(); } } catch (error) { status.textContent = error instanceof Error ? error.message : String(error); } };
				row.appendChild(button); return button;
			};
			const renderActions = () => {
				row.replaceChildren();
				actionButton(library.isPublished(template.id) ? "Retirar publicación" : "Publicar", () => library.publish(template.id, !library.isPublished(template.id)));
				actionButton("Renombrar", renameAction, false);
				actionButton("Duplicar", () => library.duplicate(template.id));
				actionButton("Eliminar", removeAction, false);
			};
			const renameAction = async () => {
				row.replaceChildren(); const input = document.createElement("input"); input.value = template.name; input.maxLength = 60; input.setAttribute("aria-label", `Nuevo nombre para ${template.name}`);
				const save = document.createElement("button"); save.type = "button"; save.textContent = "Guardar"; save.setAttribute("aria-label", "Guardar nombre");
				const cancel = document.createElement("button"); cancel.type = "button"; cancel.textContent = "Cancelar"; cancel.setAttribute("aria-label", "Cancelar renombrado");
				row.append(input, save, cancel); cancel.onclick = () => { status.textContent = ""; renderActions(); };
				save.onclick = async () => { if (!isValidDeathPresetName(input.value)) { status.textContent = "El nombre debe tener entre 1 y 60 caracteres."; return; } try { await library.rename(template.id, input.value.trim()); status.textContent = "Renombrada."; await library.refresh?.(); } catch (error) { status.textContent = error instanceof Error ? error.message : String(error); } };
				input.onkeydown = (event) => { if (event.key === "Escape") { event.stopPropagation(); cancel.click(); } };
				input.focus();
			};
			const removeAction = async () => {
				row.replaceChildren(); const prompt = document.createElement("span"); prompt.textContent = `¿Eliminar "${template.name}"? Esta acción no se puede deshacer.`;
				const yes = document.createElement("button"); yes.type = "button"; yes.textContent = "Sí"; yes.setAttribute("aria-label", `Confirmar eliminación de ${template.name}`);
				const no = document.createElement("button"); no.type = "button"; no.textContent = "No"; no.setAttribute("aria-label", "Cancelar eliminación"); row.append(prompt, yes, no); no.onclick = () => { status.textContent = ""; renderActions(); }; no.focus();
				yes.onclick = async () => { try { await library.remove(template.id); status.textContent = "Eliminada."; await library.refresh?.(); } catch (error) { status.textContent = error instanceof Error ? error.message : String(error); } };
			};
			renderActions();
			wrap.append(card, row, status); body.appendChild(wrap);
		} else body.appendChild(card);
	}

	dialog.append(header, body);
	overlay.appendChild(dialog);
	document.body.appendChild(overlay);
	window.addEventListener("keydown", onKeyDown, true);

	requestAnimationFrame(() => {
		if (!closed) {
			(firstCardRefs[0] ?? closeBtn).focus();
		}
	});

	return { close };
}
