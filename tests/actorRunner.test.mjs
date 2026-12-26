import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { ActorRunner } = await server.ssrLoadModule('/src/client/actors/ActorRunner.ts');
test.after(async () => server.close());
const pos = x => ({ x, y: 0, z: 0 });
const point = (x, actions = [], stop = true) => ({ id: `p${x}`, kind: 'world', pos: pos(x), actions, stop });
const place = (actions = [], stop = true) => ({ id: 'p', kind: 'place', objectId: 'o', placeId: 'Terminal', actions, stop });
const signal = id => ({ id, type: 'signal', signal: id });
const routine = (points, mode = 'once', extra = {}) => ({ id: 'main', name: 'Principal', mode, busy: 'wait', busyWaitSeconds: .5, points, ...extra });
const definition = (r, gait = 'walk') => ({ schemaVersion: 1, name: 'A', appearance: { kind: 'skin', assetId: null }, scale: 1, gait, speed: 2, idleEmoteId: null, routines: [r], conversations: [], reactions: [] });
function world(shared = new Map(), id = 'a') {
  let p = pos(0);
  const w = { events: [], blocked: false, enabled: true, moveCalls: 0, places: { approach: pos(1), use: pos(2), yaw: 1, enabled: true },
    position: () => ({ ...p }), moveTowards(target, speed, dt) { this.moveCalls++; if (this.blocked) return { arrived: false, blocked: true }; const d = Math.abs(target.x - p.x); p = pos(p.x + Math.sign(target.x - p.x) * Math.min(d, speed * dt)); return { arrived: d <= speed * dt, blocked: false }; },
    turnTowards: () => true, faceTarget: () => 0, playEmote(id) { this.events.push(`emote:${id}`); return id === 'missing' ? null : .4; }, stopEmote() { this.events.push('stop'); },
    resolvePlace() { return this.enabled ? this.places : null; }, claimPlace(o, l) { const key = `${o}:${l}`; if (shared.has(key) && shared.get(key) !== id) return 'busy'; shared.set(key, id); return 'ok'; }, releasePlace(o, l) { if (shared.get(`${o}:${l}`) === id) shared.delete(`${o}:${l}`); },
    say(text) { this.events.push(text); }, openTalk(id) { this.events.push(`talk:${id}`); }, emitSignal(s) { this.events.push(s); }, status(s) { this.events.push(s); } };
  return w;
}
const tick = (r, seconds) => { for (let i = 0; i < Math.ceil(seconds * 10); i++) r.update(.1); };
const until = (r, predicate, max = 1000) => { for (let i = 0; i < max && !predicate(); i++) r.update(.1); assert.ok(predicate(), JSON.stringify(r.state)); };

