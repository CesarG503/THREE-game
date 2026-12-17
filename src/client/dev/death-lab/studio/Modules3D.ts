/**
 * Modules3D — death-experience modules built on the procedural library:
 * a 3D landscape that rises around the death point, map props scattered
 * around the body, 3D particles, a 3D emblem over the world (under the HUD),
 * two camera moves (handheld, racing fly-by) and the first transition (a
 * light wipe across the screen).
 *
 * Same rules as BuiltinModules: positions are relative to `stage.anchor`,
 * optional stage parts are skipped when missing, everything created is freed
 * in the cleanup. In game, cleanups only run at respawn, so one-shot visuals
 * hide or free themselves when their track ends.
 */

import * as THREE from "three";
import type { DeathModule, ModuleContext } from "./ModuleRegistry";
import { vec3Param } from "./DeathStage";
import { applyTrackKeyframes, el, numParam, resolveDuration, spawnOwned } from "./ModuleHelpers";
import { cameraKeyframes, placeCamera } from "./CameraHelpers";
import { CAMERA_SHOTS, frameSubjects, type CameraShot } from "../../../camera/CameraFraming";
import { sanitizeColor } from "../../../utils/sanitize";
import { buildLandscape, LANDSCAPE_KINDS } from "../../../procedural/landscapes/Landscape";
import { buildPropPrefab, PROP_KINDS } from "../../../procedural/props/Props";
import { prefabObject3D } from "../../../procedural/props/PrimitiveObject3D";
import { createParticleEffect, PARTICLE_PRESETS } from "../../../procedural/particles/ParticlePresets";
import { buildEmblem, EMBLEM_KINDS } from "../../../procedural/hud3d/Emblems";
import { createRng, seededNoise } from "../../../procedural/SeededRandom";
import { CHARACTER_LIGHT_LOOKS as LIGHT_LOOKS, CHARACTER_LIGHT_LOOK_IDS as LIGHT_LOOK_IDS, type CharacterLightLook as LightLook } from "../../../fx/characterLightLooks";

const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
// Small shared helpers
// ---------------------------------------------------------------------------

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const num = (params: Record<string, unknown>, name: string, fallback: number, min: number, max: number) => clamp(numParam(params, name, fallback), min, max);
const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
function choice<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
	return typeof value === "string" && (options as readonly string[]).includes(value) ? (value as T) : fallback;
}
const ids = (list: readonly { id: string }[]) => list.map((k) => k.id);

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeOutBack = (t: number, s = 1.70158) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
function easeOutBounce(t: number): number {
	const n = 7.5625;
	const d = 2.75;
	if (t < 1 / d) return n * t * t;
	if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
	if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
	return n * (t -= 2.625 / d) * t + 0.984375;
}

/**
 * Runs callbacks across a track's time window via a linear timeline proxy:
 * `update(t)` gets 0..1 progress, `begin`/`complete` fire at its edges.
 */
export function trackWindow(ctx: ModuleContext, offset: number, durationMs: number, cb: { begin?(): void; update?(t: number): void; complete?(): void }): void {
	const proxy = { t: 0 };
	ctx.timeline.add(
		proxy,
		{
			t: 1,
			duration: Math.max(16, durationMs),
			ease: "linear",
			onBegin: () => cb.begin?.(),
			onUpdate: () => cb.update?.(proxy.t),
			onComplete: () => cb.complete?.(),
		},
		offset,
	);
}

/**
 * Real-time ticks (seconds) from the stage, or — on stages without `onFrame`
 * — from the track window itself. Returns the unsubscribe.
 */
export function realTimeTicks(ctx: ModuleContext, offset: number, durationMs: number, tick: (dt: number) => void): () => void {
	if (ctx.scene.onFrame) return ctx.scene.onFrame(tick);
	let last = -1;
	let active = true;
	trackWindow(ctx, offset, durationMs, {
		update: () => {
			if (!active) return;
			const now = performance.now() / 1000;
			tick(last < 0 ? 0 : Math.min(0.1, now - last));
			last = now;
		},
	});
	return () => {
		active = false;
	};
}

// ---------------------------------------------------------------------------
// fx_landscape_3d
// ---------------------------------------------------------------------------

