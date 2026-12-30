import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

function load(path, globals, deps) {
  const source = readFileSync(new URL('../src/client/' + path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: () => deps, ...globals });
  return exports;
}

test('HUD survives fresh sessions and map loading, scoped by account, room and role', () => {
  const storage = new Map();
  const localStorage = {
    getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key)
  };
  const noop = () => {};
  function open(roomId = 'map', id = 'user') {
    const { PlayerConfigManager } = load('managers/PlayerConfigManager.ts', { localStorage }, {
      getStoredAuth: () => ({ user: { id } }), ensureVehicleHUDDefaults: noop,
      ensureRaceHUDDefaults: noop, paintDefaults: noop, refreshSpawnColors: noop
    });
    return new PlayerConfigManager({ roomId });
  }
  const role = 'admin_tester';
  open().updateProfile(role, { hudSettings: { themeId: 'custom', healthWidth: 283 } });
  const reopened = open();
  assert.equal(reopened.getProfile(role).hudSettings.themeId, 'custom');
  const map = { profiles: [{ id: role, hudSettings: { healthWidth: 123 } }] };
  reopened.loadData(map);
  assert.equal(reopened.getProfile(role).hudSettings.healthWidth, 283);
  reopened.loadData(map, { restoreLocalHud: false });
  assert.equal(reopened.getProfile(role).hudSettings.healthWidth, 123);
  assert.notEqual(open('other').getProfile(role).hudSettings.themeId, 'custom');
  assert.notEqual(open('map', 'other').getProfile(role).hudSettings.themeId, 'custom');
  assert.notEqual(open().getProfile('default').hudSettings.themeId, 'custom');
});

test('inventory wheel only works on the active game canvas', () => {
  const events = {};
  const document = { addEventListener: (type, fn) => events[type] = fn };
  const { InventoryManager } = load('items/InventoryManager.ts', { document }, { isTextInput: () => false });
  const canvas = {};
  const interaction = { blocksGameplayActions: false, isHandled: () => false };
  const selected = [];
  InventoryManager.prototype.setupEventListeners.call({
    game: { sceneManager: { renderer: { domElement: canvas } }, interaction },
    isHotbarBlocked: () => false, currentSlotIndex: 0, capacity: 5, selectSlot: index => selected.push(index)
  });
  const scroll = { target: canvas, deltaY: 1 };
  events.wheel({ ...scroll, target: {} });
  events.wheel({ ...scroll, defaultPrevented: true });
  events.wheel({ ...scroll, shiftKey: true });
  interaction.blocksGameplayActions = true;
  events.wheel(scroll);
  interaction.blocksGameplayActions = false;
  events.wheel(scroll);
  events.wheel({ ...scroll, deltaY: -1 });
  assert.deepEqual(selected, [1, 4]);
});
