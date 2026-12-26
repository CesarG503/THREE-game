import * as THREE from "three"
import { insidePortal, type Portal, type QueueState } from "../../../server/shared/playRoom"
import "./LobbyPortals.css"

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
  const tag=document.createElement("div")
  tag.className="portal-badge"
  const title=document.createElement("strong")
  title.textContent=p.name
  const counter=document.createElement("b")
  const caption=document.createElement("span")
  const bar=document.createElement("i")
  tag.append(title,counter,caption,bar)
  document.body.append(tag)
  tag.hidden=true
  return {p,platform,tag,counter,caption,bar,last:"",anchor:platform.position.clone().add(new THREE.Vector3(0,p.labelHeight,0))}
}

export class LobbyPortals {
  private markers:ReturnType<typeof marker>[]=[]
  private state=new Map<string,QueueState>()
  private projection=new THREE.Vector3()
  constructor(scene:THREE.Scene,portals:Portal[]) {
    for(const p of portals) if(p.visible){
      const m=marker(p)
      scene.add(m.platform)
      this.markers.push(m)
    }
  }
  setState(queues:QueueState[]){
    this.state=new Map(queues.map(q=>[q.id,q]))
  }
  update(camera:THREE.Camera,player:THREE.Vector3,now:number){
    for(const m of this.markers){
      const {p,tag,platform}=m
      const q=this.state.get(p.id)
      const count=q?.count??0
      const remaining=q?.deadline==null?undefined:Math.max(0,Math.ceil((q.deadline-now)/1000))
      const inZone=insidePortal(p,player)
      platform.material.uniforms.time.value=(now%100000)/1000
      platform.material.uniforms.engaged.value=remaining!=null||inZone?1:0
      const v=this.projection.copy(m.anchor).project(camera)
      const distance=camera.position.distanceTo(m.anchor)
      tag.hidden=v.z>1 || v.z< -1 || Math.abs(v.x)>1.1 || Math.abs(v.y)>1.08 || distance>75
      if(tag.hidden) continue
      const scale=THREE.MathUtils.clamp(14/Math.max(1,distance),.55,1)
      tag.style.transform="translate3d("+Math.round((v.x+1)*innerWidth/2)+"px,"+
        Math.round((1-v.y)*innerHeight/2)+"px,0) translate(-50%,-100%) scale("+scale+")"
      const key=[count,remaining,inZone].join("/")
      if(m.last===key) continue
      m.last=key
      tag.dataset.active=String(inZone||remaining!=null)
      m.counter.textContent=Math.min(p.players,count)+" / "+p.players
      const n=p.players-count
      m.caption.textContent=remaining!=null?"Teletransporte en "+remaining+" s":
        n===1?"Falta 1 jugador":"Faltan "+n+" jugadores"
      m.bar.style.setProperty("--filled",Math.min(100,count*100/p.players)+"%")
    }
  }
  dispose(){
    for(const m of this.markers){
      m.tag.remove()
      m.platform.removeFromParent()
      m.platform.material.dispose()
      m.platform.geometry.dispose()
    }
    this.markers=[]
  }
}
