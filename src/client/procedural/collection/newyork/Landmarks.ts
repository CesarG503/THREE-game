import type { Kit } from "../Kit";
import { M, tone, type Finish } from "../Materials";
import { facade, prismFacade, roof, roundFacade, advert } from "./Facades";

/** Landmark silhouettes, kept economical for the city scene. */
export function landmarks(k: Kit): void {
	const stone = (c: number) => facade("caliza", c, 14), ribs = (c: number) => facade("vertical", c, 16), glass = (c: number) => facade("vidrio", c, 16);
	const plain = (color: number): Finish => ({ color });
	const cap = (b: Kit, x: number, y: number, z: number, w: number, d: number, color = 0xaaa69c) => b.block("Cornisa", x, y, z, w + 0.6, 0.4, d + 0.6, roof(color));
	const disc = (b: Kit, name: string, x: number, y: number, z: number, radius: number, depth: number, f: Finish, axis: "x" | "z") => b.part("cylinder", name, x, y, z, { x: radius * 2, y: depth, z: radius * 2, radius }, f.color, { ...f.extra, rot: { x: axis === "z" ? Math.PI / 2 : 0, y: 0, z: axis === "x" ? Math.PI / 2 : 0 } });
	const limestone = stone(0xd8cfbf), metal = tone(M.steel, 0x999da0), dark = plain(0x29343a), gold = plain(0xd2a640);

	k.set("Empire State", 85.5, 0, 601, 0, b => {
		const shaft = ribs(0xe2d8c6);
		b.block("Base", 0, 0, 0, 149, 24, 58, shaft); cap(b, 0, 24, 0, 149, 58);
		b.block("Escalón", 0, 24.4, 0, 117, 49.1, 54, shaft); cap(b, 0, 73.5, 0, 117, 54);
		b.block("Escalón", 0, 73.9, 0, 94, 13.6, 49, shaft); cap(b, 0, 87.5, 0, 94, 49);
		b.block("Escalón", 0, 87.9, 0, 74, 17.1, 45, shaft); cap(b, 0, 105, 0, 74, 45);
		b.block("Fuste", 0, 105.4, 0, 57, 214.6, 41, shaft); cap(b, 0, 320, 0, 57, 41);
		for (const z of [-21.1, 21.1]) b.block("Resalte", 0, 105.4, z, 12, 195, 1, shaft);
		b.block("Mirador", 0, 320.4, 0, 35, 8, 30, shaft); cap(b, 0, 328.4, 0, 35, 30);
		b.tube("Mástil", 0, 328.8, 0, 9, 32, metal); b.tube("Remate", 0, 360.8, 0, 5, 20.2, metal); b.tube("Antena", 0, 381, 0, 0.65, 62, metal);
	});
	k.set("Chrysler", 686, 0, -128.5, 0, b => {
		const f = stone(0xd9d6d0), bright = tone(M.steel, 0xdfe5e9);
		b.block("Base", 0, 0, 0, 62, 60, 61, f); cap(b, 0, 60, 0, 62, 61);
		b.block("Retranqueo", 0, 60.4, 0, 48, 44.6, 48, f); cap(b, 0, 105, 0, 48, 48);
		b.block("Fuste", 0, 105.4, 0, 33, 102.6, 33, f); cap(b, 0, 208, 0, 33, 33);
		for (const [y, w, h] of [[208.4, 31, 14], [222.4, 25, 13], [235.4, 19, 12], [247.4, 13, 12], [259.4, 8, 22.6]]) b.block("Corona", 0, y, 0, w, h, w, bright);
		for (const axis of ["x", "z"] as const) for (const [i, radius] of [12, 10.6, 9.2, 7.6, 6, 4.2].entries()) disc(b, i % 2 ? "Ventanas de la corona" : "Arco de acero", 0, 222.5 + i * 1.5, 0, radius, 31.4 + i * 0.4, i % 2 ? dark : bright, axis);
		for (const x of [-17, 17]) for (const z of [-17, 17]) b.block("Gárgola", x, 180, z, 4, 2, 4, bright);
		b.cone("Aguja", 0, 280, 0, 3.6, 39, bright);
	});
	k.set("Flatiron", 203.5, 0, 1477, 0, b => {
		// Ramp's triangular XY face becomes the horizontal footprint.
		const triangle = (name: string, y: number, h: number, w: number, d: number, f: Finish) => b.part("ramp", name, 0, y + h / 2, 0, { x: h, y: d, z: w }, f.color, { ...f.extra, rot: { x: -Math.PI / 2, y: 0, z: 0 } });
		triangle("Base", 0, 14, 29.6, 62.8, prismFacade("caliza", 0xd8cbb8, 18)); triangle("Moldura", 14, 0.9, 30.4, 64, plain(0xd9cbb4));
		triangle("Cuerpo", 14.9, 60.1, 29, 62, prismFacade("caliza", 0xe6d3b4, 13)); triangle("Moldura", 75, 0.9, 30.2, 63.6, plain(0xd9cbb4));
		triangle("Ático", 75.9, 12.6, 29, 62, prismFacade("caliza", 0xe0cdb0, 13)); triangle("Cornisa", 88.5, 1.6, 32.4, 66, plain(0xcdbfa6)); triangle("Techo", 90.1, 1, 30, 63, roof(0xb9ad9b));
		b.tube("Punta redondeada", -13.5, 0, -29.9, 0.9, 90.7, stone(0xe0cdb0));
	});
	k.set("Grand Central", 487, 0, -158.5, 0, b => {
		const f = tone(M.stone, 0xd8cbb6);
		b.block("Estación", 0, 0, 0, 92, 32, 87, f); cap(b, 0, 32, 0, 92, 87, 0x7f9a8c);
		b.block("Ático", 0, 32.4, 30, 52, 7.2, 24, f); cap(b, 0, 39.6, 30, 52, 24, 0x7f9a8c);
		for (const x of [-23, 0, 23]) { b.block("Ventanal", x, 5, 43.7, 15, 21, 0.3, dark); disc(b, "Arco", x, 26, 43.7, 7.5, 0.3, dark, "z"); }
		for (const x of [-32, -14, -9, 9, 14, 32]) b.tube("Columna", x, 2, 44.3, 1, 27, tone(M.stone, 0xd8cbb6));
		disc(b, "Reloj", 0, 36, 42.2, 3, 0.5, gold, "z"); b.ball("Escultura", 0, 38, 40, 2, tone(M.stone, 0xd8cbb6));
	});
	k.set("MetLife", 487.5, 0, -258.5, 0, b => {
		const f = facade("hormigon", 0xc9c3b6, 16);
		b.block("Podio", 0, 0, 0, 91, 40, 113, f); cap(b, 0, 40, 0, 91, 113);
		b.block("Torre", 0, 40.4, 0, 70, 205.6, 32, f); b.block("Extremo", -35, 40.4, 0, 16, 205.6, 22, f, { ry: 25 }); b.block("Extremo", 35, 40.4, 0, 16, 205.6, 22, f, { ry: -25 });
		for (const [y, h] of [[95, 3], [190, 3], [237, 9]] as const) b.block("Franja técnica", 0, y, 0, 70.4, h, 32.4, dark); cap(b, 0, 245.6, 0, 70, 32);
	});
	k.set("Biblioteca Pública", 94, 0, -0.5, 0, b => {
		const f = tone(M.marble, 0xe1ddd4);
		b.block("Biblioteca", 0, 0, 0, 88, 26, 119, facade("gotico", 0xf0e9dc, 26)); cap(b, 0, 25.6, 0, 88, 119);
		b.block("Pórtico", 42, 0, 0, 2, 21, 55, f); b.block("Ático", 42, 21, 0, 2.5, 5, 57, f);
		for (const z of [-17, 0, 17]) { b.block("Arco oscuro", 44.15, 4, z, 0.3, 12, 11, dark); disc(b, "Arco", 44.15, 16, z, 5.5, 0.3, dark, "x"); }
		for (const z of [-23, -8, 8, 23]) b.tube("Columna", 44.7, 1, z, 0.65, 20, f);
		b.steps("Escalinata", 50, 0, 0, 60, 3, 12, f, 90);
		for (const z of [-33, 33]) { b.block("Pedestal", 49, 0, z, 4, 2, 4, f); b.block("León", 49, 2, z, 2.6, 2, 1.4, f); }
	});
	k.set("New York Times", -605.5, 0, 39.5, 0, b => {
		const f = glass(0xc0cbd0);
		b.block("Podio", 30, 0, 0, 60, 22, 59, f); cap(b, 30, 22, 0, 60, 59);
		b.block("Torre", -30, 0, 0, 55, 228, 48, f); cap(b, -30, 228, 0, 55, 48);
		for (const x of [-58, -2]) b.block("Mampara", x, 0, 0, 0.7, 256, 48, metal);
		b.tube("Mástil", -30, 228.4, 0, 0.6, 90.6, metal);
	});
	k.set("Bank of America", -217, 0, -129, 0, b => {
		const f = glass(0xa8cbdc);
		b.block("Base", 0, 0, 0, 130, 30, 62, f); cap(b, 0, 30, 0, 130, 62);
		b.block("Torre", 29, 30.4, 0, 70, 224.6, 50, f); cap(b, 29, 255, 0, 70, 50);
		b.wedge("Cima facetada", 29, 255.4, 0, 70, 32.6, 50, f, 0);
		b.tube("Aguja", 22, 288, 0, 0.7, 78, metal);
	});
	k.set("30 Rockefeller Plaza", -37.5, 0, -685, 0, b => {
		const f = ribs(0xd6cdbc);
		b.block("Base", 0, 0, 0, 163, 20, 60, f); cap(b, 0, 20, 0, 163, 60);
		b.block("Losa", 0, 20.4, 0, 135, 115.6, 34, f); cap(b, 0, 136, 0, 135, 34);
		b.block("Torre", 0, 136.4, 0, 91, 77.6, 31, f); cap(b, 0, 214, 0, 91, 31);
		b.block("Cima", 0, 214.4, 0, 61, 44.6, 28, f); cap(b, 0, 258.6, 0, 61, 28);
		for (const x of [-23, -8, 8, 23]) b.block("Resalte", x, 20.4, 17.6, 3, 225, 1, f);
	});
	k.set("San Patricio", 258.5, 0, -765, 0, b => {
		const f = tone(M.marble, 0xe6ddcd), windows = facade("gotico", 0xe6e0d4, 30);
		b.block("Nave", 0, 0, 0, 117, 34, 28, windows);
		b.wedge("Techo norte", 0, 34, -7, 14, 8, 117, f, 90); b.wedge("Techo sur", 0, 34, 7, 14, 8, 117, f, -90);
		b.block("Transepto", 20, 0, 0, 22, 32, 46, windows);
		for (const z of [-17, 17]) { b.block("Torre", -50, 0, z, 16, 58, 12, facade("gotico", 0xe6e0d4, 24)); b.cone("Aguja", -50, 58, z, 6, 42, f); }
		b.wedge("Frontón", -57, 34, 0, 28, 10, 2, f, 90);
		disc(b, "Rosetón", -58.6, 26, 0, 5.6, 0.5, f, "x"); disc(b, "Vitral", -58.7, 26, 0, 4.6, 0.6, dark, "x"); for (const turn of [0, 45, 90, 135]) b.block("Rayo", -58.8, 25.8, 0, 0.6, 0.4, 9.2, f, { rx: turn });
		for (const [z, w, h] of [[0, 7, 14], [-17, 4.5, 9], [17, 4.5, 9]] as const) { b.block("Marco", -58.4, 0, z, 0.8, h + 2, w + 2.4, f); b.block("Portal", -58.7, 0, z, 0.6, h, w, dark); }
		for (const z of [-17, 17]) for (const [x, y] of [[-57, 58], [-43, 58]] as const) for (const e of [-5, 5]) b.cone("Pináculo", x, y, z + e, 1.2, 9, f);
		for (const x of [-27, -5, 17, 39]) for (const z of [-15, 15]) b.block("Contrafuerte", x, 0, z, 3, 25, 3, f);
	});
	k.set("One Vanderbilt", 377, 0, -129, 0, b => {
		const f = glass(0xb5d1dc);
		for (const [y, h, w, d, x] of [[0, 100, 64, 60, 0], [100.4, 100, 57, 53, -2], [200.8, 90, 49, 45, -5], [291.2, 65, 40, 37, -8], [356.6, 40.4, 30, 28, -10]]) { b.block("Cuerpo", x, y, 0, w, h, d, f); cap(b, x, y + h, 0, w, d); }
		b.tube("Aguja", -10, 397.4, 0, 0.7, 29.6, metal);
	});
	k.set("Madison Square Garden", -590, 0, 719, 0, b => {
		const f = plain(0xb79a78);
		b.tube("Arena", 0, 0, 0, 64, 44, roundFacade("vertical", 0xc9a47c, 7, 0.5)); b.tube("Aro superior", 0, 40, 0, 65, 4, tone(M.concrete, 0xc5a98a));
		b.tube("Zócalo", 0, 0, 0, 64.6, 6, facade("cortina", 0x8a9298, 14)); b.tube("Aro de luz", 0, 37.5, 0, 65.2, 2, plain(0xe2632f));
		b.tube("Cubierta", 0, 44, 0, 64.3, 0.4, roof(0x9a958d));
		b.block("Entrada", 69, 0, 0, 32, 26, 44, facade("cortina", 0x9fb0bb, 14)); cap(b, 69, 26, 0, 32, 44);
		b.block("Pantalla", 85.2, 7, -9, 0.4, 14, 14, advert(0)); b.block("Pantalla", 85.2, 7, 9, 0.4, 14, 14, advert(6));
	});
	k.set("One Times Square", -384.5, 0, -120, 0, b => {
		b.block("Torre", 0, 0, 0, 19, 110, 42, plain(0x4c5052)); cap(b, 0, 110, 0, 19, 42);
		for (let i = 0; i < 5; i++) b.block("Anuncio norte", 0, 8 + i * 19, -21.3, 17, 17, 0.4, advert(i));
		for (const x of [-9.8, 9.8]) for (let i = 0; i < 2; i++) b.block("Anuncio lateral", x, 18 + i * 38, 0, 0.4, 34, 26, advert(i + 5));
		b.tube("Mástil", 0, 110.4, 0, 0.45, 27.8, metal); b.ball("Bola", 0, 138.2, 0, 1.8, plain(0xe7edf0));
	});
	k.set("Torre Metropolitan Life", 355, 0, 1366, 0, b => {
		const f = stone(0xe6e0d4);
		b.block("Campanile", 0, 0, 0, 26, 145, 22, f); b.block("Logia", 0, 145, 0, 25, 15, 21, f); cap(b, 0, 160, 0, 25, 21);
		for (const side of [-1, 1]) { disc(b, "Reloj", side * 13.2, 105, 0, 4, 0.3, M.porcelain, "x"); disc(b, "Reloj", 0, 105, side * 11.2, 4, 0.3, M.porcelain, "z"); }
		b.cone("Techo", 0, 160.4, 0, 12.4, 42, plain(0xb9b6ae)); b.tube("Linterna", 0, 194, 0, 2.3, 8, f); b.cone("Remate dorado", 0, 202, 0, 2.6, 11, gold);
	});
	k.set("New York Life", 406.5, 0, 1150, 0, b => {
		const f = stone(0xd5cbb9);
		b.block("Base", 0, 0, 0, 125, 55, 60, f); cap(b, 0, 55, 0, 125, 60);
		b.block("Retranqueo", 0, 55.4, 0, 92, 45, 52, f); cap(b, 0, 100.4, 0, 92, 52);
		b.block("Torre", 0, 100.8, 0, 65, 42.2, 43, f); cap(b, 0, 143, 0, 65, 43);
		b.block("Ático", 0, 143.4, 0, 46, 8, 34, f); b.cone("Techo dorado", 0, 151.4, 0, 21, 36, gold);
		for (const x of [-29, 29]) for (const z of [-18, 18]) b.cone("Pináculo", x, 143.4, z, 2.4, 9, gold);
	});
}
