import { ARCH } from "../architecture/ArchitectureBuilder";
import type { Rng } from "../SeededRandom";
import * as F from "./Furniture";
import type { Kit } from "./Kit";
import { lift, SHAFT } from "./Lift";
import { M, tone, type Finish } from "./Materials";
import { bush, flowerBed } from "./Nature";

const { slab: S, doorWidth: DW, interior: I } = ARCH;
const RISE = 3.2, FLOORS = 4, ROOF = S + FLOORS * RISE, PARAPET = ROOF + 1, HUT = ROOF + 2.7, WINDOW = 2.2;
const level = (f: number): number => S + f * RISE;
const CORRIDOR = -1.6, UNITS = 0.3;

interface Side { along: "x" | "z"; at: number; from: number; to: number; /** Outside is towards the positive axis. */ out: 1 | -1; bays: number[]; street?: Finish; entrance?: number }

/** Façade with piers from the ground to the parapet and one beam per storey: few pieces, and windows that line up. */
function facade(k: Kit, name: string, s: Side): void {
	const put = (label: string, a: number, b: number, low: number, high: number, depth: number, f: Finish, shift = 0) => {
		if (s.along === "x") k.block(label, (a + b) / 2, low, s.at + shift, b - a, high - low, depth, f);
		else if (f.extra?.opacity) k.block(label, s.at + shift, low, (a + b) / 2, b - a, high - low, depth, f, { ry: 90 });
		else k.block(label, s.at + shift, low, (a + b) / 2, depth, high - low, b - a, f);
	};
	k.set(name, 0, 0, 0, 0, () => {
		let cursor = s.from;
		for (const bay of [...s.bays, NaN]) { const end = Number.isNaN(bay) ? s.to : bay - WINDOW / 2; put("Pilar de ladrillo", cursor, end, 0, PARAPET, 0.3, M.brick); cursor = bay + WINDOW / 2; }
		const e = s.entrance;
		if (e === undefined) put("Zócalo", s.from, s.to, 0, S + 0.45, 0.26, M.stone); else { put("Zócalo", s.from, e - WINDOW / 2, 0, S + 0.45, 0.26, M.stone); put("Zócalo", e + WINDOW / 2, s.to, 0, S + 0.45, 0.26, M.stone); }
		for (let f = 0; f < FLOORS; f++) {
			const head = level(f) + (f ? 2.55 : 2.75), next = f < FLOORS - 1 ? level(f + 1) + 0.75 : PARAPET - 0.02;
			put("Viga", s.from + 0.02, s.to - 0.02, head, next, 0.24, M.brick);
			put("Moldura", s.from, s.to, next, next + 0.08, f < FLOORS - 1 ? 0.42 : 0.5, M.plaster, s.out * 0.03);
			for (const bay of s.bays) if (f || bay !== e) put("Ventana", bay - WINDOW / 2, bay + WINDOW / 2, level(f) + (f ? 0.83 : 0.45), head, 0.06, f ? M.window : s.street ?? M.windowFixed);
		}
	});
}

