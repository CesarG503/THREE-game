import type { PlatformPrefabDto, PrefabDataPayload } from "../../editor/prefabs/PrefabTypes";
import { collectionCatalog } from "../collection/Collection";
import { ARCH, ArchitectureBuilder, FINISH, placeAt } from "./ArchitectureBuilder";

const { exterior: E, interior: I, clearHeight: H, doorWidth: DW, slab: S } = ARCH;
/** Top of the finished floor when the house rests on the ground. */
const F = S + 0.02;
const WINDOW = { bottom: ARCH.sill, top: ARCH.doorHeight, glass: true } as const;

/** One storey, 6 × 8 m inside: living room with kitchen, bedroom and bathroom. The entrance looks to +z. */
function compactHome(): PrefabDataPayload {
	const b = new ArchitectureBuilder("compact_home", "Casa compacta");
	const back = -0.2, divide = 1;
	b.in("Piso").box("Losa", 0, S / 2, 0, 6.4, S, 8.4, FINISH.base)
		.box("Piso de la sala", 0, S + 0.01, 1.93, 6, 0.02, 4.14, FINISH.floor)
		.box("Piso del dormitorio", -1.03, S + 0.01, -2.13, 3.94, 0.02, 3.74, FINISH.carpet)
		.box("Piso del baño", 2.03, S + 0.01, -2.13, 1.94, 0.02, 3.74, FINISH.tile)
		.box("Escalón de entrada", 1.2, 0.04, 4.6, 1.6, 0.08, 0.8, FINISH.base);
	const outer = { base: S, height: H, thickness: E, color: FINISH.facade };
	b.in("Muros exteriores")
		.wall("Muro del frente", { ...outer, along: "x", at: 4.1, from: -3.2, to: 3.2, openings: [{ at: -1.5, width: 1.8, ...WINDOW }, { at: 1.2, width: DW }] })
		.wall("Muro del fondo", { ...outer, along: "x", at: -4.1, from: -3.2, to: 3.2, openings: [{ at: -1.2, width: 1.6, ...WINDOW }, { at: 2, width: 0.7, bottom: 1.5, top: 2.1, glass: true }] })
		.wall("Muro izquierdo", { ...outer, along: "z", at: -3.1, from: -4, to: 4, openings: [{ at: -1.6, width: 1.2, ...WINDOW }, { at: 1.6, width: 1.4, ...WINDOW }] })
		.wall("Muro derecho", { ...outer, along: "z", at: 3.1, from: -4, to: 4, openings: [{ at: 2, width: 1.2, bottom: 1.1, top: 2.1, glass: true }] });
	const inner = { base: S, height: H, thickness: I };
	b.in("Muros interiores")
		.wall("Muro del pasillo", { ...inner, along: "x", at: back, from: -3, to: 3, openings: [{ at: 0.35, width: DW }, { at: 2.4, width: DW }] })
		.wall("Muro del baño", { ...inner, along: "z", at: divide, from: -4, to: back - I / 2 });
	b.in("Puertas").doorLeaf(0.12, F, 3.97, "x").doorLeaf(0.91, F, back - 0.62, "z", FINISH.wood).doorLeaf(2.97, F, back - 0.62, "z", FINISH.wood);
	b.in("Techo").box("Cielorraso", 0, S + H + 0.05, 0, 6.4, 0.1, 8.4, FINISH.ceiling).gableRoof(7.2, 9.2, S + H + 0.1, 1.5);
	b.in("Sala y cocina")
		.box("Escritorio", -2.1, F + 0.375, 0.2, 1.4, 0.75, 0.6, FINISH.wood, { logicProperties: placeAt("trabajar", "Trabajar", "work", -0.375, 0.8) })
		.box("Pantalla", -2.1, F + 1.02, 0.08, 0.75, 0.45, 0.05, FINISH.dark)
		.box("Teclado", -2.1, F + 0.765, 0.33, 0.45, 0.03, 0.16, FINISH.metal)
		.box("Asiento del sofá", -2.5, F + 0.22, 2.9, 0.9, 0.44, 1.8, FINISH.fabric, { logicProperties: placeAt("descansar", "Descansar", "rest", -0.22, 0.95, { x: 1, z: 0 }) })
		.box("Respaldo del sofá", -2.86, F + 0.64, 2.9, 0.18, 0.4, 1.8, FINISH.fabric)
		.box("Mesada", 2.68, F + 0.45, 2, 0.6, 0.9, 1.9, FINISH.accent, { logicProperties: placeAt("cocinar", "Cocinar", "work", -0.45, 0.8, { x: -1, z: 0 }) })
		.box("Pileta", 2.68, F + 0.905, 2, 0.4, 0.02, 0.6, FINISH.metal)
		.box("Heladera", 2.65, F + 0.9, 3.45, 0.66, 1.8, 0.7, FINISH.metal);
	b.in("Dormitorio")
		.box("Cama", -2.15, F + 0.22, -2.95, 1.5, 0.44, 2, FINISH.wood)
		.box("Colchón", -2.15, F + 0.52, -2.95, 1.45, 0.16, 1.95, FINISH.linen)
		.box("Almohada", -2.15, F + 0.65, -3.65, 1, 0.12, 0.4, FINISH.fabric)
		.box("Placard", 0.62, F + 1.05, -3.2, 0.6, 2.1, 1.4, FINISH.wood);
	b.in("Baño")
		.box("Lavatorio", 1.31, F + 0.42, -2, 0.46, 0.84, 0.6, FINISH.linen)
		.box("Espejo", 1.08, F + 1.5, -2, 0.03, 0.8, 0.6, FINISH.glass)
		.box("Inodoro", 1.5, F + 0.21, -3.55, 0.4, 0.42, 0.65, FINISH.linen)
		.box("Plato de ducha", 2.5, F + 0.03, -3.5, 0.95, 0.06, 0.95, FINISH.metal);
	b.in("Luces").lamp(0, S + 1.9, 2, 8, 2.2).lamp(-1, S + 1.9, -2.1, 6, 1.6).lamp(2, S + 1.9, -2.1, 5, 1.2);
	return b.turnAround().build("Vivienda de una planta: sala con cocina, dormitorio y baño. 6 × 8 m interiores.");
}

