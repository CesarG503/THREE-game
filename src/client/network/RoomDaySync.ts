import { worldMotionFeed } from "../fx/WorldMotionTexture"
import { ActivePlacements, hasRandomAreas } from "../placement/RandomArea"
import { isSignalTrap, MAX_THREADS, TRACE_LIMIT } from "../../../server/shared/flowGraph"
import { RoomDayCycle } from "../../../server/game/RoomDayCycle"
import { MotionClock } from "../../../server/shared/motionClock"
import { dayVisualKeys, type DayBlock, type DayControl, type DayPlan, type DaySignal, type DayState, type FlowView, type Point } from "../../../server/shared/daySync"
import type { Game } from "../Game"
import { normalizeCameraLayers } from "../fx/CameraShaderSettings"
import { DayCycle, cycleRate, normalizeDayProfiles } from "../platform/dayCycle"
import { matchPlan } from "../platform/matchSignals"
import { normalizeSolarVisualTimeline } from "../platform/solarVisualTimeline"
import type { NetworkManager } from "./NetworkManager"

// Multiplayer only seeks to a snapshot. The same interpreter drives offline
// previews with an explicit clock, without a second timer or network traffic.
export class RoomDaySync {
  private net: NetworkManager
  private state?: DayState
  private plan?: DayPlan
  private local?: RoomDayCycle
  private localTime = 0
  private raceSessions = new Map<string, string | null>()
  private received = 0
  private waiting = true
  private requestedPlay?: boolean
  private editTimer?: ReturnType<typeof setTimeout>
  private inputs = new Set<string>()
  private dispatching?: string
  private applyingTrap = false
  private motions: MotionClock[] = []
  private placements = new ActivePlacements()
  private routes = new Map<string, MotionClock[]>()
  private objects = new Map<string, any>()
  private elapsed = 0
  private lastDeath?: number
  private lastCheckpoint?: string
  flow?: FlowView

  constructor(private game: Game) {
    this.net = game.networkManager
    this.net.onDayWelcome = snapshot => {
      if (this.net.switchingSpace) return
      const requested = this.requestedPlay
      this.requestedPlay = undefined
      this.waiting = false
      this.received = 0
      this.local?.dispose()
      this.local = undefined
      if (this.state) this.clear()
      this.state = this.plan = undefined
      if (snapshot) this.receive(snapshot)
      else if (requested !== undefined) this.control("play", requested)
      else this.open()
    }
    this.net.onResumePosition = p => {
      if (p && [p.x,p.y,p.z].every(Number.isFinite)) {
        this.game.character?.rigidBody?.setTranslation(p, true)
        this.game.character?.rigidBody?.setLinvel({ x:0, y:0, z:0 }, true)
      }
    }
    this.net.onDayState = state => this.receive(state)
    this.net.onDaySignal = event => this.signal(event)
    this.net.onDayUnavailable = () => {
      this.waiting = false
      const requested = this.requestedPlay
      this.requestedPlay = undefined
      if (requested === true) this.logic?.playConfig()
      else if (requested === false) this.game.updateEnvironmentConfig({ enableDayNightCycle: true, isCycleSimulating: true })
      else this.open()
    }
  }

  get linked() { return !!this.plan?.linked && this.state?.status !== "stopped" }
  get weatherSeconds() { return this.state && this.state.status !== "stopped" ? this.elapsed : undefined }
  get status() { return this.state?.status }
  get activeBlocks() { return this.linked ? this.plan?.blocks : undefined }

  private actor() {
    const c = this.game.character
    if (!c?.getPosition) return
    return { position:c.getPosition(), role:c.activeRoleId }
  }
  private get logic() { return this.game.constructionMenu?.logicSystem }
  private get player() { return this.local ? "local" : this.net.playerId }
  private get now() { return this.local ? this.localTime : this.net.serverNow() }

