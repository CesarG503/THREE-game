import { ARCH } from "../architecture/ArchitectureBuilder";
import type { Rng } from "../SeededRandom";
import * as F from "./Furniture";
import type { Kit } from "./Kit";
import { M, RAIL, tone } from "./Materials";
import { bush, cherryTree, cypress, flowerBed } from "./Nature";

const { slab: S, doorWidth: DW, interior: I } = ARCH;
/** Finished floor of a house resting on the ground. */
const FL = S + 0.02;

/**
 * Modern two-storey house, 11 × 8 m inside. The staircase crosses a double-height living room and lands on a gallery
 * that looks over it; the bedroom opens onto a balcony that shelters the entrance.
 */
export function miradorHouse(k: Kit, rng: Rng): void {
	const RISE = 3, U = S + RISE, UF = U + 0.02, TOP = U + 2.7, HIGH = TOP + 0.5, edge = -0.6;
	const run = 12 * ARCH.stepGoing, stairZ = -3.37;

	k.set("Terreno y accesos", 0, 0, 0, 0, () => {
		k.block("Losa", 0, 0, 0, 11.4, S, 8.4, M.concrete).block("Terraza", 0.95, 0, 5.35, 9.5, 0.1, 2.3, M.deck);
		for (let i = 0; i < 3; i++) k.block("Laja", 0.4, 0, 7 + i * 0.85, 1.3, 0.05, 0.62, M.stone);
		k.set("Cantero de flores", -4.75, 0, 4.62, 0, (c) => flowerBed(c, rng, 1.8)).set("Ciprés", -4.9, 0, 6, 0, (c) => cypress(c, rng)).set("Arbusto", 5.4, 0, 7.8, 0, (c) => bush(c, rng));
		k.set("Sillón de terraza", 3.1, 0.1, 5.5, -20, (c) => F.armchair(c, M.olive)).set("Sillón de terraza", 4.6, 0.1, 5.5, 20, (c) => F.armchair(c, M.olive)).set("Maceta", 1.45, 0.1, 4.6, 0, F.ficus);
	});
	k.set("Planta baja · pisos", 0, 0, 0, 0, () => {
		k.block("Piso de la sala", -2.65, S, 0, 5.7, 0.02, 8, M.parquet).block("Piso de la cocina", 2.85, S, 2.25, 5.3, 0.02, 3.5, M.tile);
		k.block("Piso del baño", 1.4, S, -1.75, 2.4, 0.02, 4.5, M.tile).block("Piso del estudio", 4.05, S, -1.75, 2.9, 0.02, 4.5, M.parquet);
	});
	k.set("Volumen de la sala", 0, 0, 0, 0, () => {
		const w = { base: S, height: HIGH - S, finish: M.plaster };
		k.muro("Muro del frente", { ...w, along: "x", at: 4.1, from: -5.7, to: edge, holes: [{ at: -3.1, width: 3.6, bottom: 0.3, top: 5.3, panes: 2, fill: M.windowWall, sill: null }] });
		k.muro("Muro del fondo", { ...w, along: "x", at: -4.1, from: -5.7, to: edge, holes: [{ at: -4, width: 1.6, bottom: 3.6, top: 5.1, fill: M.window }] });
		k.muro("Muro lateral", { ...w, along: "z", at: -5.6, from: -4, to: 4, holes: [{ at: 0.4, width: 2.4, bottom: 0.9, top: 2.4, fill: M.window }] });
		k.block("Muro alto", edge - 0.1, TOP, 0, 0.2, HIGH - TOP, 8, M.plaster);
		k.block("Losa del techo", -3.15, HIGH, 0, 5.4, 0.16, 8.7, M.concrete).block("Cielorraso", -3.1, HIGH - 0.03, 0, 4.8, 0.03, 8, M.cladding);
	});
	k.set("Planta baja · muros", 0, 0, 0, 0, () => {
		const w = { base: S, height: RISE - 0.15 };
		k.muro("Muro del frente", { ...w, finish: M.cladding, along: "x", at: 4.1, from: edge, to: 5.5, holes: [{ at: 0.4, width: DW, top: 2.25 }, { at: 3.6, width: 2.8, bottom: 0.9, top: 2.3, fill: M.windowWall }] });
		k.muro("Muro del fondo", { ...w, finish: M.plaster, along: "x", at: -4.1, from: edge, to: 5.7, holes: [{ at: 1.5, width: 0.8, bottom: 1.6, top: 2.3, fill: M.windowFixed }, { at: 4.1, width: 1.6, bottom: 0.9, top: 2.3, fill: M.window }] });
		k.muro("Muro lateral", { ...w, finish: M.plaster, along: "z", at: 5.6, from: -4, to: 4.2, holes: [{ at: -1.6, width: 1.4, bottom: 0.9, top: 2.3, fill: M.window }] });
		k.muro("Muro de los cuartos", { ...w, thickness: I, along: "x", at: 0.5, from: 0.2, to: 5.5, holes: [{ at: 1.5, width: DW }, { at: 3.6, width: DW }] });
		k.muro("Muro de la escalera", { ...w, thickness: I, along: "z", at: 0.14, from: -4, to: 0.56 }).muro("Muro del baño", { ...w, thickness: I, along: "z", at: 2.6, from: -4, to: 0.44 });
		k.door(-0.12, FL, 4.1, 0, 90, M.walnut, 2.23, "Puerta de entrada").door(0.98, FL, 0.5, 0, 90, M.painted, undefined, "Puerta del baño").door(3.08, FL, 0.5, 0, 90, M.painted, undefined, "Puerta del estudio");
		k.block("Alero de entrada", 0.4, 2.42, 4.36, 1.5, 0.07, 0.4, M.graphite);
	});
	k.set("Escalera y galería", 0, 0, 0, 0, () => {
		k.steps("Escalera", edge - run / 2, S, stairZ, 1.22, RISE, run, M.oak, 90);
		k.block("Entrepiso", 2.45, U - 0.13, 0, 6.1, 0.13, 8, M.parquet).block("Cielorraso", 2.45, U - 0.15, 0, 6.1, 0.02, 8, M.ceiling).block("Canto del entrepiso", edge - 0.02, U - 0.16, 0, 0.06, 0.2, 8, M.walnut);
		k.rail(edge + 0.03, U, 0.63, 6.74, "z");
	});
	k.set("Planta alta · muros", 0, 0, 0, 0, () => {
		const w = { base: U, height: TOP - U };
		k.block("Faja", 2.45, U - 0.15, 4.1, 6.1, 0.15, 0.2, M.plaster).block("Faja", 2.55, U - 0.15, -4.1, 6.3, 0.15, 0.2, M.plaster).block("Faja", 5.6, U - 0.15, 0.1, 0.2, 0.15, 8.2, M.plaster);
		k.muro("Muro del frente", { ...w, finish: M.cladding, along: "x", at: 4.1, from: edge, to: 5.5, holes: [{ at: 0.4, width: 1, bottom: 0.4, top: 2.3, fill: M.windowFixed }, { at: 2.5, width: DW, top: 2.3 }, { at: 4.25, width: 2, bottom: 0.1, top: 2.3, fill: M.windowWall, sill: null }] });
		k.muro("Muro del fondo", { ...w, finish: M.plaster, along: "x", at: -4.1, from: edge, to: 5.7, holes: [{ at: 2.4, width: 0.8, bottom: 1.6, top: 2.3, fill: M.windowFixed }, { at: 4.4, width: 1.4, bottom: 0.9, top: 2.3, fill: M.window }] });
		k.muro("Muro lateral", { ...w, finish: M.plaster, along: "z", at: 5.6, from: -4, to: 4.2, holes: [{ at: -1.3, width: 1.2, bottom: 0.9, top: 2.3, fill: M.window }] });
		k.muro("Muro de la galería", { ...w, thickness: I, along: "z", at: 1.5, from: -4, to: 4, holes: [{ at: -3, width: DW }, { at: -1.1, width: DW }, { at: 1.1, width: DW }] });
		k.muro("Muro entre cuartos", { ...w, thickness: I, along: "x", at: -0.2, from: 1.56, to: 5.5 }).muro("Muro del baño", { ...w, thickness: I, along: "x", at: -2, from: 1.56, to: 3.3 }).muro("Muro del baño", { ...w, thickness: I, along: "z", at: 3.24, from: -4, to: -2.06 });
		k.door(1.5, UF, -3.52, -90, 90, M.painted, undefined, "Puerta del baño de arriba").door(1.5, UF, -0.58, 90, -90, M.painted, undefined, "Puerta del segundo dormitorio").door(1.5, UF, 1.62, 90, -90, M.painted, undefined, "Puerta del dormitorio principal").door(1.98, UF, 4.1, 0, 90, M.walnut, 2.28, "Puerta del balcón");
	});
	k.set("Balcón", 0, 0, 0, 0, () => {
		k.block("Losa del balcón", 2.55, U - 0.15, 4.95, 6.3, 0.17, 1.5, M.concrete).block("Deck", 2.55, U + 0.02, 4.92, 6.1, 0.02, 1.4, M.deck).block("Cielo del alero", 2.55, U - 0.17, 4.95, 6.3, 0.02, 1.5, M.cladding);
		k.rail(2.55, U + 0.02, 5.66, 6.1, "x").block("Pantalla lateral", 5.6, S, 4.95, 0.2, TOP - S, 1.5, M.plaster).block("Listones", -0.55, U + 0.02, 4.95, 1.45, TOP - U - 0.02, 0.05, RAIL.slats, { ry: 90 });
		k.set("Maceta", 5.1, U + 0.04, 5.2, 0, (c) => F.pot(c, 0.4, 0.2, "flowers", 0.7, M.graphite)).set("Sillón", 4.35, U + 0.04, 4.75, -75, (c) => F.armchair(c, M.linen));
	});
	k.set("Techo", 0, 0, 0, 0, () => {
		k.block("Cielorraso", 2.45, TOP, 0, 6.1, 0.03, 8, M.ceiling).block("Losa del techo", 2.55, TOP + 0.03, 0.75, 6.5, 0.17, 10.1, M.concrete).block("Cenefa", 2.55, TOP - 0.02, 5.78, 6.5, 0.24, 0.06, M.graphite);
	});
	k.set("Sala", 0, FL, 0, 0, () => {
		k.set("Alfombra", -2.95, 0, 0.75, 0, (c) => F.rug(c, 3, 2.3)).set("Sofá esquinero", -3.95, 0, 0.75, 90, (c) => F.cornerSofa(c)).set("Mesa baja", -2.55, 0, 0.75, 0, F.coffeeTable);
		k.set("Sillón", -2.1, 0, 2.75, -160, (c) => F.armchair(c)).set("Lámpara de pie", -5.15, 0, -1.2, 0, F.floorLamp).set("Ficus", -5.05, 0, 3.35, 0, F.ficus);
		k.set("Mueble del televisor", -0.18, 0, -0.95, -90, (c) => F.tvUnit(c, 2)).set("Biblioteca bajo la escalera", -1.75, 0, -2.56, 0, (c) => F.bookcase(c, 1.6, 3, M.oak));
		k.set("Colgante", -2.9, HIGH - S - 0.05, 0.6, 0, (c) => F.pendant(c, 2.3, 0.34)).set("Colgante", -2.3, HIGH - S - 0.05, 1.2, 0, (c) => F.pendant(c, 2.9, 0.26)).set("Cuadro", -5.47, 1.5, -2, 90, (c) => F.picture(c, 0, 1));
	});
	k.set("Cocina y comedor", 0, FL, 0, 0, () => {
		k.set("Cocina", 5.17, 0, 2.2, -90, (c) => F.kitchen(c, 3.4)).set("Isla", 3.35, 0, 2.35, -90, (c) => F.island(c, 1.6)).set("Colgante", 3.35, 2.68, 2, 0, (c) => F.pendant(c, 0.8, 0.17)).set("Colgante", 3.35, 2.68, 2.8, 0, (c) => F.pendant(c, 0.8, 0.17));
	});
	k.set("Baño", 0, FL, 0, 0, () => { k.set("Ducha", 0.75, 0, -3.45, 0, F.shower).set("Inodoro", 2.0, 0, -3.62, 0, F.toilet).set("Lavatorio", 0.46, 0, -1.6, 90, (c) => F.vanity(c)); });
	k.set("Estudio", 0, FL, 0, 0, () => { k.set("Escritorio", 4.4, 0, -3.6, 0, (c) => F.desk(c)).set("Biblioteca", 2.84, 0, -1.9, 90, (c) => F.bookcase(c, 1.8)).set("Cuadro", 5.47, 1.35, -3.2, -90, (c) => F.picture(c, 3, 0.7)); });
	k.set("Galería", 0, UF, 0, 0, () => { k.set("Estantería abierta", 1.24, 0, 2.55, -90, F.openShelf).set("Sillón de lectura", 0.35, 0, 3.35, 180, (c) => F.armchair(c, M.mustard)); });
	k.set("Dormitorio principal", 0, UF, 0, 0, () => {
		k.set("Cama", 4.35, 0, 1.75, -90, (c) => F.bed(c)).set("Mesa de luz", 5.25, 0, 0.55, -90, F.nightstand).set("Mesa de luz", 5.25, 0, 2.95, -90, F.nightstand).set("Placard", 3.1, 0, 0.18, 0, (c) => F.wardrobe(c, 1.8));
		k.set("Alfombra", 3.1, 0, 1.9, 90, (c) => F.rug(c, 2.2, 1.4)).set("Cuadro", 5.47, 1.35, 1.75, -90, (c) => F.picture(c, 2, 0.8));
	});
	k.set("Segundo dormitorio", 0, UF, 0, 0, () => { k.set("Cama", 4.9, 0, -2.9, 0, (c) => F.bed(c, 1, M.rust, -1)).set("Cómoda", 3.5, 0, -0.5, 180, (c) => F.tvUnit(c, 1.6)).set("Planta", 3.62, 0, -3.6, 0, (c) => F.pot(c, 0.34, 0.17, "tuft", 0.8)); });
	k.set("Baño de arriba", 0, UF, 0, 0, () => { k.set("Lavatorio", 2.4, 0, -2.32, 180, (c) => F.vanity(c)).set("Inodoro", 2.85, 0, -3.62, 0, F.toilet); });
	k.set("Luces", 0, 0, 0, 0, () => { k.lamp(-2.8, 3.1, 0.8, 9, 2.4).lamp(3.2, 2.2, 1.4, 7, 1.6).lamp(3, U + 2, 0.6, 7, 1.5); });
}

