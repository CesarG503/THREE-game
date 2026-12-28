import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const cli = path.join(root, 'scripts/motion/motion.mjs');
const base = path.join(root, 'scripts/motion/recipes/_base.json');
function run(...args) { return spawnSync(process.execPath, ['--experimental-strip-types', cli, ...args], { cwd: root, encoding: 'utf8' }); }

test('motion CLI check, errors, patch dry-run, diff, recipes and contract limits', () => {
  const ok = run('check', base);
  assert.equal(ok.status, 0, ok.stderr || ok.stdout);
  assert.match(ok.stdout, /OK/);

  const dir = mkdtempSync(path.join(tmpdir(), 'motion-toolkit-'));
  try {
    const invalid = path.join(dir, 'invalid.json');
    writeFileSync(invalid, JSON.stringify({ schemaVersion: 2, name: '', compatibleTypes: [], durationMs: -1, layers: [], timeline: [] }));
    assert.equal(run('check', invalid).status, 1);

    const ops = path.join(dir, 'ops.json');
    writeFileSync(ops, JSON.stringify([{ op: 'replace', path: '/durationMs', value: 4000 }]));
    const dry = run('patch', base, ops, '--dry');
    assert.equal(dry.status, 0, dry.stderr || dry.stdout);
    assert.match(dry.stdout, /OK/);

    const changed = path.join(dir, 'changed.json');
    const doc = JSON.parse(readFileSync(base, 'utf8'));
    doc.durationMs = 4000;
    writeFileSync(changed, JSON.stringify(doc));
    assert.match(run('diff', base, changed).stdout, /durationMs/);
  } finally { rmSync(dir, { recursive: true, force: true }); }

  const recipes = run('recipes', '--verify');
  assert.equal(recipes.status, 0, recipes.stderr || recipes.stdout);
  assert.equal((recipes.stdout.match(/^OK /gm) ?? []).length, 6);

  const limits = run('ref', 'limits');
  assert.match(limits.stdout, /layers: 48/);
});
