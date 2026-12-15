/**
 * 3D emblems for the death HUD (trophy, skull, medal, crown, checkered flag,
 * rank chevrons, stopwatch), modelled in code from lathes, extrusions and
 * primitives — no fonts, models or image files.
 *
 * Every emblem is normalised: centred on the origin, exactly 1 unit tall,
 * facing +Z (the overlay camera). Callers size it in screen terms and spin it.
 */

import * as THREE from "three";
import { createRng } from "../SeededRandom";
import { parseColor } from "../color";

export type EmblemKind = "trophy" | "skull" | "medal" | "crown" | "checkered_flag" | "rank_chevron" | "stopwatch";

export const EMBLEM_KINDS: readonly { id: EmblemKind; name: string }[] = [
	{ id: "trophy", name: "Trofeo" },
	{ id: "skull", name: "Calavera" },
	{ id: "medal", name: "Medalla" },
	{ id: "crown", name: "Corona" },
	{ id: "checkered_flag", name: "Bandera a cuadros" },
	{ id: "rank_chevron", name: "Chevron de rango" },
	{ id: "stopwatch", name: "Cronómetro" },
];

export interface EmblemOptions {
	kind?: EmblemKind | string;
	color?: string | number;
	accent?: string | number;
	/** Emissive strength of the accents (0..2). */
	glow?: number;
	seed?: number | string;
}

export interface EmblemResult {
	group: THREE.Group;
	triangles: number;
	dispose(): void;
}

const DEFAULTS: Record<EmblemKind, [number, number]> = {
	trophy: [0xffc53d, 0x08d9ff],
	skull: [0xeee6d4, 0xff415d],
	medal: [0xffc53d, 0xec4899],
	crown: [0xffc53d, 0x8b5cf6],
	checkered_flag: [0xf4f6fb, 0x08d9ff],
	rank_chevron: [0x08d9ff, 0x8b5cf6],
	stopwatch: [0xd8dee9, 0x00d38a],
};

class Kit {
	readonly root = new THREE.Group();
	readonly geometries: THREE.BufferGeometry[] = [];
	readonly materials: THREE.Material[] = [];
	readonly main: THREE.MeshStandardMaterial;
	readonly accent: THREE.MeshStandardMaterial;
	readonly dark: THREE.MeshStandardMaterial;

	constructor(main: THREE.Color, accent: THREE.Color, glow: number) {
		this.main = this.mat(new THREE.MeshStandardMaterial({ color: main, metalness: 0.85, roughness: 0.22, emissive: main, emissiveIntensity: 0.08 }));
		this.accent = this.mat(new THREE.MeshStandardMaterial({ color: accent, metalness: 0.2, roughness: 0.25, emissive: accent, emissiveIntensity: 0.35 + glow * 0.65 }));
		this.dark = this.mat(new THREE.MeshStandardMaterial({ color: 0x0b1220, metalness: 0.3, roughness: 0.6 }));
	}

	mat<T extends THREE.Material>(m: T): T {
		this.materials.push(m);
		return m;
	}

	add(geo: THREE.BufferGeometry, material: THREE.Material, t: { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number } = {}): THREE.Mesh {
		this.geometries.push(geo);
		const mesh = new THREE.Mesh(geo, material);
		mesh.position.set(t.x ?? 0, t.y ?? 0, t.z ?? 0);
		mesh.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
		mesh.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
		this.root.add(mesh);
		return mesh;
	}
}

const lathe = (pts: Array<[number, number]>, segs = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segs);
const extrude = (shape: THREE.Shape, depth: number, bevel = 0.02) =>
	new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -depth / 2);

function starShape(outer: number, inner: number, points = 5): THREE.Shape {
	const s = new THREE.Shape();
	for (let i = 0; i < points * 2; i++) {
		const r = i % 2 === 0 ? outer : inner;
		const a = Math.PI / 2 + (i * Math.PI) / points;
		if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
		else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
	}
	s.closePath();
	return s;
}

