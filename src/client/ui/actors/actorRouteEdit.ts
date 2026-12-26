import { ACTOR_LIMITS, MAIN_ROUTINE_ID, createDefaultShot, ownPoints } from '../../../../server/shared/actorContract';
import type { ActorAction, ActorDefinition, ActorRoutine, ActorShot, ActorVec3 } from '../../../../server/shared/actorContract';

type ActionType = ActorAction['type'];
type ActionPatch = Partial<{ seconds: number | null; target: 'player' | 'point' | 'object'; pos: ActorVec3; objectId: string; emoteId: string; text: string; conversationId: string; waitSeconds: number; signal: string; shot: ActorShot; routineId: string; stop: number }>;
type RoutinePatch = Partial<Pick<ActorRoutine, 'name' | 'mode' | 'busy' | 'busyWaitSeconds'>>;

export function newId(actor: ActorDefinition, prefix: string): string {
 const ids = new Set<string>();
 const collect = (value: unknown): void => {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) { value.forEach(collect); return; }
  for (const [key, item] of Object.entries(value)) { if (key === 'id' && typeof item === 'string') ids.add(item); else collect(item); }
 };
 collect(actor);
 let n = 1; while (ids.has(`${prefix}${n}`)) n++;
 return `${prefix}${n}`;
}
const findPoint = (actor: ActorDefinition, routineId: string, pointId: string) => actor.routines.find(r => r.id === routineId)?.points.find(p => p.id === pointId);
const indexAt = (index: number, length: number) => Number.isFinite(index) ? Math.max(0, Math.min(length, Math.trunc(index))) : length;

export function setAutoCorners(actor: ActorDefinition, routineId: string, afterPointId: string | null, corners: ActorVec3[]): ActorDefinition {
 const route = actor.routines.find(r => r.id === routineId);
 const index = afterPointId === null ? -1 : route?.points.findIndex(p => p.id === afterPointId) ?? -1;
 if (!route || (afterPointId !== null && (index < 0 || route.points[index]!.auto))) return actor;
 let end = index + 1; while (route.points[end]?.auto) end++;
 if (route.points.length - (end - index - 1) + corners.length > ACTOR_LIMITS.points) return actor;
 const result = structuredClone(actor), points = result.routines.find(r => r.id === routineId)!.points;
 points.splice(index + 1, end - index - 1);
 for (const [offset, pos] of corners.entries()) {
  const id = newId(result, 'p');
  points.splice(index + 1 + offset, 0, { id, kind: 'world', pos: structuredClone(pos), stop: false, auto: true, actions: [] });
 }
 return result;
}

function removeAdjacentAuto(points: ActorRoutine['points'], index: number) {
 let start = index, end = index + 1;
 while (start > 0 && points[start - 1]!.auto) start--;
 while (points[end]?.auto) end++;
 points.splice(index + 1, end - index - 1);
 points.splice(start, index - start);
 return start;
}

/** The points of the creator before and after one, which is itself included. */
export function neighbours(routine: ActorRoutine, pointId: string): string[] {
 const index = routine.points.findIndex(p => p.id === pointId); if (index < 0) return [];
 const before = routine.points.slice(0, index).filter(p => !p.auto).at(-1), after = routine.points.slice(index + 1).find(p => !p.auto);
 return [before?.id, pointId, after?.id].filter((id): id is string => !!id);
}
/** Whether the way to or from a point goes through automatic corners. */
export function hasCorners(routine: ActorRoutine, pointId: string): boolean {
 const { points } = routine, index = points.findIndex(p => p.id === pointId); if (index < 0) return false;
 const first = points.findIndex(p => !p.auto) === index;
 return !!(points[index]!.auto || points[index - 1]?.auto || points[index + 1]?.auto || (first && routine.mode === 'loop' && points.at(-1)!.auto));
}
/** Straight stretches on both sides of a point, for while it moves. */
export function dropCorners(actor: ActorDefinition, routineId: string, pointId: string): ActorDefinition {
 const point = findPoint(actor, routineId, pointId); if (!point || point.auto) return actor;
 const result = structuredClone(actor), route = result.routines.find(r => r.id === routineId)!;
 const index = removeAdjacentAuto(route.points, route.points.findIndex(p => p.id === pointId));
 if (index === 0) while (route.points.at(-1)?.auto) route.points.pop();
 return result;
}

