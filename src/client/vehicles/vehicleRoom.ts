import * as THREE from "three";
import type { Vec3, VehicleController, VehicleDefinition, VehicleSeatPlace } from "../../../server/shared/vehicleContract";

/** Where a person goes in a model nobody measured before: on a seat, in a cabin, in a tub, on a back, on a deck, or unseen inside. */
export type RoomKind = "asiento" | "cabina" | "cerrado" | "tina" | "lomo" | "cubierta" | "dudoso";
export interface RoomGrid {
	cell: number; min: Vec3; dims: Vec3;
	/** 1: opaque surface, 2: glass. */
	cells: Uint8Array;
	/** Cells to the nearest surface toward -x, +x, -y, +y, -z, +z, with small gaps closed. 65535 when there is none. */
	distances: Uint16Array[];
	/** Running sums of opaque cells. */
	sums: Uint32Array;
}
export interface RoomResult { kind: RoomKind; seats: VehicleSeatPlace[]; confidence: number; reason: string;
	/** It has a cabin, but nobody fits: how many times longer it has to be. */
	grow?: number }

const NONE = 65535, MOST_CELLS = 120000, GAP = 0.2;
/** Hips to crown, and the scales a person is offered in. */
const TALL = 1.15, SCALES = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.5, 0.4, 0.3], LEAST = 0.6;
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

/** Grows a mask by `r` cells along each axis, or shrinks it. */
function spread(mask: Uint8Array, dims: Vec3, r: number, grow: boolean) {
	const step = [1, dims[0], dims[0] * dims[1]], want = grow ? 1 : 0;
	for (let axis = 0; axis < 3; axis++) {
		const from = mask.slice(), n = dims[axis], [a, b] = [0, 1, 2].filter((i) => i !== axis);
		for (let u = 0; u < dims[a]; u++) for (let v = 0; v < dims[b]; v++) {
			const base = u * step[a] + v * step[b]; let last = -Infinity;
			for (let j = 0; j < n; j++) { const i = base + j * step[axis]; if (from[i] === want) last = j; if (j - last <= r) mask[i] = want; }
			last = Infinity;
			for (let j = n - 1; j >= 0; j--) { const i = base + j * step[axis]; if (from[i] === want) last = j; if (last - j <= r) mask[i] = want; }
		}
	}
}