function trophy(k: Kit): void {
	// Cup, stem and stepped base as one lathe profile (x = radius, y = height).
	k.add(
		lathe([
			[0, 0], [0.42, 0], [0.42, 0.1], [0.34, 0.12], [0.34, 0.2], [0.2, 0.24], [0.1, 0.3], [0.07, 0.42], [0.09, 0.5],
			[0.2, 0.56], [0.34, 0.68], [0.42, 0.84], [0.46, 1.02], [0.47, 1.1], [0.43, 1.1], [0.41, 1.0], [0.36, 0.84], [0.06, 0.62], [0, 0.6],
		]),
		k.main,
	);
	// Handles: half tori on both sides.
	for (const side of [-1, 1]) {
		k.add(new THREE.TorusGeometry(0.17, 0.035, 10, 24, Math.PI), k.main, { x: side * 0.44, y: 0.86, rz: side > 0 ? -Math.PI / 2 : Math.PI / 2 });
	}
	// Glowing band and a star on the cup.
	k.add(new THREE.TorusGeometry(0.405, 0.022, 8, 48), k.accent, { y: 0.98, rx: Math.PI / 2 });
	k.add(extrude(starShape(0.13, 0.055), 0.04, 0.01), k.accent, { y: 0.8, z: 0.39 });
	k.add(new THREE.BoxGeometry(0.42, 0.05, 0.42), k.accent, { y: 0.135 });
}

function skull(k: Kit, rng: ReturnType<typeof createRng>): void {
	const bone = k.main;
	bone.metalness = 0.05;
	bone.roughness = 0.65;
	bone.emissiveIntensity = 0.05;
	k.add(new THREE.SphereGeometry(0.5, 32, 24), bone, { y: 0.62, sx: 1, sy: 0.92, sz: 0.95 }); // cranium
	k.add(new THREE.SphereGeometry(0.36, 28, 20), bone, { y: 0.3, z: 0.1, sx: 1, sy: 0.75, sz: 0.85 }); // cheeks
	k.add(new THREE.BoxGeometry(0.46, 0.18, 0.34, 2, 1, 2), bone, { y: 0.1, z: 0.12 }); // jaw
	// Teeth: small boxes along the jaw front.
	for (let i = 0; i < 6; i++) {
		k.add(new THREE.BoxGeometry(0.055, 0.08, 0.04), bone, { x: -0.15 + i * 0.06, y: 0.2, z: 0.3 });
	}
	k.add(new THREE.BoxGeometry(0.4, 0.025, 0.05), k.dark, { y: 0.155, z: 0.3 });
	// Eye sockets with glowing pupils, nose hole.
	const tilt = rng.signed() * 0.05;
	for (const side of [-1, 1]) {
		k.add(new THREE.SphereGeometry(0.13, 20, 14), k.dark, { x: side * 0.17, y: 0.5, z: 0.36, sx: 1.05, sy: 0.9, sz: 0.5, rz: side * (0.25 + tilt) });
		k.add(new THREE.SphereGeometry(0.045, 14, 10), k.accent, { x: side * 0.17, y: 0.5, z: 0.42 });
	}
	k.add(new THREE.ConeGeometry(0.06, 0.12, 3), k.dark, { y: 0.34, z: 0.42, rz: Math.PI });
}

function medal(k: Kit): void {
	// Ribbon: two slanted straps meeting behind the disc.
	for (const side of [-1, 1]) {
		k.add(new THREE.BoxGeometry(0.22, 0.62, 0.03), side < 0 ? k.accent : k.main, { x: side * 0.13, y: 0.86, z: -0.06, rz: side * 0.32 });
	}
	k.add(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 48), k.main, { y: 0.38, rx: Math.PI / 2 });
	k.add(new THREE.TorusGeometry(0.34, 0.025, 8, 48), k.accent, { y: 0.38, z: 0.045 });
	k.add(extrude(starShape(0.22, 0.09), 0.05, 0.012), k.main, { y: 0.38, z: 0.06 });
	k.add(new THREE.TorusGeometry(0.07, 0.025, 8, 20), k.main, { y: 0.78, rx: Math.PI / 2 });
}

