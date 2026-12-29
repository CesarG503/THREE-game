import type { VehicleTemplate } from "./vehicleTemplates";
import { bar, gauge, needle, panel, part as p, strip, type Extra } from "./partKit";
import { cabinLight } from "./vehicleLighting";
import { DEFAULT_HANDLING, familyProfiles, normalizeVehicle, type Vec3, type VehiclePart } from "../../../server/shared/vehicleContract";

const PAINT = "#e58148", CREAM = "#f4e6c8", INK = "#27343b", SOFT = "#3d4d55", GLASS = "#8fd5df", STEEL = "#b7c9c9", LAMP = "#fff2c6", RED = "#f15b4c", AMBER = "#ffb13d", WHITE = "#eef6ff", DIAL = "#1d272d";
/** Opening over a wheel, from the front to the back. */
const arch = (z: number, radius = 0.45): [number, number][] => Array.from({ length: 10 }, (_, i) => { const a = (195.5 - i * 211 / 9) * Math.PI / 180; return [z + Math.cos(a) * radius, -0.58 + Math.sin(a) * radius]; });
const both: Extra = { mirror: true };
const lamp = (id: string, name: string, at: Vec3, size: Vec3, color: string, signal: VehiclePart["signal"], extra: Extra = {}) => p(id, name, "box", at, size, color, "light", { signal, bevel: 0.015, ...extra });

const SIDES = [[-1, "izq", "izquierda", "left"], [1, "der", "derecha", "right"]] as const, TILT = 7;
const DX = -0.48, WHEEL: Vec3 = [DX, 0.11, -0.45];

const doors = SIDES.flatMap(([s, k, side, signal]): VehiclePart[] => {
	const d = { follows: `puerta-del-${k}`, group: `puerta-del-${k}` }, t = { follows: `puerta-tra-${k}`, group: `puerta-tra-${k}` }, lean: Vec3 = [0, 0, s * TILT];
	return [
		p(`puerta-panel-del-${k}`, `Puerta delantera ${side}`, "box", [s * 1.0, -0.3, -0.27], [0.08, 0.76, 1.29], PAINT, "paint", { ...d, bevel: 0.03 }),
		p(`tapizado-del-${k}`, "Panel interior", "box", [s * 0.952, -0.3, -0.27], [0.02, 0.62, 1.2], SOFT, "matte", { ...d, bevel: 0.01 }),
		p(`apoyabrazos-del-${k}`, "Apoyabrazos", "box", [s * 0.925, -0.22, -0.12], [0.05, 0.07, 0.5], CREAM, "matte", { ...d, bevel: 0.02 }),
		strip(`tira-puerta-${k}`, "Tira de luz de la puerta", [s * 0.938, -0.02, -0.27], [0.01, 0.012, 1.14], LAMP, d),
		p(`manija-int-del-${k}`, "Manija interior", "box", [s * 0.935, -0.08, -0.5], [0.02, 0.03, 0.12], STEEL, "metal", d),
		p(`manija-del-${k}`, "Manija", "box", [s * 1.05, -0.06, 0.24], [0.03, 0.035, 0.18], INK, "matte", d),
		panel(`vidrio-del-${k}`, "Vidrio delantero", s * 0.95, 0.014, [[-0.86, 0.09], [-0.47, 0.84], [0.36, 0.84], [0.36, 0.09]], GLASS, "glass", { ...d, rotation: lean }),
		p(`espejo-${k}`, "Espejo", "box", [s * 1.14, 0.17, -0.74], [0.2, 0.15, 0.1], INK, "matte", { ...d, bevel: 0.03 }),
		p(`espejo-cristal-${k}`, "Cristal del espejo", "box", [s * 1.14, 0.17, -0.687], [0.16, 0.11, 0.01], STEEL, "metal", { ...d, rotation: [0, s * -12, 0] }),
		lamp(`giro-espejo-${k}`, `Direccional del espejo`, [s * 1.14, 0.17, -0.793], [0.12, 0.035, 0.012], AMBER, signal, d),
		p(`puerta-panel-tra-${k}`, `Puerta trasera ${side}`, "box", [s * 1.0, -0.3, 0.74], [0.08, 0.76, 0.63], PAINT, "paint", { ...t, bevel: 0.03 }),
		p(`tapizado-tra-${k}`, "Panel interior", "box", [s * 0.952, -0.3, 0.74], [0.02, 0.62, 0.56], SOFT, "matte", { ...t, bevel: 0.01 }),
		p(`apoyabrazos-tra-${k}`, "Apoyabrazos", "box", [s * 0.93, -0.22, 0.72], [0.04, 0.06, 0.34], CREAM, "matte", { ...t, bevel: 0.02 }),
		p(`manija-tra-${k}`, "Manija", "box", [s * 1.05, -0.06, 0.93], [0.03, 0.035, 0.16], INK, "matte", t),
		panel(`vidrio-tra-${k}`, "Vidrio trasero", s * 0.95, 0.014, [[0.44, 0.09], [0.44, 0.84], [1.06, 0.84], [1.06, 0.09]], GLASS, "glass", { ...t, rotation: lean }),
	];
});