export const FxLandscape3DModule: DeathModule = {
	id: "fx_landscape_3d",
	name: "Paisaje 3D",
	category: "effect",
	description: "Paisaje generado por código (montañas, ciudad neón, islas…) que emerge alrededor del punto de muerte.",
	defaultParams: {
		kind: "mountains",
		seed: 7,
		radius: 80,
		innerRadius: 26,
		height: 1,
		density: 1,
		color: "#535c6c",
		accent: "#eef6ff",
		glow: 1,
		detail: "medium",
		riseMs: 1400,
		stagger: 90,
		yOffset: -0.05,
	},
	paramSchema: [
		{ name: "kind", label: "Paisaje", type: "select", options: ids(LANDSCAPE_KINDS), default: "mountains", group: "Forma" },
		{ name: "seed", label: "Semilla", type: "number", min: 1, max: 9999, step: 1, default: 7, group: "Forma" },
		{ name: "radius", label: "Radio exterior (m)", type: "number", min: 20, max: 300, step: 5, default: 80, group: "Forma" },
		{ name: "innerRadius", label: "Zona libre central (m)", type: "number", min: 4, max: 150, step: 1, default: 26, group: "Forma" },
		{ name: "height", label: "Altura", type: "number", min: 0.2, max: 4, step: 0.1, default: 1, group: "Forma" },
		{ name: "density", label: "Densidad", type: "number", min: 0.1, max: 2, step: 0.1, default: 1, group: "Forma" },
		{ name: "detail", label: "Detalle", type: "select", options: ["low", "medium", "high"], default: "medium", group: "Forma" },
		{ name: "color", label: "Color principal", type: "color", default: "#535c6c", group: "Color" },
		{ name: "accent", label: "Color de acento / luces", type: "color", default: "#eef6ff", group: "Color" },
		{ name: "glow", label: "Brillo de las luces", type: "number", min: 0, max: 2, step: 0.1, default: 1, group: "Color" },
		{ name: "riseMs", label: "Subida (ms)", type: "number", min: 0, max: 4000, step: 50, default: 1400, group: "Animación" },
		{ name: "stagger", label: "Escalonado (ms)", type: "number", min: 0, max: 400, step: 10, default: 90, group: "Animación" },
		{ name: "yOffset", label: "Desnivel (m)", type: "number", min: -20, max: 20, step: 0.1, default: -0.05, group: "Animación" },
	],
	apply(ctx, params, keyframes, offset) {
		const result = buildLandscape({
			kind: choice(params.kind, ids(LANDSCAPE_KINDS), "mountains"),
			seed: num(params, "seed", 7, 1, 9999),
			radius: num(params, "radius", 80, 20, 300),
			innerRadius: num(params, "innerRadius", 26, 4, 150),
			height: num(params, "height", 1, 0.2, 4),
			density: num(params, "density", 1, 0.1, 2),
			detail: choice(params.detail, ["low", "medium", "high"] as const, "medium"),
			color: sanitizeColor(params.color, "#535c6c"),
			accent: sanitizeColor(params.accent, "#eef6ff"),
			glow: num(params, "glow", 1, 0, 2),
		});
		const riseMs = num(params, "riseMs", 1400, 0, 4000);
		const stagger = num(params, "stagger", 90, 0, 400);
		const group = result.group;
		group.position.copy(ctx.scene.anchor);
		group.position.y += num(params, "yOffset", -0.05, -20, 20);
		group.visible = false;
		const despawn = spawnOwned(ctx, group);

		const parts = result.parts;
		const setRise = (elapsedMs: number) => {
			parts.forEach((part, i) => {
				const p = riseMs <= 0 ? 1 : clamp((elapsedMs - i * stagger) / riseMs, 0, 1);
				part.scale.y = Math.max(0.001, easeOutBack(p, 1.2));
				part.visible = p > 0;
			});
		};
		setRise(0);
		const total = riseMs + stagger * Math.max(0, parts.length - 1);
		trackWindow(ctx, offset, total, {
			begin: () => {
				group.visible = true;
			},
			update: (t) => setRise(t * total),
			complete: () => setRise(total),
		});
		applyTrackKeyframes(ctx, { group }, keyframes, offset, undefined, ["group"]);
		return despawn; // spawnOwned frees the landscape's geometry and materials
	},
};

// ---------------------------------------------------------------------------
// fx_prop_scatter
// ---------------------------------------------------------------------------

export const FxPropScatterModule: DeathModule = {
	id: "fx_prop_scatter",
	name: "Objetos esparcidos",
	category: "effect",
	description: "Esparce alrededor del cuerpo copias de un objeto de mapa generado (los mismos prefabs del editor).",
	defaultParams: {
		kind: "traffic_cone",
		count: 8,
		radius: 5,
		minRadius: 1.6,
		seed: 3,
		scale: 1,
		color: "",
		accent: "#ec4899",
		entrance: "drop",
		stagger: 70,
		entranceMs: 700,
	},
	paramSchema: [
		{ name: "kind", label: "Objeto", type: "select", options: ids(PROP_KINDS), default: "traffic_cone", group: "Forma" },
		{ name: "count", label: "Cantidad", type: "number", min: 1, max: 24, step: 1, default: 8, group: "Forma" },
		{ name: "radius", label: "Radio máximo (m)", type: "number", min: 1, max: 20, step: 0.5, default: 5, group: "Forma" },
		{ name: "minRadius", label: "Radio mínimo (m)", type: "number", min: 0.5, max: 10, step: 0.1, default: 1.6, group: "Forma" },
		{ name: "seed", label: "Semilla", type: "number", min: 1, max: 9999, step: 1, default: 3, group: "Forma" },
		{ name: "scale", label: "Escala", type: "number", min: 0.25, max: 3, step: 0.05, default: 1, group: "Forma" },
		{ name: "color", label: "Color (vacío = natural)", type: "color", default: "", group: "Color" },
		{ name: "accent", label: "Color de acento", type: "color", default: "#ec4899", group: "Color" },
		{ name: "entrance", label: "Entrada", type: "select", options: ["drop", "pop", "rise"], default: "drop", group: "Animación" },
		{ name: "stagger", label: "Escalonado (ms)", type: "number", min: 0, max: 300, step: 10, default: 70, group: "Animación" },
		{ name: "entranceMs", label: "Duración de entrada (ms)", type: "number", min: 100, max: 2000, step: 50, default: 700, group: "Animación" },
	],
	apply(ctx, params, keyframes, offset) {
		const count = Math.round(num(params, "count", 8, 1, 24));
		const maxR = num(params, "radius", 5, 1, 20);
		const minR = Math.min(maxR, num(params, "minRadius", 1.6, 0.5, 10));
		const seed = num(params, "seed", 3, 1, 9999);
		const entrance = choice(params.entrance, ["drop", "pop", "rise"] as const, "drop");
		const stagger = num(params, "stagger", 70, 0, 300);
		const entranceMs = num(params, "entranceMs", 700, 100, 2000);
		const color = typeof params.color === "string" && params.color.trim() ? sanitizeColor(params.color, "") : undefined;
		const payload = buildPropPrefab({
			kind: choice(params.kind, ids(PROP_KINDS), "traffic_cone"),
			seed,
			scale: num(params, "scale", 1, 0.25, 3),
			color: color || undefined,
			accent: sanitizeColor(params.accent, "#ec4899"),
		});
		const rng = createRng(`scatter:${seed}`);
		const group = new THREE.Group();
		group.position.copy(ctx.scene.anchor);
		const copies: Array<{ obj: THREE.Object3D }> = [];
		const start = rng() * Math.PI * 2;
		for (let i = 0; i < count; i++) {
			const built = prefabObject3D(payload);
			const a = start + ((i + rng.signed() * 0.35) / count) * Math.PI * 2;
			const r = minR + (maxR - minR) * rng();
			built.group.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
			built.group.rotation.set(rng.signed() * 0.05, rng() * Math.PI * 2, rng.signed() * 0.05);
			built.group.visible = false;
			group.add(built.group);
			copies.push({ obj: built.group });
		}
		const despawn = spawnOwned(ctx, group);
		const apply = (elapsedMs: number) => {
			copies.forEach(({ obj }, i) => {
				const p = clamp((elapsedMs - i * stagger) / entranceMs, 0, 1);
				obj.visible = p > 0;
				if (entrance === "drop") {
					obj.position.y = 8 * (1 - easeOutBounce(p));
					obj.scale.setScalar(1);
				} else if (entrance === "pop") {
					obj.position.y = 0;
					obj.scale.setScalar(Math.max(0.001, easeOutBack(p, 2)));
				} else {
					obj.position.y = -2.5 * (1 - easeOutCubic(p));
					obj.scale.setScalar(1);
				}
			});
		};
		const total = entranceMs + stagger * (count - 1);
		trackWindow(ctx, offset, total, { update: (t) => apply(t * total), complete: () => apply(total) });
		applyTrackKeyframes(ctx, { group }, keyframes, offset, undefined, ["group"]);
		return despawn;
	},
};

