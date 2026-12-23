import { dayVisualKeys, type DayControl, type DayPlan, type DaySignal, type DayState } from "../../../server/shared/daySync";
import type { Game } from "../Game";
import { normalizeCameraLayers } from "../fx/CameraShaderSettings";
import { DayCycle, cycleRate, normalizeDayProfiles } from "../platform/dayCycle";
import { normalizeSolarVisualTimeline } from "../platform/solarVisualTimeline";
import type { NetworkManager } from "./NetworkManager";

// The only local operation on a room clock is seek. In particular, loading a
// map or joining a running game must never evaluate start or interval signals.
export class RoomDaySync {
  private net: NetworkManager;
  private state?: DayState;
  private plan?: DayPlan;
  private received = 0;
  private waiting = true;
  private requestedPlay?: boolean;
  private editTimer?: ReturnType<typeof setTimeout>;

  constructor(private game: Game) {
    this.net = game.networkManager;
    this.net.onDayWelcome = snapshot => {
      const previous = this.state;
      const requested = this.requestedPlay;
      this.requestedPlay = undefined;
      this.waiting = false;
      this.received = 0;
      this.state = this.plan = undefined;
      if (previous || this.game.dayCycle?.linked && snapshot) this.clear();
      if (snapshot) this.receive(snapshot);
      else {
        if (requested !== undefined) this.control("play", requested);
        else this.open();
      }
    };
    this.net.onDayState = state => this.receive(state);
    this.net.onDaySignal = event => this.signal(event);
    this.net.onDayUnavailable = () => {
      this.waiting = false;
      // A preview requested during the initial handshake may run locally if the server is offline.
      const requested = this.requestedPlay;
      this.requestedPlay = undefined;
      if (requested === true) this.logic?.playConfig();
      if (requested === false) this.game.updateEnvironmentConfig({ enableDayNightCycle: true, isCycleSimulating: true });
    };
  }

  get linked() {
    return this.plan?.linked && this.state?.status !== "stopped";
  }

  private get logic() { return this.game.constructionMenu?.logicSystem; }

  private buildPlan(linked: boolean): DayPlan {
    const config = this.logic?.gameConfig ?? this.game.gameConfig;
    const env = this.game.environmentConfig;
    if (!env.dayNightProfiles?.length) normalizeDayProfiles(env);
    const hour = linked ? config?.environmentCycle?.startHour ?? 0 : env.timeOfDay ?? 12;
    return {
      linked, startHour: ((hour % 24) + 24) % 24, speed: Math.min(1, Math.max(0, env.cycleSpeed ?? 0.05)),
      mode: env.dayCycleMode ?? "single", profiles: env.dayNightProfiles, activeId: env.activeTimelineProfileId,
      visual: Object.fromEntries(dayVisualKeys.map(key => [key, env[key]])),
      blocks: linked ? config?.sequences ?? [] : []
    };
  }

  private open() {
    if (this.state || !this.net.supportsRoomDay) return;
    const { gameMode, environmentConfig: env, gameConfig } = this.game;
    const linked = !!this.game.dayCycle?.linked || (gameMode === "play" && !!gameConfig?.environmentCycle?.enabled);
    if (linked || env?.enableDayNightCycle || env?.isCycleSimulating) {
      this.waiting = this.net.sendDayControl({ type: "dayControl", action: "open", revision: 0, plan: this.buildPlan(linked) });
    }
  }

  mapLoaded(replace = false) {
    clearTimeout(this.editTimer);
    if (replace && this.net.editorSession && this.net.supportsRoomDay) {
      this.control("edit", false);
      return;
    }
    if (this.state && this.plan) this.install();
    else this.open();
  }

  control(action: DayControl["action"], linked: boolean, dir?: number) {
    if (!this.net.supportsRoomDay) {
      if (this.waiting) this.requestedPlay = action === "play" ? linked : undefined;
      return this.waiting || !!this.state;
    }
    clearTimeout(this.editTimer);
    const resume = this.state?.status === "paused" && this.plan?.linked === linked;
    const full = action === "edit" || action === "visual" || action === "play" && !resume;
    this.net.sendDayControl({
      type: "dayControl", action, revision: this.state?.revision ?? 0, dir,
      plan: full ? this.buildPlan(linked) : undefined
    });
    return true;
  }

  environmentEdited(keys: string[], editingDay: boolean) {
    if (!this.net.supportsRoomDay || !this.net.editorSession || this.game._isApplyingRemoteEdit) return;
    if (!editingDay && !keys.some(k => k === "cycleSpeed" || dayVisualKeys.some(key => k === key))) return;
    // Coalesce slider changes. Capture the edit before a pause acknowledgement can restore the older timeline.
    clearTimeout(this.editTimer);
    const action = this.state && this.game.dayCycle ? "visual" : "edit";
    const plan = this.buildPlan(!!this.linked);
    this.editTimer = setTimeout(() => {
      this.net.sendDayControl({ type: "dayControl", action, revision: this.state?.revision ?? 0, plan });
    }, 80);
  }

