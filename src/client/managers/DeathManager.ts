import { equipInitialInventory } from "../items/InitialInventory"
import * as THREE from "three";
import { DeathScreen } from "../ui/DeathScreen";
import {
	type DeathContext,
	type DeathState,
	type ExperienceModeProfile,
	type ExperienceModesData,
	type DeathActionButtonType,
	createDefaultExperienceModes,
	normalizeExperienceModesConfig,
} from "../types/experienceMode.types";
import type { PlayerKilledEvent } from "../network/deathEventSchema";
import { sanitizeText } from "../utils/sanitize";
import type { DeathWorldConfig } from "../types/deathExperience.types";
import { deathLandscapeUrl } from "../types/deathLandscapes";
import { experienceNeedsPlayer, type DeathPlayerEvent } from "./death/DeathExperiencePlayer";
import type { GameDeathExperienceHandle } from "./death/GameDeathExperience";

/** How long the death screen waits for the server's verified kill data before showing anyway. */
export const VERIFIED_KILL_WAIT_MS = 350;

/** Fields that may only come from a server-verified playerKilled event. */
const VERIFIED_ONLY_FIELDS: Array<keyof DeathContext> = [
	"killerName", "killerWeapon", "killerId", "killerClan", "weaponId", "assistIds", "assistNames", "isHeadshot", "distance", "damageTaken", "verified",
];

export class DeathManager {
	public game: any;
	public deathScreen: DeathScreen;
	public isProcessingDeath = false;
	public currentCheckpoint: THREE.Vector3 | null = null;
	public remainingLives: number | null = null;
	public isSpectator = false;
	public spectatorTargetId: string | null = null;
	public currentSpectatorPerspective: "first_person" | "third_person" = "third_person";
	private lifeSpent = false;
	private previousCameraMode: any = null;
	private previousIsFirstPerson: boolean | null = null;
	private previousCameraControllerSmoothing: number | null = null;
	private spectatorHud: HTMLElement | null = null;
	private spectatorMode: ExperienceModeProfile | null = null;
	private spectatorKeyHandler = (event: KeyboardEvent) => {
		if (!this.isSpectator || event.repeat) return;
		const targetEl = event.target as HTMLElement | null;
		if (targetEl && (targetEl instanceof HTMLInputElement || targetEl instanceof HTMLTextAreaElement || (targetEl as any).isContentEditable)) return;

		const mode = this.spectatorMode || this.getBaseActiveMode();
		const spectator = mode.spectator || {};
		if (spectator.allowFollow !== false) {
			const peers = this.getAvailableSpectatorPeers(mode);
			if (peers.length > 1) {
				if (event.key === "ArrowRight" || event.key.toLowerCase() === "e") {
					event.preventDefault();
					this.cycleSpectatorTarget(1);
				} else if (event.key === "ArrowLeft" || event.key.toLowerCase() === "q") {
					event.preventDefault();
					this.cycleSpectatorTarget(-1);
				}
			}
		}
		if (spectator.perspective === "switchable") {
			if (event.key.toLowerCase() === "v") {
				event.preventDefault();
				event.stopPropagation();
				this.toggleSpectatorPerspective();
			}
		}
	};

	private respawnTimer: number | null = null;
	private respawnAvailableAt = 0;
	private lastDeathState: DeathState | null = null;
	private pendingDeathPresentation: { state: DeathState; timer: number | null } | null = null;
	/** Local simulation speed while a death experience runs (read by GameLoop). Never slows network interpolation. */
	public worldTimeScale = 1;
	private deathExperience: GameDeathExperienceHandle | null = null;
	/** Bumped on every start/stop so a late dynamic import never starts a stale experience. */
	private deathExperienceToken = 0;
	private deathScenario: Record<string, unknown> | null = null;
	/** Demo shooter shown by the editor preview (a stand-in figure; the real game uses the remote player). */
	private previewKiller: { object: THREE.Object3D; position: THREE.Vector3; ready: boolean } | null = null;
	private respawnReadyTimer: number | null = null;

	constructor(game: any) {
		this.game = game;
		this.deathScreen = new DeathScreen((action) => this.handleDeathAction(action), game?.sceneManager);
		// Decode the mode's death landscapes ahead of time so the sky swap never stalls the moment of death.
		if (typeof window !== "undefined" && game?.sceneManager?.preloadSkybox) {
			this.landscapeTimer = window.setInterval(() => this.preloadDeathLandscapes(), 5000);
		}
	}

	private landscapeTimer: number | null = null;

	private preloadDeathLandscapes() {
		let experience;
		try {
			experience = this.getActiveMode()?.deathScreen?.experience;
		} catch {
			return;
		}
		if (!experience) return;
		for (const world of [experience.world, ...(experience.phases ?? []).map((p) => p.world)]) {
			const url = deathLandscapeUrl(world?.sky);
			if (url) this.game.sceneManager.preloadSkybox(url);
		}
	}

	/**
	 * Returns the base/root active experience mode of the match or experience.
	 */
	public getBaseActiveMode(): ExperienceModeProfile {
		const editorConfig = this.game?.constructionMenu?.logicSystem?.gameConfig;
		const rootConfig = this.game?.gameConfig;
		const gameConfig = (editorConfig?.experienceModes?.length || editorConfig?.activeExperienceModeId)
			? editorConfig
			: (rootConfig?.experienceModes?.length || rootConfig?.activeExperienceModeId)
				? rootConfig
				: (rootConfig || editorConfig);
		const modesData: ExperienceModesData = normalizeExperienceModesConfig(gameConfig);
		return modesData.modes.find((m) => m.id === modesData.activeModeId) || modesData.modes[0];
	}

