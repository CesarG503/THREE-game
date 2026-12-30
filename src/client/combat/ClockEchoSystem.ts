import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {
  armed,
  echoDistance,
  echoEnd,
  exitPoint,
  walkProgress,
  markClock,
  startReturn,
  watchingEcho,
  MARK_MS,
  PILLAR_MS,
  WALK_MS,
  REVIVE_MS,
  WAVE_MS,
  END_MS,
  type ClockEcho,
  type EchoSettings,
} from '../../../server/shared/clockEcho';
import type { BladeCue } from '../../../server/shared/sword';
import type { DeathExperience } from '../types/deathExperience.types';
import { loadEcho, makeDial, EchoVisual } from './EchoVisual';

type Cast = {
  e: ClockEcho;
  owned?: boolean;
  local?: boolean;
  visual?: EchoVisual;
  entered?: boolean;
  restored?: boolean;
  last?: number;
  finished?: boolean;
  walker?: import('../character/models/animations/ProceduralAnimationSystem').AvatarMotion;
  hideOnCancel?: () => void;
};
const smooth = T.MathUtils.smoothstep;
export class ClockEchoSystem {
  private casts = new Map<string, Cast>();
  private art?: Awaited<ReturnType<typeof loadEcho>>;
  private loading?: Promise<void>;
  private prepared?: ReturnType<typeof makeDial>;
  private idle?: number;
  private disposed = false;
  private labels: T.Sprite[] = [];
  private saved?: T.PerspectiveCamera;
  private eye = new T.Vector3();
  private look = new T.Quaternion();
  private focus = new T.Vector3();
  constructor(private g: any) {}
  private get own(): string {
    return this.g.networkManager?.playerId ?? 'self';
  }
  private now(): number {
    return this.g.networkManager?.serverNow?.() ?? Date.now();
  }
  get active() {
    return this.casts.size > 0;
  }
  get frozen() {
    if (!this.active) return false;
    const now = this.now();
    for (const { e } of this.casts.values()) if (watchingEcho(e, this.own, now)) return true;
    return false;
  }
  get returning() {
    const c = this.casts.get(this.own);
    return c?.e.start !== undefined && !c.restored;
  }
  remaining(now: number) {
    const e = this.casts.get(this.own)?.e;
    return e && armed(e, now) ? e.stamp + MARK_MS - now : 0;
  }
  preload() {
    this.loading ??= loadEcho()
      .then((art) => {
        this.art = art;
        if (this.disposed || !window.requestIdleCallback) return;
        this.idle = window.requestIdleCallback(() => {
          if (this.active || this.disposed) return;
          const { renderer, camera, scene } = this.g.sceneManager;
          const dial = (this.prepared = makeDial(art));
          dial.seek(10);
          // Compile away from the live scene. The instance is consumed at most once.
          void Promise.resolve(dial.prewarm(renderer, camera, scene)).catch(() => {});
        });
      })
      .catch((err) => {
        console.warn('No se pudo cargar Eco del reloj', err);
      });
  }
  local(cue: BladeCue, settings: EchoSettings) {
    const e = markClock(cue, settings, 0);
    this.casts.set(e.owner, { e, local: true, owned: true });
    this.preload();
  }
  receive(e: ClockEcho) {
    const old = this.casts.get(e.owner);
    if (old && old.e.stamp > e.stamp) return;
    if (old && old.e.id !== e.id) this.remove(e.owner);
    if (old?.e.id === e.id) old.e = e;
    else this.casts.set(e.owner, { e, owned: e.owner === this.own });
    this.preload();
    if (e.owner === this.own && e.start !== undefined) {
      if (!e.revived) this.g.deathManager?.holdForEcho();
      // Hidden tabs may have no animation frame before the next snapshot.
      else if (this.g.character.isDead && !old?.restored)
        this.walk(this.casts.get(e.owner)!, Math.max(REVIVE_MS, this.now() - e.start), this.now());
    }
  }
  sync(entries: ClockEcho[]) {
    const ids = new Set(entries.map((e) => e.id));
    for (const [owner, c] of this.casts) if (!c.local && !ids.has(c.e.id)) this.remove(owner);
    for (const e of entries) this.receive(e);
  }
  remove(owner: string) {
    const c = this.casts.get(owner);
    if (!c) return;
    this.casts.delete(owner);
    c.visual?.dispose();
    if (c.walker) c.walker.cinematicWalk = undefined;
    if (!c.restored && !c.e.revived) c.hideOnCancel?.();
    if (c.owned && c.e.start !== undefined && !c.restored) this.g.deathManager?.cancelEcho?.();
  }
  clear() {
    for (const owner of this.casts.keys()) this.remove(owner);
  }
  dispose() {
    this.disposed = true;
    if (this.idle !== undefined) window.cancelIdleCallback(this.idle);
    this.prepared?.dispose();
    this.prepared = undefined;
  }

