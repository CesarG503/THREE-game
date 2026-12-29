import type { ClimateArea } from '../../../server/shared/impactEnvironment';
import { Lightning } from './Lightning';
import * as THREE from 'three';
import { weatherRandom } from './DynamicWeather';
import type { Weather } from './DynamicWeather';
import type { BiomeClimateProfile } from './BiomeManager';

const vertexShader = /* glsl */ `
  attribute vec4 scatter;
  uniform vec4 breeze, area;
  uniform vec2 driftVelocity;
  uniform float style, brightness;
  varying vec2 v;
  varying float opacity;
  varying vec3 tint;
  void main(){
    v=uv*2.-1.;
    float t=breeze.z;
    float r=scatter.w;
    vec3 box=vec3(36.,24.,36.);
    vec3 center=scatter.xyz*box;
    float rate=style<.5 ? 18.+6.*r : style<1.5 ? 1.6+r*1.4 : style<2.5 ?.48+1.5*r:
      style<3.5 ? .5+r*.55 : style<4.5 ? .87+r : style<5.5 ? -.74 : -2.6;
    center.y-=t*rate;
    if(style>.5) center.xz+=driftVelocity*t*(.22+.19*r);
    float turn=t*(1.4+1.6*r)+scatter.x*120.;
    if(style>.5)center.xz+=vec2(cos(turn),sin(turn*1.3))*.41;
    // Recycle world cells at the outer edge, never lock the drops to the lens.
    vec2 velocity=breeze.xy/(1.+.04*length(breeze.xy));
    vec3 delta=mod(center-cameraPosition+.5*box,box)-.5*box;
    float fall=style<.5 ? .31 : .78;
    // Keep storm streaks slanted. Drift the slow particles in gusts independently of altitude.
    vec2 drift=style<.5 ? -velocity*delta.y*fall/rate : velocity*(.67*sin(turn*.43)+.22*cos(turn*.22));
    delta.xz=mod(delta.xz+drift+.5*box.xz,box.xz)-.5*box.xz;
    vec4 eye=viewMatrix*vec4(cameraPosition+delta,1.);
    float dist=length(delta);
    opacity=(1.-smoothstep(11.,17.8,dist))*smoothstep(.35,1.9,dist)*(1.-smoothstep(9.,12.,abs(delta.y)));
    if(area.z>0.) opacity*=1.-smoothstep(area.z*.92,area.z,length(cameraPosition.xz+delta.xz-area.xy));
    tint=vec3(.64,.8,1.)*(.32+.68*brightness);
    if(style<.5){
      vec2 axis=(viewMatrix*vec4(-velocity.x*fall,rate,-velocity.y*fall,0.)).xy;
      axis=length(axis)<.01 ? vec2(0,1):normalize(axis);
      eye.xy+=axis*v.y*(.15+.19*r)+vec2(axis.y,-axis.x)*v.x*(.009+.0012*dist);
      opacity*=.52;
    } else {
      float size=.024+.034*r;
      if(style<1.5) tint=vec3(.68,.84,1.)*(.58+.52*brightness);
      else if(style<2.5){
        tint=mix(vec3(.1,.23,.034),vec3(.76,.34,.045),r)*(.32+.68*brightness);
        size=.062+.065*r;
        v.y*=1.8;
        v.x/=max(.19,abs(cos(turn*.74)));
      } else if(style<3.5) {size=.35+.64*r; tint=vec3(.91,.51,.21);opacity*=.19;}
      else if(style<4.5) {size=.013+.048*r;tint=vec3(.42,.39,.37);}
      else if(style<5.5) {size=.62+r*1.4;tint=vec3(.092,.086,.094);opacity*=.23;}
      else {size=.032+.044*r;tint=vec3(2.,.43,.023);opacity*=.5+.5*sin(turn);}
      float c=cos(turn),s=sin(turn);
      eye.xy+=mat2(c,s,-s,c)*v*size;
      if(style>1.5&&style<2.5)v=uv*2.-1.;
    }
    gl_Position=projectionMatrix*eye;
  }
`;
const fragmentShader = /* glsl */ `
  varying vec2 v; varying float opacity; varying vec3 tint; uniform float style;
  void main(){
    float d=dot(v,v);
    float a=1.-smoothstep(.05,1.,d);
    if(style<.5) a=(1.-smoothstep(.04,1.,abs(v.x)))*(1.-v.y*v.y);
    if(style>1.5&&style<2.5) a=1.-smoothstep(.78,1.,abs(v.x)+v.y*v.y);
    if(style>2.5) a*=a;
    if(a*opacity<.004)discard;
    gl_FragColor=vec4(tint,opacity*a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// One immutable random attribute, one draw per visible family. No CPU loop over drops.
const capacities = [12000, 3800, 360, 760, 1250, 170, 220];
const names = ['Lluvia', 'Nieve', 'Hojas', 'Polvo', 'Ceniza', 'Humo', 'Chispas'];
export class WeatherParticles {
  private group = new THREE.Group();
  private light = { value: 1 };
  private drift = { value: new THREE.Vector2() };
  private layers: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>[] = [];
  private splashes: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private hits = new THREE.InstancedBufferAttribute(new Float32Array(96 * 4), 4);
  private cursor = 0;
  private lastTick = -1;
  private bolt = new Lightning();
  private spray: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  constructor(
    parent: THREE.Object3D,
    wind: THREE.Vector4,
    private ground: (x: number, z: number) => number | null,
  ) {
    const plane = new THREE.PlaneGeometry(1, 1);
    const quad = () => {
      const g = new THREE.InstancedBufferGeometry();
      g.index = plane.index;
      g.setAttribute('position', plane.attributes.position!);
      g.setAttribute('uv', plane.attributes.uv!);
      return g;
    };
    const data = new Float32Array(capacities[0]! * 4);
    for (let i = 0; i < data.length; i++) data[i] = weatherRandom(453, i);
    const scatter = new THREE.InstancedBufferAttribute(data, 4);
    this.layers = capacities.map((_, i) => {
      const geometry = quad();
      geometry.setAttribute('scatter', scatter);
      const material = new THREE.ShaderMaterial({
        uniforms: {
          area: { value: new THREE.Vector4(0, 0, 0, 0) },
          style: { value: i },
          driftVelocity: this.drift,
          breeze: { value: wind },
          brightness: this.light,
        },
        transparent: true,
        depthWrite: false,
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = names[i]!;
      this.group.add(mesh);
      return mesh;
    });
    const g = quad();
    g.setAttribute('impact', this.hits.setUsage(THREE.DynamicDrawUsage));
    this.splashes = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { breeze: { value: wind }, brightness: this.light },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        vertexShader: `
        attribute vec4 impact; uniform vec4 breeze; varying vec2 v; varying float age;
        void main(){
          v=uv*2.-1.;
          age=fract(breeze.z*2.46+impact.w);
          vec3 p=impact.xyz;
          p.xz+=v*(.038+age*.23);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
        fragmentShader: `
        varying vec2 v; varying float age; uniform float brightness;
        void main(){
          float a=(1.-smoothstep(.045,.16,abs(length(v)-.76)))*(1.-age);
          gl_FragColor=vec4(.66,.85,1.,a*(.27+.48*brightness));
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.splashes.name = 'Salpicaduras';
    const spray = quad();
    spray.setAttribute('impact', this.hits);
    this.spray = new THREE.Mesh(
      spray,
      new THREE.ShaderMaterial({
        uniforms: { breeze: { value: wind }, brightness: this.light },
        transparent: true,
        depthWrite: false,
        vertexShader: `
        attribute vec4 impact; uniform vec4 breeze; varying vec2 v; varying float age;
        void main(){
          v=uv*2.-1.;
          age=fract(breeze.z*2.46+impact.w);
          vec4 eye=viewMatrix*vec4(impact.xyz,1.);
          eye.xy+=vec2(v.x*.155,.08+v.y*.10);
          gl_Position=projectionMatrix*eye;
        }`,
        fragmentShader: `
        varying vec2 v; varying float age; uniform float brightness;
        void main(){
          float t=clamp(age*1.8,0.,1.);
          float x=abs(v.x);
          float y=v.y+.8;
          vec2 arc=vec2(x-.92*t,y-6.5*t*(1.-t));
          vec2 small=vec2(x-.38*t,y-3.4*t*(1.-t));
          float drop=min(length(arc*vec2(1.5,1.)),length(small*vec2(1.5,1.)));
          float a=(1.-t)*(1.-smoothstep(.05,.27,drop));
          gl_FragColor=vec4(.74,.9,1.,a*(.3+.6*brightness));
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.spray.name = 'Gotas de impacto';
    this.group.name = 'Clima local';
    this.group.add(this.splashes, this.spray, this.bolt);
    this.group.traverse((m) => {
      m.frustumCulled = false;
      m.userData.ignorePlacementRaycast = true;
      m.raycast = () => {};
    });
    parent.add(this.group);
  }
  update(
    camera: THREE.Camera,
    w: Weather,
    p: BiomeClimateProfile,
    seed: number,
    seconds: number,
    show: boolean,
    area?: ClimateArea,
    base?: Weather,
    drift = p,
  ) {
    this.group.visible = show;
    if (!show) return;
    const amounts = [
      w.rain,
      w.snow,
      (p.leaves / 100) * Math.min(1, w.speed * 0.22),
      w.sand,
      w.ash,
      w.ash,
      w.ash,
    ];
    this.light.value = w.daylight + w.flash;
    const angle = (drift.direction * Math.PI) / 180;
    this.drift.value.set(Math.cos(angle), Math.sin(angle)).multiplyScalar(drift.wind);
    this.layers.forEach((mesh, i) => {
      // Preserve precipitation that already existed outside the impact.
      const ambient =
        base && (i === 0 ? base.rain : i === 1 ? base.snow : i === 2 ? 1 : i === 3 ? base.sand : base.ash);
      mesh.material.uniforms.area!.value.set(
        area?.x ?? 0,
        area?.z ?? 0,
        ambient ? 0 : (area?.radius ?? 0),
        0,
      );
      mesh.geometry.instanceCount = Math.round((amounts[i]! * capacities[i]! * p.particles) / 100);
      mesh.visible = mesh.geometry.instanceCount > 0;
    });
    this.bolt.update(camera, seed, w.strike, w.flash);
    const n = Math.round(w.rain * p.particles * 0.96);
    this.spray.visible = this.splashes.visible = n > 0;
    const tick = Math.floor(seconds * 30);
    if (!n || tick === this.lastTick) return;
    if (Math.abs(tick - this.lastTick) > 12) this.cursor = 0;
    this.lastTick = tick;
    // Four surface queries per tick even after teleports, never catch up missed frames.
    for (let i = 0; i < 4; i++) {
      const a = weatherRandom(seed, tick * 8 + i) * Math.PI * 2;
      const r = 1 + weatherRandom(seed, tick * 8 + 4 + i) * 9;
      const x = camera.position.x + Math.sin(a) * r,
        z = camera.position.z + Math.cos(a) * r;
      const y =
        area && !base?.rain && Math.hypot(x - area.x, z - area.z) > area.radius ? null : this.ground(x, z);
      const j = this.cursor++ % n;
      this.hits.setXYZW(j, x, y === null ? -100000 : y + 0.025, z, r);
    }
    this.hits.needsUpdate = true;
    this.spray.geometry.instanceCount = this.splashes.geometry.instanceCount = Math.min(n, this.cursor);
  }
  dispose() {
    this.group.removeFromParent();
    for (const m of [...this.layers, this.splashes, this.spray, this.bolt]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
