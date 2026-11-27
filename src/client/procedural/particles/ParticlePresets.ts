/**
 * 3D particle presets built in code with three.quarks (no VFX JSON files):
 * confetti, sparks, embers, ash, ground fog, speed lines and coins.
 *
 * Each effect owns its renderer, so a death experience (or anything else)
 * can drop one in, tick it from its own frame loop — at real time, even
 * while the world is frozen in slow motion — and free it completely.
 *
 *   const fx = createParticleEffect({ kind: "confetti", color: "#08d9ff" });
 *   scene.add(fx.object);            // renderer + emitter (keep at identity)
 *   fx.emitter.position.copy(point); // move/aim the emitter, not `object`
 *   each frame: fx.update(dt);  later: fx.stop(); fx.dispose();
 *
 * Sprite textures are tiny DataTextures generated once and shared, so
 * nothing here touches the DOM (it also runs in Node tests).
 */

import * as THREE from "three";
import {
	ApplyForce,
	BatchedRenderer,
	Bezier,
	ColorOverLife,
	ConeEmitter,
	ConstantValue,
	Gradient,
	IntervalValue,
	Noise,
	ParticleSystem,
	PiecewiseBezier,
	RandomColor,
	RenderMode,
	RotationOverLife,
	SizeOverLife,
	SpeedOverLife,
	SphereEmitter,
	Vector3 as QVector3,
	Vector4,
	type Behavior,
	type EmitterShape,
} from "three.quarks";
import { parseColor } from "../color";

export type ParticlePresetKind = "confetti" | "sparks" | "embers" | "ash" | "fog_wisps" | "speed_lines" | "coins";

export const PARTICLE_PRESETS: readonly { id: ParticlePresetKind; name: string }[] = [
	{ id: "confetti", name: "Confeti" },
	{ id: "sparks", name: "Chispas" },
	{ id: "embers", name: "Brasas" },
	{ id: "ash", name: "Ceniza" },
	{ id: "fog_wisps", name: "Niebla" },
	{ id: "speed_lines", name: "Líneas de velocidad" },
	{ id: "coins", name: "Monedas" },
];

export interface ParticleOptions {
	kind?: ParticlePresetKind | string;
	/** "burst" fires once; "loop" emits until stopped. Default depends on the kind. */
	mode?: "burst" | "loop" | string;
	/** Particles per burst, or per second when looping (1..600). */
	count?: number;
	color?: string | number;
	accent?: string | number;
	/** Emitter size in metres (0.1..30). */
	radius?: number;
	/** Speed multiplier (0.1..4). */
	speed?: number;
	/** Multiplier of the preset's gravity (-2..2; negative floats up). */
	gravity?: number;
	/** Size multiplier (0.2..4). */
	size?: number;
	/** Kept for API symmetry with the other generators (quarks randomises internally). */
	seed?: number | string;
}

export interface NormalizedParticleOptions {
	kind: ParticlePresetKind;
	mode: "burst" | "loop";
	count: number;
	color: THREE.Color;
	accent: THREE.Color;
	radius: number;
	speed: number;
	gravity: number;
	size: number;
}

export interface ParticleEffect {
	/** Add to the scene and leave at identity: it holds the renderer and the emitter. */
	readonly object: THREE.Object3D;
	/** Position/rotate this to place and aim the effect. */
	readonly emitter: THREE.Object3D;
	/** Advance by real seconds. */
	update(dtSeconds: number): void;
	/** Stop emitting; live particles finish their life. */
	stop(): void;
	/** True once it stopped (or its burst ended) and no particle is alive. */
	readonly finished: boolean;
	readonly maxParticles: number;
	dispose(): void;
}

interface Preset {
	mode: "burst" | "loop";
	color: number;
	accent: number;
	/** Upper bound for `count` (fog is made of a few big sprites). */
	maxCount: number;
	countScale: number;
}

const PRESETS: Record<ParticlePresetKind, Preset> = {
	confetti: { mode: "burst", color: 0x08d9ff, accent: 0xec4899, maxCount: 600, countScale: 1 },
	sparks: { mode: "burst", color: 0xfff1b8, accent: 0xff7a1a, maxCount: 400, countScale: 1 },
	embers: { mode: "loop", color: 0xffa040, accent: 0xff2d2d, maxCount: 200, countScale: 0.4 },
	ash: { mode: "loop", color: 0xdfe3ea, accent: 0x9aa1ad, maxCount: 200, countScale: 0.4 },
	fog_wisps: { mode: "loop", color: 0xdfe8f2, accent: 0x93a3b8, maxCount: 40, countScale: 0.08 },
	speed_lines: { mode: "loop", color: 0xffffff, accent: 0x08d9ff, maxCount: 300, countScale: 0.8 },
	coins: { mode: "burst", color: 0xffcc33, accent: 0xffe9a0, maxCount: 120, countScale: 0.5 },
};

