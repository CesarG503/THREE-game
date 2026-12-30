import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then(b => { this.result = b; this.onloadend?.(); }); } readAsDataURL(blob) { blob.arrayBuffer().then(b => { this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`; this.onloadend?.(); }); } };
let server, F, M, T;
before(async () => { server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-export-fidelity', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); [F, M, T] = await Promise.all(['/src/client/ui/vehicles/vehicleFiles.ts', '/src/client/vehicles/VehicleModel.ts', '/src/client/vehicles/vehicleTemplates.ts'].map(p => server.ssrLoadModule(p))); });
after(() => server?.close());

test('esqueleto, morph y clip sobreviven la exportación', async () => {
 const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0], 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 0,0,0,0], 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4));
 g.morphAttributes.position = [new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1.2,0], 3)];
 const mesh = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial()), bone = new THREE.Bone(), model = new THREE.Group(), visual = new THREE.Group(); mesh.name = 'cuerpo'; bone.name = 'hueso'; mesh.add(bone); model.add(mesh); mesh.bind(new THREE.Skeleton([bone])); bone.position.y = .25; mesh.morphTargetInfluences[0] = .5;
 model.animations = [new THREE.AnimationClip('andar', 1, [new THREE.VectorKeyframeTrack('hueso.position', [0, 1], [0,.25,0, 0,.5,0])])]; model.position.x = 2; visual.add(model); visual.model = model; visual.wheelObjects = [];
 const doc = T.freshVehicle('buggy'); doc.definition.look = { kind: 'glb', path: '', rotation: [0,0,0], scale: 1, offset: [0,0,0], hidden: [], tints: {} }; doc.definition.wheels = [];
 visual.updateMatrixWorld(true); const point = (m, i) => m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld); const before = [0,1,2].map(i => point(mesh, i));
 const back = await M.readVehicleFile(await F.vehicleGlb(visual, 'prueba', doc)); back.updateMatrixWorld(true); let found; back.traverse(n => { if (n.isSkinnedMesh) found = n; }); assert.ok(found); assert.equal(found.name, 'cuerpo'); assert.deepEqual(back.animations.map(c => c.name), ['andar']); assert.ok(F.readGlbRig(back));
 for (let i = 0; i < 3; i++) assert.ok(before[i].distanceTo(point(found, i)) < .005);
 const mixer = new THREE.AnimationMixer(back); mixer.clipAction(back.animations[0]).play(); mixer.update(.5); assert.ok(back.getObjectByName('hueso').position.y > .25);
});

test('pistas del esqueleto recursivo sobreviven el clon y la exportación', async () => {
 const {readFile}=await import('node:fs/promises'); const b=await readFile('../mastercraft/.viper-ai/mastercraft/dataset/original/k-recursiveskeletons.glb'); const model=await M.readVehicleFile(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)); const placed=M.placeModel(model,{kind:'glb',path:'',rotation:[0,0,0],scale:1,offset:[0,0,0],hidden:[],tints:{}}); const visual=new THREE.Group(); visual.add(placed); visual.model=placed; visual.wheelObjects=[]; const doc=T.freshVehicle('buggy'); doc.definition.look={kind:'glb',path:'',rotation:[0,0,0],scale:1,offset:[0,0,0],hidden:[],tints:{}}; doc.definition.wheels=[];
 const out=await F.vehicleGlb(visual,'prueba',doc); const json=JSON.parse(new TextDecoder().decode(new Uint8Array(out,20,new DataView(out).getUint32(12,true)))); assert.equal(json.animations[0].channels.length,840);
});
