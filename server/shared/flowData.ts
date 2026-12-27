import { AreaPaint, type PaintAccess, type PaintZone } from "./areaPaint.js"
import type { CircuitRaces } from "./circuitRace.js"
import type { DayBlock } from "./daySync.js"
import { density } from "./PaintGrid.js"

// A provider exposes a room total and optional per-role values. Conditions
// reference the query block, so a single read can feed several decisions.
export const dataSources = {
  paint: {
    label:"Área de pintura",
    totals:{teams:"Roles con pintura", tie:"Empate en suelo (1 = sí)"},
    shared:{coverage:"Suelo cubierto (%)", area:"Suelo pintado (m²)", marks:"Marcas en objetos"},
    roles:{participates:"Tiene pintura (1 = sí)", leads:"Lidera en suelo (1 = sí)", mostMarks:"Lidera en marcas (1 = sí)"}
  },
  race: {
    label:"Pista de carreras",
    totals:{started:"Carrera iniciada (1 = sí)", goal:"Vueltas necesarias"},
    shared:{laps:"Máximo de vueltas completadas", finishers:"Jugadores que terminaron", runners:"Jugadores con progreso"},
    roles:{winner:"Ganó la carrera (1 = sí)", complete:"Terminó todo el rol (1 = sí)"}
  }
}
export type Source = keyof typeof dataSources
export type Query = {source:Source; id:string}
type Values = Record<string,number>
export type Reading = {values:Values; roles:[string,Values][]}
const key=(s:unknown)=>typeof s==="string" && s.length>0 && s.length<=256
export function validAreas(zones?:PaintZone[]) {
  return zones==null || Array.isArray(zones) && zones.length<=256 && zones.every(a=>a && key(a.id) &&
    [a.x,a.z,a.yaw,a.w,a.d].every(n=>Number.isFinite(n) && Math.abs(n)<=1e6) &&
    a.w>0 && a.d>0 && a.w<=8192 && a.d<=8192) && new Set(zones.map(a=>a.id)).size===zones.length
}
export function validDataBlock(b:DayBlock) {
  const p=b.paint, q=b.query
  return (!p || b.type==="emit_signal" && key(p.area) && (p.role==null || key(p.role)) &&
      Number.isFinite(p.percent) && p.percent>=0 && p.percent<=100) &&
    (!q || b.type==="query" && key(q.id) && (q.source==="paint" || q.source==="race"))
}

export function dataValue(source:Source,result:Reading|undefined,field:string,role?:string) {
  if (!result) return
  const spec=dataSources[source]
  if (!Object.prototype.hasOwnProperty.call(spec.shared,field) &&
      !Object.prototype.hasOwnProperty.call(role ? spec.roles : spec.totals,field)) return
  const values=role ? result.roles.find(([id])=>id===role)?.[1] : result.values
  if (values && Object.prototype.hasOwnProperty.call(values,field)) return values[field]
  // Absent roles have not yet participated. Invalid fields never match.
  if (role && !values) return 0
}

export class FlowData {
  private areas=new Map<string,AreaPaint>()
  constructor(private zones:PaintZone[]=[],private paint?:PaintAccess,private races?:CircuitRaces) {}

  private area(id:string) {
    let area=this.areas.get(id)
    if (!area) {
      const zone=this.zones.find(a=>a.id===id)
      if (!zone) return
      area=new AreaPaint(zone)
      if (this.areas.size>=16) this.areas.delete(this.areas.keys().next().value!)
      this.areas.set(id,area)
    }
    return area
  }

  clear(order:NonNullable<DayBlock["paint"]>) {
    const area=this.area(order.area),grid=this.paint?.grid()
    if (!this.paint || !grid || !area) return false
    area.clear(this.paint,grid,order,Date.now())
    return true
  }

  read(query:Query):Reading|undefined {
    if (query.source==="race") return this.races?.read(query.id)
    const grid=this.paint?.grid(), area=this.area(query.id)
    if (!grid || !area) return
    const scores=area.score(grid,Date.now())
    const marksLead=scores.reduce((n,r)=>Math.max(n,r.marks),0)
    const singleLeader=marksLead>0 && scores.filter(r=>r.marks===marksLead).length===1
    const top=scores[0]?.cells ?? 0
    const tie=top>0 && scores[1]?.cells===top
    const values=(cells:number,marks:number)=>({
      area:cells/density**2, coverage:area.total ? Math.round(cells*10000/area.total)/100 : 0, marks
    })
    return {
      values:{...values(scores.reduce((n,r)=>n+r.cells,0),scores.reduce((n,r)=>n+r.marks,0)),
        teams:scores.length,tie:Number(tie)},
      roles:scores.map(r=>[r.role,{...values(r.cells,r.marks),participates:1,mostMarks:Number(singleLeader && r.marks===marksLead),leads:Number(top>0 && !tie && r.cells===top)}])
    }
  }
}
