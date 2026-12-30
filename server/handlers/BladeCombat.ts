import { castEcho } from './ClockEcho.js';
import { watchingEcho } from '../shared/clockEcho.js';
import {
  isArt,
  makeArt,
  validTarget,
  artDamage,
  peakDamage,
  artEnd,
  advancePillar,
  pillarTrail,
  pillarFinish,
  pillarTouches,
  contactPhase,
  type Art,
} from '../shared/bladeArts.js';
import {
  SWORD_ID,
  GUARD_FACTOR,
  SKILLS,
  BARRAGE,
  inReach,
  advanceBlade,
  bladeClock,
  guarding,
  skillKit,
  bladeDamage,
  waveTime,
  barrageBlocked,
  strike,
  type BladeCue,
  type BladeMove,
  type SkillKit,
  type BladeClock,
} from '../shared/sword.js';
import {
  HELD,
  summonSword,
  watchingDescent,
  aimingVortex,
  followCaster,
  aimVortex,
  newTrail,
  trailScar,
  createVortex,
  throwVortex,
  blastTime,
  PULSE_MS,
  vortexHit,
  scarTime,
  vortexScar,
  type Vortex,
} from '../shared/vortex.js';
import type { PlayRoom } from '../game/PlayRoom.js';
import type { HandlerContext } from './MessageRouter.js';

type State = {
  room: string;
  round: unknown;
  clock: BladeClock;
  uid?: string;
  kit?: SkillKit;
  contacts?: Map<string, BladeCue>;
  volley?: BladeCue;
  airborne?: BladeCue;

  vortex?: Vortex;
  renewed?: number;
  aimAt?: number;
  target?: Vortex['origin'];
  stance?: BladeCue;
};
const states = new WeakMap<object, State>();
export function cancelBlade(ws: object, room?: HandlerContext['room'], now = Date.now()) {
  const s = states.get(ws);
  if (!s) return;
  if (s.vortex && now < s.vortex.launch && room) {
    if (!s.kit?.tuning.vortex.chain) s.clock.lock = now + 150;
    stopVortex(s.vortex, room, s.room, now);
    s.vortex = undefined;
  }
  if (s.stance && now < s.clock.lock) room?.broadcast(s.room, { ...s.stance, stamp: now, cancelled: true });
  if (s.airborne) {
    room?.rifts?.get(s.room)?.pillars?.delete(s.airborne.id);
    room?.broadcast(s.room, { ...s.airborne, stamp: now, cancelled: true });
    s.airborne = undefined;
  }
  s.clock.flying = undefined;
  s.stance = undefined;
  s.clock.defense = undefined;
  s.clock.window = undefined;
  s.clock.last = -Infinity;
  s.contacts?.clear();
  s.volley = undefined;
}

// A pickup retains the original loadout even across roles and inventory slots.
const pickups = new WeakMap<PlayRoom, Map<string, { owner: string; kit: SkillKit }>>();
export function hasBlade(session: PlayRoom, player: string, uid: unknown) {
  if (
    session.stage !== 'game' ||
    !session.isReady(player) ||
    typeof uid !== 'string' ||
    !uid ||
    uid.length > 128
  )
    return false;
  const carrier = pickups.get(session)?.get(uid);
  if (carrier) return player === carrier.owner;
  const role = session.seats.get(player)?.role;
  return !!role && session.rules.swordRoles?.includes(role) === true;
}
export function bladeKitFor(session: PlayRoom, player: string, uid: string, slot: unknown) {
  if (!hasBlade(session, player, uid)) return;
  const carried = pickups.get(session)?.get(uid);
  if (carried) return carried.kit;
  const role = session.seats.get(player)?.role;
  const kits = session.rules.swordKits;
  if (!kits) return skillKit();
  const source = kits.find((k) => k.role === role && k.slot === slot);
  if (source) return skillKit(source.kit);
}
export function moveBlade(session: PlayRoom, uid: string, to: string, options?: unknown) {
  let owners = pickups.get(session);
  if (!owners) pickups.set(session, (owners = new Map()));
  if (owners.size >= 2048 && !owners.has(uid)) owners.delete(owners.keys().next().value!);
  owners.set(uid, { owner: to, kit: skillKit(options as Partial<SkillKit>) });
}

