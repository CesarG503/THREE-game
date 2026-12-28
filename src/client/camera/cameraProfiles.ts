export type CameraProfile = {
  id: string;
  name: string;
  style: "third-person" | "first-person" | "fixed" | "top-down";
  /** "standard" preserves the original main-branch third/first-person feel and direct raycast collision. */
  behavior?: "modern" | "standard";
  anchorCameraId?: string;
  distance: number;
  height: number;
  shoulder: number;
  fov: number;
  smoothing: number;
  transition?: "cut" | "smooth";
  transitionSeconds?: number;
  pitchMin?: number;
  pitchMax?: number;
  /** Fixed world yaw in degrees (isometric, side view, strategy). Absent = free yaw. */
  yawLock?: number;
  /** Extra FOV degrees added with the target's speed (chase cameras). 0 = off. */
  speedFov?: number;
  /** "pair" keeps the character and the nearest other player in frame (side fighting). */
  framing?: "single" | "pair";
  orientationMode?: "free" | "auto" | "locked";
  orientationReference?: "target-heading" | "movement" | "world";
  recenterDelaySeconds?: number;
  recenterSpeed?: number;
  recenterDeadZoneDeg?: number;
  recenterPitch?: boolean;
  /** Seconds of planar target-motion prediction used to open screen space ahead of travel. */
  anticipationSeconds?: number;
  /** Maximum heading lag for a locked chase camera, in degrees. */
  maxAngularLagDeg?: number;
  /** Wall response for third person. Older profiles default to "rise". */
  collisionResponse?: "rise" | "pull-in" | "none";
  collisionMinDistance?: number;
  collisionMaxRise?: number;
  collisionRecoverSpeed?: number;
};

export function createCameraProfile(name = "Nueva cámara", id = `camera-${Date.now().toString(36)}`): CameraProfile {
  return { id, name, style: "third-person", distance: 5, height: 2, shoulder: 0, fov: 75, smoothing: 0.15 };
}

export function duplicateCameraProfile(profiles: unknown, id: string, newId = `camera-${Date.now().toString(36)}`): CameraProfile[] {
  const current = normalizeCameraProfiles(profiles);
  const source = current.find((profile) => profile.id === id);
  if (!source || current.length >= 32 || current.some((profile) => profile.id === newId)) return current;
  return [...current, { ...source, id: newId, name: `${source.name} (copia)` }];
}

export function renameCameraProfile(profiles: unknown, id: string, name: string): CameraProfile[] {
  return normalizeCameraProfiles(profiles).map((profile) => profile.id === id ? { ...profile, name: name.trim().slice(0, 64) || profile.name } : profile);
}

export function deleteCameraProfile(profiles: unknown, id: string, roleProfiles: unknown): { profiles: CameraProfile[]; roleProfiles: unknown[] } {
  return {
    profiles: normalizeCameraProfiles(profiles).filter((profile) => profile.id !== id),
    roleProfiles: Array.isArray(roleProfiles) ? roleProfiles.map((role) => role && typeof role === "object" ? { ...(role as object), ...roleCameraCleanup(role, id) } : role) : [],
  };
}

const STYLES = new Set(["third-person", "first-person", "fixed", "top-down"]);
const RANGES: Record<string, [number, number]> = {
  distance: [1.5, 20], height: [0.5, 10], shoulder: [-10, 10],
  fov: [30, 120], smoothing: [0, 1], pitchMin: [-Math.PI / 2, Math.PI / 2],
  pitchMax: [-Math.PI / 2, Math.PI / 2],
  yawLock: [-180, 180], speedFov: [0, 30],
};
const RANGES_EXTRA: Record<string, [number, number]> = { recenterDelaySeconds: [0, 10], recenterSpeed: [0.2, 12], recenterDeadZoneDeg: [0, 30], maxAngularLagDeg: [0, 45], anticipationSeconds: [0, 1] };
const COLLISION_RANGES: Record<string, [number, number]> = { collisionMinDistance: [0.3, 6], collisionMaxRise: [0, 8], collisionRecoverSpeed: [0.5, 20] };
const OPTIONAL_KEYS = new Set(["pitchMin", "pitchMax", "yawLock", "speedFov"]);

