import * as T from 'three';
import {
  makeRift,
  riftMask,
  RIFT_ID,
  MAX_RIFTS,
  RIFT_IMPACT_MS,
  type RiftCast,
  type RiftSync,
  type DebrisFrame,
  type DebrisImpact,
} from '../../../server/shared/rift';
import type { RiftItem } from '../items/RiftItem';
import { PrefabFall } from './RiftCollapse';
import { RiftEffect } from './RiftEffect';
import { RiftLens } from './RiftShaders';
import { RiftRemnants } from './RiftFracture';
import { RiftPhysics } from './RiftPhysics';
import { RiftGround } from './RiftGround';
import { makeChannel } from './RiftChannel';

import { structuralBreaks, RiftDebris, type Break } from './RiftStructures';
type Live = {
  fall?: PrefabFall;
  delay?: number;
  cut: RiftCast;
  effect?: RiftEffect;
  debris?: RiftDebris;
  hit: boolean;
};

export class RiftSystem {
  private ground: RiftGround;
  private physics: RiftPhysics;
  private remnants: RiftRemnants;
  private cuts: RiftCast[] = [];
  private live = new Map<string, Live>();
  private disposeChannel?: () => void;
  private broken = new Map<T.Object3D, { visible: boolean; restore: () => void }>();
  private ready = 0;
  private key = '';
  private floorKey = '';
  private holding?: { item: RiftItem; start: number; effect: RiftEffect };
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly keepPreviews = new Set<string>();
  private previews = new Map<string, RiftEffect>();
  private pending?: { effect: RiftEffect; cut: RiftCast };
  private hud?: HTMLElement;
  private lens?: RiftLens;
  private unhook?: () => void;
  private dir = new T.Vector3();
  private dirtyAt = Infinity;
  private grid?: T.Object3D;
  constructor(private g: any) {
    this.ground = new RiftGround(g);
    this.physics = new RiftPhysics(g);
    this.remnants = new RiftRemnants(g);
    const options = { signal: g.inputEvents.signal };
    window.addEventListener(
      'mouseup',
      (ev) => {
        if (ev.button === 0) this.release();
      },
      options,
    );
    window.addEventListener('blur', () => this.cancel(), options);
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.cancel();
      },
      options,
    );
  }
  private now() {
    return this.g.networkManager?.serverNow?.() ?? Date.now();
  }
  private allowed() {
    const g = this.g;
    return (
      g.character &&
      !g.character.isDead &&
      !g.vehicleSystem?.mounted &&
      !g.checkpointSystem?.recovery?.active &&
      !g.interaction?.blocksGameplayActions &&
      !g.playerConfigManager?.getCurrentProfile?.()?.disableInteraction &&
      !g.playSession?.inLobby &&
      !g.networkManager?.switchingSpace &&
      !document.hidden
    );
  }
  begin(item: RiftItem) {
    if (!this.allowed() || this.holding || this.now() < this.ready) return;
    this.holding = { item, start: this.now(), effect: new RiftEffect(this.g) };
  }
  cancel() {
    this.holding?.effect.dispose();
    this.holding = undefined;
  }
  private aim(item: RiftItem) {
    const g = this.g;
    g.sceneManager.camera.getWorldDirection(this.dir);
    return {
      dx: this.dir.x,
      dz: this.dir.z,
      tilt: T.MathUtils.clamp((this.dir.y + 0.13) * 1.8, -1, 1),
      slot: g.inventoryManager.currentSlotIndex,
      uid: item.uid,
      rift: item.rift,
    };
  }
  // Piggyback only the held aim on existing movement packets. Never author a cut from a preview.
  networkAim() {
    if (!this.holding) return null;
    const { item, start } = this.holding,
      a = this.aim(item);
    return [
      start,
      Math.round(this.now() / 250),
      Math.round(a.dx * 1000),
      Math.round(a.dz * 1000),
      Math.round(a.tilt * 100),
      a.rift.length,
      a.rift.width,
      a.rift.flash,
      a.rift.lightning,
      Math.round(a.rift.ridgeHeight * 10),
    ];
  }
  ridgeFloor(x: number, z: number) {
    const terrain = this.g.proceduralTerrain;
    if (!terrain || (!this.holding && !this.pending && !this.previews.size && !this.live.size)) return;
    let height = this.holding?.effect.ridge.lift(x, z) ?? 0;
    for (const fx of this.previews.values()) height = Math.max(height, fx.ridge.lift(x, z));
    if (this.pending) height = Math.max(height, this.pending.effect.ridge.lift(x, z));
    for (const entry of this.live.values())
      if (!entry.hit && entry.effect) height = Math.max(height, entry.effect.ridge.lift(x, z));
    if (height < 0.012 || this.cuts.some((c) => this.now() >= c.time + RIFT_IMPACT_MS && riftMask(c, x, z) > 0))
      return;
    const ground = terrain.settings.enabled ? terrain.surfaceHeight(x, z) : 0;
    if (ground == null) return;
    return { ground, top: ground + height };
  }
  private remoteAims(now: number, sec: number, available: number) {
    const remote = this.g.networkManager?.remotePlayers as Map<string, any>;
    if (!remote?.size && !this.previews.size) return;
    const keep = this.keepPreviews;
    keep.clear();
    if (!document.hidden && remote)
      for (const [id, player] of remote) {
        if (keep.size >= available) break;
        const data = player.state?.riftAim;
        if (
          player.state?.equippedWeapon !== RIFT_ID ||
          !Array.isArray(data) ||
          (data.length !== 9 && data.length !== 10) ||
          !data.every(Number.isFinite)
        )
          continue;
        const [start, stamp, dx, dz, tilt, length, width, flash, lightning, ridge = 13] = data;
        // A suspended client may never send its cancellation packet.
        if (Math.abs(stamp * 250 - now) > 1800) continue;
        if (start > now + 500 || this.cuts.some((c) => c.owner === id && c.time >= start)) continue;
        const p = player.currentPosition;
        if (!p || this.g.sceneManager.camera.position.distanceToSquared(p) > 100 ** 2) continue;
        const c = makeRift(
          'preview',
          id,
          start,
          p,
          { dx, dz, tilt: tilt * 0.01 },
          { length, width, flash, lightning, ridgeHeight: ridge / 10 },
        );
        if (!c) continue;
        keep.add(id);
        let fx = this.previews.get(id);
        if (!fx) this.previews.set(id, (fx = new RiftEffect(this.g)));
        fx.update(c, -1, T.MathUtils.clamp((now - start) / 1050, 0, 1), sec);
      }
    for (const [id, fx] of this.previews)
      if (!keep.has(id)) {
        fx.dispose();
        this.previews.delete(id);
      }
  }
  release() {
    if (!this.holding) return;
    const { item, effect } = this.holding;
    const g = this.g,
      net = g.networkManager;
    if (!this.allowed() || item !== g.inventoryManager.getCurrentItem()) return this.cancel();
    const aim = this.aim(item),
      time = this.now();
    const cast = makeRift(
      'local-' + time,
      net.playerId ?? 'self',
      time,
      g.character.getPosition(),
      aim,
      item.rift,
    );
    if (!cast) return this.cancel();
    this.holding = undefined;
    this.pending = { effect, cut: cast };
    g.character.cancelProtectionOnAttack?.();
    this.ready = time + item.rift.cooldown * 1000;
    if (net.isConnected && net.riftSync) net.sendPlayerAction('riftCast', aim);
    else this.receive({ type: 'riftState', cuts: [...this.cuts, cast].slice(-MAX_RIFTS), live: cast.id });
  }
  receiveImpact(hit: DebrisImpact) {
    const c = this.cuts.find((c) => c.id === hit.id);
    if (c && !document.hidden) this.physics.impact(hit, c, this.now());
  }
  receiveDebris(frame: DebrisFrame) {
    this.physics.receive(frame, this.cuts, this.now());
  }
  receive(state: RiftSync) {
    if (!state.cuts.length) {
      this.clear();
      return;
    }
    const now = this.now();
    const prior = this.cuts;
    this.cuts = state.cuts;
    this.physics.prune(this.cuts, now);
    if (state.debris) {
      this.physics.clear();
      for (const frame of state.debris) this.physics.receive(frame, this.cuts, now);
    }
    this.dirtyAt = 0;
    const own = this.g.networkManager.playerId ?? 'self';
    for (const cut of this.cuts) {
      if (cut.owner === own) this.ready = cut.time + 1000 * cut.cooldown;
      if (
        cut.id === state.live &&
        !prior.some((old) => old.id === cut.id) &&
        !document.hidden &&
        now - cut.time < 950
      ) {
        const effect = cut.owner === own ? this.pending?.effect : this.previews.get(cut.owner);
        if (cut.owner === own) this.pending = undefined;
        else this.previews.delete(cut.owner);
        this.live.set(cut.id, { cut, hit: false, effect });
      }
    }
    for (const [id, entry] of this.live) {
      if (!state.live || !this.cuts.some((c) => c.id === id)) {
        entry.effect?.dispose();
        entry.debris?.dispose();
        entry.fall?.dispose();
        this.live.delete(id);
      }
    }
  }
  private hit(c: RiftCast) {
    const g = this.g,
      ch = g.character;
    if (c.owner === (g.networkManager.playerId ?? 'self') || !ch || ch.isDead || ch.noClip || !c.damage) return;
    const p = ch.getPosition(),
      mask = riftMask(c, p.x, p.z);
    const height = g.proceduralTerrain?.surfaceHeight(p.x, p.z) ?? 0;
    if (!mask || p.y > height + 6 || p.y < height - c.depth - 2) return;
    const damage = Math.ceil(c.damage * mask);
    if (c.projectileId) g.networkManager.sendPlayerHit(c.projectileId, damage, false);
    ch.takeDamage(damage, {
      shooterPlayerId: c.owner,
      projectileId: c.projectileId,
      weaponId: RIFT_ID,
      weaponLabel: 'RIFT',
      headshot: false,
    });
  }
  private reconcileObjects(active: RiftCast[]) {
    const g = this.g;
    const restore = new Set(this.broken.keys());
    const debris = new Map<Live, Break[]>();
    const broken = structuralBreaks(
      g.sceneManager.scene,
      active,
      (x, z) => {
        if (!g.proceduralTerrain.settings.enabled) return 0;
        const p = g.proceduralTerrain.field.sample(x, z);
        return p.height + p.fracture;
      },
      (o) =>
        g.editorHierarchy?.getNode(o.userData.uuid)?.metadata?.prefabInstanceId ?? o.userData.prefabInstanceId,
    );
    for (const part of broken) {
      const obj = part.object,
        data = obj.userData;
      restore.delete(obj);
      const event = this.live.get(part.owner.id);
      const recut = this.remnants.canBreak(obj, part.owner.id);
      if (event && !event.fall && !event.debris && (obj.visible || recut) && this.now() - event.cut.time < 1900) {
        if (!debris.has(event)) debris.set(event, []);
        debris.get(event)!.push(part);
      }
      if (this.broken.has(obj)) continue;
      const visible = obj.visible,
        body = data.rigidBody,
        enabled = body?.isValid() && body.isEnabled();
      obj.visible = false;
      if (enabled) body.setEnabled(false);
      this.broken.set(obj, {
        visible,
        restore: () => {
          obj.visible = visible;
          if (enabled && body.isValid()) body.setEnabled(true);
        },
      });
    }
    for (const [event, parts] of debris) {
      if (parts.some((p) => p.prefab)) {
        event.fall = new PrefabFall(g, event.cut, parts, this.remnants);
        event.delay = event.fall.seconds;
      } else this.shatter(event, parts);
    }
    this.remnants.reconcile(
      broken.filter((b) => this.broken.get(b.object)?.visible && !b.object.userData.invisible),
    );
    for (const obj of restore) {
      this.broken.get(obj)?.restore();
      this.broken.delete(obj);
    }
  }
  private shatter(event: Live, parts: Break[]) {
    this.physics.launch(event.cut, parts);
    if (event.cut.chips > 0 && event.effect)
      event.debris = new RiftDebris(this.g.sceneManager.scene, event.cut, parts);
  }
  private apply(active: RiftCast[], key: string) {
    const g = this.g,
      t = g.proceduralTerrain;
    const proc = t.settings.enabled;
    if (key !== this.key) {
      this.key = key;
      t.fractures = active;
      if (proc) t.configure(g.environmentConfig.proceduralTerrain, g.environmentConfig);
      this.reconcileObjects(active);
    }
    if (this.floorKey !== key) {
      this.ground.rebuild(active);
      this.floorKey = key;
      const grid = g.sceneManager.scene.getObjectByName('mapGrid');
      if (active.length && grid?.visible) {
        this.grid = grid;
        grid.visible = false;
      }
      if (!active.length && this.grid) {
        this.grid.visible = true;
        this.grid = undefined;
      }
    }
    this.disposeChannel?.();
    this.disposeChannel = active.length ? makeChannel(g, active) : undefined;
  }
  setFloorCount(n: number) {
    this.ground.floorCount = n;
  }
  beforeGroundChange() {
    this.ground.reset();
    this.ground.floorCount = undefined;
    this.floorKey = '';
    this.dirtyAt = 0;
    this.disposeChannel?.();
    this.disposeChannel = undefined;
  }
  private display(text: string) {
    if (!this.hud) {
      this.hud = document.createElement('div');
      this.hud.style.cssText =
        'position:fixed;left:50%;transform:translateX(-50%);bottom:16%;color:#ccfaff;letter-spacing:.09em;background:linear-gradient(90deg,transparent,#06132cec 19% 81%,transparent);padding:7px 48px;font:600 12px system-ui;pointer-events:none;z-index:91;white-space:nowrap';
      document.body.append(this.hud);
    }
    if (this.hud.textContent !== text) this.hud.textContent = text;
    this.hud.hidden = false;
  }
  update() {
    const g = this.g,
      item = g.inventoryManager?.getCurrentItem?.();
    const equipped = item?.id === RIFT_ID && this.allowed();
    if (this.holding && (!equipped || item !== this.holding.item)) this.cancel();
    if (!equipped && this.hud) this.hud.hidden = true;
    if (
      !this.cuts.length &&
      !equipped &&
      !this.lens &&
      !this.key &&
      !this.pending &&
      !this.previews.size &&
      !g.networkManager?.remotePlayers?.size
    )
      return;
    const now = this.now(),
      sec = (now % 3600000) * 0.001;

    if (equipped) {
      this.display(
        this.holding
          ? 'RIFT   ·   Suelta para abrir   /   Clic derecho para cancelar'
          : this.ready > now
            ? 'RIFT   ·   ' + ((this.ready - now) * 0.001).toFixed(1) + ' s'
            : 'RIFT   ·   Mantén clic para apuntar',
      );
    }
    let lens = false,
      shown = 0;
    const optics = (center: T.Vector3, time: number, power: number, pulse: number) => {
      if (power <= 0 || this.reducedMotion.matches) return;
      center.project(g.sceneManager.camera);
      if (Math.abs(center.x) > 1.2 || Math.abs(center.y) > 1.2 || center.z > 1 || center.z < -1) return;
      this.lens ??= new RiftLens(g);
      this.unhook ??= g.sceneManager.addOverlayPass(this.lens);
      this.lens.set(center, time, power, sec, pulse * 0.01);
      lens = true;
    };
    if (this.holding) {
      const c = makeRift('preview', '', now, g.character.getPosition(), this.aim(item), item.rift);
      const charge = T.MathUtils.clamp((now - this.holding.start) / 1050, 0, 1);
      if (c)
        optics(
          this.holding.effect.update(c, -1, charge, sec),
          -1,
          c.flash * 0.01 * T.MathUtils.smoothstep(charge, 0, 1),
          c.pulse ?? 65,
        );
    }
    if (this.pending) {
      const { cut, effect } = this.pending;
      if (now - cut.time > 1100 || document.hidden) {
        effect.dispose();
        this.pending = undefined;
      } else optics(effect.update(cut, -1, 1, sec), -1, cut.flash * 0.01, cut.pulse ?? 65);
    }
    for (const entry of this.live.values()) if (entry.effect) shown++;
    for (const [id, event] of this.live) {
      const c = event.cut,
        ms = now - c.time,
        own = c.owner === (g.networkManager.playerId ?? 'self');
      if (ms >= RIFT_IMPACT_MS && !event.hit) {
        event.hit = true;
        if (ms < 1150 && !document.hidden) this.hit(c);
      }
      if (event.fall) {
        const age = (ms - RIFT_IMPACT_MS) * 0.001;
        if (age >= event.fall.seconds || document.hidden) {
          event.fall.dispose();
          if (!document.hidden && ms < 2020) this.shatter(event, event.fall.pieces);
          event.fall = undefined;
        } else event.fall.update(age);
      }
      if (event.debris) {
        const age = (ms - RIFT_IMPACT_MS) * 0.001 - (event.delay ?? 0);
        if (document.hidden || age > 2.5) {
          event.debris.dispose();
          event.debris = undefined;
        } else event.debris.update(age);
      }
      if (ms > 4100 || document.hidden) {
        event.debris?.dispose();
        event.effect?.dispose();
        this.live.delete(id);
        continue;
      }
      if (!event.effect && (own || shown < 4) && g.sceneManager.camera.position.distanceToSquared(c) < 180 ** 2) {
        event.effect = new RiftEffect(g);
        shown++;
      }
      if (!event.effect) continue;
      const center = event.effect.update(c, Math.max(0, ms) / 1000, 1, sec);
      if (own && ms < 1100) optics(center, Math.max(0, ms) * 0.001, c.flash * 0.01, c.pulse ?? 65);
    }
    this.remoteAims(now, sec, Math.min(3, 4 - shown));
    if (!lens) this.removeLens();
    if (!g.proceduralTerrain || !g.groundGroup || !this.cuts.length) return;
    if (now >= this.dirtyAt) {
      this.physics.prune(this.cuts, now);
      const active = this.cuts.filter((c) => now >= c.time + RIFT_IMPACT_MS);
      const key = active.map((c) => c.id).join(',');
      if (key !== this.key || key !== this.floorKey) this.apply(active, key);
      this.dirtyAt = Infinity;
      for (const c of this.cuts)
        if (c.time + RIFT_IMPACT_MS > now) this.dirtyAt = Math.min(this.dirtyAt, c.time + RIFT_IMPACT_MS);
    }
    this.physics.update(now);
  }
  private removeLens() {
    this.unhook?.();
    this.unhook = undefined;
    this.lens?.dispose();
    this.lens = undefined;
  }
  restore() {
    const net = this.g.networkManager;
    if (net.isConnected && net.riftSync) net.sendPlayerAction('riftReset', {});
    else this.clear();
  }
  mapLoading() {
    const snapshot = this.g.networkManager.isConnected ? this.cuts : [];
    this.clear(snapshot.length > 0);
    if (snapshot.length) this.receive({ type: 'riftState', cuts: snapshot });
  }
  clear(keepBodies = false) {
    if (!keepBodies) this.physics.clear();
    this.cancel();
    for (const live of this.live.values()) {
      live.effect?.dispose();
      live.debris?.dispose();
      live.fall?.dispose();
    }
    this.live.clear();
    for (const fx of this.previews.values()) fx.dispose();
    this.previews.clear();
    this.pending?.effect.dispose();
    this.pending = undefined;
    this.removeLens();
    if (this.key) {
      this.apply([], '');
      // If a test is reset while standing in the gorge, lift the avatar above the restored floor.
      const g = this.g,
        p = g.character?.getPosition();
      if (p && g.character.rigidBody?.isValid()) {
        const h = g.proceduralTerrain.settings.enabled ? g.proceduralTerrain.surfaceHeight(p.x, p.z) : 0;
        if (h != null && p.y < h && this.cuts.some((c) => riftMask(c, p.x, p.z) > 0)) {
          p.y = h + 1;
          g.character.rigidBody.setTranslation(p, true);
          g.character.rigidBody.setNextKinematicTranslation(p);
          g.character.verticalVelocity = 0;
        }
      }
    }
    this.cuts = [];
    this.ready = 0;
    this.dirtyAt = Infinity;
    if (this.hud) this.hud.hidden = true;
  }
  dispose() {
    this.clear();
    this.hud?.remove();
  }
}