// The caster probes the floor below the fixed target once. Never accept
// planar coordinates, a new victim or a rescheduled impact from the client.
export function descentFloor({ room, roomId, playerId, ws }: HandlerContext, data: any, now = Date.now()) {
  const v = room.rifts?.get(roomId)?.vortices.get(data?.id);
  if (
    !v?.descent ||
    v.owner !== playerId ||
    v.descent.sampled ||
    ws.matchHidden ||
    now > v.stamp + Math.min(1200, v.descent.duration * 0.6) ||
    !Number.isFinite(data.y) ||
    data.y > v.origin.y + 0.1 ||
    data.y < v.origin.y - 32
  )
    return;
  v.descent.sampled = true;
  v.landingY = v.baseY = v.origin.y = data.y;
  room.broadcast(roomId, { ...vortexCue(v, now), tracking: true });
}
export function descentLocked(room: HandlerContext['room'], roomId: string, id: string, now = Date.now()) {
  const echoes = room.rifts?.get(roomId)?.echoes;
  if (echoes?.size) for (const e of echoes.values()) if (watchingEcho(e, id, now)) return true;
  const active = room.rifts?.get(roomId)?.vortices;
  if (active?.size) for (const v of active.values()) if (watchingDescent(v, id, now)) return true;
  return false;
}
export function bladeAction(
  { ws, room, roomId, playerId }: HandlerContext,
  contact: boolean,
  data: any,
  now = Date.now(),
) {
  const session = room.sessions?.get(roomId),
    p = room.getPlayer(roomId, playerId);
  if (
    !p ||
    !data ||
    descentLocked(room, roomId, playerId, now) ||
    ws.matchHidden ||
    p.state.motorbike ||
    p.state.equippedWeapon !== SWORD_ID ||
    room.combat.isDead(roomId, playerId)
  )
    return;
  if (session ? !hasBlade(session, playerId, data.uid) : !ws.editor) return;
  let s = states.get(ws);
  if (!s || s.room !== roomId || s.round !== session) {
    s = { room: roomId, round: session, clock: bladeClock() };
    states.set(ws, s);
  }
  if (contact) {
    const a = s.contacts?.get(data.id);
    if (
      !a ||
      s.uid !== data.uid ||
      a.id !== data.id ||
      !Array.isArray(data.targets) ||
      data.targets.length > 12
    )
      return;
    const age = now - a.stamp,
      rule = strike(a.move, a.step);
    if (a.move === 'barrage' || age < rule.windup - 45 || age > rule.windup + 475) return;
    s.contacts!.delete(a.id);
    let hits = 0;
    for (const id of new Set<string>(data.targets)) {
      if (hits >= rule.max) break;
      if (typeof id === 'string' && applyHit(room, roomId, a, id, now)) hits++;
    }
    return;
  }
  if (data.renew) {
    const v = s.vortex;
    if (
      v &&
      v.id === data.renew &&
      aimingVortex(v, now) &&
      data.uid === s.uid &&
      now - (s.aimAt ?? 0) >= 60
    ) {
      s.renewed = s.aimAt = now;
      followCaster(v, p.position, now);
      if (aimVortex(v, data.target)) s.target = { x: data.target.x, y: data.target.y, z: data.target.z };
    }
    return;
  }
  const { move, dx, dz } = data as { move: BladeMove; dx: number; dz: number };
  if (!(move === 'barrage' || SKILLS.includes(move)) || !Number.isFinite(dx) || !Number.isFinite(dz)) return;
  if (
    move === 'barrage' &&
    (!Array.isArray(data.clearance) ||
      data.clearance.length !== BARRAGE.lanes ||
      !data.clearance.every((d: number) => Number.isFinite(d) && d >= 0 && d <= BARRAGE.range + 0.001))
  )
    return;
  const len = Math.hypot(dx, dz);
  if (len < 0.9 || len > 1.1) return;
  const kit = session ? bladeKitFor(session, playerId, data.uid, data.slot) : skillKit(data.kit);
  if (!kit) return;
  if (s.uid !== data.uid) cancelBlade(ws, room, now);
  if (move === 'vortex') {
    const scars = room.rifts?.get(roomId);
    if (!scars || ![p.position.x, p.position.y, p.position.z].every(Number.isFinite)) return;
    const v = s.vortex;
    if (v && now < v.launch && scars.vortices.has(v.id)) {
      if (data.release !== v.id) return;
      followCaster(v, p.position, now);
      if (throwVortex(v, now, dx / len, dz / len, data.elevation)) {
        if (aimVortex(v, data.target)) s.target = { x: data.target.x, y: data.target.y, z: data.target.z };
        if (!s.kit?.tuning.vortex.chain) s.clock.lock = v.launch + 150;
        s.clock.ready.vortex = Math.max(s.clock.ready.vortex ?? 0, blastTime(v) + 100);
        room.broadcast(roomId, vortexCue(v, now));
      }
      return;
    }
    if (data.release || scars.vortices.size >= 8 || (v && scars.vortices.has(v.id))) return;
  }
  if (move === 'echo') {
    const echoes = room.rifts?.get(roomId)?.echoes;
    if (!echoes || echoes.has(playerId) || ![p.position.x, p.position.y, p.position.z].every(Number.isFinite))
      return;
  }
  if (move === 'descent') {
    const scars = room.rifts?.get(roomId);
    if (
      !scars ||
      scars.vortices.size >= 8 ||
      s.airborne ||
      (s.vortex && now < s.vortex.launch) ||
      ![p.position.x, p.position.y, p.position.z].every(Number.isFinite)
    )
      return;
  }
  const active = s.clock.window && now < s.clock.window.end;
  const current = active && s.kit ? s.kit : kit;
  if (isArt(move) && ![p.position.x, p.position.y, p.position.z].every(Number.isFinite)) return;
  const art = isArt(move)
    ? makeArt(move, current.arts, p.position, p.state.isGrounded !== false, data)
    : undefined;
  if (isArt(move) && (!art || (move !== 'flying' && (s.airborne || (s.vortex && now < s.vortex.launch)))))
    return;
  if (s.airborne && (move === 'vortex' || move === 'dash')) return;
  const outcome = advanceBlade(s.clock, current, move, now, 22, data.elapsed);
  if (!outcome) return;
  s.uid = data.uid;
  if (!active) s.kit = kit;
  if (outcome.kind !== 'cast') {
    // Missing one timing window must not cancel a concurrent dash, volley or vortex.
    if (outcome.kind === 'miss' && move === 'barrage' && s.stance?.move === 'guard') {
      room.broadcast(roomId, { ...s.stance, stamp: now, cancelled: true });
      s.stance = undefined;
    }
    return;
  }
  const { step, factor, grade } = outcome;
  const rule = strike(move, step);
  const damage = Math.min(500, Math.round((art ? peakDamage(art, step) : rule.damage) * factor));
  const id =
    rule.max === 0
      ? playerId + '@' + now
      : room.combat.registerShot(roomId, playerId, {
          origin: p.position,
          damage,
          weaponId: SWORD_ID,
          weaponLabel: art
            ? { flying: 'Grand Flying Slash', wave: 'Energy Sword Wave', pillar: 'Hellfire Pillar' }[art.kind]
            : 'Defensa astral',
          ...(art ? { blast: { enabled: true, impacts: art.kind === 'wave' ? 2 : 1, damage } } : {}),
          ...(move === 'barrage' ? { blast: { enabled: true, impacts: BARRAGE.count, damage } } : {}),
        })?.projectileId;
  if (!id) return;
  const cue: BladeCue = {
    type: 'bladeCue',
    id,
    move,
    step,
    stamp: now,
    owner: playerId,
    origin: { ...p.position },
    dx: dx / len,
    dz: dz / len,
    factor,
    art,
    push: s.kit?.push,
    grade,
    roll: move === 'dash' && data.roll === true,
  };
  if (move === 'echo') {
    castEcho({ ws, roomId, playerId, room }, cue, current.echo, damage);
    return;
  }
  if (move === 'descent') {
    const roster = room
      .getRoomPlayers(roomId)
      .filter((other) => {
        const peer = room.getSocket(roomId, other.id);
        return (
          peer &&
          !peer.matchHidden &&
          !room.combat.isDead(roomId, other.id) &&
          (!session || session.isReady(other.id))
        );
      })
      .map((other) => ({ id: other.id, position: other.position, team: session?.seats.get(other.id)?.team }));
    const v = summonSword(cue, current.descent, roster);
    for (const id of v.descent!.witnesses) {
      const peer = room.getSocket(roomId, id);
      if (peer) cancelBlade(peer, room, now);
    }
    room.rifts.get(roomId)!.vortices.set(v.id, v);
    cue.vortex = v;
    room.broadcast(roomId, cue);
    startVortex({ ws, room, roomId, playerId }, v, s);
    return;
  }
  s.stance = rule.max || move === 'vortex' ? undefined : cue;

  if (art) {
    if (art.kind !== 'flying') s.airborne = cue;
    room.broadcast(roomId, cue);
    startArt({ ws, room, roomId, playerId }, cue, art, s);
    return;
  }
  if (move === 'vortex') {
    const v = (s.vortex = createVortex(cue, s.kit!.vortexRadius, s.kit!.vortex, data.elevation));
    s.target = aimVortex(v, data.target)
      ? { x: data.target.x, y: data.target.y, z: data.target.z }
      : undefined;
    s.renewed = now;
    if (!v.options.hold) s.clock.ready.vortex = Math.max(s.clock.ready.vortex ?? 0, blastTime(v) + 100);
    room.rifts.get(roomId)!.vortices.set(v.id, v);
    cue.vortex = { ...v };
    startVortex({ ws, room, roomId, playerId }, v, s);
  } else if (move === 'barrage') s.volley = cue;
  else if (rule.max) {
    const contacts = (s.contacts ??= new Map());
    for (const [key, c] of contacts) if (now - c.stamp > 1200) contacts.delete(key);
    contacts.set(id, cue);
  }
  room.broadcast(roomId, cue);
  if (move === 'barrage') startVolley({ ws, room, roomId, playerId }, cue, data.clearance, s);
}