/** One storey, 8 × 10 m inside: living room with kitchen, a hall, two bedrooms and a bathroom. */
function familyHome(): PrefabDataPayload {
	const b = new ArchitectureBuilder("family_home", "Casa familiar");
	const outer = { base: S, height: H, thickness: E, color: FINISH.facade }, inner = { base: S, height: H, thickness: I };
	b.in("Piso").box("Losa", 0, S / 2, 0, 8.4, S, 10.4, FINISH.base)
		.box("Piso de la sala", 0, S + 0.01, 2.53, 8, 0.02, 4.94, FINISH.floor)
		.box("Piso del pasillo", 0, S + 0.01, -0.75, 1.5, 0.02, 1.5, FINISH.floor)
		.box("Piso del dormitorio principal", -2.44, S + 0.01, -2.5, 3.12, 0.02, 4.88, FINISH.carpet)
		.box("Piso del segundo dormitorio", 2.44, S + 0.01, -2.5, 3.12, 0.02, 4.88, FINISH.carpet)
		.box("Piso del baño", 0, S + 0.01, -3.28, 1.64, 0.02, 3.44, FINISH.tile)
		.box("Escalón de entrada", 0, 0.04, 5.6, 1.8, 0.08, 0.8, FINISH.base);
	b.in("Muros exteriores")
		.wall("Muro del frente", { ...outer, along: "x", at: 5.1, from: -4.2, to: 4.2, openings: [{ at: -2.5, width: 1.8, ...WINDOW }, { at: 0, width: DW }, { at: 2.5, width: 1.8, ...WINDOW }] })
		.wall("Muro del fondo", { ...outer, along: "x", at: -5.1, from: -4.2, to: 4.2, openings: [{ at: -2.5, width: 1.6, ...WINDOW }, { at: 0, width: 0.7, bottom: 1.5, top: 2.1, glass: true }, { at: 2.5, width: 1.6, ...WINDOW }] })
		.wall("Muro izquierdo", { ...outer, along: "z", at: -4.1, from: -5, to: 5, openings: [{ at: -2.6, width: 1.2, ...WINDOW }, { at: 2.6, width: 1.6, ...WINDOW }] })
		.wall("Muro derecho", { ...outer, along: "z", at: 4.1, from: -5, to: 5, openings: [{ at: -2.6, width: 1.2, ...WINDOW }, { at: 2.4, width: 1.4, bottom: 1.1, top: 2.1, glass: true }] });
	b.in("Muros interiores")
		.wall("Muro de la sala", { ...inner, along: "x", at: 0, from: -4, to: 4, openings: [{ at: 0, width: 1.5 }] })
		.wall("Muro del dormitorio principal", { ...inner, along: "z", at: -0.88, from: -5, to: -I / 2, openings: [{ at: -0.8, width: DW }] })
		.wall("Muro del segundo dormitorio", { ...inner, along: "z", at: 0.88, from: -5, to: -I / 2, openings: [{ at: -0.8, width: DW }] })
		.wall("Muro del baño", { ...inner, along: "x", at: -1.56, from: -0.82, to: 0.82, openings: [{ at: 0.2, width: DW }] });
	b.in("Puertas").doorLeaf(-1.1, F, 4.97, "x").doorLeaf(-1.5, F, -0.12, "x", FINISH.wood).doorLeaf(1.5, F, -0.12, "x", FINISH.wood).doorLeaf(0.79, F, -2.18, "z", FINISH.wood);
	b.in("Techo").box("Cielorraso", 0, S + H + 0.05, 0, 8.4, 0.1, 10.4, FINISH.ceiling).gableRoof(9.2, 11.2, S + H + 0.1, 1.8);
	b.in("Sala y cocina")
		.box("Asiento del sofá", -3.5, F + 0.22, 2.6, 0.9, 0.44, 2.2, FINISH.fabric, { logicProperties: placeAt("descansar", "Descansar", "rest", -0.22, 0.95, { x: 1, z: 0 }) })
		.box("Respaldo del sofá", -3.86, F + 0.64, 2.6, 0.18, 0.4, 2.2, FINISH.fabric)
		.box("Escritorio", -2.4, F + 0.375, 0.42, 1.4, 0.75, 0.6, FINISH.wood, { logicProperties: placeAt("trabajar", "Trabajar", "work", -0.375, 0.8) })
		.box("Pantalla", -2.4, F + 1.02, 0.28, 0.75, 0.45, 0.05, FINISH.dark)
		.box("Mesa", 1.7, F + 0.7, 3.4, 1.5, 0.08, 0.9, FINISH.wood).box("Pie de mesa", 1.7, F + 0.33, 3.4, 0.3, 0.66, 0.3, FINISH.wood)
		.box("Mesada", 3.68, F + 0.45, 2.1, 0.6, 0.9, 2.4, FINISH.accent, { logicProperties: placeAt("cocinar", "Cocinar", "work", -0.45, 0.8, { x: -1, z: 0 }) })
		.box("Pileta", 3.68, F + 0.905, 2.4, 0.4, 0.02, 0.6, FINISH.metal)
		.box("Heladera", 3.65, F + 0.9, 0.5, 0.66, 1.8, 0.7, FINISH.metal);
	b.in("Dormitorio principal")
		.box("Cama", -2.95, F + 0.22, -3.95, 1.6, 0.44, 2, FINISH.wood).box("Colchón", -2.95, F + 0.52, -3.95, 1.55, 0.16, 1.95, FINISH.linen).box("Almohada", -2.95, F + 0.65, -4.65, 1.2, 0.12, 0.4, FINISH.fabric)
		.box("Placard", -1.24, F + 1.05, -4, 0.6, 2.1, 1.8, FINISH.wood);
	b.in("Segundo dormitorio")
		.box("Cama", 3.45, F + 0.22, -3.95, 1, 0.44, 2, FINISH.wood).box("Colchón", 3.45, F + 0.52, -3.95, 0.95, 0.16, 1.95, FINISH.linen).box("Almohada", 3.45, F + 0.65, -4.65, 0.7, 0.12, 0.4, FINISH.accent)
		.box("Placard", 1.24, F + 1.05, -4.2, 0.6, 2.1, 1.4, FINISH.wood);
	b.in("Baño")
		.box("Lavatorio", -0.58, F + 0.42, -2.9, 0.46, 0.84, 0.6, FINISH.linen).box("Espejo", -0.8, F + 1.5, -2.9, 0.03, 0.8, 0.6, FINISH.glass)
		.box("Inodoro", -0.5, F + 0.21, -4.6, 0.4, 0.42, 0.65, FINISH.linen).box("Plato de ducha", 0.35, F + 0.03, -4.5, 0.9, 0.06, 0.95, FINISH.metal);
	b.in("Luces").lamp(-1.8, S + 1.9, 2.5, 8, 1.8).lamp(2, S + 1.9, 2.5, 8, 1.8).lamp(-2.4, S + 1.9, -2.4, 6, 1.5).lamp(2.4, S + 1.9, -2.4, 6, 1.5).lamp(0, S + 2.2, -3.2, 5, 1);
	return b.turnAround().build("Vivienda de una planta: sala con cocina, pasillo, dos dormitorios y baño. 8 × 10 m interiores.");
}

