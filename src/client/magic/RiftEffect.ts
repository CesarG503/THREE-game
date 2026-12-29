import * as T from 'three';
import { riftPoint, riftStart, RIFT_IMPACT_MS, type RiftCast } from '../../../server/shared/rift';
import { SpellLightning, energyHelix } from './lightning/SpellLightning';
import { RiftStorm } from './lightning/RiftStorm';
import { RiftRidge } from './RiftRidge';
import { tear } from './RiftShaders';

const smooth = (v: number, a: number, b: number) => T.MathUtils.smoothstep(v, a, b);
const rand = (n: number) => {
  const a = Math.sin(n * 329.68 + 47.02) * 34561.1;
  return a - Math.floor(a);
};
const impact = RIFT_IMPACT_MS / 1000;
const count = 200;

// Local X runs across the fault, +Z down it. Distances are metres.
export class RiftEffect {
  readonly ridge = new RiftRidge();
  readonly group = new T.Group();
  private slit = tear();
  private arcs = new SpellLightning(this.group, 4, { radius: 0.047 });
  private storm: RiftStorm;
  private filament = energyHelix();
  private ring = new T.Mesh(
    new T.RingGeometry(0.962, 1, 96),
    new T.MeshBasicMaterial({
      color: 0xffdda0,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  // Hinged wedges turn about the outer edge of each bank. All 24 share one draw call.
  private banks = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1, 5, 3, 4).translate(0.5, -0.5, 0),
    new T.MeshStandardMaterial({ flatShading: true, vertexColors: true, roughness: 0.98 }),
    24,
  );
  private stones = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    new T.MeshStandardMaterial({ flatShading: true, roughness: 0.92 }),
    count,
  );
  private shards = new T.InstancedMesh(
    new T.TetrahedronGeometry(1),
    new T.MeshBasicMaterial({ color: 0xc5f4ff, wireframe: true, transparent: true, depthWrite: false }),
    36,
  );
  private dust = new T.Points(
    new T.BufferGeometry(),
    new T.ShaderMaterial({
      uniforms: { age: { value: 0 }, opacity: { value: 1 } },
      vertexShader: `attribute vec3 motion;uniform float age;varying float heat;void main(){
      float t=max(0.,age);vec3 p=position+motion*t;
      p.y+=age<0.?sin(position.z*3.+age*5.)*.45:-7.2*t*t;
      vec4 eye=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*eye;
      heat=fract(motion.y*12.1);gl_PointSize=clamp((heat>.78?240.:24.)/max(1.,-eye.z),1.,65.);
    }`,
      fragmentShader: `uniform float opacity,age;varying float heat;void main(){
      float r=length(gl_PointCoord-.5)*2.;float a=1.-smoothstep(.05,1.,r);
      vec3 col=mix(vec3(.41,.82,1.),vec3(1.,.45,.065),step(.0,age));
      if(heat>.78)col=vec3(.66,.49,.32);
      gl_FragColor=vec4(col,a*opacity*(heat>.78?.17:.97));
      #include <colorspace_fragment>
    }`,
      transparent: true,
      depthWrite: false,
    }),
  );
  private flash = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { hot: { value: 0 }, power: { value: 0 } },
      vertexShader:
        'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;uniform float hot,power;void main(){
      float l=length(v);float theta=atan(v.y+.00001,v.x+.00001);
      float radius=.34+.023*sin(theta*19.)+.017*cos(theta*47.);
      float light=exp(-5.*l)+.62*exp(-62.*abs(l-radius))+exp(-125.*abs(v.y+v.x*.12))*.78;
      vec3 hue=mix(vec3(.16,.72,1.),vec3(1.,.58,.12),hot);
      gl_FragColor=vec4(hue,power*light*(1.-smoothstep(.55,1.,l)));
    }`,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  private sparks = new T.Points(
    new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([-0.62, 0, 0, 0.62, 0, 0], 3)),
    new T.ShaderMaterial({
      uniforms: { strength: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `void main(){vec4 eye=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(470./max(1.,-eye.z),4.,145.);}`,
      fragmentShader: `uniform float strength;void main(){
        vec2 d=gl_PointCoord-.5;float r=length(d);
        float a=exp(-r*8.)*1.75+exp(-abs(d.x*d.y)*450.)*.34;
        gl_FragColor=vec4(.66,.93,1.,strength*a*(1.-smoothstep(.26,.5,r)));}`,
    }),
  );
  private dummy = new T.Object3D();
  private center = new T.Vector3();
  private heights = new Float32Array(count);
  private angle = new T.Quaternion();
  private bankLevels = new Float32Array(24);
  private lastBankSample = -Infinity;
  private placed = false;
  private aiming = false;
  constructor(private g: any) {
    this.group.name = 'RIFT · ruptura';
    this.storm = new RiftStorm(this.group, g);

    this.flash.renderOrder = 6;
    this.group.add(
      this.ridge.mesh,
      this.slit,
      this.filament,
      this.ring,
      this.banks,
      this.stones,
      this.shards,
      this.dust,
      this.flash,
      this.sparks,
    );
    this.group.traverse((o) => {
      o.userData.ignorePlacementRaycast = true;
      o.raycast = () => {};
      o.frustumCulled = false;
    });
    const shape = this.banks.geometry;
    const p = shape.attributes.position,
      n = shape.attributes.normal;
    const colors = [];
    const terrain = g.proceduralTerrain?.settings;
    const top = new T.Color(
      terrain?.enabled ? (terrain.biome === 'desert' ? terrain.sandColor : terrain.grassColor) : 0x5a515b,
    );
    const side = new T.Color(terrain?.enabled ? terrain.dirtColor : 0x56423f);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const k = rand((x + 1) * 32 + y * 5 + z * 0.5);
      const color = n.getY(i) > 0.5 || y > -0.08 ? top : side;
      const intensity = (0.45 + 1.02 * k) * (1 + y * 0.62);
      colors.push(color.r * intensity, color.g * intensity, color.b * intensity);
      p.setXYZ(i, x * (0.92 + 0.15 * k), y + (k - 0.5) * 0.23, z + (k - 0.5) * 0.17);
    }
    shape.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    shape.computeVertexNormals();
    for (let i = 0; i < 24; i++) {
      const k = 0.8 + rand(i + 91) * 0.54;
      this.banks.setColorAt(i, new T.Color(k, k, k));
    }
    this.banks.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const palette = [0x352935, 0x715346, 0x9d7555, 0x382c24, 0x756052, 0x63402d, 0x55503d];
    for (let i = 0; i < count; i++) this.stones.setColorAt(i, new T.Color(palette[i % palette.length]));
    this.stones.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.shards.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.g.sceneManager.scene.add(this.group);
  }
  private place(c: RiftCast) {
    const floor = (d: number) => {
      const p = riftPoint(c, d),
        t = this.g.proceduralTerrain;
      if (!t?.settings.enabled) return 0;
      const s = t.field.sample(p.x, p.z);
      return s.height + s.fracture;
    };
    const x = riftPoint(c, 0);
    const base = floor(0);
    this.group.position.set(x.x, base, x.z);
    this.group.rotation.y = Math.atan2(c.dx, c.dz);
    this.angle.copy(this.group.quaternion).invert();
    const radius = Math.max(65, c.length * 1.9);
    this.slit.position.set(0, -0.6, 0);
    this.slit.scale.setScalar(radius);
    this.slit.rotation.z = c.tilt * 0.115;
    this.flash.position.set(0, 2.2, 5.5);
    this.ring.position.set(0, 1, 6);
    const roots = [],
      motion = [];
    for (let i = 0; i < count; i++) this.heights[i] = floor(rand(i + 8) * c.length) - base;
    for (let i = 0; i < 1300; i++) {
      const k = i % count;
      roots.push((rand(i + 14) - 0.5) * c.width, this.heights[k] + rand(i + 21) * 1.8, rand(k + 8) * c.length);
      motion.push((rand(i + 36) - 0.5) * 19, 3 + rand(i + 29) * 16, (rand(i + 48) - 0.5) * 16);
    }
    for (const [key, data] of [
      ['position', roots],
      ['motion', motion],
    ] as const) {
      const attr = this.dust.geometry.getAttribute(key);
      if (attr) {
        attr.array.set(data);
        attr.needsUpdate = true;
      } else this.dust.geometry.setAttribute(key, new T.Float32BufferAttribute(data, 3));
    }
    this.placed = true;
  }
  update(c: RiftCast, t: number, charge: number, now: number) {
    const holding = t < 0;
    if (!this.placed || (this.aiming && !holding)) {
      this.place(c);
      this.lastBankSample = -Infinity;
    }
    this.aiming = holding;
    if (holding) {
      const x = riftPoint(c, 0);
      this.group.position.set(
        x.x,
        this.g.proceduralTerrain?.settings.enabled ? this.g.proceduralTerrain.field.height(x.x, x.z) : 0,
        x.z,
      );
      this.group.rotation.y = Math.atan2(c.dx, c.dz);
      this.angle.copy(this.group.quaternion).invert();
      this.slit.rotation.z = c.tilt * 0.115;
    }
    // Refresh the samples at a bounded rate as the caster steers.
    if (!Number.isFinite(this.lastBankSample) || (holding && Math.abs(now - this.lastBankSample) > 0.1)) {
      this.lastBankSample = now;
      const terrain = this.g.proceduralTerrain;
      for (let i = 0; i < 24; i++) {
        const s = i % 2 === 0 ? -1 : 1,
          d = ((Math.floor(i / 2) + 0.5) * c.length) / 12;
        const p = riftPoint(c, d, -s * (c.width * 0.5 + 1.3));
        this.bankLevels[i] =
          (terrain?.settings.enabled ? terrain.field.height(p.x, p.z) : 0) - this.group.position.y;
      }
    }
    const elapsed = t - impact,
      force = Math.max(0, elapsed);
    const f = holding ? smooth(charge, 0, 1) : 1,
      burst = holding ? 0 : Math.exp(-Math.abs(elapsed) * 5.1);
    const fade = 1 - smooth(force, 1.6, 3.35);
    const uniforms = this.slit.material.uniforms;
    uniforms.clock.value = now;
    const opening = f * (1 - smooth(force, 1.1, 3.1));
    uniforms.charge.value = smooth(opening, 0, 0.23);
    this.slit.visible = opening > 0.001;
    uniforms.burst.value = burst;
    uniforms.opening.value = opening * (1 - 0.82 * burst);
    const sprite = this.flash;
    sprite.quaternion.copy(this.angle).multiply(this.g.sceneManager.camera.quaternion);
    sprite.scale.setScalar(1.3 + f * 1.4 + burst * 7.1);
    sprite.material.uniforms.hot.value = smooth(t, 0.19, 0.48);
    sprite.material.uniforms.power.value = (0.65 + burst * 1.94) * fade * (0.18 + c.flash * 0.009);
    this.ring.visible = elapsed > 0 && elapsed < 1.22;
    this.ring.quaternion.copy(sprite.quaternion);
    this.ring.scale.setScalar(0.5 + force * 22);
    this.ring.material.opacity = 0.66 * (1 - smooth(force, 0, 1.2));
    const arcPower =
      (c.lightning ?? 85) * 0.01 * (0.19 + 0.83 * f + 0.39 * burst) * (1 - smooth(force, 0.14, 1.18));
    this.storm.update(c, now, arcPower * 1.35);
    this.sparks.visible = arcPower > 0;
    this.sparks.position.set(0, c.y - this.group.position.y + 0.64, -riftStart + 0.3);
    this.sparks.material.uniforms.strength.value =
      arcPower * (0.74 + 0.13 * Math.sin(now * 22)) * (0.3 + 0.007 * c.flash);
    if (arcPower > 0) {
      for (let i = 0; i < 4; i++) {
        const side = i % 2 ? 1 : -1;
        const step = Math.floor((now + i * 0.73) * (3.25 + i * 0.47)) * 19.13;
        const depth = 4 + rand(step) * Math.min(20, c.length * 0.65);
        this.arcs.nodes[2 * i].copy(this.sparks.position).x = side * 0.62;
        this.arcs.nodes[2 * i + 1].set(
          side * (0.8 + rand(step + 3) * (i < 2 ? c.width * 0.68 : 6)),
          1 + (i < 2 ? 3 : 19) * (0.23 + rand(step + 7) * 0.87) * (0.34 + 0.66 * f) + force * 5,
          depth,
        );
      }
    }
    this.arcs.update(now, arcPower);
    this.filament.visible = force < 1.4;
    const helix = this.filament.material.uniforms;
    helix.clock.value = now;
    helix.age.value = elapsed;
    helix.lengthM.value = c.length;
    helix.power.value = f;
    const obj = this.dummy;
    this.ridge.update(
      c,
      this.g.proceduralTerrain,
      this.group.position.y,
      now,
      holding ? f : 1 - smooth(t, 0, impact),
    );
    this.banks.visible = !holding && force < 1.14 && f > 0.02;
    if (this.banks.visible) {
      for (let i = 0; i < 24; i++) {
        const s = i % 2 === 0 ? -1 : 1,
          d = ((Math.floor(i / 2) + 0.5) * c.length) / 12;
        const phase = smooth(f, 0.01, (d / c.length) * 0.7 + 0.26);
        const settle = smooth(force, 0.08 + (0.25 * d) / c.length, 0.72 + (0.4 * d) / c.length);
        const angle =
          smooth(t, 0, 0.24) *
          (0.54 + 0.18 * rand(79 + i) + c.tilt * s * 0.29 + 0.48 * burst) *
          phase *
          (1 - settle);
        obj.position.set(
          s * (c.width * 0.5 + 1.3 + force * 1.25),
          this.bankLevels[i] - 0.14 - settle * 2.8 + 0.34 * rand(i + 54) * phase,
          d,
        );
        obj.rotation.set((rand(i) - 0.5) * 0.39, s === 1 ? Math.PI : 0, angle, 'YXZ');
        obj.scale.set((c.width * 0.42 + 1.3) * (1 - settle), 1.65 + rand(i) * 1.15, (c.length / 12) * 0.985);
        obj.updateMatrix();
        this.banks.setMatrixAt(i, obj.matrix);
      }
      this.banks.instanceMatrix.needsUpdate = true;
      obj.rotation.order = 'XYZ';
    }
    this.stones.count = holding ? 60 : force > 2.7 ? 0 : count;
    for (let i = 0; i < this.stones.count; i++) {
      const side = i % 2 ? -1 : 1,
        d = rand(i + 8) * c.length;
      const a = Math.max(0, force - (0.22 * d) / c.length);
      const r = rand(i + 24),
        s = 0.06 + 0.62 * r * r;
      const h = this.heights[i] + (0.42 + 0.46 * rand(i + 5)) * f + Math.sin(now * 3 + i) * 0.14;
      const lift = (4 + rand(i + 18) * 12) * (1 + 0.27 * c.tilt * side) * a - 7.7 * a * a;
      obj.position.set(
        side * ((0.13 + rand(i + 4) * 0.37) * c.width + a * (2 + rand(i + 51) * 6)),
        h + lift,
        d + (rand(i + 6) - 0.5) * a * 8,
      );
      obj.rotation.set(r * 12 + a * 4, i + a * side * 3, r - a * 3);
      const k = s * (holding ? 0.5 : 1) * Math.max(0.15, f) * (1 - smooth(a, 1.7, 2.4));
      obj.scale.set(k * 1.2, k * 0.83, k);
      obj.updateMatrix();
      this.stones.setMatrixAt(i, obj.matrix);
    }
    this.stones.instanceMatrix.needsUpdate = true;
    this.shards.visible = fade > 0;
    for (let i = 0; i < 36; i++) {
      const f0 = rand(i + 57),
        s = (0.18 + rand(i + 14) * 0.78) * fade * f;
      obj.position.set(
        (i % 2 ? -1 : 1) * (f0 * 4 + 1 + force * 4),
        1.6 + rand(i + 7) * 12 + force * 3,
        4 + rand(i + 100) * 11,
      );
      obj.rotation.set(i * 0.76 + now * 0.21, i, i + now * 0.33);
      obj.scale.set(s, s * 2.2, s * 0.36);
      obj.updateMatrix();
      this.shards.setMatrixAt(i, obj.matrix);
    }
    this.shards.instanceMatrix.needsUpdate = true;
    this.shards.material.opacity = 0.64 * fade;
    this.dust.material.uniforms.age.value = elapsed;
    this.dust.material.uniforms.opacity.value = (holding ? 0.47 : 1) * fade;
    return this.center.copy(sprite.position).applyQuaternion(this.group.quaternion).add(this.group.position);
  }
  dispose() {
    this.arcs.dispose();
    this.group.removeFromParent();
    for (const m of this.group.children as T.Mesh[]) {
      m.geometry.dispose();
      (m.material as T.Material).dispose();
      if (m instanceof T.InstancedMesh) m.dispose();
    }
  }
}
