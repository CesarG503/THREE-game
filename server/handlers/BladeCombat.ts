import {
  SWORD_ID,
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
  crackStage,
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
  vortex?: Vortex;
  renewed?: number;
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
    if (s.vortex?.id === data.renew && s.vortex?.launch === HELD) s.renewed = now;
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
      if (throwVortex(v, now, dx / len, dz / len, data.elevation)) {
        if (!s.kit?.tuning.vortex.chain) s.clock.lock = v.launch + 150;
        s.clock.ready.vortex = Math.max(s.clock.ready.vortex ?? 0, blastTime(v) + 100);
        room.broadcast(roomId, vortexCue(v, now));
      }
      return;
    }
    if (data.release || scars.vortices.size >= 8 || (v && scars.vortices.has(v.id))) return;
  }
  const active = s.clock.window && now < s.clock.window.end;
  const outcome = advanceBlade(s.clock, active && s.kit ? s.kit : kit, move, now, 22, data.elapsed);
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
  const damage = Math.round(rule.damage * factor);
  const id =
    rule.max === 0
      ? playerId + '@' + now
      : room.combat.registerShot(roomId, playerId, {
          origin: p.position,
          damage,
          weaponId: SWORD_ID,
          weaponLabel: 'Defensa astral',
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
    push: s.kit?.push,
    grade,
    roll: move === 'dash' && data.roll === true,
  };
  s.stance = rule.max || move === 'vortex' ? undefined : cue;

  if (move === 'vortex') {
    const v = (s.vortex = createVortex(cue, s.kit!.vortexRadius, s.kit!.vortex, data.elevation));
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
    !inReach(a, target.position, wave === undefined ? 0.35 : 0)
  )
    return false;
  if (shielded(room, roomId, id, now)) return false;
  const defender = states.get(peer);
  const blocked =
    target.state.equippedWeapon === SWORD_ID &&
    defender?.room === roomId &&
    defender.round === session &&
    guarding(defender.clock, now);
  const damage = bladeDamage(a, target.position, blocked);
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
    move: 'vortex',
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
  let phase = 1,
    stage = 0,
    lastWave = -1;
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
      room.getSocket(roomId, playerId) !== ws ||
      (now < v.launch &&
        (ws.matchHidden ||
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
    const current = crackStage(v, now);
    if (current > stage) {
      stage = current;
      const update = scars.scar(vortexScar(v, 0, stage), now);
      if (update) room.broadcast(roomId, update);
    }
    while (phase < 3 && now >= scarTime(v, phase)) {
      const update = scars.scar(vortexScar(v, phase++), now);
      if (update) room.broadcast(roomId, update);
    }
    const wave = Math.floor((now - v.stamp) / PULSE_MS) + (blast ? 1 : 0);
    if (wave > lastWave) {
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
        if (!room.combat.recordVortexHit(roomId, p.id, v, wave, hit.damage)) continue;
        room.sendToPlayer(roomId, p.id, {
          type: 'bladeHit',
          owner: playerId,
          id: v.id,
          move: 'vortex',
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
      scars.vortices.delete(v.id);
      if (state.vortex === v) state.vortex = undefined;
      return;
    }
    const next = Math.min(scarTime(v, phase), v.stamp + (wave + 1) * PULSE_MS);
    setTimeout(tick, Math.max(10, Math.min(100, next - now))).unref();
  }
  setTimeout(tick, 90).unref();
}
