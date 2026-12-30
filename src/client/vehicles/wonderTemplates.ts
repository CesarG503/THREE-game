import type { VehicleTemplate } from "./vehicleTemplates";
import { longBody, repeatAround } from "./vehicleRepeat";
import { bar, panel, part as p, type Extra } from "./partKit";
import { DEFAULT_HANDLING, familyProfiles, normalizeVehicle, type MotionKey, type Vec3, type VehiclePart } from "../../../server/shared/vehicleContract";

/** What has no wheels: it floats or it walks. Everything here is the same pieces, joints and motions anybody can make in the Studio. */
const INK = "#27343b", CREAM = "#f4e6c8", GOLD = "#e9b44c", WINE = "#8e2f4a", TEAL = "#1f7a80", GLOW = "#fff0b8", LEATHER = "#7a4a2b";
const kind = (c: "hover" | "creature", id: string) => familyProfiles(c).find((x) => x.id === id)!;
const logic = (drive: object) => ({ ...drive, jumpForce: 0, maxConsumableUse: 600, consumableUse: 600 });
const both: Extra = { mirror: true };
const chase = (height: number, distance: number, pitch: number) => ({ id: "seguimiento", name: "Seguimiento", kind: "chase", position: [0, height, distance], pitch, yaw: 0, fov: 70 });
const eyes = (position: Vec3, pitch: number) => ({ id: "jinete", name: "Vista del jinete", kind: "mount", position, pitch, yaw: 0, fov: 80, seat: "driver" });

// Alfombra
const carpet: VehiclePart[] = [
	p("pano", "Paño", "box", [0, 0, 0], [1.6, 0.04, 2.6], WINE, "matte"),
	p("cenefa", "Cenefa", "box", [0.69, 0.024, 0], [0.1, 0.012, 2.46], GOLD, "matte", both), p("cenefa-larga", "Cenefa interior", "box", [0.57, 0.024, 0], [0.04, 0.012, 2.22], TEAL, "matte", both),
	...[-1, 1].flatMap((s, i) => [p(`cenefa-punta-${i}`, "Cenefa", "box", [0, 0.024, s * 1.18], [1.48, 0.012, 0.1], GOLD, "matte"), p(`cenefa-fina-${i}`, "Cenefa interior", "box", [0, 0.024, s * 1.06], [1.18, 0.012, 0.04], TEAL, "matte")]),
	...([[0.72, TEAL], [0.54, GOLD], [0.34, WINE], [0.16, CREAM]] as const).map(([size, color], i) => p(`medallon-${i}`, "Medallón", "box", [0, 0.026 + i * 0.006, 0], [size, 0.01, size], color, "matte", { rotation: [0, 45, 0], group: "medallon" })),
	...[-0.78, 0.78].flatMap((z, i) => [p(`rombo-${i}`, "Rombo", "box", [0, 0.026, z], [0.26, 0.012, 0.26], GOLD, "matte", { rotation: [0, 45, 0] }), p(`rombo-centro-${i}`, "Centro del rombo", "box", [0, 0.034, z], [0.12, 0.01, 0.12], TEAL, "matte", { rotation: [0, 45, 0] }), p(`rombo-lado-${i}`, "Rombo chico", "box", [0.36, 0.026, z], [0.13, 0.012, 0.13], CREAM, "matte", { ...both, rotation: [0, 45, 0] })]),
	...[-1, 1].flatMap((s, i) => Array.from({ length: 6 }, (_, k) => p(`fleco-${i}-${k}`, "Fleco", "box", [0.07 + k * 0.137, 0, s * 1.38], [0.035, 0.025, 0.17], k % 2 ? CREAM : GOLD, "matte", { ...both, group: `flecos-${i}` }))),
	...[-1, 1].map((s, i) => p(`borla-${i}`, "Borla encantada", "sphere", [0.79, 0.02, s * 1.31], [0.11, 0.11, 0.11], GLOW, "light", { ...both, signal: "nav" })),
];
const FLY = kind("hover", "arcade");

