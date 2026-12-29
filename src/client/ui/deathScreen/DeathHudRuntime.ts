/**
 * DeathHudRuntime — the parts of the death HUD that move or read live data.
 *
 *  - Keyframes: `sampleHudKeyframes` evaluates an element's keyframes at a
 *    time (pure, testable); `playHudKeyframes` drives a node with it. Entry
 *    presets are converted with `entryAnimationToKeyframes`, so presets and
 *    hand-made keyframes play through the same code.
 *  - Progress: `respawnProgress` is the one source for progress bars and
 *    radial timers (0 at death, 1 when respawn is allowed).
 *  - Widgets: radial_timer, killer_card, placement and killfeed are built
 *    with createElement/textContent only (player names never reach innerHTML).
 *  - Layout: `fitInside` nudges elements back inside the safe area without
 *    touching their anchor, rotation or scale.
 */

import type { DeathScreenKeyframe, DeathState } from "../../types/experienceMode.types";
import { evaluateDynamicTokens } from "../../types/experienceMode.types";

// ─── Keyframes ──────────────────────────────────────────────────────────────

export type HudAnimatedProp = "opacity" | "x" | "y" | "scale" | "rotation";
export const HUD_ANIMATED_PROPS: readonly HudAnimatedProp[] = ["opacity", "x", "y", "scale", "rotation"];
export type HudFrame = Partial<Record<HudAnimatedProp, number>>;

function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
	const bx = (t: number) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3;
	const by = (t: number) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
	return (x: number) => {
		let lo = 0;
		let hi = 1;
		for (let i = 0; i < 24; i++) {
			const mid = (lo + hi) / 2;
			if (bx(mid) < x) lo = mid;
			else hi = mid;
		}
		return by((lo + hi) / 2);
	};
}

