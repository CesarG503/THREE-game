import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

test('vehicle measures and pointer gestures', async () => {
 const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
 try {
  const { handlesFor, applyHandle, toolsFor, VehicleHandles } = await vite.ssrLoadModule('/src/client/ui/vehicles/VehicleHandles.ts');
  const { VEHICLE_TEMPLATES } = await vite.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts');
  const { normalizeVehicle } = await vite.ssrLoadModule('/server/shared/vehicleContract.ts');
  const opts = { snap: false, symmetry: false, fromCenter: false };
  assert.equal(VEHICLE_TEMPLATES.length, 13);
  // One tool at a time: every grip belongs to exactly one, and nothing of the ground shows up on what flies or floats.
  for (const { id, definition } of VEHICLE_TEMPLATES) {
   const all = [{ kind: 'chassis', ids: ['chassis'] }, ...['wheel','seat','camera','rotor','door'].flatMap(kind => (definition[`${kind}s`] ?? []).map(x => ({ kind, ids: [x.id] })))];
   for (const s of all) { const tools = toolsFor(definition, s), kinds = tools.flatMap(t => t.kinds); assert.ok(tools.length >= 1 && tools.length <= 4); assert.equal(new Set(kinds).size, kinds.length); assert.equal(new Set(tools.map(t => t.key)).size, tools.length); assert.ok(tools.every(t => t.hint && (t.gizmo || t.kinds.length) && !(t.gizmo && t.kinds.length)));
    for (const h of handlesFor(definition, s)) assert.ok(kinds.includes(h.kind) || h.kind === 'height', `${id} ${s.kind} ${h.kind}`); }
   if (['helicopter','boat'].includes(definition.controller)) for (const w of definition.wheels) assert.ok(!toolsFor(definition, { kind: 'wheel', ids: [w.id] }).some(t => t.label === 'Suspensión'));
  }
  for (const template of VEHICLE_TEMPLATES) {
   const before = normalizeVehicle(template.definition);
   const selections = [{ kind: 'chassis', ids: ['chassis'] }, ...['wheel','seat','camera','rotor'].flatMap(kind => (before[`${kind}s`] ?? []).map(x => ({ kind, ids: [x.id] })))];
   for (const selection of selections) for (const spec of handlesFor(before, selection)) {
    const after = structuredClone(before), dir = spec.move.direction ?? [1,0,1];
    applyHandle(after, before, selection, spec.id, { delta: dir.map(x => x * 0.05), angle: 0.1 }, opts);
    assert.deepEqual(normalizeVehicle(after), after, `${template.id} ${spec.id}`);
    if (spec.kind !== 'axis' || after.rotors.find(x => x.id === selection.ids[0]).axis !== before.rotors.find(x => x.id === selection.ids[0]).axis) assert.notDeepEqual(after,before,`${template.id} ${spec.id}`);
    const repeated = structuredClone(before); for (let i=1;i<=200;i++) applyHandle(repeated,before,selection,spec.id,{ delta: dir.map(x => x * 0.05 * i/200), angle: 0.1 * i/200 },opts);
    assert.deepEqual(repeated,after,`${template.id} ${spec.id} drift`);
   }
  }
  const before = structuredClone(VEHICLE_TEMPLATES.find(x => x.definition.wheels.length >= 4).definition), selection = {kind:'wheel', ids:[before.wheels[0].id]}, wheel = before.wheels[0], other = before.wheels.find(w => w.position[0]*wheel.position[0]<0 && Math.abs(w.position[2]-wheel.position[2])<0.1), result = structuredClone(before);
  applyHandle(result,before,selection,'radius',{delta:handlesFor(before,selection).find(h=>h.id==='radius').move.direction.map(v=>v*0.126),angle:0},{...opts,symmetry:true,snap:true});
  assert.equal(result.wheels[0].radius, Math.round((wheel.radius+0.126)*100)/100); assert.equal(result.wheels.find(w => w.id===other.id).radius,result.wheels[0].radius);
  const chassis = structuredClone(before), old = before.chassis;
  applyHandle(chassis,before,{kind:'chassis',ids:['chassis']},'face:0:1',{delta:[0.4,0,0],angle:0},opts);
  assert.ok(Math.abs((chassis.chassis.center[0]-chassis.chassis.size[0]/2)-(old.center[0]-old.size[0]/2))<0.0001);
  applyHandle(chassis,before,{kind:'chassis',ids:['chassis']},'face:0:1',{delta:[-100,0,0],angle:0},opts); assert.equal(chassis.chassis.size[0],0.1);
  const extra = normalizeVehicle({ ...before, seats: [...before.seats.filter(s => s.id !== 'passenger'), {id:'passenger',position:[0,0,0],pose:'sit',yaw:10,exit:[1,0,0],entry:[-1,0,0]}], doors:[{id:'puerta',hinge:[0,0,0],axis:'y',angle:60}], cameras:[{id:'mount',name:'Interior',kind:'mount',position:[0,0,0],pitch:0,yaw:0,fov:70}] });
  const passenger = {kind:'seat',ids:['passenger']}, door = {kind:'door',ids:['puerta']}, mount = {kind:'camera',ids:['mount']};
  assert.deepEqual(handlesFor(extra,passenger).map(h=>h.kind),['yaw', 'limb', 'limb', 'limb', 'limb', 'exit','entry','height']); assert.deepEqual(handlesFor(extra,mount).map(h=>h.kind),['fov']);
  const changed = structuredClone(extra); applyHandle(changed,extra,passenger,'yaw',{delta:[0,0,0],angle:THREE.MathUtils.degToRad(7)},{...opts,snap:true}); assert.equal(changed.seats.find(x=>x.id==='passenger').yaw,15);
  applyHandle(changed,extra,passenger,'exit',{delta:[0.2,9,-0.3],angle:0},opts); assert.deepEqual(changed.seats.find(x=>x.id==='passenger').exit,[1.2,0,-0.3]);
  applyHandle(changed,extra,door,'angle',{delta:[0,0,0],angle:10},opts); assert.equal(changed.doors[0].angle,170);
  applyHandle(changed,extra,mount,'fov',{delta:[0,100,0],angle:0},opts); assert.equal(changed.cameras[0].fov,110); assert.deepEqual(normalizeVehicle(changed),changed);
  const centered = structuredClone(before); applyHandle(centered,before,{kind:'chassis',ids:['chassis']},'face:0:1',{delta:[0.2,0,0],angle:0},{...opts,fromCenter:true}); assert.equal(centered.chassis.center[0],before.chassis.center[0]); assert.ok(Math.abs(centered.chassis.size[0]-before.chassis.size[0]-0.4)<0.0001);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100), canvas = { getBoundingClientRect: () => ({left:0,top:0,width:400,height:400}), setPointerCapture(){}, releasePointerCapture(){} }, events = [];
  const control = new VehicleHandles(canvas,()=>camera,{move:(...x)=>events.push(x),done(){},hover(){}}), spec = {id:'test',kind:'radius',label:'Radio',at:[0,0,0],move:{type:'line',direction:[1,0,0]},color:'#fff',value:''};
  control.set([spec]);
  for (const z of [2,10,40]) { camera.position.set(0,0,z); camera.lookAt(0,0,0); camera.updateProjectionMatrix(); control.update(); assert.equal(control.pointerdown({clientX:210,clientY:200,button:0,pointerId:1}),true); assert.equal(control.pointerup({pointerId:1}),true); }
  camera.position.set(10,0,0); camera.lookAt(0,0,0); control.update(); control.pointerdown({clientX:200,clientY:200,button:0,pointerId:1}); control.pointermove({clientX:240,clientY:200,pointerId:1}); assert.equal(events.length,0); control.pointerup({pointerId:1}); control.dispose();
 } finally { await vite.close(); }
});
