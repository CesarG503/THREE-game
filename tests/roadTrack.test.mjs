import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
after(() => server.close());
const { RoadTrackObject } = await server.ssrLoadModule('/src/client/roads/RoadTrackObject.ts');
const { RoadTrackEditor } = await server.ssrLoadModule('/src/client/roads/RoadTrackEditor.ts');
const { MapObjectItem } = await server.ssrLoadModule('/src/client/items/MapObjectItem.ts');
const { saveMap, loadMap, _loadSingleMapObject, deleteObjectByUuid, broadcastObjectUpdate } = await server.ssrLoadModule('/src/client/core/GameEditor.ts');
const { regenerateObjectPhysics } = await server.ssrLoadModule('/src/client/core/GamePhysics.ts');
const { planRoad, planFreehandRoad, createRoadCurve, evaluateRoadHeight } = await server.ssrLoadModule('/src/client/roads/RoadPathPlanner.ts');
const { getDefaultRoadSettings, createPresetShape } = await server.ssrLoadModule('/src/client/roads/RoadTrackData.ts');
const { buildRoadGeometry } = await server.ssrLoadModule('/src/client/roads/RoadMeshBuilder.ts');
await RAPIER.init();

// These tests exercise geometry and real Rapier physics; no raster texture is needed.
const originalDocument = globalThis.document;
globalThis.document = { createElement: () => ({ getContext: () => null }) };
const generateIcon = MapObjectItem.prototype.generateIcon;
MapObjectItem.prototype.generateIcon = () => '';
after(() => {
  globalThis.document = originalDocument;
  MapObjectItem.prototype.generateIcon = generateIcon;
});

const near = (actual, expected, epsilon = 1e-4) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
const xyz = v => ({ x: v.x, y: v.y, z: v.z });
const snapshot = game => JSON.parse(JSON.stringify(saveMap.call(game)));
const roadIn = game => game.sceneManager.scene.children.find(o => o.userData.isRoadTrack);

function fixture() {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const scene = new THREE.Scene();
  const game = { world, sceneManager: { scene }, updateEnvironmentConfig() {}, gameMode: 'editor' };
  game.deleteObjectByUuid = uuid => deleteObjectByUuid.call(game, uuid);
  const road = new RoadTrackObject({
    closed: false,
    points: [{ x: 10, y: 0, z: 20 }, { x: 10, y: 0, z: 60 }],
    heightPoints: [{ distanceNorm: 0, height: 0 }, { distanceNorm: 1, height: 0 }]
  }, game);
  scene.add(road);
  return { game, road, world };
}

function assertAligned(road, world) {
  const body = road.userData.rigidBody;
  for (const axis of ['x', 'y', 'z']) near(body.translation()[axis], road.position[axis]);
  near(Math.abs(road.quaternion.dot(new THREE.Quaternion(...['x', 'y', 'z', 'w'].map(k => body.rotation()[k])))), 1);
  assert.equal(body.numColliders(), 1);
  assert.equal(body.collider(0).shapeType(), RAPIER.ShapeType.TriMesh);

  // A ray aimed at an actual rendered triangle must hit its physical surface.
  road.updateMatrixWorld(true);
  const positions = road.geometry.attributes.position;
  const triangle = [0, 1, 2].map(i => new THREE.Vector3().fromBufferAttribute(positions, road.geometry.index.getX(i)).applyMatrix4(road.matrixWorld));
  const center = triangle.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(3);
  const normal = new THREE.Vector3().subVectors(triangle[1], triangle[0]).cross(new THREE.Vector3().subVectors(triangle[2], triangle[0])).normalize();
  world.step();
  const ray = new RAPIER.Ray(center.clone().addScaledVector(normal, 3), normal.clone().negate());
  const hit = world.castRay(ray, 4, true);
  assert.ok(hit, 'The rendered road surface must have a collider');
  near(hit.timeOfImpact, 3, 0.002);
  assert.equal(world.bodies.len(), 1);
  assert.equal(world.colliders.len(), 1);
}

test('gizmo movement survives repeated real map save/load with stale cached transforms', () => {
  const { game, road, world } = fixture();
  try {
    // TransformControls modifies the mesh directly; old maps can retain stale metadata.
    road.position.set(240, 12.78, -125);
    road.rotation.set(0.2, 0.7, -0.15);
    const expectedPosition = xyz(road.position);
    const expectedRotation = xyz(road.rotation);
    const stored = snapshot(game);
    assert.notDeepEqual(stored.objects[0].logicProperties.worldPosition, stored.objects[0].pos);
    for (let pass = 0; pass < 3; pass++) {
      loadMap.call(game, pass === 0 ? stored : snapshot(game));
      const loaded = roadIn(game);
      assert.deepEqual(xyz(loaded.position), expectedPosition);
      assert.deepEqual(xyz(loaded.rotation), expectedRotation);
      assert.deepEqual(loaded.roadSettings.worldPosition, expectedPosition);
      assert.deepEqual(loaded.userData.logicProperties.worldRotation, expectedRotation);
      assertAligned(loaded, world);
      assert.equal(world.castRay(new RAPIER.Ray({ x: 10, y: 5, z: 40 }, { x: 0, y: -1, z: 0 }), 10, true), null, 'No ghost collision at the original location');
    }
  } finally { world.free(); }
});

test('legacy flat and nested road settings use the saved map pose, including zero coordinates', () => {
  const { game, world } = fixture();
  try {
    const saved = snapshot(game);
    delete saved.objects[0].logicProperties.worldPosition;
    delete saved.objects[0].logicProperties.worldRotation;
    saved.objects[0].pos = { x: 0, y: 0, z: -90 };
    saved.objects[0].rot = { x: 0, y: Math.PI / 2, z: 0 };
    for (const nested of [false, true]) {
      const input = structuredClone(saved);
      if (nested) input.objects[0].logicProperties = { roadSettings: input.objects[0].logicProperties };
      loadMap.call(game, input);
      const loaded = roadIn(game);
      assert.deepEqual(xyz(loaded.position), input.objects[0].pos);
      assertAligned(loaded, world);
      if (nested) assert.deepEqual(loaded.userData.logicProperties.roadSettings.worldPosition, input.objects[0].pos);
    }
  } finally { world.free(); }
});

test('gizmo physics refresh and collaborative reload keep geometry edits at the moved pose', () => {
  const { game, road, world } = fixture();
  try {
    road.position.set(-140, 8, 200);
    road.rotation.set(0.1, -0.4, 0.2);
    regenerateObjectPhysics.call(game, road);
    assert.deepEqual(road.userData.logicProperties.worldPosition, xyz(road.position));
    road.updateRoad({ width: 18, hasFinishLine: true });
    assertAligned(road, world);
    let message;
    game.networkManager = { playerId: 'test', sendEditorPlace(data) { message = JSON.parse(JSON.stringify(data)); } };
    broadcastObjectUpdate.call(game, road);
    _loadSingleMapObject.call(game, message);
    const loaded = roadIn(game);
    assert.deepEqual(xyz(loaded.position), xyz(road.position));
    assert.deepEqual(Array.from(loaded.geometry.attributes.position.array), Array.from(road.geometry.attributes.position.array));
    assertAligned(loaded, world);
  } finally { world.free(); }
});

test('position and degree controls persist through rebuild, undo/redo and map reload', () => {
  const { game, road, world } = fixture();
  try {
    const editor = Object.create(RoadTrackEditor.prototype);
    Object.assign(editor, { game, currentRoad: road, settings: structuredClone(road.roadSettings), history: [], historyIndex: -1, draw2D() {}, drawProfile() {} });
    editor.pushHistory();
    const originalVertices = Array.from(road.geometry.attributes.position.array);
    editor.updatePositionFromUI('y', 12.78);
    editor.updatePositionFromUI('x', -25);
    editor.updateRotationFromUI('x', 20);
    editor.updateRotationFromUI('y', 90);
    editor.nudgeRotation('z', -90);
    editor.syncToRoadObject();
    assert.deepEqual(Array.from(road.geometry.attributes.position.array), originalVertices, 'Y movement must not change the local geometry offset');
    near(road.position.y, 12.78);
    assertAligned(road, world);
    editor.undo();
    near(road.rotation.z, 0);
    editor.redo();
    near(road.rotation.z, -Math.PI / 2);
    loadMap.call(game, snapshot(game));
    const loaded = roadIn(game);
    near(loaded.position.y, 12.78);
    near(loaded.rotation.y, Math.PI / 2);
    assertAligned(loaded, world);
  } finally { world.free(); }
});

test('rebuilding road properties after a direct transform preserves the live mesh pose', () => {
  const { road, world } = fixture();
  try {
    road.position.set(70, 5, -40);
    road.rotation.set(-0.2, 0.5, 0.1);
    road.updateRoad({ width: 20 });
    assert.deepEqual(xyz(road.position), { x: 70, y: 5, z: -40 });
    assertAligned(road, world);
  } finally { world.free(); }
});

const eight = (radius = 150, phase = 0) => Array.from({ length: 241 }, (_, i) => {
  const t = i / 240 * Math.PI * 2 + phase;
  return { x: radius * Math.sin(t), y: 0, z: radius * Math.sin(t) * Math.cos(t) };
});
function assertPlan(result) { assert.equal(result.ok, true, result.message); return result.settings; }

test('freehand resampling preserves endpoints and follows a noisy open stroke within one road width', () => {
  const points = Array.from({ length: 201 }, (_, i) => ({ x: i * 1.5, y: 0, z: 20 * Math.sin(i / 60) + 0.5 * Math.sin(i * 3) }));
  const settings = assertPlan(planFreehandRoad(points, { ...getDefaultRoadSettings(), closed: false }));
  assert.deepEqual(settings.points[0], points[0]);
  assert.deepEqual(settings.points.at(-1), points.at(-1));
  for (const p of createRoadCurve(settings).getSpacedPoints(300)) {
    assert.ok(Math.min(...points.map(q => Math.hypot(q.x - p.x, q.z - p.z))) < 3);
  }
});

test('figure-eight crossings put the later stroke above the earlier one, including a crossing at the closing seam', () => {
  for (const phase of [0, 0.3, 1.8]) {
    const settings = assertPlan(planFreehandRoad(eight(150, phase), getDefaultRoadSettings()));
    assert.equal(settings.autoBridges.length, 1);
    const length = createRoadCurve(settings).getLength(), b = settings.autoBridges[0];
    assert.ok(b.upper > b.lower);
    assert.ok(evaluateRoadHeight(b.upper, settings, length).height - evaluateRoadHeight(b.lower, settings, length).height >= 5.7);
    for (let i = 0; i <= 1000; i++) {
      const value = evaluateRoadHeight(i / 1000, settings, length);
      assert.ok(Number.isFinite(value.height));
      assert.ok(Math.abs(value.slope / length) <= 0.22);
    }
    const start = evaluateRoadHeight(0, settings, length), end = evaluateRoadHeight(1, settings, length);
    near(start.height, end.height); near(start.slope, end.slope);
  }
});

test('validated full-width ribbons have finite, non-inverted surface triangles and a continuous seam', () => {
  for (const width of [4, 12, 24, 32]) {
    const settings = assertPlan(planFreehandRoad(eight(250), { ...getDefaultRoadSettings(), width, banking: 8, resolution: 4 }));
    const { geometry } = buildRoadGeometry(settings);
    const p = geometry.attributes.position;
    assert.ok(Array.from(p.array).every(Number.isFinite));
    for (let i = 0; i < p.count - 4; i += 4) {
      const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1);
      const c = new THREE.Vector3().fromBufferAttribute(p, i + 4), d = new THREE.Vector3().fromBufferAttribute(p, i + 5);
      near(a.distanceTo(b), width, 1e-3);
      assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).y > 0, 'first top triangle must not fold');
      assert.ok(d.clone().sub(b).cross(c.clone().sub(b)).y > 0, 'second top triangle must not fold');
    }
    for (let j = 0; j < 4; j++) near(new THREE.Vector3().fromBufferAttribute(p, j).distanceTo(new THREE.Vector3().fromBufferAttribute(p, p.count - 4 + j)), 0, 1e-4);
    geometry.dispose();
  }
});

