import { primeScene } from './DescentWarmup';
import { ClockEchoSystem } from './ClockEchoSystem';
import R from '@dimforge/rapier3d-compat';
import { DescentCamera, RETURN_MS } from './DescentCamera';
import { GroundFire } from './GroundFire';
import { VortexTarget } from './VortexTarget';
import { EmberPool } from './VortexBlast';
import { VortexGravity } from './VortexGravity';
import { VortexLens } from './VortexLens';
import * as T from 'three';
import type { BladeCue } from '../../../server/shared/sword';
import {
  createVortex,
  summonSword,
  landingTime,
  watchingDescent,
  type DescentSettings,
  throwVortex,
  scarTime,
  CRACK_TIMES,
  crackStage,
  vortexScar,
  MIN_CHARGE,
  HELD,
  blastTime,
  endTime,
  newTrail,
  trailScar,
  followCaster,
  aimingVortex,
  aimVortex,
  vortexField,
  type VortexOptions,
  type Vortex,
} from '../../../server/shared/vortex';
import { RIFT_IMPACT_MS } from '../../../server/shared/rift';
import type { Break } from '../magic/RiftStructures';
import { loadArt, VortexVisual, type Art } from './VortexVisual';

type Cast = {
  v: Vortex;
  preview?: ReturnType<typeof vortexScar>;
  plannedAt?: number;
  local: boolean;
  ignited?: boolean;
  impact?: boolean;
  gravity: VortexGravity;
  phase: number;
  trail: ReturnType<typeof newTrail>;
  visual?: VortexVisual;
  silentUntil: number;
};

