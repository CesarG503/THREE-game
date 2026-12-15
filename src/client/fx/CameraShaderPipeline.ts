import {createChromatic} from "./ChromaticEffect";
import {createToon} from "./ToonEffect";
import * as THREE from "three";
import {
  BloomEffect, Effect, EffectAttribute, EffectComposer, EffectPass, GlitchEffect,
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

export class CameraShaderPipeline {
  private composer?: EffectComposer;
  private order = "";
  private chromatic?: ReturnType<typeof createChromatic>;
  private toon?: ReturnType<typeof createToon>;
  private adjust = new Map<CameraEffectId, (strength: number) => void>();

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {}

  configure(layers: CameraLayer[]) {
    const active = layers.filter(row => row.enabled && row.strength > 0);
    const order = active.map(row => row.effect).join(",");
    if (this.order !== order) {
      this.dispose();
      this.order = order;
      if (active.length) {
        const composer = new EffectComposer(this.renderer, {
          frameBufferType: this.renderer.extensions.has("EXT_color_buffer_float") ? THREE.HalfFloatType : THREE.UnsignedByteType
        });
        this.composer = composer;
        composer.addPass(new RenderPass(this.scene, this.camera));
        for (const { effect } of active) this.addEffect(composer, effect);
      }
    }
    for (const row of active) {if(row.effect==="chromatic")this.chromatic?.set(row.chromatic,row.strength);this.adjust.get(row.effect)?.(row.strength);if(row.effect==="toon")this.toon?.set(row.toon,row.strength);}
  }

  private addEffect(composer: EffectComposer, id: CameraEffectId) {
    let effect: Effect;
    switch (id) {
      case "chromatic": {this.chromatic=createChromatic();effect=this.chromatic.effect;break;}
      case "toon": {const normals=new NormalPass(this.scene,this.camera);composer.addPass(normals);this.toon=createToon(normals.texture);effect=this.toon.effect;break;}
      case "bloom": {
        const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.8, luminanceSmoothing: 0.15 });
        this.adjust.set(id, v => { bloom.intensity = 3 * v; });
        effect = bloom;
        break;
      }
      case "ssao": {
        const normals = new NormalPass(this.scene, this.camera);
        composer.addPass(normals);
        const ao = new SSAOEffect(this.camera, normals.texture, { radius: 0.09, samples: 12 });
        this.adjust.set(id, v => { ao.intensity = 3 * v; });
        effect = ao;
        break;
      }
      case "glitch": {
        const glitch = new GlitchEffect();
        this.adjust.set(id, v => { glitch.minStrength = 0.15 * v; glitch.maxStrength = v; });
        effect = glitch;
        break;
      }
      case "blur": {
        const radius = new THREE.Uniform(0);
        effect = new Effect("CameraBlur", blurShader, { attributes: EffectAttribute.CONVOLUTION, uniforms: new Map([["radius", radius]]) });
        this.adjust.set(id, v => { radius.value = 5 * v; });
        break;
      }
      case "vignette": {
        const vignette = new VignetteEffect({ offset: 0.35 });
        this.adjust.set(id, v => { vignette.darkness = v; });
        effect = vignette;
        break;
      }
    }
    composer.addPass(new EffectPass(this.camera, effect));
  }

  render() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number) { this.composer?.setSize(width, height); }

  dispose() {
    this.composer?.dispose();
    this.composer = undefined;
    this.order = "";
    this.adjust.clear();this.toon=undefined;this.chromatic=undefined;
  }
}