test('rejects dots, reversals, scribbles, disconnected closure, shallow crossings and excessive widening', () => {
  const defaults = getDefaultRoadSettings();
  for (const points of [[], [{ x: 0, y: 0, z: 0 }], Array(100).fill({ x: 1, y: 0, z: 1 }), eight(10),
    Array.from({ length: 200 }, (_, i) => ({ x: Math.sin(i * 3.7) * 9, y: 0, z: Math.cos(i * 1.1) * 9 }))]) {
    const result = planFreehandRoad(points, defaults);
    assert.equal(result.ok, false); assert.match(result.message, /No es posible/);
  }
  const open = [{ x: 0, y: 0, z: 0 }, { x: 200, y: 0, z: 0 }];
  assert.equal(planFreehandRoad(open, defaults).ok, false);
  assert.equal(planFreehandRoad(open, { ...defaults, closed: false }).ok, true);
  const circle = Array.from({ length: 40 }, (_, i) => ({ x: 12 * Math.cos(i * Math.PI / 20), y: 0, z: 12 * Math.sin(i * Math.PI / 20) }));
  assert.equal(planRoad({ ...defaults, points: circle, width: 4 }).ok, true);
  assert.equal(planRoad({ ...defaults, points: circle, width: 32 }).ok, false);
  assert.equal(planRoad({ ...defaults, points: [{ x: 0, y: 0, z: 0 }, { x: 100, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }], closed: false }).ok, false);
});

test('rejected dimension or point edits preserve the committed road, collider and draft', () => {
  const { game, road, world } = fixture();
  try {
    const editor = Object.create(RoadTrackEditor.prototype);
    Object.assign(editor, { game, currentRoad: road, settings: structuredClone(road.roadSettings), lastValidSettings: structuredClone(road.roadSettings), updateSidebarContent() {}, drawProfile() {} });
    const geometry = road.geometry, body = road.userData.rigidBody;
    editor.settings.points[1].z = 21;
    assert.equal(editor.syncToRoadObject(), false);
    assert.equal(road.geometry, geometry); assert.equal(road.userData.rigidBody, body);
    assert.equal(road.roadSettings.points[1].z, 60); assert.equal(editor.settings.points[1].z, 60);
    editor.settings.width = 80;
    assert.equal(editor.syncToRoadObject(), false);
    assert.equal(road.geometry, geometry); assert.equal(road.userData.rigidBody, body);
  } finally { world.free(); }
});

test('auto bridges survive real map save/load and both decks have independent Rapier collisions', () => {
  const { game, road, world } = fixture();
  try {
    const settings = assertPlan(planFreehandRoad(eight(), getDefaultRoadSettings()));
    road.updateRoad(settings);
    loadMap.call(game, snapshot(game));
    const loaded = roadIn(game), b = loaded.roadSettings.autoBridges[0];
    assert.deepEqual(loaded.roadSettings.autoBridges, settings.autoBridges);
    const curve = createRoadCurve(settings), length = curve.getLength();
    const center = loaded.userData.trackCenter;
    world.step();
    for (const u of [b.lower, b.upper]) {
      const p = curve.getPointAt(u);
      const expected = evaluateRoadHeight(u, settings, length).height - center.y + loaded.position.y;
      const origin = { x: p.x - center.x + loaded.position.x, y: expected + 1, z: p.z - center.z + loaded.position.z };
      const hit = world.castRay(new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 }), 2, true);
      assert.ok(hit, 'each deck must be collidable without hitting the other deck');
      near(hit.timeOfImpact, 1, 0.02);
    }
  } finally { world.free(); }
});

test('several separated crossings are solved together without excessive grades', () => {
  const points = Array.from({ length: 401 }, (_, i) => {
    const t = i / 400 * Math.PI * 2;
    return { x: 200 * Math.sin(2 * t + 0.2), y: 0, z: 200 * Math.sin(3 * t) };
  });
  const settings = assertPlan(planFreehandRoad(points, { ...getDefaultRoadSettings(), width: 8 }));
  assert.ok(settings.autoBridges.length > 1);
  const length = createRoadCurve(settings).getLength();
  for (const b of settings.autoBridges) assert.ok(evaluateRoadHeight(b.upper, settings, length).height - evaluateRoadHeight(b.lower, settings, length).height >= 5.7);
});

test('reversing travel direction retains the originally later branch on top', () => {
  const settings = assertPlan(planFreehandRoad(eight(150, 0.3), getDefaultRoadSettings()));
  const original = createRoadCurve(settings).getPointAt(settings.autoBridges[0].upper);
  const reversed = assertPlan(planRoad({ ...settings, crossingOrderReversed: true, points: [...settings.points].reverse() }));
  assert.ok(reversed.autoBridges[0].upper < reversed.autoBridges[0].lower);
  assert.ok(createRoadCurve(reversed).getPointAt(reversed.autoBridges[0].upper).distanceTo(original) < 0.1);
});

test('autoCloseLoop completes far-ended C-shapes and straight strokes into smooth, crossing-free closed circuits', () => {
  const base = { ...getDefaultRoadSettings(), closed: true, autoCloseLoop: true, width: 12 };

  // 1. Half-oval / C-shape ending 120m away from origin
  const cShape = Array.from({ length: 45 }, (_, i) => {
    const a = -Math.PI / 2 + (i / 44) * Math.PI;
    return { x: 60 * Math.cos(a), y: 0, z: 60 * Math.sin(a) };
  });
  const cPlan = assertPlan(planFreehandRoad(cShape, base));
  assert.equal(cPlan.autoBridges.length, 0);
  const { geometry: cGeom } = buildRoadGeometry(cPlan);
  const cp = cGeom.attributes.position;
  for (let j = 0; j < 4; j++) {
    near(new THREE.Vector3().fromBufferAttribute(cp, j).distanceTo(new THREE.Vector3().fromBufferAttribute(cp, cp.count - 4 + j)), 0, 1e-4);
  }
  cGeom.dispose();

  // 2. Straight stroke ending 160m away from origin forms a smooth stadium oval without self-overlap
  const straight = Array.from({ length: 40 }, (_, i) => ({ x: -80 + (160 * i) / 39, y: 0, z: 0 }));
  const sPlan = assertPlan(planFreehandRoad(straight, base));
  assert.equal(sPlan.autoBridges.length, 0);
  assert.ok(createRoadCurve(sPlan).getLength() > 350);

  // 3. L-shape ending 140m away from origin
  const lShape = [
    ...Array.from({ length: 25 }, (_, i) => ({ x: i * 4, y: 0, z: 0 })),
    ...Array.from({ length: 25 }, (_, i) => ({ x: 96, y: 0, z: (i + 1) * 4 }))
  ];
  const lPlan = assertPlan(planFreehandRoad(lShape, base));
  assert.equal(lPlan.autoBridges.length, 0);
});

test('trembling and heavy zigzag strokes are straightened instead of being rejected as tight curves', () => {
  const settings = { ...getDefaultRoadSettings(), closed: false, width: 12 };

  // 1. Sharp sawtooth zigzag ±16m every 14m along X
  const zigzag = Array.from({ length: 16 }, (_, i) => ({
    x: i * 14,
    y: 0,
    z: i === 0 || i === 15 ? 0 : (i % 2 === 0 ? 16 : -16)
  }));
  const zPlan = assertPlan(planFreehandRoad(zigzag, settings));
  const zCurve = createRoadCurve(zPlan).getSpacedPoints(100);
  assert.ok(zCurve.every(p => Math.abs(p.z) < 8), 'Zigzag peaks incompatible with width must flatten straight');

  // 2. Stroke with hand-tremor micro-backtracks along a closed oval
  const shakyOval = [];
  for (let i = 0; i < 120; i++) {
    const t = (i / 120) * Math.PI * 2;
    const bx = 90 * Math.cos(t);
    const bz = 55 * Math.sin(t);
    // Inject localized tremble spikes and small backtracks
    const jitterX = (i % 5 === 2 ? -2.5 : (i % 3 === 0 ? 2.0 : 0));
    const jitterZ = (i % 4 === 1 ? 3.5 : (i % 4 === 3 ? -3.5 : 0));
    shakyOval.push({ x: bx + jitterX, y: 0, z: bz + jitterZ });
  }
  const oPlan = assertPlan(planFreehandRoad(shakyOval, { ...getDefaultRoadSettings(), closed: true, width: 12 }));
  assert.equal(oPlan.autoBridges.length, 0);
  const { geometry } = buildRoadGeometry(oPlan);
  assert.ok(geometry.attributes.position.count > 0);
  geometry.dispose();
});

test('default road starts flat with only start/end height points, and playhead/arc controls support negative and tall elevations', () => {
  const { game, road, world } = fixture();
  try {
    const defaults = getDefaultRoadSettings();
    assert.deepEqual(defaults.heightPoints, [
      { distanceNorm: 0.0, height: 0 },
      { distanceNorm: 1.0, height: 0 }
    ]);

    // Check C1 continuity across closed seam even with non-zero endpoint & negative interior point
    const closedEight = assertPlan(planFreehandRoad(eight(150), {
      ...defaults,
      heightPoints: [
        { distanceNorm: 0.0, height: 4 },
        { distanceNorm: 0.35, height: -12 },
        { distanceNorm: 0.65, height: 18 },
        { distanceNorm: 1.0, height: 4 }
      ]
    }));
    const length = createRoadCurve(closedEight).getLength();
    const h0 = evaluateRoadHeight(0, closedEight, length);
    const h1 = evaluateRoadHeight(1, closedEight, length);
    near(h0.height, h1.height, 1e-4);
    near(h0.slope, h1.slope, 1e-3);

    // Editor playhead creates/edits negative & tall points and raises overpass bridge arcs cleanly
    road.updateRoad(closedEight);
    const editor = Object.create(RoadTrackEditor.prototype);
    Object.assign(editor, {
      game,
      currentRoad: road,
      settings: structuredClone(road.roadSettings),
      lastValidSettings: structuredClone(road.roadSettings),
      history: [],
      historyIndex: -1,
      playheadNorm: 0.25,
      selectedHeightPointIndex: -1,
      draggedHeightPointIndex: -1,
      selectedBridgeIndex: -1,
      draggedBridgeIndex: -1,
      draw2D() {},
      drawProfile() {},
      syncTransformInputs() {},
      showPathMessage() {},
      updateSidebarContent() {}
    });
    editor.pushHistory();

    // Create height point at playhead (blue ball click / + Punto) and push negative (-14m)
    editor.ensureHeightPointAtPlayhead();
    assert.equal(editor.settings.heightPoints.length, 5);
    editor.setOrCreateHeightAtPlayhead(-14);
    assert.equal(editor.settings.heightPoints[editor.selectedHeightPointIndex].height, -14);
    near(evaluateRoadHeight(0.25, road.roadSettings, createRoadCurve(road.roadSettings).getLength()).height, -14, 0.2);

    // Deleting interior point removes it; endpoints (0 & last) cannot be deleted
    editor.deleteSelectedHeightPoint();
    assert.equal(editor.settings.heightPoints.length, 4);

    // Raising the overpass arc point via bridgeCustomHeights updates geometry & collider validly
    const bUpper = road.roadSettings.autoBridges[0].upper;
    const bLower = road.roadSettings.autoBridges[0].lower;
    editor.setBridgeArcHeight(0, 16);
    assert.ok(road.roadSettings.bridgeCustomHeights[0] >= 5.7);
    assert.ok(evaluateRoadHeight(bUpper, road.roadSettings, length).height >= 15.5);
    assert.equal(editor.isSampleUnderpass(bLower, length, road.position.y, []), true);
    assert.equal(editor.isSampleUnderpass(bUpper, length, road.position.y, []), false);
    assertAligned(road, world);
  } finally { world.free(); }
});

