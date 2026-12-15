import {normalizeChromatic,chromaticDefaults} from "./ChromaticEffect";
import { normalizeToon, toonDefaults } from "./ToonEffect";
export const cameraEffects = {
  chromatic: "Aberración cromática",
  toon: "Cartoon · Toon / Cel",
  bloom: "Resplandor (Bloom)",
  vignette: "Viñeta",
  blur: "Desenfoque",
  glitch: "Interferencia (Glitch)",
  ssao: "Oclusión ambiental (SSAO)"
};

export type CameraEffectId = keyof typeof cameraEffects;
export interface CameraLayer {
  effect: CameraEffectId;
  enabled: boolean;
  strength: number;
  chromatic?: typeof chromaticDefaults;
  toon?: typeof toonDefaults;
}

export function layer(effect: CameraEffectId, strength = 0.5): CameraLayer {
  return { effect, enabled: true, strength };
}

export const cameraPresets = [
  { name: "Neón nocturno", layers: [layer("bloom", 0.75), layer("vignette", 0.45)] },
  { name: "Señal inestable", layers: [layer("glitch", 0.65), layer("blur", 0.15), layer("vignette", 0.6)] },
  { name: "Relieve suave", layers: [layer("ssao", 0.65), layer("bloom", 0.2)] }
];

export function normalizeCameraLayers(input: unknown): CameraLayer[] {
  const result: CameraLayer[] = [];
  if (!Array.isArray(input)) return result;
  for (const entry of input) {
    if (typeof entry?.effect !== "string" || !Object.hasOwn(cameraEffects, entry.effect) || result.some(row => row.effect === entry.effect)) continue;
    result.push({
      effect: entry.effect,
      ...(entry.effect === "chromatic" ? {chromatic:normalizeChromatic(entry.chromatic)} : {}),
      ...(entry.effect === "toon" ? {toon:normalizeToon(entry.toon)} : {}),
      enabled: entry.enabled !== false,
      strength: Number.isFinite(entry.strength) ? Math.min(1, Math.max(0, entry.strength)) : 0.5
    });
  }
  return result;
}
