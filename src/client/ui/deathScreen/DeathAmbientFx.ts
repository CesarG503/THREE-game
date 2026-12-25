/**
 * Death HUD light & motion — the viper.io look (neon cyan / purple / magenta
 * glows, diagonal light streaks, the platform grid, the stunt HUD's pulse and
 * pop) as looping effects any death-screen element can use.
 *
 * Effects are data on the element (`ambient`), so they are editable in the
 * studio and travel with templates. Loops only animate `filter`, `box-shadow`
 * and the individual `scale` / `translate` / `rotate` properties, so they
 * never fight the entrance keyframes, which own `transform` and `opacity`.
 * Reduced motion (setting or OS) turns every loop off.
 */

import type { DeathAmbientType, DeathScreenElementAmbient } from "../../types/experienceMode.types";

/** viper.io platform palette (src/client/ui/platform/styles.ts). */
export const VIPER_LIGHT = { cyan: "#08d9ff", green: "#00d38a", purple: "#8b5cf6", magenta: "#ec4899", red: "#ff415d" } as const;

export const DEATH_AMBIENT_LABELS: Record<DeathAmbientType, string> = {
	none: "Sin efecto",
	glow_pulse: "Brillo que late",
	breathe: "Respiración (pulso de escala)",
	float: "Flotar",
	light_sweep: "Barrido de luz",
	flicker: "Parpadeo de neón",
	glitch: "Glitch RGB",
	spin: "Girar",
	halo: "Halo de luz",
};

/** Overlay looks for `effect_overlay` elements (their `content`). */
export const DEATH_OVERLAY_LABELS: Record<string, string> = {
	scanlines: "Scanlines",
	vignette: "Viñeta",
	light_streaks: "Haces de luz VIPER",
	grid: "Rejilla VIPER",
	flash: "Destello de impacto",
	heartbeat: "Latido (viñeta)",
};

/** Seconds per loop at speed 1. */
const BASE_SECONDS: Record<Exclude<DeathAmbientType, "none">, number> = {
	glow_pulse: 2.4,
	breathe: 2.2,
	float: 3.6,
	light_sweep: 3.2,
	flicker: 4,
	glitch: 3,
	spin: 14,
	halo: 2.6,
};

const STYLE_ID = "viper-death-ambient-styles";

