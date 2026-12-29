import { SWORD_ID,skillKit } from "../../../server/shared/sword"
import { riftSettings, RIFT_ID } from "../../../server/shared/rift"
import { portalSides } from "./portalSides"
import { receiveGarage } from "../editor/spawnGarage"
import { vehicleBindings } from "./spawnVehicles"
import { reserveSeat, type Spawn, type RoomRules, type Stage, type Portal, type Seat } from "../../../server/shared/playRoom"
import { DEFAULT_GROUP, groupId, spawnGroups, spawns, compileProfile, validProfile, createMatchProfile, teamPreset, playableRoads, type MatchProfile, type MatchPreset } from "./matchProfiles"
import { LobbyPortals } from "../ui/LobbyPortals"
import { createEmptyMapData } from "./mapDefaults"

const bounded=(v:unknown,min:number,max:number,fallback:number)=>
  Math.max(min,Math.min(max,Number.isFinite(Number(v))?Math.floor(Number(v)):fallback))

export { spawns } from "./matchProfiles"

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
  const vehicles=vehicleBindings(map)
  const tag=(b:Spawn)=>{
    const link=vehicles.get(b.id)
    if(link)b.vehicle=link.bike.uuid
  }
  game.forEach(tag)
  const capacity=game.reduce((n,p)=>n+(p.fallback?0:p.capacity),0)
  const mode=s.maxPlayersMode??(s.maxPlayers==="auto_spawns"?"spawnpoints":s.maxPlayers>0?"manual":"unlimited")
  const limit=mode==="spawnpoints"?Math.min(1024,capacity):mode==="manual"?bounded(s.maxPlayersManualValue??s.maxPlayers,1,1024,10):0
  const wait=!!s.lobbyMode
  const minimum=wait ? (s.waitFull && limit ? limit : bounded(s.minPlayers,1,limit||1024,limit||2)) : 1
  const defaultRole=a.defaultProfileId && a.defaultProfileId!=="admin_tester"?a.defaultProfileId:"default"
  const delay=bounded(s.countdown,0,600,5)
  const bases=new Map(spawns(map.objects,a).map(b=>[b.id,b]))
  bases.forEach(tag)
  const profiles=(s.matchProfiles??[]).map((m:MatchProfile)=>compileProfile(m,bases))
  const modes=new Map<string,ReturnType<typeof compileProfile>>(profiles.map(m=>[m.id,m]))
  const roads=new Set(playableRoads(map).map(o=>o.uuid))
  const missingRoads=new Set((s.matchProfiles??[]).filter((m:MatchProfile)=>m.raceRoadId && !roads.has(m.raceRoadId)).map(m=>m.id))
  const portals:Portal[]=(map.lobby?.objects??[]).filter((o:any)=>o.type==="spawn_point" && o.logicProperties?.spawnMode==="portal" && o.logicProperties.enabled!==false)
    .flatMap((o:any)=>{
      const id=o.logicProperties.profileId
      const profile=modes.get(id)
      // A deleted or disabled base must not silently start another mode.
      if(id && (!profile || !validProfile(profile) || missingRoads.has(id)))return []
      const portal=portalData(o,minimum,delay,limit,profile)
      if(o.logicProperties.teamSelection){
        const sides=portalSides(o.logicProperties,profile?.game??game,portal.players,map.playerConfig?.profiles)
        if(sides.length>1)portal.sides=sides
      }
      return [portal]
    })
  const matchmaking=wait?s.matchmaking??"single":"single"
  const required=matchmaking==="portals" && portals.length?Math.max(...portals.map(p=>p.players)):minimum
  const roles = Array.isArray(map.playerConfig?.profiles) ? map.playerConfig.profiles : []
  const swordRoles=roles.filter((p:any)=>Array.isArray(p?.initialInventory?.slots) &&
    p.initialInventory.slots.some((i:any)=>i?.id===SWORD_ID)).map((p:any)=>p.id)
  const swordKits=roles.flatMap((p:any)=>
    (Array.isArray(p?.initialInventory?.slots) ? p.initialInventory.slots : []).flatMap((item:any,slot:number)=>item?.id===SWORD_ID ?
      [{role:p.id,slot,kit:skillKit(item.blade)}]:[]))
  const riftKits=roles.flatMap((p:any)=>
    (Array.isArray(p?.initialInventory?.slots) ? p.initialInventory.slots : []).flatMap((item:any,slot:number)=>item?.id===RIFT_ID ?
      [{role:p.id,slot,settings:riftSettings(item.rift)}]:[]))
  return {...(swordRoles.length?{swordRoles,swordKits}:{}),...(riftKits.length?{riftKits}:{}),name:String(s.matchName||"Mi partida").slice(0,80),wait,minimum,limit,delay,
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
  createProfile(preset:MatchPreset,group=DEFAULT_GROUP,roadId?:string) {
    const g=this.game,manager=g.playerConfigManager
    const main=this.save()
    const objects=main.objects
    const settings=main.gameConfig.serverSettings
    let bases=spawns(objects,main.playerConfig?.assignments).filter(b=>!b.fallback && groupId(b)===group)
    if(preset==="points") return bases.length?createMatchProfile(preset,main,bases,manager):undefined
    if(preset==="copy"){
      const rules=roomRules(main)
      const seats:Seat[]=[]
      const slots=new Map<string,number>()
      const pool=rules.game.filter(b=>groupId(b)===group)
      if(pool.length){
        for(let i=0;i<rules.minimum;i++){
          const seat=reserveSeat({...rules,game:pool},"game",seats,()=>.5)
          seats.push(seat)
          slots.set(seat.spawn,(slots.get(seat.spawn)??0)+1)
        }
        bases=pool.filter(b=>slots.has(b.id)).map(b=>({...b,capacity:slots.get(b.id)!}))
      }
    }
    const count=teamPreset(preset)?2:1
    const groups=spawnGroups(settings)
    const index=groups.findIndex(m=>m.id===group)
    for(let i=bases.length;i<count;i++){
      const first=bases[0]?.position
      const data={uuid:crypto.randomUUID(),type:"spawn_point",color:i?0xffa143:0x48afe8,
        originalScale:{x:5,y:.05,z:5,shapeType:"square"},
        pos:{x:first?first.x+12:-6,y:.04,z:first?.z??index*12},rot:{x:0,y:i?-Math.PI/2:Math.PI/2,z:0},
        logicProperties:{name:(group===DEFAULT_GROUP?"":groups[index]?.name+" · ")+"Base "+(i?"B":"A"),spawnGroupId:group,order:i+1,capacity:2,spawnMode:"zone",matchOnly:true,scatter:"grid"}}
      if(this.stage==="lobby"){
        objects.push(data)
        g.networkManager.sendEditorPlace(data,true)
      } else {
        g._loadSingleMapObject(data)
        g.networkManager.sendEditorPlace(data)
        g.constructionMenu.refreshLogicList()
      }
      bases.push(spawns([data])[0]!)
    }
    const profile=createMatchProfile(preset,main,bases,manager,roadId)
    return profile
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
        settings?.matchProfiles?.map((m:MatchProfile)=>[m.id,m.slots,m.spawnGroupId,m.onePerPoint]),
        g.playerConfigManager.profiles.map(r=>[r.id,r.name,r.color,r.teamColor])])
      if(key!==this.previewKey){
        this.previewKey=key
        const rules=roomRules({...this.main,playerConfig:g.playerConfigManager.saveData(),gameConfig:{serverSettings:settings},lobby:{objects}})
        const portals=rules.mode==="portals"?rules.portals??[]:[]
        if(this.preview)this.preview.sync(portals)
        else this.preview=new LobbyPortals(scene,portals)
        this.preview.setState(portals.map(p=>({id:p.id,count:p.id===this.previewFull?p.players:0})))
      }
    }
    this.preview?.update(g.sceneManager.camera,g.character.getPosition(),now)
  }
  // Batch slider changes. Flush before switching rooms so the server can
  // derive the source from the socket instead of trusting a client room id.
  private environmentKeys=new Set<string>()
  private environmentTimer?:number
  environmentEdited(keys:string[]){
    for(const key of keys)this.environmentKeys.add(key)
    if(keys.includes("dayNightTimeline"))this.environmentKeys.add("dayNightProfiles")
    if(this.environmentTimer===undefined)
      this.environmentTimer=window.setTimeout(()=>this.flushEnvironment(),100)
  }
  private flushEnvironment(){
    clearTimeout(this.environmentTimer)
    this.environmentTimer=undefined
    if(!this.environmentKeys.size)return
    const env=this.game.environmentConfig
    const patch=Object.fromEntries([...this.environmentKeys].map(k=>[k,env[k]]))
    this.environmentKeys.clear()
    this.game.networkManager.sendEditorEnvironment(patch)
  }
  dispose(){
    this.flushEnvironment()
    this.spawnDialog?.close()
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
  // A shared base can be named from either canvas. Patch only its name so
  // another editor moving the spawn at the same time keeps their transform.
  renameSpawn(uuid:string,value:string,remote=false){
    const name=value.trim().slice(0,80)
    if(!name || !uuid)return
    const g=this.game
    const live=this.stage==="game"
    const data=live?g.sceneManager.scene.children.find(o=>o.userData.uuid===uuid &&
      o.userData.mapObjectType==="spawn_point")?.userData:
      this.main?.objects.find(o=>o.uuid===uuid && o.type==="spawn_point")
    if(!data || data.logicProperties?.spawnMode==="portal")return
    const props=data.logicProperties??={}
    props.name=data.customName=name
    const entry=live?g.editorHierarchy?.getNode(uuid):this.main.hierarchy?.find(n=>n.id===uuid)
    if(entry)entry.name=entry.customName=name
    if(!remote)g.networkManager.sendEditorUpdate(uuid,{mainSpawnName:name})
    if(live)g.constructionMenu.refreshLogicList()
    this.refreshSpawnPanel()
  }
  spawnDialog?:HTMLDialogElement
  onSpawnsChanged?:()=>void
  refreshSpawnPanel(){
    this.onSpawnsChanged?.()
    this.previewKey=""
    const panel=this.game.constructionMenu?.gameConfigPanel
    if(panel?.contentServerSettings?.style.display==="flex")panel.renderServerSettings()
  }
  // Both scenes are saved together. Keep the inactive canvas as plain map
  // data, without meshes, physics bodies, avatars or live simulation.
  receiveEdit(message:any){
    const g=this.game
    if(message.type==="editorUpdate" && message.transform?.garage){
      if(message.space==="game" && this.main)receiveGarage(g,message.uuid,message.transform.garage,this.main)
      return
    }
    if(message.type==="editorUpdate" && typeof message.transform?.mainSpawnName==="string"){
      this.renameSpawn(message.uuid,message.transform.mainSpawnName,true)
      return
    }
    const space=message.space as Stage
    const config=g.constructionMenu.logicSystem.gameConfig
    if(message.type==="editorEnvironment"){
      if(space===this.stage)g.updateEnvironmentConfig(message.patch,true)
      else {
        const scene=space==="lobby"?this.ensureLobby():this.main
        if(scene)scene.environmentConfig={...scene.environmentConfig,...message.patch}
      }
      return
    }
    if(message.type==="broadcastMapSync"){
      const map=typeof message.mapData==="string"?JSON.parse(message.mapData):message.mapData
      const scene=space==="game"?map:map.lobby
      if(!Array.isArray(scene?.objects))return
      if(space===this.stage){
        this.build({...scene,playerConfig:g.playerConfigManager.saveData(),
          gameConfig:{...scene.gameConfig,serverSettings:config.serverSettings}})
      } else if(space==="lobby")this.lobby=scene
      else this.main=scene
    } else {
      const scene=space==="lobby"?this.ensureLobby():this.main
      if(!scene)return
      if(message.type==="gameConfigUpdate"){
        const {serverSettings,...local}=message.configData
        if(serverSettings)config.serverSettings=serverSettings
        scene.gameConfig=local
      } else {
        const id=message.uuid??message.data?.uuid
        if(!id)return
        const index=scene.objects.findIndex(o=>o.uuid===id)
        const affectsLobby=[message.data?.type,scene.objects[index]?.type].some(type=>type==="spawn_point" || type==="road_track")
        if(message.type==="editorPlace"){
          if(index===-1)scene.objects.push(message.data)
          else scene.objects[index]=message.data
        } else if(message.type==="editorRemove" && index>=0){
          scene.objects.splice(index,1)
          if(Array.isArray(scene.hierarchy))scene.hierarchy=scene.hierarchy.filter(n=>n.id!==id)
        } else if(message.type==="editorUpdate" && index>=0)Object.assign(scene.objects[index],message.transform)
        if(!affectsLobby)return
      }
    }
    if(message.type==="gameConfigUpdate"){
      const panel=g.constructionMenu.gameConfigPanel
      const editing=panel?.profileId
      panel?.refreshProfiles()
      if(editing)panel.flowEditor?.render()
    }
    this.refreshSpawnPanel()
  }
  private ensureLobby(){
    if(!this.lobby){
      const empty=createEmptyMapData()
      this.lobby={objects:[],hierarchy:[],gameConfig:empty.gameConfig,environmentConfig:empty.environmentConfig}
    }
    return this.lobby
  }
  receiveMap(map:any){
    if(this.stage!=="lobby")return this.load(map)
    if(!map?.lobby?.objects)return
    this.main=map
    this.lobby=map.lobby
    this.build({...map.lobby,playerConfig:map.playerConfig,
      gameConfig:{...map.lobby.gameConfig,serverSettings:map.gameConfig.serverSettings}})
    this.game.constructionMenu.gameConfigPanel.render()
  }
  load(data:any,progress?:any,replace=false) {
    if(!data?.objects) return this.build(data,progress,replace)
    this.dispose()
    this.positions={}
    this.stage="game"
    this.main=undefined
    this.lobby=Array.isArray(data.lobby?.objects)?data.lobby:undefined
    if(this.game.gameMode==="editor") this.game.networkManager.switchEditorSpace(false)
    this.build(data,progress,replace)
    this.game.constructionMenu?.gameConfigPanel?.render()
  }
  edit(stage:Stage) {
    if(stage===this.stage || this.game.gameMode!=="editor" || this.game.roomDay?.linked) return
    const g=this.game
    this.dispose()
    this.positions[this.stage]=g.character.getPosition()
    const map=structuredClone(this.save())
    const created=!map.lobby
    if(created) {
      map.lobby=this.ensureLobby()
      ;(map.gameConfig.serverSettings??={}).lobbyMode=true
    }
    this.lobby=map.lobby
    this.main=stage==="lobby"?map:undefined
    this.stage=stage
    const pos=this.positions[stage]??{x:0,y:5,z:0}
    g.networkManager.switchEditorSpace(stage==="lobby",pos)
    for(const item of [...g.itemDropManager.droppedItems])g.itemDropManager.removeItemByDropId(item.dropId)
    g.pendingItemPickups.clear()
    g.editorSelection?.clear()
    g.editorHistory?.clear()
    g.editorClipboard?.clear()
    g.roomDay.resetStage()
    g.environmentConfig={}
    this.build(stage==="game"?map:{...map.lobby,playerConfig:map.playerConfig,
      gameConfig:{...map.lobby.gameConfig,serverSettings:map.gameConfig.serverSettings}})
    if(created)g.constructionMenu.gameConfigPanel.syncConfig()
    g.character.rigidBody.setTranslation(pos,true)
    g.character.rigidBody.setNextKinematicTranslation(pos)
    g.constructionMenu.refreshLogicList()
    g.constructionMenu.gameConfigPanel.render()
  }
}