export type CameraSettings = { distance: number; height: number; shoulder: number; fov: number; smoothing: number };

export function blendCameraSettings(from: CameraSettings, to: CameraSettings, t: number): CameraSettings {
  const progress = Math.max(0, Math.min(1, t));
  const eased = progress * progress * (3 - 2 * progress);
  return Object.fromEntries((Object.keys(to) as (keyof CameraSettings)[]).map((key) => [key, from[key] + (to[key] - from[key]) * eased])) as CameraSettings;
}

export function findAnchorCamera(objects: unknown, anchorCameraId: unknown): any | null {
  if (typeof anchorCameraId !== "string" || !anchorCameraId || anchorCameraId.length > 64 || !Array.isArray(objects)) return null;
  return objects.find((object: any) => object?.userData?.mapObjectType === "logic_camera" && object.userData.uuid === anchorCameraId) ?? null;
}

export function cycleAllowedCamera(profiles: unknown, role: any, currentId: unknown): string | null {
  const validProfiles = normalizeCameraProfiles(profiles);
  const allowed = Array.isArray(role?.allowedCameraProfileIds) ? role.allowedCameraProfileIds : [];
  const ids = allowed.filter((id: unknown): id is string => typeof id === "string" && validProfiles.some((profile) => profile.id === id));
  if (ids.length < 2) return null;
  const index = ids.indexOf(currentId as string);
  return ids[(index + 1) % ids.length];
}

export function resolveVehicleCamera(profiles: unknown, role: any): CameraProfile | null {
  if (typeof role?.vehicleCameraProfileId !== "string") return null;
  const profile = normalizeCameraProfiles(profiles).find((candidate) => candidate.id === role.vehicleCameraProfileId);
  return profile && (profile.style === "third-person" || profile.style === "first-person") ? profile : null;
}

export function normalizeCameraProfiles(raw: unknown): CameraProfile[] {
  if (!Array.isArray(raw)) return [];
  const ids = new Set<string>();
  const result: CameraProfile[] = [];
  for (const item of raw) {
    if (result.length >= 32) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const profile = item as Record<string, unknown>;
    if (typeof profile.id !== "string" || !profile.id.trim() || profile.id.length > 64 || ids.has(profile.id) || !STYLES.has(profile.style as string)) continue;
    if (typeof profile.name !== "string") continue;
    if (profile.style === "fixed" && (typeof profile.anchorCameraId !== "string" || profile.anchorCameraId.length > 64)) continue;
    let valid = true;
    const normalized: Record<string, unknown> = { ...profile };
    if (profile.behavior !== undefined && profile.behavior !== "modern" && profile.behavior !== "standard") continue;
    if (profile.behavior !== undefined) normalized.behavior = profile.behavior;
    if (profile.transition !== undefined && profile.transition !== "cut" && profile.transition !== "smooth") continue;
    normalized.transition = profile.transition ?? "smooth";
    if (profile.framing !== undefined && profile.framing !== "single" && profile.framing !== "pair") continue;
    if (profile.orientationMode !== undefined && !["free", "auto", "locked"].includes(profile.orientationMode as string)) continue;
    if (profile.orientationReference !== undefined && !["target-heading", "movement", "world"].includes(profile.orientationReference as string)) continue;
    if (profile.recenterPitch !== undefined && typeof profile.recenterPitch !== "boolean") continue;
    normalized.orientationMode = (profile.orientationMode as CameraProfile["orientationMode"]) ?? "free";
    normalized.orientationReference = (profile.orientationReference as CameraProfile["orientationReference"]) ?? "target-heading";
    normalized.recenterPitch = profile.recenterPitch ?? false;
    if (profile.collisionResponse !== undefined && !["rise", "pull-in", "none"].includes(profile.collisionResponse as string)) continue;
    normalized.collisionResponse = (profile.collisionResponse as CameraProfile["collisionResponse"]) ?? "rise";
    for (const [key, [min, max]] of Object.entries(COLLISION_RANGES)) {
      const value = profile[key];
      if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value))) { valid = false; break; }
      normalized[key] = Math.max(min, Math.min(max, value === undefined ? ({ collisionMinDistance: 1.5, collisionMaxRise: 3, collisionRecoverSpeed: 6 } as any)[key] : value as number));
    }
    if (!valid) continue;
    for (const [key, [min, max]] of Object.entries(RANGES_EXTRA)) {
      const value = profile[key];
      if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value))) { valid = false; break; }
      normalized[key] = Math.max(min, Math.min(max, value === undefined ? ({ recenterDelaySeconds: 1.5, recenterSpeed: 3, recenterDeadZoneDeg: 4, maxAngularLagDeg: 24, anticipationSeconds: 0 } as any)[key] : value as number));
    }
    if (!valid) continue;
    if (profile.transitionSeconds !== undefined && (typeof profile.transitionSeconds !== "number" || !Number.isFinite(profile.transitionSeconds))) continue;
    normalized.transitionSeconds = Math.max(0, Math.min(5, profile.transitionSeconds === undefined ? 0.6 : profile.transitionSeconds as number));
    for (const [key, [min, max]] of Object.entries(RANGES)) {
      const value = profile[key];
      if (value === undefined && OPTIONAL_KEYS.has(key)) continue;
      if (typeof value !== "number" || !Number.isFinite(value)) { valid = false; break; }
      normalized[key] = Math.max(min, Math.min(max, value));
    }
    if (!valid) continue;
    if (typeof normalized.pitchMin === "number" && typeof normalized.pitchMax === "number" && normalized.pitchMin > normalized.pitchMax) continue;
    ids.add(profile.id);
    result.push(normalized as CameraProfile);
  }
  return result;
}

