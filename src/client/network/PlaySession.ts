import type { RoomEvent, Stage } from "../../../server/shared/playRoom"
import { roomRules } from "../platform/roomMaps"

// Only the selected client compiles the scene-dependent plan. All participants
// load the map locally and install the same authoritative run after assignment.
export class PlaySession {
  private stage:Stage
  private hud=document.createElement("div")
  private timer?:ReturnType<typeof setInterval>
  private config
  private ready=false
  constructor(private game:any,private map:any,version:string) {
    this.config=roomRules(map,version)
    this.stage=this.config.wait?"lobby":"game"
    const net=game.networkManager
    net.play=this.config
    net.onRoomEvent=(event:RoomEvent)=>this.event(event)
    net.onRoomLost=()=>{this.ready=false; this.message("Reconectando a la sala…")}
    this.hud.id="play-room-status"
    this.hud.setAttribute("role","status")
    this.hud.style.cssText="position:fixed;z-index:1200;top:14%;left:50%;transform:translateX(-50%);padding:13px 21px;border:1px solid #477085;border-radius:14px;color:#edfaff;background:#0a1c2fed;font:600 15px system-ui;text-align:center;white-space:pre-line;pointer-events:none;box-shadow:0 5px 28px #0004"
    document.body.append(this.hud)
    this.message("Entrando en la sala…")
  }
  private message(text:string) {
    clearInterval(this.timer)
    this.hud.hidden=!text
    this.hud.textContent=text
  }
  load(progress?:any) {
    const g=this.game
    g.environmentConfig={}
    const lobby=this.stage==="lobby"
    const data=lobby ? this.map.lobby ?? { ...this.map,gameConfig:{sequences:[]} } : this.map
    const {lobby:unused,...scene}=data
    g.loadMap(structuredClone({...scene,playerConfig:this.map.playerConfig}),progress)
    const gravity=Number(this.map.gameConfig?.serverSettings?.globalGravity)
    if(Number.isFinite(gravity) && gravity>=0 && gravity<=200) {
      g.world.gravity={x:0,y:-gravity,z:0}
      g.character.gravityAcceleration=gravity
    }
  }
  private event(e:RoomEvent) {
    const g=this.game,net=g.networkManager
    if(e.type==="playDenied") {
      this.ready=false
      net.reconnectEnabled=false
      net.onRoomLost=undefined
      this.message(e.reason)
    } else if(e.type==="playStage") {
      g.roomDay.resetStage()
      this.ready=false
      const seat=e.seat
      g.playerConfigManager.spawnRole=seat.role
      if(this.stage!==e.stage) {
        this.stage=e.stage
        net.deadPlayerIds.clear()
        net.recentKills.length=0
        g.paintSystem.reset()
        for(const item of [...g.itemDropManager.droppedItems]) g.itemDropManager.removeItemByDropId(item.dropId)
        g.pendingItemPickups.clear()
        this.load()
      }
      g.playerConfigManager.applyConfiguration()
      g.deathManager.reset()
      const c=g.character
      c.team=seat.team
      c.startPosition.copy(seat.position)
      c.verticalVelocity=0
      c.respawnAt(c.startPosition.clone().copy(e.resumed??seat.position))
      g.cameraController.theta=g.cameraController.fpYaw=seat.yaw
      net.socket.send(JSON.stringify({type:"stageReady",stage:e.stage}))
    } else if(e.type==="stagePlan" && e.stage===this.stage) {
      net.socket.send(JSON.stringify({type:"stageReady",stage:e.stage,plan:g.roomDay.buildPlan(true)}))
    } else if(e.type==="playStatus" && e.stage===this.stage) {
      this.ready=e.started
      if(e.stage==="game") {
        this.message(e.started?"":"Preparando partida · "+e.count+" / "+e.minimum)
        return
      }
      const update=()=>{
        const remaining=e.deadline==null?null:Math.max(0,Math.ceil((e.deadline-net.serverNow())/1000))
        this.hud.textContent=this.config.name+"  ·  "+e.count+" / "+(e.limit||"∞")+" jugadores\n"+
          (remaining==null?"Esperando jugadores · mínimo "+e.minimum:"La partida empieza en "+remaining+" s")
      }
      this.message("Lobby")
      update()
      if(e.deadline!=null) this.timer=setInterval(update,250)
    }
  }
  get blocked(){return !this.ready}
  dispose(){clearInterval(this.timer);this.hud.remove()}
}
