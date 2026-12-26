import { reserveSeat, type RoomRules, type Seat, type Stage, type StageReady } from "../shared/playRoom.js"
import type { RoomManager } from "../managers/RoomManager.js"
import { validPlan } from "./RoomDayCycle.js"
import type { Point } from "../shared/daySync.js"

// One session per published Play room. Admission happens before creating a
// player. A seat is reserved on admission, but only loaded scenes count.
export class PlayRoom {
  stage:Stage
  readonly seats=new Map<string,Seat>()
  private ready=new Set<string>()
  private transferring=new Set<string>()
  isReady(id:string) {return this.ready.has(id)}
  private departed=new Map<string,Seat>()
  private pending=new Map<string,ReturnType<typeof setTimeout>>()
  private leader?:string
  private started=false
  private deadline?:number
  private timer?:ReturnType<typeof setTimeout>
  constructor(private room:RoomManager,private id:string,readonly rules:RoomRules) {
    this.stage=rules.wait?"lobby":"game"
  }
  private get day(){return this.room.days.get(this.id)!}
  canJoin(version:string,resumeId?:string) {
    if(version!==this.rules.version) return "La sala usa otra versión del mapa."
    if(this.rules.limit && this.seats.size>=this.rules.limit) return "La sala está llena."
    if(this.stage==="game" && this.seats.size && !this.rules.late && (this.started || this.rules.wait) &&
       !(resumeId && this.departed.has(resumeId))) return "La partida ya comenzó."
    return undefined
  }
  private assign(id:string,resume?:Point) {
    const previous=this.departed.get(id)
    this.departed.delete(id)
    const seat=previous && ![...this.seats.values()].some(s=>s.spawn===previous.spawn && s.slot===previous.slot)
      ? previous : reserveSeat(this.rules,this.stage,this.seats.values())
    this.seats.set(id,seat)
    const player=this.room.getPlayer(this.id,id)!
    player.position=previous && resume ? resume : seat.position
    player.state.roleId=seat.role
    this.room.sendToPlayer(this.id,id,{type:"playStage",stage:this.stage,seat,resumed:previous?resume:undefined})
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
    this.room.broadcast(this.id,{type:"playStatus",stage:this.stage,count:this.ready.size,minimum:this.rules.minimum,
      limit:this.rules.limit,deadline:this.deadline,started:this.started})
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
      // The roster, including later arrivals, is bound by the server to its seats.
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
    }
    this.reconcile()
  }
  leave(id:string) {
    const seat=this.seats.get(id)
    if(seat) {
      if(this.departed.size>=512) this.departed.delete(this.departed.keys().next().value!)
      this.departed.set(id,seat)
    }
    this.seats.delete(id)
    this.ready.delete(id)
    this.transferring.delete(id)
    clearTimeout(this.pending.get(id))
    this.pending.delete(id)
    if(id===this.leader) this.leader=undefined
    if(!this.seats.size) { clearTimeout(this.timer); return }
    this.reconcile()
  }
  private reconcile() {
    if(this.stage==="game" && !this.started && this.rules.wait && this.seats.size<this.rules.minimum) {
      this.switchTo("lobby")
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
      if(this.ready.size<this.rules.minimum) {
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
  private switchTo(stage:Stage) {
    clearTimeout(this.timer)
    this.deadline=undefined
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
