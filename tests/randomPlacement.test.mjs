import test, { after } from "node:test"
import assert from "node:assert/strict"
import { createServer } from "vite"
import { Scene, Mesh, BoxGeometry, MeshBasicMaterial, Vector3, Quaternion } from "three"

const vite = await createServer({server:{middlewareMode:true},appType:"custom",logLevel:"error"})
after(()=>vite.close())
const { RANDOM_AREA, placementPlan, containingAreas, editableHit, ActivePlacements, mapTransform } =
  await vite.ssrLoadModule("/src/client/placement/RandomArea.ts")
const { PlacementState, validPlacements } = await vite.ssrLoadModule("/server/shared/randomPlacement.ts")
const { matchPlan } = await vite.ssrLoadModule("/src/client/platform/matchSignals.ts")
const { RoomDayCycle } = await vite.ssrLoadModule("/server/game/RoomDayCycle.ts")

function fixture(surface="floor") {
  const scene=new Scene()
  function add(uuid,type,xyz,dims,props={}) {
    const obj=new Mesh(new BoxGeometry(...dims),new MeshBasicMaterial())
    obj.userData={isEditableMapObject:true,uuid,mapObjectType:type,logicProperties:props,
      originalScale:{x:dims[0],y:dims[1],z:dims[2]}}
    obj.position.fromArray(xyz)
    scene.add(obj)
    return obj
  }
  const area=add("zone",RANDOM_AREA,[0,3,0],[12,6,12],{surface,placementSignal:"shuffle"})
  const floor=add("base","wall",[0,-.5,0],[20,1,20])
  const button=add("switch","interaction_button",[0,0,0],[.7,.1,.7],{randomAreaId:"zone"})
  return {scene,area,floor,button,add}
}
const normal=pose=>new Vector3(0,1,0).applyQuaternion(new Quaternion().fromArray(pose,3))

test("membership requires an explicit link inside the rotated area and selection reaches the enclosed object",()=>{
  const {scene,area,button,add}=fixture()
  const fixed=add("fixed","wall",[2,1,0],[1,2,1])
  const outside=add("out","ramp",[0,1,20],[1,2,1],{randomAreaId:"zone"})
  area.rotation.y=Math.PI/4
  assert.deepEqual(containingAreas(scene,fixed),[area])
  assert.deepEqual(containingAreas(scene,outside),[])
  assert.equal(editableHit([{object:area},{object:button}]).target,button)
  assert.equal(editableHit([{object:area},{object:outside}]).target,area)
  assert.deepEqual(placementPlan(scene).map(p=>p.object),["switch"])
})

test("floor poses respect the spawn radius, solid obstacles and bounds",()=>{
  const {scene,area,add}=fixture()
  area.userData.logicProperties.spawnRadius=3
  add("obstacle","wall",[0,3,0],[2,8,2])
  const [item]=placementPlan(scene)
  assert.ok(item.choices.length)
  for (const {pose} of item.choices) {
    assert.ok(Math.abs(pose[1])<1e-6,JSON.stringify(pose))
    assert.ok(Math.hypot(pose[0],pose[2])<=3.0001)
    assert.ok(Math.max(Math.abs(pose[0]),Math.abs(pose[2]))>=1.399)
    assert.ok(normal(pose).y>.9999)
  }
})

test("buttons face away from both sides of a wall and tilted supports",()=>{
  const {scene,add,area,floor}=fixture("wall")
  const wall=add("support","wall",[0,3,0],[.5,6,12])
  const [item]=placementPlan(scene)
  assert.ok(item.choices.length)
  for (const {pose} of item.choices) {
    assert.ok(Math.abs(Math.abs(pose[0])-.25)<.0001)
    assert.ok(normal(pose).x*Math.sign(pose[0])>.999)
  }
  scene.remove(wall)
  floor.position.y=2
  floor.rotation.x=.25
  area.userData.logicProperties.surface="floor"
  const [angled]=placementPlan(scene)
  assert.ok(angled.choices.length)
  for(const {pose} of angled.choices) assert.ok(normal(pose).dot(new Vector3(0,1,0).applyQuaternion(floor.quaternion))>.999)
})

test("sphere, invisible supports and lack of space never cause an airborne fallback",()=>{
  const {scene,area,floor,button}=fixture()
  floor.visible=false
  assert.equal(placementPlan(scene)[0].choices.length,0)
  floor.visible=true
  area.userData.originalScale={shapeType:"sphere",x:6,y:6,z:6}
  button.position.y=2
  assert.equal(placementPlan(scene)[0].choices.length,0)
  area.userData.logicProperties.surface="air"
  const [item]=placementPlan(scene)
  assert.ok(item.choices.length)
  for (const {pose} of item.choices) assert.ok(Math.hypot(pose[0],pose[1]-3,pose[2])<=3)
  scene.remove(floor)
  area.userData.logicProperties.surface="any"
  assert.equal(placementPlan(scene)[0].choices.length,0)
})

test("room never overlaps another move or a player, and rejects invalid poses",()=>{
  const slot=(x)=>({bounds:[x,0,0,x+1,1,1],pose:[x+.5,.5,.5,0,0,0,1]})
  const item={object:"a",signal:"go",original:slot(8).bounds,choices:[slot(0),slot(2)],gap:0,overlap:false}
  const items=[item,{...item,object:"b",original:slot(10).bounds}]
  assert.equal(validPlacements(items),true)
  assert.equal(validPlacements([item,item]),false)
  assert.equal(validPlacements([{...item,choices:[{...slot(0),pose:[0,0,0,0,0,0,0]}]}]),false)
  const state=new PlacementState(items)
  state.pulse("go",()=>[{position:{x:.5,y:0,z:.5}}])
  assert.deepEqual(state.snapshot(),[[0,1]])
  state.published()
  state.pulse("go",()=>[])
  assert.equal(state.patch().length,2)
  assert.deepEqual(state.snapshot(),[[0,0],[1,1]])
})

test("Emitir and custom pulses use room choices, late snapshots and reset preserve the authored map",()=>{
  const {scene,button,area}=fixture()
  const blocks=[{id:"send",type:"emit_signal",signalName:"shuffle",next:"clock"},{id:"clock",type:"time_wait",duration:5}]
  const game={sceneManager:{scene},environmentConfig:{}}
  const plan={linked:true,cycleEnabled:false,startHour:0,mode:"single",activeId:"day",profiles:[{id:"day",timeline:[{time:0}]}],
    visual:{},speed:0,...matchPlan(game,blocks)}
  assert.ok(!plan.inputs.includes("shuffle"))
  assert.ok(matchPlan(game,[]).inputs.includes("shuffle"))
  const msgs=[]
  const day=new RoomDayCycle(m=>msgs.push(m),()=>[],false)
  day.control({action:"play",revision:0,plan},true,0)
  const snap=day.snapshot(1)
  assert.equal(snap.flow.picks.length,1)
  assert.deepEqual(msgs.at(-1).patch.picks,snap.flow.picks)
  const live=new ActivePlacements()
  live.install(scene)
  live.apply(snap.plan.placements,snap.flow.picks,new Map([["switch",button]]))
  assert.equal(area.visible,false)
  assert.ok(button.position.length()>0)
  assert.equal(mapTransform(button).position.length(),0)
  live.reset()
  assert.equal(area.visible,true)
  assert.equal(button.position.length(),0)
})
