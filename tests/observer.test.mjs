import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { canOpenObserver, chooseDirectorShot, validateObserverRequest } from '../src/client/observer/observerContract.js';

test('observer declarative contract accepts bounded shots and rejects invalid targets, cameras and durations', () => {
  const targets = new Set(['bike-1']);
  const cameras = new Set(['logic-camera-1']);
  assert.deepEqual(validateObserverRequest({ shot: 'follow', target: 'bike-1', durationSeconds: 1.5 }, targets, cameras), { shot: 'follow', target: 'bike-1', durationSeconds: 1.5 });
  assert.throws(() => validateObserverRequest({ shot: 'follow', target: 'hidden-player' }, targets, cameras), /not permitted/);
  assert.throws(() => validateObserverRequest({ shot: 'camera', cameraId: 'missing' }, targets, cameras), /logic camera/);
  assert.throws(() => validateObserverRequest({ shot: 'overview', durationSeconds: Infinity }, targets, cameras), /between 0 and 120/);
  assert.throws(() => validateObserverRequest({ shot: 'arbitrary-code' }, targets, cameras), /unsupported shot/);
});

test('observer access requires editor mode and either map editing or an existing spectator role permission', () => {
  assert.equal(canOpenObserver({ gameMode: 'editor', canEdit: true, spectatorAllowed: false }), true);
  assert.equal(canOpenObserver({ gameMode: 'editor', canEdit: false, spectatorAllowed: true }), true);
  assert.equal(canOpenObserver({ gameMode: 'editor', canEdit: false, spectatorAllowed: false }), false);
  assert.equal(canOpenObserver({ gameMode: 'play', canEdit: true, spectatorAllowed: true }), false);
});

test('automatic director maps race transitions to declarative shots', () => {
  assert.equal(chooseDirectorShot('started'), 'overview');
  assert.equal(chooseDirectorShot('checkpoint'), 'follow');
  assert.equal(chooseDirectorShot('finished'), 'closeup');
  assert.equal(chooseDirectorShot('unknown'), null);
});

test('observer uses its own camera and the shared renderer scissor pass without assigning the player camera', async () => {
  const source = await readFile(new URL('../src/client/observer/ObserverCamera.ts', import.meta.url), 'utf8');
  assert.match(source, /readonly camera = new THREE\.PerspectiveCamera/);
  assert.match(source, /renderer\.render\(this\.game\.sceneManager\.scene, this\.camera\)/);
  assert.doesNotMatch(source, /cameraController\.camera\s*=/);
  assert.match(source, /setScissorTest\(true\)/);
  assert.match(source, /setViewport\(oldViewport\)/);
});

test('observer full view uses the shared scene camera and restores the gameplay camera', async () => {
  const source = await readFile(new URL('../src/client/observer/ObserverCamera.ts', import.meta.url), 'utf8');
  assert.match(source, /new SceneViewCamera\(/);
  assert.match(source, /get active\(\) \{ return this\.open && this\.full/);
  assert.match(source, /restoreCamera\(\)/);
  assert.match(source, /allowedWhileOpen\(\)/);
});
