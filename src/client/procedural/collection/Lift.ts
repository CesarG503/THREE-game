import type { Kit } from "./Kit";
import { floorSign, M, type Finish } from "./Materials";

/** Inside of the shaft. The cabin leaves 10 cm all around. */
export const SHAFT = { width: 2.8, depth: 2.6, wall: 0.2, door: 1.6, doorHeight: 2.2 } as const;
const CLOSE = 1.1, SPEED = 1.8;

/**
 * Working lift: call button on every landing and one button per floor in the cabin. Any call closes the doors, the cabin
 * travels, and its arrival opens the doors of that floor. Origin: centre of the shaft on the ground floor; doors to +z.
 */
export function lift(k: Kit, o: { levels: number[]; top: number; pit: number; finish: Finish; roofStop?: boolean }): void {
	const { width: W, depth: D, wall: T, door, doorHeight: H } = SHAFT, front = D / 2 + T / 2, buttons: string[][] = [], cabin: string[] = [], doors: [string, string][] = [];
	const sign = (f: number) => floorSign(o.roofStop && f === o.levels.length - 1 ? "roof" : f);
	k.set("Frente del ascensor", 0, 0, 0, 0, () => {
		const side = (W - door) / 2 + T;
		for (const s of [-1, 1]) k.block("Pilar", s * (door / 2 + side / 2), -o.pit, front, side, o.top + o.pit, T, o.finish);
		o.levels.forEach((y, f) => {
			k.block("Dintel", 0, y + H, front, door, (o.levels[f + 1] !== undefined ? o.levels[f + 1]! - 0.2 : o.top) - y - H, T, o.finish);
			k.block("Número de piso", 0, y + H + 0.1, front + T / 2 + 0.02, 0.36, 0.36, 0.04, sign(f));
			k.button(`Llamar · piso ${f}`, door / 2 + 0.5, y + 1.15, front + T / 2, 0xe0a63c); buttons[f] = [k.last];
			const leaf = (s: number) => { k.block("Hoja del ascensor", s * (door / 4 + 0.005), y, D / 2 - 0.035, door / 2, H, 0.05, M.steel); return k.last; };
			doors[f] = [leaf(-1), leaf(1)];
		});
	});
	k.set("Cabina", 0, 0, 0, 0, () => {
		const w = W - 0.2, d = D - 0.25, z = -0.05, add = () => cabin.push(k.last), t = 0.06;
		k.block("Piso", 0, -0.1, z, w, 0.1, d, M.graphite); add();
		k.block("Fondo", 0, 0, z - d / 2 + t / 2, w, 2.4, t, M.walnut); add();
		for (const s of [-1, 1]) { k.block("Costado", s * (w - t) / 2, 0, z, t, 2.4, d, M.steel); add(); }
		k.block("Techo", 0, 2.4, z, w, 0.06, d, M.painted); add();
		k.block("Panel de luz", 0, 2.38, z, 1.5, 0.02, 1.2, M.bulb, { soft: true }); add();
		// Buttons run clockwise around the cabin, at least 75 cm apart: F presses the nearest one.
		const back = z - d / 2 + t, wide = w / 2 - t, spots: [number, number, number][] = [[-wide, 0.15, 90], [-0.85, back, 0], [0, back, 0], [0.85, back, 0], [wide, 0.15, -90]];
		if (o.levels.length > spots.length) throw new Error("El ascensor admite hasta cinco paradas");
		o.levels.forEach((_, f) => {
			const [x, zz, yaw] = spots[f]!;
			k.set(`Botón ${f}`, x, 0, zz, yaw, () => { k.button(`Ir al piso ${f}`, 0, 1.15, 0, 0xf2c766); buttons[f]!.push(k.last); add(); k.block("Placa", 0, 1.56, 0.015, 0.3, 0.3, 0.03, sign(f), { soft: true }); add(); });
		});
	});
	const all = buttons.flat();
	// What a character needs to know to use it.
	k.describe(cabin[0]!, { lift: { front: D / 2 + T + 0.75, stops: o.levels.map((y, f) => ({ y, call: buttons[f]![0]!, go: buttons[f]![1]!, door: doors[f]![0] })) } });
	cabin.forEach((id, i) => k.moves(id, o.levels.map((y, f) => ({ name: `Ir al piso ${f}`, on: buttons[f]!, speed: SPEED, startDelay: CLOSE, stops: [{ y, ...(i === 0 ? { emit: doors[f]![0] } : {}) }] }))));
	doors.forEach((pair) => pair.forEach((id, i) => k.moves(id, [
		{ name: "Abrir", on: [pair[0]], speed: 1, stops: [{ x: (i ? 1 : -1) * (door / 2 - 0.02), delay: 6 }, {}] },
		{ name: "Cerrar", on: all, speed: 1, stops: [{}] },
	])));
}
