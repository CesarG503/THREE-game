import * as THREE from 'three';
import { weatherRandom } from './DynamicWeather';

// A tapered, emissive ribbon per segment. No transient lights or bloom pass.
export class Lightning extends THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  private start = new THREE.InstancedBufferAttribute(new Float32Array(204 * 4), 4);
  private end = new THREE.InstancedBufferAttribute(new Float32Array(204 * 3), 3);
  private last = -1;
  constructor() {
    const geometry = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.attributes.position!);
    super(
      geometry,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        blending: THREE.AdditiveBlending,
        uniforms: { strength: { value: 0 } },
        vertexShader: `
        attribute vec4 origin;
        attribute vec3 tip;
        varying float side;
        void main(){
          vec4 a=modelViewMatrix*vec4(origin.xyz,1.);
          vec4 b=modelViewMatrix*vec4(tip,1.);
          vec2 d=b.xy-a.xy;
          vec2 tangent=d/max(.001,length(d));
          side=position.x*2.;
          vec4 eye=mix(a,b,position.y+.5);
          eye.xy+=vec2(-tangent.y,tangent.x)*origin.w*side+tangent*position.y*.09;
          gl_Position=projectionMatrix*eye;
        }`,
        fragmentShader: `
        varying float side;
        uniform float strength;
        void main(){
          float core=1.-smoothstep(.02,.175,abs(side));
          float halo=exp(-side*side*4.);
          gl_FragColor=vec4(mix(vec3(.33,.55,1.),vec3(1.),core),strength*(core+.33*halo));
          #include <colorspace_fragment>
        }`,
      }),
    );
    geometry.setAttribute('origin', this.start);
    geometry.setAttribute('tip', this.end);
    this.name = 'Rayo';
    this.visible = false;
  }
  update(camera: THREE.Camera, seed: number, strike: number, flash: number) {
    this.visible = flash > 0.025;
    if (!this.visible) return;
    this.material.uniforms.strength!.value = Math.min(1, flash * 3.2);
    if (this.last === strike) return;
    this.last = strike;
    let i = 0,
      count = 0;
    const random = () => weatherRandom(seed + strike * 97, ++i);
    const branch = (p: THREE.Vector3, steps: number, step: THREE.Vector3, main: boolean) => {
      for (let j = 0; j < steps; j++) {
        const to = p.clone().add(step);
        to.x += (random() - 0.5) * 2.1;
        to.z += (random() - 0.5) * 1.7;
        this.start.setXYZW(count, p.x, p.y, p.z, (main ? 0.45 : 0.2) * (1 - (0.52 * j) / steps));
        this.end.setXYZ(count++, to.x, to.y, to.z);
        if (main && random() < 0.15) branch(to, 5, new THREE.Vector3(random() * 2 - 1, -0.77, random() * 2 - 1), false);
        p = to;
      }
    };
    const a = random() * Math.PI * 2;
    branch(new THREE.Vector3(Math.sin(a) * 30, 37, Math.cos(a) * 30), 34, new THREE.Vector3(0.1, -1.45, 0.16), true);
    this.geometry.instanceCount = count;
    this.start.needsUpdate = this.end.needsUpdate = true;
    this.position.copy(camera.position);
  }
}
