import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let vite, contract, files, model, ui;
before(async () => {
  vite = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-hostile', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  contract = await vite.ssrLoadModule('/server/shared/vehicleContract.ts');
  files = await vite.ssrLoadModule('/src/client/ui/vehicles/vehicleFiles.ts');
  model = await vite.ssrLoadModule('/src/client/vehicles/VehicleModel.ts');
  ui = await vite.ssrLoadModule('/src/client/ui/actors/actorUi.ts');
});
after(async () => { await vite?.close(); });

test('hostile vehicle fields stay bounded, finite and idempotent', () => {
  const pollution = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}');
  const piece = { ...pollution, type: 'texto', x: Infinity, y: NaN, width: '999', height: -Infinity, text: '<b>Hola</b><img src=x>' };
  const seat = { ...pollution, id: 'passenger', position: [Infinity, '9', NaN], life: { lean: Infinity, bounce: '3' } };
  const motion = { ...pollution, id: 'x', when: 'walk', speed: Infinity, play: { kind: 'clip', clip: '<b>clip</b>' } };
  const raw = { ...pollution, controller: 'creature', hud: { pieces: Array(100000).fill(piece) }, life: { amount: NaN, pace: '999' }, seats: Array(100000).fill(seat), motions: Array(100000).fill(motion) };
  const result = contract.normalizeVehicle(raw);
  assert.ok(result.hud.pieces.length <= 32); assert.ok(result.seats.length <= 4); assert.ok((result.motions?.length ?? 0) <= 12);
  assert.equal(result.hud.pieces[0].text, 'Hola');
  const visit = (v) => { if (typeof v === 'number') assert.ok(Number.isFinite(v) && Math.abs(v) <= 1e6); else if (v && typeof v === 'object') Object.values(v).forEach(visit); };
  visit(result); assert.deepEqual(contract.normalizeVehicle(result), result); assert.equal({}.polluted, undefined);
});

test('damaged, oversized, future and mistyped packages are refused', () => {
  const valid = files.vehiclePayload({ definition: contract.normalizeVehicle({}), logic: {} });
  const changed = (fn) => { const copy = structuredClone(valid); fn(copy); return JSON.stringify(copy); };
  for (const raw of ['{"format":', changed(x => { x.name = 'x'.repeat(101); }), changed(x => { x.schemaVersion = '999.0'; }), changed(x => { x.objects = {}; }), changed(x => { x.objects[0].logicProperties = 'wrong'; })]) {
    assert.throws(() => files.readVehiclePackage(raw), e => e instanceof Error && e.message.length > 10, raw.slice(0, 100));
  }
});

function glb(json, declared) {
  const bytes = new TextEncoder().encode(JSON.stringify(json)), length = (bytes.length + 3) & ~3, out = new ArrayBuffer(20 + length), view = new DataView(out);
  view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, out.byteLength, true); view.setUint32(12, declared ?? length, true); view.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(out, 20).fill(32); new Uint8Array(out, 20, bytes.length).set(bytes); return out;
}
test('malformed GLBs and resource URIs are rejected without fetch', async () => {
  const old = globalThis.fetch; let calls = 0; globalThis.fetch = () => { calls++; throw new Error('unexpected fetch'); };
  try {
    const falseHeader = new Uint8Array(24); falseHeader.set(new TextEncoder().encode('glTF'));
    const tooLong = glb({ asset: { version: '2.0' } }); new DataView(tooLong).setUint32(8, tooLong.byteLength + 8, true);
    const cases = [falseHeader.buffer, tooLong, glb({ asset: { version: '2.0' } }, 0x7fffffff), ...['http://example.invalid/a', 'file:///a'].map(uri => glb({ asset: { version: '2.0' }, buffers: [{ uri, byteLength: 3 }] }))];
    for (const [i, bytes] of cases.entries()) await assert.rejects(model.readVehicleFile(bytes), e => e instanceof Error && /modelo|archivo/i.test(e.message), `case ${i}`);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = old; }
});

test('out of range accessor reports a clear error without fetch', async () => {
  const old = globalThis.fetch; let calls = 0; globalThis.fetch = () => { calls++; throw new Error('unexpected fetch'); };
  try {
    const bytes = glb({ asset: { version: '2.0' }, scenes: [{ nodes: [0] }], scene: 0, nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 9 } }] }], accessors: [] });
    await assert.rejects(model.readVehicleFile(bytes), e => e instanceof Error && /modelo|archivo/i.test(e.message));
  } finally { globalThis.fetch = old; assert.equal(calls, 0); }
});

test('data addresses travel inside the file and stay allowed', () => {
  const bytes = glb({ asset: { version: '2.0' }, buffers: [{ uri: 'data:application/octet-stream;base64,AAAA', byteLength: 3 }] });
  assert.doesNotThrow(() => model.checkVehicleModel(bytes));
});

test('node, clip and material names enter UI as text', () => {
  const old = globalThis.document, created = [];
  class Element { constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; created.push(this); } append(...items) { this.children.push(...items); } setAttribute(k, v) { this[k] = v; } addEventListener() {} set innerHTML(v) { throw new Error(`markup: ${v}`); } }
  globalThis.document = { createElement: tag => new Element(tag), createTextNode: text => ({ text }) };
  try {
    for (const kind of ['node', 'clip', 'material']) { const name = `<img src=x onerror=${kind}>`; const select = ui.select({ label: kind, key: kind, value: name, choices: [{ value: name, label: name }], onPick() {} }); assert.equal(select.children[0].children[0], name); }
  } finally { globalThis.document = old; }
});
