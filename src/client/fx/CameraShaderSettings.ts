import { artNames, isArtEffect, normalizeArt, type ArtId, type ArtValues } from "./ArtSettings";
import { normalizeChromatic, chromaticDefaults } from "./ChromaticEffect";
import { normalizeToon, toonDefaults } from "./ToonEffect";
export const cameraEffects = {
  chromatic: "Aberración cromática",
  toon: "Cartoon · Toon / Cel",
  ...artNames,
  bloom: "Resplandor (Bloom)",
  vignette: "Viñeta",
  blur: "Desenfoque",
  glitch: "Interferencia (Glitch)",
  ssao: "Oclusión ambiental (SSAO)"
};

export type CameraEffectId = keyof typeof cameraEffects;
export interface CameraLayer extends Partial<Record<ArtId, ArtValues>> {
  effect: CameraEffectId;
  enabled: boolean;
  /** Omitted in older maps and when the layer affects the entire scene. */
  applyToCharacter?: boolean;
  strength: number;
  chromatic?: typeof chromaticDefaults;
  toon?: typeof toonDefaults;
}

function defaultStrength(effect: CameraEffectId) {
  return isArtEffect(effect) ? 1 : 0.5;
}

export function layer(effect: CameraEffectId, strength = defaultStrength(effect)): CameraLayer {
  return { effect, enabled: true, strength, ...(isArtEffect(effect) ? { [effect]: normalizeArt(effect) } : {}) };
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
      ...(entry.applyToCharacter === false ? { applyToCharacter: false } : {}),
      ...(isArtEffect(entry.effect) ? { [entry.effect]: normalizeArt(entry.effect, entry[entry.effect]) } : {}),
      ...(entry.effect === "chromatic" ? {chromatic:normalizeChromatic(entry.chromatic)} : {}),
      ...(entry.effect === "toon" ? {toon:normalizeToon(entry.toon)} : {}),
      enabled: entry.enabled !== false,
      strength: Number.isFinite(entry.strength) ? Math.min(1, Math.max(0, entry.strength)) : defaultStrength(entry.effect)
    });
  }
  return result;
}