// ---------------------------------------------------------------------------
// fx_particles_3d
// ---------------------------------------------------------------------------

const _camOffset = new THREE.Vector3();

export const FxParticles3DModule: DeathModule = {
	id: "fx_particles_3d",
	name: "Partículas 3D",
	category: "effect",
	description: "Partículas generadas por código: confeti, chispas, brasas, ceniza, niebla, líneas de velocidad o monedas.",
	defaultParams: {
		kind: "confetti",
		mode: "auto",
		count: 160,
		color: "",
		accent: "",
		radius: 2,
		speed: 1,
		gravity: 1,
		size: 1,
		attach: "anchor",
		offset: [0, 1.2, 0],
		cameraDistance: 30,
		stopAtEnd: true,
	},
	paramSchema: [
		{ name: "kind", label: "Tipo", type: "select", options: ids(PARTICLE_PRESETS), default: "confetti", group: "Forma" },
		{ name: "mode", label: "Emisión", type: "select", options: ["auto", "burst", "loop"], default: "auto", group: "Forma", description: "auto = la del tipo (ráfaga o continua)" },
		{ name: "count", label: "Cantidad (ráfaga o por segundo)", type: "number", min: 1, max: 600, step: 1, default: 160, group: "Forma" },
		{ name: "radius", label: "Tamaño del emisor (m)", type: "number", min: 0.1, max: 30, step: 0.1, default: 2, group: "Forma" },
		{ name: "speed", label: "Velocidad", type: "number", min: 0.1, max: 4, step: 0.1, default: 1, group: "Movimiento" },
		{ name: "gravity", label: "Gravedad", type: "number", min: -2, max: 2, step: 0.1, default: 1, group: "Movimiento" },
		{ name: "size", label: "Tamaño de partícula", type: "number", min: 0.2, max: 4, step: 0.1, default: 1, group: "Movimiento" },
		{ name: "color", label: "Color (vacío = del tipo)", type: "color", default: "", group: "Color" },
		{ name: "accent", label: "Segundo color (vacío = del tipo)", type: "color", default: "", group: "Color" },
		{ name: "attach", label: "Unido a", type: "select", options: ["anchor", "camera"], default: "anchor", group: "Posición" },
		{ name: "offset", label: "Posición respecto al cuerpo", type: "vec3", default: [0, 1.2, 0], group: "Posición" },
		{ name: "cameraDistance", label: "Distancia delante de la cámara (m)", type: "number", min: 2, max: 80, step: 1, default: 30, group: "Posición" },
		{ name: "stopAtEnd", label: "Parar al terminar la pista", type: "boolean", default: true, group: "Posición" },
	],
	apply(ctx, params, keyframes, offset, duration) {
		const stage = ctx.scene;
		const dur = resolveDuration(params, duration, 2000);
		const mode = choice(params.mode, ["auto", "burst", "loop"] as const, "auto");
		const colorOf = (v: unknown) => (typeof v === "string" && v.trim() ? sanitizeColor(v, "") || undefined : undefined);
		const fx = createParticleEffect({
			kind: choice(params.kind, ids(PARTICLE_PRESETS), "confetti"),
			mode: mode === "auto" ? undefined : mode,
			count: num(params, "count", 160, 1, 600),
			color: colorOf(params.color),
			accent: colorOf(params.accent),
			radius: num(params, "radius", 2, 0.1, 30),
			speed: num(params, "speed", 1, 0.1, 4),
			gravity: num(params, "gravity", 1, -2, 2),
			size: num(params, "size", 1, 0.2, 4),
		});
		const attach = choice(params.attach, ["anchor", "camera"] as const, "anchor");
		const local = vec3Param(params.offset, [0, 1.2, 0]);
		const camDist = num(params, "cameraDistance", 30, 2, 80);
		const stopAtEnd = bool(params.stopAtEnd, true);
		fx.object.visible = false;
		const despawn = stage.spawnTemp(fx.object);
		let started = false;
		let done = false;

		const place = () => {
			if (attach === "camera") {
				// The emitter's +Z faces the viewer: streaks fly toward and past the camera.
				fx.emitter.quaternion.copy(stage.camera.quaternion);
				_camOffset.set(0, 0, -camDist).applyQuaternion(stage.camera.quaternion);
				fx.emitter.position.copy(stage.camera.position).add(_camOffset);
			} else {
				fx.emitter.position.set(stage.anchor.x + local[0], stage.anchor.y + local[1], stage.anchor.z + local[2]);
			}
		};
		place();

		const finish = () => {
			if (done) return;
			done = true;
			unsubscribe();
			despawn();
			fx.dispose();
		};
		const unsubscribe = realTimeTicks(ctx, offset, dur + 8000, (dt) => {
			if (!started || done) return;
			place();
			fx.update(dt);
			if (fx.finished) finish();
		});
		trackWindow(ctx, offset, dur, {
			begin: () => {
				started = true;
				fx.object.visible = true;
			},
			complete: () => {
				if (stopAtEnd) fx.stop();
			},
		});
		applyTrackKeyframes(ctx, { emitter: fx.emitter }, keyframes, offset, undefined, ["emitter"]);
		return finish;
	},
};