/** Accepts the editor names (easeOutCubic) and Anime.js v4 names (outCubic). */
export function hudEasing(name: string | undefined, bezier?: [number, number, number, number]): (t: number) => number {
	if (bezier && bezier.length === 4 && bezier.every(Number.isFinite)) return cubicBezier(...bezier);
	const key = String(name ?? "linear").replace(/^ease/i, "").toLowerCase();
	switch (key) {
		case "inquad": return (t) => t * t;
		case "outquad": return (t) => 1 - (1 - t) ** 2;
		case "inoutquad": return (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
		case "outcubic": return (t) => 1 - (1 - t) ** 3;
		case "inoutcubic": return (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
		case "inoutsine": return (t) => -(Math.cos(Math.PI * t) - 1) / 2;
		case "outback": {
			const c1 = 1.70158;
			const c3 = c1 + 1;
			return (t) => 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
		}
		case "outelastic":
			return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1);
		default: return (t) => t;
	}
}

/** Value a keyframe sets for `prop`, from the multi-property or the property/value form. */
function keyValue(k: DeathScreenKeyframe, prop: HudAnimatedProp): number | undefined {
	const direct = k[prop];
	if (typeof direct === "number" && Number.isFinite(direct)) return direct;
	if (k.property === prop && typeof k.value === "number" && Number.isFinite(k.value)) return k.value;
	return undefined;
}

/** Last keyframe time (ms). */
export function hudKeyframesDuration(keyframes: readonly DeathScreenKeyframe[] | undefined): number {
	return (keyframes ?? []).reduce((max, k) => Math.max(max, k.time || 0), 0);
}

/**
 * Evaluates keyframes at `timeMs`. Each property interpolates between the
 * keyframes that set it, using the easing of the keyframe it moves toward;
 * before the first it holds the first value, after the last the last one.
 */
export function sampleHudKeyframes(keyframes: readonly DeathScreenKeyframe[] | undefined, timeMs: number): HudFrame {
	const frame: HudFrame = {};
	if (!keyframes || keyframes.length === 0) return frame;
	const sorted = [...keyframes].sort((a, b) => (a.time || 0) - (b.time || 0));
	for (const prop of HUD_ANIMATED_PROPS) {
		const keys = sorted.filter((k) => keyValue(k, prop) !== undefined);
		if (keys.length === 0) continue;
		if (timeMs <= (keys[0].time || 0)) {
			frame[prop] = keyValue(keys[0], prop);
			continue;
		}
		const last = keys[keys.length - 1];
		if (timeMs >= (last.time || 0)) {
			frame[prop] = keyValue(last, prop);
			continue;
		}
		const nextIdx = keys.findIndex((k) => (k.time || 0) > timeMs);
		const a = keys[nextIdx - 1];
		const b = keys[nextIdx];
		const span = Math.max(1e-6, (b.time || 0) - (a.time || 0));
		const t = hudEasing(b.easing, b.bezierCurve)((timeMs - (a.time || 0)) / span);
		const va = keyValue(a, prop)!;
		const vb = keyValue(b, prop)!;
		frame[prop] = va + (vb - va) * t;
	}
	return frame;
}

/**
 * Applies a frame on top of the element's own transform (anchor translate,
 * rotation, scale). x/y are percentages of the container size.
 */
export function applyHudFrame(node: HTMLElement, frame: HudFrame, base: { transform: string; opacity: number }, container: { width: number; height: number }): void {
	if (frame.opacity !== undefined) node.style.opacity = String(Math.max(0, Math.min(1, frame.opacity)) * base.opacity);
	const parts = [base.transform];
	if (frame.x !== undefined || frame.y !== undefined) {
		const px = ((frame.x ?? 0) / 100) * container.width;
		const py = ((frame.y ?? 0) / 100) * container.height;
		parts.push(`translate(${px.toFixed(2)}px, ${py.toFixed(2)}px)`);
	}
	if (frame.rotation !== undefined) parts.push(`rotate(${frame.rotation}deg)`);
	if (frame.scale !== undefined) parts.push(`scale(${frame.scale})`);
	node.style.transform = parts.filter(Boolean).join(" ");
}

export interface HudClock {
	now(): number;
	frame(cb: () => void): () => void;
}

const browserClock: HudClock = {
	now: () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
	frame: (cb) => {
		if (typeof requestAnimationFrame === "function") {
			const id = requestAnimationFrame(cb);
			return () => cancelAnimationFrame(id);
		}
		const id = setTimeout(cb, 16);
		return () => clearTimeout(id);
	},
};

/**
 * Plays keyframes on a node; returns a cancel function. With `reducedMotion`
 * the final frame is applied at once. Cancelling restores the base style.
 */
export function playHudKeyframes(
	node: HTMLElement,
	keyframes: readonly DeathScreenKeyframe[],
	container: { width: number; height: number },
	opts: { reducedMotion?: boolean; clock?: HudClock } = {},
): () => void {
	const clock = opts.clock ?? browserClock;
	const base = { transform: node.style.transform || "", opacity: node.style.opacity === "" ? 1 : Number(node.style.opacity) };
	if (!Number.isFinite(base.opacity)) base.opacity = 1;
	const duration = hudKeyframesDuration(keyframes);
	const restore = () => {
		node.style.transform = base.transform;
		node.style.opacity = String(base.opacity);
	};

	if (opts.reducedMotion || duration <= 0) {
		applyHudFrame(node, sampleHudKeyframes(keyframes, duration), base, container);
		return restore;
	}

	const start = clock.now();
	let cancelFrame: (() => void) | null = null;
	let done = false;
	const tick = () => {
		if (done) return;
		const t = clock.now() - start;
		applyHudFrame(node, sampleHudKeyframes(keyframes, t), base, container);
		if (t < duration) cancelFrame = clock.frame(tick);
		else cancelFrame = null;
	};
	tick();
	return () => {
		done = true;
		cancelFrame?.();
		restore();
	};
}

// ─── Live data ──────────────────────────────────────────────────────────────

/** 0 right after death → 1 when the respawn delay is over. No delay = 1. */
export function respawnProgress(totalSeconds: number, remainingSeconds: number): number {
	if (!(totalSeconds > 0)) return 1;
	return Math.max(0, Math.min(1, 1 - remainingSeconds / totalSeconds));
}

/** Something on screen that follows the respawn countdown. */
export interface HudLiveWidget {
	update(progress: number, remainingSeconds: number): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function initials(name: string): string {
	const parts = name.trim().split(/[\s_\-.]+/).filter(Boolean);
	const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2);
	return letters.toUpperCase();
}

/** Progress bar fill. `content` is unused; the fill follows the countdown. */
export function buildProgressBar(el: HTMLElement, color: string): HudLiveWidget {
	el.style.display = "flex";
	el.style.alignItems = "center";
	el.style.overflow = "hidden";
	const bar = document.createElement("div");
	bar.className = "viper-death-progress-fill";
	bar.style.cssText = `align-self:stretch;min-height:2px;width:0%;background-color:${color};border-radius:inherit;transition:width .1s linear;`;
	el.appendChild(bar);
	el.setAttribute("role", "progressbar");
	el.setAttribute("aria-valuemin", "0");
	el.setAttribute("aria-valuemax", "100");
	return {
		update(progress) {
			const pct = Math.round(progress * 100);
			bar.style.width = `${pct}%`;
			el.setAttribute("aria-valuenow", String(pct));
		},
	};
}

/** Ring that fills as the respawn approaches, with the remaining seconds inside. */
export function buildRadialTimer(el: HTMLElement, color: string, label: string, state: DeathState): HudLiveWidget {
	el.style.display = "flex";
	el.style.alignItems = "center";
	el.style.justifyContent = "center";
	el.style.aspectRatio = "1 / 1";
	el.style.minHeight = "0";
	const r = 45;
	const circumference = 2 * Math.PI * r;
	const svg = document.createElementNS(SVG_NS, "svg");
	svg.setAttribute("viewBox", "0 0 100 100");
	svg.setAttribute("aria-hidden", "true");
	svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg);overflow:visible;";
	const track = document.createElementNS(SVG_NS, "circle");
	const ring = document.createElementNS(SVG_NS, "circle");
	for (const c of [track, ring]) {
		c.setAttribute("cx", "50");
		c.setAttribute("cy", "50");
		c.setAttribute("r", String(r));
		c.setAttribute("fill", "none");
		c.setAttribute("stroke-width", "7");
	}
	track.setAttribute("stroke", "rgba(255,255,255,0.14)");
	ring.setAttribute("stroke", color);
	ring.setAttribute("stroke-linecap", "round");
	ring.setAttribute("stroke-dasharray", circumference.toFixed(2));
	ring.setAttribute("stroke-dashoffset", circumference.toFixed(2));
	ring.style.transition = "stroke-dashoffset .1s linear";
	svg.append(track, ring);
	const text = document.createElement("span");
	text.className = "viper-death-radial-text";
	text.style.cssText = "position:relative;font-variant-numeric:tabular-nums;";
	el.append(svg, text);
	el.setAttribute("aria-live", "polite");
	const template = label || "{countdown}";
	return {
		update(progress, remaining) {
			ring.setAttribute("stroke-dashoffset", (circumference * (1 - progress)).toFixed(2));
			text.textContent = remaining > 0 ? evaluateDynamicTokens(template, { ...state, respawnDelay: remaining }) : "✓";
		},
	};
}