function applyHit(
  room: HandlerContext['room'],
  roomId: string,
  a: BladeCue,
  id: string,
  now: number,
  wave?: number,
) {
  const target = room.getPlayer(roomId, id),
    peer = room.getSocket(roomId, id),
    session = room.sessions?.get(roomId);
  if (
    !target ||
    !peer ||
    id === a.owner ||
    peer.matchHidden ||
    target.state.motorbike ||
    (session && !session.isReady(id)) ||
    (!a.art && !inReach(a, target.position, wave === undefined ? 0.35 : 0))
  )
    return false;
  if (shielded(room, roomId, id, now)) return false;
  const defender = states.get(peer);
  const blocked =
    target.state.equippedWeapon === SWORD_ID &&
    defender?.room === roomId &&
    defender.round === session &&
    guarding(defender.clock, now);
  const damage = a.art
    ? Math.min(
        500,
        Math.round(artDamage(a.art, a.step, wave ?? 0) * (a.factor ?? 1) * (blocked ? GUARD_FACTOR : 1)),
      )
    : bladeDamage(a, target.position, blocked);
  if (
    !damage ||
    !room.combat.recordHit(roomId, id, {
      projectileId: a.id,
      headshot: false,
      damage,
      ...(wave === undefined ? {} : { blastImpact: wave + 1 }),
    }).ok
  )
    return false;
  room.broadcast(roomId, {
    type: 'bladeHit',
    owner: a.owner,
    id: a.id,
    move: a.move,
    step: a.step,
    stamp: now,
    victim: id,
    damage,
    point: { ...target.position, y: target.position.y + 1.05 },
    blocked,
    ...(a.art && !blocked ? { impulse: artImpulse(a, a.art, target.position, wave) } : {}),
    ...(a.move === 'barrage' && a.push && !blocked
      ? { impulse: { x: a.dx * a.push * 0.2, y: 0, z: a.dz * a.push * 0.2 } }
      : {}),
    ...(blocked && wave === undefined && defender?.kit?.push
      ? { counter: { x: -a.dx * defender.kit.push, y: 0, z: -a.dz * defender.kit.push } }
      : {}),
    wave,
  });
  return true;
}

