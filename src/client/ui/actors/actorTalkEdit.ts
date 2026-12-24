import { ACTOR_LIMITS } from '../../../../server/shared/actorContract';
import type { ActorChoice, ActorConversation, ActorDefinition, ActorDialogueNode, ActorReaction, ActorShot, ActorTrigger } from '../../../../server/shared/actorContract';
import { newId } from './actorRouteEdit';

type ConversationPatch = Partial<Pick<ActorConversation, 'name' | 'style' | 'startNodeId'>>;
type ChoicePatch = Partial<Pick<ActorChoice, 'label' | 'result'>>;
type ReactionPatch = Partial<Omit<ActorReaction, 'id'>>;
const conversation = (actor: ActorDefinition, id: string) => actor.conversations.find(c => c.id === id);
const node = (actor: ActorDefinition, cid: string, nid: string) => conversation(actor, cid)?.nodes.find(n => n.id === nid);
const choice = (actor: ActorDefinition, cid: string, nid: string, id: string) => node(actor, cid, nid)?.choices.find(c => c.id === id);
const indexAt = (index: number, length: number) => Number.isFinite(index) ? Math.max(0, Math.min(length, Math.trunc(index))) : length;

export function addConversation(actor: ActorDefinition, name: string, style: ActorConversation['style'] = 'dialogue'): ActorDefinition {
 if (actor.conversations.length >= ACTOR_LIMITS.conversations) return actor;
 const result = structuredClone(actor); const id = newId(result, 'c');
 const nid = newId(result, 'n'); const rid = newId(result, 'r');
 result.conversations.push({ id, name: Array.from(name.trim()).slice(0, ACTOR_LIMITS.name).join('') || 'Conversación', style, startNodeId: nid, nodes: [{ id: nid, text: 'Hola, ¿en qué te ayudo?', choices: [{ id: rid, label: 'Hasta luego.', result: { type: 'close' } }] }] }); return result;
}
export function updateConversation(actor: ActorDefinition, id: string, patch: ConversationPatch): ActorDefinition {
 if (!conversation(actor, id)) return actor;
 const allowed = Object.fromEntries(Object.entries(patch).filter(([key, value]) => ['name', 'style', 'startNodeId'].includes(key) && value !== undefined));
 if (!Object.keys(allowed).length) return actor;
 const result = structuredClone(actor); Object.assign(conversation(result, id)!, allowed); return result;
}
export function removeConversation(actor: ActorDefinition, id: string): ActorDefinition {
 if (!conversation(actor, id)) return actor;
 const result = structuredClone(actor); result.conversations = result.conversations.filter(c => c.id !== id); return result;
}
export function updateNode(actor: ActorDefinition, cid: string, nid: string, text: string): ActorDefinition {
 if (!node(actor, cid, nid)) return actor;
 const result = structuredClone(actor); node(result, cid, nid)!.text = text; return result;
}
export function setNodeShot(actor: ActorDefinition, cid: string, nid: string, shot: ActorShot | null): ActorDefinition {
 const result = structuredClone(actor), node = result.conversations.find(c => c.id === cid)?.nodes.find(n => n.id === nid);
 if (!node) return actor;
 if (shot) node.shot = structuredClone(shot); else delete node.shot;
 return result;
}
export function removeNode(actor: ActorDefinition, cid: string, nid: string): ActorDefinition {
 const c = conversation(actor, cid); if (!c || c.startNodeId === nid || !node(actor, cid, nid)) return actor;
 const result = structuredClone(actor); const copy = conversation(result, cid)!; copy.nodes = copy.nodes.filter(n => n.id !== nid); return result;
}
export function addChoice(actor: ActorDefinition, cid: string, nid: string): ActorDefinition {
 const n = node(actor, cid, nid); if (!n || n.choices.length >= ACTOR_LIMITS.choices) return actor;
 const result = structuredClone(actor); node(result, cid, nid)!.choices.push({ id: newId(actor, 'r'), label: 'Nueva respuesta', result: { type: 'close' } }); return result;
}
export function updateChoice(actor: ActorDefinition, cid: string, nid: string, id: string, patch: ChoicePatch): ActorDefinition {
 if (!choice(actor, cid, nid, id)) return actor;
 const allowed = Object.fromEntries(Object.entries(patch).filter(([key, value]) => ['label', 'result'].includes(key) && value !== undefined)); if (!Object.keys(allowed).length) return actor;
 const result = structuredClone(actor); Object.assign(choice(result, cid, nid, id)!, structuredClone(allowed)); return result;
}
export function removeChoice(actor: ActorDefinition, cid: string, nid: string, id: string): ActorDefinition {
 if (!choice(actor, cid, nid, id)) return actor;
 const result = structuredClone(actor); const n = node(result, cid, nid)!; n.choices = n.choices.filter(c => c.id !== id); return result;
}
export function reorderChoice(actor: ActorDefinition, cid: string, nid: string, id: string, toIndex: number): ActorDefinition {
 const n = node(actor, cid, nid); const from = n?.choices.findIndex(c => c.id === id) ?? -1;
 if (!n || from < 0 || indexAt(toIndex, n.choices.length - 1) === from) return actor;
 const result = structuredClone(actor); const choices = node(result, cid, nid)!.choices; choices.splice(indexAt(toIndex, choices.length - 1), 0, choices.splice(from, 1)[0]!); return result;
}
export function replyWith(actor: ActorDefinition, cid: string, nid: string, id: string): ActorDefinition {
 const c = conversation(actor, cid); if (!c || c.nodes.length >= ACTOR_LIMITS.nodes || !choice(actor, cid, nid, id)) return actor;
 const result = structuredClone(actor); const newNodeId = newId(actor, 'n'); conversation(result, cid)!.nodes.push({ id: newNodeId, text: '…', choices: [] }); choice(result, cid, nid, id)!.result = { type: 'goto', nodeId: newNodeId }; return result;
}
export function nodeTree(c: ActorConversation): { node: ActorDialogueNode; depth: number; parentChoiceId: string | null }[] {
 const result: { node: ActorDialogueNode; depth: number; parentChoiceId: string | null }[] = []; const seen = new Set<string>();
 const visit = (id: string, depth: number, parentChoiceId: string | null): void => {
  const n = c.nodes.find(item => item.id === id); if (!n || seen.has(id)) return;
  seen.add(id); result.push({ node: n, depth, parentChoiceId });
  for (const item of n.choices) if (item.result.type === 'goto') visit(item.result.nodeId, depth + 1, item.id);
 };
 visit(c.startNodeId, 0, null); for (const n of c.nodes) if (!seen.has(n.id)) { seen.add(n.id); result.push({ node: n, depth: 0, parentChoiceId: null }); } return result;
}
export function addReaction(actor: ActorDefinition, trigger: ActorTrigger): ActorDefinition {
 if (actor.reactions.length >= ACTOR_LIMITS.reactions) return actor;
 let effect: ActorReaction['effect'];
 switch (trigger) { case 'near': effect = { type: 'look' }; break; case 'interact': effect = { type: 'talk', conversationId: actor.conversations[0]?.id ?? '' }; break; case 'signal': effect = { type: 'routine', routineId: 'main' }; break; case 'routine_end': effect = { type: 'signal', signal: '' }; break; default: return actor; }
 const result = structuredClone(actor); result.reactions.push({ id: newId(actor, 're'), trigger, radius: trigger === 'near' ? 4 : 3, ...(trigger === 'signal' ? { signal: '' } : {}), cooldown: trigger === 'near' ? 20 : 1, effect }); return result;
}
export function updateReaction(actor: ActorDefinition, id: string, patch: ReactionPatch): ActorDefinition {
 if (!actor.reactions.some(r => r.id === id)) return actor;
 const allowed = Object.fromEntries(Object.entries(patch).filter(([key, value]) => ['trigger', 'radius', 'signal', 'cooldown', 'effect'].includes(key) && value !== undefined)); if (!Object.keys(allowed).length) return actor;
 const result = structuredClone(actor); const copy = result.reactions.find(r => r.id === id)!; Object.assign(copy, structuredClone(allowed));
 if (copy.trigger === 'signal') copy.signal ??= ''; else delete copy.signal; return result;
}
export function removeReaction(actor: ActorDefinition, id: string): ActorDefinition {
 if (!actor.reactions.some(r => r.id === id)) return actor;
 const result = structuredClone(actor); result.reactions = result.reactions.filter(r => r.id !== id); return result;
}
