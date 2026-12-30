import {
  endOfClimate,
  MAX_CLIMATE_AREAS,
  rockShape,
  type ClimateArea,
} from '../../../server/shared/impactEnvironment';
import { RiftShake } from './RiftShake';
import { SWORD_ID } from '../../../server/shared/sword';
import * as T from 'three';
import {
  makeRift,
  climateArea,
  riftMask,
  RIFT_ID,
  MAX_RIFTS,
  RIFT_IMPACT_MS,
  type RiftCast,
  type RiftSync,
  type FallFrame,
  FALL_MS,
  debrisEnd,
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
import { ChannelMaterials, flatSurface, makeChannel } from './RiftChannel';
import { baseHeight, instanceId, ImpactPreparation } from './ImpactPreparation';

import { structuralBreaks, RiftDebris, type Break } from './RiftStructures';
type Live = {
  fall?: PrefabFall;
  chips?: number;
  debris?: { start: number; fx: RiftDebris }[];
  inert?: boolean;
  ejected?: boolean;
  frames?: FallFrame[];
  cut: RiftCast;
  effect?: RiftEffect;

  hit: boolean;
};

export class RiftSystem {
  private ground: RiftGround;
  private physics: RiftPhysics;
  private remnants: RiftRemnants;
  private cuts: RiftCast[] = [];
  climateAreas: ClimateArea[] = [];
  private live = new Map<string, Live>();
  private channelMaterials?: ChannelMaterials;
  private disposeChannel?: () => void;
  private broken = new Map<T.Object3D, { visible: boolean; restore: () => void }>();
  private ready = 0;
  private key = '';
  private floorKey = '';
  get readyAt() {
    return this.ready;
  }
  private holding?: {
    source: object;
    item: Pick<RiftItem, 'uid' | 'rift'>;
    start: number;
    effect: RiftEffect;
  };
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly keepPreviews = new Set<string>();
  private previews = new Map<string, RiftEffect>();
  private pending?: { effect: RiftEffect; cut: RiftCast };
  private hud?: HTMLElement;
  private lens?: RiftLens;
  private unhook?: () => void;
  private dir = new T.Vector3();
  private dirtyAt = Infinity;
  private structuresDirty = false;
  private pendingFalls = new Map<string, FallFrame>();
  private grid?: T.Object3D;
  constructor(private g: any) {
    this.ground = new RiftGround(g);
    this.physics = new RiftPhysics(g);
    this.remnants = new RiftRemnants(g);
    const options = { signal: g.inputEvents.signal };
    window.addEventListener(
      'mouseup',
      (ev) => {
        if (ev.button === 0 && this.holding?.item === this.holding?.source) this.release();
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
  private readonly shake = new RiftShake();
  get charging() {
    return !!this.holding;
  }
  get walkScale() {
    return 1 - (this.holding?.item.rift.walkSlow ?? 0) * 0.01;
  }
  get turnScale() {
    return 1 - (this.holding?.item.rift.turnSlow ?? 0) * 0.01;
  }
  beforeRender() {
    if (!this.reducedMotion.matches && !document.hidden && this.shake.power > 0)
      this.shake.before(this.g.sceneManager.camera, (this.now() % 3600000) * 0.001);
  }
  afterRender() {
    this.shake.after(this.g.sceneManager.camera);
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
  begin(item: Pick<RiftItem, 'uid' | 'rift'>, source: object = item) {
    if (!this.allowed() || this.holding || this.now() < this.ready) return;
    this.holding = { source, item, start: this.now(), effect: new RiftEffect(this.g) };
    return true;
  }
  cancel() {
    this.holding?.effect.dispose();
    this.holding = undefined;
  }
  private aim(item: Pick<RiftItem, 'uid' | 'rift'>) {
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
      a.rift.shake,
      a.rift.shakeRadius,
      a.rift.aura,
      a.rift.destruction,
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
    if (
      height < 0.012 ||
      this.cuts.some((c) => this.now() >= c.time + RIFT_IMPACT_MS && riftMask(c, x, z) > 0)
    )
      return;
    const ground = terrain.settings.enabled ? terrain.surfaceHeight(x, z) : 0;
    if (ground == null) return;
    return { ground, top: ground + height };
  }
  private remoteAims(now: number, sec: number, available: number) {
    const remote = this.g.networkManager?.remotePlayers as Map<string, any>;
    if (!remote?.size && !this.previews.size) return;
    let listener: T.Vector3 | undefined;
    const keep = this.keepPreviews;
    keep.clear();
    if (!document.hidden && remote)
      for (const [id, player] of remote) {
        const data = player.state?.riftAim;
        if (
          ![RIFT_ID, SWORD_ID].includes(player.state?.equippedWeapon) ||
          !Array.isArray(data) ||
          (data.length !== 9 && data.length !== 10 && data.length !== 13 && data.length !== 14) ||
          !data.every(Number.isFinite)
        )
          continue;
        const [
          start,
          stamp,
          dx,
          dz,
          tilt,
          length,
          width,
          flash,
          lightning,
          ridge = 13,
          shake,
          shakeRadius,
          aura,
          destruction,
        ] = data;
        // A suspended client may never send its cancellation packet.
        if (Math.abs(stamp * 250 - now) > 1800) continue;
        if (start > now + 500 || this.cuts.some((c) => c.owner === id && c.time >= start)) continue;
        const p = player.currentPosition;
        if (!p) continue;
        const show =
          keep.size < available && this.g.sceneManager.camera.position.distanceToSquared(p) <= 100 ** 2;
        // A long cut can reach a player outside the preview's drawing distance.
        const position = (listener ??= this.g.character.getPosition() as T.Vector3);
        if (!show && position.distanceToSquared(p) > 170 ** 2) continue;
        const c = makeRift(
          'preview',
          id,
          start,
          p,
          { dx, dz, tilt: tilt * 0.01 },
          { length, width, flash, lightning, ridgeHeight: ridge / 10, shake, shakeRadius, aura, destruction },
        );
        if (!c) continue;
        this.shake.add(c, position, 0.27 * T.MathUtils.smoothstep(now - start, 0, 1000));
        if (!show) continue;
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
    if (!this.allowed() || this.holding.source !== g.inventoryManager.getCurrentItem()) return this.cancel();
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
  private crush(id: string, ids: string[]) {
    const cut = this.cuts.find((c) => c.id === id);
    if (!cut || !ids.length) return;
    cut.crushed = [...new Set([...(cut.crushed ?? []), ...ids])].slice(0, 96);
    this.structuresDirty = true;
  }
  receiveFall(frame: FallFrame) {
    const cut = this.cuts.find((c) => c.id === frame.id);
    if (!cut) return;
    cut.debrisDriver = frame.driver;
    if (frame.crushed?.length) this.crush(frame.id, frame.crushed);
    if (frame.stamp + FALL_MS < this.now() || document.hidden) return;
    const event = this.live.get(frame.id);
    if (event?.fall?.has(frame.key)) event.fall.receive(frame);
    else {
      this.pendingFalls.set(frame.id + ':' + frame.slot, frame);
      if (!event) {
        this.live.set(frame.id, { cut, hit: true, inert: true, frames: [frame] });
        this.structuresDirty = true;
      } else if (event.inert && !frame.done) {
        event.frames = [...(event.frames ?? []).filter((f) => f.key !== frame.key), frame];
        this.structuresDirty = true;
      }
    }
  }
  receiveDebris(frame: DebrisFrame) {
    if (!frame.pose.length) this.live.get(frame.id)?.fall?.transfer(frame.driver);
    this.physics.receive(frame, this.cuts, this.now());
  }
  // Ground for ephemeral effects including the cut under a crossing.
  surfaceY(x: number, z: number) {
    const terrain = this.g.proceduralTerrain;
    if (terrain?.settings.enabled) return terrain.surfaceHeight(x, z) ?? 0;
    return flatSurface(this.cuts, x, z);
  }
  private preparation?: ImpactPreparation;
  private skipPrediction?: string;
  private discardPreparation() {
    this.preparation?.dispose();
    this.preparation = undefined;
  }
  trailSequence(id: string) {
    const prefix = id + '-scar-0-';
    for (let i = this.cuts.length - 1; i >= 0; i--)
      if (this.cuts[i]!.id.startsWith(prefix)) return Number(this.cuts[i]!.id.slice(prefix.length));
    return 0;
  }
  prepareImpact(cut: RiftCast, now: number) {
    const when = cut.time + RIFT_IMPACT_MS;
    if (now >= when || document.hidden || this.skipPrediction === cut.id || !this.g.groundGroup) return;
    const pending = this.preparation;
    // Keep earlier work while its packet is in flight. An early release
    // cancels any future growth that this same vortex had been predicting.
    if (
      pending &&
      pending.when < when &&
      pending.when + 500 > now &&
      !(pending.when > now && pending.planned?.vortex === cut.vortex)
    )
      return;
    try {
      if (
        !pending ||
        pending.planned !== cut ||
        (pending.terrain && pending.terrain.source !== this.g.proceduralTerrain.field)
      ) {
        this.discardPreparation();
        const next = this.cuts.slice();
        const index = next.findIndex((c) => c.id === cut.id);
        if (index < 0) next.push(cut);
        else next[index] = cut; // a growing opening replaces its earlier stage
        this.preparation = new ImpactPreparation(
          this.g,
          this.ground,
          next.slice(-MAX_RIFTS),
          when,
          cut,
          (this.channelMaterials ??= new ChannelMaterials()),
        );
      }
      this.preparation?.step();
    } catch (error) {
      this.discardPreparation();
      this.skipPrediction = cut.id;
      console.warn('Se calculará el cráter al confirmar el golpe', error);
    }
  }
  preparedChannel(id: string) {
    if (this.preparation?.planned?.vortex === id) return this.preparation.channel?.root;
  }
  cancelImpact(id: string) {
    if (this.preparation?.planned?.vortex === id) this.discardPreparation();
  }
  vortexShake(power: number) {
    this.shake.power = Math.max(this.shake.power, power);
  }
  hasCut(id: string) {
    return this.cuts.some((c) => c.id === id);
  }
  addScar(cut: RiftCast) {
    this.receive({
      type: 'riftState',
      cuts: this.hasCut(cut.id)
        ? this.cuts.map((c) => (c.id === cut.id ? cut : c))
        : [...this.cuts, cut].slice(-MAX_RIFTS),
      live: cut.id,
    });
  }
  receive(state: RiftSync) {
    if (state.fires) this.g.blade?.vortex.fire.sync(state.fires);
    if (state.pillars)
      for (const c of state.pillars)
        if (c.owner !== this.g.networkManager.playerId) this.g.blade?.arts.effects.play(c);
    if (state.echoes) this.g.blade?.vortex.echo.sync(state.echoes);
    if (state.vortices) this.g.blade?.vortex.sync(state.vortices);

    if (!state.cuts.length) {
      this.clear();
      return;
    }
    const now = this.now();
    const prior = this.cuts;
    const areas = new Map<string, ClimateArea>();
    for (const area of state.live ? this.climateAreas : (state.pastAreas ?? []))
      if (endOfClimate(area) > now) areas.set(area.id, area);
    for (const cut of state.cuts) {
      cut.rocks ??= rockShape();
      const area = climateArea(cut);
      if (area && endOfClimate(area) > now) areas.set(area.id, area);
    }
    this.climateAreas = [...areas.values()].slice(-MAX_CLIMATE_AREAS);
    if (this.preparation && !this.preparation.matches(state.cuts)) this.discardPreparation();
    this.cuts = state.cuts;
    this.physics.prune(this.cuts, now);
    if (!state.live) {
      this.structuresDirty = true;
      this.pendingFalls.clear();
    }
    if (state.debris) {
      this.physics.clear();
      for (const frame of state.debris) this.physics.receive(frame, this.cuts, now);
    }
    this.dirtyAt = 0;
    const own = this.g.networkManager.playerId ?? 'self';
    for (const cut of this.cuts) {
      if (!cut.vortex && !cut.pillar && cut.owner === own) this.ready = cut.time + 1000 * cut.cooldown;
      if (
        cut.id === state.live &&
        !prior.some((old) => old.id === cut.id && old.width === cut.width) &&
        !document.hidden &&
        now - cut.time < (cut.vortex ? 3600 : 950)
      ) {
        if (cut.vortex || cut.pillar) {
          this.live.set(cut.id, { cut, hit: true });
          continue;
        }
        const effect = cut.owner === own ? this.pending?.effect : this.previews.get(cut.owner);
        if (cut.owner === own) this.pending = undefined;
        else this.previews.delete(cut.owner);
        this.live.set(cut.id, { cut, hit: false, effect });
      }
    }
    for (const [k, f] of this.pendingFalls)
      if (!this.cuts.some((c) => c.id === f.id)) this.pendingFalls.delete(k);
    for (const [id, entry] of this.live) {
      if (!state.live || !this.cuts.some((c) => c.id === id)) {
        entry.effect?.dispose();
        entry.debris?.forEach((d) => d.fx.dispose());
        entry.fall?.dispose();
        this.live.delete(id);
      }
    }
    if (!state.live && !document.hidden)
      for (const cut of this.cuts) {
        const frames = state.falls?.filter((f) => f.id === cut.id);
        if (frames?.length && now < cut.time + FALL_MS)
          this.live.set(cut.id, { cut, inert: true, hit: true, frames });
      }
  }
  private hit(c: RiftCast) {
    const g = this.g,
      ch = g.character;
    if (c.owner === (g.networkManager.playerId ?? 'self') || !ch || ch.isDead || ch.noClip || !c.damage)
      return;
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
  private reconcileObjects(active: RiftCast[], prepared?: Break[]) {
    const g = this.g;
    this.structuresDirty = false;
    const restore = new Set(this.broken.keys());
    const debris = new Map<Live, Break[]>();
    const broken =
      prepared ??
      structuralBreaks(
        g.sceneManager.scene,
        active,
        (x, z) => baseHeight(g.proceduralTerrain, x, z),
        (o) => instanceId(g, o),
      );
    for (const part of broken) {
      const obj = part.object,
        data = obj.userData;
      restore.delete(obj);
      const event = this.live.get(part.owner.id);
      const recut = this.remnants.canBreak(obj, part.owner.id);
      if (event && (event.frames?.length || obj.visible || recut) && this.now() - event.cut.time < FALL_MS) {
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
      const c = event.cut;
      const falling = parts.filter(
        (p) =>
          (p.collapse || p.detached) &&
          c.fallPhysics &&
          c.structuralGravity &&
          (p.prefab || p.solid !== false),
      );
      const fallSet = new Set(falling);
      const immediate = parts.filter((p) => !fallSet.has(p));
      if (falling.length) {
        if (!event.fall)
          event.fall = new PrefabFall(
            g,
            c,
            falling,
            this.remnants,
            {
              impact: (hit) => this.receiveImpact(hit),
              crush: (ids) => this.crush(c.id, ids),
              shatter: (parts) => this.shatter(event, parts),
            },
            this.now(),
            event.frames,
          );
        else event.fall.append(falling, event.frames);
        event.frames = undefined;
        for (const [key, frame] of this.pendingFalls)
          if (frame.id === c.id && event.fall.has(frame.key)) {
            event.fall.receive(frame);
            this.pendingFalls.delete(key);
          }
      }
      if (immediate.length && !event.inert) this.shatter(event, immediate);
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
    const now = this.now();
    if (document.hidden || now >= event.cut.time + FALL_MS) return;
    if (event.cut.vortex) {
      this.g.blade?.vortex.absorb(event.cut.vortex, parts);
      return;
    }
    if (now < debrisEnd(event.cut)) this.physics.launch(event.cut, parts);
    if (event.cut.chips > 0 && this.g.sceneManager.camera.position.distanceToSquared(event.cut) < 180 ** 2) {
      const count = Math.min(180 - (event.chips ?? 0), parts.length * event.cut.chips);
      if (count <= 0 || (event.debris?.length ?? 0) >= 8) return;
      event.chips = (event.chips ?? 0) + count;
      (event.debris ??= []).push({
        start: now,
        fx: new RiftDebris(this.g.sceneManager.scene, event.cut, parts, count),
      });
    }
  }
  private apply(active: RiftCast[], key: string) {
    const g = this.g,
      t = g.proceduralTerrain;
    const proc = t.settings.enabled;
    const prepared = this.preparation?.matches(active) ? this.preparation : undefined;
    if (key !== this.key) {
      this.key = key;
      t.fractures = active;
      if (proc) t.configure(g.environmentConfig.proceduralTerrain, g.environmentConfig, prepared?.terrain);
      this.reconcileObjects(active, prepared?.breaks(active));
    }
    if (this.floorKey !== key) {
      this.ground.rebuild(active, prepared?.floors);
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
    this.disposeChannel = active.length
      ? (prepared?.attachChannel() ??
        makeChannel(g, active, (this.channelMaterials ??= new ChannelMaterials())))
      : undefined;
    this.discardPreparation();
    const scene = g.sceneManager.scene;
    scene.userData.floorRevision = (scene.userData.floorRevision ?? 0) + 1;
    this.physics.terrainChanged();
    const now = this.now();
    for (const cut of active) {
      const event = this.live.get(cut.id);
      if (!event || event.inert || event.ejected || document.hidden || now - cut.time > 1300) continue;
      event.ejected = true;
      this.physics.launchRocks(cut);
    }
  }
  setFloorCount(n: number) {
    this.ground.floorCount = n;
  }
  beforeGroundChange() {
    this.discardPreparation();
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
      this.hud.dataset.playerHud = 'rift';
      this.hud.style.cssText =
        'position:fixed;left:50%;transform:translateX(-50%);bottom:16%;color:#ccfaff;letter-spacing:.09em;background:linear-gradient(90deg,transparent,#06132cec 19% 81%,transparent);padding:7px 48px;font:600 12px system-ui;pointer-events:none;z-index:91;white-space:nowrap';
      document.body.append(this.hud);
    }
    if (this.hud.textContent !== text) this.hud.textContent = text;
    this.hud.hidden = false;
  }
  update() {
    this.shake.power = 0;
    const g = this.g,
      item = g.inventoryManager?.getCurrentItem?.();
    const equipped = item?.id === RIFT_ID && this.allowed();
    if (this.holding && (!this.allowed() || item !== this.holding.source)) this.cancel();
    if (!equipped && this.hud) this.hud.hidden = true;
    if (
      !this.cuts.length &&
      !equipped &&
      !this.holding &&
      !this.lens &&
      !this.key &&
      !this.pending &&
      !this.previews.size &&
      !g.networkManager?.remotePlayers?.size
    )
      return;
    const now = this.now(),
      sec = (now % 3600000) * 0.001;

    for (let i = this.climateAreas.length - 1; i >= 0; i--)
      if (endOfClimate(this.climateAreas[i]!) <= now) this.climateAreas.splice(i, 1);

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
      const { item } = this.holding;
      const c = makeRift('preview', '', now, g.character.getPosition(), this.aim(item), item.rift);
      const charge = T.MathUtils.clamp((now - this.holding.start) / 1050, 0, 1);
      if (c) this.shake.add(c, g.character.getPosition(), 0.27 * charge);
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
      if (!event.inert && !c.vortex && ms < 2200)
        this.shake.add(
          c,
          g.character.getPosition(),
          ms < RIFT_IMPACT_MS ? 0.27 + (0.29 * ms) / RIFT_IMPACT_MS : Math.exp(-(ms - RIFT_IMPACT_MS) / 350),
        );
      if (ms >= RIFT_IMPACT_MS && !event.hit) {
        event.hit = true;
        if (ms < 1150 && !document.hidden) this.hit(c);
      }
      if (!document.hidden) event.fall?.update(now);
      if (event.debris)
        for (let i = event.debris.length - 1; i >= 0; i--) {
          const d = event.debris[i],
            age = (now - d.start) * 0.001;
          if (document.hidden || age > 2.5) {
            d.fx.dispose();
            event.debris.splice(i, 1);
          } else d.fx.update(age);
        }
      if (document.hidden || (!event.debris?.length && ms > (event.fall ? FALL_MS : 4100))) {
        event.fall?.dispose();
        event.debris?.forEach((d) => d.fx.dispose());
        event.effect?.dispose();
        this.live.delete(id);
        continue;
      }
      if (event.inert || c.vortex || c.pillar || ms > 4100) continue;
      if (
        !event.effect &&
        (own || shown < 4) &&
        g.sceneManager.camera.position.distanceToSquared(c) < 180 ** 2
      ) {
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
      const key = active.map((c) => (c.vortex ? c.id + '@' + c.width : c.id)).join(',');
      if (key !== this.key || key !== this.floorKey) this.apply(active, key);
      this.dirtyAt = Infinity;
      for (const c of this.cuts)
        if (c.time + RIFT_IMPACT_MS > now) this.dirtyAt = Math.min(this.dirtyAt, c.time + RIFT_IMPACT_MS);
    }
    if (this.structuresDirty) this.reconcileObjects(this.cuts.filter((c) => now >= c.time + RIFT_IMPACT_MS));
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
    else {
      this.g.blade?.vortex.clear();
      this.clear();
    }
  }
  mapLoading() {
    const snapshot = this.g.networkManager.isConnected ? this.cuts : [];
    const falls = [...this.live.values()].flatMap((e) => e.frames ?? e.fall?.snapshot() ?? []);
    const pastAreas = this.climateAreas;
    this.clear(snapshot.length > 0);
    if (snapshot.length) this.receive({ type: 'riftState', cuts: snapshot, falls, pastAreas });
  }
  clear(keepBodies = false) {
    this.discardPreparation();
    this.skipPrediction = undefined;
    this.shake.power = 0;
    if (!keepBodies) this.physics.clear();
    this.cancel();
    for (const live of this.live.values()) {
      live.effect?.dispose();
      live.debris?.forEach((d) => d.fx.dispose());
      live.fall?.dispose();
    }
    this.live.clear();
    this.pendingFalls.clear();
    this.structuresDirty = false;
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
    this.climateAreas = [];
    this.ready = 0;
    this.dirtyAt = Infinity;
    if (this.hud) this.hud.hidden = true;
  }
  dispose() {
    this.clear();
    this.channelMaterials?.dispose();
    this.channelMaterials = undefined;
    this.hud?.remove();
  }
}
