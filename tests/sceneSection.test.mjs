import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
const cacheDir = mkdtempSync(join(tmpdir(), 'scene-section-'));
const server = await createServer({ cacheDir, configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const THREE = await server.ssrLoadModule('three');
const { SceneSection } = await server.ssrLoadModule('/src/client/ui/actors/SceneSection.ts');
function box(scene, y, visible = true) {
  const object = new THREE.Mesh(new THREE.BoxGeometry(8, 0.2, 8), new THREE.MeshBasicMaterial());
  object.position.y = y; object.visible = visible; object.userData.isEditableMapObject = true;
  scene.add(object); return object;
}
test('detects floors, cuts by level and restores visibility', () => {
  const scene = new THREE.Scene(), floor = box(scene, 0), upper = box(scene, 3), roof = box(scene, 6), hidden = box(scene, 7, false);
  const section = new SceneSection({ sceneManager: { scene } }); section.open(0);
  assert.ok(section.levels.length >= 3); assert.equal(section.isCutAway(floor), false); assert.equal(section.isCutAway(upper), true);
  section.beforeRender(); assert.equal(upper.visible, false); section.afterRender(); assert.equal(upper.visible, true); assert.equal(hidden.visible, false);
  section.setLevel(1); assert.equal(section.isCutAway(upper), false); assert.equal(section.isCutAway(roof), true);
  section.setRoofsHidden(false); assert.equal(section.isCutAway(roof), false); section.setRoofsHidden(true);
  section.beforeRender(); section.close(); assert.equal(roof.visible, true); assert.equal(hidden.visible, false);
});
test('clips vertical and slanted rays without changing the original, and preserves rays from below', () => {
  const section = new SceneSection({ sceneManager: { scene: new THREE.Scene() } }); section.open(0);
  for (const direction of [new THREE.Vector3(0,-1,0), new THREE.Vector3(1,-1,0).normalize()]) {
    const ray = new THREE.Ray(new THREE.Vector3(0,10,0), direction), clipped = section.floorRay(ray);
    assert.ok(Math.abs(clipped.origin.y - 1.899) < 1e-8); assert.equal(ray.origin.y, 10);
    assert.ok(clipped.direction.equals(direction));
    assert.ok(clipped.origin.distanceTo(ray.at((1.899 - 10) / direction.y, new THREE.Vector3())) < 1e-8);
  }
  const below = new THREE.Ray(new THREE.Vector3(1,1,2), new THREE.Vector3(0,1,0));
  assert.ok(section.floorRay(below).equals(below)); section.close();
});
test.after(async () => { await server.close(); rmSync(cacheDir, { recursive: true, force: true }); });