	/**
	 * Retrieves the active experience mode from gameConfig with backwards-compatible defaults.
	 * If a roleId has an assigned death mode, that mode is returned; otherwise the base active mode.
	 */
	public getActiveMode(roleId?: string): ExperienceModeProfile {
		const editorConfig = this.game?.constructionMenu?.logicSystem?.gameConfig;
		const rootConfig = this.game?.gameConfig;
		const gameConfig = (editorConfig?.experienceModes?.length || editorConfig?.activeExperienceModeId)
			? editorConfig
			: (rootConfig?.experienceModes?.length || rootConfig?.activeExperienceModeId)
				? rootConfig
				: (rootConfig || editorConfig);
		const modesData: ExperienceModesData = normalizeExperienceModesConfig(gameConfig);

		const baseActiveMode = modesData.modes.find((m) => m.id === modesData.activeModeId) || modesData.modes[0];
		const effectiveRoleId = roleId !== undefined
			? roleId
			: (this.game?.character?.activeRoleId || this.game?.playerConfigManager?.currentProfileId || this.game?.playerConfigManager?.assignments?.defaultProfileId);
		const roleModeId = effectiveRoleId ? baseActiveMode.roleModeAssignments?.[effectiveRoleId] : null;
		return (roleModeId && modesData.modes.find((m) => m.id === roleModeId)) || baseActiveMode;
	}

	/**
	 * Centralized entry point for all player death routes.
	 * Returns true if death was handled, false if prevented or ignored.
	 */
	public handleDeath(context: DeathContext, missedSeconds?: number): boolean {
		const character = this.game?.character;
		if (!character) return false;

		// Guard: Prevent double-death processing
		if (this.isProcessingDeath || character.isDead) {
			return false;
		}

		const mode = this.getActiveMode();

		// Check if cause is enabled in the active experience mode
		if (context.cause === "damage") {
			if (character.isRespawnProtectionActive?.() && character.getRespawnProtectionType?.() === "invulnerability") {
				return false;
			}
			if (!mode.enabledCauses.damage) {
				return false;
			}
		}

		if (context.cause === "fall") {
			// Environment config also governs fall death enablement
			if (this.game.environmentConfig && this.game.environmentConfig.fallDeath === false) {
				return false;
			}
			if (!mode.enabledCauses.fall) {
				return false;
			}
		}

		if (context.cause === "logic" && !mode.enabledCauses.logic) {
			return false;
		}

		// Killer data must never come from local callers: strip it, then fill it only from the server event.
		const projectileId = typeof context.projectileId === "string" ? context.projectileId : null;
		context = { ...context };
		delete context.projectileId;
		for (const field of VERIFIED_ONLY_FIELDS) delete (context as any)[field];

		this.isProcessingDeath = true;
		character.endRespawnProtection?.();
		character.isDead = true;
		character.currentHealth = 0;
		// Death owns the body: drop any emote at once and close the emote wheel.
		character.polygonModelSkin?.emotePlayer?.cancel?.();
		if (this.game.emoteWheel?.isOpen) this.game.emoteWheel.close();
		character.emit("healthChanged", { current: 0, max: character.maxHealth });

		this.game.checkpointSystem?.recovery?.onDeath?.();
		// Dismount vehicle if mounted
		if (this.game.vehicleSystem && this.game.vehicleSystem.mounted) {
			this.game.vehicleSystem.dismount(true);
		}

		// Body parts explosion: mode explicit override (true/false) takes precedence over player profile
		let shouldExplode: boolean;
		if (typeof mode.explodeOnDeath === "boolean") {
			shouldExplode = mode.explodeOnDeath;
		} else {
			shouldExplode = Boolean(character.explodeOnDeath);
		}

		if (shouldExplode && missedSeconds === undefined) {
			const duration = character.bodyPartsDuration !== undefined ? character.bodyPartsDuration : 5;
			if (character.currentType === "skin" && character.polygonModelSkin) {
				character.polygonModelSkin.explodeBodyParts(duration);
			}
		}

		// Calculate remaining lives: mode override or inherit from player profile/character
		if (this.remainingLives === null || this.remainingLives === undefined) {
			if (typeof mode.respawns === "number" && !isNaN(mode.respawns)) {
				this.remainingLives = mode.respawns;
			} else if (character.respawns !== undefined && character.respawns !== null) {
				this.remainingLives = character.respawns;
			} else {
				this.remainingLives = -1;
			}
		}

		this.lifeSpent = false;
		let willRespawn = true;
		if (mode.respawnPolicy === "none" || mode.respawnPolicy === "spectator") {
			willRespawn = false;
		} else if (this.remainingLives === 0) {
			willRespawn = false;
		} else if (this.remainingLives > 0) {
			this.remainingLives--;
			this.lifeSpent = true;
		}

		// Emit events to game and logic systems
		if (missedSeconds === undefined) character.emit("died", {
			cause: context.cause,
			remainingLives: this.remainingLives,
			willRespawn,
			context,
		});

		if (missedSeconds === undefined) this.emitLogicSignal("player_death");
		this.game?.observerCamera?.onRaceEvent?.("death");

		this.clearTimer();

		const delay = Math.max(0, ((typeof mode.respawnDelay === "number" && !isNaN(mode.respawnDelay))
			? Math.max(0, mode.respawnDelay)
			: (typeof character.respawnDelay === "number" && !isNaN(character.respawnDelay))
				? Math.max(0, character.respawnDelay)
				: 2.0) - (missedSeconds ?? 0));

		const behavior = mode.respawnDelayBehavior || "auto";
		const allowSkip = mode.allowSkipRespawnDelay === true;
		this.respawnAvailableAt = (willRespawn && delay > 0) ? Date.now() + delay * 1000 : 0;

		const deathState: DeathState = {
			cause: context.cause,
			willRespawn,
			respawnDelay: delay,
			respawnDelayBehavior: behavior,
			allowSkipRespawnDelay: allowSkip,
			remainingRespawns: this.remainingLives,
			activeMode: mode,
			context,
		};
		this.lastDeathState = deathState;
		if (missedSeconds !== undefined) {
			// Restore the remaining respawn policy without a second explosion, death signal or kill report.
			if (willRespawn && behavior === "auto" && delay === 0) this.executeRespawn({ fromTimer: true });
			else this.presentDeath(deathState);
			return true;
		}
		this.startDeathExperience(deathState);

		// Online: report the death; the server answers with verified killer data. Wait briefly for it.
		const echo = this.game.blade?.vortex?.echo?.onDeath(delay, mode.deathScreen?.experience);
		const reported = this.game?.networkManager?.sendPlayerDied?.(context.cause, projectileId, echo) === true;
		if (reported && VERIFIED_KILL_WAIT_MS > 0) {
			this.cancelPendingPresentation();
			this.pendingDeathPresentation = {
				state: deathState,
				timer: setTimeout(() => this.presentDeath(deathState), VERIFIED_KILL_WAIT_MS) as any,
			};
		} else {
			this.presentDeath(deathState);
		}

		return true;
	}

