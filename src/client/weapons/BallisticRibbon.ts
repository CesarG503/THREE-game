import * as THREE from "three";
import { shotStyle, type ShotStyle } from "../../../server/shared/shotStyle";
import { aimShot, predictShot } from "./Ballistics";

const STRIDE = 20;
const FLASH = 0, LINE = 1, SMOKE = 2, GUIDE = 3, CONTACT = 4;
const tint = new THREE.Color();

// One quad per segment, expanded in view space. Width is in world units except
// for a small pixel floor to keep the guide readable at long distances.
const vertexShader = `
attribute vec4 iStart, iEnd, iTint, iStyle, iMotion;
uniform float clockTime, viewportHeight;
varying vec4 tint;
varying vec4 path;
varying vec2 effect;
void main() {
  float kind = iStyle.x;
  float t = position.x;
  float age = kind >= 3.0 ? 0.0 : max(0.0, clockTime - mix(iStart.w, iEnd.w, t));
  float life = clamp(age / iStyle.z, 0.0, 1.0);
  vec3 a = (modelViewMatrix * vec4(iStart.xyz, 1.0)).xyz;
  vec3 b = (modelViewMatrix * vec4(iEnd.xyz, 1.0)).xyz;
  vec3 p = mix(a, b, t);
  vec2 tangent = b.xy * (-a.z) - a.xy * (-b.z);
  vec2 side = dot(tangent,tangent) > 1e-10 ? normalize(vec2(-tangent.y, tangent.x)) : vec2(1.,0.);
  float pixel = max(0., -p.z) / (viewportHeight * projectionMatrix[1][1]);
  float width = max(iStyle.y * 0.5, pixel * (kind >= 3.0 ? 2.4 : 1.3));
  if (kind == 2.0) {
    p += mat3(viewMatrix) * vec3(0., age*iMotion.w, 0.);
    width *= 1.0 + life * 2.8;
  }
  if (kind == 4.0) p.xy += vec2(t*2.-1.,position.y) * max(width*2., pixel*13.);
  else p.xy += side * position.y * width;
  gl_Position = projectionMatrix * vec4(p,1.);
  tint = vec4(iTint.rgb, iTint.a * (1.-life));
  path = vec4(position.y, mix(iMotion.x, iMotion.y, t), life, t);
  effect = vec2(kind, iStyle.w);
  if (kind == 1.0 || kind == 3.0) path.y -= clockTime * iMotion.z;
}`;

const fragmentShader = `
varying vec4 tint;
varying vec4 path;
varying vec2 effect;
void main() {
  float edge = abs(path.x);
  float alpha = tint.a * (1. - smoothstep(0.7, 1., edge));
  vec3 rgb = tint.rgb;
  if (effect.x == 4.) {
    float r = length(vec2(path.w * 2. - 1., path.x));
    alpha = tint.a * (1. - smoothstep(0.08, 0.22, abs(r-0.77)) + 1.-smoothstep(0.12,0.24,r));
  } else if (effect.x == 2.) {
    float wisps = 0.73 + 0.16*sin(3.7*path.y + 5.*path.z) + 0.11*sin(8.3*path.y - path.x*4.);
    alpha *= (1. - edge*edge) * wisps;
  } else if (effect.x > 0.) {
    // View-normal term for a cylindrical cross-section on the camera-facing strip.
    float fresnel = pow(1.-sqrt(max(0.,1.-edge*edge)), 1.65) * effect.y;
    float wave = smoothstep(-0.35,0.95,cos(path.y * 3.14159));
    alpha *= 0.62 + 0.38 * wave;
    rgb = rgb * (0.85 + 0.35 * wave) + fresnel * (0.32 + rgb);
  } else {
    rgb += 0.45 * (1.-edge);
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
      uniforms: { clockTime: { value: 0 }, viewportHeight: { value: 1080 } },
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
      color: string, opacity: number, width: number, life: number, style: ShotStyle) {
    if (opacity <= 0) return;
    const slot = this.count < this.capacity ? this.count++ : this.cursor++ % this.capacity;
    this.firstDirty = Math.min(this.firstDirty, slot);
    const arr = this.data.array;
    let i = slot * STRIDE;
    tint.set(color);
    arr[i++] = a.x; arr[i++] = a.y; arr[i++] = a.z; arr[i++] = time - dt;
    arr[i++] = b.x; arr[i++] = b.y; arr[i++] = b.z; arr[i++] = time;
    arr[i++] = tint.r; arr[i++] = tint.g; arr[i++] = tint.b; arr[i++] = opacity;
    arr[i++] = kind; arr[i++] = width; arr[i++] = life; arr[i++] = style.fresnel;
    arr[i++] = at; arr[i++] = at + a.distanceTo(b); arr[i++] = style.phaseSpeed; arr[i] = style.smokeRise;
  }

  clear() { this.count = 0; }

  flush(time: number, expire: boolean) {
    const arr = this.data.array;
    if (expire) {
      for (let slot = this.count - 1; slot >= 0; slot--) {
        const i = slot * STRIDE;
        if (arr[i+7] + arr[i+14] > time) continue;
        const tail = --this.count * STRIDE;
        if (i !== tail) arr.copyWithin(i, tail, tail + STRIDE);
        this.firstDirty = Math.min(this.firstDirty, slot);
      }
    }
    if (this.firstDirty < this.count) {
      this.data.clearUpdateRanges();
      this.data.addUpdateRange(this.firstDirty * STRIDE, (this.count - this.firstDirty) * STRIDE);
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
  private clock = 0;
  private lastPreview = -1;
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

  trace(a: THREE.Vector3, b: THREE.Vector3, at: number, dt: number, style: ShotStyle, bullet: boolean, line: boolean, smoke: boolean) {
    if (!line && !smoke && !(bullet && style.flash)) return;
    const batch = this.trails ??= new StripBatch(this.scene, 4096, "Projectile trails");
    if (smoke) batch.add(SMOKE, a,b,at,this.clock,dt,style.smokeColor,style.smokeOpacity,style.smokeWidth,style.smokeLife,style);
    if (line) batch.add(LINE, a,b,at,this.clock,dt,style.lineColor,style.lineOpacity,style.lineWidth,style.lineLife,style);
    if (bullet && style.flash) batch.add(FLASH, a,b,at,this.clock,dt,"#ffba43",1,0.04,0.06,style);
  }

  beginFrame(dt: number) { this.clock += dt; }

  finishFrame(game?: any) {
    this.trails?.flush(this.clock, true);
    const weapon = game?.inputManager?.keys.aim && game.inventoryManager?.getCurrentItem();
    if (weapon?.aimGuide && game.character && !game.character.isDead && !game.deathManager?.isSpectator && !weapon.isReloading) {
      if (this.clock - this.lastPreview >= 1 / 30) {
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
