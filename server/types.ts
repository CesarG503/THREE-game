import type { DayControl, DaySignal, DayState, MatchPulse, MatchSync } from "./shared/daySync.js"
import type { WebSocket } from "ws"
import type { PlayerKilledEvent } from "./game/deathSchema.js"
import type { ActorClientOp, ActorServerOp } from "./shared/actorNet.js"

// ── Vector Types ──────────────────────────────────
export interface Vector3 {
  x: number
  y: number
  z: number
}

export interface GroundItemRecord {
  dropId: string
  itemUid?: string
  itemData: Record<string, unknown>
  position: Vector3
  direction: Vector3
  torque?: Vector3
  state?: Record<string, unknown>
  ownerId?: string
  createdAt: number
  updatedAt?: number
}

// ── Player State ──────────────────────────────────
export interface PlayerState {
  equippedWeapon?: string | null
  motorbike?: {uuid:string; seat?:"driver"|"passenger"; position:Vector3; rotation:number[]; fuel?:number; durability?:number} | null
  modelType: "skin" | "glb" | "polygon"
  skinUrl?: string | null
  skinAssetId?: string | null
  roleId?: string | null
  roleVisual?: Record<string, unknown> | null
  isMoving: boolean
  isCrouching: boolean
  isAttacking: boolean
  isGrounded: boolean
  verticalVelocity: number
  action: string
}

export interface PlayerData {
  id: string
  name: string
  position: Vector3
  rotation: number
  state: PlayerState
  /** Server-tracked life state (from CombatTracker), sent in gameState snapshots. */
  alive?: boolean
}

// ── Extended WebSocket ────────────────────────────
export interface ExtendedWebSocket extends WebSocket {
  mapKey?: string
  editorRoot?: string
  editor?: boolean
  matchHidden?: boolean
  lastPulse?: number
  pulseQuota?: { since: number; count: number }
  resumeToken?: string
  playerId?: string
  roomId?: string
  /** Account behind the player, taken from its session. Null for guests. */
  userId?: string | null
  joining?: boolean
}

// ── Incoming Messages ─────────────────────────────
export interface BaseMessage {
  type: string
}

export interface MatchPoint {
  type: "matchPoint"
  run: number
  point: Vector3
}

export interface EditorEnvironmentMessage {
  type: "editorEnvironment"
  patch: Record<string,unknown>
}

export interface EditorSpaceMessage {
  type: "editorSpace"
  space: "game" | "lobby"
  serial: number
  position?: Vector3
}

export interface JoinRoomMessage extends BaseMessage {
  editingLobby?: boolean
  type: "joinRoom"
  play?: import("./shared/playRoom.js").RoomRules
  resumeToken?: string
  editor?: boolean
  roomId?: string
  playerName?: string
  /** Session token, so the server knows the account without trusting an id sent by the client. */
  token?: string
}

export interface PlayerUpdateMessage extends BaseMessage {
  type: "playerUpdate"
  clockProbe?: number
  playerId?: string
  position: Vector3
  rotation: number
  state: PlayerState
}

export interface ChatMessage extends BaseMessage {
  type: "chat"
  playerId?: string
  playerName?: string
  text?: string
  message?: string
}

export interface MapSyncDataMessage extends BaseMessage {
  type: "mapSyncData"
  targetId: string
  mapData: unknown
}

export interface BroadcastMapSyncMessage extends BaseMessage {
  type: "broadcastMapSync"
  mapData: unknown
}

export interface PlayerShootMessage extends BaseMessage {
  type: "playerShoot"
  playerId?: string
  startPos: Vector3
  direction: Vector3
  paintShot?:number
  paintRole?:string
  projectileType: string
  speed: number
  damage: number
  drop: number
  rebote: number
  maxBounces?: number
  liquid?: Partial<import("./shared/shotLiquid.js").ShotLiquid>
  hasImpactEffect: boolean
  hasTracer: boolean
  hasTrajectoryLine: boolean
  blast?: Partial<import("./shared/shotBlast.js").ShotBlast>
  shotStyle?: Partial<import("./shared/shotStyle.js").ShotStyle>
  firedAt?: number
  customTracerVFX?: string
  customImpactVFX?: string
  tracerDestroyOnCollision: boolean
  tracerStayForever?: boolean
  tracerCollisionVFX?: string
  /** Catalog id of the weapon item (validated by pattern). */
  weaponId?: string
  /** Display name of the weapon (sanitized, length-capped). */
  weaponLabel?: string
  /** Server-issued, only on outgoing broadcasts. */
  projectileId?: string
}

/** A remote, server-issued projectile hit the sender's own character. */
export interface PlayerHitMessage extends BaseMessage {
  type: "playerHit"
  projectileId: string
  damage: number
  headshot?: boolean
  blastImpact?: number
}

/** The sender's character died locally. The server builds the kill event. */
export interface PlayerDiedMessage extends BaseMessage {
  type: "playerDied"
  echoDelay?: number
  echoStride?: number
  cause: string
  projectileId?: string
}

export interface PlayerRespawnMessage extends BaseMessage {
  type: "playerRespawn"
}

export interface PlayerRespawnedMessage extends BaseMessage {
  type: "playerRespawned"
  playerId: string
}