// Keep one short-lived timer per cast. Sample live positions, not the poses
// on the shooter's last rendered frame. No replay or catch-up after a stall.
function startVolley(
  { ws, room, roomId, playerId }: HandlerContext,
  a: BladeCue,
  clearance: number[],
  state: State,
) {
  const candidates = room
    .getRoomPlayers(roomId)
    .filter((p) => p.id !== playerId)
    .map((p) => p.id);
  if (!candidates.length) return;
  const counts = new Uint8Array(BARRAGE.count);
  const visited = new Uint8Array(candidates.length);
  const end = BARRAGE.start + (BARRAGE.count - 1) * BARRAGE.spacing + BARRAGE.flight;
  const max = strike('barrage', 1).max;
  function tick() {
    const now = Date.now(),
      age = now - a.stamp;
    if (
      state.volley !== a ||
      states.get(ws) !== state ||
      room.getSocket(roomId, playerId) !== ws ||
      room.sessions?.get(roomId) !== state.round ||
      age > end + 90 ||
      age < 0 ||
      ws.matchHidden ||
      room.combat.isDead(roomId, playerId) ||
      room.getPlayer(roomId, playerId)?.state.equippedWeapon !== SWORD_ID
    )
      return;
    for (let i = 0; i < candidates.length; i++) {
      const id = candidates[i]!,
        p = room.getPlayer(roomId, id)?.position;
      if (!p || !inReach(a, p) || barrageBlocked(a, p, clearance)) continue;
      const wave = Math.floor((age - waveTime(a, p, 0)) / BARRAGE.spacing);
      if (wave < 0 || wave >= BARRAGE.count || counts[wave]! >= max || visited[i]! & (1 << wave)) continue;
      visited[i] = visited[i]! | (1 << wave);
      if (applyHit(room, roomId, a, id, now, wave)) counts[wave] = counts[wave]! + 1;
    }
    if (age < end) setTimeout(tick, 36).unref();
    else state.volley = undefined;
  }
  setTimeout(tick, BARRAGE.start).unref();
}

