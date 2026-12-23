import { Color, MathUtils } from "three";
import { artControls, isArtEffect } from "./ArtSettings";
import type { CameraLayer } from "./CameraShaderSettings";
import type { interpolateTimelineState } from "../platform/timelineDefaults";

type Sample = ReturnType<typeof interpolateTimelineState>;

function compatible(a: CameraLayer, b: CameraLayer) {
  if ((a.applyToCharacter !== false) !== (b.applyToCharacter !== false)) return false;
  if (a.chromatic?.animated !== b.chromatic?.animated) return false;
  const id = a.effect;
  if (isArtEffect(id)) {
    for (const [key, control] of Object.entries(artControls[id])) {
      if ((control.type === "select" || control.type === "toggle") && a[id]?.[key] !== b[id]?.[key]) return false;
    }
  }
  return true;
}

function mixLayer(a: CameraLayer, b: CameraLayer, t: number): CameraLayer {
  // Swap incompatible render passes only at zero strength.
  if (!compatible(a, b)) {
    const row = t < 0.5 ? a : b;
    return { ...row, strength: row.strength * MathUtils.smoothstep(Math.abs(2 * t - 1), 0, 1) };
  }
  const mix = { ...a, strength: MathUtils.lerp(a.strength, b.strength, t) };
  const id = a.effect;
  if (id === "chromatic" || id === "toon" || isArtEffect(id)) {
    const from = a[id], to = b[id];
    if (from && to) {
      const props = { ...from };
      for (const [key, v] of Object.entries(from)) {
        const end = to[key];
        if (typeof v === "number" && typeof end === "number") props[key] = MathUtils.lerp(v, end, t);
        if (typeof v === "string" && typeof end === "string") {
          props[key] = "#" + new Color(v).lerp(new Color(end), t).getHexString();
        }
      }
      Object.assign(mix, { [id]: props });
    }
  }
  return mix;
}

export function sampleCameraLayers(global: CameraLayer[], sample?: Sample | null): CameraLayer[] {
  if (!sample) return global;
  const a = sample.k1.cameraLayers ?? global;
  const b = sample.k2.cameraLayers ?? global;
  if (a === b || sample.transitionMode === "instant") return a;
  const window = Math.min(1, (sample.k1.cameraFadeMinutes ?? 1440) / (60 * sample.durationHours));
  const t = MathUtils.smoothstep(sample.factor, 1 - window, 1);
  if (t <= 0) return a;
  if (t >= 1) return b;
  const from = a.filter(row => row.enabled && row.strength > 0);
  const to = b.filter(row => row.enabled && row.strength > 0);
  // Merge both orders. A reordered stack must fade before switching passes.
  const ordered = from.map(row => row.effect);
  let cursor = 0;
  for (const row of to) {
    const index = ordered.indexOf(row.effect);
    if (index === -1) ordered.splice(cursor++, 0, row.effect);
    else if (index >= cursor) cursor = index + 1;
    else return (t < 0.5 ? from : to).map(layer => ({
      ...layer, strength: layer.strength * MathUtils.smoothstep(Math.abs(2 * t - 1), 0, 1)
    }));
  }
  return ordered.map(id => {
    const left = from.find(row => row.effect === id);
    const right = to.find(row => row.effect === id);
    if (left && right) return mixLayer(left, right, t);
    const row = left ?? right!;
    return { ...row, strength: row.strength * (left ? 1 - t : t) };
  });
}
