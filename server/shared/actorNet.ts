import type { ActorChoiceResult } from "./actorContract.js"
import type { TalkView } from "./actorTalk.js"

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
  | { op: "signal"; signal: string }
  | { op: "say"; actorId: string; text: string; seconds: number }
  | { op: "interact"; actorId: string }
  | { op: "heard"; signal: string }
