import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';
import * as THREE from 'three';

let server, analyzeModel, transferRig, rigTransferOptions, model, normalizeVehicle, templates, crafts;
before(async () => {
 server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
 ({ analyzeModel, transferRig, rigTransferOptions } = await server.ssrLoadModule('/src/client/vehicles/vehicleRigs.ts'));
 model = await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts');
 ({ normalizeVehicle } = await server.ssrLoadModule('/server/shared/vehicleContract.ts'));
 templates = (await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts')).VEHICLE_TEMPLATES;
 crafts = (await server.ssrLoadModule('/src/client/vehicles/craftTemplates.ts')).CRAFT_TEMPLATES;
});
after(() => server?.close());
const box = (name, size, pos) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size)); mesh.name = name; mesh.position.set(...pos); return mesh; };
function car(count = 4) {
 const root = new THREE.Group(); root.add(box('body', [1.5, 0.8, 3], [0, 0.15, 0]));
 for (const [i, [x, z]] of [[-0.8,-1], [0.8,-1], [-0.8,1], [0.8,1]].entries()) if (i < count) root.add(box('wheel', [0.2,0.6,0.6], [x,-0.4,z]));
 return root;
}
const analyse = (root, size = [2, 2, 4]) => analyzeModel(model.readModelTree(root), size);
const report = (t, name, a) => t.diagnostic(`${name}: ${a.families[0].controller}, ${a.wheels.length} ruedas, ${a.rotors.length} rotores, ${a.seats.length} asientos`);
test('a narrow low hover deck gets a standing rider, but a wide deck keeps its pose', async () => {
 const { rigFrom } = await server.ssrLoadModule('/src/client/vehicles/vehicleRigs.ts');
 const { freshVehicle } = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts');
 const reference = freshVehicle('alfombra'), look = { kind: 'glb', path: '', rotation: [0,0,0], scale: 1, offset: [0,0,0], hidden: [], tints: {} };
 const make = (size) => { const tree = model.readModelTree(box('deck', size, [0,0,0])); return rigFrom(analyzeModel(tree, size), { name: 'deck', size, look }, reference).definition.seats[0].pose; };
 assert.equal(make([0.6,0.35,2.4]), 'stand');
 assert.equal(make([3,0.8,4.7]), reference.definition.seats[0].pose);
});
test('car, spare, steering, duplicate names and nested hierarchy', t => {
 const root = car(); root.add(box('steering wheel', [0.1,0.4,0.4], [-0.3,0.2,-0.6]), box('spare wheel', [0.2,0.6,0.6], [0,0.3,1.5]), box('seat', [0.5,0.2,0.5], [-0.3,0,-0.2]), box('seat', [0.5,0.2,0.5], [0.3,0,-0.2]), box('door', [0.1,0.8,1], [-0.8,0,0]), box('headlight', [0.2,0.2,0.1], [0.6,0,-1.5]));
 const nested = new THREE.Group(); nested.name = 'group'; root.add(nested); nested.add(box('decoration', [0.1,0.1,0.1], [0,0,0]));
 const a = analyse(root); report(t, 'auto', a); assert.equal(a.wheels.length, 4); assert.equal(new Set(a.wheels.map(w => w.node)).size, 4); assert.equal(a.seats.length, 2); assert.equal(a.families[0].controller, 'wheeled'); assert.equal(Object.keys(a.lamps).length, 1); assert.equal(a.doors.length, 1);
});
test('three wheels, aircraft, boat and fused mesh', t => {
 const three = analyse(car(3)); report(t, 'triciclo', three); assert.equal(three.wheels.length, 3);
 const heli = new THREE.Group(); heli.add(box('heli body',[1,1,3],[0,0,0]),box('main rotor',[3,0.05,0.2],[0,0.9,0]),box('tail rotor',[0.05,0.6,0.2],[0.2,0.2,1.5])); const h = analyse(heli); report(t, 'helicóptero', h); assert.equal(h.families[0].controller,'helicopter'); assert.deepEqual(h.rotors.map(r=>r.axis).sort(), ['x','y']);
 const plane = new THREE.Group(); plane.add(box('plane body',[0.7,0.8,3],[0,0,0]),box('propeller',[0.15,1,0.05],[0,0,-1.8])); const p = analyse(plane); report(t, 'avión', p); assert.equal(p.families[0].controller,'plane'); assert.equal(p.rotors[0].axis,'z');
 const boat = new THREE.Group(); boat.add(box('boat hull',[1.4,0.8,3],[0,0,0])); const b = analyse(boat); report(t, 'lancha', b); assert.equal(b.families[0].controller,'boat'); assert.equal(b.wheels.length,0);
 const fused = analyse(box('body',[1,1,3],[0,0,0])); report(t, 'malla única', fused); assert.equal(fused.wheels.length,0); assert.equal(fused.chassis.certainty,'check');
});
test('transformed and voxel models stay finite', t => {
 const root = car(); root.rotation.y = Math.PI / 2; root.scale.set(2,1,0.5); const a = analyse(root, [4,2,4]); report(t,'rotado y estirado',a); assert.ok(a.chassis.size.every(Number.isFinite));
 const voxel = new THREE.Group(); for(let i=0;i<100;i++) voxel.add(box('cubo',[0.1,0.1,0.1],[(i%10)*0.1,0,Math.floor(i/10)*0.1])); const v=analyse(voxel); report(t,'cubos',v); assert.ok(v.wheels.length <= 8);
});
test('original motorcycle file', async t => {
 globalThis.self ??= globalThis;
 const originalLoad = THREE.TextureLoader.prototype.load; THREE.TextureLoader.prototype.load = function (_url, onLoad) { const texture = new THREE.Texture(); queueMicrotask(() => onLoad?.(texture)); return texture; };
 t.after(() => { THREE.TextureLoader.prototype.load = originalLoad; });
 globalThis.ProgressEvent ??= class ProgressEvent { constructor(type, init) { this.type = type; Object.assign(this, init); } };
 const bytes = await readFile('public/assets/vehiculos/Motorbike.glb'); const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); const root = await model.readVehicleFile(data);
 const bounds = new THREE.Box3().setFromObject(root), center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3()); root.position.sub(center); const a = analyse(root, size.toArray()); report(t,'moto original',a); assert.ok(a.wheels.length >= 2);
});
test('transfer preserves look, wheels, inputs and normalization', () => {
 const buggy = structuredClone(templates.find(t => t.id === 'buggy')), car = structuredClone(crafts.find(t => t.id === 'auto')), bike = structuredClone(templates.find(t => t.id === 'cafe'));
 const before = structuredClone([buggy,car,bike]); const result = transferRig(car,buggy,['driving','wheels']); assert.deepEqual(result.definition.look,car.definition.look); assert.deepEqual(result.definition.wheels.map(w=>w.position),car.definition.wheels.map(w=>w.position)); assert.deepEqual(normalizeVehicle(result.definition),result.definition);
 const imported = structuredClone(bike); imported.definition.wheels = imported.definition.wheels.slice(0,2); const next = transferRig(imported,buggy,['driving','wheels']); assert.equal(next.definition.wheels.length,imported.definition.wheels.length); assert.ok(next.notes.length);
 const same = transferRig(bike,bike,['driving']); assert.deepEqual(same.definition.handling,bike.definition.handling); assert.deepEqual(same.logic,bike.logic);
 assert.deepEqual([buggy,car,bike],before);
 const heli = crafts.find(t=>t.id==='helicoptero'), boat = crafts.find(t=>t.id==='lancha'); assert.equal(rigTransferOptions(boat,heli).driving.ok,false); assert.equal(transferRig(boat,heli,['driving']).definition.controller,'boat');
});
test('large model cost', () => { const nodes = Array.from({length:2000},(_,i)=>({ref:`${i}:n`, name:'n', depth:1, triangles:12, isMesh:true, scale:[1,1,1], box:{min:[0,0,0],max:[0.1,0.1,0.1]}})); analyzeModel(nodes,[2,2,4]); const start=performance.now(); analyzeModel(nodes,[2,2,4]); assert.ok(performance.now()-start < 50); });

