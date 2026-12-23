import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const edit = await server.ssrLoadModule('/src/client/ui/actors/actorTalkEdit.ts');
const { ACTOR_PRESETS, technicianConversation } = await server.ssrLoadModule('/src/client/ui/actors/actorPresets.ts');
const { createDefaultActor, normalizeActor, ACTOR_LIMITS } = await server.ssrLoadModule('/server/shared/actorContract.ts');
test.after(() => server.close());

test('conversation, node and choice operations preserve input and broken references', () => {
 const original = createDefaultActor(); const snapshot = structuredClone(original);
 let actor = edit.addConversation(original, 'Consulta'); assert.deepEqual(original, snapshot);
 const c = actor.conversations[0], n = c.nodes[0], choice = n.choices[0];
 assert.equal(n.text, 'Hola, ¿en qué te ayudo?'); assert.equal(choice.label, 'Hasta luego.');
 actor = edit.updateConversation(actor, c.id, { name: 'Otro', style: 'menu' });
 assert.equal(actor.conversations[0].name, 'Otro');
 actor = edit.updateNode(actor, c.id, n.id, 'Texto'); assert.equal(actor.conversations[0].nodes[0].text, 'Texto');
 actor = edit.addChoice(actor, c.id, n.id); const second = actor.conversations[0].nodes[0].choices[1];
 assert.equal(second.label, 'Nueva respuesta'); actor = edit.updateChoice(actor, c.id, n.id, second.id, { label: 'Sí', result: { type: 'signal', signal: 'ok' } });
 actor = edit.reorderChoice(actor, c.id, n.id, second.id, 0); assert.equal(actor.conversations[0].nodes[0].choices[0].id, second.id);
 actor = edit.replyWith(actor, c.id, n.id, second.id); const newNode = actor.conversations[0].nodes[1]; assert.equal(newNode.text, '…');
 assert.equal(actor.conversations[0].nodes[0].choices[0].result.nodeId, newNode.id);
 assert.equal(edit.removeNode(actor, c.id, n.id), actor); actor = edit.removeNode(actor, c.id, newNode.id);
 assert.equal(actor.conversations[0].nodes[0].choices[0].result.nodeId, newNode.id);
 actor = edit.removeChoice(actor, c.id, n.id, second.id); assert.equal(actor.conversations[0].nodes[0].choices.length, 1);
 actor = edit.addReaction(actor, 'interact'); const reaction = actor.reactions[0];
 actor = edit.removeConversation(actor, c.id); assert.equal(actor.reactions[0].effect.conversationId, c.id);
 for (const value of [edit.updateConversation(actor, 'missing', {}), edit.removeConversation(actor, 'missing'), edit.updateNode(actor, c.id, n.id, ''), edit.removeNode(actor, c.id, n.id), edit.addChoice(actor, c.id, n.id), edit.updateChoice(actor, c.id, n.id, choice.id, {}), edit.removeChoice(actor, c.id, n.id, choice.id), edit.reorderChoice(actor, c.id, n.id, choice.id, 0), edit.replyWith(actor, c.id, n.id, choice.id)]) assert.equal(value, actor);
 assert.equal(reaction.trigger, 'interact');
});

test('reaction defaults, updates, removal and limits', () => {
 let actor = createDefaultActor();
 for (const trigger of ['near', 'interact', 'signal', 'routine_end']) actor = edit.addReaction(actor, trigger);
 assert.deepEqual(actor.reactions.map(r => [r.radius, r.cooldown, r.effect]), [[4,20,{type:'look'}],[3,1,{type:'talk',conversationId:''}],[3,1,{type:'routine',routineId:'main'}],[3,1,{type:'signal',signal:''}]]);
 const id = actor.reactions[0].id; const prior = actor;
 actor = edit.updateReaction(actor, id, { trigger: 'signal', effect: { type: 'say', text: 'Hola' } }); assert.equal(actor.reactions[0].signal, ''); assert.equal(prior.reactions[0].trigger, 'near');
 actor = edit.removeReaction(actor, id); assert.equal(edit.removeReaction(actor, id), actor); assert.equal(edit.updateReaction(actor, id, {}), actor);
 while (actor.reactions.length < ACTOR_LIMITS.reactions) actor = edit.addReaction(actor, 'near'); assert.equal(edit.addReaction(actor, 'near'), actor);
});

test('limits and cycle-safe reading order', () => {
 let actor = createDefaultActor(); while (actor.conversations.length < ACTOR_LIMITS.conversations) actor = edit.addConversation(actor, 'Hola');
 assert.equal(edit.addConversation(actor, 'Extra'), actor);
 const c = actor.conversations[0], n = c.nodes[0];
 while (actor.conversations[0].nodes[0].choices.length < ACTOR_LIMITS.choices) actor = edit.addChoice(actor, c.id, n.id);
 assert.equal(edit.addChoice(actor, c.id, n.id), actor);
 const id = n.choices[0].id;
 while (actor.conversations[0].nodes.length < ACTOR_LIMITS.nodes) actor = edit.replyWith(actor, c.id, n.id, id);
 assert.equal(edit.replyWith(actor, c.id, n.id, id), actor);
 const nodes = actor.conversations[0].nodes; const target = nodes.at(-1);
 actor = edit.addChoice(actor, c.id, target.id); const back = actor.conversations[0].nodes.at(-1).choices[0];
 actor = edit.updateChoice(actor, c.id, target.id, back.id, { result: { type: 'goto', nodeId: n.id } });
 const tree = edit.nodeTree(actor.conversations[0]); assert.equal(tree.length, ACTOR_LIMITS.nodes); assert.deepEqual(tree.slice(0, 2).map(x => [x.node.id,x.depth,x.parentChoiceId]), [[n.id,0,null],[target.id,1,id]]); assert.ok(tree.slice(2).every(x => x.depth === 0 && x.parentChoiceId === null));
});

test('presets and technician conversation are normalized and preserve actor identity fields', () => {
 const input = createDefaultActor('Ana'); input.appearance = { kind: 'glb', assetId: 'model1' }; const snapshot = structuredClone(input);
 for (const preset of ACTOR_PRESETS) { const actor = preset.apply(input); assert.deepEqual(normalizeActor(actor), actor); assert.equal(actor.name, input.name); assert.deepEqual(actor.appearance, input.appearance); }
 assert.deepEqual(input, snapshot);
 const technician = technicianConversation(input); assert.deepEqual(normalizeActor(technician), technician); assert.deepEqual(technician.routines, input.routines); assert.deepEqual(technician.reactions, input.reactions);
 assert.equal(technician.conversations[0].nodes[0].choices[1].result.routineId, '');
 const withRoutine = structuredClone(input); withRoutine.routines.push({ ...structuredClone(input.routines[0]), id: 'rest' }); assert.equal(technicianConversation(withRoutine).conversations[0].nodes[0].choices[1].result.routineId, 'rest');
 const full = structuredClone(input); full.conversations = Array.from({length: ACTOR_LIMITS.conversations}, (_, i) => ({ ...technician.conversations[0], id: `c${i}` })); assert.equal(technicianConversation(full), full);
});
