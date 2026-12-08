import type { PrefabDataPayload, PlatformPrefabDto } from "../../editor/prefabs/PrefabTypes";
import { createRng } from "../SeededRandom";
import { colorHex } from "../color";

export type PropKind = "pine_tree" | "dead_tree" | "rock" | "ruin_arch" | "neon_arch" | "finish_gate" | "race_barrier" | "traffic_cone" | "crate_stack" | "street_lamp" | "tombstone" | "broken_fence" | "balloon_cluster" | "podium";
export const PROP_KINDS: readonly { id: PropKind; name: string; tags: string[] }[] = [
	{ id: "pine_tree", name: "Pino", tags: ["naturaleza"] }, { id: "dead_tree", name: "Árbol muerto", tags: ["naturaleza"] }, { id: "rock", name: "Roca", tags: ["naturaleza"] },
	{ id: "ruin_arch", name: "Arco en ruinas", tags: ["ruinas"] }, { id: "neon_arch", name: "Arco de neón", tags: ["carreras"] }, { id: "finish_gate", name: "Meta / checkpoint", tags: ["carreras"] },
	{ id: "race_barrier", name: "Barrera de carreras", tags: ["carreras"] }, { id: "traffic_cone", name: "Cono de tráfico", tags: ["carreras"] }, { id: "crate_stack", name: "Pila de cajas", tags: ["urbano"] },
	{ id: "street_lamp", name: "Farola", tags: ["urbano"] }, { id: "tombstone", name: "Lápida", tags: ["terror"] }, { id: "broken_fence", name: "Valla rota", tags: ["terror"] },
	{ id: "balloon_cluster", name: "Racimo de globos", tags: ["fiesta"] }, { id: "podium", name: "Podio 1-2-3", tags: ["carreras"] }
];
/** Natural default colour per prop (the editable `color` overrides it). */
const DEFAULT_MAIN: Record<PropKind, number> = {
	pine_tree: 0x2f8f57, dead_tree: 0x5a4a40, rock: 0x6f7682, ruin_arch: 0x8d8a82, neon_arch: 0x08d9ff, finish_gate: 0x1f2937,
	race_barrier: 0xff415d, traffic_cone: 0xff6b35, crate_stack: 0x9a6b3c, street_lamp: 0x475569, tombstone: 0x64748b,
	broken_fence: 0x8b7355, balloon_cluster: 0xec4899, podium: 0xe5e7eb,
};
export interface PropOptions { kind?: PropKind | string; seed?: number | string; scale?: number; color?: string | number; accent?: string | number; }

