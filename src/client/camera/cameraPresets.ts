import { normalizeCameraProfiles, type CameraProfile } from "./cameraProfiles";
import { STANDARD_CAMERA_PRESET_PROFILE, STANDARD_CAMERA_PROFILE_ID, createStandardCameraProfile } from "../../../server/shared/standardCameraProfile";

export { STANDARD_CAMERA_PROFILE_ID, createStandardCameraProfile };

/** How the sample scene moves its reference character to show a preset working. */
export type CameraDemoMotion = "walk" | "strafe" | "drive" | "jump-run" | "duel" | "turn" | "fixed-cross" | "first-look" | "roam" | "cinematic";

export type CameraPreset = {
  id: string;
  name: string;
  description: string;
  experience: string;
  demo: CameraDemoMotion;
  /** Something the map must provide for the preset to work. */
  needs?: "map-camera";
  /** Parameters that matter for this preset; the essential editor shows only these. */
  essentials: (keyof CameraProfile)[];
  profile: Omit<CameraProfile, "id" | "name">;
};

const TPS: (keyof CameraProfile)[] = ["distance", "height", "shoulder", "smoothing", "fov"];

/**
 * Original presets expressed with the existing camera profile contract (no parallel format).
 * Only styles the engine really supports are listed here.
 */
export const CAMERA_PRESETS: readonly CameraPreset[] = [
  { id: STANDARD_CAMERA_PROFILE_ID, name: "Cámara estándar", experience: "Acción y aventura", demo: "walk",
    description: "Cámara original de VIPER: tercera persona al hombro, colisión directa sin retardo y cambio a primera persona con Tab.", essentials: TPS,
    profile: { ...STANDARD_CAMERA_PRESET_PROFILE } },
  { id: "open-world-explore", name: "Mundo abierto cinematográfico", experience: "Aventura urbana", demo: "roam",
    description: "Seguimiento amplio al hombro: conserva al personaje legible, deja respirar la ciudad y anticipa el espacio hacia el que avanzas.", essentials: [...TPS, "anticipationSeconds", "recenterDelaySeconds", "recenterSpeed"],
    profile: { style: "third-person", distance: 5.2, height: 2.05, shoulder: 0.38, fov: 68, smoothing: 0.22, anticipationSeconds: 0.16, pitchMin: 0.28, pitchMax: 0.58, orientationMode: "auto", orientationReference: "movement", recenterDelaySeconds: 1.15, recenterSpeed: 3.2, recenterDeadZoneDeg: 7, collisionResponse: "pull-in", collisionMinDistance: 0.9, collisionRecoverSpeed: 7 } },
  { id: "open-world-drive", name: "Conducción cinematográfica · mundo abierto", experience: "Carreras · mundo abierto", demo: "drive",
    description: "Toma baja de persecución: mantiene legible la moto o el coche, enseña la curva por delante y abre el campo visual al acelerar.", essentials: [...TPS, "speedFov", "anticipationSeconds"],
    profile: { style: "third-person", distance: 5, height: 1.75, shoulder: 0.32, fov: 76, smoothing: 0.22, speedFov: 12, anticipationSeconds: 0.24, pitchMin: 0.34, pitchMax: 0.42, orientationMode: "auto", orientationReference: "target-heading", recenterDelaySeconds: 0.32, recenterSpeed: 4.8, recenterDeadZoneDeg: 4, collisionResponse: "pull-in", collisionMinDistance: 1.1, collisionRecoverSpeed: 9 } },
  { id: "classic-third", name: "Tercera persona clásica", experience: "Acción y aventura", demo: "turn",
    description: "La cámara sigue al personaje desde atrás y un poco por encima.", essentials: TPS,
    profile: { style: "third-person", distance: 4.5, height: 1.8, shoulder: 0, fov: 70, smoothing: 0.2, anticipationSeconds: 0.08, collisionResponse: "pull-in", collisionMinDistance: 0.9, collisionRecoverSpeed: 8, orientationMode: "auto", orientationReference: "movement", recenterDelaySeconds: 1, recenterSpeed: 3.5, recenterDeadZoneDeg: 5 } },
  { id: "over-shoulder", name: "Sobre el hombro", experience: "Acción y suspenso", demo: "strafe",
    description: "Encuadre cercano y desplazado a un lado para apuntar y explorar con tensión.", essentials: TPS,
    profile: { style: "third-person", distance: 2.8, height: 1.55, shoulder: 0.65, fov: 60, smoothing: 0.1, collisionResponse: "pull-in", collisionMinDistance: 0.7, collisionRecoverSpeed: 9, orientationMode: "free" } },
  { id: "first-person", name: "Primera persona", experience: "Exploración y disparos", demo: "first-look",
    description: "Ves el mundo con los ojos del personaje.", essentials: ["fov"],
    profile: { style: "first-person", distance: 1.5, height: 1.65, shoulder: 0, fov: 90, smoothing: 0.05 } },
  { id: "chase", name: "Persecución dinámica", experience: "Carreras", demo: "drive",
    description: "Una persecución baja que mantiene el vehículo presente, anticipa la trayectoria y abre campo al acelerar.", essentials: [...TPS, "speedFov", "anticipationSeconds"],
    profile: { style: "third-person", distance: 4.8, height: 1.55, shoulder: 0, fov: 68, smoothing: 0.28, speedFov: 8, anticipationSeconds: 0.18, pitchMin: 0.4, pitchMax: 0.4, orientationMode: "auto", orientationReference: "target-heading", recenterDelaySeconds: 0.4, recenterSpeed: 5, recenterDeadZoneDeg: 3, collisionResponse: "pull-in", collisionMinDistance: 1.2, collisionRecoverSpeed: 10 } },
  { id: "fixed-chase", name: "Persecución fija", experience: "Carreras", demo: "drive",
    description: "Un seguimiento elástico y bajo que deja visible la curva antes de llegar a ella.", essentials: [...TPS, "speedFov", "anticipationSeconds"],
    profile: { style: "third-person", distance: 4.2, height: 1.7, shoulder: 0, fov: 66, smoothing: 0.24, speedFov: 8, anticipationSeconds: 0.22, pitchMin: 0.36, pitchMax: 0.36, orientationMode: "locked", orientationReference: "target-heading", maxAngularLagDeg: 14, collisionResponse: "pull-in", collisionMinDistance: 1.2, collisionRecoverSpeed: 10 } },
  { id: "isometric", name: "Isométrica", experience: "Acción y rol vistos desde arriba", demo: "roam",
    description: "Vista elevada en diagonal con un ángulo fijo.", essentials: ["distance", "smoothing", "fov", "yawLock"],
    profile: { style: "third-person", distance: 14, height: 4, shoulder: 0, fov: 38, smoothing: 0.12, pitchMin: 0.78, pitchMax: 0.78, yawLock: 45, collisionResponse: "none" } },
  { id: "strategy", name: "Estratégica", experience: "Estrategia", demo: "roam",
    description: "Perspectiva superior, casi vertical, para ver el terreno.", essentials: ["distance", "smoothing", "fov"],
    profile: { style: "top-down", distance: 18, height: 6, shoulder: 0, fov: 50, smoothing: 0.15, pitchMin: 1.35, pitchMax: 1.35, yawLock: 0, collisionResponse: "none" } },
  { id: "side-platformer", name: "Plataformas lateral", experience: "Plataformas", demo: "jump-run",
    description: "La cámara mira de lado y acompaña los saltos.", essentials: ["distance", "height", "smoothing", "fov", "yawLock"],
    profile: { style: "third-person", distance: 9, height: 2, shoulder: 0, fov: 48, smoothing: 0.1, pitchMin: 0.1, pitchMax: 0.1, yawLock: 90, collisionResponse: "none" } },
  { id: "fight-side", name: "Combate lateral", experience: "Lucha", demo: "duel",
    description: "Vista de lado que mantiene a los dos luchadores en el encuadre y se aleja cuando se separan.", essentials: ["distance", "height", "fov", "smoothing"],
    profile: { style: "third-person", distance: 6.5, height: 2, shoulder: 0, fov: 48, smoothing: 0.12, pitchMin: 0.08, pitchMax: 0.08, yawLock: 90, framing: "pair", collisionResponse: "none" } },
  { id: "fixed", name: "Cámara fija", experience: "Terror y presentación", demo: "fixed-cross", needs: "map-camera",
    description: "Un encuadre colocado en el escenario; el personaje se mueve dentro de él.", essentials: [],
    profile: { style: "fixed", anchorCameraId: "", distance: 5, height: 2, shoulder: 0, fov: 55, smoothing: 0.08, transition: "smooth", transitionSeconds: 0.45 } },
  { id: "cinematic", name: "Cinemática", experience: "Escenas dirigidas", demo: "cinematic", needs: "map-camera",
    description: "Usa una cámara del mapa y una transición suave para encuadres compuestos por el creador.", essentials: [],
    profile: { style: "fixed", anchorCameraId: "", distance: 5, height: 2, shoulder: 0, fov: 45, smoothing: 0.04, transition: "smooth", transitionSeconds: 0.9 } },
];

