/**
 * Plays the camera of a cinematic emote for the local player.
 *
 * It only borrows the camera transform and field of view while the player's own emote plays: input, HUD and
 * pointer lock stay as they are, so moving or jumping (which already stops the emote) gives the camera back at
 * once. Other players' emotes never reach it: it only reads the local character's emote player. A player can turn
 * cinematic emotes off (stored in this browser).
 */
import * as THREE from "three";
import { sampleEmoteCamera } from "../character/emotes/EmoteCamera";
import { createCameraRaycast, type CameraRaycast } from "./CameraRaycast";
import type { EmoteClip } from "../character/emotes/emote.types";

const PREF_KEY = "viper.emoteCamera";

export function emoteCameraEnabled(): boolean {
	try {
		return localStorage.getItem(PREF_KEY) !== "off";
	} catch {
		return true;
	}
}

export function setEmoteCameraEnabled(on: boolean) {
	try {
		localStorage.setItem(PREF_KEY, on ? "on" : "off");
	} catch {
		// Not remembered: the default (on) applies next time.
	}
}

/** Distance kept between the camera and a wall it was pulled in front of. */
const WALL_MARGIN = 0.25;
/** Widest lens used to keep a shot framed after a wall pulled the camera in. */
const MAX_WALL_FOV = 85;
const UP = new THREE.Vector3(0, 1, 0);

export class EmoteCameraDirector {
	private game: any;
	private playing: { clip: EmoteClip; play: number; fov: number; origin?: THREE.Vector3; turn?: THREE.Quaternion } | null = null;
	private tmp = { origin: new THREE.Vector3(), turn: new THREE.Quaternion(), pos: new THREE.Vector3(), target: new THREE.Vector3(), dir: new THREE.Vector3() };
	private raycast: CameraRaycast | null | undefined;

	constructor(game: any) {
		this.game = game;
	}

	get active(): boolean {
		return this.playing !== null;
	}

	/** Drives the camera this frame. False when no cinematic emote plays: the normal camera runs. */
	/** Pulls the camera toward what it looks at when a wall stands in between (the shot is authored in open space). */
	/** Returns the field of view that keeps the same framing from the new, closer distance. */
	private keepOutOfWalls(target: THREE.Vector3, pos: THREE.Vector3, fov: number): number {
		this.raycast ??= createCameraRaycast(this.game) ?? null;
		if (!this.raycast) return fov;
		const dir = this.tmp.dir.copy(pos).sub(target);
		const full = dir.length();
		if (full < 1e-3) return fov;
		dir.divideScalar(full);
		const hit = this.raycast(target, dir, full);
		if (hit === null || hit >= full) return fov;
		const free = Math.max(0.15, hit - WALL_MARGIN);
		pos.copy(target).addScaledVector(dir, free);
		// What filled the frame from `full` metres needs a wider lens from `free` metres (capped: no fisheye).
		const wider = 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (full / free)) * (180 / Math.PI);
		return Math.min(MAX_WALL_FOV, Math.max(fov, wider));
	}

	update(): boolean {
		const g = this.game;
		const character = g?.character;
		const player = character?.polygonModelSkin?.emotePlayer;
		const clip: EmoteClip | null = player?.currentId ? player.currentClip : null;
		const camera: THREE.PerspectiveCamera | undefined = g?.sceneManager?.camera;
		const model: THREE.Object3D | undefined = character?.getActiveModelGroup?.();
		if (!clip?.camera || !camera || !model || character.isDead || !emoteCameraEnabled()) {
			this.release();
			return false;
		}
		if (!this.playing || this.playing.clip !== clip || this.playing.play !== player.playCount) {
			this.playing = { clip, play: player.playCount, fov: this.playing?.fov ?? camera.fov };
		}

		// Character space: feet on the ground, +Z the way the character faces, sized in character heights.
		const box: THREE.Box3 = g.logicCameraSystem?.subjectBox?.(model) ?? new THREE.Box3().setFromObject(model);
		const height = Math.max(0.5, box.max.y - box.min.y);
		const { origin, turn, pos, target } = this.tmp;
		origin.set(model.position.x, box.min.y, model.position.z);
		turn.setFromAxisAngle(UP, (character.currentRotation ?? 0) + Math.PI);
		if (character.currentGravityQuaternion) turn.premultiply(character.currentGravityQuaternion);
		if (clip.camera.anchor === "start") {
			if (!this.playing.origin) this.playing.origin = origin.clone();
			if (!this.playing.turn) this.playing.turn = turn.clone();
			origin.copy(this.playing.origin);
			turn.copy(this.playing.turn);
		}

		// Same clock as the pose: clip time times the clip's speed, wrapped when the emote loops.
		const time = player.elapsed * (clip.speed && clip.speed > 0 ? clip.speed : 1);
		const shot = sampleEmoteCamera(clip.camera, clip.loop ? time % clip.duration : time, time);
		pos.set(...shot.pos).multiplyScalar(height).applyQuaternion(turn).add(origin);
		target.set(...shot.target).multiplyScalar(height).applyQuaternion(turn).add(origin);
		const fov = this.keepOutOfWalls(target, pos, shot.fov);
		camera.position.copy(pos);
		camera.up.set(0, 1, 0).applyQuaternion(character.currentGravityQuaternion ?? new THREE.Quaternion());
		camera.lookAt(target);
		if (Math.abs(camera.fov - fov) > 1e-3) {
			camera.fov = fov;
			camera.updateProjectionMatrix();
		}
		// The whole character is on screen, head included, also when the player was in first person.
		character.polygonModelSkin?.setFirstPerson?.(false);
		return true;
	}

	/** Gives the camera back (field of view included); the normal camera takes over on the next update. */
	release() {
		const playing = this.playing;
		if (!playing) return;
		this.playing = null;
		const camera: THREE.PerspectiveCamera | undefined = this.game?.sceneManager?.camera;
		if (camera && camera.fov !== playing.fov) {
			camera.fov = playing.fov;
			camera.updateProjectionMatrix();
		}
		camera?.up.set(0, 1, 0);
	}
}
