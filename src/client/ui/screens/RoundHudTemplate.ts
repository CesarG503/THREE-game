import type { MotionComposition, MotionLayer } from "../../../../server/shared/viperMotionContract";

/**
 * "HUD de ronda": an in-game Motion HUD (context "hud") with three presentation states, a countdown bound to
 * the running timed block of the map's logic sequence, and a health bar. The composition itself is the source
 * of truth: the editor reads the current options back from it (readRoundHudOptions) instead of keeping a copy.
 */
export type RoundHudState = "prep" | "warning" | "combat";

export interface RoundHudOptions {
	/** Logic signal (from the map's own sequences or objects) that switches the HUD into each state. */
	signals: Record<RoundHudState, string>;
	/** Text shown in each state. */
	texts: Record<RoundHudState, string>;
	showTimer: boolean;
	showHealth: boolean;
}

export const ROUND_HUD_STATES: readonly RoundHudState[] = ["prep", "warning", "combat"];
export const ROUND_HUD_STATE_LABELS: Record<RoundHudState, string> = { prep: "Preparación", warning: "Aviso", combat: "En juego" };
export const DEFAULT_ROUND_HUD_OPTIONS: RoundHudOptions = {
	signals: { prep: "", warning: "", combat: "" },
	texts: { prep: "PREPARACIÓN", warning: "¡ATENCIÓN!", combat: "EN JUEGO" },
	showTimer: true,
	showHealth: true,
};

const STATE_LAYER: Record<RoundHudState, string> = { prep: "label_prep", warning: "label_warn", combat: "label_combat" };
const STATE_COLOR: Record<RoundHudState, string> = { prep: "#00d2ff", warning: "#f5c542", combat: "#10b981" };
const TIMER_LAYERS = ["timer_text"];
const HEALTH_LAYERS = ["hp_track", "hp_fill", "hp_text"];
const TEXT_MAX = 40;
const SIGNAL_MAX = 48;

const label = (id: string, content: string, color: string, visible: boolean): MotionLayer => ({
	id, anchor: "top", type: "title", content, x: 50, y: 14.6, width: 34, height: 5,
	style: { color, fontFamily: "rajdhani", fontSize: 15, fontWeight: 700, textAlign: "center", letterSpacing: 2, opacity: visible ? 1 : 0 },
});

/*
 * Layout keeps clear of the classic HUD the game always shows: its sequence clock (top centre, ~3-12% of the
 * height) and the hotbar with its bars (bottom centre, a fixed ~590 px that fills narrow screens). The banner
 * sits under the clock and the health block top-left; texts fit inside the banner so nothing is clipped. Found by Neon's 8-viewport check (NEON-03).
 */
