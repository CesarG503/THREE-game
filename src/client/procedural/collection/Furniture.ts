import { placeAt } from "../architecture/ArchitectureBuilder";
import type { Kit } from "./Kit";
import { art, bookRow, leaves, M, tone, turned, type Finish } from "./Materials";

/* Every piece stands on y = 0, is centred on the origin and faces +z. */

const legs = (k: Kit, w: number, d: number, h: number, f: Finish, r = 0.025) => { for (const x of [-1, 1]) for (const z of [-1, 1]) k.tube("Pata", x * (w / 2 - 0.06), 0, z * (d / 2 - 0.06), r, h, f); };

export function sofa(k: Kit, w = 2.1, f: Finish = M.teal): void {
	const seats = Math.max(1, Math.round((w - 0.4) / 0.8)), sw = (w - 0.4) / seats;
	k.block("Base del sofá", 0, 0.1, 0, w, 0.2, 0.9, f, { logic: placeAt("descansar", "Descansar", "rest", -0.2, 0.95, undefined, 0, { x: 0, y: 0.27, z: 0.14 }) });
	k.block("Respaldo", 0, 0.3, -0.36, w - 0.4, 0.5, 0.18, f, { rx: -8 });
	for (const s of [-1, 1]) k.block("Apoyabrazos", s * (w / 2 - 0.1), 0.1, 0, 0.2, 0.52, 0.9, f);
	for (let i = 0; i < seats; i++) k.block("Almohadón", -w / 2 + 0.2 + sw * (i + 0.5), 0.3, 0.06, sw - 0.02, 0.17, 0.74, tone(f, lighten(f.color)));
	k.block("Cojín", -w / 2 + 0.42, 0.47, -0.16, 0.42, 0.42, 0.13, M.mustard, { rx: -18, rz: 8 });
	k.block("Zócalo", 0, 0, 0, w - 0.2, 0.1, 0.7, M.walnut);
}

/** Corner sofa: long side at the back, chaise towards +z on the left. */
export function cornerSofa(k: Kit, f: Finish = M.wool): void {
	const light = tone(f, lighten(f.color));
	k.block("Zócalo", 0, 0, 0, 2.7, 0.1, 0.72, M.walnut).block("Zócalo", -0.95, 0, 0.8, 0.8, 0.1, 1, M.walnut);
	k.block("Base larga", 0, 0.1, 0, 2.9, 0.22, 0.95, f, { logic: placeAt("descansar", "Descansar", "rest", -0.21, 0.98, undefined, 0, { x: 0.05, y: 0.27, z: 0.16 }) }).block("Base del diván", -0.95, 0.1, 0.95, 1, 0.22, 0.95, f);
	k.block("Respaldo largo", 0, 0.32, -0.38, 2.9, 0.48, 0.19, f).block("Respaldo lateral", -1.36, 0.32, 0.5, 0.18, 0.48, 1.8, f).block("Apoyabrazos", 1.36, 0.32, 0.09, 0.18, 0.28, 0.76, f);
	k.block("Almohadón", 0.05, 0.32, 0.1, 0.96, 0.16, 0.74, light).block("Almohadón", 0.92, 0.32, 0.1, 0.72, 0.16, 0.74, light).block("Almohadón del diván", -0.86, 0.32, 0.55, 0.8, 0.16, 1.66, light);
	k.block("Cojín", 1.02, 0.5, -0.18, 0.44, 0.42, 0.13, M.rust, { rx: -16, rz: -7 }).block("Cojín", 0.62, 0.5, -0.17, 0.4, 0.38, 0.13, M.mustard, { rx: -16, rz: 6 }).block("Cojín", -1.12, 0.5, -0.12, 0.44, 0.42, 0.13, M.teal, { rx: -16, ry: 30 });
	k.block("Manta", -0.72, 0.485, 1.02, 0.56, 0.02, 0.5, M.rust);
}