export function addPoint(actor: ActorDefinition, routineId: string, point: { pos: ActorVec3 } | { objectId: string; placeId: string }, index?: number): ActorDefinition {
 const routine = actor.routines.find(r => r.id === routineId);
 if (!routine || routine.points.length >= ACTOR_LIMITS.points) return actor;
 const result = structuredClone(actor);
 const route = result.routines.find(r => r.id === routineId)!;
 const id = newId(actor, 'p');
 route.points.splice(indexAt(index ?? route.points.length, route.points.length), 0, 'pos' in point ? { id, kind: 'world', pos: structuredClone(point.pos), stop: true, actions: [] } : { id, kind: 'place', objectId: point.objectId, placeId: point.placeId, stop: true, actions: [] });
 if (result.gait === 'still') result.gait = 'walk';
 return result;
}
export function movePoint(actor: ActorDefinition, routineId: string, pointId: string, pos: ActorVec3): ActorDefinition {
 if (!findPoint(actor, routineId, pointId)) return actor;
 const result = structuredClone(actor); const point = findPoint(result, routineId, pointId)!;
 delete point.auto; point.kind = 'world'; point.pos = structuredClone(pos); delete point.objectId; delete point.placeId; return result;
}
export function removePoint(actor: ActorDefinition, routineId: string, pointId: string): ActorDefinition {
 if (!findPoint(actor, routineId, pointId)) return actor;
 const result = structuredClone(actor); const route = result.routines.find(r => r.id === routineId)!;
 const index = route.points.findIndex(p => p.id === pointId);
 if (!route.points[index]!.auto) removeAdjacentAuto(route.points, index);
 route.points = route.points.filter(p => p.id !== pointId); return result;
}
/** `toIndex` counts the points of the creator. The corners stay where the same two points are still together. */
export function reorderPoint(actor: ActorDefinition, routineId: string, pointId: string, toIndex: number): ActorDefinition {
 const route = actor.routines.find(r => r.id === routineId); if (!route) return actor;
 const own = ownPoints(route), from = own.findIndex(p => p.id === pointId), to = indexAt(toIndex, own.length - 1);
 if (from < 0 || from === to) return actor;
 const corners = new Map<string, ActorRoutine['points']>();
 let start = '', group: ActorRoutine['points'] = [];
 for (const point of route.points) if (point.auto) group.push(point); else { corners.set(`${start}>${point.id}`, group); start = point.id; group = []; }
 corners.set(`${start}>${own[0]!.id}`, group);
 const order = own.slice(); order.splice(to, 0, order.splice(from, 1)[0]!);
 const points = order.flatMap((point, i) => [...(corners.get(`${order[i - 1]?.id ?? ''}>${point.id}`) ?? []), point]);
 if (route.mode === 'loop' && order.length > 1) points.push(...(corners.get(`${order.at(-1)!.id}>${order[0]!.id}`) ?? []));
 const result = structuredClone(actor); result.routines.find(r => r.id === routineId)!.points = structuredClone(points); return result;
}
export function setPointStop(actor: ActorDefinition, routineId: string, pointId: string, stop: boolean): { actor: ActorDefinition; removed: number } {
 const point = findPoint(actor, routineId, pointId); if (!point) return { actor, removed: 0 };
 const removed = stop ? 0 : point.actions.filter(a => a.type !== 'say' && a.type !== 'signal').length;
 if (point.stop === stop && !removed && !(stop && point.auto)) return { actor, removed: 0 };
 const result = structuredClone(actor); const copy = findPoint(result, routineId, pointId)!; copy.stop = stop; if (stop) delete copy.auto;
 if (!stop) copy.actions = copy.actions.filter(a => a.type === 'say' || a.type === 'signal');
 return { actor: result, removed };
}
export function addAction(actor: ActorDefinition, routineId: string, pointId: string, type: ActionType, seed?: ActionPatch): ActorDefinition {
 const point = findPoint(actor, routineId, pointId);
 if (!point || point.actions.length >= ACTOR_LIMITS.actionsPerPoint || (!point.stop && type !== 'say' && type !== 'signal')) return actor;
 const id = newId(actor, 'a'); let action: ActorAction;
 switch (type) {
  case 'wait': action = { id, type, seconds: 2 }; break;
  case 'look': action = { id, type, target: 'player' }; break;
  case 'emote': action = { id, type, emoteId: 'wave', seconds: null }; break;
  case 'say': action = { id, type, text: '¡Hola!', seconds: 4 }; break;
  case 'talk': action = { id, type, conversationId: actor.conversations[0]?.id ?? '', waitSeconds: 8 }; break;
  case 'signal': action = { id, type, signal: '' }; break;
  case 'shot': action = { id, type, shot: createDefaultShot() }; break;
  case 'ride': action = { id, type, objectId: '', stop: 0 }; break;
  case 'routine': action = { id, type, routineId: actor.routines.find(r => r.id !== MAIN_ROUTINE_ID && r.id !== routineId)?.id ?? '' }; break;
  default: return actor;
 }
 const result = structuredClone(actor); const copy = findPoint(result, routineId, pointId)!; delete copy.auto; copy.actions.push(action);
 return seed ? updateAction(result, routineId, pointId, id, seed) : result;
}
export function updateAction(actor: ActorDefinition, routineId: string, pointId: string, actionId: string, patch: ActionPatch): ActorDefinition {
 const action = findPoint(actor, routineId, pointId)?.actions.find(a => a.id === actionId); if (!action) return actor;
 const keys: Record<ActionType, string[]> = { wait: ['seconds'], look: ['target', 'pos', 'objectId'], ride: ['objectId', 'stop'], emote: ['emoteId', 'seconds'], say: ['text', 'seconds'], talk: ['conversationId', 'waitSeconds'], signal: ['signal'], shot: ['shot'], routine: ['routineId'] };
 const allowed = Object.fromEntries(Object.entries(patch).filter(([key]) => keys[action.type].includes(key)));
 if (!Object.keys(allowed).length) return actor;
 const result = structuredClone(actor); const copy = findPoint(result, routineId, pointId)!.actions.find(a => a.id === actionId)!;
 Object.assign(copy, structuredClone(allowed));
 if (copy.type === 'look') { if (copy.target !== 'point') delete copy.pos; if (copy.target !== 'object') delete copy.objectId; }
 return result;
}
export function duplicateAction(actor: ActorDefinition, routineId: string, pointId: string, actionId: string): ActorDefinition {
 const point = findPoint(actor, routineId, pointId), index = point?.actions.findIndex(a => a.id === actionId) ?? -1;
 if (!point || index < 0 || point.actions.length >= ACTOR_LIMITS.actionsPerPoint) return actor;
 const result = structuredClone(actor);
 findPoint(result, routineId, pointId)!.actions.splice(index + 1, 0, { ...structuredClone(point.actions[index]!), id: newId(actor, 'a') });
 return result;
}
export function removeAction(actor: ActorDefinition, routineId: string, pointId: string, actionId: string): ActorDefinition {
 const point = findPoint(actor, routineId, pointId); if (!point?.actions.some(a => a.id === actionId)) return actor;
 const result = structuredClone(actor); const copy = findPoint(result, routineId, pointId)!; copy.actions = copy.actions.filter(a => a.id !== actionId); return result;
}
export function reorderAction(actor: ActorDefinition, routineId: string, pointId: string, actionId: string, toIndex: number): ActorDefinition {
 const point = findPoint(actor, routineId, pointId); const from = point?.actions.findIndex(a => a.id === actionId) ?? -1;
 if (!point || from < 0 || indexAt(toIndex, point.actions.length - 1) === from) return actor;
 const result = structuredClone(actor); const actions = findPoint(result, routineId, pointId)!.actions;
 actions.splice(indexAt(toIndex, actions.length - 1), 0, actions.splice(from, 1)[0]!); return result;
}
export function addRoutine(actor: ActorDefinition, name: string): ActorDefinition {
 if (actor.routines.length >= ACTOR_LIMITS.routines) return actor;
 const result = structuredClone(actor); result.routines.push({ id: newId(actor, 'ruta'), name: Array.from(name.trim()).slice(0, ACTOR_LIMITS.name).join('') || 'Rutina', mode: 'loop', busy: 'wait', busyWaitSeconds: 10, points: [] }); return result;
}
export function updateRoutine(actor: ActorDefinition, id: string, patch: RoutinePatch): ActorDefinition {
 if (!actor.routines.some(r => r.id === id)) return actor;
 const allowed = Object.fromEntries(Object.entries(patch).filter(([key]) => ['name', 'mode', 'busy', 'busyWaitSeconds'].includes(key)));
 if (!Object.keys(allowed).length) return actor;
 const result = structuredClone(actor); const route = result.routines.find(r => r.id === id)!;
 Object.assign(route, structuredClone(allowed));
 if (patch.mode && patch.mode !== 'loop') while (route.points.at(-1)?.auto) route.points.pop();
 return result;
}
export function removeRoutine(actor: ActorDefinition, id: string): ActorDefinition {
 if (id === MAIN_ROUTINE_ID || !actor.routines.some(r => r.id === id)) return actor;
 const result = structuredClone(actor); result.routines = result.routines.filter(r => r.id !== id); return result;
}