/** Walls, floors, stairs, lift and roof terrace, without furniture. 16 × 12 m inside, four storeys of 3.2 m. */
function shell(k: Kit, rng: Rng): void {
	k.set("Vereda", 0, 0, 0, 0, () => { k.block("Vereda", 0, 0, 7.65, 18.4, 0.1, 2.7, M.concrete); for (const x of [-7.6, 7.6]) k.set("Cantero", x, 0.1, 7.2, 0, (c) => flowerBed(c, rng, 1.6)); });
	facade(k, "Fachada principal", { along: "x", at: 6.15, from: -8.3, to: 8.3, out: 1, bays: [-6.4, -3.2, 0, 3.2, 6.4], street: M.windowWall, entrance: 0 });
	facade(k, "Contrafrente", { along: "x", at: -6.15, from: -8.3, to: 8.3, out: -1, bays: [-5.5, -1.5, 5.5] });
	facade(k, "Lateral izquierdo", { along: "z", at: -8.15, from: -6, to: 6, out: -1, bays: [-3.8, -0.65, 3.2] });
	facade(k, "Lateral derecho", { along: "z", at: 8.15, from: -6, to: 6, out: 1, bays: [-3.8, -0.65, 3.2] });
	k.set("Detalles de la fachada", 0, 0, 0, 0, () => {
		for (let f = 1; f < FLOORS; f++) for (const x of [-3.2, 3.2]) { k.rail(x, level(f) + 0.83, 6.42, WINDOW, "x"); k.block("Jardinera", x, level(f) + 0.83, 6.36, WINDOW - 0.1, 0.22, 0.1, M.clay); }
		for (const x of [-6.4, -3.2, 3.2, 6.4]) k.block("Toldo", x, S + 2.5, 6.75, WINDOW + 0.3, 0.05, 1, x < 0 ? M.rust : M.olive, { rx: 24 });
		k.block("Marquesina", 0, S + 2.72, 6.95, 3, 0.14, 1.5, M.graphite).block("Número del edificio", 0, S + 2.9, 6.36, 1.4, 0.4, 0.06, M.brass);
		for (const s of [-1, 1]) k.block("Puerta de vidrio", s * 1.05, S + 0.02, 5.5, 0.05, 2.6, 1, M.clear);
	});
	k.set("Losas", 0, 0, 0, 0, () => {
		k.block("Piso de planta baja", 0, 0, 2.15, 16, S, 7.7, M.marble).block("Piso trasero", -4, 0, -3.85, 8, S, 4.3, M.tile).block("Piso trasero", 5.5, 0, -3.85, 5, S, 4.3, M.tile);
		for (let f = 1; f <= FLOORS; f++) { const y = level(f) - 0.2; k.block("Losa", 0, y, 2.15, 16, 0.2, 7.7, M.concrete).block("Losa trasera", -5.5, y, -3.85, 5, 0.2, 4.3, M.concrete).block("Losa trasera", 5.5, y, -3.85, 5, 0.2, 4.3, M.concrete); }
	});
	k.set("Núcleo", 0, 0, 0, 0, () => {
		for (const x of [-3.1, 0.1, 3.1]) k.block("Muro del núcleo", x, 0, -3.75, 0.2, HUT, 4.5, M.plaster);
		k.block("Fondo del ascensor", 1.6, 0, -4.4, SHAFT.width, HUT, 0.2, M.concrete).block("Cierre de azotea", 0, PARAPET, -6.1, 6.4, HUT - PARAPET, 0.2, M.plaster).block("Techo del núcleo", 0, HUT, -3.8, 7, 0.16, 5, M.concrete);
		k.block("Frente de escalera", -2.3, ROOF, -1.6, 1.4, 2.7, 0.2, M.plaster).block("Dintel de escalera", -0.8, ROOF + 2.2, -1.6, 1.6, 0.5, 0.2, M.plaster);
		k.set("Escalera", 0, 0, 0, 0, () => {
			k.block("Muro central", -1.53, 0, -2.8, 0.1, ROOF + 1, 2.2, M.sage);
			for (let f = 0; f < FLOORS; f++) { const y = level(f), half = RISE / 2; k.steps("Tramo", -2.29, y, -2.8, 1.42, half, 2.2, M.oak, 180).block("Descanso", -1.5, y + half - 0.15, -4.95, 3, 0.15, 2.1, M.oak).steps("Tramo", -0.74, y + half, -2.8, 1.48, half, 2.2, M.oak); }
		});
		k.set("Ascensor", 1.6, S, -3, 0, (c) => lift(c, { levels: [0, 1, 2, 3, 4].map((f) => f * RISE), top: HUT - S, pit: S, finish: M.marble, roofStop: true }));
	});
	k.set("Muros interiores", 0, 0, 0, 0, () => {
		for (let f = 0; f < FLOORS; f++) {
			const w = { base: level(f), height: RISE - 0.2, thickness: I, along: "x" as const }, y = level(f), closed = f === 0;
			k.set(f ? `Piso ${f}` : "Planta baja", 0, 0, 0, 0, () => {
				k.muro("Muro trasero", { ...w, at: CORRIDOR, from: -8, to: -3.2, holes: [{ at: -5.5, width: DW }] }).muro("Muro trasero", { ...w, at: CORRIDOR, from: 3.2, to: 8, holes: [{ at: 5.5, width: DW }] });
				for (const x of [-5.5, 5.5]) k.leaf(x - DW / 2 + 0.03, y, closed ? CORRIDOR : CORRIDOR - 0.08, closed ? 0 : 92, M.walnut);
				if (f === 1 || f === 2) {
					k.muro("Muro del pasillo", { ...w, at: UNITS, from: -8, to: 8, holes: [{ at: -3.2, width: DW }, { at: 2, width: DW }] }).door(-3.72, y, UNITS, 0, -90, M.walnut, undefined, `Puerta ${f}A`).door(2.52, y, UNITS, 180, 90, M.walnut, undefined, `Puerta ${f}B`);
					k.muro("Medianera", { ...w, along: "z", at: -1.6, from: 0.36, to: 6 }).muro("Muro del dormitorio", { ...w, along: "z", at: 4.4, from: 0.36, to: 6, holes: [{ at: 1.3, width: DW }] });
					k.block("Piso del departamento", -4.83, y, 3.18, 6.34, 0.02, 5.64, M.parquet).block("Piso del departamento", 3.23, y, 3.18, 9.54, 0.02, 5.64, M.parquet);
				} else for (const x of [-4.8, 4.8]) k.tube("Columna", x, y, UNITS, 0.2, RISE - 0.2, M.plaster);
			});
		}
	});
	k.set("Azotea (techo)", 0, ROOF, 0, 0, () => {
		k.block("Deck", -2, 0, 3, 11.6, 0.04, 5.6, M.deck);
		for (const x of [-7.4, -2.6]) for (const z of [1, 5]) k.block("Poste", x, 0.04, z, 0.12, 2.4, 0.12, M.walnut);
		for (const z of [1, 5]) k.block("Viga de pérgola", -5, 2.44, z, 5.4, 0.14, 0.1, M.walnut);
		for (let i = 0; i < 7; i++) k.block("Listón", -7.4 + i * 0.8, 2.58, 3, 0.06, 0.1, 4.6, M.oak);
		k.set("Tanque de agua", -5.6, 0, -4, 0, () => { for (const x of [-0.8, 0.8]) for (const z of [-0.8, 0.8]) k.block("Pata", x, 0, z, 0.12, 1.6, 0.12, M.graphite); k.tube("Base", 0, 1.6, 0, 1.4, 0.1, M.graphite).tube("Tanque", 0, 1.7, 0, 1.3, 2.1, M.cladding).tube("Aro", 0, 2.1, 0, 1.32, 0.06, M.graphite).tube("Aro", 0, 3.2, 0, 1.32, 0.06, M.graphite).cone("Tapa", 0, 3.8, 0, 1.45, 0.8, M.roofSlate); });
		for (const z of [-4.9, -3]) k.block("Panel solar", 5.6, 0.5, z, 3.6, 0.06, 1.5, tone(M.steel, 0x27406e), { rx: 24 }).block("Soporte", 5.6, 0, z, 3, 0.5, 0.1, M.graphite);
	});
}

