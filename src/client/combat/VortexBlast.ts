import * as T from 'three';
import {
  ParticleSystem,
  ConeEmitter,
  ConstantValue,
  IntervalValue,
  ColorRange,
  Vector4,
  RenderMode,
  SizeOverLife,
  PiecewiseBezier,
  Bezier,
  BatchedParticleRenderer,
} from 'three.quarks';
import type { Vortex } from '../../../server/shared/vortex';

// Recycle particle storage across casts. There is one pool per scene, shared
// with the game's existing Three Quarks renderer. No particle is a collider.
export class EmberPool {
  private free: ParticleSystem[] = [];
  private all: ParticleSystem[] = [];
  private material = new T.MeshBasicMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  constructor(private batch: InstanceType<typeof BatchedParticleRenderer>) {}
  take(root: T.Group, radius: number, life: number) {
    let system = this.free.pop();
    if (!system) {
      if (this.all.length >= 4 || !this.batch) return;
      system = new ParticleSystem({
        duration: life,
        looping: false,
        autoDestroy: false,
        worldSpace: true,
        startLife: new IntervalValue(0.44, 1.5),
        startSpeed: new IntervalValue(2, 9),
        startSize: new IntervalValue(0.024, 0.115),
        startColor: new ColorRange(new Vector4(1, 0.12, 0.015, 1), new Vector4(1, 0.71, 0.12, 1)),
        emissionOverTime: new ConstantValue(48),
        emissionBursts: [{ time: 0, count: new ConstantValue(60), cycle: 1, interval: 0.01, probability: 1 }],
        shape: new ConeEmitter({ radius, angle: 0.7, thickness: 0.2, arc: Math.PI * 2 }),
        material: this.material,
        renderMode: RenderMode.BillBoard,
      });
      system.addBehavior(new SizeOverLife(new PiecewiseBezier([[new Bezier(1, 0.82, 0.6, 0), 0]])));
      this.all.push(system);
    }
    system.duration = life;
    (system.emitterShape as ConeEmitter).radius = radius;
    system.emitter.rotation.x = -Math.PI / 2;
    root.add(system.emitter);
    system.emitter.updateWorldMatrix(true, false);
    this.batch.addSystem(system);
    system.restart();
    return system;
  }
  release(system: ParticleSystem) {
    system.pause();
    this.batch.deleteSystem(system);
    system.emitter.removeFromParent();
    this.free.push(system);
  }
  dispose() {
    this.all.forEach((s) => s.dispose());
    this.material.dispose();
    this.free.length = this.all.length = 0;
  }
}
const noise = `
  float hash(vec2 p){
    vec3 q=fract(vec3(p.xyx)*.1031);
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noise2(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
               mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
  }
  float clouds(vec2 p){
    return noise2(p)*.58+noise2(p*2.23)*.29+noise2(p*4.05)*.13;
  }`;
const count = 96;
const vertex = `
  attribute vec4 source;
  uniform float age, radius, lifetime;
  varying vec2 v;
  varying float seed,kind,alpha;
  void main(){
    v=uv; seed=source.w;
    vec3 center=source.xyz;
    float t=age;
    vec2 extent;
    float id=float(gl_InstanceID);
    float life=1.-smoothstep(max(.0,lifetime-1.25),max(.01,lifetime),t);
    if(id<48.){
      kind=0.;
      float flicker=.9+.16*sin(10.*t+seed*38.)+.14*cos(seed*87.+t*4.);
      extent=vec2(1.7+seed*2.,2.3+seed*3.9)*mix(.74,1.27,radius/26.)*flicker;
      extent.y*=life*(.75+.36*sin(seed*42.)+.26*cos(seed*27.));
      center.y+=extent.y*.41;
      alpha=life*smoothstep(seed*.28,seed*.28+.17,t);
    }else if(id<72.){
      kind=1.;
      float k=fract(t*.35+seed*7.);
      center.y+=k*(7.+6.*seed);
      center.x+=k*k*4.;
      extent=vec2((1.7+3.*k)*(1.+seed));
      alpha=sin(k*3.14159)*.46*life*smoothstep(0.,.75,t);
    }else{
      kind=2.;
      float k=clamp(t*.48,0.,1.);
      center.xz*=.45+1.42*(1.-pow(1.-k,3.));
      center.y+=k*(2.+seed*2.);
      extent=vec2((1.6+seed)*mix(1.,4.,k));
      alpha=(1.-k)*.76*smoothstep(0.,.12,t);
    }
    vec4 p=modelViewMatrix*vec4(center,1.);
    p.xy+=position.xy*extent;
    gl_Position=projectionMatrix*p;
  }`;
