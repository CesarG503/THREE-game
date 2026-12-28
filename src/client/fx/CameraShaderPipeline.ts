import { createArtEffect } from "./ArtEffect";
import { CharacterMaskPass } from "./CharacterMaskPass";
import { isArtEffect } from "./ArtSettings";
import {createChromatic} from "./ChromaticEffect";
import {createToon} from "./ToonEffect";
import * as THREE from "three";
import {
  BloomEffect, Effect, type EffectMaterial, EffectAttribute, EffectComposer, EffectPass, GlitchEffect,
  NormalPass, RenderPass, SSAOEffect, VignetteEffect
} from "postprocessing";
import type { CameraEffectId, CameraLayer } from "./CameraShaderSettings";

const blurShader = `
  uniform float radius;
  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec2 d = texelSize * radius;
    vec4 sum = inputColor * 4.0;
    sum += texture2D(inputBuffer, uv + d) + texture2D(inputBuffer, uv - d);
    sum += texture2D(inputBuffer, uv + vec2(d.x, -d.y)) + texture2D(inputBuffer, uv + vec2(-d.x, d.y));
    outputColor = sum * 0.125;
  }
`;

// Render onto the same depth buffer as the world, before any screen-space layers.
class WorldRenderPass extends RenderPass {
  constructor(scene: THREE.Scene, camera: THREE.Camera, private draw: () => void) {
    super(scene, camera);
  }
  render(...args: Parameters<RenderPass["render"]>) {
    super.render(...args);
    this.draw();
  }
}

// GlitchEffect normally accumulates a local delay and draws fresh random values
// per frame. Sample a shared noise texture and phase instead when a room owns time.
class DayGlitchEffect extends GlitchEffect {
  constructor(private now: () => number | undefined) {
    super();
    const pixels = (this.perturbationMap as THREE.DataTexture).image.data;
    let x = 3571;
    for (let i = 0; i < pixels.length; i++) {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      pixels[i] = x >>> 24;
    }
    this.perturbationMap.needsUpdate = true;
  }

  update(...args: Parameters<GlitchEffect["update"]>) {
    const time = this.now();
    if (time === undefined) return super.update(...args);
    const frame = Math.floor(time * 30);
    const noise = (n: number) => {
      const v = Math.sin((frame + n) * 12.9898) * 43758.5453;
      return v - Math.floor(v);
    };
    const r = noise(1);
    const strength = r > this.ratio ? this.maxStrength : this.minStrength;
    this.uniforms.get("active").value = time % 3.2 >= 2.4;
    this.uniforms.get("random").value = r;
    this.uniforms.get("seeds").value.set((noise(2) * 2 - 1) * strength, (noise(3) * 2 - 1) * strength);
    this.uniforms.get("distortion").value.set(noise(4), noise(5));
  }
}

export class CameraShaderPipeline {
  roomTime?: number;
  drawGameplay?: () => void;
  getCharacter: () => THREE.Object3D | null = () => null;
  private composer?: EffectComposer;
  private order = "";
  private allowed = true;
  private layers: CameraLayer[] = [];
  private controls = new Map<CameraEffectId, (row: CameraLayer) => void>();

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {}

  /** Whether this player wants the map's effects at all. */
  allow(allowed: boolean) {
    if (this.allowed === allowed) return;
    this.allowed = allowed;
    this.configure(this.layers);
  }

  configure(layers: CameraLayer[]) {
    this.layers = layers;
    const active = this.allowed ? layers.filter(row => row.enabled && row.strength > 0) : [];
    const order = active.map(row => row.effect + (row.applyToCharacter === false ? ":masked" : "")
      + (row.vanGogh?.worldAnchor === 1 ? ":world" : "")).join(",");
    if (this.order !== order) {
      this.dispose();
      this.order = order;
      if (active.length) {
        const composer = new EffectComposer(this.renderer, {
          frameBufferType: this.renderer.extensions.has("EXT_color_buffer_float") ? THREE.HalfFloatType : THREE.UnsignedByteType
        });
        this.composer = composer;
        composer.addPass(new WorldRenderPass(this.scene, this.camera, () => this.drawGameplay?.()));
        const mask = active.some(row => row.applyToCharacter === false)
          ? new CharacterMaskPass(this.camera, () => this.getCharacter()) : undefined;
        if (mask) composer.addPass(mask);
        for (const row of active) this.addEffect(composer, row, row.applyToCharacter === false ? mask : undefined);
      }
    }
    for (const row of active) this.controls.get(row.effect)?.(row);
  }

  private addEffect(composer: EffectComposer, layer: CameraLayer, mask?: CharacterMaskPass) {
    const id = layer.effect;
    let effect: Effect;
    switch (id) {
      case "chromatic": {
        const chromatic = createChromatic();
        this.controls.set(id, row => chromatic.set(row.chromatic, row.strength));
        effect = chromatic.effect;
        break;
      }
      case "toon": {
        const normals = new NormalPass(this.scene, this.camera);
        composer.addPass(normals);
        const toon = createToon(normals.texture);
        this.controls.set(id, row => toon.set(row.toon, row.strength));
        effect = toon.effect;
        break;
      }
      case "bloom": {
        const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.8, luminanceSmoothing: 0.15 });
        this.controls.set(id, ({ strength: v }) => { bloom.intensity = 3 * v; });
        effect = bloom;
        break;
      }
      case "ssao": {
        const normals = new NormalPass(this.scene, this.camera);
        composer.addPass(normals);
        const ao = new SSAOEffect(this.camera, normals.texture, { radius: 0.09, samples: 12 });
        this.controls.set(id, ({ strength: v }) => { ao.intensity = 3 * v; });
        effect = ao;
        break;
      }
      case "glitch": {
        const glitch = new DayGlitchEffect(() => this.roomTime);
        this.controls.set(id, ({ strength: v }) => { glitch.minStrength = 0.15 * v; glitch.maxStrength = v; });
        effect = glitch;
        break;
      }
      case "blur": {
        const radius = new THREE.Uniform(0);
        effect = new Effect("CameraBlur", blurShader, { attributes: EffectAttribute.CONVOLUTION, uniforms: new Map([["radius", radius]]) });
        this.controls.set(id, ({ strength: v }) => { radius.value = 5 * v; });
        break;
      }
      case "vignette": {
        const vignette = new VignetteEffect({ offset: 0.35 });
        this.controls.set(id, ({ strength: v }) => { vignette.darkness = v; });
        effect = vignette;
        break;
      }
      default: {
        if (!isArtEffect(id)) return;
        const art = createArtEffect(id, layer.vanGogh?.worldAnchor === 1 ? this.camera : undefined);
        this.controls.set(id, row => art.set(row[id], row.strength));
        effect = art.effect;
        break;
      }
    }
    composer.addPass(mask ? new EffectPass(this.camera, effect, mask.preserveCharacter()) : new EffectPass(this.camera, effect));
  }

  render() {
    if (this.composer) {
      if (this.roomTime !== undefined) {
        for (const pass of this.composer.passes) {
          if (pass instanceof EffectPass) (pass.fullscreenMaterial as EffectMaterial).time = this.roomTime;
        }
      }
      this.composer.render(this.roomTime === undefined ? undefined : 0);
    } else {
      this.renderer.render(this.scene, this.camera);
      this.drawGameplay?.();
    }
  }

  resize(width: number, height: number) { this.composer?.setSize(width, height); }

  dispose() {
    this.composer?.dispose();
    this.composer = undefined;
    this.order = "";
    this.controls.clear();
  }
}
