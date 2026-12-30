import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {
  artProgress,
  jumpPoint,
  makeArt,
  pillarTrail,
  pillarFinish,
  advancePillar,
  artEnd,
  type Art,
  type ArtName,
  type ArtOptions,
} from '../../../server/shared/bladeArts';
import type { BladeCue } from '../../../server/shared/sword';
import { VortexTarget } from './VortexTarget';
import { ArtEffects } from './ArtEffects';

const fixed = R.QueryFilterFlags.EXCLUDE_SENSORS | R.QueryFilterFlags.ONLY_FIXED;
export class BladeArts {
  readonly effects: ArtEffects;
  private marker?: VortexTarget;
  private air?: BladeCue;
  private traveled = 0;
  private pending = 0;
  private aimStart = 0;
  private offline?: ReturnType<typeof pillarTrail>;
  private localCast = false;

  private path = new T.Vector3();
  private aimKey?: string;
  private message = '';
  get aiming() {
    return this.aimKey;
  }
  get rideHeight() {
    const a = this.air?.art;
    return a?.kind === 'pillar' ? a.o.height : 0;
  }
  get moving() {
    return !!this.air || !!this.pending;
  }
  get title() {
    return this.message;
  }
  constructor(
    private g: any,
    hit: (p: T.Vector3, time: number, angle: number) => void,
  ) {
    this.effects = new ArtEffects(g, hit);
  }
  aim(key: string, now: number) {
    this.aimKey = key;
    this.aimStart = now;
  }
  release() {
    this.aimKey = undefined;
    this.message = '';
    this.marker?.hide();
  }
  cancel() {
    this.release();
    if (this.air?.art?.kind === 'pillar') this.effects.stop(this.air.id);
    this.air = undefined;
    this.offline = undefined;
    this.pending = 0;
  }
  clear() {
    this.cancel();
    this.offline = undefined;
    this.effects.clear();
  }
  dispose() {
    this.clear();
    this.marker?.dispose();
    this.effects.dispose();
  }
  private get decal() {
    return (this.marker ??= new VortexTarget(this.g));
  }
  prepare(kind: ArtName, dir: T.Vector3, o: ArtOptions) {
    const g = this.g,
      actor = g.character,
      p = actor.getPosition();
    const grounded = actor.grounded && !actor.isFlying && !actor.noClip;
    if (kind === 'flying') {
      const direction = g.sceneManager.camera.getWorldDirection(new T.Vector3());
      // Flight aims with the rendered camera, including free pitch and yaw.
      const pitch = grounded ? 0 : Math.asin(T.MathUtils.clamp(direction.y, -1, 1));
      if (!grounded && Math.hypot(direction.x, direction.z) > 0.001) dir.copy(direction).setY(0).normalize();
      direction.copy(dir).multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
      const ray = new R.Ray({ x: p.x, y: p.y + 1.05, z: p.z }, direction);
      const wall = g.world.castRay(ray, o.flying.range, true, fixed, undefined, actor.collider);
      return makeArt(kind, o, p, grounded, {
        pitch,
        distance: wall?.timeOfImpact ?? o.flying.range,
        target: p,
      });
    }
    if (kind === 'pillar') return makeArt(kind, o, p, grounded, { target: p });
    const q = this.decal.floor(dir.x, dir.z, o[kind].range, p);
    if (!q) return;
    if (kind === 'wave') {
      if (!this.clearArc(p, q, o.wave.height)) return;
      const toward = q.clone().sub(p).setY(0);
      if (toward.lengthSq() > 0.1) dir.copy(toward.normalize());
    }
    return makeArt(kind, o, p, grounded, { target: q });
  }
  private clearArc(p: T.Vector3, q: T.Vector3, height: number) {
    const g = this.g,
      from = p.clone(),
      to = new T.Vector3(),
      dir = new T.Vector3();
    // Sample the curved path at chest height before committing. The actual
    // character capsule still resolves edges, moving obstacles and landings.
    from.y += 0.9;
    for (let i = 1; i <= 10; i++) {
      jumpPoint(p, q, height, i / 10, to);
      to.y += 0.9;
      dir.copy(to).sub(from);
      const d = dir.length();
      if (
        d > 0.001 &&
        g.world.castRay(new R.Ray(from, dir.normalize()), d, true, fixed, undefined, g.character.collider)
      )
        return false;
      from.copy(to);
    }
    return true;
  }
  wait(now: number) {
    this.pending = now + 1500;
  }
  receive(c: BladeCue, own: boolean) {
    const a = c.art!;
    if (c.cancelled) {
      this.effects.stop(c.id);
      if (own && this.air?.id === c.id) this.cancel();
      return;
    }
    if (a.kind === 'flying' || c.tracking) {
      if (own && this.air?.id === c.id) this.cancel();
      this.effects.play(c);
      return;
    }
    if (a.kind === 'pillar') this.effects.play(c);
    if (!own) return;
    this.pending = 0;
    this.localCast = c.id.startsWith('local-');
    this.air = c;
    this.traveled = 0;
    if (this.localCast && a.kind === 'pillar') this.offline = pillarTrail(c.origin);
  }
  steer(step: T.Vector3, now: number, dt: number) {
    const c = this.air,
      a = c?.art;
    if (!c || !a || a.kind === 'flying') return false;
    const age = now - c.stamp,
      duration = a.kind === 'wave' ? a.o.jump : artEnd(a);
    if (age > duration + 100) return false;
    const actor = this.g.character;
    const p = actor.getPosition();
    actor.verticalVelocity = 0;
    actor.momentum.set(0, 0, 0);
    if (a.kind === 'wave') {
      jumpPoint(c.origin, a.target, a.o.height, (age + dt * 1000) / duration, step);
      step.sub(p);
      if (age + dt * 1000 >= duration) step.y += actor.noClip ? 0.035 : -0.08;
    } else {
      const t = T.MathUtils.smoothstep(age + dt * 1000, 0, a.start);
      const distance = a.o.length * artProgress(a, age + dt * 1000);
      const advance = Math.min(Math.max(0, distance - this.traveled), dt * 65);
      this.traveled = distance;
      const forward = this.g.cameraController.getForwardDirection();
      step.copy(forward).setY(0).normalize().multiplyScalar(advance);
      step.y = c.origin.y + a.o.height * t - p.y;
    }
    // Limit correction after a dropped frame. Never teleport past a wall.
    step.clampLength(0, Math.min(0.085, dt) * 120);
    return true;
  }
  update(now: number, kit?: ArtOptions) {
    this.effects.update(now);
    if (this.pending && now > this.pending) this.pending = 0;
    const g = this.g;
    if (!kit) return;
    if (this.aimKey) {
      const dir = g.cameraController.getForwardDirection(),
        p = g.character.getPosition();
      const q = this.decal.floor(dir.x, dir.z, kit.wave.range, p);
      if (q && this.clearArc(p, q, kit.wave.height)) {
        this.decal.preview(p, q, kit.wave.radius, kit.wave.height, now - this.aimStart);
        this.message = 'SUELTA PARA SALTAR · ' + Math.round(q.distanceTo(p)) + ' m';
      } else {
        this.decal.hide();
        this.message = 'TRAYECTORIA BLOQUEADA';
      }
      return;
    }
    const c = this.air,
      a = c?.art;
    if (!c || !a || a.kind === 'flying') return;
    const age = now - c.stamp;
    if (a.kind === 'pillar') {
      const p = g.character.getPosition(),
        dir = g.cameraController.getForwardDirection();
      if (this.offline && age >= a.start) {
        const { cut } = advancePillar(this.offline, c, a, p, age);
        if (cut) g.rifts.addScar(cut);
      }
      const remaining = artEnd(a) - age;
      if (remaining <= 0) {
        if (this.offline) {
          const finish = pillarFinish(c, a, this.offline.point);
          if (finish) g.blade.vortex.localFinish(finish);
        }
        this.air = undefined;
        this.offline = undefined;
        this.release();
        return;
      }
      const reach = Math.min(a.o.range, a.o.length * (1 - artProgress(a, age)));
      this.decal.guide(p, dir, reach, a.o.radius, age);
      this.message = 'DIRIGE EL PILAR · ' + (remaining * 0.001).toFixed(1) + ' s';
    } else if (a.kind === 'wave' && age < a.o.jump) {
      this.decal.preview(
        new T.Vector3().copy(c.origin),
        new T.Vector3().copy(a.target),
        a.o.radius,
        a.o.height,
        age,
      );
      this.message = 'SALTO · ' + ((a.o.jump - age) * 0.001).toFixed(1) + ' s';
    } else {
      this.marker?.hide();
      this.message = '';
      if (this.localCast) {
        a.target = g.character.getPosition();
        this.receive({ ...c, tracking: true }, true);
      } else if (age > a.start + 800) this.cancel();
    }
  }
}