test('new tracks spawn at world Y = 0.25 without overlapping ground Y = 0 and editor reads map bounds/shapes', () => {
  const { game, road, world } = fixture();
  try {
    near(road.position.y, 0.25);
    near(road.userData.trackCenter.y, 0);

    // Top surface world Y must be +0.25 and bottom skirt +0.03 (above ground Y = 0)
    road.updateMatrixWorld(true);
    const posAttr = road.geometry.attributes.position;
    let minWorldY = Infinity, maxWorldY = -Infinity;
    for (let i = 0; i < posAttr.count; i++) {
      const wy = new THREE.Vector3().fromBufferAttribute(posAttr, i).applyMatrix4(road.matrixWorld).y;
      if (wy < minWorldY) minWorldY = wy;
      if (wy > maxWorldY) maxWorldY = wy;
    }
    near(maxWorldY, 0.25, 1e-4);
    near(minWorldY, 0.03, 1e-4);

    // Check map reference info across rect, circle, and custom shapes
    const editor = Object.create(RoadTrackEditor.prototype);
    Object.assign(editor, { game });

    game.environmentConfig = { shapeType: 'rect', mapSizeX: 240, mapSizeZ: 160 };
    let info = editor.getMapBoundsInfo();
    assert.equal(info.shapeType, 'rect');
    assert.equal(info.width, 240);
    assert.equal(info.depth, 160);
    assert.equal(info.minX, -120);
    assert.equal(info.maxZ, 80);

    game.environmentConfig = { shapeType: 'circle', mapSizeX: 180 };
    info = editor.getMapBoundsInfo();
    assert.equal(info.shapeType, 'circle');
    assert.equal(info.radius, 90);

    game.environmentConfig = {
      shapeType: 'custom',
      customCellSize: 10,
      customGrid: ['-2,-1', '3,2'],
      customGridShapes: { '-2,-1': 'full', '3,2': 'nw' }
    };
    info = editor.getMapBoundsInfo();
    assert.equal(info.shapeType, 'custom');
    assert.equal(info.minX, -25);
    assert.equal(info.maxX, 35);
    assert.equal(info.minZ, -15);
    assert.equal(info.maxZ, 25);
    assert.equal(info.width, 60);
    assert.equal(info.depth, 40);
  } finally { world.free(); }
});

test('road structures touch real terrain, rebuild after movement and persist through map loading', () => {
  const { game, road, world } = fixture();
  const scene = game.sceneManager.scene;
  const terrain = new THREE.Group();
  terrain.name = 'map-terrain';
  const groundMesh = new THREE.Mesh(new THREE.BoxGeometry(200, 1, 200));
  groundMesh.position.y = 1.5;
  terrain.add(groundMesh);
  scene.add(terrain);
  try {
    road.updateRoad({ structures: { support: 'square', barriers: true }, worldPosition: { x: 10, y: 9, z: 40 } });
    const verify = (object, groundY) => {
      const support = object.children.find(o => o.userData.roadStructure === 'support');
      assert.ok(support);
      object.updateWorldMatrix(true, true);
      near(new THREE.Box3().setFromObject(support).min.y, groundY - 0.07, 0.001);
      assert.equal(object.userData.rigidBody.numColliders(), 3);
      assert.equal(world.bodies.len(), 1);
    };
    verify(road, 2);
    road.setWorldPosition(12, 11, 41);
    verify(road, 2);
    groundMesh.position.y = 2.5;
    road.rebuildRoadPhysics();
    verify(road, 3);
    loadMap.call(game, snapshot(game));
    verify(roadIn(game), 3);
  } finally { world.free(); }
});

test('automatic tunnel has a collidable roof and leaves both roadway levels open', () => {
  const { road, world } = fixture();
  try {
    const settings = assertPlan(planFreehandRoad(eight(), getDefaultRoadSettings()));
    road.updateRoad({ ...settings, structures: { tunnel: 'arch', deck: 'bent' } });
    assert.ok(road.children.some(o => o.userData.roadStructure === 'tunnel'));
    assert.equal(road.userData.rigidBody.numColliders(), 2);
    const curve = createRoadCurve(settings, road.userData.trackCenter);
    const crossing = settings.autoBridges[0];
    const center = curve.getPointAt(crossing.lower).add(road.position);
    world.step();
    const ray = (y, direction) => world.castRay(new RAPIER.Ray({ x: center.x, y, z: center.z }, { x: 0, y: direction, z: 0 }), 10, true);
    const ceiling = ray(road.position.y + 1, 1);
    assert.ok(ceiling);
    assert.ok(ceiling.timeOfImpact > 3 && ceiling.timeOfImpact < 5);
    assert.ok(ray(road.position.y + 1, -1).timeOfImpact < 2);
  } finally { world.free(); }
});

test('section overrides combine supports, covers and barriers and persist after map reload', async () => {
  const { resolveRoadStructureSpans } = await server.ssrLoadModule('/src/client/roads/RoadStructures.ts');
  const { game, road, world } = fixture();
  const terrain = new THREE.Mesh(new THREE.BoxGeometry(200, 1, 200));
  terrain.position.y = -0.5;
  terrain.name = 'map-terrain';
  game.sceneManager.scene.add(terrain);
  try {
    road.updateRoad({ pathVersion: 1, worldPosition: { x: 10, y: 6, z: 40 }, structures: { sections: [
      { id: 'fill', start: 0, end: 0.5, support: 'fill' },
      { id: 'portal', start: 0.25, end: 0.75, tunnel: 'box', barriers: true },
      { id: 'pillars', start: 0.5, end: 1, support: 'round' }
    ] } });
    const getSpans = object => resolveRoadStructureSpans(object.roadSettings, 40).map(span => [
      span.start, span.end, span.support, span.tunnel, span.barriers
    ]);
    const expected = [
      [0, 0.25, 'fill', 'none', false], [0.25, 0.5, 'fill', 'box', true],
      [0.5, 0.75, 'round', 'box', true], [0.75, 1, 'round', 'none', false]
    ];
    assert.deepEqual(getSpans(road), expected);
    loadMap.call(game, snapshot(game));
    const loaded = roadIn(game);
    assert.deepEqual(getSpans(loaded), expected);
    assert.equal(loaded.userData.rigidBody.numColliders(), 4);
    const shell = loaded.children.find(child => child.userData.roadStructure === 'tunnel');
    shell.geometry.computeBoundingBox();
    near(shell.geometry.boundingBox.min.z, -10, 0.03);
    near(shell.geometry.boundingBox.max.z, 10, 0.03);
  } finally { world.free(); }
});

const { emptyCity, addCityStreets, addRoundabout, cityGrid, setCityDefaults, resizeCityPart, streetReplacement } = await server.ssrLoadModule('/src/client/roads/CityStreetNetwork.ts');

test('city blocks, diagonals and overlapping streets share junctions and erase locally', () => {
  const grid = cityGrid({ x: 0, z: 0 }, 32, 2, 2);
  const city = addCityStreets(emptyCity(), grid);
  assert.equal(city.streets.length, 12);
  assert.equal(addCityStreets(city, grid).streets.length, 12);
  const diagonal = { a: { x: 0, z: 16 }, b: { x: 64, z: 48 } };
  const crossed = addCityStreets(city, [diagonal]);
  const atCenter = crossed.streets.filter(s => [s.a, s.b].some(p => p.x === 32 && p.z === 32));
  assert.equal(atCenter.length, 6);
  assert.equal(crossed.streets.length, 16);
  const erased = crossed.streets.filter(s => ![s.a, s.b].every(p => p.z === 16 + p.x / 2 && p.x <= 32));
  assert.equal(erased.length, 15);
  assert.ok(erased.some(s => s.b.x === 64 && s.b.z === 48));
});

test('city roundabout connects four exits, leaves the island open, and restores pavement and sidewalks with real physics', () => {
  const { game, road, world } = fixture();
  try {
    const axis = { a: { x: -40, z: 0 }, b: { x: 40, z: 0 } };
    let city = addRoundabout(addCityStreets(emptyCity(), [axis]), { x: 0, z: 0 }, 12);
    city = addCityStreets(city, [{ a: { x: 0, z: -40 }, b: { x: 0, z: 40 } }]);
    assert.equal(city.streets.length, 4);
    assert.throws(() => addRoundabout(city, { x: 10, z: 0 }, 12));
    const transform = { x: 120, y: 2, z: -80 };
    road.updateRoad({ city, points: [], closed: false, worldPosition: transform });
    loadMap.call(game, snapshot(game));
    const restored = roadIn(game);
    assert.deepEqual(restored.roadSettings.city, city);
    assert.ok(restored.material.vertexColors);
    world.step();
    const height = (x,z) => {
      const hit = world.castRay(new RAPIER.Ray({ x: x + 120, y: 8, z: z - 80 }, { x: 0, y: -1, z: 0 }), 10, true);
      return hit ? 8 - hit.timeOfImpact : null;
    };
    assert.equal(height(0, 0), null);
    near(height(12, 0), 2);
    near(height(30, 0), 2);
    near(height(30, 5), 2.14);
    near(height(8.5, 8.5), 2);
    const index = city.streets.findIndex(s => s.a.z === 0 && s.b.x === 40);
    restored.updateRoad({ city: resizeCityPart(city, { kind: "street", index }, { sidewalk: 0 }) });
    world.step();
    assert.equal(height(30, 5), null);
    near(height(30, 0), 2);
  } finally { world.free(); }
});

test('legacy widths stay local when defaults change and when a mixed-width crossing splits a street', () => {
  const a = { x: -40, z: 0 }, b = { x: 40, z: 0 };
  const legacy = { ...emptyCity(), streets: [{ a, b }], roundabouts: [{ center: { x: 100, z: 100 }, radius: 12 }] };
  const city = setCityDefaults(legacy, { width: 16, sidewalk: 3 });
  const crossed = addCityStreets(city, [{ a: { x: 0, z: -32 }, b: { x: 0, z: 32 } }]);
  assert.deepEqual(crossed.streets.map(s => [s.width, s.sidewalk]), [[8, 1.5], [8, 1.5], [16, 3], [16, 3]]);
  assert.equal(crossed.roundabouts[0].width, 8);
  const branches = streetReplacement(city, 0);
  assert.equal(branches.length, 6);
  assert.ok(branches.every(s => s.width === 4 && s.sidewalk === 0.75));
  assert.deepEqual(branches.filter(s => s.a === a).length, 2);
  assert.deepEqual(branches.filter(s => s.b === b).length, 2);
  const waypoint = { x: 0, z: 12 };
  const detour = streetReplacement(city, 0, waypoint);
  assert.deepEqual(detour.map(s => [s.width, s.sidewalk]), [[8, 1.5], [8, 1.5]]);
  assert.deepEqual(detour.map(s => [s.a, s.b]), [[a, waypoint], [waypoint, b]]);
});

test('a mixed-width connection tapers into the narrower street and manual markings survive loading', async () => {
  const { game, road, world } = fixture();
  try {
    const city = addCityStreets(emptyCity(), [
      { a: { x: -50, z: 0 }, b: { x: 0, z: 0 }, width: 16, sidewalk: 0 },
      { a: { x: 0, z: 0 }, b: { x: 50, z: 0 }, width: 6, sidewalk: 0 }
    ]);
    city.markings = [{ id: 'paint-1', x: 20, z: 0, width: 0.2, length: 12, angle: 0, kind: 'double', color: '#ffcc00' }];
    road.updateRoad({ city, points: [], worldPosition: { x: 0, y: 0, z: 0 } });
    loadMap.call(game, snapshot(game));
    const loaded = roadIn(game);
    assert.deepEqual(loaded.roadSettings.city.markings, city.markings);
    assert.ok(loaded.children.find(child => child.name === 'Marcas viales').geometry.attributes.color.count > 0);
    world.step();
    const hit = (x, z) => world.castRay(new RAPIER.Ray({ x, y: 2, z }, { x: 0, y: -1, z: 0 }), 3, true);
    assert.ok(hit(10, 5), 'transition remains wider than the narrow street near the junction');
    assert.equal(hit(35, 5), null);
    assert.ok(hit(35, 2));
  } finally { world.free(); }
});

test('a legacy sampled curve recovers editable points and both leads', async () => {
  const { curveStreet, recoverCityCurve } = await server.ssrLoadModule('/src/client/roads/CityStreetEdits.ts');
  const a = { x: -40, z: 0 }, b = { x: 40, z: 0 };
  const legacy = addCityStreets(emptyCity(), curveStreet({ a, b }, [{ x: 0, z: 18 }]));
  const recovered = recoverCityCurve(legacy, legacy.streets[Math.floor(legacy.streets.length / 2)]);
  assert.ok(recovered);
  assert.deepEqual(recovered.a, a);
  assert.deepEqual(recovered.b, b);
  assert.equal(recovered.edges.length, legacy.streets.length);
});

