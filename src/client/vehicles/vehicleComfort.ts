/** What each player prefers. It always wins over what the creator of a vehicle chose, and stays on this device. */
export interface VehicleComfort { shake: number; fov: number; lines: boolean; sound: number; /** Instruments in a map: one line, or the dials of always. */ hud: "compact" | "classic" }
const KEY = "viper.vehicleComfort";
let current: VehicleComfort | null = null;

export function vehicleComfort(): Readonly<VehicleComfort> {
	if (current) return current;
	const calm = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
	current = { shake: calm ? 0 : 1, fov: calm ? 0 : 1, lines: !calm, sound: 0.7, hud: "compact" };
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
		for (const key of ["shake", "fov", "sound"] as const) if (Number.isFinite(saved?.[key])) current[key] = Math.min(1, Math.max(0, saved[key]));
		if (typeof saved?.lines === "boolean") current.lines = saved.lines;
		if (saved?.hud === "classic") current.hud = "classic";
	} catch { /* private window: the defaults */ }
	return current;
}
export function setVehicleComfort(patch: Partial<VehicleComfort>) {
	current = { ...vehicleComfort(), ...patch };
	try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* it lasts until the page closes */ }
}