	/**
	 * Applies a server-verified kill event. For the local victim it fills the pending death screen
	 * with killer data resolved locally from ids (names come from the peer list, never the event).
	 */
	public handleVerifiedKill(event: PlayerKilledEvent) {
		const localId = this.game?.networkManager?.playerId;
		if (!localId || event.victimId !== localId) return;
		const pending = this.pendingDeathPresentation;
		const state = pending?.state || this.lastDeathState;
		if (!state) return;

		const context: DeathContext = { ...(state.context || { cause: state.cause }) };
		const nameOf = (id: string) => {
			const peer = this.game?.networkManager?.remotePlayers?.get(id);
			return sanitizeText(peer?.playerName, 24, id.slice(-4));
		};
		if (event.killerId) {
			context.killerId = event.killerId;
			context.killerName = nameOf(event.killerId);
			if (event.weaponLabel || event.weaponId) context.killerWeapon = sanitizeText(event.weaponLabel || event.weaponId, 32);
			if (event.weaponId) context.weaponId = event.weaponId;
			context.isHeadshot = event.headshot;
			if (event.distance !== null) context.distance = event.distance;
		}
		if (event.assistIds.length) {
			context.assistIds = [...event.assistIds];
			context.assistNames = event.assistIds.map(nameOf);
		}
		if (event.damageTaken > 0) context.damageTaken = event.damageTaken;
		context.verified = true;
		state.context = context;
		if (this.deathScenario) {
			if (context.killerName) this.deathScenario.killerName = context.killerName;
			if (context.killerWeapon) this.deathScenario.weaponName = context.killerWeapon;
			if (typeof context.distance === "number") this.deathScenario.distanceMeters = Math.round(context.distance * 10) / 10;
		}
		this.notifyDeathExperience({ kind: "data", field: "verified_kill" });

		if (pending) this.presentDeath(state);
	}

	private cancelPendingPresentation() {
		if (this.pendingDeathPresentation?.timer) clearTimeout(this.pendingDeathPresentation.timer);
		this.pendingDeathPresentation = null;
	}

	/** Shows the death screen and schedules the respawn for a computed death state. */
	private presentDeath(deathState: DeathState) {
		this.cancelPendingPresentation();
		if (this.lastDeathState !== deathState) return; // superseded (respawned meanwhile)
		// The role animation runs normally. Echo owns the return instead of the
		// death menu, checkpoint timer or spectator transition.
		if (this.game.blade?.vortex?.echo?.returning) return;
		const mode = deathState.activeMode;
		const willRespawn = deathState.willRespawn;
		const delay = deathState.respawnDelay;
		const behavior = deathState.respawnDelayBehavior || "auto";
		// Count the mandatory wait from when the player actually sees the screen.
		this.respawnAvailableAt = (willRespawn && delay > 0) ? Date.now() + delay * 1000 : 0;

		// Show custom death screen
		// A previous gameplay click can leave Pointer Lock active on a later death.
		// Release it before the visible respawn and exit actions receive pointer input.
		this.game?.cameraController?.unlock?.();
		this.deathScreen.show(deathState);
		this.clearRespawnReadyTimer();
		if (willRespawn) {
			this.respawnReadyTimer = setTimeout(() => {
				this.respawnReadyTimer = null;
				this.notifyDeathExperience({ kind: "data", field: "respawn_ready" });
			}, Math.max(0, delay) * 1000) as any;
		}

		// Schedule respawn if applicable
		if (willRespawn) {
			if (delay > 0) {
				if (behavior === "auto") {
					this.respawnTimer = setTimeout(() => {
						this.deathScreen.requestAutoRespawn();
					}, delay * 1000) as any;
				}
				// If behavior === "button", button enables when countdown reaches zero without auto-respawn
			} else {
				// Immediate respawn (no delay): execute immediately if auto
				if (behavior === "auto") {
					this.deathScreen.requestAutoRespawn();
				}
			}
		} else if (!willRespawn && mode.respawnPolicy === "spectator") {
			// Auto transition to spectator after short moment if desired
			this.enterSpectator();
		}
	}

	/** Sends a signal to the map logic once (game.emitSignal already forwards to the logic system). */
	private emitLogicSignal(signal: string) {
		if (typeof this.game?.emitSignal === "function") {
			this.game.emitSignal(signal);
		} else if (this.game?.constructionMenu?.logicSystem?.emitSignal) {
			this.game.constructionMenu.logicSystem.emitSignal(signal);
		}
	}