  buildPlan(linked: boolean, includeLogic = true): DayPlan {
    const config = this.logic?.configPanel?.sequenceConfig ?? this.logic?.gameConfig ?? this.game.gameConfig
    const env = this.game.environmentConfig
    if (!env.dayNightProfiles?.length) normalizeDayProfiles(env)
    const cycleEnabled = !linked || !!config?.environmentCycle?.enabled
    const hour = linked && cycleEnabled ? config.environmentCycle.startHour ?? 0 : env.timeOfDay ?? 12
    return {
      linked, cycleEnabled, startHour: hour >= 0 && hour < 24 ? hour : 0, speed: Math.min(1, Math.max(0, env.cycleSpeed ?? 0.05)),
      mode: env.dayCycleMode ?? "single", profiles: env.dayNightProfiles, activeId: env.activeTimelineProfileId,
      visual: Object.fromEntries(dayVisualKeys.map(key => [key, env[key]])),
      ...(linked && includeLogic ? matchPlan(this.game, config?.sequences ?? []) : { blocks: [] })
    }
  }

  // Undefined = independent practice. Null = this circuit is waiting for Emit.
  raceSession(id: string) { return this.raceSessions.get(id) }

  localGate(id: string, session: string, point: string, laps: number, receipt: (completed:boolean, place?:number) => void) {
    if (!this.local) return false
    this.local.crossGate("local", id, session, point, laps, receipt, this.localTime)
    return true
  }

  get flowWarning() {
    const blocks: DayBlock[] = (this.logic?.configPanel?.sequenceConfig ?? this.logic?.gameConfig ?? this.game.gameConfig)?.sequences ?? []
    if (this.net.supportsRoomDay && this.net.flowVersion < 8 && blocks.some(b => b.type==="camera_profile"))
      return "Actualiza el servidor para sincronizar los bloques de cámara."
    if (this.net.supportsRoomDay && this.net.flowVersion < 7 && blocks.some(b => b.paint || b.type==="query" || b.condition==="query"))
      return "Actualiza el servidor para usar consultas y órdenes de pintura."
    if (this.net.supportsRoomDay && this.net.flowVersion < 6 && blocks.some(b => b.signalName?.startsWith("raceStart:")))
      return "Reinicia el servidor actualizado para usar carreras sincronizadas."
    if (blocks.length > 512) return "Máximo de 512 bloques entre el mapa y la configuración."
    if (blocks.filter((b,i) => !i || b.playStart).length > MAX_THREADS) return "Máximo de 32 inicios simultáneos."
    if (this.net.supportsRoomDay && this.net.flowVersion < 5 && blocks.some(b => b.playStart ||
        b.condition === "players" && (b.metric || b.compare || b.minContenders || b.team || b.role))) {
      return "Reinicia el servidor actualizado para usar inicios simultáneos y condiciones de victoria."
    }
    if (this.net.supportsRoomDay && this.net.flowVersion < 4 && hasRandomAreas(this.game.sceneManager?.scene)) {
      return "Reinicia el servidor actualizado para sincronizar el posicionamiento aleatorio."
    }
    if (this.net.supportsRoomDay && blocks.length && (!this.net.supportsFlow ||
        this.net.flowVersion < 2 && blocks.some(b => b.type === "join" || b.conditionMode === "wait"))) {
      return "Servidor sin soporte para flujos. Reinicia el servidor actualizado antes de iniciar Play."
    }
    if (this.net.supportsRoomDay && this.net.flowVersion < 3 &&
        blocks.some(b => b.type === "condition" || b.type === "wait_signal" || isSignalTrap(b))) {
      return "Reinicia el servidor actualizado para usar las nuevas reglas de escucha."
    }
  }

  resetStage() {
    clearTimeout(this.editTimer)
    this.local?.dispose()
    if(this.state) this.clear()
    this.state=this.plan=this.local=undefined
    this.waiting=false
    this.received=0
  }