export interface MatchUpdateMessage extends BaseMessage {
  type: "matchUpdate"
  scores: Record<string, number>
  remainingSeconds: number | null
  winnerId: string | null
  draw: boolean
}

export interface PlayerActionMessage extends BaseMessage {
  type: "playerAction"
  playerId?: string
  actionType: string
  data: unknown
}

export interface GroundItemsSyncMessage extends BaseMessage {
  type: "groundItemsSync"
  items: GroundItemRecord[]
}

export interface EditorPlaceMessage extends BaseMessage {
  mainBase?: boolean
  type: "editorPlace"
  playerId?: string
  data: unknown
}

export interface EditorRemoveMessage extends BaseMessage {
  type: "editorRemove"
  playerId?: string
  uuid: string
}

export interface EditorUpdateMessage extends BaseMessage {
  type: "editorUpdate"
  playerId?: string
  uuid: string
  transform: unknown
}

export interface GameConfigUpdateMessage extends BaseMessage {
  type: "gameConfigUpdate"
  playerId?: string
  configData: unknown
}

export interface PlayerConfigUpdateMessage extends BaseMessage {
  type: "playerConfigUpdate"
  playerId?: string
  configData: unknown
}

export interface SimulationControlMessage extends BaseMessage {
  type: "simulationControl"
  playerId?: string
  action: string
  state: unknown
}

export type PaintContact = {
  type:"paintContact"; paintShot:number; ordinal:number; x:number; y:number; z:number;
  nx:number; ny:number; nz:number; floor:boolean; objectId?:string
}
/** Characters of the map. See ActorRoom. */
export type ActorClientMessage = BaseMessage & { type: "actor" } & ActorClientOp
export type ActorServerMessage = BaseMessage & { type: "actor" } & ActorServerOp

export type IncomingMessage =
  | import("./shared/playRoom.js").StageReady
  | DayControl
  | MatchPulse
  | MatchPoint
  | MatchSync
  | PaintContact
  | EditorSpaceMessage
  | JoinRoomMessage
  | PlayerUpdateMessage
  | ChatMessage
  | MapSyncDataMessage
  | BroadcastMapSyncMessage
  | PlayerShootMessage
  | PlayerActionMessage
  | EditorPlaceMessage
  | EditorRemoveMessage
  | EditorUpdateMessage
  | EditorEnvironmentMessage
  | GameConfigUpdateMessage
  | PlayerConfigUpdateMessage
  | SimulationControlMessage
  | PlayerHitMessage
  | PlayerDiedMessage
  | PlayerRespawnMessage
  | ActorClientMessage

// ── Outgoing Messages ─────────────────────────────
export interface WelcomeMessage extends BaseMessage {
  type: "welcome"
  resumePosition?: Vector3
  resumeToken?: string
  riftSync?: boolean
  riftPhysics?: boolean
  daySync?: boolean
  matchSync?: boolean
  flowVersion?: number
  dayState?: DayState
  serverTime?: number
  raceSession?: string
  circuitTestSessions?: boolean
  playerId: string
  playerName: string
}

export interface JoinRejectedMessage extends BaseMessage {
  type: "joinRejected"
  reason: import("./shared/platformContract.js").JoinRejection
}

export interface GameStateMessage extends BaseMessage {
  type: "gameState"
  players: PlayerData[]
}

export interface PlayerJoinedMessage extends BaseMessage {
  type: "playerJoined"
  playerId: string
  name: string
  position: Vector3
  rotation: number
}

export interface PlayerLeftMessage extends BaseMessage {
  type: "playerLeft"
  playerId: string
}

export interface RequestMapSyncMessage extends BaseMessage {
  type: "requestMapSync"
  targetId: string
}

export type OutgoingMessage =
  | {type:"fireSurface";vortex:import("./shared/vortex.js").Vortex}
  | {type:"vortexFire"; field:import("./shared/vortexFire.js").FireField}
  | import("./shared/sword.js").BladeCue
  | import("./shared/sword.js").BladeHit
  | import("./shared/rift.js").RiftSync
  | import("./shared/rift.js").FallFrame
  | import("./shared/rift.js").DebrisImpact
  | import("./shared/rift.js").DebrisFrame
  | {type:"editorSpaceReady"; space:"game"|"lobby"; serial:number; raceSession?:string; state?:DayState}
  | import("./shared/playRoom.js").RoomEvent
  | DayState
  | { type: "matchSynced"; rifts?: import("./shared/rift.js").RiftSync; id: number; serverTime: number; state?: DayState; players: PlayerData[] }
  | DaySignal
  | import("./shared/PaintGrid.js").PaintMessage
  | WelcomeMessage
  | JoinRejectedMessage
  | GameStateMessage
  | GroundItemsSyncMessage
  | PlayerJoinedMessage
  | PlayerLeftMessage
  | RequestMapSyncMessage
  | PlayerUpdateMessage
  | ChatMessage
  | MapSyncDataMessage
  | BroadcastMapSyncMessage
  | PlayerShootMessage
  | PlayerActionMessage
  | EditorPlaceMessage
  | EditorRemoveMessage
  | EditorUpdateMessage
  | EditorEnvironmentMessage
  | GameConfigUpdateMessage
  | PlayerConfigUpdateMessage
  | SimulationControlMessage
  | PlayerKilledEvent
  | PlayerRespawnedMessage
  | MatchUpdateMessage
  | ActorServerMessage
