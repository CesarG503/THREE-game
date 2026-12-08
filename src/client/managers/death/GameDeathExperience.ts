/**
 * GameDeathExperience — starts a v3 DeathExperience in the running game.
 *
 * Loaded with a dynamic import from DeathManager so Anime.js and the module
 * library stay out of the initial bundle. Wires the pure DeathExperiencePlayer
 * to the real world: GameDeathStage (death point, character, camera),
 * DeathCameraTakeover, the death-lab CompositionEngine per phase, a HUD
 * overlay for HUD modules, and the world callback (time scale, desaturation).
 */

import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { CompositionEngine } from "../../dev/death-lab/studio/CompositionEngine";
import { ModuleRegistry } from "../../dev/death-lab/studio/ModuleRegistry";
import { ALL_BUILTIN_MODULES } from "../../dev/death-lab/studio/BuiltinModules";
import { DeathLabAudio } from "../../dev/death-lab/DeathLabAudio";
import type { DeathScenario } from "../../dev/death-lab/DeathLabScenarios";
import type { DeathExperience, DeathPhase, DeathTrack, DeathWorldConfig } from "../../types/deathExperience.types";
import { DeathExperiencePlayer, type DeathPlayerEvent } from "./DeathExperiencePlayer";
import { DeathCameraTakeover, GameDeathStage } from "./GameDeathStage";

export interface GameDeathExperienceOptions {
	respawnDelayMs: number;
	reduceMotion?: boolean;
	/** Live object: fields filled later (verified kill) are seen by phases that start afterwards. */
	scenario: Partial<DeathScenario>;
	/** Live position of whoever killed the player (null until verified / when nobody did). */
	killerPosition?: () => THREE.Vector3 | null;
	/** Receives the world settings to apply (DeathManager forwards timeScale to GameLoop). */
	onWorld(world: DeathWorldConfig): void;
}

export interface GameDeathExperienceHandle {
	readonly player: DeathExperiencePlayer;
	/** True while the experience drives the main camera (GameLoop skips the camera controller). */
	readonly cameraActive: boolean;
	notify(event: DeathPlayerEvent): void;
	/** Keeps a collapsed body down: call after the character's own animation each frame. */
	holdPose(): void;
	stop(): void;
}

let sharedRegistry: ModuleRegistry | null = null;
let sharedAudio: DeathLabAudio | null = null;

function registry(): ModuleRegistry {
	if (!sharedRegistry) {
		sharedRegistry = new ModuleRegistry();
		sharedRegistry.registerAll(ALL_BUILTIN_MODULES);
	}
	return sharedRegistry;
}

function isCameraTrack(track: DeathTrack): boolean {
	return track.lane === "camera" || track.moduleId.startsWith("cam_");
}

export function startGameDeathExperience(game: any, experience: DeathExperience, opts: GameDeathExperienceOptions): GameDeathExperienceHandle {
	const sceneManager = game.sceneManager;
	const camera: THREE.PerspectiveCamera = sceneManager.camera;
	const model: THREE.Object3D | null = game.character?.getActiveModelGroup?.() ?? null;
	const anchor = model
		? model.getWorldPosition(new THREE.Vector3())
		: (game.character?.getPosition?.()?.clone?.() ?? new THREE.Vector3());

	// Camera collision against physics colliders, ignoring sensors and the dead player's own body.
	const world = game.world;
	const ownBody = game.character?.rigidBody ?? undefined;
	const raycast = world?.castRay
		? (origin: THREE.Vector3, dir: THREE.Vector3, max: number) => {
				const hit = world.castRay(new RAPIER.Ray(origin, dir), max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, ownBody);
				return hit ? hit.timeOfImpact : null;
			}
		: undefined;

	const stage = new GameDeathStage({ scene: sceneManager.scene, camera, anchor, model, raycast, host: sceneManager, killerPosition: opts.killerPosition });
	const takeover = new DeathCameraTakeover(camera);
	const audio = (sharedAudio ??= new DeathLabAudio());

	const overlay = document.createElement("div");
	overlay.className = "death-experience-overlay";
	overlay.style.cssText = "position:fixed; inset:0; pointer-events:none; z-index:9998; overflow:hidden;";
	document.body.appendChild(overlay);

	const canvas: HTMLElement | undefined = sceneManager.renderer?.domElement;
	const previousFilter = canvas?.style.filter ?? "";
	const applyWorld = (world: DeathWorldConfig) => {
		if (canvas) {
			canvas.style.filter = world.desaturate > 0
				? `${previousFilter} grayscale(${Math.round(world.desaturate * 100)}%)`.trim()
				: previousFilter;
		}
		opts.onWorld(world);
	};

	const runPhase = (phase: DeathPhase) => {
		const tracks = phase.tracks.filter((t) => t.enabled && !(opts.reduceMotion && isCameraTrack(t)));
		if (tracks.length === 0) return;
		if (tracks.some(isCameraTrack)) takeover.activate();
		const engine = new CompositionEngine(registry());
		const duration = tracks.reduce((max, t) => Math.max(max, t.startTime + t.duration), 0);
		engine.execute(
			{
				id: phase.id,
				version: 1,
				name: phase.name,
				description: "",
				author: "",
				createdAt: "",
				updatedAt: "",
				scene: {}, // never touch the map's lights, fog or sky
				tracks,
				conditions: [],
				duration,
			},
			stage,
			audio,
			overlay,
			opts.scenario as DeathScenario,
			true,
		);
		return () => engine.cleanup();
	};

	const player = new DeathExperiencePlayer(
		experience,
		{
			runPhase,
			applyWorld,
			schedule: (fn, ms) => {
				const id = setTimeout(fn, ms);
				return () => clearTimeout(id);
			},
		},
		{ respawnDelayMs: opts.respawnDelayMs, reduceMotion: opts.reduceMotion },
	);

	let stopped = false;
	const handle: GameDeathExperienceHandle = {
		player,
		get cameraActive() {
			return takeover.active;
		},
		notify: (event) => player.notify(event),
		holdPose: () => {
			if (!stopped) stage.victimRig.hold();
		},
		stop: () => {
			if (stopped) return;
			stopped = true;
			player.stop(); // also restores normal time and colors
			takeover.release();
			stage.dispose();
			overlay.remove();
		},
	};

	player.start();
	return handle;
}
