import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, contract, files, VehicleDraft, templates, VehicleHudView, HUD_PRESET_PIECES, VehicleDash, vehicleHudSelection, placePiece, dropPiece;
before(async () => {
  globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-hud', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  contract = await server.ssrLoadModule('/server/shared/vehicleContract.ts');
  files = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleFiles.ts');
  ({ VehicleDraft } = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleDraft.ts'));
  templates = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts');
  ({ VehicleHudView, HUD_PRESET_PIECES, placePiece, dropPiece } = await server.ssrLoadModule('/src/client/ui/modules/VehicleHudView.ts'));
  ({ VehicleDash } = await server.ssrLoadModule('/src/client/vehicles/VehicleDash.ts'));
  ({ vehicleHudSelection } = await server.ssrLoadModule('/src/client/vehicles/vehicleHudSelection.ts'));
});

test('presets render once, missing data stays hidden and creatures say energy', () => {
  let writes = 0;
  class Element {
    constructor() { this.children = []; this.dataset = {}; this.style = new Proxy({ setProperty() { writes++; } }, { set(o, k, v) { writes++; o[k] = v; return true; } }); this.classList = { toggle() {} }; }
    set textContent(v) { writes++; this.text = v; } get textContent() { return this.text ?? ''; }
    set hidden(v) { writes++; this.isHidden = v; } get hidden() { return this.isHidden; }
    append(...items) { this.children.push(...items); } get firstElementChild() { return this.children[0]; }
    setAttribute() { writes++; } remove() {} getBoundingClientRect() { return { width: 1000, height: 700 }; }
  }
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = { createElement: () => new Element(), createElementNS: () => new Element(), getElementById: () => null, head: new Element() };
  globalThis.window = { innerWidth: 1000, innerHeight: 700 };
  try {
    for (const [name, pieces] of Object.entries(HUD_PRESET_PIECES)) assert.equal(pieces.length > 0, !['ninguno', 'clasico'].includes(name));
    const data = { speed: 42, fuel: 0, maxFuel: 100, family: 'creature' };
    const view = new VehicleHudView({ preset: 'criatura', pieces: [] }); view.update(data);
    assert.equal(view.element.children[0].children[0].children[0].textContent, 'Energía');
    writes = 0; view.update(data); assert.equal(writes, 0);
    const missing = new VehicleHudView({ preset: 'deportivo', pieces: [] }); missing.update(data); assert.equal(missing.element.children[1].hidden, true);
    const dash = new VehicleDash(); dash.update(data);
    assert.equal(dash.element.children[2].children[3].children[0].textContent, 'Energía');
    assert.equal(dash.element.children[3].textContent, 'SIN ENERGÍA');
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});
after(async () => { await server?.close(); });

test('absent HUD leaves existing definitions unchanged', () => {
  for (const id of ['buggy', 'historica']) {
    const template = templates.VEHICLE_TEMPLATES.find(t => t.id === id);
    assert.ok(template, `Missing template: ${id}`);
    const normalized = contract.normalizeVehicle(template.definition);
    assert.equal('hud' in normalized, false);
    assert.deepEqual(contract.normalizeVehicle(normalized), normalized);
  }
});
test('driver and passenger choose their own layouts with cabin fallback', () => {
  const outside = { preset: 'compacto', pieces: [] }, interior = { preset: 'minimo', pieces: [] }, passenger = { preset: 'ninguno', pieces: [] };
  const hud = { ...outside, interior, passenger };
  assert.equal(vehicleHudSelection(undefined, false, false), undefined);
  assert.equal(vehicleHudSelection(hud, false, false), hud);
  assert.equal(vehicleHudSelection(hud, false, true), interior);
  assert.equal(vehicleHudSelection(outside, false, true), outside);
  assert.equal(vehicleHudSelection(hud, true, true), passenger);
  assert.equal(vehicleHudSelection(outside, true, false), undefined);
});
test('HUD is bounded, finite and contains plain text and resource identifiers', () => {
  const hostile = { preset: 'inventado', pieces: Array(80).fill({ type: 'imagen', data: 'combustible', x: Infinity, y: -2, width: 1e9, height: NaN, opacity: 2, color: 'red', text: '<b>Hola</b><img src=x>', assetId: 'https://evil.test/a' }), interior: { preset: 'minimo', pieces: [] } };
  const hud = contract.normalizeVehicle({ hud: hostile }).hud;
  assert.equal(hud.preset, 'clasico'); assert.equal(hud.pieces.length, 32);
  assert.deepEqual([hud.pieces[0].x, hud.pieces[0].y, hud.pieces[0].width, hud.pieces[0].height, hud.pieces[0].opacity], [0, 0, 1000, 60, 1]);
  assert.equal(hud.pieces[0].text, 'Hola'); assert.equal(hud.pieces[0].assetId, undefined);
  assert.equal(hud.interior.preset, 'minimo');
  assert.deepEqual(contract.normalizeVehicle({ hud }).hud, hud);
});
test('draft undo and package round trip retain the HUD', () => {
  const base = templates.freshVehicle('buggy');
  const draft = new VehicleDraft({ definition: base.definition, logic: base.logic }, () => {});
  draft.edit(d => { d.definition.hud = { preset: 'criatura', pieces: [{ type: 'barra', data: 'combustible', x: 12, y: 23, width: 100, height: 30, anchor: 'bottom-left', color: '#00ff00', opacity: 0.8, font: 'sans', order: 0 }], passenger: { preset: 'ninguno', pieces: [] } }; });
  const designed = structuredClone(draft.definition.hud);
  assert.deepEqual(files.readVehiclePackage(files.vehiclePayload(draft.document)).definition.hud, designed);
  draft.undo(); assert.equal(draft.definition.hud, undefined);
  draft.redo(); assert.deepEqual(draft.definition.hud, designed);
});
test('a piece stays where it is dropped, and by the same corner on another screen', () => {
  const screen = (width, height, scale = 1) => ({ width, height, edge: 20, scale }), wide = screen(1280, 720), small = screen(800, 450, 0.72), phone = screen(812, 375, 0.6);
  for (const at of [{ left: 30, top: 90 }, { left: 1050, top: 90 }, { left: 30, top: 480 }, { left: 1000, top: 500 }, { left: 560, top: 300 }]) { const p = { type: 'numero', data: 'velocidad', x: 0, y: 0, width: 150, height: 76, anchor: 'top-left' }; dropPiece(p, at, wide); const now = placePiece(p, wide); assert.ok(Math.abs(now.left - at.left) < 0.2 && Math.abs(now.top - at.top) < 0.2, JSON.stringify({ at, now, p })); }
  for (const [name, pieces] of Object.entries(HUD_PRESET_PIECES)) for (const m of [wide, small, phone]) {
    const boxes = pieces.map(p => placePiece(p, m));
    for (const b of boxes) assert.ok(b.left >= 0 && b.top >= 55 && b.left + b.width <= m.width && b.top + b.height <= m.height - 99, `${name} ${m.width}`);
    // The gear is read inside the dial of the revs, on purpose.
    const inside = (a, b) => a.left <= b.left && a.top <= b.top && a.left + a.width >= b.left + b.width && a.top + a.height >= b.top + b.height;
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b, k) => assert.ok(pieces[i].data === 'revoluciones' && pieces[i + 1 + k].data === 'marcha' && inside(a, b) || a.left + a.width <= b.left + 1 || b.left + b.width <= a.left + 1 || a.top + a.height <= b.top + 1 || b.top + b.height <= a.top + 1, `${name} ${m.width}: overlap ${JSON.stringify([a, b])}`)));
  }
});

