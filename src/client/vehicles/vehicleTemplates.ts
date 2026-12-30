import { GEARED, usualGearbox } from "../../../server/shared/vehicleGearbox";
import { CRAFT_TEMPLATES } from "./craftTemplates";
import { HEAVY_TEMPLATES } from "./heavyTemplates";
import { WONDER_TEMPLATES } from "./wonderTemplates";
import { bar, guard, part } from "./partKit";
import { withLife } from "./riderLife";
import { DEFAULT_HANDLING, normalizeVehicle, VEHICLE_PROFILES, type VehicleDefinition, type VehiclePart, type VehicleWheel, type Vec3 } from "../../../server/shared/vehicleContract";

/** What a vehicle starts from. Everything here is made of the same parts anybody can edit in the Studio. */
export interface VehicleTemplate { id: string; name: string; hint: string; /** Lines of its icon, in a 96 by 48 box. */ drawing: string; definition: VehicleDefinition; logic: Record<string, any> }

const feel = { camera: 0.5, impacts: 0.5, dust: true, soundPitch: 1 };

const RED = "#d8432f", INK = "#1d2126", STEEL = "#aab4ba", CREAM = "#f0e3c4", LEATHER = "#7a4a2b", GLOW = "#fff3cf";
const cafe: VehiclePart[] = [
	part("deposito", "Depósito", "profile", [0, 0.2, -0.24], [0.3, 0.3, 0.68], RED, "paint", { points: [[-0.5, -0.2], [-0.48, 0.28], [-0.3, 0.5], [0.12, 0.44], [0.5, -0.02], [0.5, -0.42], [-0.2, -0.5]] }),
	part("deposito-lados", "Laterales del depósito", "box", [0.16, 0.2, -0.28], [0.06, 0.18, 0.44], RED, "paint", { mirror: true, bevel: 0.025 }),
	part("franja", "Franja", "box", [0, 0.35, -0.26], [0.08, 0.02, 0.36], CREAM),
	part("asiento", "Asiento", "box", [0, 0.17, 0.36], [0.27, 0.1, 0.56], LEATHER, "matte", { bevel: 0.035 }),
	part("colin", "Colín", "profile", [0, 0.22, 0.76], [0.25, 0.22, 0.36], RED, "paint", { points: [[-0.5, -0.5], [-0.5, 0.2], [-0.2, 0.5], [0.25, 0.3], [0.5, -0.15], [0.3, -0.5]] }),
	part("piloto", "Luz trasera", "box", [0, 0.22, 0.945], [0.13, 0.05, 0.03], "#ff4a35", "light", { signal: "tail" }),
	bar("viga", "Viga", [0, 0.12, -0.52], [0, 0.06, 0.6], 0.09, INK),
	bar("cuna", "Cuna", [0.07, 0.1, -0.52], [0.09, -0.33, -0.16], 0.075, INK, "metal", { mirror: true }),
	bar("basculante", "Basculante", [0.11, -0.27, 0.16], [0.12, -0.315, 0.8], 0.06, STEEL, "metal", { mirror: true }),
	bar("amortiguador", "Amortiguador", [0.13, 0.1, 0.52], [0.13, -0.24, 0.7], 0.07, CREAM, "metal", { mirror: true }),
	part("motor", "Motor", "box", [0, -0.24, 0.03], [0.3, 0.26, 0.38], INK, "metal", { bevel: 0.04 }),
	part("tapa-motor", "Tapa del motor", "cylinder", [0.16, -0.25, 0.06], [0.06, 0.2, 0.2], STEEL, "metal", { mirror: true }),
	...[0, 1, 2, 3].map((i) => part(`aleta-${i}`, "Aleta", "box", [0, -0.08 + i * 0.045, -0.06], [0.27 - i * 0.02, 0.02, 0.26], STEEL, "metal", { group: "cilindro" })),
	part("cilindro", "Cilindro", "box", [0, -0.02, -0.06], [0.18, 0.2, 0.18], INK, "metal", { group: "cilindro" }),
	bar("codo", "Colector", [0.13, -0.05, -0.2], [0.17, -0.38, -0.04], 0.055, STEEL),
	bar("escape", "Escape", [0.17, -0.38, -0.06], [0.2, -0.3, 0.72], 0.085, STEEL),
	part("estribo", "Estribo", "cylinder", [0.24, -0.3, 0.2], [0.14, 0.035, 0.035], INK, "rubber", { mirror: true }),
	bar("horquilla", "Horquilla", [0.105, -0.315, -0.82], [0.105, 0.36, -0.56], 0.055, STEEL, "metal", { mirror: true, follows: "steering" }),
	part("tija", "Tija", "box", [0, 0.33, -0.57], [0.27, 0.04, 0.09], INK, "metal", { follows: "steering" }),
	part("semimanillar", "Semimanillar", "cylinder", [0.24, 0.35, -0.54], [0.24, 0.035, 0.035], STEEL, "metal", { mirror: true, follows: "steering", rotation: [0, -12, 0] }),
	part("puno", "Puño", "cylinder", [0.36, 0.35, -0.515], [0.12, 0.05, 0.05], INK, "rubber", { mirror: true, follows: "steering", rotation: [0, -12, 0] }),
	part("faro", "Faro", "lathe", [0, 0.2, -0.78], [0.18, 0.25, 0.25], INK, "paint", { follows: "steering", rotation: [0, 90, 0], points: [[0, -0.5], [0.3, -0.4], [0.48, 0.1], [0.5, 0.5], [0, 0.5]] }),
	part("lente", "Luz delantera", "cylinder", [0, 0.2, -0.875], [0.02, 0.21, 0.21], GLOW, "light", { signal: "head", follows: "steering", rotation: [0, 90, 0] }),
	part("guardabarros", "Guardabarros delantero", "profile", [0, -0.315, -0.82], [0.17, 0.74, 0.74], RED, "paint", { follows: "steering", points: guard(20, 120, 0.035) }),
];