/** Corner brick building with a lobby, apartments, a shared office and a roof terrace, joined by stairs and a working lift. */
export function alamedaBuilding(k: Kit, rng: Rng, furnished = true): void {
	shell(k, rng);
	if (!furnished) return;
	k.set("Vestíbulo", 0, S, 0, 0, () => {
		k.set("Recepción", -2.4, 0, 2.6, 90, () => { k.block("Mostrador", 0, 0, 0, 2.4, 1.05, 0.5, M.walnut).block("Tapa", 0, 1.05, 0.02, 2.6, 0.05, 0.62, M.marble).block("Pantalla", 0.5, 1.1, -0.1, 0.55, 0.36, 0.04, M.screen); });
		k.set("Alfombra", 0.4, 0, 3, 90, (c) => F.rug(c, 3.4, 2)).set("Ficus", -1.5, 0, 5.4, 0, F.ficus).set("Ficus", 1.6, 0, 5.4, 0, F.ficus).set("Colgante", 0.4, RISE - 0.22, 3, 0, (c) => F.pendant(c, 0.7, 0.4));
		k.set("Café", -5.8, 0, 0, 0, () => { k.set("Barra", -1.2, 0, 1.6, 90, (c) => F.island(c, 2.2)).set("Mesa", -0.2, 0, 4.4, 0, (c) => F.diningSet(c, 4)); });
		k.set("Biblioteca", 0, 0, 0, 0, () => { k.set("Estantería", 3.4, 0, 1.6, 90, (c) => F.bookcase(c, 1.8)).set("Estantería", 3.4, 0, 3.5, 90, (c) => F.bookcase(c, 1.8)).set("Sofá", 7.45, 0, 3.2, -90, (c) => F.sofa(c)).set("Mesa baja", 6, 0, 3.2, 0, F.coffeeTable).set("Sillón", 5.4, 0, 5, 160, (c) => F.armchair(c, M.mustard)).set("Lámpara", 7.5, 0, 5.4, 0, F.floorLamp); });
	});
	for (const f of [1, 2]) {
		const tint = f === 1 ? [M.teal, M.wool, M.sage] : [M.rust, M.navy, M.clay];
		k.set(`Departamentos del piso ${f}`, 0, level(f) + 0.02, 0, 0, () => {
			k.set("Monoambiente", 0, 0, 0, 0, () => {
				k.set("Cocina", -6.1, 0, 0.7, 0, (c) => F.kitchen(c, 3, tint[2])).set("Cama", -6.85, 0, 4.6, 90, (c) => F.bed(c, 1.6, tint[0])).set("Sofá", -2.15, 0, 3.7, -90, (c) => F.sofa(c, 2.1, tint[0])).set("Mesa baja", -3.6, 0, 3.7, 0, F.coffeeTable).set("Cuadro", -1.69, 1.45, 3.7, -90, (c) => F.picture(c, f, 0.9));
			});
			k.set("Departamento", 0, 0, 0, 0, () => {
				k.set("Cocina", -0.05, 0, 0.7, 0, (c) => F.kitchen(c, 2.8, tint[2])).set("Alfombra", 1.2, 0, 4.3, 0, (c) => F.rug(c, 3, 2.2)).set("Sofá esquinero", 0, 0, 4.3, 90, (c) => F.cornerSofa(c, tint[1])).set("Televisor", 4.08, 0, 4.3, -90, (c) => F.tvUnit(c, 2)).set("Ficus", 3.9, 0, 2.6, 0, F.ficus);
				k.set("Cama", 6.85, 0, 3.2, -90, (c) => F.bed(c, 1.6, tint[1])).set("Mesa de luz", 7.75, 0, 4.4, -90, F.nightstand).set("Placard", 6.4, 0, 0.7, 0, (c) => F.wardrobe(c, 1.8));
			});
		});
		k.set(`Cuartos del fondo del piso ${f}`, 0, level(f), 0, 0, () => {
			if (f === 1) k.set("Cama", -7.4, 0, -4.8, 0, (c) => F.bed(c, 1, M.mustard)).set("Escritorio", -4.2, 0, -5.55, 0, (c) => F.desk(c));
			else k.set("Biblioteca", -7.7, 0, -4.4, 90, (c) => F.bookcase(c, 2)).set("Sillón", -5.6, 0, -4.9, 20, (c) => F.armchair(c, M.olive)).set("Sillón", -4.2, 0, -4.9, -20, (c) => F.armchair(c, M.olive));
		});
	}
	k.set("Oficina compartida", 0, level(3), 0, 0, () => {
		for (const [x, z, yaw] of [[-6.6, 2.2, 0], [-6.6, 4.8, 0], [-3.6, 2.2, 0], [-3.6, 4.8, 0]] as const) k.set("Escritorio", x, 0, z, yaw, (c) => F.desk(c));
		k.set("Mesa de reuniones", 2, 0, 3.4, 0, (c) => F.diningSet(c, 6)).set("Colgante", 2, RISE - 0.22, 3.4, 0, (c) => F.pendant(c, 0.8, 0.3)).set("Estantería abierta", 4.4, 0, 3.4, 90, F.openShelf).set("Sofá", 7.45, 0, 3.2, -90, (c) => F.sofa(c, 2.1, M.mustard)).set("Ficus", 7.4, 0, 5.3, 0, F.ficus);
		k.set("Sala de reuniones", -5.5, 0, -3.9, 0, (c) => F.diningSet(c, 4));
	});
	k.set("Baños", 0, 0, 0, 0, () => { for (const f of [1, 2, 3]) k.set(`Baño del piso ${f}`, 0, level(f), 0, 0, () => { k.set("Ducha", 7.4, 0, -5.4, 0, F.shower).set("Inodoro", 5.6, 0, -5.62, 0, F.toilet).set("Lavatorio", 3.55, 0, -4, 90, (c) => F.vanity(c)); }); });
	k.set("Terraza", 0, ROOF + 0.04, 0, 0, () => {
		k.set("Sillón", -6.4, 0, 3.2, 90, (c) => F.armchair(c, M.linen)).set("Sillón", -3.6, 0, 3.2, -90, (c) => F.armchair(c, M.linen)).set("Mesa baja", -5, 0, 3.2, 0, F.coffeeTable).set("Cantero", 0.4, 0, 5.3, 0, (c) => flowerBed(c, rng, 2.4)).set("Arbusto", 6.6, 0, 4.9, 0, (c) => bush(c, rng)).set("Arbusto", 6.9, 0, 1.6, 0, (c) => bush(c, rng));
	});
	k.set("Luces", 0, 0, 0, 0, () => { k.lamp(0.4, S + 2.4, 2.6, 11, 2).lamp(0, level(2) + 2.4, -0.6, 12, 1.6).lamp(1, level(3) + 2.4, 3, 11, 1.6); });
}

/** The lift alone, for other people's buildings: four stops 3.2 m apart. */
export function loneLift(k: Kit): void {
	const top = 3 * RISE + 2.7, { width: W, depth: D, wall: T } = SHAFT;
	for (const s of [-1, 1]) k.block("Muro del hueco", s * (W + T) / 2, 0, 0, T, S + top, D, M.concrete);
	k.block("Fondo del hueco", 0, 0, -(D + T) / 2, W + 2 * T, S + top, T, M.concrete).block("Techo", 0, S + top, 0, W + 2 * T, 0.12, D + 2 * T, M.concrete);
	k.set("Ascensor", 0, S, 0, 0, (c) => lift(c, { levels: [0, 1, 2, 3].map((f) => f * RISE), top, pit: S, finish: M.concrete }));
	for (let f = 0; f < 4; f++) k.block("Rellano", 0, f * RISE - (f ? 0.05 : 0), D / 2 + T + 1, W + 2 * T, f ? 0.2 : S, 2, M.concrete);
}