export function armchair(k: Kit, f: Finish = M.rust): void {
	legs(k, 0.74, 0.74, 0.18, M.walnut);
	k.block("Asiento", 0, 0.18, 0.02, 0.62, 0.26, 0.68, f, { logic: placeAt("descansar", "Descansar", "rest", -0.31, 1, undefined, -0.2, { x: 0, y: 0.13, z: 0.08 }) });
	k.block("Respaldo", 0, 0.4, -0.31, 0.62, 0.55, 0.15, f, { rx: -12 });
	for (const s of [-1, 1]) k.block("Apoyabrazos", s * 0.37, 0.18, 0, 0.13, 0.42, 0.74, f);
	k.block("Cojín lumbar", 0, 0.45, -0.16, 0.46, 0.24, 0.11, M.linen, { rx: -14 });
}

export function coffeeTable(k: Kit): void {
	k.tube("Tapa", 0, 0.34, 0, 0.5, 0.05, M.oak).tube("Pie", 0, 0, 0, 0.3, 0.34, M.walnut);
	k.block("Libro", -0.14, 0.39, 0.1, 0.3, 0.04, 0.22, M.teal, { ry: 14 }).block("Libro", -0.13, 0.43, 0.1, 0.25, 0.03, 0.19, M.linen, { ry: 28 });
	k.tube("Taza", 0.2, 0.39, -0.08, 0.045, 0.09, M.porcelain).tube("Florero", 0.08, 0.39, -0.24, 0.05, 0.16, M.clay);
}

export const rug = (k: Kit, w = 2.6, d = 1.9): void => { k.block("Alfombra", 0, 0, 0, w, 0.015, d, M.rug, { soft: true }); };

/** Wall library filled with books: the whole row of spines is one picture per shelf. */
export function bookcase(k: Kit, w = 1.2, shelves = 5, wood: Finish = M.walnut): void {
	const step = 0.38, h = shelves * step + 0.1, d = 0.32;
	for (const s of [-1, 1]) k.block("Lateral", s * (w / 2 - 0.015), 0, 0, 0.03, h, d, turned(wood));
	k.block("Zócalo", 0, 0, 0, w - 0.06, 0.08, d - 0.02, wood).block("Cornisa", 0, h, 0, w + 0.06, 0.04, d + 0.04, wood);
	for (let i = 0; i < shelves; i++) {
		if (i) k.block("Estante", 0, 0.08 + i * step - 0.03, 0, w - 0.06, 0.03, d, wood);
		k.block("Libros", 0, 0.08 + i * step, -0.04, w - 0.06, step - 0.03, d - 0.08, bookRow(i));
	}
	k.tube("Jarrón", w / 2 - 0.22, h + 0.04, 0, 0.07, 0.22, M.clay).block("Caja", -w / 2 + 0.26, h + 0.04, 0, 0.32, 0.17, 0.24, M.olive);
}

/** Open metal and oak shelving with plants, boxes, a record player and a few books. */
export function openShelf(k: Kit): void {
	const w = 1.4, d = 0.36, h = 1.95;
	for (const x of [-1, 1]) for (const z of [-1, 1]) k.block("Montante", x * (w / 2 - 0.015), 0, z * (d / 2 - 0.015), 0.03, h, 0.03, M.graphite);
	[0.12, 0.56, 1.02, 1.46, 1.92].forEach((y) => k.block("Balda", 0, y, 0, w, 0.03, d, M.oak));
	k.block("Canasto", -0.42, 0.15, 0, 0.4, 0.26, 0.3, M.wool).block("Canasto", 0.05, 0.15, 0, 0.4, 0.26, 0.3, M.wool).block("Archivador", 0.48, 0.15, 0, 0.3, 0.32, 0.28, M.navy);
	k.block("Tocadiscos", -0.36, 0.59, 0, 0.46, 0.12, 0.34, M.walnut).tube("Disco", -0.4, 0.71, 0, 0.14, 0.01, M.black).block("Discos", 0.34, 0.59, 0, 0.5, 0.31, 0.26, bookRow(1));
	k.block("Libros", -0.3, 1.05, 0, 0.7, 0.32, 0.22, bookRow(2)).ball("Escultura", 0.36, 1.17, 0, 0.12, M.brass).tube("Base", 0.36, 1.05, 0, 0.07, 0.03, M.walnut);
	k.block("Cuadro apoyado", 0.32, 1.49, -0.05, 0.34, 0.38, 0.02, art(1), { rx: -8 });
	k.set("Planta", -0.36, 1.49, 0, 0, (p) => pot(p, 0.16, 0.12, "tuft", 0.42)).set("Planta colgante", 0.4, 1.95, 0, 0, (p) => pot(p, 0.14, 0.11, "tuft", 0.36));
}

