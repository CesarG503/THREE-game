/**
 * Procedural 3D landscapes: a ring of scenery (mountains, a neon skyline,
 * floating islands…) built entirely by code from a kind + a seed.
 *
 * The same builder serves two places: a death experience raises one around
 * the death point, and a map can show one as its backdrop. The result is a
 * self-contained group centred on the origin, ground at y = 0, that leaves a
 * clear circle (`innerRadius`) in the middle for the play area.
 *
 * Every feature is merged into at most two meshes (body + glowing accents)
 * per sector, and the sectors are returned as `parts` so callers can make the
 * scenery rise in sequence. Materials ignore fog: the scenery sits far away
 * and map fog must not erase it.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createRng, seededNoise, type Rng } from "../SeededRandom";
import { parseColor } from "../color";

export type LandscapeKind = "mountains" | "neon_city" | "floating_islands" | "canyon" | "dead_forest" | "arena_ring";

export const LANDSCAPE_KINDS: readonly { id: LandscapeKind; name: string; mood: string }[] = [
	{ id: "mountains", name: "Montañas", mood: "picos nevados, épico" },
	{ id: "neon_city", name: "Ciudad neón", mood: "rascacielos con luces" },
	{ id: "floating_islands", name: "Islas flotantes", mood: "fantasía, altura" },
	{ id: "canyon", name: "Cañón", mood: "desierto, mesetas" },
	{ id: "dead_forest", name: "Bosque muerto", mood: "terror, niebla" },
	{ id: "arena_ring", name: "Anillo de arena", mood: "estadio, focos" },
];

export interface LandscapeOptions {
	kind?: LandscapeKind | string;
	seed?: number | string;
	/** Outer radius of the ring (20..900). */
	radius?: number;
	/** Clear centre radius (4..radius × 0.9). */
	innerRadius?: number;
	/** Overall height scale (0.2..4). */
	height?: number;
	/** Number of features (0.1..2). */
	density?: number;
	color?: string | number;
	accent?: string | number;
	/** Emissive strength of the accents (0..2). */
	glow?: number;
	detail?: "low" | "medium" | "high" | string;
}

export interface NormalizedLandscapeOptions {
	kind: LandscapeKind;
	seed: number | string;
	radius: number;
	innerRadius: number;
	height: number;
	density: number;
	color: string | number;
	accent: string | number;
	glow: number;
	detail: "low" | "medium" | "high";
}

export interface LandscapeResult {
	group: THREE.Group;
	triangles: number;
	drawCalls: number;
	/** Sectors in rising order; scale/raise each from 0 → 1 for an entrance. */
	parts: THREE.Object3D[];
	dispose(): void;
}

const DEFAULT_COLORS: Record<LandscapeKind, [number, number]> = {
	mountains: [0x535c6c, 0xeef6ff],
	neon_city: [0x121a2c, 0x08d9ff],
	floating_islands: [0x6b5a4a, 0x00d38a],
	canyon: [0xa4583a, 0xe8b070],
	dead_forest: [0x4a4540, 0x7dff9a],
	arena_ring: [0x252f44, 0xec4899],
};

const SECTORS = 4;
const DETAIL = { low: 0, medium: 1, high: 2 } as const;