/** Killer card: avatar initials, name, clan, weapon and verified details. Null when there is no killer. */
export function buildKillerCard(el: HTMLElement, state: DeathState, accent: string, preview: boolean): boolean {
	const ctx = state.context;
	const name = ctx?.killerName;
	if (!name && !preview) return false;
	const shownName = name || "Rival";
	el.style.display = "flex";
	el.style.alignItems = "center";
	el.style.gap = "12px";
	el.style.textAlign = "left";

	const avatar = document.createElement("div");
	avatar.className = "viper-death-killer-avatar";
	avatar.textContent = initials(shownName);
	avatar.setAttribute("aria-hidden", "true");
	avatar.style.cssText = `flex:0 0 auto;width:3em;height:3em;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;background:${accent};color:#fff;box-shadow:0 0 0 2px rgba(255,255,255,.25);`;

	const info = document.createElement("div");
	info.style.cssText = "display:flex;flex-direction:column;min-width:0;gap:2px;";
	const caption = document.createElement("span");
	caption.textContent = "ELIMINADO POR";
	caption.style.cssText = "font-size:.7em;opacity:.65;letter-spacing:.12em;";
	const nameEl = document.createElement("strong");
	nameEl.className = "viper-death-killer-name";
	nameEl.textContent = ctx?.killerClan ? `[${ctx.killerClan}] ${shownName}` : shownName;
	nameEl.style.cssText = "font-size:1.15em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";
	info.append(caption, nameEl);

	const details: string[] = [];
	if (ctx?.killerWeapon) details.push(ctx.killerWeapon);
	if (ctx?.isHeadshot) details.push("Disparo a la cabeza");
	if (typeof ctx?.distance === "number" && Number.isFinite(ctx.distance)) details.push(`${Math.round(ctx.distance)} m`);
	if (details.length > 0) {
		const line = document.createElement("span");
		line.textContent = details.join(" · ");
		line.style.cssText = "font-size:.8em;opacity:.8;";
		info.appendChild(line);
	}
	el.append(avatar, info);
	return true;
}

