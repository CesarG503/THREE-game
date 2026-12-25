import { PaintGrid, packTile, tileSize, type PaintMessage, type Spot } from "../shared/PaintGrid.js";
import { shotLiquid, type ShotLiquid } from "../shared/shotLiquid.js";
import type { PaintContact, PlayerShootMessage } from "../types.js";
import { sanitizeCatalogId } from "./deathSchema.js";

type Shot = { role: string; ink: ShotLiquid; until: number; max: number; ordinal: number };

export class RoomPaint {
  grid = new PaintGrid();
  private shots = new Map<string, Shot>();
  private sweepAt = 0;

  register(
    player: string,
    role: string | null | undefined,
    msg: PlayerShootMessage,
    limit: number,
    now = Date.now(),
  ) {
    if (msg.projectileType !== "liquid" || !Number.isSafeInteger(msg.paintShot)) return;
    if (now >= this.sweepAt) {
      this.sweepAt = now + 1000;
      for (const [key, s] of this.shots) if (s.until < now) this.shots.delete(key);
      this.grid.expire(now);
    }
    const key = player + "/" + msg.paintShot;
    if (this.shots.has(key)) return;
    this.shots.set(key, {
      role: sanitizeCatalogId(role) ?? sanitizeCatalogId(msg.paintRole) ?? "default",
      ink: shotLiquid(msg.liquid),
      until: now + 8000,
      max: limit,
      ordinal: 0,
    });
  }

  contact(player: string, msg: PaintContact, now = Date.now()): Spot | null {
    const shot = this.shots.get(player + "/" + msg.paintShot);
    if (!shot || shot.until < now || msg.ordinal !== shot.ordinal + 1 || msg.ordinal > shot.max) return null;
    const { x, y, z, nx, ny, nz } = msg;
    if (
      ![x, y, z, nx, ny, nz].every((n) => Number.isFinite(n) && Math.abs(n) <= 1e6) ||
      Math.abs(Math.hypot(nx, ny, nz) - 1) > 0.015
    )
      return null;
    const { radius, color, duration, splatter } = shot.ink;
    // At the room budget, still allow players to contest occupied tiles.
    if (msg.floor && ny >= 0.5 && this.grid.tiles.size > 4092) {
      let available = 4096 - this.grid.tiles.size;
      for (let i = Math.floor((x - radius) / tileSize); i <= Math.floor((x + radius) / tileSize); i++)
        for (let j = Math.floor((z - radius) / tileSize); j <= Math.floor((z + radius) / tileSize); j++)
          if (!this.grid.tiles.has(i + "," + j) && --available < 0) return null;
    }
    shot.ordinal++;
    const spot = {
      x,
      y,
      z,
      nx,
      ny,
      nz,
      radius,
      color,
      splatter,
      role: shot.role,
      floor: msg.floor === true && ny >= 0.5,
      expires: duration ? now + duration * 1000 : 0,
      objectId: sanitizeCatalogId(msg.objectId) ?? undefined,
    };
    this.grid.apply(spot);
    return spot;
  }

  snapshot(send: (m: PaintMessage) => void, now = Date.now()) {
    this.grid.expire(now);
    send({ type: "paintStart" });
    for (const tile of this.grid.tiles.values()) send({ type: "paintTile", tile: packTile(tile) });
    // Expired marks still mask any older ink underneath during score reconstruction.
    const spots = this.grid.objects;
    if (spots.length) send({ type: "paintObjects", spots });
  }
}
