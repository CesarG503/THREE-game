import { sideAt, sideLayout, teamClaims, teamRoster, type PortalSide } from "../shared/portalTeams.js"
import type { PlayerState } from "../types.js"
import { randomUUID } from "node:crypto"
import { clipPortal } from "../shared/portalCollision.js"
import { vehicleInstanceId, type VehiclePlace, insidePortal, matchRules, reserveSeat, type RoomRules, type Seat, type Stage, type StageReady } from "../shared/playRoom.js"
import type { RoomManager } from "../managers/RoomManager.js"
import { validPlan } from "./RoomDayCycle.js"
import type { MatchConfig } from "./MatchTracker.js"
import type { Point } from "../shared/daySync.js"

interface Queue {
  teams?:{sides:PortalSide[];layout:ReturnType<typeof sideLayout>;picks:Map<string,number>}
  players:Set<string>
  required:number
  delay:number
  deadline?:number
  timer?:ReturnType<typeof setTimeout>
}

// A shared lobby owns the queues. A dispatched party has its own physical
// room, clock, combat, signals and player roster, even on the same socket.
export class PlayRoom {
  stage:Stage
  readonly seats=new Map<string,Seat>()
  readonly matches=new Set<PlayRoom>()
  private queues=new Map<string,Queue>()
  private membership=new Map<string,string>()
  private ready=new Set<string>()
  private vehicleBases=new Map<string,string>()
  private vehicles=new Map<string,VehiclePlace>()
  private parked=new WeakMap<Seat,VehiclePlace>()
  private transferring=new Set<string>()
  isReady(id:string) {return this.ready.has(id)}
  private departed=new Map<string,Seat>()
  private pending=new Map<string,ReturnType<typeof setTimeout>>()
  private leader?:string
  private started=false
  private deadline?:number
  private returnAt?:number
  private timer?:ReturnType<typeof setTimeout>
  constructor(private room:RoomManager,readonly id:string,readonly rules:RoomRules,
              readonly parent?:PlayRoom,private group?:string,private profileId?:string) {
    for(const base of rules.game)if(base.vehicle)this.vehicleBases.set(base.id,base.vehicle)
    this.stage=rules.wait && !parent?"lobby":"game"
    if(this.shared) {
      const add=(key:string,required:number,delay:number)=>this.queues.set(key,{players:new Set(),required,delay})
      if(rules.mode==="groups") add("auto",rules.minimum,rules.delay)
      else for(const p of rules.portals??[]){
        add(p.id,p.players,p.delay)
        if(p.sides)this.queues.get(p.id)!.teams={sides:p.sides,layout:sideLayout(p.sides),picks:new Map()}
      }
    }
  }
  // The saved map owns the rule. Each dispatched group owns its own score and clock.
  private scoring?: MatchConfig
  setScoring(config: MatchConfig | null) {
    this.scoring = config ?? undefined
    if (this.started && this.stage === "game") this.startScoring()
    for (const match of this.matches) match.setScoring(config)
  }
  private startScoring() {
    if (!this.scoring) return
    const snapshot = this.room.configureMatch(this.id, this.scoring)
    if (snapshot) this.room.broadcast(this.id, snapshot)
  }
  private get shared(){return !this.parent && this.rules.wait && (this.rules.mode==="groups" || this.rules.mode==="portals")}
  private get day(){return this.room.days.get(this.id)!}
  canJoin(version:string,resumeId?:string) {
    if(version!==this.rules.version) return "La sala usa otra versión del mapa."
    if(this.shared) {
      // Reserve room for returning parties so nobody is stranded after a match.
      let count=this.seats.size
      // A disconnected player can resume in their running match.
      if(this.rules.returnDelay!=null) for(const match of this.matches) count+=match.rules.limit
      if(count>=(this.rules.lobbyLimit??1024)) return "El lobby está lleno."
      return
    }
    if(this.rules.limit && this.seats.size>=this.rules.limit) return "La sala está llena."
    if(this.stage==="game" && this.seats.size && (!this.rules.late || this.returnAt!=null) && (this.started || this.rules.wait) &&
       !(resumeId && this.departed.has(resumeId))) return "La partida ya comenzó."
    return undefined
  }
  // Positions come from the reserved seat. Clients cannot activate another
  // spawn by sending a movement packet. Cache only the last pose for late joins.
  vehiclePose(state:PlayerState["motorbike"]) {
    if(!this.vehicles.size || !state || (state.seat && state.seat!=="driver"))return
    const place=this.vehicles.get(state.uuid)
    if(!place)return
    const p=state.position,q=state.rotation
    if(!p || ![p.x,p.y,p.z].every(n=>Number.isFinite(n) && Math.abs(n)<1e6) ||
      !Array.isArray(q) || q.length!==4 || !q.every(Number.isFinite) || Math.abs(Math.hypot(...q)-1)>.01)return
    place.pose={position:{x:p.x,y:p.y,z:p.z},rotation:q,
      fuel:Number.isFinite(state.fuel)?state.fuel:undefined,durability:Number.isFinite(state.durability)?state.durability:undefined}
  }
  private assign(id:string,resume?:Point,resetPeers=false,batch=false,reserved?:Seat) {
    const previous=this.departed.get(id)
    this.departed.delete(id)
    const seat=previous && ![...this.seats.values()].some(s=>s.spawn===previous.spawn && s.slot===previous.slot)
      ? previous : reserved ?? reserveSeat(this.rules,this.stage,this.seats.values())
    this.seats.set(id,seat)
    const player=this.room.getPlayer(this.id,id)!
    const resumed=seat===previous?resume:undefined
    player.position=resumed??seat.position
    if(!resumed)delete player.state.motorbike
    player.state.roleId=seat.role
    const bike=this.stage==="game" && this.vehicleBases.get(seat.spawn)
    let riding=false
    if(bike){
      const key=vehicleInstanceId(bike,seat.slot)
      const place:VehiclePlace=this.parked.get(seat)??{spawn:seat.spawn,slot:seat.slot,position:seat.position}
      this.vehicles.set(key,place)
      const state=player.state.motorbike
      if(seat===previous && state?.uuid===key && state.seat==="driver"){
        this.vehiclePose(state)
        riding=!!place.pose
      }
      if(!batch)this.room.broadcast(this.id,{type:"spawnVehicles",places:[place]},id)
    }
    this.room.sendToPlayer(this.id,id,{type:"playStage",stage:this.stage,seat,resumed,
      vehicles:!batch && this.vehicles.size?[...this.vehicles.values()]:undefined,riding:riding||undefined,
      resetPeers,group:this.group,profileId:this.profileId,raceSession:this.room.getRaceSession(this.id)})
    this.watch(id)
  }
  // A party switches together. Serialize one roster for the room instead
  // of sending every intermediate seat list to every incoming player.
  private sendVehicles(){
    if(this.vehicles.size)this.room.broadcast(this.id,{type:"spawnVehicles",places:[...this.vehicles.values()]})
  }
  private watch(id:string) {
    clearTimeout(this.pending.get(id))
    const handle=setTimeout(()=>this.room.getSocket(this.id,id)?.close(4000,"Tiempo de carga agotado"),30000)
    handle.unref?.()
    this.pending.set(id,handle)
  }
  join(id:string,resume?:Point) {
    this.assign(id,resume)
    this.status()
  }
  private status() {
    if(!this.seats.size) return
    this.room.broadcast(this.id,{type:"playStatus",stage:this.stage,count:this.ready.size,minimum:this.rules.minimum,
      limit:this.shared?this.rules.lobbyLimit??1024:this.rules.limit,deadline:this.deadline,started:this.started,
      returnAt:this.returnAt,matches:this.shared?this.matches.size:undefined,
      queues:this.shared?Array.from(this.queues,([id,q])=>{
        const boarding=q.teams || q.players.size>=q.required?[...q.players].slice(0,q.required):undefined
        return {id,count:q.players.size,deadline:q.deadline,boarding,
          claims:q.teams?teamClaims(q.teams.sides,boarding!,q.teams.picks):undefined}
      }):undefined})
  }
  confirm(id:string,msg:StageReady) {
    if(msg.stage!==this.stage || !this.seats.has(id)) return
    if(msg.plan!==undefined) {
      if(id!==this.leader || this.started) return
      if(!validPlan(msg.plan) || !msg.plan.linked) {
        this.room.sendToPlayer(this.id,id,{type:"playDenied",reason:"Revisa las secuencias y el ciclo de tiempo del mapa."})
        this.room.getSocket(this.id,id)?.close(4001,"Plan inválido")
        return
      }
      clearTimeout(this.pending.get(id))
      this.pending.delete(id)
      this.leader=undefined
      delete msg.plan.teams
      this.started=true
      if (this.stage === "game") this.startScoring()
      this.day.startStage(msg.plan)
    } else {
      if(this.ready.has(id)) return
      clearTimeout(this.pending.get(id))
      this.pending.delete(id)
      this.ready.add(id)
      this.transferring.delete(id)
      if(this.started) {
        const state=this.day.snapshot(Date.now(), id)
        if(state) this.room.sendToPlayer(this.id,id,state)
      }
      if(this.shared && this.rules.mode==="groups") this.enqueue(id,"auto")
    }
    this.reconcile()
  }
  private release(id:string,leavingParty=false) {
    const seat=this.seats.get(id)
    const bike=this.stage==="game" && seat && this.vehicleBases.get(seat.spawn)
    if(bike && seat){
      const key=vehicleInstanceId(bike,seat.slot)
      const place=this.vehicles.get(key)
      this.vehicles.delete(key)
      if(place && !leavingParty){
        this.parked.set(seat,place)
        this.room.broadcast(this.id,{type:"spawnVehicles",remove:true,places:[place]},id)
      }
    }
    this.seats.delete(id)
    this.ready.delete(id)
    this.transferring.delete(id)
    this.enqueue(id,undefined)
    clearTimeout(this.pending.get(id))
    this.pending.delete(id)
    if(id===this.leader) this.leader=undefined
  }
  leave(id:string) {
    const seat=this.seats.get(id)
    if(seat) {
      if(this.departed.size>=512) this.departed.delete(this.departed.keys().next().value!)
      this.departed.set(id,seat)
    }
    this.release(id)
    if(!this.seats.size) {
      this.empty()
      if(this.parent) {
        this.parent.matches.delete(this)
        this.parent.status()
        this.room.closeIfEmpty(this.parent.id)
      }
    } else this.reconcile()
  }
  private empty() {
    clearTimeout(this.timer)
    this.deadline=this.returnAt=undefined
    this.started=false
    if(this.shared && this.matches.size) {
      this.departed.clear()
      this.day.stopStage()
      this.room.resetStage(this.id)
    }
  }
  private reconcile() {
    if(this.stage==="game" && !this.started && this.rules.wait && this.seats.size<this.rules.minimum) {
      if(this.parent) this.transfer(this.parent,[...this.seats.keys()])
      else this.switchTo("lobby")
      return
    }
    if(!this.started && !this.leader && this.ready.size &&
       (this.stage==="lobby" || !this.transferring.size && this.ready.size>=this.rules.minimum)) {
      const id=this.ready.values().next().value!
      this.leader=id
      this.watch(id)
      this.room.sendToPlayer(this.id,id,{type:"stagePlan",stage:this.stage})
    }
    if(this.stage==="lobby" && this.started) {
      if(this.shared) {
        for(const [key,q] of this.queues) this.schedule(key,q)
      } else if(this.ready.size<this.rules.minimum) {
        clearTimeout(this.timer)
        this.deadline=undefined
      } else if(this.deadline==null) {
        this.deadline=Date.now()+this.rules.delay*1000
        this.timer=setTimeout(()=>this.switchTo("game"),this.rules.delay*1000)
        this.timer.unref?.()
      }
    }
    this.status()
  }
  // Use existing position updates. A stationary player generates neither a
  // second timer nor repeated lobby broadcasts. One queue per player.
  position(id:string,pos?:Point) {
    if(!this.shared || this.rules.mode!=="portals" || !this.ready.has(id)) return
    const previous=this.room.getPlayer(this.id,id)?.position
    let accepted=pos
    let key:string|undefined
    if(pos && previous && !this.room.combat.isDead(this.id,id)){
      for(const p of this.rules.portals??[]){
        const q=this.queues.get(p.id)!
        if(p.lockFull!==false && q.players.size>=q.required && !q.players.has(id)){
          accepted=clipPortal(p,previous,accepted!)??accepted
        }
      }
      if(accepted!==pos) this.room.sendToPlayer(this.id,id,{type:"portalCorrection",position:accepted!})
      key=this.rules.portals?.find(p=>{
        if(!insidePortal(p,accepted!))return false
        const q=this.queues.get(p.id)!
        return p.lockFull===false || q.players.size<q.required || q.players.has(id)
      })?.id
    }
    let changed=this.enqueue(id,key)
    const teams=key && this.queues.get(key)?.teams
    if(teams && accepted){
      const portal=this.rules.portals!.find(p=>p.id===key)!
      const side=sideAt(portal,accepted,teams.layout)
      if((teams.picks.get(id)??-1)!==side){
        teams.picks.delete(id)
        if(side>=0)teams.picks.set(id,side)
        changed=true
      }
    }
    if(changed)this.status()
    return accepted
  }
  private enqueue(id:string,key?:string) {
    const prev=this.membership.get(id)
    if(prev===key) return false
    if(prev) {
      const old=this.queues.get(prev)!
      old.players.delete(id)
      old.teams?.picks.delete(id)
      this.membership.delete(id)
      this.schedule(prev,old)
    }
    if(key) {
      const q=this.queues.get(key)!
      q.players.add(id)
      this.membership.set(id,key)
      this.schedule(key,q)
    }
    return true
  }
  private schedule(key:string,q:Queue) {
    if(!this.started || q.players.size<q.required) {
      clearTimeout(q.timer)
      q.deadline=undefined
    } else if(q.deadline==null) {
      q.deadline=Date.now()+q.delay*1000
      q.timer=setTimeout(()=>{
        const ids=[...q.players].slice(0,q.required)
        if(ids.length!==q.required) return
        const portal=this.rules.mode==="portals"?this.rules.portals?.find(p=>p.id===key):undefined
        const match=new PlayRoom(this.room,"<Match>"+randomUUID(),matchRules(this.rules,portal),
          this,portal?.name??this.rules.name,portal?.profileId)
        match.scoring = this.scoring
        this.matches.add(match)
        this.room.sessions.set(match.id,match)
        // Freeze only now. Reserve successful requests before drawing the
        // remaining seats so an overflow player cannot displace a claimant.
        const reserved=new Map<string,Seat>()
        if(q.teams){
          const groups=teamRoster(match.rules.game,ids.length)
          const claims=teamClaims(q.teams.sides,ids,q.teams.picks)
          const remaining:string[]=[]
          ids.forEach((id,i)=>{
            const group=groups[claims[i]!]
            if(group)reserved.set(id,reserveSeat({...match.rules,game:group.bases},"game",reserved.values()))
            else remaining.push(id)
          })
          for(let i=remaining.length-1;i>=0;i--){
            const j=Math.floor(Math.random()*(i+1))
            ;[remaining[i],remaining[j]]=[remaining[j]!,remaining[i]!]
          }
          for(const id of remaining)reserved.set(id,reserveSeat({...match.rules,distribution:"random"},"game",reserved.values()))
        }
        this.transfer(match,ids,reserved)
        q.deadline=undefined
        this.schedule(key,q)
        this.status()
      },q.delay*1000)
      q.timer.unref?.()
    }
  }
  private transfer(target:PlayRoom,ids:string[],reserved?:Map<string,Seat>) {
    for(const id of ids) this.release(id,true)
    if(this.parent) this.parent.matches.delete(this)
    this.room.moveParty(this.id,target.id,ids)
    for(const id of ids) {
      if(target.stage==="game") target.transferring.add(id)
      target.assign(id,undefined,true,true,reserved?.get(id))
    }
    target.sendVehicles()
    this.room.syncParty(target.id,ids)
    if(!this.seats.size) this.empty()
    else this.reconcile()
    target.status()
    this.room.closeIfEmpty(this.id)
  }
  finished() {
    const delay=this.rules.returnDelay
    if(this.stage!=="game" || !this.started || delay==null || this.returnAt!=null) return
    this.returnAt=Date.now()+delay*1000
    this.status()
    this.timer=setTimeout(()=>{
      if(this.parent) this.transfer(this.parent,[...this.seats.keys()])
      else this.switchTo("lobby")
    },delay*1000)
    this.timer.unref?.()
  }
  private switchTo(stage:Stage) {
    clearTimeout(this.timer)
    this.deadline=this.returnAt=undefined
    this.day.stopStage()
    this.room.resetStage(this.id)
    this.stage=stage
    this.leader=undefined
    this.started=false
    const ids=[...this.seats.keys()]
    this.transferring=new Set(stage==="game"?ids:[])
    this.vehicles.clear()
    this.seats.clear()
    this.ready.clear()
    this.departed.clear()
    for(const id of ids) this.assign(id,undefined,false,true)
    this.sendVehicles()
    this.status()
  }
}