cafe.push(
 part("aro-faro", "Aro del faro", "tube", [0,0.2,-0.89], [0.025,0.25,0.25], STEEL,"metal", {rotation:[0,90,0],follows:"steering"}),
 ...[-0.82,0.8].map((z,i)=>part(`aro-llanta-${i}`,"Relieve de llanta","tube",[0.085,-0.315,z],[0.025,0.40,0.40],STEEL,"metal",{mirror:true,...(i===0?{follows:"steering"}:{})})),
 part("rebaje-rodilla","Rebaje para rodilla","profile",[0.194,0.17,-0.12],[0.015,0.15,0.28],LEATHER,"matte",{mirror:true,points:[[-0.5,-0.5],[-0.5,0.25],[-0.2,0.5],[0.5,0.25],[0.5,-0.5]]}),
);

const SAND = "#f2a33a", TEAL = "#1f6f78";
const dune: VehiclePart[] = [
	part("casco", "Carrocería", "profile", [0, -0.36, -0.02], [0.98, 0.5, 2.5], SAND, "paint", { points: [[-0.5, -0.2], [-0.485, 0.12], [-0.22, 0.5], [-0.15, 0.5], [-0.13, -0.28], [0.17, -0.28], [0.24, 0.3], [0.44, 0.3], [0.5, 0.05], [0.46, -0.5], [-0.36, -0.5]] }),
	part("costado", "Costado", "profile", [0.51, -0.3, 0.02], [0.07, 0.46, 1.36], SAND, "paint", { mirror: true, points: [[-0.5, -0.5], [-0.5, 0.42], [-0.3, 0.1], [0.12, 0.02], [0.5, 0.5], [0.5, -0.5]] }),
	part("franja-capo", "Franja del capó", "box", [0, -0.185, -0.92], [0.26, 0.02, 0.7], TEAL, "paint", { rotation: [16, 0, 0] }),
	part("franja-lateral", "Franja lateral", "box", [0.55, -0.42, 0.02], [0.02, 0.08, 1.3], TEAL, "paint", { mirror: true }),
	part("tablero", "Tablero", "box", [0, -0.12, -0.36], [0.94, 0.12, 0.12], INK, "matte", { bevel: 0.03 }),
	part("reloj", "Velocímetro", "cylinder", [-0.26, -0.09, -0.295], [0.02, 0.1, 0.1], GLOW, "light", { rotation: [0, 90, 0] }),
	part("volante", "Volante", "tube", [-0.26, -0.03, -0.12], [0.035, 0.34, 0.34], INK, "rubber", { rotation: [25, 90, 0], follows: "steering" }),
	part("volante-radio", "Radio del volante", "box", [-0.26, -0.03, -0.12], [0.3, 0.035, 0.025], STEEL, "metal", { rotation: [-25, 0, 0], follows: "steering" }),
	bar("columna", "Columna de dirección", [-0.26, -0.13, -0.34], [-0.26, -0.035, -0.13], 0.04, INK),
	part("asiento", "Asiento", "box", [0.26, -0.44, 0.13], [0.42, 0.1, 0.44], INK, "matte", { mirror: true, bevel: 0.04 }),
	part("respaldo", "Respaldo", "box", [0.26, -0.13, 0.42], [0.42, 0.62, 0.11], INK, "matte", { mirror: true, bevel: 0.04, rotation: [12, 0, 0] }),
	part("respaldo-franja", "Franja del respaldo", "box", [0.26, -0.1, 0.355], [0.18, 0.5, 0.03], TEAL, "matte", { mirror: true, rotation: [12, 0, 0] }),
	bar("arco-delantero", "Arco delantero", [0.5, -0.12, -0.42], [0.47, 0.88, -0.1], 0.06, INK, "metal", { mirror: true, group: "jaula" }),
	bar("arco-trasero", "Arco trasero", [0.5, -0.12, 0.56], [0.47, 0.88, 0.5], 0.06, INK, "metal", { mirror: true, group: "jaula" }),
	bar("larguero", "Larguero", [0.47, 0.88, -0.1], [0.47, 0.88, 0.5], 0.06, INK, "metal", { mirror: true, group: "jaula" }),
	bar("travesano-1", "Travesaño", [-0.47, 0.88, -0.1], [0.47, 0.88, -0.1], 0.06, INK, "metal", { group: "jaula" }),
	bar("travesano-2", "Travesaño", [-0.47, 0.88, 0.5], [0.47, 0.88, 0.5], 0.06, INK, "metal", { group: "jaula" }),
	bar("tirante", "Tirante", [0.47, 0.85, 0.5], [0.42, -0.2, 1.12], 0.05, INK, "metal", { mirror: true, group: "jaula" }),
	part("techo", "Techo", "box", [0, 0.925, 0.2], [0.8, 0.025, 0.56], SAND, "paint"),
	...[-0.33, -0.11, 0.11, 0.33].map((x, i) => part(`foco-${i}`, "Foco del techo", "cylinder", [x, 0.97, -0.15], [0.07, 0.15, 0.15], GLOW, "light", { rotation: [0, 90, 0], group: "focos" })),
	part("focos-base", "Barra de focos", "box", [0, 0.91, -0.1], [0.86, 0.05, 0.05], INK, "metal", { group: "focos" }),
	part("faro", "Faro", "lathe", [0.34, -0.2, -1.14], [0.18, 0.24, 0.24], TEAL, "paint", { mirror: true, rotation: [0, 90, 0], points: [[0, -0.5], [0.3, -0.4], [0.48, 0.1], [0.5, 0.5], [0, 0.5]] }),
	part("faro-luz", "Luz delantera", "cylinder", [0.34, -0.2, -1.235], [0.02, 0.2, 0.2], GLOW, "light", { signal: "head", mirror: true, rotation: [0, 90, 0] }),
	bar("defensa", "Defensa", [-0.46, -0.36, -1.4], [0.46, -0.36, -1.4], 0.07, STEEL),
	bar("defensa-soporte", "Soporte de la defensa", [0.3, -0.36, -1.4], [0.3, -0.5, -1.1], 0.05, STEEL, "metal", { mirror: true }),
	part("cubrecarter", "Cubrecárter", "box", [0, -0.62, -1.08], [0.6, 0.03, 0.44], INK, "metal", { rotation: [-24, 0, 0] }),
	part("aleta-delantera", "Guardabarros delantero", "profile", [0.8, -0.57, -1.02], [0.3, 1.2, 1.2], SAND, "paint", { mirror: true, points: guard(28, 142, 0.05) }),
	part("aleta-trasera", "Guardabarros trasero", "profile", [0.8, -0.49, 1], [0.36, 1.36, 1.36], SAND, "paint", { mirror: true, points: guard(30, 140, 0.05) }),
	part("motor", "Motor", "box", [0, -0.3, 1.2], [0.5, 0.32, 0.36], STEEL, "metal", { bevel: 0.04, group: "motor" }),
	part("ventilador", "Ventilador", "cylinder", [0, -0.06, 1.24], [0.1, 0.3, 0.3], INK, "metal", { rotation: [0, 90, 0], group: "motor" }),
	part("cilindros", "Cilindros", "box", [0.34, -0.36, 1.2], [0.2, 0.16, 0.3], INK, "metal", { mirror: true, group: "motor" }),
	bar("escape", "Escape", [0.24, -0.46, 1.3], [0.3, 0.02, 1.5], 0.075, STEEL, "metal", { mirror: true, group: "motor" }),
	part("piloto", "Luz trasera", "box", [0.4, -0.16, 1.235], [0.12, 0.07, 0.04], "#ff4a35", "light", { signal: "tail", mirror: true }),
	part("bandera", "Banderín", "box", [-0.42, 0.78, 1.18], [0.015, 0.15, 0.24], TEAL, "matte"),
	bar("antena", "Antena", [-0.42, -0.2, 1.05], [-0.42, 0.86, 1.06], 0.018, INK),
];