	/**
	 * Returns true if the player is allowed to respawn right now, based on mode settings and countdown.
	 */
	public canRespawnNow(): boolean {
		if (this.game.blade?.vortex?.echo?.returning) return false;
		const mode = this.getActiveMode();
		if (mode.respawnPolicy === "none" || mode.respawnPolicy === "spectator") {
			return false;
		}
		if (this.lastDeathState && !this.lastDeathState.willRespawn) {
			return false;
		}
		if (mode.allowSkipRespawnDelay === true) return true;
		if (this.respawnAvailableAt <= 0) return true;
		return Date.now() >= this.respawnAvailableAt;
	}

	/**
	 * Handles actions triggered by the death screen buttons.
	 */
	public handleDeathAction(action: DeathActionButtonType) {
		this.notifyDeathExperience({ kind: "input", action });
		switch (action) {
			case "respawn":
				if (!this.canRespawnNow()) {
					console.warn("[DeathManager] Reaparición bloqueada: espera obligatoria activa.");
					return;
				}
				this.executeRespawn();
				break;
			case "spectate":
				this.clearTimer();
				this.enterSpectator();
				this.deathScreen.hide();
				break;
			case "restart":
				this.clearTimer();
				const mode = this.getActiveMode();
				this.remainingLives = mode.respawns;
				this.executeRespawn({ forceStart: true });
				break;
			case "spectate_killer": {
				this.clearTimer();
				const killerId = this.lastDeathState?.context?.verified ? this.lastDeathState.context.killerId : undefined;
				this.enterSpectator();
				if (killerId && this.isSpectator && this.getAvailableSpectatorPeers(this.spectatorMode || this.getActiveMode()).some((p: any) => p.playerId === killerId)) {
					this.spectatorTargetId = killerId;
				}
				this.deathScreen.hide();
				break;
			}
			case "switch_loadout":
			case "report":
				// The map's logic decides what these do; the death screen stays open.
				this.emitLogicSignal(action === "switch_loadout" ? "death_switch_loadout" : "death_report");
				break;
			case "lobby":
				this.clearTimer();
				this.deathScreen.hide();
				if (this.game.router) {
					this.game.router.navigate("/");
				} else {
					window.location.reload();
				}
				break;
		}
	}

	/** Keep the role animation until the shared scene takes over. */
	public holdForEcho(transition = false) {
		if (!this.isProcessingDeath) return;
		this.clearTimer();
		this.cancelPendingPresentation();
		if (transition) this.stopDeathExperience();
		this.deathScreen.hide();
	}

	public cancelEcho() {
		if (this.lastDeathState && this.isProcessingDeath) this.presentDeath(this.lastDeathState);
	}

	/** Respawn from a checkpoint, a new round or the confirmed clock exit. */
	public executeRespawn(options?: { forceStart?: boolean; force?: boolean; fromTimer?: boolean; echo?: THREE.Vector3 }) {
		if (!options?.echo && this.game.blade?.vortex?.echo?.returning) return;
		if (!options?.forceStart && !options?.force && !options?.fromTimer && !this.canRespawnNow()) {
			return;
		}
		const mode = this.getActiveMode();
		if (!options?.forceStart && !options?.force && (mode.respawnPolicy === "none" || mode.respawnPolicy === "spectator")) {
			return;
		}
		if (!options?.forceStart && !options?.force && this.lastDeathState && !this.lastDeathState.willRespawn) {
			return;
		}
		this.clearTimer();
		this.cancelPendingPresentation();
		this.stopDeathExperience();
		this.lastDeathState = null;
		const character = this.game?.character;
		if (!character) return;
		if (!options?.echo) this.game?.networkManager?.sendPlayerRespawn?.();
		this.game?.roomDay?.respawn?.();

		const race = this.game.checkpointSystem?.recovery?.takeRespawn?.(!!options?.forceStart || !!options?.echo);
		let targetPos: THREE.Vector3;
		if (options?.echo) {
			targetPos = options.echo;
		} else if (race) {
			targetPos = race.position;
		} else if (options?.forceStart || mode.respawnPolicy === "start") {
			targetPos = character.startPosition.clone();
		} else if (mode.respawnPolicy === "checkpoint") {
			targetPos = (this.currentCheckpoint || character.startPosition).clone();
		} else {
			targetPos = character.startPosition.clone();
		}

		// Respawn character at determined coordinates
		let respawned = false;
		if (typeof character.respawnAt === "function") {
			respawned = Boolean(character.rigidBody);
			character.respawnAt(targetPos);
		} else {
			character.isDead = false;
			character.currentHealth = character.maxHealth;
			character.emit("healthChanged", { current: character.currentHealth, max: character.maxHealth });
			character.emit("jumpChanged", { current: character.maxMultiJumps, max: character.maxMultiJumps });

			if (character.rigidBody) {
				character.rigidBody.setTranslation({ x: targetPos.x, y: targetPos.y, z: targetPos.z }, true);
				character.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
			}
			respawned = true;
		}
		if (respawned && options?.echo) {
			if (this.lifeSpent && this.remainingLives !== null) this.remainingLives++;
			this.lifeSpent = false;
			character.verticalVelocity = 0;
			character.momentum?.set(0,0,0);
		} else if (respawned && race) race.finish();
		else if (respawned && (options?.forceStart || mode.respawnPolicy !== "checkpoint" || !this.currentCheckpoint)) {
			this.game.playSession?.respawnVehicle?.();
		}
		if (respawned && !options?.echo) equipInitialInventory(this.game, true);
		if (respawned) character.startRespawnProtection?.(mode.respawnProtection);
		if (respawned) this.game?.observerCamera?.onRaceEvent?.("spawn");

		this.cleanupSpectator();
		this.isProcessingDeath = false;
		this.deathScreen.hide();
	}

