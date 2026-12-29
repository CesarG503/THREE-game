import { VEHICLE_SEATS, type VehicleSeatId } from "../shared/vehicleContract.js"

export type SeatMap = Record<string, Partial<Record<VehicleSeatId, string>>>
export interface SeatClaim { uuid?: unknown; seat?: unknown; seatTimestamp?: unknown }
export interface SeatAnswer { stamp: number; ok: boolean }

/**
 * Who sits where in one room. Messages are read one at a time, so the first claim
 * for a seat wins and the second is told no: two people never drive the same vehicle.
 */
export class VehicleSeats {
  private held = new Map<string, { uuid: string; seat: VehicleSeatId; stamp: number }>()
  private refused = new Map<string, string>()
  /** The vehicle each person just got off, which they may still speak for. */
  private left = new Map<string, { uuid: string; at: number }>()

  private holder(uuid: string, seat: VehicleSeatId) {
    for (const [id, place] of this.held) if (place.uuid === uuid && place.seat === seat) return id
    return undefined
  }
  /**
   * `null` is somebody on foot. `changed`: the others have to know. `answer`: what to tell
   * whoever asked, once per question. A person refused a change of seat keeps the one they had.
   */
  claim(playerId: string, state: SeatClaim | null | undefined): { ok: boolean; changed: boolean; answer?: SeatAnswer } {
    const now = this.held.get(playerId)
    if (!state || typeof state.uuid !== "string" || !state.uuid || state.uuid.length > 128) {
      this.refused.delete(playerId)
      if (now) this.left.set(playerId, { uuid: now.uuid, at: Date.now() }); else if (!state && Date.now() - (this.left.get(playerId)?.at ?? 0) > 5000) this.left.delete(playerId)
      return { ok: !state, changed: this.held.delete(playerId) }
    }
    // The first clients only knew one seat and did not name it.
    const seat = (state.seat ?? "driver") as VehicleSeatId, stamp = Number.isFinite(state.seatTimestamp) ? Number(state.seatTimestamp) : 0
    if (!VEHICLE_SEATS.includes(seat)) return { ok: false, changed: false }
    if (now && stamp && now.stamp && stamp < now.stamp) return { ok: false, changed: false }
    const { uuid } = state
    if (now?.uuid === uuid && now.seat === seat) {
      if (now.stamp === stamp) return { ok: true, changed: false }
      now.stamp = stamp
      return { ok: true, changed: false, answer: { stamp, ok: true } }
    }
    if (this.holder(uuid, seat) !== undefined) {
      const question = `${uuid}|${seat}|${stamp}`, asked = this.refused.get(playerId) === question
      this.refused.set(playerId, question)
      const changed = !!now && now.uuid !== uuid && this.held.delete(playerId)
      return { ok: false, changed, ...(asked ? {} : { answer: { stamp, ok: false } }) }
    }
    this.held.set(playerId, { uuid, seat, stamp }); this.refused.delete(playerId)
    return { ok: true, changed: true, answer: { stamp, ok: true } }
  }
  /** Whether this person may say where the vehicle is: they drive it, or nobody does. */
  mayMove(playerId: string, uuid: string) { const driver = this.holder(uuid, "driver"), own = this.held.get(playerId); return driver === playerId || (driver === undefined && (!own || own.uuid !== uuid)) }
  /** Whether this person may tell the map what happened to the vehicle: they are on it, they just got off, or nobody drives it. */
  mayTell(playerId: string, uuid: string) { const left = this.left.get(playerId); return this.held.get(playerId)?.uuid === uuid || this.mayMove(playerId, uuid) || left?.uuid === uuid && Date.now() - left.at < 5000 }
  vehicleOf(playerId: string) { return this.held.get(playerId)?.uuid }
  /** Everyone at once: it is short, and whoever missed one message is right again with the next. */
  snapshot(): SeatMap {
    const all: SeatMap = {}
    for (const [id, { uuid, seat }] of this.held) {
      if (!Object.prototype.hasOwnProperty.call(all, uuid)) Object.defineProperty(all, uuid, { value: {}, enumerable: true, configurable: true })
      all[uuid]![seat] = id
    }
    return all
  }
}