/** Final placement ("#4" + label). Null when the mode gives no placement. */
export function buildPlacement(el: HTMLElement, state: DeathState, label: string): boolean {
	const raw = state.context?.placement;
	if (raw === undefined || raw === null || raw === "") return false;
	el.style.display = "flex";
	el.style.flexDirection = "column";
	el.style.alignItems = "center";
	el.style.justifyContent = "center";
	const num = document.createElement("strong");
	num.className = "viper-death-placement-number";
	const text = String(raw);
	num.textContent = text.startsWith("#") ? text : `#${text}`;
	num.style.cssText = "font-size:2.4em;line-height:1;font-variant-numeric:tabular-nums;";
	el.appendChild(num);
	const caption = evaluateDynamicTokens(label || "PUESTO FINAL", state);
	if (caption) {
		const cap = document.createElement("span");
		cap.textContent = caption;
		cap.style.cssText = "font-size:.75em;opacity:.7;letter-spacing:.14em;";
		el.appendChild(cap);
	}
	return true;
}

/** Kill feed row for this death (killer · weapon · victim) plus assists. */
export function buildKillFeed(el: HTMLElement, state: DeathState, accent: string): void {
	const ctx = state.context;
	el.style.display = "flex";
	el.style.flexDirection = "column";
	el.style.gap = "4px";
	const row = (parts: Array<{ text: string; strong?: boolean; color?: string }>) => {
		const line = document.createElement("div");
		line.className = "viper-death-killfeed-row";
		line.style.cssText = "display:flex;gap:8px;align-items:center;justify-content:inherit;padding:4px 10px;background:rgba(0,0,0,.45);border-radius:4px;white-space:nowrap;";
		for (const p of parts) {
			const span = document.createElement(p.strong ? "strong" : "span");
			span.textContent = p.text;
			if (p.color) span.style.color = p.color;
			line.appendChild(span);
		}
		el.appendChild(line);
	};
	const victim = ctx?.victimName || "Tú";
	if (ctx?.killerName) {
		row([
			{ text: ctx.killerName, strong: true, color: accent },
			{ text: ctx.isHeadshot ? `[${ctx.killerWeapon || "arma"} ⊕]` : `[${ctx.killerWeapon || "arma"}]` },
			{ text: victim, strong: true },
		]);
	} else {
		row([{ text: victim, strong: true }, { text: evaluateDynamicTokens("{cause}", state) }]);
	}
	if (ctx?.assistNames && ctx.assistNames.length > 0) {
		row([{ text: "+ Asistencia:" }, { text: ctx.assistNames.slice(0, 3).join(", ") }]);
	}
}

// ─── Layout ─────────────────────────────────────────────────────────────────

/**
 * Pushes an element back inside its container (plus padding) by offsetting
 * left/top. Keeps the anchor translate, rotation and scale intact. Returns
 * the offset applied in px.
 */
export function fitInside(el: HTMLElement, container: HTMLElement, padding = 8): { dx: number; dy: number } {
	const base = { left: el.dataset.baseLeft ?? el.style.left, top: el.dataset.baseTop ?? el.style.top };
	el.dataset.baseLeft = base.left;
	el.dataset.baseTop = base.top;
	el.style.left = base.left;
	el.style.top = base.top;
	const c = container.getBoundingClientRect();
	const r = el.getBoundingClientRect();
	if (c.width <= 0 || c.height <= 0) return { dx: 0, dy: 0 };
	const axis = (start: number, size: number, cStart: number, cSize: number) => {
		if (size >= cSize - padding * 2) return cStart + (cSize - size) / 2 - start; // too big: center it
		if (start < cStart + padding) return cStart + padding - start;
		const end = start + size;
		if (end > cStart + cSize - padding) return cStart + cSize - padding - end;
		return 0;
	};
	const dx = Math.round(axis(r.left, r.width, c.left, c.width));
	const dy = Math.round(axis(r.top, r.height, c.top, c.height));
	if (dx !== 0) el.style.left = `calc(${base.left} + ${dx}px)`;
	if (dy !== 0) el.style.top = `calc(${base.top} + ${dy}px)`;
	return { dx, dy };
}