export function resolveRoleCamera({ profiles, roleProfile, selectedId }: {
  profiles: unknown;
  roleProfile?: { cameraProfileId?: unknown; allowedCameraProfileIds?: unknown } | null;
  selectedId?: unknown;
}): { profile: CameraProfile | null; reason: string | null } {
  if (!roleProfile) return { profile: null, reason: "No hay un rol activo." };
  const valid = normalizeCameraProfiles(profiles);
  const id = typeof selectedId === "string" && Array.isArray(roleProfile.allowedCameraProfileIds) && roleProfile.allowedCameraProfileIds.includes(selectedId) && valid.some((candidate) => candidate.id === selectedId) ? selectedId : roleProfile.cameraProfileId;
  if (typeof id !== "string" || !id) return { profile: null, reason: "El rol no tiene un perfil de cámara asignado." };
  if (Array.isArray(roleProfile.allowedCameraProfileIds) && !roleProfile.allowedCameraProfileIds.includes(id)) return { profile: null, reason: "El perfil de cámara no está permitido para este rol." };
  const profile = valid.find((candidate) => candidate.id === id);
  return profile ? { profile, reason: null } : { profile: null, reason: "El perfil de cámara no existe o no es válido." };
}

/** Patch for choosing a role's initial camera: a role with an allowed list keeps its initial camera in that list. */
export function roleInitialCameraPatch(role: { allowedCameraProfileIds?: unknown } | null | undefined, id: string): { cameraProfileId: string; allowedCameraProfileIds?: string[] } {
  const allowed = Array.isArray(role?.allowedCameraProfileIds) ? role!.allowedCameraProfileIds.filter((item): item is string => typeof item === "string") : null;
  if (!id || !allowed || allowed.includes(id)) return { cameraProfileId: id };
  return { cameraProfileId: id, allowedCameraProfileIds: [...allowed, id] };
}

/** Fields to write on a role when camera profile `id` is deleted (initial, allowed list and vehicle camera). */
export function roleCameraCleanup(role: any, id: string): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (role?.cameraProfileId === id) patch.cameraProfileId = "";
  if (role?.vehicleCameraProfileId === id) patch.vehicleCameraProfileId = "";
  if (Array.isArray(role?.allowedCameraProfileIds) && role.allowedCameraProfileIds.includes(id)) patch.allowedCameraProfileIds = role.allowedCameraProfileIds.filter((item: unknown) => item !== id);
  return patch;
}