function num(value: unknown, min: number, max: number, fallback: number): number {
	const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/** Clamps and fills in options; tolerant of any input (it comes from editable data). */
export function normalizeLandscapeOptions(raw: unknown): NormalizedLandscapeOptions {
	const o = (raw && typeof raw === "object" ? raw : {}) as LandscapeOptions;
	const kind = LANDSCAPE_KINDS.some((k) => k.id === o.kind) ? (o.kind as LandscapeKind) : "mountains";
	const radius = num(o.radius, 20, 900, 120);
	const seed = typeof o.seed === "number" && Number.isFinite(o.seed) ? o.seed : typeof o.seed === "string" && o.seed ? o.seed.slice(0, 64) : 1;
	const detail = o.detail === "low" || o.detail === "high" ? o.detail : "medium";
	return {
		kind,
		seed,
		radius,
		innerRadius: num(o.innerRadius, 4, radius * 0.9, radius * 0.45),
		height: num(o.height, 0.2, 4, 1),
		density: num(o.density, 0.1, 2, 1),
		color: o.color ?? DEFAULT_COLORS[kind][0],
		accent: o.accent ?? DEFAULT_COLORS[kind][1],
		glow: num(o.glow, 0, 2, 1),
		detail,
	};
}

// ---------------------------------------------------------------------------
// Geometry plumbing: every piece becomes non-indexed position/normal/color so
// all pieces of a sector merge into one mesh per material.
// ---------------------------------------------------------------------------

type Layer = "body" | "accent";

class Builder {
	readonly pieces: Array<Record<Layer, THREE.BufferGeometry[]>> = Array.from({ length: SECTORS }, () => ({ body: [], accent: [] }));
	private readonly m = new THREE.Matrix4();
	private readonly q = new THREE.Quaternion();
	private readonly e = new THREE.Euler();
	private readonly p = new THREE.Vector3();
	private readonly s = new THREE.Vector3();

	sectorOf(angle: number): number {
		const a = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
		return Math.min(SECTORS - 1, Math.floor((a / (Math.PI * 2)) * SECTORS));
	}

	/**
	 * Adds a piece. `paint` gets the local vertex position and returns its
	 * colour (vertex colours give strata, snow caps and variety for free).
	 */
	add(
		sector: number,
		layer: Layer,
		source: THREE.BufferGeometry,
		t: { x: number; y: number; z: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number },
		paint: THREE.Color | ((local: THREE.Vector3, out: THREE.Color) => void),
	): void {
		const geo = source.index ? source.toNonIndexed() : source.clone();
		if (source.index) source.dispose();
		geo.deleteAttribute("uv");
		const pos = geo.getAttribute("position") as THREE.BufferAttribute;
		const colors = new Float32Array(pos.count * 3);
		const local = new THREE.Vector3();
		const c = new THREE.Color();
		for (let i = 0; i < pos.count; i++) {
			if (typeof paint === "function") {
				local.fromBufferAttribute(pos, i);
				paint(local, c);
			} else c.copy(paint);
			colors[i * 3] = c.r;
			colors[i * 3 + 1] = c.g;
			colors[i * 3 + 2] = c.b;
		}
		geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
		this.e.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
		this.q.setFromEuler(this.e);
		this.p.set(t.x, t.y, t.z);
		this.s.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
		this.m.compose(this.p, this.q, this.s);
		geo.applyMatrix4(this.m);
		geo.computeVertexNormals();
		this.pieces[sector]![layer].push(geo);
	}
}

/** Offsets every vertex radially/vertically by noise (keeps the base on the ground). */
function roughen(geo: THREE.BufferGeometry, rng: Rng, amount: number, keepTop = false): THREE.BufferGeometry {
	const g = geo.index ? geo.toNonIndexed() : geo;
	if (g !== geo) geo.dispose();
	// Shared vertices of non-indexed faces must move together: key them by position.
	const pos = g.getAttribute("position") as THREE.BufferAttribute;
	const box = new THREE.Box3().setFromBufferAttribute(pos);
	const offsets = new Map<string, [number, number, number]>();
	const v = new THREE.Vector3();
	for (let i = 0; i < pos.count; i++) {
		v.fromBufferAttribute(pos, i);
		const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
		let off = offsets.get(key);
		if (!off) {
			const atBase = v.y <= box.min.y + 1e-4;
			const atTop = keepTop && v.y >= box.max.y - 1e-4;
			off = atBase || atTop ? [rng.signed() * amount * 0.5, 0, rng.signed() * amount * 0.5] : [rng.signed() * amount, rng.signed() * amount * 0.6, rng.signed() * amount];
			offsets.set(key, off);
		}
		pos.setXYZ(i, v.x + off[0], v.y + off[1], v.z + off[2]);
	}
	return g;
}

// ---------------------------------------------------------------------------
// Kinds
// ---------------------------------------------------------------------------

interface KindContext {
	o: NormalizedLandscapeOptions;
	rng: Rng;
	noise: ReturnType<typeof seededNoise>;
	b: Builder;
	body: THREE.Color;
	accent: THREE.Color;
	detail: 0 | 1 | 2;
	/** Random point on the ring band, with `footprint` kept off the clear centre. */
	ring(footprint: number, near?: number, far?: number): { angle: number; r: number; x: number; z: number; sector: number };
	/** Same, at a given angle. */
	ringAt(angle: number, footprint: number, near?: number, far?: number): { angle: number; r: number; x: number; z: number; sector: number };
}

function shade(base: THREE.Color, k: number, out: THREE.Color): THREE.Color {
	return out.copy(base).multiplyScalar(k);
}

/** Evenly spread angles with a seeded wobble, so rings read as continuous ranges. */
function slots(c: KindContext, count: number): number[] {
	const offset = c.rng() * Math.PI * 2;
	return Array.from({ length: count }, (_, i) => offset + ((i + c.rng.signed() * 0.35) / count) * Math.PI * 2);
}

/** Neon palette around the accent: the accent itself plus viper purple/magenta and a warm white. */
function neonColor(c: KindContext, pick: number): THREE.Color {
	if (pick < 0.55) return c.accent;
	if (pick < 0.72) return new THREE.Color(0x8b5cf6);
	if (pick < 0.86) return new THREE.Color(0xec4899);
	return new THREE.Color(0xfff1d6);
}

function mountains(c: KindContext): void {
	const { o, rng, noise, b, detail } = c;
	const span = o.radius - o.innerRadius;
	const rows = [
		{ near: 0.0, far: 0.35, w: [0.16, 0.22], tall: [0.9, 1.3] },
		{ near: 0.3, far: 0.7, w: [0.22, 0.3], tall: [1.0, 1.5] },
		{ near: 0.62, far: 1, w: [0.3, 0.4], tall: [1.1, 1.8] },
	];
	const radial = 8 + detail * 3;
	const heightSegs = 4 + detail;
	const rock = new THREE.Color();
	const foot = new THREE.Color(0x2c3a33).lerp(c.body, 0.5);
	for (const row of rows) {
		const midR = o.innerRadius + span * (row.near + row.far) / 2;
		const avgW = span * (row.w[0] + row.w[1]) / 2;
		const count = Math.max(5, Math.round(((Math.PI * 2 * midR) / (avgW * 0.8)) * Math.min(1.3, o.density)));
		for (const angle of slots(c, count)) {
			const width = span * rng.range(row.w[0], row.w[1]);
			const p = c.ringAt(angle, width, row.near, row.far);
			const ridge = 0.75 + 0.5 * (noise.noise(Math.cos(angle) * 2, Math.sin(angle) * 2) + 1) / 2;
			const peak = width * rng.range(row.tall[0], row.tall[1]) * ridge * o.height;
			const geo = roughen(new THREE.ConeGeometry(1, 1, radial, heightSegs), rng, 0.09);
			const snowLine = rng.range(0.16, 0.26);
			b.add(p.sector, "body", geo, { x: p.x, y: peak / 2, z: p.z, ry: rng() * Math.PI, sx: width, sy: peak, sz: width * rng.range(0.75, 1.15) }, (v, out) => {
				const h = v.y + 0.5; // 0 at the base, 1 at the peak
				if (h > 1 - snowLine + noise.noise(v.x * 6, v.z * 6) * 0.06) out.copy(c.accent);
				else if (h < 0.18) out.copy(foot).lerp(c.body, h / 0.18);
				else out.copy(shade(c.body, 0.42 + h * 0.5, rock));
			});
		}
	}
}

function neonCity(c: KindContext): void {
	const { o, rng, b, detail } = c;
	const span = o.radius - o.innerRadius;
	const dark = new THREE.Color();
	const rows = [
		{ near: 0.0, far: 0.4, w: [0.05, 0.08], h: [0.12, 0.35] },
		{ near: 0.35, far: 0.75, w: [0.06, 0.1], h: [0.25, 0.6] },
		{ near: 0.7, far: 1, w: [0.07, 0.12], h: [0.4, 0.95] },
	];
	for (const row of rows) {
		const midR = o.innerRadius + span * (row.near + row.far) / 2;
		const avgW = span * (row.w[0] + row.w[1]) / 2;
		const count = Math.max(6, Math.round(((Math.PI * 2 * midR) / (avgW * 1.6)) * Math.min(1.6, o.density) * (0.5 + detail * 0.22)));
		for (const angle of slots(c, count)) {
			const w = span * rng.range(row.w[0], row.w[1]);
			const p = c.ringAt(angle, w * 0.75, row.near, row.far);
			const h = span * rng.range(row.h[0], row.h[1]) * o.height;
			const d = w * rng.range(0.7, 1.2);
			const yaw = -angle + rng.signed() * 0.2;
			const tone = rng.range(0.7, 1.25);
			const neon = neonColor(c, rng());
			b.add(p.sector, "body", new THREE.BoxGeometry(1, 1, 1), { x: p.x, y: h / 2, z: p.z, ry: yaw, sx: w, sy: h, sz: d }, (v, out) => {
				out.copy(shade(c.body, tone * (0.6 + (v.y + 0.5) * 0.5), dark));
			});
			// Lit window rows: thin strips slightly proud of the walls.
			const floors = Math.min(3 + detail * 3, 2 + Math.floor(h / (span * 0.06)));
			for (let k = 0; k < floors; k++) {
				if (!rng.chance(0.62)) continue;
				const y = h * (0.08 + (k / floors) * 0.84);
				b.add(p.sector, "accent", new THREE.BoxGeometry(1, 1, 1), { x: p.x, y, z: p.z, ry: yaw, sx: w * 1.015, sy: Math.max(0.12, h * 0.009), sz: d * 1.015 }, neon);
			}
			// Vertical light strip on one corner of the tall ones.
			if (h > span * 0.3 && rng.chance(0.5)) {
				const cx = p.x + Math.cos(-yaw) * w * 0.5;
				const cz = p.z + Math.sin(-yaw) * w * 0.5;
				b.add(p.sector, "accent", new THREE.BoxGeometry(1, 1, 1), { x: cx, y: h * 0.5, z: cz, ry: yaw, sx: w * 0.04, sy: h * 0.9, sz: w * 0.04 }, neon);
			}
			b.add(p.sector, "accent", new THREE.BoxGeometry(1, 1, 1), { x: p.x, y: h + 0.05, z: p.z, ry: yaw, sx: w * 1.03, sy: Math.max(0.12, h * 0.005), sz: d * 1.03 }, neon);
			// Setback crown, mast and beacon on the tallest.
			if (h > span * 0.45 && rng.chance(0.7)) {
				const h2 = h * rng.range(0.1, 0.2);
				b.add(p.sector, "body", new THREE.BoxGeometry(1, 1, 1), { x: p.x, y: h + h2 / 2, z: p.z, ry: yaw, sx: w * 0.6, sy: h2, sz: d * 0.6 }, shade(c.body, tone, dark));
				const mast = h2 * rng.range(1.2, 2.4);
				b.add(p.sector, "body", new THREE.CylinderGeometry(w * 0.015, w * 0.04, 1, 4), { x: p.x, y: h + h2 + mast / 2, z: p.z, sy: mast }, shade(c.body, 1.3, dark));
				b.add(p.sector, "accent", new THREE.OctahedronGeometry(Math.max(0.3, w * 0.07)), { x: p.x, y: h + h2 + mast, z: p.z }, new THREE.Color(0xff415d));
			}
		}
	}
}

function floatingIslands(c: KindContext): void {
	const { o, rng, b, detail } = c;
	const span = o.radius - o.innerRadius;
	const count = Math.max(6, Math.round((20 + detail * 6) * o.density));
	const grass = new THREE.Color(0x46c26a).lerp(c.accent, 0.2);
	const grassDark = grass.clone().multiplyScalar(0.7);
	for (const angle of slots(c, count)) {
		const big = rng.chance(0.45);
		const r = span * (big ? rng.range(0.09, 0.15) : rng.range(0.035, 0.07));
		const p = c.ringAt(angle, r, 0.05, 1);
		const depth = r * rng.range(1.4, 2.6);
		// Hover high enough that the hanging root never touches the ground.
		const y = Math.max(depth * 1.15 + 1.5, rng.range(6, 52) * o.height + (big ? 0 : 6));
		const segs = 9 + detail * 3;
		const top = r * 0.24;
		b.add(p.sector, "body", roughen(new THREE.CylinderGeometry(1, 0.9, 1, segs, 1), rng, 0.05, true), { x: p.x, y: y + top / 2, z: p.z, sx: r, sy: top, sz: r * rng.range(0.8, 1.1) }, (v, out) => {
			out.copy(v.y > 0.2 ? grass : grassDark.clone().lerp(c.body, 0.6));
		});
		b.add(p.sector, "body", roughen(new THREE.ConeGeometry(1, 1, segs, 2 + detail), rng, 0.13), { x: p.x, y: y - depth / 2, z: p.z, rx: Math.PI, sx: r * 0.95, sy: depth, sz: r * 0.9 }, (v, out) => {
			shade(c.body, 0.5 + (v.y + 0.5) * 0.65, out);
		});
		const trees = big ? rng.int(2, 6) : rng.chance(0.5) ? 1 : 0;
		for (let t = 0; t < trees; t++) {
			const a = rng() * Math.PI * 2;
			const d = r * 0.6 * rng();
			const th = r * rng.range(0.4, 0.75);
			b.add(p.sector, "body", new THREE.ConeGeometry(th * 0.3, th, 6), { x: p.x + Math.cos(a) * d, y: y + top + th / 2, z: p.z + Math.sin(a) * d }, new THREE.Color(0x2b8a49));
		}
		if (rng.chance(0.6)) {
			const ch = r * rng.range(0.3, 0.6);
			const a = rng() * Math.PI * 2;
			b.add(p.sector, "accent", new THREE.OctahedronGeometry(1), { x: p.x + Math.cos(a) * r * 0.45, y: y + top + ch * 0.55, z: p.z + Math.sin(a) * r * 0.45, ry: rng() * 3, sx: ch * 0.32, sy: ch, sz: ch * 0.32 }, neonColor(c, rng() * 0.8));
		}
		// Waterfall-ish light ribbon falling from some big islands.
		if (big && rng.chance(0.35)) {
			const a = rng() * Math.PI * 2;
			b.add(p.sector, "accent", new THREE.BoxGeometry(1, 1, 1), { x: p.x + Math.cos(a) * r * 0.9, y: y - depth * 0.45, z: p.z + Math.sin(a) * r * 0.9, ry: -a, sx: 0.1, sy: depth * 0.9, sz: r * 0.12 }, new THREE.Color(0x9fe8ff));
		}
	}
}

function canyon(c: KindContext): void {
	const { o, rng, noise, b, detail } = c;
	const span = o.radius - o.innerRadius;
	const rows = [
		{ near: 0.0, far: 0.4, w: [0.06, 0.1], h: [0.12, 0.3], butte: 0.5 },
		{ near: 0.45, far: 1, w: [0.14, 0.24], h: [0.2, 0.36], butte: 0.15 },
	];
	for (const row of rows) {
		const midR = o.innerRadius + span * (row.near + row.far) / 2;
		const avgW = span * (row.w[0] + row.w[1]) / 2;
		const count = Math.max(6, Math.round(((Math.PI * 2 * midR) / (avgW * (row.butte > 0.3 ? 3 : 1.5))) * Math.min(1.6, o.density) * (0.8 + detail * 0.1)));
		for (const angle of slots(c, count)) {
			const butte = rng.chance(row.butte);
			const r = span * (butte ? rng.range(0.025, 0.045) : rng.range(row.w[0], row.w[1]));
			const p = c.ringAt(angle, r, row.near, row.far);
			const h = span * rng.range(row.h[0], row.h[1]) * (butte ? 1.3 : 1) * o.height;
			const segs = 7 + detail * 2;
			const strata = 5 + detail * 2;
			const phase = rng() * 10;
			b.add(p.sector, "body", roughen(new THREE.CylinderGeometry(0.84, 1, 1, segs, strata), rng, 0.06, true), { x: p.x, y: h / 2, z: p.z, ry: rng() * Math.PI, sx: r, sy: h, sz: r * rng.range(0.6, 1.05) }, (v, out) => {
				const y = v.y + 0.5;
				const s = Math.sin((y * 9 + phase) * 1.3 + noise.noise(v.x * 3, v.z * 3) * 0.8);
				if (y > 0.97) out.copy(c.accent).multiplyScalar(0.95); // sunlit cap
				else out.copy(c.body).lerp(c.accent, s > 0.5 ? 0.5 : 0).multiplyScalar(0.62 + y * 0.5);
			});
		}
	}
	// Rubble mounds tying the mesas together.
	const mounds = Math.round(30 * o.density);
	for (const angle of slots(c, mounds)) {
		const w = span * rng.range(0.06, 0.12);
		const p = c.ringAt(angle, w, 0.1, 1);
		const sy = w * 0.35 * o.height;
		// Half buried, but never deeper than a metre and a half.
		b.add(p.sector, "body", roughen(new THREE.DodecahedronGeometry(1, 0), rng, 0.2), { x: p.x, y: sy - Math.min(1.2, sy * 0.5), z: p.z, ry: rng() * 3, sx: w, sy, sz: w * 0.7 }, (v, out) => shade(c.body, 0.75 + v.y * 0.3, out));
	}
}

function deadForest(c: KindContext): void {
	const { o, rng, b, detail } = c;
	const span = o.radius - o.innerRadius;
	const count = Math.max(12, Math.round((45 + detail * 45) * Math.min(1.6, o.density)));
	const bark = new THREE.Color();
	const sides = 5 + detail;
	const scale = Math.max(0.6, span / 60);
	for (let i = 0; i < count; i++) {
		const h = rng.range(7, 17) * scale * o.height;
		const trunkR = h * 0.055;
		const p = c.ring(h * 0.3, 0, 1);
		const lean = rng.signed() * 0.16;
		const tone = rng.range(0.75, 1.3);
		const yaw = rng() * Math.PI * 2;
		b.add(p.sector, "body", roughen(new THREE.CylinderGeometry(trunkR * 0.3, trunkR, h, sides, 3), rng, 0.012), { x: p.x, y: h / 2, z: p.z, rz: lean, ry: yaw }, (v, out) => {
			out.copy(shade(c.body, tone * (0.7 + (v.y + 0.5) * 0.4), bark));
		});
		// Gnarled branches: each one leaves the trunk at a height and tilts outward.
		const branches = rng.int(3, 4 + detail);
		for (let k = 0; k < branches; k++) {
			const bl = h * rng.range(0.22, 0.42);
			const by = h * rng.range(0.45, 0.9);
			const ba = rng() * Math.PI * 2;
			const tilt = rng.range(0.55, 1.15);
			const dir = new THREE.Vector3(Math.cos(ba) * Math.sin(tilt), Math.cos(tilt), Math.sin(ba) * Math.sin(tilt));
			const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
			const e = new THREE.Euler().setFromQuaternion(q);
			const baseX = p.x - Math.sin(lean) * by;
			const baseY = Math.cos(lean) * by;
			b.add(p.sector, "body", new THREE.CylinderGeometry(trunkR * 0.1, trunkR * 0.4, bl, 4), {
				x: baseX + dir.x * bl * 0.5,
				y: baseY + dir.y * bl * 0.5,
				z: p.z + dir.z * bl * 0.5,
				rx: e.x,
				ry: e.y,
				rz: e.z,
			}, shade(c.body, tone * 0.95, bark));
		}
		if (rng.chance(0.1)) {
			b.add(p.sector, "accent", new THREE.OctahedronGeometry(Math.max(0.2, trunkR * 1.3)), { x: p.x + h * 0.1, y: h * rng.range(0.4, 0.6), z: p.z }, c.accent);
		}
	}
	// Leaning grave-like stones between the trees.
	const stones = Math.round(count * 0.4);
	for (let i = 0; i < stones; i++) {
		const s = Math.max(0.5, span / 90) * rng.range(0.6, 1.4);
		const p = c.ring(s, 0, 0.55);
		b.add(p.sector, "body", new THREE.BoxGeometry(1, 1, 1), { x: p.x, y: s * 0.6, z: p.z, ry: rng() * 3, rz: rng.signed() * 0.22, rx: rng.signed() * 0.14, sx: s * 0.8, sy: s * 1.4, sz: s * 0.22 }, new THREE.Color(0x6b7370).lerp(c.body, 0.25));
	}
}

function arenaRing(c: KindContext): void {
	const { o, rng, b, detail } = c;
	const span = o.radius - o.innerRadius;
	const tiers = 5 + detail;
	const segments = Math.round((36 + detail * 18) * Math.max(0.5, Math.min(1.4, o.density)));
	const start = o.innerRadius + span * 0.06;
	const depth = (span * 0.5) / tiers;
	const rise = depth * 0.75 * o.height;
	const seat = new THREE.Color();
	const crowdColors = [0x08d9ff, 0x8b5cf6, 0xec4899, 0xfff1d6, 0x00d38a].map((h) => new THREE.Color(h));
	for (let s = 0; s < segments; s++) {
		const a = ((s + 0.5) / segments) * Math.PI * 2;
		const sector = b.sectorOf(a);
		const crowd = crowdColors[rng.int(0, crowdColors.length - 1)]!;
		for (let t = 0; t < tiers; t++) {
			const r = start + depth * (t + 0.5);
			const arc = ((Math.PI * 2 * r) / segments) * 1.02;
			const h = rise * (t + 1);
			const mix = rng.range(0.05, 0.15);
			b.add(sector, "body", new THREE.BoxGeometry(1, 1, 1), { x: Math.cos(a) * r, y: h / 2, z: Math.sin(a) * r, ry: -a, sx: depth, sy: h, sz: arc }, (v, out) => {
				// Seat rows: dark concrete with a faint crowd colour on the top.
				if (v.y > 0.45) out.copy(c.body).multiplyScalar(1.4).lerp(crowd, mix);
				else out.copy(shade(c.body, 0.75 + t * 0.05, seat));
			});
		}
		// Glowing rim along the front wall, banners every few segments.
		const rimR = start - depth * 0.5 - 0.1;
		const rimArc = ((Math.PI * 2 * rimR) / segments) * 1.02;
		b.add(sector, "accent", new THREE.BoxGeometry(1, 1, 1), { x: Math.cos(a) * rimR, y: rise * 0.95, z: Math.sin(a) * rimR, ry: -a, sx: 0.12, sy: 0.18, sz: rimArc }, c.accent);
		if (s % 3 === 0) {
			b.add(sector, "accent", new THREE.BoxGeometry(1, 1, 1), { x: Math.cos(a) * rimR, y: rise * 0.45, z: Math.sin(a) * rimR, ry: -a, sx: 0.1, sy: rise * 0.6, sz: rimArc * 1.6 }, neonColor(c, rng()));
		}
	}
	// Floodlight towers behind the top row.
	const towers = 6 + detail * 2;
	const topR = start + depth * tiers + 2;
	for (let i = 0; i < towers; i++) {
		const a = (i / towers) * Math.PI * 2 + 0.26;
		const h = rise * tiers * rng.range(1.9, 2.3);
		const sector = b.sectorOf(a);
		const x = Math.cos(a) * topR;
		const z = Math.sin(a) * topR;
		b.add(sector, "body", new THREE.CylinderGeometry(0.35, 0.7, h, 6), { x, y: h / 2, z }, shade(c.body, 1.4, seat));
		b.add(sector, "body", new THREE.BoxGeometry(1, 1, 1), { x, y: h + 1.2, z, ry: -a, sx: 1, sy: 3.2, sz: 6.4 }, shade(c.body, 1.2, seat));
		b.add(sector, "accent", new THREE.BoxGeometry(1, 1, 1), { x: x - Math.cos(a) * 0.55, y: h + 1.2, z: z - Math.sin(a) * 0.55, ry: -a, sx: 0.15, sy: 2.6, sz: 5.8 }, new THREE.Color(0xffffff));
	}
}

const KINDS: Record<LandscapeKind, (c: KindContext) => void> = {
	mountains,
	neon_city: neonCity,
	floating_islands: floatingIslands,
	canyon,
	dead_forest: deadForest,
	arena_ring: arenaRing,
};

/** Builds a deterministic, disposable scenery ring (see the file header). */
export function buildLandscape(options: LandscapeOptions): LandscapeResult {
	const o = normalizeLandscapeOptions(options);
	const rng = createRng(`landscape:${o.kind}:${o.seed}`);
	const noise = seededNoise(`landscape:${o.kind}:${o.seed}`);
	const b = new Builder();
	const span = o.radius - o.innerRadius;
	const ctx: KindContext = {
		o,
		rng,
		noise,
		b,
		body: parseColor(o.color, DEFAULT_COLORS[o.kind][0]),
		accent: parseColor(o.accent, DEFAULT_COLORS[o.kind][1]),
		detail: DETAIL[o.detail],
		ring(footprint, near = 0, far = 1) {
			return ctx.ringAt(rng() * Math.PI * 2, footprint, near, far);
		},
		ringAt(angle, footprint, near = 0, far = 1) {
			// 1.3×: rotation, uneven scale and roughened vertices reach past the nominal footprint.
			const min = o.innerRadius + footprint * 1.3 + span * near;
			const max = Math.max(min, o.innerRadius + span * far - footprint * 0.5);
			const r = min + (max - min) * rng();
			return { angle, r, x: Math.cos(angle) * r, z: Math.sin(angle) * r, sector: b.sectorOf(angle) };
		},
	};
	KINDS[o.kind](ctx);

	const group = new THREE.Group();
	group.name = "procedural-landscape";
	group.userData.procedural = { kind: o.kind, seed: o.seed };
	const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0.02, fog: false });
	// Lights are unlit and vertex-coloured: neon reads at night and several hues share one draw call.
	const accentMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
	accentMat.color.setScalar(0.35 + 0.65 * Math.min(1, o.glow) + Math.max(0, o.glow - 1) * 0.6);
	const geometries: THREE.BufferGeometry[] = [];
	const parts: THREE.Object3D[] = [];
	let triangles = 0;
	let drawCalls = 0;
	for (let s = 0; s < SECTORS; s++) {
		const part = new THREE.Group();
		part.name = `landscape-sector-${s}`;
		for (const layer of ["body", "accent"] as const) {
			const list = b.pieces[s]![layer];
			if (list.length === 0) continue;
			const merged = mergeGeometries(list, false);
			for (const g of list) g.dispose();
			if (!merged) continue;
			merged.computeBoundingSphere();
			geometries.push(merged);
			triangles += merged.getAttribute("position").count / 3;
			const mesh = new THREE.Mesh(merged, layer === "body" ? bodyMat : accentMat);
			mesh.name = `${o.kind}-${layer}-${s}`;
			mesh.castShadow = false;
			mesh.receiveShadow = false;
			mesh.matrixAutoUpdate = false;
			part.add(mesh);
			drawCalls++;
		}
		if (part.children.length > 0) {
			group.add(part);
			parts.push(part);
		}
	}
	group.updateMatrixWorld(true);
	let disposed = false;
	return {
		group,
		triangles: Math.round(triangles),
		drawCalls,
		parts,
		dispose() {
			if (disposed) return;
			disposed = true;
			for (const g of geometries) g.dispose();
			bodyMat.dispose();
			accentMat.dispose();
		},
	};
}