	/**
	 * Enters spectator mode.
	 */
	public enterSpectator() {
		const character = this.game?.character;
		if (!character) return;
		const mode = this.spectatorMode || this.getBaseActiveMode();
		const spectator = mode.spectator || {};
		if (spectator.enabled === false) return;
		this.stopDeathExperience();
		this.isSpectator = true;
		this.spectatorMode = mode;
		if (typeof document !== "undefined" && typeof CustomEvent !== "undefined") document.dispatchEvent(new CustomEvent("gameSpectatorChanged", { detail: { isSpectator: true } }));

		// Hide local active models
		if (character.glbModel) character.glbModel.setVisible(false);
		if (character.polygonModel) character.polygonModel.setVisible(false);
		if (character.polygonModelSkin) character.polygonModelSkin.setVisible(false);

		// Initialize perspective from mode setting
		const configuredPerspective = spectator.perspective || "third_person";
		if (configuredPerspective === "first_person") {
			this.currentSpectatorPerspective = "first_person";
		} else {
			this.currentSpectatorPerspective = "third_person";
		}

		if (this.game.cameraController) {
			this.previousCameraMode = this.game.cameraController.mode;
			this.previousIsFirstPerson = this.game.cameraController.isFirstPerson;
			this.previousCameraControllerSmoothing = this.game.cameraController.smoothing;
			if (spectator.allowFollow === false) {
				this.game.cameraController.setCameraMode("free-fly", false);
				this.game.cameraController.freeFlyPosition.copy(character.getPosition());
			} else {
				this.applySpectatorPerspective();
			}
			this.game.cameraController.canRotate = true;
		}

		this.spectatorTargetId = null;
		this.ensureSpectatorHud();
		if (typeof window !== "undefined") {
			window.removeEventListener("keydown", this.spectatorKeyHandler);
			window.addEventListener("keydown", this.spectatorKeyHandler);
		}
		this.cycleSpectatorTarget(1);
		this.deathScreen.animationService.animateSpectatorSwitch(
			this.game?.cameraController,
			this.spectatorHud,
			spectator.transition,
			mode.deathScreen?.accessibility?.reduceMotion
		);
	}

	/**
	 * Toggles between first-person and third-person spectator if the active mode allows it.
	 */
	public toggleSpectatorPerspective() {
		const mode = this.spectatorMode || this.getBaseActiveMode();
		if (mode.spectator?.perspective !== "switchable") return;
		this.currentSpectatorPerspective = this.currentSpectatorPerspective === "first_person" ? "third_person" : "first_person";
		this.applySpectatorPerspective();
		this.updateSpectatorHud();
		this.deathScreen.animationService.animateSpectatorSwitch(
			this.game?.cameraController,
			this.spectatorHud,
			mode.spectator?.transition,
			mode.deathScreen?.accessibility?.reduceMotion
		);
	}

	/**
	 * Applies the spectator camera mode to CameraController without altering standard gameplay preferences.
	 */
	public applySpectatorPerspective() {
		if (!this.game?.cameraController) return;
		const mode = this.spectatorMode || this.getBaseActiveMode();
		if (mode.spectator?.allowFollow === false) return;

		if (this.currentSpectatorPerspective === "first_person") {
			this.game.cameraController.setCameraMode("first-person", false);
		} else {
			this.game.cameraController.setCameraMode("third-person-collision", false);
		}
	}

	/**
	 * Returns the list of currently alive and role-permitted peer players that can be observed.
	 */
	public getAvailableSpectatorPeers(mode?: ExperienceModeProfile): any[] {
		const activeMode = mode || this.spectatorMode || this.getBaseActiveMode();
		if (activeMode.spectator?.allowFollow === false) return [];
		const allowedRoles = activeMode.spectator?.allowedRoleIds || [];
		const peers: any[] = [];
		this.game?.networkManager?.remotePlayers?.forEach((player: any) => {
			const roleId = player.state?.roleId || player.roleId;
			if (allowedRoles.length > 0 && (!roleId || !allowedRoles.includes(roleId))) return;
			// Life state comes from the server when connected; client-reported flags are only an offline fallback.
			const nm = this.game?.networkManager;
			const dead = nm?.isConnected && typeof nm.isPlayerDead === "function"
				? nm.isPlayerDead(player.playerId)
				: (player.state?.isDead || player.isDead);
			if (dead) return;
			peers.push(player);
		});
		return peers;
	}

	public getSpectatorTarget(): any | null {
		if (!this.isSpectator || !this.game?.networkManager?.remotePlayers) return null;
		const mode = this.spectatorMode || this.getBaseActiveMode();
		if (mode.spectator?.allowFollow === false) return null;

		const peers = this.getAvailableSpectatorPeers(mode);
		if (!peers.length) {
			if (this.spectatorTargetId !== null) {
				this.spectatorTargetId = null;
				this.updateSpectatorHud();
			}
			return null;
		}

		let target = this.spectatorTargetId ? this.game.networkManager.remotePlayers.get(this.spectatorTargetId) : null;
		const isPeerValid = (p: any) => p && peers.some((validPeer) => validPeer.playerId === p.playerId);

		if (!isPeerValid(target)) {
			this.cycleSpectatorTarget(1);
			target = this.spectatorTargetId ? this.game.networkManager.remotePlayers.get(this.spectatorTargetId) : null;
			if (!isPeerValid(target)) {
				this.spectatorTargetId = null;
				this.updateSpectatorHud();
				return null;
			}
		}

		return target || null;
	}