dune.push(
 ...[-1.02,1].map((z,i)=>bar(`soporte-aleta-${i}`,"Soporte de guardabarros",[0.48,-0.3,z],[0.8,i===0?0.0:0.16,z],0.055,INK,"metal",{mirror:true})),
 ...[-0.95,0.95].map((z,i)=>bar(`amortiguador-${i}`,"Amortiguador",[0.49,-0.2,z],[0.7,-0.48,z+0.14],0.09,STEEL,"metal",{mirror:true})),
 bar("barra-popa","Barra de popa",[-0.45,-0.32,1.48],[0.45,-0.32,1.48],0.07,INK),
 bar("soporte-repuesto","Soporte de repuesto",[0,-0.32,1.48],[0,0.15,1.48],0.07,INK),
 part("repuesto","Rueda de repuesto","tube",[0,0.14,1.5],[0.16,0.65,0.65],INK,"rubber",{rotation:[0,90,0]}),
 part("centro-repuesto","Centro de repuesto","cylinder",[0,0.14,1.59],[0.03,0.25,0.25],STEEL,"metal",{rotation:[0,90,0]}),
 ...[-0.33,-0.11,0.11,0.33].map((x,i)=>part(`marco-foco-${i}`,"Marco de foco","cylinder",[x,0.97,-0.105],[0.05,0.19,0.19],INK,"metal",{rotation:[0,90,0],group:"focos"})),
);