  private open() {
    if(this.net.play || this.net.switchingSpace || this.game.playMapPending) return
    if (this.state || this.waiting) return
    const { gameMode, environmentConfig: env, gameConfig } = this.game
    const linked = gameMode === "play" && (!!gameConfig?.environmentCycle?.enabled || !!gameConfig?.sequences?.length || hasRandomAreas(this.game.sceneManager?.scene))
    if (linked && this.flowWarning) { console.warn(this.flowWarning); return }
    if (linked || env?.enableDayNightCycle || env?.isCycleSimulating) {
      if (this.net.supportsRoomDay) {
        this.waiting = this.net.sendDayControl({ type: "dayControl", action: "open", revision: 0, actor:this.actor(), plan: this.buildPlan(linked) })
      } else if (linked) this.control("play", true)
    }
  }

  mapLoaded(replace = false) {
    clearTimeout(this.editTimer)
    this.lastCheckpoint = undefined
    if (this.local) {
      this.clear()
      this.local = this.state = this.plan = undefined
    }
    if (replace && this.net.editorSession && this.net.supportsRoomDay) {
      this.control("edit", false)
      return
    }
    if (this.state && this.plan) this.install()
    else this.open()
  }

  control(action: DayControl["action"], linked: boolean, thread?: number) {
    if (linked && action === "play" && this.flowWarning) {
      this.logic?.configPanel?.render()
      console.warn(this.flowWarning)
      return true
    }
    if(this.net.switchingSpace)return true
    if (!this.net.supportsRoomDay) {
      if (this.waiting) {
        this.requestedPlay = action === "play" ? linked : undefined
        return true
      }
      if (this.state && !this.local) return true // disconnected, retain the last authoritative state
      if (!linked) {
        if (this.local && this.status === "stopped") {
          this.local = this.state = this.plan = undefined
        }
        return false
      }
      if (!this.local) {
        this.localTime = 0
        this.received = 0
        this.local = new RoomDayCycle(message => {
          if (message.type === "daySignal") this.signal(message)
          else this.receive(message)
        }, () => [{ id: "local", position: this.game.character.getPosition(), role: this.game.character.activeRoleId,
          alive: !this.game.character.isDead }], false, {
            grid:()=>this.game.paintSystem?.grid,
            changed:patch=>{ if (patch.marks.length) this.game.paintSystem.refreshMarks() }
          })
      }
    }
    clearTimeout(this.editTimer)
    const resume = this.status === "paused" && this.plan?.linked === linked
    const full = action === "edit" || action === "visual" || action === "play" && !resume
    const command: DayControl = { type: "dayControl", action, revision: this.state?.revision ?? 0, thread,
      actor: action === "play" ? this.actor() : undefined, plan: full ? this.buildPlan(linked, action !== "visual") : undefined }
    if (this.local) this.local.control(structuredClone(command), true, this.localTime)
    else this.net.sendDayControl(command)
    return true
  }

  advanceLocal(dt: number) {
    if (!this.local || this.status !== "playing" || !Number.isFinite(dt) || dt <= 0) return
    this.localTime += dt * 1000
    this.local.tick(this.localTime)
    this.update()
  }

  environmentEdited(keys: string[], editingDay: boolean) {
    if (!this.net.editorSession || this.game._isApplyingRemoteEdit) return
    if (this.net.isConnected) this.game.roomMaps?.environmentEdited(keys)
    if (this.net.switchingSpace || !this.net.supportsRoomDay) return
    if (!editingDay && !keys.some(k => k === "cycleSpeed" || dayVisualKeys.some(key => k === key))) return
    clearTimeout(this.editTimer)
    const action = this.state && (this.game.dayCycle || this.linked) ? "visual" : "edit"
    // A visual-only edit must not resample geometry or resend placement choices.
    const plan = this.buildPlan(this.linked, false)
    this.editTimer = setTimeout(() => {
      this.net.sendDayControl({ type: "dayControl", action, revision: this.state?.revision ?? 0, plan })
    }, 80)
  }

