import {
  ACTOR_LIMITS, ACTOR_OBJECT_TYPE, normalizeActor,
  type ActorChoiceResult, type ActorDefinition,
} from "../shared/actorContract.js"
import { ActorTalk } from "../shared/actorTalk.js"
import { moverSignals, vehicleSignals, type ActorCloseReason, type ActorNetState, type ActorServerOp } from "../shared/actorNet.js"

export interface ActorRoomIO {
  send(playerId: string, op: ActorServerOp): void
  /** To everyone that is playing with actors. */
  playing(playerId: string): boolean
  position(playerId: string): { x: number; y: number; z: number } | null
  /** Whether the player may speak for a vehicle. Without it, anybody may. */
  mayTell?(playerId: string, uuid: string): boolean
}

interface KnownActor {
  definition: ActorDefinition
  signals: Set<string>
  phrases: Set<string>
  /** Conversations the creator made reachable, by F, at a point or by getting close. */
  conversations: Set<string>
  invites: Set<string>
}
interface Talk { playerId: string; conversationId: string; machine: ActorTalk; lastMove: number }

/** F reaches 3 m; the rest is network delay between two moving bodies. */
const TALK_DISTANCE = 6
const LEAVE_DISTANCE = 9
const SILENCE_MS = 120_000
const SIGNALS_PER_SECOND = 10
const PRESSES_PER_SECOND = 4
/** Beyond the edge of the piece: F reaches 3 m, plus network delay. */
const PRESS_DISTANCE = 6
const VERTICAL_SPEED = 30
const POSITION_SLACK = 2

/**
 * The shared truth about the actors of one room. One playing client (the host) simulates their movement with
 * the physics the server does not have; the server decides who hosts, who is talking, what each answer does,
 * and sends every shared effect exactly once.
 */
export class ActorRoom {
  private actors = new Map<string, KnownActor>()
  private players = new Set<string>()
  private states = new Map<string, { state: ActorNetState; at: number }>()
  private talks = new Map<string, Talk>()
  private signalTimes: number[] = []
  /** Pieces that move others when used, and how far from their centre they can be used. */
  private movers = new Map<string, { x: number; z: number; reach: number }>()
  /** Each signal a vehicle may send, with the vehicles that name it. */
  private vehicleSignals = new Map<string, Set<string>>()
  private vehicleSignalTimes = new Map<string, number>()
  /** What each signal leaves somewhere other than its place, and what it brings back. */
  private leaves = new Map<string, { piece: string; away: boolean }[]>()
  /** The last order of every piece that is not in its place, for whoever joins later. */
  private away = new Map<string, string>()
  private pressTimes = new Map<string, number[]>()
  private hostId: string | null = null

  constructor(private io: ActorRoomIO, private now: () => number = Date.now) {}
  get host() { return this.hostId }
  get size() { return this.players.size }
  has(playerId: string) { return this.players.has(playerId) }

  /** The actors as they are in the room's map. Everything clients ask is checked against this. */
  load(objects: unknown): void {
    this.actors.clear()
    this.movers.clear()
    this.vehicleSignals.clear()
    this.leaves.clear()
    if (!Array.isArray(objects)) return
    this.loadMovers(objects)
    for (const object of objects) for (const signal of vehicleSignals(object)) { const owners = this.vehicleSignals.get(signal) ?? new Set<string>(); owners.add(String(object?.uuid ?? "")); this.vehicleSignals.set(signal, owners) }
    for (const object of objects) {
      if (this.actors.size >= ACTOR_LIMITS.actorsPerMap) break
      const id = object?.uuid
      if (object?.type !== ACTOR_OBJECT_TYPE || typeof id !== "string" || !id || id.length > 100) continue
      this.actors.set(id, describe(normalizeActor(object.logicProperties?.actor)))
    }
  }