test('roundabout markings form an editable dashed ring and a chosen street radius creates a tangent arc', async () => {
  const { cityMarkings, markingPieces, changeCityMarking } = await server.ssrLoadModule('/src/client/roads/CityStreetNetwork.ts');
  const { curveStreet, cityCurveRadius } = await server.ssrLoadModule('/src/client/roads/CityStreetEdits.ts');
  const city = addRoundabout(emptyCity(), { x: 10, z: 10 }, 12);
  const [ring] = cityMarkings(city);
  assert.equal(ring.kind, 'dashed');
  const pieces = markingPieces(ring);
  assert.ok(pieces.length > 20);
  assert.ok(pieces.every(p => Math.abs(Math.hypot(p.x - 10, p.z - 10) - 12) < 0.02));
  const edited = changeCityMarking(city, ring.id, { ...ring, id: 'manual-ring', color: '#ffcc00', dashSpacing: 8 });
  assert.deepEqual(cityMarkings(edited).map(mark => mark.color), ['#ffcc00']);
  assert.equal(cityMarkings(changeCityMarking(city, ring.id)).length, 0);
  const street = { a: { x: -30, z: 0 }, b: { x: 0, z: 30 } };
  const point = { x: 0, z: 0, radius: 8 };
  const curve = cityCurveRadius(street.a, point, street.b);
  near(curve.radius, 8);
  const segments = curveStreet(street, [point]);
  assert.deepEqual(segments[0].a, street.a);
  assert.deepEqual(segments.at(-1).b, street.b);
  for (const segment of segments.slice(0, -1)) near(Math.hypot(segment.b.x - curve.center.x, segment.b.z - curve.center.z), 8);
});

test('a radius bends ordinary lines and pedestrian markings into the same render pieces used by the editor', async () => {
  const { markingPieces } = await server.ssrLoadModule('/src/client/roads/CityStreetNetwork.ts');
  const mark = { id: 'road-mark', kind: 'solid', x: 0, z: 0, angle: 0, length: 10, width: 0.2, color: '#ffffff' };
  assert.equal(markingPieces(mark).length, 1);
  const bend = markingPieces({ ...mark, bendRadius: 8 });
  assert.ok(bend.length > 1);
  assert.ok(bend[0].z > 0.5);
  near(bend[0].z, bend.at(-1).z);
  const crossing = markingPieces({ ...mark, kind: 'crossing', width: 4, bendRadius: -8 });
  assert.ok(crossing.length > bend.length);
  assert.ok(crossing.every(piece => Number.isFinite(piece.x) && Number.isFinite(piece.z)));
});

test('a painted path keeps separate corner radii, preserves dash spacing, and survives a map reload', async () => {
  const { markingPieces } = await server.ssrLoadModule('/src/client/roads/CityStreetNetwork.ts');
  const { markPointRadius } = await server.ssrLoadModule('/src/client/roads/CityMarkingPath.ts');
  const path = [{ x: -20, z: 0 }, { x: -5, z: 5, radius: 2 }, { x: 6, z: -4, radius: 3 }, { x: 20, z: 0 }];
  const mark = { id: 'path-paint', kind: 'dashed', x: 0, z: 0, angle: 0, length: 40, width: 0.2,
    color: '#ffffff', path, dashSpacing: 5 };
  near(markPointRadius(path, 1).radius, 2);
  near(markPointRadius(path, 2).radius, 3);
  const pieces = markingPieces(mark);
  assert.ok(pieces.some(piece => piece.z > 3));
  assert.ok(pieces.some(piece => piece.z < -2));
  const paintLength = pieces.reduce((sum, piece) => sum + piece.length, 0);
  assert.ok(paintLength > 20 && paintLength < 32);
  const { game, road, world } = fixture();
  try {
    road.updateRoad({ city: { ...emptyCity(), markings: [mark] }, points: [] });
    loadMap.call(game, snapshot(game));
    assert.deepEqual(roadIn(game).roadSettings.city.markings[0], mark);
  } finally { world.free(); }
});

test('the painted arrow has a filled head joined to its shaft and follows the edited dimensions', async () => {
  const { buildCityPaint } = await server.ssrLoadModule('/src/client/roads/CityStreetGeometry.ts');
  const { markingPieces, pointInMarkOutline } = await server.ssrLoadModule('/src/client/roads/CityStreetNetwork.ts');
  const mark = { id: 'arrow', kind: 'arrow', x: 10, z: 20, angle: Math.PI / 2,
    length: 4, width: 2, color: '#ffffff' };
  const [piece] = markingPieces(mark);
  const xs = piece.outline.map(point => point.x);
  const zs = piece.outline.map(point => point.z);
  near(Math.max(...xs) - Math.min(...xs), 2);
  near(Math.max(...zs) - Math.min(...zs), 4);
  assert.ok(pointInMarkOutline({ x: 10, z: 21.5 }, piece.outline));
  assert.ok(pointInMarkOutline({ x: 10, z: 19 }, piece.outline));
  assert.equal(pointInMarkOutline({ x: 10.7, z: 19 }, piece.outline), false);
  const geometry = buildCityPaint({ ...emptyCity(), markings: [mark] });
  const material = new THREE.MeshBasicMaterial();
  const mesh = new THREE.Mesh(geometry, material);
  const hits = new THREE.Raycaster(new THREE.Vector3(10, 2, 21.5), new THREE.Vector3(0, -1, 0));
  assert.ok(hits.intersectObject(mesh).length > 0);
  geometry.dispose();
  material.dispose();
});

test('road gates sit on the banked deck, follow transforms and retain a manual signal across count changes', async t => {
  const { linkedPoints, roadGates, roadGateFrame } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const { game, road, world } = fixture();
  t.after(() => world.free());
  game._loadSingleMapObject = _loadSingleMapObject.bind(game);
  game.regenerateObjectPhysics = regenerateObjectPhysics.bind(game);
  const config = { enabled: true, count: 3, margin: 0.7, manual: [{ id: 'custom', u: 0.25 }] };
  road.updateRoad({ checkpoints: config, width: 14, banking: 18,
    heightPoints: [{ distanceNorm: 0, height: 2 }, { distanceNorm: 1, height: 8 }] });
  const id = road.userData.uuid;
  const points = () => linkedPoints(game.sceneManager.scene, id).sort((a, b) =>
    a.userData.logicProperties.checkpointOrder - b.userData.logicProperties.checkpointOrder);
  const manual = points()[1];
  assert.equal(manual.userData.logicProperties.roadSlot, 'manual-custom');
  manual.userData.logicProperties.pointSignal = 'bono';
  manual.userData.logicProperties.name = 'Puente';
  road.setWorldRotation(0.4, 1.2, -0.2);
  road.setWorldPosition(91, 24, -53);
  const gates = roadGates(road.roadSettings, road.geometry.userData.roadLength);
  assert.deepEqual(gates.map(g => g.u), [0, 0.25, 0.5, 1]);
  points().forEach((p, index) => {
    const frame = roadGateFrame(road, gates[index].u);
    const bottom = new THREE.Vector3(0, -1.5, 0).applyQuaternion(p.quaternion).add(p.position);
    near(bottom.distanceTo(road.localToWorld(frame.center)), 0);
    const collider = p.userData.rigidBody.collider(0);
    assert.ok(collider.isSensor());
    near(collider.halfExtents().x, 7.7);
    near(p.position.distanceTo(collider.translation()), 0);
    const q = collider.rotation();
    near(Math.abs(p.quaternion.dot(new THREE.Quaternion(q.x, q.y, q.z, q.w))), 1);
  });
  road.updateRoad({ checkpoints: { ...config, count: 5 }, width: 18 });
  assert.equal(points().length, 5, 'coincident manual control replaces the automatic one');
  assert.equal(points()[1], manual);
  near(manual.userData.rigidBody.collider(0).halfExtents().x, 9.7);
  for (const p of points()) p.userData.logicProperties.lapsToWin = 4;
  road.updateRoad({ checkpoints: { ...config, enabled: false } });
  assert.equal(points().length, 0);
  loadMap.call(game, snapshot(game));
  const restored = roadIn(game);
  restored.updateRoad({ checkpoints: { ...restored.roadSettings.checkpoints, enabled: true } });
  assert.equal(points().length, 4);
  assert.equal(points()[1].userData.uuid, manual.userData.uuid);
  assert.equal(points()[1].userData.logicProperties.name, 'Puente');
  assert.equal(points()[1].userData.logicProperties.pointSignal, 'bono');
  assert.ok(points().every(p => p.userData.logicProperties.lapsToWin === 4));
  restored.updateRoad({ checkpoints: null });
  assert.equal(points().length, 0);
});

test('closed track gates use the finish stripe first and leave other circuits alone', async t => {
  const { linkedPoints, roadGates } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const { game, road, world } = fixture();
  t.after(() => world.free());
  game._loadSingleMapObject = _loadSingleMapObject.bind(game);
  game.regenerateObjectPhysics = regenerateObjectPhysics.bind(game);
  const config = { enabled: true, count: 4, margin: 0.5, manual: [{ id: 'extra', u: 0.625 }] };
  road.updateRoad({ ...getDefaultRoadSettings(), closed: true, checkpoints: config, hasFinishLine: true, finishLineDistanceNorm: 0.25 });
  const slots = roadGates(road.roadSettings, road.geometry.userData.roadLength);
  assert.deepEqual(slots.map(s => s.u), [0.25, 0.5, 0.625, 0.75, 0]);
  const second = new RoadTrackObject({ ...road.roadSettings }, game);
  game.sceneManager.scene.add(second);
  second.syncTransformFromMesh();
  const points = r => linkedPoints(game.sceneManager.scene, r.userData.uuid);
  assert.equal(points(road).length, 5);
  assert.equal(points(second).length, 5);
  assert.notEqual(points(road)[0].userData.logicProperties.circuitId, points(second)[0].userData.logicProperties.circuitId);
  game.deleteObjectByUuid(road.userData.uuid);
  assert.equal(points(road).length, 0);
  assert.equal(points(second).length, 5);
});

test('recovery warns only beyond the track, cancels on return, and catches falls without replaying checkpoint signals', async t => {
  const { CheckpointSystem } = await server.ssrLoadModule('/src/client/checkpoints/CheckpointSystem.ts');
  const { recoverySettings } = await server.ssrLoadModule('/src/client/checkpoints/RecoverySettings.ts');
  const { linkedPoints } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const { game, road, world } = fixture();
  t.after(() => world.free());
  game._loadSingleMapObject = _loadSingleMapObject.bind(game);
  game.regenerateObjectPhysics = regenerateObjectPhysics.bind(game);
  game.resolveObject3D = id => game.sceneManager.scene.children.find(o => o.userData.uuid === id);
  const log = [], signals = [];
  game.hud = { showRaceNotice(card) { log.push(card?.title); } };
  game.emitSignal = id => signals.push(id);
  game.gameMode = 'play';
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.35).setTranslation(0, 0.85, 0), body);
  game.character = { rigidBody: body, collider, getPosition: () => new THREE.Vector3().copy(body.translation()) };
  const system = game.checkpointSystem = new CheckpointSystem(game);
  road.updateRoad({ checkpoints: { enabled: true, count: 3, margin: 0.5, manual: [] } });
  const points = linkedPoints(game.sceneManager.scene, road.userData.uuid);
  const config = recoverySettings({ enabled: true, duration: 2, helper: false, warning: 1, distance: 10, delay: 3, drop: 4 });
  points.forEach(point => point.userData.logicProperties.recovery = config);
  const tick = (dt, pos) => {
    if (pos) body.setTranslation(pos, true);
    world.propagateModifiedBodyPositionsToColliders();
    const active = system.recovery.update(dt, system.testing);
    system.update(dt);
    return active;
  };
  assert.equal(tick(0.1, { x: 90, y: 0, z: 0 }), false, 'unrelated spawns are not rescued');
  tick(0.01, { x: 10, y: 0.5, z: 20 });
  tick(0.01, { x: 10, y: 0.5, z: 40 });
  assert.equal(signals.length, 2);
  assert.equal(tick(0.1, { x: 18, y: 0.5, z: 40 }), false);
  assert.equal(log.at(-1), 'Regresa a la pista');
  assert.equal(tick(1, { x: 10, y: 0.5, z: 46 }), false);
  assert.equal(log.at(-1), undefined);
  assert.equal(tick(0.1, { x: 10, y: -8, z: 46 }), true);
  assert.ok(collider.isSensor());
  tick(1);
  assert.ok(body.translation().y > 3);
  tick(1);
  assert.equal(system.recovery.active, false);
  assert.equal(collider.isSensor(), false);
  near(body.translation().z, 40);
  tick(0.05);
  assert.equal(signals.length, 2);
  assert.equal(system.standings(points)[0].laps, 0);
  tick(4);
  assert.equal(tick(0.05, { x: 32, y: 1, z: 40 }), true);
  system.clear();
  assert.equal(collider.isSensor(), false);
  assert.equal(system.recovery.active, false);
});

