import * as THREE from 'three';
import type { CelestialSettings } from '../platform/CelestialSettings';
import { celestialStyles, lunarPosition } from '../platform/CelestialSettings';

const fragmentShader = /* glsl */ `
  uniform sampler2D albedo, elevation;
  uniform vec3 lightDir,tint;
  uniform float style,visibility;
  varying vec3 face;
  void main(){
    vec3 n=normalize(face);
    vec2 coord=vec2(.5+atan(n.x,n.z)/6.2831853,.5+asin(clamp(n.y,-1.,1.))/3.1415927);
    vec3 stone=texture2D(albedo,coord).rgb;
    float grey=dot(stone,vec3(.30,.59,.11));
    vec2 texel=vec2(1./1024.,1./512.);
    vec2 grad=vec2(texture2D(elevation,coord+vec2(texel.x,0)).r-texture2D(elevation,coord-vec2(texel.x,0)).r,
                   texture2D(elevation,coord+vec2(0,texel.y)).r-texture2D(elevation,coord-vec2(0,texel.y)).r);
    vec3 tangent=normalize(vec3(n.z,0.,-n.x)+vec3(1e-6));
    vec3 rock=normalize(n-1.25*(tangent*grad.x+cross(n,tangent)*grad.y));
    float roughness=clamp(.68+length(grad)*2.+.15*grey,.65,.98);
    float terminator=dot(n,lightDir);
    float diffuse=max(dot(rock,lightDir),0.);
    float lit=smoothstep(-.035,.055,terminator);
    float rim=pow(1.-max(0.,n.z),2.);
    vec3 color=tint*clamp(stone*2.12-.29,.19,1.33)*(.34+.77*sqrt(diffuse))*(1.1-.14*roughness);
    vec3 night=tint*vec3(.018,.03,.067);
    if(style==1.){
      vec3 facet=normalize(cross(dFdx(face),dFdy(face)));
      color=tint*(.55+.52*max(0.,dot(facet,lightDir)))*(.83+.17*step(.44,grey));
    }else if(style==2.){
      color=mix(vec3(.38,.23,.91),vec3(.38,1.28,1.6),clamp(grey*1.7+rim,0.,1.))*(.61+.58*diffuse)*tint;
      night=vec3(.041,.019,.12)+rim*vec3(.38,.23,.79);
    }else if(style==3.){
      color=tint*mix(vec3(.81,.67,.44),vec3(1.33,1.21,.93),step(.42,grey))*(.84+.24*step(.43,diffuse));
      color+=rim*.64;
      night=vec3(.046,.078,.21);
    }
    gl_FragColor=vec4(mix(night,color,lit),visibility);
    #include <colorspace_fragment>
  }`;

export class LunarSurface extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  private smoothMoon = new THREE.SphereGeometry(1, 64, 40);
  private faceted = new THREE.IcosahedronGeometry(1, 3);
  private frame = new THREE.Matrix4();
  private right = new THREE.Vector3();
  private north = new THREE.Vector3();
  private face = new THREE.Vector3();
  private inv = new THREE.Quaternion();
  readonly direction = new THREE.Vector3();
  constructor() {
    const loader = new THREE.TextureLoader();
    const load = (name: string) => {
      const t = loader.load('/assets/textures/celestial/' + name + '.jpg');
      t.wrapS = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      return t;
    };
    super(
      undefined,
      new THREE.ShaderMaterial({
        uniforms: {
          albedo: { value: load('lroc_color_2k') },
          elevation: { value: load('ldem_3_8bit') },
          lightDir: { value: new THREE.Vector3() },
          tint: { value: new THREE.Color() },
          style: { value: 0 },
          visibility: { value: 1 },
        },
        vertexShader: `varying vec3 face;void main(){
        face=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position.z=gl_Position.w;
      }`,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.geometry = this.smoothMoon;
    this.name = 'proceduralMoon';
    this.renderOrder = -928;
    this.frustumCulled = false;
    this.userData.ignorePlacementRaycast = true;
    this.raycast = () => {};
    const v = new THREE.Vector3(),
      pos = this.faceted.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (v.z > 0.35) {
        for (const [x, y] of [
          [-0.31, 0.29],
          [0.49, -0.28],
          [-0.37, -0.48],
          [0.23, 0.52],
        ] as [number, number][]) {
          const r = Math.hypot(v.x - x, v.y - y);
          if (r < 0.24) v.multiplyScalar(1 - 0.115 * (1 - r / 0.24));
        }
        pos.setXYZ(i, v.x, v.y, v.z);
      }
    }
  }
  orient(sun: THREE.Vector3, settings: CelestialSettings, phase: number, azimuth: number) {
    // Local +Z always faces the observer. Rotate the Sun into this tidal frame
    // so the terminator follows the orbit, independently of the camera's roll.
    const orbit = lunarPosition(sun.x, sun.y, sun.z, phase, azimuth);
    this.right.set(orbit.dx, orbit.dy, orbit.dz);
    this.north.crossVectors(sun, this.right).normalize();
    this.direction.set(orbit.x, orbit.y, orbit.z);
    this.face.copy(this.direction).negate();
    this.north.negate();
    this.right.crossVectors(this.north, this.face);
    this.quaternion.setFromRotationMatrix(this.frame.makeBasis(this.right, this.north, this.face));
    this.rotateZ((settings.tilt * Math.PI) / 180);
    this.geometry = settings.moon === 'poly' ? this.faceted : this.smoothMoon;
    this.material.uniforms.style.value = Object.keys(celestialStyles).indexOf(settings.moon);
    this.material.uniforms.lightDir.value.copy(sun).applyQuaternion(this.inv.copy(this.quaternion).invert());
  }
  dispose() {
    this.material.uniforms.albedo.value.dispose();
    this.material.uniforms.elevation.value.dispose();
    this.material.dispose();
    this.smoothMoon.dispose();
    this.faceted.dispose();
  }
}
