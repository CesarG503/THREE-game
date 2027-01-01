import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {
  SWORD_ID,
  isSwordItem,
  skillKit,
  bladeClock,
  advanceBlade,
  guarding,
  BARRAGE,
  RUN_MS,
  ROLL_MS,
  DEFENSE_MS,
  strike,
  inReach,
  type BladeCue,
  type BladeHit,
  type BladeMove,
} from '../../../server/shared/sword';
import { impactPresets, type ImpactSequence } from './ImpactFrames';
import { CHARGE_MS, HELD, aimingVortex, blastTime } from '../../../server/shared/vortex';
import { VortexSystem } from './VortexSystem';
import { isArt, type Art } from '../../../server/shared/bladeArts';
import { BladeArts } from './BladeArts';
import { BladeHUD } from './BladeHUD';
import { BladeEffects } from './BladeEffects';
import { SwordItem, bladeSequence } from '../items/SwordItem';

const up = new T.Vector3(0, 1, 0);
type Motion = { cue: BladeCue; age: number; previous: number };
function model(avatar: any): T.Object3D | undefined {
  return avatar?.currentType === 'polygon'
    ? avatar.polygonModel?.model
    : avatar?.currentType === 'glb'
      ? avatar.glbModel?.model
      : avatar?.polygonModelSkin?.model;
}
export class BladeCombat {
  private hud?: BladeHUD;
  private effects: BladeEffects;
  private clock = bladeClock();
  private item?: Pick<SwordItem,'uid'|'blade'>;
  private bufferedAge?: number;
  readonly arts: BladeArts;
  readonly vortex: VortexSystem;
  private pending = new Map<string, BladeCue>();
  private motion = new Map<string, Motion>();
  private seen = new Set<string>();