  private receive(state: DayState) {
    if (state.plan?.linked && state.plan.blocks.length && this.net.supportsRoomDay && !this.net.supportsFlow && !state.flow) return
    const prev = this.state
    if (prev && (state.revision < prev.revision ||
      state.revision === prev.revision && state.serverTime < prev.serverTime)) return
    if (!state.plan && (!this.plan || prev?.run !== state.run)) return
    this.waiting = false
    this.received = Math.max(this.received, state.sequence)
    const wasLinked = this.linked
    if (wasLinked && (state.run !== prev?.run || state.status === "stopped")) this.clear()
    this.state = state
    if (state.plan) this.plan = state.plan
    if (state.raceSessions) {
      const sessions = new Map(state.raceSessions)
      const changed: string[] = []
      for (const race of this.plan?.races ?? []) {
        const session = sessions.get(race.id) ?? null
        if (this.raceSessions.get(race.id) !== session) changed.push(race.id)
        this.raceSessions.set(race.id, session)
      }
      if (changed.length || state.raceResume) this.game.checkpointSystem?.installRaces(changed, state.raceResume)
    }
    const previousCamera = prev?.status === "finished" ? null : this.flow?.cameraProfileId
    if (state.flow) this.flow = state.flow
    if (state.patch && this.flow) this.merge(state.patch)
    const activeCamera = state.status === "finished" ? null : this.flow?.cameraProfileId
    if (this.linked && (activeCamera ?? null) !== (previousCamera ?? null))
      this.game.playerConfigManager?.setSequenceCamera?.(activeCamera ?? null)
    if (state.plan || prev?.status !== state.status) this.install()
    else this.update()
  }

  private clear() {
    this.raceSessions.clear()
    this.placements.reset()
    if (this.flow?.cameraProfileId && !this.logic) this.game.playerConfigManager?.setSequenceCamera?.(null)
    this.flow = undefined
    if (this.linked) this.logic?.stopConfig(true)
    if (this.lastCheckpoint && this.game.deathManager) this.game.deathManager.currentCheckpoint = null
    for (const id of this.plan?.once ?? []) {
      const obj = this.objects.get(id)
      if (obj) obj.userData.logicProperties.triggered = false
    }
    this.lastDeath = this.lastCheckpoint = undefined
    for (const {plan} of this.motions) {
      const p = this.objects.get(plan.object)?.userData.logicProperties
      if (p && plan.index === -1) p.active = plan.active
      else if (p?.sequences?.[plan.index]) {
        p.sequences[plan.index].active = plan.active
        delete p.sequences[plan.index].currentState
      }
    }
    this.motions = []
    this.routes.clear()
    this.objects.clear()
    this.inputs.clear()
    this.game.dayCycle = undefined
    this.game.environmentConfig.enableDayNightCycle = this.game.environmentConfig.isCycleSimulating = false
    this.game.hud?.hideTimer()
    if (this.game.sceneManager?.cameraShaders) this.game.sceneManager.cameraShaders.roomTime = undefined
  }

  private install() {
    const plan = this.plan!
    const state = this.state!
    if (plan.cycleEnabled !== false) {
      const env = this.game.environmentConfig
      for (const key of dayVisualKeys) env[key] = plan.visual[key]
      env.cameraLayers = normalizeCameraLayers(plan.visual.cameraLayers)
      env.solarVisualTimeline = normalizeSolarVisualTimeline(env)
      env.dayNightProfiles = plan.profiles
      env.dayNightTimeline = undefined
      env.dayCycleMode = plan.mode
      env.activeTimelineProfileId = state.status === "stopped" ? state.profileId : plan.activeId
      env.timeOfDay = state.hour
      env.cycleSpeed = plan.speed
      env.selectedEnvironmentStateId = undefined
      normalizeDayProfiles(env)
      env.enableDayNightCycle = env.isCycleSimulating = state.status === "playing"
      this.game.dayCycle = state.status === "stopped" ? undefined : new DayCycle(env, plan.startHour, plan.linked, state.seed)
    } else this.game.dayCycle = undefined
    if (!this.game.dayCycle && this.game.sceneManager?.cameraShaders) this.game.sceneManager.cameraShaders.roomTime = undefined
    if (this.linked) {
      this.placements.install(this.game.sceneManager?.scene)
      this.inputs = new Set(plan.inputs)
      this.objects.clear()
      this.routes.clear()
      for (const obj of this.game.sceneManager?.scene?.children ?? []) this.objects.set(obj.userData.uuid, obj)
      this.motions = (plan.motions ?? []).map(m => {
        const clock = new MotionClock(m)
        if (!this.routes.has(m.object)) this.routes.set(m.object, [])
        this.routes.get(m.object)![m.index] = clock
        return clock
      })
      this.restore()
    }
    this.update()
    if (this.linked) this.logic?.configPanel?.updatePlayState(state.status !== "finished", state.status === "paused")
    this.game.updateEnvironmentLighting?.()
    this.game.constructionMenu?.refreshSettings?.()
  }

