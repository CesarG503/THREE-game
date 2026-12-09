import * as THREE from "three";
import type { EmoteClip, EmoteKey, EmoteStyle } from "./emote.types";
import { clipUsage, jointGroup, samplePose, sortedKeys, writePose, type EmotePose, type EmoteUsage } from "./EmotePose";

const FADE_IN = 0.15;
const FADE_OUT = 0.2;

/**
 * Plays an EmoteClip as a layer on top of the normal animation system, like RiderPose does for vehicles.
 * `beforeBase` puts back what the base animation wrote last frame (so its lerps never inherit the emote),
 * and `apply` blends the emote over the base pose with a short fade in / fade out.
 */
export class EmotePlayer {
	private clip: EmoteClip | null = null;
	private keys: EmoteKey[] = [];
	private usage: EmoteUsage | null = null;
	private styleOverride: EmoteStyle | undefined;
	private time = 0;
	private weight = 0;
	private fadingOut = false;
	private plays = 0;
	private saved: { node: THREE.Object3D; rotation: THREE.Euler; position: THREE.Vector3 }[] = [];

	get active(): boolean {
		return this.clip !== null;
	}

	get currentId(): string | null {
		return this.clip && !this.fadingOut ? this.clip.id : null;
	}

	get currentStyle(): EmoteStyle | null {
		return this.clip ? this.styleOverride || this.clip.style : null;
	}

	/** The clip playing (also while it fades out). */
	get currentClip(): EmoteClip | null {
		return this.clip;
	}

	/** Style picked on the wheel for this play, if any. */
	get currentStyleOverride(): EmoteStyle | undefined {
		return this.styleOverride;
	}

	/** Goes up on every play(), so a replay of the same emote is told apart from the one before. */
	get playCount(): number {
		return this.plays;
	}

	/** Seconds since the emote started (clip time, before speed). */
	get elapsed(): number {
		return this.time;
	}

	play(clip: EmoteClip, styleOverride?: EmoteStyle, startAt = 0) {
		const keepWeight = this.clip !== null;
		this.plays++;
		this.clip = clip;
		this.keys = sortedKeys(clip);
		this.usage = clipUsage(clip);
		this.styleOverride = styleOverride;
		this.time = Math.max(0, startAt);
		this.fadingOut = false;
		if (!keepWeight) this.weight = 0;
	}

	/** Fade back to the normal animation. */
	stop() {
		if (this.clip) this.fadingOut = true;
	}

	/** Drop the emote this frame, without a fade (vehicles, death, teleports). */
	cancel() {
		this.clip = null;
		this.usage = null;
		this.weight = 0;
		this.fadingOut = false;
	}

	/** Call right before the base animation system runs. */
	beforeBase() {
		for (const entry of this.saved) {
			entry.node.rotation.copy(entry.rotation);
			entry.node.position.copy(entry.position);
		}
		this.saved.length = 0;
	}

	/** Call after the base animation and limb bending wrote this frame's pose. */
	apply(skin: any, dt: number) {
		if (!skin?.pivotGroup) return;
		const frame = this.step(dt);
		if (!frame) return;
		const { pose, w, usage } = frame;

		for (const joint of usage.axes.keys()) {
			const node = jointGroup(skin, joint);
			if (node) this.save(node);
		}
		if (usage.lift) this.save(skin.pivotGroup);

		writePose(skin, pose, w);
	}

	/**
	 * Advances time and fade once and returns this frame's pose and blend weight (null when idle).
	 * PolygonModelSkin goes through `apply`; other rigs (GLB) call this and write the pose themselves.
	 * Only the visible model calls it, so a shared player is never stepped twice in a frame.
	 */
	step(dt: number): { pose: EmotePose; w: number; usage: EmoteUsage } | null {
		const clip = this.clip;
		const usage = this.usage;
		if (!clip || !usage) return null;

		const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
		this.time += dt;
		if (this.fadingOut) {
			this.weight -= dt / FADE_OUT;
			if (this.weight <= 0) {
				this.cancel();
				return null;
			}
		} else {
			this.weight = Math.min(1, this.weight + dt / FADE_IN);
			if (!clip.loop && this.time * speed >= clip.duration) this.fadingOut = true;
		}
		const w = this.weight * this.weight * (3 - 2 * this.weight);
		const pose = samplePose(clip, this.keys, usage, this.time * speed, this.styleOverride);
		return { pose, w, usage };
	}

	private save(node: THREE.Object3D) {
		if (this.saved.some((entry) => entry.node === node)) return;
		this.saved.push({ node, rotation: node.rotation.clone(), position: node.position.clone() });
	}
}
