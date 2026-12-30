export const HUD_PRESETS = ["clasico", "compacto", "deportivo", "pesado", "aeronave", "barco", "criatura", "fantastico", "minimo", "ninguno"] as const;
export const HUD_PIECES = ["dial", "barra", "numero", "texto", "imagen"] as const;
export const HUD_DATA = ["velocidad", "rumbo", "altitud", "combustible", "turbo", "durabilidad", "motor", "luces", "freno", "avisos", "marcha", "revoluciones"] as const;
export interface VehicleHudPiece {
	type: typeof HUD_PIECES[number]; data: typeof HUD_DATA[number]; x: number; y: number; width: number; height: number;
	anchor: "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center"; color: string; opacity: number; font: "sans" | "serif" | "mono"; order: number;
	text?: string; assetId?: string;
}
export interface VehicleHudLayout { preset: typeof HUD_PRESETS[number]; pieces: VehicleHudPiece[] }
export interface VehicleHud extends VehicleHudLayout { interior?: VehicleHudLayout; passenger?: VehicleHudLayout }
const one = <T extends string>(v: unknown, values: readonly T[], fallback: T): T => values.includes(v as T) ? v as T : fallback;
const number = (v: unknown, fallback: number, min: number, max: number) => typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
const plain = (v: unknown) => typeof v === "string" ? v.replace(/<[^>]*>/g, "").replace(/[<>\u0000-\u001f\u007f]/g, "").slice(0, 80) : "";
const layout = (raw: any): VehicleHudLayout => ({ preset: one(raw?.preset, HUD_PRESETS, "clasico"), pieces: (Array.isArray(raw?.pieces) ? raw.pieces : []).slice(0, 32).filter((p: any) => p && typeof p === "object" && !Array.isArray(p)).map((p: any): VehicleHudPiece => ({
	type: one(p.type, HUD_PIECES, "numero"), data: one(p.data, HUD_DATA, "velocidad"), x: number(p.x, 0, 0, 100), y: number(p.y, 0, 0, 100), width: number(p.width, 120, 16, 1000), height: number(p.height, 60, 16, 1000),
	anchor: one(p.anchor, ["top-left", "top-right", "bottom-left", "bottom-right", "center"] as const, "bottom-right"), color: typeof p.color === "string" && /^#[\da-f]{6}$/i.test(p.color) ? p.color.toLowerCase() : "#ffffff", opacity: number(p.opacity, 1, 0, 1), font: one(p.font, ["sans", "serif", "mono"] as const, "sans"), order: Math.round(number(p.order, 0, -32, 32)),
	...(plain(p.text) ? { text: plain(p.text) } : {}), ...(typeof p.assetId === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(p.assetId) ? { assetId: p.assetId } : {}),
})) });
export function normalizeVehicleHud(raw: unknown): VehicleHud | undefined {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
	const h = raw as any;
	return { ...layout(h), ...(h.interior && typeof h.interior === "object" && !Array.isArray(h.interior) ? { interior: layout(h.interior) } : {}), ...(h.passenger && typeof h.passenger === "object" && !Array.isArray(h.passenger) ? { passenger: layout(h.passenger) } : {}) };
}
