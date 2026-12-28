import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
import { File } from 'node:buffer';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

globalThis.File ??= File;
globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then(b => { this.result = b; this.onloadend?.(); }); } readAsDataURL(blob) { blob.arrayBuffer().then(b => { this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`; this.onloadend?.(); }); } };
let server, analyzeModel, facesBack, readModelTree, pieces, model, templates, rigs, draft, files, Studio, View;
before(async () => {
 server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
 ({ analyzeModel, facesBack } = await server.ssrLoadModule('/src/client/vehicles/vehicleRigs.ts'));
 ({ readModelTree } = await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts'));
 [pieces, model, templates, rigs, draft, files, { VehicleStudio: Studio }, { VehicleStudioView: View }] = await Promise.all(['/src/client/vehicles/modelPieces.ts','/src/client/vehicles/VehicleModel.ts','/src/client/vehicles/vehicleTemplates.ts','/src/client/vehicles/vehicleRigs.ts','/src/client/ui/vehicles/vehicleDraft.ts','/src/client/ui/vehicles/vehicleFiles.ts','/src/client/ui/vehicles/VehicleStudio.ts','/src/client/ui/vehicles/VehicleStudioView.ts'].map(p => server.ssrLoadModule(p)));
});
after(() => server?.close());
const box = (name, size, position) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...size)); m.name = name; m.position.set(...position); return m; };
test('camel case and underscores identify the front and rear', () => {
 const root = new THREE.Group(); root.add(box('SportsCar2_FrontLeftWheel',[.2,.6,.6],[-.8,-.3,1]), box('BackWheels',[1.5,.6,.6],[0,-.3,-1]));
 assert.equal(facesBack(readModelTree(root), [2,1,4]), true);
});
test('brake parts are not lamps, door descendants are not doors, and steering is identified', () => {
 const root = new THREE.Group(), door = box('DoorLeft',[.1,.8,1],[-.8,0,0]); door.add(box('DoorHandle',[.1,.1,.1],[0,0,0]));
 root.add(door, box('DoorRight',[.1,.8,1],[.8,0,0]), box('InteriorPedalBrake',[.1,.1,.1],[0,0,0]), box('BrakePad',[.1,.1,.1],[0,0,0]), box('BrakeDisc',[.1,.1,.1],[0,0,0]), box('SteeringWheel',[.1,.4,.4],[0,0,-1]));
 const a = analyzeModel(readModelTree(root), [2,2,4], 'car');
 assert.equal(Object.keys(a.lamps).length, 0); assert.equal(a.doors.length, 2); assert.ok(a.steering);
});
test('land names and thin panels do not imply rotors', () => {
 const root = new THREE.Group(); root.add(box('tank body',[2,1,4],[0,0,0]),box('turret',[1,.05,1],[0,.9,0]));
 const a = analyzeModel(readModelTree(root), [2,2,4]); assert.equal(a.families[0].controller, 'tracked'); assert.equal(a.rotors.length, 0);
});

async function fusedFile(animated = false) {
 const root = new THREE.Group(), tire = (x,z) => new THREE.CylinderGeometry(.4,.4,.25,20).rotateZ(Math.PI/2).translate(x,.4,z), body = new THREE.BoxGeometry(1.5,.7,3.5).translate(0,.9,0);
 const geometry = mergeGeometries([body,...[[-.85,-1],[.85,-1],[-.85,1],[.85,1]].map(([x,z])=>tire(x,z))]);
 const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial()); mesh.name='CombinedBody'; root.add(mesh);
 const clips = animated ? [new THREE.AnimationClip('Body motion', 1, [new THREE.VectorKeyframeTrack('CombinedBody.position',[0,1],[0,0,0,0,.1,0])])] : [];
 return new GLTFExporter().parseAsync(root,{binary:true,animations:clips});
}
const LOOK = { kind:'glb', assetId:'guardado', rotation:[0,0,0], scale:1, offset:[0,0,0], hidden:[], tints:{} };
function analysisOf(source, wheels = []) {
 const box = new THREE.Box3().setFromObject(source), fit = draft.fitModel(box.getSize(new THREE.Vector3()),box.getCenter(new THREE.Vector3()));
 const look = {...LOOK, rotation:fit.rotation, scale:fit.scale, offset:fit.offset}, placed = model.placeModel(source,look), tree = model.readModelTree(placed), analysis = rigs.analyzeModel(tree,fit.size,'auto',pieces.separatedWheelRefs(tree,wheels,placed));
 analysis.fused = model.wheelsInBody(placed,fit.size,new Set(analysis.wheels.map(w=>w.node)));
 return {tree, placed, made:rigs.rigFrom(analysis,{name:'auto',size:fit.size,look},templates.freshVehicle('buggy'))};
}
test('derived GLB is reread before analysis and preserves references, rig and animation', async () => {
 const bytes=await fusedFile(true), original=Buffer.from(bytes).toString('base64'), input=await pieces.readImportModel(bytes), prepared=await pieces.prepareWheelImport(input,bytes);
 assert.equal(prepared.wheels.length,4); assert.ok(prepared.separated); assert.equal(prepared.original.bytes,bytes); assert.equal(Buffer.from(bytes).toString('base64'),original);
 const saved=await pieces.readImportModel(prepared.separated.bytes); assert.equal(saved.animations.length,1);
 const untouched=await pieces.readImportModel(bytes), oldMixer=new THREE.AnimationMixer(untouched.scene), newMixer=new THREE.AnimationMixer(saved.scene); oldMixer.clipAction(untouched.animations[0]).play(); newMixer.clipAction(saved.animations[0]).play();
 for(const time of [0,.25,.75]) { oldMixer.setTime(time); newMixer.setTime(time); assert.ok(untouched.scene.getObjectByName('CombinedBody').position.distanceTo(saved.scene.getObjectByName('CombinedBody').position)<1e-6); }
 newMixer.setTime(0);
 const a=analysisOf(prepared.separated.source,prepared.wheels), b=analysisOf(saved.scene);
 assert.deepEqual(a.tree.map(n=>n.ref),b.tree.map(n=>n.ref)); assert.deepEqual(a.made.definition,b.made.definition); assert.deepEqual(a.made.logic,b.made.logic);
 const nodes=a.made.definition.wheels.filter(w=>w.node); assert.equal(nodes.length,4); for(const w of nodes) assert.ok(model.findNode(b.placed,w.node),w.node);
 const reopened=await pieces.prepareWheelImport(await pieces.readImportModel(prepared.separated.bytes),prepared.separated.bytes); assert.equal(reopened.separated,null); assert.deepEqual(analysisOf(reopened.original.source).made.definition,a.made.definition);
});
test('without separation or for a VIPER model the original bytes and scene are retained', async () => {
 const scene=new THREE.Group(); scene.add(box('body',[1,1,3],[0,0,0])); const bytes=await new GLTFExporter().parseAsync(scene,{binary:true}), input=await pieces.readImportModel(bytes), result=await pieces.prepareWheelImport(input,bytes);
 assert.equal(result.separated,null); assert.equal(result.original.bytes,bytes); assert.equal(result.original.source,input.scene);
 const own=templates.freshVehicle('buggy'), [x,y,z]=own.definition.size, visual=model.createVehicleModel({x,y,z},own.definition), ownBytes=await files.vehicleGlb(visual,'buggy',own), ownInput=await pieces.readImportModel(ownBytes);
 assert.ok(files.readGlbRig(ownInput.scene)); const skipped=await pieces.prepareWheelImport(ownInput,ownBytes,!!files.readGlbRig(ownInput.scene)); assert.equal(skipped.original.bytes,ownBytes); assert.equal(skipped.original.source,ownInput.scene); assert.equal(skipped.separated,null);
});
test('too many candidates keep the exact original and produce a review warning', async () => {
 const root=new THREE.Group(), tire=(x,z)=>new THREE.CylinderGeometry(.4,.4,.25,20).rotateZ(Math.PI/2).translate(x,.4,z), body=new THREE.BoxGeometry(1.5,.7,14).translate(0,.9,0), tires=[];
 for(const z of [-6,-4,-2,0,2,4,6]) for(const x of [-.85,.85]) tires.push(tire(x,z)); root.add(new THREE.Mesh(mergeGeometries([body,...tires]),new THREE.MeshStandardMaterial()));
 const bytes=await new GLTFExporter().parseAsync(root,{binary:true}), input=await pieces.readImportModel(bytes), originalRefs=readModelTree(input.scene).map(n=>n.ref), result=await pieces.prepareWheelImport(input,bytes);
 assert.equal(result.separated,null); assert.equal(result.original.bytes,bytes); assert.match(result.warning,/más de 12/); assert.deepEqual(readModelTree(result.original.source).map(n=>n.ref),originalRefs);
});
test('export failures keep the original bytes and report the fallback', async () => {
 const bytes=await fusedFile(), input=await pieces.readImportModel(bytes), parse=GLTFExporter.prototype.parseAsync;
 try { GLTFExporter.prototype.parseAsync=async()=>{throw new Error('export failed');}; const prepared=await pieces.prepareWheelImport(input,bytes); assert.equal(prepared.original.bytes,bytes); assert.equal(prepared.separated,null); assert.match(prepared.warning,/modelo tal cual/); assert.equal(readModelTree(prepared.original.source).some(n=>n.name.startsWith('Wheel_separated_')),false); }
 finally { GLTFExporter.prototype.parseAsync=parse; }
});
test('marked wheels survive the central-wheel filter and suppress their axle parent', () => {
 const root=new THREE.Group(), axle=new THREE.Group(); axle.name='BackWheels'; root.add(axle);
 const wheel=(name,x,z)=>{const g=new THREE.Group(); g.name=name; g.userData.viperSeparatedWheel=true; g.position.set(x,-.4,z); g.add(box(`${name}_part`,[.2,.6,.6],[0,0,0])); return g;};
 axle.add(wheel('Wheel_separated_1',-.8,-1),wheel('Wheel_separated_2',.8,-1)); root.add(wheel('Wheel_separated_3',0,1.3));
 const tree=readModelTree(root), refs=pieces.separatedWheelRefs(tree,[],root), a=analyzeModel(tree,[2,2,4],'tricycle',refs); assert.equal(a.wheels.length,3); assert.ok(a.wheels.every(w=>refs.has(w.node)));
});

for (const useOriginal of [false, true]) test(`Studio saves the ${useOriginal ? 'original bytes' : 'derived bytes'} chosen in the report`, async () => {
 const bytes=await fusedFile(), previousFetch=globalThis.fetch, storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'); let uploaded=null, savedOriginal=0, result, previews=[];
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
 globalThis.fetch=async (_url, request) => { uploaded=await request.body.get('file').arrayBuffer(); return new Response(JSON.stringify({id:'derivado',fileUrl:'/asset.glb'}),{status:200,headers:{'content-type':'application/json'}}); };
 try {
  const studio=new Studio({}); studio.stage={}; studio.home=true; studio.setBusy=()=>{}; studio.setArea=()=>{}; studio.load=(doc)=>{result=doc; studio.draft={definition:doc.definition};};
  studio.ui={toast:()=>{},quickRig:async (_name,_size,_analysis,_front,_current,_length,rig,separation)=>{ assert.equal(separation.count,4); for(const original of [false,true]) previews.push(rig({reference:'buggy',resize:false,turned:false,original})); return {reference:'buggy',resize:false,turned:false,original:useOriginal,drive:false}; }};
  await studio.importModel('auto',bytes,async()=>{ savedOriginal++; return {assetId:'original'}; });
  assert.ok(previews[0].report.found.some(x=>x.includes('Separé 4 ruedas'))); assert.ok(!previews[1].report.found.some(x=>x.includes('Separé')));
  assert.equal(result.definition.look.assetId,useOriginal?'original':'derivado');
  if(useOriginal) { assert.equal(savedOriginal,1); assert.equal(uploaded,null); }
  else { assert.equal(savedOriginal,0); assert.ok(uploaded); const reread=await pieces.readImportModel(uploaded), check=analysisOf(reread.scene); assert.deepEqual(result.definition.wheels.map(w=>w.node),check.made.definition.wheels.map(w=>w.node)); for(const w of result.definition.wheels.filter(w=>w.node)) assert.ok(model.findNode(check.placed,w.node)); }
 } finally { globalThis.fetch=previousFetch; if(storage) Object.defineProperty(globalThis,'localStorage',storage); else delete globalThis.localStorage; }
});
test('opening a file with no separation uploads its identical bytes', async () => {
 const root=new THREE.Group(); root.add(box('body',[1,1,3],[0,0,0])); const bytes=await new GLTFExporter().parseAsync(root,{binary:true}), file=new File([bytes],'body.glb',{type:'model/gltf-binary'}), previousFetch=globalThis.fetch, storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'); let uploaded;
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}}); globalThis.fetch=async (_url,request)=>{uploaded=await request.body.get('file').arrayBuffer();return new Response(JSON.stringify({id:'same',fileUrl:'/same.glb'}),{status:200,headers:{'content-type':'application/json'}});};
 try { const studio=new Studio({}); studio.stage={}; studio.home=true; studio.letGo=async()=>true; studio.setBusy=()=>{}; studio.setArea=()=>{}; studio.load=doc=>{studio.draft={definition:doc.definition};}; studio.ui={toast:()=>{},quickRig:async (_a,_b,_c,_d,_e,_f,_rig,separation)=>{assert.equal(separation,undefined);return {reference:'buggy',resize:false,turned:false,original:false,drive:false};}}; await studio.openFile(file); assert.ok(uploaded); assert.deepEqual(Buffer.from(uploaded),Buffer.from(bytes)); }
 finally { globalThis.fetch=previousFetch; if(storage) Object.defineProperty(globalThis,'localStorage',storage); else delete globalThis.localStorage; }
});

test('quick rig switches its report and returns the original model choice', async () => {
 const previous=globalThis.document;
 class Element {
  constructor(tag) { this.tag=tag; this.children=[]; this.dataset={}; this.style={}; this.listeners={}; this.isConnected=false; this.className=''; this.value=''; }
  setAttribute(k,v) { if(k==='value') this.value=v; this[k]=v; }
  addEventListener(k,fn) { (this.listeners[k] ??= []).push(fn); }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children=children; }
  set textContent(value) { this.children=[String(value)]; }
  get textContent() { return this.children.map(x=>typeof x==='string'?x:x.textContent).join(''); }
  fire(k) { for(const fn of this.listeners[k]??[]) fn({target:this}); }
 }
 globalThis.document={createElement:tag=>new Element(tag)};
 try {
  const view=Object.create(View.prototype); let roots=[]; view.show=(_title,build)=>new Promise(resolve=>{roots=build(resolve);});
  const find=(predicate,nodes=roots)=>{for(const n of nodes){if(typeof n==='string')continue; if(predicate(n))return n; const child=find(predicate,n.children); if(child)return child;} return null;};
  const ref=templates.freshVehicle('buggy'), calls=[], pictures=[], analysis={families:[{controller:'wheeled',score:5}]}, rig=choice=>{calls.push(choice); return {...ref,report:{found:choice.original?[]:['Separé 4 ruedas que venían pegadas.'],clash:[],check:[],missing:[],optional:[]}};};
  const promise=view.quickRig('auto',[2,2,4],analysis,{back:false,picture:async(...args)=>{pictures.push(args);return '';}},'',()=>4,rig,{count:4,analysis,back:false});
  const report=find(n=>n.className==='vv-report'), checkbox=find(n=>n.dataset.key==='rig-original'); assert.ok(report.textContent.includes('Separé 4 ruedas')); assert.ok(checkbox);
  checkbox.checked=true; checkbox.fire('change'); assert.equal(calls.at(-1).original,true); assert.equal(pictures.at(-1)[1],true); assert.ok(!report.textContent.includes('Separé 4 ruedas'));
  checkbox.checked=false; checkbox.fire('change'); assert.equal(calls.at(-1).original,false); assert.equal(pictures.at(-1)[1],false); assert.ok(report.textContent.includes('Separé 4 ruedas')); checkbox.checked=true; checkbox.fire('change');
  find(n=>n.tag==='button' && n.textContent.includes('Revisar primero')).fire('click'); assert.equal((await promise).original,true);
  await new Promise(resolve=>setTimeout(resolve,5));
 } finally { globalThis.document=previous; }
});
