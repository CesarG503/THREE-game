import { paintMask } from "./PaintShape.js";
// Positions on the XZ plane use integer cell centres, including at negative coordinates.
export const density = 8,
  side = 64,
  tileSize = side / density;
export type Ink = { role: string; color: string; expires: number; floor: boolean };
export type Spot = Ink & {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  radius: number;
  splatter: number;
  objectId?: string;
};
export type Tile = { x: number; z: number; cells: (Ink | undefined)[]; revision: number; count: number; nextExpiry: number };
export type PackedTile = { x: number; z: number; colors: Ink[]; runs: number[] };
export type PaintErase = { type: "paintErase"; tiles: [number, number, number[]][]; marks: number[] };
export type PaintMessage =
  | PaintErase
  | { type: "paintStart" }
  | { type: "paintTile"; tile: PackedTile }
  | { type: "paintSpot"; spot: Spot }
  | { type: "paintObjects"; spots: Spot[] };

export function teamColor(profile: any) {
  const value = profile?.teamColor ?? profile?.color;
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#13d6ad";
}

export function packTile(tile: Tile): PackedTile {
  const colors: Ink[] = [],
    runs: number[] = [];
  const ids = new Map<string, number>();
  let last: Ink | undefined,
    lastId = 0;
  for (let i = 0; i < tile.cells.length; i++) {
    const ink = tile.cells[i];
    if (!ink) continue;
    if (last !== ink) {
      const key = JSON.stringify(ink);
      const existing = ids.get(key);
      lastId = existing ?? colors.push(ink) - 1;
      if (existing === undefined) ids.set(key, lastId);
      last = ink;
    }
    const id = lastId;
    const n = runs.length;
    if (n && runs[n - 1] === id && runs[n - 3]! + runs[n - 2]! === i) runs[n - 2] = runs[n - 2]! + 1;
    else runs.push(i, 1, id);
  }
  return { x: tile.x, z: tile.z, colors, runs };
}

export class PaintGrid {
  readonly tiles = new Map<string, Tile>();
  readonly totals = new Map<string, number>();
  readonly objects: Spot[] = [];
  objectRevision = 0;
  onDirty?: (tile: Tile, spot?: Spot) => void;
  private inside = (x: number, z: number) => true;
  private nextExpiry = Infinity;
  revision = 0;

  setBounds(inside: (x: number, z: number) => boolean) {
    this.inside = inside;
    this.totals.clear();
    for (const tile of this.tiles.values()) {
      tile.cells.forEach((ink, i) => {
        if (ink && this.inBounds(tile, i)) this.add(ink.role, 1);
      });
    }
    this.revision++;
  }

  private inBounds(t: Tile, i: number) {
    return this.inside(t.x * side + (i % side), t.z * side + Math.floor(i / side));
  }
  private add(id: string, n: number) {
    const count = (this.totals.get(id) ?? 0) + n;
    if (count) this.totals.set(id, count);
    else this.totals.delete(id);
  }
  private tile(x: number, z: number) {
    const key = x + "," + z;
    let t = this.tiles.get(key);
    if (!t) {
      t = { x, z, cells: new Array(side * side), revision: 0, count: 0, nextExpiry: Infinity };
      this.tiles.set(key, t);
    }
    return t;
  }
  private write(t: Tile, i: number, ink?: Ink) {
    const old = t.cells[i];
    if (old === ink) return;
    if (old?.role !== ink?.role && this.inBounds(t, i)) {
      if (old) this.add(old.role, -1);
      if (ink) this.add(ink.role, 1);
    }
    t.count += Number(!!ink) - Number(!!old);
    t.revision++;
    t.cells[i] = ink;
    if (ink?.expires) {
      t.nextExpiry = Math.min(t.nextExpiry, ink.expires);
      this.nextExpiry = Math.min(this.nextExpiry, ink.expires);
    }
  }

  // Masks come from the room, so expiry, insertion order and client RNG cannot
  // change which pixels are erased. A full tile needs only 128 32-bit words.
  erase(change: PaintErase) {
    for (const [x, z, mask] of change.tiles) {
      const key = x + "," + z;
      const tile = this.tiles.get(key);
      if (!tile) continue;
      for (let j = 0; j < mask.length; j++) {
        let bits = mask[j]!;
        while (bits) {
          const bit = 31 - Math.clz32(bits);
          this.write(tile, j * 32 + bit);
          bits ^= 1 << bit;
        }
      }
      if (!tile.count) this.tiles.delete(key);
      this.onDirty?.(tile);
      this.revision++;
    }
    if (change.marks.length) {
      for (let i = change.marks.length - 1; i >= 0; i--) this.objects.splice(change.marks[i]!, 1);
      this.objectRevision++;
    }
  }

  restore(data: PackedTile) {
    const t = this.tile(data.x, data.z);
    for (let j = 0; j < data.runs.length; j += 3) {
      const start = data.runs[j]!,
        end = start + data.runs[j + 1]!,
        ink = data.colors[data.runs[j + 2]!];
      for (let i = start; i < end; i++) this.write(t, i, ink);
    }
    this.onDirty?.(t);
    this.revision++;
  }

  remember(s: Spot) {
    this.objectRevision++;
    const index = this.objects.findIndex(
      (o) =>
        o.objectId === s.objectId &&
        o.nx * s.nx + o.ny * s.ny + o.nz * s.nz > 0.98 &&
        Math.hypot(o.x - s.x, o.y - s.y, o.z - s.z) + o.radius <= s.radius + 0.012,
    );
    if (index >= 0) this.objects.splice(index, 1);
    if (this.objects.length === 512) this.objects.shift();
    this.objects.push(s);
  }

  apply(s: Spot) {
    if (!s.floor) return this.remember(s);
    const { role, color, expires, floor } = s;
    const ink = { role, color, expires, floor };
    const x = s.x * density,
      z = s.z * density,
      r = s.radius * density;
    const mask = paintMask(s.splatter);
    const touched = new Set<Tile>();
    for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++)
      for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) {
        if (!mask.contains((i + 0.5 - x) / r, (j + 0.5 - z) / r)) continue;
        const tx = Math.floor(i / side),
          tz = Math.floor(j / side);
        const t = this.tile(tx, tz),
          k = (j - tz * side) * side + i - tx * side;
        const old = t.cells[k];
        if (old && old.role === role && old.color === color && old.expires === expires && old.floor === floor)
          continue;
        this.write(t, k, ink);
        touched.add(t);
      }
    for (const t of touched) this.onDirty?.(t, s);
    if (touched.size) this.revision++;
  }

  expire(now: number) {
    if (now < this.nextExpiry) return;
    this.nextExpiry = Infinity;
    for (const [key, t] of this.tiles) {
      if (t.nextExpiry <= now) {
        t.nextExpiry = Infinity;
        t.cells.forEach((v, i) => {
          if (!v?.expires) return;
          if (v.expires <= now) this.write(t, i);
          else t.nextExpiry = Math.min(t.nextExpiry, v.expires);
        });
        if (!t.count) this.tiles.delete(key);
        this.onDirty?.(t);
        this.revision++;
      }
      this.nextExpiry = Math.min(this.nextExpiry, t.nextExpiry);
    }
  }
}