function num(value: unknown, min: number, max: number, fallback: number): number {
	const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/** Clamps editable options (they come from map / experience data). */
export function normalizeParticleOptions(options: ParticleOptions = {}): NormalizedParticleOptions {
	const raw = (options && typeof options === "object" ? options : {}) as ParticleOptions;
	const kind = PARTICLE_PRESETS.some((p) => p.id === raw.kind) ? (raw.kind as ParticlePresetKind) : "confetti";
	const preset = PRESETS[kind];
	const requested = num(raw.count, 1, 600, 160);
	return {
		kind,
		mode: raw.mode === "burst" || raw.mode === "loop" ? raw.mode : preset.mode,
		count: Math.max(1, Math.min(preset.maxCount, Math.round(requested * preset.countScale))),
		color: parseColor(raw.color, preset.color),
		accent: parseColor(raw.accent, preset.accent),
		radius: num(raw.radius, 0.1, 30, 2),
		speed: num(raw.speed, 0.1, 4, 1),
		gravity: num(raw.gravity, -2, 2, 1),
		size: num(raw.size, 0.2, 4, 1),
	};
}

// ---------------------------------------------------------------------------
// Shared sprite textures (generated once, never disposed: every effect uses them)
// ---------------------------------------------------------------------------

type SpriteKind = "soft" | "square" | "streak";
const sprites = new Map<SpriteKind, THREE.DataTexture>();

function sprite(kind: SpriteKind): THREE.DataTexture {
	const cached = sprites.get(kind);
	if (cached) return cached;
	const size = 32;
	const data = new Uint8Array(size * size * 4);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const u = (x + 0.5) / size - 0.5;
			const v = (y + 0.5) / size - 0.5;
			let a: number;
			if (kind === "soft") a = Math.max(0, 1 - Math.sqrt(u * u + v * v) * 2) ** 1.6;
			else if (kind === "square") a = Math.abs(u) < 0.42 && Math.abs(v) < 0.42 ? 1 : 0;
			else a = Math.max(0, 1 - Math.abs(v) * 3.2) ** 1.5 * Math.max(0, 1 - Math.abs(u) * 2) ** 0.4; // horizontal streak
			const i = (y * size + x) * 4;
			data[i] = data[i + 1] = data[i + 2] = 255;
			data[i + 3] = Math.round(a * 255);
		}
	}
	const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
	tex.magFilter = THREE.LinearFilter;
	tex.minFilter = THREE.LinearFilter;
	tex.needsUpdate = true;
	sprites.set(kind, tex);
	return tex;
}

// ---------------------------------------------------------------------------
// Helpers over quarks' value types
// ---------------------------------------------------------------------------

const v4 = (c: THREE.Color, a = 1) => new Vector4(c.r, c.g, c.b, a);
const qv3 = (c: THREE.Color) => new QVector3(c.r, c.g, c.b);
/** 1 → 0 over life (with a short hold). */
const fadeOut = () => new PiecewiseBezier([[new Bezier(1, 1, 0.6, 0), 0]]);
/** Colour gradient a → b with alpha fade-in/out. */
function gradient(a: THREE.Color, b: THREE.Color, alphaIn = 0.08, peak = 1): ColorOverLife {
	return new ColorOverLife(
		new Gradient(
			[
				[qv3(a), 0],
				[qv3(b), 1],
			],
			[
				[0, 0],
				[peak, alphaIn],
				[peak, 0.7],
				[0, 1],
			],
		),
	);
}

interface Recipe {
	shape: EmitterShape;
	/** Emitter-holder rotation so the shape's +Z points where the preset needs. */
	aim: THREE.Euler;
	life: [number, number];
	speed: [number, number];
	size: [number, number];
	startColor: RandomColor;
	behaviors: Behavior[];
	renderMode: RenderMode;
	texture: SpriteKind | null;
	blending: THREE.Blending;
	worldSpace: boolean;
	/** Stretched billboards: length from speed (× speedFactor) plus a fixed lengthFactor. */
	stretch?: { speedFactor: number; lengthFactor: number };
	geometry?: THREE.BufferGeometry;
	meshMaterial?: boolean;
	opacity?: number;
}

const UP = new THREE.Euler(-Math.PI / 2, 0, 0);
const FLAT = new THREE.Euler(-Math.PI / 2, 0, 0);

