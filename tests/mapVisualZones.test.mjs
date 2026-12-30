import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import * as THREE from 'three';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode:true, hmr:false }, appType:'custom',
  logLevel:'error', optimizeDeps:{noDiscovery:true, include:[]} });
after(() => server.close());
const { MapVisualZones, zoneResource } = await server.ssrLoadModule('/src/client/map/MapVisualZones.ts');
const { mapSurface } = await server.ssrLoadModule('/src/client/map/MapZoneTexture.ts');
const { MapAssetManager } = await server.ssrLoadModule('/src/client/map/MapAssetManager.ts');
const flush = () => new Promise(resolve => setImmediate(resolve));

function client() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(75, 1.6, 0.1, 1000);
  const zones = new MapVisualZones(scene);
  const add = (x, length=2) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(length,2,2),new THREE.MeshStandardMaterial());
    mesh.position.set(x,0,-8);
    mesh.userData = { isEditableMapObject:true, mapObjectType:'wall' };
    scene.add(mesh);
    return mesh;
  };
  const draw = (x, now, check=()=>{}) => { camera.position.x = x; zones.render(camera,100,check,now); };
  return { add, draw, zones, scene, camera };
}

test('clients and preview cameras keep independent residency and restore visibility even after a render error', () => {
  const a = client(), b = client();
  const west = a.add(-220), east = a.add(220), hidden = a.add(-221);
  const otherWest = b.add(-220), otherEast = b.add(220);
  hidden.visible = false;
  const live = new Set();
  for (const [client,obj] of [[a,west],[a,east],[a,hidden],[b,otherWest],[b,otherEast]]) {
    zoneResource(client.scene,obj,'asset',signal => {
      live.add(obj);
      signal.addEventListener('abort',()=>live.delete(obj));
    });
  }
  a.draw(-220,0,()=>assert.deepEqual([west.visible,east.visible,hidden.visible],[true,false,false]));
  b.draw(220,0,()=>assert.deepEqual([otherWest.visible,otherEast.visible],[false,true]));
  assert.deepEqual(live,new Set([west,otherEast]));
  const preview = a.camera.clone();
  preview.position.x = 220;
  a.zones.render(preview,100,()=>assert.ok(east.visible),100);
  assert.deepEqual(live,new Set([west,east,otherEast]));
  assert.throws(()=>a.draw(-220,3500,()=>{throw Error('render');}),/render/);
  assert.deepEqual(live,new Set([west,otherEast]));
  assert.ok(west.visible && east.visible && !hidden.visible);
  a.zones.dispose();
  assert.deepEqual(live,new Set([otherEast]));
  b.zones.dispose();
  assert.equal(live.size,0);
});

test('what is bigger before it loads is not loaded and let go over and over at the edge of the view', () => {
  const { add, draw, zones, scene } = client(), thing = add(0); let loads = 0; thing.position.z = -200; const big = thing.geometry = new THREE.BoxGeometry(2,2,110), small = new THREE.BoxGeometry(2,2,2);
  zoneResource(scene, thing, 'asset', signal => { loads++; thing.geometry = small; signal.addEventListener('abort', () => { thing.geometry = big; }); });
  for (let now = 0; now < 60000; now += 200) draw(0, now);
  assert.equal(loads, 1); thing.position.z = -20; draw(0, 61000); draw(0, 61200); assert.equal(thing.geometry, small, 'and it loads when one gets there');
  zones.dispose();
});

