import { reserveSeat, type RoomRules, type Spawn, type Stage, type Portal, type Seat } from "../../../server/shared/playRoom"
import { compileProfile, createMatchProfile, type MatchProfile, type MatchPreset } from "./matchProfiles"
import { LobbyPortals } from "../ui/LobbyPortals"
import { createEmptyMapData } from "./mapDefaults"

const bounded=(v:unknown,min:number,max:number,fallback:number)=>
  Math.max(min,Math.min(max,Number.isFinite(Number(v))?Math.floor(Number(v)):fallback))

export function spawns(objects:any[], assignments:any={}):Spawn[] {
  return objects.flatMap((o,i)=>{
    const p=o.logicProperties??{}
    if(o.type!=="spawn_point" || p.enabled===false || p.spawnMode==="portal") return []
    const scale=o.originalScale??{}
    const team=String(p.team??"").trim()
    const role=p.roleId || (Object.hasOwn(assignments.teamProfiles??{},team)?assignments.teamProfiles[team]:"") || ""
    return [{
      id:o.uuid||"spawn-"+i,name:String(p.name||o.customName||"Spawn "+(i+1)).slice(0,100),
      position:{x:o.pos.x,y:o.pos.y+Math.abs(scale.y??.05)/2+Number(p.spawnHeight??1.2),z:o.pos.z},
      yaw:o.rot?.y??0,width:Math.abs(scale.x||2),depth:Math.abs(scale.z||2),shape:scale.shapeType==="square"?"square":"circle",
      zone:p.spawnMode==="zone",random:p.scatter!=="grid",order:bounded(p.order,0,99999,1),
      capacity:bounded(p.capacity,1,1024,1),team,role,fallback:!!p.isDefault
    }]
  })
}

export function portalData(o:any, minimum:number, delay:number, limit:number,profile?:{id:string;players:number}):Portal {
  const p=o.logicProperties, scale=o.originalScale??{}
  return {id:o.uuid,lockFull:p.lockFull!==false,profileId:profile?.id,name:String(p.name||"Partida").slice(0,60),position:{x:o.pos.x,y:o.pos.y,z:o.pos.z},
    width:Math.abs(scale.x||2),depth:Math.abs(scale.z||2),shape:scale.shapeType==="square"?"square":"circle",
    yaw:o.rot?.y??0,height:bounded(p.portalHeight,1,30,3),visible:p.showSpawn!==false,
    players:profile?profile.players:p.customPlayers?bounded(p.portalPlayers,1,limit||1024,minimum):minimum,
    delay:p.customDelay?bounded(p.portalDelay,0,600,delay):delay,labelHeight:bounded(p.labelHeight,1,30,3)}
}

export function roomRules(map:any,version=""):RoomRules {
  const s=map.gameConfig?.serverSettings??{}
  const a=map.playerConfig?.assignments??{}
  const game=spawns(map.objects.filter((o:any)=>!o.logicProperties?.matchOnly && (s.duelOnly ? o.logicProperties?.exampleDuel :
    !s.skipDuelBases || !o.logicProperties?.exampleDuel)),a)
  const lobby=spawns(map.lobby?.objects??[],a)
  const capacity=game.reduce((n,p)=>n+(p.fallback?0:p.capacity),0)
  const mode=s.maxPlayersMode??(s.maxPlayers==="auto_spawns"?"spawnpoints":s.maxPlayers>0?"manual":"unlimited")
  const limit=mode==="spawnpoints"?Math.min(1024,capacity):mode==="manual"?bounded(s.maxPlayersManualValue??s.maxPlayers,1,1024,10):0
  const wait=!!s.lobbyMode
  const minimum=wait ? (s.waitFull && limit ? limit : bounded(s.minPlayers,1,limit||1024,limit||2)) : 1
  const defaultRole=a.defaultProfileId && a.defaultProfileId!=="admin_tester"?a.defaultProfileId:"default"
  const delay=bounded(s.countdown,0,600,5)
  const bases=new Map(spawns(map.objects,a).map(b=>[b.id,b]))
  const profiles=(s.matchProfiles??[]).map((m:MatchProfile)=>compileProfile(m,bases))
  const modes=new Map<string,ReturnType<typeof compileProfile>>(profiles.map(m=>[m.id,m]))
  const portals:Portal[]=(map.lobby?.objects??[]).filter((o:any)=>o.type==="spawn_point" && o.logicProperties?.spawnMode==="portal" && o.logicProperties.enabled!==false)
    .flatMap((o:any)=>{
      const id=o.logicProperties.profileId
      const profile=modes.get(id)
      // A deleted or disabled base must not silently start another mode.
      if(id && (!profile || profile.game.reduce((n,b)=>n+b.capacity,0)!==profile.players || profile.players<1 || profile.players>1024))return []
      return [portalData(o,minimum,delay,limit,profile)]
    })
  const matchmaking=wait?s.matchmaking??"single":"single"
  const required=matchmaking==="portals" && portals.length?Math.max(...portals.map(p=>p.players)):minimum
  return {name:String(s.matchName||"Mi partida").slice(0,80),wait,minimum,limit,delay,
    mode:matchmaking, portals, profiles:profiles.filter(m=>portals.some(p=>p.profileId===m.id)), lobbyLimit:bounded(s.lobbyLimit,required,1024,Math.max(32,required)),
    returnDelay:wait && s.returnToLobby ? bounded(s.returnDelay,0,600,5) : undefined,
    late:s.allowLateJoin!==false,distribution:s.distribution??"balanced",fallback:s.defaultSpawn==="personalizado"?"personalizado":
      s.defaultSpawn==="origen"?"origen":"auto",game,lobby,defaultRole,version}
}

