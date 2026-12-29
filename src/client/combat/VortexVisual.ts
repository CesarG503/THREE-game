import * as T from 'three';
import { FLIGHT_MS, vortexPoint, type Vortex } from '../../../server/shared/vortex';
import { shardTemplate } from '../magic/RiftFracture';
import type { Break } from '../magic/RiftStructures';

export const loadArt = () =>
  Promise.all([
    import('./vendor/black-hole.js'),
    import('./vendor/rolling-fireburst.js'),
    import('./vendor/impact-frame.js'),
    import('./vendor/impact-frame-2.js'),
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
  private root = new T.Group();
  private hole: ReturnType<Art[0]['default']>;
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
    scene: T.Scene,
    v: Vortex,
  ) {
    this.size = v.radius * 0.161;
    this.hole = art[0].default({ size: this.size, detail: 0.82, density: 0.58, color: '#ffbf79' });
    this.hole.group.rotation.z = -0.11;
    this.hole.group.traverse((o: T.Object3D) => (o.frustumCulled = false));
    this.rubble.frustumCulled = false;
    this.rubble.count = 0;
    this.root.userData.ignorePlacementRaycast = true;
    this.root.add(this.rubble);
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
    this.root.name = 'Vórtice astral';
    this.root.add(this.hole.group, this.rocks, this.arcs, this.light, this.glow);
    this.root.traverse(unpickable);
    scene.add(this.root);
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
  update(v: Vortex, now: number) {
    const s = (now - v.stamp) * 0.001,
      travel = (now - v.launch) * 0.001,
      after = travel - FLIGHT_MS * 0.001;
    const t = this.point.copy(vortexPoint(v, now)),
      radius = v.radius;
    const growth = T.MathUtils.smoothstep(s, 0, 0.65) * (1 - T.MathUtils.smoothstep(after, -0.17, 0.02));
    const live = after < 0,
      flash = Math.exp(-Math.abs(after) * 4);
    this.hole.group.visible = live;
    this.light.position.copy(t);
    this.light.intensity = live ? growth * (75 + 15 * Math.sin(s * 18)) : 800 * flash;
    this.glow.position.copy(t);
    this.glow.scale.setScalar(radius * (live ? 1.12 * growth : 1.55 + Math.min(1, after) * 3));
    this.glow.material.opacity = live ? 0.69 + 0.16 * Math.cos(s * 9) : flash;
    if (live) {
      const group = this.hole.group;
      group.scale.setScalar(1 - T.MathUtils.smoothstep(after, -0.17, 0) * 0.96);
      group.position
        .set(0, -1.5 * this.size * group.scale.x, 0)
        .applyQuaternion(group.quaternion)
        .add(t);
      this.hole.update(Math.max(0, s - this.hole.elapsed));
      this.light.position.y -= 2;
    } else {
      if (!this.burst) {
        this.burst = this.art[1].default({ size: Math.min(4, radius * 0.28), speed: 1 });
        this.burst.group.traverse(unpickable);
        this.burst.group.scale.setScalar(1.9);
        this.burst.group.position.copy(t);
        this.root.add(this.burst.group);
      }
      this.burst.update(Math.max(0, after - this.burst.elapsed));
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
    this.rocks.visible = after < 1.5;
    if (this.rocks.visible) {
      const count = this.rocks.count;
      for (let i = 0; i < count; i++) {
        const f = seed(i),
          p = (s * (0.48 + 0.48 * f) + seed(i + 63)) % 1;
        const eject = after >= 0;
        const a = TAU * f + (eject ? 0 : 3.8 * p * p + s * 0.33);
        const r = radius * (0.23 + 0.56 * seed(i + 38)) * (eject ? after * 2.6 : 1 - p * p);
        const lift = eject
          ? after * (8 + seed(i + 111) * 11) - 14 * after * after
          : (v.origin.y - t.y + 0.15) * (1 - p) + Math.sin(Math.PI * p) * f * 3;
        scratch.position.set(Math.cos(a) * r, lift, Math.sin(a) * r).add(t);
        scratch.rotation.set(f + s * (1 + 4 * f), a, s * (1 + f * 3));
        const size = (0.055 + 0.42 * f * f) * (eject ? 1 - after / 1.5 : growth * Math.sin(Math.PI * p));
        scratch.scale.set(size, size * (0.5 + 0.6 * f), size * 1.27);
        scratch.updateMatrix();
        this.rocks.setMatrixAt(i, scratch.matrix);
      }
      this.rocks.instanceMatrix.needsUpdate = true;
    }
    this.arcs.visible = live;
    if (!live) return;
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
    this.hole.dispose();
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
