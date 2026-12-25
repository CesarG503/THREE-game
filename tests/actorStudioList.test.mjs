import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
const THREE = await server.ssrLoadModule('three');
const { ActorStudioList } = await server.ssrLoadModule('/src/client/ui/actors/studio/ActorStudioList.ts');
const { createDefaultActor } = await server.ssrLoadModule('/server/shared/actorContract.ts');
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; this.attrs = {}; this.handlers = {}; this.className = ''; this.parent = null; this.classList = { contains: name => this.className.split(' ').includes(name) }; }
  append(...children) { for (const child of children) { this.children.push(child); if (typeof child === 'object') child.parent = this; } }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  setAttribute(name, value) { this.attrs[name] = value; }
  addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); this.parent = null; }
  contains(node) { return node === this || this.children.some(c => typeof c === 'object' && c.contains(node)); }
  querySelectorAll(selector) { const out = []; const visit = node => { for (const child of node.children) if (typeof child === 'object') { if (selector.startsWith('.') ? child.classList.contains(selector.slice(1)) : child.tag === selector) out.push(child); visit(child); } }; visit(this); return out; }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  focus() { document.activeElement = this; }
  select() {}
  fire(type, extra = {}) { const event = { target: this, stopPropagation() { this.stopped = true; }, ...extra }; for (const fn of this.handlers[type] ?? []) fn(event); return event; }
  get textContent() { return this.children.map(c => typeof c === 'string' ? c : c.textContent).join(''); }
}
globalThis.document = { activeElement: null, createElement: tag => new Element(tag) };
globalThis.CSS = { escape: value => value };
function setup() {
  document.activeElement = null;
  const scene = new THREE.Scene(), stack = [];
  let selected = null, notice, focused, duplicated = 0;
  const history = { get head() { return stack.at(-1) ?? null; }, execute(command) { command.execute(); stack.push(command); }, undo() { stack.pop()?.undo(); } };
  const game = { sceneManager: { scene }, editorHistory: history, actorSystem: { previewState: { uuid: null, status: 'stopped' }, notifyEdited() {}, stopPreview() { this.previewState.uuid = null; this.previewState.status = 'stopped'; } }, editorExplorer: { handleDuplicate() { duplicated++; } }, deleteObjectByUuid(uuid) { scene.remove(scene.children.find(o => o.userData.uuid === uuid)); }, broadcastObjectUpdate() {}, _loadSingleMapObject(snapshot) { add(snapshot.uuid, snapshot.logicProperties.actor.name); } };
  function add(uuid, name) { const object = new THREE.Object3D(); object.userData = { uuid, mapObjectType: 'viper_actor', logicProperties: { actor: { ...createDefaultActor(), name } } }; scene.add(object); return object; }
  const hooks = { selected: () => selected, select: uuid => { selected = uuid; }, focus: uuid => { focused = uuid; }, notify: (text, action) => { notice = { text, action }; } };
  return { game, scene, add, hooks, history, get notice() { return notice; }, get focused() { return focused; }, get duplicated() { return duplicated; } };
}
function search(list, value) { const input = list.root.querySelector('input'); input.value = value; input.fire('input'); }
test('sorts, filters accents, selects, focuses and shows preview', () => {
  const s = setup(); s.add('a', 'Álvaro'); s.add('b', 'Zoe');
  const list = new ActorStudioList(s.game, s.hooks);
  assert.match(list.root.textContent, /2 personajes/);
  search(list, 'alvaro'); assert.equal(list.root.querySelectorAll('.vas-row').length, 1);
  const main = list.root.querySelector('.vas-row').querySelector('button'); main.fire('click'); main.fire('dblclick');
  assert.equal(s.hooks.selected(), 'a'); assert.equal(s.focused, 'a');
  s.game.actorSystem.previewState = { uuid: 'a', status: 'paused' }; list.update(0.25);
  assert.match(list.root.textContent, /En pausa/);
  search(list, 'imposible'); assert.match(list.root.textContent, /Ningún personaje con ese nombre/);
  list.dispose(); assert.equal(list.root.children.length, 0);
});
test('renaming commits once, escape cancels, and refresh preserves the input', () => {
  const s = setup(); const object = s.add('a', 'Ana'); s.hooks.select('a'); const list = new ActorStudioList(s.game, s.hooks);
  list.rename('a'); let input = list.root.querySelectorAll('input').at(-1); input.value = 'María'; list.refresh(true); assert.equal(list.root.querySelectorAll('input').at(-1), input);
  input.fire('keydown', { key: 'Enter' }); assert.equal(object.userData.logicProperties.actor.name, 'María'); assert.equal(s.history.head.name, 'Cambiar nombre');
  list.rename('a'); input = list.root.querySelectorAll('input').at(-1); input.value = 'Otra'; assert.ok(input.fire('keydown', { key: 'Escape' }).stopped); assert.equal(object.userData.logicProperties.actor.name, 'María'); list.dispose();
});
test('duplicate selects the target; delete stops preview and undo cannot undo a later edit', () => {
  const s = setup(); s.add('a', 'Ana'); const list = new ActorStudioList(s.game, s.hooks);
  list.duplicate('a'); assert.equal(s.hooks.selected(), 'a'); assert.equal(s.duplicated, 1);
  s.game.actorSystem.previewState = { uuid: 'a', status: 'playing' }; list.remove('a'); assert.equal(s.scene.children.length, 0); assert.equal(s.game.actorSystem.previewState.status, 'stopped'); assert.equal(s.notice.text, 'Se eliminó «Ana»');
  const undo = s.notice.action.run; let undone = false; s.history.execute({ name: 'otro', execute() {}, undo() { undone = true; } }); undo(); assert.equal(undone, false); s.history.undo(); undo(); assert.equal(s.scene.children.length, 1); list.dispose();
});
test('starts and cancels floor picking when disposed', () => {
  const s = setup(); let mode, ended = 0;
  s.game.actorPanel = { overlay: { pick(next) { mode = next; return true; }, endPick() { ended++; mode.onEnd(); } } };
  const list = new ActorStudioList(s.game, s.hooks); list.create();
  assert.equal(mode.standing, 1); assert.match(mode.hint, /Hacé clic en el suelo/);
  list.dispose(); assert.equal(ended, 1);
});
test.after(async () => server.close());