// Caballo
const COAT = "#a8653a", MANE = "#3a2a22", SOCK = "#efe2cc", CLOTH = "#1f6f78";
const LEGS = [["di", -0.17, -0.5], ["dd", 0.17, -0.5], ["ti", -0.17, 0.52], ["td", 0.17, 0.52]] as const;
const horse: VehiclePart[] = [
	panel("cuerpo", "Cuerpo", 0, 0.54, [[-0.72, 0.36], [-0.5, 0.5], [-0.1, 0.42], [0.4, 0.49], [0.68, 0.42], [0.78, 0.16], [0.6, -0.1], [0, -0.15], [-0.5, -0.09], [-0.76, 0.1]], COAT, "matte", { bevel: 0.08 }),
	panel("cuello", "Cuello", 0, 0.28, [[-0.42, 0.48], [-0.72, 0.08], [-0.98, 0.72], [-1.02, 1.0], [-0.8, 1.08]], COAT, "matte", { bevel: 0.05, follows: "cuello" }),
	panel("crin", "Crin", 0, 0.09, [[-0.34, 0.5], [-0.7, 1.24], [-0.84, 1.22], [-0.5, 0.48]], MANE, "matte", { follows: "cuello" }),
	panel("cabeza", "Cabeza", 0, 0.24, [[-0.76, 1.06], [-0.84, 1.2], [-0.98, 1.2], [-1.44, 0.88], [-1.47, 0.72], [-1.3, 0.67], [-0.92, 0.8]], COAT, "matte", { bevel: 0.04, follows: "cabeza" }),
	p("hocico", "Hocico", "box", [0, 0.775, -1.42], [0.21, 0.19, 0.14], MANE, "matte", { bevel: 0.03, follows: "cabeza" }), panel("lucero", "Lucero", 0, 0.08, [[-0.95, 1.21], [-1.0, 1.21], [-1.38, 0.95], [-1.36, 0.92]], SOCK, "matte", { follows: "cabeza" }),
	p("ojo", "Ojo", "box", [0.122, 1.03, -1.02], [0.012, 0.055, 0.07], INK, "paint", { ...both, follows: "cabeza" }), p("oreja", "Oreja", "box", [0.075, 1.27, -0.86], [0.06, 0.17, 0.05], COAT, "matte", { ...both, rotation: [12, 0, -8], follows: "cabeza" }), panel("flequillo", "Flequillo", 0, 0.12, [[-0.82, 1.26], [-0.94, 1.24], [-1.12, 1.1], [-0.96, 1.16]], MANE, "matte", { follows: "cabeza" }),
	panel("cola", "Cola", 0, 0.13, [[0.7, 0.4], [0.86, 0.38], [1.06, -0.2], [0.98, -0.5], [0.86, -0.15], [0.74, 0.18]], MANE, "matte", { bevel: 0.02, follows: "cola" }),
	...LEGS.flatMap(([id, x, z]): VehiclePart[] => { const rear = z > 0; return [
		p(`muslo-${id}`, rear ? "Muslo" : "Brazo", "box", [x, -0.2, z], [0.18, 0.56, rear ? 0.32 : 0.23], COAT, "matte", { bevel: 0.04, follows: `pata-${id}` }),
		p(`cana-parte-${id}`, "Caña", "box", [x, -0.68, z], [0.12, 0.42, 0.13], id === "dd" || id === "ti" ? SOCK : COAT, "matte", { bevel: 0.02, follows: `cana-${id}` }), p(`casco-${id}`, "Casco", "box", [x, -0.945, z - 0.015], [0.155, 0.11, 0.19], MANE, "matte", { bevel: 0.02, follows: `cana-${id}` }),
	]; }),
	p("manta", "Manta", "box", [0, 0.4, 0.04], [0.6, 0.17, 0.72], CLOTH, "matte", { bevel: 0.04 }), p("manta-borde", "Borde de la manta", "box", [0.302, 0.335, 0.04], [0.008, 0.035, 0.68], GOLD, "matte", both),
	panel("montura", "Montura", 0, 0.36, [[-0.24, 0.62], [-0.18, 0.62], [-0.1, 0.52], [0.18, 0.52], [0.28, 0.66], [0.34, 0.64], [0.3, 0.46], [-0.24, 0.46]], LEATHER, "matte", { bevel: 0.03 }),
	bar("estribera", "Correa del estribo", [0.3, 0.44, -0.06], [0.38, 0.03, -0.14], 0.03, LEATHER, "matte", both), p("estribo", "Estribo", "box", [0.38, -0.005, -0.15], [0.15, 0.035, 0.12], "#b7c9c9", "metal", both),
	p("cincha", "Cincha", "box", [0, 0.13, -0.12], [0.56, 0.58, 0.09], LEATHER, "matte"), p("cabezada", "Cabezada", "box", [0, 0.86, -1.22], [0.255, 0.04, 0.33], LEATHER, "matte", { rotation: [-36, 0, 0], follows: "cabeza" }),
	bar("rienda", "Rienda", [0.125, 0.83, -1.28], [0.11, 0.93, -0.42], 0.022, LEATHER, "matte", { ...both, follows: "cuello" }),
];
/** The horse comes in groups, as somebody would tell its parts apart. */
const horseGroups = [{ id: "cabeza", name: "Cabeza y cuello" }, { id: "patas", name: "Patas" }, ...LEGS.map(([id, x, z]) => ({ id: `pata-${id}`, name: `Pata ${z > 0 ? "trasera" : "delantera"} ${x < 0 ? "izq." : "der."}`, parent: "patas" })), { id: "montura", name: "Montura" }];
const horseGroup = (id: string) => (/^(muslo|cana-parte|casco)-/.test(id) ? `pata-${id.slice(-2)}` : ["cuello", "crin", "cabeza", "hocico", "lucero", "ojo", "oreja", "flequillo"].includes(id) ? "cabeza" : ["manta", "manta-borde", "montura", "estribera", "estribo", "cincha", "cabezada", "rienda"].includes(id) ? "montura" : undefined);
for (const part of horse) { const group = horseGroup(part.id); if (group) part.group = group; }
/** One step of a leg, by quarters: it lands ahead, passes under, lifts behind and comes back folded. */
const stride = (reach: number, fold: number, quarters: Record<string, number>, duration: number, sway: number): MotionKey[] => [0, 1, 2, 3, 4].map((k) => {
	const joints: MotionKey["joints"] = {};
	for (const [id, start] of Object.entries(quarters)) { const at = (k + start) % 4; joints[`pata-${id}`] = { r: [[reach, 0, -reach, 0.25 * reach][at]!, 0, 0] }; joints[`cana-${id}`] = { r: [[0, 0, -fold * 0.35, -fold][at]!, 0, 0] }; }
	joints.cuello = { r: [k % 2 ? sway : -sway, 0, 0] }; joints.cabeza = { r: [k % 2 ? -sway * 0.7 : sway * 0.7, 0, 0] }; joints.cola = { r: [k % 2 ? 12 : 4, 0, k % 4 < 2 ? 7 : -7] };
	return { t: duration * k / 4, joints };
});
const calm: MotionKey[] = [{ t: 0, joints: {} }, { t: 1.2, joints: { cuello: { r: [-5, 0, 0] }, cabeza: { r: [4, 6, 0] }, cola: { r: [0, 0, 14] } } }, { t: 2.4, joints: { cola: { r: [0, 0, -12] }, "pata-td": { r: [6, 0, 0] }, "cana-td": { r: [-16, 0, 0] } } }, { t: 4, joints: {} }];
const leap: MotionKey[] = [{ t: 0, joints: {} }, { t: 0.22, joints: { cuello: { r: [10, 0, 0] }, "pata-di": { r: [52, 0, 0] }, "cana-di": { r: [-85, 0, 0] }, "pata-dd": { r: [46, 0, 0] }, "cana-dd": { r: [-80, 0, 0] }, "pata-ti": { r: [-38, 0, 0] }, "cana-ti": { r: [-12, 0, 0] }, "pata-td": { r: [-42, 0, 0] }, "cana-td": { r: [-12, 0, 0] }, cola: { r: [30, 0, 0] } } }, { t: 0.7, joints: { "pata-di": { r: [30, 0, 0] }, "pata-dd": { r: [26, 0, 0] }, "pata-ti": { r: [14, 0, 0] }, "cana-ti": { r: [-40, 0, 0] }, "pata-td": { r: [10, 0, 0] }, "cana-td": { r: [-40, 0, 0] } } }];
const poses = (id: string, name: string, when: string, duration: number, keys: MotionKey[], extra: object = {}) => ({ id, name, when, speed: 1, ...extra, play: { kind: "poses", duration, style: "smooth", keys } });
const RIDE = kind("creature", "arcade");