const body: VehiclePart[] = [
	p("piso", "Piso", "box", [0, -0.73, 0.15], [1.98, 0.08, 2.4], INK, "matte", { bevel: 0.02 }),
	p("zocalo", "Zócalo", "box", [1.0, -0.73, 0], [0.1, 0.1, 2.1], INK, "matte", { ...both, bevel: 0.02 }),
	panel("aleta-del", "Guardabarros delantero", 0.89, 0.3, [[-0.94, -0.7], [-0.94, 0.07], [-1.6, 0.03], [-2.2, -0.07], [-2.3, -0.18], [-2.3, -0.62], ...arch(-1.5)], PAINT, "paint", { ...both, bevel: 0.02 }),
	panel("aleta-tra", "Guardabarros trasero", 0.89, 0.3, [...arch(1.5), [2.3, -0.62], [2.3, -0.04], [2.2, 0.08], [1.08, 0.08], [1.08, -0.7]], PAINT, "paint", { ...both, bevel: 0.02 }),
	panel("capo", "Capó", 0, 1.48, [[-0.95, -0.2], [-0.95, 0.09], [-1.6, 0.06], [-2.18, -0.04], [-2.31, -0.16], [-2.31, -0.35]], PAINT, "paint", { bevel: 0.02 }),
	panel("nervio-capo", "Pliegue del capó", 0.36, 0.05, [[-1.05, 0.06], [-1.05, 0.105], [-1.6, 0.08], [-2.16, -0.02], [-2.16, -0.06]], CREAM, "paint", both),
	p("motor", "Vano del motor", "box", [0, -0.45, -1.62], [1.4, 0.44, 1.3], INK, "matte"),
	p("cortafuego", "Cortafuego", "box", [0, -0.35, -0.97], [1.9, 0.7, 0.05], INK, "matte"),
	p("arco-rueda", "Interior del guardabarros", "box", [0.73, -0.42, -1.5], [0.03, 0.5, 0.95], INK, "matte", both),
	p("arco-rueda-tra", "Interior del guardabarros", "box", [0.73, -0.42, 1.55], [0.03, 0.5, 0.95], INK, "matte", both),
	p("caja-baul", "Baúl", "box", [0, -0.3, 1.77], [1.46, 0.76, 0.98], INK, "matte"),
	p("porton", "Portón", "box", [0, -0.24, 2.29], [1.46, 0.62, 0.05], PAINT, "paint", { bevel: 0.02 }),
	p("techo", "Techo", "box", [0, 0.915, 0.45], [1.82, 0.07, 1.96], CREAM, "paint", { bevel: 0.035 }),
	p("forro-techo", "Forro del techo", "box", [0, 0.872, 0.45], [1.7, 0.016, 1.84], CREAM, "matte"),
	bar("parante-a", "Parante delantero", [1.0, 0.07, -0.95], [0.89, 0.89, -0.5], 0.065, CREAM, "paint", both),
	bar("parante-b", "Parante central", [1.0, 0.07, 0.4], [0.89, 0.89, 0.4], 0.055, INK, "matte", both),
	bar("parante-c", "Parante trasero", [1.0, 0.07, 1.1], [0.89, 0.89, 1.1], 0.055, CREAM, "paint", both),
	bar("parante-d", "Parante del portón", [0.98, 0.07, 2.12], [0.88, 0.89, 1.4], 0.075, CREAM, "paint", both),
	p("parabrisas", "Parabrisas", "box", [0, 0.48, -0.725], [1.84, 0.93, 0.018], GLASS, "glass", { rotation: [28.8, 0, 0] }),
	p("luneta", "Luneta", "box", [0, 0.48, 1.76], [1.8, 1.08, 0.018], GLASS, "glass", { rotation: [-41.3, 0, 0] }),
	panel("vidrio-custodia", "Vidrio de custodia", 0.95, 0.014, [[1.14, 0.09], [1.14, 0.84], [1.38, 0.84], [2.02, 0.09]], GLASS, "glass", { ...both, rotation: [0, 0, TILT] }),
	p("limpiaparabrisas", "Limpiaparabrisas", "box", [0.36, 0.12, -0.945], [0.62, 0.018, 0.02], INK, "matte", { ...both, rotation: [0, 0, 5] }),
	p("parrilla", "Parrilla", "box", [0, -0.44, -2.29], [1.24, 0.15, 0.04], INK, "matte"),
	...[0, 1, 2].map((i) => p(`rejilla-${i}`, "Barra de la parrilla", "box", [0, -0.4 - i * 0.045, -2.315], [1.16, 0.014, 0.015], STEEL, "metal", { group: "parrilla" })),
	p("emblema", "Emblema", "cylinder", [0, -0.25, -2.32], [0.02, 0.1, 0.1], CREAM, "metal", { rotation: [0, 90, 0] }),
	p("marco-faro", "Marco de faro", "box", [0.85, -0.23, -2.305], [0.36, 0.22, 0.03], INK, "matte", { ...both, bevel: 0.02 }),
	lamp("faro", "Luz baja", [0.89, -0.22, -2.322], [0.22, 0.15, 0.03], LAMP, "head", both), lamp("faro-alta", "Luz alta", [0.62, -0.24, -2.322], [0.18, 0.12, 0.03], WHITE, "high", both),
	p("paragolpes-del", "Paragolpes delantero", "box", [0, -0.62, -2.32], [2.08, 0.18, 0.18], INK, "rubber", { bevel: 0.04 }), p("paragolpes-tra", "Paragolpes trasero", "box", [0, -0.62, 2.32], [2.08, 0.18, 0.18], INK, "rubber", { bevel: 0.04 }),
	p("marco-piloto", "Marco de luz trasera", "box", [0.86, -0.18, 2.305], [0.32, 0.38, 0.03], INK, "matte", { ...both, bevel: 0.02 }),
	lamp("piloto", "Luz trasera", [0.86, -0.07, 2.324], [0.26, 0.11, 0.03], RED, "tail", both), lamp("retro", "Luz de reversa", [0.86, -0.305, 2.324], [0.26, 0.06, 0.03], WHITE, "reverse", both),
	lamp("freno", "Luz de freno", [0.6, -0.07, 2.324], [0.16, 0.07, 0.02], RED, "brake", both), lamp("tercer-freno", "Tercera luz de freno", [0, 0.85, 1.45], [0.4, 0.03, 0.02], RED, "brake"),
	...SIDES.flatMap(([s, k, side, signal]) => [lamp(`giro-del-${k}`, `Direccional delantero ${side}`, [s * 0.88, -0.38, -2.322], [0.24, 0.06, 0.03], AMBER, signal), lamp(`giro-tra-${k}`, `Direccional trasero ${side}`, [s * 0.86, -0.2, 2.324], [0.26, 0.09, 0.03], AMBER, signal)]),
	p("patente-del", "Patente", "box", [0, -0.62, -2.418], [0.46, 0.11, 0.012], CREAM), p("patente-tra", "Patente", "box", [0, -0.36, 2.324], [0.46, 0.12, 0.012], CREAM), lamp("luz-patente", "Luz de patente", [0, -0.27, 2.325], [0.2, 0.02, 0.02], LAMP, "tail"),
	p("manija-porton", "Manija del portón", "box", [0, -0.05, 2.325], [0.3, 0.035, 0.03], INK, "matte"),
	bar("escape", "Caño de escape", [0.62, -0.73, 1.9], [0.62, -0.73, 2.42], 0.07, STEEL),
	...doors,
];

