import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const { ActorSequenceBar } = await server.ssrLoadModule('/src/client/ui/actors/studio/ActorSequenceBar.ts');
const { normalizeActor } = await server.ssrLoadModule('/server/shared/actorContract.ts');

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; this.attrs = {}; this.handlers = {}; this.className = ''; this.parent = null; this.classList = { add: (...names) => { this.className += ` ${names.join(' ')}`; }, remove: (...names) => { this.className = this.className.split(' ').filter(n => !names.includes(n)).join(' '); } }; }
  append(...children) { for (const child of children) { this.children.push(child); if (typeof child === 'object') child.parent = this; } }
  setAttribute(name, value) { this.attrs[name] = value; if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value; }
  addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
  removeEventListener(type, fn) { this.handlers[type] = (this.handlers[type] ?? []).filter(f => f !== fn); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; }
  replaceChildren() { this.children = []; }
  matches(selector) { return selector.split(', ').some(s => s.startsWith('.') ? this.className.split(' ').includes(s.slice(1)) : s.startsWith('[') ? this.attrs[s.slice(1, -1)] !== undefined : this.tag === s); }
  closest(selector) { for (let node = this; node; node = node.parent) if (node.matches(selector)) return node; return null; }
  querySelectorAll(selector) { const direct = selector === ':scope > :not(style)'; const all = []; const visit = node => { for (const child of node.children) if (typeof child === 'object') { if (direct ? child.tag !== 'style' : child.matches(selector)) all.push(child); if (!direct) visit(child); } }; visit(this); return all; }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  setPointerCapture() {} hasPointerCapture() { return false; } releasePointerCapture() {}
  getBoundingClientRect() { return { left: 0, right: 100, width: 100 }; }
  focus() {}
  fire(type, extra = {}) { const e = { target: this, preventDefault() {}, ...extra }; for (const fn of this.handlers[type] ?? []) fn(e); return e; }
  get textContent() { return this.children.map(c => typeof c === 'string' ? c : c.textContent).join(''); }
}
globalThis.document = { createElement: tag => new Element(tag), getElementById: () => ({}), head: new Element('head') };

function setup() {
  let definition = normalizeActor({ routines: [{ id: 'main', name: 'Principal', points: [
    { id: 'p1', kind: 'world', pos: { x: 0, y: 0, z: 0 }, stop: true, actions: [{ id: 'a1', type: 'say', text: 'Hola', seconds: 4 }, { id: 'a2', type: 'wait', seconds: 2 }] },
    { id: 'p2', kind: 'world', pos: { x: 1, y: 0, z: 0 }, stop: false, actions: [] },
  ] }] });
  const history = [], selections = [], previewState = { status: 'stopped' };
  const ctx = { game: { actorSystem: { previewState, getObject: () => null, previewAt: () => null } }, editor: { applyActorEdit(_object, _label, next) { history.push(definition); definition = next; } }, current: () => ({ object: {}, definition, routineId: 'main', pointId: null, actionId: null }), select: (...args) => selections.push(args), setRoutine() {}, drawRoute() {} };
  const bar = new ActorSequenceBar(ctx);
  return { bar, ctx, history, selections, previewState, get definition() { return definition; } };
}

test('selection, menus and preview lock', () => {
  const s = setup();
  const actions = s.bar.root.querySelectorAll('[data-action]');
  actions[0].fire('click');
  assert.deepEqual(s.selections.at(-1), ['p1', 'a1']);
  const add = s.bar.root.querySelectorAll('button').find(b => b.attrs['aria-label'] === 'Agregar acción en Punto 2');
  add.fire('click');
  const menu = s.bar.root.querySelector('.vsq-menu');
  assert.deepEqual(menu.children.map(c => c.textContent), ['Decir', 'Enviar señal']);
  s.previewState.status = 'playing';
  menu.children[0].fire('click');
  assert.equal(s.history.length, 0);
  s.bar.dispose();
  assert.equal(s.bar.root.children.length, 0);
  assert.equal(s.bar.root.handlers.pointerdown.length, 0);
});

test('moves preserve action data and record one edit; disallowed moves and cancellation do nothing', () => {
  const s = setup();
  s.bar.move('p1', 'a2', 'p2', 0);
  assert.equal(s.history.length, 0);
  s.bar.move('p1', 'a1', 'p2', 0);
  assert.equal(s.history.length, 1);
  assert.deepEqual(s.definition.routines[0].points[1].actions[0], { id: 'a1', type: 'say', text: 'Hola', seconds: 4 });
  assert.deepEqual(s.selections.at(-1), ['p2', 'a1']);
  s.bar.onDown({ target: s.bar.root.querySelector('[data-point-button]'), button: 0, pointerId: 1, clientX: 0, clientY: 0 });
  s.bar.onCancel();
  s.bar.onUp({ pointerId: 1, preventDefault() {} });
  assert.equal(s.history.length, 1);
  s.bar.dispose();
});
test('keyboard reorder and delete each create one history step', () => {
  const s = setup();
  let card = s.bar.root.querySelectorAll('[data-action]')[0];
  s.bar.onKey({ target: card, altKey: true, key: 'ArrowRight', preventDefault() {} });
  assert.deepEqual(s.definition.routines[0].points[0].actions.map(a => a.id), ['a2', 'a1']);
  assert.equal(s.history.length, 1);
  card = s.bar.root.querySelectorAll('[data-action]')[1];
  s.bar.onKey({ target: card, key: 'Delete', preventDefault() {} });
  assert.deepEqual(s.definition.routines[0].points[0].actions.map(a => a.id), ['a2']);
  assert.equal(s.history.length, 2);
  s.bar.dispose();
});
test.after(async () => server.close());
