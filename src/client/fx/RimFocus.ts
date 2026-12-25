import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { RimSettings } from "./RimSettings";

// Copy colour only while focusing. The original depth stays bound for the rim,
// including groups configured to appear exclusively behind other surfaces.
export class RimFocus {
  private frame?: THREE.FramebufferTexture;
  private material = new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false, blending: THREE.NoBlending,
    uniforms: {
      world: new THREE.Uniform(null), direct: new THREE.Uniform(false),
      brightness: new THREE.Uniform(1), desaturate: new THREE.Uniform(0)
    },
    vertexShader: "void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `
      uniform highp sampler2D world;
      uniform bool direct;
      uniform float brightness, desaturate;
      void main() {
        vec4 c = texelFetch(world,ivec2(gl_FragCoord.xy),0);
        if (direct) c = sRGBTransferEOTF(c);
        float luma = dot(c.rgb,vec3(0.2126,0.7152,0.0722));
        gl_FragColor = vec4(mix(c.rgb,vec3(luma),desaturate)*brightness,c.a);
        #include <colorspace_fragment>
      }
    `
  });
  private quad = new FullScreenQuad(this.material);
  private size = new THREE.Vector2();

  draw(renderer: THREE.WebGLRenderer, config: RimSettings, amount: number) {
    const output = renderer.getRenderTarget();
    renderer.getDrawingBufferSize(this.size);
    const w = output?.width ?? this.size.x, h = output?.height ?? this.size.y;
    const type = output?.texture.type ?? THREE.UnsignedByteType;
    if (!this.frame || this.frame.image.width !== w || this.frame.image.height !== h || this.frame.type !== type) {
      this.frame?.dispose();
      this.frame = new THREE.FramebufferTexture(w,h);
      this.frame.type = type;
    }
    renderer.copyFramebufferToTexture(this.frame);
    const u = this.material.uniforms;
    u.world.value = this.frame;
    u.direct.value = !output && renderer.outputColorSpace === THREE.SRGBColorSpace;
    u.brightness.value = (1 - amount * config.dim / 100) ** 2;
    u.desaturate.value = amount * config.desaturate / 100;
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    try { this.quad.render(renderer); }
    finally { renderer.autoClear = clear; }
  }

  dispose() {
    this.frame?.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
