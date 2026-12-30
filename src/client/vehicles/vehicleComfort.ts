/** What each player prefers. It always wins over what the creator of a vehicle chose, and stays on this device. */
export interface VehicleComfort { shake: number; fov: number; lines: boolean; sound: number; /** Instruments in a map: one line, or the dials of always. */ hud: "compact" | "classic"; /** The instruments its creator designed, when a vehicle has them. */ design: boolean; /** `KeyboardEvent.code` of each action. */ turboKey: string; lightsKey: string; hornKey: string; /** How far the wheel turns, 0.5 to 1.5. */ steering: number; /** Flight: forward raises the nose. */ invertPitch: boolean; turboMode: "hold" | "toggle" }
export const VEHICLE_KEYS: Record<"turboKey" | "lightsKey" | "hornKey", readonly string[]> = { turboKey: ["KeyB", "KeyV", "KeyN", "KeyX", "KeyC", "ControlLeft", "AltLeft"], lightsKey: ["KeyL", "KeyK", "KeyH"], hornKey: ["KeyJ", "KeyH", "KeyK", "KeyN"] };
/** Only read by vehicles whose creator asked for them. */
export const OPERATION_KEYS = { engine: "KeyI", parking: "KeyP", door: "KeyO" } as const;
/** Only with a gearbox that its creator left to be changed by hand. */
export const GEAR_KEYS = { up: "KeyE", down: "KeyQ" } as const;
/** What a control of the cabin does when it is clicked. */
export const USE_NAMES = { lights: "Luces", high: "Luces altas", hazard: "Balizas", engine: "Motor", horn: "Bocina", parking: "Freno de estacionamiento", door: "Puerta" } as const;
export const keyName = (code: string) => code.replace(/^Key/, "").replace("ControlLeft", "Ctrl").replace("AltLeft", "Alt");
/** The same physical keys in a map and in the driving preview. */
export function vehicleSignalKey(code: string, shift: boolean): "lights" | "high" | "left" | "right" | "hazard" | null {
	if (code === vehicleComfort().lightsKey) return shift ? "high" : "lights";
	if (code === "Comma") return shift ? "hazard" : "left";
	if (code === "Period" && !shift) return "right";
	return null;
}
const KEY = "viper.vehicleComfort";
const keyOrder = ["turboKey", "lightsKey", "hornKey"] as const;
let current: VehicleComfort | null = null;

export function vehicleComfort(): Readonly<VehicleComfort> {
	if (current) return current;
	const calm = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
	current = { shake: calm ? 0 : 1, fov: calm ? 0 : 1, lines: !calm, sound: 0.7, hud: "compact", design: true, turboKey: "KeyB", lightsKey: "KeyL", hornKey: "KeyJ", steering: 1, invertPitch: false, turboMode: "hold" };
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
		for (const key of ["shake", "fov", "sound"] as const) if (Number.isFinite(saved?.[key])) current[key] = Math.min(1, Math.max(0, saved[key]));
		if (typeof saved?.lines === "boolean") current.lines = saved.lines;
		const used = new Set<string>();
		for (const key of keyOrder) {
			const wanted = saved?.[key];
			const code = typeof wanted === "string" && (VEHICLE_KEYS[key].includes(wanted) || keyOrder.some((other) => VEHICLE_KEYS[other].includes(wanted))) ? wanted : current[key];
			current[key] = !used.has(code) ? code : VEHICLE_KEYS[key].find((candidate) => !used.has(candidate))!;
			used.add(current[key]);
		}
		if (saved?.design === false) current.design = false;
		if (saved?.hud === "classic") current.hud = "classic";
		if (Number.isFinite(saved?.steering)) current.steering = Math.min(1.5, Math.max(0.5, saved.steering));
		if (saved?.invertPitch === true) current.invertPitch = true;
		if (saved?.turboMode === "toggle") current.turboMode = "toggle";
	} catch { /* private window: the defaults */ }
	return current;
}
export function setVehicleComfort(patch: Partial<VehicleComfort>) {
	const next = { ...vehicleComfort() };
	for (const key of keyOrder) if (patch[key] !== undefined && patch[key] !== next[key]) {
		const other = keyOrder.find((candidate) => candidate !== key && next[candidate] === patch[key]);
		if (other) next[other] = next[key];
		next[key] = patch[key]!;
	}
	current = { ...next, ...Object.fromEntries(Object.entries(patch).filter(([key]) => !keyOrder.includes(key as typeof keyOrder[number]))) };
	try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* it lasts until the page closes */ }
}
