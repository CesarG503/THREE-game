// Candidate poses are measured against render geometry by the editor once.
// The room chooses the index, retaining just the latest choice per object.
export type Bounds = [number, number, number, number, number, number]
export type Pose = [number, number, number, number, number, number, number]
export interface Placement {
  object: string
  signal: string
  original: Bounds
  gap: number
  reveal?: boolean
  overlap: boolean
  choices: { pose: Pose; bounds: Bounds }[]
}
export type Picks = [number, number][]

function validBounds(box: Bounds) {
  return Array.isArray(box) && box.length === 6 && box.every(n => Number.isFinite(n) && Math.abs(n) <= 1e7) &&
    box[0] <= box[3] && box[1] <= box[4] && box[2] <= box[5]
}

export function validPlacements(items: Placement[]) {
  const ids = new Set<string>()
  let total = 0
  return Array.isArray(items) && items.length <= 512 && items.every(item => {
    if (!item || typeof item.object !== "string" || !item.object || item.object.length > 256 || ids.has(item.object) ||
      typeof item.signal !== "string" || !item.signal || item.signal.length > 256 || !validBounds(item.original) ||
      (item.reveal != null && typeof item.reveal !== "boolean") || !Number.isFinite(item.gap) || item.gap < 0 || typeof item.overlap !== "boolean" ||
      !Array.isArray(item.choices) || (total += item.choices.length) > 7000) return false
    ids.add(item.object)
    return item.choices.every(c => c && validBounds(c.bounds) && Array.isArray(c.pose) && c.pose.length === 7 &&
      c.pose.every(n => Number.isFinite(n) && Math.abs(n) <= 1e7) && Math.abs(Math.hypot(...c.pose.slice(3)) - 1) < 0.001)
  })
}

function intersects(a: Bounds, b: Bounds, gap: number) {
  return a[0] < b[3]+gap && a[3]+gap > b[0] && a[1] < b[4]+gap && a[4]+gap > b[1] &&
    a[2] < b[5]+gap && a[5]+gap > b[2]
}

export class PlacementState {
  private current = new Map<number,number>()
  private dirty = new Map<number,number>()
  private occupied: Bounds[]
  private bySignal = new Map<string,number[]>()

  constructor(private items: Placement[]) {
    this.occupied = items.map((item,i) => {
      if (!this.bySignal.has(item.signal)) this.bySignal.set(item.signal, [])
      this.bySignal.get(item.signal)!.push(i)
      return item.original
    })
  }

  pulse(signal: string, players: () => { position: {x:number; y:number; z:number} }[]) {
    const group = this.bySignal.get(signal)
    if (!group) return
    const bodies = players().map(({position:{x,y,z}}): Bounds => [x-.4,y,z-.4,x+.4,y+1.85,z+.4])
    for (const i of group) {
      const item = this.items[i]!
      const n = item.choices.length
      const start = Math.floor(Math.random()*n)
      for (let j=0; j<n; j++) {
        const k = (start+j)%n
        if (k === this.current.get(i)) continue
        const box = item.choices[k]!.bounds
        if (!item.overlap && (bodies.some(b => intersects(box,b,0)) ||
          this.occupied.some((b,m) => m !== i && intersects(box,b,Math.max(item.gap,this.items[m]!.gap))))) continue
        this.occupied[i] = box
        this.current.set(i,k)
        this.dirty.set(i,k)
        break
      }
    }
  }

  snapshot(): Picks | undefined { return this.current.size ? [...this.current] : undefined }
  patch(): Picks | undefined { return this.dirty.size ? [...this.dirty] : undefined }
  published() { this.dirty.clear() }
}
