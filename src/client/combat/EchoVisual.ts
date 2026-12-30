import * as T from 'three';
import {
  MARK_MS,
  PILLAR_MS,
  WALK_MS,
  WAVE_MS,
  END_MS,
  type ClockEcho,
} from '../../../server/shared/clockEcho';

export const loadEcho = () =>
  Promise.all([import('./vendor/magic-clock-summon.js'), import('./vendor/dark-pillar-burst.js')]);
type Art = Awaited<ReturnType<typeof loadEcho>>;
const smooth = T.MathUtils.smoothstep;
export const makeDial = (art: Art) => art[0].default({ size: 0.65, radius: 2.8, density: 0.62, glow: 0.84 });
function passive(o: T.Object3D) {
  o.raycast = () => {};
  o.userData.ignorePlacementRaycast = true;
}

// A single open cylinder carries the descending filaments. #80's ground
// ignition begins exactly when the tip reaches the seal.
function skyStroke() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: { time: { value: 0 }, gain: { value: 0 } },
    vertexShader: `
      varying vec2 v;
      void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
    `,
    fragmentShader: `
      varying vec2 v; uniform float time,gain;
      void main(){
        float a=v.x*6.2831853;
        float spin=a*7.+v.y*19.+sin(v.y*32.-time*11.)*.78-time*6.;
        float threads=pow(.5+.5*cos(spin),16.);
        float core=pow(.5+.5*sin(13.*a+1.7*sin(v.y*18.+time*13.)),4.);
        vec3 rgb=mix(vec3(.23,.08,1.),vec3(.54,.97,1.),core);
        gl_FragColor=vec4(rgb+vec3(1.,.63,.25)*threads,
          gain*(.2+.65*threads+.68*core)*(1.-smoothstep(.58,1.,v.y)));
      }
    `,
  });
  return new T.Mesh(new T.CylinderGeometry(1.55, 0.34, 46, 32, 1, true).translate(0, 23, 0), material);
}
function sparks() {
  const geo = new T.BufferGeometry(),
    xyz = new Float32Array(164 * 3);
  for (let i = 0; i < xyz.length; i++)
    xyz[i] = T.MathUtils.euclideanModulo(Math.sin(171.71 * i + 5.347) * 1357.572, 1);
  geo.setAttribute('position', new T.BufferAttribute(xyz, 3));
  const m = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, gain: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      uniform float time,gain;
      varying vec3 tint;
      void main(){
        float t=fract(time*(.6+position.z)+position.y);
        float a=position.x*6.283185+time*.95;
        float r=(.68+3.3*position.z)*(1.-t*.85);
        vec3 p=vec3(cos(a)*r,.12+t*t*(3.+6.*position.y),sin(a)*r);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(47.*(.4+position.z)/max(1.,-mv.z),1.,13.);
        tint=mix(vec3(.36,.77,1.),vec3(1.,.55,.15),step(.44,position.x))*gain*sin(t*3.14159);
      }
    `,
    fragmentShader: `
      varying vec3 tint;
      void main(){
        vec2 p=abs(gl_PointCoord-.5);
        gl_FragColor=vec4(tint,1.-smoothstep(.0,.5,p.x*1.9+p.y));
      }
    `,
  });
  return new T.Points(geo, m);
}

export class EchoVisual {
  private root = new T.Group();
  private clock?: ReturnType<typeof makeDial>;
  private pillar?: ReturnType<Art[1]['default']>;
  private beam?: ReturnType<typeof skyStroke>;
  private motes?: ReturnType<typeof sparks>;
  private ring?: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>;
  private light?: T.PointLight;
  private loaded = false;
  constructor(
    scene: T.Scene,
    e: ClockEcho,
    private art: Art,
    private prepared?: ReturnType<typeof makeDial>,
  ) {
    this.root.position.copy(e.origin);
    this.root.name = 'Eco del reloj';
    scene.add(this.root);
  }
  private buildBurst() {
    const p = (this.pillar = this.art[1].default({ size: 0.93, pillarWidth: 1.45, pillarHeight: 1.8 }));
    p.seek(0.01);
    this.beam = skyStroke();
    this.motes = sparks();
    this.motes.frustumCulled = false;
    this.ring = new T.Mesh(
      new T.RingGeometry(0.963, 1, 96),
      new T.MeshBasicMaterial({
        color: 0x9ff5ff,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.light = new T.PointLight(0x90bcff, 0, 11, 1.6);
    this.light.position.y = 2.9;
    this.root.add(p.group, this.beam, this.motes, this.ring, this.light);
    this.root.traverse(passive);
    this.loaded = true;
  }
  update(e: ClockEcho, now: number) {
    const age = now - e.stamp;
    const t = e.start === undefined ? -Infinity : now - e.start;
    if (t < 0 && age < MARK_MS) {
      if (!this.clock) {
        this.clock = this.prepared ?? makeDial(this.art);
        this.prepared = undefined;
        this.clock.group.rotation.y = Math.atan2(-e.dx, -e.dz);
        this.clock.group.traverse(passive);
        this.root.add(this.clock.group);
      }
      // The export has a nine-second intro. Compress just that entrance,
      // then use the twelve real ticks, keeping them aligned to the room clock.
      this.clock.seek(age < 580 ? (Math.max(0, age) * 9) / 580 : 9 + age * 0.001);
      // Lay the dial into the seal so a vertical face never obscures a duel.
      const dial = this.clock.group.children[0];
      dial.rotation.x = -Math.PI / 2;
      dial.position.y = 0.085;
      dial.scale.z = 0.094;
    } else if (this.clock) {
      this.clock.dispose();
      this.clock = undefined;
    }
    if (e.start === undefined) return;
    if (!this.loaded) this.buildBurst();
    const contact = t - PILLAR_MS;
    const p = this.pillar!;
    // Sustain #80 at full width until the first footstep, then let the
    // center clear around the walker instead of hiding the avatar.
    const exit = t - WALK_MS;
    const sustain = WALK_MS - PILLAR_MS + 530;
    p.seek(
      contact < 0
        ? Math.max(0, (1.15 * t) / PILLAR_MS)
        : contact < sustain
          ? 1.15 + (15.15 * contact) / sustain
          : 16.3 + 1.54 * Math.min(1, (contact - sustain) / 1110),
    );
    const width = 0.93 - 0.73 * smooth(exit, -230, 970);
    p.group.scale.set(width, 0.93 - 0.48 * smooth(exit, 0, 1100), width);
    const b = this.beam!,
      m = this.motes!,
      ring = this.ring!;
    b.visible = t > 820 && contact < 730;
    b.position.y = 43 * (1 - smooth(t, 820, PILLAR_MS));
    b.material.uniforms.time!.value = t * 0.001;
    b.material.uniforms.gain!.value = smooth(t, 810, 1140) * (1 - smooth(contact, 90, 730));
    m.visible = t > 0;
    m.material.uniforms.time!.value = t * 0.001;
    m.material.uniforms.gain!.value = smooth(t, 0, 380) * (1 - smooth(t, WALK_MS, END_MS));
    const wave = T.MathUtils.clamp((t - WAVE_MS + 90) / (END_MS - WAVE_MS + 90), 0, 1);
    ring.visible = wave > 0;
    ring.position.set(e.dx * e.stride, 0.2 + wave * 0.7, e.dz * e.stride);
    ring.scale.setScalar(0.18 + e.radius * wave ** 1.58);
    ring.material.opacity = 1 - smooth(wave, 0.32, 0.99);
    this.light!.intensity =
      2 * smooth(t, 0, 790) * (1 - smooth(t, WAVE_MS, END_MS)) +
      51 * Math.exp(-Math.abs(contact) / 200) +
      13 * Math.exp(-Math.abs(t - WAVE_MS) / 170);
  }
  dispose() {
    this.root.removeFromParent();
    this.prepared?.dispose();
    this.clock?.dispose();
    this.pillar?.dispose();
    for (const obj of [this.motes, this.ring, this.beam]) {
      obj?.geometry.dispose();
      obj?.material.dispose();
    }
    this.light?.dispose();
    this.root.clear();
  }
}