/** Low sideboard under the television. */
export function tvUnit(k: Kit, w = 2.1): void {
	k.block("Mueble", 0, 0.14, 0, w, 0.38, 0.42, M.walnut).block("Tapa", 0, 0.52, 0, w + 0.03, 0.03, 0.45, M.oak);
	k.block("Pie", -w / 2 + 0.2, 0, 0, 0.06, 0.14, 0.34, M.black).block("Pie", w / 2 - 0.2, 0, 0, 0.06, 0.14, 0.34, M.black);
	for (let i = 0; i < 3; i++) k.block("Frente", (i - 1) * (w / 3), 0.17, 0.212, w / 3 - 0.03, 0.32, 0.02, i === 1 ? tone(M.cladding, 0xc98f60) : M.oak);
	k.block("Televisor", 0, 0.66, -0.08, 1.46, 0.84, 0.05, M.screen).block("Base del televisor", 0, 0.55, -0.08, 0.5, 0.12, 0.16, M.graphite).block("Barra de sonido", 0, 0.55, 0.1, 0.8, 0.07, 0.09, M.black);
	k.set("Planta", w / 2 - 0.18, 0.55, 0, 0, (p) => pot(p, 0.15, 0.1, "tuft", 0.4));
}

export function chair(k: Kit, f: Finish = M.linen, wood: Finish = M.oak): void {
	legs(k, 0.46, 0.46, 0.44, wood, 0.02);
	k.block("Asiento", 0, 0.44, 0, 0.46, 0.06, 0.46, f, { logic: placeAt("sentarse", "Sentarse", "rest", -0.47, 0.8, { x: 1, z: 0 }, 0, { x: 0, y: 0.03, z: 0.04, yaw: 0 }) }).block("Respaldo", 0, 0.62, -0.21, 0.44, 0.3, 0.04, wood, { rx: -8 });
	for (const s of [-1, 1]) k.block("Montante", s * 0.19, 0.48, -0.2, 0.035, 0.2, 0.035, wood, { rx: -8 });
}

export function diningSet(k: Kit, seats = 4): void {
	const w = seats > 4 ? 2.1 : 1.5, per = seats / 2;
	k.block("Tapa", 0, 0.71, 0, w, 0.05, 0.92, M.oak);
	for (const s of [-1, 1]) k.block("Pata en A", s * (w / 2 - 0.22), 0, 0, 0.07, 0.72, 0.62, M.graphite);
	k.block("Camino de mesa", 0, 0.76, 0, w * 0.7, 0.008, 0.3, M.linen).tube("Fuente", 0, 0.768, 0, 0.17, 0.05, M.clay);
	[[-0.05, 0.03], [0.06, 0.02], [0, -0.06]].forEach(([x, z], i) => k.ball("Fruta", x!, 0.845, z!, 0.052, [M.rust, M.mustard, M.olive][i]!));
	for (let i = 0; i < per; i++) { const x = (i - (per - 1) / 2) * (w / per); k.set("Silla", x, 0, -0.66, 0, (c) => chair(c)).set("Silla", x, 0, 0.66, 180, (c) => chair(c)); }
}