// Gusano: a head, one ring made into a long body, one tooth and one jaw repeated around the mouth. Nothing here that the Studio cannot do.
const HIDE = "#b98a5a", RIDGE = "#8f6238", THROAT = "#3b1717", GUM = "#7d3431", TOOTH = "#efe0c0", ROPE = "#d9c39a";
const across: Vec3 = [0, 90, 0], used = new Set<string>(), named = (list: VehiclePart[]) => { for (const x of list) used.add(x.id); return list; };
const round = (id: string, name: string, z: number, [long, wide]: [number, number], points: [number, number][], color: string, extra: Extra = {}) => p(id, name, "lathe", [0, 0, z], [long, wide, wide], color, "matte", { rotation: across, points, ...extra });
const ring = longBody(named([round("anillo", "Anillo", 5.6, [2.7, 8], [[0, -0.5], [0.4, -0.5], [0.46, -0.3], [0.485, 0.05], [0.5, 0.3], [0.49, 0.42], [0.43, 0.5], [0, 0.5]], HIDE), round("pliegue", "Pliegue", 4.75, [0.7, 8.12], [[0.4, -0.5], [0.5, -0.2], [0.5, 0.25], [0.42, 0.5]], RIDGE)]), { count: 24, gap: 2.2, tail: 0.24 }, used);
const teeth = (id: string, count: number, r: number, z: number, long: number, lean: number) => { const one = named([p(id, "Diente", "lathe", [0, r - long * 0.38, z], [long, long * 0.2, long * 0.2], TOOTH, "paint", { rotation: [lean, 0, -90], points: [[0, -0.5], [0.5, -0.5], [0.32, 0.05], [0, 0.5]], follows: id, group: id })]); return [...one, ...repeatAround(one, count, "z", [0, 0, 0], used)]; };
/** Leaf cut from above, closing over the mouth. The other two are the same one a third of a turn further. */
const jaw = named([p("labio", "Labio", "profile", [0, 2.72, -8.6], [0.75, 6.3, 4.6], HIDE, "matte", { rotation: [-24, 0, 90], bevel: 0.24, points: [[0.5, -0.46], [0.5, 0.46], [0.1, 0.5], [-0.28, 0.32], [-0.5, 0.08], [-0.5, -0.08], [-0.28, -0.32], [0.1, -0.5]] }), p("encia", "Encía", "profile", [0, 2.38, -8.45], [0.4, 5.3, 3.9], GUM, "matte", { rotation: [-24, 0, 90], bevel: 0.1, points: [[0.5, -0.46], [0.5, 0.46], [0.1, 0.5], [-0.28, 0.32], [-0.5, 0.08], [-0.5, -0.08], [-0.28, -0.32], [0.1, -0.5]] }),
	...[-1.5, -0.5, 0.5, 1.5].map((x, i) => p(`garra-${i}`, "Garra", "lathe", [x, 1.72 + Math.abs(x) * 0.1, -9.15 + Math.abs(x) * 0.7], [1.15, 0.26, 0.26], TOOTH, "paint", { rotation: [-24, 0, -90], points: [[0, -0.5], [0.5, -0.5], [0.32, 0.05], [0, 0.5]] }))]);