/** Two storeys, 7 × 8 m inside, joined by a real staircase through an opening in the upper floor. */
function twoStoreyHome(): PrefabDataPayload {
	const b = new ArchitectureBuilder("two_storey_home", "Casa de dos plantas");
	/** Floor to floor: eleven steps of 0.25 m, the rise the engine's stairs use. */
	const rise = 2.75, U = S + rise, UF = U + 0.02, stair = { x: 2.9, bottom: 2.9, run: 11 * ARCH.stepGoing, width: 1.2 };
	// The opening reaches the front wall: a body is lifted 0.6 m to climb each step and needs that air above it.
	const end = stair.bottom - stair.run, edge = 2.24, front = 4;
	const low = { base: S, height: rise - 0.15, thickness: E, color: FINISH.facade }, high = { base: U - 0.15, height: H + 0.15, thickness: E, color: FINISH.wall };
	b.in("Planta baja · piso").box("Losa", 0, S / 2, 0, 7.4, S, 8.4, FINISH.base)
		.box("Piso de la sala", 0, S + 0.01, 1.53, 7, 0.02, 4.94, FINISH.floor)
		.box("Piso del estudio", -1.03, S + 0.01, -2.53, 4.94, 0.02, 2.94, FINISH.carpet).box("Piso del toilette", 2.53, S + 0.01, -2.53, 1.94, 0.02, 2.94, FINISH.tile)
		.box("Escalón de entrada", 0, 0.04, 4.6, 1.8, 0.08, 0.8, FINISH.base);
	b.in("Planta baja · muros")
		.wall("Muro del frente", { ...low, along: "x", at: 4.1, from: -3.7, to: 3.7, openings: [{ at: -2.2, width: 1.6, ...WINDOW }, { at: 0, width: DW }] })
		.wall("Muro del fondo", { ...low, along: "x", at: -4.1, from: -3.7, to: 3.7, openings: [{ at: -1.4, width: 1.8, ...WINDOW }, { at: 2.5, width: 0.7, bottom: 1.5, top: 2.1, glass: true }] })
		.wall("Muro izquierdo", { ...low, along: "z", at: -3.6, from: -4, to: 4, openings: [{ at: 1.6, width: 1.8, ...WINDOW }] })
		.wall("Muro derecho", { ...low, along: "z", at: 3.6, from: -4, to: 4 })
		.wall("Muro del estudio", { ...low, color: FINISH.wall, thickness: I, along: "x", at: -1, from: -3.5, to: 3.5, openings: [{ at: 0.2, width: DW }, { at: 2.2, width: DW }] })
		.wall("Muro del toilette", { ...low, color: FINISH.wall, thickness: I, along: "z", at: 1.5, from: -4, to: -1.06 });
	b.in("Entrepiso")
		.box("Entrepiso", -0.73, U - 0.065, 0, 5.94, 0.13, 8, FINISH.floor).box("Cielorraso de abajo", -0.73, U - 0.14, 0, 5.94, 0.02, 8, FINISH.ceiling)
		.box("Entrepiso del descanso", 2.87, U - 0.065, (end - 4) / 2, 1.26, 0.13, end + 4, FINISH.floor).box("Cielorraso de abajo", 2.87, U - 0.14, (end - 4) / 2, 1.26, 0.02, end + 4, FINISH.ceiling);
	b.in("Escalera").part("stairs", "Escalera", stair.x - 0.01, S + rise / 2, stair.bottom - stair.run / 2, { x: stair.width, y: rise, z: stair.run }, FINISH.wood, { rot: { x: 0, y: Math.PI, z: 0 } });
	railing(b, edge - 0.04, U, (end + front) / 2, front - end, "z");
	b.in("Planta alta · muros")
		.wall("Muro del frente", { ...high, along: "x", at: 4.1, from: -3.7, to: 3.7, openings: [{ at: -1.8, width: 1.6, bottom: 1.05, top: 2.25, glass: true }, { at: 1.8, width: 1.6, bottom: 1.05, top: 2.25, glass: true }] })
		.wall("Muro del fondo", { ...high, along: "x", at: -4.1, from: -3.7, to: 3.7, openings: [{ at: -1.8, width: 1.6, bottom: 1.05, top: 2.25, glass: true }, { at: 1.8, width: 1, bottom: 1.05, top: 2.25, glass: true }] })
		.wall("Muro izquierdo", { ...high, along: "z", at: -3.6, from: -4, to: 4, openings: [{ at: -2.2, width: 1.2, bottom: 1.05, top: 2.25, glass: true }, { at: 2, width: 1.2, bottom: 1.05, top: 2.25, glass: true }] })
		.wall("Muro derecho", { ...high, along: "z", at: 3.6, from: -4, to: 4, openings: [{ at: 1, width: 1.4, bottom: 1.05, top: 2.25, glass: true }] })
		.wall("Muro del dormitorio", { base: U, height: H, thickness: I, along: "z", at: -0.3, from: -4, to: 4, openings: [{ at: -1.6, width: DW }, { at: 2.4, width: DW }] })
		.wall("Muro entre dormitorios", { base: U, height: H, thickness: I, along: "x", at: 0.2, from: -3.5, to: -0.36 });
	b.in("Puertas").doorLeaf(-1.1, F, 3.97, "x").doorLeaf(0.78, F, -1.62, "z", FINISH.wood).doorLeaf(2.78, F, -1.62, "z", FINISH.wood)
		.doorLeaf(-0.92, UF, -1.02, "x", FINISH.wood).doorLeaf(-0.92, UF, 1.82, "x", FINISH.wood);
	b.in("Techo").box("Cielorraso", 0, U + H + 0.05, 0, 7.4, 0.1, 8.4, FINISH.ceiling).gableRoof(8.2, 9.2, U + H + 0.1, 1.7);
	b.in("Planta baja · muebles")
		.box("Asiento del sofá", -3, F + 0.22, 1.6, 0.9, 0.44, 2, FINISH.fabric, { logicProperties: placeAt("descansar", "Descansar", "rest", -0.22, 0.95, { x: 1, z: 0 }) })
		.box("Respaldo del sofá", -3.36, F + 0.64, 1.6, 0.18, 0.4, 2, FINISH.fabric)
		.box("Mesada", -2.2, F + 0.45, -0.62, 2.2, 0.9, 0.6, FINISH.accent, { logicProperties: placeAt("cocinar", "Cocinar", "work", -0.45, 0.8) })
		.box("Escritorio", -1.4, F + 0.375, -3.66, 1.6, 0.75, 0.6, FINISH.wood, { logicProperties: placeAt("trabajar", "Trabajar", "work", -0.375, 0.8) })
		.box("Pantalla", -1.4, F + 1.02, -3.78, 0.75, 0.45, 0.05, FINISH.dark)
		.box("Lavatorio", 1.8, F + 0.42, -2.8, 0.46, 0.84, 0.6, FINISH.linen).box("Inodoro", 3, F + 0.21, -3.6, 0.4, 0.42, 0.65, FINISH.linen);
	b.in("Planta alta · muebles")
		.box("Cama principal", -2.6, U + 0.22, -2.95, 1.6, 0.44, 2, FINISH.wood).box("Colchón", -2.6, U + 0.52, -2.95, 1.55, 0.16, 1.95, FINISH.linen).box("Almohada", -2.6, U + 0.65, -3.65, 1.2, 0.12, 0.4, FINISH.fabric)
		.box("Cama", -2.95, U + 0.22, 2.95, 1, 0.44, 2, FINISH.wood).box("Colchón", -2.95, U + 0.52, 2.95, 0.95, 0.16, 1.95, FINISH.linen).box("Almohada", -2.95, U + 0.65, 3.65, 0.7, 0.12, 0.4, FINISH.accent)
		.box("Biblioteca", 3.32, U + 0.95, -2.4, 0.35, 1.9, 1.6, FINISH.wood);
	b.in("Luces").lamp(-0.8, S + 1.9, 1.6, 8, 2).lamp(-1, S + 1.9, -2.4, 6, 1.5).lamp(2.5, S + 1.9, -2.4, 4, 0.9).lamp(1.2, U + 1.9, 0.6, 8, 1.8).lamp(-2, U + 1.9, -2, 6, 1.3).lamp(-2, U + 1.9, 2.2, 6, 1.3);
	return b.turnAround().build("Dos plantas de 7 × 8 m: sala, cocina, estudio y toilette abajo; dos dormitorios y estar arriba, con escalera y baranda.");
}