  private buffered = 0;
  private dash?: { dir: T.Vector3; start: number; roll: boolean };
  private holdKey?: string;
  private released = false;
  private renewed = 0;
  private lastTarget = new T.Vector3(Infinity, Infinity, Infinity);
  private waitingUntil = 0;
  private delayed?: {
    art?: Art;
    release?: string;
    move: BladeMove;
    dx: number;
    dz: number;
    until: number;
    roll: boolean;
    elapsed?: number;
  };
  private fallback = new Map<any, { model: T.Object3D; grip: T.Group }>();
  private lastFeedback = '';
  constructor(private g: any) {
    this.effects = new BladeEffects(g);
    this.vortex = new VortexSystem(g);
    this.arts = new BladeArts(g, (...args) => this.effects.hit(...args));
    const signal = g.inputEvents.signal;
    window.addEventListener('keyup', (e) => this.lift(e.code), { capture: true, signal });
    window.addEventListener('mouseup', (e) => this.lift('Mouse' + e.button), { capture: true, signal });
    window.addEventListener('blur', () => this.cancel(), { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.reset();
      },
      { signal },
    );
  }
  private get own() {
    return this.g.networkManager?.playerId ?? 'self';
  }
  private get equipped(): Pick<SwordItem,'uid'|'blade'> | undefined {
    const i = this.g.inventoryManager?.getCurrentItem();
    return isSwordItem(i) && i.blade ? i : undefined;
  }
  private now() {
    return this.g.networkManager?.serverNow?.() ?? Date.now();
  }
  private available() {
    const g = this.g;
    return !!(
      this.equipped &&
      g.character &&
      !g.character.isDead &&
      !g.vehicleSystem?.mounted &&
      !g.checkpointSystem?.recovery?.active &&
      !g.playSession?.inLobby &&
      !g.networkManager?.switchingSpace &&
      !g.networkManager?.awaitingMatch &&
      !g.playerConfigManager?.getCurrentProfile?.()?.disableInteraction &&
      !g.interaction?.blocksGameplayActions &&
      g.inputManager?.enabled &&
      !document.hidden
    );
  }
  private riftKey?: string;
  private lift(code?: string) {
    if (code && this.arts.aiming === code) {
      this.arts.release();
      if (this.available() && this.item === this.equipped) this.press('wave', true);
      return;
    }
    if (this.riftKey && code === this.riftKey) {
      this.riftKey = undefined;
      if (this.available() && this.item === this.equipped) this.g.rifts.release();
      else this.g.rifts.cancel();
    }
    if (this.holdKey && this.holdKey === code) this.released = true;
  }
  interruptForScene() {
    this.cancel();
    this.g.rifts.cancel();
  }
  private cancel() {
    if (this.riftKey) {
      this.g.rifts.cancel();
      this.riftKey = undefined;
    }
    if (this.holdKey || this.waitingUntil || this.vortex.charging) {
      if (!this.item?.blade.tuning.vortex.chain) this.clock.lock = 0;
      this.holdKey = undefined;
      this.released = false;
    }
    if (
      this.arts.moving ||
      this.waitingUntil ||
      this.clock.window ||
      this.pending.size ||
      this.dash ||
      this.vortex.charging
    ) {
      if (this.g.networkManager?.isConnected) this.g.networkManager.sendPlayerAction('bladeCancel', {});
    }
    if (this.motion.delete(this.own) || this.dash) this.effects.stopRun(this.own);
    this.waitingUntil = 0;
    this.arts.cancel();
    this.clock.flying = undefined;
    this.vortex.cancel();
    this.clock.runUntil = 0;
    if (this.g.character?.polygonModelSkin?.motion)
      this.g.character.polygonModelSkin.motion.attack = undefined;
    this.clock.defense = undefined;
    this.clock.window = undefined;
    this.clock.last = -Infinity;
    this.bufferedAge = undefined;
    this.pending.clear();
    this.dash = undefined;
    this.buffered = 0;
    this.delayed = undefined;
  }
  newRound(keepRoomEffects = false) {
    this.reset();
    if (!keepRoomEffects) this.vortex.clear();
    this.clock = bladeClock();
    this.seen.clear();
  }
  reset() {
    this.restorePose();
    this.cancel();
    this.motion.clear();
    this.arts.clear();
    this.g.impacts?.clear();
    this.hud?.hide();
    for (const item of this.fallback.values()) item.grip.removeFromParent();
    this.fallback.clear();
    this.effects.update(Infinity);
  }
  hasKey(code: string) {
    const kit = this.equipped?.blade;
    return this.available() && !!kit?.slots[kit.keys.indexOf(code)]?.skill;
  }
  pressKey(code: string) {
    if (code === 'Mouse0' && this.guarding) {
      this.press('barrage');
      return;
    }
    const i = this.equipped?.blade.keys.indexOf(code) ?? -1;
    if (i >= 0) this.pressSlot(i);
  }
  pressSlot(i: number) {
    if (!this.available()) return;
    if (this.equipped?.blade.keys[i] === 'Mouse0' && this.guarding) {
      this.press('barrage');
      return;
    }
    const move = this.equipped?.blade.slots[i]?.skill;
    if (move) this.press(move);
  }
  get guarding() {
    return !!this.equipped && guarding(this.clock, this.now());
  }
  get running() {
    return !!this.dash && this.now() - this.dash.start < RUN_MS && !!this.equipped;
  }
  private bind() {
    if (this.item === this.equipped) return;
    this.cancel();
    this.item = this.equipped;
  }
  press(move: BladeMove, releasedWave = false) {
    if (!this.available() || this.vortex.frozen) return;
    this.bind();
    const g = this.g,
      now = this.now(),
      kit = this.equipped!.blade;
    const w = move === 'barrage' ? this.clock.defense : this.clock.window;
    const elapsed = w ? now - w.start : undefined;
    const throwing = move === 'vortex' && this.vortex.charging;
    if (!throwing && move !== 'barrage' && (now < this.clock.lock || g.impacts.stopped)) {
      if (move === 'cut' && this.clock.lock - now < 180 && w?.mode !== 'require' && !this.guarding) {
        this.buffered = now + 210;
        this.bufferedAge =
          elapsed === undefined ? undefined : Math.max(elapsed, this.clock.lock - (w?.start ?? now) - 45);
      }
      return;
    }
    if (this.riftKey && !kit.tuning.rift.chain) return;
    if (
      this.arts.aiming ||
      (this.arts.moving && ['wave', 'pillar', 'dash', 'vortex', 'descent'].includes(move))
    )
      return;
    if (
      (move === 'wave' || move === 'pillar' || move === 'descent') &&
      (this.vortex.charging || this.waitingUntil)
    )
      return;
    if (move === 'wave' && !releasedWave) {
      const slot = kit.slots.findIndex((s) => s.skill === 'wave');
      if (slot < 0 || now < (this.clock.ready.wave ?? 0) || (this.guarding && !kit.tuning.guard.chain))
        return;
      const key = kit.keys[slot]!;
      if (
        !key.startsWith('Wheel') &&
        (kit.slots[slot]!.mode === 'off' || (w?.skill === 'wave' && now < w.end))
      ) {
        this.arts.aim(key, now);
        return;
      }
    }
    if (move === 'rift') {
      const index = kit.slots.findIndex((s) => s.skill === 'rift');
      if (index < 0 || (this.guarding && !kit.tuning.guard.chain)) return;
      if (g.rifts.begin({ uid: this.item!.uid, rift: kit.rift }, this.item)) this.riftKey = kit.keys[index];
      return;
    }
    const face = g.cameraController.getForwardDirection().clone() as T.Vector3;
    const dir = face.clone();
    let roll = false;
    if (move === 'dash') {
      const k = g.inputManager.keys;
      const x = Number(!!k.right) - Number(!!k.left),
        z = Number(!!k.forward) - Number(!!k.backward);
      if (x || z) dir.multiplyScalar(z).addScaledVector(g.cameraController.getRightDirection(), x);
      roll = (x !== 0 || z < 0) && !g.character.isFlying && !g.character.noClip;
    }
    dir.y = 0;
    if (dir.lengthSq() < 0.001) return;
    dir.normalize();
    if (throwing) {
      const cast = this.vortex.charge(now)!;
      if (cast.options.hold && !this.released) return;
      if (this.vortex.release(dir, now)) {
        this.holdKey = undefined;
        this.released = false;
        if (g.networkManager?.isConnected) {
          this.delayed = { move, release: cast.id, dx: dir.x, dz: dir.z, until: now + 240, roll: false };
          this.send();
        } else {
          if (!kit.tuning.vortex.chain) this.clock.lock = cast.launch + 150;
          this.clock.ready.vortex = Math.max(this.clock.ready.vortex ?? 0, blastTime(cast) + 100);
        }
      }
      return;
    }
    const age =
      this.buffered && move === 'cut' && this.bufferedAge !== undefined ? this.bufferedAge : elapsed;
    this.buffered = 0;
    const art = isArt(move) ? this.arts.prepare(move, dir, kit.arts) : undefined;
    if (isArt(move) && !art) {
      this.hud?.notice('BUSCA UNA SUPERFICIE LIBRE', now);
      return;
    }
    const action = advanceBlade(this.clock, kit, move, now, 0, age);
    if (!action) return;
    if (g.networkManager?.isConnected) {
      this.delayed = { move, dx: dir.x, dz: dir.z, until: now + 240, roll, elapsed: age, art };
      this.send();
    }
    if (action.kind === 'focus') return;
    if (action.kind === 'miss') {
      this.motion.delete(this.own);
      this.hud?.notice('FUERA DE RITMO', now);
      return;
    }
    const { step, grade, factor } = action;
    if (grade)
      this.hud?.notice(
        (grade === 'good' ? 'PERFECTO' : 'FUERA DE RITMO') + ' · ' + Math.round(factor * 100) + ' %',
        now,
      );
    const cue: BladeCue = {
      type: 'bladeCue',
      art,
      id: 'local-' + now,
      owner: this.own,
      origin: g.character.getPosition(),
      move,
      step,
      stamp: now,
      dx: dir.x,
      dz: dir.z,
      roll,
      grade,
      factor,
    };
    if (move === 'echo') {
      if (!g.networkManager?.isConnected) this.vortex.echo.local(cue, kit.echo);
      return;
    }
    if (move === 'dash') this.dash = { dir, start: now, roll };
    else if (move !== 'guard') g.character.cancelProtectionOnAttack?.();
    if (art) {
      if (g.networkManager?.isConnected) {
        if (art.kind !== 'flying') this.arts.wait(now);
        return;
      }
      this.arts.receive(cue, true);
    }
    if (move === 'descent') {
      if (g.networkManager?.isConnected) return;
      this.vortex.localDescent(cue, kit.descent);
    }
    if (move === 'vortex') {
      if (kit.vortex.hold) {
        this.holdKey = kit.keys[kit.slots.findIndex((s) => s.skill === 'vortex')];
        this.released = false;
        this.renewed = now;
      }
      if (!g.networkManager?.isConnected) this.vortex.local(cue, kit.vortexRadius, kit.vortex);
      else {
        this.waitingUntil = now + 4000;
        return;
      }
    }
    this.animate(cue);
    if (move === 'cut' || move === 'barrage' || move === 'heavy') g.javaGear?.swordUsed(this.item);
  }
  private send() {
    const n = this.g.networkManager,
      d = this.delayed;
    if (!d) return;
    if (this.now() > d.until) {
      this.delayed = undefined;
      return;
    }
    if (n.lastWeapon !== SWORD_ID) return;
    const item = this.equipped!;
    n.sendPlayerAction('bladeStart', {
      uid: item.uid,
      slot: this.g.inventoryManager.currentSlotIndex,
      ...(this.g.gameMode === 'play' ? {} : { kit: skillKit(item.blade) }),
      ...(d.move === 'barrage' ? { clearance: this.lanes(d.dx, d.dz) } : {}),
      move: d.move,
      release: d.release,
      target:
        d.move === 'vortex'
          ? this.vortex.pick(d.dx, d.dz, item.blade.vortex)
          : d.art && d.art.kind !== 'flying'
            ? d.art.target
            : undefined,
      ...(d.art?.kind === 'flying' ? { pitch: d.art.pitch, distance: d.art.distance } : {}),
      dx: d.dx,
      dz: d.dz,
      roll: d.roll,
      elapsed: d.elapsed,
    });
    this.delayed = undefined;
  }
  // Integrate only this frame. The controller resolves slopes and obstacles.
  // No positional catch-up after backgrounding or hit stop.
  displace(v: T.Vector3, dt: number) {
    if (dt <= 0) return;
    if (this.arts.moving && this.available() && this.arts.steer(v, this.now(), dt)) return;
    if (this.vortex.steer(v, dt)) return;
    if (this.guarding) v.multiplyScalar(0.42);
    const d = this.dash;
    if (!d) return;
    const age = this.now() - d.start;
    if (!this.available()) {
      this.cancel();
      return;
    }
    if (age >= RUN_MS) {
      this.dash = undefined;
      return;
    }
    const rolling = d.roll && age < ROLL_MS;
    if (!rolling && age > ROLL_MS && v.lengthSq() > 0.00001) {
      const next = v.clone().setY(0).normalize();
      const diff = Math.atan2(next.x * d.dir.z - next.z * d.dir.x, next.dot(d.dir));
      d.dir.applyAxisAngle(up, T.MathUtils.clamp(diff, -dt * 7, dt * 7));
    }
    const actor = this.g.character;
    const sprint = Math.max(9.5, actor.runSpeed * 1.12, actor.speed * (actor.noClip ? 2.2 : 1.55));
    const speed =
      sprint *
      ((this.equipped?.blade.runSpeed ?? 100) / 100) *
      (rolling ? 0.86 + 0.38 * Math.sin((Math.PI * age) / ROLL_MS) : 1 + 0.33 * Math.exp(-age / 180));
    const fade = T.MathUtils.smoothstep(age, RUN_MS - 240, RUN_MS);
    v.multiplyScalar(fade).addScaledVector(d.dir, Math.min(0.06, dt) * speed * (1 - fade));
  }