test('the designer reads the vehicle: its own top speed, and a reason for what it does not have', async () => {
  const { hudLacks, hudSample, hudFits } = await server.ssrLoadModule('/src/client/vehicles/vehicleHudSelection.ts');
  const make = (id) => templates.freshVehicle(id), horse = make('caballo'), car = make('auto'), heli = make('helicoptero');
  const seen = hudSample(horse.definition, horse.logic); assert.equal(seen.maxSpeed, Math.round(horse.logic.maxSpeed * 3.6)); assert.ok(seen.speed <= seen.maxSpeed); assert.equal(seen.family, 'creature');
  for (const data of ['turbo', 'altitud', 'durabilidad']) assert.ok(hudLacks(horse.definition, horse.logic, data), data);
  for (const data of ['velocidad', 'combustible', 'rumbo', 'motor']) assert.equal(hudLacks(horse.definition, horse.logic, data), null, data);
  assert.equal(hudLacks(car.definition, car.logic, 'rumbo'), null); assert.ok(hudLacks(car.definition, car.logic, 'motor')); assert.equal(hudLacks(heli.definition, heli.logic, 'altitud'), null);
  assert.equal(hudLacks(car.definition, { ...car.logic, durabilityEnabled: true }, 'durabilidad'), null);
  assert.equal(hudLacks(car.definition, { ...car.logic, turbo: { mode: 'recharge' } }, 'turbo'), null); assert.ok(hudLacks(car.definition, { ...car.logic, turbo: { mode: 'fuel' } }, 'turbo'));
  for (const t of templates.VEHICLE_TEMPLATES) { const fits = hudFits(contract.normalizeVehicle(t.definition)); assert.equal(new Set(fits).size, fits.length); }
  assert.ok(hudFits(horse.definition).includes('criatura') && !hudFits(horse.definition).includes('barco'));
});
