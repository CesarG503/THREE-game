import * as T from 'three';
import { artEnd, type Art, type ArtName } from '../../../server/shared/bladeArts';
import type { BladeCue } from '../../../server/shared/sword';

const sources = {
  flying: () => import('./vendor/grand-flying-slash.js'),
  wave: () => import('./vendor/energy-sword-wave.js'),
  pillar: () => import('./vendor/hellfire-pillar.js'),
};
type Fx = {
  group: T.Group;
  dispose(): void;
  update(delta: number): void;
  reset(patch?: object): void;
  setOptions?(options: object): void;
};
type Entry = { fx: Fx; name: ArtName; cue: BladeCue; elapsed: number; end: number; burst?: Landing };
// The ring and all of the blue shards take two draw calls, independent of target count.
class Landing {
  group = new T.Group();
  private ring = new T.Mesh(
    new T.RingGeometry(0.955, 1, 72),
    new T.MeshBasicMaterial({
      color: 0xbfffff,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  private pieces = new T.InstancedMesh(
    new T.OctahedronGeometry(),
    new T.MeshBasicMaterial({
      color: 0x65dcff,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    44,
  );
  private obj = new T.Object3D();
  constructor() {
    this.ring.rotation.x = -Math.PI / 2;
    this.pieces.frustumCulled = false;
    this.group.add(this.ring, this.pieces);
  }
  sample(t: number, radius: number) {
    const u = Math.min(1, Math.max(0, t / 610));
    this.group.visible = u < 1;
    if (u >= 1) return;
    this.ring.scale.setScalar(radius * (1 - (1 - u) ** 4));
    this.ring.position.y = 0.08 + u * 0.25;
    this.ring.material.opacity = (1 - u) ** 2;
    this.pieces.material.opacity = 1 - u * u;
    const o = this.obj;
    for (let i = 0; i < this.pieces.count; i++) {
      const a = i * 2.4,
        k = ((i * 17) % 43) / 43,
        r = radius * (0.22 + 0.85 * k) * Math.sqrt(u);
      o.position.set(Math.cos(a) * r, 0.1 + u * (1 - u) * (2.5 + 8 * k), Math.sin(a) * r);
      o.scale.set(0.035, 0.2 + k * 0.5, 0.035);
      o.rotation.set(a + u * 3, 0, a - u * 4);
      o.updateMatrix();
      this.pieces.setMatrixAt(i, o.matrix);
    }
    this.pieces.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.group.removeFromParent();
    for (const m of [this.pieces, this.ring]) {
      m.material.dispose();
      m.geometry.dispose();
    }
    this.pieces.dispose();
  }
}

export class ArtEffects {
  private pool: Entry[] = [];
  private loaders = new Map<ArtName, Promise<(opts: object) => Fx>>();
  private epoch = 0;
  constructor(
    private g: any,
    private hit: (p: T.Vector3, time: number, angle: number) => void,
  ) {}
  preload(name: ArtName) {
    let loader = this.loaders.get(name);
    if (!loader) {
      loader = sources[name]().then((module) => module.default);
      this.loaders.set(name, loader);
    }
    return loader;
  }
  private cancelled = new WeakSet<BladeCue>();
  private waiting = new Map<string, BladeCue>();
  stop(id: string) {
    const c = this.waiting.get(id);
    if (c) this.cancelled.add(c);
    for (const e of this.pool)
      if (e.cue.id === id) {
        e.fx.group.removeFromParent();
        e.burst?.group.removeFromParent();
      }
  }
  play(c: BladeCue) {
    if (this.waiting.has(c.id) || this.pool.some((e) => e.cue.id === c.id && e.fx.group.parent)) return;
    this.waiting.set(c.id, c);
    const a = c.art!;
    const epoch = this.epoch;
    void this.preload(a.kind)
      .then((create) => {
        const now = this.g.networkManager?.serverNow?.() ?? Date.now();
        if (
          this.cancelled.has(c) ||
          epoch !== this.epoch ||
          document.hidden ||
          now - c.stamp > artEnd(a) + 300
        )
          return;
        const p = new T.Vector3().copy(a.kind === 'flying' ? c.origin : a.target);
        if (this.g.sceneManager.camera.position.distanceToSquared(p) > 110 ** 2) return;
        const same = this.pool.filter((e) => e.name === a.kind);
        let e = same.find((e) => !e.fx.group.parent);
        if (!e && same.length >= (a.kind === 'flying' ? 5 : 2))
          e = same.reduce((x, y) => (x.end < y.end ? x : y));
        if (!e) {
          const fx = create({ quality: 'low', detail: 0.66, density: 0.42 });
          // Initialize lazy geometry once and leave lighting to the shared world pass.
          fx.update(0.001);
          const burst = a.kind === 'wave' ? new Landing() : undefined;
          for (const root of [fx.group, burst?.group])
            root?.traverse((o) => {
              o.userData.ignorePlacementRaycast = true;
              o.raycast = () => {};
              if ((o as T.Light).isLight) o.visible = false;
            });
          e = { name: a.kind, fx, cue: c, elapsed: 0, end: 0, burst };
          this.pool.push(e);
        }
        const { fx, burst } = e;
        e.cue = c;
        e.elapsed = 0;
        e.end =
          c.stamp + artEnd(a) + (a.kind === 'flying' ? 320 : a.kind === 'wave' ? a.o.travel * 0.17 : 180);
        const group = fx.group;
        group.scale.setScalar(1);
        group.rotation.set(0, Math.atan2(c.dx, c.dz), 0, 'YXZ');
        if (a.kind === 'flying') {
          fx.reset({
            slashRadius: a.o.radius,
            slashHeight: 1.05,
            travelDistance: a.distance,
            flightMode: 'linear',
            flightDuration: Math.max(0.2, ((a.distance / a.o.range) * a.o.travel) / 1000 - 0.072),
            autoImpact: false,
            slashTiltDeg: [-19, 19, 0][c.step - 1],
            slashPitchDeg: 0,
            intensity: c.step === 3 ? 1.46 : 1,
            colorPrimary: c.step === 3 ? '#fff084' : '#33e8ff',
          });
          group.rotation.x = -a.pitch;
          // Rotate around the caster's chest, rather than around their feet.
          p.y += 1.05;
          p.sub(new T.Vector3(0, 1.05, 0).applyQuaternion(group.quaternion));
        } else {
          fx.reset();
          if (a.kind === 'wave') {
            fx.setOptions!({ quantity: a.o.blades, spread: a.o.angle / 60 });
            group.scale.set(a.o.reach / 17.5, 1, a.o.reach / 17.5);
            burst!.group.position.copy(p);
            this.g.sceneManager.scene.add(burst!.group);
          } else {
            group.scale.set(a.o.radius / 4.7, a.o.height / 17.5, a.o.radius / 4.7);
          }
        }
        group.position.copy(p);
        // #109 keeps the visibility restored by reset() up to the last frame.
        group.visible = a.kind === 'flying';
        this.g.sceneManager.scene.add(group);
        this.sample(e, now);
      })
      .catch((error) => console.warn('No se pudo preparar la técnica de espada', error))
      .finally(() => this.waiting.delete(c.id));
  }
  private sample(e: Entry, now: number) {
    const { cue: c, fx, burst } = e,
      a = c.art!,
      age = now - c.stamp;
    if (now >= e.end || document.hidden) {
      fx.group.removeFromParent();
      burst?.group.removeFromParent();
      return;
    }
    const t = age - a.start;
    let seconds: number;
    if (a.kind === 'wave') {
      burst!.sample(t, a.o.radius);
      seconds = ((t - a.o.delay) / a.o.travel) * 1.55 * 0.86;
    } else if (a.kind === 'pillar') {
      const g = this.g,
        net = g.networkManager;
      const p =
        c.owner === (net?.playerId ?? 'self')
          ? g.character.getPosition()
          : net?.remotePlayers?.get(c.owner)?.currentPosition;
      if (p) {
        const ground = g.proceduralTerrain?.settings.enabled
          ? (g.proceduralTerrain.surfaceHeight(p.x, p.z) ?? c.origin.y)
          : c.origin.y;
        fx.group.position.set(p.x, Math.min(ground, p.y), p.z);
        fx.group.scale.y = Math.max(0.01, (p.y - fx.group.position.y) / 17.5);
      }
      seconds =
        t < 0
          ? 1.15 + (0.58 * age) / a.start
          : 1.73 + 1.62 * Math.min(1, t / a.o.travel) + (0.85 * Math.max(0, t - a.o.travel)) / 180;
    } else {
      const travel = artEnd(a) - a.start;
      seconds =
        t <= 0
          ? (0.178 * age) / a.start
          : 0.178 +
            Math.min(1, t / Math.max(1, travel)) * Math.max(0.272, travel * 0.001) +
            Math.max(0, t - travel) * 0.001;
      if (
        a.distance < a.o.range - 0.05 &&
        age >= artEnd(a) &&
        e.elapsed < 0.178 + Math.max(0.272, travel * 0.001)
      ) {
        const d = Math.cos(a.pitch) * a.distance;
        this.hit(
          new T.Vector3(
            c.origin.x + c.dx * d,
            c.origin.y + 1.05 + Math.sin(a.pitch) * a.distance,
            c.origin.z + c.dz * d,
          ),
          now,
          Math.atan2(c.dx, c.dz),
        );
      }
    }
    if (seconds > e.elapsed) {
      fx.update(seconds - e.elapsed);
      e.elapsed = seconds;
    }
  }
  update(now: number) {
    for (const e of this.pool) if (e.fx.group.parent) this.sample(e, now);
  }
  clear() {
    this.epoch++;
    this.update(Infinity);
  }
  dispose() {
    this.clear();
    for (const e of this.pool) {
      e.fx.dispose();
      e.burst?.dispose();
    }
    this.pool = [];
  }
}
