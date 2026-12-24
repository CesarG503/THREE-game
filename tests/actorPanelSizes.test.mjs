import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { ActorPanel } = await server.ssrLoadModule('/src/client/ui/actors/ActorPanel.ts');
test.after(() => server.close());

test('size changes preserve nodes and drafts, remember the last size and reserve actual space', () => {
  const styles = new Map();
  const draft = { value: 'texto sin terminar', selectionStart: 4 };
  const root = { dataset: {}, contains: (node) => node === draft, getBoundingClientRect: () => ({ width: root.dataset.size === 'expanded' ? 600 : root.dataset.size === 'collapsed' ? 164 : 372 }) };
  const button = () => ({ setAttribute(key, value) { this[key] = value; }, focus() { document.activeElement = this; } });
  globalThis.document = { activeElement: draft, body: { style: { setProperty: (k, v) => styles.set(k, v), removeProperty: (k) => styles.delete(k) } } };
  globalThis.window = { innerWidth: 1280 };
  const panel = Object.create(ActorPanel.prototype);
  Object.assign(panel, { root, currentSize: 'compact', previousSize: 'compact', expandButton: button(), collapseButton: button(), object: { userData: { mapObjectType: 'viper_actor' } }, body: { scrollTop: 42, draft } });
  panel.setSize('expanded'); assert.equal(panel.size, 'expanded'); assert.equal(styles.get('--va-panel'), '612px');
  panel.setSize('collapsed'); assert.equal(document.activeElement, panel.collapseButton); assert.equal(styles.get('--va-panel'), '176px');
  assert.equal(panel.body.draft, draft); assert.equal(draft.value, 'texto sin terminar'); assert.equal(draft.selectionStart, 4); assert.equal(panel.body.scrollTop, 42);
  panel.setSize(panel.previousSize); assert.equal(panel.size, 'expanded');
  panel.object = { userData: { mapObjectType: 'wall' } }; panel.applySize(); assert.equal(panel.size, 'compact'); assert.equal(styles.get('--va-panel'), '384px');
  panel.setSize('collapsed'); panel.object = { userData: { mapObjectType: 'viper_actor' } }; panel.applySize(); assert.equal(panel.size, 'expanded');
  window.innerWidth = 700; panel.updatePanelSpace(); assert.equal(styles.get('--va-panel'), '0px');
  panel.object = null; panel.updatePanelSpace(); assert.equal(styles.get('--va-panel'), '0px');
});