function vortexCue(v: Vortex, stamp: number, cancelled = false): BladeCue {
  return {
    type: 'bladeCue',
    owner: v.owner,
    id: v.id,
    stamp,
    step: 1,
    move: v.pillar ? 'pillar' : v.descent ? 'descent' : 'vortex',
    origin: v.origin,
    dx: v.dx,
    dz: v.dz,
    vortex: { ...v },
    cancelled,
  };
}
function stopVortex(v: Vortex, room: HandlerContext['room'], roomId: string, now: number) {
  if (room.rifts.get(roomId)?.vortices.delete(v.id)) room.broadcast(roomId, vortexCue(v, now, true));
}
export function shielded(room: HandlerContext['room'], roomId: string, id: string, now: number) {
  const peer = room.getSocket(roomId, id);
  const v = peer && states.get(peer)?.vortex;
  return !!(v && v.owner === id && now < v.launch && room.rifts?.get(roomId)?.vortices.has(v.id));
}

// The trajectory outlives the sword after launch. Exactly one terminal wave;
// a suspended process resumes at the current wave instead of replaying hits.
function startVortex({ ws, room, roomId, playerId }: HandlerContext, v: Vortex, state: State) {
  const scars = room.rifts.get(roomId)!;
  let phase = v.pillar && !v.pillar.destroy ? 3 : v.descent || v.pillar ? 2 : 1,
    flying = !!(v.descent || v.pillar),
    lastWave = -1;
  const trail = newTrail();
  function tick() {
    const now = Date.now();
    if (room.rifts.get(roomId) !== scars || scars.vortices.get(v.id) !== v) {
      if (state.vortex === v) {
        state.vortex = undefined;
        if (!state.kit?.tuning.vortex.chain && now < v.launch) state.clock.lock = now;
      }
      return;
    }
    const match = room.sessions.get(roomId);
    if (
      (v.launch === HELD && now - (state.renewed ?? v.stamp) > 5000) ||
      match !== state.round ||
      (match && match.stage !== 'game') ||
      (now < v.launch &&
        (room.getSocket(roomId, playerId) !== ws ||
          ws.matchHidden ||
          room.combat.isDead(roomId, playerId) ||
          room.getPlayer(roomId, playerId)?.state.equippedWeapon !== SWORD_ID))
    ) {
      if (state.vortex === v) {
        state.vortex = undefined;
        if (!state.kit?.tuning.vortex.chain && now < v.launch) state.clock.lock = now;
      }
      stopVortex(v, room, roomId, now);
      return;
    }
    const blast = now >= blastTime(v);
    if (aimingVortex(v, now)) {
      const pos = room.getPlayer(roomId, playerId)?.position;
      if (pos) followCaster(v, pos, now);
      // Remote clients already have the caster's interpolated player transform.
      // Keep the chosen world point fixed until the next aim update.
      aimVortex(v, state.target);
    } else if (!flying && now >= v.launch) {
      flying = true;
      room.broadcast(roomId, { ...vortexCue(v, now), tracking: true });
    }
    const cut = v.descent || v.pillar ? undefined : trailScar(v, now, trail);
    if (cut) {
      const update = scars.scar(cut, now);
      if (update) room.broadcast(roomId, update);
    }
    while (phase < 3 && now >= scarTime(v, phase)) {
      const scar = vortexScar(v, phase++);
      // The throw survives its owner leaving or hiding the tab mid-flight.
      if (scar.rockCount && (room.getSocket(roomId, playerId) !== ws || ws.matchHidden)) {
        scar.debrisDriver = room.getRoomPlayers(roomId).find((p) => {
          const active = room.getSocket(roomId, p.id);
          return active && !active.matchHidden && (!match || match.isReady(p.id));
        })?.id;
      }
      const update = scars.scar(scar, now);
      if (update) room.broadcast(roomId, update);
    }
    const wave = Math.floor((now - v.stamp) / PULSE_MS) + (blast ? 1 : 0);
    if (wave > lastWave && ((!v.descent && !v.pillar) || blast)) {
      lastWave = wave;
      const session = room.sessions.get(roomId);
      for (const p of room.getRoomPlayers(roomId)) {
        if (
          p.id === playerId ||
          p.state.motorbike ||
          room.getSocket(roomId, p.id)?.matchHidden ||
          (session && !session.isReady(p.id)) ||
          shielded(room, roomId, p.id, now) ||
          room.combat.isDead(roomId, p.id)
        )
          continue;
        const hit = vortexHit(v, now, p.position, blast);
        if (!hit) continue;
        if (hit.damage && !room.combat.recordVortexHit(roomId, p.id, v, wave, hit.damage)) continue;
        room.sendToPlayer(roomId, p.id, {
          type: 'bladeHit',
          owner: playerId,
          id: v.id,
          move: v.pillar ? 'pillar' : v.descent ? 'descent' : 'vortex',
          step: 1,
          stamp: now,
          victim: p.id,
          wave,
          damage: hit.damage,
          impulse: blast ? hit.impulse : undefined,
          point: { ...p.position },
        });
      }
    }
    if (blast) {
      if (scars.fire.queue(v, now)) {
        setTimeout(() => {
          if (room.rifts.get(roomId) !== scars || room.sessions.get(roomId) !== match) return;
          const alternate = room
            .getRoomPlayers(roomId)
            .find(
              (p) =>
                p.id !== v.owner &&
                !room.getSocket(roomId, p.id)?.matchHidden &&
                (!match || match.isReady(p.id)),
            );
          if (alternate && scars.fire.transfer(v.id, alternate.id, Date.now()))
            room.sendToPlayer(roomId, alternate.id, { type: 'fireSurface', vortex: v });
        }, 650).unref();
      }
      scars.vortices.delete(v.id);
      if (state.vortex === v) state.vortex = undefined;
      return;
    }
    const next = Math.min(scarTime(v, phase), v.stamp + (wave + 1) * PULSE_MS);
    setTimeout(tick, Math.max(10, Math.min(100, next - now))).unref();
  }
  setTimeout(tick, v.pillar ? Math.max(0, Math.min(90, blastTime(v) - Date.now())) : 90).unref();
}