const jaws = [jaw, ...[1, 2].map((n) => repeatAround(jaw, 3, "z", [0, 0, 0], used).slice((n - 1) * jaw.length, n * jaw.length))].flatMap((list, i) => list.map((x) => ({ ...x, group: `labio-${i + 1}`, follows: `labio-${i + 1}` })));
const LIPS = [0, 120, 240].map((deg, i) => { const a = (deg * Math.PI) / 180, r = 3.35; return { id: `labio-${i + 1}`, name: ["Labio de arriba", "Labio izquierdo", "Labio derecho"][i], pivot: [Number((-Math.sin(a) * r).toFixed(3)), Number((Math.cos(a) * r).toFixed(3)), -6.5] as Vec3, open: (d: number): Vec3 => [Number((Math.cos(a) * d).toFixed(2)), Number((Math.sin(a) * d).toFixed(2)), 0] }; });
/** The mouth at one moment: how open, and how far the rows of teeth have turned, each against the next. */
const maw = (t: number, open: number, turn: number): MotionKey => ({ t, joints: { ...Object.fromEntries(LIPS.map((l) => [l.id, { r: l.open(open) }])), "dientes-1": { r: [0, 0, turn] }, "dientes-2": { r: [0, 0, -turn] }, "dientes-3": { r: [0, 0, turn] } } });
const worm: VehiclePart[] = [
	round("cabeza", "Cabeza", -1.2, [11.4, 8.3], [[0, -0.5], [0.45, -0.5], [0.49, -0.42], [0.5, -0.26], [0.455, -0.22], [0.49, -0.18], [0.49, 0], [0.445, 0.04], [0.475, 0.08], [0.465, 0.24], [0.42, 0.28], [0.445, 0.32], [0.43, 0.44], [0.39, 0.5], [0.35, 0.47]], HIDE),
	round("garganta", "Garganta", -4.2, [5.2, 8.3], [[0.37, 0.48], [0.31, 0.3], [0.24, -0.05], [0.13, -0.38], [0, -0.5]], THROAT), round("borde", "Borde de la boca", -6.75, [0.7, 7.2], [[0.44, -0.5], [0.5, 0], [0.45, 0.5], [0.4, 0.2]], GUM),
	...teeth("dientes-1", 22, 2.95, -6.3, 1.5, 24), ...teeth("dientes-2", 17, 2.4, -5.1, 1.25, 28), ...teeth("dientes-3", 12, 1.85, -3.9, 1.0, 32), ...jaws, ...ring.parts,
	...[0, 1].map((i) => bar(`gancho-${i}`, "Gancho", [i ? 0.34 : -0.34, 5.2, 7.42], [i ? 0.62 : -0.62, 3.85, 6.5], 0.06, "#6f7a80", "metal", { follows: "tramo-2", group: "ganchos" })), ...[0, 1].map((i) => bar(`soga-${i}`, "Soga", [i ? 0.34 : -0.34, 5.18, 7.42], [i ? 2.1 : -2.1, 3.4, 6.7], 0.035, ROPE, "matte", { follows: "tramo-2", group: "sogas" })),
	...[2, 3, 4, 5].map((n) => { const s = ring.segments[n - 1], top = Math.max(...ring.parts.filter((x) => x.follows === s.id).map((x) => x.position[1] + x.size[1] / 2)); return p(`estera-${n}`, "Estera", "box", [0, top - 0.03, s.at + 0.1], [1.5, 0.09, 1.3], LEATHER, "matte", { follows: s.id, bevel: 0.03 }); }),
];
const mat = (n: number): Vec3 => { const m = worm.find((x) => x.id === `estera-${n}`)!; return [0, m.position[1] + 0.045, m.position[2]]; };
const GIANT = kind("creature", "heavy");

