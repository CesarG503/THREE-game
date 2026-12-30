import { shotBlast, type ShotBlast } from "../shared/shotBlast.js"
import type { Vector3 } from "../types.js"
import type { Vortex } from "../shared/vortex.js"

import {
  DEATH_LIMITS,
  DEATH_SCHEMA_VERSION,
  clampNumber,
  normalizeDeathCause,
  type PlayerKilledEvent,
} from "./deathSchema.js"

/**
 * CombatTracker — server-side memory of shots, hits and life state.
 *
 * Scope ("minimal secure"): victims still decide their own health locally,
 * but every fact that ends up on a death screen is checked here:
 *  - a kill can only be credited to a player who really fired that projectile
 *    (server-issued id, unexpired, not the victim's own shot);
 *  - per-hit damage is clamped, shots are rate limited;
 *  - alive/dead state is tracked by the server, not by client-reported flags.
 */

export interface TrackedShot {
  projectileId: string
  shooterId: string
  weaponId: string | null
  weaponLabel: string | null
  damage: number
  blast: ShotBlast
  origin: Vector3
  createdAt: number
}

type AreaDamageSource = Pick<Vortex, "id" | "owner" | "origin"> & {
  descent?: { center: Vector3 }
  echo?: boolean
  pillar?: boolean | Vortex["pillar"]
}

interface DamageRecord {
  attackerId: string
  amount: number
  at: number
  projectileId: string
  headshot: boolean
  debrisOrigin?: Vector3
  echo?: boolean
  pillar?: boolean
  descent?: boolean
  vortexOrigin?: Vector3
  wave?: number
}

interface RoomCombatState {
  shots: Map<string, TrackedShot>
  damage: Map<string, DamageRecord[]> // victimId → records
  hitKeys: Map<string, Set<string>> // Shot → impact and victim pairs
  dead: Set<string>
  shotWindows: Map<string, number[]> // shooterId → recent shot timestamps
  seq: number
}

export type HitResult = { ok: true } | { ok: false; reason: string }

export class CombatTracker {
  private rooms = new Map<string, RoomCombatState>()

  constructor(private now: () => number = () => Date.now()) {}

  private room(roomId: string): RoomCombatState {
    let state = this.rooms.get(roomId)
    if (!state) {
      state = { shots: new Map(), damage: new Map(), hitKeys: new Map(), dead: new Set(), shotWindows: new Map(), seq: 0 }
      this.rooms.set(roomId, state)
    }
    return state
  }

  /** Registers a shot. Returns null when the shooter is rate limited. */
  registerShot(
    roomId: string,
    shooterId: string,
    input: { damage: unknown; blast?: Partial<ShotBlast>; origin: Vector3; weaponId: string | null; weaponLabel: string | null },
  ): TrackedShot | null {
    const state = this.room(roomId)
    const t = this.now()
    if (state.dead.has(shooterId)) return null

    const window = (state.shotWindows.get(shooterId) ?? []).filter((ts) => t - ts < 1000)
    if (window.length >= DEATH_LIMITS.maxShotsPerSecond) {
      state.shotWindows.set(shooterId, window)
      return null
    }
    window.push(t)
    state.shotWindows.set(shooterId, window)

    this.pruneShots(state, t)
    state.seq += 1
    const shot: TrackedShot = {
      projectileId: `${shooterId}#${state.seq.toString(36)}`,
      shooterId,
      weaponId: input.weaponId,
      weaponLabel: input.weaponLabel,
      blast: shotBlast(input.blast),
      damage: clampNumber(input.damage, 0, DEATH_LIMITS.maxDamagePerHit, 0),
      origin: { x: clampNumber(input.origin?.x, -1e6, 1e6, 0), y: clampNumber(input.origin?.y, -1e6, 1e6, 0), z: clampNumber(input.origin?.z, -1e6, 1e6, 0) },
      createdAt: t,
    }
    state.shots.set(shot.projectileId, shot)
    return shot
  }