/** The surfaces of a placed model, in cells. Wheels and rotors are left out through `skip`. */
export function roomGrid(model: THREE.Object3D, size: Vec3, skip: ReadonlySet<THREE.Object3D> = new Set()): RoomGrid {
	const pad = Math.ceil(GAP / 0.06) + 1, fitTo = (c: number) => size.map((v) => Math.ceil(v / c) + pad * 2) as Vec3;
	let cell = clamp(size[2] / 48, 0.06, 0.16), dims = fitTo(cell);
	while (dims[0] * dims[1] * dims[2] > MOST_CELLS) { cell *= 1.05; dims = fitTo(cell); }
	const min = dims.map((n) => -(n * cell) / 2) as Vec3, [nx, ny, nz] = dims, cells = new Uint8Array(nx * ny * nz);
	const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
	model.updateWorldMatrix(true, true);
	const read = (object: THREE.Object3D) => {
		if (skip.has(object) || !object.visible) return;
		const mesh = object as THREE.Mesh, attr = mesh.isMesh ? mesh.geometry?.attributes.position : undefined;
		if (attr) {
			const { index, groups } = mesh.geometry, materials = [mesh.material].flat(), clear = materials.map((m) => !!m && (m.transparent || m.opacity < 0.95 || (m as any).transmission > 0.1 || /glass|window|windshield|vidrio|cristal|ventana/i.test(`${m.name} ${mesh.name}`)));
			for (let i = 0, count = index?.count ?? attr.count; i + 2 < count; i += 3) {
				const group = groups.length > 1 ? groups.find((g) => i >= g.start && i < g.start + g.count)?.materialIndex ?? 0 : 0, mark = clear[group] ?? clear[0] ? 2 : 1;
				for (let k = 0; k < 3; k++) mesh.getVertexPosition(index ? index.getX(i + k) : i + k, v[k]).applyMatrix4(mesh.matrixWorld);
				const [a, b, c] = v, steps = Math.min(400, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (cell * 0.5))));
				for (let p = 0; p <= steps; p++) for (let q = 0; q <= steps - p; q++) {
					const s = p / steps, t = q / steps, at = (i: 0 | 1 | 2) => Math.floor((a.getComponent(i) + (b.getComponent(i) - a.getComponent(i)) * s + (c.getComponent(i) - a.getComponent(i)) * t - min[i]) / cell), x = at(0), y = at(1), z = at(2);
					if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz) cells[x + nx * (y + ny * z)] |= mark;
				}
			}
		}
		for (const child of object.children) read(child);
	};
	read(model);
	// The bars of a basket enclose as much as a sheet does.
	const closed = cells.map((c) => (c ? 1 : 0)), r = Math.ceil(GAP / cell / 2); spread(closed, dims, r, true); spread(closed, dims, r, false);
	const distances = Array.from({ length: 6 }, () => new Uint16Array(cells.length).fill(NONE)), step = [1, nx, nx * ny];
	for (let axis = 0; axis < 3; axis++) {
		const [a, b] = [0, 1, 2].filter((i) => i !== axis);
		for (let u = 0; u < dims[a]; u++) for (let w = 0; w < dims[b]; w++) for (let way = 0; way < 2; way++) {
			const base = u * step[a] + w * step[b]; let last = -1;
			for (let j = 0; j < dims[axis]; j++) { const i = base + (way ? dims[axis] - 1 - j : j) * step[axis]; if (closed[i]) last = j; if (last >= 0) distances[axis * 2 + way][i] = j - last; }
		}
	}
	const sx = nx + 1, sy = ny + 1, sums = new Uint32Array(sx * sy * (nz + 1));
	for (let z = 1; z <= nz; z++) for (let y = 1; y <= ny; y++) { let row = 0; for (let x = 1; x <= nx; x++) { row += cells[x - 1 + nx * (y - 1 + ny * (z - 1))] & 1; const i = x + sx * (y + sy * z); sums[i] = row + sums[i - sx] + sums[i - sx * sy] - sums[i - sx - sx * sy]; } }
	return { cell, min, dims, cells, distances, sums };
}

/** How many cells of a box hold an opaque surface. */
export function roomBox({ cell, min, dims, sums }: RoomGrid, lo: Vec3, hi: Vec3): { occupied: number; total: number } {
	const a = lo.map((v, i) => Math.floor((v - min[i]) / cell + 0.25)), b = hi.map((v, i) => Math.max(a[i] + 1, Math.floor((v - min[i]) / cell + 0.75))), total = (b[0] - a[0]) * (b[1] - a[1]) * (b[2] - a[2]);
	const [x0, y0, z0] = a.map((v, i) => clamp(v, 0, dims[i])), [x1, y1, z1] = b.map((v, i) => clamp(v, 0, dims[i])), sx = dims[0] + 1, sy = dims[1] + 1, at = (x: number, y: number, z: number) => sums[x + sx * (y + sy * z)];
	return { occupied: at(x1, y1, z1) - at(x0, y1, z1) - at(x1, y0, z1) - at(x1, y1, z0) + at(x0, y0, z1) + at(x0, y1, z0) + at(x1, y0, z0) - at(x0, y0, z0), total };
}

