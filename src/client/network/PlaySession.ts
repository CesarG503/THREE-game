import type { RoomEvent, Stage } from "../../../server/shared/playRoom"
import { LobbyPortals } from "../ui/LobbyPortals"
import { insidePortal } from "../../../server/shared/playRoom"
import { gameForProfile } from "../platform/matchProfiles"
import { roomRules } from "../platform/roomMaps"

// Only the selected client compiles the scene-dependent plan. All participants
// load the map locally and install the same authoritative run after assignment.
export class PlaySession {
  private portals?:LobbyPortals
  private profileId?:string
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
    const data=lobby ? this.map.lobby ?? { ...this.map,gameConfig:{sequences:[]} } : gameForProfile(this.map,this.profileId)
    const {lobby:unused,...scene}=data
    g.loadMap(structuredClone({...scene,playerConfig:this.map.playerConfig}),progress)
    this.portals?.dispose()
    this.portals=undefined
    if(lobby && this.config.mode==="portals") this.portals=new LobbyPortals(g.sceneManager.scene,this.config.portals??[])
    const gravity=Number(this.map.gameConfig?.serverSettings?.globalGravity)
    if(Number.isFinite(gravity) && gravity>=0 && gravity<=200) {
      g.world.gravity={x:0,y:-gravity,z:0}
      g.character.gravityAcceleration=gravity
    }
  }
  private event(e:RoomEvent) {
    const g=this.game,net=g.networkManager
    if(e.type==="portalCorrection") {
      if(this.stage==="lobby"){
        const body=g.character.rigidBody
        body.setTranslation(e.position,true)
        body.setNextKinematicTranslation(e.position)
      }
    } else if(e.type==="playDenied") {
      this.ready=false
      net.reconnectEnabled=false
      net.onRoomLost=undefined
      this.message(e.reason)
    } else if(e.type==="playStage") {
      g.roomDay.resetStage()
      this.ready=false
      if(e.raceSession) net.raceSession=e.raceSession
      if(e.resetPeers) net.resetStagePeers()
      const seat=e.seat
      g.playerConfigManager.spawnRole=seat.role
      if(this.stage!==e.stage || this.profileId!==e.profileId) {
        this.profileId=e.profileId
        this.stage=e.stage
        if(g.vehicleSystem?.mounted) g.vehicleSystem.dismount(true)
        g.inventoryManager.slots.fill(null)
        g.inventoryManager.selectSlot(0)
        g.inventoryManager.updateUI()
        g.character.endRespawnProtection?.()
        g.character.currentCheckpoint=null
        g.character.stamina=g.character.staminaMax
        g.character.jumpCount=0
        g.fuegoCount=0
        g.farmingZoneCounts={}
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
      if(e.stage==="game" && e.returnAt!=null) {
        this.message("Partida finalizada")
        const update=()=>this.hud.textContent="Partida finalizada · Regreso al lobby en "+Math.max(0,Math.ceil((e.returnAt!-net.serverNow())/1000))+" s"
        update()
        this.timer=setInterval(update,250)
        return
      }
      if(e.stage==="game") {
        this.message(e.started?"":"Preparando partida · "+e.count+" / "+e.minimum)
        return
      }
      this.portals?.setState(e.queues??[],net.playerId)
      const update=()=>{
        const position=g.character.getPosition()
        const zone=this.config.mode==="portals"?this.config.portals?.find(p=>insidePortal(p,position)):undefined
        const queue=e.queues?.find(q=>q.id===(this.config.mode==="groups"?"auto":zone?.id))
        const end=queue?.deadline??e.deadline
        const remaining=end==null?null:Math.max(0,Math.ceil((end-net.serverNow())/1000))
        if(this.config.mode==="portals" || this.config.mode==="groups"){
          const count=queue?.count??0
          const needed=zone?.players??e.minimum
          const waiting=queue?.boarding && !queue.boarding.includes(net.playerId)
          const progress=waiting?"En cola para el siguiente grupo":Math.min(count,needed)+" / "+needed+
            (remaining==null?" jugadores":" · Salida en "+remaining+" s")
          const hint=this.config.mode==="portals" && !zone?"Entra en una zona para jugar":
            (zone?zone.name+" · ":"")+progress+
            (zone?" · Sal de la zona para salir de la cola":"")
          this.hud.textContent="Lobby · "+e.count+(e.count===1?" presente":" presentes")+" · "+
            (e.matches===1?"1 partida activa":(e.matches??0)+" partidas activas")+"\n"+hint
          return
        }
        this.hud.textContent=this.config.name+"  ·  "+e.count+" / "+(e.limit||"∞")+" jugadores\n"+
          (remaining==null?"Esperando jugadores · mínimo "+e.minimum:"La partida empieza en "+remaining+" s")
      }
      this.message("Lobby")
      update()
      if(e.deadline!=null || e.queues) this.timer=setInterval(update,250)
    }
  }
  get blocked(){return !this.ready}
  constrainPortals(){this.portals?.constrain(this.game.character.rigidBody)}
  renderPortals(){
    if(this.portals) this.portals.update(this.game.sceneManager.camera,this.game.character.getPosition(),this.game.networkManager.serverNow())
  }
  dispose(){clearInterval(this.timer);this.portals?.dispose();this.hud.remove()}
}
