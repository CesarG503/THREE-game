import test, {after} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {Vector3,Quaternion,Euler} from 'three'

const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true}})
after(()=>vite.close())
const {ActionMotion}=await vite.ssrLoadModule('/src/client/character/models/animations/ActionMotion.ts')
const {ROLL_MS}=await vite.ssrLoadModule('/server/shared/sword.ts')
const state=()=>({position:new Vector3(),rotation:-Math.PI,pitch:.21,grounded:true,vertical:0,moving:true,running:false,crouch:false,attacking:false,sword:true})
const pose=(q,a)=>q.multiply(new Quaternion().setFromEuler(new Euler(a.x,a.y,a.z)))
function walk(driver,s,x,z,n=40){
  for(let i=0;i<n;i++){
    s.position.x+=x/60;s.position.z+=z/60
    driver.sample(1/60,s)
  }
  return driver.frame
}

test('strafe and backpedal aim independently of the hips, including during guard',()=>{
  for(const [x,z] of [[-5,0],[5,0],[0,-5],[4,-4]]){
    const s=state(),driver=new ActionMotion()
    s.action={cue:{move:'guard'},age:480}
    const frame=walk(driver,s,x,z),j=frame.joints
    const facing=new Quaternion()
    for(const a of [j.body,j.torso,j.head])pose(facing,a)
    const dir=new Vector3(0,0,1).applyQuaternion(facing)
    assert.ok(dir.distanceTo(new Vector3(0,Math.sin(s.pitch),Math.cos(s.pitch)))<.001)
    if(x)assert.ok(Math.sign(x)*j.body.y>.2)
    const armX=j.armR.x,knee=frame.bends.kneeR
    walk(driver,s,x,z,8)
    assert.ok(Math.abs(knee-frame.bends.kneeR)>.03)
    assert.equal(j.armR.x,armX)
  }
})

test('anticipation, roll about the travel axis and recovery do not leak into another actor',()=>{
  const s=state(),driver=new ActionMotion(),other=new ActionMotion()
  const neutral=structuredClone(walk(other,s,0,0))
  for(const [dx,dz] of [[1,0],[-1,0],[0,-1]]){
    const at=t=>{
      s.action={cue:{move:'dash',roll:true,dx,dz},age:t*ROLL_MS}
      return structuredClone(driver.sample(1/60,s))
    }
    const start=at(0),crouched=at(.14),inverted=at(.51),end=at(1)
    assert.ok(crouched.lift<start.lift)
    assert.ok(inverted.bends.kneeR>1.7)
    const up=new Vector3(0,1,0)
    assert.ok(up.applyQuaternion(pose(new Quaternion(),inverted.joints.body)).y<-.98)
    assert.ok(end.lift>crouched.lift)
    assert.ok(end.bends.kneeR<inverted.bends.kneeR)
  }
  assert.deepEqual(other.frame,neutral)
})

test('acceleration, braking, curved motion and landing have distinct transient poses',()=>{
  const s=state(),driver=new ActionMotion()
  walk(driver,s,0,0)
  const acceleration=walk(driver,s,0,9,5).joints.torso.x
  const cruise=walk(driver,s,0,9,50).joints.torso.x
  const brake=walk(driver,s,0,0,4).joints.torso.x
  assert.ok(acceleration>cruise && cruise>brake)
  for(let i=0;i<16;i++){s.rotation+=.13;walk(driver,s,0,6,1)}
  assert.ok(Math.abs(driver.frame.joints.torso.z)>.2)
  s.grounded=false;s.vertical=-9
  const falling=walk(driver,s,0,0,35).lift
  s.grounded=true
  const landed=walk(driver,s,0,0,1).lift
  assert.ok(falling>landed && walk(driver,s,0,0,35).lift>landed)
  s.position.set(200,100,80)
  driver.sample(.8,s)
  assert.ok(Math.abs(driver.frame.joints.torso.z)<.04)
})

test('contact layers, rapid direction changes and frame stalls stay finite',()=>{
  const s=state(),driver=new ActionMotion()
  for(const dt of [0,1/144,1/30,1/10,.95]){
    for(const contact of ['wall','crawl','vault','climb',undefined]){
      s.contact=contact;s.crouch=contact==='crawl'
      for(let i=0;i<40;i++){
        s.position.x+=.06;s.rotation=i%2?Math.PI-.01:-Math.PI+.01
        const {joints,bends,lift}=driver.sample(dt,s)
        for(const a of Object.values(joints))assert.ok(Object.values(a).every(Number.isFinite))
        for(const bend of Object.values(bends))assert.ok(bend>=0&&bend<=Math.PI)
        assert.ok(Math.abs(lift)<.6)
      }
    }
  }
})