  // Only invoked by the room after validating and consuming a unique contact.
  // Debris can outlive the ordinary projectile TTL. Keep its own kill attribution.
  recordDebrisHit(roomId: string, victimId: string, cut: import("../shared/rift.js").RiftCast, damage:number) {
    if (!cut.projectileId || cut.owner===victimId || !(damage>0)) return
    const state=this.room(roomId), at=this.now()
    if(state.dead.has(victimId)) return
    const records=(state.damage.get(victimId) ?? []).filter(r=>at-r.at<=DEATH_LIMITS.creditWindowMs)
    records.push({attackerId:cut.owner,at,amount:damage,projectileId:cut.projectileId,headshot:false,
      debrisOrigin:{x:cut.x,y:cut.y,z:cut.z}})
    state.damage.set(victimId,records.slice(-64))
  }

  // Only the room's active vortex timer calls this. A sustained field can outlive
  // a projectile and has no finite impact count. Keep just the recent kill window.
  recordVortexHit(roomId:string, victimId:string, v:AreaDamageSource, wave:number, damage:number) {
    const state=this.room(roomId), at=this.now()
    if (state.dead.has(victimId) || victimId===v.owner || !(damage>0)) return false
    const records=(state.damage.get(victimId) ?? []).filter(r=>at-r.at<=DEATH_LIMITS.creditWindowMs)
    if (records.some(r=>r.projectileId===v.id && r.wave!==undefined && r.wave>=wave)) return false
    records.push({attackerId:v.owner,at,amount:Math.min(damage,DEATH_LIMITS.maxDamagePerHit),
      projectileId:v.id,headshot:false,vortexOrigin:v.descent?.center??v.origin,descent:!!v.descent,echo:!!v.echo,pillar:!!v.pillar,wave})
    state.damage.set(victimId,records.slice(-64))
    return true
  }

  /** Records that `victimId` was hit by a server-issued projectile. */
  recordHit(roomId: string, victimId: string, input: { projectileId: unknown; damage: unknown; headshot: unknown; blastImpact?: unknown }): HitResult {
    const state = this.room(roomId)
    const t = this.now()
    if (typeof input.projectileId !== "string") return { ok: false, reason: "bad_projectile" }
    const shot = state.shots.get(input.projectileId)
    if (!shot || t - shot.createdAt > DEATH_LIMITS.shotTtlMs) return { ok: false, reason: "unknown_projectile" }
    if (shot.shooterId === victimId) return { ok: false, reason: "self_hit" }
    if (state.dead.has(victimId)) return { ok: false, reason: "victim_dead" }
    const impact = input.blastImpact
    if (shot.blast.enabled) {
      if (typeof impact !== "number" || !Number.isInteger(impact) || impact < 1 || impact > shot.blast.impacts)
        return { ok: false, reason: "invalid_impact" }
    } else if (impact !== undefined) return { ok: false, reason: "unexpected_impact" }
    const key = `${impact ?? 0}>${victimId}`
    const hits = state.hitKeys.get(shot.projectileId) ?? new Set<string>()
    if (hits.has(key)) return { ok: false, reason: "duplicate_hit" }
    hits.add(key)
    state.hitKeys.set(shot.projectileId, hits)

    // The victim may report less damage than the shot carried (armor, body part), never more.
    const limit = shot.blast.enabled ? shot.blast.damage : shot.damage
    const amount = clampNumber(input.damage, 0, limit, limit)
    const records = (state.damage.get(victimId) ?? []).filter((r) => t - r.at <= DEATH_LIMITS.creditWindowMs)
    records.push({ attackerId: shot.shooterId, amount, at: t, projectileId: shot.projectileId, headshot: !shot.blast.enabled && input.headshot === true })
    state.damage.set(victimId, records.slice(-64))
    return { ok: true }
  }

