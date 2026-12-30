import {
  MARK_MS,
  PILLAR_MS,
  REVIVE_MS,
  WAVE_MS,
  END_MS,
  echoDistance,
  echoImpulse,
  exitPoint,
  markClock,
  startReturn,
  type ClockEcho,
  type EchoSettings,
} from '../shared/clockEcho.js';
import type { BladeCue } from '../shared/sword.js';
import type { HandlerContext } from './MessageRouter.js';

function cue(e: ClockEcho): BladeCue {
  return {
    type: 'bladeCue',
    move: 'echo',
    step: 1,
    id: e.id,
    owner: e.owner,
    stamp: e.stamp,
    origin: e.origin,
    dx: e.dx,
    dz: e.dz,
    echo: { ...e },
  };
}

export function castEcho(ctx: HandlerContext, a: BladeCue, settings: EchoSettings, damage: number) {
  const { room, roomId, playerId } = ctx;
  const list = room.rifts.get(roomId)!.echoes;
  const e = markClock(a, settings, damage);
  list.set(playerId, e);
  room.broadcast(roomId, cue(e));
  setTimeout(() => {
    if (list.get(playerId) === e && e.start === undefined) list.delete(playerId);
  }, MARK_MS).unref?.();
}

// Called only on a new, recorded death. No per-frame traffic or client-supplied
// victims. Every delayed action checks that this is still the same round and mark.
export function echoDeath(
  ctx: HandlerContext,
  delay: unknown,
  stride: unknown,
  cancel: (peer: object) => void,
) {
  const { room, roomId, playerId, ws } = ctx;
  const list = room.rifts?.get(roomId)?.echoes;
  const e = list?.get(playerId);
  const match = room.sessions?.get(roomId);
  const now = Date.now();
  if (!e || !room.combat.isDead(roomId, playerId) || !startReturn(e, now, delay, stride)) return;
  const start = e.start!;
  room.broadcast(roomId, cue(e));
  function at(offset: number, action: () => void) {
    setTimeout(
      () => {
        if (
          room.rifts.get(roomId)?.echoes.get(playerId) !== e ||
          room.sessions?.get(roomId) !== match ||
          room.getSocket(roomId, playerId) !== ws ||
          (match && !match.isReady(playerId))
        )
          return;
        action();
      },
      Math.max(0, start + offset - Date.now()),
    ).unref?.();
  }

  const audience = () =>
    room.getRoomPlayers(roomId).filter((p) => {
      const peer = room.getSocket(roomId, p.id);
      return (
        p.id !== playerId &&
        peer &&
        !peer.matchHidden &&
        (!match || match.isReady(p.id)) &&
        !room.combat.isDead(roomId, p.id) &&
        echoDistance(e, p.position) <= e.radius
      );
    });
  at(0, () => {
    const near = audience();
    e.witnesses = [playerId, ...near.map((p) => p.id)];
    for (const p of near) cancel(room.getSocket(roomId, p.id)!);
    room.broadcast(roomId, cue(e));
  });
  const pulse = (burst: boolean) => {
    for (const p of audience()) {
      if (burst) {
        if (
          echoDistance(e, p.position) > e.field ||
          !room.combat.recordVortexHit(roomId, p.id, { ...e, echo: true }, 0, e.damage)
        )
          continue;
      } else if (!e.push || !e.witnesses?.includes(p.id)) continue;
      room.sendToPlayer(roomId, p.id, {
        type: 'bladeHit',
        move: 'echo',
        owner: playerId,
        victim: p.id,
        id: e.id,
        step: 1,
        stamp: Date.now(),
        wave: burst ? 0 : 1,
        damage: burst ? e.damage : 0,
        point: { ...p.position },
        impulse: burst ? undefined : echoImpulse(e, p.position),
      });
    }
  };
  at(PILLAR_MS, () => pulse(true));
  at(REVIVE_MS, () => {
    if (!room.combat.recordRespawn(roomId, playerId)) return;
    e.revived = true;
    room.updatePlayer(roomId, playerId, { position: exitPoint(e, REVIVE_MS) });
    room.days?.get(roomId)?.respawn(playerId);
    room.broadcast(roomId, cue(e));
    room.broadcast(roomId, { type: 'playerRespawned', playerId });
  });
  at(WAVE_MS, () => {
    if (!e.revived) return;
    pulse(false);
  });
  // A player can become unready during the scene. Always release this mark,
  // but never a replacement belonging to a later cast or round.
  setTimeout(() => {
    if (list?.get(playerId) === e) list.delete(playerId);
  }, Math.max(0, start + END_MS - Date.now())).unref?.();
}