function crown(k: Kit): void {
	k.add(lathe([[0.42, 0], [0.45, 0.04], [0.45, 0.24], [0.42, 0.28], [0.4, 0.28], [0.4, 0.02]], 48), k.main);
	const points = 5;
	for (let i = 0; i < points; i++) {
		const a = (i / points) * Math.PI * 2 + Math.PI / 2;
		const x = Math.cos(a) * 0.42;
		const z = Math.sin(a) * 0.42;
		k.add(new THREE.ConeGeometry(0.11, 0.42, 4), k.main, { x, y: 0.47, z, ry: -a });
		k.add(new THREE.SphereGeometry(0.05, 14, 10), k.accent, { x: x * 1.0, y: 0.72, z: z * 1.0 });
		k.add(new THREE.OctahedronGeometry(0.055), k.accent, { x: Math.cos(a + Math.PI / points) * 0.455, y: 0.14, z: Math.sin(a + Math.PI / points) * 0.455 });
	}
	k.add(new THREE.TorusGeometry(0.44, 0.02, 8, 48), k.accent, { y: 0.27, rx: Math.PI / 2 });
}

function checkeredFlag(k: Kit): void {
	k.add(new THREE.CylinderGeometry(0.025, 0.03, 1.2, 12), k.dark, { x: -0.42, y: 0.6 });
	k.add(new THREE.SphereGeometry(0.05, 14, 10), k.accent, { x: -0.42, y: 1.22 });
	// Waving cloth: a grid plane with checker vertex colours and a sine bend.
	const cols = 8;
	const rows = 6;
	const cloth = new THREE.PlaneGeometry(0.86, 0.6, cols * 3, rows * 3).toNonIndexed();
	const pos = cloth.getAttribute("position") as THREE.BufferAttribute;
	const colors = new Float32Array(pos.count * 3);
	const light = (k.main.color as THREE.Color).clone();
	const dark = new THREE.Color(0x0b1220);
	for (let f = 0; f < pos.count; f += 3) {
		// Colour per face from its centroid so squares stay crisp.
		const cx = (pos.getX(f) + pos.getX(f + 1) + pos.getX(f + 2)) / 3 + 0.43;
		const cy = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3 + 0.3;
		const c = (Math.floor((cx / 0.86) * cols) + Math.floor((cy / 0.6) * rows)) % 2 === 0 ? light : dark;
		for (let v = f; v < f + 3; v++) colors.set([c.r, c.g, c.b], v * 3);
	}
	for (let i = 0; i < pos.count; i++) {
		const x = pos.getX(i) + 0.43;
		pos.setZ(i, Math.sin(x * 7) * 0.06 * x);
		pos.setY(i, pos.getY(i) - x * 0.06);
	}
	cloth.setAttribute("color", new THREE.BufferAttribute(colors, 3));
	cloth.computeVertexNormals();
	const clothMat = k.mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide }));
	k.add(cloth, clothMat, { x: 0.02, y: 0.88 });
}

function rankChevron(k: Kit): void {
	const chevron = new THREE.Shape();
	chevron.moveTo(-0.5, 0);
	chevron.lineTo(0, 0.28);
	chevron.lineTo(0.5, 0);
	chevron.lineTo(0.5, -0.14);
	chevron.lineTo(0, 0.14);
	chevron.lineTo(-0.5, -0.14);
	chevron.closePath();
	for (let i = 0; i < 3; i++) {
		k.add(extrude(chevron, 0.1, 0.018), i === 0 ? k.accent : k.main, { y: 0.78 - i * 0.26 });
	}
	k.add(extrude(starShape(0.12, 0.05), 0.06, 0.01), k.accent, { y: 1.08 });
}