type Piece = { name: string; description: string; build: (b: ArchitectureBuilder) => ArchitectureBuilder };
const wall = { along: "x", at: 0, base: 0, height: H, thickness: E } as const;
const PIECES: Record<string, Piece> = {
	wall: { name: "Pared", description: "4 m de largo.", build: (b) => b.wall("Pared", { ...wall, from: -2, to: 2 }) },
	corner: { name: "Esquina", description: "Dos paredes de 2 m en ángulo.", build: (b) => b.wall("Pared", { ...wall, from: -0.1, to: 2 }).wall("Pared", { ...wall, along: "z", from: 0.1, to: 2 }) },
	wall_door: { name: "Pared con puerta", description: "Hueco real con hoja abierta.", build: (b) => b.wall("Pared", { ...wall, from: -2, to: 2, openings: [{ at: 0, width: DW }] }).doorLeaf(-DW / 2 - 0.03, 0, 0.64, "z") },
	wall_window: { name: "Pared con ventana", description: "Hueco real con vidrio que se puede quitar.", build: (b) => b.wall("Pared", { ...wall, from: -2, to: 2, openings: [{ at: 0, width: 1.6, ...WINDOW }] }) },
	floor: { name: "Piso", description: "Losa de 4 × 4 m.", build: (b) => b.box("Piso", 0, S / 2, 0, 4, S, 4, FINISH.floor) },
	floor_opening: { name: "Entrepiso con hueco", description: "Losa de 4 × 4 m con paso para la escalera.", build: (b) => b.box("Entrepiso", -1.3, S / 2, 0, 1.4, S, 4, FINISH.floor).box("Entrepiso", 1.3, S / 2, 0, 1.4, S, 4, FINISH.floor).box("Entrepiso", 0, S / 2, -1.7, 1.2, S, 0.6, FINISH.floor) },
	ceiling: { name: "Cielorraso", description: "4 × 4 m, a 2,60 m de altura.", build: (b) => b.box("Cielorraso", 0, H + 0.05, 0, 4, 0.1, 4, FINISH.ceiling) },
	roof: { name: "Techo a dos aguas", description: "Cubre 4 × 4 m con alero.", build: (b) => b.gableRoof(4.8, 4.8, 0, 1.2) },
	door: { name: "Hoja de puerta", description: "Para colocar junto a un hueco.", build: (b) => b.doorLeaf(0, 0, 0, "x") },
	window: { name: "Ventana", description: "Vidrio con alféizar.", build: (b) => b.box("Vidrio", 0, 0.6, 0, 1.6, 1.2, 0.04, FINISH.glass, { opacity: 0.28 }).box("Alféizar", 0, 0.025, 0, 1.6, 0.05, 0.3, FINISH.wood) },
	stairs: { name: "Escalera", description: "Sube 2,75 m en 11 escalones.", build: (b) => b.part("stairs", "Escalera", 0, 1.375, 0, { x: 1.2, y: 2.75, z: 11 * ARCH.stepGoing }, FINISH.wood) },
	railing: { name: "Baranda", description: "2 m de largo y 1 m de alto.", build: (b) => railing(b, 0, 0, 0, 2, "x") },
};