export class VortexSystem {
  readonly echo: ClockEchoSystem;
  readonly fire: GroundFire;
  private cameraShot = new DescentCamera();
  get frozen() {
    if (this.echo.frozen) return true;
    if (!this.casts.size) return false;
    const now = this.now();
    for (const { v } of this.casts.values()) if (watchingDescent(v, this.own, now)) return true;
    return false;
  }
  private shotAt(now: number) {
    if (this.g.sceneManager.renderer?.xr?.isPresenting) return;
    for (const { v } of this.casts.values()) {
      if (
        v.descent &&
        now >= v.stamp &&
        now < blastTime(v) + RETURN_MS &&
        v.descent.witnesses.includes(this.own)
      )
        return v;
    }
  }
  cinematic = false;
  private showShot(enabled: boolean) {
    if (this.cinematic === enabled) return;
    this.cinematic = enabled;
    this.g.hud?.setCinematic?.(enabled);
  }
  beforeRender() {
    if (!this.casts.size && !this.cinematic && !this.echo.active) return;
    const now = this.now();
    const v = this.shotAt(now);
    const echo =
      !this.g.sceneManager.renderer?.xr?.isPresenting && this.echo.beforeRender(now, this.reduced.matches);
    this.showShot(!!v || !!echo);
    if (echo) return;
    if (v) this.cameraShot.apply(this.g.sceneManager.camera, v, now, this.reduced.matches);
  }
  afterRender() {
    this.cameraShot.restore();
    this.echo.afterRender();
  }
  sampleFloor(v: Vortex, local = false) {
    const { x, y, z } = v.origin;
    const ray = new R.Ray({ x, y: y + 0.1, z }, { x: 0, y: -1, z: 0 });
    const hit = this.g.world.castRay(
      ray,
      32.1,
      true,
      R.QueryFilterFlags.EXCLUDE_SENSORS | R.QueryFilterFlags.ONLY_FIXED,
      undefined,
      this.g.character.collider,
    );
    if (!hit) return;
    const floor = y + 0.1 - hit.timeOfImpact;
    if (Math.abs(y - floor) < 0.08) return;
    if (local) v.origin.y = v.landingY = v.baseY = floor;
    else this.g.networkManager.sendPlayerAction('descentFloor', { id: v.id, y: floor });
  }
  localDescent(cue: BladeCue, options: DescentSettings) {
    const v = summonSword(cue, options, []);
    this.sampleFloor(v, true);
    cue.vortex = v;
    this.receive(v);
    const cast = this.casts.get(v.id);
    if (cast) cast.local = true;
  }
  private embers?: EmberPool;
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
    this.echo = new ClockEchoSystem(g);
    this.fire = new GroundFire(g);
    g.sceneManager.worldEffect = this.render;
    this.unhook = g.sceneManager.addOverlayPass({
      render: (r: T.WebGLRenderer) => {
        if (!this.active) this.lens.render(r, g.sceneManager.camera);
      },
    });
  }
  preload() {
    if (!this.loading) this.fire.preload();
    return (this.loading ??= loadArt()
      .then((art) => {
        this.art = art;
      })
      .catch((error) => {
        console.warn('No se pudo cargar el vórtice', error);
      }));
  }
  private spare?: { radius: number; visual: VortexVisual };
  private priming?: Generator<void>;
  private idle?: number;
  private launchPrimed = false;
  private launchWarm?: { id: string; work: Generator<void> };
  private disposed = false;
  private get pool() {
    return (this.embers ??= new EmberPool(this.g.character.particleSystem.batchRenderer));
  }
  // At most one spare, only for an equipped sword, never during a live cast.
  prepareEquipped(radius: number) {
    if (
      !this.art ||
      this.disposed ||
      typeof window === 'undefined' ||
      this.idle !== undefined ||
      this.casts.size ||
      document.hidden ||
      !this.g.sceneManager.renderer?.compile ||
      !window.requestIdleCallback
    )
      return;
    if (this.spare?.radius === radius && !this.priming) return;
    this.idle = window.requestIdleCallback(() => {
      this.idle = undefined;
      if (this.disposed || this.casts.size || document.hidden) return;
      try {
        if (this.spare?.radius !== radius) {
          this.spare?.visual.dispose();
          this.spare = undefined;
          const visual = new VortexVisual(this.art!, this.g, radius, this.pool);
          this.spare = { radius, visual };
          this.marker ??= new VortexTarget(this.g);
          this.input ??= new T.WebGLRenderTarget(1, 1);
          this.priming = visual.prime(this.marker.warmupMeshes, this.input);
          return;
        }
        if (this.priming?.next().done) {
          this.priming = undefined;
          this.lens.prime(this.g.sceneManager.renderer);
        }
      } catch (error) {
        this.priming = undefined;
        console.warn('El vórtice se preparará al lanzar', error);
      }
    });
  }
  private visual(v: Vortex) {
    if (!v.descent && !v.pillar && this.spare?.radius === v.radius) {
      const visual = this.spare.visual;
      this.spare = undefined;
      this.priming = undefined;
      return visual.attach();
    }
    return new VortexVisual(this.art!, this.g, v, this.pool);
  }
  private get own() {
    return this.g.networkManager?.playerId ?? 'self';
  }
  private now() {
    return this.g.networkManager?.serverNow?.() ?? Date.now();
  }
  private held(now: number) {
    for (const c of this.casts.values())
      if (!c.v.descent && !c.v.pillar && c.v.owner === this.own && now < c.v.launch) return c;
  }
  get framingFloor() {
    const now = this.now();
    for (const { v } of this.casts.values())
      if (!v.descent && !v.pillar && v.owner === this.own && now >= v.launch && now < blastTime(v) + 2100)
        return v.origin.y - 0.78;
  }
  get framing() {
    if (!this.casts.size || this.reduced.matches || this.g.character?.isDead) return false;
    const now = this.now();
    for (const { v } of this.casts.values())
      if (!v.descent && !v.pillar && v.owner === this.own && now < blastTime(v) + 2100) return true;
    return false;
  }
  charge(now: number) {
    return this.casts.size ? this.held(now)?.v : undefined;
  }
  get charging() {
    return this.casts.size > 0 && !!this.held(this.now());
  }
  private marker?: VortexTarget;
  private altitude = 0;
  get target() {
    return this.marker?.point;
  }
  pick(dx: number, dz: number, o: VortexOptions) {
    return (this.marker ??= new VortexTarget(this.g)).pick(dx, dz, o);
  }
  local(cue: BladeCue, radius: number, options: VortexOptions) {
    const v = createVortex(cue, radius, options);
    aimVortex(v, this.pick(cue.dx, cue.dz, options));
    cue.vortex = v;
    this.receive(v);
    this.casts.get(v.id)!.local = true;
  }
  localFinish(v: Vortex) {
    this.receive(v);
    const cast = this.casts.get(v.id);
    if (cast) cast.local = true;
  }
  receive(v: Vortex, cancelled = false, sync = false) {
    const c = this.casts.get(v.id);
    if (cancelled) {
      this.remove(v.id);
      return;
    }
    if (c) {
      if (
        v.launch !== c.v.launch ||
        v.landingY !== c.v.landingY ||
        v.distance !== c.v.distance ||
        v.dx !== c.v.dx ||
        v.dz !== c.v.dz
      )
        c.preview = undefined;
      c.v = v;
      return;
    }
    if (this.now() > blastTime(v) + (v.pillar ? 900 : 0) && !v.descent) return;
    if (this.now() > endTime(v)) return;
    void this.preload();
    this.casts.set(v.id, {
      v,
      local: false,
      gravity: new VortexGravity(),
      phase: v.pillar && !v.pillar.destroy ? 3 : v.descent || v.pillar ? 2 : 1,
      trail: newTrail(),
      silentUntil: sync ? this.now() : 0,
    });
    if (!v.descent && !v.pillar && v.owner === this.own) {
      this.drift.set(0, 0, 0);
      this.altitude = 0;
    }
  }
  sync(list: Vortex[]) {
    for (const c of this.casts.values())
      if (!c.local && !list.some((v) => v.id === c.v.id) && this.now() < blastTime(c.v)) this.remove(c.v.id);
    for (const v of list) this.receive(v, false, true);
  }
  release(dir: T.Vector3, now: number) {
    const c = this.held(now);
    if (!c || (c.v.launch !== HELD && now - c.v.stamp < MIN_CHARGE)) return false;
    if (!c.local) return true;
    const target = this.pick(dir.x, dir.z, c.v.options);
    return throwVortex(c.v, now, dir.x, dir.z, target.y) && aimVortex(c.v, target);
  }
  steer(step: T.Vector3, dt: number) {
    if (!this.casts.size) return false;
    const now = this.now(),
      v = this.held(now)?.v;
    if (!v) {
      this.attract(step, dt, now);
      return false;
    }
    const actor = this.g.character,
      p = actor.getPosition();
    actor.verticalVelocity = 0;
    actor.momentum.set(0, 0, 0);
    const h = Math.min(0.06, dt);
    step.y = 0;
    if (step.lengthSq() > 1e-8) step.normalize().multiplyScalar(v.options.airSpeed);
    const k = this.g.inputManager.keys;
    this.altitude = T.MathUtils.clamp(
      this.altitude + (Number(!!k.jump) - Number(!!k.crouch)) * v.options.airSpeed * h,
      -v.options.height,
      30,
    );
    // Do not accumulate vertical travel into a ceiling.
    this.altitude = Math.min(this.altitude, Math.max(0, p.y - v.baseY - v.options.height + 1.5));
    this.drift.lerp(step, 1 - Math.exp(-5 * h));
    step.copy(this.drift).multiplyScalar(h);
    const target =
      v.baseY +
      this.altitude +
      v.options.height * T.MathUtils.smoothstep(now - v.stamp, 0, 1700) +
      0.085 * Math.sin((now - v.stamp) * 0.004);
    step.y = T.MathUtils.clamp(
      (target - p.y) * (1 - Math.exp(-9 * h)),
      -4 * h,
      Math.max(5, v.options.height) * h,
    );
    return true;
  }
  // Ease toward the strongest field. Movement input remains available for
  // counter-steering. No edits to a role's gravity or movement settings.
  private attract(step: T.Vector3, dt: number, now: number) {
    const actor = this.g.character;
    if (!actor || actor.isDead || actor.noClip || this.g.vehicleSystem?.mounted) return;
    const p = actor.getPosition();
    let best: ReturnType<typeof vortexField>, options: VortexOptions | undefined;
    for (const { v } of this.casts.values()) {
      if (v.owner === this.own || now >= blastTime(v)) continue;
      const f = vortexField(v, now, p);
      if (f && (!best || f.intensity > best.intensity)) {
        best = f;
        options = v.options;
      }
    }
    if (!best || !options) return;
    const h = Math.min(0.06, dt),
      influence = Math.min(1, 2.1 * best.intensity);
    const control = 1 - (1 - options.resistance / 100) * influence;
    step.x = step.x * control + best.x * h;
    step.z = step.z * control + best.z * h;
    if (actor.isFlying) {
      step.y += best.y * h;
      return;
    }
    // Gravity has already been integrated by the character controller.
    // Lift out of the grounded bias only when there is upward suction.
    const gravity = options.gravity / 100;
    if (actor.grounded && actor.verticalVelocity <= 0) {
      if (best.y < 0.25 || best.y * 6 < actor.gravityAcceleration * gravity) return;
      actor.verticalVelocity = 0;
    } else if (actor.verticalVelocity < 0 || best.y > 0) {
      actor.verticalVelocity += actor.gravityAcceleration * h * (1 - gravity) * influence;
    }
    if (options.pull > 0)
      actor.verticalVelocity = T.MathUtils.lerp(
        actor.verticalVelocity,
        best.y,
        1 - Math.exp(-8 * influence * h),
      );
  }
  absorb(id: string, parts: Break[]) {
    this.casts.get(id)?.visual?.absorb(parts, this.now());
  }
  cancel() {
    const c = this.held(this.now());
    if (c) this.remove(c.v.id);
  }
  private remove(id: string) {
    this.g.rifts?.cancelImpact?.(id);
    if (this.launchWarm?.id === id) this.launchWarm = undefined;
    this.casts.get(id)?.visual?.dispose();
    if (this.casts.get(id)?.v.owner === this.own) this.marker?.hide();
    this.casts.delete(id);
    if (this.active?.id === id) this.active = undefined;
    if (this.cinematic && !this.shotAt(this.now())) this.showShot(false);
  }
  clear() {
    this.showShot(false);
    for (const id of this.casts.keys()) this.remove(id);
    this.active = undefined;
    this.lastFlash = -Infinity;
    this.echo.clear();
    this.fire.clear();
  }
  // Release uses a linear render target. Prime those shaders independently
  // of the normal camera pass, just once per renderer, during the ascent.
  private primeLaunch(v: Vortex, now: number) {
    const { renderer, scene, camera } = this.g.sceneManager;
    if (
      this.reduced.matches ||
      this.g.impacts?.enabled === false ||
      !renderer?.compile ||
      renderer.xr?.isPresenting
    )
      return;
    if (!this.launchWarm && !this.launchPrimed && now - v.stamp > 680 && now < v.launch - 220) {
      renderer.getDrawingBufferSize(this.size);
      this.input ??= new T.WebGLRenderTarget(1, 1);
      this.input.setSize(this.size.x, this.size.y);
      this.launchWarm = { id: v.id, work: primeScene(renderer, scene, camera, [], this.input) };
    }
    if (this.launchWarm?.id !== v.id) return;
    try {
      if (now >= v.launch - 100 || this.launchWarm.work.next().done) {
        this.launchWarm = undefined;
        this.launchPrimed = true;
      }
    } catch (error) {
      this.launchWarm = undefined;
      this.launchPrimed = true;
      console.warn('Se preparará el efecto durante el lanzamiento', error);
    }
  }
  private nextImpact(c: Cast, now: number) {
    const v = c.v,
      stage = crackStage(v, now);
    if (v.pillar && !v.pillar.destroy) return;
    const phase = v.descent || v.pillar ? 2 : now < v.launch ? 0 : now < scarTime(v, 1) ? 1 : 2;
    const offset = CRACK_TIMES.at(stage);
    if (phase === 0 && (offset === undefined || v.stamp + offset > v.launch)) return;
    const when = phase ? scarTime(v, phase) : v.stamp + offset!;
    if (now >= when) return;
    // New coordinates during flight supersede the speculative cut. Throttle
    // re-planning while steering, then validate against the exact room packet.
    if (
      !c.preview ||
      c.preview.time !== when - RIFT_IMPACT_MS ||
      (phase === 0 && now - (c.plannedAt ?? 0) > 140)
    ) {
      const cut = vortexScar(v, phase, stage + 1);
      if (!phase) {
        cut.time = when - RIFT_IMPACT_MS;
        const seq = c.local ? c.trail.seq : this.g.rifts.trailSequence?.(v.id);
        if (seq) cut.id += '-' + seq;
      }
      const p = c.preview;
      if (
        !p ||
        p.time !== cut.time ||
        p.id !== cut.id ||
        p.x !== cut.x ||
        p.z !== cut.z ||
        p.dx !== cut.dx ||
        p.dz !== cut.dz
      )
        c.preview = cut;
      c.plannedAt = now;
    }
    return c.preview;
  }
  update(now: number) {
    this.active = undefined;
    this.lens.enabled = false;
    this.marker?.hide();
    this.echo.update(now);
    this.fire.update(now);
    if (!this.casts.size) return;
    const g = this.g,
      cam = g.sceneManager.camera;
    let prediction: Cast['preview'];
    let closest = Infinity,
      lens = Infinity,
      shown = 0;
    for (const c of this.casts.values()) {
      const v = c.v,
        travel = now - v.launch,
        after = now - blastTime(v);
      if (aimingVortex(v, now) && v.owner === this.own) {
        followCaster(v, g.character.getPosition(), now);
        (this.marker ??= new VortexTarget(g)).show(v, now);
      } else if (aimingVortex(v, now) && v.owner !== this.own) {
        const p = g.networkManager.remotePlayers.get(v.owner)?.currentPosition;
        if (p) followCaster(v, p, now);
      }
      if (after < 0 && now - v.stamp > 65 && !document.hidden && g.rifts?.prepareImpact) {
        const next = this.nextImpact(c, now);
        if (next && (!prediction || next.time < prediction.time)) prediction = next;
      }
      if (c.local) {
        const cut = v.descent || v.pillar ? undefined : trailScar(v, now, c.trail);
        if (cut) g.rifts.addScar(cut);
        while (c.phase < 3 && now >= scarTime(v, c.phase)) g.rifts.addScar(vortexScar(v, c.phase++));
      }
      if (
        !c.ignited &&
        v.owner === this.own &&
        after >= 100 &&
        after < v.options.fire * 1000 &&
        ((v.pillar && !v.pillar.destroy) || g.rifts.hasCut(v.id + '-scar-2'))
      ) {
        this.fire.ignite(v, c.local);
        c.ignited = true;
      }
      if (now > endTime(v)) {
        this.remove(v.id);
        continue;
      }
      c.gravity.update(g.world, v, now, after);
      const watching = v.descent?.witnesses.includes(this.own);
      const distance = watching ? 0 : cam.position.distanceTo(v.origin);
      if (
        !this.art ||
        document.hidden ||
        distance > 160 ||
        (shown >= 3 && !watching && v.owner !== this.own)
      ) {
        c.visual?.dispose();
        c.visual = undefined;
        continue;
      }
      shown++;
      const visual = (c.visual ??= this.visual(v));
      visual.update(v, now);
      if (!v.descent && !v.pillar && !this.launchPrimed) this.primeLaunch(v, now);
      if (
        !v.descent &&
        !v.pillar &&
        !this.releaseFX &&
        now - v.stamp > 240 &&
        travel < -120 &&
        !this.reduced.matches &&
        g.impacts?.enabled !== false &&
        g.sceneManager.renderer?.compileAsync
      ) {
        const fx = (this.releaseFX = this.art[2].default({ intensity: 0.84 }));
        fx.renderToScreen = true;
        const renderer = g.sceneManager.renderer;
        renderer.getDrawingBufferSize(this.size);
        void fx.prewarm(renderer, this.size.x, this.size.y).catch(() => {});
      }
      if (
        now - v.stamp > 650 &&
        after < -180 &&
        !this.reduced.matches &&
        g.impacts?.enabled !== false &&
        !this.endFX &&
        g.sceneManager.renderer?.compile
      ) {
        const fx = (this.endFX = this.art[3].default({ strength: 0.85 }));
        visual.prepareOverlay(fx);
        if (!v.descent && g.sceneManager.renderer.compileAsync)
          void fx.prewarm(g.sceneManager.renderer, cam).catch(() => {});
      }
      const d = watching && after < RETURN_MS ? 10 : visual.point.distanceTo(cam.position);
      if (d > 58 || this.reduced.matches) continue;
      const falloff = 1 - T.MathUtils.smoothstep(d, 10, 58);
      g.rifts.vortexShake(
        v.options.shake *
          0.01 *
          falloff *
          (after > 0 ? Math.exp(-after / 330) : 0.07 + 0.21 * Math.exp(-Math.abs(travel) / 190)),
      );
      if (
        d < lens &&
        (!(v.descent || v.pillar) || after > -120) &&
        (after < 1100 || (v.options.heat && after < v.options.fire * 1000 && d < 48))
      ) {
        this.lens.focus(
          visual.point,
          v.radius,
          now - v.stamp,
          after,
          falloff * (travel < 0 && v.owner === this.own ? 0.29 : 0.91),
          v.options,
        );
        lens = d;
      }
      const style = g.inventoryManager.getCurrentItem()?.blade;
      if (d > closest || g.impacts?.enabled === false || style?.style === 'none' || style?.intensity === 0)
        continue;
      if (v.descent) {
        const landing = landingTime(v);
        if (!c.impact && now >= landing && now < landing + 260 && c.silentUntil < landing) {
          c.impact = true;
          g.impacts?.play(
            {
              stopMs: 0,
              beats: [
                { style: 'ink', frames: 4 },
                { style: 'red', frames: 5, mix: 0.82 },
                { style: 'critical', frames: 6, zoom: 0.11 },
              ],
            },
            {
              point: visual.point.clone(),
              intensity: (style?.intensity ?? 0.85) * falloff,
              priority: 3,
              elapsedMs: () => this.now() - landing,
            },
          );
        }
      }
      const release = !v.descent && !v.pillar && travel >= 0 && travel < 320 && c.silentUntil < v.launch;
      const lead = v.descent ? 0 : 125;
      const end = after >= -lead && after < (v.descent ? 250 : 95) && c.silentUntil < blastTime(v) - lead;
      if (!release && !end) continue;
      const id = v.id + (end ? '-end' : '-launch');
      if (this.current !== id && now - this.lastFlash < 860) continue;
      closest = d;
      this.active = {
        id: v.id,
        stage: end ? 'end' : 'release',
        elapsed: (end ? (after + lead) * (v.descent ? 1.6 : 1.82) : travel) * 0.001,
        center: visual.point,
      };
    }
    if (prediction) g.rifts.prepareImpact(prediction, now);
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
      if (this.casts.get(a.id)?.v.descent) {
        this.g.sceneManager.cameraShaders.render();
        fx.renderOverlay(renderer, camera);
      } else fx.render(renderer, scene, camera);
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
    this.disposed = true;
    if (this.idle !== undefined) window.cancelIdleCallback(this.idle);
    this.priming = undefined;
    this.spare?.visual.dispose();
    this.spare = undefined;
    this.embers?.dispose();
    this.marker?.dispose();
    this.echo.dispose();
    this.lens.dispose();
    this.input?.dispose();
    this.releaseFX?.dispose();
    this.endFX?.dispose();
  }
}