test('GLB retargets the sword arm to named bones, restores the base and ignores missing rigs', async()=>{
  const {GLBEmoteRig}=await vite.ssrLoadModule('/src/client/character/emotes/GLBEmoteRig.ts')
  const {Group,Bone}=await import('three')
  const root=new Group()
  assert.equal(new GLBEmoteRig(root).ok,false)
  function bone(parent,name,x,y){
    const node=new Bone()
    node.name='mixamorig'+name
    node.position.set(x,y,0)
    parent.add(node)
    return node
  }
  const pelvis=bone(root,'Hips',0,1)
  const spine=bone(pelvis,'Spine',0,.1)
  const shoulder=bone(spine,'RightArm',-.2,.35)
  const elbow=bone(shoulder,'RightForeArm',-.32,0)
  const hand=bone(elbow,'RightHand',-.28,0)
  const rig=new GLBEmoteRig(root)
  assert.equal(rig.rightHand,hand)
  const s=state()
  s.action={cue:{move:'guard'},age:600}
  const frame=walk(new ActionMotion(),s,0,0)
  const neutral=hand.getWorldPosition(new Vector3())
  for(let i=0;i<30;i++){
    rig.apply(frame,1)
    assert.ok(hand.getWorldPosition(new Vector3()).z>.2)
    rig.restore()
    assert.ok(hand.getWorldPosition(new Vector3()).distanceTo(neutral)<1e-6)
  }
})

test('legacy polygon binds knees and elbows only for the new layer',async()=>{
  const {PolygonModel}=await vite.ssrLoadModule('/src/client/character/models/polygon/PolygonModel.ts')
  const {Scene}=await import('three')
  const model=new PolygonModel(new Scene())
  model.setVisible(true)
  const leg=model.polyLeftLeg,shoe=leg.children[1]
  const s=state()
  s.crouch=true
  model.avatarMotion={frame:walk(new ActionMotion(),s,0,0)}
  for(let i=0;i<10;i++)model.update(1/60,false)
  assert.notEqual(shoe.parent,leg)
  assert.ok(shoe.parent.rotation.x>1)
  model.avatarMotion.frame=undefined
  model.update(1/60,false)
  assert.equal(shoe.parent,leg)
  assert.equal(leg.children.length,2)
  assert.equal(leg.children[0].scale.y,1)
  assert.equal(leg.children[0].position.y,-.35)
})

test('chained moving jumps change lead, tuck and extension in all eight directions',()=>{
  for (const [x,z] of [[0,5],[0,-5],[5,0],[-5,0],[4,4],[4,-4],[-4,4],[-4,-4]]) {
    const s=state(),driver=new ActionMotion()
    const shapes=new Set()
    walk(driver,s,x,z)
    for (let jump=1;jump<=6;jump++) {
      s.jump=jump;s.grounded=false;s.vertical=10
      const frame=walk(driver,s,x,z,17)
      const {legR,legL,torso}=frame.joints
      assert.ok((legL.x-legR.x)*(jump%2?1:-1)>.27)
      if (x) assert.ok(torso.z*x<0)
      shapes.add([legR.x,legL.x,frame.bends.kneeR,frame.bends.kneeL].map(v=>v.toFixed(1)).join('/'))
      s.vertical=-10
      walk(driver,s,x,z,15)
      s.grounded=true;s.jump=0
      walk(driver,s,x,z,1)
    }
    assert.equal(shapes.size,6)
  }
})

test('mid-air sword guard survives a jump change even when a landing snapshot is missed',()=>{
  const s=state(),driver=new ActionMotion()
  s.action={cue:{move:'guard'},age:460}
  s.grounded=false;s.jump=1;s.vertical=8
  const a=structuredClone(walk(driver,s,3,4))
  s.jump=2
  const b=walk(driver,s,3,4)
  assert.ok(Math.abs(a.joints.legL.x-b.joints.legL.x)>.4)
  assert.equal(a.joints.armR.x,b.joints.armR.x)
  assert.deepEqual(a.grip,b.grip)
})