test('1: passing points fire once and stopped actions stay ordered', () => { const w = world(), r = new ActorRunner(definition(routine([point(1, [signal('pass')], false), point(2, [signal('a'), signal('b')])])), w); until(r, () => r.state.phase === 'finished'); assert.deepEqual(w.events.filter(x => ['pass','a','b'].includes(x)), ['pass','a','b']); });
test('2: places reserve, return and handle busy or missing', () => { const shared = new Map([['o:Terminal','other']]), w = world(shared), r = new ActorRunner(definition(routine([place()])), w); tick(r, 3); assert.equal(r.state.phase, 'finished'); assert.equal(shared.get('o:Terminal'), 'other'); assert.ok(w.events.some(x => x.includes('No se pudo'))); const w2 = world(); w2.enabled = false; const r2 = new ActorRunner(definition(routine([place()])), w2); tick(r2, 1); assert.equal(r2.state.phase, 'finished'); });
test('3: blockage retries and resumes without teleporting', () => { const w = world(); w.blocked = true; const r = new ActorRunner(definition(routine([point(2)])), w); until(r, () => r.state.phase === 'blocked'); assert.equal(w.position().x, 0); w.blocked = false; until(r, () => r.state.phase === 'finished'); assert.equal(w.position().x, 2); });
test('4: emote and talk finish, unsupported emote skips', () => { const w = world(), r = new ActorRunner(definition(routine([point(0, [{ id:'e',type:'emote',emoteId:'missing',seconds:null }, { id:'t',type:'talk',conversationId:'c',waitSeconds:.3 }, signal('done')])])), w); until(r, () => r.state.phase === 'finished'); assert.ok(w.events.includes('done')); assert.ok(w.events.includes('talk:c')); });
test('5: interruption preserves wait and does not repeat signals', () => { const w = world(), r = new ActorRunner(definition(routine([point(0, [signal('a'), { id:'w',type:'wait',seconds:1 }, signal('b')])])), w); until(r, () => r.state.actionId === 'w'); tick(r, .3); r.interrupt('test'); tick(r, 3); assert.equal(w.events.filter(x => x === 'a').length, 1); r.resume(); until(r, () => r.state.phase === 'finished'); assert.equal(w.events.filter(x => x === 'b').length, 1); });
test('6: still performs actions without moving', () => { const w = world(), r = new ActorRunner(definition(routine([point(5, [signal('a')])]), 'still'), w); until(r, () => r.state.phase === 'finished'); assert.equal(w.moveCalls, 0); assert.ok(w.events.includes('a')); });
test('7: stop and dispose release a reservation', () => { for (const method of ['stop','dispose']) { const shared = new Map(), w = world(shared), r = new ActorRunner(definition(routine([place([{ id:'w',type:'wait',seconds:10 }])])), w); until(r, () => shared.size === 1); r[method](); assert.equal(shared.size, 0); } });
test('8: once notifies once and pingpong does not repeat endpoints', () => { const w = world(), r = new ActorRunner(definition(routine([point(0), point(1)])), w); let calls = 0; r.onRoutineEnd = id => { assert.equal(id, 'main'); calls++; }; tick(r, 5); assert.equal(calls, 1); const w2 = world(), r2 = new ActorRunner(definition(routine([point(0,[signal('a')]),point(1,[signal('b')]),point(2,[signal('c')])], 'pingpong')), w2); until(r2, () => w2.events.filter(x => ['a','b','c'].includes(x)).length >= 5); assert.deepEqual(w2.events.filter(x => ['a','b','c'].includes(x)).slice(0,5), ['a','b','c','b','a']); });
test('9: large dt advances at most five tenths', () => { const w = world(), r = new ActorRunner(definition(routine([point(10)])), w); r.update(100); assert.ok(w.position().x <= 1 + 1e-9); assert.ok(w.moveCalls <= 5); });
test('two actors never share a place and passing places do not reserve', () => { const shared = new Map(), w1 = world(shared, 'a'), w2 = world(shared, 'b'), r1 = new ActorRunner(definition(routine([place([{id:'w',type:'wait',seconds:2}])])), w1), r2 = new ActorRunner(definition(routine([place()])), w2); for (let i=0;i<100;i++) { r1.update(.1); r2.update(.1); assert.ok(shared.size <= 1); } const w3=world(shared,'c'), r3=new ActorRunner(definition(routine([place([signal('pass')],false)])),w3); until(r3,()=>r3.state.phase==='finished'); assert.ok(w3.events.includes('pass')); assert.equal(shared.size,0); });
test('500 loops keep state bounded', () => { const w = world(), r = new ActorRunner(definition(routine([point(0,[signal('x')])], 'loop')), w); until(r, () => w.events.filter(x => x === 'x').length >= 500, 10000); assert.ok(JSON.stringify(r.state).length < 200); });
test('temporary once routine returns to the main action', () => { const w=world(), main=routine([point(0,[signal('a'),{id:'w',type:'wait',seconds:1},signal('b')])]), d=definition(main); d.routines.push(routine([point(0,[signal('temp')])],'once',{id:'other'})); const r=new ActorRunner(d,w); until(r,()=>r.state.actionId==='w'); tick(r,.3); r.startRoutine('other'); until(r,()=>w.events.includes('b')); assert.equal(w.events.filter(x=>x==='a').length,1); assert.ok(w.events.includes('temp')); });