/** Kitchen run against a wall: fridge, oven column, sink, hob, hood and wall units. `w` of 3 m or more. */
export function kitchen(k: Kit, w = 3.4, front: Finish = M.sage): void {
	const run = w - 0.72, cx = 0.36;
	k.block("Heladera", -w / 2 + 0.35, 0, 0, 0.7, 1.92, 0.68, M.steel).block("Junta de la heladera", -w / 2 + 0.35, 1.16, 0.343, 0.7, 0.015, 0.006, M.black).block("Tirador", -w / 2 + 0.62, 0.72, 0.36, 0.025, 0.9, 0.03, M.graphite);
	k.block("Bajo mesada", cx, 0.1, 0, run, 0.76, 0.6, front, { logic: placeAt("cocinar", "Cocinar", "work", -0.48, 0.85) }).block("Zócalo", cx, 0, -0.04, run, 0.1, 0.5, M.graphite).block("Mesada", cx, 0.86, 0.01, run, 0.04, 0.64, M.marble);
	const doors = Math.round(run / 0.6);
	for (let i = 0; i < doors; i++) k.block("Tirador", cx - run / 2 + (run / doors) * (i + 0.5), 0.76, 0.31, 0.26, 0.02, 0.025, M.brass);
	k.block("Revestimiento", cx, 0.9, -0.3, run, 0.6, 0.02, M.tileGreen);
	const hob = cx + run / 2 - 0.55, sink = cx - run / 2 + 0.6;
	k.block("Horno", hob, 0.2, 0.302, 0.56, 0.5, 0.02, M.black).block("Anafe", hob, 0.9, 0, 0.56, 0.012, 0.46, M.black);
	k.tube("Olla", hob - 0.13, 0.912, -0.08, 0.11, 0.13, M.brass).block("Pileta", sink, 0.896, 0.02, 0.5, 0.01, 0.38, M.steel).tube("Grifo", sink, 0.9, -0.2, 0.015, 0.3, M.brass).block("Pico", sink, 1.19, -0.11, 0.022, 0.022, 0.2, M.brass);
	k.block("Campana", hob, 1.55, -0.1, 0.6, 0.1, 0.42, M.steel).block("Conducto", hob, 1.65, -0.18, 0.26, 0.6, 0.24, M.steel);
	const up = hob - 0.35 - (cx - run / 2);
	k.block("Alacena", cx - run / 2 + up / 2, 1.55, -0.13, up, 0.7, 0.35, M.oak).block("Junta de la alacena", cx - run / 2 + up / 2, 1.55, 0.047, 0.01, 0.7, 0.004, M.walnut);
	k.block("Tabla de cortar", (hob + sink) / 2, 0.9, -0.2, 0.26, 0.36, 0.02, M.walnut, { rx: -10 }).set("Albahaca", (hob + sink) / 2 + 0.26, 0.9, -0.14, 0, (p) => pot(p, 0.11, 0.07, "tuft", 0.24));
}

export function island(k: Kit, w = 1.9): void {
	k.block("Isla", 0, 0, -0.06, w, 0.88, 0.7, M.cladding).block("Mesada", 0, 0.88, 0.04, w + 0.1, 0.05, 1, M.marble);
	const n = w > 1.6 ? 3 : 2;
	for (let i = 0; i < n; i++) k.set("Banqueta", (i - (n - 1) / 2) * 0.6, 0, 0.62, 180, stool);
	k.tube("Frutero", -w / 4, 0.93, 0, 0.15, 0.05, M.walnut).ball("Limón", -w / 4 - 0.04, 1.01, 0.02, 0.05, M.mustard).ball("Limón", -w / 4 + 0.06, 1.01, -0.03, 0.05, M.mustard);
}
export function stool(k: Kit): void { k.tube("Base", 0, 0, 0, 0.19, 0.02, M.graphite).tube("Columna", 0, 0.02, 0, 0.025, 0.6, M.graphite).tube("Asiento", 0, 0.62, 0, 0.18, 0.07, M.rust); }

