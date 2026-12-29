import {
  SWORD_ID,
  inReach,
  nextCombo,
  strike,
  moveLock,
  type BladeCue,
  type BladeMove,
  type BladeStep,
} from '../shared/sword.js';
import type { PlayRoom } from '../game/PlayRoom.js';
import type { HandlerContext } from './MessageRouter.js';

type State = {
  room: string;
  round: unknown;
  lock: number;
  ready: Partial<Record<BladeMove, number>>;
  step: BladeStep;
  last: number;
  uid?: string;
  cue?: BladeCue;
};
const states = new WeakMap<object, State>();

// A ground pickup can cross roles. Scope ownership to the actual match instance.
const pickups = new WeakMap<PlayRoom, Map<string, string>>();
export function hasBlade(session: PlayRoom, player: string, uid: unknown) {
  if (session.stage !== 'game' || !session.isReady(player) || typeof uid !== 'string' || !uid || uid.length > 128)
    return false;
  const carrier = pickups.get(session)?.get(uid);
  if (carrier !== undefined) return player === carrier;
  const role = session.seats.get(player)?.role;
  return !!role && session.rules.swordRoles?.includes(role) === true;
}
export function moveBlade(session: PlayRoom, uid: string, to: string) {
  let owners = pickups.get(session);
  if (!owners) pickups.set(session, (owners = new Map()));
  if (owners.size >= 2048 && !owners.has(uid)) owners.delete(owners.keys().next().value!);
  owners.set(uid, to);
}

// Start and contact are separate facts. Only the attacker tests occlusion in
// the map. The server limits reach, arc, timing, targets and damage per swing.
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
    s = { room: roomId, round: session, step: 3, last: -Infinity, lock: 0, ready: {} };
    states.set(ws, s);
  }
  if (contact) {
    const a = s.cue;
    if (!a || s.uid !== data.uid || a.id !== data.id || !Array.isArray(data.targets) || data.targets.length > 12)
      return;
    const rule = strike(a.move, a.step),
      age = now - a.stamp;
    if (age < rule.windup - 45 || age > rule.windup + 475) return;
    s.cue = undefined;
    let hits = 0;
    for (const id of new Set<string>(data.targets)) {
      if (typeof id !== 'string' || id === playerId || hits >= rule.max) continue;
      const target = room.getPlayer(roomId, id),
        peer = room.getSocket(roomId, id);
      if (
        !target ||
        !peer ||
        peer.matchHidden ||
        target.state.motorbike ||
        (session && !session.isReady(id)) ||
        !inReach(a, target.position, 0.35)
      )
        continue;
      const point = { ...target.position, y: target.position.y + 1.05 };
      if (!room.combat.recordHit(roomId, id, { projectileId: a.id, headshot: false, damage: rule.damage }).ok)
        continue;
      hits++;
      room.broadcast(roomId, {
        type: 'bladeHit',
        owner: playerId,
        id: a.id,
        move: a.move,
        step: a.step,
        stamp: now,
        victim: id,
        damage: rule.damage,
        point,
      });
    }
    return;
  }
  const { move, dx, dz } = data as { move: BladeMove; dx: number; dz: number };
  if (!['cut', 'heavy', 'rain', 'dash'].includes(move) || !Number.isFinite(dx) || !Number.isFinite(dz)) return;
  const len = Math.hypot(dx, dz);
  if (len < 0.9 || len > 1.1 || now + 22 < Math.max(s.lock, s.ready[move] ?? 0)) return;
  const step = move === 'cut' ? nextCombo(s.last, s.step, now) : 1;
  const rule = strike(move, step);
  const id =
    move === 'dash'
      ? playerId + '@' + now
      : room.combat.registerShot(roomId, playerId, {
          origin: p.position,
          damage: rule.damage,
          weaponId: SWORD_ID,
          weaponLabel: 'Filo astral',
        })?.projectileId;
  if (!id) return;
  s.last = move === 'cut' ? now : -Infinity;
  s.step = step;
  s.ready[move] = now + rule.recovery;
  s.lock = now + moveLock(move, step);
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
  };
  s.uid = data.uid;
  s.cue = move === 'dash' ? undefined : cue;
  room.broadcast(roomId, cue);
}