test('all places taken: the loop waits and recovers when one is free', () => { const shared=new Map([['o:Terminal','other']]), w=world(shared), r=new ActorRunner(definition(routine([place([signal('used')])],'loop',{busy:'skip'})),w); tick(r,12); assert.notEqual(r.state.phase,'idle'); assert.ok(w.events.filter(x=>x.includes('No se pudo completar')).length<=4); shared.clear(); until(r,()=>w.events.includes('used'),500); });
test('a routine chosen in a talk walks back and finishes the pending wait once', () => { const w=world(), main=routine([point(3,[{id:'t',type:'talk',conversationId:'c',waitSeconds:5},{id:'w',type:'wait',seconds:1},signal('after')])]), d=definition(main); d.routines.push(routine([point(6,[signal('guided')])],'once',{id:'other'})); const r=new ActorRunner(d,w); until(r,()=>r.state.actionId==='t'); r.interrupt('talk'); r.startRoutine('other'); until(r,()=>w.events.includes('guided')); until(r,()=>w.events.includes('after')); assert.ok(Math.abs(w.position().x-3)<.7); assert.equal(w.events.filter(x=>x==='talk:c').length,1); });
test('small bumps with progress do not end in a blocked route', () => { const w=world(), r=new ActorRunner(definition(routine([point(30)])),w); let n=0; until(r,()=>{ w.blocked=(++n%20)===0; return r.state.phase==='finished'; },4000); assert.ok(!w.events.some(x=>x.includes('bloqueado'))); });

test('passing a corner waits until it is close enough to turn', () => {
 const w = world(), r = new ActorRunner(definition(routine([point(1, [signal('corner')], false), point(2)])), w);
 r.update(.3); assert.equal(w.events.includes('corner'), false);
 until(r, () => w.events.includes('corner')); assert.ok(w.position().x >= .8 - 1e-8);
});

test('repeating a single destination stays there instead of going back to the turns that led to it', () => {
 const w = world(), turn = { ...point(1, [], false), auto: true }, r = new ActorRunner(definition(routine([turn, point(3, [signal('used'), { id: 'w', type: 'wait', seconds: 1 }])], 'loop')), w);
 until(r, () => w.events.filter(x => x === 'used').length >= 3);
 assert.ok(Math.abs(w.position().x - 3) < .3, `${w.position().x}`);
});

test('a seat: goes down after turning, does its cards seated, gets up before leaving, and stays put when there is nowhere else to go', () => {
 const seat = () => { const w = world(); w.places = { ...w.places, seat: { x: 2, y: .5, z: 1 } }; let part = 0; w.sit = (at, dt) => { assert.equal(at.z, 1); if (!part) w.events.push('down'); part = Math.min(1, part + dt * 2); return part >= 1; };
  w.stand = (dt, now) => { if (!part) return true; part = now ? 0 : Math.max(0, part - dt * 2); if (!part) w.events.push('up'); return !part; }; return w; };
 const w = seat(), r = new ActorRunner(definition(routine([place([signal('hello')]), point(5, [signal('away')])])), w);
 until(r, () => r.state.phase === 'finished'); assert.deepEqual(w.events.filter((e) => e !== 'stop'), ['down', 'hello', 'up', 'away']);
 const w2 = seat(), r2 = new ActorRunner(definition(routine([place([signal('hello')])], 'loop')), w2);
 until(r2, () => w2.events.filter((e) => e === 'hello').length >= 4); assert.equal(w2.events.filter((e) => e === 'down').length, 1); assert.ok(!w2.events.includes('up'));
 r2.stop(); assert.ok(w2.events.includes('up'), 'cut short, it is left standing');
 // Without a seat nothing changes.
 const w3 = seat(); delete w3.places.seat; const r3 = new ActorRunner(definition(routine([place([signal('hello')])])), w3); until(r3, () => r3.state.phase === 'finished'); assert.ok(!w3.events.includes('down'));
});

test('standing right under a place on the floor above is not being there', () => {
  const shared = new Map(), w = world(shared); w.places = { approach: { x: 1, y: 3, z: 0 }, use: { x: 2, y: 3, z: 0 }, yaw: 1, enabled: true };
  const r = new ActorRunner(definition(routine([place([signal('used')])])), w);
  until(r, () => r.state.phase === 'blocked'); assert.equal(shared.size, 0); assert.ok(!w.events.includes('used'));
});
