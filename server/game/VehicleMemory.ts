type Told = { uuid?: unknown; seat?: unknown; durability?: unknown; durabilityRevision?: unknown; [key: string]: unknown }
const LIMIT = 256, SIZE = 6000

/**
 * What was last heard of the vehicles nobody drives: where they were left and what they have left.
 * Whoever drives tells it with every movement; without this, a person who arrives later would see
 * the parked ones as the map placed them. The server only repeats it: it does not work it out.
 */
export class VehicleMemory {
  private known = new Map<string, { pose?: Told; durability?: { uuid: string; durability: number; durabilityRevision: number } }>()

  private entry(uuid: string) {
    let entry = this.known.get(uuid)
    if (!entry) {
      if (this.known.size >= LIMIT) this.known.delete(this.known.keys().next().value!)
      this.known.set(uuid, entry = {})
    }
    return entry
  }
  left(state: Told | null | undefined) {
    if (!state || typeof state.uuid !== "string" || !state.uuid || state.uuid.length > 128) return
    // Whoever left it is not part of where it is.
    const { seat, seatTimestamp, pushed, horn, ...pose } = state
    if (JSON.stringify(pose).length > SIZE) return
    const entry = this.entry(state.uuid)
    entry.pose = pose
    delete entry.durability
  }
  hurt(state: { uuid: string; durability: number; durabilityRevision?: unknown }) {
    if (!Number.isSafeInteger(state.durabilityRevision)) return
    this.entry(state.uuid).durability = { uuid: state.uuid, durability: state.durability, durabilityRevision: state.durabilityRevision as number }
  }
  /** In the terms the clients already understand. */
  *tell(driven: (uuid: string) => boolean): Generator<{ actionType: "motorbikePark" | "motorbikeDurability"; data: Told }> {
    for (const [uuid, { pose, durability }] of this.known) {
      if (driven(uuid)) continue
      if (pose) yield { actionType: "motorbikePark", data: durability ? { ...pose, ...durability } : pose }
      else if (durability) yield { actionType: "motorbikeDurability", data: durability }
    }
  }
}
