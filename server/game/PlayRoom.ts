import { randomUUID } from "node:crypto"
import { clipPortal } from "../shared/portalCollision.js"
import { insidePortal, matchRules, reserveSeat, type RoomRules, type Seat, type Stage, type StageReady } from "../shared/playRoom.js"
import type { RoomManager } from "../managers/RoomManager.js"
import { validPlan } from "./RoomDayCycle.js"
import type { Point } from "../shared/daySync.js"

interface Queue {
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
    this.stage=rules.wait && !parent?"lobby":"game"
    if(this.shared) {
      const add=(key:string,required:number,delay:number)=>this.queues.set(key,{players:new Set(),required,delay})
      if(rules.mode==="groups") add("auto",rules.minimum,rules.delay)
      else for(const p of rules.portals??[]) add(p.id,p.players,p.delay)
    }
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
  private assign(id:string,resume?:Point,resetPeers=false) {
    const previous=this.departed.get(id)
    this.departed.delete(id)
    const seat=previous && ![...this.seats.values()].some(s=>s.spawn===previous.spawn && s.slot===previous.slot)
      ? previous : reserveSeat(this.rules,this.stage,this.seats.values())
    this.seats.set(id,seat)
    const player=this.room.getPlayer(this.id,id)!
    player.position=previous && resume ? resume : seat.position
    player.state.roleId=seat.role
    this.room.sendToPlayer(this.id,id,{type:"playStage",stage:this.stage,seat,resumed:previous?resume:undefined,
      resetPeers,group:this.group,profileId:this.profileId,raceSession:this.room.getRaceSession(this.id)})
    this.watch(id)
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
      queues:this.shared?Array.from(this.queues,([id,q])=>({
        id,count:q.players.size,deadline:q.deadline,
        boarding:q.players.size>=q.required?[...q.players].slice(0,q.required):undefined
      })):undefined})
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
      this.day.startStage(msg.plan)
    } else {
      if(this.ready.has(id)) return
      clearTimeout(this.pending.get(id))
      this.pending.delete(id)
      this.ready.add(id)
      this.transferring.delete(id)
      if(this.started) {
        const state=this.day.snapshot()
        if(state) this.room.sendToPlayer(this.id,id,state)
      }
      if(this.shared && this.rules.mode==="groups") this.enqueue(id,"auto")
    }
    this.reconcile()
  }
  private release(id:string) {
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
    if(this.enqueue(id,key)) this.status()
    return accepted
  }
  private enqueue(id:string,key?:string) {
    const prev=this.membership.get(id)
    if(prev===key) return false
    if(prev) {
      const old=this.queues.get(prev)!
      old.players.delete(id)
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
        this.matches.add(match)
        this.room.sessions.set(match.id,match)
        this.transfer(match,ids)
        q.deadline=undefined
        this.schedule(key,q)
        this.status()
      },q.delay*1000)
      q.timer.unref?.()
    }
  }
  private transfer(target:PlayRoom,ids:string[]) {
    for(const id of ids) this.release(id)
    if(this.parent) this.parent.matches.delete(this)
    this.room.moveParty(this.id,target.id,ids)
    for(const id of ids) {
      if(target.stage==="game") target.transferring.add(id)
      target.assign(id,undefined,true)
    }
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
    this.seats.clear()
    this.ready.clear()
    this.departed.clear()
    for(const id of ids) this.assign(id)
    this.status()
  }
}