/** One-room cottage, 7 × 5.6 m inside: tiled gable roof open to the beams, brick chimney with a lit fireplace, porch and fenced garden. */
export function cottage(k: Kit, rng: Rng): void {
	const X = 3.5, Z = 2.8, EAVE = S + 2.4, half = Z + 0.2, rise = 2.3, tilt = Math.atan2(rise, half), deg = (tilt * 180) / Math.PI, out = 0.5, shutter = tone(M.painted, 0x6f8f86);
	k.set("Jardín", 0, 0, 0, 0, () => {
		k.block("Losa", 0, 0, 0, 7.4, S, 6, M.stone).block("Porche", -0.6, 0, 3.75, 3, S, 1.5, M.deck);
		for (let i = 0; i < 3; i++) k.block("Laja", -0.6 + (i % 2) * 0.16, 0, 4.95 + i * 0.75, 0.95, 0.05, 0.55, M.stone);
		for (const [x, w] of [[-3.1, 3.4], [2.5, 4.6]] as const) k.rail(x, 0, 6.9, w, "x", RAIL.fence);
		for (const x of [-4.8, 4.8]) k.rail(x, 0, 5, 3.8, "z", RAIL.fence);
		k.set("Cantero", 2.2, 0, 3.4, 0, (c) => flowerBed(c, rng, 2.2)).set("Cerezo", -3.6, 0, 5.2, 0, (c) => cherryTree(c, rng)).set("Arbusto", 3.9, 0, 5.9, 0, (c) => bush(c, rng));
	});
	k.set("Muros", 0, 0, 0, 0, () => {
		const w = { base: S, height: 2.4, finish: M.plaster };
		k.muro("Muro del frente", { ...w, along: "x", at: Z + 0.1, from: -X - 0.2, to: X + 0.2, holes: [{ at: -0.6, width: DW, top: 2.15 }, { at: 1.9, width: 1.5, bottom: 0.9, top: 2.1, fill: M.windowWhite }, { at: -2.55, width: 1, bottom: 0.9, top: 2.1, fill: M.windowWhite }] });
		k.muro("Muro del fondo", { ...w, along: "x", at: -Z - 0.1, from: -X - 0.2, to: X + 0.2, holes: [{ at: 1.3, width: 1.5, bottom: 0.9, top: 2.1, fill: M.windowWhite }] });
		k.muro("Muro lateral", { ...w, along: "z", at: -X - 0.1, from: -Z, to: Z, holes: [{ at: -0.1, width: 1.2, bottom: 0.9, top: 2.1, fill: M.windowWhite }] }).muro("Muro de la chimenea", { ...w, along: "z", at: X + 0.1, from: -Z, to: Z });
		for (const [x, d] of [[1.9, 0.75], [-2.55, 0.5]] as const) for (const s of [-1, 1]) k.block("Postigo", x + s * (d + 0.2), S + 0.9, 3.03, 0.36, 1.2, 0.04, shutter);
		for (const x of [-X - 0.1, X + 0.1]) for (const s of [-1, 1]) k.wedge("Hastial", x, EAVE, (s * half) / 2, half, rise, 0.2, M.plaster, s * -90);
		k.door(-1.12, FL, 2.9, 0, 90, shutter, 2.13, "Puerta de entrada").block("Piso", 0, S, 0, 7, 0.02, 5.6, M.parquet);
	});
	k.set("Techo", 0, 0, 0, 0, () => {
		const long = half / Math.cos(tilt) + out, mid = long / 2, t = 0.14;
		for (const s of [-1, 1]) k.block("Faldón de tejas", 0, EAVE + rise - mid * Math.sin(tilt) + (t / 2) * Math.cos(tilt) - t / 2, s * (mid * Math.cos(tilt) + (t / 2) * Math.sin(tilt)), 8.3, t, long, M.roofTile, { rx: s * deg });
		k.block("Cumbrera", 0, EAVE + rise + 0.05, 0, 8.36, 0.16, 0.26, tone(M.clay, 0xb05c3e));
		for (const x of [-2.2, 0, 2.2]) k.block("Tirante", x, EAVE - 0.18, 0, 0.16, 0.18, 5.6, M.walnut);
		k.block("Alero del porche", -0.6, S + 2.42, 3.85, 3.2, 0.09, 1.75, M.roofTile, { rx: 14 });
		for (const x of [-1.95, 0.75]) k.block("Poste", x, S, 4.4, 0.12, 2.24, 0.12, M.oak);
	});
	k.set("Chimenea", X - 0.06, 0, -0.1, -90, () => {
		k.block("Tiro", 0, 0, -0.42, 1.1, EAVE + rise + 0.8, 0.6, M.brick).block("Corona", 0, EAVE + rise + 0.8, -0.42, 1.24, 0.12, 0.74, M.concrete);
		k.block("Frente", 0, FL, 0.06, 1.7, 1.15, 0.36, M.brick).block("Hogar", 0, FL + 0.1, 0.245, 0.9, 0.7, 0.012, M.black).block("Repisa", 0, FL + 1.15, 0.1, 1.9, 0.09, 0.46, M.walnut).block("Base", 0, FL, 0.42, 1.5, 0.06, 0.4, M.stone);
		for (const [x, r] of [[-0.12, 0.06], [0.12, 0.05]] as const) k.tube("Leño", x, FL + 0.02, 0.38, r, 0.55, M.bark, { rz: 90 });
		k.cone("Llama", -0.1, FL + 0.16, 0.36, 0.1, 0.36, tone(M.bulb, 0xff9a3c), { soft: true }).cone("Llama", 0.1, FL + 0.16, 0.36, 0.08, 0.26, tone(M.bulb, 0xffcf5a), { soft: true });
		k.set("Cuadro", 0, FL + 1.4, -0.09, 0, (c) => F.picture(c, 0, 0.7)).set("Florero", 0.7, FL + 1.24, 0.1, 0, (c) => F.pot(c, 0.16, 0.07, "flowers", 0.34));
	});
	k.set("Interior", 0, FL, 0, 0, () => {
		k.set("Alfombra", 1.3, 0, -0.1, 90, (c) => F.rug(c, 2, 1.5)).set("Sillón", 1.3, 0, 0.75, 120, (c) => F.armchair(c)).set("Sillón", 1.3, 0, -1, 60, (c) => F.armchair(c, M.olive));
		k.set("Cama", -2.35, 0, 1.8, 90, (c) => F.bed(c, 1.5, M.rust)).set("Cocina", -1.95, 0, -2.45, 0, (c) => F.kitchen(c, 3, shutter)).set("Biblioteca baja", 2.6, 0, 2.6, 180, (c) => F.bookcase(c, 1.5, 3, M.oak));
	});
	k.set("Luces", 0, 0, 0, 0, () => { k.lamp(2.6, S + 0.9, -0.1, 6, 2.2).lamp(-1, S + 2.5, 0, 8, 1.4); });
}