/** Whoever sits between the sides of a body rests the feet on its floor: a low car let them through, to the road. */
function restFeet(seats: VehicleSeatPlace[], { cell, min, dims: [nx, ny, nz], cells, distances: d }: RoomGrid) {
	const column = (x: number, z: number) => { const i = Math.floor((x - min[0]) / cell), k = Math.floor((z - min[2]) / cell); return i < 0 || k < 0 || i >= nx || k >= nz ? -1 : i + nx * ny * k; };
	for (const seat of seats) {
		if (seat.hidden || seat.yaw || (seat.pose !== "sit" && seat.pose !== "recline")) continue;
		const [x, y, z] = seat.position, scale = seat.body?.scale ?? 1, sole = 0.1125 * scale, level = Math.floor((y - min[1]) / cell), here = column(x, z), hips = here + nx * level;
		if (here < 0 || level < 0 || level >= ny || d[0][hips] === NONE || d[1][hips] === NONE) continue;
		for (const [foot, side] of [["footL", -1], ["footR", 1]] as const) {
			const at: Vec3 = [x + side * 0.12 * scale, y - 0.3 * scale, z - 0.42 * scale], base = column(at[0], at[2]); if (seat.body?.[foot] || base < 0) continue;
			let low = 0; while (low < ny && !(cells[base + nx * low] & 1)) low++;
			const under = min[1] + low * cell, rest = under + cell + sole;
			if (low < ny && at[1] - sole < under && rest < y + 0.1) seat.body = { ...seat.body, [foot]: [at[0], rest, at[2]].map((v) => Number(v.toFixed(4))) as Vec3 };
		}
	}
}

/** Puts whoever travels where the model has room for them. Only what is sure changes the draft; the rest is told. */
export function settleRoom(definition: Pick<VehicleDefinition, "controller" | "seats" | "size">, model: THREE.Object3D, skip: ReadonlySet<THREE.Object3D>, sure: boolean): { result: RoomResult; note?: string } {
	const { seats, controller, size } = definition, driver = seats.find((s) => s.id === "driver"); if (!driver) return { result: { kind: "dudoso", seats: [], confidence: 0, reason: "No hay asientos." } };
	const grid = roomGrid(model, size, skip), result = suggestRoom(grid, size, controller, sure ? [driver] : []), [to] = result.seats;
	const settle = () => {
		const move = to.position.map((v, i) => v - driver.position[i]), beside = Math.abs(to.position[0]) > 0.05;
		for (const seat of seats) {
			if (seat === driver) seat.position = [...to.position];
			else if (!sure) seat.position = [beside && seat.position[0] > 0 ? -to.position[0] : seat.position[0], seat.position[1] + move[1], THREE.MathUtils.clamp(seat.position[2] + move[2], Math.min(0.3 - size[2] / 2, 0), Math.max(size[2] / 2 - 0.3, 0))];
			if (to.body?.scale) seat.body = { ...seat.body, scale: to.body.scale };
			if (to.hidden) seat.hidden = true;
		}
	};
	// Too small, but still its place: better there than under the wings.
	if (result.grow) { settle(); restFeet(seats, grid); return { result, note: `Tiene cabina, pero una persona no entra: probá agrandarlo ${result.grow.toLocaleString("es")} veces.` }; }
	if (!to || result.confidence < 0.7) { restFeet(seats, grid); return { result, ...(result.kind === "cerrado" ? { note: "No le encontré un lugar abierto. Si preferís que la persona vaya adentro, activá «Viaja adentro, sin verse» en el asiento." } : {}) }; }
	settle(); restFeet(seats, grid);
	return { result, note: `${result.reason} Revisalo.` };
}