const cabin: VehiclePart[] = [
	...[["del", 0], ["tra", 0.62]].map(([k, z]) => p(`alfombrilla-${k}`, "Alfombrilla", "box", [0.5, -0.682, (z as number) - 0.42], [0.6, 0.014, k === "del" ? 0.66 : 0.4], SOFT, "matte", both)),
	p("butaca-base", "Base de la butaca", "box", [0.48, -0.645, 0], [0.4, 0.07, 0.42], INK, "matte", both),
	p("butaca", "Almohadón", "box", [0.48, -0.54, -0.02], [0.54, 0.14, 0.54], SOFT, "matte", { ...both, bevel: 0.05 }), p("butaca-centro", "Tapizado", "box", [0.48, -0.472, -0.03], [0.32, 0.01, 0.42], CREAM, "matte", both),
	p("respaldo", "Respaldo", "box", [0.48, -0.1, 0.19], [0.54, 0.76, 0.12], SOFT, "matte", { ...both, bevel: 0.05 }), p("respaldo-centro", "Tapizado del respaldo", "box", [0.48, -0.08, 0.128], [0.32, 0.56, 0.01], CREAM, "matte", both),
	bar("apoyacabezas-poste", "Poste del apoyacabezas", [0.48, 0.26, 0.23], [0.48, 0.42, 0.27], 0.03, STEEL, "metal", both), p("apoyacabezas", "Apoyacabezas", "box", [0.48, 0.5, 0.3], [0.3, 0.2, 0.09], SOFT, "matte", { ...both, bevel: 0.035 }),
	p("banco", "Banco trasero", "box", [0, -0.55, 0.9], [1.44, 0.15, 0.5], SOFT, "matte", { bevel: 0.05 }), p("banco-respaldo", "Respaldo trasero", "box", [0, -0.06, 1.12], [1.44, 0.82, 0.12], SOFT, "matte", { bevel: 0.05 }), p("banco-centro", "Tapizado trasero", "box", [0.42, -0.06, 1.057], [0.4, 0.6, 0.01], CREAM, "matte", both), p("banco-apoyacabezas", "Apoyacabezas trasero", "box", [0.48, 0.46, 1.27], [0.3, 0.18, 0.08], SOFT, "matte", { ...both, bevel: 0.03 }),
	p("consola", "Consola central", "box", [0, -0.55, -0.24], [0.17, 0.26, 0.94], INK, "matte", { bevel: 0.02 }), p("portavasos", "Portavasos", "tube", [0, -0.415, -0.24], [0.02, 0.1, 0.1], STEEL, "metal", { rotation: [0, 0, 90] }),
	bar("palanca-vara", "Palanca de cambios", [0, -0.42, -0.5], [0, -0.23, -0.47], 0.025, STEEL, "metal", { follows: "palanca" }), p("palanca-pomo", "Pomo", "sphere", [0, -0.21, -0.468], [0.065, 0.065, 0.065], INK, "matte", { follows: "palanca" }),
	bar("freno-mano-vara", "Freno de mano", [0, -0.42, 0.04], [0, -0.37, -0.12], 0.035, INK, "matte", { follows: "freno-mano" }), p("freno-mano-boton", "Botón del freno de mano", "box", [0, -0.367, -0.13], [0.02, 0.02, 0.02], RED, "matte", { follows: "freno-mano" }),
	panel("tablero", "Tablero", 0, 1.86, [[-0.96, -0.14], [-0.96, 0.07], [-0.72, 0.09], [-0.62, 0.03], [-0.62, -0.12]], INK, "matte", { bevel: 0.02 }), p("tablero-franja", "Franja del tablero", "box", [0.28, -0.03, -0.612], [0.92, 0.05, 0.012], CREAM, "matte"),
	strip("tira-tablero", "Tira de luz del tablero", [0.28, 0.004, -0.612], [1.2, 0.01, 0.012], LAMP), strip("tira-pies", "Luz de los pies", [0, -0.15, -0.66], [1.6, 0.01, 0.014], LAMP),
	p("cuadro", "Cuadro de instrumentos", "box", [DX, 0.14, -0.64], [0.54, 0.24, 0.07], INK, "matte", { bevel: 0.02 }), p("visera", "Visera del cuadro", "box", [DX, 0.265, -0.635], [0.56, 0.025, 0.14], INK, "matte", { bevel: 0.01 }),
	...gauge("velocidad", "Velocidad", [DX - 0.155, 0.165, -0.6], 0.15), ...gauge("vueltas", "Vueltas del motor", [DX + 0.155, 0.165, -0.6], 0.15), ...gauge("nafta", "Combustible", [DX - 0.035, 0.19, -0.6], 0.07), ...gauge("estado", "Estado del auto", [DX + 0.04, 0.19, -0.6], 0.07),
	...([["testigo-luces", "Testigo de luces", -0.045, "#7cf29a"], ["testigo-freno", "Testigo del freno de mano", 0, RED], ["testigo-motor", "Testigo de encendido", 0.045, AMBER]] as const).map(([id, name, x, color]) => p(id, name, "box", [DX + x, 0.125, -0.6], [0.022, 0.018, 0.012], color, "light", { follows: id })),
	...([["left", -0.065, AMBER], ["high", 0, "#6fb4ff"], ["right", 0.065, AMBER]] as const).map(([signal, x, color]) => lamp(`testigo-${signal}`, "Testigo", [DX + x, 0.094, -0.6], [0.024, 0.018, 0.012], color, signal, { bevel: 0 })),
	bar("columna", "Columna de dirección", [DX, 0.02, -0.66], [DX, 0.1, -0.47], 0.05, INK, "matte"), p("volante", "Volante", "tube", WHEEL, [0.03, 0.34, 0.34], INK, "rubber", { rotation: [24.2, 90, 0], follows: "steering" }), p("volante-rayo", "Rayos del volante", "box", WHEEL, [0.3, 0.032, 0.014], STEEL, "metal", { rotation: [-24.2, 0, 0], follows: "steering" }), p("volante-rayo-v", "Rayo inferior", "box", [DX, 0.046, -0.421], [0.032, 0.14, 0.014], STEEL, "metal", { rotation: [-24.2, 0, 0], follows: "steering" }),
	p("bocina", "Bocina", "cylinder", [DX, 0.118, -0.432], [0.024, 0.09, 0.09], CREAM, "matte", { rotation: [24.2, 90, 0], follows: "bocina" }),
	bar("llave-luces", "Llave de luces", [DX - 0.04, 0.09, -0.5], [DX - 0.22, 0.13, -0.5], 0.018, CREAM, "matte", { follows: "llave-luces" }), bar("llave-altas", "Llave de luces altas", [DX + 0.04, 0.09, -0.5], [DX + 0.22, 0.13, -0.5], 0.018, CREAM, "matte", { follows: "llave-altas" }),
	p("arranque", "Botón de arranque", "cylinder", [-0.13, -0.03, -0.602], [0.02, 0.06, 0.06], RED, "light", { rotation: [0, 90, 0], follows: "arranque" }), p("balizas", "Botón de balizas", "box", [0, 0.045, -0.625], [0.07, 0.045, 0.03], AMBER, "light", { follows: "balizas", rotation: [-30, 0, 0] }), p("abre-puerta", "Botón de la puerta", "box", [-0.84, -0.03, -0.605], [0.07, 0.04, 0.02], CREAM, "matte", { follows: "abre-puerta" }),
	p("radio", "Radio", "box", [0.02, -0.09, -0.612], [0.24, 0.05, 0.012], DIAL, "matte"), ...[-0.32, 0.32].map((x, i) => p(`aireador-${i}`, "Salida de aire", "box", [0.5 + x * 0.9, 0.0, -0.615], [0.16, 0.05, 0.02], DIAL, "matte", { bevel: 0.01 })), p("guantera", "Guantera", "box", [0.5, -0.085, -0.612], [0.46, 0.055, 0.012], SOFT, "matte"),
	...([["acelerador", "Acelerador", -0.36, 0.07, 0.17], ["freno", "Freno", -0.5, 0.11, 0.1]] as const).flatMap(([id, name, x, w, h]) => [p(`pedal-${id}`, name, "box", [x, -0.54, -0.76], [w, h, 0.02], STEEL, "metal", { rotation: [-22, 0, 0], follows: `pedal-${id}` }), bar(`pedal-brazo-${id}`, "Brazo del pedal", [x, -0.5, -0.78], [x, -0.36, -0.84], 0.018, STEEL, "metal", { follows: `pedal-${id}` })]),
	p("apoyapie", "Apoyapié", "box", [-0.66, -0.58, -0.77], [0.1, 0.18, 0.03], INK, "rubber", { rotation: [-30, 0, 0] }),
	p("retrovisor", "Espejo interior", "box", [0, 0.75, -0.49], [0.26, 0.08, 0.03], INK, "matte", { bevel: 0.015 }), p("retrovisor-cristal", "Cristal", "box", [0, 0.75, -0.472], [0.23, 0.06, 0.006], STEEL, "metal"), bar("retrovisor-brazo", "Brazo del espejo", [0, 0.78, -0.5], [0, 0.86, -0.46], 0.018, INK, "matte"),
	p("parasol", "Parasol", "box", [0.48, 0.85, -0.38], [0.46, 0.014, 0.16], CREAM, "matte", { ...both, rotation: [-6, 0, 0] }), lamp("plafon", "Luz interior", [0, 0.857, 0.1], [0.2, 0.014, 0.12], LAMP, "cabin"),
];

