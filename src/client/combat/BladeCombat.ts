import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {
  SWORD_ID,
  nextCombo,
  strike,
  moveLock,
  inReach,
  type BladeCue,
  type BladeHit,
  type BladeStep,
  type BladeMove,
} from '../../../server/shared/sword';
import { impactPresets, type ImpactSequence } from './ImpactFrames';
import { BladeHUD } from './BladeHUD';
import { BladeEffects } from './BladeEffects';
import { SwordItem, bladeSequence } from '../items/SwordItem';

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
  private ready: Partial<Record<BladeMove, number>> = {};
  private pending?: BladeCue;
  private motion = new Map<string, Motion>();
  private seen = new Set<string>();
  private last = -Infinity;
  private step: BladeStep = 3;
  private lock = 0;
  private buffered = 0;
  private dash?: { dir: T.Vector3; time: number };
  private delayed?: { move: BladeMove; dx: number; dz: number; until: number };
  private fallback = new Map<any, { model: T.Object3D; grip: T.Group }>();
  private lastFeedback = '';
  constructor(private g: any) {
    this.effects = new BladeEffects(g);
    const signal = g.inputEvents.signal;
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
  private get equipped(): SwordItem | undefined {
    const i = this.g.inventoryManager?.getCurrentItem();
    return i?.id === SWORD_ID ? i : undefined;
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
  private cancel() {
    this.pending = undefined;
    this.dash = undefined;
    this.buffered = 0;
    this.delayed = undefined;
  }
  newRound() {
    this.reset();
    this.lock = 0;
    this.last = -Infinity;
    this.step = 3;
    this.ready = {};
    this.seen.clear();
  }
  reset() {
    this.cancel();
    this.motion.clear();
    this.g.impacts?.clear();
    this.hud?.show(false, 0, {}, 0);
    for (const item of this.fallback.values()) item.grip.removeFromParent();
    this.fallback.clear();
    this.effects.update(Infinity);
  }
  press(move: BladeMove) {
    if (!this.available()) return;
    const g = this.g,
      now = this.now();
    if (now < this.lock || now < (this.ready[move] ?? 0) || g.impacts.stopped) {
      if (move === 'cut' && this.lock - now < 210) this.buffered = now + 245;
      return;
    }
    const face = g.cameraController.getForwardDirection().clone() as T.Vector3;
    const dir = face.clone();
    if (move === 'dash') {
      const k = g.inputManager.keys;
      const x = Number(!!k.right) - Number(!!k.left),
        z = Number(!!k.forward) - Number(!!k.backward);
      if (x || z) dir.multiplyScalar(z).addScaledVector(g.cameraController.getRightDirection(), x);
    }
    dir.y = 0;
    if (dir.lengthSq() < 0.001) return;
    dir.normalize();
    this.step = move === 'cut' ? nextCombo(this.last, this.step, now) : 1;
    this.last = move === 'cut' ? now : -Infinity;
    this.buffered = 0;
    this.ready[move] = now + strike(move, this.step).recovery;
    this.lock = now + moveLock(move, this.step);
    const cue: BladeCue = {
      type: 'bladeCue',
      id: 'local-' + now,
      owner: this.own,
      origin: g.character.getPosition(),
      move,
      step: this.step,
      stamp: now,
      dx: dir.x,
      dz: dir.z,
    };
    if (move === 'dash') this.dash = { dir, time: 0 };
    else g.character.cancelProtectionOnAttack?.();
    this.animate(cue);
    // Ensure the normal equipment update is sent before an immediate equip-and-click.
    if (g.networkManager?.isConnected) {
      this.delayed = { move, dx: dir.x, dz: dir.z, until: now + 240 };
      this.send();
    }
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
    n.sendPlayerAction('bladeStart', { uid: this.equipped?.uid, move: d.move, dx: d.dx, dz: d.dz });
    this.delayed = undefined;
  }
  // Replace horizontal motion, leaving slope resolution, gravity and collision to Rapier.
  displace(v: T.Vector3, dt: number) {
    const d = this.dash;
    if (!d || dt <= 0) return;
    if (!this.available()) {
      this.dash = undefined;
      return;
    }
    const start = d.time;
    d.time = Math.min(0.19, start + dt);
    const curve = (t: number) => 1 - (1 - t / 0.19) ** 2;
    v.copy(d.dir).multiplyScalar(5.4 * (curve(d.time) - curve(start)));
    if (d.time >= 0.19) this.dash = undefined;
  }
  private animate(a: BladeCue) {
    this.motion.set(a.owner, { cue: a, age: Math.max(0, this.now() - a.stamp), previous: performance.now() });
    this.effects.swing(a);
  }
  receive(event: BladeCue | BladeHit) {
    if (document.hidden || this.now() - event.stamp > 900) return;
    const g = this.g,
      own = this.own;
    if (event.type === 'bladeCue') {
      if (event.owner !== own) this.animate(event);
      else if (this.equipped && event.move !== 'dash') {
        this.pending = event;
        this.step = event.step;
      }
      return;
    }
    const key = event.id + '|' + event.victim;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (this.seen.size > 128) this.seen.delete(this.seen.values().next().value!);
    const victim = event.victim === own,
      attacker = event.owner === own;
    const pos = new T.Vector3().copy(event.point);
    const actor = victim ? g.character : g.networkManager.remotePlayers.get(event.victim);
    if (victim && !g.character.isDead && !g.character.noClip) {
      g.character.takeDamage(event.damage, {
        shooterPlayerId: event.owner,
        weaponId: SWORD_ID,
        weaponLabel: 'Filo astral',
        projectileId: event.id,
        headshot: false,
      });
    }
    if (this.now() - event.stamp > 420) return;
    const a = this.motion.get(event.owner)?.cue;
    this.effects.hit(pos, event.stamp, a ? Math.atan2(a.dx, a.dz) : 0);
    if ((!attacker && !victim) || event.id === this.lastFeedback) return;
    this.lastFeedback = event.id;
    const opt = this.equipped?.blade;

    const name =
      event.move === 'rain'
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
  private pose(actor: any, motion: Motion | undefined, now: number) {
    const skin = actor?.polygonModelSkin,
      root = model(actor);
    if (!root) return;
    let grip = skin?.heldItemMesh;
    if (actor.currentType !== 'skin') {
      let f = this.fallback.get(actor);
      if (!f || f.model !== root) {
        f?.grip.removeFromParent();
        let hand = actor.polygonModel?.polyLeftArm;
        if (actor.currentType === 'glb') {
          hand = undefined;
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
    let swing = 0,
      side = 1,
      raise = 0,
      turn = 0;
    if (motion) {
      const { cue: a, age } = motion;
      side = a.step === 2 ? -1 : 1;
      const spec = strike(a.move, a.step);
      const ratio = T.MathUtils.clamp((age - spec.windup + 92) / 184, 0, 1);
      swing = Math.sin(Math.PI * ratio);
      const weight = Math.min(1, age / 65) * T.MathUtils.clamp(1 - (age - spec.windup - 95) / 150, 0, 1);
      turn = (1 - 2 * T.MathUtils.smoothstep(ratio, 0, 1)) * weight * side;
      if (a.move === 'heavy' || a.move === 'rain') raise = weight * (1 - ratio);
    }
    const arm =
      actor.currentType === 'polygon'
        ? actor.polygonModel?.polyLeftArm
        : actor.currentType === 'skin'
          ? skin?.leftArmGroup
          : null;
    if (arm && !skin?.isFirstPerson) {
      arm.rotation.set(
        -0.92 - 0.6 * swing - 1.62 * raise + 0.045 * Math.sin(3 * t),
        0.17 + turn * 1.28,
        -0.25 - 0.45 * turn,
      );
      if (actor.currentType === 'skin')
        skin.rightArmGroup.rotation.set(-0.34 - 0.8 * raise, -0.3 * swing, 0.22 + 0.38 * swing);
    }
    grip.rotation.set(0.12 + 1.26 * swing + 0.62 * raise, turn * 1.04 - 0.35, 0.35 * side * swing);
  }
  update() {
    const now = this.now(),
      g = this.g,
      net = g.networkManager,
      perf = performance.now();
    const equipped = this.equipped,
      available = !!equipped && this.available();
    if (equipped && !this.hud) {
      this.hud = new BladeHUD((m) => this.press(m));
      void this.effects.preload();
    }
    this.hud?.show(available, now, this.ready, now - this.last <= 930 ? this.step : 0);
    if (!available) this.cancel();
    else {
      this.send();
      const a = this.pending;
      if (a && now - a.stamp >= strike(a.move, a.step).windup) {
        this.pending = undefined;
        if (now - a.stamp < strike(a.move, a.step).windup + 440) this.contact(a);
      }
      if (this.buffered > now && now >= this.lock && !g.impacts.stopped) this.press('cut');
    }
    for (const [id, m] of this.motion) {
      if (!g.impacts.stopped || id !== this.own) m.age += perf - m.previous;
      m.previous = perf;
      if (m.age > strike(m.cue.move, m.cue.step).windup + 300) this.motion.delete(id);
    }
    if (equipped && !g.character.isDead) this.pose(g.character, this.motion.get(this.own), now);
    for (const [id, p] of net?.remotePlayers ?? [])
      if (p.state?.equippedWeapon === SWORD_ID) this.pose(p, this.motion.get(id), now);
    for (const [actor, item] of this.fallback) {
      if (
        actor.currentType === 'skin' ||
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
    this.effects.dispose();
  }
}
