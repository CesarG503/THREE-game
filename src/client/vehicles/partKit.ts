import type { VehicleLink, VehiclePart, Vec3 } from "../../../server/shared/vehicleContract";

/** Short ways to write the pieces of the vehicles that come with VIPER. */
export type Extra = Partial<Omit<VehiclePart, "id" | "shape" | "position" | "size" | "color" | "finish">>;
export const part = (id: string, name: string, shape: VehiclePart["shape"], position: Vec3, size: Vec3, color: string, finish: VehiclePart["finish"] = "paint", extra: Extra = {}): VehiclePart => ({ id, name, shape, position, rotation: [0, 0, 0], size, color, finish, ...extra });
/** A bar between two points: tubes, forks, struts. */
export const bar = (id: string, name: string, a: Vec3, b: Vec3, thick: number, color: string, finish: VehiclePart["finish"] = "metal", extra: Extra = {}): VehiclePart => {
	const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], length = Math.hypot(...d), deg = 180 / Math.PI;
	return part(id, name, "cylinder", [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [length, thick, thick], color, finish, { rotation: [0, Math.atan2(-d[2], d[0]) * deg, Math.asin(d[1] / length) * deg], ...extra });
};
/** Mudguard: a strip bent around the wheel from one angle to another (0 is backwards, 90 up). */
export const guard = (from: number, to: number, thickness = 0.09): [number, number][] => {
	const at = (r: number, i: number): [number, number] => { const a = (from + (to - from) * i / 8) * Math.PI / 180; return [Math.cos(a) * r, Math.sin(a) * r]; };
	return [...Array.from({ length: 9 }, (_, i) => at(0.5, i)), ...Array.from({ length: 9 }, (_, i) => at(0.5 - thickness, 8 - i))];
};
/** A dial that faces the driver (+z). Its needle follows the link with the same id, so what it shows is always real. */
export const gauge = (id: string, name: string, [x, y, z]: Vec3, size: number): VehiclePart[] => [
	part(`reloj-${id}`, name, "cylinder", [x, y, z + 0.002], [0.012, size, size], "#1d272d", "matte", { rotation: [0, 90, 0] }), part(`aro-${id}`, "Aro", "tube", [x, y, z + 0.006], [0.012, size * 1.08, size * 1.08], "#b7c9c9", "metal", { rotation: [0, 90, 0] }),
	...[120, 60, 0, -60, -120].map((deg, i) => { const a = (deg + 90) * Math.PI / 180, r = size * 0.39; return part(`marca-${id}-${i}`, "Marca", "box", [x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.01], [size * 0.045, size * 0.13, 0.004], i === 4 ? "#f15b4c" : "#f4e6c8", "light", { rotation: [0, 0, deg], group: `reloj-${id}` }); }),
	part(`aguja-${id}`, `Aguja de ${name.toLowerCase()}`, "box", [x, y + size * 0.15, z + 0.015], [size * 0.05, size * 0.38, 0.005], "#f15b4c", "light", { follows: id }), part(`perno-${id}`, "Eje de la aguja", "cylinder", [x, y, z + 0.018], [0.008, size * 0.12, size * 0.12], "#f4e6c8", "metal", { rotation: [0, 90, 0] }),
];
export const needle = (id: string, name: string, source: VehicleLink["source"], [x, y, z]: Vec3, max?: number): VehicleLink => ({ id, name, source, motion: "turn", axis: "z", pivot: [x, y, z + 0.015], from: 120, to: -120, ...(max ? { max } : {}) });
/** Panel cut from a side view: points are [z, y] in metres and `width` goes across. */
export const panel = (id: string, name: string, x: number, width: number, outline: [number, number][], color: string, finish: VehiclePart["finish"] = "paint", extra: Extra = {}): VehiclePart => {
	const zs = outline.map((q) => q[0]), ys = outline.map((q) => q[1]), z = Math.min(...zs), y = Math.min(...ys), dz = Math.max(...zs) - z, dy = Math.max(...ys) - y;
	return part(id, name, "profile", [x, y + dy / 2, z + dz / 2], [width, dy, dz], color, finish, { points: outline.map(([a, b]) => [(a - z) / dz - 0.5, (b - y) / dy - 0.5]), ...extra });
};
