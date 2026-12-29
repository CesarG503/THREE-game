import { advanceRace, createRaceState, triggerRaceNode, type RaceNode, type RaceState } from "./RaceLogic";
import { cameraTimeSequencePhaseAt, normalizeCameraTimeSequence } from "../../../server/shared/cameraTimeSequence";

type Zone = { userData: { mapObjectType?: string; uuid?: unknown; logicProperties?: { race?: Partial<RaceNode> } } };
type GameRuntime = {
	gameMode?: string;
	sceneManager?: { scene: { children: Zone[] } };
	activePlatformMap?: { currentVersion?: { data?: { objects?: Array<{ uuid?: unknown; type?: unknown; logicProperties?: { race?: Partial<RaceNode> } }> } } };
	hud?: {
		updateTimer(time: number, style: "style3", position: "top-center"): void;
		hideTimer(): void;
		hideRaceTimer?(): void;
	};
	observerCamera?: { onRaceEvent(event: ReturnType<typeof triggerRaceNode>): void };
	logicSystem?: { gameConfig?: Record<string, unknown> };
	constructionMenu?: { logicSystem?: { gameConfig?: Record<string, unknown> } };
	playerConfigManager?: { setTimedCameraProfile(id: string | null): void };
	showToast(message: string, type: "info" | "success"): void;
};

function readZone(object: Zone) {
	const { mapObjectType, uuid, logicProperties } = object.userData;
	const race = logicProperties?.race;
	if (mapObjectType !== "interactive_collision" || typeof uuid !== "string" || !uuid.trim()) return;
	if (!race || typeof race.id !== "string" || !race.id.trim()) return;
	const { role, index, countdownSeconds } = race;
	if (role !== "start" && role !== "checkpoint" && role !== "finish") return;
	if (role === "checkpoint" && (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0)) return;
	const countdown = typeof countdownSeconds === "number" && Number.isFinite(countdownSeconds) && countdownSeconds >= 0
		? countdownSeconds : undefined;
	return { raceId: race.id, node: { id: uuid, role, index, countdownSeconds: countdown } satisfies RaceNode };
}

function isAuthorizedZone(game: GameRuntime, object: Zone, raceId: string, node: RaceNode): boolean {
	// In play, the loaded, owner-authorized map snapshot is the source of truth.
	// Editor play-tests can include unsaved local objects and retain that workflow.
	if (game.gameMode !== "play") return true;
	const persisted = game.activePlatformMap?.currentVersion?.data?.objects?.find(entry =>
		entry.uuid === node.id && entry.type === "interactive_collision");
	const race = persisted?.logicProperties?.race;
	return race?.id === raceId && race.role === node.role && race.index === node.index &&
		race.countdownSeconds === node.countdownSeconds;
}

export class RaceRuntime {
	readonly raceStates = new Map<string, RaceState>();
	private timedCameraRaceId: string | null = null;
	private timedCameraProfileId: string | null = null;

	constructor(private readonly game: GameRuntime) {}

	enterZone(object: Zone): void {
		const objects = this.game.sceneManager?.scene.children;
		if (!objects?.includes(object)) return;
		const entry = readZone(object);
		if (!entry) return;

		const { raceId, node } = entry;
		if (!isAuthorizedZone(this.game, object, raceId, node)) return;
		let state = this.raceStates.get(raceId);
		if (node.role === "start" && (!state || state.status === "idle" || state.status === "finished")) {
			const indices = new Set<number>();
			for (const candidate of objects) {
				const checkpoint = readZone(candidate);
				if (checkpoint?.raceId === raceId && checkpoint.node.role === "checkpoint") {
					indices.add(checkpoint.node.index!);
				}
			}
			for (let i = 0; i < indices.size; i++) if (!indices.has(i)) return;
			state = createRaceState(indices.size);
			this.raceStates.set(raceId, state);
		}
		if (!state) return;

		const event = triggerRaceNode(state, node);
		if (event === "ignored") return;
		if (event === "started") {
			this.timedCameraRaceId = raceId;
			this.applyTimedCamera(state);
		} else if (event === "finished" && this.timedCameraRaceId === raceId) {
			this.clearTimedCamera();
		}
		this.game.observerCamera?.onRaceEvent(event);
		if (event === "started") {
			this.game.showToast(state.countdown > 0 ? `Carrera en ${Math.ceil(state.countdown)}…` : "¡Corre!", "info");
		} else if (event === "checkpoint") {
			this.game.showToast(`Checkpoint ${state.nextCheckpoint}/${state.checkpointCount}`, "success");
		} else if (event === "finished") {
			this.hideClock();
			this.game.showToast(`¡Meta! Tiempo: ${state.elapsed.toFixed(2)} s`, "success");
		}
	}

	update(dt: number): void {
		for (const state of this.raceStates.values()) {
			const event = advanceRace(state, dt);
			if (state.status === "countdown") this.game.hud?.updateTimer(state.countdown, "style3", "top-center");
			if (state.status === "running") {
				this.game.hud?.updateTimer(state.elapsed, "style3", "top-center");
				if (this.timedCameraRaceId && this.raceStates.get(this.timedCameraRaceId) === state) this.applyTimedCamera(state);
			}
			if (event === "countdown-ended") this.game.showToast("¡Corre!", "success");
		}
	}

	private applyTimedCamera(state: RaceState): void {
		const gameConfig = this.game.constructionMenu?.logicSystem?.gameConfig ?? this.game.logicSystem?.gameConfig ?? {};
		const sequence = normalizeCameraTimeSequence(gameConfig.cameraTimeSequence, gameConfig.cameraProfiles);
		const phase = cameraTimeSequencePhaseAt(sequence, state.elapsed);
		const profileId = phase?.profileId ?? null;
		if (profileId === this.timedCameraProfileId) return;
		this.timedCameraProfileId = profileId;
		this.game.playerConfigManager?.setTimedCameraProfile(profileId);
	}

	private clearTimedCamera(): void {
		if (this.timedCameraProfileId !== null) this.game.playerConfigManager?.setTimedCameraProfile(null);
		this.timedCameraProfileId = null;
		this.timedCameraRaceId = null;
	}

	private hideClock(): void {
		const hud = this.game.hud;
		if (hud?.hideRaceTimer) hud.hideRaceTimer();
		else hud?.hideTimer();
	}

	reset(): void {
		this.clearTimedCamera();
		if ([...this.raceStates.values()].some(state => state.status === "countdown" || state.status === "running")) {
			this.hideClock();
		}
		this.raceStates.clear();
	}
}
