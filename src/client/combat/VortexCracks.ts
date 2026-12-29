import * as T from 'three';
import type { Vortex } from '../../../server/shared/vortex';

// The costly collider changes only at a fracture stage. Between changes one
// ribbon mesh animates luminous seams running through the remaining ground.
const spokes = 26,
  steps = 10;
export class VortexCracks {
  private stage = -1;
  readonly mesh = new T.Mesh(
    new T.BufferGeometry(),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { age: { value: 0 } },
      vertexShader: `
      varying vec2 f;
      void main(){
        f=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      uniform float age;
      varying vec2 f;
      void main(){
        float branch=floor(f.y);
        float d=fract(f.y);
        float phase=fract(age*.62+branch*.618);
        float wave=exp(-abs(d-phase)*6.);
        float span=(1.-d)*(.52+.48*wave);
        float edge=abs(f.x);
        float a=(1.-smoothstep(span*.48,span+.02,edge))*smoothstep(.0,.12,d);
        vec3 col=mix(vec3(.06,.021,.008),vec3(1.,.54,.16),
          wave*(1.-smoothstep(.03,.26,edge)));
        gl_FragColor=vec4(col,a*(1.-d*d));
      }`,
    }),
  );
  constructor() {
    const geo = this.mesh.geometry;
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(spokes * (steps + 1) * 6), 3));
    const uv = [],
      idx = [];
    for (let i = 0; i < spokes; i++) {
      for (let j = 0; j <= steps; j++) {
        const k = (i * (steps + 1) + j) * 2,
          d = i + (j * 0.999) / steps;
        uv.push(-1, d, 1, d);
        if (j) idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    }
    geo.setIndex(idx);
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    this.mesh.frustumCulled = false;
    this.mesh.material.forceSinglePass = true;
    this.mesh.material.polygonOffset = true;
    this.mesh.material.polygonOffsetFactor = -1;
    this.mesh.material.polygonOffsetUnits = -1;
  }
  private x = Infinity;
  private z = Infinity;
  update(v: Vortex, age: number, stage: number, radius: number, game: any) {
    this.mesh.visible = stage >= 0;
    if (!this.mesh.visible) return;
    this.mesh.material.uniforms.age.value = age;
    if (stage === this.stage && Math.hypot(v.origin.x - this.x, v.origin.z - this.z) < 0.48) return;
    this.x = v.origin.x;
    this.z = v.origin.z;
    this.stage = stage;
    const pos = this.mesh.geometry.attributes.position;
    let k = 0;
    for (let i = 0; i < spokes; i++) {
      const a = i * 2.4,
        dx = Math.cos(a),
        dz = Math.sin(a),
        length = 3.7 + 2.3 * Math.cos(17 * i);
      for (let j = 0; j <= steps; j++) {
        const r = radius + 0.22 + length * (j / steps);
        const jitter = Math.sin(i * 33 + j * 58.7) * Math.min(0.5, length * 0.09);
        for (const side of [-0.21, 0.21]) {
          const x = v.origin.x + dx * r + dz * (jitter + side),
            z = v.origin.z + dz * r - dx * (jitter + side);
          pos.setXYZ(k++, x, game.rifts.surfaceY(x, z) + 0.035, z);
        }
      }
    }
    pos.needsUpdate = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
