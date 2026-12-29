import * as T from 'three';
import { strikeCenter, strike, type BladeCue } from '../../../server/shared/sword';

// MIT exports from 00GameDevs. Their optional bloom compositors would redraw the
// world. Share the game's existing world pass and pool the scene objects instead.
const loaders = {
  slash: () => import('./vendor/fierce-slash.js'),
  hit: () => import('./vendor/crimson-slash-hit.js'),
  rain: () => import('./vendor/xianxia-sword-rain.js'),
};
type Kind = keyof typeof loaders;
type Effect = { group: T.Group; reset(): void; setTime(seconds: number): void; dispose(): void };
type Entry = { kind: Kind; fx: Effect; start: number; duration: number };
const options = {
  slash: {
    quality: 'low',
    comboMode: 'single',
    splatterDensity: 0.55,
    arcSpan: 0.8,
    bladeVolume: 0.79,
    hitRange: 3.3,
    colorPrimary: '#fabc53',
    colorCyan: '#37eaff',
  },
  hit: { quality: 'low', size: 0.74, originHeight: 1.05, density: 0.52, cutLength: 2.95 },
  rain: {
    quality: 'low',
    summonDuration: 0.56,
    rainDuration: 1.28,
    outroDuration: 0.68,
    fallDuration: 0.31,
    areaRadius: 5.5,
    skyHeight: 15,
    swordCount: 48,
    density: 0.45,
    intensity: 0.58,
    glowIntensity: 0.68,
    swordScale: 0.63,
  },
};
const max = { slash: 4, hit: 4, rain: 2 };
function gust(): Effect {
  const group = new T.Group();
  const mat = new T.MeshBasicMaterial({
    color: 0x72ecff,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const streaks = new T.InstancedMesh(new T.OctahedronGeometry(1), mat, 18);
  const o = new T.Object3D();
  group.add(streaks);
  for (let i = 0; i < 18; i++) {
    const a = i * 2.4;
    o.position.set(0.49 * Math.sin(a), 1 + 0.83 * Math.cos(a), 1.3 + 0.75 * Math.sin(i * 14));
    o.scale.set(0.011, 0.018, 0.75 + 0.4 * Math.cos(i));
    o.updateMatrix();
    streaks.setMatrixAt(i, o.matrix);
  }
  return {
    group,
    reset() {},
    setTime(s) {
      mat.opacity = 0.9 * (1 - s / 0.36);
      group.scale.z = 0.6 + 4.8 * Math.min(0.2, s);
    },
    dispose() {
      mat.dispose();
      streaks.geometry.dispose();
      streaks.dispose();
    },
  };
}
export class BladeEffects {
  private pool: Entry[] = [];
  private dashes: { fx: Effect; start: number }[] = [];
  private factories: Partial<Record<Kind, (options: object) => Effect>> = {};
  private loading?: Promise<void>;
  private disposed = false;
  constructor(private g: any) {}
  preload() {
    return (this.loading ??= Promise.all(
      (Object.keys(loaders) as Kind[]).map(async (kind) => {
        const m = await loaders[kind]();
        this.factories[kind] = m.default;
      }),
    )
      .then(() => {})
      .catch((error) => {
        this.loading = undefined;
        console.warn('No se pudo cargar el efecto de espada', error);
      }));
  }
  private now() {
    return this.g.networkManager?.serverNow?.() ?? Date.now();
  }
  private show(kind: Kind, p: T.Vector3, angle: number, start: number, duration: number, scale = 1, bank = 0) {
    if (
      this.disposed ||
      document.hidden ||
      this.now() - start > duration ||
      p.distanceToSquared(this.g.sceneManager.camera.position) > 95 ** 2
    )
      return;
    const make = this.factories[kind];
    if (!make) {
      void this.preload().then(() => {
        if (this.factories[kind]) this.show(kind, p, angle, start, duration, scale, bank);
      });
      return;
    }
    let e = this.pool.find((i) => i.kind === kind && !i.fx.group.parent);
    if (!e) {
      const same = this.pool.filter((i) => i.kind === kind);
      if (same.length >= max[kind]) e = same.reduce((a, b) => (a.start < b.start ? a : b));
      else {
        e = { fx: make(options[kind]), kind, start, duration };
        this.pool.push(e);
      }
    }
    const { fx } = e;
    e.start = start;
    e.duration = duration;
    fx.reset();
    if (!fx.group.userData.ignorePlacementRaycast)
      fx.group.traverse((child) => {
        child.userData.ignorePlacementRaycast = true;
        child.raycast = () => {};
      });
    fx.group.position.copy(p);
    fx.group.rotation.set(0, angle, bank, 'YXZ');
    fx.group.scale.setScalar(scale);
    fx.group.visible = false;
    this.g.sceneManager.scene.add(fx.group);
  }
  swing(a: BladeCue) {
    const p = new T.Vector3().copy(strikeCenter(a)),
      yaw = Math.atan2(a.dx, a.dz);
    if (p.distanceToSquared(this.g.sceneManager.camera.position) > 95 ** 2) return;
    if (a.move === 'dash') {
      let d = this.dashes.find((d) => !d.fx.group.parent);
      if (!d) {
        if (this.dashes.length >= 6) return;
        d = { fx: gust(), start: a.stamp };
        this.dashes.push(d);
      }
      d.start = a.stamp;
      d.fx.group.position.copy(p);
      d.fx.group.rotation.y = yaw;
      this.g.sceneManager.scene.add(d.fx.group);
    } else if (a.move === 'rain') this.show('rain', p, 0, a.stamp, 2520);
    else {
      const start = a.stamp + strike(a.move, a.step).windup - 130;
      this.show(
        'slash',
        p,
        yaw,
        start,
        720,
        a.move === 'heavy' ? 1.19 : a.step === 3 ? 1.1 : 1,
        a.step === 2 ? -0.42 : 0.05,
      );
    }
  }
  hit(p: T.Vector3, stamp: number, angle: number) {
    this.show('hit', p.clone().add(new T.Vector3(0, -1.05, 0)), angle, stamp, 850);
  }
  update(now: number) {
    for (const e of this.pool) {
      const group = e.fx.group;
      if (!group.parent) continue;
      const age = now - e.start;
      if (age >= e.duration || document.hidden) group.removeFromParent();
      else if (age >= 0) {
        group.visible = true;
        e.fx.setTime(age * 0.001);
      }
    }
    for (const d of this.dashes) {
      if (!d.fx.group.parent) continue;
      if (now - d.start > 360 || document.hidden) d.fx.group.removeFromParent();
      else d.fx.setTime(Math.max(0, now - d.start) * 0.001);
    }
  }
  dispose() {
    this.disposed = true;
    for (const { fx } of [...this.pool, ...this.dashes]) {
      fx.group.removeFromParent();
      fx.dispose();
    }
    this.pool = [];
    this.dashes = [];
  }
}
