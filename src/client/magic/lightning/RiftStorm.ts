import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { riftPoint, type RiftCast } from '../../../../server/shared/rift';

const leads = 7,
  maxSegments = leads * (24 + 3 * 7 + 6);
const random = (n: number) => T.MathUtils.euclideanModulo(Math.sin(n * 91.179) * 47263.15, 1);

// One camera-facing strip per segment. All branches share one draw call.
// The halo has a fixed angular minimum so distant filaments stay legible.
function ribbons() {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const name of ['origin', 'destination', 'style']) {
    g.setAttribute(
      name,
      new T.InstancedBufferAttribute(new Float32Array(3 * maxSegments), 3).setUsage(T.DynamicDrawUsage),
    );
  }
  g.instanceCount = 0;
  return new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: { power: { value: 0 } },
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
    attribute vec3 origin,destination,style;
    varying vec3 v;
    void main(){
      vec4 a=modelViewMatrix*vec4(origin,1.),b=modelViewMatrix*vec4(destination,1.);
      vec4 p=mix(a,b,position.x);
      vec2 dir=normalize(b.xy*abs(a.z)-a.xy*abs(b.z)+.000001);
      float width=clamp(.064+abs(p.z)*.012,.064,.64)*style.x;
      p.xy+=width*(vec2(-dir.y,dir.x)*position.y+dir*(position.x-.5)*.23);
      v=vec3(position.y,style.yz);
      gl_Position=projectionMatrix*p;
    }`,
      fragmentShader: `
    uniform float power;
    varying vec3 v;
    void main(){
      float d=abs(v.x);
      vec3 rim=mix(vec3(.08,.46,1.),vec3(.43,.19,1.),v.z);
      vec3 col=vec3(.95,1.,1.)*(1.-smoothstep(.046,.185,d))*1.75+rim*1.31*exp(-3.7*d);
      gl_FragColor=vec4(col,power*v.y*(1.-smoothstep(.6,1.,d)));
    }`,
    }),
  );
}
function impacts() {
  const g = new T.BufferGeometry();
  for (const key of ['position', 'spark'])
    g.setAttribute(key, new T.BufferAttribute(new Float32Array(leads * 3), 3).setUsage(T.DynamicDrawUsage));
  return new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms: { power: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `attribute vec3 spark;varying vec3 v;
    void main(){v=spark;vec4 p=modelViewMatrix*vec4(position,1.);
    gl_PointSize=clamp((720.+v.y*880.)/max(1.,-p.z),5.,160.);
    gl_Position=projectionMatrix*p;}`,
      fragmentShader: `uniform float power;varying vec3 v;
    void main(){
      vec2 p=gl_PointCoord-.5;float r=length(p);
      float ray=pow(max(0.,cos(atan(p.y,p.x+.0001)*9.+v.z)),12.);
      float f=exp(-11.*r)+ray*exp(-8.*r)+1.5*exp(-41.*r);
      gl_FragColor=vec4(mix(vec3(.16,.68,1.),vec3(1.),exp(-13.*r)),power*v.x*f*(1.-smoothstep(.31,.5,r)));
    }`,
    }),
  );
}
export class RiftStorm {
  private strip = ribbons();
  private glints = impacts();
  private step = -1;
  private next = 0;
  private path = Array.from({ length: 25 }, () => new T.Vector3());
  private a = new T.Vector3();
  private b = new T.Vector3();
  private last = new T.Vector3();
  private targets = Array.from({ length: leads }, () => ({ key: -1, height: 0 }));
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  constructor(
    private parent: T.Group,
    private game: any,
  ) {
    this.strip.material.forceSinglePass = true;
    for (const m of [this.strip, this.glints]) {
      m.frustumCulled = false;
      m.renderOrder = 5;
      parent.add(m);
    }
  }
  private line(a: T.Vector3, b: T.Vector3, width: number, energy: number, hue: number) {
    const attrs = this.strip.geometry.attributes,
      i = this.next++;
    attrs.origin.setXYZ(i, a.x, a.y, a.z);
    attrs.destination.setXYZ(i, b.x, b.y, b.z);
    attrs.style.setXYZ(i, width, energy, hue);
  }
  update(c: RiftCast, time: number, strength: number) {
    this.strip.visible = this.glints.visible = strength > 0.005;
    this.strip.material.uniforms.power.value = this.glints.material.uniforms.power.value = strength;
    const tick = Math.floor(time * 24);
    if (!this.strip.visible || tick === this.step) return;
    this.step = tick;
    this.next = 0;
    const attrs = this.glints.geometry.attributes;
    let hits = 0;
    for (let i = 0; i < leads; i++) {
      const side = i % 2 ? 1 : -1,
        period = 5 + ((i * 3) % 6);
      const key = Math.floor((tick + i * 17) / period),
        phase = ((tick + i * 17) % period) / period;
      const seed = key * 7.13 + i * 29.45;
      // A lead flashes twice, then dies out at its target before the next path.
      const energy = (1 - phase * 0.83) * (0.96 + 0.33 * Math.cos(phase * 13.4));
      const depth = i < 2 ? 4 + random(seed + 5) * 7 : (0.23 + 0.68 * random(seed + 5)) * c.length;
      const sideReach = side * (c.width * 0.5 + 1.3 + random(seed + 1) * (i < 2 ? 3 : 11));
      const target = this.targets[i];
      if (target.key !== key) {
        target.key = key;
        const p = riftPoint(c, depth, -sideReach);
        const ground = this.game.proceduralTerrain?.surfaceHeight?.(p.x, p.z) ?? 0;
        const top = Math.max(ground, this.parent.position.y) + 24;
        this.ray.origin.x = p.x;
        this.ray.origin.z = p.z;
        this.ray.origin.y = top;
        const hit = this.game.world?.castRay(
          this.ray,
          65,
          true,
          RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        );
        target.height = hit ? top - hit.timeOfImpact : ground;
      }
      this.b.set(sideReach, target.height - this.parent.position.y + 0.08, depth);
      if (i < 2) this.a.set(side * 0.62, c.y - this.parent.position.y + 0.64, -3.3);
      else if (i < 4) this.a.set(side * 17, 14 + random(seed) * 11, depth * 0.32);
      else if (i === 4) this.a.set(-sideReach * 0.68, 2 + random(seed) * 4, depth * 0.61);
      else this.a.set(side * (0.5 + random(seed + 7) * 5), 9 + random(seed + 2) * 18, depth * 1.27);
      const span = this.a.distanceTo(this.b),
        hue = random(seed + 3);
      const path = this.path;
      for (let j = 0; j <= 24; j++) {
        const t = j / 24,
          env = Math.sin(t * Math.PI);
        const w = span * env;
        const split = seed + j * 1.46;
        path[j].lerpVectors(this.a, this.b, t);
        path[j].x += w * (0.083 * Math.sin(11 * t + seed) + 0.086 * (random(split) - 0.5));
        path[j].y +=
          w * ((i < 2 ? 0.13 : 0.07) + 0.125 * (random(split + 9) - 0.5) + 0.045 * Math.sin(t * 14 + seed));
        path[j].z += w * (0.13 * Math.sin(6 * t + seed) + 0.125 * (random(split + 6) - 0.5));
        if (j) this.line(path[j - 1], path[j], 1.32 - 0.37 * t, energy, hue);
      }
      for (let fork = 0; fork < 3; fork++) {
        const s = seed + fork * 16.86,
          root = 3 + Math.floor(15 * random(s + 5));
        this.last.copy(path[root]);
        for (let j = 1; j <= 7; j++) {
          this.a.copy(this.last);
          this.last.x += span * (random(s) - 0.5 + (random(s + j) - 0.5) * 0.8) * 0.08;
          this.last.y -= span * (0.017 + 0.048 * random(s + 4 + j));
          this.last.z += span * (random(s + 1) - 0.5 + random(s + 8 + j) - 0.5) * 0.086;
          this.line(this.a, this.last, 0.69 - 0.058 * j, energy * 0.86, hue);
        }
      }
      attrs.position.setXYZ(hits, this.b.x, this.b.y, this.b.z);
      attrs.spark.setXYZ(hits++, energy, phase, seed);
      for (let j = 0; j < 6; j++) {
        const angle = seed + j * 2.4;
        this.a.copy(this.b);
        this.a.x += Math.sin(angle) * (0.12 + phase * 1.1);
        this.a.y += (0.19 + 1.65 * phase) * (1.4 * random(seed + j));
        this.a.z += Math.cos(angle) * (0.12 + phase * 0.94);
        this.line(this.b, this.a, 0.41, energy, hue);
      }
    }
    this.glints.geometry.setDrawRange(0, hits);
    attrs.position.needsUpdate = attrs.spark.needsUpdate = true;
    const g = this.strip.geometry;
    g.instanceCount = this.next;
    g.attributes.origin.needsUpdate = g.attributes.destination.needsUpdate = g.attributes.style.needsUpdate = true;
  }
}