  // Only shorten the exit. Never let the client nominate a new spawn or a direction.
  private clearance(e: ClockEcho) {
    const { world, character } = this.g;
    if (!world?.castRay) return 0;
    const { x, y, z } = e.origin;
    const check = (at: T.Vector3, dir: T.Vector3, dist: number) =>
      world.castRay(
        new R.Ray(at, dir),
        dist,
        true,
        R.QueryFilterFlags.EXCLUDE_SENSORS | R.QueryFilterFlags.ONLY_FIXED,
        undefined,
        character.collider,
      );
    const forward = new T.Vector3(e.dx, 0, e.dz),
      down = new T.Vector3(0, -1, 0);
    let d = 2.6;
    for (const h of [0.25, 0.94, 1.64])
      for (const side of [-0.27, 0, 0.27]) {
        const hit = check(new T.Vector3(x + side * e.dz, y + h, z - side * e.dx), forward, d + 0.44);
        if (hit) d = Math.max(0, hit.timeOfImpact - 0.44);
      }
    for (let i = 0.26; i < d + 0.26; i += 0.26) {
      const hit = check(new T.Vector3(x + e.dx * i, y + 0.18, z + e.dz * i), down, 0.46);
      if (!hit || hit.timeOfImpact < 0.1) return i - 0.26;
    }
    return d;
  }
  onDeath(delay: number, experience?: DeathExperience) {
    const c = this.casts.get(this.own),
      now = this.now();
    if (!c || !armed(c.e, now)) return;
    let total = 0;
    for (const phase of experience?.phases ?? []) {
      if (phase.advance.kind !== 'time') {
        total += phase.tracks.reduce((n, t) => (t.enabled ? Math.max(n, t.startTime + t.duration) : n), 0);
        break;
      }
      total += phase.advance.durationMs === 'respawn_delay' ? delay * 1000 : phase.advance.durationMs;
    }
    const echoDelay = Math.max(900, Math.min(8000, total || delay * 1000 || 1800));
    const echoStride = this.clearance(c.e);
    if (c.local) {
      startReturn(c.e, now, echoDelay, echoStride);
      c.e.witnesses = [this.own];
    }
    return { echoDelay, echoStride };
  }

