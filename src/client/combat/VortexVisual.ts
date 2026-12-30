import { DescentWarmup, primeScene } from './DescentWarmup';
import { VortexCracks } from './VortexCracks';
import { VortexBlast, type EmberPool } from './VortexBlast';
import * as T from 'three';
import { landingTime, blastTime, crackStage, vortexPoint, type Vortex } from '../../../server/shared/vortex';
import { shardTemplate } from '../magic/RiftFracture';
import type { Break } from '../magic/RiftStructures';

export const loadArt = () =>
  Promise.all([
    import('./vendor/black-hole.js'),
    import('./vendor/rolling-fireburst.js'),
    import('./vendor/impact-frame.js'),
    import('./vendor/impact-frame-2.js'),
    import('./vendor/fire-god-sword.js'),
  ]);
export type Art = Awaited<ReturnType<typeof loadArt>>;
function unpickable(o: T.Object3D) {
  o.userData.ignorePlacementRaycast = true;
  o.raycast = () => {};
}
const TAU = Math.PI * 2;
const seed = (i: number) => T.MathUtils.euclideanModulo(Math.sin(i * 342.17 + 21.61) * 2328.14, 1);
const scratch = new T.Object3D();
const white = new T.Color();
const bands = [0x49373b, 0xaa7656, 0x664442, 0x302125, 0x916549];

type Fragment = {
  mesh: T.Mesh;
  start: T.Vector3;
  scale: T.Vector3;
  time: number;
  spin: number;
  rotation: T.Euler;
};