const press = (id: string, name: string, use: string, source: string, axis: string, pivot: Vec3, to: number) => ({ id, name, use, source, motion: "turn", axis, pivot, from: 0, to });
const glow = (id: string, name: string, source: string, x: number) => ({ id, name, source, motion: "glow", axis: "x", pivot: [DX + x, 0.125, -0.6], from: 0.1, to: 2 });
const beam = (id: string, signal: string, x: number, z: number, more: object) => ({ id, signal, position: [x, -0.22, z], yaw: 0, pitch: -6, color: "#fff2d6", intensity: 60, range: 46, angle: 32, ...more });
const base = familyProfiles("wheeled").find((x) => x.id === "arcade")!;
const wheel = (id: string, x: number, z: number, front: boolean) => ({ id, position: [x, -0.58, z], radius: 0.37, width: 0.25, steer: front, drive: front, handbrake: !front, style: "road", color: STEEL });

/** The reference for cabins: everything in it shows or does something real. */
export const CAR_TEMPLATE: VehicleTemplate = {
	id: "auto", name: "Compacto", hint: "Un hatchback de ciudad para llevar a cuatro", drawing: '<circle cx="23" cy="35" r="7"/><circle cx="73" cy="35" r="7"/><path d="M9 34V23l13-3 10-11h28l12 11 14 4v10M33 10l-5 11h39M48 10v11"/>',
	logic: { ...base.drive, jumpForce: 0, maxConsumableUse: 240, consumableUse: 240 },
	definition: normalizeVehicle({
		name: "Compacto", controller: "wheeled", profile: "arcade", size: [2.2, 1.9, 4.8], look: { kind: "parts", parts: [...body, ...cabin] }, chassis: { center: [0, 0.1, 0], size: [1.96, 1.68, 4.6] },
		handling: { ...DEFAULT_HANDLING, ...base.handling, mass: 1050, centerOfMass: [0, -0.52, 0] },
		wheels: [wheel("del-izq", -0.9, -1.5, true), wheel("del-der", 0.9, -1.5, true), wheel("tra-izq", -0.9, 1.5, false), wheel("tra-der", 0.9, 1.5, false)],
		seats: [
			{ id: "driver", position: [DX, -0.36, 0], pose: "sit", body: { handL: [DX - 0.155, 0.14, -0.44], handR: [DX + 0.155, 0.14, -0.44], footL: [-0.62, -0.555, -0.58], footR: [-0.36, -0.555, -0.6], grip: WHEEL } },
			{ id: "passenger", position: [0.48, -0.36, 0], pose: "sit", body: { footL: [0.37, -0.555, -0.58], footR: [0.59, -0.555, -0.58] } },
			...[-0.48, 0.48].map((x, i) => ({ id: `passenger${i + 2}`, position: [x, -0.36, 0.92], pose: "sit", body: { footL: [x - 0.11, -0.555, 0.44], footR: [x + 0.11, -0.555, 0.44] } })),
		],
		doors: SIDES.flatMap(([s, k, side], i) => [{ id: `puerta-del-${k}`, name: `Puerta delantera ${side}`, hinge: [s, 0, -0.92], axis: "y", angle: s * 62, seat: i ? "passenger" : "driver" }, { id: `puerta-tra-${k}`, name: `Puerta trasera ${side}`, hinge: [s, 0, 0.42], axis: "y", angle: s * 62, seat: i ? "passenger3" : "passenger2" }]),
		lights: [beam("baja-izq", "head", -0.89, -2.4, {}), beam("baja-der", "head", 0.89, -2.4, {}), beam("alta-izq", "high", -0.62, -2.4, { pitch: -1.5, intensity: 80, range: 80, angle: 22, color: "#eef4ff" }), beam("alta-der", "high", 0.62, -2.4, { pitch: -1.5, intensity: 80, range: 80, angle: 22, color: "#eef4ff" }), beam("marcha-atras", "reverse", 0, 2.42, { yaw: 180, pitch: -12, intensity: 14, range: 12, angle: 45, color: "#eef6ff" }), { ...cabinLight({ seats: [] }), position: [0, 0.8, 0.12] as Vec3 }],
		links: [
			needle("velocidad", "Velocímetro", "speed", [DX - 0.155, 0.165, -0.6]), needle("vueltas", "Cuentavueltas", "revs", [DX + 0.155, 0.165, -0.6]), needle("nafta", "Combustible", "fuel", [DX - 0.035, 0.19, -0.6]), needle("estado", "Estado del auto", "durability", [DX + 0.04, 0.19, -0.6]),
			{ id: "pedal-acelerador", name: "Acelerador", source: "throttle", motion: "turn", axis: "x", pivot: [-0.36, -0.36, -0.84], from: 0, to: 14 }, { id: "pedal-freno", name: "Freno", source: "brake", motion: "turn", axis: "x", pivot: [-0.5, -0.36, -0.84], from: 0, to: 14 },
			{ id: "palanca", name: "Palanca de cambios", source: "speed", motion: "turn", axis: "x", pivot: [0, -0.42, -0.5], from: -14, to: 10, min: -1, max: 1 },
			press("freno-mano", "Freno de mano", "parking", "handbrake", "x", [0, -0.42, 0.04], 26), press("llave-luces", "Llave de luces", "lights", "lights", "z", [DX - 0.04, 0.09, -0.5], 16), press("llave-altas", "Luces altas", "high", "steering", "z", [DX + 0.04, 0.09, -0.5], 0), press("arranque", "Arranque", "engine", "engine", "z", [-0.13, -0.03, -0.602], 40), press("balizas", "Balizas", "hazard", "steering", "z", [0, 0.045, -0.625], 0), press("bocina", "Bocina", "horn", "steering", "z", [DX, 0.118, -0.432], 0), press("abre-puerta", "Puerta del conductor", "door", "steering", "z", [-0.84, -0.03, -0.605], 0),
			glow("testigo-luces", "Testigo de luces", "lights", -0.045), glow("testigo-freno", "Testigo del freno de mano", "handbrake", 0), glow("testigo-motor", "Testigo de encendido", "engine", 0.045),
		],
		cameras: [
			{ id: "seguimiento", name: "Seguimiento", kind: "chase", position: [0, 1.7, 7.4], pitch: -10, yaw: 0, fov: 70 }, { id: "cabina", name: "Cabina", kind: "mount", position: [DX, 0.57, 0.02], pitch: -13, yaw: 0, fov: 82, seat: "driver" },
			{ id: "acompanante", name: "Acompañante", kind: "mount", position: [0.48, 0.56, 0.02], pitch: -10, yaw: 0, fov: 82, seat: "passenger" }, { id: "atras", name: "Asiento trasero", kind: "mount", position: [0, 0.56, 0.86], pitch: -9, yaw: 0, fov: 84 }, { id: "capo", name: "Capó", kind: "mount", position: [0, 0.32, -1.3], pitch: -5, yaw: 0, fov: 78 },
		],
		feel: { camera: 0.5, impacts: 0.5, dust: true, sound: "car", soundPitch: 1 },
	}),
};
