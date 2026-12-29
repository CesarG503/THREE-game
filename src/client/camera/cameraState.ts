import { normalizeCameraProfiles } from "./cameraProfiles";

/**
 * What the creator needs to know about camera configuration, derived from the existing sources of truth
 * (gameConfig.cameraProfiles, role camera fields, the controller's active profile and the last
 * server-confirmed save). Nothing here stores state of its own.
 */
const ROLE_CAMERA_KEYS = ["cameraProfileId", "allowedCameraProfileIds", "vehicleCameraProfileId"] as const;

/** Stable fingerprint of everything camera-related that a map save persists. */
export function cameraConfigSnapshot(gameConfig: any, roles: unknown): string {
  const profiles = normalizeCameraProfiles(gameConfig?.cameraProfiles);
  const roleList = Array.isArray(roles) ? roles : [];
  const roleCams = roleList.map((role: any) => [role?.id ?? null, ...ROLE_CAMERA_KEYS.map((key) => role?.[key] ?? null)]);
  return JSON.stringify({ profiles, roleCams });
}

/** Roles that use a profile, and how (inicial / Tab / vehículo). */
export function cameraProfileUsage(profileId: string, roles: unknown): { role: string; how: string }[] {
  const out: { role: string; how: string }[] = [];
  for (const role of Array.isArray(roles) ? roles : []) {
    const name = typeof role?.name === "string" && role.name ? role.name : "Rol";
    if (role?.cameraProfileId === profileId) out.push({ role: name, how: "inicial" });
    else if (Array.isArray(role?.allowedCameraProfileIds) && role.allowedCameraProfileIds.includes(profileId)) out.push({ role: name, how: "con Tab" });
    if (role?.vehicleCameraProfileId === profileId) out.push({ role: name, how: "en vehículo" });
  }
  return out;
}

export type CameraResolution = { source: "role" | "selected" | "vehicle" | "sequence" | "map-camera" | "engine"; profileId: string | null; reason?: string | null; cameraName?: string };

const SOURCE_TEXT: Record<CameraResolution["source"], string> = {
  role: "cámara inicial de tu rol",
  selected: "elegida con Tab entre las permitidas de tu rol",
  vehicle: "cámara de vehículo de tu rol",
  sequence: "una secuencia la ha cambiado temporalmente",
  "map-camera": "cámara colocada en el mapa",
  engine: "cámara del motor",
};

/** One sentence that says which camera controls the view and why. */
export function describeActiveCamera(input: {
  profiles: unknown; resolution: CameraResolution | null; testingName?: string | null;
  viewingLogicCamera?: boolean; gameplayLogicCamera?: boolean; roleName?: string | null;
}): string {
  if (input.testingName) return `Probando «${input.testingName}» (temporal, no se guarda)`;
  if (input.viewingLogicCamera && !input.gameplayLogicCamera) return "La cámara de juego está sustituida temporalmente por una presentación del mapa";
  const res = input.resolution;
  if (res?.source === "map-camera" && res.cameraName) return `Activa: «${res.cameraName}» · zona: ${res.cameraName}`;
  const profile = res?.profileId ? normalizeCameraProfiles(input.profiles).find((item) => item.id === res.profileId) : null;
  if (!res || res.source === "engine" || !profile) {
    const why = !input.roleName ? "no tienes rol" : res?.reason ?? "tu rol no tiene cámara asignada";
    return `Activa: cámara del motor · ${why}`;
  }
  return `Activa: «${profile.name}» · ${SOURCE_TEXT[res.source]}`;
}