export function findCameraPreset(id: unknown): CameraPreset | null {
  return CAMERA_PRESETS.find((preset) => preset.id === id) ?? null;
}

/** Builds a normal profile from a preset; returns null if the result would not pass validation. */
export function createProfileFromPreset(presetId: string, existing: unknown, overrides: Partial<CameraProfile> = {}, id = `camera-${Date.now().toString(36)}`): CameraProfile | null {
  const preset = findCameraPreset(presetId);
  if (!preset) return null;
  const taken = new Set(normalizeCameraProfiles(existing).map((profile) => profile.name));
  let name = preset.name;
  for (let n = 2; taken.has(name); n++) name = `${preset.name} ${n}`;
  const candidate = { ...preset.profile, ...overrides, id, name: overrides.name ?? name };
  return normalizeCameraProfiles([candidate])[0] ?? null;
}

/** The preset a profile most likely came from (for showing a friendly label), or null. */
export function matchCameraPreset(profile: Partial<CameraProfile> | null | undefined): CameraPreset | null {
  if (!profile) return null;
  return CAMERA_PRESETS.find((preset) => preset.profile.style === profile.style
    && (preset.profile.behavior ?? "modern") === (profile.behavior ?? "modern")
    && (preset.profile.yawLock ?? null) === (profile.yawLock ?? null)
    && (preset.profile.pitchMin ?? null) === (profile.pitchMin ?? null)
    && (preset.profile.framing ?? "single") === (profile.framing ?? "single")) ?? null;
}
