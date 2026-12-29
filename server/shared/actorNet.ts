import type { ActorChoiceResult } from "./actorContract.js"
import type { TalkView } from "./actorTalk.js"
import { VEHICLE_EVENTS } from "./vehicleContract.js"

/** Where an actor is and what it is doing, as the host simulates it. */
export interface ActorNetState {
  id: string
  x: number
  y: number
  z: number
  yaw: number
  emoteId: string | null
  loop: boolean
  /** Enough to carry on if this host leaves. */
  routineId: string | null
  point: number
  /** Next card to do at that point, so a new host does not repeat the ones already done. */
  action: number
  direction: number
  done: boolean
}

export type ActorCloseReason = "choice" | "exit" | "away" | "lost"

/** What a client may ask. The server knows who is asking from the connection, never from the message. */
export type ActorClientOp =
  /** This client is playing with the map loaded. `objects` only matters in rooms without a saved map. */
  | { op: "ready"; objects?: unknown }
  | { op: "states"; states: ActorNetState[] }
  | { op: "talk"; actorId: string; conversationId: string }
  | { op: "choose"; actorId: string; choiceId: string; step: number }
  | { op: "leave"; actorId: string }
  | { op: "interact"; actorId: string }
  | { op: "heard"; signal: string }
  /** Used a door, a lift button or anything else of the map that moves pieces everyone sees. */
  | { op: "press"; signal: string }
  // Host only:
  | { op: "invite"; actorId: string; conversationId: string; playerId: string }
  | { op: "signal"; actorId: string; signal: string }
  | { op: "say"; actorId: string; text: string; seconds: number }

export type ActorServerOp =
  | { op: "host"; hostId: string | null; states: ActorNetState[]; talks: { actorId: string; playerId: string }[] }
  | { op: "states"; states: ActorNetState[] }
  | { op: "talk"; actorId: string; conversationId: string; playerId: string }
  | { op: "view"; actorId: string; view: TalkView; step: number }
  | { op: "end"; actorId: string; playerId: string; reason: ActorCloseReason; effect: ActorChoiceResult | null }
  | { op: "signal"; signal: string; elapsed?: number }
  | { op: "say"; actorId: string; text: string; seconds: number }
  | { op: "interact"; actorId: string }
  | { op: "heard"; signal: string }

/** Signals that start movements relative to a piece (doors, lifts), which every player has to see. */
export function moverSignals(object: any): string[] {
  const sequences = object?.logicProperties?.sequences, found: string[] = []
  if (Array.isArray(sequences)) for (const sequence of sequences) {
    if (!sequence?.relative || !Array.isArray(sequence.triggerSignals)) continue
    for (const signal of sequence.triggerSignals) { const id = typeof signal === "string" ? signal : signal?.id; if (typeof id === "string" && id && id.length <= 100) found.push(id) }
  }
  return found
}

/** Only named vehicle events may be shared by a player. */
export function vehicleSignals(object: any): string[] {
  const events = object?.logicProperties?.vehicle?.events
  return VEHICLE_EVENTS.flatMap((event) => {
    const value = events?.[event]
    return typeof value === "string" && value.trim() && value.length <= 60 ? [value.trim()] : []
  })
}