// Tabla
const board: VehiclePart[] = [
	panel("tabla", "Tabla", 0, 0.52, [[-0.98, 0.16], [-0.72, 0.04], [0.72, 0.04], [0.98, 0.16], [0.96, 0.2], [0.7, 0.09], [-0.7, 0.09], [-0.96, 0.2]], "#d94f70", "paint", { bevel: 0.015 }),
	p("lija", "Antideslizante", "box", [0, 0.096, 0], [0.42, 0.01, 1.32], INK, "rubber"), p("franja", "Franja", "box", [0.13, 0.103, 0], [0.04, 0.006, 1.3], GOLD, "paint", both), p("fijacion", "Fijación", "box", [0, 0.11, 0.36], [0.34, 0.03, 0.12], CREAM, "matte", { bevel: 0.01 }), p("fijacion-del", "Fijación", "box", [0, 0.11, -0.36], [0.34, 0.03, 0.12], CREAM, "matte", { bevel: 0.01 }),
	...[-0.5, 0.5].flatMap((z, i) => [p(`propulsor-${i}`, "Propulsor", "cylinder", [0, 0.0, z], [0.12, 0.34, 0.34], INK, "metal", { rotation: [0, 0, 90] }), p(`aro-${i}`, "Aro del propulsor", "tube", [0, -0.03, z], [0.05, 0.4, 0.4], "#b7c9c9", "metal", { rotation: [0, 0, 90] }), p(`nucleo-${i}`, "Núcleo", "cylinder", [0, -0.066, z], [0.02, 0.25, 0.25], "#7df0ff", "light", { rotation: [0, 0, 90] })]),
	p("luz-del", "Luz delantera", "box", [0, 0.17, -0.985], [0.2, 0.035, 0.03], GLOW, "light", { signal: "head" }), p("luz-tra", "Luz trasera", "box", [0, 0.17, 0.985], [0.2, 0.035, 0.03], "#f15b4c", "light", { signal: "tail" }),
];
const SKIM = kind("hover", "heavy");

