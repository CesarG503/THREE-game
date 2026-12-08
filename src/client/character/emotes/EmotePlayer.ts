import * as THREE from "three";
import { LimbBender } from "../models/bending/LimbBender";
import type { EmoteClip, EmoteJoint, EmoteKey, EmoteStyle } from "./emote.types";
import { EMOTE_JOINTS } from "./emote.types";
import { HEAVY_LAG, STOPMOTION_FPS, styleEase } from "./EmoteStyles";

const FADE_IN = 0.15;
const FADE_OUT = 0.2;
const HIP = new THREE.Vector3(0, 0.625, 0);
const AXES = ["x", "y", "z"] as const;
type Axis = (typeof AXES)[number];
type BendKey = "elbowR" | "elbowL" | "kneeR" | "kneeL";
const BENDS: readonly BendKey[] = ["elbowR", "elbowL", "kneeR", "kneeL"];

/** PolygonModelSkin group for each physical joint (the +Z-facing skin's physical right is its -X "left" group). */
function jointGroup(skin: any, joint: EmoteJoint): THREE.Object3D | null {
	switch (joint) {
		case "head": return skin.headGroup;
		case "torso": return skin.upperBodyGroup;
		case "armR": return skin.leftArmGroup;
		case "armL": return skin.rightArmGroup;
		case "legR": return skin.leftLegGroup;
		case "legL": return skin.rightLegGroup;
		case "body": return skin.pivotGroup;
	}
}

/**
 * Plays an EmoteClip as a layer on top of the normal animation system, like RiderPose does for vehicles.
 * `beforeBase` puts back what the base animation wrote last frame (so its lerps never inherit the emote),
 * and `apply` blends the emote over the base pose with a short fade in / fade out.
 */
export class EmotePlayer {
	private clip: EmoteClip | null = null;
	private style: EmoteStyle = "smooth";
	private time = 0;
	private weight = 0;
	private fadingOut = false;
	private usedAxes = new Map<EmoteJoint, Axis[]>();
	private usesLift = false;
	private usedBends: BendKey[] = [];
	private saved: { node: THREE.Object3D; rotation: THREE.Euler; position: THREE.Vector3 }[] = [];

	get active(): boolean {
		return this.clip !== null;
	}

	get currentId(): string | null {
		return this.clip && !this.fadingOut ? this.clip.id : null;
	}

	get currentStyle(): EmoteStyle {
		return this.style;
	}

	play(clip: EmoteClip, styleOverride?: EmoteStyle) {
		const keepWeight = this.clip !== null;
		this.clip = { ...clip, keys: [...clip.keys].sort((a, b) => a.t - b.t) };
		this.style = styleOverride || clip.style;
		this.time = 0;
		this.fadingOut = false;
		if (!keepWeight) this.weight = 0;
		this.usedAxes.clear();
		for (const joint of EMOTE_JOINTS) {
			const axes = AXES.filter((axis) => this.clip!.keys.some((key) => key.joints[joint]?.[axis] !== undefined));
			if (axes.length) this.usedAxes.set(joint, axes);
		}
		this.usesLift = this.clip.keys.some((key) => key.lift !== undefined);
		this.usedBends = BENDS.filter((bend) => this.clip!.keys.some((key) => key[bend] !== undefined));
	}

	/** Fade back to the normal animation. */
	stop() {
		if (this.clip) this.fadingOut = true;
	}

	/** Drop the emote this frame, without a fade (vehicles, death, teleports). */
	cancel() {
		this.clip = null;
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
		if (!clip || !skin?.pivotGroup) return;

		this.time += dt;
		if (this.fadingOut) {
			this.weight -= dt / FADE_OUT;
			if (this.weight <= 0) {
				this.cancel();
				return;
			}
		} else {
			this.weight = Math.min(1, this.weight + dt / FADE_IN);
			if (!clip.loop && this.time >= clip.duration) this.fadingOut = true;
		}
		const w = this.weight * this.weight * (3 - 2 * this.weight);

		let t = this.time;
		if (this.style === "stopmotion") t = Math.floor(t * STOPMOTION_FPS) / STOPMOTION_FPS;

		for (const [joint, axes] of this.usedAxes) {
			const node = jointGroup(skin, joint);
			if (!node) continue;
			this.save(node);
			const lag = this.style === "heavy" ? HEAVY_LAG[joint] || 0 : 0;
			const [a, b, e] = this.segment(clip, t - lag);
			for (const axis of axes) {
				const from = a.joints[joint]?.[axis] ?? 0;
				const to = b.joints[joint]?.[axis] ?? 0;
				const target = from + (to - from) * e;
				node.rotation[axis] = THREE.MathUtils.lerp(node.rotation[axis], target, w);
			}
			if (joint === "torso" && (axes.includes("x") || axes.includes("z"))) {
				// The torso group pivots at the feet; keep the hips in place like RiderPose does.
				const q = new THREE.Quaternion().setFromEuler(node.rotation);
				node.position.copy(HIP).sub(HIP.clone().applyQuaternion(q));
			}
		}

		const [a, b, e] = this.segment(clip, t);
		if (this.usesLift) {
			this.save(skin.pivotGroup);
			const lift = (a.lift ?? 0) + ((b.lift ?? 0) - (a.lift ?? 0)) * e;
			skin.pivotGroup.position.y += lift * w;
		}

		const mode = skin.limbBending && skin.limbBending !== "none" ? skin.limbBending : "joint";
		for (const bend of this.usedBends) {
			const amount = ((a[bend] ?? 0) + ((b[bend] ?? 0) - (a[bend] ?? 0)) * e) * w;
			const group = bend === "elbowR" ? skin.leftArmGroup : bend === "elbowL" ? skin.rightArmGroup : bend === "kneeR" ? skin.leftLegGroup : skin.rightLegGroup;
			const isArm = bend === "elbowR" || bend === "elbowL";
			// Only the limb and its outer skin layer, never an equipped item's mesh.
			group?.children.slice(0, 2).forEach((child: THREE.Object3D) => {
				if (child instanceof THREE.Mesh) LimbBender.bend(child, mode, isArm ? -amount : amount);
			});
		}
	}

	private save(node: THREE.Object3D) {
		if (this.saved.some((entry) => entry.node === node)) return;
		this.saved.push({ node, rotation: node.rotation.clone(), position: node.position.clone() });
	}

	/** The two keys around time `t` and the eased 0..1 progress between them. */
	private segment(clip: EmoteClip, t: number): [EmoteKey, EmoteKey, number] {
		const keys = clip.keys;
		if (keys.length === 1) return [keys[0], keys[0], 0];
		const first = keys[0];
		const last = keys[keys.length - 1];

		if (clip.loop) {
			const d = Math.max(clip.duration, last.t + 0.001);
			t = ((t % d) + d) % d;
			if (t < first.t || t >= last.t) {
				// Wrap segment: last key back to the first one.
				const span = d - last.t + first.t;
				const into = t >= last.t ? t - last.t : d - last.t + t;
				return [last, first, styleEase(this.style, span > 0 ? into / span : 1)];
			}
		} else {
			if (t <= first.t) return [first, first, 0];
			if (t >= last.t) return [last, last, 0];
		}

		for (let i = 0; i < keys.length - 1; i++) {
			const a = keys[i];
			const b = keys[i + 1];
			if (t >= a.t && t < b.t) {
				const span = b.t - a.t;
				return [a, b, styleEase(this.style, span > 0 ? (t - a.t) / span : 1)];
			}
		}
		return [last, last, 0];
	}
}