  /**
   * Marks the victim dead and builds the bounded kill event from server records.
   * Returns null if the victim is already dead (duplicate report).
   */
  recordDeath(
    roomId: string,
    victimId: string,
    input: { cause: unknown; projectileId?: unknown },
    positions: { victim?: Vector3 | undefined },
    isPlayerInRoom: (playerId: string) => boolean,
  ): PlayerKilledEvent | null {
    const state = this.room(roomId)
    const t = this.now()
    if (state.dead.has(victimId)) return null
    state.dead.add(victimId)

    const cause = normalizeDeathCause(input.cause)
    const records = (state.damage.get(victimId) ?? []).filter((r) => t - r.at <= DEATH_LIMITS.creditWindowMs && isPlayerInRoom(r.attackerId))

    // Killer: the projectile the victim names, if it really hit them; otherwise the last damager.
    let killerRecord: DamageRecord | undefined
    if (typeof input.projectileId === "string") {
      killerRecord = [...records].reverse().find((r) => r.projectileId === input.projectileId)
    }
    if (!killerRecord && cause !== "self") killerRecord = records[records.length - 1]

    const killerId = killerRecord?.attackerId ?? null
    const shot = killerRecord?.vortexOrigin
      ? {origin:killerRecord.vortexOrigin,weaponId:"magic_astral_blade",weaponLabel:killerRecord.echo?"Eco del reloj":killerRecord.pillar?"Hellfire Pillar":killerRecord.descent?"Fire God Sword Descent":"Vórtice astral"}
      : killerRecord?.debrisOrigin
      ? {origin:killerRecord.debrisOrigin,weaponId:"magic_rift",weaponLabel:"RIFT · escombros"}
      : killerRecord ? state.shots.get(killerRecord.projectileId) : undefined

    const byAttacker = new Map<string, number>()
    for (const r of records) byAttacker.set(r.attackerId, (byAttacker.get(r.attackerId) ?? 0) + r.amount)
    const assistIds = [...byAttacker.entries()]
      .filter(([id, dmg]) => id !== killerId && dmg > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, DEATH_LIMITS.maxAssists)
      .map(([id]) => id)
    const damageTaken = [...byAttacker.values()].reduce((sum, v) => sum + v, 0)

    let distance: number | null = null
    if (shot && positions.victim) {
      const dx = shot.origin.x - positions.victim.x
      const dy = shot.origin.y - positions.victim.y
      const dz = shot.origin.z - positions.victim.z
      distance = Math.round(clampNumber(Math.sqrt(dx * dx + dy * dy + dz * dz), 0, DEATH_LIMITS.maxDistance, 0))
    }

    state.damage.delete(victimId)

    return {
      type: "playerKilled",
      v: DEATH_SCHEMA_VERSION,
      victimId,
      killerId,
      assistIds,
      cause: killerId && cause === "unknown" ? "projectile" : cause,
      weaponId: shot?.weaponId ?? null,
      weaponLabel: shot?.weaponLabel ?? null,
      killerDamage: Math.round(killerId ? byAttacker.get(killerId) ?? 0 : 0),
      damageTaken: Math.round(damageTaken),
      distance,
      headshot: killerRecord?.headshot === true,
      serverTime: t,
    }
  }

  /** Returns true if the player was dead and is now alive again. */
  recordRespawn(roomId: string, playerId: string): boolean {
    const state = this.room(roomId)
    state.damage.delete(playerId)
    return state.dead.delete(playerId)
  }

  isDead(roomId: string, playerId: string): boolean {
    return this.rooms.get(roomId)?.dead.has(playerId) ?? false
  }

  removePlayer(roomId: string, playerId: string): void {
    const state = this.rooms.get(roomId)
    if (!state) return
    state.dead.delete(playerId)
    state.damage.delete(playerId)
    state.shotWindows.delete(playerId)
  }

  removeRoom(roomId: string): void {
    this.rooms.delete(roomId)
  }

  private pruneShots(state: RoomCombatState, t: number): void {
    for (const [id, shot] of state.shots) {
      if (t - shot.createdAt > DEATH_LIMITS.shotTtlMs) {
        state.shots.delete(id)
        state.hitKeys.delete(id)
      }
    }
    while (state.shots.size >= DEATH_LIMITS.maxTrackedShots) {
      const oldest = state.shots.keys().next().value
      if (oldest === undefined) break
      state.shots.delete(oldest)
      state.hitKeys.delete(oldest)
    }
  }
}