  private receive(state: DayState) {
    const prev = this.state;
    if (prev && (state.revision < prev.revision ||
      state.revision === prev.revision && state.serverTime < prev.serverTime)) return;
    if (!state.plan && (!this.plan || prev?.run !== state.run)) return;
    this.waiting = false;
    this.received = Math.max(this.received, state.sequence);
    const wasLinked = this.linked;
    this.state = state;
    if (state.plan) this.plan = state.plan;
    if (wasLinked && !this.linked) this.clear();
    if (state.plan || prev?.status !== state.status) this.install();
    else this.update();
  }

  private clear() {
    if (this.game.dayCycle?.linked) this.logic?.stopConfig(true);
    this.game.dayCycle = undefined;
    this.game.environmentConfig.enableDayNightCycle = this.game.environmentConfig.isCycleSimulating = false;
    this.game.hud?.hideTimer();
    if (this.game.sceneManager?.cameraShaders) this.game.sceneManager.cameraShaders.roomTime = undefined;
  }

  private install() {
    const plan = this.plan!;
    const state = this.state!;
    const env = this.game.environmentConfig;
    for (const key of dayVisualKeys) env[key] = plan.visual[key];
    env.cameraLayers = normalizeCameraLayers(plan.visual.cameraLayers);
    env.solarVisualTimeline = normalizeSolarVisualTimeline(env);
    env.dayNightProfiles = plan.profiles;
    env.dayNightTimeline = undefined;
    env.dayCycleMode = plan.mode;
    env.activeTimelineProfileId = state.status === "stopped" ? state.profileId : plan.activeId;
    env.timeOfDay = state.hour;
    env.cycleSpeed = plan.speed;
    env.selectedEnvironmentStateId = undefined;
    normalizeDayProfiles(env);
    env.enableDayNightCycle = env.isCycleSimulating = state.status === "playing";
    this.game.dayCycle = state.status === "stopped" ? undefined : new DayCycle(env, plan.startHour, plan.linked, state.seed);
    if (!this.game.dayCycle && this.game.sceneManager?.cameraShaders) this.game.sceneManager.cameraShaders.roomTime = undefined;
    this.update();
    if (this.linked) this.logic?.configPanel?.updatePlayState(true, state.status === "paused");
    this.game.updateEnvironmentLighting?.();
    this.game.constructionMenu?.refreshSettings?.();
  }

  update() {
    const s = this.state;
    if (!s || !this.plan) return this.waiting;
    if (s.status === "stopped" || !this.game.dayCycle) return true;
    const delta = s.status === "playing" ? Math.max(0, this.net.serverNow() - s.serverTime) / 1000 : 0;
    const hour = s.hour + delta * cycleRate(this.plan.speed);
    this.game.dayCycle.seek(s.day + Math.floor(hour / 24), hour % 24);
    const elapsed = s.totalTime + delta;
    if (this.game.sceneManager?.cameraShaders) this.game.sceneManager.cameraShaders.roomTime = elapsed;
    if (this.linked) {
      const timer = s.timer + delta;
      const logic = this.logic;
      if (logic) {
        const runtime = logic.configRuntime;
        runtime.hasStarted = true;
        runtime.isPlaying = s.status === "playing";
        runtime.isPaused = s.status === "paused";
        runtime.currentIndex = s.currentIndex;
        runtime.timer = timer;
        runtime.totalTime = elapsed;
        logic.configPanel?.highlightBlock(s.currentIndex);
        logic.configPanel?.updateTotalTime(elapsed);
      }
      const block = this.plan.blocks[s.currentIndex];
      if (block?.type === "time_wait" && block.showTimer) {
        this.game.hud?.updateTimer(Math.max(0, block.duration - timer), block.timerStyle, block.timerPosition);
      } else this.game.hud?.hideTimer();
    }
    return true;
  }

  private signal(event: DaySignal) {
    if (event.run !== this.state?.run || event.sequence <= this.received || this.state.status === "stopped") return;
    this.received = event.sequence;
    this.update();
    const { character, deathManager } = this.game;
    if (event.action === "kill_player") {
      if (character && !character.isDead) deathManager?.handleDeath({ cause: "logic", details: event.signal });
    } else if (event.action === "checkpoint") {
      if (character) deathManager?.setCheckpoint(character.getPosition());
    } else if (event.action === "end_game") {
      alert("¡Fin de la Partida!");
    } else {
      this.game.emitSignal?.(event.signal);
    }
  }
}
