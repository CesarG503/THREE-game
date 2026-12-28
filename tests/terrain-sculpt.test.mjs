import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('terrain sculpt preserves plateaus, smooth edges, ramps and lakes through serialization', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { normalizeTerrain } = await server.ssrLoadModule('/src/client/terrain/TerrainSettings.ts');
    const { TerrainField } = await server.ssrLoadModule('/src/client/terrain/TerrainField.ts');
    const field = (tool, extra = {}) => new TerrainField(normalizeTerrain(JSON.parse(JSON.stringify({
      height: 0, baseHeight: 20, spawnPlateau: 0, waterMode: 'painted',
      strokes: [{ tool, x: -10, z: -10, x2: 10, z2: 10, height: 5, endHeight: 15, radius: 10, strength: 4, blend: 8, ...extra }]
    }))));
    const extreme = normalizeTerrain({strokes:[{tool:'rect_flatten',x:1e30,z:-1e30,x2:1e30,z2:-1e30,height:5,radius:1,strength:1}]}).strokes[0];
    assert.equal(extreme.x2, extreme.x);
    assert.equal(extreme.z2, extreme.z);
    const rectangle = field('rect_flatten');
    for (const [x, z] of [[0, 0], [-10, -10], [10, 10], [10, -10]]) assert.equal(rectangle.height(x, z), 5);
    assert.equal(rectangle.height(18, 0), 20);
    assert.equal(rectangle.height(14, 0), 12.5);
    assert.ok(Math.abs(rectangle.height(10.001, 0) - 5) < 0.001);
    assert.equal(field('rect_flatten', { x: 10, z: 10, x2: -10, z2: -10 }).height(0, 0), 5);
    const ramp = field('ramp');
    assert.equal(ramp.height(-10, -10), 5);
    assert.equal(ramp.height(0, 0), 10);
    assert.equal(ramp.height(10, 10), 15);
    const lake = field('lake', { x: 0, z: 0, height: 0 });
    assert.equal(lake.sample(0, 0).height, -4);
    assert.equal(lake.sample(0, 0).water, 1);
    assert.equal(lake.sample(12, 0).water, 0);
    const mountain = field('mountain', { x: 0, z: 0 });
    assert.equal(mountain.height(0, 0), 24);
    assert.equal(mountain.height(10, 0), 20);
  } finally {
    await server.close();
  }
});

const terrainTest = (title, run) => test(title, async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const api = {};
    for (const name of ['TerrainSettings','TerrainField','TerrainVolume','GrassTileData','GrassStreaming','ProceduralTerrain']) {
      Object.assign(api, await server.ssrLoadModule('/src/client/terrain/' + name + '.ts'));
    }
    await run(api);
  } finally {
    await server.close();
  }
});

const flat = { enabled:true, height:0, baseHeight:3, spawnPlateau:0, chunkSize:16, resolution:32, waterEnabled:false };
const dig = (x,z,height,radius=1.25) => ({ tool:'dig',x,z,height,radius,strength:1 });
function finish(job) {
  let result;
  do { result=job.next(); } while (!result.done);
  return result.value;
}

terrainTest('Marching Cubes gives underground cuts a floor and a ceiling and welds sector boundaries', ({
  TerrainField, normalizeTerrain, buildTerrainVolume, terrainSurface, inspectCell
}) => {
  const settings = normalizeTerrain(JSON.parse(JSON.stringify({...flat, strokes:[dig(0,0,0)]})));
  const field = new TerrainField(settings);
  assert.ok(field.density(0,0,0)<0);
  assert.ok(field.density(0,2,0)>0);
  assert.equal(terrainSurface(field,null,0,0).height,3);
  const cell = inspectCell(field,null,0,3,0);
  assert.equal(cell.points.length,8);
  assert.equal(cell.mask,204);
  assert.equal(cell.count,2);
  const seam = (minX,maxX) => {
    const mesh = finish(buildTerrainVolume(field,{minX,maxX,minZ:-2,maxZ:2}));
    assert.ok(mesh.indices.every(i => i < mesh.positions.length/3));
    const points = [];
    for (let i=0; i<mesh.positions.length; i+=3) {
      if (mesh.positions[i]===0) points.push([...mesh.positions.slice(i,i+3),...mesh.normals.slice(i,i+3)]);
    }
    assert.equal(new Set(points.map(p=>p.slice(0,3).join(','))).size,points.length);
    return points.sort((a,b)=>a[2]-b[2]||a[1]-b[1]);
  };
  const points = seam(-2,0);
  assert.deepEqual(points,seam(0,2));
  assert.deepEqual(points.filter(p=>p[2]===0).map(p=>[p[1],p[4]]),[[-1.25,1],[1.25,-1],[3,1]]);
});

