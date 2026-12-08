import * as THREE from "three";
import type { EmoteClip, EmoteKey, EmoteStyle } from "./emote.types";
import { clipUsage, jointGroup, samplePose, sortedKeys, writePose, type EmoteUsage } from "./EmotePose";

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

	/** Seconds since the emote started (clip time, before speed). */
	get elapsed(): number {
		return this.time;
	}

	play(clip: EmoteClip, styleOverride?: EmoteStyle, startAt = 0) {
		const keepWeight = this.clip !== null;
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
		const clip = this.clip;
		const usage = this.usage;
		if (!clip || !usage || !skin?.pivotGroup) return;

		const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
		this.time += dt;
		if (this.fadingOut) {
			this.weight -= dt / FADE_OUT;
			if (this.weight <= 0) {
				this.cancel();
				return;
			}
		} else {
			this.weight = Math.min(1, this.weight + dt / FADE_IN);
			if (!clip.loop && this.time * speed >= clip.duration) this.fadingOut = true;
		}
		const w = this.weight * this.weight * (3 - 2 * this.weight);

		for (const joint of usage.axes.keys()) {
			const node = jointGroup(skin, joint);
			if (node) this.save(node);
		}
		if (usage.lift) this.save(skin.pivotGroup);

		const pose = samplePose(clip, this.keys, usage, this.time * speed, this.styleOverride);
		writePose(skin, pose, w);
	}

	private save(node: THREE.Object3D) {
		if (this.saved.some((entry) => entry.node === node)) return;
		this.saved.push({ node, rotation: node.rotation.clone(), position: node.position.clone() });
	}
}
