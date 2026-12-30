import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
globalThis.self ??= globalThis;
globalThis.ImageBitmap ??= class { constructor(blob) { this.blob = blob; this.width = this.height = 1; } close() {} };
globalThis.createImageBitmap ??= async blob => new ImageBitmap(blob);
globalThis.OffscreenCanvas ??= class { constructor(w,h) { this.width=w; this.height=h; } getContext() { return { translate(){}, scale(){}, drawImage: image => { this.blob=image.blob; } }; } async convertToBlob() { return this.blob; } };
globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then(b => { this.result=b; this.onloadend?.(); }); } readAsDataURL(blob) { blob.arrayBuffer().then(b => { this.result=`data:${blob.type};base64,${Buffer.from(b).toString('base64')}`; this.onloadend?.(); }); } };
let server, reader, model;
before(async () => { server=await createServer({configFile:false,cacheDir:'node_modules/.cache/vite-original-materials',server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error'}); reader=await server.ssrLoadModule('/src/client/vehicles/vehicleGltf.ts'); model=await server.ssrLoadModule('/src/client/vehicles/modelPieces.ts'); });
after(async () => server?.close());
function glb(json, bin) { const j=Buffer.from(JSON.stringify(json)), js=(j.length+3)&~3, bs=(bin.length+3)&~3, b=Buffer.alloc(28+js+bs); b.writeUInt32LE(0x46546c67,0); b.writeUInt32LE(2,4); b.writeUInt32LE(b.length,8); b.writeUInt32LE(js,12); b.writeUInt32LE(0x4e4f534a,16); b.fill(32,20,20+js); j.copy(b,20); b.writeUInt32LE(bs,20+js); b.writeUInt32LE(0x004e4942,24+js); bin.copy(b,28+js); return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength); }
function fixture(legacy=false) { const pos=Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,0]).buffer), jpeg=Buffer.from([255,216,255,224,0,4,42,1,255,217]), bin=Buffer.concat([pos,jpeg]); const ext={diffuseFactor:[0.2,0.4,0.6,0.7],diffuseTexture:{index:0},specularFactor:[0.3,0.5,0.8],glossinessFactor:0.6}; const json={asset:{version:'2.0'},buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteOffset:0,byteLength:pos.length},{buffer:0,byteOffset:pos.length,byteLength:jpeg.length}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}],images:[{bufferView:1,mimeType:'image/jpeg'}],textures:[{source:0}],materials:[legacy?{extensions:{KHR_materials_pbrSpecularGlossiness:ext},alphaMode:'BLEND',doubleSided:true}:{pbrMetallicRoughness:{baseColorTexture:{index:0}}}],meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0,...(legacy?{extensionsUsed:['KHR_materials_pbrSpecularGlossiness']}:{})}; return {json,bin,jpeg,data:glb(json,bin)}; }
function images(data) { const v=new DataView(data), n=v.getUint32(12,true), json=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,n))), bin=new Uint8Array(data,28+n); return json.images.map(i=>{const b=json.bufferViews[i.bufferView];return {mime:i.mimeType,hash:createHash('sha256').update(bin.slice(b.byteOffset,b.byteOffset+b.byteLength)).digest('hex')};}); }
test('legacy factors and diffuse map survive without a canvas reader', async () => { const {gltf}=await reader.loadVehicleGltf(fixture(true).data); const m=gltf.scene.children[0].material; assert.ok(m.isMeshPhysicalMaterial); assert.equal(m.metalness,0); assert.equal(m.roughness,0.4); assert.equal(m.ior,1000); assert.ok(m.map); assert.equal(m.opacity,0.7); assert.equal(m.side,THREE.DoubleSide); assert.equal(m.specularColor.g,0.5); });
test('required unknown extension names the missing extension and optional materials are reported', async () => { const f=fixture(); f.json.extensionsRequired=['KHR_draco_mesh_compression']; await assert.rejects(reader.loadVehicleGltf(glb(f.json,f.bin)),/KHR_draco_mesh_compression/); delete f.json.extensionsRequired; f.json.extensionsUsed=['VENDOR_materials_unknown']; const r=await model.readImportModel(glb(f.json,f.bin)); assert.deepEqual(r.unsupportedMaterials,['VENDOR_materials_unknown']); });
test('export retains original JPEG bytes', async () => { const f=fixture(), loaded=await model.readImportModel(f.data); const result=await reader.exportWithOriginalImages(loaded.scene,loaded.animations,f.data,loaded.parser); assert.deepEqual(images(result),images(f.data)); });

test('joined wheels split while keeping their JPEG', async () => {
 const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');
 const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
 const f=fixture(), loaded=await model.readImportModel(f.data), mesh=loaded.scene.children[0];
 const body=new THREE.BoxGeometry(1,0.6,3).translate(0,0.5,0), wheels=[];
 for (const x of [-0.7,0.7]) for (const z of [-1,1]) wheels.push(new THREE.CylinderGeometry(0.35,0.35,0.25,16).rotateZ(Math.PI/2).translate(x,0,z));
 mesh.geometry=mergeGeometries([body,...wheels]);
 const original=await new GLTFExporter().parseAsync(loaded.scene,{binary:true});
 const input=await model.readImportModel(original), result=await model.prepareWheelImport(input,original);
 assert.ok(result.separated, result.warning); assert.equal(result.wheels.length,4); assert.deepEqual(images(result.separated.bytes),images(original));
});