  savePoint(point: Point) {
    if (!this.linked || this.status !== "playing") return
    this.lastCheckpoint = JSON.stringify(point)
    if (this.local) this.local.savePoint(this.player, point, this.state!.run)
    else this.net.sendMatchPoint(this.state!.run, point)
  }

  private checkpoint(pos: Point | null, silent: boolean) {
    const key = JSON.stringify(pos)
    if (this.lastCheckpoint === key && silent) return
    this.lastCheckpoint = key
    if (!this.game.deathManager) return
    if (!pos) this.game.deathManager.currentCheckpoint = null
    else this.game.deathManager.setCheckpoint(pos, silent, true)
  }

  private merge(patch: NonNullable<DayState["patch"]>) {
    const { routes, heard, trace, picks, ...changes } = patch
    const flow = this.flow!
    if (patch.readings?.length) {
      const latest = new Map(flow.readings)
      for (const [id,value] of patch.readings) latest.set(id,value)
      changes.readings = [...latest]
    }
    if (picks?.length) {
      const latest = new Map(flow.picks)
      for (const [i,k] of picks) latest.set(i,k)
      flow.picks = [...latest]
      this.placements.apply(this.plan?.placements ?? [], picks, this.objects)
    }
    const visits = trace?.length ? [...(flow.trace ?? []), ...trace].slice(-TRACE_LIMIT) : flow.trace
    for (const item of heard ?? []) {
      const row = flow.heard.findIndex(s => s[0] === item[0])
      if (row < 0) flow.heard.push(item)
      else flow.heard[row] = item
      if (this.plan?.once?.includes(item[0])) {
        const p = this.objects.get(item[0])?.userData.logicProperties
        if (p) p.triggered = true
      }
    }
    for (const [i, motion] of routes) {
      if (flow.motions) flow.motions[i] = motion
      this.applyRoute(i, motion)
    }
    this.flow = { ...flow, ...changes, trace: visits }
    if (patch.checkpoints || patch.eliminated) this.restorePlayer(this.flow)
  }

  private applyRoute(i: number, s: MotionClock["state"]) {
    const clock = this.motions[i]
    if (!clock) return
    clock.state = s
    const p = this.objects.get(clock.plan.object)?.userData.logicProperties
    if (!p) return
    if (clock.plan.index < 0) p.active = s.active
    else if (p.sequences?.[clock.plan.index]) p.sequences[clock.plan.index].active = s.active
  }

  private restore() {
    const flow = this.flow
    if (!flow) return
    this.placements.apply(this.plan?.placements ?? [],flow.picks ?? [],this.objects)
    flow.motions?.forEach((s, i) => this.applyRoute(i, s))
    const heard = new Set(flow.heard.map(([id]) => id))
    for (const id of this.plan?.once ?? []) {
      const p = this.objects.get(id)?.userData.logicProperties
      if (p) p.triggered = heard.has(id)
    }
    this.restorePlayer(flow)
  }

  private restorePlayer(flow: FlowView) {
    const cp = flow.checkpoints.find(([id]) => id === this.player)
    if (cp) this.checkpoint(cp[1], true)
    const death = flow.eliminated.find(([id]) => id === this.player)
    if (death && death[1] !== this.lastDeath) {
      this.lastDeath = death[1]
      this.game.deathManager?.handleDeath({ cause: "logic", details: "Trampa lógica" }, Math.max(0, this.state!.totalTime - death[1] + (this.now - this.state!.serverTime)/1000))
    }
  }

  manages(object: string) { return this.routes.has(object) }