  private walk(c: Cast, t: number, now: number) {
    const { e } = c;
    const own = e.owner === this.own;
    const actor = own ? this.g.character : this.g.networkManager?.remotePlayers.get(e.owner);
    if (!actor) return;
    const p = exitPoint(e, t),
      yaw = Math.atan2(e.dx, e.dz) + Math.PI;
    const moving = t < REVIVE_MS && e.stride > 0.1;
    if (!c.walker && actor.polygonModelSkin?.motion && t < REVIVE_MS) {
      c.walker = actor.polygonModelSkin.motion;
      actor.polygonModelSkin.clearDebris();
      const rig =
        actor.currentType === 'glb'
          ? actor.glbModel
          : actor.currentType === 'polygon'
            ? actor.polygonModel
            : actor.polygonModelSkin;
      // The death animation also disables updates via isVisible. Changing
      // model.visible alone made the skin slide across the floor in a fixed pose.
      if (rig && !rig.isVisible) {
        rig.setVisible(true);
        c.hideOnCancel = () => rig.setVisible(false);
      }
    }
    if (c.walker) {
      c.walker.cinematicWalk = t < WAVE_MS ? { progress: walkProgress(t), distance: e.stride } : undefined;
    }
    if (own && !c.restored && (e.revived || (c.local && t >= REVIVE_MS))) {
      c.restored = true;
      if (actor.isDead) this.g.deathManager.executeRespawn({ force: true, echo: new T.Vector3().copy(p) });
    }
    if (own && c.restored && actor.isDead) {
      if (c.walker) c.walker.cinematicWalk = undefined;
      c.finished = true;
      return;
    }
    actor.currentRotation = yaw;
    actor.rigidBody?.setTranslation(p, true);
    actor.rigidBody?.setNextKinematicTranslation(p);
    if (own) {
      const dt = Math.min(0.06, Math.max(0, now - (c.last ?? now - 16)) * 0.001);
      c.last = now;
      actor.updateModelVisuals();
      actor.polygonModelSkin?.setFirstPerson(false);
      actor.polygonModelSkin?.update(dt, moving, false, false, true, 0, false, false, false);
      actor.glbModel?.update(dt, moving);
      actor.polygonModel?.update(dt, moving);
    } else {
      actor.currentPosition.copy(p);
      actor.targetPosition.copy(p);
      actor.targetRotation = yaw;
      actor.state.isMoving = moving;
      actor.state.isRunning = false;
      actor.state.isGrounded = true;
      actor.state.isAttacking = false;
      actor.state.verticalVelocity = 0;
      actor.state.isCrouching = false;
    }
    if (t >= WAVE_MS) c.finished = true;
  }
  update(now: number) {
    for (const [owner, c] of this.casts) {
      const { e } = c;
      if (!c.local && (!this.g.networkManager?.isConnected || (c.owned && owner !== this.own))) {
        this.remove(owner);
        continue;
      }
      if (e.start !== undefined && now >= e.start) {
        const t = now - e.start;
        if (!c.entered && e.witnesses) {
          c.entered = true;
          if (watchingEcho(e, this.own, now)) this.g.blade.interruptForScene();
          if (owner === this.own && !c.restored) this.g.deathManager?.holdForEcho(true);
        }
        if (!c.finished && t >= WALK_MS && (t < WAVE_MS || c.local || e.revived)) this.walk(c, t, now);
      }
      if (now >= echoEnd(e)) {
        this.remove(owner);
        continue;
      }
      if (this.art && !document.hidden) {
        if (
          !c.owned &&
          !e.witnesses?.includes(this.own) &&
          echoDistance(e, this.g.sceneManager.camera.position) > Math.max(85, e.radius + 20)
        ) {
          c.visual?.dispose();
          c.visual = undefined;
          continue;
        }
        if (!c.visual) {
          c.visual = new EchoVisual(this.g.sceneManager.scene, e, this.art, this.prepared);
          this.prepared = undefined;
        }
        c.visual.update(e, now);
      }
    }
  }
  beforeRender(now: number, reduced: boolean) {
    for (const { e } of this.casts.values()) {
      if (e.start === undefined || !e.witnesses?.includes(this.own)) continue;
      const t = now - e.start;
      if (t < 0 || t >= END_MS) continue;
      const camera: T.PerspectiveCamera = this.g.sceneManager.camera;
      for (const peer of this.g.networkManager?.remotePlayers.values() ?? []) {
        if (peer.label?.visible) {
          peer.label.visible = false;
          this.labels.push(peer.label);
        }
      }
      this.saved = camera;
      this.eye.copy(camera.position);
      this.look.copy(camera.quaternion);
      const dive = smooth(t, 800, PILLAR_MS + 40);
      const rise = smooth(t, 150, 910) * (1 - dive);
      const approach = smooth(t, PILLAR_MS + 100, WALK_MS + 840),
        wave = smooth(t, WAVE_MS - 180, END_MS);
      const a = Math.atan2(e.dx, e.dz) + (reduced ? 0.46 : 1.14 - approach * 0.81 - 0.12 * dive);
      const p = exitPoint(e, t);
      const d =
        (reduced ? 11 : 9.5 + rise * 4.8 + 2 * dive - approach * 7.6 + wave * 8) *
        Math.max(1, 1.28 / camera.aspect);
      const shake = reduced ? 0 : 0.11 * Math.exp(-Math.abs(t - PILLAR_MS) / 158) * Math.sin(t * 0.078);
      camera.position.set(
        p.x + d * Math.sin(a),
        p.y + (reduced ? 2.8 : 1.8 + rise * 3.1 + wave * 2.4) + shake,
        p.z + d * Math.cos(a),
      );
      camera.lookAt(
        this.focus.set(p.x, p.y + 1.05 + (reduced ? 1 : rise * 7 + 1.58 * dive * (1 - approach)) + wave, p.z),
      );
      const blend = smooth(t, 0, 295) * (1 - smooth(t, WAVE_MS + 250, END_MS));
      camera.position.lerp(this.eye, 1 - blend);
      camera.quaternion.slerp(this.look, 1 - blend);
      camera.updateMatrixWorld();
      return true;
    }
    return false;
  }
  afterRender() {
    if (!this.saved) return;
    for (const label of this.labels) label.visible = true;
    this.labels.length = 0;
    this.saved.position.copy(this.eye);
    this.saved.quaternion.copy(this.look);
    this.saved.updateMatrixWorld();
    this.saved = undefined;
  }
}
