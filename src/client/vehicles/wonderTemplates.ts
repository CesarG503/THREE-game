import type { VehicleTemplate } from "./vehicleTemplates";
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

// Gusano
const HIDE = "#c98f52", BELLY = "#e6c48d", RIDGE = "#8a4f34", TOOTH = "#fbf1da";
const RINGS = Array.from({ length: 10 }, (_, i) => ({ id: `tramo-${i + 1}`, at: 1 + i * 0.92, r: i < 3 ? 0.84 - i * 0.015 : 0.81 - (i - 2) * 0.078 }));
const spike = (id: string, z: number, top: number, size: number, extra: Extra = {}) => panel(id, "Púa", 0, size * 0.3, [[z - size * 0.45, top - 0.06], [z + size * 0.65, top + size * 0.75], [z + size * 0.45, top - 0.06]], RIDGE, "matte", extra);
const worm: VehiclePart[] = [
	p("cabeza", "Cabeza", "sphere", [0, -0.12, 0.1], [1.74, 1.7, 2.0], HIDE, "matte"), p("collar", "Collar", "tube", [0, -0.14, 0.52], [0.3, 1.74, 1.74], RIDGE, "matte", { rotation: [0, 90, 0] }),
	panel("maxilar", "Mandíbula superior", 0, 1.02, [[-0.55, 0.42], [-1.15, 0.24], [-1.62, -0.02], [-1.6, -0.14], [-0.5, -0.12]], HIDE, "matte", { bevel: 0.08 }), panel("paladar", "Boca", 0, 0.8, [[-0.4, -0.08], [-1.42, -0.1], [-1.4, -0.2], [-0.4, -0.5]], "#7b2736", "matte"),
	panel("quijada", "Mandíbula inferior", 0, 0.96, [[-0.45, -0.3], [-1.5, -0.28], [-1.46, -0.44], [-0.9, -0.72], [-0.4, -0.74]], BELLY, "matte", { bevel: 0.07, follows: "mandibula" }),
	...[-1.5, -1.24, -0.98].flatMap((z, i) => [panel(`colmillo-${i}`, "Colmillo", 0.4 - (i === 0 ? 0.14 : 0), 0.07, [[z - 0.05, -0.1], [z, -0.3], [z + 0.06, -0.1]], TOOTH, "paint", { ...both, group: "colmillos" }), panel(`diente-${i}`, "Diente", 0.34 - (i === 0 ? 0.12 : 0), 0.06, [[z - 0.02, -0.3], [z + 0.03, -0.15], [z + 0.08, -0.3]], TOOTH, "paint", { ...both, group: "dientes", follows: "mandibula" })]),
	p("ojo", "Ojo", "sphere", [0.6, 0.3, -0.62], [0.15, 0.19, 0.24], GLOW, "light", both), p("ceja", "Ceja", "box", [0.6, 0.43, -0.62], [0.24, 0.07, 0.36], RIDGE, "matte", { ...both, rotation: [14, 0, -14], bevel: 0.02 }), spike("pua-cabeza", 0.0, 0.7, 0.5),
	...RINGS.flatMap(({ id, at, r }, i): VehiclePart[] => { const f = { follows: id, group: id }, y = -1 + r; return [
		p(`anillo-${id}`, `Tramo ${i + 1}`, "sphere", [0, y, at], [r * 2, r * 2, 1.36], HIDE, "matte", f), p(`panza-${id}`, "Panza", "sphere", [0, y - r * 0.2, at], [r * 1.72, r * 1.62, 1.28], BELLY, "matte", f), p(`faja-${id}`, "Pliegue", "tube", [0, y, at], [0.16, r * 2.04, r * 2.04], RIDGE, "matte", { ...f, rotation: [0, 90, 0] }),
		...(i === 1 ? [] : [spike(`pua-${id}`, at, y + r, 0.52 - i * 0.03, f)]),
	]; }),
	panel("aguijon", "Punta de la cola", 0, 0.18, [[9.55, -0.92], [9.6, -0.55], [10.3, -0.6]], RIDGE, "matte", { follows: "tramo-10", bevel: 0.03 }),
	...([p("plataforma", "Plataforma", "box", [0, 0.68, 1.92], [0.92, 0.07, 0.9], LEATHER, "matte", { bevel: 0.02 }), p("tapete", "Tapete", "box", [0, 0.72, 1.92], [0.7, 0.012, 0.7], CLOTH, "matte"), bar("poste", "Poste", [0, 0.7, 1.54], [0, 1.52, 1.5], 0.06, LEATHER, "matte"), bar("manillar", "Manillar", [-0.34, 1.5, 1.5], [0.34, 1.5, 1.5], 0.055, GOLD, "metal"), bar("cincha", "Cincha", [0.42, 0.68, 1.92], [0.86, -0.1, 1.92], 0.08, LEATHER, "matte", both), bar("mastil", "Mástil", [0.4, 0.7, 2.3], [0.4, 2.0, 2.36], 0.035, INK), panel("banderin", "Banderín", 0.4, 0.02, [[2.37, 1.98], [2.37, 1.66], [2.85, 1.82]], WINE, "matte")] as VehiclePart[]).map((x) => ({ ...x, follows: "tramo-2" })),
];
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
	{ id: "alfombra", name: "Alfombra mágica", hint: "Flota, sube cuando querés y se queda quieta al soltar", drawing: '<path d="M8 27c13-9 26 7 40 0s27-8 40 0l-7 9c-12-7-22 6-34 1s-22 5-33-1zM8 27l-4 6M88 27l5 5M38 28l9-4 9 3-9 4zM20 44h20M56 44h20"/>', logic: logic(FLY.drive),
		definition: normalizeVehicle({ name: "Alfombra mágica", controller: "hover", profile: "arcade", size: [1.7, 0.4, 2.9], look: { kind: "parts", parts: carpet }, chassis: { center: [0, 0, 0], size: [1.5, 0.16, 2.6] }, handling: { ...DEFAULT_HANDLING, ...FLY.handling, mass: 160, centerOfMass: [0, -0.06, 0] }, craft: { kind: "hover", ...FLY.craft }, wheels: [],
			seats: [{ id: "driver", position: [0, 0.17, -0.12], pose: "sit", body: { lean: 4, handL: [-0.3, 0.27, -0.42], handR: [0.3, 0.27, -0.42], footL: [0.17, 0.13, -0.44], footR: [-0.17, 0.15, -0.52] } }, { id: "passenger", position: [0, 0.17, 0.78], pose: "sit", body: { lean: -8, handL: [-0.42, 0.12, 0.98], handR: [0.42, 0.12, 0.98], footL: [-0.16, 0.14, 0.26], footR: [0.16, 0.14, 0.26] } }],
			motions: [{ id: "ondea", name: "Ondea", when: "always", speed: 3, play: { kind: "wave", height: 0.04, length: 1.5 } }, { id: "vuela", name: "A toda velocidad", when: "run", speed: 5, play: { kind: "wave", height: 0.065, length: 1.1 } }],
			cameras: [chase(1.7, 5.2, -12), eyes([0, 1.14, -0.3], -12)], feel: { camera: 0.4, impacts: 0.3, dust: false, sound: "magic", soundPitch: 1 } }) },
	{ id: "caballo", name: "Caballo", hint: "Trota, galopa y salta cercos", drawing: '<path d="M24 44V31l-3-6c1-7 9-9 18-9h17l9-11 4 1 8 7-3 4-6-1-4 11-2 6v11M33 44l2-10h20l3 10M21 24c-6 0-9 5-8 13"/>', logic: logic(RIDE.drive),
		definition: normalizeVehicle({ name: "Caballo", controller: "creature", profile: "arcade", size: [0.8, 2.1, 2.6], look: { kind: "parts", parts: horse }, chassis: { center: [0, -0.2, -0.05], size: [0.62, 1.6, 1.9] }, handling: { ...DEFAULT_HANDLING, ...RIDE.handling, mass: 420, centerOfMass: [0, -0.4, 0] }, craft: { kind: "legs", ...RIDE.craft }, wheels: [],
			joints: [{ id: "cuello", name: "Cuello", pivot: [0, 0.34, -0.58] }, { id: "cabeza", name: "Cabeza", pivot: [0, 1.05, -0.88], parent: "cuello" }, { id: "cola", name: "Cola", pivot: [0, 0.38, 0.74] }, ...LEGS.flatMap(([id, x, z]) => [{ id: `pata-${id}`, name: "Pata", pivot: [x, 0.02, z] }, { id: `cana-${id}`, name: "Caña", pivot: [x, -0.46, z], parent: `pata-${id}` }])],
			seats: [{ id: "driver", position: [0, 0.65, 0.04], pose: "ride", body: { lean: 3, handL: [-0.12, 0.98, -0.38], handR: [0.12, 0.98, -0.38], footL: [-0.38, 0.05, -0.14], footR: [0.38, 0.05, -0.14] } }],
			motions: [poses("quieto", "Quieto", "idle", 4, calm), poses("suelto", "Sin jinete", "parked", 4, calm), poses("paso", "Al paso", "walk", 0.5, stride(22, 48, { ti: 0, di: 3, td: 2, dd: 1 }, 0.5, 4), { speed: 5, pace: true }), poses("galope", "Galope", "run", 1, stride(38, 78, { ti: 1, td: 0, di: 3, dd: 2 }, 1, 9), { speed: 3.7, pace: true }), poses("salto", "Salto", "jump", 0.7, leap, { once: true })],
			cameras: [chase(1.9, 5.4, -10), eyes([0, 1.6, -0.12], -8)], feel: { camera: 0.45, impacts: 0.4, dust: true, sound: "creature", soundPitch: 1 } }) },
	{ id: "gusano", name: "Gusano de arena", hint: "Diez metros que serpentean por donde pasa la cabeza", drawing: '<path d="M8 30c0-8 5-13 12-13 9 0 9 14 18 14s9-13 18-13 9 14 17 14 8-9 16-10M8 30l5 2-5 3c2 5 8 6 13 3M17 23h.1M36 10v8M30 10h12"/>', logic: logic(GIANT.drive),
		definition: normalizeVehicle({ name: "Gusano de arena", controller: "creature", profile: "heavy", size: [2, 2, 3.4], look: { kind: "parts", parts: worm }, chassis: { center: [0, -0.1, -0.2], size: [1.5, 1.8, 2.6] }, handling: { ...DEFAULT_HANDLING, ...GIANT.handling, mass: 3000, centerOfMass: [0, -0.5, 0] }, craft: { kind: "legs", ...GIANT.craft }, wheels: [],
			joints: [{ id: "mandibula", name: "Mandíbula", pivot: [0, -0.24, -0.45] }], chain: { segments: RINGS.map(({ id, at }, i) => ({ id, name: `Tramo ${i + 1}`, at })), sway: 0.16, wave: 0.9 },
			seats: [{ id: "driver", position: [0, 1.4, 1.98], pose: "stand", anchor: "tramo-2", body: { lean: 6, handL: [-0.27, 1.56, 1.52], handR: [0.27, 1.56, 1.52], footL: [-0.17, 0.79, 1.98], footR: [0.17, 0.79, 2.06] } }],
			motions: [poses("respira", "Respira", "idle", 3, [{ t: 0, joints: { mandibula: { r: [0, 0, 0] } } }, { t: 1.5, joints: { mandibula: { r: [-7, 0, 0] } } }]), poses("dormido", "Sin jinete", "parked", 5, [{ t: 0, joints: { mandibula: { r: [0, 0, 0] } } }, { t: 2.5, joints: { mandibula: { r: [-4, 0, 0] } } }]), poses("avanza", "Avanza", "walk", 1.6, [{ t: 0, joints: { mandibula: { r: [-5, 0, 0] } } }, { t: 0.8, joints: { mandibula: { r: [-16, 0, 0] } } }]), poses("ruge", "A toda marcha", "run", 1.1, [{ t: 0, joints: { mandibula: { r: [-18, 0, 0] } } }, { t: 0.5, joints: { mandibula: { r: [-36, 0, 0] } } }])],
			cameras: [chase(4.2, 11, -14), eyes([0, 2.35, 1.7], -14)], feel: { camera: 0.35, impacts: 0.5, dust: true, sound: "creature", soundPitch: 0.6 } }) },
	{ id: "tabla", name: "Tabla flotante", hint: "Se desliza al ras del suelo y del agua, de pie", drawing: '<path d="M10 24l12 7h52l12-7M29 31l3 6h8l3-6M53 31l3 6h8l3-6M30 42h12M54 42h12"/>', logic: logic(SKIM.drive),
		definition: normalizeVehicle({ name: "Tabla flotante", controller: "hover", profile: "heavy", size: [0.6, 0.4, 2], look: { kind: "parts", parts: board }, chassis: { center: [0, 0.04, 0], size: [0.5, 0.2, 1.9] }, handling: { ...DEFAULT_HANDLING, ...SKIM.handling, mass: 120, centerOfMass: [0, -0.08, 0] }, craft: { kind: "hover", ...SKIM.craft }, wheels: [],
			seats: [{ id: "driver", position: [0, 0.74, 0.02], pose: "stand", body: { lean: 10, handL: [-0.62, 0.98, -0.2], handR: [0.6, 0.86, 0.14], footL: [-0.07, 0.19, -0.36], footR: [0.07, 0.19, 0.36] } }],
			lights: [{ id: "faro", signal: "head", position: [0, 0.17, -1.02], yaw: 0, pitch: -9, color: "#fff2d6", intensity: 40, range: 34, angle: 30 }],
			cameras: [chase(1.7, 4.6, -10), eyes([0, 1.72, -0.2], -8)], feel: { camera: 0.5, impacts: 0.35, dust: true, sound: "electric", soundPitch: 1.1 } }) },
];