  private loadMovers(objects: any[]) {
    const signals = new Set<string>()
    for (const object of objects) {
      const id = object?.uuid
      if (typeof id !== "string" || !id || id.length > 100) continue
      for (const signal of moverSignals(object)) signals.add(signal)
      const sequences = object.logicProperties?.sequences
      if (Array.isArray(sequences)) for (const sequence of sequences) {
        const end = Array.isArray(sequence?.waypoints) ? sequence.waypoints.at(-1) : null
        if (!end) continue
        const away = [end.x, end.y, end.z, end.turn].some((n) => typeof n === "number" && Math.abs(n) > 1e-3)
        for (const signal of moverSignals({ logicProperties: { sequences: [sequence] } })) {
          const list = this.leaves.get(signal)
          if (list) list.push({ piece: id, away }); else this.leaves.set(signal, [{ piece: id, away }])
        }
      }
    }
    for (const object of objects) {
      const { x, z } = object?.pos ?? {}
      if (!signals.has(object?.uuid) || !Number.isFinite(x) || !Number.isFinite(z)) continue
      const size = object.originalScale, half = Math.hypot(Number(size?.x) || 0, Number(size?.z) || 0) / 2
      this.movers.set(object.uuid, { x, z, reach: PRESS_DISTANCE + Math.min(half, 100) })
    }
  }

  join(playerId: string): void {
    this.players.add(playerId)
    if (!this.hostId) { this.hostId = playerId; this.announce(); return }
    this.io.send(playerId, this.hostMessage())
    // Lifts that are at another floor go there on this screen too.
    for (const signal of new Set(this.away.values())) this.io.send(playerId, { op: "signal", signal })
    for (const [signal, at] of this.vehicleSignalTimes) if (this.vehicleSignals.has(signal)) this.io.send(playerId, { op: "signal", signal, elapsed: Math.max(0, (this.now() - at) / 1000) })
  }
  leave(playerId: string): void {
    if (!this.players.delete(playerId)) return
    this.pressTimes.delete(playerId)
    for (const [actorId, talk] of [...this.talks]) if (talk.playerId === playerId) this.close(actorId, "lost")
    if (this.hostId !== playerId) return
    this.hostId = this.players.values().next().value ?? null
    this.announce()
  }
  private hostMessage(): ActorServerOp {
    return { op: "host", hostId: this.hostId, states: [...this.states.values()].map((item) => item.state), talks: [...this.talks].map(([actorId, { playerId }]) => ({ actorId, playerId })) }
  }
  private announce() { this.broadcast(this.hostMessage()) }
  private broadcast(op: ActorServerOp, except: string | null = null) { for (const id of this.players) if (id !== except) this.io.send(id, op) }

