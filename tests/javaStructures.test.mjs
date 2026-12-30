import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { deflateSync, gunzipSync } from 'node:zlib';
import { parseStructure, decode } from '../src/client/blocks/StructureData.ts';

const sample = (file) => readFile(new URL('../public/assets/schem/' + file, import.meta.url));
const parse = (bytes) => parseStructure(new Blob([bytes]));

test('The bundled Sponge v2 building survives a map JSON round trip', async () => {
  const structure = await parse(await sample('burro.schem'));
  assert.deepEqual(structure.size, [42, 95, 105]);
  assert.equal(structure.count, 67996);
  assert.equal(structure.palette.length, 17);
  const map = JSON.parse(JSON.stringify(structure));
  const cells = decode(map);
  assert.equal(cells.filter(Boolean).length, 67996);
  assert.ok(map.runs.length < 50_000);
  assert.throws(() => decode({ ...map, count: 3 }));
  assert.throws(() => decode({ ...map, runs: map.runs.slice(0, -4) }));
  map.palette[0].state = { constructor: 'bad' };
  assert.throws(() => decode(map));
});

test('Sponge v3 reads X, Z, Y, preserves block states and leaves room under the bridge', async () => {
  const result = await parse(await sample('puente.schem'));
  const cells = decode(result);
  const block = (x, y, z) => result.palette[cells[x + 13 * (z + y * 5)] - 1];
  assert.deepEqual(result.size, [13, 7, 5]);
  assert.equal(result.count, 119);
  assert.equal(block(6, 0, 2), undefined);
  assert.equal(block(6, 3, 2).id, 'minecraft:oak_planks');
  assert.equal(block(6, 4, 0).state.east, 'true');
  assert.equal(block(3, 6, 4).id, 'minecraft:lantern');
});

test('Java structure coordinates, uncompressed and zlib input', async () => {
  const original = await sample('fuente.nbt');
  const raw = gunzipSync(original);
  const result = await parse(original);
  assert.deepEqual(await parse(raw), result);
  assert.deepEqual(await parse(deflateSync(raw)), result);
  const cells = decode(result);
  assert.deepEqual(result.size, [9, 6, 9]);
  assert.equal(result.count, 158);
  assert.equal(result.palette[cells[4 + 9 * (4 + 9 * 5)] - 1].id, 'minecraft:water');
  assert.equal(cells[0], 0);
  await assert.rejects(() => parse(raw.subarray(0, -1)));
  await assert.rejects(() => parse(Buffer.from('other format')));
});

// Minimal uncompressed schematic with a sparse palette and a two-byte VarInt.
function schematic(data, width = 1) {
  const bytes = [];
  const short = (n) => [n >>> 8, n & 255];
  const int = (n) => [...short(n >>> 16), ...short(n)];
  const tag = (id, name, body = []) => bytes.push(id, ...short(name.length), ...Buffer.from(name), ...body);
  tag(10, 'Schematic');
  for (const id of ['Width', 'Length', 'Height']) tag(2, id, short(width));
  tag(10, 'Palette');
  tag(3, 'mod:stone[facing=south]', int(129));
  bytes.push(0);
  tag(7, 'BlockData', [...int(data.length), ...data]);
  bytes.push(0);
  return Uint8Array.from(bytes);
}
test('Multi-byte indices, dimensions and malformed community data', async () => {
  const s = await parse(schematic([129, 1]));
  assert.equal(s.palette[0].id, 'mod:stone');
  assert.equal(s.palette[0].state.facing, 'south');
  assert.deepEqual([...decode(s)], [1]);
  for (const data of [[129], [0], [129, 1, 0], [255, 255, 255, 255, 255, 0]])
    await assert.rejects(() => parse(schematic(data)));
  await assert.rejects(() => parse(schematic([], 4096)), /celdas/);
});
