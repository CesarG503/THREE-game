import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
after(() => server.close());
const THREE = await server.ssrLoadModule('three');
const RAPIER = (await server.ssrLoadModule('@dimforge/rapier3d-compat')).default;
await RAPIER.init();
const { regenerateObjectPhysics } = await server.ssrLoadModule('/src/client/core/GamePhysics.ts');

test('moving or turning a character with the handles leaves no solid box in its place', () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const make = (mapObjectType) => Object.assign(new THREE.Object3D(), { userData: { mapObjectType, originalScale: { x: 0.8, y: 1.8, z: 0.8 } } });
  regenerateObjectPhysics.call({ world }, make('viper_actor'));
  assert.equal(world.colliders.len(), 0);
  regenerateObjectPhysics.call({ world }, make('box'));
  assert.equal(world.colliders.len(), 1);
});
