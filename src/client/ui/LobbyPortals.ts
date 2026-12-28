import { portalHologram } from "./PortalHologram"
import * as THREE from "three"
import { insidePortal, type Portal, type QueueState } from "../../../server/shared/playRoom"
import { clipPortal } from "../../../server/shared/portalCollision"
import "./LobbyPortals.css"
// The four sides share one material and draw call. Open top and bottom.
function barrier(p:Portal) {
  const geometry=new THREE.CylinderGeometry(1,1,p.height,p.shape==="circle"?64:4,1,true,
    p.shape==="circle"?0:Math.PI/4)
  const scale=p.shape==="circle" ? .5 : Math.SQRT1_2
  geometry.scale(p.width*scale,1,p.depth*scale)
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 vUv;
      void main(){
        float y=vUv.y;
        float edge=1.-smoothstep(.004,.018,min(y,1.-y));
        float stripe=step(.48,fract(32.*vUv.x+4.*y))*step(.91,y)*step(y,.945);
        float glow=pow(abs(2.*y-1.),3.);
        gl_FragColor=vec4(mix(vec3(1.,.47,.17),vec3(1.,.85,.6),edge),.085+.24*glow+.58*edge+.38*stripe);
      }`
  })
  const wall=new THREE.Mesh(geometry,material)
  wall.position.copy(p.position)
  wall.position.y+=p.height/2
  wall.rotation.y=p.yaw
  wall.visible=false
  wall.userData.ignoreRaycast=true
  wall.raycast=()=>{}
  return wall
}


// One ground mesh and one camera-facing label per visible portal. The server
// sends only membership changes and deadlines, never per-frame countdowns.
function marker(p:Portal) {
  const platform=new THREE.Mesh(new THREE.PlaneGeometry(p.width,p.depth),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,
    uniforms:{time:{value:0},engaged:{value:0},circle:{value:p.shape==="circle"?1:0}},
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 vUv;
      uniform float time,engaged,circle;
      void main(){
        vec2 a=abs(2.*vUv-1.);
        float d=mix(max(a.x,a.y),length(a),circle);
        if(d>1.) discard;
        float pulse=fract(time*.52);
        float wave=(1.-smoothstep(.0,.09,abs(d-pulse)))*sin(pulse*3.14159);
        float rim=smoothstep(.77,1.,d);
        float line=1.-smoothstep(.008,.021,abs(d-.963));
        float ticks=step(.76,min(a.x,a.y))*step(.875,d)*step(d,.9);
        vec3 c=mix(vec3(.1,.72,1.),vec3(.18,1.,.68),engaged);
        gl_FragColor=vec4(mix(c,vec3(.91,1.,1.),max(line,ticks)),.23+.38*rim+.2*wave+.35*line+.2*ticks);
      }`
  }))
  platform.rotation.order="YXZ"
  platform.rotation.set(-Math.PI/2,p.yaw,0)
  platform.position.copy(p.position)
  platform.position.y+=.04
  platform.userData.ignoreRaycast=true
  platform.raycast=()=>{}
  const hologram=portalHologram(p)
  if(hologram){
    // A neutral recess behind the panels, without the unsplit portal's cyan sweep.
    platform.material.fragmentShader=`varying vec2 vUv; uniform float circle;
      void main(){
        vec2 a=abs(2.*vUv-1.);
        if(circle>.5 && length(a)>1.) discard;
        gl_FragColor=vec4(.035,.065,.11,.73);
      }`
    platform.add(hologram)
  }
  const tag=document.createElement("div")
  tag.className="portal-badge"
  const title=document.createElement("strong")
  title.textContent=p.name
  const counter=document.createElement("b")
  const caption=document.createElement("span")
  const bar=document.createElement("i")
  tag.append(title,counter,caption,bar)
  const teams=document.createElement("div")
  teams.className="portal-teams"
  const chips=p.sides?.map(side=>{
    const chip=document.createElement("div")
    chip.style.setProperty("--side",side.color)
    teams.append(chip)
    return chip
  })
  const choice=document.createElement("small")
  if(chips)tag.append(teams,choice)
  document.body.append(tag)
  tag.hidden=true
  return {p,platform,hologram,chips,choice,wall:barrier(p),tag,title,counter,caption,bar,last:"",anchor:platform.position.clone().add(new THREE.Vector3(0,p.labelHeight,0))}
}