/** `side` is the free one, to get in and out: 1 its right, -1 its left. */
export function bed(k: Kit, w = 1.6, blanket: Finish = M.teal, side: 1 | -1 = 1): void {
	k.block("Base de la cama", 0, 0.08, 0, w + 0.1, 0.22, 2.1, M.oak, { logic: placeAt("dormir", "Descansar", "rest", -0.19, w / 2 + 0.45, { x: side, z: 0 }, 0, { x: side * (w / 2 - 0.2), y: 0.36, z: 0 }) }).block("Zócalo", 0, 0, 0, w - 0.2, 0.08, 1.8, M.walnut);
	k.block("Cabecera", 0, 0.08, -1.08, w + 0.24, 1.02, 0.09, M.wool).block("Moldura", 0, 1.1, -1.08, w + 0.28, 0.03, 0.12, M.oak);
	k.block("Colchón", 0, 0.3, 0.02, w, 0.22, 1.98, M.linen).block("Manta", 0, 0.32, 0.42, w + 0.04, 0.23, 1.2, blanket).block("Doblez", 0, 0.55, -0.12, w + 0.02, 0.03, 0.24, M.linen);
	const n = w > 1.2 ? 2 : 1;
	for (let i = 0; i < n; i++) k.block("Almohada", (i - (n - 1) / 2) * 0.76, 0.54, -0.72, 0.64, 0.14, 0.4, M.linen, { rx: -16 });
	k.block("Cojín", 0, 0.56, -0.46, 0.42, 0.3, 0.12, M.mustard, { rx: -24 });
}
export function nightstand(k: Kit): void {
	legs(k, 0.46, 0.4, 0.16, M.walnut, 0.018);
	k.block("Mesa de luz", 0, 0.16, 0, 0.46, 0.34, 0.4, M.walnut).block("Cajón", 0, 0.23, 0.201, 0.4, 0.2, 0.015, M.oak).ball("Pomo", 0, 0.33, 0.22, 0.018, M.brass);
	k.tube("Pie de lámpara", 0, 0.5, -0.04, 0.05, 0.2, M.clay).tube("Pantalla", 0, 0.7, -0.04, 0.12, 0.18, M.bulb);
}
export function wardrobe(k: Kit, w = 1.8): void {
	k.block("Cuerpo", 0, 0.06, 0, w, 2.24, 0.6, M.painted).block("Zócalo", 0, 0, -0.03, w - 0.04, 0.06, 0.5, M.graphite).block("Cornisa", 0, 2.3, 0.01, w + 0.06, 0.05, 0.66, M.oak);
	const n = Math.round(w / 0.6);
	for (let i = 0; i < n; i++) { const x = -w / 2 + (w / n) * (i + 0.5); k.block("Puerta", x, 0.1, 0.305, w / n - 0.02, 2.16, 0.02, i % 3 === 1 ? turned(M.oak) : M.painted).block("Tirador", x + (i % 2 ? -1 : 1) * (w / n / 2 - 0.07), 1.0, 0.325, 0.018, 0.34, 0.02, M.brass); }
}
export function desk(k: Kit, w = 1.5): void {
	k.block("Tapa", 0, 0.72, 0, w, 0.04, 0.68, M.oak, { logic: placeAt("trabajar", "Trabajar", "work", -0.74, 0.8, undefined, -0.8) }).block("Cajonera", w / 2 - 0.24, 0, 0, 0.42, 0.72, 0.58, M.painted);
	for (let i = 0; i < 3; i++) k.block("Cajón", w / 2 - 0.24, 0.06 + i * 0.22, 0.295, 0.38, 0.2, 0.015, i === 2 ? M.sage : M.painted);
	for (const z of [-1, 1]) k.block("Pata", -w / 2 + 0.05, 0, z * 0.28, 0.04, 0.72, 0.04, M.graphite);
	k.block("Pantalla", -0.12, 0.88, -0.18, 0.72, 0.42, 0.03, M.screen).block("Soporte", -0.12, 0.76, -0.2, 0.2, 0.14, 0.12, M.steel).block("Teclado", -0.12, 0.76, 0.1, 0.44, 0.02, 0.15, M.steel);
	k.block("Libros", w / 2 - 0.22, 0.76, -0.16, 0.34, 0.26, 0.2, bookRow(3)).tube("Lapicero", w / 2 - 0.24, 0.76, 0.1, 0.04, 0.1, M.clay);
	k.set("Silla de trabajo", -0.12, 0, 0.62, 180, officeChair);
}
export function officeChair(k: Kit): void {
	k.tube("Base", 0, 0, 0, 0.27, 0.05, M.graphite).tube("Columna", 0, 0.05, 0, 0.03, 0.36, M.steel).block("Asiento", 0, 0.41, 0, 0.48, 0.09, 0.46, M.navy).block("Respaldo", 0, 0.58, -0.22, 0.44, 0.5, 0.06, M.navy, { rx: -8 });
}