test('one automatic road gate starts at zero and a closed course follows a relocated start stripe', async () => {
  const { roadGates } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const settings = { ...getDefaultRoadSettings(), checkpoints: { enabled: true, count: 1, manual: [], margin: 0.5 } };
  assert.equal(roadGates({ ...settings, closed: false }, 100)[0].u, 0);
  assert.equal(roadGates(settings, 100)[0].u, 0);
  const cfg = { ...settings, hasFinishLine: true, finishLineDistanceNorm: 0.8, checkpoints: { ...settings.checkpoints, count: 4 } };
  near(roadGates(cfg, 100)[0].u, 0.8);
});

test('vertical loop separates the feet, preserves road width and collider and joins the exit slope', async t => {
  const { checkLoops, newRoadLoop, loopPath } = await server.ssrLoadModule('/src/client/roads/RoadLoops.ts');
  const { roadGateFrame } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const { trackDistance } = await server.ssrLoadModule('/src/client/checkpoints/CircuitRecovery.ts');
  const { world, road } = fixture();
  t.after(() => world.free());
  const loop = { ...newRoadLoop(10, 0.5), radius: 15, rise: 4, exit: 30 };
  const settings = { ...getDefaultRoadSettings(), closed: false, width: 10,
    points: [{ x: -80, y: 0, z: 0 }, { x: 80, y: 0, z: 0 }], loops: [loop] };
  assert.equal(checkLoops(settings), '');
  for (const change of [{radius: 3}, { u: 0.01 }, {rise: 20}, {exit: 1}])
    assert.ok(checkLoops({ ...settings, loops: [{ ...loop, ...change }] }));
  assert.ok(checkLoops({ ...settings, loops: [loop, { ...loop, u: 0.6 }] }));
  road.updateRoad(settings);
  world.step();
  const path = loopPath(settings), span = path.spans[0];
  const at = t => roadGateFrame(road, (span.start + (span.end - span.start) * t) / path.length);
  near(at(1).center.y - at(0).center.y, 4, 0.01);
  near(at(1).center.z - at(0).center.z, 11.5, 0.01);
  assert.ok(at(0.5).up.y < -0.99);
  for (let i = 0; i <= 100; i++) {
    const frame = at(i / 100);
    near(frame.width, 10, 0.01);
    const up = frame.up.clone().applyQuaternion(road.quaternion);
    const above = road.localToWorld(frame.center.clone()).addScaledVector(up, 0.7);
    const d = trackDistance(road, above);
    near(d.altitude, 0.7, 0.03); near(d.outside, 0, 0.04);
    const hit = world.castRay(new RAPIER.Ray(above, up.negate()), 1, true);
    assert.ok(hit); near(hit.timeOfImpact, 0.7, 0.03);
  }
  near(roadGateFrame(road, (span.end + loop.exit) / path.length).center.y, 0, 0.001);
});

test('motorcycle drives through the vertical loop under throttle with real wheel contacts', async t => {
  const { newRoadLoop } = await server.ssrLoadModule('/src/client/roads/RoadLoops.ts');
  const { MotorbikePhysics, motorbikeCollider } = await server.ssrLoadModule('/src/client/vehicles/MotorbikePhysics.ts');
  const { world, road } = fixture();
  const physics = new MotorbikePhysics(world);
  t.after(() => { physics.dispose(); world.free(); });
  const loop = { ...newRoadLoop(10, 0.5), rise: 3, exit: 30 };
  road.updateRoad({ ...getDefaultRoadSettings(), closed: false, width: 10, loops: [loop],
    points: [{ x: 0, y: 0, z: 80 }, { x: 0, y: 0, z: -80 }], worldPosition: {x:0,y:0,z:0} });
  road.setWorldPosition(20, 0, 0);
  const bike = new THREE.Object3D(), size = {x:0.85,y:1.25,z:2.4};
  bike.position.set(20, 0.66, 35);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...bike.position.toArray()));
  world.createCollider(motorbikeCollider(size), body);
  bike.userData = { rigidBody: body, originalScale: size, logicProperties: {} };
  world.step();
  let inverted = false, top = 0, speed = 22, vy = 0;
  for (let i = 0; i < 540 && bike.position.z > -39; i++) {
    const result = physics.step(bike, Math.min(22, speed + 9/60), vy, 1/60, undefined, { accelerating: true });
    speed = result.speed; vy = result.verticalSpeed;
    world.step();
    if (result.grounded && new THREE.Vector3(0,1,0).applyQuaternion(bike.quaternion).y < -0.98) inverted = true;
    top = Math.max(top, bike.position.y);
  }
  assert.ok(inverted && top > 21);
  assert.ok(bike.position.z < -38 && Math.abs(bike.position.x - 20) < 2 && bike.position.y > 0);
});

test('rescue from an inverted loop gate lands upright on the approach', async t => {
  const { game, world, road } = fixture();
  t.after(() => world.free());
  const { CircuitRecovery } = await server.ssrLoadModule('/src/client/checkpoints/CircuitRecovery.ts');
  const { newRoadLoop } = await server.ssrLoadModule('/src/client/roads/RoadLoops.ts');
  const { linkedPoints } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  game._loadSingleMapObject = _loadSingleMapObject.bind(game);
  game.resolveObject3D = id => game.sceneManager.scene.children.find(o => o.userData.uuid === id);
  game.gameMode = 'play';
  const loop = newRoadLoop(10, 0.5);
  road.updateRoad({ closed: false, width: 10, loops: [loop], worldPosition: { x: 15, y: 1, z: 0 },
    points: [{ x: -80, y: 0, z: 0 }, { x: 80, y: 0, z: 0 }],
    checkpoints: { enabled: true, count: 3, margin: 0.5, manual: [] } });
  const points = linkedPoints(game.sceneManager.scene, road.userData.uuid);
  const gate = points.find(p => p.userData.logicProperties.checkpointOrder === 2);
  assert.ok(new THREE.Vector3(0,1,0).applyQuaternion(gate.quaternion).y < -0.99);
  for (const p of points) p.userData.logicProperties.recovery = { enabled: true, helper: false, duration: 1 };
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(15,-10,0));
  const collider = world.createCollider(RAPIER.ColliderDesc.ball(0.35), body);
  game.character = { rigidBody: body, collider, getPosition: () => new THREE.Vector3().copy(body.translation()) };
  const rescue = new CircuitRecovery(game);
  rescue.passed(gate);
  assert.ok(rescue.update(1, new Set()));
  near(body.translation().x, 15 - loop.entry, 0.05);
  near(body.translation().y, 1.22, 0.05);
  near(body.translation().z, 0, 0.05);
  assert.equal(collider.isSensor(), false);
});

async function driveSection(t, angle, steer = () => 0, startX = 0, useLoop = false, releaseAt = Infinity) {
  const { newRoadLoop } = await server.ssrLoadModule('/src/client/roads/RoadLoops.ts');
  const { MotorbikePhysics, motorbikeCollider } = await server.ssrLoadModule('/src/client/vehicles/MotorbikePhysics.ts');
  const { world, road } = fixture();
  const physics = new MotorbikePhysics(world);
  t.after(() => { physics.dispose(); world.free(); });
  const settings = { ...getDefaultRoadSettings(), closed: false, width: 10,
    points: [{ x: 0, y: 0, z: 120 }, { x: 0, y: 0, z: -120 }], worldPosition: {x:0,y:0,z:0},
    banks: useLoop ? [] : [{ id: 'A', start: 0.1, end: 0.9, angle, hold: 0.3, assist: true, lift: true }],
    loops: useLoop ? [newRoadLoop(10,0.5)] : [] };
  const plan = planRoad(settings);
  assert.ok(plan.ok, plan.message);
  road.updateRoad(plan.settings);
  const bike = new THREE.Object3D(), size = {x:0.85,y:1.25,z:2.4};
  bike.position.set(startX, 0.66, useLoop ? 32 : 104);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...bike.position.toArray()));
  world.createCollider(motorbikeCollider(size), body);
  bike.userData = { rigidBody: body, originalScale: size, logicProperties: {} };
  world.step();
  let speed = 22, vy = 0;
  const samples = [];
  for (let i = 0; i < 780 && bike.position.z > (useLoop ? -30 : -102); i++) {
    const input = steer(i);
    const result = physics.step(bike, Math.min(22,speed+9/60), vy, 1/60, undefined,
      { accelerating: i < releaseAt, steering: input, yawRate: input * 2 });
    speed = result.speed; vy = result.verticalSpeed;
    world.step();
    const up = new THREE.Vector3(0,1,0).applyQuaternion(bike.quaternion);
    samples.push({ ...xyz(bike.position), up: up.y, speed, grounded: result.grounded });
    if (bike.position.y < -2) break;
  }
  return samples;
}

test('assisted motorcycle follows a wall, inverted section and axial roll and returns upright', async t => {
  for (const angle of [90,180,360,720,-360]) {
    const samples = await driveSection(t, angle);
    const minimum = Math.min(...samples.map(p => p.up));
    assert.ok(angle === 90 ? Math.abs(minimum) < 0.02 : minimum < -0.98);
    assert.ok(samples.every(p => p.grounded));
    assert.ok(samples.at(-1).z < -101 && samples.at(-1).up > 0.99);
    near(samples.at(-1).x, 0, 0.4);
  }
});

test('steering can change lanes, keep an offset and ride the outer edges with throttle', async t => {
  for (const sign of [1,-1]) {
    const samples = await driveSection(t, 0, i => i < 30 || i > 490 ? 0 : i < 90 ? sign : i < 160 ? 0 : -sign);
    assert.ok(samples[89].x * sign < -3.5);
    near(samples[159].x, samples[89].x, 0.1);
    assert.ok(samples[400].x * sign > 3.5);
    assert.ok(samples.every(p => Math.abs(p.x) < 4.6 && p.grounded));
    const loop = await driveSection(t, 0, i => i > 55 && i < 90 ? sign : 0, 0, true);
    const edge = await driveSection(t, 0, i => i > 50 && i < 300 ? sign : 0, 0, true);
    const roll = await driveSection(t, 360, i => i > 40 && i < 450 ? sign : 0);
    for (const path of [loop, edge, roll]) {
      assert.ok(path.every(p => p.grounded));
      assert.ok(path.some(p => p.up < -0.95));
      assert.ok(path.at(-1).x * sign < -2 && Math.abs(path.at(-1).x) < 4.6);
    }
  }
  const released = await driveSection(t, 0, i => i > 30 ? 1 : 0, 0, false, 110);
  assert.ok(released.some(p => !p.grounded && p.x < -5), 'lifting throttle releases the edge assistance');
});