// The active scene is a working copy. Only the map root owns player profiles
// and admission settings. Saving from either canvas always serializes the pair.
export class RoomMaps {
  stage:Stage="game"
  private main?:any
  private lobby?:any
  private positions:Partial<Record<Stage,any>>={}
  constructor(private game:any, private capture:()=>any, private build:(data:any,progress?:any,replace?:boolean)=>void) {}
  private preview?:LobbyPortals
  private previewKey=""
  private checkAt=0
  previewFull?:string
  get hasLobby(){return !!this.lobby}
  createProfile(preset:MatchPreset) {
    if(!this.main || this.stage!=="lobby")return
    const objects=this.main.objects
    const manager=this.game.playerConfigManager
    const main={...this.main,playerConfig:manager.saveData(),gameConfig:{
      ...this.main.gameConfig,serverSettings:this.game.constructionMenu.logicSystem.gameConfig.serverSettings}}
    let bases=spawns(objects,main.playerConfig.assignments).filter(b=>!b.fallback)
    if(preset==="copy"){
      const rules=roomRules(main)
      const seats:Seat[]=[]
      const slots=new Map<string,number>()
      for(let i=0;i<rules.minimum;i++){
        const seat=reserveSeat(rules,"game",seats,()=>.5)
        seats.push(seat)
        slots.set(seat.spawn,(slots.get(seat.spawn)??0)+1)
      }
      bases=rules.game.filter(b=>slots.has(b.id)).map(b=>({...b,capacity:slots.get(b.id)!}))
    }
    // Dedicated bases are editable on the main canvas and never change the
    // automatic capacity or default assignment of existing game types.
    if(preset!=="copy" || !bases.length){
      const zones=preset==="copy"?spawns(objects).filter(b=>b.zone && b.id && !b.fallback).slice(0,2):bases.filter(b=>b.zone)
      for(let i=zones.length;i<2;i++){
        const data={uuid:crypto.randomUUID(),type:"spawn_point",color:i?0xffa143:0x48afe8,
          originalScale:{x:5,y:.05,z:5,shapeType:"square"},
          pos:{x:i?6:-6,y:.04,z:0},rot:{x:0,y:i?-Math.PI/2:Math.PI/2,z:0},
          logicProperties:{name:"Base "+(i?"B":"A"),order:i+1,capacity:2,spawnMode:"zone",matchOnly:true,scatter:"grid"}}
        objects.push(data)
        zones.push(spawns([data])[0]!)
      }
      bases=zones
    }
    return createMatchProfile(preset,main,bases,manager)
  }
  renderPortals(){
    if(this.stage!=="lobby" || !this.main)return
    const now=performance.now(), g=this.game
    if(now>=this.checkAt){
      this.checkAt=now+100
      const scene=g.sceneManager.scene
      const objects=[]
      for(const obj of scene.children){
        const d=obj.userData
        if(d.mapObjectType!=="spawn_point") continue
        const portal=d.logicProperties?.spawnMode==="portal"
        // Keep the original mesh pickable for the editor's transform tools.
        const preview=portal && d.logicProperties.enabled!==false && d.logicProperties.showSpawn!==false
        obj.material.visible=!portal
        if(obj.children[0])obj.children[0].visible=!portal
        if(preview)objects.push({...d,type:"spawn_point",pos:obj.position,rot:obj.rotation})
      }
      const settings=g.constructionMenu.logicSystem.gameConfig.serverSettings
      const key=JSON.stringify([this.previewFull,objects.map(o=>[o.uuid,o.pos.x,o.pos.y,o.pos.z,o.rot.y,o.originalScale,o.logicProperties]),
        settings?.lobbyMode,settings?.matchmaking,settings?.minPlayers,settings?.countdown,settings?.waitFull,settings?.maxPlayersMode,settings?.maxPlayersManualValue,
        settings?.matchProfiles?.map((m:MatchProfile)=>[m.id,m.slots])])
      if(key!==this.previewKey){
        this.previewKey=key
        const rules=roomRules({...this.main,gameConfig:{serverSettings:settings},lobby:{objects}})
        const portals=rules.mode==="portals"?rules.portals??[]:[]
        if(this.preview)this.preview.sync(portals)
        else this.preview=new LobbyPortals(scene,portals)
        this.preview.setState(portals.map(p=>({id:p.id,count:p.id===this.previewFull?p.players:0})))
      }
    }
    this.preview?.update(g.sceneManager.camera,g.character.getPosition(),now)
  }
  dispose(){
    this.preview?.dispose()
    this.preview=undefined
    this.previewKey=""
    this.previewFull=undefined
    this.checkAt=0
  }
  save() {
    const current=this.capture()
    if(this.stage==="game") return this.lobby ? {...current,lobby:this.lobby} : current
    const {serverSettings,...gameConfig}=current.gameConfig
    const lobby={objects:current.objects,hierarchy:current.hierarchy,environmentConfig:current.environmentConfig,gameConfig}
    return {...this.main,timestamp:current.timestamp,playerConfig:current.playerConfig,
      gameConfig:{...this.main.gameConfig,serverSettings},lobby}
  }
  load(data:any,progress?:any,replace=false) {
    if(!data?.objects) return this.build(data,progress,replace)
    this.dispose()
    this.positions={}
    this.stage="game"
    this.main=undefined
    this.lobby=Array.isArray(data.lobby?.objects)?data.lobby:undefined
    if(this.game.gameMode==="editor") this.game.networkManager.editingLobby=false
    this.build(data,progress,replace)
    this.game.constructionMenu?.gameConfigPanel?.render()
  }
  edit(stage:Stage) {
    if(stage===this.stage || this.game.gameMode!=="editor" || this.game.roomDay?.linked) return
    const g=this.game
    this.dispose()
    this.positions[this.stage]=g.character.getPosition()
    const map=structuredClone(this.save())
    if(!map.lobby) {
      const empty=createEmptyMapData()
      map.lobby={objects:[],hierarchy:[],gameConfig:empty.gameConfig,environmentConfig:empty.environmentConfig}
      map.gameConfig.serverSettings.lobbyMode=true
    }
    this.lobby=map.lobby
    this.main=stage==="lobby"?map:undefined
    this.stage=stage
    g.networkManager.editingLobby=stage==="lobby"
    g.editorSelection?.clear()
    g.editorHistory?.clear()
    g.editorClipboard?.clear()
    g.roomDay.resetStage()
    g.environmentConfig={}
    this.build(stage==="game"?map:{...map.lobby,playerConfig:map.playerConfig,
      gameConfig:{...map.lobby.gameConfig,serverSettings:map.gameConfig.serverSettings}})
    const pos=this.positions[stage]??{x:0,y:5,z:0}
    g.character.rigidBody.setTranslation(pos,true)
    g.character.rigidBody.setNextKinematicTranslation(pos)
    g.constructionMenu.refreshLogicList()
    g.constructionMenu.gameConfigPanel.render()
  }
}