// ---------------------------------------------------------------------------
// hud_3d_emblem
// ---------------------------------------------------------------------------

const _screen = new THREE.Vector3();

export const Hud3DEmblemModule: DeathModule = {
	id: "hud_3d_emblem",
	name: "Emblema 3D",
	category: "hud",
	description: "Objeto 3D (trofeo, calavera, medalla…) sobre el mundo y bajo los textos del HUD, con giro y entrada animada.",
	defaultParams: {
		kind: "trophy",
		x: 50,
		y: 30,
		size: 18,
		color: "",
		accent: "",
		glow: 1,
		spinSpeed: 60,
		tilt: 10,
		bob: 1,
		entrance: "pop",
		entranceMs: 650,
		persist: true,
		seed: 1,
	},
	paramSchema: [
		{ name: "kind", label: "Emblema", type: "select", options: ids(EMBLEM_KINDS), default: "trophy", group: "Forma" },
		{ name: "seed", label: "Semilla", type: "number", min: 1, max: 9999, step: 1, default: 1, group: "Forma" },
		{ name: "x", label: "Posición X (%)", type: "number", min: 0, max: 100, step: 1, default: 50, group: "Posición" },
		{ name: "y", label: "Posición Y (%)", type: "number", min: 0, max: 100, step: 1, default: 30, group: "Posición" },
		{ name: "size", label: "Tamaño (% de la altura)", type: "number", min: 2, max: 60, step: 1, default: 18, group: "Posición" },
		{ name: "color", label: "Color (vacío = del emblema)", type: "color", default: "", group: "Color" },
		{ name: "accent", label: "Acento (vacío = del emblema)", type: "color", default: "", group: "Color" },
		{ name: "glow", label: "Brillo", type: "number", min: 0, max: 2, step: 0.1, default: 1, group: "Color" },
		{ name: "spinSpeed", label: "Giro (°/s)", type: "number", min: -360, max: 360, step: 5, default: 60, group: "Animación" },
		{ name: "tilt", label: "Inclinación (°)", type: "number", min: -45, max: 45, step: 1, default: 10, group: "Animación" },
		{ name: "bob", label: "Flotación (% de la altura)", type: "number", min: 0, max: 5, step: 0.1, default: 1, group: "Animación" },
		{ name: "entrance", label: "Entrada", type: "select", options: ["pop", "drop", "spin_in", "fade"], default: "pop", group: "Animación" },
		{ name: "entranceMs", label: "Duración de entrada (ms)", type: "number", min: 100, max: 2000, step: 50, default: 650, group: "Animación" },
		{ name: "persist", label: "Se queda al terminar la pista", type: "boolean", default: true, group: "Animación" },
	],
	apply(ctx, params, keyframes, offset, duration) {
		const overlay = ctx.scene.overlay;
		if (!overlay) return;
		const dur = resolveDuration(params, duration, 2000);
		const colorOf = (v: unknown) => (typeof v === "string" && v.trim() ? sanitizeColor(v, "") || undefined : undefined);
		const emblem = buildEmblem({
			kind: choice(params.kind, ids(EMBLEM_KINDS), "trophy"),
			color: colorOf(params.color),
			accent: colorOf(params.accent),
			glow: num(params, "glow", 1, 0, 2),
			seed: num(params, "seed", 1, 1, 9999),
		});
		const x = num(params, "x", 50, 0, 100);
		const y = num(params, "y", 30, 0, 100);
		const size = num(params, "size", 18, 2, 60);
		const spin = num(params, "spinSpeed", 60, -360, 360) * DEG;
		const tilt = num(params, "tilt", 10, -45, 45) * DEG;
		const bob = num(params, "bob", 1, 0, 5);
		const entrance = choice(params.entrance, ["pop", "drop", "spin_in", "fade"] as const, "pop");
		const entranceMs = num(params, "entranceMs", 650, 100, 2000);
		const persist = bool(params.persist, true);
		const depth = 6;

		// holder: screen placement + entrance; spinner: continuous spin; emblem inside.
		const holder = new THREE.Group();
		const spinner = new THREE.Group();
		spinner.rotation.x = tilt;
		spinner.add(emblem.group);
		holder.add(spinner);
		holder.visible = false;
		const despawn = spawnOwned(ctx, holder, overlay.scene);
		const materials: THREE.Material[] = [];
		holder.traverse((o) => {
			const m = (o as THREE.Mesh).material;
			if (m) materials.push(...(Array.isArray(m) ? m : [m]));
		});

		let intro = 0; // entrance progress 0..1
		let outro = 0; // exit progress 0..1 (when not persisting)
		let time = 0;
		const layout = () => {
			const unit = overlay.unitsPerPercent(depth);
			overlay.screenPoint(x, y, depth, _screen);
			let scale = size * unit;
			let dy = Math.sin(time * 2.2) * bob * unit;
			let extraSpin = 0;
			if (entrance === "pop") scale *= Math.max(0.001, easeOutBack(intro, 2.2));
			else if (entrance === "drop") dy += (1 - easeOutBounce(intro)) * 60 * unit;
			else if (entrance === "spin_in") {
				scale *= Math.max(0.001, easeOutCubic(intro));
				extraSpin = (1 - easeOutCubic(intro)) * Math.PI * 4;
			} else for (const m of materials) {
				m.transparent = true;
				m.opacity = intro;
			}
			scale *= 1 - easeOutCubic(outro);
			holder.position.set(_screen.x, _screen.y + dy, _screen.z);
			holder.scale.setScalar(Math.max(0.001, scale));
			holder.rotation.y = extraSpin;
		};

		let started = false;
		const unsubscribe = realTimeTicks(ctx, offset, dur, (dt) => {
			if (!started) return;
			time += dt;
			spinner.rotation.y += spin * dt;
			layout();
		});
		trackWindow(ctx, offset, Math.min(entranceMs, dur), {
			begin: () => {
				started = true;
				holder.visible = true;
			},
			update: (t) => {
				intro = t;
				layout();
			},
			complete: () => {
				intro = 1;
				layout();
			},
		});
		if (!persist) {
			const exitMs = Math.min(350, dur * 0.3);
			trackWindow(ctx, offset + dur - exitMs, exitMs, {
				update: (t) => {
					outro = t;
					layout();
				},
				complete: () => {
					holder.visible = false;
				},
			});
		}
		applyTrackKeyframes(ctx, { emblem: spinner }, keyframes, offset);
		return () => {
			unsubscribe();
			despawn();
		};
	},
};

