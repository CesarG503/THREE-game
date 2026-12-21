import * as THREE from "three";
import { BlendFunction, Effect, Pass } from "postprocessing";

// Draw just the active local rig once, reusing the composer's scene depth.
// Depth equality excludes foreground occluders, discarded skin texels and
// first-person body parts that don't write depth.
export class CharacterMaskPass extends Pass {
  private readonly mask = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false, format: THREE.RedFormat,
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter
  });
  private readonly depth = new THREE.Uniform<THREE.Texture | null>(null);
  private readonly clearColor = new THREE.Color();
  private readonly material = new THREE.ShaderMaterial({
    uniforms: { sceneDepth: this.depth },
    vertexShader: THREE.ShaderLib.basic.vertexShader,
    fragmentShader: `
      uniform highp sampler2D sceneDepth;
      void main() {
        float z = texelFetch(sceneDepth, ivec2(gl_FragCoord.xy), 0).r;
        if (abs(z - gl_FragCoord.z) > 0.00000012) discard;
        gl_FragColor = vec4(1.0);
      }`,
    side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.NoBlending
  });

  constructor(camera: THREE.Camera, private getCharacter: () => THREE.Object3D | null) {
    super("CharacterMask", new THREE.Scene(), camera);
    this.needsSwap = false;
    this.needsDepthTexture = true;
    this.scene.overrideMaterial = this.material;
    this.scene.matrixWorldAutoUpdate = false;
  }

  setDepthTexture(texture: THREE.Texture | null) { this.depth.value = texture; }
  setSize(width: number, height: number) { this.mask.setSize(width, height); }

  render(renderer: THREE.WebGLRenderer) {
    renderer.setRenderTarget(this.mask);
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    renderer.setClearColor(0, 0);
    renderer.clear(true, false, false);
    renderer.setClearColor(this.clearColor, alpha);

    const rig = this.getCharacter();
    if (!rig?.parent || !rig.visible) return;
    // Reuse world matrices computed by RenderPass without reparenting the rig.
    this.scene.children.push(rig);
    try {
      renderer.render(this.scene, this.camera);
    } finally {
      this.scene.children.pop();
    }
  }

  // Merged into the layer's existing full-screen pass. Use unwarped UVs
  // even for Glitch, which changes the lookup coordinates of the scene.
  preserveCharacter() {
    return new Effect("PreserveCharacter", `
      uniform sampler2D characterMask;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        outputColor = texture2D(characterMask,vUv).r > 0.5
          ? texture2D(inputBuffer,vUv) : inputColor;
      }`, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map([["characterMask", new THREE.Uniform(this.mask.texture)]])
    });
  }

  dispose() {
    this.material.dispose();
    this.mask.dispose();
  }
}
