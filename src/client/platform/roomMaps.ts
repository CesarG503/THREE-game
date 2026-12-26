import type { RoomRules, Spawn, Stage, Portal } from "../../../server/shared/playRoom"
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

export function portalData(o:any, minimum:number, delay:number, limit:number):Portal {
  const p=o.logicProperties, scale=o.originalScale??{}
  return {id:o.uuid,name:String(p.name||"Partida").slice(0,60),position:{x:o.pos.x,y:o.pos.y,z:o.pos.z},
    width:Math.abs(scale.x||2),depth:Math.abs(scale.z||2),shape:scale.shapeType==="square"?"square":"circle",
    yaw:o.rot?.y??0,height:bounded(p.portalHeight,1,30,3),visible:p.showSpawn!==false,
    players:p.customPlayers?bounded(p.portalPlayers,1,limit||1024,minimum):minimum,
    delay:p.customDelay?bounded(p.portalDelay,0,600,delay):delay,labelHeight:bounded(p.labelHeight,1,30,3)}
}

export function roomRules(map:any,version=""):RoomRules {
  const s=map.gameConfig?.serverSettings??{}
  const a=map.playerConfig?.assignments??{}
  const game=spawns(map.objects.filter((o:any)=>s.duelOnly ? o.logicProperties?.exampleDuel :
    !s.skipDuelBases || !o.logicProperties?.exampleDuel),a)
  const lobby=spawns(map.lobby?.objects??[],a)
  const capacity=game.reduce((n,p)=>n+(p.fallback?0:p.capacity),0)
  const mode=s.maxPlayersMode??(s.maxPlayers==="auto_spawns"?"spawnpoints":s.maxPlayers>0?"manual":"unlimited")
  const limit=mode==="spawnpoints"?Math.min(1024,capacity):mode==="manual"?bounded(s.maxPlayersManualValue??s.maxPlayers,1,1024,10):0
  const wait=!!s.lobbyMode
  const minimum=wait ? (s.waitFull && limit ? limit : bounded(s.minPlayers,1,limit||1024,limit||2)) : 1
  const defaultRole=a.defaultProfileId && a.defaultProfileId!=="admin_tester"?a.defaultProfileId:"default"
  const delay=bounded(s.countdown,0,600,5)
  const portals:Portal[]=(map.lobby?.objects??[]).filter((o:any)=>o.type==="spawn_point" && o.logicProperties?.spawnMode==="portal" && o.logicProperties.enabled!==false)
    .map((o:any)=>portalData(o,minimum,delay,limit))
  const matchmaking=wait?s.matchmaking??"single":"single"
  const required=matchmaking==="portals" && portals.length?Math.max(...portals.map(p=>p.players)):minimum
  return {name:String(s.matchName||"Mi partida").slice(0,80),wait,minimum,limit,delay,
    mode:matchmaking, portals, lobbyLimit:bounded(s.lobbyLimit,required,1024,Math.max(32,required)),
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
  get hasLobby(){return !!this.lobby}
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