/** Builds deterministic primitive data that can be saved as an editor prefab. */
export function buildPropPrefab(options: PropOptions = {}): PrefabDataPayload {
	const kind = PROP_KINDS.find((entry) => entry.id === options.kind)?.id ?? "pine_tree";
	const meta = PROP_KINDS.find((entry) => entry.id === kind)!;
	const seed = options.seed ?? 1;
	const seedText = String(seed).replace(/[^a-zA-Z0-9_-]/g, "_");
	const rng = createRng(`${kind}:${seed}`);
	const scale = clamp(options.scale, 0.25, 4, 1);
	const main = colorHex(options.color, DEFAULT_MAIN[kind]);
	const accent = colorHex(options.accent, "#ec4899");
	const objects: PrefabDataPayload["objects"] = [];
	const add = (type: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, color = main, rot: { x?: number; y?: number; z?: number } = { x: 0, y: 0, z: 0 }, name?: string, opacity?: number) => {
		const index = objects.length;
		objects.push({ type, color, originalScale: { x: sx * scale, y: sy * scale, z: sz * scale }, pos: { x: x * scale, y: y * scale, z: z * scale }, rot: { x: rot.x ?? 0, y: rot.y ?? 0, z: rot.z ?? 0 }, uuid: `proc_${kind}_${seedText}_${index}`, parentId: `proc_group_${kind}_${seedText}`, order: index, ...(name ? { customName: name } : {}), ...(opacity !== undefined && opacity < 1 ? { opacity } : {}) });
	};
	switch (kind) {
		case "pine_tree": add("cylinder", 0, .45, 0, .32, .9, .32, 0x70452d, undefined, "Tronco"); for (let i = 0; i < 3; i++) add("cone", 0, 1.15 + i * .95, 0, 1.8 - i * .25, 1.5, 1.8 - i * .25, main, undefined, "Copa"); break;
		case "dead_tree": add("cylinder", 0, 1.15, 0, .42, 2.2, .42, 0x604b42, { z: rng.signed() * .08 }, "Tronco"); for (let i = 0; i < 4; i++) add("cylinder", rng.signed() * .25, 1.9 + i * .25, rng.signed() * .2, .18, 1.15, .18, 0x604b42, { z: (i % 2 ? 1 : -1) * .65 }, "Rama"); break;
		case "rock": for (let i = 0; i < 4; i++) { const w = 1 + rng.range(0, .3); add("sphere", (i % 2) * .65 - .32, w / 2 + .03, Math.floor(i / 2) * .55 - .25, w, w, .9, main, undefined, "Piedra"); } break;
		case "ruin_arch": case "neon_arch": { const c = kind === "neon_arch" ? accent : main; add("wall", -.95, 1.5, 0, .45, 3, .5, c, undefined, "Pilar"); add("wall", .95, 1.5, 0, .45, 3, .5, c, undefined, "Pilar"); for (let i = 0; i < 7; i++) { const a = Math.PI * i / 6; add("wall", Math.cos(a), 2.85 + Math.sin(a) * .85, 0, .55, .48, .5, c, { z: -a }, "Dovela"); } break; }
		case "finish_gate": add("wall", -1.5, 1.5, 0, .4, 3, .5, main, undefined, "Pilar"); add("wall", 1.5, 1.5, 0, .4, 3, .5, main, undefined, "Pilar"); add("wall", 0, 2.85, 0, 3.4, .4, .5, accent, undefined, "Travesaño"); for (let i = 0; i < 6; i++) add("wall", -1.25 + i * .5, 2.85, .28, .5, .4, .12, i % 2 ? 0xffffff : 0x111111, undefined, "Cuadro"); break;
		case "race_barrier": for (let i = 0; i < 5; i++) add("wall", -1 + i * .5, .55, 0, .5, .8, .35, i % 2 ? 0xffffff : 0xff415d, { z: i % 2 ? .1 : -.1 }, "Panel"); break;
		case "traffic_cone": add("cylinder", 0, .08, 0, .8, .16, .8, 0x333333, undefined, "Base"); add("cone", 0, .65, 0, .58, 1.1, .58, 0xff6b35, undefined, "Cono"); add("cylinder", 0, .55, 0, .44, .12, .44, 0xffffff, undefined, "Banda"); break;
		case "crate_stack": for (let i = 0; i < 5; i++) add("wall", (i % 2) * .75 - .35, .5 + Math.floor(i / 2) * .85, (i % 3) * .7 - .3, .8, .8, .8, main, { y: rng.signed() * .1 }, "Caja"); break;
		case "street_lamp": add("cylinder", 0, 2, 0, .18, 4, .18, 0x475569, undefined, "Poste"); add("wall", .65, 3.8, 0, 1.4, .16, .18, 0x475569, undefined, "Brazo"); add("sphere", 1.25, 3.75, 0, .45, .32, .45, 0xffe08a, undefined, "Luz"); break;
		case "tombstone": add("wall", 0, .75, 0, 1.3, 1.3, .35, 0x64748b, { z: rng.signed() * .06 }, "Lápida"); add("cylinder", 0, 1.4, 0, 1.3, .35, 1.3, 0x64748b, { x: Math.PI / 2 }, "Remate"); add("wall", 0, .78, .2, .12, .55, .05, accent, undefined, "Cruz"); break;
		case "broken_fence": for (let i = 0; i < 4; i++) add("wall", -1.2 + i * .8, .55, 0, .16, 1.1, .18, 0x8b7355, undefined, "Estaca"); add("wall", 0, .55, .1, 3.2, .16, .16, 0x8b7355, { z: .04 }, "Travesaño"); add("wall", 0, 1, .1, 2.4, .14, .14, 0x8b7355, { z: -.2 }, "Travesaño roto"); break;
		case "balloon_cluster": for (let i = 0; i < 5; i++) { const x = (i - 2) * .3; const h = 1.8 + (i % 3) * .28; add("cylinder", x * .7, h / 2, 0, .025, h, .025, 0xaaaaaa, undefined, "Hilo"); add("sphere", x, h + .2, (i % 2) * .28, .55, .68, .5, [0x08d9ff, 0xec4899, 0x8b5cf6, 0xff415d, 0x00d38a][i]!, undefined, "Globo"); } break;
		case "podium": [1.2, .9, .6].forEach((h, i) => { add("wall", (i - 1) * 1.05, h / 2, 0, 1, h, 1, main, undefined, "Bloque"); add("wall", (i - 1) * 1.05, h + .025, 0, 1.02, .05, 1.02, [0xffd700, 0xc0c0c0, 0xcd7f32][i]!, undefined, "Placa"); }); break;
	}
	const groupId = `proc_group_${kind}_${seedText}`;
	return { format: "viper-prefab", schemaVersion: "1.0", name: meta.name, description: `Prefab procedural de ${meta.name.toLowerCase()}.`, category: "procedural", pivot: { x: 0, y: 0, z: 0 }, hierarchy: [{ id: groupId, name: meta.name, type: "group", parentId: null, order: 0, isGroup: true, pivot: { pos: { x: 0, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0 } } }, ...objects.map((obj) => ({ id: obj.uuid, name: obj.customName ?? obj.type, type: obj.type, parentId: groupId, order: obj.order!, isGroup: false }))], objects };
}

/** Lists all generated prefabs in the format used by the local prefab catalog. */
export function buildPropCatalog(seed: number = 1): PlatformPrefabDto[] {
	return PROP_KINDS.map(({ id }) => propCatalogEntry(id, seed));
}

/** One generated prop as a library entry (id `procedural:<kind>`, never stored on the server). */
export function propCatalogEntry(kind: string, seed: number = 1): PlatformPrefabDto {
	const data = buildPropPrefab({ kind, seed });
	const id = PROP_KINDS.find((entry) => entry.id === kind)?.id ?? "pine_tree";
	return { id: `procedural:${id}`, slug: `procedural-${id}`, name: data.name, description: data.description, category: "procedural", isPublished: false, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", version: 1, versionCount: 1, objectCount: data.objects.length, data, storageStatus: "local" };
}
function clamp(value: unknown, min: number, max: number, fallback: number): number { const n = Number(value); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; }