function recipeFor(o: NormalizedParticleOptions): Recipe {
	const g = o.gravity;
	const s = o.speed;
	const z = o.size;
	switch (o.kind) {
		case "confetti":
			return {
				shape: new ConeEmitter({ radius: Math.min(o.radius, 3) * 0.3, angle: 0.55, thickness: 1 }),
				aim: UP,
				life: [2.6, 4.2],
				speed: [6 * s, 11 * s],
				size: [0.14 * z, 0.26 * z],
				startColor: new RandomColor(v4(o.color), v4(o.accent)),
				behaviors: [
					new ApplyForce(new QVector3(0, -1, 0), new ConstantValue(3.2 * g)),
					new SpeedOverLife(new PiecewiseBezier([[new Bezier(1, 0.35, 0.2, 0.15), 0]])),
					new RotationOverLife(new IntervalValue(-9, 9)),
					new ColorOverLife(new Gradient([[new QVector3(1, 1, 1), 0], [new QVector3(1, 1, 1), 1]], [[1, 0], [1, 0.8], [0, 1]])),
				],
				renderMode: RenderMode.BillBoard,
				texture: "square",
				blending: THREE.NormalBlending,
				worldSpace: true,
			};
		case "sparks":
			return {
				shape: new SphereEmitter({ radius: Math.min(o.radius, 2) * 0.15, thickness: 1 }),
				aim: new THREE.Euler(),
				life: [0.35, 0.9],
				speed: [5 * s, 12 * s],
				size: [0.1 * z, 0.2 * z],
				startColor: new RandomColor(v4(o.color), v4(o.accent)),
				behaviors: [
					new ApplyForce(new QVector3(0, -1, 0), new ConstantValue(11 * g)),
					gradient(o.color, o.accent, 0.02),
					new SizeOverLife(fadeOut()),
				],
				renderMode: RenderMode.StretchedBillBoard,
				stretch: { speedFactor: 0.35, lengthFactor: 1 },
				texture: "soft",
				blending: THREE.AdditiveBlending,
				worldSpace: true,
			};
		case "embers":
			return {
				shape: new SphereEmitter({ radius: o.radius, thickness: 1 }),
				aim: new THREE.Euler(),
				life: [2.4, 4.6],
				speed: [0.15 * s, 0.5 * s],
				size: [0.09 * z, 0.2 * z],
				startColor: new RandomColor(v4(o.color), v4(o.accent)),
				behaviors: [
					new ApplyForce(new QVector3(0, 1, 0), new ConstantValue(0.9 * g)),
					new Noise(new ConstantValue(0.6), new ConstantValue(0.8)),
					gradient(o.color, o.accent, 0.15),
				],
				renderMode: RenderMode.BillBoard,
				texture: "soft",
				blending: THREE.AdditiveBlending,
				worldSpace: true,
			};
		case "ash":
			return {
				shape: new SphereEmitter({ radius: o.radius, thickness: 1 }),
				aim: new THREE.Euler(),
				life: [4, 7],
				speed: [0.05 * s, 0.25 * s],
				size: [0.08 * z, 0.17 * z],
				startColor: new RandomColor(v4(o.color, 0.9), v4(o.accent, 0.9)),
				behaviors: [
					new ApplyForce(new QVector3(0, -1, 0), new ConstantValue(0.45 * g)),
					new Noise(new ConstantValue(0.4), new ConstantValue(0.5)),
					new RotationOverLife(new IntervalValue(-2, 2)),
					gradient(o.color, o.accent, 0.2, 0.85),
				],
				renderMode: RenderMode.BillBoard,
				texture: "square",
				blending: THREE.NormalBlending,
				worldSpace: true,
			};
		case "fog_wisps":
			return {
				shape: new ConeEmitter({ radius: o.radius, angle: Math.PI / 2.2, thickness: 1 }),
				aim: FLAT,
				life: [5, 8],
				speed: [0.15 * s, 0.4 * s],
				size: [2.2 * z, 4.8 * z],
				startColor: new RandomColor(v4(o.color, 1), v4(o.accent, 1)),
				behaviors: [
					new RotationOverLife(new IntervalValue(-0.25, 0.25)),
					new SizeOverLife(new PiecewiseBezier([[new Bezier(0.7, 0.9, 1, 1.15), 0]])),
					gradient(o.color, o.accent, 0.3, 0.42),
				],
				renderMode: RenderMode.BillBoard,
				texture: "soft",
				blending: THREE.NormalBlending,
				worldSpace: true,
			};
		case "speed_lines":
			return {
				// A ring of streaks flying along the emitter's +Z (aim it at the viewer).
				shape: new ConeEmitter({ radius: Math.max(3, o.radius), angle: 0.02, thickness: 0.5 }),
				aim: new THREE.Euler(),
				life: [0.7, 1.1],
				speed: [26 * s, 42 * s],
				size: [0.12 * z, 0.22 * z],
				startColor: new RandomColor(v4(o.color, 0.9), v4(o.accent, 0.9)),
				behaviors: [gradient(o.color, o.accent, 0.15, 0.9)],
				renderMode: RenderMode.StretchedBillBoard,
				stretch: { speedFactor: 0.5, lengthFactor: 2 },
				texture: "streak",
				blending: THREE.AdditiveBlending,
				worldSpace: false,
			};
		case "coins":
		default: {
			const geometry = new THREE.CylinderGeometry(0.16 * z, 0.16 * z, 0.035 * z, 14);
			geometry.rotateX(Math.PI / 2); // face the camera by default
			return {
				shape: new ConeEmitter({ radius: Math.min(o.radius, 2) * 0.2, angle: 0.45, thickness: 1 }),
				aim: UP,
				life: [1.8, 2.8],
				speed: [6.5 * s, 10.5 * s],
				size: [0.9, 1.1],
				startColor: new RandomColor(v4(o.color), v4(o.accent)),
				behaviors: [
					new ApplyForce(new QVector3(0, -1, 0), new ConstantValue(9.8 * g)),
					new RotationOverLife(new IntervalValue(-14, 14)),
					new SizeOverLife(new PiecewiseBezier([[new Bezier(1, 1, 1, 0), 0]])),
				],
				renderMode: RenderMode.Mesh,
				texture: null,
				geometry,
				meshMaterial: true,
				blending: THREE.NormalBlending,
				worldSpace: true,
			};
		}
	}
}

