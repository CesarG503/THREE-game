/** What each player prefers. It always wins over what the creator of a vehicle chose, and stays on this device. */
export interface VehicleComfort { shake: number; fov: number; lines: boolean; sound: number; /** Instruments in a map: one line, or the dials of always. */ hud: "compact" | "classic"; /** `KeyboardEvent.code` of each action. */ turboKey: string; lightsKey: string; hornKey: string; /** How far the wheel turns, 0.5 to 1.5. */ steering: number; /** Flight: forward raises the nose. */ invertPitch: boolean; turboMode: "hold" | "toggle" }
export const VEHICLE_KEYS: Record<"turboKey" | "lightsKey" | "hornKey", readonly string[]> = { turboKey: ["KeyB", "KeyV", "KeyN", "KeyX", "KeyC", "ControlLeft", "AltLeft"], lightsKey: ["KeyL", "KeyK", "KeyH"], hornKey: ["KeyJ", "KeyH", "KeyK", "KeyN"] };
/** Only read by vehicles whose creator asked for them. */
export const OPERATION_KEYS = { engine: "KeyI", parking: "KeyP", door: "KeyO" } as const;
export const keyName = (code: string) => code.replace(/^Key/, "").replace("ControlLeft", "Ctrl").replace("AltLeft", "Alt");
/** The same physical keys in a map and in the driving preview. */
export function vehicleSignalKey(code: string, shift: boolean): "lights" | "high" | "left" | "right" | "hazard" | null {
	if (code === vehicleComfort().lightsKey) return shift ? "high" : "lights";
	if (code === "Comma") return shift ? "hazard" : "left";
	if (code === "Period" && !shift) return "right";
	return null;
}
const KEY = "viper.vehicleComfort";
let current: VehicleComfort | null = null;

export function vehicleComfort(): Readonly<VehicleComfort> {
	if (current) return current;
	const calm = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
	current = { shake: calm ? 0 : 1, fov: calm ? 0 : 1, lines: !calm, sound: 0.7, hud: "compact", turboKey: "KeyB", lightsKey: "KeyL", hornKey: "KeyJ", steering: 1, invertPitch: false, turboMode: "hold" };
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
		for (const key of ["shake", "fov", "sound"] as const) if (Number.isFinite(saved?.[key])) current[key] = Math.min(1, Math.max(0, saved[key]));
		if (typeof saved?.lines === "boolean") current.lines = saved.lines;
		for (const key of ["turboKey", "lightsKey", "hornKey"] as const) if (VEHICLE_KEYS[key].includes(saved?.[key])) current[key] = saved[key];
		if (saved?.hud === "classic") current.hud = "classic";
		if (Number.isFinite(saved?.steering)) current.steering = Math.min(1.5, Math.max(0.5, saved.steering));
		if (saved?.invertPitch === true) current.invertPitch = true;
		if (saved?.turboMode === "toggle") current.turboMode = "toggle";
	} catch { /* private window: the defaults */ }
	return current;
}
export function setVehicleComfort(patch: Partial<VehicleComfort>) {
	current = { ...vehicleComfort(), ...patch };
	try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* it lasts until the page closes */ }
}
