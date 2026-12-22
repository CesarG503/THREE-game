import * as THREE from "three";
import { shotResources, type ShotResource } from "../../../server/shared/shotStyle";

// 0–99 are frames of the 10×10 Quarks atlas. Standalone WebGPU VFX
// sprites use their original transparent masks (luminance for flame).
const BURST = 100, WISP = 101, FLAME = 102, STREAK = 103;
type Preset = {
  core: number; color: string; beam: number; sparks: number; smoke: number;
  length: number; size: number; trail: number;
};

export const shotPresets: Record<Exclude<ShotResource, "none">, Preset> = {
  quarks: { core:81, color:"#ff993c", beam:91, sparks:7, smoke:3, length:1.0, size:.4, trail:.72 },
  burst:  { core:BURST, color:"#ffdb74", beam:91, sparks:9, smoke:1, length:.58, size:.68, trail:.28 },
  plasma: { core:55, color:"#36ceff", beam:STREAK, sparks:4, smoke:0, length:1.35, size:.38, trail:1.6 },
  solar:  { core:FLAME, color:"#ff6123", beam:91, sparks:6, smoke:4, length:1.28, size:.64, trail:.85 },
  arcane: { core:WISP, color:"#bc76ff", beam:WISP, sparks:3, smoke:0, length:.75, size:.72, trail:.44 },
  comet:  { core:1, color:"#adffdf", beam:STREAK, sparks:5, smoke:0, length:1.6, size:.4, trail:2.1 },
  pulse:  { core:6, color:"#ff3870", beam:1, sparks:0, smoke:0, length:.34, size:.44, trail:.18 },
};

// Impact selectors also accept the original Quarks JSON effects, identified
// by their display name on the existing network protocol.
export const impactResources = new Map<string, ShotResource>(
  (Object.keys(shotPresets) as ShotResource[]).map(id => [shotResources[id].replace(" · ", " - "), id])
);

const files = ["quarks-atlas", "burst-flash", "magic-wisp", "flame", "ember-streak-sharp"];
const textures = files.map(() => ({ value: null as THREE.Texture | null }));
const requested = new Map<number, Promise<void>>();

export const vfxUniforms = {
  atlas: textures[0], burstMap: textures[1], wispMap: textures[2], flameMap: textures[3], streakMap: textures[4],
};

function load(index: number) {
  if (requested.has(index) || typeof document === "undefined") return;
  const pending = new THREE.TextureLoader().loadAsync('/assets/VFX/' + files[index] + '.png')
    .then(texture => { textures[index].value = texture; })
    .catch(() => { console.warn("No se pudo cargar el recurso VFX", files[index]); });
  requested.set(index, pending);
}

export function preloadShotResource(id: ShotResource) {
  if (id === "none") return;
  load(0);
  const preset = shotPresets[id];
  if (preset.core >= BURST) load(preset.core - 99);
  if (preset.beam >= BURST) load(preset.beam - 99);
}

// Only the editor waits for a first use. Live shots never wait on an asset.
export function previewReady(...ids: ShotResource[]) {
  ids.forEach(preloadShotResource);
  return Promise.all(requested.values());
}

// A soft light is available immediately, including while loading a new preset.
export function readySprite(tile: number) {
  return textures[tile < BURST ? 0 : tile - 99].value ? tile : -1;
}

export const spriteVertex = `
  if (kind == 0. || kind == 5.) {
    // iEnd is a displacement for sprites. Negative travel aligns a jet
    // with the projected path, positive travel animates independent debris.
    vec3 delta = mat3(modelViewMatrix) * iEnd.xyz;
    vec2 axis = delta.xy * (-a.z) + a.xy * delta.z;
    float angle = iMotion.z;
    if (iStyle.w < 0.) angle += atan(axis.y, axis.x + .000001);
    vec2 uv = vec2(t * 2. - 1., position.y);
    vec2 scale = vec2(iMotion.w, 1.);
    float travel = max(0., iStyle.w);
    vec3 center = a + delta * travel * (1.-(1.-life)*(1.-life));
    float px = max(0.,-center.z) / (viewportHeight * projectionMatrix[1][1]);
    float radius = clamp(iStyle.y * .5, px * (kind == 5. ? 5. : 1.), px * viewportHeight * (kind == 5. ? .14 : .48));
    if (travel > 0.) radius *= .7 + life;
    else radius *= 1. - life * life;
    if (iStyle.w < 0.) {
      float side = clamp(length(axis) / max(.001,-a.z), 0., 1.);
      scale.x *= side;
      uv.x += kind == 5. ? -.83 : .83;
    }
    center.xy += mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * (uv * scale * radius);
    gl_Position = projectionMatrix * vec4(center,1.);
    tint = vec4(iTint.rgb, iTint.a * (1.-life));
    path = vec4(position.y, iMotion.x < 0. ? -1. : iMotion.x + floor(life * iMotion.y), life, t);
    effect = vec2(kind, iStyle.w);
    smokeFade = vec2(0.);
    return;
  }
`;

export const spriteFragment = `
uniform sampler2D atlas, burstMap, wispMap, flameMap, streakMap;
vec4 sampleSprite(float tile, vec2 uv) {
  tile = floor(tile + .5);
  if (tile < 0.) return vec4(vec3(1.), 1. - smoothstep(0., .5, length(uv-.5)));
  if (tile < 100.) {
    vec2 offset = vec2(mod(tile,10.), 9.-floor(tile/10.));
    return texture2D(atlas,(offset + mix(vec2(.025),vec2(.975),uv)) * .1);
  }
  if (tile == 100.) return texture2D(burstMap,uv);
  if (tile == 101.) return texture2D(wispMap,uv);
  if (tile == 102.) {
    vec3 flame = texture2D(flameMap,uv).rgb;
    return vec4(flame, max(flame.r,max(flame.g,flame.b)));
  }
  return texture2D(streakMap,uv);
}
`;