// The room already knows the impact, radius, owner and tuning. As with RIFT
// debris, only the driving peer can report the sampled map geometry once.
export function acceptFire({ ws, room, roomId, playerId }: HandlerContext, data: any) {
  const scars = room.rifts.get(roomId),
    match = room.sessions.get(roomId);
  if (!scars || room.getSocket(roomId, playerId) !== ws || typeof data?.id !== 'string') return;
  const field = scars.fire.accept(data.id, playerId, data.heights, Date.now(), data.wind);
  if (!field) return;
  room.broadcast(roomId, { type: 'vortexFire', field });
  scars.fire.run((now) => {
    if (
      room.rifts.get(roomId) !== scars ||
      room.sessions.get(roomId) !== match ||
      (match && match.stage !== 'game')
    )
      return false;
    for (const p of room.getRoomPlayers(roomId)) {
      const peer = room.getSocket(roomId, p.id);
      if (
        !peer ||
        peer.matchHidden ||
        p.state.motorbike ||
        !p.state.isGrounded ||
        room.combat.isDead(roomId, p.id) ||
        (match && !match.isReady(p.id)) ||
        shielded(room, roomId, p.id, now)
      )
        continue;
      const f = scars.fire.contact(p.id, p.position, now);
      if (!f) continue;
      const wave = now;
      if (p.id !== f.owner && !room.combat.recordVortexHit(roomId, p.id, f, wave, f.damage)) continue;
      room.sendToPlayer(roomId, p.id, {
        type: 'bladeHit',
        owner: f.owner,
        id: f.id,
        move: f.pillar ? 'pillar' : f.descent ? 'descent' : 'vortex',
        step: 1,
        stamp: now,
        victim: p.id,
        wave,
        damage: f.damage,
        point: { ...p.position },
      });
    }
    return true;
  });
}

