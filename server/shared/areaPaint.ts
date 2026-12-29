import { paintBounds, type Rectangle } from "./PaintBounds.js"
import { side, type PaintGrid, type PaintErase, type Tile } from "./PaintGrid.js"

export type PaintZone = Rectangle & { id:string }
export type PaintOrder = { area:string; role?:string; percent:number }
export type PaintAccess = { grid:()=>PaintGrid | undefined; changed:(patch:PaintErase)=>void }
export interface PaintRow { role:string; cells:number; marks:number }

export class AreaPaint {
  private bounds
  private tileScores = new WeakMap<Tile,{revision:number; counts:Map<string,number>}>()
  private cache?: { grid:PaintGrid; rev:number; objects:number; until:number; rows:PaintRow[] }
  constructor(private zone:PaintZone) {
    this.bounds = paintBounds([zone])
  }
  get total() { return this.bounds.total }

  private scan(t:Tile, visit:(i:number,role:string)=>void) {
    const x = side*t.x
    for (let j=0; j<side; j++) {
      const span = this.bounds.rows.get(side*t.z+j)?.[0]
      if (!span) continue
      const end = Math.min(side,span[1]-x)
      for (let k=Math.max(0,span[0]-x); k<end; k++) {
        const i = j*side+k
        const ink = t.cells[i]
        if (ink) visit(i,ink.role)
      }
    }
  }

  private inside(x:number,z:number) {
    const a=this.zone, c=Math.cos(a.yaw), s=Math.sin(a.yaw)
    return Math.abs((x-a.x)*c-(z-a.z)*s)<=a.w/2 && Math.abs((x-a.x)*s+(z-a.z)*c)<=a.d/2
  }

  score(grid:PaintGrid,now:number) {
    grid.expire(now)
    const cache=this.cache
    if (cache?.grid===grid && grid.revision===cache.rev && grid.objectRevision===cache.objects && now<cache.until)
      return cache.rows
    const teams=new Map<string,PaintRow>()
    const row=(role:string)=>{
      let entry=teams.get(role)
      if (!entry) teams.set(role,entry={role,cells:0,marks:0})
      return entry
    }
    // An active watcher only has to rescan the tiles changed by new hits.
    for (const tile of grid.tiles.values()) {
      let entry=this.tileScores.get(tile)
      if (!entry || entry.revision!==tile.revision) {
        const counts=new Map<string,number>()
        this.scan(tile,(_,role)=>counts.set(role,(counts.get(role) ?? 0)+1))
        entry={revision:tile.revision,counts}
        this.tileScores.set(tile,entry)
      }
      for (const [role,n] of entry.counts) row(role).cells+=n
    }
    let until=Infinity
    for (const o of grid.objects) {
      if ((o.expires && o.expires<=now) || !this.inside(o.x,o.z)) continue
      if (o.expires) until=Math.min(until,o.expires)
      row(o.role).marks++
    }
    const rows=[...teams.values()].sort((a,b)=>b.cells-a.cells || b.marks-a.marks || a.role.localeCompare(b.role))
    this.cache={grid,rev:grid.revision,objects:grid.objectRevision,until,rows}
    return rows
  }

  clear(access:PaintAccess, grid:PaintGrid, order:PaintOrder, now:number) {
    if (!order.percent) return
    const applies=(role:string)=>!order.role || order.role===role
    const select=(n:number)=>{
      let need=Math.round(n*order.percent/100)
      return ()=> {
        const take=need>0 && (n===need || Math.random()*n<need)
        n--
        if (take) need--
        return take
      }
    }
    const teams=this.score(grid,now).filter(r=>applies(r.role))
    const cells=select(teams.reduce((n,r)=>n+r.cells,0))
    const marks=select(teams.reduce((n,r)=>n+r.marks,0))
    let patch:PaintErase={type:"paintErase",tiles:[],marks:[]}
    const flush=()=>{
      grid.erase(patch)
      access.changed(patch)
      patch={type:"paintErase",tiles:[],marks:[]}
    }
    for (const tile of grid.tiles.values()) {
      const counts=this.tileScores.get(tile)?.counts
      if (!counts?.size || (order.role && !counts.has(order.role))) continue
      let mask:number[]|undefined
      this.scan(tile,(i,role)=>{
        if (!applies(role) || !cells()) return
        mask ??= new Array(side*side/32).fill(0)
        mask[i>>5]=mask[i>>5]! | (1<<(i%32))
      })
      if (mask) patch.tiles.push([tile.x,tile.z,mask])
      if (patch.tiles.length===32) flush()
    }
    grid.objects.forEach((o,i)=>{
      if (applies(o.role) && this.inside(o.x,o.z) && (order.percent===100 || ((!o.expires || o.expires>now) && marks())))
        patch.marks.push(i)
    })
    if (patch.tiles.length || patch.marks.length) flush()
  }
}
