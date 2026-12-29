import { SAFE_COLOR } from "../../../../server/shared/viperMotionContract.ts";
import type {
	MotionComposition,
	MotionCreativeIdentity,
	MotionLayer,
	MotionParam,
	MotionPrecomp,
	MotionTrack,
} from "../../../../server/shared/viperMotionContract.ts";

export interface CreativeComponentMaster {
	id: string;
	name: string;
	version: number;
	category: "tactical" | "procedural" | "hud" | "transition";
	description: string;
	exposedParams: Record<string, MotionParam>;
	layers: MotionLayer[];
	timeline: MotionTrack[];
}

/** Box of a set of layers in composition percent (layer x/y are centers). */
export interface ComponentBounds { x: number; y: number; width: number; height: number }

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Builds a reusable master from selected Viper Motion layers, keeping their tracks.
 * Children are re-expressed relative to the selection box (the renderer and `detachPrecompInstance` read
 * precomp children in instance-box percent), and every distinct hex color becomes an exposed color param
 * (any color the contract accepts: #hex, rgb(), rgba()) referenced as `var(--vm-colorN)`, so instances can override it. `bounds` is where the instance goes.
 */
const CSS_TO_STYLE: Record<string, string> = {
	color: "color", "background-color": "backgroundColor", "border-color": "borderColor", "font-size": "fontSize", "font-weight": "fontWeight",
	"letter-spacing": "letterSpacing", "line-height": "lineHeight", "text-align": "textAlign", "text-transform": "textTransform",
	"text-shadow": "textShadow", opacity: "opacity",
};

/**
 * Declarations of `[data-element-id="<id>"] { … }` rules in the composition CSS that map to layer style keys.
 * Compositions like THE WALL style text by id there; a component child or a detached copy gets a new id,
 * so the look must move into the layer itself.
 */
export function cssStyleForLayer(css: string | undefined, layerId: string): Record<string, string | number> {
	const out: Record<string, string | number> = {};
	if (!css) return out;
	for (const rule of css.matchAll(/(^|(?<=\}))\s*\[data-element-id="([a-z0-9_-]+)"\]\s*\{([^}]*)\}/gi)) {
		if (rule[2] !== layerId) continue;
		for (const declaration of rule[3]!.split(";")) {
			const [rawKey, ...rest] = declaration.split(":");
			const key = CSS_TO_STYLE[(rawKey ?? "").trim().toLowerCase()];
			const value = rest.join(":").trim();
			if (!key || !value || /url\(|\\|var\(|!important/i.test(value)) continue;
			const px = /^(-?\d+(?:\.\d+)?)px$/.exec(value);
			out[key] = px && (key === "fontSize" || key === "letterSpacing") ? Number(px[1]) : value;
		}
	}
	return out;
}

export function createCreativeComponentFromLayers(
	composition: MotionComposition,
	layerIds: readonly string[],
	name: string,
): { master: CreativeComponentMaster; bounds: ComponentBounds } | null {
	const selected = composition.layers.filter((layer) => layerIds.includes(layer.id));
	if (selected.length === 0 || selected.some((layer) => layer.type === "precomp")) return null;
	const boxes = selected.map((layer) => {
		const w = layer.width ?? 40, h = layer.height ?? 30, x = layer.x ?? 50, y = layer.y ?? 50;
		return { l: x - w / 2, t: y - h / 2, r: x + w / 2, b: y + h / 2 };
	});
	const l = Math.min(...boxes.map((b) => b.l)), t = Math.min(...boxes.map((b) => b.t));
	const width = Math.max(1, Math.max(...boxes.map((b) => b.r)) - l), height = Math.max(1, Math.max(...boxes.map((b) => b.b)) - t);
	const bounds = { x: round2(l + width / 2), y: round2(t + height / 2), width: round2(Math.min(100, width)), height: round2(Math.min(100, height)) };

	const params: Record<string, MotionParam> = {};
	const paramByColor = new Map<string, string>();
	const layers = structuredClone(selected).map((layer) => {
		layer.x = round2((((layer.x ?? 50) - l) / width) * 100);
		layer.y = round2((((layer.y ?? 50) - t) / height) * 100);
		layer.width = round2(((layer.width ?? 40) / width) * 100);
		layer.height = round2(((layer.height ?? 30) / height) * 100);
		layer.style = { ...cssStyleForLayer(composition.css, layer.id), ...(layer.style || {}) };
		for (const [key, value] of Object.entries(layer.style || {})) {
			if (typeof value !== "string" || value === "transparent" || !SAFE_COLOR.test(value.trim())) continue;
			const color = value.trim().toLowerCase().replace(/\s+/g, "");
			let param = paramByColor.get(color);
			if (!param) {
				param = `color${paramByColor.size + 1}`;
				paramByColor.set(color, param);
				params[param] = { type: "color", label: `Color ${paramByColor.size}`, value: color };
			}
			(layer.style as Record<string, unknown>)[key] = `var(--vm-${param})`;
		}
		return layer;
	});
	const ids = new Set(selected.map((layer) => layer.id));
	const master: CreativeComponentMaster = {
		id: `component_${Date.now().toString(36)}`, name: name.trim().slice(0, 80) || "Componente",
		version: 1, category: "procedural", description: `Componente de ${selected.length} capas`,
		exposedParams: params, layers,
		timeline: structuredClone(composition.timeline.filter((track) => (track.target && ids.has(track.target)) || (track.targets || []).some((target) => ids.has(target)))),
	};
	return { master, bounds };
}

/** Shared audiovisual identity for THE WALL QA testbed (cyan, gold, graphite, steel, mechanical tempo). */
export const THE_WALL_IDENTITY: MotionCreativeIdentity = {
	name: "THE WALL · Táctico Industrial",
	primary: "#00d2ff",
	secondary: "#f5c542",
	background: "#0f141e",
	warning: "#ff6b35",
	success: "#10b981",
	fontDisplay: "rajdhani",
	fontBody: "inter",
	radius: 4,
	motionTempo: "mechanical",
	motionIntensity: 1,
};

export const CREATIVE_IDENTITY_PRESETS: Record<string, MotionCreativeIdentity> = {
	the_wall: THE_WALL_IDENTITY,
	editorial_bauhaus: {
		name: "Editorial Bauhaus",
		primary: "#ff3b30",
		secondary: "#f5c542",
		background: "#121214",
		warning: "#ff9500",
		success: "#34c759",
		fontDisplay: "display",
		fontBody: "inter",
		radius: 0,
		motionTempo: "snappy",
		motionIntensity: 0.9,
	},
	kinetic_cyan: {
		name: "Cinético Orbital",
		primary: "#38bdf8",
		secondary: "#a855f7",
		background: "#070b14",
		warning: "#f59e0b",
		success: "#22c55e",
		fontDisplay: "rajdhani",
		fontBody: "mono",
		radius: 8,
		motionTempo: "cinematic",
		motionIntensity: 1.1,
	},
};

/** Built-in audiovisual component masters ready for instantiation in Viper Motion v2. */
export const BUILTIN_CREATIVE_COMPONENTS: readonly CreativeComponentMaster[] = [
	{
		id: "compuerta_tactica",
		name: "Compuerta Táctica",
		version: 1,
		category: "transition",
		description: "Compuerta industrial de doble hoja vinculada a identidad visual.",
		exposedParams: {
			accent: { type: "color", label: "Color de acento", value: "#00d2ff" },
			steel: { type: "color", label: "Color de acero", value: "#1e293b" },
		},
		layers: [
			{
				id: "hoja_izq",
				type: "panel",
				x: 25,
				y: 50,
				width: 50,
				height: 100,
				style: { backgroundColor: "var(--vm-steel)", borderColor: "var(--vm-accent)", borderWidth: 2 },
			},
			{
				id: "hoja_der",
				type: "panel",
				x: 75,
				y: 50,
				width: 50,
				height: 100,
				style: { backgroundColor: "var(--vm-steel)", borderColor: "var(--vm-accent)", borderWidth: 2 },
			},
		],
		timeline: [
			{ target: "hoja_izq", phase: "enter", at: 0, duration: 600, properties: { translateX: ["-100%", "0%"] }, ease: "outQuart" },
			{ target: "hoja_der", phase: "enter", at: 0, duration: 600, properties: { translateX: ["100%", "0%"] }, ease: "outQuart" },
		],
	},
	{
		id: "reticula_tactica",
		name: "Retícula Táctica",
		version: 1,
		category: "tactical",
		description: "Retícula vectorial radial para mirillas, alertas e indicadores de THE WALL.",
		exposedParams: {
			accent: { type: "color", label: "Color retícula", value: "#00d2ff" },
		},
		layers: [
			{
				id: "anillo",
				type: "vector",
				x: 50,
				y: 50,
				width: 80,
				height: 80,
				viewBox: [0, 0, 100, 100],
				shapes: [
					{ id: "ring", kind: "circle", cx: 50, cy: 50, r: 40, fill: "none", stroke: "#00d2ff", strokeWidth: 2, dash: [8, 6] },
					{ id: "tick", kind: "rect", x: 49, y: 4, width: 2, height: 8, fill: "#f5c542" },
				],
				geometry: { kind: "radial", count: 8, radius: 42, orientation: "radial" },
			},
		],
		timeline: [
			{ target: "anillo", phase: "ambient", at: 0, duration: 4000, properties: { radialRotation: [0, 360] }, ease: "linear" },
		],
	},
	{
		id: "alerta_tactica",
		name: "Alerta Táctica",
		version: 1,
		category: "hud",
		description: "Banner de alerta reactivo para avisos de apertura y cambios de fase.",
		exposedParams: {
			accent: { type: "color", label: "Color alerta", value: "#f5c542" },
		},
		layers: [
			{
				id: "fondo",
				type: "panel",
				x: 50,
				y: 50,
				width: 96,
				height: 88,
				style: { backgroundColor: "rgba(15, 20, 30, 0.88)", borderColor: "var(--vm-accent)", borderWidth: 2, borderRadius: 4 },
			},
			{
				id: "rotulo",
				type: "title",
				content: "ALERTA DE SECTOR",
				x: 50,
				y: 50,
				width: 90,
				height: 60,
				style: { color: "var(--vm-accent)", fontFamily: "rajdhani", fontSize: 22, fontWeight: 700, textAlign: "center" },
			},
		],
		timeline: [
			{ target: "fondo", phase: "enter", at: 0, duration: 350, properties: { scaleX: [0.2, 1], opacity: [0, 1] }, ease: "outCubic" },
		],
	},
];

/** Registers a master component as a declarative `precomp` (once) and appends an instance layer with optional overrides. */
export function instantiateComponentInComposition(
	composition: MotionComposition,
	master: CreativeComponentMaster,
	options: {
		instanceId: string;
		x?: number;
		y?: number;
		width?: number;
		height?: number;
		paramOverrides?: Record<string, string | number>;
	},
): MotionLayer {
	if (!composition.precomps) composition.precomps = {};
	// The composition's precomp is the single source of truth for this master: a new instance never rewrites
	// it (that would silently change every other instance). Updates go through propagateComponentMasterUpdate.
	if (!composition.precomps[master.id]) {
		composition.precomps[master.id] = {
			name: master.name,
			version: master.version,
			params: structuredClone(master.exposedParams),
			layers: structuredClone(master.layers),
			timeline: structuredClone(master.timeline),
		};
	}

	const instanceLayer: MotionLayer = {
		id: options.instanceId,
		type: "precomp",
		precompId: master.id,
		x: options.x ?? 50,
		y: options.y ?? 50,
		width: options.width ?? 40,
		height: options.height ?? 30,
		style: {},
	};
	if (options.paramOverrides && Object.keys(options.paramOverrides).length > 0) {
		instanceLayer.paramOverrides = { ...options.paramOverrides };
	}
	composition.layers.push(instanceLayer);
	return instanceLayer;
}

/**
 * Updates a master component's precomp definition in-place without silently destroying
 * per-instance `paramOverrides` on existing instances.
 */
export function propagateComponentMasterUpdate(
	composition: MotionComposition,
	master: CreativeComponentMaster,
): { updatedInstances: number; preservedOverrides: number } {
	if (!composition.precomps || !composition.precomps[master.id]) {
		return { updatedInstances: 0, preservedOverrides: 0 };
	}
	composition.precomps[master.id] = {
		name: master.name,
		version: master.version,
		params: structuredClone(master.exposedParams),
		layers: structuredClone(master.layers),
		timeline: structuredClone(master.timeline),
	};
	let updatedInstances = 0;
	let preservedOverrides = 0;
	for (const layer of composition.layers) {
		if (layer.type === "precomp" && layer.precompId === master.id) {
			updatedInstances++;
			if (layer.paramOverrides) {
				// Keep only overrides whose param still exists on the updated master
				const kept: Record<string, string | number> = {};
				for (const [k, v] of Object.entries(layer.paramOverrides)) {
					if (Object.prototype.hasOwnProperty.call(master.exposedParams, k)) {
						kept[k] = v;
						preservedOverrides++;
					}
				}
				layer.paramOverrides = Object.keys(kept).length > 0 ? kept : undefined;
			}
		}
	}
	return { updatedInstances, preservedOverrides };
}

/** Detaches a single precomp instance into independent editable layers without altering other instances. */
export function detachPrecompInstance(composition: MotionComposition, instanceLayerId: string): MotionLayer[] {
	const idx = composition.layers.findIndex((l) => l.id === instanceLayerId && l.type === "precomp");
	if (idx < 0) return [];
	const instance = composition.layers[idx]!;
	const precomp = instance.precompId ? composition.precomps?.[instance.precompId] : undefined;
	if (!precomp) return [];

	const usedIds = new Set(composition.layers.map((l) => l.id));
	const idMap = new Map<string, string>();
	const detachedLayers: MotionLayer[] = precomp.layers.map((child) => {
		let nextId = `${instance.id}_${child.id}`.slice(0, 60);
		let seq = 2;
		while (usedIds.has(nextId)) {
			nextId = `${instance.id}_${child.id}_${seq++}`.slice(0, 60);
		}
		usedIds.add(nextId);
		idMap.set(child.id, nextId);
		const clone = structuredClone(child);
		clone.id = nextId;
		// Remap child position relative to instance bounding box
		const ix = instance.x ?? 50, iy = instance.y ?? 50;
		const iw = instance.width ?? 100, ih = instance.height ?? 100;
		clone.x = Math.max(0, Math.min(100, Math.round((ix - iw / 2 + ((child.x ?? 50) / 100) * iw) * 100) / 100));
		clone.y = Math.max(0, Math.min(100, Math.round((iy - ih / 2 + ((child.y ?? 50) / 100) * ih) * 100) / 100));
		clone.width = Math.max(1, Math.min(100, Math.round((((child.width ?? 100) / 100) * iw) * 100) / 100));
		clone.height = Math.max(1, Math.min(100, Math.round((((child.height ?? 100) / 100) * ih) * 100) / 100));
		return clone;
	});

	composition.layers.splice(idx, 1, ...detachedLayers);
	for (const track of precomp.timeline || []) {
		const tClone = structuredClone(track);
		if (tClone.target && idMap.has(tClone.target)) tClone.target = idMap.get(tClone.target);
		if (Array.isArray(tClone.targets)) tClone.targets = tClone.targets.map((t) => idMap.get(t) ?? t);
		composition.timeline.push(tClone);
	}
	return detachedLayers;
}

/** Compiles a Creative Identity into scoped CSS custom properties (--vm-id-*) for the composition root. */
export function buildIdentityCssVars(identity: MotionCreativeIdentity): Record<string, string> {
	const out: Record<string, string> = {};
	if (identity.primary) out["--vm-id-primary"] = identity.primary;
	if (identity.secondary) out["--vm-id-secondary"] = identity.secondary;
	if (identity.background) out["--vm-id-background"] = identity.background;
	if (identity.warning) out["--vm-id-warning"] = identity.warning;
	if (identity.success) out["--vm-id-success"] = identity.success;
	if (identity.fontDisplay) out["--vm-id-font-display"] = identity.fontDisplay;
	if (identity.fontBody) out["--vm-id-font-body"] = identity.fontBody;
	if (typeof identity.radius === "number") out["--vm-id-radius"] = `${identity.radius}px`;
	return out;
}