type Spot = { at: Vec3; scale: number; score: number; open: number };
export function suggestRoom(grid: RoomGrid, size: Vec3, controller: VehicleController, seated: readonly VehicleSeatPlace[] = []): RoomResult {
	const { cell, min, dims: [nx, ny, nz], cells, distances: d } = grid;
	const index = (p: Vec3) => { const [x, y, z] = p.map((v, i) => Math.floor((v - min[i]) / cell)); return x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz ? x + nx * (y + ny * z) : -1; };
	const share = (p: Vec3, s: number, lo: Vec3, hi: Vec3) => { const { occupied, total } = roomBox(grid, p.map((v, i) => v + lo[i] * s) as Vec3, p.map((v, i) => v + hi[i] * s) as Vec3); return occupied / total; };
	const head = (p: Vec3, s: number) => share(p, s, [-0.16, 0.8, -0.16], [0.16, TALL, 0.16]), torso = (p: Vec3, s: number) => share(p, s, [-0.22, 0.15, -0.14], [0.22, 0.8, 0.14]), legs = (p: Vec3, s: number) => share(p, s, [-0.2, -0.05, -0.6], [0.2, 0.15, -0.14]);
	const sides = (i: number) => +(d[0][i] < NONE) + +(d[1][i] < NONE) + +(d[4][i] < NONE) + +(d[5][i] < NONE);
	const place = (position: Vec3, scale = 1, pose: VehicleSeatPlace["pose"] = "sit", hidden = false): VehicleSeatPlace => ({ id: "driver", position: position.map((v) => Number(v.toFixed(4))) as Vec3, pose, ...(scale < 1 ? { body: { scale } } : {}), ...(hidden ? { hidden: true as const } : {}) });
	/** In how many of eight directions one sees out from here: through glass or through nothing. */
	const openness = (p: Vec3) => {
		const start = index(p); if (start < 0) return 8;
		const x0 = start % nx, y0 = Math.floor(start / nx) % ny, z0 = Math.floor(start / nx / ny); let open = 0;
		for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let x = x0 + dx, z = z0 + dz; ; x += dx, z += dz) { if (x < 0 || z < 0 || x >= nx || z >= nz) { open++; break; } const c = cells[x + nx * (y0 + ny * z)]; if (c & 1) break; if (c & 2) { open++; break; } }
		return open;
	};
	if (seated.length) {
		const [first, ...rest] = seated, scale = SCALES.find((s) => s >= LEAST && head(first.position, s) <= 0.05 && torso(first.position, s) <= 0.15);
		if (scale) return { kind: "asiento", seats: [{ ...first, ...(scale < 1 ? { body: { ...first.body, scale } } : {}) }, ...rest], confidence: 0.9, reason: "En el asiento del modelo." };
	}
	if (controller === "motorbike") return { kind: "dudoso", seats: [], confidence: 0, reason: "La montura se ubica como en la moto." };
	if (controller === "creature") return back();

	/** A roof is what covers head and shoulders, high on the body: not the belly of the vehicle, nor an edge. */
	const covered = (p: Vec3, up: number, s: number) => p[1] + up * cell > size[1] * 0.05 && [[-1, 0], [1, 0], [0, -1], [0, 1]].every(([x, z]) => { const i = index([p[0] + x * 0.28 * s, p[1], p[2] + z * 0.28 * s]); return i >= 0 && d[3][i] < NONE; });
	/** How much of the middle of the body is closed all around, and how thick it is there. */
	let inner = 0, seen = 0, thick = 0;
	for (let z = Math.floor(nz * 0.35); z < nz * 0.65; z++) { let deep = 0; for (let y = 0; y < ny; y++) { const i = Math.floor(nx / 2) + nx * (y + ny * z); if (d[2][i] < NONE && d[3][i] < NONE) { seen++; deep++; if (sides(i) >= 3) inner++; } } thick = Math.max(thick, deep * cell); }
	const solid = seen > 0 && inner / seen > 0.7 && thick >= 0.55;
	// Between two wings there is a roof and a floor too, and it is no cabin.
	const wings = controller === "plane" && size[0] > size[2] * 0.6;
	let cabin: Spot | undefined, tub: Spot | undefined;
	/** A windshield within reach: whoever drives sits right behind it, not in the bed. */
	const shielded = (p: Vec3, s: number) => { for (let up = 0.6; up <= 0.95; up += 0.1) for (let z = 0; z <= 1.5; z += cell) { const i = index([p[0], p[1] + up * s, p[2] - z]); if (i >= 0 && cells[i] & 2) return z >= 0.65 * s; } return false; };
	const better = (a: Spot | undefined, b: Spot) => (!a || b.score > a.score ? b : a);
	for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) {
		const i = x + nx * (y + ny * z), down = d[2][i]; if (cells[i] & 1 || down === NONE || sides(i) < 3) continue;
		const p: Vec3 = [min[0] + (x + 0.5) * cell, min[1] + (y + 0.5) * cell, min[2] + (z + 0.5) * cell], gap = down * cell; if (gap > 0.7) continue;
		const up = d[3][i], roofed = up !== NONE, room = roofed ? up * cell : Infinity; if (room < TALL * 0.3 + 0.04) continue;
		const scale = SCALES.find((s) => TALL * s + 0.04 <= room && head(p, s) <= 0.03 && torso(p, s) <= 0.08); if (!scale) continue;
		const score = scale * 4 - Math.min(1, Math.abs(gap - 0.25 * scale)) * 1.5 - legs(p, scale) * 2 - Math.abs(p[0]) / size[0] * 1.5;
		if (roofed) { if (!covered(p, up, scale) || (wings && Math.abs(p[0]) > size[0] * 0.12)) continue; if (cabin && score + 2 <= cabin.score) continue; const open = openness([p[0], p[1] + 0.95 * scale, p[2]]); if (open >= 3) cabin = better(cabin, { at: p, scale, open, score: score + open * 0.12 - p[2] / size[2] * 1.5 }); }
		// The walls of a tub reach the waist. The gap behind a bumper is not one, nor what hangs over an end.
		else { const waist = index([p[0], p[1] + 0.2 * scale, p[2]]), walls = waist < 0 ? 0 : sides(waist); if (scale >= LEAST && walls >= 2 && Math.abs(p[0]) <= size[0] * 0.2 && p[1] < size[1] * 0.2 && Math.abs(p[2]) <= size[2] * 0.46 && (controller !== "wheeled" || p[2] >= size[2] * -0.36)) tub = better(tub, { at: p, scale, open: walls, score: score + walls * 0.4 + sides(i) * 0.3 - (controller === "wheeled" ? p[2] / size[2] * 0.5 : 0) + (controller === "wheeled" && shielded(p, scale) ? 1.2 : 0) }); }
	}
	// Painted windows, or a body filled up to them: only the head has to find its place under the roof.
	if (!cabin) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
		let y = ny - 1; while (y >= 0 && !cells[x + nx * (y + ny * z)]) y--; if (y < 0) continue;
		const roof = min[1] + y * cell, at = (s: number): Vec3 => [min[0] + (x + 0.5) * cell, roof - 0.04 - TALL * s, min[2] + (z + 0.5) * cell];
		const scale = SCALES.find((s) => { const p = at(s), i = index(p); return i >= 0 && d[2][i] < NONE && sides(i) >= 3 && head(p, s) <= 0.03 && torso(p, s) <= 0.35; }); if (!scale) continue;
		const p = at(scale), open = openness([p[0], p[1] + 0.95 * scale, p[2]]); if (open < 4 || !covered(p, 1 + Math.round(TALL * scale / cell), scale) || (wings && Math.abs(p[0]) > size[0] * 0.12)) continue;
		cabin = better(cabin, { at: p, scale, open, score: scale * 4 + open * 0.12 - torso(p, scale) * 2 - Math.abs(p[0]) / size[0] * 1.5 - p[2] / size[2] * 1.5 });
	}
	if (cabin && (cabin.scale >= LEAST || cabin.open >= 5) && !(controller === "tracked" && solid && cabin.scale < 0.85)) {
		if (cabin.scale < LEAST && 0.85 / cabin.scale <= 2.2) return { kind: "cabina", seats: [place(cabin.at, LEAST)], confidence: 0.6, grow: Number((0.85 / cabin.scale).toFixed(2)), reason: "Tiene cabina, pero es chico para una persona." };
		// Two abreast: the driver goes to the left.
		if (cabin.scale >= LEAST) { const { at: [x, y, z], scale } = cabin, side = 0.34 * scale, fits = (dx: number) => { const p: Vec3 = [dx, y, z], i = index(p); return i >= 0 && sides(i) >= 3 && d[3][i] < NONE && head(p, scale) <= 0.03 && torso(p, scale) <= 0.1; };
		return { kind: "cabina", seats: [place([fits(-side) && fits(side) ? -side : Math.abs(x) < cell ? 0 : x, y, z], scale)], confidence: cabin.open < 8 && scale >= 0.7 ? 0.8 : 0.5, reason: scale < 1 ? "Dentro de la cabina, achicado para que la cabeza no toque el techo." : "Dentro de la cabina." }; }
	}
	// What is sealed, or too solid to hold anyone, is driven from inside and unseen.
	const unseen = (sure: boolean): RoomResult => ({ kind: "cerrado", seats: [place([0, 0, 0], 1, "sit", true)], confidence: sure ? 0.7 : 0.5, reason: "No tiene un lugar a la vista: la persona viaja adentro y no se dibuja." });
	if (solid && ["tracked", "plane", "helicopter", "hover"].includes(controller)) return unseen(controller !== "hover");
	if (tub) {
		// Behind a windshield two sit abreast, as in a cabin.
		const { at: [x, y, z], scale } = tub, side = 0.34 * scale, fits = (dx: number) => { const p: Vec3 = [dx, y, z], i = index(p); return i >= 0 && sides(i) >= 2 && head(p, scale) <= 0.03 && torso(p, scale) <= 0.1; };
		const abreast = controller === "wheeled" && shielded(tub.at, scale) && fits(-side) && fits(side);
		return { kind: "tina", seats: [place([abreast ? -side : Math.abs(x) < cell ? 0 : x, y, z], scale)], confidence: controller === "hover" || tub.open < 3 ? 0.5 : 0.75, reason: "Adentro, entre los costados." };
	}
	if (solid) return unseen(size[1] < size[0] * 1.5 && (controller === "boat" || size[0] >= 1.2));
	return { kind: "dudoso", seats: [], confidence: 0, reason: "No encontré un lugar claro." };

	/** Along the spine: wide, level, off the head and off the tail. */
	function back(): RoomResult {
		const x = Math.floor(nx / 2), reach = Math.max(1, Math.round(0.12 / cell)), tops: number[] = [];
		for (let z = 0; z < nz; z++) { let top = -1; for (let xx = x - reach; xx <= x + reach; xx++) for (let y = ny - 1; y > top; y--) if (cells[xx + nx * (y + ny * z)]) { top = y; break; } tops.push(top); }
		const span = Math.max(1, Math.round(0.3 / cell)); let best: { at: Vec3; score: number } | undefined;
		for (let z = span; z < nz - span; z++) {
			const zp = (min[2] + (z + 0.5) * cell) / size[2], y = tops[z], high = (y - (ny - size[1] / cell) / 2) * cell / size[1]; if (y < 0 || zp < -0.28 || zp > 0.3 || tops[z - span] < 0 || tops[z + span] < 0) continue;
			let width = 0; for (let xx = 0; xx < nx; xx++) if (cells[xx + nx * (Math.max(0, y - reach) + ny * z)]) width++;
			const slope = Math.abs(tops[z - span] - tops[z + span]) / span / 2, score = Math.min(1, width * cell / 0.5) - slope * 1.5 - Math.abs(zp + 0.05) * 2 - (high < 0.12 ? 0.6 : 0) - (high > 0.9 ? 0.7 : 0);
			if (!best || score > best.score) best = { at: [0, min[1] + (y + 1) * cell + 0.02, min[2] + (z + 0.5) * cell], score };
		}
		return best ? { kind: "lomo", seats: [place(best.at, 1, "ride")], confidence: 0.5, reason: "Sobre el lomo." } : { kind: "dudoso", seats: [], confidence: 0, reason: "No encontré el lomo." };
	}
}