function stopwatch(k: Kit, rng: ReturnType<typeof createRng>): void {
	k.add(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 48), k.main, { y: 0.45, rx: Math.PI / 2 });
	k.add(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 48), k.dark, { y: 0.45, z: 0.08, rx: Math.PI / 2 });
	k.add(new THREE.TorusGeometry(0.4, 0.035, 10, 48), k.accent, { y: 0.45, z: 0.06 });
	// Ticks.
	for (let i = 0; i < 12; i++) {
		const a = (i / 12) * Math.PI * 2;
		k.add(new THREE.BoxGeometry(0.02, i % 3 === 0 ? 0.07 : 0.04, 0.01), k.main, { x: Math.sin(a) * 0.3, y: 0.45 + Math.cos(a) * 0.3, z: 0.095, rz: -a });
	}
	// Hands (one at a seeded angle) and the crown button.
	const a = rng.range(0.4, 2.6);
	k.add(new THREE.BoxGeometry(0.03, 0.27, 0.012), k.accent, { x: Math.sin(a) * 0.12, y: 0.45 + Math.cos(a) * 0.12, z: 0.1, rz: -a });
	k.add(new THREE.BoxGeometry(0.025, 0.17, 0.012), k.main, { y: 0.53, z: 0.1 });
	k.add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16), k.accent, { y: 0.45, z: 0.105, rx: Math.PI / 2 });
	k.add(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 20), k.main, { y: 0.92 });
	k.add(new THREE.BoxGeometry(0.2, 0.05, 0.08), k.main, { y: 0.98 });
	k.add(new THREE.BoxGeometry(0.08, 0.05, 0.05), k.main, { x: 0.3, y: 0.82, rz: -0.6 });
}

const BUILDERS: Record<EmblemKind, (k: Kit, rng: ReturnType<typeof createRng>) => void> = {
	trophy,
	skull,
	medal,
	crown,
	checkered_flag: checkeredFlag,
	rank_chevron: rankChevron,
	stopwatch,
};

/** Builds a normalised emblem (see the file header). */
export function buildEmblem(options: EmblemOptions = {}): EmblemResult {
	const o = (options && typeof options === "object" ? options : {}) as EmblemOptions;
	const kind = EMBLEM_KINDS.some((e) => e.id === o.kind) ? (o.kind as EmblemKind) : "trophy";
	const glowRaw = Number(o.glow);
	const glow = Number.isFinite(glowRaw) ? Math.min(2, Math.max(0, glowRaw)) : 1;
	const k = new Kit(parseColor(o.color, DEFAULTS[kind][0]), parseColor(o.accent, DEFAULTS[kind][1]), glow);
	BUILDERS[kind](k, createRng(`emblem:${kind}:${o.seed ?? 1}`));

	// Normalise: centred, exactly 1 unit tall.
	const box = new THREE.Box3().setFromObject(k.root);
	const size = box.getSize(new THREE.Vector3());
	const centre = box.getCenter(new THREE.Vector3());
	const s = size.y > 1e-6 ? 1 / size.y : 1;
	k.root.position.copy(centre).multiplyScalar(-1);
	const group = new THREE.Group();
	group.name = `emblem-${kind}`;
	const inner = new THREE.Group();
	inner.scale.setScalar(s);
	inner.add(k.root);
	group.add(inner);
	group.updateMatrixWorld(true);

	let triangles = 0;
	for (const g of k.geometries) triangles += (g.index ? g.index.count : g.getAttribute("position").count) / 3;
	let disposed = false;
	return {
		group,
		triangles: Math.round(triangles),
		dispose() {
			if (disposed) return;
			disposed = true;
			for (const g of k.geometries) g.dispose();
			for (const m of k.materials) m.dispose();
		},
	};
}
