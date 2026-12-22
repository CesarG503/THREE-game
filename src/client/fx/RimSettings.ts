export const targetModes = {
  objects: "Solo objetos marcados", same: "Mi mismo rol", other: "Otros roles",
  selected: "Roles seleccionados", all: "Todos los roles"
};
export const rimStyles = {
  outline: "Silueta sin relleno", grid: "Silueta y rejilla", fill: "Silueta con relleno suave"
};
export const rimTiming = {
  always: "Siempre", focus: "Solo con X", normal: "Solo sin X"
};
export const rimVisibility = {
  occluded: "Solo detrás de obstáculos", direct: "Solo en visión directa", both: "Con y sin obstáculos",
  hidden: "No mostrar"
};
export interface RimGroup {
  id: string;
  name: string;
  enabled: boolean;
  players: keyof typeof targetModes;
  roles: string[];
  viewers: string[] | null;
  style: keyof typeof rimStyles;
  color: string;
  radius: number;
  opacity: number;
  width: number;
  when: keyof typeof rimTiming;
  normalVisibility: keyof typeof rimVisibility;
  focusVisibility: keyof typeof rimVisibility;
  focusBoost: boolean;
  pulse: boolean;
  neon: boolean;
  emission: number;
  fresnel: number;
  frequency: number;
  amplitude: number;
  spacing: number;
  thickness: number;
  fill: number;
  priority: number;
}
export interface RimSettings {
  enabled: boolean;
  focusEnabled: boolean;
  focusKey: "toggle" | "hold";
  dim: number;
  desaturate: number;
  groups: RimGroup[];
}

export const rimLimits = {
  radius: ["Radio máximo (m)", 1, 100, 1],
  opacity: ["Opacidad (%)", 0, 1, 0.01],
  width: ["Grosor del borde (px)", 1, 5, 1],
  emission: ["Intensidad del neón", 1, 16, 0.25],
  fresnel: ["Exponente Fresnel", 2, 3.5, 0.05],
  frequency: ["Pulso (Hz)", 0.1, 2, 0.05],
  amplitude: ["Amplitud", 0, 0.45, 0.01],
  spacing: ["Separación de rejilla (m)", 0.04, 1, 0.01],
  thickness: ["Grosor de línea (%)", 2, 6, 0.5],
  fill: ["Intensidad del relleno", 0.05, 1, 0.01],
  priority: ["Prioridad", 0, 100, 1]
} as const;

export function rimGroup(id: string, name: string, patch: Partial<RimGroup> = {}): RimGroup {
  return { id, name, enabled: true, players: "objects", roles: [], viewers: null,
    style: "outline", color: "#44eaff", radius: 30, opacity: 1, width: 2, fresnel: 2.6,
    when: "always", normalVisibility: "occluded", focusVisibility: "occluded", focusBoost: false,
    pulse: false, neon: false, emission: 5,
    frequency: 0.65, amplitude: 0.2, spacing: 0.18, thickness: 4, fill: 1, priority: 10, ...patch };
}

function defaults() {
  return [
    rimGroup("goals", "Objetivos", { style: "grid", priority: 40 }),
    rimGroup("items", "Ítems", { color: "#71ffc6", radius: 16, style: "fill", priority: 20 }),
    rimGroup("team", "Mi equipo", { enabled: false, players: "same", color: "#64bdff", priority: 30 }),
    rimGroup("rivals", "Rivales", { enabled: false, players: "other", color: "#ae93ff", style: "grid", radius: 20 })
  ];
}

function clamp(value: unknown, fallback: number, min: number, max: number) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}
function ids(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(id => typeof id === "string" && id.length))] : [];
}

export function normalizeRim(raw?: Partial<RimSettings> | null): RimSettings {
  const groups: RimGroup[] = [];
  if (Array.isArray(raw?.groups)) for (const row of raw.groups) {
    if (typeof row?.id !== "string" || !row.id || groups.some(g => g.id === row.id)) continue;
    const g = rimGroup(row.id, typeof row.name === "string" && row.name.trim() ? row.name.trim().slice(0,60) : "Grupo");
    g.enabled = row.enabled === true;
    // Old maps had one visibility flag for both modes.
    const legacy = "occludedOnly" in row && row.occludedOnly === false ? "both" : "occluded";
    if (Object.hasOwn(rimTiming,row.when)) g.when = row.when;
    g.normalVisibility = Object.hasOwn(rimVisibility,row.normalVisibility) ? row.normalVisibility : legacy;
    g.focusVisibility = Object.hasOwn(rimVisibility,row.focusVisibility) ? row.focusVisibility : legacy;
    g.focusBoost = row.focusBoost === true;
    g.pulse = row.pulse === true;
    g.neon = row.neon === true;
    if (Object.hasOwn(targetModes,row.players)) g.players = row.players;
    g.roles = ids(row.roles);
    g.viewers = row.viewers === null ? null : ids(row.viewers);
    if (Object.hasOwn(rimStyles,row.style)) g.style = row.style;
    if (typeof row.color === "string" && /^#[0-9a-f]{6}$/i.test(row.color)) g.color = row.color;
    for (const key of Object.keys(rimLimits) as (keyof typeof rimLimits)[]) {
      const [,min,max] = rimLimits[key];
      g[key] = clamp(row[key],g[key],min,max);
    }
    // Upgrade the old preset and old maximum. Keep customized values in new maps.
    if (!Object.hasOwn(row,"pulse")) {
      if (row.opacity === 0.33 || row.opacity === 0.45) g.opacity = 1;
      if (row.fill === 0.22) g.fill = 1;
    }
    groups.push(g);
  }
  return { enabled: raw?.enabled === true, focusEnabled: raw?.focusEnabled !== false,
    focusKey: raw?.focusKey === "hold" ? "hold" : "toggle",
    dim: clamp(raw?.dim, 77, 0, 100), desaturate: clamp(raw?.desaturate, 100, 0, 100),
    groups: groups.length ? groups : defaults() };
}

export function viewerAllowed(group: RimGroup, role: string | null, focused = false) {
  return group.enabled && (group.when === "always" || group.when === (focused ? "focus" : "normal"))
    && (focused ? group.focusVisibility : group.normalVisibility) !== "hidden"
    && (group.viewers === null || (!!role && group.viewers.includes(role)));
}

// Missing roles never match a broader rule by accident. Equal priorities use panel order.
export function playerRim(groups: RimGroup[], viewer: string | null, target: string | null, focused = false) {
  if (!target) return;
  let best: RimGroup | undefined;
  for (const g of groups) {
    if (!viewerAllowed(g, viewer, focused) || (best && best.priority >= g.priority)) continue;
    if (g.players === "all" || (g.players === "selected" && g.roles.includes(target))
      || (viewer && (g.players === "same" ? viewer === target : g.players === "other" && viewer !== target))) best = g;
  }
  return best;
}