/** Posts every 0.4 m under a handrail. */
export function railing(b: ArchitectureBuilder, x: number, base: number, z: number, length: number, along: "x" | "z"): ArchitectureBuilder {
	const n = Math.max(1, Math.round(length / 0.4));
	for (let i = 0; i <= n; i++) { const d = -length / 2 + 0.03 + (i * (length - 0.06)) / n; b.box("Parante", x + (along === "x" ? d : 0), base + 0.475, z + (along === "z" ? d : 0), 0.05, 0.95, 0.05, FINISH.wood); }
	return b.box("Pasamanos", x, base + 0.975, z, along === "x" ? length : 0.08, 0.05, along === "z" ? length : 0.08, FINISH.wood);
}

const HOMES: Record<string, () => PrefabDataPayload> = { compact_home: compactHome, family_home: familyHome, two_storey_home: twoStoreyHome };

export const isArchitecture = (id: string): boolean => id.startsWith("architecture:");

/** The furnished collection, the earlier houses and the loose pieces they are made of. Built into the editor, like the generated props. */
export function architectureCatalog(seedOf?: (id: string) => number): PlatformPrefabDto[] {
	const entry = (id: string, data: PrefabDataPayload): PlatformPrefabDto => ({
		id: `architecture:${id}`, slug: `architecture-${id}`, name: data.name, description: data.description, category: data.category, isPublished: false,
		createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", version: 1, versionCount: 1, objectCount: data.objects.length, data, storageStatus: "local",
	});
	return [
		...collectionCatalog(seedOf),
		...Object.entries(HOMES).map(([id, build]) => entry(id, build())),
		...Object.entries(PIECES).map(([id, p]) => entry(id, p.build(new ArchitectureBuilder(id, p.name)).build(p.description))),
	];
}