// The same positions drive the horizon, the ribbon discharges and debris.
// Fragments borrow geometry and materials. They never become gameplay bodies.
export class VortexVisual {
  private blast?: VortexBlast;
  private cracks = new VortexCracks();
  private heights = new Float32Array(96);
  private cycles = new Int32Array(96).fill(-1);
  private root = new T.Group();
  private sword?: ReturnType<Art[4]['default']>;
  private hole?: ReturnType<Art[0]['default']>;
  private burst?: ReturnType<Art[1]['default']>;
  private rubble = new T.InstancedMesh(
    shardTemplate(true),
    new T.MeshStandardMaterial({ roughness: 0.88, flatShading: true }),
    96,
  );
  private rocks = new T.InstancedMesh(
    new T.DodecahedronGeometry(1, 0),
    new T.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }),
    96,
  );
  private light = new T.PointLight(0xffad5e, 0, 21, 1.8);
  private arcs = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: 0xffe6ac,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  private glow = new T.Sprite(
    new T.SpriteMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      color: 0xffcf89,
    }),
  );
  private fragments: Fragment[] = [];
  readonly point = new T.Vector3();
  private size: number;
  constructor(
    private art: Art,
    private game: any,
    v: Vortex | number,
    private pool: EmberPool,
  ) {
    // A numeric radius reserves one detached instance for the next cast.
    this.size = Math.min(3.5, (typeof v === 'number' ? v : v.radius) * 0.161);
    if (typeof v !== 'number' && v.descent) {
      this.sword = art[4].default({ size: v.descent.scale, blastScale: Math.min(2, v.radius / 16) });
      const group = this.sword.group;
      group.position.copy(v.origin);
      group.rotation.y = Math.atan2(v.dx, v.dz);
      this.root.add(group);
      this.sword.seek(0.001);
      group.traverse((o: T.Object3D) => {
        if ((o as T.Light).isLight) o.visible = false;
      });
    } else if (typeof v === 'number' || !v.pillar) {
      this.hole = art[0].default({ size: this.size, detail: 0.82, density: 0.58, color: '#ffbf79' });
      this.hole.group.rotation.z = -0.11;
      this.hole.group.traverse((o: T.Object3D) => (o.frustumCulled = false));
      this.root.add(this.hole.group);
    }
    this.rubble.frustumCulled = false;
    this.rubble.count = 0;
    this.root.userData.ignorePlacementRaycast = true;
    this.root.add(this.rubble, this.cracks.mesh);
    this.rocks.frustumCulled = this.arcs.frustumCulled = false;
    for (let i = 0; i < this.rocks.count; i++)
      this.rocks.setColorAt(i, white.setHex(bands[i % bands.length]!));
    this.arcs.geometry.setAttribute(
      'position',
      new T.BufferAttribute(new Float32Array(8 * 22 * 6), 3).setUsage(T.DynamicDrawUsage),
    );
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!,
      grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, '#ffffff00');
    grad.addColorStop(0.24, '#ffffff00');
    grad.addColorStop(0.315, '#ffffffc5');
    grad.addColorStop(0.48, '#ffffff38');
    grad.addColorStop(1, '#ffffff00');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    this.glow.material.map = new T.CanvasTexture(canvas);
    this.glow.renderOrder = 6;
    this.root.name = this.sword ? 'Fire God Sword Descent' : this.hole ? 'Vórtice astral' : 'Hellfire Pillar';
    this.root.add(this.rocks, this.arcs, this.light, this.glow);
    this.root.traverse(unpickable);
    if (typeof v !== 'number') this.attach();
  }
  attach() {
    this.game.sceneManager.scene.add(this.root);
    return this;
  }
  *prime(markers: T.Object3D[], input: T.WebGLRenderTarget) {
    const { renderer, scene, camera } = this.game.sceneManager;
    // Post-processing and reflections render to a linear target. The
    // display shader alone cannot be reused there, even for the same mesh.
    const extras = [this.root, ...markers];
    yield* primeScene(renderer, scene, camera, extras, input);
    yield* primeScene(renderer, scene, camera, extras);
  }
  absorb(parts: Break[], now: number) {
    for (const part of parts) {
      if (this.fragments.length >= 24) break;
      const obj = part.object;
      obj.updateWorldMatrix(true, true);
      let added = 0;
      obj.traverse((o: any) => {
        if (
          added >= 3 ||
          this.fragments.length >= 24 ||
          !o.isMesh ||
          o.isInstancedMesh ||
          o.isSkinnedMesh ||
          o.geometry.attributes.position?.count > 12000
        )
          return;
        const mat = Array.isArray(o.material) ? o.material[0] : o.material;
        if (!mat || mat.opacity === 0 || !mat.visible) return;
        const mesh = new T.Mesh(o.geometry, o.material);
        o.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
        const dim = part.bounds.getSize(new T.Vector3()).length();
        mesh.scale.multiplyScalar(Math.min(1, 6 / Math.max(0.01, dim)));
        unpickable(mesh);
        this.root.add(mesh);
        added++;
        this.fragments.push({
          mesh,
          start: mesh.position.clone(),
          scale: mesh.scale.clone(),
          spin: seed(this.fragments.length) * TAU,
          rotation: mesh.rotation.clone(),
          time: now,
        });
      });
    }
  }
  private makeBurst(radius: number) {
    const burst = this.art[1].default({ size: Math.min(4, radius * 0.28), speed: 1 });
    burst.group.traverse(unpickable);
    burst.group.scale.setScalar(1.9);
    return burst;
  }
  private warm?: DescentWarmup;
  prepareOverlay(fx: ReturnType<Art[3]['default']>) {
    this.warm?.overlay(fx, this.game);
  }
  update(v: Vortex, now: number) {
    const s = (now - v.stamp) * 0.001,
      travel = (now - v.launch) * 0.001,
      after = (now - blastTime(v)) * 0.001;
    const compression = T.MathUtils.smoothstep(after, -Math.max(0.15, v.options.pause), 0);
    const t = this.point.copy(vortexPoint(v, now)),
      radius = v.radius;
    const growth = T.MathUtils.smoothstep(s, 0, 0.65) * (1 - T.MathUtils.smoothstep(after, -0.17, 0.02));
    const live = after < 0,
      flash = Math.exp(-Math.abs(after) * 4);
    if (live && after < -0.2 && s > 0.24 && this.game.sceneManager.renderer?.compile) {
      this.warm ??= new DescentWarmup(
        this.game,
        v,
        () => (this.burst ??= this.makeBurst(v.radius)).group,
        () => (this.blast ??= new VortexBlast(this.pool, v)).root,
        this.root,
      );
      this.warm.step();
    }
    if (this.hole) this.hole.group.visible = live;
    if (this.sword && v.descent && !this.sword.finished) {
      this.sword.group.position.copy(v.origin);
      const impact = landingTime(v),
        blast = blastTime(v);
      const seconds =
        now < impact
          ? (6.25 * (now - v.stamp)) / v.descent.duration
          : now < blast
            ? 6.25 + (2 * (now - impact)) / (blast - impact)
            : 8.25 + after * 2.1;
      this.sword.seek(seconds, this.game.sceneManager.camera);
    }
    this.light.position.copy(t);
    this.light.color.setHex(after >= 0 && after < 0.18 ? 0xfff9ec : 0xffad5e);
    this.light.intensity = live
      ? growth * (72 + compression * 350 + 15 * Math.sin(s * 18))
      : 1000 * flash + T.MathUtils.smoothstep(v.options.fire - after, 0, 1) * (50 + 10 * Math.sin(s * 15));
    this.glow.position.copy(t);
    const framing =
      v.owner === (this.game.networkManager?.playerId ?? 'self')
        ? 0.5 + 0.5 * T.MathUtils.smoothstep(travel, 0, 0.42)
        : 1;
    this.glow.scale.setScalar(radius * (live ? framing * 1.12 * growth : 1.55 + Math.min(1, after) * 3));
    this.glow.material.opacity = v.descent && live ? 0 : live ? 0.69 + 0.16 * Math.cos(s * 9) : flash;
    if (live && this.hole) {
      const group = this.hole.group;
      group.scale.setScalar(
        framing * (1 - 0.62 * compression) * (1 - T.MathUtils.smoothstep(after, -0.12, 0) * 0.96),
      );
      group.position
        .set(0, -1.5 * this.size * group.scale.x, 0)
        .applyQuaternion(group.quaternion)
        .add(t);
      this.hole.update(Math.max(0, s - this.hole.elapsed));
      this.light.position.y -= 2;
    } else if (!live) {
      this.blast ??= new VortexBlast(this.pool, v);
      if (!this.blast.root.parent) this.blast.start(this.root, v, t, this.game, after);
      this.blast.update(after);
      if (!this.burst?.group.parent && after < 1.75) {
        this.burst ??= this.makeBurst(radius);
        this.burst.group.position.copy(t);
        this.root.add(this.burst.group);
      }
      if (this.burst) {
        this.burst.group.visible = after < 2;
        if (after < 2) this.burst.update(Math.max(0, after - this.burst.elapsed));
      }
    }
    this.rubble.count = 0;
    for (let i = this.fragments.length - 1; i >= 0; i--) {
      const f = this.fragments[i]!,
        p = Math.min(1, (now - f.time) / 880);
      if (p >= 1) {
        f.mesh.removeFromParent();
        this.fragments.splice(i, 1);
        continue;
      }
      f.mesh.position.copy(f.start).lerp(t, p * p);
      f.mesh.position.y += Math.sin(p * Math.PI) * 4;
      f.mesh.position.x += Math.cos(f.spin + p * 6) * Math.sin(p * Math.PI) * 2;
      f.mesh.position.z += Math.sin(f.spin + p * 6) * Math.sin(p * Math.PI) * 2;
      f.mesh.rotation.x = f.rotation.x + p * 2;
      f.mesh.rotation.y = f.rotation.y + p * 4;
      // First lift the intact surface, then split it into four material-tinted
      // Voronoi shells. A single draw call covers up to 24 simultaneous breaks.
      const split = T.MathUtils.smoothstep(p, 0.09, 0.38);
      f.mesh.scale.copy(f.scale).multiplyScalar(1 - split);
      f.mesh.visible = split < 1;
      const material = Array.isArray(f.mesh.material) ? f.mesh.material[0] : f.mesh.material;
      for (let k = 0; k < 4; k++) {
        const a = f.spin + k * 1.57 + p * 5,
          extent = (1 - p) * split;
        scratch.position.copy(f.mesh.position);
        scratch.position.x += Math.cos(a) * extent * 2;
        scratch.position.z += Math.sin(a) * extent * 2;
        scratch.position.y += Math.cos(a * 2) * extent;
        scratch.rotation.set(a * 0.7, a + p, k + p * 4);
        scratch.scale.set(1.3, 0.8, 0.95).multiplyScalar(extent * (1 + 0.3 * Math.cos(k)));
        scratch.updateMatrix();
        const index = this.rubble.count++;
        this.rubble.setMatrixAt(index, scratch.matrix);
        this.rubble.setColorAt(index, (material as T.MeshStandardMaterial)?.color ?? white.setHex(0x8d6962));
      }
    }
    if (this.rubble.count) {
      this.rubble.instanceMatrix.needsUpdate = true;
      this.rubble.instanceColor!.needsUpdate = true;
    }
    this.cracks.mesh.visible = false;
    this.rocks.visible = after < 1.5 && (!!this.hole || !live);
    if (this.rocks.visible) {
      const stage = crackStage(v, now);
      const ring = v.options.ground * (travel > 0 ? 1 : [0.37, 0.48, 0.76, 1][stage]!);
      this.cracks.update(v, s, travel > 0 ? -1 : stage, ring, this.game);
      const count = this.rocks.count;
      for (let i = 0; i < count; i++) {
        const f = seed(i),
          slab = i < 22,
          eject = after >= 0;
        // Start on the lip, prise a tilted slab out, orbit, and finally
        // collapse it into the core. A new slab reuses the same instance.
        const age = s * (0.39 + 0.45 * f) + seed(i + 63),
          u = age % 1;
        const p = eject ? 0 : Math.min(1, u + compression * 0.62);
        const pull = p * p * (2 - p);
        const a = TAU * f + (eject ? 0 : 4.7 * pull + s * 0.12);
        const r = eject
          ? radius * (0.23 + 0.56 * seed(i + 38)) * after * 2.3
          : ring * (0.88 + 0.18 * seed(i + 38)) * (1 - pull);
        if (!eject && this.cycles[i] !== Math.floor(age)) {
          this.cycles[i] = Math.floor(age);
          this.heights[i] = this.game.rifts.surfaceY(t.x + Math.cos(a) * r, t.z + Math.sin(a) * r);
        }
        const lift = eject
          ? after * (8 + seed(i + 111) * 11) - 14 * after * after
          : (this.heights[i] - t.y - 0.18) * (1 - pull) + Math.sin(Math.PI * p) * (1.3 + f * 4.6);
        scratch.position.set(Math.cos(a) * r, lift, Math.sin(a) * r).add(t);
        scratch.rotation.set(f * 0.3 + p * 4, a, s * (slab ? 0.1 : 0.9) + p * 3);
        const size =
          (slab ? 0.62 + 1.08 * f : 0.07 + 0.42 * f * f) *
          (eject
            ? 1 - after / 1.5
            : growth * T.MathUtils.smoothstep(p, 0, 0.14) * (1 - T.MathUtils.smoothstep(p, 0.56, 1)));
        scratch.scale.set(size, size * (slab ? 0.27 + 0.12 * f : 0.5 + 0.6 * f), size * 1.27);
        scratch.updateMatrix();
        this.rocks.setMatrixAt(i, scratch.matrix);
      }
      this.rocks.instanceMatrix.needsUpdate = true;
    }
    this.arcs.visible = live && !!this.hole;
    if (!this.arcs.visible) return;
    const pos = this.arcs.geometry.getAttribute('position') as T.BufferAttribute;
    let j = 0;
    for (let i = 0; i < 8; i++) {
      let x = t.x,
        y = t.y - this.size * 0.46 * growth,
        z = t.z;
      const tick = Math.floor(s * 11 + i * 0.3),
        a = i * 2.4 + tick * 0.43,
        r = (i < 2 ? 0.12 : 0.55 + 0.32 * seed(tick + i)) * radius;
      for (let k = 1; k <= 22; k++) {
        pos.setXYZ(j++, x, y, z);
        const p = k / 22,
          u = Math.sin(Math.PI * p),
          noise = seed(tick * 111 + i * 33 + k) - 0.5;
        x = t.x + Math.cos(a + u * 0.45) * p * r + noise * u;
        y =
          T.MathUtils.lerp(t.y - this.size * 0.46 * growth, v.origin.y, p) + u * (noise + 0.7 * Math.sin(a));
        z = t.z + Math.sin(a + u * 0.45) * p * r + u * (seed(k + tick) - 0.5);
        pos.setXYZ(j++, x, y, z);
      }
    }
    pos.needsUpdate = true;
    this.arcs.material.opacity = 0.55 * growth;
  }
  dispose() {
    this.root.removeFromParent();
    this.cracks.dispose();
    this.warm?.dispose();
    this.blast?.dispose();
    this.hole?.dispose();
    this.sword?.dispose();
    this.burst?.dispose();
    this.rubble.dispose();
    this.rubble.material.dispose();
    this.rubble.geometry.dispose();
    this.rocks.dispose();
    this.rocks.geometry.dispose();
    this.rocks.material.dispose();
    this.glow.material.map?.dispose();
    this.glow.material.dispose();
    this.arcs.geometry.dispose();
    this.arcs.material.dispose();
  }
}