	public cycleSpectatorTarget(direction = 1) {
		const mode = this.spectatorMode || this.getBaseActiveMode();
		if (mode.spectator?.allowFollow === false) {
			this.spectatorTargetId = null;
			this.updateSpectatorHud();
			return;
		}

		const peers = this.getAvailableSpectatorPeers(mode);

		if (!peers.length) {
			this.spectatorTargetId = null;
			this.updateSpectatorHud();
			return;
		}

		let index = peers.findIndex((player) => player.playerId === this.spectatorTargetId);
		if (index === -1) {
			index = direction >= 0 ? 0 : peers.length - 1;
		} else {
			index = (index + direction + peers.length) % peers.length;
		}
		this.spectatorTargetId = peers[index].playerId;
		this.updateSpectatorHud();
		this.deathScreen.animationService.animateSpectatorSwitch(
			this.game?.cameraController,
			this.spectatorHud,
			mode.spectator?.transition,
			mode.deathScreen?.accessibility?.reduceMotion
		);
	}

	public getSpectatorQuality(): "full" | "balanced" | "low" {
		return this.spectatorMode?.spectator?.quality || "balanced";
	}

	private ensureSpectatorHud() {
		if (typeof document === "undefined" || this.spectatorHud) return;
		const hud = document.createElement("div");
		hud.style.cssText = "position:fixed;left:50%;bottom:max(16px, env(safe-area-inset-bottom));transform:translateX(-50%);z-index:10001;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;max-width:calc(100vw - 24px);box-sizing:border-box;padding:10px 14px;border:1px solid rgba(255,255,255,.14);border-radius:10px;background:rgba(8,12,20,.9);color:#fff;font:600 13px/1.35 system-ui;pointer-events:auto;text-align:center;backdrop-filter:blur(8px);";
		hud.setAttribute("aria-live", "polite");
		hud.setAttribute("aria-label", "Controles del modo observador");
		document.body.appendChild(hud);
		this.spectatorHud = hud;
		this.updateSpectatorHud();
	}

	private updateSpectatorHud() {
		if (!this.spectatorHud) return;
		const mode = this.spectatorMode || this.getBaseActiveMode();
		const spectator = mode.spectator || {};
		const hud = this.spectatorHud;

		if (typeof document === "undefined") {
			if (spectator.allowFollow === false) {
				hud.textContent = "Modo observador (Cámara libre) · WASD / Espacio para desplazarse";
				return;
			}
			const peers = this.getAvailableSpectatorPeers(mode);
			const target = this.spectatorTargetId ? this.game?.networkManager?.remotePlayers?.get(this.spectatorTargetId) : null;
			if (!target || peers.length === 0) {
				hud.textContent = "Modo observador · No hay jugadores disponibles para observar";
				return;
			}
			const perspectiveLabel = this.currentSpectatorPerspective === "first_person" ? "1ª persona" : "3ª persona";
			const cyclePrompt = peers.length > 1 ? " · Q/E o ←/→ para cambiar objetivo" : "";
			const switchPrompt = spectator.perspective === "switchable" ? " · V: Cambiar vista" : "";
			hud.textContent = `Observando a ${target.playerName || "Jugador"} (${perspectiveLabel})${cyclePrompt}${switchPrompt}`;
			return;
		}

		if (typeof (hud as any).replaceChildren === "function") {
			(hud as any).replaceChildren();
		} else {
			hud.innerHTML = "";
		}
		const message = document.createElement("span");
		message.style.cssText = "min-width:0;overflow-wrap:anywhere;";

		if (spectator.allowFollow === false) {
			message.textContent = "Modo observador (Cámara libre) · WASD / Espacio para desplazarse";
			hud.appendChild(message);
			return;
		}

		const peers = this.getAvailableSpectatorPeers(mode);
		const target = this.spectatorTargetId ? this.game?.networkManager?.remotePlayers?.get(this.spectatorTargetId) : null;
		if (!target || peers.length === 0) {
			message.textContent = "Modo observador · No hay jugadores disponibles para observar";
			hud.appendChild(message);
			return;
		}

		const perspectiveLabel = this.currentSpectatorPerspective === "first_person" ? "1ª persona" : "3ª persona";
		const cyclePrompt = peers.length > 1 ? " · Q/E o ←/→ para cambiar objetivo" : "";
		message.textContent = `Observando a ${target.playerName || "Jugador"} (${perspectiveLabel})${cyclePrompt}`;
		hud.appendChild(message);

		if (peers.length > 1) {
			for (const direction of [-1, 1]) {
				const button = document.createElement("button");
				button.type = "button";
				button.textContent = direction < 0 ? "◀" : "▶";
				button.setAttribute("aria-label", direction < 0 ? "Observar al jugador anterior" : "Observar al siguiente jugador");
				button.title = direction < 0 ? "Q / Flecha izquierda" : "E / Flecha derecha";
				button.style.cssText = "flex:0 0 auto;min-width:44px;min-height:44px;padding:8px 12px;border:1px solid #5d6a84;border-radius:7px;background:#263248;color:#fff;font:700 16px system-ui;cursor:pointer;touch-action:manipulation;";
				button.onclick = (event) => {
					event.preventDefault();
					event.stopPropagation();
					this.cycleSpectatorTarget(direction);
				};
				hud.appendChild(button);
			}
		}

		if (spectator.perspective === "switchable") {
			const switchButton = document.createElement("button");
			switchButton.type = "button";
			switchButton.textContent = this.currentSpectatorPerspective === "first_person" ? "Cambiar a 3ª persona" : "Cambiar a 1ª persona";
			switchButton.setAttribute("aria-label", `Cambiar a ${this.currentSpectatorPerspective === "first_person" ? "tercera" : "primera"} persona`);
			switchButton.title = "También puedes usar V";
			switchButton.style.cssText = "flex:0 0 auto;max-width:100%;padding:7px 10px;border:1px solid #5d6a84;border-radius:7px;background:#263248;color:#fff;font:600 12px system-ui;cursor:pointer;touch-action:manipulation;";
			switchButton.onclick = (event) => {
				event.preventDefault();
				event.stopPropagation();
				this.toggleSpectatorPerspective();
			};
			hud.appendChild(switchButton);
		}
	}