const CSS = `
.vdx-amb { --vdx-c: ${VIPER_LIGHT.cyan}; --vdx-k: 1; --vdx-dur: 2.4s; }
.vdx-amb-glow_pulse { animation: vdx-glow var(--vdx-dur) ease-in-out infinite; }
.vdx-amb-breathe { animation: vdx-breathe var(--vdx-dur) ease-in-out infinite, vdx-glow var(--vdx-dur) ease-in-out infinite; }
.vdx-amb-float { animation: vdx-float var(--vdx-dur) ease-in-out infinite; }
.vdx-amb-flicker { animation: vdx-flicker var(--vdx-dur) linear infinite; }
.vdx-amb-glitch { animation: vdx-glitch var(--vdx-dur) steps(1, end) infinite; }
.vdx-amb-spin { animation: vdx-spin var(--vdx-dur) linear infinite; }
.vdx-amb-halo { animation: vdx-halo var(--vdx-dur) ease-in-out infinite; }
.vdx-amb-light_sweep { overflow: hidden; isolation: isolate; }
.vdx-amb-light_sweep::after {
	content: ""; position: absolute; top: -20%; bottom: -20%; left: 0; width: 45%; pointer-events: none; z-index: 2;
	background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--vdx-c) calc(55% * var(--vdx-k)), transparent), rgba(255,255,255,calc(.35 * var(--vdx-k))), transparent);
	mix-blend-mode: screen; transform: translateX(-160%) skewX(-20deg);
	animation: vdx-sweep var(--vdx-dur) cubic-bezier(.45,0,.2,1) infinite;
}
@keyframes vdx-glow {
	0%, 100% { filter: drop-shadow(0 0 calc(3px * var(--vdx-k)) var(--vdx-c)) brightness(1); }
	50% { filter: drop-shadow(0 0 calc(16px * var(--vdx-k)) var(--vdx-c)) brightness(calc(1 + .25 * var(--vdx-k))); }
}
@keyframes vdx-breathe { 0%, 100% { scale: 1; } 50% { scale: calc(1 + .05 * var(--vdx-k)); } }
@keyframes vdx-float { 0%, 100% { translate: calc(var(--vdx-ax, 0px) + 0px) calc(var(--vdx-ay, 0px) + 0px); } 50% { translate: calc(var(--vdx-ax, 0px) + 0px) calc(var(--vdx-ay, 0px) + (-8px * var(--vdx-k))); } }
@keyframes vdx-flicker {
	0%, 18%, 22%, 52%, 58%, 100% { filter: brightness(1) drop-shadow(0 0 calc(8px * var(--vdx-k)) var(--vdx-c)); }
	19%, 21%, 55% { filter: brightness(calc(1 - .65 * var(--vdx-k))) drop-shadow(0 0 0 transparent); }
	20%, 56% { filter: brightness(calc(1 + .3 * var(--vdx-k))) drop-shadow(0 0 calc(14px * var(--vdx-k)) var(--vdx-c)); }
}
@keyframes vdx-glitch {
	0%, 84%, 100% { translate: calc(var(--vdx-ax, 0px) + 0px) calc(var(--vdx-ay, 0px) + 0px); filter: none; }
	86% { translate: calc(var(--vdx-ax, 0px) + 4px * var(--vdx-k)) calc(var(--vdx-ay, 0px) + 0px); filter: drop-shadow(-3px 0 ${VIPER_LIGHT.magenta}) drop-shadow(3px 0 ${VIPER_LIGHT.cyan}); }
	88% { translate: calc(var(--vdx-ax, 0px) + (-3px * var(--vdx-k))) calc(var(--vdx-ay, 0px) + 1px * var(--vdx-k)); filter: drop-shadow(3px 0 ${VIPER_LIGHT.magenta}) drop-shadow(-3px 0 ${VIPER_LIGHT.cyan}); }
	90% { translate: calc(var(--vdx-ax, 0px) + 2px * var(--vdx-k)) calc(var(--vdx-ay, 0px) + 0px); filter: none; }
	92% { translate: calc(var(--vdx-ax, 0px) + 0px) calc(var(--vdx-ay, 0px) + 0px); filter: drop-shadow(-2px 0 ${VIPER_LIGHT.magenta}); }
}
@keyframes vdx-spin { to { rotate: 360deg; } }
@keyframes vdx-halo {
	0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--vdx-c) 0%, transparent); }
	50% { box-shadow: 0 0 calc(28px * var(--vdx-k)) calc(2px * var(--vdx-k)) color-mix(in srgb, var(--vdx-c) 65%, transparent); }
}
@keyframes vdx-sweep { 0% { transform: translateX(-160%) skewX(-20deg); } 55%, 100% { transform: translateX(330%) skewX(-20deg); } }

/* Overlays */
.vdx-ov { position: absolute; pointer-events: none; overflow: hidden; }
.vdx-ov-light_streaks::before, .vdx-ov-light_streaks::after {
	content: ""; position: absolute; inset: -50%;
	background: linear-gradient(120deg, transparent 0 46%, color-mix(in srgb, var(--vdx-c) 28%, transparent) 48% 49%, transparent 51%);
	animation: vdx-streak 7s linear infinite;
}
.vdx-ov-light_streaks::after {
	background: linear-gradient(150deg, transparent 0 60%, color-mix(in srgb, ${VIPER_LIGHT.purple} 26%, transparent) 62% 63%, transparent 65%);
	animation-duration: 11s; animation-direction: reverse;
}
.vdx-ov-grid {
	background-image: linear-gradient(90deg, color-mix(in srgb, var(--vdx-c) 18%, transparent) 1px, transparent 1px), linear-gradient(0deg, rgba(255,255,255,.07) 1px, transparent 1px);
	background-size: 48px 48px;
	-webkit-mask-image: radial-gradient(ellipse at 50% 55%, #000 10%, transparent 72%); mask-image: radial-gradient(ellipse at 50% 55%, #000 10%, transparent 72%);
	animation: vdx-grid 9s linear infinite;
}
.vdx-ov-flash { background: radial-gradient(circle at 50% 50%, rgba(255,255,255,.85), color-mix(in srgb, var(--vdx-c) 55%, transparent) 35%, transparent 75%); opacity: 0; animation: vdx-flash .9s ease-out 1 both; }
.vdx-ov-heartbeat { background: radial-gradient(circle, transparent 42%, color-mix(in srgb, var(--vdx-c) 55%, transparent) 100%); animation: vdx-heart 1.4s ease-in-out infinite; }
.vdx-ov-scanlines { background-image: repeating-linear-gradient(0deg, rgba(0,0,0,0.18) 0px, rgba(0,0,0,0.18) 1px, transparent 1px, transparent 3px); animation: vdx-scan 6s linear infinite; }
.vdx-ov-vignette { background: radial-gradient(circle, transparent 40%, rgba(0,0,0,0.85) 100%); }
@keyframes vdx-streak { from { translate: -18% 0; } to { translate: 18% 0; } }
@keyframes vdx-grid { from { background-position: 0 0, 0 0; } to { background-position: 48px 0, 0 48px; } }
@keyframes vdx-flash { 0% { opacity: 0; } 12% { opacity: 1; } 100% { opacity: 0; } }
@keyframes vdx-heart { 0%, 40%, 100% { opacity: .35; } 12% { opacity: 1; } 24% { opacity: .55; } 30% { opacity: .9; } }
@keyframes vdx-scan { from { background-position: 0 0; } to { background-position: 0 120px; } }

.vdx-still, .vdx-still::before, .vdx-still::after { animation: none !important; }
@media (prefers-reduced-motion: reduce) {
	.vdx-amb, .vdx-amb::after, .vdx-ov, .vdx-ov::before, .vdx-ov::after { animation: none !important; }
}
`;

