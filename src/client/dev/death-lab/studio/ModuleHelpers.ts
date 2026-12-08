/**
 * ModuleHelpers.ts — Shared plumbing for death-experience modules:
 * duration resolution, track keyframes and safe HUD DOM building.
 */

import * as THREE from "three";
import type { ModuleContext } from "./ModuleRegistry";
import type { Keyframe } from "./DeathExperienceTypes";

/**
 * Track duration wins (it is what the timeline editor shows and stretches);
 * the `duration` param is only a fallback for tracks without one.
 */
export function resolveDuration(params: Record<string, unknown>, trackDuration: number, fallback: number): number {
  if (Number.isFinite(trackDuration) && trackDuration > 0) return trackDuration;
  const fromParams = Number(params.duration);
  return Number.isFinite(fromParams) && fromParams > 0 ? fromParams : fallback;
}

export function numParam(params: Record<string, unknown>, name: string, fallback: number): number {
  const value = Number(params[name]);
  return Number.isFinite(value) ? value : fallback;
}

const BLOCKED_SEGMENTS = new Set(["__proto__", "prototype", "constructor"]);
const EASE_RE = /^[a-zA-Z]+(\([\d.,\s-]*\))?$/;
/** CSS-ish properties Anime.js may animate on HUD elements. */
const HUD_PROPS = new Set(["opacity", "translateX", "translateY", "scale", "rotate"]);

type KeyframeTarget = { obj: object; key: string };

function resolveTarget(targets: Record<string, object | undefined>, property: string): KeyframeTarget | null {
  const segs = property.split(".");
  if (segs.length < 2 || segs.some((s) => !s || BLOCKED_SEGMENTS.has(s))) return null;
  let obj: unknown = targets[segs[0]!];
  if (!obj || typeof obj !== "object") return null;
  const key = segs[segs.length - 1]!;

  if (typeof HTMLElement !== "undefined" && obj instanceof HTMLElement) {
    return segs.length === 2 && HUD_PROPS.has(key) ? { obj, key } : null;
  }

  for (const seg of segs.slice(1, -1)) {
    if (!(seg in (obj as object))) return null;
    obj = (obj as Record<string, unknown>)[seg];
    if (!obj || typeof obj !== "object") return null;
  }
  return typeof (obj as Record<string, unknown>)[key] === "number" ? { obj: obj as object, key } : null;
}

const AXES = new Set(["x", "y", "z"]);

function anchorShift(ctx: ModuleContext, property: string, worldRoots: readonly string[]): number {
  const segs = property.split(".");
  if (!worldRoots.includes(segs[0]!)) return 0;
  const axis = segs[segs.length - 1]!;
  const isWorldPosition = (segs.length === 3 && segs[1] === "position") || segs.length === 2;
  if (!isWorldPosition || !AXES.has(axis)) return 0;
  return ctx.scene.anchor[axis as "x" | "y" | "z"];
}

/**
 * Plays a track's keyframes on top of what the module animated.
 *
 * `property` is a dot path whose first segment names an entry of `targets`
 * (e.g. "camera.position.y", "pelvis.rotation.x", "hud.opacity"). Only
 * existing numeric fields are animated; unknown paths are ignored.
 * Keyframe `time` is relative to the track start.
 *
 * Roots listed in `worldRoots` live in world space: their `position.x|y|z`
 * (or `x|y|z` for a bare vector such as the camera target) are authored
 * relative to the death point, so the same path works wherever you die.
 */
export function applyTrackKeyframes(
  ctx: ModuleContext,
  targets: Record<string, object | undefined>,
  keyframes: Keyframe[] | undefined,
  offset: number,
  onUpdate?: () => void,
  worldRoots: readonly string[] = [],
): void {
  if (!keyframes || keyframes.length === 0) return;

  const byProperty = new Map<string, Keyframe[]>();
  for (const kf of keyframes) {
    if (typeof kf?.property !== "string" || typeof kf.value !== "number" || !Number.isFinite(kf.value)) continue;
    if (typeof kf.time !== "number" || !Number.isFinite(kf.time) || kf.time < 0) continue;
    const list = byProperty.get(kf.property) ?? [];
    list.push(kf);
    byProperty.set(kf.property, list);
  }

  for (const [property, list] of byProperty) {
    const target = resolveTarget(targets, property);
    if (!target) continue;
    list.sort((a, b) => a.time - b.time);
    const shift = anchorShift(ctx, property, worldRoots);

    let prevTime = list[0]!.time;
    for (let i = 0; i < list.length; i++) {
      const kf = list[i]!;
      const ease = typeof kf.easing === "string" && EASE_RE.test(kf.easing) ? kf.easing : "linear";
      // The first keyframe snaps to its value; later ones tween from the previous one.
      const duration = i === 0 ? 1 : Math.max(1, kf.time - prevTime);
      const at = offset + (i === 0 ? kf.time : prevTime);
      ctx.timeline.add(target.obj, { [target.key]: (kf.value as number) + shift, duration, ease, ...(onUpdate ? { onUpdate } : {}) }, at);
      prevTime = kf.time;
    }
  }
}

/** Builds an element with inline style and text set via textContent (never HTML). */
export function el(tag: string, style: string, text?: string, children: Node[] = []): HTMLElement {
  const node = document.createElement(tag);
  if (style) node.style.cssText = style;
  if (text !== undefined) node.textContent = text;
  for (const child of children) node.appendChild(child);
  return node;
}

/** Frees every geometry, material and texture under `root` (shared ones are freed once). */
export function disposeObject3D(root: THREE.Object3D): void {
  const seen = new Set<object>();
  const free = (thing: { dispose(): void } | null | undefined) => {
    if (!thing || seen.has(thing)) return;
    seen.add(thing);
    thing.dispose();
  };
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    free(mesh.geometry);
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value && (value as THREE.Texture).isTexture) free(value as THREE.Texture);
      }
      free(material);
    }
    const disposable = node as unknown as { dispose?: () => void };
    if (node !== root && typeof disposable.dispose === "function" && !(node as THREE.Light).isLight) disposable.dispose();
  });
}

/**
 * Adds a module-built object to the stage (or to `layer`, e.g. the overlay
 * scene) and returns one cleanup that removes it and frees its GPU memory.
 * Stages only remove what they hold, so modules creating geometry use this.
 */
export function spawnOwned(ctx: ModuleContext, obj: THREE.Object3D, layer?: THREE.Object3D): () => void {
  let remove: () => void;
  if (layer) {
    layer.add(obj);
    remove = () => layer.remove(obj);
  } else {
    remove = ctx.scene.spawnTemp(obj);
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    remove();
    disposeObject3D(obj);
  };
}
