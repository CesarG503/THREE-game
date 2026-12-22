import * as THREE from "three";
import { shotStyle, type ShotStyle, type ShotResource } from "../../../server/shared/shotStyle";
import { preloadShotResource, readySprite, shotPresets, spriteFragment, spriteVertex, vfxUniforms } from "./ShotVfx";
import { aimShot, predictShot } from "./Ballistics";
import { worldMuzzle, type MuzzleOffset } from "./Muzzle";

export type FlashAnchor = { model: THREE.Object3D; offset: MuzzleOffset; mount: THREE.Object3D };

const STRIDE = 20;
const FLASH = 0, LINE = 1, SMOKE = 2, GUIDE = 3, CONTACT = 4, HEAD = 5, TAIL = 6;
const tint = new THREE.Color();

// One quad per segment, expanded in view space. Width is in world units except
// for a small pixel floor to keep the guide readable at long distances.
const vertexShader = `
attribute vec4 iStart, iEnd, iTint, iStyle, iMotion;
uniform float clockTime, viewportHeight;
varying vec4 tint;
varying vec4 path;
varying vec2 effect;
varying vec2 smokeFade;
void main() {
  float kind = iStyle.x;
  float t = position.x;
  float age = kind >= 3.0 && kind != 6.0 ? 0.0 : max(0.0, clockTime - mix(iStart.w, iEnd.w, t));
  float life = clamp(age / iStyle.z, 0.0, 1.0);
  vec3 a = (modelViewMatrix * vec4(iStart.xyz, 1.0)).xyz;
  ${spriteVertex}
  vec3 b = (modelViewMatrix * vec4(iEnd.xyz, 1.0)).xyz;
  if (kind == 2.0) {
    // Move both edges before computing the facing vector so the strip
    // follows the rising plume, even when viewed down the barrel.
    vec3 rise = mat3(viewMatrix) * vec3(0., iMotion.w, 0.);
    a += rise * max(0., clockTime - iStart.w);
    b += rise * max(0., clockTime - iEnd.w);
  }
  vec3 p = mix(a, b, t);
  vec2 tangent = b.xy * (-a.z) - a.xy * (-b.z);
  vec2 side = dot(tangent,tangent) > 1e-10 ? normalize(vec2(-tangent.y, tangent.x)) : vec2(1.,0.);
  float pixel = max(0., -p.z) / (viewportHeight * projectionMatrix[1][1]);
  float width = max(iStyle.y * 0.5, pixel * (kind >= 3.0 ? 2.4 : 1.3));
  smokeFade = vec2(-p.z, iMotion.y - mix(iMotion.x, iMotion.y, t));
  if (kind == 2.0) {
    float opening = smoothstep(0., 1.2, mix(iMotion.x, iMotion.y, t));
    width *= (0.32 + 0.68 * opening) * (1.0 + life * 2.3);
    width = min(width, pixel * viewportHeight * 0.14);
  }
  if (kind == 6.0) p.xy += side * position.y * min(max(width,pixel*4.),pixel*viewportHeight*0.065);
  else if (kind == 4.0) p.xy += vec2(t*2.-1.,position.y) * max(width*2., pixel*13.);
  else p.xy += side * position.y * width;
  gl_Position = projectionMatrix * vec4(p,1.);
  tint = vec4(iTint.rgb, iTint.a * (1.-life));
  path = vec4(position.y, mix(iMotion.x, iMotion.y, t), life, t);
  // Interpolate unclamped age so a single long step still has a short tail.
  if (kind == 6.0) path.z = age / iStyle.z;
  effect = vec2(kind, iStyle.w);
  if (kind == 1.0 || kind == 3.0) path.y -= clockTime * iMotion.z;
}`;

