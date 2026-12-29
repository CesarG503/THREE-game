import type { VehicleTemplate } from "./vehicleTemplates";
import { part as p, bar, guard } from "./partKit";
import { DEFAULT_HANDLING, familyProfiles, normalizeVehicle, type Vec3, type VehiclePart } from "../../../server/shared/vehicleContract";

const ink = "#27343b", cream = "#f4e6c8", glass = "#8fd5df", red = "#f15b4c", amber = "#ffb02e", light = "#fff2c6", metal = "#b7c9c9", yellow = "#f0b429", green = "#4f8f7a", white = "#f7fbff";
const seat = (x: number, y: number, z: number, id: string): VehiclePart[] => [p(`almohadon-${id}`, "Almohadón", "box", [x, y - 0.08, z], [0.5, 0.16, 0.5], ink, "matte", { mirror: true, bevel: 0.05 }), p(`respaldo-${id}`, "Respaldo", "box", [x, y + 0.28, z + 0.28], [0.5, 0.72, 0.12], ink, "matte", { mirror: true, bevel: 0.05 })];
const lamp = (id: string, name: string, position: Vec3, size: Vec3, color: string, signal: VehiclePart["signal"], mirror = false) => p(id, name, "box", position, size, color, "light", { signal, bevel: 0.015, ...(mirror ? { mirror: true } : {}) });
const beams = (x: number, y: number, z: number) => [-1, 1].map((s) => ({ id: s < 0 ? "faro-izq" : "faro-der", signal: "head", position: [s * x, y, z], yaw: 0, pitch: -7, color: "#fff2d6", intensity: 60, range: 46, angle: 30 }));
const turnLamps = (x: number, y: number, z: number, end: "del" | "tra") => ([[-1, "left", "izquierda"], [1, "right", "derecha"]] as const).map(([s, signal, name]) => lamp(`giro-${end}-${signal}`, `Direccional ${name}`, [s * x, y, z], [0.16, 0.14, 0.04], amber, signal));