// ---------------------------------------------------------------------------
// cam_handheld
// ---------------------------------------------------------------------------

export const CamHandheldModule: DeathModule = {
	id: "cam_handheld",
	name: "Cámara en mano",
	category: "camera",
	description: "Plano tenso cámara en mano: temblor orgánico, ángulo holandés, respiración y un lento acercamiento.",
	defaultParams: {
		position: [1.8, 1.5, 2.6],
		lookAt: [0, 0.7, 0],
		shake: 0.35,
		frequency: 1.6,
		dutch: 8,
		breathe: 0.06,
		pushIn: 0.6,
		fov: 55,
		seed: 9,
	},
	paramSchema: [
		{ name: "position", label: "Cámara (respecto al cuerpo)", type: "vec3", default: [1.8, 1.5, 2.6], group: "Encuadre" },
		{ name: "lookAt", label: "Mira a", type: "vec3", default: [0, 0.7, 0], group: "Encuadre" },
		{ name: "fov", label: "Campo de visión (°)", type: "number", min: 30, max: 90, step: 1, default: 55, group: "Encuadre" },
		{ name: "pushIn", label: "Acercamiento (m)", type: "number", min: 0, max: 3, step: 0.05, default: 0.6, group: "Encuadre" },
		{ name: "shake", label: "Temblor", type: "number", min: 0, max: 1, step: 0.05, default: 0.35, group: "Movimiento" },
		{ name: "frequency", label: "Frecuencia (Hz)", type: "number", min: 0.2, max: 8, step: 0.1, default: 1.6, group: "Movimiento" },
		{ name: "dutch", label: "Ángulo holandés (°)", type: "number", min: -30, max: 30, step: 1, default: 8, group: "Movimiento" },
		{ name: "breathe", label: "Respiración (m)", type: "number", min: 0, max: 0.3, step: 0.01, default: 0.06, group: "Movimiento" },
		{ name: "seed", label: "Semilla", type: "number", min: 1, max: 9999, step: 1, default: 9, group: "Movimiento" },
	],
	apply(ctx, params, keyframes, offset, duration) {
		const stage = ctx.scene;
		const dur = resolveDuration(params, duration, 3000);
		const pos = vec3Param(params.position, [1.8, 1.5, 2.6]);
		const look = vec3Param(params.lookAt, [0, 0.7, 0]);
		const shake = num(params, "shake", 0.35, 0, 1);
		const freq = num(params, "frequency", 1.6, 0.2, 8);
		const dutch = num(params, "dutch", 8, -30, 30) * DEG;
		const breathe = num(params, "breathe", 0.06, 0, 0.3);
		const pushIn = num(params, "pushIn", 0.6, 0, 3);
		const fov = num(params, "fov", 55, 30, 90);
		const noise = seededNoise(`handheld:${num(params, "seed", 9, 1, 9999)}`);
		const base = new THREE.Vector3();
		const target = new THREE.Vector3();
		const toward = new THREE.Vector3();
		trackWindow(ctx, offset, dur, {
			update: (t) => {
				const a = stage.anchor;
				const s = (t * dur) / 1000;
				const f = s * freq;
				target.set(a.x + look[0], a.y + look[1], a.z + look[2]);
				base.set(a.x + pos[0], a.y + pos[1], a.z + pos[2]);
				toward.copy(target).sub(base);
				const push = Math.min(pushIn, Math.max(0, toward.length() - 0.8)) * easeOutCubic(t);
				base.addScaledVector(toward.normalize(), push);
				base.x += noise.noise(f, 0.1) * shake * 0.22;
				base.y += noise.noise(f, 3.7) * shake * 0.14 + Math.sin(s * Math.PI * 0.5) * breathe;
				base.z += noise.noise(f, 7.3) * shake * 0.22;
				stage.cameraTarget.set(target.x + noise.noise(f * 0.7, 11) * shake * 0.08, target.y + noise.noise(f * 0.7, 13) * shake * 0.06, target.z);
				placeCamera(stage, base.x, base.y, base.z);
				if (stage.camera.fov !== fov) {
					stage.camera.fov = fov;
					stage.camera.updateProjectionMatrix();
				}
				stage.camera.lookAt(stage.cameraTarget);
				stage.camera.rotateZ(dutch + noise.noise(f * 0.5, 19) * shake * 0.05);
			},
		});
		cameraKeyframes(ctx, keyframes, offset);
	},
};