test('local banking preserves full turns, flat transitions and global tilt outside the selection', async () => {
  const { bankAt, checkBanks } = await server.ssrLoadModule('/src/client/roads/RoadBanking.ts');
  const a = { id: 'wall', start: 0.1, end: 0.45, angle: -90, hold: 0.3, lift: true, assist: true };
  const b = { ...a, id: 'twist', start: 0.5, end: 0.95, angle: 365 };
  const settings = { ...getDefaultRoadSettings(), banking: 10, banks: [a,b] };
  assert.equal(checkBanks(settings,400), '');
  near(bankAt(0.05,settings).degrees,10);
  near(bankAt(0.25,settings).degrees,-90);
  near(bankAt(0.85,settings).degrees,365);
  near(bankAt(0.95,settings).degrees,370);
  near(bankAt(0.96,settings).degrees,10);
  assert.ok(checkBanks({ ...settings, banks: [a,{...b,start:0.4}] },400));
  assert.ok(checkBanks(settings,30));
  assert.ok(checkBanks({ ...settings, loops:[{ u:0.48,entry:25,exit:25 }] },400));
  for (const u of [a.start,a.end,b.start,b.end]) {
    near(bankAt(u,settings).height,0);
    near(bankAt(u,settings).slope,0);
  }
});

test('inverted checkpoint, barriers and Rapier deck use the same local surface frame', async t => {
  const { roadGateFrame, linkedPoints } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const { game, road, world } = fixture();
  t.after(() => world.free());
  game._loadSingleMapObject = _loadSingleMapObject.bind(game);
  const settings = { ...getDefaultRoadSettings(), width: 10, closed: false,
    points: [{ x: -100, y: 0, z: 0 }, { x: 100, y: 0, z: 0 }],
    banks: [{ id:'roll', start:0.1, end:0.9, angle:180, hold:0.3, lift:true, assist:true }],
    structures: { support:'wall', barriers:true },
    checkpoints: {enabled:true, count:3, manual:[], margin:0.5} };
  road.updateRoad(settings);
  world.step();
  const gate = linkedPoints(game.sceneManager.scene,road.userData.uuid).find(p=>p.userData.logicProperties.checkpointOrder===2);
  assert.ok(new THREE.Vector3(0,1,0).applyQuaternion(gate.quaternion).y < -0.999);
  const frame = roadGateFrame(road,0.5);
  near(frame.width,10);
  assert.ok(frame.up.y < -0.999);
  const center = road.localToWorld(frame.center.clone());
  near(center.y-gate.position.y, gate.userData.originalScale.y / 2);
  assert.ok(road.children.some(c => c.userData.roadStructure === 'barrier'));
  const hit = world.castRay(new RAPIER.Ray(center.clone().addScaledVector(frame.up,1),frame.up.clone().negate()), 2, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
  near(hit.timeOfImpact,1,0.01);
});

const largeCircuit = () => ({
  pathVersion: 1, closed: true, width: 12, worldPosition: { x: 0, y: 0.25, z: 0 },
  points: Array.from({ length: 48 }, (_, i) => {
    const a = i * Math.PI / 24;
    return { x: 240 * Math.cos(a), y: 0, z: 240 * Math.sin(a) };
  }),
  banks: [{ id: 'spin', start: 0.01, end: 0.11, angle: 360, hold: 0.3, lift: true, assist: true }]
});

test('road sectors share the full surface and preserve transformed picks, seams and remote physics', async t => {
  const { world, road, game } = fixture();
  t.after(() => world.free());
  const { roadGateFrame } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const { updateSubsurface } = await server.ssrLoadModule('/src/client/fx/SubsurfaceMaterial.ts');
  road.updateRoad(largeCircuit());
  road.setWorldPosition(39, 20, -23);
  road.setWorldRotation(0.14, 1.34, -0.1);
  world.step();
  const views = road.children.filter(o => o.userData.isRoadSector);
  assert.ok(views.length > 10);
  const geometry = road.geometry;
  assert.equal(views.reduce((sum,v) => sum + v.geometry.index.count, 0), geometry.index.count);
  road.userData.textureSettings.subsurface = { enabled: true };
  updateSubsurface(game.sceneManager.scene);
  for (const view of views) {
    assert.equal(view.material, road.material);
    for (const key of ['position','normal','uv']) assert.equal(view.geometry.attributes[key], geometry.attributes[key]);
    const p = new THREE.Vector3();
    for (const index of view.geometry.index.array) {
      p.fromBufferAttribute(geometry.attributes.position, index);
      assert.ok(view.geometry.boundingBox.containsPoint(p));
    }
  }
  const full = new THREE.Mesh(geometry.clone(), road.material);
  full.geometry.setDrawRange(0, Infinity);
  full.matrixWorld.copy(road.matrixWorld);
  for (const u of [0, 0.035, 0.06, 0.11, 0.326, 0.51, 0.75, 0.993]) {
    const f = roadGateFrame(road, u);
    const origin = f.center.addScaledVector(f.up, 1).addScaledVector(f.across, 0.37).applyMatrix4(road.matrixWorld);
    const dir = f.up.negate().applyQuaternion(road.quaternion);
    const ray = new THREE.Raycaster(origin, dir, 0.05, 2);
    const expected = ray.intersectObject(full, false);
    assert.ok(expected.length);
    for (const recursive of [false,true]) {
      const hits = ray.intersectObject(road, recursive);
      assert.deepEqual(hits.map(h => [h.faceIndex,h.distance,h.uv]), expected.map(h => [h.faceIndex,h.distance,h.uv]));
      assert.ok(hits.every(h => h.object === road));
    }
    near(world.castRay(new RAPIER.Ray(origin, dir), 2, true).timeOfImpact, expected[0].distance, 0.001);
    ray.far = 0.5;
    assert.equal(ray.intersectObject(road).length, 0);
    assert.equal(geometry.drawRange.count, 0);
  }
  let disposed = 0;
  for (const view of views) view.geometry.addEventListener('dispose', () => disposed++);
  road.updateRoad({ points: [{ x:0,y:0,z:0 }, { x:0,y:0,z:12 }], banks:[], closed:false });
  assert.equal(disposed,views.length);
  assert.ok(views.every(v => !v.parent));
  assert.equal(road.raycast, THREE.Mesh.prototype.raycast);
  assertAligned(road,world);
  full.geometry.dispose();
  road.dispose();
});

test('collision overlay caches actual road faces, follows a moved body and releases replaced sectors', async t => {
  const { setupDebugRender, updateDebugRender } = await server.ssrLoadModule('/src/client/core/GameLoop.ts');
  const { game, world, road } = fixture();
  t.after(() => world.free());
  road.updateRoad(largeCircuit());
  world.createCollider(RAPIER.ColliderDesc.ball(0.3));
  world.step();
  setupDebugRender.call(game);
  game.debugEnabled = true;
  updateDebugRender.call(game);
  const debug = game.debugMesh;
  const overlay = debug.children[0];
  const collider = road.userData.rigidBody.collider(0);
  assert.ok(overlay.children.length > 10);
  assert.equal(overlay.children.reduce((sum,line) => sum + line.geometry.index.count,0),collider.indices().length * 2);
  assert.ok(debug.geometry.drawRange.count > 0 && debug.geometry.drawRange.count < 1000);
  const dynamic = debug.geometry.attributes.position;
  road.setWorldPosition(18,3,16);
  road.setWorldRotation(0,0.51,0);
  world.step();
  updateDebugRender.call(game);
  assert.equal(debug.children[0],overlay);
  assert.equal(debug.geometry.attributes.position,dynamic);
  near(overlay.position.distanceTo(road.position),0);
  near(overlay.quaternion.dot(road.quaternion),1);
  let released = false;
  overlay.children[0].geometry.addEventListener('dispose', () => released = true);
  road.updateRoad({ banks: [] });
  updateDebugRender.call(game);
  assert.ok(released);
  assert.equal(debug.children.length,1);
  game.debugEnabled = false;
  updateDebugRender.call(game);
  assert.equal(debug.children.length,0);
  road.dispose();
});

test('motorbike damage queries the existing road collider with the controller margin', async t => {
  const { VehicleDurability } = await server.ssrLoadModule('/src/client/vehicles/VehicleDurability.ts');
  const { game, world, road } = fixture();
  t.after(() => world.free());
  road.updateRoad(largeCircuit());
  Object.assign(road.userData.logicProperties, { enableDamage:true, damage:7, damageCooldown:1 });
  const bike = new THREE.Object3D();
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.45,0.5,1),body);
  bike.userData = { rigidBody:body, logicProperties:{ durabilityEnabled:true, durability:100, maxDurability:100 } };
  world.step();
  const damage = new VehicleDurability(game);
  const col = road.userData.rigidBody.collider(0);
  Object.defineProperty(col,'shape',{ get: () => assert.fail('must not recreate a trimesh to check contact') });
  bike.position.set(-240, 0.85, 0);
  damage.update([bike],1);
  assert.equal(bike.userData.logicProperties.durability,100);
  bike.position.y = 0.79;
  damage.update([bike],1);
  assert.equal(bike.userData.logicProperties.durability,93);
  damage.update([bike],0.1);
  assert.equal(bike.userData.logicProperties.durability,93);
  road.dispose();
});

test('a 500 m city keeps road and unindexed paint picks on their original objects', t => {
  const { road, world } = fixture();
  t.after(() => world.free());
  const city = addCityStreets(emptyCity(), cityGrid({x:-250,z:-250}, 50, 10, 10));
  road.updateRoad({city, closed:false, points:[], worldPosition:{x:0,y:1,z:0}});
  const paint = road.children.find(o => o.name === 'Marcas viales');
  assert.ok(!paint.geometry.index);
  for (const mesh of [road,paint]) {
    const views = mesh.children.filter(o => o.userData.isRoadSector);
    assert.ok(views.length > 5);
    assert.equal(views.reduce((n,v) => n + v.geometry.index.count,0),
      mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count);
    for (const view of views) assert.equal(view.geometry.attributes.color,mesh.geometry.attributes.color);
    const full = new THREE.Mesh(mesh.geometry.clone(),mesh.material);
    full.geometry.setDrawRange(0,Infinity);
    full.matrixWorld.copy(mesh.matrixWorld);
    const target = new THREE.Vector3();
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,views[0].geometry.index.getX(i));
      target.addScaledVector(p,1/3);
    }
    target.applyMatrix4(mesh.matrixWorld);
    const ray = new THREE.Raycaster(target.add(new THREE.Vector3(0,1,0)),new THREE.Vector3(0,-1,0));
    const expected = ray.intersectObject(full);
    assert.ok(expected.length);
    const hits = ray.intersectObject(mesh,false);
    assert.equal(hits[0].object,mesh);
    assert.deepEqual(hits.map(h=>h.faceIndex),expected.map(h=>h.faceIndex));
    full.geometry.dispose();
  }
  road.dispose();
});

test('W assistance is local to enabled banks and loop approaches even in legacy edge-protected maps', async t => {
  const { loopHeading } = await server.ssrLoadModule('/src/client/roads/LoopAssist.ts');
  const { roadGateFrame } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const { newRoadLoop } = await server.ssrLoadModule('/src/client/roads/RoadLoops.ts');
  const { road, world } = fixture();
  t.after(()=>world.free());
  const bank = {id:'on', start:0.1, end:0.25, angle:30, hold:0.3, lift:true, assist:true};
  const loop = newRoadLoop(10,0.5);
  road.updateRoad({closed:false,width:10,edgeAssist:true,worldPosition:{x:20,y:2,z:-30},worldRotation:{x:0,y:0.7,z:0},
    points:[{x:0,y:0,z:200},{x:0,y:0,z:-200}],loops:[loop],
    banks:[bank,{...bank,id:'off',start:0.7,end:0.85,assist:false}]});
  const guide = distance => {
    const frame = roadGateFrame(road, distance/road.geometry.userData.roadLength);
    const at = road.localToWorld(frame.center.addScaledVector(frame.across,4.15).addScaledVector(frame.up,0.65));
    const q = road.quaternion.clone().multiply(frame.rotation);
    return loopHeading(road.userData.rigidBody.collider(0),at,new THREE.Vector3(0,1,0).applyQuaternion(q),
      new THREE.Vector3(0,0,-1).applyQuaternion(q),22,-1,0.85);
  };
  const span = road.geometry.userData.loopSpans[0];
  for (const d of [12,39.95,100.05,span.start-loop.entry-0.05,span.end+loop.exit+0.05,span.end+110]) {
    assert.equal(guide(d),undefined,'manual at '+d);
  }
  for (const d of [50,82,span.start-5,(span.start+span.end)/2,span.end+5]) {
    assert.ok(guide(d)?.assisted,'assisted at '+d);
  }
  road.updateRoad({loops:[{...loop,assist:false}],banks:[{...bank,assist:false}]});
  assert.equal(guide(60),undefined);
  assert.equal(guide(span.start+10),undefined);
});