const fragment = `
  uniform float age;
  varying vec2 v;
  varying float seed,kind,alpha;
  ${noise}
  void main(){
    if(alpha<.003)discard;
    vec2 p=vec2(v.x*2.-1.,v.y);
    vec2 flow=vec2(p.x*2.2+seed*43.,p.y*3.8-age*(3.4+seed));
    float n=clouds(flow);
    if(kind<.5){
      p.x+=p.y*(n-.5)*1.15+.16*p.y*sin(age*5.+seed*63.);
      float tongues=clouds(vec2(flow.x*2.4,flow.y*.85));
      float heat=.93-p.y-abs(p.x)*.68+(n-.48)*.94+(tongues-.48)*.74;
      float mask=smoothstep(.0,.36,heat)*smoothstep(0.,.17,p.y)*(1.-smoothstep(.8,1.,abs(p.x)))*(1.-smoothstep(.74,1.,p.y));
      vec3 color=mix(vec3(1.,.115,.018),vec3(1.,.61,.04),smoothstep(.13,.63,heat));
      color=mix(color,vec3(1.,.985,.71),smoothstep(.54,1.,heat));
      float hot=exp(-4.*dot(p,p));
      gl_FragColor=vec4(color,mix(mask,1.,hot*.35)*alpha);
    }else{
      float k=length(2.*v-1.);
      float plume=clouds(v*3.+vec2(seed*22.,-age*.49));
      float a=(1.-smoothstep(.36,1.,k))*smoothstep(.17,.7,plume);
      vec3 dust=mix(vec3(.31,.18,.12),vec3(.98,.73,.47),plume);
      gl_FragColor=vec4(kind<1.5?mix(vec3(.09,.07,.08),vec3(.42,.36,.32),plume):dust,alpha*a);
    }
  }`;

// The equator and Fresnel rim share a sphere. Ground fire, dust and smoke use
// a single instanced draw with a fixed budget, even on a long burn.
export class VortexBlast {
  readonly root = new T.Group();
  private burnTime = 0;
  private sparks?: ParticleSystem;
  private shell = new T.Mesh(
    new T.SphereGeometry(1, 48, 24),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      uniforms: { fade: { value: 1 } },
      vertexShader: `varying float edge,band;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      edge=1.-abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz)));
      band=position.y;
      gl_Position=projectionMatrix*p;
    }`,
      fragmentShader: `uniform float fade;varying float edge,band;
    void main(){
      float shock=pow(max(0.,edge),3.)*.8+exp(-abs(band)*88.)+.36*exp(-abs(band-.054)*240.);
      gl_FragColor=vec4(mix(vec3(1.,.37,.1),vec3(1.,1.,.83),clamp(shock,0.,1.)),fade*shock);
    }`,
    }),
  );
  private uniforms = { age: { value: 0 }, radius: { value: 0 }, lifetime: { value: 0 } };
  private plume = new T.Mesh(
    new T.InstancedBufferGeometry(),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
    }),
  );
  constructor(
    private pool: EmberPool,
    v: Vortex,
  ) {
    this.burnTime = v.options.fire;
    const r = v.options.ground * 1.12;
    this.uniforms.radius.value = r;
    this.uniforms.lifetime.value = Math.min(0.68, v.options.fire);
    const plane = new T.PlaneGeometry(1, 1),
      geo = this.plume.geometry;
    geo.setIndex(plane.index);
    geo.setAttribute('position', plane.attributes.position);
    geo.setAttribute('uv', plane.attributes.uv);
    geo.instanceCount = count;
    const offsets = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const seed = (i * 0.754877666 + 0.37) % 1,
        a = 2.39996 * i;
      const dist = r * (i % 5 === 1 ? 0.76 + seed * 0.16 : 1.02 + seed * 0.17);
      const x = Math.cos(a) * dist,
        z = Math.sin(a) * dist;
      offsets.set([x, 0, z, seed], i * 4);
    }
    geo.setAttribute('source', new T.InstancedBufferAttribute(offsets, 4));
    this.shell.material.forceSinglePass = true;
    this.plume.frustumCulled = false;
    this.root.add(this.shell, this.plume);
    this.root.traverse((o) => {
      o.userData.ignorePlacementRaycast = true;
      o.raycast = () => {};
    });
  }
  // Only sample actual surface heights and emit particles after impact.
  start(parent: T.Group, v: Vortex, target: T.Vector3, game: any, age: number) {
    this.root.position.set(target.x, v.landingY, target.z);
    const offsets = this.plume.geometry.getAttribute('source');
    for (let i = 0; i < count; i++) {
      const h = game.rifts.surfaceY(target.x + offsets.getX(i), target.z + offsets.getZ(i));
      offsets.setY(i, h - v.landingY);
    }
    offsets.needsUpdate = true;
    parent.add(this.root);
    if (v.options.fire > 0 && age < 0.5)
      this.sparks = this.pool.take(
        this.root,
        this.uniforms.radius.value,
        Math.max(0.2, v.options.fire - 0.65),
      );
  }
  update(t: number) {
    this.uniforms.age.value = t;
    this.shell.visible = t < 1.1;
    this.shell.scale.setScalar(
      1 + (1 - Math.pow(Math.max(0, 1 - t / 1.1), 2.5)) * this.uniforms.radius.value * 1.85,
    );
    this.shell.material.uniforms.fade.value = 1 - T.MathUtils.smoothstep(t, 0.08, 1.1);
    this.plume.visible = t < Math.max(2.1, this.uniforms.lifetime.value);
    if (this.sparks && t >= this.burnTime) {
      this.pool.release(this.sparks);
      this.sparks = undefined;
    }
  }
  dispose() {
    if (this.sparks) this.pool.release(this.sparks);
    this.root.removeFromParent();
    this.shell.geometry.dispose();
    this.shell.material.dispose();
    this.plume.geometry.dispose();
    this.plume.material.dispose();
  }
}
