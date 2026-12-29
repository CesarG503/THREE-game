import type { Kit } from "../Kit";
import { leaves, M, tone, type Finish } from "../Materials";
import { billboards, streets, trees, volumes, shopRows } from "./cityData";
import { advert, facade, prismFacade, roof, shops, STYLES } from "./Facades";
import { landmarks } from "./Landmarks";

const PAVEMENT: Finish = tone(M.concrete, 0xa9a59c), LAWN = M.lawn;
/** Neighbourhoods keep the editor's tree readable. The names follow the streets. */
const AREAS: [string, number][] = [["Union Square y Gramercy", -1530], ["Flatiron y Madison Square", -1100], ["Koreatown y Herald Square", -480], ["Bryant Park y Garment District", 85], ["Times Square y Grand Central", 420], ["Rockefeller Center", 880], ["Columbus Circle y calle 57", Infinity]];
const areaOf = (v: number): number => AREAS.findIndex(([, top]) => v < top);

/** The part around Bryant Park, between 22nd and 51st streets and from Eighth to Lexington: half of the pieces. */
const midtown = (u: number, v: number): boolean => u > -720 && u < 680 && v > -1530 && v < 830;
type Inside = (u: number, v: number) => boolean;
/** Square metres from which a building gets a roof of its own. The smaller ones are half of the pieces and a seventh of the surface, and only show it from the air. */
const roofedFrom = (u: number, v: number): number => midtown(u, v) ? 450 : 1000;

/** Real footprints and heights as plain boxes. */
function buildings(k: Kit, inside: Inside): void {
	const byArea = AREAS.map((): number[][] => []);
	for (const row of volumes()) if (inside(row[1]! / 10, row[2]! / 10)) byArea[areaOf(row[2]! / 10)]!.push(row);
	byArea.forEach((rows, i) => rows.length && k.set(AREAS[i]![0], 0, 0, 0, 0, () => {
		for (const [shape, u, v, w, d, base, h, style, color, tile, angle, top] of rows as [number, number, number, number, number, number, number, number, number, number, number, number][]) {
			const x = u / 10, z = -v / 10, sx = w / 10, sz = d / 10, y = base / 10, sy = h / 10, f = (shape ? prismFacade : facade)(STYLES[style]!, color, tile / 10);
			if (shape) corner(k, shape - 1, x, y, z, sx, sy, sz, f, top);
			else { k.block("Edificio", x, y, z, sx, sy, sz, f, { ry: angle / 10 }); if (sx * sz > roofedFrom(x, -z)) k.block("Techo", x, y + sy, z, sx + 0.5, 0.6, sz + 0.5, roof(top), { ry: angle / 10 }); }
		}
	}));
}

/** Upright triangular prism in the box (sx, sz): where Broadway cuts a block. `side`: bit 0, square corner to the east; bit 1, to the north. */
function corner(k: Kit, side: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, f: Finish, top: number): void {
	const yaw = [0, 90, 270, 180][side]!, [run, rise] = yaw % 180 ? [sz, sx] : [sx, sz];
	// A ramp stood on its end: its square corner looks to -x and +z before turning.
	const prism = (c: Kit, name: string, base: number, tall: number, grow: number, finish: Finish) => c.part("ramp", name, 0, base + tall / 2, 0, { x: tall, y: rise + grow, z: run + grow }, finish.color, { ...finish.extra, rot: { x: -Math.PI / 2, y: 0, z: 0 } });
	k.set("Esquina", x, y, z, yaw, (c) => { prism(c, "Edificio", 0, sy, 0, f); prism(c, "Techo", sy, 0.6, 0.4, roof(top)); });
}

function ground(k: Kit, inside: Inside): void {
	k.set("Calles y veredas", 0, 0, 0, 0, () => {
		const whole = inside(418, -2012);
		// Thin, so that the streets of a city put on flat ground are half a metre above it.
		k.block("Suelo de la ciudad", -30, -0.4, whole ? 200 : 350, whole ? 2110 : 1500, 0.4, whole ? 3920 : 2480, PAVEMENT).block("Agua y orillas", -30, -0.5, 200, 4000, 0.2, 5800, { color: 0x8fa3b3 });
		const city = { cellSize: 80, width: 9, sidewalk: 3.8, roundabouts: [], streets: streets().filter(([au, av, bu, bv]) => inside((au! + bu!) / 20, (av! + bv!) / 20)).map(([au, av, bu, bv, w, s]) => ({ a: { x: au! / 10, z: -av! / 10 }, b: { x: bu! / 10, z: -bv! / 10 }, width: w! / 10, sidewalk: s! / 10 })) };
		k.part("road_track", "Calles de Manhattan", 0, 0.02, 0, { x: 1, y: 1, z: 1 }, 0x494e55, { logicProperties: { isRoadTrack: true, name: "Calles de Manhattan", width: 9, closed: false, resolution: 1.5, tension: 0.5, elevation: 0.02, banking: 0, whiteLineColor: "#f2f4f8", whiteLineWidth: 0.035, whiteLineInset: 0.07, hasCenterLine: false, curbHeight: 0.14, points: [], heightPoints: [], city } });
	});
	k.set("Parques", 0, 0, 0, 0, () => {
		k.block("Césped de Bryant Park", -30, 0, 0, 108, 0.22, 62, LAWN).block("Terraza de Bryant Park", -30, 0, 0, 160, 0.16, 112, tone(M.concrete, 0xc9bfae));
		if (inside(418, -2012)) k.block("Union Square Park", 418, 0, 2012, 100, 0.2, 200, LAWN).block("Central Park", -237, 0, -1610, 800, 0.2, 270, LAWN);
		k.block("Madison Square Park", 262, 0, 1241, 108, 0.2, 76, LAWN).block("Madison Square Park", 268, 0, 1344, 90, 0.2, 116, LAWN);
	});
}