function artImpulse(c: BladeCue, a: Art, p: BladeCue['origin'], phase?: number) {
  const push = a.kind === 'flying' && c.step !== 3 ? 0 : a.o.push;
  let x = c.dx,
    z = c.dz;
  if (a.kind === 'wave' && !phase) {
    const dist = Math.max(0.1, Math.hypot(p.x - a.target.x, p.z - a.target.z));
    x = (p.x - a.target.x) / dist;
    z = (p.z - a.target.z) / dist;
  }
  return { x: x * push, y: push * (a.kind === 'pillar' ? 0.8 : 0.25), z: z * push };
}

// Only the room evaluates contacts. A wave detaches at landing. A pillar
// follows the character and can be interrupted for the whole ride.
function startArt({ ws, room, roomId, playerId }: HandlerContext, c: BladeCue, a: Art, state: State) {
  const scars = room.rifts?.get(roomId);
  if (a.kind === 'pillar') scars?.pillars?.set(c.id, c);
  const seen = new Map<string, number>();
  const counts = [0, 0],
    max = strike(c.move, c.step).max;
  let previous = -1,
    trail = pillarTrail(c.origin),
    launched = a.kind === 'flying';
  function tick() {
    const now = Date.now(),
      age = now - c.stamp;
    const match = room.sessions?.get(roomId);
    if (
      match !== state.round ||
      (match && match.stage !== 'game') ||
      room.rifts?.get(roomId) !== scars ||
      (a.kind === 'pillar' && scars?.pillars && !scars.pillars.has(c.id)) ||
      age < 0 ||
      age > artEnd(a) + 175
    ) {
      scars?.pillars?.delete(c.id);
      if (state.airborne === c) state.airborne = undefined;
      return;
    }
    if (!launched && a.kind !== 'flying') {
      if (state.airborne !== c) return;
      const p = room.getPlayer(roomId, playerId);
      if (
        !p ||
        room.getSocket(roomId, playerId) !== ws ||
        ws.matchHidden ||
        room.combat.isDead(roomId, playerId) ||
        p.state.equippedWeapon !== SWORD_ID ||
        p.state.motorbike
      ) {
        cancelBlade(ws, room, now);
        return;
      }
      if (a.kind === 'wave') {
        // Wait briefly for the final controller transform. Never hit a marker
        // through a wall when the character was stopped during the jump.
        const distance = Math.hypot(
          p.position.x - a.target.x,
          p.position.y - a.target.y,
          p.position.z - a.target.z,
        );
        // A flying editor can arrive at the picked surface without reporting
        // a grounded frame. Require a tight match to the surface in that case.
        if (distance > (p.state.isGrounded === false ? 0.3 : 1.4)) {
          if (age < a.o.jump + 320) {
            setTimeout(tick, 32).unref();
            return;
          }
          if (!validTarget(c.origin, p.position, a.o.range) || p.state.isGrounded === false) {
            state.airborne = undefined;
            room.broadcast(roomId, { ...c, cancelled: true, stamp: now });
            return;
          }
          a.target = { ...p.position };
        }
        a.start = age;
        state.airborne = undefined;
        launched = true;
        room.broadcast(roomId, { ...c, tracking: true });
      }
    }
    if (age >= a.start) {
      const segment =
        a.kind === 'pillar'
          ? advancePillar(trail, c, a, room.getPlayer(roomId, playerId)!.position, age)
          : undefined;
      if (segment) {
        const dx = segment.to.x - segment.from.x,
          dz = segment.to.z - segment.from.z,
          d = Math.hypot(dx, dz);
        if (d > 0.001) {
          c.dx = dx / d;
          c.dz = dz / d;
        }
        if (segment.cut && scars) {
          const update = scars.scar(segment.cut, now);
          if (update) room.broadcast(roomId, update);
        }
      }
      for (const p of room.getRoomPlayers(roomId)) {
        if (p.id === playerId) continue;
        const phase =
          a.kind === 'pillar' && segment
            ? pillarTouches(a, segment, p.position)
              ? 0
              : undefined
            : contactPhase(c, a, p.position, previous, age);
        if (phase === undefined || counts[phase]! >= max) continue;
        const mask = seen.get(p.id) ?? 0;
        if (mask & (1 << phase)) continue;
        seen.set(p.id, mask | (1 << phase));
        if (applyHit(room, roomId, c, p.id, now, phase)) counts[phase] = counts[phase]! + 1;
      }
      previous = age;
    }
    if (age >= artEnd(a)) {
      if (a.kind === 'pillar' && scars && scars.vortices.size < 8) {
        const finish = pillarFinish(c, a, trail.point);
        if (finish) {
          scars.vortices.set(finish.id, finish);
          room.broadcast(roomId, vortexCue(finish, now));
          startVortex({ ws, room, roomId, playerId }, finish, state);
        }
      }
      if (state.airborne === c) state.airborne = undefined;
      scars?.pillars?.delete(c.id);
    }
    if (age < artEnd(a))
      setTimeout(tick, Math.max(4, Math.min(age < a.start ? a.start - age : 36, artEnd(a) - age))).unref();
  }
  setTimeout(tick, a.kind === 'pillar' ? a.o.aim : a.start).unref();
}
