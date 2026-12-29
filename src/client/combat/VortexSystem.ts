import { VortexLens } from './VortexLens';
import * as T from 'three';
import type { BladeCue } from '../../../server/shared/sword';
import {
  createVortex,
  throwVortex,
  scarTime,
  vortexScar,
  FLIGHT_MS,
  MIN_CHARGE,
  type Vortex,
} from '../../../server/shared/vortex';
import type { Break } from '../magic/RiftStructures';
import { loadArt, VortexVisual, type Art } from './VortexVisual';

type Cast = { v: Vortex; local: boolean; phase: number; visual?: VortexVisual; silentUntil: number };

export class VortexSystem {
  private lens = new VortexLens();
  private unhook: () => void;
  private casts = new Map<string, Cast>();
  private art?: Art;
  private loading?: Promise<void>;
  private drift = new T.Vector3();
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private releaseFX?: ReturnType<Art[2]['default']>;
  private endFX?: ReturnType<Art[3]['default']>;
  private input?: T.WebGLRenderTarget;
  private size = new T.Vector2();
  private screen = new T.Vector3();
  private current = '';
  private lastFlash = -Infinity;
  private active?: { id: string; stage: 'release' | 'end'; elapsed: number; center: T.Vector3 };
  constructor(private g: any) {
    g.sceneManager.worldEffect = this.render;
    this.unhook = g.sceneManager.addOverlayPass({
      render: (r: T.WebGLRenderer) => {
        if (!this.active) this.lens.render(r, g.sceneManager.camera);
      },
    });
  }
  preload() {
    return (this.loading ??= loadArt()
      .then((art) => {
        this.art = art;
      })
      .catch((error) => {
        console.warn('No se pudo cargar el vórtice', error);
      }));
  }
  private get own() {
    return this.g.networkManager?.playerId ?? 'self';
  }
  private now() {
    return this.g.networkManager?.serverNow?.() ?? Date.now();
  }
  private held(now: number) {
    for (const c of this.casts.values()) if (c.v.owner === this.own && now < c.v.launch) return c;
  }
  get framing() {
    if (!this.casts.size || this.reduced.matches || this.g.character?.isDead) return false;
    const now = this.now();
    for (const { v } of this.casts.values())
      if (v.owner === this.own && now < v.launch + FLIGHT_MS + 650) return true;
    return false;
  }
  charge(now: number) {
    return this.casts.size ? this.held(now)?.v : undefined;
  }
  get charging() {
    return this.casts.size > 0 && !!this.held(this.now());
  }
  local(cue: BladeCue, radius: number) {
    const v = createVortex(cue, radius);
    cue.vortex = v;
    this.receive(v);
    this.casts.get(v.id)!.local = true;
  }
  receive(v: Vortex, cancelled = false, sync = false) {
    const c = this.casts.get(v.id);
    if (cancelled) {
      this.remove(v.id);
      return;
    }
    if (c) {
      c.v = v;
      return;
    }
    if (this.now() - v.launch > FLIGHT_MS) return;
    void this.preload();
    this.casts.set(v.id, { v, local: false, phase: 0, silentUntil: sync ? this.now() : 0 });
    if (v.owner === this.own) this.drift.set(0, 0, 0);
  }
  sync(list: Vortex[]) {
    for (const c of this.casts.values())
      if (!c.local && !list.some((v) => v.id === c.v.id) && this.now() < c.v.launch + FLIGHT_MS)
        this.remove(c.v.id);
    for (const v of list) this.receive(v, false, true);
  }
  release(dir: T.Vector3, now: number) {
    const c = this.held(now);
    if (!c || now - c.v.stamp < MIN_CHARGE) return false;
    return c.local ? throwVortex(c.v, now, dir.x, dir.z) : true;
  }
  steer(step: T.Vector3, dt: number) {
    if (!this.casts.size) return false;
    const now = this.now(),
      v = this.held(now)?.v;
    if (!v) return false;
    const actor = this.g.character,
      p = actor.getPosition();
    actor.verticalVelocity = 0;
    actor.momentum.set(0, 0, 0);
    const h = Math.min(0.06, dt);
    step.y = 0;
    if (step.lengthSq() > 1e-8) step.normalize().multiplyScalar(1.7);
    step.x += (v.origin.x - p.x) * 0.55;
    step.z += (v.origin.z - p.z) * 0.55;
    this.drift.lerp(step, 1 - Math.exp(-5 * h));
    step.copy(this.drift).multiplyScalar(h);
    const target =
      v.origin.y +
      4.25 * T.MathUtils.smoothstep(now - v.stamp, 0, 1700) +
      0.085 * Math.sin((now - v.stamp) * 0.004);
    step.y = T.MathUtils.clamp((target - p.y) * (1 - Math.exp(-9 * h)), -4 * h, 5 * h);
    return true;
  }
  absorb(id: string, parts: Break[]) {
    this.casts.get(id)?.visual?.absorb(parts, this.now());
  }
  cancel() {
    const c = this.held(this.now());
    if (c) this.remove(c.v.id);
  }
  private remove(id: string) {
    this.casts.get(id)?.visual?.dispose();
    this.casts.delete(id);
    if (this.active?.id === id) this.active = undefined;
  }
  clear() {
    for (const id of this.casts.keys()) this.remove(id);
    this.active = undefined;
    this.lastFlash = -Infinity;
  }
  update(now: number) {
    this.active = undefined;
    this.lens.enabled = false;
    if (!this.casts.size) return;
    const g = this.g,
      cam = g.sceneManager.camera;
    let closest = Infinity,
      lens = Infinity,
      shown = 0;
    for (const c of this.casts.values()) {
      const v = c.v,
        travel = now - v.launch,
        after = travel - FLIGHT_MS;
      if (c.local)
        while (c.phase < 3 && now >= scarTime(v, c.phase)) g.rifts.addScar(vortexScar(v, c.phase++));
      if (after > 2150) {
        this.remove(v.id);
        continue;
      }
      const distance = cam.position.distanceTo(v.origin);
      if (!this.art || document.hidden || distance > 160 || (shown >= 3 && v.owner !== this.own)) {
        c.visual?.dispose();
        c.visual = undefined;
        continue;
      }
      shown++;
      const visual = (c.visual ??= new VortexVisual(this.art, g.sceneManager.scene, v));
      visual.update(v, now);
      const d = visual.point.distanceTo(cam.position);
      if (d > 58 || this.reduced.matches) continue;
      const falloff = 1 - T.MathUtils.smoothstep(d, 10, 58);
      g.rifts.vortexShake(
        falloff * (after > 0 ? Math.exp(-after / 330) : 0.07 + 0.21 * Math.exp(-Math.abs(travel) / 190)),
      );
      if (d < lens && after < 930) {
        this.lens.focus(visual.point, v.radius, now - v.stamp, after, falloff * 0.91);
        lens = d;
      }
      const style = g.inventoryManager.getCurrentItem()?.blade;
      if (d > closest || g.impacts?.enabled === false || style?.style === 'none' || style?.intensity === 0)
        continue;
      const release = travel >= 0 && travel < 320 && c.silentUntil < v.launch;
      const end = after >= -220 && after < 180 && c.silentUntil < v.launch + FLIGHT_MS - 220;
      if (!release && !end) continue;
      const id = v.id + (end ? '-end' : '-launch');
      if (this.current !== id && now - this.lastFlash < 860) continue;
      closest = d;
      this.active = {
        id: v.id,
        stage: end ? 'end' : 'release',
        elapsed: (end ? after + 220 : travel) * 0.001,
        center: visual.point,
      };
    }
  }
  // Exclusive world render for the two short impact passes. HUD and game
  // clocks keep running. Never render a second world behind the full-screen pass.
  private render = (renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera) => {
    const a = this.active;
    if (!a || !this.art || renderer.xr.isPresenting || renderer.getRenderTarget()) return false;
    const id = a.id + (a.stage === 'end' ? '-end' : '-launch');
    const p = this.screen.copy(a.center).project(camera);
    const center = {
      x: 0.5 + T.MathUtils.clamp(p.x, -0.76, 0.76) * 0.5,
      y: 0.5 + T.MathUtils.clamp(p.y, -0.76, 0.76) * 0.5,
    };
    if (p.z > 1 || Math.abs(p.x) > 1.6 || Math.abs(p.y) > 1.9) return false;
    const fresh = this.current !== id;
    if (fresh) {
      this.current = id;
      this.lastFlash = this.now();
    }
    if (a.stage === 'end') {
      const fx = (this.endFX ??= this.art[3].default({ strength: 0.85 }));
      fx.setCenter(center);
      fx.seekVisual(a.elapsed * 1.6667);
      fx.render(renderer, scene, camera);
      return true;
    }
    const fx = (this.releaseFX ??= this.art[2].default({ intensity: 0.84 }));
    if (fresh) {
      fx.reset();
      fx.trigger(center);
    }
    fx.update(Math.max(0, (a.elapsed * fx.duration) / 0.32 - fx.elapsed));
    if (!fx.active) return false;
    renderer.getDrawingBufferSize(this.size);
    const input = (this.input ??= new T.WebGLRenderTarget(1, 1));
    input.setSize(this.size.x, this.size.y);
    try {
      renderer.setRenderTarget(input);
      renderer.clear();
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(null);
    }
    fx.renderToScreen = true;
    fx.render(renderer, null, input, 0);
    return true;
  };
  dispose() {
    this.clear();
    if (this.g.sceneManager.worldEffect === this.render) this.g.sceneManager.worldEffect = undefined;
    this.unhook();
    this.lens.dispose();
    this.input?.dispose();
    this.releaseFX?.dispose();
    this.endFX?.dispose();
  }
}