const CROWNS = [0x6f9a55, 0xd8c04e, 0x93b457];
function grove(k: Kit, inside: Inside): void {
	k.set("Árboles", 0, 0, 0, 0, () => {
		for (const [u, v, h, kind] of trees() as [number, number, number, number][]) {
			if (!inside(u / 10, v / 10)) continue;
			const x = u / 10, z = -v / 10, y = h / 10;
			k.tube("Tronco", x, 0, z, 0.18, y * 0.5, M.bark).ball("Copa", x, y * 0.66, z, y * 0.3, leaves(CROWNS[kind]!, 5), { soft: true });
		}
	});
}

function storefronts(k: Kit, inside: Inside): void {
	k.set("Locales a la calle", 0, 0, 0, 0, () => {
		for (const [u, v, length, side] of shopRows() as [number, number, number, number][]) if (inside(u / 10, v / 10)) k.block("Locales", u / 10 + side * 0.12, 0, -v / 10, length / 10, 4.4, 0.4, shops(length / 10, Math.abs(v) % 8), { ry: 90 });
	});
}

/** Screens on the fronts that look onto Times Square. */
function screens(k: Kit): void {
	k.set("Pantallas de Times Square", 0, 0, 0, 0, () => billboards().forEach(([u, v, width, side, top], i) => {
		const across = side! < 2, out = side! % 2 ? -0.2 : 0.2, x = u! / 10 + (across ? out : 0), z = -v! / 10 - (across ? 0 : out), room = Math.min(top! / 10 - 6, 40);
		const screen = (y: number, w: number, h: number, ad: number) => k.block("Pantalla", x, y, z, w, h, 0.5, advert(ad), { ry: across ? 90 : 0 });
		const w = width! / 10, tall = i % 3 === 1, h = Math.min(room, tall ? 26 : 10 + (i % 2) * 3);
		screen(5.2, tall ? Math.min(w, 11) : w, h, i * 3);
		if (!tall && room > h + 12) screen(6 + h, w * 0.85, Math.min(14, room - h - 1), i * 3 + 4);
	}));
}

const PAINT = [0xf2b51d, 0xf2b51d, 0x2b3036, 0xf2b51d, 0xdadcde, 0x7a2027], GLASS: Finish = { color: 0x1d262d }, TYRE: Finish = { color: 0x17181a };
/** Parked cars and yellow cabs along the avenues. */
function cars(k: Kit, inside: Inside): void {
	k.set("Taxis y autos", 0, 0, 0, 0, () => {
		streets().filter(([au, av, bu, bv]) => inside(au! / 10, av! / 10) && Math.abs(bv! - av!) > 600 && Math.abs(bu! - au!) < 300).forEach(([au, av, bu, bv, w], i) => {
			if (i % 4) return;
			const dx = bu! - au!, dz = av! - bv!, l = Math.hypot(dx, dz), side = i % 8 ? 1 : -1, off = side * (w! / 20 - 1.6), t = 0.35 + (i % 3) * 0.12, color = PAINT[(i >> 2) % PAINT.length]!;
			k.set(color === PAINT[0] ? "Taxi" : "Auto", (au! + dx * t) / 10 - (dz / l) * off, 0.05, (-av! + dz * t) / 10 + (dx / l) * off, (Math.atan2(dx, dz) * 180) / Math.PI, (c) => {
				c.block("Carrocería", 0, 0.35, 0, 1.85, 0.62, 4.7, { color }).block("Cabina", 0, 0.97, -0.2, 1.6, 0.52, 2.5, GLASS).block("Techo", 0, 1.49, -0.2, 1.5, 0.07, 1.9, { color });
				for (const z of [-1.45, 1.45]) c.part("cylinder", "Ruedas", 0, 0.34, z, { x: 0.68, y: 1.9, z: 0.68, radius: 0.34 }, TYRE.color, { rot: { x: 0, y: 0, z: Math.PI / 2 } });
				if (color === PAINT[0]) c.block("Cartel", 0, 1.56, -0.2, 0.7, 0.2, 0.25, { color: 0xfff3c4 });
			});
		});
	});
}

/** Manhattan from 14th street to Central Park and from Ninth to Third Avenue, at real size. `small`: only Midtown. */
export function newYork(k: Kit, small = false): void {
	const inside: Inside = small ? midtown : () => true;
	ground(k, inside); buildings(k, inside); storefronts(k, inside); screens(k); cars(k, inside); k.set("Edificios famosos", 0, 0, 0, 0, () => landmarks(k)); grove(k, inside);
}
