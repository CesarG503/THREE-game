import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

class Element {
  constructor(tag) { this.tagName = tag; this.children = []; this.parentNode = null; this.style = {}; this.attributes = {}; this.textContent = ''; }
  appendChild(node) { node.remove(); node.parentNode = this; this.children.push(node); return node; }
  append(...nodes) { nodes.forEach((node) => this.appendChild(node)); }
  replaceChildren(...nodes) { this.children.forEach((node) => { node.parentNode = null; }); this.children = []; this.append(...nodes); }
  remove() { if (this.parentNode) { const siblings = this.parentNode.children; siblings.splice(siblings.indexOf(this), 1); this.parentNode = null; } }
  setAttribute(name, value) { this.attributes[name] = value; }
  focus() { document.activeElement = this; }
  getBoundingClientRect() { return { width: 100, height: 40 }; }
  click() { this.onclick?.(); }
}
const head = new Element('head');
const body = new Element('body');
globalThis.document = { head, body, activeElement: null, createElement: (tag) => new Element(tag), getElementById(id) { return head.children.find((node) => node.id === id) ?? null; } };
const listeners = new Set();
globalThis.window = { innerWidth: 800, innerHeight: 600, addEventListener(type, fn, capture) { assert.equal(type, 'keydown'); assert.equal(capture, true); listeners.add(fn); }, removeEventListener(type, fn, capture) { assert.equal(type, 'keydown'); assert.equal(capture, true); listeners.delete(fn); } };
function key(key, shiftKey = false) { const e = { key, shiftKey, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } }; for (const fn of listeners) fn(e); return e; }
function find(node, predicate) { if (predicate(node)) return node; for (const child of node.children) { const result = find(child, predicate); if (result) return result; } return null; }
const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { ActorTalkView } = await server.ssrLoadModule('/src/client/ui/actors/ActorTalkView.ts');
test.after(async () => { await server.close(); });
const view = { actorName: 'Lucía', style: 'dialogue', text: 'Hola', choices: [{ id: 'a', label: 'Sí' }, { id: 'b', label: 'No' }] };

test('opens, updates, routes keyboard and confines focus, then cleans up', () => {
  const ui = new ActorTalkView(); const calls = [];
  const on = { choose: (...args) => calls.push(args), exit: () => calls.push('exit') };
  ui.openTalk(view, 1, on);
  assert.equal(ui.isOpen, true); assert.equal(listeners.size, 1);
  const dialog = body.children[0]; assert.equal(dialog.attributes.role, 'dialog'); assert.equal(dialog.attributes['aria-label'], 'Lucía');
  assert.equal(document.activeElement.textContent, '1 · Sí');
  ui.openTalk({ ...view, text: 'Otro mensaje' }, 7, on);
  assert.equal(listeners.size, 1); assert.equal(find(dialog, (n) => n.attributes['aria-live'] === 'polite').textContent, 'Otro mensaje');
  assert.equal(document.activeElement.textContent, '1 · Sí');
  const handled = key('2'); assert.deepEqual(calls, [['b', 7]]); assert.ok(handled.prevented && handled.stopped);
  key('ArrowUp'); assert.equal(document.activeElement.textContent, '2 · No');
  key('Tab'); assert.equal(document.activeElement.textContent, 'Salir');
  key('Tab'); assert.equal(document.activeElement.textContent, '1 · Sí');
  assert.equal(key('Escape').prevented, false);
  ui.closeTalk(); assert.equal(ui.isOpen, false); assert.equal(listeners.size, 0); assert.equal(body.children.length, 0);
  ui.dispose();
});

test('repeated cycles, bubbles, prompt and literal text leave no owned nodes or listeners', () => {
  const ui = new ActorTalkView(); const on = { choose() {}, exit() {} };
  for (let i = 0; i < 50; i++) { ui.openTalk({ ...view, text: '<img onerror=alert(1)>' }, i, on); assert.equal(find(body, (n) => n.attributes['aria-live'] === 'polite').textContent, '<img onerror=alert(1)>'); assert.equal(find(body, (n) => n.tagName === 'img'), null); ui.closeTalk(); }
  assert.equal(listeners.size, 0); assert.equal(body.children.length, 0);
  ui.setBubble('x', 'Lucía', '<img onerror=alert(1)>');
  const bubble = body.children[0]; assert.equal(bubble.children[1].textContent, '<img onerror=alert(1)>');
  ui.moveBubble('x', { x: 900, y: 900, visible: true }); assert.equal(bubble.style.transform, 'translate(688px, 548px)');
  ui.moveBubble('x', { x: 0, y: 0, visible: false }); assert.equal(bubble.style.visibility, 'hidden');
  ui.removeBubble('x'); ui.setBubble('x', 'Lucía', 'Nueva'); assert.equal(bubble.style.opacity, '1');
  let pressed = 0; ui.setPrompt('F · Hablar con Lucía', () => pressed++); body.children[1].click(); assert.equal(pressed, 1);
  ui.removeBubble('x'); ui.openTalk(view, 1, on); ui.dispose();
  assert.equal(body.children.length, 0); assert.equal(listeners.size, 0);
});