// ---------------------------------------------------------------------------
// cam_frame_character (Camera Director)
// ---------------------------------------------------------------------------

/**
 * Automatic framing of the character with a named shot, whatever its size: the same math as the map cameras'
 * "frame" mode (camera/CameraFraming). Angle and an optional slow orbit/push give the presentation its movement.
 */
export const CamFrameCharacterModule: DeathModule = {
	id: "cam_frame_character",
	name: "Encuadre del personaje",
	category: "camera",
	description: "Encuadra solo al personaje (cuerpo entero, medio cuerpo o primer plano) sin escribir coordenadas, con órbita y acercamiento suaves.",
	defaultParams: { shot: "full", angle: 30, height: 0.15, orbit: 20, pushIn: 0.12, fov: 40 },
	paramSchema: [
		{ name: "shot", label: "Plano", type: "select", options: [...CAMERA_SHOTS], default: "full", group: "Encuadre" },
		{ name: "angle", label: "Ángulo alrededor (°, 0 = de frente)", type: "number", min: -180, max: 180, step: 5, default: 30, group: "Encuadre" },
		{ name: "height", label: "Altura de la mirada", type: "number", min: -0.6, max: 0.6, step: 0.05, default: 0.15, group: "Encuadre" },
		{ name: "fov", label: "Campo de visión (°)", type: "number", min: 20, max: 80, step: 1, default: 40, group: "Encuadre" },
		{ name: "orbit", label: "Órbita durante la toma (°)", type: "number", min: -180, max: 180, step: 5, default: 20, group: "Movimiento" },
		{ name: "pushIn", label: "Acercamiento (fracción)", type: "number", min: 0, max: 0.5, step: 0.01, default: 0.12, group: "Movimiento" },
	],
	apply(ctx, params, keyframes, offset, duration) {
		const stage = ctx.scene;
		const dur = resolveDuration(params, duration, 3000);
		const shot = choice<CameraShot>(params.shot, CAMERA_SHOTS, "full");
		const angle = num(params, "angle", 30, -180, 180) * DEG;
		const height = num(params, "height", 0.15, -0.6, 0.6);
		const orbit = num(params, "orbit", 20, -180, 180) * DEG;
		const pushIn = num(params, "pushIn", 0.12, 0, 0.5);
		const fov = num(params, "fov", 40, 20, 80);
		// The character's size is measured once at the start of the shot (poses must not make the camera breathe).
		let size: THREE.Box3 | null = null;
		// "Around" is measured from the character's own front (0° = facing the camera), wherever it faces in the world.
		let facing = 0;
		const direction = new THREE.Vector3();
		trackWindow(ctx, offset, dur, {
			begin: () => {
				const root = stage.victimRig.root;
				const front = root.getWorldDirection(new THREE.Vector3());
				if (stage.victimRig.faceAxis === "-z") front.negate();
				facing = front.x * front.x + front.z * front.z > 1e-6 ? Math.atan2(front.x, front.z) : 0;
				const at = root.getWorldPosition(new THREE.Vector3());
				size = new THREE.Box3().setFromObject(root);
				const dims = size.getSize(new THREE.Vector3());
				if (size.isEmpty() || dims.y > 12) size = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.3), new THREE.Vector3(0.4, 1.9, 0.3));
				else size.translate(at.negate());
			},
			update: (t) => {
				if (!size) return;
				const a = stage.anchor;
				const yaw = facing + angle + orbit * t;
				direction.set(-Math.sin(yaw), 0, -Math.cos(yaw));
				if (stage.camera.fov !== fov) { stage.camera.fov = fov; stage.camera.updateProjectionMatrix(); }
				const framing = frameSubjects([size.clone().translate(a)], { shot, fov, aspect: stage.camera.aspect || 16 / 9, direction, minDistance: 0.8 });
				if (!framing) return;
				const distance = framing.distance * (1 - pushIn * easeOutCubic(t));
				stage.cameraTarget.copy(framing.target);
				placeCamera(stage, framing.target.x - direction.x * distance, framing.target.y + height * distance * 0.5, framing.target.z - direction.z * distance);
				stage.camera.lookAt(stage.cameraTarget);
			},
		});
		cameraKeyframes(ctx, keyframes, offset);
	},
};

// ---------------------------------------------------------------------------
// fx_character_light
// ---------------------------------------------------------------------------

