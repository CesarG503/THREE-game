import test from 'node:test'; import assert from 'node:assert/strict'; import { createHash } from 'node:crypto'; import { readFileSync, readdirSync } from 'node:fs';
const root = new URL('../server/maps/', import.meta.url), json = (url) => JSON.parse(readFileSync(url, 'utf8'));
for (const name of readdirSync(root)) test(`${name} brings every model it shows, intact and with its author`, () => {
  const folder = new URL(`${name}/`, root), manifest = json(new URL('manifest.json', folder)), map = json(new URL('map.json', folder)), used = new Set();
  const walk = (value) => { if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) { if (key === 'assetId' && inner) used.add(inner); walk(inner); } }; walk(map);
  assert.deepEqual([...used].sort(), manifest.models.map((m) => m.id).sort()); assert.deepEqual(readdirSync(new URL('models/', folder)).sort(), manifest.models.map((m) => m.file).sort());
  for (const m of manifest.models) { assert.equal(createHash('sha256').update(readFileSync(new URL(`models/${m.file}`, folder))).digest('hex'), m.sha256, m.file); assert.match(m.license, /^CC(0|-BY) \d/, m.file); assert.ok(m.author && m.title && /^https:/.test(m.source), m.file); }
  assert.ok(map.objects.length > 0); assert.match(manifest.slug, /^[a-z0-9-]+$/);
});
