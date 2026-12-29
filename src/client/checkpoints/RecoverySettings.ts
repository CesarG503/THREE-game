export interface RecoverySettings {
    enabled: boolean;
    onDeath: boolean;
    onBreak: boolean;
    onBoth: boolean;
    raceVehicle: "ride" | "beside" | "player";
    warning: number;
    distance: number;
    delay: number;
    drop: number;
    duration: number;
    lift: number;
    cooldown: number;
    helper: boolean;
    scale: number;
    vehicle: "carry" | "beside" | "player";
    repair: boolean;
    offset: number;
}

export const recoveryFields = [
    ["warning", "Avisar desde el borde (m)", 0, 100, 0.5, 2],
    ["distance", "Rescatar a distancia (m)", 0, 500, 1, 12],
    ["delay", "Tiempo fuera de pista (s)", 0, 60, 0.5, 4],
    ["drop", "Caída bajo la pista (m)", 1, 100, 0.5, 5],
    ["duration", "Duración del rescate (s)", 1, 15, 0.25, 4],
    ["lift", "Altura de traslado (m)", 1, 50, 0.5, 5],
    ["cooldown", "Protección al volver (s)", 0.5, 30, 0.5, 3],
    ["scale", "Escala del asistente", 0.25, 4, 0.25, 1],
    ["offset", "Separación de la moto (m)", 1, 8, 0.25, 2]
] as const;

export function recoverySettings(value?: Partial<RecoverySettings>): RecoverySettings {
    const settings = {
        onDeath: value?.onDeath !== false, onBreak: value?.onBreak !== false, onBoth: value?.onBoth !== false,
        raceVehicle: value?.raceVehicle === "beside" || value?.raceVehicle === "player" ? value.raceVehicle : "ride",
        enabled: value?.enabled === true, helper: value?.helper !== false, repair: value?.repair !== false,
        vehicle: value?.vehicle === "player" || value?.vehicle === "beside" ? value.vehicle : "carry"
    } as RecoverySettings;
    for (const [key, , min, max, , fallback] of recoveryFields) {
        const n = value?.[key];
        settings[key] = typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    }
    return settings;
}