const wheel = (id: string, position: Vec3, radius: number, width: number, front: boolean, style: VehicleWheel["style"], color: string): VehicleWheel => ({ id, position, radius, width, steer: front, drive: !front, handbrake: !front, style, color });
const profile = (id: string) => VEHICLE_PROFILES.find((p) => p.id === id)!;

/** The two references stay exactly as they always were: nobody on them moves on their own unless asked. */
const STILL = new Set(["historica", "buggy"]);
export const VEHICLE_TEMPLATES: readonly VehicleTemplate[] = ([
	{
		id: "historica", drawing: '<circle cx="22" cy="34" r="10"/><circle cx="74" cy="34" r="10"/><path d="m22 34 14-14h22l16 14M58 20l4-10h8M34 20l-10-4"/>', name: "Motocicleta VIPER", hint: "La moto de siempre, ahora con el Studio abierto", logic: { ...profile("arcade").drive.motorbike },
		definition: normalizeVehicle({ name: "Motocicleta VIPER", controller: "motorbike", profile: "arcade", size: [0.85, 1.25, 2.4], look: { kind: "motorbike" }, feel: { ...feel, sound: "motorbike" } }),
	},
	{
		id: "cafe", drawing: '<circle cx="22" cy="34" r="10"/><circle cx="74" cy="34" r="10"/><circle cx="74" cy="34" r="4"/><path d="M22 34 38 22h20l16 12M40 22c4-8 16-8 20 0M62 20l2-8h6"/>', name: "Café Racer", hint: "Hecha con piezas: misma física que la moto, otra cara", logic: { ...profile("arcade").drive.motorbike },
		definition: normalizeVehicle({
			name: "Café Racer", controller: "motorbike", profile: "arcade", size: [0.85, 1.25, 2.28], look: { kind: "parts", parts: cafe }, feel: { ...feel, sound: "motorbike", soundPitch: 0.85 },
			wheels: [wheel("delantera", [0, -0.315, -0.82], 0.31, 0.12, true, "moto", CREAM), wheel("trasera", [0, -0.315, 0.8], 0.31, 0.16, false, "moto", CREAM)],
			seats: [{ id: "driver", position: [0, 0.3, 0.2], pose: "ride" }, { id: "passenger", position: [0, 0.32, 0.62], pose: "ride" }],
			cameras: [{ id: "seguimiento", name: "Seguimiento", kind: "chase", position: [0, 1, 4.4], pitch: -10, yaw: 0, fov: 70 }, { id: "piloto", name: "Piloto", kind: "mount", position: [0, 1.12, -0.3], pitch: -10, yaw: 0, fov: 82 }, { id: "manillar", name: "Manillar", kind: "mount", position: [0, 0.62, -0.55], pitch: -4, yaw: 0, fov: 84 }],
		}),
	},
	{
		id: "buggy", drawing: '<circle cx="22" cy="35" r="10"/><circle cx="74" cy="35" r="9"/><path d="M32 34h32M14 24h16l10-15h16l10 15h14l4 6M40 9v15h26"/>', name: "Buggy de dunas", hint: "Cuatro ruedas, suspensión larga y dos plazas", logic: { ...profile("offroad").drive.wheeled, jumpForce: 0, maxConsumableUse: 180, consumableUse: 180 },
		definition: normalizeVehicle({
			name: "Buggy de dunas", controller: "wheeled", profile: "offroad", size: [1.96, 1.9, 2.96], look: { kind: "parts", parts: dune }, feel: { ...feel, sound: "buggy" },
			chassis: { center: [0, 0.15, 0], size: [1.15, 1.46, 2.6] },
			handling: { ...DEFAULT_HANDLING, ...profile("offroad").handling, mass: 720, centerOfMass: [0, -0.5, 0.06] },
			wheels: [wheel("del-izq", [-0.8, -0.57, -1.02], 0.38, 0.28, true, "offroad", STEEL), wheel("del-der", [0.8, -0.57, -1.02], 0.38, 0.28, true, "offroad", STEEL), wheel("tra-izq", [-0.8, -0.49, 1], 0.46, 0.34, false, "offroad", STEEL), wheel("tra-der", [0.8, -0.49, 1], 0.46, 0.34, false, "offroad", STEEL)].map((w) => ({ ...w, arm: true })),
			seats: [{ id: "driver", position: [-0.26, -0.36, 0.2], pose: "sit", body: { scale: 0.85, handL: [-0.4, 0.0, -0.11], handR: [-0.12, 0.0, -0.11], footL: [-0.35, -0.44, -0.32], footR: [-0.17, -0.44, -0.32], grip: [-0.26, -0.03, -0.12] } }, { id: "passenger", position: [0.26, -0.36, 0.2], pose: "sit", body: { scale: 0.85, footL: [0.17, -0.44, -0.32], footR: [0.35, -0.44, -0.32] } }],
			cameras: [
				{ id: "seguimiento", name: "Seguimiento", kind: "chase", position: [0, 1.1, 5.6], pitch: -9, yaw: 0, fov: 68 },
				{ id: "capo", name: "Capó", kind: "mount", position: [0, 0.12, -0.62], pitch: -3, yaw: 0, fov: 78 },
				{ id: "cabina", name: "Cabina", kind: "mount", position: [-0.26, 0.42, 0.14], pitch: -4, yaw: 0, fov: 80, seat: "driver" },
				{ id: "copiloto", name: "Copiloto", kind: "mount", position: [0.26, 0.42, 0.14], pitch: -4, yaw: 0, fov: 80, seat: "passenger" },
				{ id: "rueda", name: "Suspensión", kind: "mount", position: [-1.9, -0.25, 1.9], pitch: -4, yaw: -38, fov: 62 },
			],
		}),
	},
	...CRAFT_TEMPLATES,
	...HEAVY_TEMPLATES,
	...WONDER_TEMPLATES,
] as VehicleTemplate[]).map((t) => ({ ...t, ...(GEARED.includes(t.definition.controller) ? { logic: { ...t.logic, gearbox: usualGearbox(t.definition.controller, t.definition.feel.sound) } } : {}), ...(STILL.has(t.id) ? {} : { definition: withLife(t.definition) }) }));
/** A copy that can be edited without touching the template. */
export function freshVehicle(id: string): VehicleTemplate { return structuredClone(VEHICLE_TEMPLATES.find((t) => t.id === id) ?? VEHICLE_TEMPLATES[0]); }
export const templateIcon = ({ drawing }: VehicleTemplate) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 48" fill="none" stroke="#ff9f3f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${drawing}</svg>`)}`;