  motion(object: string, index: number) {
    const clock = this.routes.get(object)?.[index]
    if (!clock || !clock.state.active && !clock.state.at && !clock.state.offset) return
    return clock.sample(this.elapsed)
  }

  update() {
    const s = this.state
    if (!s || !this.plan) return this.waiting
    if (s.status === "stopped") return true
    const delta = s.status === "playing" ? Math.max(0, this.now - s.serverTime) / 1000 : 0
    this.elapsed = s.totalTime + delta
    if (this.game.dayCycle) {
      const hour = s.hour + delta * cycleRate(this.plan.speed)
      this.game.dayCycle.seek(s.day + Math.floor(hour / 24), hour % 24)
      if (this.game.sceneManager?.cameraShaders) this.game.sceneManager.cameraShaders.roomTime = this.elapsed
    }
    if (this.linked) {
      const lane = this.flow?.threads.find(t => t.index === s.currentIndex)
      const timer = s.timer + (lane?.held === undefined ? delta : 0)
      const logic = this.logic
      if (logic) {
        const starting = !logic.configRuntime.hasStarted
        Object.assign(logic.configRuntime, { hasStarted: true, isPlaying: s.status === "playing",
          isPaused: s.status === "paused", currentIndex: s.currentIndex, timer, totalTime: this.elapsed })
        if (starting) this.game.refreshMotionHud?.()
        logic.configPanel?.highlightBlock(s.currentIndex)
        logic.configPanel?.updateTotalTime(this.elapsed)
      }
      // Viper screens expose one clock. Keep all concurrent clocks on the HUD.
      const clock = this.flow?.threads.find(t => this.plan!.blocks[t.index]?.type === "time_wait")
      if (clock && s.status !== "finished") {
        const left = Math.max(0, this.plan.blocks[clock.index]!.duration! - ((clock.held ?? this.elapsed) - clock.at))
        this.game.motionHud?.onSequenceTimer(left, clock.index)
        worldMotionFeed.onSequenceTimer(left, clock.index)
      }
      this.game.hud?.matchTimers.update(this.plan.blocks, s.status === "finished" ? undefined : this.flow?.threads, this.elapsed)
    }
    return true
  }

  listens(id: string) { return this.linked && this.inputs.has(id) }

  input(id: string) {
    if (id === this.dispatching || !this.listens(id)) return false
    if (this.applyingTrap && id === "player_death") return true
    if (this.status === "playing") {
      if (this.local) this.local.pulse(id, this.player, this.state!.run, this.localTime)
      else this.net.sendMatchPulse(this.state!.run, id)
    }
    return true
  }

  respawn() {
    this.local?.respawn(this.player)
    this.input("player_respawn")
  }

  private signal(event: DaySignal) {
    if (event.run !== this.state?.run || event.sequence <= this.received || this.status === "stopped") return
    this.received = event.sequence
    this.update()
    const { character, deathManager } = this.game
    if (event.action === "kill_player") {
      if (event.targets && !event.targets.includes(this.player)) return
      this.lastDeath = event.elapsed ?? this.elapsed
      this.applyingTrap = true
      try {
        if (character && !character.isDead) deathManager?.handleDeath({ cause: "logic", details: event.signal })
      } finally { this.applyingTrap = false }
    } else if (event.action === "checkpoint" || event.action === "return") {
      const cp = event.points?.find(([id]) => id === this.player)
      if (cp && event.action === "checkpoint") this.checkpoint(cp[1], false)
      if (cp?.[1] && event.action === "return") {
        character?.rigidBody?.setTranslation(cp[1], true)
        character?.rigidBody?.setLinvel({ x: 0, y: 0, z: 0 }, true)
      }
    } else if (!event.action) {
      if (event.raceRole && /^team(Win|All):/.test(event.signal))
        this.game.checkpointSystem?.showTeamResult(event.signal, event.raceRole)
      const previous = this.dispatching
      this.dispatching = event.signal
      try { this.game.emitSignal?.(event.signal) } finally { this.dispatching = previous }
    }
  }
}