export function floorLamp(k: Kit): void { k.tube("Base", 0, 0, 0, 0.15, 0.03, M.graphite).tube("Caño", 0, 0.03, 0, 0.013, 1.42, M.brass).tube("Pantalla", 0, 1.36, 0, 0.2, 0.28, M.bulb); }
/** Hangs down from its origin, which sits on the ceiling. */
export function pendant(k: Kit, drop = 0.9, r = 0.2): void { k.tube("Cable", 0, -drop, 0, 0.008, drop, M.black, { soft: true }).cone("Pantalla", 0, -drop - r * 0.9, 0, r, r, M.brass, { soft: true }).ball("Foco", 0, -drop - r * 0.92, 0, r * 0.36, M.bulb, { soft: true }); }

/** Pot with crossed cut-out foliage. */
export function pot(k: Kit, h: number, r: number, plant: "tuft" | "flowers", size: number, f: Finish = M.clay): void {
	k.tube("Maceta", 0, 0, 0, r, h, f);
	for (const ry of [0, 90]) k.block("Hojas", 0, h - 0.02, 0, size, size, 0.012, M[plant], { ry, soft: true });
}
/** Tall indoor plant: trunk, soil and leafy balls. */
export function ficus(k: Kit): void {
	k.tube("Maceta", 0, 0, 0, 0.22, 0.4, M.porcelain).tube("Tierra", 0, 0.4, 0, 0.2, 0.01, M.soil).tube("Tronco", 0.02, 0.4, 0, 0.03, 0.8, M.bark, { rz: 4 });
	([[0, 1.35, 0, 0.32, 0x7fa86a], [0.2, 1.16, 0.08, 0.22, 0x6a955b], [-0.19, 1.2, -0.05, 0.23, 0x739f60], [0.04, 1.64, 0.03, 0.23, 0x92ba78]] as const).forEach(([x, y, z, r, c]) => k.ball("Follaje", x, y, z, r, leaves(c, 2), { soft: true }));
}

export const picture = (k: Kit, i: number, size = 0.8): void => { k.block("Marco", 0, 0, 0, size + 0.06, size + 0.06, 0.03, M.walnut).block("Lámina", 0, 0.03, 0.012, size, size, 0.02, art(i)); };

export function toilet(k: Kit): void { k.block("Mochila", 0, 0.38, -0.25, 0.4, 0.42, 0.18, M.porcelain).tube("Taza", 0, 0, 0.05, 0.19, 0.4, M.porcelain).tube("Tapa", 0, 0.4, 0.05, 0.21, 0.035, M.porcelain).block("Botón", 0, 0.8, -0.25, 0.08, 0.01, 0.05, M.steel); }
export function vanity(k: Kit, w = 0.9): void {
	k.block("Mueble", 0, 0.28, 0, w, 0.48, 0.46, M.oak).block("Mesada", 0, 0.76, 0, w + 0.02, 0.04, 0.48, M.marble).tube("Bacha", 0, 0.8, 0.02, 0.18, 0.1, M.porcelain).tube("Grifo", 0, 0.8, -0.18, 0.014, 0.26, M.brass);
	k.block("Espejo", 0, 1.15, -0.21, w * 0.85, 0.85, 0.02, tone(M.steel, 0xdfeef2)).block("Repisa", 0, 1.08, -0.18, w * 0.85, 0.03, 0.1, M.walnut).block("Toalla", w / 2 - 0.14, 0.5, 0.24, 0.2, 0.24, 0.02, M.rust);
}
export function shower(k: Kit): void { k.block("Plato", 0, 0, 0, 1, 0.06, 1, M.porcelain).block("Mampara", 0.49, 0.06, 0, 0.03, 1.95, 1, M.clear).tube("Barral", -0.44, 0.9, -0.44, 0.015, 1.25, M.brass).tube("Duchador", -0.34, 2.13, -0.34, 0.12, 0.02, M.brass); }

export function lighten(c: number, by = 0.1): number { const f = (s: number) => { const v = (c >> s) & 255; return Math.min(255, Math.round(v + (255 - v) * by)) << s; }; return f(16) | f(8) | f(0); }