export const FxCharacterLightModule: DeathModule = {
	id: "fx_character_light",
	name: "Luz de presentación",
	category: "effect",
	description: "Ilumina al personaje como en un plató (luz principal, de relleno y de contorno) y sigue a la cámara, para que nunca quede oscuro.",
	defaultParams: { look: "studio", intensity: 1, side: 40 },
	paramSchema: [
		{ name: "look", label: "Estilo", type: "select", options: LIGHT_LOOK_IDS, default: "studio", group: "Luz" },
		{ name: "intensity", label: "Intensidad", type: "number", min: 0, max: 3, step: 0.05, default: 1, group: "Luz" },
		{ name: "side", label: "Lado de la luz principal (°)", type: "number", min: -90, max: 90, step: 5, default: 40, group: "Luz" },
	],
	apply(ctx, params, _keyframes, offset, duration) {
		const stage = ctx.scene;
		const dur = resolveDuration(params, duration, 3000);
		const look = LIGHT_LOOKS[choice<LightLook>(params.look, LIGHT_LOOK_IDS, "studio")];
		const intensity = num(params, "intensity", 1, 0, 3);
		const side = num(params, "side", 40, -90, 90) * DEG;
		const rig = new THREE.Group();
		rig.name = "fx_character_light";
		const key = new THREE.DirectionalLight(look.key, 0);
		const fill = new THREE.DirectionalLight(look.fill, 0);
		const rim = new THREE.DirectionalLight(look.rim, 0);
		const ambient = new THREE.AmbientLight(look.fill, 0);
		const target = new THREE.Object3D();
		for (const light of [key, fill, rim]) light.target = target;
		rig.add(key, fill, rim, ambient, target);
		let remove: (() => void) | null = null;
		const toCamera = new THREE.Vector3();
		const aim = (light: THREE.DirectionalLight, yaw: number, up: number, distance: number) => {
			const dir = toCamera.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
			light.position.copy(target.position).addScaledVector(dir, distance).add(new THREE.Vector3(0, up, 0));
		};
		trackWindow(ctx, offset, dur, {
			begin: () => {
				remove = spawnOwned(ctx, rig);
			},
			update: (t) => {
				target.position.copy(stage.anchor).add(new THREE.Vector3(0, 1, 0));
				toCamera.copy(stage.camera.position).sub(target.position).setY(0);
				if (toCamera.lengthSq() < 1e-6) toCamera.set(0, 0, 1);
				toCamera.normalize();
				// Quick fade in and out, so cuts in and out of the presentation do not pop.
				const fade = Math.min(1, t * 8, (1 - t) * 8);
				key.intensity = look.k * intensity * fade;
				fill.intensity = look.f * intensity * fade;
				rim.intensity = look.r * intensity * fade;
				ambient.intensity = look.ambient * intensity * fade;
				aim(key, side, 2.5, 4);
				aim(fill, -side - 0.5, 0.8, 4);
				aim(rim, Math.PI + side * 0.5, 2.2, 4);
			},
			complete: () => {
				remove?.();
				remove = null;
			},
		});
		// Seeking or stopping the experience before the window ends must not leave the lights in the scene.
		return () => {
			remove?.();
			remove = null;
		};
	},
};

// ---------------------------------------------------------------------------
// cam_flyby
// ---------------------------------------------------------------------------

export const CamFlybyModule: DeathModule = {
	id: "cam_flyby",
	name: "Pasada rápida",
	category: "camera",
	description: "La cámara pasa a toda velocidad junto al choque y frena en seco en un plano heroico (carreras).",
	defaultParams: {
		yaw: 0,
		startDistance: 24,
		endPosition: [2.6, 1.4, 3.2],
		height: 0.9,
		lateral: 1.6,
		fovStart: 95,
		fovEnd: 50,
		brakeAt: 0.55,
		rollKick: 10,
	},
	paramSchema: [
		{ name: "yaw", label: "Dirección de la pasada (°)", type: "number", min: -180, max: 180, step: 5, default: 0, group: "Recorrido" },
		{ name: "startDistance", label: "Distancia de salida (m)", type: "number", min: 4, max: 60, step: 1, default: 24, group: "Recorrido" },
		{ name: "height", label: "Altura de la pasada (m)", type: "number", min: 0.3, max: 6, step: 0.1, default: 0.9, group: "Recorrido" },
		{ name: "lateral", label: "Separación lateral (m)", type: "number", min: -6, max: 6, step: 0.1, default: 1.6, group: "Recorrido" },
		{ name: "endPosition", label: "Plano final (respecto al cuerpo)", type: "vec3", default: [2.6, 1.4, 3.2], group: "Recorrido" },
		{ name: "brakeAt", label: "Frenazo (fracción de la pista)", type: "number", min: 0.2, max: 0.9, step: 0.05, default: 0.55, group: "Ritmo" },
		{ name: "fovStart", label: "Campo de visión inicial (°)", type: "number", min: 40, max: 110, step: 1, default: 95, group: "Ritmo" },
		{ name: "fovEnd", label: "Campo de visión final (°)", type: "number", min: 30, max: 90, step: 1, default: 50, group: "Ritmo" },
		{ name: "rollKick", label: "Alabeo en la pasada (°)", type: "number", min: 0, max: 25, step: 1, default: 10, group: "Ritmo" },
	],
	apply(ctx, params, keyframes, offset, duration) {
		const stage = ctx.scene;
		const dur = resolveDuration(params, duration, 2600);
		const yaw = num(params, "yaw", 0, -180, 180) * DEG;
		const startDist = num(params, "startDistance", 24, 4, 60);
		const height = num(params, "height", 0.9, 0.3, 6);
		const lateral = num(params, "lateral", 1.6, -6, 6);
		const end = vec3Param(params.endPosition, [2.6, 1.4, 3.2]);
		const brakeAt = num(params, "brakeAt", 0.55, 0.2, 0.9);
		const fovStart = num(params, "fovStart", 95, 40, 110);
		const fovEnd = num(params, "fovEnd", 50, 30, 90);
		const roll = num(params, "rollKick", 10, 0, 25) * DEG;
		const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
		const side = new THREE.Vector3(dir.z, 0, -dir.x);
		const from = new THREE.Vector3();
		const pass = new THREE.Vector3();
		const finalPos = new THREE.Vector3();
		const cam = new THREE.Vector3();
		trackWindow(ctx, offset, dur, {
			update: (t) => {
				const a = stage.anchor;
				from.copy(a).addScaledVector(dir, -startDist).addScaledVector(side, lateral).setY(a.y + height);
				pass.copy(a).addScaledVector(dir, 3.5).addScaledVector(side, lateral).setY(a.y + height);
				finalPos.set(a.x + end[0], a.y + end[1], a.z + end[2]);
				let fov: number;
				let rz: number;
				if (t < brakeAt) {
					const u = t / brakeAt;
					cam.lerpVectors(from, pass, u * u * (1.2 - 0.2 * u)); // keeps accelerating to the pass
					fov = fovStart;
					rz = Math.sin(u * Math.PI) * roll;
				} else {
					const u = easeOutExpo((t - brakeAt) / (1 - brakeAt));
					cam.lerpVectors(pass, finalPos, u);
					fov = fovStart + (fovEnd - fovStart) * u;
					rz = (1 - u) * roll * 0.3;
				}
				stage.cameraTarget.set(a.x, a.y + 0.6, a.z);
				placeCamera(stage, cam.x, cam.y, cam.z);
				stage.camera.fov = fov;
				stage.camera.updateProjectionMatrix();
				stage.camera.lookAt(stage.cameraTarget);
				stage.camera.rotateZ(rz);
			},
		});
		cameraKeyframes(ctx, keyframes, offset);
	},
};