	private cleanupSpectator() {
		this.isSpectator = false;
		this.game?.playerConfigManager?.refreshRoleCamera?.();
		if (typeof document !== "undefined" && typeof CustomEvent !== "undefined") document.dispatchEvent(new CustomEvent("gameSpectatorChanged", { detail: { isSpectator: false } }));
		this.spectatorMode = null;
		this.spectatorTargetId = null;
		if (this.deathScreen?.animationService) {
			this.deathScreen.animationService.cancelSpectatorAnimations(true);
		}
		if (typeof window !== "undefined") {
			window.removeEventListener("keydown", this.spectatorKeyHandler);
		}
		if (this.spectatorHud) {
			this.spectatorHud.remove();
			this.spectatorHud = null;
		}

		// Restore original camera mode & smoothing
		if (this.game?.cameraController) {
			const originalMode = this.previousCameraMode || (this.previousIsFirstPerson ? "first-person" : "third-person-collision");
			this.game.cameraController.setCameraMode(originalMode, false);
			if (this.previousCameraControllerSmoothing !== null) {
				this.game.cameraController.smoothing = this.previousCameraControllerSmoothing;
			}
		}
		this.previousCameraMode = null;
		this.previousIsFirstPerson = null;
		this.previousCameraControllerSmoothing = null;

		// Restore local character model visibility
		const character = this.game?.character;
		if (character) {
			if (typeof character.setModelType === "function") {
				character.setModelType(character.selectedModel ?? character.currentType);
			}
			if (character.glbModel) character.glbModel.setVisible(character.currentType === "glb");
			if (character.polygonModel) character.polygonModel.setVisible(character.currentType === "polygon");
			if (character.polygonModelSkin) character.polygonModelSkin.setVisible(character.currentType === "skin");
		}
	}

	/**
	 * Records a checkpoint position for the player.
	 */
	public setCheckpoint(pos: THREE.Vector3 | { x: number; y: number; z: number }, silent = false, fromMatch = false) {
		this.currentCheckpoint = new THREE.Vector3(pos.x, pos.y, pos.z);
		if (!fromMatch) this.game.roomDay?.savePoint?.(this.currentCheckpoint);
		console.log("[DeathManager] Checkpoint establecido en:", this.currentCheckpoint);

		if (!silent && this.game.floatingTextManager) {
			this.game.floatingTextManager.spawnText("¡Punto de control!", this.currentCheckpoint, 0x00d2ff);
		}
	}

	/**
	 * Resets lives and state on round or mode reset.
	 */
	public reset() {
		this.cancelPendingPresentation();
		this.lastDeathState = null;
		this.stopDeathExperience();
		this.clearTimer();
		this.isProcessingDeath = false;
		this.cleanupSpectator();
		const mode = this.getActiveMode();
		this.remainingLives = (typeof mode?.respawns === "number") ? mode.respawns : null;
		this.currentCheckpoint = null;
		this.deathScreen.hide();
	}

	public destroy() {
		if (this.landscapeTimer !== null) window.clearInterval(this.landscapeTimer);
		this.landscapeTimer = null;
		this.clearTimer();
		this.cancelPendingPresentation();
		this.stopDeathExperience();
		this.cleanupSpectator();
		this.deathScreen.destroy();
	}

	// ── Death experience (v3 phases, world, camera) ────────────────────────

	/** True while the death experience drives the main camera; GameLoop then skips the camera controller. */
	public get isDeathCameraActive(): boolean {
		return this.deathExperience?.cameraActive === true;
	}

	/**
	 * Called by GameLoop right after the character update: the character's own
	 * animation eases the body back upright every frame, so a collapsed pose
	 * from the experience is re-applied until the experience stops.
	 */
	public holdDeathPose() {
		this.deathExperience?.holdPose();
	}

	/** Forwarded from emitSignal so phases can advance on map logic signals. */
	public onLogicSignal(signal: string) {
		this.notifyDeathExperience({ kind: "signal", signal });
	}

	private notifyDeathExperience(event: DeathPlayerEvent) {
		this.deathExperience?.notify(event);
	}

	/**
	 * Editor "Probar": shows the death screen preview and plays the experience
	 * at the player's position with demo kill data, without killing anyone.
	 * Closing the preview stops it and calls `onClosed`.
	 */
	public previewExperience(mode: ExperienceModeProfile, onClosed?: () => void) {
		const delay = Math.max(0, mode.respawnDelay ?? 3);
		const context = { cause: "damage" as const, killerName: "Fantasma_99", killerWeapon: "Rifle de plasma", killerClan: "DEMO", isHeadshot: true, distance: 24 };
		this.deathScreen.showPreview(mode, "respawn", context);
		const state: DeathState = {
			cause: "damage",
			willRespawn: true,
			respawnDelay: Math.max(1, delay),
			remainingRespawns: mode.respawns ?? -1,
			activeMode: mode,
			context,
		};
		this.startDeathExperience(state, true);
		const token = this.deathExperienceToken;
		this.spawnPreviewKiller(context.distance);
		// Demo data arrives like the server's verified kill would.
		setTimeout(() => {
			if (token !== this.deathExperienceToken || !this.deathScenario) return;
			Object.assign(this.deathScenario, { killerName: context.killerName, weaponName: context.killerWeapon, distanceMeters: context.distance });
			if (this.previewKiller) this.previewKiller.ready = true;
			this.notifyDeathExperience({ kind: "data", field: "verified_kill" });
		}, 400);
		this.deathScreen.onPreviewClosed = () => {
			if (token === this.deathExperienceToken) this.stopDeathExperience();
			onClosed?.();
		};
	}

