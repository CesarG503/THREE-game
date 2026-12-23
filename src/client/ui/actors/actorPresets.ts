import { ACTOR_LIMITS, MAIN_ROUTINE_ID } from '../../../../server/shared/actorContract';
import type { ActorDefinition } from '../../../../server/shared/actorContract';
import { newId } from './actorRouteEdit';
import { addReaction, updateReaction } from './actorTalkEdit';

export function technicianConversation(actor: ActorDefinition): ActorDefinition {
 if (actor.conversations.length >= ACTOR_LIMITS.conversations) return actor;
 const result = structuredClone(actor); const cid = newId(result, 'c'); const first = newId(result, 'n');
 result.conversations.push({ id: cid, name: 'Técnico', style: 'dialogue', startNodeId: first, nodes: [{ id: first, text: 'Estoy revisando esta terminal. ¿Necesitás algo?', choices: [] }] });
 const c = result.conversations[result.conversations.length - 1]!; const second = newId(result, 'n');
 c.nodes.push({ id: second, text: 'Reviso que la energía llegue a toda la plaza. Ya casi termino.', choices: [] });
 const add = (nodeIndex: number, label: string, answer: typeof c.nodes[number]['choices'][number]['result']) => { c.nodes[nodeIndex]!.choices.push({ id: newId(result, 'r'), label, result: answer }); };
 add(0, '¿Qué estás haciendo?', { type: 'goto', nodeId: second });
 add(0, 'Mostrame la zona de descanso.', { type: 'routine', routineId: actor.routines.find(r => r.id !== MAIN_ROUTINE_ID)?.id ?? '' });
 add(0, 'Seguí trabajando.', { type: 'close' }); add(1, 'Gracias, te dejo trabajar.', { type: 'close' }); return result;
}
function base(actor: ActorDefinition, gait: ActorDefinition['gait'], mode: 'loop' | 'pingpong'): ActorDefinition {
 const result = structuredClone(actor); result.gait = gait; result.routines = [{ id: MAIN_ROUTINE_ID, name: 'Rutina principal', mode, busy: 'wait', busyWaitSeconds: 10, points: [] }]; result.conversations = []; result.reactions = []; return result;
}
export const ACTOR_PRESETS: { id: string; label: string; hint: string; apply(actor: ActorDefinition): ActorDefinition }[] = [
 { id: 'greet', label: 'Se queda y saluda', hint: 'Saluda cuando alguien se acerca.', apply(actor) {
  let result = addReaction(base(actor, 'still', 'loop'), 'near'); result = updateReaction(result, result.reactions[0]!.id, { effect: { type: 'emote', emoteId: 'wave' } });
  result = addReaction(result, 'near'); return updateReaction(result, result.reactions[1]!.id, { effect: { type: 'say', text: '¡Hola! Qué bueno verte por acá.' } });
 } },
 { id: 'walk', label: 'Recorre un camino', hint: 'Va y vuelve por la ruta que dibujes.', apply: actor => base(actor, 'walk', 'pingpong') },
 { id: 'worker', label: 'Trabaja y conversa', hint: 'Usa un objeto de tu mapa y contesta cuando le hablan.', apply(actor) {
  let result = technicianConversation(base(actor, 'walk', 'loop')); result = addReaction(result, 'interact'); return result;
 } },
];