test('start grid respects loop distance, rotated roads and open track beginnings', async t => {
  const { roadTestPose, enterRoadTest } = await server.ssrLoadModule('/src/client/roads/RoadCircuitTest.ts');
  const { newRoadLoop } = await server.ssrLoadModule('/src/client/roads/RoadLoops.ts');
  const { roadGateFrame } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const { game, road, world } = fixture();
  game._loadSingleMapObject = _loadSingleMapObject.bind(game);
  game.regenerateObjectPhysics = regenerateObjectPhysics.bind(game);
  assert.equal(roadTestPose(road,0,1),undefined);
  road.updateRoad({checkpoints:{enabled:true,count:3,margin:0.5,manual:[]}});
  t.after(()=>world.free());
  const open = roadTestPose(road,0,1);
  near(open.position.z,17.75,0.01);
  near(open.position.x,10,0.01);
  enterRoadTest({ gameMode:'play', resolveObject3D(){assert.fail('play mode must ignore test messages');} },
    {roadId:road.userData.uuid,slot:0,count:1});
  const loop = newRoadLoop(10,0.15);
  road.updateRoad({closed:true, points:getDefaultRoadSettings().points,loops:[loop],width:10,hasFinishLine:true,
    finishLineDistanceNorm:0.75,worldRotation:{x:0,y:0.9,z:0},worldPosition:{x:-30,y:20,z:80}});
  const length = road.geometry.userData.roadLength;
  const extra = Math.PI*2*loop.radius;
  const frame = roadGateFrame(road,((length-extra)*0.75+extra-2.25)/length);
  assert.ok(roadTestPose(road,0,1).position.distanceTo(road.localToWorld(frame.center))<0.01);
  const slots = Array.from({length:8},(_,i)=>roadTestPose(road,i,8).position);
  for(const [i,pos] of slots.entries()) assert.ok(slots.slice(i+1).every(other=>pos.distanceTo(other)>1.6));
});

test('race positions follow overtakes between two gates and ignore outside reports in a solo test', async t => {
  const { CheckpointSystem } = await server.ssrLoadModule('/src/client/checkpoints/CheckpointSystem.ts');
  const { linkedPoints } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const { game, road, world } = fixture();
  game._loadSingleMapObject = _loadSingleMapObject.bind(game);
  game.regenerateObjectPhysics = regenerateObjectPhysics.bind(game);
  road.updateRoad({checkpoints:{enabled:true,count:3,manual:[],margin:0.5}});
  const points = linkedPoints(game.sceneManager.scene,road.userData.uuid);
  const start = points[0], id = start.userData.logicProperties.circuitId;
  const me = new THREE.Vector3(10,1,26), peer = new THREE.Vector3(10,1,30);
  const sent = [];
  game.resolveObject3D = id => game.sceneManager.scene.children.find(obj => obj.userData.uuid === id);
  game.character = {getPosition:()=>me};
  game.networkManager = {playerId:'a',remotePlayers:new Map([['b',{playerName:'Ben',currentPosition:peer}]]),
    sendPlayerAction:(kind,data)=>sent.push([kind,data])};
  const system = game.checkpointSystem = new CheckpointSystem(game);
  t.after(()=>{system.clear();world.free();});
  system.toggleTest(id,true,{roadId:road.userData.uuid,testId:'test'});
  const state = sent.at(-1)[1].state;
  state.visited = [start.userData.uuid];
  system.receive('b',{id,testId:'test',editor:true,state:structuredClone(state)});
  const mine = () => system.standings(points)[0];
  assert.equal(mine().position,2);
  const y = mine().marker.y;
  me.z = 35;
  assert.equal(mine().position,1);
  assert.ok(mine().marker.y > y);
  peer.z = 38;
  assert.equal(mine().position,2);
  system.prepareTestTeleport(id);
  const before = sent.length;
  system.toggleTest(id,true,{roadId:road.userData.uuid});
  system.receive('b',{id,testId:'test',editor:true,state});
  assert.equal(system.standings(points).length,1);
  assert.equal(sent.length,before);
});

test('grid uses the first enabled manual control and allows stopping without a phantom crossing', async t=>{
  const { roadTestPose } = await server.ssrLoadModule('/src/client/roads/RoadCircuitTest.ts');
  const { linkedPoints } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const {game,road,world} = fixture();
  t.after(()=>world.free());
  game._loadSingleMapObject = _loadSingleMapObject.bind(game);
  road.updateRoad({checkpoints:{enabled:true,count:0,margin:0.5,manual:[{id:'a',u:0.1},{id:'b',u:0.6}]}});
  const points = linkedPoints(game.sceneManager.scene,road.userData.uuid);
  points[0].userData.logicProperties.checkpointEnabled = false;
  const pose = roadTestPose(road,0,1);
  near(points[1].worldToLocal(pose.position).z,2.25,0.01);
  assert.equal(pose.overhang,0);
});

test('jump lips preserve their authored stations, grade, mesh and real collision across save and removal', async t=>{
  const {game,road,world}=fixture();
  t.after(()=>world.free());
  const {roadGates,roadGateFrame}=await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const j={id:'jump',start:0.407,end:0.623,launch:{rise:2.3,run:12,angle:26},landing:{rise:-0.4,run:11,angle:-8}};
  const settings={...road.roadSettings,jumps:[j]};
  assert.ok(planRoad(settings).ok);
  assert.ok(!planRoad({...settings,jumps:[j,{...j,id:'second'}]}).ok);
  assert.ok(!planRoad({...settings,hasFinishLine:true,finishLineDistanceNorm:0.5}).ok);
  assert.ok(!planRoad({...settings,jumps:[{...j,launch:{...j.launch,rise:18}}]}).ok);
  const gates=roadGates({...settings,checkpoints:{enabled:true,count:3,manual:[],margin:0.5}},40);
  assert.equal(gates.length,3);
  assert.ok(gates.every(g=>g.u<j.start || g.u>j.end));
  road.updateRoad(settings);
  const check=track=>{
    world.step();
    const {roadLength:length}=track.geometry.userData;
    const cast=u=>world.castRay(new RAPIER.Ray({x:10,y:12,z:20+40*u},{x:0,y:-1,z:0}),30,true);
    assert.equal(cast(0.52),null);
    assert.ok(cast(j.start-0.01) && cast(j.end+0.01));
    assert.equal(new THREE.Raycaster(new THREE.Vector3(10,15,40),new THREE.Vector3(0,-1,0)).intersectObject(track,true).length,0);
    for (const [u,tip] of [[j.start,j.launch],[j.end,j.landing]]) {
      const h=evaluateRoadHeight(u,track.roadSettings,length);
      near(h.height,tip.rise);
      near(Math.atan(h.slope/length)*180/Math.PI,tip.angle);
      const frame=roadGateFrame(track,u);
      near(track.localToWorld(frame.center.clone()).z,20+40*u,0.002);
      near(frame.center.y,tip.rise);
    }
  };
  check(road);
  loadMap.call(game,snapshot(game));
  const loaded=roadIn(game);
  assert.deepEqual(loaded.roadSettings.jumps,[j]);
  check(loaded);
  loaded.updateRoad({jumps:[]});
  world.step();
  assert.ok(world.castRay(new RAPIER.Ray({x:10,y:10,z:40},{x:0,y:-1,z:0}),20,true));
});

test('motorcycle leaves the launch ramp, flies over empty space and lands on the receiving road',async t=>{
  const { MotorbikePhysics, motorbikeCollider } = await server.ssrLoadModule('/src/client/vehicles/MotorbikePhysics.ts');
  const {newJump}=await server.ssrLoadModule('/src/client/roads/RoadJumps.ts');
  const {world,road}=fixture();
  const physics=new MotorbikePhysics(world);
  t.after(()=>{physics.dispose();world.free();});
  const jump=newJump(0.45,0.55,road.roadSettings,100);
  road.updateRoad({closed:false,width:10,jumps:[jump],worldPosition:{x:0,y:0,z:0},
    points:[{x:0,y:0,z:50},{x:0,y:0,z:-50}]});
  const bike=new THREE.Object3D(), size={x:0.85,y:1.25,z:2.4};
  bike.position.set(0,0.66,36);
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...bike.position.toArray()));
  world.createCollider(motorbikeCollider(size),body);
  bike.userData={rigidBody:body,originalScale:size,logicProperties:{}};
  world.step();
  let air=false,landed=false,speed=22,vy=0;
  for(let i=0;i<240 && bike.position.z>-28;i++){
    const result=physics.step(bike,Math.min(22,speed+9/60),vy,1/60,undefined,{accelerating:true});
    speed=result.speed; vy=result.verticalSpeed;
    world.step();
    if(Math.abs(bike.position.z)<2 && !result.grounded && bike.position.y>jump.launch.rise+0.6) air=true;
    if(air && bike.position.z<-5 && result.grounded) landed=true;
  }
  assert.ok(air && landed && bike.position.z<-25 && bike.position.y>0,JSON.stringify({air,landed,pos:bike.position}));
});

test('a jump after a loop breaks the minimap, tunnel, retaining walls and rails at the same stations',async t=>{
  const {newRoadLoop,loopLayout}=await server.ssrLoadModule('/src/client/roads/RoadLoops.ts');
  const {newJump}=await server.ssrLoadModule('/src/client/roads/RoadJumps.ts');
  const {RaceCourse}=await server.ssrLoadModule('/src/client/checkpoints/RaceCourse.ts');
  const {roadGateFrame}=await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const {game,world,road}=fixture();
  t.after(()=>world.free());
  game.proceduralTerrain={surfaceHeight:()=>-10};
  const settings={...getDefaultRoadSettings(),width:10,closed:false,worldPosition:{x:0,y:0,z:0},
    points:[{x:-125,y:0,z:0},{x:125,y:0,z:0}],loops:[newRoadLoop(10,0.25)],
    structures:{support:'wall',barriers:true,sections:[{id:'cover',start:0.5,end:1,tunnel:'box',barriers:true}]}};
  const jump=newJump(0.7,0.756,settings,250);
  settings.jumps=[jump];
  road.updateRoad(settings);
  world.step();
  const layout=loopLayout(settings,250);
  const lip=roadGateFrame(road,layout.travelU(jump.start));
  near(lip.center.x,50,0.005);
  near(lip.center.y,jump.launch.rise);
  near(Math.acos(lip.up.y)*180/Math.PI,jump.launch.angle,0.2);
  const ray=new RAPIER.Ray({x:57,y:30,z:0},{x:0,y:-1,z:0});
  assert.equal(world.castRay(ray,60,true),null);
  for (const z of [0,4.95,-4.95,5.7]) {
    const r=new THREE.Raycaster(new THREE.Vector3(57,30,z),new THREE.Vector3(0,-1,0));
    assert.equal(r.intersectObject(road,true).length,0);
  }
  assert.deepEqual(new Set(road.children.map(c=>c.userData.roadStructure).filter(Boolean)),new Set(['support','barrier','tunnel']));
  assert.equal(RaceCourse.for(road).map.path.match(/M/g).length,2);
});

test('pier caps follow inclined jump decks without entering the driving surface or the gap',t=>{
  const {game,road,world}=fixture();
  t.after(()=>world.free());
  game.proceduralTerrain={surfaceHeight:()=>-5};
  const jump={id:'pier',start:0.44,end:0.56,launch:{rise:3.9,angle:27,run:14},landing:{rise:0.9,angle:-13,run:14}};
  road.updateRoad({width:9,points:[{x:-48,y:0,z:0},{x:48,y:0,z:0}],worldPosition:{x:0,y:0,z:0},
    jumps:[jump],structures:{support:'bent',spacing:6}});
  const pos=road.children.find(c=>c.userData.roadStructure==='support').geometry.getAttribute('position');
  let inclined=0;
  for(let i=0;i<pos.count;i++){
    const u=(pos.getX(i)+48)/96;
    assert.ok(u<=jump.start || u>=jump.end);
    if (u>0.3 && u<jump.start && pos.getY(i)>0) inclined++;
    assert.ok(pos.getY(i)<evaluateRoadHeight(u,road.roadSettings,96).height);
  }
  assert.ok(inclined>0);
});