/** Builds a ready-to-tick particle effect (see the file header). */
export function createParticleEffect(options: ParticleOptions = {}): ParticleEffect {
	const o = normalizeParticleOptions(options);
	const r = recipeFor(o);
	const material = r.meshMaterial
		? new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.85, roughness: 0.3, emissive: o.accent, emissiveIntensity: 0.25 })
		: new THREE.MeshBasicMaterial({
				color: 0xffffff,
				map: r.texture ? sprite(r.texture) : null,
				transparent: true,
				depthWrite: false,
				blending: r.blending,
				side: THREE.DoubleSide,
			});
	const burst = o.mode === "burst";
	const system = new ParticleSystem({
		looping: !burst,
		duration: burst ? 0.2 : 1,
		autoDestroy: false,
		shape: r.shape,
		startLife: new IntervalValue(r.life[0], r.life[1]),
		startSpeed: new IntervalValue(r.speed[0], r.speed[1]),
		startSize: new IntervalValue(r.size[0], r.size[1]),
		startRotation: new IntervalValue(0, Math.PI * 2),
		startColor: r.startColor,
		emissionOverTime: new ConstantValue(burst ? 0 : o.count),
		emissionBursts: burst ? [{ time: 0, count: new ConstantValue(o.count), cycle: 1, interval: 0.01, probability: 1 }] : [],
		behaviors: r.behaviors,
		renderMode: r.renderMode,
		rendererEmitterSettings: r.stretch,
		instancingGeometry: r.geometry,
		material,
		worldSpace: r.worldSpace,
	});

	const renderer = new BatchedRenderer();
	renderer.name = `particles-${o.kind}-renderer`;
	renderer.addSystem(system);
	const holder = new THREE.Group();
	holder.name = `particles-${o.kind}-emitter`;
	const aim = new THREE.Group();
	aim.rotation.copy(r.aim);
	aim.add(system.emitter);
	holder.add(aim);
	const object = new THREE.Group();
	object.name = `particles-${o.kind}`;
	object.add(renderer, holder);

	const lifeMax = r.life[1];
	let elapsed = 0;
	let stoppedAt = -1;
	let disposed = false;
	const maxParticles = burst ? o.count : Math.min(600, Math.ceil(o.count * lifeMax));

	const effect: ParticleEffect = {
		object,
		emitter: holder,
		maxParticles,
		get finished() {
			if (disposed) return true;
			const endedAt = burst ? 0.2 : stoppedAt;
			return endedAt >= 0 && elapsed > endedAt + lifeMax + 0.1 && system.particleNum === 0;
		},
		update(dtSeconds: number) {
			if (disposed) return;
			const dt = Math.max(0, Math.min(0.1, Number(dtSeconds) || 0));
			elapsed += dt;
			renderer.update(dt);
		},
		stop() {
			if (disposed || stoppedAt >= 0) return;
			stoppedAt = elapsed;
			system.endEmit();
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			object.removeFromParent();
			renderer.deleteSystem(system);
			system.dispose();
			for (const batch of renderer.batches) batch.dispose();
			r.geometry?.dispose();
			material.dispose();
		},
	};
	return effect;
}
