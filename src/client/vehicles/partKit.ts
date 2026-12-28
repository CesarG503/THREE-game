import type { VehiclePart, Vec3 } from "../../../server/shared/vehicleContract";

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