test('fall returns to the last recovery gate even after a later required-only gate', async t => {
  const {CheckpointSystem}=await server.ssrLoadModule('/src/client/checkpoints/CheckpointSystem.ts');
  const {linkedPoints}=await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const {game,road,world}=fixture();
  t.after(()=>world.free());
  game._loadSingleMapObject=_loadSingleMapObject.bind(game);
  game.resolveObject3D=id=>game.sceneManager.scene.children.find(o=>o.userData.uuid===id);
  game.emitSignal=()=>{};
  game.gameMode='play';
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  const collider=world.createCollider(RAPIER.ColliderDesc.capsule(0.5,0.35).setTranslation(0,0.85,0),body);
  game.character={rigidBody:body,collider,getPosition:()=>new THREE.Vector3().copy(body.translation())};
  const system=game.checkpointSystem=new CheckpointSystem(game);
  road.updateRoad({checkpoints:{enabled:true,count:4,margin:0.5,manual:[]}});
  const points=linkedPoints(game.sceneManager.scene,road.userData.uuid);
  for (const p of points) p.userData.logicProperties.recovery={enabled:true,helper:false,drop:4,duration:1};
  points[1].userData.logicProperties.requiredForLap=false;
  points[2].userData.logicProperties.recoveryPoint=false;
  const tick=(y,z,dt=0.01)=>{
    body.setTranslation({x:10,y,z},true);
    world.propagateModifiedBodyPositionsToColliders();
    const result=system.recovery.update(dt,system.testing);
    system.update(dt);
    return result;
  };
  for (const p of points.slice(0,3)) tick(0.5,p.position.z);
  assert.equal(system.standings(points)[0].visited.length,2);
  assert.ok(tick(-9,49));
  system.recovery.update(1.1,system.testing);
  near(body.translation().z,points[1].position.z);
  system.clear();
  for (const p of points) p.userData.logicProperties.recoveryPoint=false;
  tick(0.5,20);
  assert.equal(tick(-9,25),false);
});

test('reverse race keeps the finish and manual slots fixed across edits, reload and a second reversal', async t => {
  const {roadGates,linkedPoints,roadGateFrame} = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const {roadTestPose} = await server.ssrLoadModule('/src/client/roads/RoadCircuitTest.ts');
  const {game,road,world} = fixture();
  t.after(()=>world.free());
  game._loadSingleMapObject = _loadSingleMapObject.bind(game);
  game.regenerateObjectPhysics = regenerateObjectPhysics.bind(game);
  const checkpoints = {enabled:true,count:4,margin:0.5,manual:[{id:'extra',u:0.8}]};
  road.updateRoad({...getDefaultRoadSettings(),checkpoints,hasFinishLine:true,finishLineDistanceNorm:0.999,
    banking:12,worldPosition:{x:-24,y:6,z:90},worldRotation:{x:0,y:1.2,z:0}});
  const points = () => linkedPoints(game.sceneManager.scene,road.userData.uuid)
    .sort((a,b)=>a.userData.logicProperties.checkpointOrder-b.userData.logicProperties.checkpointOrder);
  const original = points();
  const saved = original.map(p=>p.position.clone());
  const controls = original.map(p=>p.userData.uuid);
  const manual = original.at(-1);
  assert.equal(manual.userData.logicProperties.roadSlot,'manual-extra');
  Object.assign(manual.userData.logicProperties,{name:'Curva',requiredForLap:false,pointSignal:'bonus'});
  const geometry = road.geometry;
  road.roadSettings.checkpoints.reversed = true;
  road.syncTransformFromMesh();
  const reversed = [controls[0], ...controls.slice(1).reverse()];
  assert.deepEqual(points().map(p=>p.userData.uuid),reversed);
  assert.equal(road.geometry,geometry);
  original.forEach((p,i)=>near(p.position.distanceTo(saved[i]),0));
  const length = geometry.userData.roadLength;
  const gate = original[0];
  for (const [index,count] of [[0,1],[0,8],[4,8],[6,8]]) {
    const pose = roadTestPose(road,index,count);
    const forward = new THREE.Vector3(0,0,-1).applyQuaternion(pose.rotation);
    const local = gate.worldToLocal(pose.position.clone());
    assert.ok(local.z < -1.5);
    assert.ok(forward.dot(gate.position.clone().sub(pose.position)) > 1);
    assert.ok(forward.dot(new THREE.Vector3(Math.sin(pose.yaw),0,Math.cos(pose.yaw))) > 0.95);
    if (count===1) {
      const frame = roadGateFrame(road,(0.999+2.25/length)%1);
      near(road.localToWorld(frame.center).distanceTo(pose.position),0,0.001);
      near(pose.up.dot(frame.up.applyQuaternion(road.quaternion)),1);
    }
  }
  loadMap.call(game,snapshot(game));
  const restored = roadIn(game);
  assert.equal(restored.roadSettings.checkpoints.reversed,true);
  assert.deepEqual(points().map(p=>p.userData.uuid),reversed);
  assert.equal(points()[1].userData.logicProperties.name,'Curva');
  assert.equal(points()[1].userData.logicProperties.requiredForLap,false);
  assert.equal(points()[1].userData.logicProperties.pointSignal,'bonus');
  assert.ok(points().every(p=>p.userData.logicProperties.reversed));
  restored.updateRoad({width:16});
  assert.deepEqual(points().map(p=>p.userData.uuid),reversed);
  restored.updateRoad({checkpoints:{...checkpoints,reversed:false}});
  assert.deepEqual(points().map(p=>p.userData.uuid),controls);
  const manualOnly = {...checkpoints,count:0,manual:[{id:'a',u:0.1},{id:'b',u:0.4},{id:'c',u:0.6}]};
  const gates = roadGates({...restored.roadSettings,checkpoints:{...manualOnly,reversed:true}},length);
  assert.deepEqual(gates.map(g=>g.u),[0.1,0.6,0.4]);
});

test('reverse lap rejects the old second gate and requires returning to the same stripe', async t=>{
  const {CheckpointSystem} = await server.ssrLoadModule('/src/client/checkpoints/CheckpointSystem.ts');
  const {circuits} = await server.ssrLoadModule('/src/client/checkpoints/CheckpointCircuit.ts');
  const {roadTestPose} = await server.ssrLoadModule('/src/client/roads/RoadCircuitTest.ts');
  const {game,road,world} = fixture();
  game._loadSingleMapObject = _loadSingleMapObject.bind(game);
  game.resolveObject3D = id => game.sceneManager.scene.children.find(o=>o.userData.uuid===id);
  game.gameMode = 'play';
  game.emitSignal = ()=>{};
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  const collider = world.createCollider(RAPIER.ColliderDesc.ball(0.35),body);
  game.character = {rigidBody:body,collider,getPosition:()=>new THREE.Vector3().copy(body.translation())};
  const system = game.checkpointSystem = new CheckpointSystem(game);
  t.after(()=>{system.clear();world.free();});
  road.updateRoad({...getDefaultRoadSettings(),hasFinishLine:true,finishLineDistanceNorm:0.4,
    checkpoints:{enabled:true,count:4,margin:0.5,manual:[],reversed:true}});
  const points = [...circuits(game.sceneManager.scene).values()][0];
  const [start,second,third,last] = points;
  const visit = p => {
    body.setTranslation(p.position,true);
    world.propagateModifiedBodyPositionsToColliders();
    system.update(0.01);
  };
  const state = ()=>system.standings(points)[0];
  visit(roadTestPose(road,0,1));
  assert.deepEqual(state().visited,[]);
  visit(start); visit(last); visit(start);
  assert.deepEqual(state().visited,[start.userData.uuid]);
  visit(second); visit(third); visit(last);
  assert.equal(state().laps,0);
  visit(start);
  assert.equal(state().laps,1);
  assert.deepEqual(state().visited,[start.userData.uuid]);

  start.userData.logicProperties.recovery = {enabled:true,helper:false,drop:4,duration:1};
  body.setTranslation(start.position.clone().add(new THREE.Vector3(0,-15,0)),true);
  system.recovery.passed(start);
  assert.ok(system.recovery.update(0.1,system.testing));
  const forward = new THREE.Vector3(0,0,-1).applyQuaternion(system.recovery.flight.rotation);
  assert.ok(forward.applyQuaternion(start.quaternion.clone().invert()).z > 0.999);
});

for (const reversed of [false,true]) test('direction HUD measures travel on the deck, not yaw, with reversed='+reversed, async t=>{
  const { CheckpointSystem } = await server.ssrLoadModule('/src/client/checkpoints/CheckpointSystem.ts');
  const { roadGateFrame } = await server.ssrLoadModule('/src/client/roads/RoadCheckpoints.ts');
  const {game,road,world} = fixture();
  game._loadSingleMapObject = _loadSingleMapObject.bind(game);
  game.resolveObject3D = id => game.sceneManager.scene.children.find(o=>o.userData.uuid===id);
  game.gameMode = 'play';
  game.emitSignal = ()=>{};
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  const collider = world.createCollider(RAPIER.ColliderDesc.ball(0.35),body);
  game.character = {rigidBody:body,collider,getPosition:()=>new THREE.Vector3().copy(body.translation())};
  let indicator, forward;
  game.hud = { settings:{}, updateRaceDirection: value=>indicator=value };
  game.cameraController = {getForwardDirection:()=>forward,
    getRightDirection:()=>forward.clone().cross(new THREE.Vector3(0,1,0)).normalize()};
  const system = game.checkpointSystem = new CheckpointSystem(game);
  t.after(()=>{system.clear();world.free();});
  road.updateRoad({...getDefaultRoadSettings(),worldRotation:{x:0,y:-1.1,z:0},hasFinishLine:true,
    finishLineDistanceNorm:0.995,checkpoints:{enabled:true,count:4,margin:0.5,manual:[],reversed}});
  function tick(distance,look=1) {
    const u = THREE.MathUtils.euclideanModulo(0.995+(reversed?-1:1)*distance/road.geometry.userData.roadLength,1);
    const frame = roadGateFrame(road,u);
    forward = new THREE.Vector3(0,0,(reversed?1:-1)*look).applyQuaternion(frame.rotation).applyQuaternion(road.quaternion);
    body.setTranslation(road.localToWorld(frame.center.addScaledVector(frame.up,0.8)),true);
    world.propagateModifiedBodyPositionsToColliders();
    system.update(0.1);
  }
  for (let i=0;i<=12;i++) tick(i,-1);
  assert.equal(indicator,undefined);
  for (let i=11;i>=7;i--) tick(i,-1);
  assert.ok(indicator && !indicator.missing);
  near(Math.abs(indicator.angle),Math.PI,0.12);
  tick(6,1);
  near(indicator.angle,0,0.12);
  tick(7);
  assert.equal(indicator,undefined);
  for(let i=6;i>=-2;i--) tick(i,-1);
  assert.ok(indicator && !indicator.missing,'going backwards across the stripe is not a missed gate');
  for(let i=0;i<5;i++) tick(-2,-1);
  assert.equal(indicator,undefined);
  game.hud.settings.raceDirectionAlways=true;
  tick(-2,1);
  const expected = game.resolveObject3D(road.userData.uuid + (reversed ? ':auto-3' : ':auto-1'));
  const vector = expected.position.clone().sub(game.character.getPosition());
  assert.equal(indicator.next,expected.userData.logicProperties.name);
  near(indicator.angle,Math.atan2(vector.dot(game.cameraController.getRightDirection()),vector.dot(forward)));
  for(let i=-3;i>=-9;i--) tick(i,-1);
  assert.ok(indicator && !indicator.next && !indicator.missing);
  tick(-8);
  assert.equal(indicator.next,expected.userData.logicProperties.name);
  game.hud.settings.showRaceDirection=false;
  for(let i=-9;i>=-15;i--) tick(i,-1);
  assert.equal(indicator,undefined);
});
