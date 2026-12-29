import * as T from 'three';
import { LightningArc } from './vendor/LightningArc.js';
import sparks from './vendor/sparks.frag.glsl?raw';

// Fixed endpoints, bounded subdivision and an absolute clock for remote casters.
export class SpellLightning {
  readonly nodes: T.Vector3[];
  readonly arc: LightningArc;
  private tick = -1;
  constructor(
    parent: T.Object3D,
    count: number,
    options: { seed?: number; core?: number; edge?: number; tip?: number; radius?: number } = {},
  ) {
    this.nodes = Array.from({ length: count * 2 }, (_, i) => new T.Vector3(i % 2, 0, 0));
    this.arc = new LightningArc(parent, {
      nodes: this.nodes,
      pairs: true,
      chainCount: count,
      chainMaxLen: 1,
      chainHops: 1,
      seed: options.seed ?? 871,
      detail: 5,
      recursion: 2,
      branches: 3,
      straightness: 0.81,
      colorCore: options.core ?? 0xffffff,
      colorEdgeA: options.edge ?? 0x72f6ff,
      colorEdgeB: options.tip ?? 0x6561ff,
      radius: options.radius ?? 0.032,
      glow: 4,
    });
    this.arc.group.name = 'Arcos · descarga';
    this.arc.group.renderOrder = 5;
  }
  update(seconds: number, intensity: number) {
    this.arc.setVisible(intensity > 0.001);
    if (intensity <= 0.001) return;
    const t = Math.floor(seconds * 24);
    this.arc.material.uniforms.uStrength.value = intensity;
    if (t !== this.tick) {
      this.arc.update(t / 24);
      this.tick = t;
    }
  }
  dispose() {
    this.arc.dispose();
  }
}

// Three intertwined filaments, then free ballistic sparks. One draw call and no per-particle uploads.
export function energyHelix(count = 360) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3));
  const material = new T.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    uniforms: { clock: { value: 0 }, age: { value: 0 }, lengthM: { value: 1 }, power: { value: 0 } },
    vertexShader: `
    varying float vSeed,vAge;
    uniform float clock,age,lengthM,power;
    void main(){
      float id=float(gl_VertexID), k=fract(id*.618034);
      float m=fract(id*.314159),u=fract(floor(id/3.)*.04323+clock*.78);
      float a=mod(id,3.)*2.0944+u*13.+clock*2.;
      float t=max(0.,age-k*.21);
      float r=(.12+.9*u)*power + t*(1.+m*7.);
      vec3 p=vec3(r*cos(a),1.14+r*sin(a)+u*2.,u*9.);
      if(age>=0.) {
        p=vec3((k-.5)*3.+t*12.*cos(id),.45+t*(6.+m*12.)-9.*t*t,k*lengthM);
      }
      vAge=clamp(.9-.78*power+.69*t,0.,1.);
      vSeed=k;
      vec4 eye=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*eye;
      gl_PointSize=clamp((34.+64.*k)/max(1.,-eye.z),1.,32.);
    }`,
    fragmentShader: sparks,
  });
  const p = new T.Points(geo, material);
  p.frustumCulled = false;
  return p;
}