  private animate(a: BladeCue) {
    const motion = { cue: a, age: Math.max(0, this.now() - a.stamp), previous: performance.now() };
    this.motion.set(a.owner, motion);
    const actor = a.owner === this.own ? this.g.character : this.g.networkManager?.remotePlayers.get(a.owner);
    if (actor?.polygonModelSkin?.motion) actor.polygonModelSkin.motion.attack = motion;
    this.effects.swing(a);
  }
  receive(event: BladeCue | BladeHit) {
    if (event.type === 'bladeCue' && event.echo) {
      this.vortex.echo.receive(event.echo);
      return;
    }
    if (event.type === 'bladeCue' && event.vortex) {
      if (event.vortex.pillar) {
        this.vortex.receive(event.vortex, event.cancelled);
        return;
      }
      if (event.vortex.descent) {
        this.vortex.receive(event.vortex, event.cancelled);
        if (event.tracking) return;
        if (!event.cancelled && event.owner === this.own) this.vortex.sampleFloor(event.vortex);
        if (!event.cancelled && this.vortex.frozen) {
          this.interruptForScene();
        }
        if (!event.cancelled && this.now() - event.stamp < 900) this.animate(event);
        return;
      }
      if (event.tracking) {
        this.vortex.receive(event.vortex, false, true);
        return;
      }
      this.vortex.receive(event.vortex, event.cancelled);
      if (event.owner === this.own) {
        this.waitingUntil = 0;
        const cast = event.vortex;
        if (event.cancelled || cast.launch !== HELD) {
          this.holdKey = undefined;
          this.released = false;
          if (!this.equipped?.blade.tuning.vortex.chain)
            this.clock.lock = event.cancelled ? 0 : cast.launch + (event.stamp > cast.stamp ? 150 : 0);
          if (!event.cancelled)
            this.clock.ready.vortex = Math.max(this.clock.ready.vortex ?? 0, blastTime(cast) + 100);
        }
      }
      if (!event.cancelled && this.now() - event.stamp < 900) this.animate(event);
      if (!event.cancelled) return;
    }
    if (event.type === 'bladeCue' && event.art) {
      const own = event.owner === this.own;
      if (document.hidden) return;
      if (
        own &&
        !event.tracking &&
        (!this.available() || !this.equipped?.blade.slots.some((s) => s.skill === event.move))
      )
        return;
      if (event.cancelled || event.tracking || this.now() - event.stamp < 900) this.arts.receive(event, own);
      if (event.cancelled) {
        if (this.motion.get(event.owner)?.cue.id === event.id) this.motion.delete(event.owner);
        return;
      }
      if (!event.tracking && this.now() - event.stamp < 900) {
        if (own && event.art.kind === 'flying') {
          this.clock.flying = {
            step: event.step,
            end: event.stamp + (event.step === 3 ? 550 : event.art.o.combo),
          };
          this.clock.ready.flying =
            event.stamp + (event.step === 3 ? event.art.o.cooldown * 1000 : event.art.o.interval);
        }
        this.animate(event);
      }
      return;
    }
    if (
      (document.hidden || this.now() - event.stamp > 900) &&
      !(event.type === 'bladeHit' && event.move === 'echo' && event.damage > 0)
    )
      return;
    const g = this.g,
      own = this.own;
    if (event.type === 'bladeCue') {
      if (event.cancelled) {
        this.motion.delete(event.owner);
        const avatar =
          event.owner === this.own ? g.character : g.networkManager.remotePlayers.get(event.owner);
        if (avatar?.polygonModelSkin?.motion) avatar.polygonModelSkin.motion.attack = undefined;
        this.effects.stopRun(event.owner);
        return;
      }
      if (event.owner !== own) this.animate(event);
      else if (
        event.move !== 'barrage' &&
        this.equipped &&
        this.item === this.equipped &&
        strike(event.move, event.step).max
      ) {
        this.pending.set(event.id, event);
      }
      return;
    }
    const key = event.id + '|' + event.victim + '|' + (event.wave ?? 0);
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (this.seen.size > 128) this.seen.delete(this.seen.values().next().value!);
    const victim = event.victim === own,
      attacker = event.owner === own;
    const pos = new T.Vector3().copy(event.point);
    const actor = victim ? g.character : g.networkManager.remotePlayers.get(event.victim);
    const impulse = victim ? event.impulse : attacker ? event.counter : undefined;
    if (
      impulse &&
      !g.character.isDead &&
      !g.character.noClip &&
      this.now() - event.stamp < 450 &&
      !this.vortex.charging
    ) {
      const force = new T.Vector3().copy(impulse);
      const ride = g.vehicleSystem;
      if (event.move === 'echo' && ride?.mounted) {
        // The driver owns vehicle physics. Passengers share the same push.
        if (ride.isDriver) ride.applyImpulse(ride.mounted, force);
      } else g.character.applyImpulse(force);
    }
    if (event.damage > 0 && victim && !g.character.isDead && !g.character.noClip) {
      g.character.takeDamage(
        event.damage,
        event.id.endsWith('-burn') && attacker
          ? undefined
          : {
              shooterPlayerId: event.owner,
              weaponId: SWORD_ID,
              weaponLabel:
                event.move === 'pillar'
                  ? 'Hellfire Pillar'
                  : event.move === 'echo'
                    ? 'Eco del reloj'
                    : event.move === 'descent'
                      ? 'Fire God Sword Descent'
                      : event.move === 'vortex'
                        ? 'Vórtice astral'
                        : 'Defensa astral',
              projectileId: event.id,
              headshot: false,
            },
      );
    }
    if (
      event.move === 'echo' ||
      (event.move === 'pillar' && (event.id.endsWith('-finish') || event.id.endsWith('-burn'))) ||
      event.move === 'descent' ||
      event.move === 'vortex' ||
      this.now() - event.stamp > 420
    )
      return;
    const a = this.motion.get(event.owner)?.cue;
    this.effects.hit(pos, event.stamp, a ? Math.atan2(a.dx, a.dz) : 0);
    if ((!attacker && !victim) || event.id === this.lastFeedback) return;
    this.lastFeedback = event.id;
    const opt = this.equipped?.blade;

    const name =
      event.move === 'rain' || event.move === 'barrage' || event.move === 'wave' || event.move === 'pillar'
        ? 'magic'
        : event.move === 'heavy'
          ? 'heavy'
          : event.step === 3
            ? 'finisher'
            : event.step === 2
              ? 'counter'
              : 'strike';
    const preset = impactPresets[name]!;
    const seq: ImpactSequence = bladeSequence(opt, preset);
    g.impacts.play(seq, {
      ...opt,
      point: pos,
      target: model(actor),
      intensity: opt?.style === 'none' ? 0 : (opt?.intensity ?? 0.85) * (victim ? 0.66 : 1),
      stopMs: Math.round((((opt?.stop ?? 55) * preset.stopMs) / 55) * (victim ? 0.65 : 1)),
    });
  }
  // Measure the static corridor once. No per-wave raycasts or contact packets.
  private lanes(dx: number, dz: number) {
    const { character, world } = this.g;
    const start = character.getPosition(),
      dir = new T.Vector3(dx, 0, dz);
    start.y += 1.05;
    return Array.from({ length: BARRAGE.lanes }, (_, i) => {
      const side = ((2 * i) / (BARRAGE.lanes - 1) - 1) * BARRAGE.width;
      const origin = start.clone();
      origin.x += dz * side;
      origin.z -= dx * side;
      const hit = world.castRay(
        new R.Ray(origin, dir),
        BARRAGE.range,
        true,
        R.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        character.collider,
        undefined,
        (col: R.Collider) => !col.parent()?.isKinematic(),
      );
      return hit?.timeOfImpact ?? BARRAGE.range;
    });
  }
  private contact(a: BladeCue) {
    const g = this.g,
      n = g.networkManager,
      targets: string[] = [];
    const from = new T.Vector3().copy(a.origin);
    from.y += 1.05;
    const dir = new T.Vector3();
    for (const [id, player] of n.remotePlayers) {
      const p = player.targetPosition ?? player.currentPosition;
      if (!p || !inReach(a, p, 0.16)) continue;
      dir.copy(p);
      dir.y += 1.05;
      dir.sub(from);
      const distance = dir.length();
      if (
        distance > 0.3 &&
        g.world.castRay(
          new R.Ray(from, dir.normalize()),
          distance - 0.15,
          true,
          R.QueryFilterFlags.EXCLUDE_SENSORS,
          undefined,
          g.character.collider,
          undefined,
          (col: R.Collider) => col.handle !== player.collider?.handle && !col.parent()?.isKinematic(),
        )
      )
        continue;
      targets.push(id);
      if (targets.length >= strike(a.move, a.step).max) break;
    }
    if (targets.length) n.sendPlayerAction('bladeContact', { uid: this.equipped?.uid, id: a.id, targets });
  }
  // Add sword motion over the existing rig for one render only. Restore
  // before the next animation tick, even if changing weapons mid-roll.
  private saved = new WeakMap<T.Object3D, { q: T.Quaternion; p: T.Vector3 }>();
  private touched: T.Object3D[] = [];
  private layer(bone?: T.Object3D) {
    if (!bone) return;
    let base = this.saved.get(bone);
    if (!base) {
      base = { q: new T.Quaternion(), p: new T.Vector3() };
      this.saved.set(bone, base);
    }
    base.q.copy(bone.quaternion);
    base.p.copy(bone.position);
    this.touched.push(bone);
  }
  restorePose() {
    for (const o of this.touched) {
      const base = this.saved.get(o)!;
      o.quaternion.copy(base.q);
      o.position.copy(base.p);
    }
    this.touched.length = 0;
  }
  private handRotation = new T.Quaternion();
  private jointRotation = new T.Quaternion();
  private handScale = new T.Vector3();
  private angles = new T.Euler();
  private bladeDirection = new T.Vector3();
  private safeDirection = new T.Vector3();
  private identity = new T.Quaternion();
  private pose(actor: any, motion: Motion | undefined, now: number) {
    const skin = actor?.polygonModelSkin,
      root = model(actor);
    if (!root) return;
    const java=skin?.heldItem?.javaBlade || skin?.heldItem?.type==='java_item' && isSwordItem(skin.heldItem);
    if (skin?.motion) skin.motion.attack = motion;
    let grip = java ? skin.javaSwordGrip : skin?.heldItemMesh;
    if (!java && actor.currentType !== 'skin') {
      let f = this.fallback.get(actor);
      if (!f || f.model !== root) {
        f?.grip.removeFromParent();
        let hand = actor.polygonModel?.polyLeftArm;
        if (actor.currentType === 'glb') {
          hand = actor.glbModel?.swordHand;
          if (!hand)
            root.traverse((b) => {
              if (/(rightHand|hand[_.-]?r)$/i.test(b.name)) hand = b;
            });
        }
        f = { model: root, grip: new SwordItem().getEquipMesh() };
        this.fallback.set(actor, f);
        (hand ?? root).add(f.grip);
        f.grip.position.set(
          ...((hand ? (actor.currentType === 'glb' ? [0, 0, 0] : [0, -0.51, 0]) : [0.4, 1, 0.35]) as [
            number,
            number,
            number,
          ]),
        );
      }
      grip = f.grip;
    }
    if (!grip) return;
    const t = now * 0.001;
    const glow = grip.getObjectByName('astralGlow');
    if (glow) glow.material.uniforms.t.value = t;
    // The locomotion driver already posed the body, including the tuck and
    // the rotation. Only the grip remains, in the animated hand's space.
    const frame = skin?.motion?.frame;
    if (frame?.sword && (actor.currentType !== 'glb' || actor.glbModel?.swordHand)) {
      const { x, y, z } = frame.grip;
      this.layer(grip);
      grip.rotation.set(x - frame.bends.elbowR, y, z);
      if (actor.currentType === 'polygon') {
        const bend = frame.bends.elbowR;
        grip.position.set(0, -0.35 - 0.29 * Math.cos(bend), 0.29 * Math.sin(bend));
      }
      if (actor.currentType === 'glb' && grip.parent) {
        if (actor.glbModel.isMario) grip.position.set(0.092, -0.044, 0.008);
        // Bone axes and units vary. Reconstruct the authored sword orientation
        // from the same frame as the block hand, without inheriting wrist twist.
        const q = grip.parent.getWorldQuaternion(this.handRotation).invert();
        q.multiply(skin.model.quaternion);
        for (const joint of [frame.joints.body, frame.joints.torso, frame.joints.armR]) {
          this.angles.set(joint.x, joint.y, joint.z);
          q.multiply(this.jointRotation.setFromEuler(this.angles));
        }
        grip.quaternion.premultiply(q);
        grip.parent.getWorldScale(this.handScale);
        grip.scale.setScalar(1 / Math.max(0.00001, Math.abs(this.handScale.x)));
      }
      if (frame.carry > 0 && grip.parent) {
        // Keep the point forward and outside the tumbling body. Correct in
        // hand space so the same grip works through a full turn on every rig.
        const hand = grip.parent.getWorldQuaternion(this.handRotation).invert();
        const target = this.safeDirection
          .set(-0.34, 0.12, 1)
          .normalize()
          .applyQuaternion(skin.model.quaternion)
          .applyQuaternion(hand);
        this.bladeDirection.set(0, 0, 1).applyQuaternion(grip.quaternion);
        this.jointRotation
          .setFromUnitVectors(this.bladeDirection, target)
          .slerp(this.identity, 1 - frame.carry);
        grip.quaternion.premultiply(this.jointRotation);
      }
      return;
    }
    let swing = 0,
      side = 1,
      raise = 0,
      turn = 0,
      block = 0,
      run = 0,
      fold = 0,
      cast = 0;
    const rig = actor.currentType === 'skin' && !skin.isFirstPerson ? skin : null;
    const pivot = rig?.pivotGroup;
    this.layer(pivot);
    if (motion) {
      const { cue: a, age } = motion;
      const smooth = T.MathUtils.smoothstep;
      if (a.move === 'guard') {
        block = smooth(age, 0, 160) * (1 - smooth(age, DEFENSE_MS - 155, DEFENSE_MS));
      } else if (a.move === 'dash') {
        const roll = a.roll && age < ROLL_MS;
        run = smooth(age, 0, roll ? 140 : 190) * (1 - smooth(age, RUN_MS - 250, RUN_MS));
        if (roll) {
          const progress = smooth(age, 0, ROLL_MS);
          fold = Math.sin(Math.PI * progress);
          if (pivot) {
            const axis = new T.Vector3(a.dz, 0, -a.dx)
              .applyQuaternion(root.quaternion.clone().invert())
              .normalize();
            pivot.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(axis, 2 * Math.PI * progress));
            pivot.position.y += 0.06 * fold;
          } else if (!skin?.isFirstPerson) {
            this.layer(root);
            const center = new T.Vector3(0, 0.85, 0);
            root.quaternion.premultiply(
              new T.Quaternion().setFromAxisAngle(new T.Vector3(a.dz, 0, -a.dx), 2 * Math.PI * progress),
            );
            root.position.y += 0.85 - 0.15 * fold;
            root.position.sub(center.applyQuaternion(root.quaternion));
          }
        }
      } else if (a.art && a.art.kind !== 'flying') {
        const end = a.art.kind === 'wave' ? a.art.o.jump : a.art.o.aim + a.art.o.travel;
        raise = smooth(age, 0, 180) * (1 - smooth(age, end - 130, end + 70));
        swing = smooth(age, end - 120, end) * (1 - smooth(age, end, end + 260));
        turn = 0.55 * raise - 0.6 * swing;
      } else if (a.move === 'vortex' || a.move === 'descent') {
        raise = smooth(age, 0, 270);
        cast = raise;
        block = 0.3 * raise;
      } else if (a.move === 'barrage') {
        block = 1 - smooth(age, 0, 170);
        cast = smooth(age, 0, 180) * (1 - smooth(age, 1010, 1430));
        swing = cast * (0.55 + 0.1 * Math.cos((age * Math.PI) / 60));
      } else {
        side = a.step === 2 ? -1 : 1;
        const spec = strike(a.move, a.step);
        const ratio = T.MathUtils.clamp((age - spec.windup + 92) / 184, 0, 1);
        swing = Math.sin(Math.PI * ratio);
        const weight = smooth(age, 0, 65) * (1 - smooth(age, spec.windup + 95, spec.windup + 265));
        turn = (1 - 2 * smooth(ratio, 0, 1)) * weight * side;
        if (a.move === 'heavy' || a.move === 'rain') raise = weight * (1 - ratio);
      }
    }
    const stride = Math.sin(t * 15) * run * (1 - fold);
    const arm = actor.currentType === 'polygon' ? actor.polygonModel?.polyLeftArm : rig?.leftArmGroup;
    if (arm) {
      this.layer(arm);
      arm.rotation.set(
        -0.92 -
          0.6 * swing -
          1.62 * raise +
          0.045 * Math.sin(3 * t) -
          0.44 * block +
          0.95 * run -
          0.84 * fold -
          0.6 * cast +
          0.27 * stride,
        0.17 + turn * 1.28 + 0.48 * block,
        -0.25 - 0.45 * turn - 0.33 * block - 0.3 * run,
      );
      const free = rig?.rightArmGroup ?? actor.polygonModel?.polyRightArm;
      if (free) {
        this.layer(free);
        free.rotation.set(
          -0.34 - 0.8 * raise - 0.98 * block - 0.6 * stride - 0.85 * fold - 0.42 * cast,
          -0.3 * swing - 0.56 * block,
          0.22 + 0.38 * swing + 0.24 * block,
        );
      }
    }
    if (rig) {
      const torso = rig.upperBodyGroup;
      this.layer(torso);
      torso.rotation.y += turn * 0.47 + 0.26 * block - 0.22 * cast - 0.12 * stride;
      torso.rotation.x += 0.14 * block + 0.18 * run + 0.32 * fold + 0.11 * swing;
      if (pivot) pivot.position.y -= 0.07 * block + 0.04 * swing;
      for (const [leg, sign] of [
        [rig.leftLegGroup, 1],
        [rig.rightLegGroup, -1],
      ] as const) {
        this.layer(leg);
        leg.rotation.z += sign * 0.16 * block;
        leg.rotation.x = T.MathUtils.lerp(leg.rotation.x + sign * 0.26 * block, -1.18 + sign * 0.35, fold);
      }
    }
    this.layer(grip);
    grip.rotation.set(
      0.12 + 1.26 * swing + 0.62 * raise + 0.2 * block + 0.44 * run,
      turn * 1.04 - 0.35 + 1.18 * block - 0.88 * run,
      0.35 * side * swing + 0.65 * block + 0.18 * run,
    );
  }
  update() {
    const now = this.now(),
      g = this.g,
      net = g.networkManager,
      perf = performance.now();
    this.vortex.update(now);
    const equipped = this.equipped,
      available = !!equipped && this.available();
    if (equipped && !this.hud) {
      this.hud = new BladeHUD(
        (i) => this.pressSlot(i),
        (key) => this.lift(key),
      );
      void this.effects.preload();
    }
    if (equipped?.blade.slots.some((s) => s.skill === 'echo')) this.vortex.echo.preload();
    if (
      equipped?.blade.slots.some(
        (s) =>
          s.skill === 'vortex' ||
          s.skill === 'descent' ||
          (s.skill === 'pillar' && equipped.blade.arts.pillar.burst),
      )
    )
      this.vortex.preload();
    if (equipped?.blade.slots.some((s) => s.skill === 'vortex'))
      this.vortex.prepareEquipped(equipped.blade.vortexRadius);
    this.bind();
    this.arts.update(now, available ? equipped?.blade.arts : undefined);
    if (!available) {
      this.cancel();
      this.hud?.hide();
    } else {
      if (this.dash && !this.running) this.dash = undefined;
      const cast = this.vortex.charge(now);
      if (!cast && this.holdKey && !this.waitingUntil) {
        // A room reset removes the field via snapshot, without a release cue.
        this.holdKey = undefined;
        this.released = false;
        if (!equipped!.blade.tuning.vortex.chain) this.clock.lock = 0;
        this.motion.delete(this.own);
      }
      if (this.waitingUntil && now > this.waitingUntil) {
        this.cancel();
        this.clock.ready.vortex = now;
        this.hud?.notice('VÓRTICE NO DISPONIBLE', now);
      }
      if (cast?.launch === HELD && this.holdKey && this.released) this.press('vortex');
      else if (
        cast &&
        aimingVortex(cast, now) &&
        net?.isConnected &&
        this.vortex.target &&
        now - this.renewed >= 105 &&
        (now - this.renewed >= 1200 || this.lastTarget.distanceToSquared(this.vortex.target) > 0.0064)
      ) {
        this.renewed = now;
        this.lastTarget.copy(this.vortex.target);
        net.sendPlayerAction('bladeStart', {
          uid: equipped!.uid,
          renew: cast.id,
          target: this.vortex.target,
        });
      }
      if (this.riftKey && !g.rifts.charging) this.riftKey = undefined;
      this.clock.ready.rift = g.rifts.readyAt;
      this.hud?.show(
        now,
        equipped!.blade,
        this.clock,
        cast,
        !!this.riftKey,
        this.arts.title,
        this.vortex.echo.remaining(now),
      );
      this.send();
      for (const a of this.pending.values()) {
        const age = now - a.stamp;
        if (age >= strike(a.move, a.step).windup) {
          this.pending.delete(a.id);
          if (age < strike(a.move, a.step).windup + 440) this.contact(a);
        }
      }
      if (this.buffered <= now) {
        this.buffered = 0;
        this.bufferedAge = undefined;
      }
      if (this.buffered && now >= this.clock.lock && !g.impacts.stopped) this.press('cut');
    }
    for (const [id, m] of this.motion) {
      const skill = m.cue.move;
      const art = m.cue.art;
      const duration =
        art?.kind === 'wave'
          ? art.o.jump + 300
          : art?.kind === 'pillar'
            ? art.o.aim + art.o.travel + 150
            : skill === 'descent'
              ? (m.cue.vortex?.descent?.duration ?? 4500)
              : skill === 'vortex'
                ? Math.max(250, (m.cue.vortex?.launch ?? m.cue.stamp + CHARGE_MS) - m.cue.stamp)
                : skill === 'dash'
                  ? RUN_MS
                  : skill === 'guard'
                    ? DEFENSE_MS
                    : skill === 'barrage'
                      ? 1450
                      : 0;
      if (duration) m.age = now - m.cue.stamp;
      else if (!g.impacts.stopped || id !== this.own) m.age += perf - m.previous;
      m.previous = perf;
      if (m.age >= (duration || strike(m.cue.move, m.cue.step).windup + 300)) this.motion.delete(id);
    }
    if (equipped && !g.character.isDead && !g.vehicleSystem?.mounted)
      this.pose(g.character, this.motion.get(this.own), now);
    for (const [id, p] of net?.remotePlayers ?? [])
      if (p.state?.equippedWeapon === SWORD_ID && !p.state?.motorbike && !p.state?.isDead)
        this.pose(p, this.motion.get(id), now);
    for (const [actor, item] of this.fallback) {
      if (
        actor.currentType === 'skin' ||
        actor.polygonModelSkin?.javaSwordGrip ||
        (actor === g.character ? !equipped : actor.state?.equippedWeapon !== SWORD_ID) ||
        !item.model.parent
      ) {
        item.grip.removeFromParent();
        this.fallback.delete(actor);
      }
    }
    this.effects.update(now);
  }
  dispose() {
    this.reset();
    this.hud?.dispose();
    this.vortex.dispose();
    this.arts.dispose();
    this.effects.dispose();
  }
}
