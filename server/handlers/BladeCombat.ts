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
import type { PlayRoom } from '../game/PlayRoom.js';
import type { HandlerContext } from './MessageRouter.js';

type State = {
  room: string;
  round: unknown;
  clock: BladeClock;
  uid?: string;
  kit?: SkillKit;
  cue?: BladeCue;
  stance?: BladeCue;
};
const states = new WeakMap<object, State>();
export function cancelBlade(ws: object, room?: HandlerContext['room'], now = Date.now()) {
  const s = states.get(ws);
  if (!s) return;
  if (s.stance && now < s.clock.lock) room?.broadcast(s.room, { ...s.stance, stamp: now, cancelled: true });
  s.stance = undefined;
  s.clock.window = undefined;
  s.clock.last = -Infinity;
  s.cue = undefined;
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
    const a = s.cue;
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
    s.cue = undefined;
    let hits = 0;
    for (const id of new Set<string>(data.targets)) {
      if (hits >= rule.max) break;
      if (typeof id === 'string' && applyHit(room, roomId, a, id, now)) hits++;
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
  const active = s.clock.window && now < s.clock.window.end;
  const outcome = advanceBlade(s.clock, active && s.kit ? s.kit : kit, move, now, 22, data.elapsed);
  if (!outcome) return;
  s.uid = data.uid;
  if (!active) s.kit = kit;
  if (outcome.kind !== 'cast') {
    if (outcome.kind === 'miss') cancelBlade(ws, room, now);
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
    grade,
    roll: move === 'dash' && data.roll === true,
  };
  s.stance = rule.max ? undefined : cue;

  s.cue = rule.max ? cue : undefined;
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
      state.cue !== a ||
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
    else state.cue = undefined;
  }
  setTimeout(tick, BARRAGE.start).unref();
}