// ---------------------------------------------------------------------------
// tr_light_wipe
// ---------------------------------------------------------------------------

export const TrLightWipeModule: DeathModule = {
	id: "tr_light_wipe",
	name: "Barrido de luz",
	category: "transition",
	description: "Transición: haces de luz VIPER cruzan la pantalla en diagonal con un destello, ideal entre fases.",
	defaultParams: {
		color: "#08d9ff",
		accent: "#8b5cf6",
		angle: -18,
		bands: 3,
		direction: "left_to_right",
		flash: 0.35,
		width: 60,
	},
	paramSchema: [
		{ name: "color", label: "Color", type: "color", default: "#08d9ff", group: "Color" },
		{ name: "accent", label: "Segundo color", type: "color", default: "#8b5cf6", group: "Color" },
		{ name: "flash", label: "Destello", type: "number", min: 0, max: 1, step: 0.05, default: 0.35, group: "Color" },
		{ name: "angle", label: "Ángulo (°)", type: "number", min: -60, max: 60, step: 1, default: -18, group: "Forma" },
		{ name: "bands", label: "Haces", type: "number", min: 1, max: 5, step: 1, default: 3, group: "Forma" },
		{ name: "width", label: "Anchura (% de pantalla)", type: "number", min: 10, max: 120, step: 5, default: 60, group: "Forma" },
		{ name: "direction", label: "Dirección", type: "select", options: ["left_to_right", "right_to_left", "top_to_bottom"], default: "left_to_right", group: "Forma" },
	],
	apply(ctx, params, keyframes, offset, duration) {
		const dur = resolveDuration(params, duration, 700);
		const color = sanitizeColor(params.color, "#08d9ff");
		const accent = sanitizeColor(params.accent, "#8b5cf6");
		const angle = num(params, "angle", -18, -60, 60);
		const bands = Math.round(num(params, "bands", 3, 1, 5));
		const width = num(params, "width", 60, 10, 120);
		const flash = num(params, "flash", 0.35, 0, 1);
		const direction = choice(params.direction, ["left_to_right", "right_to_left", "top_to_bottom"] as const, "left_to_right");
		const vertical = direction === "top_to_bottom";
		const sign = direction === "right_to_left" ? -1 : 1;

		const flashEl = el("div", "position:absolute; inset:0; background:#fff; opacity:0;");
		const bandEls: HTMLElement[] = [];
		for (let i = 0; i < bands; i++) {
			const c = i % 2 === 0 ? color : accent;
			const w = width * (i === 0 ? 1 : 0.35 + 0.15 * i);
			const gradient = vertical
				? `linear-gradient(180deg, transparent, ${c}00 10%, ${c}cc 42%, #ffffffee 50%, ${c}cc 58%, transparent)`
				: `linear-gradient(90deg, transparent, ${c}cc 42%, #ffffffee 50%, ${c}cc 58%, transparent)`;
			const size = vertical ? `left:-50vw; width:200vw; height:${w}vh; top:0;` : `top:-50vh; height:200vh; width:${w}vw; left:0;`;
			const band = el("div", `position:absolute; ${size} background:${gradient}; mix-blend-mode:screen; opacity:0.95; transform-origin:center;`);
			band.style.rotate = `${angle}deg`;
			bandEls.push(band);
		}
		const root = el("div", "position:absolute; inset:0; overflow:hidden; pointer-events:none; z-index:40; visibility:hidden;", undefined, [...bandEls, flashEl]);
		root.className = "studio-hud-element";
		ctx.container.appendChild(root);

		const travel = vertical ? ["-140vh", "140vh"] : sign > 0 ? ["-160vw", "160vw"] : ["160vw", "-160vw"];
		const prop = vertical ? "translateY" : "translateX";
		const each = dur * 0.7;
		bandEls.forEach((band, i) => {
			ctx.timeline.add(band, { [prop]: travel, duration: each, ease: "inOutQuart" }, offset + (i * (dur - each)) / Math.max(1, bands - 1 || 1));
		});
		if (flash > 0) ctx.timeline.add(flashEl, { opacity: [0, flash, 0], duration: dur * 0.5, ease: "outQuad" }, offset + dur * 0.3);
		trackWindow(ctx, offset, dur, {
			begin: () => {
				root.style.visibility = "visible";
			},
			complete: () => {
				root.style.visibility = "hidden";
			},
		});
		applyTrackKeyframes(ctx, { hud: root }, keyframes, offset);
		return () => root.remove();
	},
};

export const MODULES_3D: readonly DeathModule[] = [
	FxLandscape3DModule,
	FxPropScatterModule,
	FxParticles3DModule,
	Hud3DEmblemModule,
	CamHandheldModule,
	CamFlybyModule,
	CamFrameCharacterModule,
	FxCharacterLightModule,
	TrLightWipeModule,
];