terrainTest('all eight paint layers override normalized splats and removed turf stays clear', ({
  TerrainField,normalizeTerrain,TERRAIN_LAYERS,grassTileData,grassLOD
}) => {
  assert.equal(TERRAIN_LAYERS.length,8);
  for (const [i,tool] of TERRAIN_LAYERS.entries()) {
    const stroke={tool,x:0,z:0,height:0,radius:4,strength:10};
    const field = new TerrainField(normalizeTerrain({...flat,strokes:[stroke]}));
    const w = field.weights(0,3,0,0);
    assert.equal(w[i],1);
    assert.equal(w.reduce((a,b)=>a+b),1);
    assert.equal(field.grassDensity(0,0,0,null), ['grass','vegetation'].includes(tool)?1:0);
  }
  const field = new TerrainField(normalizeTerrain({...flat,strokes:[dig(4,4,3)]}));
  const tile = finish(grassTileData(field,null,0,0));
  assert.ok(tile.roots.length>0);
  for (let i=0;i<tile.roots.length;i+=4) {
    assert.ok(Math.hypot(tile.roots[i]-4,tile.roots[i+2]-4)>1.25);
  }
  assert.equal(grassLOD(1,40,60).count,540);
  assert.equal(grassLOD(20,40,60).count,15);
  assert.equal(grassLOD(40,40,60).count,0);
});

terrainTest('a shovel stroke updates the mesh and Rapier locally, then regeneration restores the surface', async ({
  ProceduralTerrain,normalizeTerrain
}) => {
  const THREE = await import('three');
  const {default:RAPIER} = await import('@dimforge/rapier3d-compat');
  await RAPIER.init();
  const world = new RAPIER.World({x:0,y:-9.81,z:0});
  const terrain = new ProceduralTerrain(new THREE.Scene(),world);
  const focus = new THREE.Vector3();
  const configure = strokes => {
    terrain.configure(normalizeTerrain({...flat,grassEnabled:false,strokes}),{mapSizeX:42,mapSizeZ:42});
    let count = 0;
    terrain.update(focus);
    world.step();
    for (const x of [-0.25,0.25]) for (const z of [-0.25,0.25]) {
      assert.ok(world.castRay(new RAPIER.Ray({x,y:10,z},{x:0,y:-1,z:0}),20,true));
    }
    do {terrain.update(focus);assert.ok(++count<1000);} while(terrain.stats.pendingSectors);
    world.step();
  };
  try {
    configure([]);
    const distant = terrain.chunks.get('1,1').mesh;
    const previous = terrain.chunks.get('0,0').collider;
    const cuts = [dig(0,0,3),dig(0,0,1.75)];
    configure(cuts);
    assert.equal(terrain.chunks.get('1,1').mesh,distant);
    assert.equal(terrain.chunks.get('0,0').collider,previous);
    assert.equal(terrain.surfaceHeight(0,0),0.5);
    assert.equal(terrain.surfaceHeight(23,0),null);
    const ray = new THREE.Raycaster();
    const meshes = [...terrain.chunks.values()].map(c=>c.mesh);
    for(const x of [-0.8,-0.125,0.15,0.62,1.5,20.9]) for(const z of [-0.1,0.39]) {
      ray.set(new THREE.Vector3(x,10,z),new THREE.Vector3(0,-1,0));
      const hit = ray.intersectObjects(meshes,false)[0];
      const physics = world.castRay(new RAPIER.Ray({x,y:10,z},{x:0,y:-1,z:0}),20,true);
      assert.ok(hit && physics);
      assert.ok(Math.abs(hit.point.y-terrain.surfaceHeight(x,z))<1e-5);
      assert.ok(Math.abs(hit.distance-physics.timeOfImpact)<1e-4);
    }
    configure([]);
    assert.equal(terrain.surfaceHeight(0,0),3);
    assert.equal(terrain.chunks.get('1,1').mesh,distant);
    assert.equal(world.colliders.len(),terrain.chunks.size);
  } finally {
    terrain.dispose();
    assert.equal(world.colliders.len(),0);
    world.free();
  }
});