export const WONDER_TEMPLATES: readonly VehicleTemplate[] = [
	{ id: "alfombra", name: "Alfombra mágica", hint: "Flota, sube cuando querés y planea un poco al soltar", drawing: '<path d="M8 27c13-9 26 7 40 0s27-8 40 0l-7 9c-12-7-22 6-34 1s-22 5-33-1zM8 27l-4 6M88 27l5 5M38 28l9-4 9 3-9 4zM20 44h20M56 44h20"/>', logic: logic(FLY.drive),
		definition: normalizeVehicle({ name: "Alfombra mágica", controller: "hover", profile: "arcade", size: [1.7, 0.4, 2.9], look: { kind: "parts", parts: carpet }, chassis: { center: [0, 0, 0], size: [1.5, 0.16, 2.6] }, handling: { ...DEFAULT_HANDLING, ...FLY.handling, mass: 160, centerOfMass: [0, -0.06, 0] }, craft: { kind: "hover", ...FLY.craft }, wheels: [],
			seats: [{ id: "driver", position: [0, 0.17, -0.12], pose: "sit", body: { lean: 4, handL: [-0.3, 0.27, -0.42], handR: [0.3, 0.27, -0.42], footL: [0.17, 0.13, -0.44], footR: [-0.17, 0.15, -0.52] } }, { id: "passenger", position: [0, 0.17, 0.78], pose: "sit", body: { lean: -8, handL: [-0.42, 0.12, 0.98], handR: [0.42, 0.12, 0.98], footL: [-0.16, 0.14, 0.26], footR: [0.16, 0.14, 0.26] } }],
			motions: [{ id: "ondea", name: "Ondea", when: "always", speed: 3, play: { kind: "wave", height: 0.04, length: 1.5 } }, { id: "vuela", name: "A toda velocidad", when: "run", speed: 5, play: { kind: "wave", height: 0.065, length: 1.1 } }],
			cameras: [chase(1.7, 5.2, -12), eyes([0, 1.14, -0.3], -12)], feel: { camera: 0.4, impacts: 0.3, dust: false, sound: "magic", soundPitch: 1 } }) },
	{ id: "caballo", name: "Caballo", hint: "Trota, galopa y salta cercos", drawing: '<path d="M24 44V31l-3-6c1-7 9-9 18-9h17l9-11 4 1 8 7-3 4-6-1-4 11-2 6v11M33 44l2-10h20l3 10M21 24c-6 0-9 5-8 13"/>', logic: logic(RIDE.drive),
		definition: normalizeVehicle({ name: "Caballo", controller: "creature", profile: "arcade", size: [0.8, 2.1, 2.6], look: { kind: "parts", parts: horse, groups: horseGroups }, chassis: { center: [0, -0.2, -0.05], size: [0.62, 1.6, 1.9] }, handling: { ...DEFAULT_HANDLING, ...RIDE.handling, mass: 420, centerOfMass: [0, -0.4, 0] }, craft: { kind: "legs", ...RIDE.craft }, wheels: [],
			joints: [{ id: "cuello", name: "Cuello", pivot: [0, 0.34, -0.58] }, { id: "cabeza", name: "Cabeza", pivot: [0, 1.05, -0.88], parent: "cuello" }, { id: "cola", name: "Cola", pivot: [0, 0.38, 0.74] }, ...LEGS.flatMap(([id, x, z]) => [{ id: `pata-${id}`, name: "Pata", pivot: [x, 0.02, z] }, { id: `cana-${id}`, name: "Caña", pivot: [x, -0.46, z], parent: `pata-${id}` }])],
			seats: [{ id: "driver", position: [0, 0.65, 0.04], pose: "ride", body: { lean: 3, handL: [-0.12, 0.98, -0.38], handR: [0.12, 0.98, -0.38], footL: [-0.38, 0.05, -0.14], footR: [0.38, 0.05, -0.14] } }],
			motions: [poses("quieto", "Quieto", "idle", 4, calm), poses("suelto", "Sin jinete", "parked", 4, calm), poses("paso", "Al paso", "walk", 0.5, stride(22, 48, { ti: 0, di: 3, td: 2, dd: 1 }, 0.5, 4), { speed: 5, pace: true }), poses("galope", "Galope", "run", 1, stride(38, 78, { ti: 1, td: 0, di: 3, dd: 2 }, 1, 9), { speed: 3.7, pace: true }), poses("salto", "Salto", "jump", 0.7, leap, { once: true })],
			cameras: [chase(1.9, 5.4, -10), eyes([0, 1.6, -0.12], -8)], feel: { camera: 0.45, impacts: 0.4, dust: true, sound: "creature", soundPitch: 1 } }) },
	{ id: "gusano", name: "Gusano de arena", hint: "Más de cincuenta metros: abre la boca, serpentea y lleva a cuatro de pie", drawing: '<path d="M8 30c0-8 5-13 12-13 9 0 9 14 18 14s9-13 18-13 9 14 17 14 8-9 16-10M8 30l5 2-5 3c2 5 8 6 13 3M17 23h.1M36 10v8M30 10h12"/>', logic: logic({ ...GIANT.drive, maxSpeed: 17, acceleration: 5, braking: 9, reverseSpeed: 3 }),
		definition: normalizeVehicle({ name: "Gusano de arena", controller: "creature", profile: "heavy", size: [8.3, 8.3, 14], look: { kind: "parts", parts: worm }, chassis: { center: [0, 0.35, -0.6], size: [6.2, 6.9, 11] }, handling: { ...DEFAULT_HANDLING, ...GIANT.handling, mass: 6000, centerOfMass: [0, -1.5, 0] }, craft: { kind: "legs", ...GIANT.craft, turn: 34, response: 2, step: 2 }, wheels: [],
			joints: [...LIPS.map(({ id, name, pivot }) => ({ id, name, pivot })), { id: "dientes-1", name: "Dientes de afuera", pivot: [0, 0, -6.3] }, { id: "dientes-2", name: "Dientes del medio", pivot: [0, 0, -5.1] }, { id: "dientes-3", name: "Dientes de adentro", pivot: [0, 0, -3.9] }], chain: { segments: ring.segments, sway: 0.7, wave: 0.16 },
			seats: [["driver", 2], ["passenger", 3], ["passenger2", 4], ["passenger3", 5]].map(([id, n]) => { const [, y, z] = mat(n as number), hands = id === "driver" ? { handL: [-0.34, y + 1.16, z - 0.5], handR: [0.34, y + 1.16, z - 0.5] } : { handL: [-0.62, y + 0.92, z - 0.25], handR: [0.62, y + 0.92, z - 0.25] }; return { id, position: [0, y + 0.62, z], pose: "stand", anchor: `tramo-${n}`, exit: [5.4, -2.2, z], body: { lean: 8, ...hands, footL: [-0.24, y + 0.03, z - 0.2], footR: [0.24, y + 0.03, z + 0.22] } }; }),
			motions: [poses("respira", "Respira", "idle", 5, [maw(0, 0, 0), maw(2.5, 13, 9)]), poses("dormido", "Sin jinete", "parked", 8, [maw(0, -5, 0), maw(4, 1, 4)]), poses("avanza", "Avanza", "walk", 3, [maw(0, 14, 0), maw(1.5, 32, 16)]), poses("caza", "A toda velocidad", "run", 1.8, [maw(0, 52, 0), maw(0.9, 68, 22)])],
			cameras: [chase(11, 25, -13), { ...chase(5, 29, 3), id: "ras", name: "Al ras de la arena", position: [15, 1.5, 24] }, eyes([0, 6.1, 7.3], -12)], feel: { camera: 0.35, impacts: 1, dust: true, sound: "creature", soundPitch: 0.4 } }) },
	{ id: "tabla", name: "Tabla flotante", hint: "Se desliza al ras del suelo y del agua, de pie", drawing: '<path d="M10 24l12 7h52l12-7M29 31l3 6h8l3-6M53 31l3 6h8l3-6M30 42h12M54 42h12"/>', logic: logic(SKIM.drive),
		definition: normalizeVehicle({ name: "Tabla flotante", controller: "hover", profile: "heavy", size: [0.6, 0.4, 2], look: { kind: "parts", parts: board }, chassis: { center: [0, 0.04, 0], size: [0.5, 0.2, 1.9] }, handling: { ...DEFAULT_HANDLING, ...SKIM.handling, mass: 120, centerOfMass: [0, -0.08, 0] }, craft: { kind: "hover", ...SKIM.craft }, wheels: [],
			seats: [{ id: "driver", position: [0, 0.74, 0.02], pose: "stand", body: { lean: 10, handL: [-0.62, 0.98, -0.2], handR: [0.6, 0.86, 0.14], footL: [-0.07, 0.19, -0.36], footR: [0.07, 0.19, 0.36] } }],
			lights: [{ id: "faro", signal: "head", position: [0, 0.17, -1.02], yaw: 0, pitch: -9, color: "#fff2d6", intensity: 40, range: 34, angle: 30 }],
			cameras: [chase(1.7, 4.6, -10), eyes([0, 1.72, -0.2], -8)], feel: { camera: 0.5, impacts: 0.35, dust: true, sound: "electric", soundPitch: 1.1 } }) },
];