export class LobbyPortals {
  private markers:ReturnType<typeof marker>[]=[]
  private state=new Map<string,QueueState>()
  private projection=new THREE.Vector3()
  private blocked:Portal[]=[]
  constructor(private scene:THREE.Scene,private portals:Portal[]) {
    this.sync(portals)
  }
  // Dragging a gate or editing its name should not rebuild the other gates.
  sync(portals:Portal[]){
    const previous=new Map(this.markers.map(m=>[m.p.id,m]))
    this.markers=[]
    this.portals=portals
    for(const p of portals) if(p.visible){
      const old=previous.get(p.id)
      if(old && old.p.shape===p.shape && old.p.width===p.width && old.p.depth===p.depth && old.p.height===p.height && JSON.stringify(old.p.sides)===JSON.stringify(p.sides)){
        previous.delete(p.id)
        old.p=p
        old.last=""
        old.title.textContent=p.name
        old.platform.position.copy(p.position)
        old.platform.position.y+=.04
        old.platform.rotation.y=old.wall.rotation.y=p.yaw
        old.wall.position.copy(p.position)
        old.wall.position.y+=p.height/2
        old.anchor.copy(old.platform.position)
        old.anchor.y+=p.labelHeight
        this.markers.push(old)
      } else {
        const m=marker(p)
        this.scene.add(m.platform,m.wall)
        this.markers.push(m)
      }
    }
    for(const m of previous.values())this.release(m)
  }
  setState(queues:QueueState[],playerId?:string){
    this.state=new Map(queues.map(q=>[q.id,q]))
    for(const m of this.markers){
      if(!m.chips)continue
      const q=this.state.get(m.p.id)
      const counts=m.chips.map(()=>0)
      for(const claim of q?.claims??[])if(claim>=0)counts[claim]++
      const index=q?.boarding?.indexOf(playerId!)??-1
      const mine=q?.claims?.[index]??-1
      if(m.hologram)m.hologram.material.uniforms.selected.value=mine
      m.chips.forEach((chip,i)=>{
        const side=m.p.sides![i]
        chip.textContent=side.name+" "+(q?.claims?counts[i]:q?.count===m.p.players?side.capacity:0)+"/"+side.capacity
        chip.dataset.selected=String(i===mine)
      })
      m.choice.textContent=mine>=0?"Tu equipo · "+m.p.sides![mine].name:
        index>=0?"Sin plaza reservada · Cambia de lado o juega al azar":"Elige una franja de color"
    }
    this.blocked=this.portals.filter(p=>{
      const q=this.state.get(p.id)
      return p.lockFull!==false && q && q.count>=p.players && !q.boarding?.includes(playerId!)
    })
  }
  constrain(body:any){
    if(!this.blocked.length || !body)return
    const from=body.translation(),next=body.nextTranslation()
    let target=next
    for(const p of this.blocked) target=clipPortal(p,from,target,.28)??target
    if(target!==next)body.setNextKinematicTranslation(target)
  }
  update(camera:THREE.Camera,player:THREE.Vector3,now:number){
    for(const m of this.markers){
      const {p,tag,platform}=m
      const q=this.state.get(p.id)
      const count=q?.count??0
      const full=p.lockFull!==false && count>=p.players
      m.wall.visible=full
      const remaining=q?.deadline==null?undefined:Math.max(0,Math.ceil((q.deadline-now)/1000))
      const inZone=insidePortal(p,player)
      platform.material.uniforms.time.value=(now%100000)/1000
      if(m.hologram)m.hologram.material.uniforms.time.value=platform.material.uniforms.time.value
      platform.material.uniforms.engaged.value=full||remaining!=null||inZone?1:0
      // Keep the queue state current even when a camera change puts the badge off-screen.
      const key=[count,remaining,inZone].join("/")
      if(m.last!==key) {
        m.last=key
        tag.dataset.active=String(inZone||remaining!=null)
        tag.dataset.full=String(full)
        m.counter.textContent=Math.min(p.players,count)+" / "+p.players
        const n=p.players-count
        m.caption.textContent=full?"Completa"+(remaining!=null?" · Salida en "+remaining+" s":""):
          remaining!=null?"Teletransporte en "+remaining+" s":
          n===1?"Falta 1 jugador":"Faltan "+n+" jugadores"
        m.bar.style.setProperty("--filled",Math.min(100,count*100/p.players)+"%")
      }
      const v=this.projection.copy(m.anchor).project(camera)
      const distance=camera.position.distanceTo(m.anchor)
      tag.hidden=v.z>1 || v.z< -1 || Math.abs(v.x)>1.1 || Math.abs(v.y)>1.08 || distance>75
      if(tag.hidden) continue
      const scale=THREE.MathUtils.clamp(14/Math.max(1,distance),.55,1)
      tag.style.transform="translate3d("+Math.round((v.x+1)*innerWidth/2)+"px,"+
        Math.round((1-v.y)*innerHeight/2)+"px,0) translate(-50%,-100%) scale("+scale+")"
    }
  }
  private release(m:ReturnType<typeof marker>){
    m.tag.remove()
    m.wall.removeFromParent()
    m.wall.material.dispose()
    m.wall.geometry.dispose()
    m.platform.removeFromParent()
    m.hologram?.geometry.dispose()
    m.hologram?.material.dispose()
    m.platform.material.dispose()
    m.platform.geometry.dispose()
  }
  dispose(){
    for(const m of this.markers)this.release(m)
    this.markers=[]
  }
}
