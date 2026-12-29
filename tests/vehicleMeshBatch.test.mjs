import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
let server, join, model, template;
before(async () => {
 server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
 ({ joinVehicleMeshes: join } = await server.ssrLoadModule('/src/client/vehicles/vehicleMeshBatch.ts'));
 model = await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts');
 template = (await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts')).VEHICLE_TEMPLATES.find(t => t.id === 'buggy').definition;
});
after(() => server.close());
const geometry = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0], 3)); g.setIndex([0,1,2]); return g; };
const definition = () => ({ ...structuredClone(template), look: { kind:'glb', path:'/batch.glb', rotation:[0,0,0], scale:1, offset:[0,0,0], hidden:[], tints:{} }, wheels:[], doors:[], rotors:[], links:[], joints:[], motions:[] });
const create = count => { const root = new THREE.Group(), material = new THREE.MeshStandardMaterial(), geom = geometry(); for (let i=0; i<count; i++) { const mesh = new THREE.Mesh(geom, material); mesh.name = `part${i}`; mesh.position.set(i*0.1, i%3, 0); if (i===1) mesh.scale.x=-1; root.add(mesh); } return root; };
const shown = root => { const out=[]; root.traverse(n => { if (n.isMesh && n.visible) out.push(n); }); return out; };

test('300 static pieces preserve world vertices, winding and share lifetime', () => {
 const source=create(300), a=source.clone(true), b=source.clone(true), d=definition(); a.position.set(3,4,5); a.rotation.y=0.2; a.updateMatrixWorld(true);
 const original = a.children.map(mesh => { mesh.updateWorldMatrix(true,false); return Array.from({length:3}, (_,i) => new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,i).applyMatrix4(mesh.matrixWorld)); });
 let releases=0; const releaseA=join(source,a,d,[]), releaseB=join(source,b,d,[]); const merged=shown(a)[0], shared=shown(b)[0];
 assert.equal(shown(a).length,1); assert.equal(merged.geometry,shared.geometry); merged.geometry.addEventListener('dispose',()=>releases++); a.updateMatrixWorld(true);
 const pos=merged.geometry.attributes.position, idx=merged.geometry.index;
 for (let part=0;part<300;part++) for (let i=0;i<3;i++) { const point=new THREE.Vector3().fromBufferAttribute(pos,part*3+i).applyMatrix4(merged.matrixWorld); assert.ok(point.distanceTo(original[part][i]) < 1e-5); }
 assert.deepEqual([idx.getX(3),idx.getX(4),idx.getX(5)],[3,5,4]); releaseA(); assert.equal(releases,0); releaseB(); assert.equal(releases,1); assert.equal(shown(a).length,300);
 for(let i=0;i<20;i++) { const copy=source.clone(true), release=join(source,copy,d,[]); shown(copy)[0].geometry.addEventListener('dispose',()=>releases++); release(); } assert.equal(releases,21);
});

test('rig, lamps, hidden, tint, clips, morphs and incompatible geometry stay separate', () => {
 const source=create(12), d=definition(); d.wheels=[{node:'0:part0'}]; d.rotors=[{node:'1:part1'}]; d.doors=[{node:'2:part2'}]; d.links=[{node:'3:part3'}]; d.look.signals={'4:part4':'head'}; d.look.hidden=['5:part5'];
 source.children[6].morphTargetInfluences=[0]; source.children[7].visible=false; source.children[8].material=source.children[8].material.clone(); source.children[8].material.transparent=true;
 const clip=new THREE.AnimationClip('move',1,[new THREE.VectorKeyframeTrack('part9.position',[0,1],[0,0,0,1,0,0])]);
 const copy=source.clone(true), release=join(source,copy,d,[clip]);
 for(let i=0;i<7;i++) assert.equal(copy.children[i].visible,true,`piece ${i}`); assert.equal(copy.children[7].visible,false); assert.equal(copy.children[8].visible,true); assert.equal(copy.children[9].visible,true);
 assert.equal(shown(copy).length,10); release();
});

test('assembled game model batches while editor model retains tree', async () => {
 const source=create(30), d=definition(); model.rememberModel(d.look,source);
 const load = scene => new Promise((resolve,reject) => { const visual=model.createVehicleModel({x:2,y:2,z:2},structuredClone(d),scene); visual.onLoad=error => error ? reject(Error(error)) : resolve(visual); });
 const editor=await load(undefined), game=await load(new THREE.Scene());
 assert.equal(shown(editor.model).length,30); assert.equal(shown(game.model).length,1); assert.equal(model.findNode(game.model,'0:part0').name,'part0');
 const parent=new THREE.Group(); parent.add(game); parent.remove(game);
});

test('attribute signatures, render flags and wide indices are kept', () => {
 const source=create(6), d=definition();
 for (let i=0;i<2;i++) { const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(33000*3),3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array([32997,32998,32999]),1)); source.children[i].geometry=g; }
 for (let i=2;i<4;i++) { const g=source.children[i].geometry.clone(); g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,0,1],2)); source.children[i].geometry=g; }
 for (let i=4;i<6;i++) { source.children[i].castShadow=true; source.children[i].renderOrder=3; }
 const copy=source.clone(true), release=join(source,copy,d,[]), meshes=shown(copy); assert.equal(meshes.length,3);
 const wide=meshes.find(m=>m.geometry.attributes.position.count===66000); assert.ok(wide.geometry.index.array instanceof Uint32Array); assert.deepEqual([...wide.geometry.index.array],[32997,32998,32999,65997,65999,65998]);
 assert.ok(meshes.some(m=>m.geometry.getAttribute('uv'))); assert.ok(meshes.some(m=>m.castShadow && m.renderOrder===3)); release();
});