export function createRoundHudComposition(input: Partial<RoundHudOptions> = {}): MotionComposition {
	const o: RoundHudOptions = {
		signals: { ...DEFAULT_ROUND_HUD_OPTIONS.signals, ...input.signals },
		texts: { ...DEFAULT_ROUND_HUD_OPTIONS.texts, ...input.texts },
		showTimer: input.showTimer ?? true,
		showHealth: input.showHealth ?? true,
	};
	const text = (s: RoundHudState) => (o.texts[s] || DEFAULT_ROUND_HUD_OPTIONS.texts[s]).trim().slice(0, TEXT_MAX);
	const layers: MotionLayer[] = [
		{ id: "banner", anchor: "top", type: "panel", x: 50, y: 17.5, width: 34, height: 11, style: { backgroundColor: "rgba(15,20,30,0.78)", borderColor: STATE_COLOR.prep, borderWidth: 2, borderRadius: 4 } },
		label(STATE_LAYER.prep, text("prep"), STATE_COLOR.prep, true),
		label(STATE_LAYER.warning, text("warning"), STATE_COLOR.warning, false),
		label(STATE_LAYER.combat, text("combat"), STATE_COLOR.combat, false),
		{ id: "timer_text", anchor: "top", type: "title", content: "--", x: 50, y: 19.8, width: 34, height: 7.5, hidden: !o.showTimer, style: { color: "#ffffff", fontFamily: "rajdhani", fontSize: 26, fontWeight: 700, textAlign: "center", letterSpacing: 2 } },
		{ id: "hp_track", anchor: "top-left", type: "panel", x: 12, y: 8, width: 18, height: 1.6, hidden: !o.showHealth, style: { backgroundColor: "rgba(255,255,255,0.15)", borderRadius: 2 } },
		{ id: "hp_fill", anchor: "top-left", type: "panel", x: 12, y: 8, width: 18, height: 1.6, hidden: !o.showHealth, style: { backgroundColor: "#10b981", borderRadius: 2, transformOrigin: "left center" } },
		{ id: "hp_text", anchor: "top-left", type: "title", content: "{health} / {max_health}", x: 12, y: 4.5, width: 18, height: 5, hidden: !o.showHealth, style: { color: "rgba(255,255,255,0.85)", fontFamily: "rajdhani", fontSize: 12, fontWeight: 700, textAlign: "center", letterSpacing: 2 } },
	];
	const stateStyles = (active: RoundHudState) => ({
		banner: { borderColor: STATE_COLOR[active] },
		...Object.fromEntries(ROUND_HUD_STATES.map((s) => [STATE_LAYER[s], { opacity: s === active ? 1 : 0 }])),
	});
	const transitions = ROUND_HUD_STATES
		.map((s) => ({ s, signal: o.signals[s].trim().slice(0, SIGNAL_MAX) }))
		.filter(({ signal }) => signal)
		.map(({ s, signal }) => ({ from: "*", to: s, onEvent: "logic_signal" as const, signalName: signal, priority: 10 }));
	return {
		schemaVersion: 2,
		name: "HUD de ronda",
		description: "HUD de presentación que cambia de estado con señales lógicas del mapa, muestra el tiempo del bloque de secuencia en curso y la salud del jugador. No controla el juego.",
		compatibleTypes: ["hud"],
		durationMs: 1200,
		layers,
		bindings: [
			{ id: "bind_timer", source: "time_remaining", targetLayerId: "timer_text", property: "text", format: "{value}s", fallback: "--" },
			{ id: "bind_hp_scale", source: "health_ratio", targetLayerId: "hp_fill", property: "scaleX", inMin: 0, inMax: 1, outMin: 0, outMax: 1, smoothing: 0.2, fallback: 1 },
			{ id: "bind_hp_color", source: "health_ratio", targetLayerId: "hp_fill", property: "backgroundColor", threshold: 0.25, lowColor: "#ff3b47", highColor: "#10b981", fallback: 1 },
		],
		stateMachine: {
			initial: "prep",
			states: Object.fromEntries(ROUND_HUD_STATES.map((s) => [s, { label: ROUND_HUD_STATE_LABELS[s], layerStyles: stateStyles(s) }])),
			transitions,
		},
		timeline: [
			{ target: "banner", phase: "enter", at: 0, duration: 600, properties: { opacity: [0, 1], translateY: ["-30%", "0%"] }, ease: "outCubic" },
			{ target: "timer_text", phase: "enter", at: 200, duration: 500, properties: { opacity: [0, 1] }, ease: "outCubic" },
		],
	} as MotionComposition;
}

/** Options of a composition made by createRoundHudComposition, or null when it is another HUD. */
export function readRoundHudOptions(composition: MotionComposition | null | undefined): RoundHudOptions | null {
	if (!composition?.stateMachine || !composition.layers) return null;
	const byId = new Map(composition.layers.map((layer) => [layer.id, layer]));
	if (!ROUND_HUD_STATES.every((s) => byId.has(STATE_LAYER[s]) && composition.stateMachine!.states[s])) return null;
	const signals = { ...DEFAULT_ROUND_HUD_OPTIONS.signals };
	for (const tr of composition.stateMachine.transitions) {
		if (tr.onEvent === "logic_signal" && tr.signalName && (ROUND_HUD_STATES as readonly string[]).includes(tr.to) && !signals[tr.to as RoundHudState]) {
			signals[tr.to as RoundHudState] = tr.signalName;
		}
	}
	const texts = Object.fromEntries(ROUND_HUD_STATES.map((s) => [s, String(byId.get(STATE_LAYER[s])!.content ?? "")])) as Record<RoundHudState, string>;
	return {
		signals,
		texts,
		showTimer: TIMER_LAYERS.every((id) => !byId.get(id)?.hidden),
		showHealth: HEALTH_LAYERS.every((id) => !byId.get(id)?.hidden),
	};
}

/**
 * Signal names the map can really emit: its logic sequence blocks (start/end/interval/emit) and the signal
 * fields of its objects' logic properties. Sorted, unique, trimmed.
 */
export function collectMapSignalNames(gameConfig: { sequences?: unknown[] } | null | undefined, objectLogic: readonly unknown[] = []): string[] {
	const names = new Set<string>();
	const add = (value: unknown) => {
		if (typeof value === "string" && value.trim() && value.length <= SIGNAL_MAX) names.add(value.trim());
	};
	const walk = (value: unknown, depth: number) => {
		if (!value || typeof value !== "object" || depth > 6) return;
		for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
			if (/signal/i.test(key)) {
				if (Array.isArray(child)) child.forEach((item) => (typeof item === "object" ? walk(item, depth + 1) : add(item)));
				else add(child);
			}
			if (key === "signal" || key === "signalName") add(child);
			if (child && typeof child === "object") walk(child, depth + 1);
		}
	};
	for (const block of gameConfig?.sequences ?? []) walk(block, 0);
	for (const props of objectLogic) walk(props, 0);
	return [...names].sort((a, b) => a.localeCompare(b));
}