test('individual transfer parts preserve unrelated fields and gameplay excludes runtime', () => {
 const target = structuredClone(crafts.find(t => t.id === 'auto')), ref = structuredClone(templates.find(t => t.id === 'buggy'));
 target.logic.turboPower = 2; target.logic.durability = 20; target.logic.currentDurability = 7; ref.logic.turboPower = 9; delete ref.logic.durability; ref.logic.currentDurability = 99;
 for (const [part, allowed] of Object.entries({ wheels:['wheels'], seats:['seats'], cameras:['cameras'], gameplay:[] })) {
  const out = transferRig(target, ref, [part]);
  for (const key of Object.keys(target.definition)) if (!allowed.includes(key)) assert.deepEqual(out.definition[key], target.definition[key], `${part}: ${key}`);
  if (part === 'gameplay') { assert.equal(out.logic.turboPower,9); assert.equal(out.logic.durability,undefined); assert.equal(out.logic.currentDurability,7); }
  else assert.deepEqual(out.logic,target.logic);
 }
});
test('axles are a car, a thin cloth is not a helicopter, and the names tell the front', async () => {
 const { facesBack } = await server.ssrLoadModule('/src/client/vehicles/vehicleRigs.ts');
 const truck = new THREE.Group(); truck.add(box('body',[2,2,4],[0,0.3,0]), box('Wheels',[1.9,0.7,0.7],[0,-0.6,-1.2]), box('Wheels.001',[1.9,0.7,0.7],[0,-0.6,1.2])); assert.equal(analyse(truck).families[0].controller, 'wheeled');
 const toy = new THREE.Group(); toy.add(box('Fabric',[2,0.1,2],[0,0.8,0]), box('body',[1,0.8,3],[0,0,0])); assert.equal(analyzeModel(model.readModelTree(toy),[2,2,4],'ToyCar').families[0].controller, 'wheeled'); assert.notEqual(analyse(toy).families[0].score > 3, true);
 const back = new THREE.Group(); back.add(box('body',[2,1,4],[0,0,0]), box('headlight',[0.2,0.2,0.1],[0.6,0,2])); assert.equal(facesBack(model.readModelTree(back),[2,1,4]), true); back.rotation.y = Math.PI; assert.equal(facesBack(model.readModelTree(back),[2,1,4]), false); assert.equal(facesBack(model.readModelTree(truck),[2,2,4]), false);
});
test('a propeller is a boat behind and below, a plane in front or with wings, and otherwise only a hint', () => {
 const made = (size, at) => { const g = new THREE.Group(); g.add(box('body', size, [0,0,0]), box('propeller', [0.6,0.6,0.05], at)); return analyse(g, [Math.max(size[0],0.6), 1.2, 4]).families[0]; };
 assert.equal(made([1.6,1,3.6], [0,-0.3,1.9]).controller, 'boat'); assert.equal(made([4,1,3.6], [0,0,-1.9]).controller, 'plane'); assert.ok(made([1.6,1,3.6], [0,0.2,-1.9]).score < 3);
});
test('only the last models stay in memory, and the oldest gives its pieces back', async () => {
 let freed = []; for (let i = 0; i < 14; i++) { const g = new THREE.Group(), m = box('body', [1,1,1], [0,0,0]); m.material = new THREE.MeshStandardMaterial({ map: new THREE.Texture() }); m.geometry.addEventListener('dispose', () => freed.push(i)); m.material.map.addEventListener('dispose', () => freed.push(i)); g.add(m); model.rememberModel({ assetId: `mem-${i}` }, g); }
 await new Promise((r) => setTimeout(r, 5)); assert.deepEqual(freed, [0,0,1,1]);
});
test('a model on the map is not taken from the card however many come after, and goes when the last one lets go', async () => {
 const freed = []; const add = (i) => { const g = new THREE.Group(), m = box('body', [1,1,1], [0,0,0]); m.geometry.addEventListener('dispose', () => freed.push(i)); g.add(m); model.rememberModel({ assetId: `use-${i}` }, g); };
 add(0); const one = model.holdModel({ assetId: 'use-0' }), two = model.holdModel({ assetId: 'use-0' }); for (let i = 1; i < 20; i++) add(i);
 const wait = () => new Promise((r) => setTimeout(r, 5)); await wait(); assert.ok(!freed.includes(0)); assert.ok(freed.includes(1));
 one(); one(); for (let i = 20; i < 34; i++) add(i); await wait(); assert.ok(!freed.includes(0), 'letting go twice counts once');
 two(); add(34); await wait(); assert.ok(freed.includes(0));
});
test('upright imported vehicles show the orientation control without warning normal proportions', async () => {
 const { vehicleIssues } = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleChecks.ts');
 const d = structuredClone(crafts.find(t => t.id === 'auto').definition);
 d.look = { kind: 'glb', path: '', rotation: [0,0,0], scale: 1, offset: [0,0,0], hidden: [], tints: {} };
 d.size = [2,7,4]; assert.ok(vehicleIssues(d).some(x => /parado de punta.*Orientación/.test(x.text)));
 d.size = [2,6,4]; assert.ok(!vehicleIssues(d).some(x => /parado de punta/.test(x.text)));
 d.size = [2,7,4]; d.controller = 'helicopter'; assert.ok(!vehicleIssues(d).some(x => /parado de punta/.test(x.text)));
});

test("the names files use for flying ships and beasts pick their family", () => {
 const body = () => { const o = new THREE.Group(); o.add(box("Object_2", [1.5, 0.8, 3], [0, 0, 0])); return o; }, family = (title) => analyzeModel(model.readModelTree(body()), [1.5, 0.8, 3], title).families[0].controller;
 for (const [title, controller] of [["Space Ship mk2", "plane"], ["Phantom Sabre jet", "plane"], ["Cartoony Pirate Ship", "boat"], ["Add your part to this airship", "hover"], ["Fire Leviathan", "creature"], ["Exalted Beast", "creature"], ["Hover car", "hover"]]) assert.equal(family(title), controller, title);
});