	/**
	 * Live feet position of the verified killer (the remote player), or null:
	 * not verified yet, self/environment kill, or the killer left. Death
	 * modules read it every frame (camera to the shooter, shot tracer, marker).
	 */
	private deathKillerPosition(): THREE.Vector3 | null {
		if (this.previewKiller) return this.previewKiller.ready ? this.previewKiller.position : null;
		const context = this.lastDeathState?.context;
		const killerId = context?.verified ? context.killerId : undefined;
		if (!killerId || killerId === this.game?.networkManager?.playerId) return null;
		const position = this.game?.networkManager?.remotePlayers?.get(killerId)?.currentPosition;
		return position instanceof THREE.Vector3 ? position : null;
	}

	/** Editor preview: a plain blocky stand-in for the demo shooter, off to one side of the player. */
	private spawnPreviewKiller(distance: number) {
		this.removePreviewKiller();
		const scene: THREE.Scene | undefined = this.game?.sceneManager?.scene;
		const camera: THREE.Camera | undefined = this.game?.sceneManager?.camera;
		const feet: THREE.Vector3 | undefined = this.game?.character?.getPosition?.()?.clone?.();
		if (!scene || !camera || !feet) return;
		const forward = camera.getWorldDirection(new THREE.Vector3()).setY(0);
		if (forward.lengthSq() < 1e-4) forward.set(0, 0, -1);
		forward.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), (125 * Math.PI) / 180);
		const position = feet.clone().addScaledVector(forward, Math.max(6, distance));

		const figure = new THREE.Group();
		figure.name = "death-preview-killer";
		const suit = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.8 });
		const visor = new THREE.MeshStandardMaterial({ color: 0xff3b5c, emissive: 0xff3b5c, emissiveIntensity: 0.8 });
		const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
			const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
			mesh.position.set(x, y, z);
			mesh.castShadow = true;
			figure.add(mesh);
		};
		box(0.22, 0.75, 0.24, -0.12, 0.375, 0, suit);
		box(0.22, 0.75, 0.24, 0.12, 0.375, 0, suit);
		box(0.5, 0.72, 0.26, 0, 1.11, 0, suit);
		box(0.18, 0.7, 0.2, -0.36, 1.1, 0.1, suit);
		box(0.18, 0.7, 0.2, 0.36, 1.1, 0.1, suit);
		box(0.46, 0.46, 0.46, 0, 1.7, 0, suit);
		box(0.4, 0.1, 0.05, 0, 1.74, 0.24, visor);
		box(0.08, 0.08, 0.7, 0.3, 1.32, 0.45, visor); // the rifle, aimed at the player
		figure.position.copy(position);
		figure.lookAt(feet.x, position.y, feet.z);
		scene.add(figure);
		this.previewKiller = { object: figure, position: figure.position, ready: false };
	}

	private removePreviewKiller() {
		const figure = this.previewKiller?.object;
		this.previewKiller = null;
		if (!figure) return;
		figure.removeFromParent();
		figure.traverse((o: any) => {
			o.geometry?.dispose?.();
			o.material?.dispose?.();
		});
	}

	private startDeathExperience(state: DeathState, preview = false) {
		this.stopDeathExperience();
		const screen = state.activeMode?.deathScreen;
		const experience = screen?.experience;
		if (!experienceNeedsPlayer(experience) || typeof document === "undefined" || !this.game?.sceneManager?.camera) return;
		const token = this.deathExperienceToken;
		const scenario: Record<string, unknown> = { cause: state.cause };
		this.deathScenario = scenario;

		import("./death/GameDeathExperience")
			.then(({ startGameDeathExperience }) => {
				if (token !== this.deathExperienceToken || (!preview && this.lastDeathState !== state)) return;
				this.deathExperience = startGameDeathExperience(this.game, experience, {
					respawnDelayMs: Math.max(0, state.respawnDelay) * 1000,
					reduceMotion: screen?.accessibility?.reduceMotion === true,
					scenario,
					killerPosition: () => this.deathKillerPosition(),
					onWorld: (world: DeathWorldConfig) => {
						this.worldTimeScale = world.timeScale;
						this.game?.sceneManager?.setDeathSkyOverride?.(deathLandscapeUrl(world.sky));
					},
				});
			})
			.catch((err) => console.warn("[DeathManager] Death experience failed to load:", err));
	}

	private stopDeathExperience() {
		this.deathExperienceToken++;
		this.clearRespawnReadyTimer();
		this.deathExperience?.stop();
		this.deathExperience = null;
		this.deathScenario = null;
		this.removePreviewKiller();
		this.worldTimeScale = 1;
		this.game?.sceneManager?.setDeathSkyOverride?.(null);
	}

	private clearRespawnReadyTimer() {
		if (this.respawnReadyTimer !== null) {
			clearTimeout(this.respawnReadyTimer);
			this.respawnReadyTimer = null;
		}
	}

	private clearTimer() {
		if (this.respawnTimer !== null) {
			clearTimeout(this.respawnTimer);
			this.respawnTimer = null;
		}
		this.respawnAvailableAt = 0;
	}
}
