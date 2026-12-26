import type { Rng } from "../SeededRandom";
import type { Kit } from "./Kit";
import { leaves, M, tone, type Finish } from "./Materials";


const mix = (a: number, b: number, t: number): number => { const c = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s; return c(16) | c(8) | c(0); };

/** Trunk piece from one point to another. */
function limb(k: Kit, name: string, a: number[], b: number[], r: number, f: Finish): void {
	const [dx, dy, dz] = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!], len = Math.hypot(dx, dy, dz), deg = 180 / Math.PI;
	// The cylinder's axis (0,1,0) turned by rz then rx (XYZ order) lands on (-sin rz, cos rz·cos rx, cos rz·sin rx).
	k.tube(name, (a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2 - len / 2, (a[2]! + b[2]!) / 2, r, len, f, { rz: -Math.asin(dx / len) * deg, rx: Math.atan2(dz, dy) * deg });
}

/** Broad crown: leafy balls around the branch tips, darker below and lighter on top. */
function crown(k: Kit, rng: Rng, y: number, spread: number, r: number, low: number, high: number, n = 6): void {
	const top = y + spread * 0.75;
	k.ball("Copa", 0, y + spread * 0.18, 0, r * 1.18, leaves(mix(low, high, 0.45), 5), { soft: true });
	for (let i = 0; i < n; i++) {
		const a = (i / n) * Math.PI * 2 + rng.signed() * 0.25, d = spread * rng.range(0.72, 0.95), h = y + rng.range(-0.25, 0.25) * r;
		k.ball("Copa", Math.cos(a) * d, h, Math.sin(a) * d, r * rng.range(0.72, 0.95), leaves(mix(low, high, rng.range(0, 0.4)), 4), { soft: true });
	}
	for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + rng.range(0, 1.5), d = spread * 0.42; k.ball("Copa", Math.cos(a) * d, top + rng.range(-0.15, 0.25) * r, Math.sin(a) * d, r * rng.range(0.66, 0.85), leaves(mix(low, high, rng.range(0.65, 1)), 4), { soft: true }); }
}

function broadleaf(k: Kit, rng: Rng, o: { trunk: number; r: number; spread: number; crown: number; bark: Finish; low: number; high: number; n?: number }): void {
	const lean = rng.signed() * 0.12, fork = o.trunk * 0.72;
	limb(k, "Tronco", [0, 0, 0], [lean, fork, lean * 0.5], o.r, o.bark);
	k.cone("Raíces", 0, 0, 0, o.r * 1.75, o.r * 3, o.bark);
	for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + rng.range(0, 1); limb(k, "Rama", [lean, fork - 0.12, lean * 0.5], [Math.cos(a) * o.spread * 0.7, o.trunk + 0.25, Math.sin(a) * o.spread * 0.7], o.r * 0.55, o.bark); }
	crown(k, rng, o.trunk + o.crown * 0.55, o.spread, o.crown, o.low, o.high, o.n);
}

export const oakTree = (k: Kit, rng: Rng): void => broadleaf(k, rng, { trunk: 2.9, r: 0.24, spread: 1.55, crown: 1.15, bark: M.bark, low: 0x4f7a43, high: 0x9cc46c });
export const cherryTree = (k: Kit, rng: Rng): void => { broadleaf(k, rng, { trunk: 2.3, r: 0.16, spread: 1.25, crown: 0.92, bark: tone(M.bark, 0x6d4a42), low: 0xe08fa8, high: 0xffe3ea }); k.tube("Pétalos caídos", 0, 0, 0, 1.5, 0.012, leaves(0xf6bccb, 3), { soft: true }); };
export const autumnMaple = (k: Kit, rng: Rng): void => { broadleaf(k, rng, { trunk: 2.6, r: 0.19, spread: 1.35, crown: 1, bark: M.bark, low: 0xb5482b, high: 0xf0a63f }); k.tube("Hojas caídas", 0, 0, 0, 1.6, 0.012, leaves(0xc9682f, 3), { soft: true }); };

/** Slim white trunks in a clump, light high crowns. */
export function birch(k: Kit, rng: Rng): void {
	for (let t = 0; t < 3; t++) {
		const a = (t / 3) * Math.PI * 2 + rng.range(0, 1), x = Math.cos(a) * 0.32, z = Math.sin(a) * 0.32, h = rng.range(3.4, 4.6), tx = x * 2.6, tz = z * 2.6;
		limb(k, "Tronco", [x, 0, z], [tx, h, tz], 0.085, M.birchBark);
		for (let i = 0; i < 3; i++) k.ball("Copa", tx + rng.signed() * 0.35, h - 0.75 + i * 0.62, tz + rng.signed() * 0.35, [0.62, 0.7, 0.48][i]! * rng.range(0.9, 1.1), leaves(mix(0x7fa34e, 0xd2d86f, i / 2), 3), { soft: true });
	}
}

