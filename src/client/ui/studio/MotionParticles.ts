/**
 * Creative particles of a Motion composition: a seeded 2D emitter drawn on a canvas inside its layer.
 *
 * Every frame is a pure function of (emitter, time): no particle state is kept, so the Studio can scrub, the game
 * plays the same effect and a poster/PNG export shows the same frame. It is separate from the world's particles
 * (three.quarks in the 3D scene), which belong to gameplay.
 */
import { particleEmitterPeak, type MotionParticleEmitter } from "../../../../server/shared/viperMotionContract.ts";

export interface MotionParticlePhases { enter: { start: number }; ambient: { start: number; end?: number } }

interface Particle { x: number; y: number; size: number; alpha: number; color: string; angle: number }

/** Deterministic 0..1 value for (seed, particle, channel). */
function rand(seed: number, index: number, channel: number): number {
	let h = (seed * 374761393 + index * 668265263 + channel * 2147483647) | 0;
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}

/** Particles alive `t` ms after the emitter's phase start, in px inside a w×h box. Exported for tests. */
export function particlesAt(e: MotionParticleEmitter, t: number, w: number, h: number, emitUntil = Infinity): Particle[] {
	const start = e.startMs ?? 0;
	const life = e.lifeMs;
	const out: Particle[] = [];
	const spawn = (index: number, born: number) => {
		const age = t - born;
		if (age < 0 || age > life) return;
		const r = (c: number) => rand(e.seed, index, c);
		const origin = e.origin ?? "center";
		const x0 = origin === "center" ? w / 2 : r(1) * w;
		const y0 = origin === "top" ? 0 : origin === "bottom" ? h : origin === "area" ? r(2) * h : h / 2;
		const direction = ((e.angle ?? 0) + ((r(3) - 0.5) * (e.spread ?? 360))) * Math.PI / 180;
		const speed = (e.speed[0] + r(4) * (e.speed[1] - e.speed[0])) / 100 * h;
		const s = age / 1000;
		const gravity = (e.gravity ?? 0) / 100 * h;
		out.push({
			x: x0 + Math.sin(direction) * speed * s,
			y: y0 - Math.cos(direction) * speed * s + 0.5 * gravity * s * s,
			size: e.size[0] + r(5) * (e.size[1] - e.size[0]),
			alpha: e.fade === false ? 1 : 1 - age / life,
			color: e.colors[Math.floor(r(6) * e.colors.length)] ?? e.colors[0]!,
			angle: direction + r(7) * age / 200,
		});
	};
	for (let i = 0; i < (e.burst ?? 0); i++) spawn(-1 - i, start);
	const rate = e.rate ?? 0;
	if (rate > 0) {
		const end = Math.min(e.durationMs !== undefined ? start + e.durationMs : Infinity, emitUntil);
		const first = Math.max(0, Math.ceil((t - life - start) * rate / 1000));
		const last = Math.floor((Math.min(t, end) - start) * rate / 1000);
		for (let i = first; i <= last && out.length < particleEmitterPeak(e) + 1; i++) spawn(i, start + i * 1000 / rate);
	}
	return out;
}

/** One canvas per layer with particles. `draw(time)` takes the composition clock (ms since the entrance began). */
export class MotionParticleField {
	private readonly entries: Array<{ emitter: MotionParticleEmitter; canvas: HTMLCanvasElement; idle?: boolean }> = [];
	private frame = 0;
	private liveStart = 0;
	private exitAt = Infinity;
	constructor(private phases: MotionParticlePhases) {}

	get size(): number { return this.entries.length; }

	attach(node: HTMLElement, emitter: MotionParticleEmitter): void {
		const canvas = document.createElement("canvas");
		canvas.dataset.motionParticles = "true";
		canvas.setAttribute("aria-hidden", "true");
		canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
		if (!node.style.position) node.style.position = "relative";
		node.appendChild(canvas);
		this.entries.push({ emitter, canvas });
	}

	setPhases(phases: MotionParticlePhases): void { this.phases = phases; }

	/** New particles stop after this composition time (the exit); live ones finish their life. */
	stopEmitting(atMs: number): void { this.exitAt = atMs; }

	/** Live screens: stop emitting now (the exit started). */
	stopEmittingNow(): void { if (this.frame) this.exitAt = performance.now() - this.liveStart; }

	draw(time: number): void {
		for (const entry of this.entries) {
			const { emitter, canvas } = entry;
			const w = canvas.clientWidth, h = canvas.clientHeight;
			if (!w || !h) continue;
			// A layer outside its `life` is hidden: no simulation or drawing until it returns. Particles are a pure
			// function of time, so skipping frames never changes what the same instant shows.
			if (canvas.checkVisibility && !canvas.checkVisibility({ visibilityProperty: true })) {
				if (!entry.idle) { canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height); entry.idle = true; }
				continue;
			}
			entry.idle = false;
			const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
			if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
			const ctx = canvas.getContext("2d");
			if (!ctx) continue;
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, w, h);
			const phase = this.phases[emitter.phase ?? "enter"];
			const phaseEnd = (emitter.phase === "ambient" ? this.phases.ambient.end : undefined) ?? Infinity;
			const until = Math.min(phaseEnd, this.exitAt) - phase.start;
			for (const p of particlesAt(emitter, time - phase.start, w, h, until)) {
				ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
				ctx.fillStyle = ctx.strokeStyle = p.color;
				if (emitter.shape === "square") {
					ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle); ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size); ctx.restore();
				} else if (emitter.shape === "spark") {
					ctx.lineWidth = Math.max(1, p.size / 3);
					ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - Math.sin(p.angle) * p.size * 3, p.y + Math.cos(p.angle) * p.size * 3); ctx.stroke();
				} else {
					ctx.beginPath(); ctx.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2); ctx.fill();
				}
			}
			ctx.globalAlpha = 1;
		}
	}

	/** Live screens: draws on every animation frame from now (time 0 = entrance start). */
	playLive(): void {
		if (!this.entries.length || typeof requestAnimationFrame === "undefined") return;
		this.liveStart = performance.now();
		const tick = () => { this.draw(performance.now() - this.liveStart); this.frame = requestAnimationFrame(tick); };
		this.frame = requestAnimationFrame(tick);
	}

	dispose(): void {
		if (this.frame) cancelAnimationFrame(this.frame);
		this.frame = 0;
		for (const { canvas } of this.entries) canvas.remove();
		this.entries.length = 0;
	}
}