const fragmentShader = `
${spriteFragment}
varying vec4 tint;
varying vec4 path;
varying vec2 effect;
varying vec2 smokeFade;
void main() {
  float edge = abs(path.x);
  float alpha = tint.a * (1. - smoothstep(0.7, 1., edge));
  vec3 rgb = tint.rgb;
  if (effect.x == 0. || effect.x == 5.) {
    vec2 uv = vec2(path.w, path.x*.5+.5);
    vec4 sprite = sampleSprite(path.y, uv);
    float hot = effect.y > 0. ? 0. : 1.-smoothstep(.04,.27,length(uv-.5));
    rgb = sprite.rgb * mix(tint.rgb, vec3(1.), hot) * (effect.y > 0. ? 1. : 2.2);
    alpha = min(1., tint.a * sprite.a);
  } else if (effect.x == 6.) {
    float taper = 1. - smoothstep(0.,1.,path.z);
    alpha *= .68 * taper * (1. - smoothstep(.2*taper,.3+.65*taper,edge));
  } else if (effect.x == 4.) {
    float r = length(vec2(path.w * 2. - 1., path.x));
    alpha = tint.a * (1. - smoothstep(0.08, 0.22, abs(r-0.77)) + 1.-smoothstep(0.12,0.24,r));
  } else if (effect.x == 2.) {
    // Fade by distance along the entire trajectory, not the local quad UV.
    // Fade near the camera as well when an old trail crosses the near plane.
    float start = smoothstep(0., 1.25, path.y);
    float end = effect.y > 0. ? smoothstep(0., effect.y, smokeFade.y) : 1.;
    float depth = smoothstep(0.12, 0.85, smokeFade.x);
    float curl = sin(path.y * 2.6 - 3.0 * path.z + 1.4 * path.x);
    float wisps = 0.81 + 0.12 * curl + 0.07 * sin(5.4*path.y - 3.2*path.x + 4.*path.z);
    float radial = abs(path.x + 0.12 * curl * path.z);
    float density = 1. - smoothstep(0., 1., radial);
    alpha *= start * end * depth * density * wisps * (1. - path.z * path.z);
  } else {
    // View-normal term for a cylindrical cross-section on the camera-facing strip.
    float fresnel = pow(1.-sqrt(max(0.,1.-edge*edge)), 1.65) * effect.y;
    float wave = smoothstep(-0.35,0.95,cos(path.y * 3.14159));
    alpha *= 0.62 + 0.38 * wave;
    rgb = rgb * (0.85 + 0.35 * wave) + fresnel * (0.32 + rgb);
  }
  gl_FragColor = vec4(rgb,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class StripBatch {
  private data: THREE.InstancedInterleavedBuffer;
  private mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private count = 0;
  private firstDirty = Infinity;
  private cursor = 0;
  private viewport = new THREE.Vector2();
  private anchors = new Map<number, FlashAnchor>();
  private muzzle = new THREE.Vector3();

  constructor(scene: THREE.Scene, private capacity: number, name: string) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([0,-1,0, 1,-1,0, 1,1,0, 0,1,0], 3));
    geometry.setIndex([0,1,2,0,2,3]);
    geometry.instanceCount = 0;
    this.data = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * STRIDE), STRIDE, 1);
    this.data.setUsage(THREE.DynamicDrawUsage);
    ["iStart","iEnd","iTint","iStyle","iMotion"].forEach((id, i) =>
      geometry.setAttribute(id, new THREE.InterleavedBufferAttribute(this.data, 4, i * 4)));
    const material = new THREE.ShaderMaterial({
      uniforms: { ...vfxUniforms, clockTime: { value: 0 }, viewportHeight: { value: 1080 } },
      vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    material.forceSinglePass = true;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = name;
    this.mesh.visible = this.mesh.frustumCulled = false;
    this.mesh.userData.ignoreRaycast = true;
    this.mesh.raycast = () => {};
    this.mesh.renderOrder = 5;
    this.mesh.onBeforeRender = renderer => {
      material.uniforms.viewportHeight.value = Math.max(1, renderer.getDrawingBufferSize(this.viewport).y);
    };
    scene.add(this.mesh);
  }

  add(kind: number, a: THREE.Vector3, b: THREE.Vector3, at: number, time: number, dt: number,
      color: string, opacity: number, width: number, life: number, style: ShotStyle, terminal = false) {
    if (opacity <= 0) return;
    let i = this.reserve();
    const arr = this.data.array;
    tint.set(color);
    arr[i++] = a.x; arr[i++] = a.y; arr[i++] = a.z; arr[i++] = time - dt;
    arr[i++] = b.x; arr[i++] = b.y; arr[i++] = b.z; arr[i++] = time;
    arr[i++] = tint.r; arr[i++] = tint.g; arr[i++] = tint.b; arr[i++] = opacity;
    arr[i++] = kind; arr[i++] = width; arr[i++] = life;
    arr[i++] = kind === SMOKE ? (terminal ? Math.min(0.65, a.distanceTo(b)) : 0) : style.fresnel;
    arr[i++] = at; arr[i++] = at + a.distanceTo(b); arr[i++] = style.phaseSpeed; arr[i] = style.smokeRise;
  }

  private reserve(anchor?: FlashAnchor) {
    const slot = this.count < this.capacity ? this.count++ : this.cursor++ % this.capacity;
    if (anchor) this.anchors.set(slot, anchor);
    else if (this.anchors.size) this.anchors.delete(slot);
    this.firstDirty = Math.min(this.firstDirty, slot);
    return slot * STRIDE;
  }

  sprite(kind: number, pos: THREE.Vector3, delta: THREE.Vector3, time: number, tile: number, frames: number,
      color: string, opacity: number, size: number, life: number, travel: number, angle: number, stretch: number,
      anchor?: FlashAnchor) {
    let i = this.reserve(anchor);
    const arr = this.data.array;
    tint.set(color);
    arr[i++] = pos.x; arr[i++] = pos.y; arr[i++] = pos.z; arr[i++] = time;
    arr[i++] = delta.x; arr[i++] = delta.y; arr[i++] = delta.z; arr[i++] = time;
    arr[i++] = tint.r; arr[i++] = tint.g; arr[i++] = tint.b; arr[i++] = opacity;
    arr[i++] = kind; arr[i++] = size; arr[i++] = life; arr[i++] = travel;
    arr[i++] = readySprite(tile); arr[i++] = frames; arr[i++] = angle; arr[i] = stretch;
  }

  clear() { this.count = 0; this.anchors.clear(); }

  flush(time: number, expire: boolean) {
    const arr = this.data.array;
    if (expire) {
      for (let slot = this.count - 1; slot >= 0; slot--) {
        const i = slot * STRIDE;
        // A head exists for just its current simulation frame, even at low FPS.
        if (arr[i+12] === HEAD ? arr[i+7] === Math.fround(time) : arr[i+7] + arr[i+14] > time) continue;
        const last = --this.count;
        const tail = last * STRIDE;
        if (this.anchors.size) {
          const moved = this.anchors.get(last);
          if (moved) this.anchors.set(slot, moved);
          else this.anchors.delete(slot);
          this.anchors.delete(last);
        }
        if (i !== tail) arr.copyWithin(i, tail, tail + STRIDE);
        this.firstDirty = Math.min(this.firstDirty, slot);
      }
      // Only the short local flash follows recoil and movement. The path and
      // smoke stay at the world positions recorded by the simulation.
      for (const [slot, anchor] of this.anchors) {
        if (!anchor.mount.parent) {
          this.anchors.delete(slot);
          continue;
        }
        const pos = worldMuzzle(anchor.model, anchor.offset, this.muzzle);
        const i = slot * STRIDE;
        pos.toArray(arr, i);
        this.firstDirty = Math.min(this.firstDirty, slot);
      }
    }
    if (this.firstDirty < this.count) {
      // Several simulation steps may finish before the next GPU upload.
      const start = Math.min(this.firstDirty * STRIDE, this.data.updateRanges[0]?.start ?? Infinity);
      this.data.clearUpdateRanges();
      this.data.addUpdateRange(start, this.count * STRIDE - start);
      this.data.needsUpdate = true;
    }
    this.firstDirty = Infinity;
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.material.uniforms.clockTime.value = time;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const scenes = new WeakMap<THREE.Scene, BallisticRibbon>();
export class BallisticRibbon {
  private trails?: StripBatch;
  private preview?: StripBatch;
  private axis = new THREE.Vector3();
  private drift = new THREE.Vector3();
  private clock = 0;
  private frameSeconds = 0;
  private lastPreview = -1;
  private previewRotation = new THREE.Quaternion();
  private constructor(private scene: THREE.Scene) {}

  static forScene(scene: THREE.Scene) {
    let value = scenes.get(scene);
    if (!value) scenes.set(scene, value = new BallisticRibbon(scene));
    return value;
  }

  static dispose(scene: THREE.Scene) {
    const value = scenes.get(scene);
    value?.trails?.dispose();
    value?.preview?.dispose();
    scenes.delete(scene);
  }

  trace(a: THREE.Vector3, b: THREE.Vector3, at: number, dt: number, style: ShotStyle, bullet: boolean, line: boolean, smoke: boolean, terminal = false, anchor?: FlashAnchor) {
    // Adjacent samples must share a timestamp even when a late remote
    // projectile advances further than a local projectile this frame.
    dt = this.frameSeconds || dt;
    const flash = at === 0 && bullet && style.flashVfx !== "none";
    const visible = bullet && style.flightVfx !== "none" && !terminal;
    if (!line && !smoke && !flash && !visible) return;
    const batch = this.trails ??= new StripBatch(this.scene, 4096, "Projectile trails");
    if (smoke) batch.add(SMOKE, a,b,at,this.clock,dt,style.smokeColor,style.smokeOpacity,style.smokeWidth,style.smokeLife,style,terminal);
    if (line) batch.add(LINE, a,b,at,this.clock,dt,style.lineColor,style.lineOpacity,style.lineWidth,style.lineLife,style);
    if (!flash && !visible) return;
    this.axis.subVectors(b,a).normalize();
    if (flash) this.effect(batch, style.flashVfx, a, style.flashScale, false, anchor);
    if (visible && style.flightVfx !== "none") {
      const preset = shotPresets[style.flightVfx];
      const length = a.distanceTo(b);
      if (length > 0 && dt > 0) {
        const life = Math.min(0.18, dt * preset.trail * style.flightScale / length);
        batch.add(TAIL, a,b,at,this.clock,dt,preset.color,.72,.055*style.flightScale,life,style);
      }
      this.effect(batch, style.flightVfx, b, style.flightScale * .4, true);
    }
  }

  impact(id: ShotResource, point: THREE.Vector3, incoming: THREE.Vector3, scale = 1) {
    const batch = this.trails ??= new StripBatch(this.scene, 4096, "Projectile trails");
    this.axis.copy(incoming).normalize().negate();
    if (!this.axis.lengthSq()) this.axis.set(0, 1, 0);
    this.effect(batch, id, point, 1.45 * scale, false);
  }

  private effect(batch: StripBatch, id: ShotResource, pos: THREE.Vector3, scale: number, moving: boolean, anchor?: FlashAnchor) {
    if (id === "none") return;
    preloadShotResource(id);
    const v = shotPresets[id];
    const kind = moving ? HEAD : FLASH;
    const t = this.clock;
    const axis = this.axis;
    if (!moving) {
      // Debris is released in world space. Only the light and jet follow the gun.
      for (let i = 0; i < v.smoke; i++) {
        const d = this.drift.randomDirection().multiplyScalar(.1).addScaledVector(axis, .07 + .11*i);
        d.y += .16;
        batch.sprite(FLASH,pos,d,t,28,9,"#92949b",.32,.25*scale,.57,scale,Math.random()*6.28,1);
      }
      for (let i = 0; i < v.sparks; i++) {
        const d = this.drift.randomDirection().multiplyScalar(.24).addScaledVector(axis, .2 + Math.random()*.64);
        batch.sprite(FLASH,pos,d,t,0,1,i%3 ? v.color : "#fff3be",1,.016*scale,.18+Math.random()*.25,scale,Math.random()*6.28,1.55);
      }
    }
    const size = v.size * scale;
    batch.sprite(kind,pos,axis,t,1,1,v.color,.7,size*2,.15,0,0,1,anchor);
    batch.sprite(kind,pos,axis,t,v.beam,v.beam===91 ? 9 : 1,v.color,1.5,size,.12,-1,0,v.length,anchor);
    batch.sprite(kind,pos,axis,t,v.core,v.core===81 ? 10 : v.core===55 ? 8 : 1,v.color,1.5,size,.14,0,
      moving ? t * 9 : Math.random()*6.28,1,anchor);
    batch.sprite(kind,pos,axis,t,1,1,"#fff7dd",2,size*.78,.09,0,0,1,anchor);
  }

  beginFrame(dt: number) {
    this.frameSeconds = dt;
    this.clock += dt;
  }

  finishFrame(game?: any) {
    this.trails?.flush(this.clock, true);
    const weapon = game?.inputManager?.keys.aim && game.inventoryManager?.getCurrentItem();
    if (weapon?.aimGuide && game.character && !game.character.isDead && !game.deathManager?.isSpectator && !weapon.isReloading) {
      const rotation = game.sceneManager.camera.quaternion;
      if (this.clock - this.lastPreview >= 1 / 30 || !this.previewRotation.equals(rotation)) {
        this.previewRotation.copy(rotation);
        this.lastPreview = this.clock;
        const batch = this.preview ??= new StripBatch(this.scene, 65, "Projectile preview");
        batch.clear();
        const origin = game.character.getPosition().clone();
        origin.y += 1.5;
        const shot = aimShot({ camera: game.sceneManager.camera, world: game.world, scene: this.scene,
          character: game.character, origin, direction: new THREE.Vector3() }, weapon);
        const s = shotStyle(weapon.shotStyle);
        let distance = 0;
        predictShot(shot, (a,b,hit) => {
          batch.add(GUIDE, a,b,distance,this.clock,0,s.lineColor,s.lineOpacity*0.8,s.lineWidth,1,s);
          distance += a.distanceTo(b);
          if (hit) batch.add(CONTACT, b,b,distance,this.clock,0,s.lineColor,s.lineOpacity,s.lineWidth,1,s);
        });
      }
    } else {
      this.preview?.clear();
      this.lastPreview = -1;
    }
    this.preview?.flush(this.clock, false);
  }
}