/** Injects the shared keyframes once per document. */
export function ensureDeathAmbientStyles(doc: Document | undefined = typeof document !== "undefined" ? document : undefined): void {
	if (!doc?.head || typeof doc.getElementById !== "function" || doc.getElementById(STYLE_ID)) return;
	const style = doc.createElement("style");
	style.id = STYLE_ID;
	style.textContent = CSS;
	doc.head.appendChild(style);
}

function addClass(el: HTMLElement, ...names: string[]): void {
	if (el.classList) el.classList.add(...names);
	else el.className = `${el.className || ""} ${names.join(" ")}`.trim();
}

function setVar(el: HTMLElement, name: string, value: string): void {
	if (typeof el.style?.setProperty === "function") el.style.setProperty(name, value);
}

/**
 * Applies a looping light/motion effect. `delayMs` starts the loop after the
 * entrance so both read clearly. Returns false when nothing was applied.
 */
export function applyDeathAmbient(el: HTMLElement, ambient: DeathScreenElementAmbient | undefined, accent: string, opts: { reducedMotion?: boolean; delayMs?: number } = {}): boolean {
	if (!ambient || ambient.type === "none" || !(ambient.type in BASE_SECONDS)) return false;
	ensureDeathAmbientStyles(el.ownerDocument ?? undefined);
	const speed = Math.min(4, Math.max(0.25, ambient.speed ?? 1));
	const k = Math.min(1.5, Math.max(0, ambient.intensity ?? 1));
	addClass(el, "vdx-amb", `vdx-amb-${ambient.type}`);
	if (opts.reducedMotion) addClass(el, "vdx-still");
	setVar(el, "--vdx-c", ambient.color || accent || VIPER_LIGHT.cyan);
	setVar(el, "--vdx-k", String(k));
	setVar(el, "--vdx-dur", `${(BASE_SECONDS[ambient.type as Exclude<DeathAmbientType, "none">] / speed).toFixed(2)}s`);
	if (opts.delayMs && el.style) el.style.animationDelay = `${Math.round(opts.delayMs)}ms`;
	return true;
}

/** Styles an `effect_overlay` element from its content keyword. Unknown keywords are left alone. */
export function applyDeathOverlay(el: HTMLElement, content: string | undefined, accent: string, opts: { reducedMotion?: boolean } = {}): boolean {
	const kind = Object.keys(DEATH_OVERLAY_LABELS).find((key) => content?.includes(key));
	if (!kind) return false;
	ensureDeathAmbientStyles(el.ownerDocument ?? undefined);
	addClass(el, "vdx-ov", `vdx-ov-${kind}`);
	if (opts.reducedMotion) addClass(el, "vdx-still");
	setVar(el, "--vdx-c", accent || VIPER_LIGHT.cyan);
	if (el.style) el.style.pointerEvents = "none";
	return true;
}