  /** Movement from the host. Impossible jumps and unknown actors are dropped one by one. */
  update(playerId: string, raw: unknown): void {
    if (playerId !== this.hostId || !Array.isArray(raw)) return
    const at = this.now(), accepted: ActorNetState[] = []
    for (const item of raw.slice(0, ACTOR_LIMITS.actorsPerMap)) {
      const state = this.readState(item, at)
      if (!state) continue
      this.states.set(state.id, { state, at })
      accepted.push(state)
    }
    if (accepted.length) this.broadcast({ op: "states", states: accepted }, playerId)
    this.sweep()
  }
  private readState(raw: any, at: number): ActorNetState | null {
    const actor = typeof raw?.id === "string" ? this.actors.get(raw.id) : undefined
    if (!actor || ![raw.x, raw.y, raw.z, raw.yaw].every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= ACTOR_LIMITS.coordinate)) return null
    const last = this.states.get(raw.id)
    if (last) {
      const seconds = Math.min(5, (at - last.at) / 1000)
      if (Math.hypot(raw.x - last.state.x, raw.z - last.state.z) > ACTOR_LIMITS.speedMax * seconds + POSITION_SLACK) return null
      if (Math.abs(raw.y - last.state.y) > VERTICAL_SPEED * seconds + POSITION_SLACK) return null
    }
    const routine = actor.definition.routines.find((item) => item.id === raw.routineId)
    const point = Number.isInteger(raw.point) ? raw.point : 0
    return {
      id: raw.id, x: raw.x, y: raw.y, z: raw.z, yaw: raw.yaw,
      emoteId: typeof raw.emoteId === "string" && raw.emoteId.length <= 80 ? raw.emoteId : null, loop: raw.loop === true,
      routineId: routine?.id ?? null, point: Math.max(0, Math.min(point, (routine?.points.length ?? 1) - 1)), direction: raw.direction === -1 ? -1 : 1,
      action: Number.isInteger(raw.action) ? Math.max(0, Math.min(raw.action, ACTOR_LIMITS.actionsPerPoint)) : 0, done: raw.done === true,
    }
  }

  private distance(playerId: string, actorId: string): number {
    const player = this.io.position(playerId), actor = this.states.get(actorId)?.state
    return player && actor ? Math.hypot(player.x - actor.x, player.y - actor.y, player.z - actor.z) : Infinity
  }

  talk(playerId: string, actorId: unknown, conversationId: unknown): void { this.open(playerId, actorId, conversationId, false) }
  /** A "get close" reaction opens the conversation for whoever got close. */
  invite(hostId: string, actorId: unknown, conversationId: unknown, playerId: unknown): void {
    if (hostId === this.hostId && typeof playerId === "string") this.open(playerId, actorId, conversationId, true)
  }
  private open(playerId: string, actorId: unknown, conversationId: unknown, invited: boolean) {
    const actor = typeof actorId === "string" ? this.actors.get(actorId) : undefined
    if (!actor || typeof actorId !== "string" || typeof conversationId !== "string") return
    if (!this.players.has(playerId) || !this.io.playing(playerId) || this.talks.has(actorId)) return
    if ([...this.talks.values()].some((talk) => talk.playerId === playerId)) return
    if (!(invited ? actor.invites : actor.conversations).has(conversationId)) return
    if (this.distance(playerId, actorId) > (invited ? ACTOR_LIMITS.radiusMax + POSITION_SLACK : TALK_DISTANCE)) return
    const conversation = actor.definition.conversations.find((item) => item.id === conversationId)
    if (!conversation) return
    let effect: ActorChoiceResult | null = null
    const machine = new ActorTalk(actor.definition.name, conversation, {
      signal: (signal) => { effect = { type: "signal", signal } },
      emote: (emoteId) => { effect = { type: "emote", emoteId } },
      routine: (routineId) => { effect = { type: "routine", routineId } },
    }, () => this.sendView(actorId), (reason) => this.finish(actorId, reason))
    // `choose` reports emotes and routines after closing, so the end message waits for this turn to finish.
    this.talks.set(actorId, { playerId, conversationId, machine, lastMove: this.now() })
    this.effects.set(actorId, () => effect)
    this.broadcast({ op: "talk", actorId, conversationId, playerId })
    this.sendView(actorId)
  }
  private effects = new Map<string, () => ActorChoiceResult | null>()
  private ending: { actorId: string; playerId: string; reason: ActorCloseReason; effect: () => ActorChoiceResult | null } | null = null

  private sendView(actorId: string) {
    const talk = this.talks.get(actorId), view = talk?.machine.view
    if (talk && view) this.io.send(talk.playerId, { op: "view", actorId, view, step: talk.machine.step })
  }
  /** An answer counts once: only from its participant, only for the message on screen. */
  choose(playerId: string, actorId: unknown, choiceId: unknown, step: unknown): void {
    const talk = typeof actorId === "string" ? this.talks.get(actorId) : undefined
    if (!talk || talk.playerId !== playerId || typeof choiceId !== "string" || typeof step !== "number") return
    talk.lastMove = this.now()
    talk.machine.choose(choiceId, step)
    this.flush()
  }
  endTalk(playerId: string, actorId: unknown): void {
    if (typeof actorId === "string" && this.talks.get(actorId)?.playerId === playerId) this.close(actorId, "exit")
  }
  private close(actorId: string, reason: ActorCloseReason) { this.talks.get(actorId)?.machine.close(reason); this.flush() }
  private finish(actorId: string, reason: ActorCloseReason) {
    const talk = this.talks.get(actorId), effect = this.effects.get(actorId)
    if (!talk || !effect) return
    this.talks.delete(actorId)
    this.effects.delete(actorId)
    this.ending = { actorId, playerId: talk.playerId, reason, effect }
    queueMicrotask(() => this.flush())
  }
  private flush() {
    const ending = this.ending
    if (!ending) return
    this.ending = null
    const effect = ending.effect()
    this.broadcast({ op: "end", actorId: ending.actorId, playerId: ending.playerId, reason: ending.reason, effect: effect?.type === "signal" ? null : effect })
    if (effect?.type === "signal") this.emit(effect.signal)
  }
  /** Conversations never outlive the person: gone, dead, far away or silent for too long. */
  sweep(): void {
    for (const [actorId, talk] of [...this.talks]) {
      if (!this.players.has(talk.playerId)) this.close(actorId, "lost")
      else if (!this.io.playing(talk.playerId) || this.distance(talk.playerId, actorId) > Math.max(LEAVE_DISTANCE, ACTOR_LIMITS.radiusMax + POSITION_SLACK * 2) || this.now() - talk.lastMove > SILENCE_MS) this.close(actorId, "away")
    }
  }

  signal(playerId: string, actorId: unknown, signal: unknown): void {
    const actor = playerId === this.hostId && typeof actorId === "string" ? this.actors.get(actorId) : undefined
    if (actor && typeof signal === "string" && (actor.signals.has(signal) || this.movers.has(signal))) this.emit(signal)
  }
  /** A door or a lift button used by a player, who already sees it move. Everything else a button does stays on each screen. */
  press(playerId: string, signal: unknown): void {
    const mover = typeof signal === "string" ? this.movers.get(signal) : undefined
    if (typeof signal !== "string" || (!mover && !this.vehicleSignals.has(signal)) || !this.players.has(playerId) || !this.io.playing(playerId)) return
    // Height does not count: the buttons inside a lift travel with it.
    const at = this.io.position(playerId), now = this.now()
    const vehicle = [...this.vehicleSignals.get(signal) ?? []].some((uuid) => this.io.mayTell?.(playerId, uuid) ?? true)
    if (!vehicle && (!at || !mover || Math.hypot(at.x - mover.x, at.z - mover.z) > mover.reach)) return
    const recent = (this.pressTimes.get(playerId) ?? []).filter((time) => now - time < 1000)
    if (recent.length >= PRESSES_PER_SECOND) return
    this.pressTimes.set(playerId, [...recent, now])
    if (this.emit(signal, playerId) && vehicle) { this.vehicleSignalTimes.delete(signal); this.vehicleSignalTimes.set(signal, now) }
  }
  private emit(signal: string, except: string | null = null) {
    const at = this.now()
    this.signalTimes = this.signalTimes.filter((time) => at - time < 1000)
    if (!signal || this.signalTimes.length >= SIGNALS_PER_SECOND) return false
    this.signalTimes.push(at)
    for (const { piece, away } of this.leaves.get(signal) ?? []) if (away) this.away.set(piece, signal); else this.away.delete(piece)
    this.broadcast({ op: "signal", signal }, except)
    return true
  }
  say(playerId: string, actorId: unknown, text: unknown, seconds: unknown): void {
    const actor = playerId === this.hostId && typeof actorId === "string" ? this.actors.get(actorId) : undefined
    if (!actor || typeof actorId !== "string" || typeof text !== "string" || !actor.phrases.has(text)) return
    this.broadcast({ op: "say", actorId, text, seconds: typeof seconds === "number" && seconds > 0 && seconds <= ACTOR_LIMITS.waitMax ? seconds : 4 }, playerId)
  }
  /** F on an actor without a conversation, and signals only one client saw: the host decides what happens. */
  interact(playerId: string, actorId: unknown): void {
    if (typeof actorId !== "string" || !this.hostId || !this.players.has(playerId) || this.distance(playerId, actorId) > TALK_DISTANCE) return
    if (this.actors.get(actorId)?.definition.reactions.some((item) => item.trigger === "interact")) this.io.send(this.hostId, { op: "interact", actorId })
  }
  heard(playerId: string, signal: unknown): void {
    if (typeof signal !== "string" || !this.hostId || playerId === this.hostId || !this.players.has(playerId)) return
    if ([...this.actors.values()].some((actor) => actor.definition.reactions.some((item) => item.trigger === "signal" && item.signal === signal))) this.io.send(this.hostId, { op: "heard", signal })
  }
}

function describe(definition: ActorDefinition): KnownActor {
  const signals = new Set<string>(), phrases = new Set<string>(), conversations = new Set<string>(), invites = new Set<string>()
  for (const routine of definition.routines) for (const point of routine.points) for (const action of point.actions) {
    if (action.type === "signal") signals.add(action.signal)
    else if (action.type === "say") phrases.add(action.text)
    else if (action.type === "talk") conversations.add(action.conversationId)
  }
  for (const { trigger, effect } of definition.reactions) {
    if (effect.type === "signal") signals.add(effect.signal)
    else if (effect.type === "say") phrases.add(effect.text)
    else if (effect.type === "talk") (trigger === "interact" ? conversations : invites).add(effect.conversationId)
  }
  signals.delete("")
  return { definition, signals, phrases, conversations, invites }
}