/** Palm with a curved trunk and drooping cut-out fronds. */
export function palmTree(k: Kit, rng: Rng): void {
	const n = 6, h = rng.range(4.6, 5.6), bend = rng.range(0.5, 1), dir = rng.range(0, Math.PI * 2);
	const at = (t: number) => [Math.cos(dir) * bend * t * t, h * t, Math.sin(dir) * bend * t * t];
	for (let i = 0; i < n; i++) limb(k, "Tronco", at(i / n), at((i + 1) / n + 0.012), 0.17 - i * 0.012, tone(M.bark, i % 2 ? 0xa98a66 : 0x967655));
	const [x, y, z] = at(1) as [number, number, number], fronds = 9;
	// Each frond is two cards: one leaves the trunk upwards, the other bends down from its tip.
	for (let i = 0; i < fronds; i++) {
		const upper = i % 2 === 0, first = upper ? 28 : 4, second = upper ? -16 : -46, color = upper ? 0xf0f8d0 : 0xc3d6a4;
		k.set("Hoja de palma", x, y, z, (i / fronds) * 360 + rng.signed() * 9, (f) => {
			const card = (x0: number, y0: number, len: number, width: number, pitch: number, part: number) => {
				const r = (pitch * Math.PI) / 180, frond = M.palm.extra!;
				f.block("Hoja", x0 + (Math.cos(r) * len) / 2, y0 + (Math.sin(r) * len) / 2 - 0.006, 0, len, 0.012, width, { color, extra: { ...frond, textureSettings: { ...frond.textureSettings, repeatX: 0.5, offsetX: part ? 0.25 : -0.25 } } }, { rz: pitch, soft: true });
				return [x0 + Math.cos(r) * len, y0 + Math.sin(r) * len] as const;
			};
			const tip = card(0, 0, 1.15, 1.05, first, 0);
			card(tip[0], tip[1], 1.3, 1.05, second, 1);
		});
	}
	for (let i = 0; i < 3; i++) { const a = dir + i * 2.1; k.ball("Coco", x + Math.cos(a) * 0.2, y - 0.16, z + Math.sin(a) * 0.2, 0.12, M.soil); }
}

/** Cypress: a tall column for paths and facades. */
export function cypress(k: Kit, rng: Rng): void {
	const h = rng.range(4.2, 5.2);
	k.tube("Tronco", 0, 0, 0, 0.12, 0.5, M.bark);
	k.ball("Follaje", 0, 0.95, 0, 0.58, leaves(0x4b6f4c, 4), { soft: true }).tube("Follaje", 0, 0.95, 0, 0.58, h * 0.36, leaves(0x4f7550, 4), { soft: true }).cone("Follaje", 0, 0.95 + h * 0.36, 0, 0.58, h * 0.62, leaves(0x587f57, 4), { soft: true });
}
/** Layered fir with a dusting of light on each tier. */
export function fir(k: Kit, rng: Rng): void {
	const tiers = 5; k.tube("Tronco", 0, 0, 0, 0.17, 1, M.bark);
	for (let i = 0; i < tiers; i++) { const t = i / (tiers - 1), r = 1.5 - t * 1.05; k.cone("Copa", rng.signed() * 0.04, 0.7 + i * 0.86, rng.signed() * 0.04, r, 1.55 - t * 0.3, leaves(mix(0x355c46, 0x6f9b6c, t), 5), { ry: i * 40, soft: true }); }
}

export function bush(k: Kit, rng: Rng, low = 0x55804a, high = 0x9cc46c): void {
	for (let i = 0; i < 4; i++) { const a = i * 1.7 + rng.range(0, 0.6), r = rng.range(0.3, 0.46), d = i ? 0.36 : 0; k.ball("Arbusto", Math.cos(a) * d, r * 0.72, Math.sin(a) * d, r, leaves(mix(low, high, rng()), 2)); }
}
export const hedge = (k: Kit, length = 2, h = 0.9): void => { k.block("Seto", 0, 0, 0, length, h, 0.55, { color: 0x6d9857, extra: { ...leaves(0).extra, textureSettings: { tileSize: 1.1 } } }); };
/** Raised bed with crossed flower cards. */
export function flowerBed(k: Kit, rng: Rng, length = 2): void {
	k.block("Cantero", 0, 0, 0, length, 0.32, 0.6, M.stone).block("Tierra", 0, 0.32, 0, length - 0.14, 0.02, 0.46, M.soil);
	const n = Math.max(2, Math.round(length / 0.55));
	for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * (length / n), size = rng.range(0.6, 0.78), ry = rng.range(20, 70); for (const turn of [0, 90]) k.block("Flores", x, 0.32, 0, size, size, 0.012, i % 3 === 2 ? M.tuft : M.flowers, { ry: ry + turn, soft: true }); }
}