test('shared images remain until the last user leaves, while UVs and late responses stay local', async t => {
  const saved = MapAssetManager.textureLoader, requests = [];
  MapAssetManager.textureLoader = { load(url,done) { requests.push({url,done}); } };
  const {add,draw,zones,scene} = client();
  t.after(()=>{zones.dispose();MapAssetManager.textureLoader=saved;MapAssetManager.clearCache();});
  const a = add(0), b = add(8), c = add(390);
  mapSurface(scene,a,'shared',{}, {repeatX:2});
  mapSurface(scene,b,'shared',{}, {repeatX:5});
  mapSurface(scene,c,'distant',{}, {});
  assert.equal(requests.length,0);
  draw(0,0);
  assert.deepEqual(requests.map(r=>r.url),['shared']);
  const source = new THREE.Texture();
  let released = 0;
  source.addEventListener('dispose',()=>released++);
  requests[0].done(source);
  await flush();
  assert.equal(a.material.map.source,b.material.map.source);
  assert.deepEqual([a.material.map.repeat.x,b.material.map.repeat.x],[2,5]);
  scene.remove(a);
  draw(0,1);
  await flush();
  assert.equal(released,0);
  assert.ok(!a.material.map && b.material.map);
  draw(390,500);
  assert.ok(b.material.map);
  draw(390,4000);
  await flush();
  assert.equal(released,1);
  assert.equal(b.material.map,null);
  mapSurface(scene,c,'changed',{}, {});
  draw(390,4500);
  requests[2].done(new THREE.Texture());
  await flush();
  const current = c.material.map;
  assert.ok(current);
  requests[1].done(new THREE.Texture());
  await flush();
  assert.equal(c.material.map,current);
  mapSurface(scene,c,null,{}, {});
  assert.equal(c.material.map,null);
});

test('large, rotated and moving objects use their current bounds, and loads are staggered', () => {
  const { add, draw, scene, zones } = client();
  const wall = add(250,460);
  const far = add(390);
  draw(0,0,()=>assert.ok(wall.visible && !far.visible));
  wall.rotation.y = Math.PI/2;
  far.position.x = 8;
  draw(0,1,()=>assert.ok(!wall.visible && far.visible));
  const started = [];
  for(let i=35;i>=1;i--) zoneResource(scene,add(i),'asset',()=>started.push(i));
  draw(0,2);
  assert.ok(started.length > 0 && started.length <= 16);
  assert.equal(started[0],1);
  // A slow frame can hit the time budget before the count limit.
  for (let i=3; i<38 && started.length<35; i++) draw(0,i);
  assert.deepEqual(started,Array.from({length:35},(_,i)=>i+1));
  zones.dispose();
});

test('a large merged surface only requests its texture near a real sector', () => {
  const { add, draw, scene, zones } = client();
  const ring = add(0, 900);
  ring.userData.isRoadTrack = true;
  ring.geometry.setDrawRange(0,0);
  const parts = [-440,440].map(x => {
    const part = add(x);
    part.userData.isRoadSector = true;
    ring.add(part);
    return part;
  });
  let active = false;
  zoneResource(scene,ring,'asphalt',signal => {
    active = true;
    signal.addEventListener('abort',()=>active = false);
  });
  draw(0,0,()=>assert.deepEqual(parts.map(p=>p.visible),[false,false]));
  assert.equal(active,false);
  draw(435,20,()=>assert.deepEqual(parts.map(p=>p.visible),[false,true]));
  assert.equal(active,true);
  draw(0,4000);
  assert.equal(active,false);
  assert.ok(parts.every(p=>p.visible));
  zones.dispose();
});

test('animated surfaces release their material inputs and resume on return',async ()=>{
  const {add,draw,scene,zones} = client();
  const mesh = add(0);
  const path = 'animated:' + encodeURIComponent(JSON.stringify({effect:'Wood',speed:1,scale:2}));
  mapSurface(scene,mesh,path,{},{});
  draw(0,0);
  await flush();
  assert.equal(mesh.material.map?.userData.animatedPath,path);
  mesh.material.userData.animatedPBR = true;
  mesh.material.normalMap = new THREE.Texture();
  draw(400,4000);
  assert.equal(mesh.material.map,null);
  assert.equal(mesh.material.normalMap,null);
  draw(0,4500);
  await flush();
  assert.equal(mesh.material.map?.userData.animatedPath,path);
  zones.dispose();
});

test("a map says how far it is drawn, and anything else is the usual distance", async () => {
	const { mapViewDistance, MAX_MAP_DISTANCE } = await server.ssrLoadModule("/src/client/map/MapVisualZones.ts");
	assert.equal(mapViewDistance(600), 600);
	assert.equal(mapViewDistance(5), 40);
	assert.equal(mapViewDistance(1e9), MAX_MAP_DISTANCE);
	for (const nothing of [undefined, null, "600", NaN, 0, -20]) assert.equal(mapViewDistance(nothing), undefined);
});