test('gloss alpha becomes roughness green with its factor', async () => {
 const old=globalThis.OffscreenCanvas; let pixels;
 globalThis.OffscreenCanvas=class { constructor(w,h){this.width=w;this.height=h;} getContext(){ return {drawImage(){},getImageData(){return {data:new Uint8ClampedArray([10,20,30,128])};},putImageData(image){pixels=image.data;}}; } };
 try { const f=fixture(true); f.json.materials[0].extensions.KHR_materials_pbrSpecularGlossiness.specularGlossinessTexture={index:0}; const {gltf}=await reader.loadVehicleGltf(glb(f.json,f.bin)); const m=gltf.scene.children[0].material; assert.ok(m.map && m.specularColorMap && m.roughnessMap); assert.equal(m.roughness,1); assert.equal(pixels[1],178); } finally { globalThis.OffscreenCanvas=old; }
});

test('vehicle export conserva el JPEG después de cargar y colocar el modelo', async () => {
 const F=await server.ssrLoadModule('/src/client/ui/vehicles/vehicleFiles.ts'), M=await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts'), T=await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'); const f=fixture(), source=await M.readVehicleFile(f.data), placed=M.placeModel(source,{kind:'glb',path:'',rotation:[0,0,0],scale:1,offset:[0,0,0],hidden:[],tints:{}}), visual=new THREE.Group(); visual.add(placed); visual.model=placed; visual.wheelObjects=[]; const doc=T.freshVehicle('buggy'); doc.definition.look={kind:'glb',path:'',rotation:[0,0,0],scale:1,offset:[0,0,0],hidden:[],tints:{}}; doc.definition.wheels=[]; assert.deepEqual(images(await F.vehicleGlb(visual,'prueba',doc)),images(f.data));
});

test('el exportador de three no conserva por sí solo variantes de materiales', async () => {
 const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js'); const f=fixture(); f.json.extensionsUsed=['KHR_materials_variants']; f.json.extensions={KHR_materials_variants:{variants:[{name:'otro'}]}}; f.json.meshes[0].primitives[0].extensions={KHR_materials_variants:{mappings:[{material:0,variants:[0]}]}}; const input=await model.readImportModel(glb(f.json,f.bin)); assert.deepEqual(input.unsupportedMaterials,['KHR_materials_variants']); const out=await new GLTFExporter().parseAsync(input.scene,{binary:true}); const json=JSON.parse(new TextDecoder().decode(new Uint8Array(out,20,new DataView(out).getUint32(12,true)))); assert.ok(!json.extensionsUsed?.includes('KHR_materials_variants')); assert.match(model.unsupportedMaterialsNotice(input.unsupportedMaterials),/KHR_materials_variants/); assert.equal(model.unsupportedMaterialsNotice(), '');
});

test('cyberbike conserva imágenes originales después de volver a cargar', async () => {
 const {readFile}=await import('node:fs/promises'), F=await server.ssrLoadModule('/src/client/ui/vehicles/vehicleFiles.ts'), M=await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts'), T=await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'); const b=await readFile('../vehicles-life/.viper-ai/beyond-wheels/epicos/original/e-fcd0bc.glb'), data=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength), source=await M.readVehicleFile(data), placed=M.placeModel(source,{kind:'glb',path:'',rotation:[0,0,0],scale:1,offset:[0,0,0],hidden:[],tints:{}}), visual=new THREE.Group(); visual.add(placed); visual.model=placed; visual.wheelObjects=[]; const doc=T.freshVehicle('buggy'); doc.definition.look={kind:'glb',path:'',rotation:[0,0,0],scale:1,offset:[0,0,0],hidden:[],tints:{}}; doc.definition.wheels=[]; const result=await F.vehicleGlb(visual,'prueba',doc), originals=new Set(images(data).map(i=>i.hash)); assert.ok(images(result).every(i=>originals.has(i.hash))); assert.ok(result.byteLength < 25*1024*1024, `pesa ${result.byteLength}`);
});

test('the lamps of a file stay out of the world', async () => {
  const { placeModel } = await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts');
  const source = new THREE.Group(), lamp = new THREE.DirectionalLight(0xffffff, 3), body = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); source.add(lamp, lamp.target, body);
  const placed = placeModel(source, { kind: 'glb', path: 'x', scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0], hidden: [], tints: {} }); let lights = 0, meshes = 0;
  placed.traverseVisible((n) => { lights += !!n.isLight; meshes += !!n.isMesh; }); assert.equal(lights, 0); assert.equal(meshes, 1); assert.equal(lamp.visible, true);
});