const crawler: VehiclePart[] = [
	p("casco", "Casco", "profile", [0, -0.42, 0], [1.56, 0.62, 4.5], yellow, "paint", { points: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], bevel: 0.05 }),
	p("panza", "Protector inferior", "box", [0, -0.75, 0], [1.4, 0.06, 4.1], ink, "metal", { bevel: 0.02 }),
	p("guardabarro", "Guardabarro", "box", [1.03, -0.36, 0], [0.56, 0.07, 4.66], yellow, "paint", { mirror: true, bevel: 0.03 }),
	p("filo", "Filo del guardabarro", "box", [1.29, -0.42, 0], [0.04, 0.1, 4.66], ink, "matte", { mirror: true }),
	p("capo", "Tapa del motor", "box", [0, 0.06, -1.72], [1.5, 0.42, 1.06], yellow, "paint", { bevel: 0.09 }),
	p("franja", "Franja", "box", [0, 0.28, -1.72], [0.22, 0.02, 0.95], ink, "matte"),
	...[-0.22, -0.06, 0.1].map((y, i) => p(`rejilla-${i}`, "Rejilla", "box", [0, y, -2.27], [0.86, 0.07, 0.03], ink, "matte")),
	p("piso", "Piso de la cabina", "box", [0, -0.08, -0.35], [1.5, 0.08, 1.7], ink, "matte"),
	p("pared", "Costado de la cabina", "box", [0.76, 0.14, -0.35], [0.06, 0.42, 1.7], yellow, "paint", { mirror: true, bevel: 0.02 }),
	p("fondo", "Fondo de la cabina", "box", [0, 0.54, 0.5], [1.5, 1.2, 0.06], yellow, "paint", { bevel: 0.02 }),
	p("techo", "Techo", "box", [0, 1.18, -0.35], [1.62, 0.1, 1.86], cream, "paint", { bevel: 0.05 }),
	...([[-1.17, "delantero"], [0.47, "trasero"]] as const).map(([z, name], i) => bar(`parante-${i}`, `Parante ${name}`, [0.74, 0.34, z], [0.74, 1.15, z + (i ? 0 : 0.14)], 0.08, ink, "metal", { mirror: true })),
	p("parabrisas", "Parabrisas", "box", [0, 0.74, -1.12], [1.4, 0.8, 0.025], glass, "glass", { rotation: [10, 0, 0] }),
	p("ventana", "Ventana", "box", [0.77, 0.74, -0.33], [0.02, 0.78, 1.5], glass, "glass", { mirror: true }),
	p("escotilla", "Escotilla", "cylinder", [-0.36, 1.26, -0.2], [0.06, 0.6, 0.6], ink, "metal", { rotation: [0, 0, 90], follows: "escotilla" }),
	p("manija", "Manija de la escotilla", "tube", [-0.36, 1.31, -0.34], [0.03, 0.18, 0.18], metal, "metal", { rotation: [0, 90, 0], follows: "escotilla" }),
	p("tablero", "Tablero", "box", [0, 0.2, -0.98], [1.4, 0.2, 0.24], ink, "matte", { bevel: 0.03 }),
	p("reloj", "Velocímetro", "cylinder", [-0.36, 0.24, -0.855], [0.02, 0.17, 0.17], cream, "matte", { rotation: [0, 90, 0] }),
	p("aguja", "Aguja de velocidad", "box", [-0.36, 0.268, -0.838], [0.012, 0.065, 0.008], red, "paint", { follows: "velocidad" }),
	bar("palanca-izq", "Palanca izquierda", [-0.5, 0, -0.7], [-0.5, 0.26, -0.74], 0.035, metal, "metal", { follows: "mando-izq" }), p("pomo-izq", "Pomo izquierdo", "sphere", [-0.5, 0.28, -0.74], [0.08, 0.08, 0.08], ink, "rubber", { follows: "mando-izq" }),
	bar("palanca-der", "Palanca derecha", [-0.22, 0, -0.7], [-0.22, 0.26, -0.74], 0.035, metal, "metal", { follows: "mando-der" }), p("pomo-der", "Pomo derecho", "sphere", [-0.22, 0.28, -0.74], [0.08, 0.08, 0.08], ink, "rubber", { follows: "mando-der" }),
	...seat(0.36, 0.06, -0.12, "cabina"),
	p("caja-piso", "Piso de carga", "box", [0, -0.03, 1.42], [2.1, 0.1, 1.72], green, "paint", { bevel: 0.02 }),
	p("caja-lado", "Baranda de carga", "box", [1.02, 0.2, 1.42], [0.07, 0.4, 1.72], green, "paint", { mirror: true, bevel: 0.02 }),
	p("caja-frente", "Frente de carga", "box", [0, 0.2, 0.6], [2.04, 0.4, 0.07], green, "paint", { bevel: 0.02 }), p("caja-tapa", "Tapa trasera", "box", [0, 0.2, 2.24], [2.04, 0.4, 0.07], green, "paint", { bevel: 0.02 }),
	...[0.95, 1.42, 1.89].map((z, i) => p(`costilla-${i}`, "Refuerzo", "box", [1.07, 0.2, z], [0.05, 0.42, 0.08], ink, "metal", { mirror: true })),
	bar("escape", "Escape", [0.55, 0.2, -1.5], [0.55, 0.92, -1.5], 0.11, metal), p("escape-boca", "Boca del escape", "cylinder", [0.55, 0.95, -1.5], [0.12, 0.15, 0.15], ink, "metal", { rotation: [0, 0, 90] }),
	p("gancho", "Gancho", "tube", [0, -0.5, 2.3], [0.06, 0.2, 0.2], metal, "metal", { rotation: [0, 90, 0] }),
	lamp("faro", "Faro", [0.58, 0.08, -2.26], [0.24, 0.18, 0.05], light, "head", true), lamp("piloto", "Luz trasera", [0.68, -0.22, 2.27], [0.22, 0.12, 0.04], red, "tail", true), lamp("retro", "Luz de reversa", [0.4, -0.22, 2.27], [0.16, 0.12, 0.04], white, "reverse", true),
	...turnLamps(0.62, -0.1, -2.27, "del"), ...turnLamps(0.92, -0.22, 2.27, "tra"),
	p("baliza-base", "Base de la baliza", "cylinder", [0.45, 1.25, 0.2], [0.05, 0.2, 0.2], ink, "metal", { rotation: [0, 0, 90] }), p("baliza", "Baliza", "sphere", [0.45, 1.32, 0.2], [0.16, 0.18, 0.16], amber, "light", { signal: "beacon" }), p("plafon", "Luz de cabina", "box", [0, 1.115, -0.4], [0.3, 0.03, 0.12], light, "light", { signal: "cabin" }),
];
const truck: VehiclePart[] = [
	p("larguero", "Larguero", "box", [0.42, -0.62, 0.35], [0.16, 0.2, 5.8], ink, "metal", { mirror: true, bevel: 0.02 }),
	p("cabina-baja", "Cabina", "box", [0, -0.24, -2.35], [2.16, 0.6, 1.72], red, "paint", { bevel: 0.08 }),
	p("frente", "Frente", "box", [0, 0.12, -3.14], [2.06, 0.3, 0.12], red, "paint", { bevel: 0.04 }),
	p("costado", "Panel trasero de cabina", "box", [1.05, 0.66, -1.66], [0.06, 1.24, 0.34], red, "paint", { mirror: true, bevel: 0.02 }),
	p("fondo", "Fondo de cabina", "box", [0, 0.6, -1.5], [2.12, 1.4, 0.06], red, "paint", { bevel: 0.02 }),
	p("puerta-der", "Puerta del acompañante", "box", [1.07, 0.24, -2.36], [0.06, 0.44, 1.04], red, "paint", { bevel: 0.02 }), p("puerta-izq", "Puerta del conductor", "box", [-1.07, 0.24, -2.36], [0.06, 0.44, 1.04], red, "paint", { bevel: 0.02, follows: "puerta-conductor" }),
	p("vidrio-der", "Ventana del acompañante", "box", [1.06, 0.8, -2.36], [0.02, 0.66, 1.0], glass, "glass"), p("vidrio-izq", "Ventana del conductor", "box", [-1.06, 0.8, -2.36], [0.02, 0.66, 1.0], glass, "glass", { follows: "puerta-conductor" }),
	p("manija-der", "Manija derecha", "box", [1.115, 0.34, -2.0], [0.03, 0.04, 0.2], ink, "matte"), p("manija-izq", "Manija del conductor", "box", [-1.115, 0.34, -2.0], [0.03, 0.04, 0.2], ink, "matte", { follows: "puerta-conductor" }),
	bar("parante", "Parante delantero", [1.03, 0.2, -3.06], [1.0, 1.2, -2.84], 0.09, ink, "metal", { mirror: true }),
	p("parabrisas", "Parabrisas", "box", [0, 0.74, -2.96], [2.0, 0.94, 0.03], glass, "glass", { rotation: [12, 0, 0] }), p("techo", "Techo", "box", [0, 1.27, -2.2], [2.12, 0.12, 1.5], red, "paint", { bevel: 0.05 }), p("visera", "Visera", "box", [0, 1.22, -3.0], [2.0, 0.05, 0.28], ink, "matte", { rotation: [-14, 0, 0] }),
	p("parrilla", "Parrilla", "box", [0, -0.2, -3.225], [1.2, 0.36, 0.03], ink, "matte"), ...[-0.3, -0.2, -0.1].map((y, i) => p(`aleta-${i}`, "Aleta", "box", [0, y, -3.245], [1.14, 0.035, 0.02], metal, "metal")),
	p("paragolpes", "Paragolpes", "box", [0, -0.62, -3.2], [2.2, 0.24, 0.2], cream, "paint", { bevel: 0.04 }), p("estribo", "Estribo", "box", [1.02, -0.66, -1.72], [0.24, 0.06, 0.5], metal, "metal", { mirror: true }),
	p("tablero", "Tablero", "box", [0, 0.2, -2.88], [2.0, 0.24, 0.3], ink, "matte", { bevel: 0.03 }), p("volante", "Volante", "tube", [-0.55, 0.36, -2.6], [0.04, 0.44, 0.44], ink, "rubber", { rotation: [35, 90, 0], follows: "steering" }),
	p("reloj", "Velocímetro", "cylinder", [-0.72, 0.3, -2.725], [0.02, 0.15, 0.15], cream, "matte", { rotation: [0, 90, 0] }), p("aguja", "Aguja de velocidad", "box", [-0.72, 0.325, -2.708], [0.01, 0.055, 0.008], red, "paint", { follows: "velocidad" }),
	p("reloj-nafta", "Reloj de combustible", "cylinder", [-0.38, 0.3, -2.725], [0.02, 0.15, 0.15], cream, "matte", { rotation: [0, 90, 0] }), p("aguja-nafta", "Aguja de combustible", "box", [-0.38, 0.325, -2.708], [0.01, 0.055, 0.008], ink, "paint", { follows: "nafta" }),
	...seat(0.55, 0.12, -2.05, "cabina"),
	p("caja", "Caja de carga", "box", [0, 0.42, 0.95], [2.2, 1.74, 4.5], cream, "paint", { bevel: 0.05 }), p("caja-zocalo", "Zócalo de la caja", "box", [0, -0.48, 0.95], [2.24, 0.12, 4.54], ink, "matte", { bevel: 0.02 }), p("caja-franja", "Franja de la caja", "box", [1.108, 0.36, 0.95], [0.012, 0.3, 4.3], red, "paint", { mirror: true }),
	...[-0.9, 0.95, 2.8].map((z, i) => p(`junta-${i}`, "Junta", "box", [1.11, 0.42, z], [0.02, 1.62, 0.05], metal, "metal", { mirror: true })), p("porton", "Portón", "box", [0.54, 0.42, 3.215], [1.04, 1.58, 0.03], cream, "paint", { mirror: true, bevel: 0.01 }), bar("traba", "Traba del portón", [0.12, -0.3, 3.25], [0.12, 1.14, 3.25], 0.035, metal, "metal", { mirror: true }),
	p("tanque", "Tanque", "cylinder", [0.9, -0.72, -0.72], [0.9, 0.42, 0.42], metal, "metal", { rotation: [0, 90, 0], mirror: true }),
	p("guardabarro-del", "Guardabarro delantero", "profile", [1.0, -0.87, -2.35], [0.3, 1.24, 1.24], ink, "rubber", { mirror: true, points: guard(10, 170, 0.05) }), ...[1.2, 2.3].map((z, i) => p(`guardabarro-${i}`, "Guardabarro trasero", "profile", [0.95, -0.87, z], [0.4, 1.16, 1.16], ink, "rubber", { mirror: true, points: guard(25, 155, 0.05) })),
	p("espejo", "Espejo", "box", [1.2, 0.72, -2.95], [0.08, 0.36, 0.16], ink, "matte", { mirror: true, bevel: 0.02 }), bar("espejo-brazo", "Brazo del espejo", [1.02, 0.72, -2.95], [1.2, 0.72, -2.95], 0.03, ink, "metal", { mirror: true }),
	lamp("faro", "Faro", [0.8, -0.2, -3.235], [0.32, 0.22, 0.04], light, "head", true), lamp("piloto", "Luz trasera", [0.86, -0.56, 3.24], [0.24, 0.12, 0.04], red, "tail", true), lamp("retro", "Luz de reversa", [0.56, -0.56, 3.24], [0.16, 0.12, 0.04], white, "reverse", true),
	...turnLamps(1.0, 0.0, -3.23, "del"), ...turnLamps(1.06, -0.56, 3.24, "tra"), p("plafon", "Luz de cabina", "box", [0, 1.2, -2.2], [0.3, 0.03, 0.14], light, "light", { signal: "cabin" }),
	...[-0.6, 0, 0.6].map((x, i) => p(`galibo-${i}`, "Luz de gálibo", "box", [x, 1.34, -2.86], [0.14, 0.05, 0.08], amber, "light", { signal: "nav" })),
];
const drive = (c: "tracked" | "wheeled", id: string) => familyProfiles(c).find((x) => x.id === id)!;
const needle = (id: string, name: string, pivot: Vec3, source: string, from: number, to: number) => ({ id, name, source, motion: "turn", axis: "z", pivot, from, to });
const feel = (soundPitch: number) => ({ camera: 0.4, impacts: 0.6, dust: true, sound: "heavy", soundPitch });
const T = drive("tracked", "arcade"), R = drive("wheeled", "arcade");
export const HEAVY_TEMPLATES: readonly VehicleTemplate[] = [
	{ id: "oruga", name: "Oruga de carga", hint: "Gira en el lugar y pasa por donde las ruedas se quedan", drawing: '<rect x="8" y="30" width="80" height="13" rx="6.5"/><circle cx="17" cy="36.5" r="3"/><circle cx="33" cy="36.5" r="3"/><circle cx="48" cy="36.5" r="3"/><circle cx="63" cy="36.5" r="3"/><circle cx="79" cy="36.5" r="3"/><path d="M12 30v-9h16V9h22v21M50 21h35v9M28 15h22"/>',
		logic: { ...T.drive, jumpForce: 0, maxConsumableUse: 300, consumableUse: 300 },
		definition: normalizeVehicle({ v: 3, name: "Oruga de carga", controller: "tracked", profile: "arcade", size: [2.6, 2.5, 4.8], look: { kind: "parts", parts: crawler }, chassis: { center: [0, 0.18, 0], size: [2.1, 1.66, 4.5] },
			handling: { ...DEFAULT_HANDLING, ...T.handling, mass: 3200, centerOfMass: [0, -0.55, 0.05] }, tracks: { width: 0.48, color: "#5d666d", style: "link", ...T.tracks },
			wheels: ([[-1, "izq"], [1, "der"]] as const).flatMap(([s, side]) => [-1.9, -0.95, 0, 0.95, 1.9].map((z, i) => ({ id: `rodillo-${side}-${i + 1}`, position: [s * 1.03, -0.78, z], radius: 0.3, width: 0.42, style: "road", color: metal }))),
			seats: [{ id: "driver", position: [-0.36, 0.06, -0.12], pose: "sit", body: { scale: 0.78 } }, { id: "passenger", position: [0.36, 0.06, -0.12], pose: "sit", body: { scale: 0.78 } }], doors: [{ id: "escotilla", name: "Escotilla", hinge: [-0.36, 1.24, 0.12], axis: "x", angle: 105, seat: "driver" }], lights: beams(0.58, 0.08, -2.34),
			links: [needle("velocidad", "Velocímetro", [-0.36, 0.24, -0.838], "speed", 120, -120), { id: "mando-izq", name: "Palanca izquierda", source: "steering", motion: "turn", axis: "x", pivot: [-0.5, 0, -0.7], from: -18, to: 18 }, { id: "mando-der", name: "Palanca derecha", source: "steering", motion: "turn", axis: "x", pivot: [-0.22, 0, -0.7], from: 18, to: -18 }],
			cameras: [{ id: "seguimiento", name: "Seguimiento", kind: "chase", position: [0, 1.7, 8], pitch: -13, yaw: 0, fov: 68 }, { id: "cabina", name: "Cabina", kind: "mount", position: [-0.36, 0.84, -0.18], pitch: -8, yaw: 0, fov: 82, seat: "driver" }, { id: "oruga", name: "Oruga", kind: "mount", position: [-2.5, -0.35, 2], pitch: -6, yaw: -32, fov: 62 }], feel: feel(0.95) }) },
	{ id: "camion", name: "Camión de tres ejes", hint: "Seis ruedas: dobla con las de adelante y empuja con las cuatro de atrás", drawing: '<circle cx="19" cy="37" r="6"/><circle cx="63" cy="37" r="6"/><circle cx="78" cy="37" r="6"/><path d="M8 35V21l5-10h14v24M13 21h14M30 9h58v24H30zM25 36h31M70 37h1M85 36h3"/>',
		logic: { ...R.drive, maxSpeed: 22, acceleration: 10, braking: 14, reverseSpeed: 5, jumpForce: 0, maxConsumableUse: 400, consumableUse: 400 },
		definition: normalizeVehicle({ name: "Camión de tres ejes", controller: "wheeled", profile: "custom", size: [2.4, 2.7, 6.6], look: { kind: "parts", parts: truck }, chassis: { center: [0, 0.28, 0], size: [2.1, 1.96, 6.3] }, handling: { ...DEFAULT_HANDLING, ...R.handling, mass: 5200, centerOfMass: [0, -0.75, 0.1], steerAngle: 38, steerResponse: 5, springHz: 1.8, antiRoll: 0.8, stability: 0.7 },
			wheels: [[-2.35, true], [1.2, false], [2.3, false]].flatMap(([z, front], i) => [-1, 1].map((s) => ({ id: `eje-${i + 1}-${s < 0 ? "izq" : "der"}`, position: [s * 0.95, -0.87, z], radius: 0.48, width: front ? 0.3 : 0.42, steer: front, drive: !front, handbrake: !front, style: "road", color: metal, ...(front ? {} : { suspension: { springHz: 2.1 } }) }))),
			seats: [{ id: "driver", position: [-0.55, 0.12, -2.05], pose: "sit", body: { scale: 0.85 } }, { id: "passenger", position: [0.55, 0.12, -2.05], pose: "sit", body: { scale: 0.85 } }], doors: [{ id: "puerta-conductor", name: "Puerta del conductor", hinge: [-1.07, 0.2, -2.88], axis: "y", angle: -62, seat: "driver" }], lights: beams(0.8, -0.2, -3.32),
			links: [needle("velocidad", "Velocímetro", [-0.72, 0.3, -2.708], "speed", 120, -120), needle("nafta", "Combustible", [-0.38, 0.3, -2.708], "fuel", 60, -60)],
			cameras: [{ id: "seguimiento", name: "Seguimiento", kind: "chase", position: [0, 2, 10], pitch: -11, yaw: 0, fov: 68 }, { id: "cabina", name: "Cabina", kind: "mount", position: [-0.55, 0.9, -2.11], pitch: -6, yaw: 0, fov: 82, seat: "driver" }, { id: "eje", name: "Ejes traseros", kind: "mount", position: [-2.7, -0.4, 3.4], pitch: -4, yaw: -34, fov: 60 }], feel: feel(1.15) }) },
];
