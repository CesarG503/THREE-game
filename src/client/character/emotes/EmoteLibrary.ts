import * as THREE from "three";
import type { EmoteClip, EmoteRot } from "./emote.types";

/** Euler (XYZ) for a limb raised by `z`, twisted about its own length by `twist`, then swung by `x`. */
function limbRot(x: number, z: number, twist: number): EmoteRot {
	const q = new THREE.Quaternion()
		.setFromAxisAngle(new THREE.Vector3(1, 0, 0), x)
		.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), z))
		.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), twist));
	const e = new THREE.Euler().setFromQuaternion(q, "XYZ");
	return { x: e.x, y: e.y, z: e.z };
}

const FLEX_R = limbRot(0, -1.45, -Math.PI / 2);
const FLEX_L = limbRot(0, 1.45, Math.PI / 2);
/** Fist on the hip: arm out and down, twisted so the elbow folds in toward the waist. */
const HIP_R = limbRot(0, -0.75, Math.PI / 2);
const HIP_L = limbRot(0, 0.75, -Math.PI / 2);
/** Crouch with the feet kept under the hips: thighs forward by θ, knees 2θ, hips down (a+b)(1-cos θ). */
const CROUCH = { legR: { x: -0.6 }, legL: { x: -0.6 } };

/**
 * Built-in emotes (also the templates of the emote studio). Joints use the character's physical sides (see emote.types.ts).
 * Non-looping clips start and end on the neutral pose so they enter and leave smoothly.
 */
const BUILTIN_CLIPS: EmoteClip[] = [
	{
		id: "wave",
		name: "Saludo",
		icon: "i:wave",
		duration: 2,
		loop: false,
		style: "cartoon",
		keys: [
			{ t: 0, joints: {} },
			{ t: 0.35, joints: { armR: { x: -0.2, z: -2.7 }, head: { z: 0.1 } }, elbowR: 0.4 },
			{ t: 0.65, joints: { armR: { x: -0.2, z: -2.3 }, head: { z: 0.1 } }, elbowR: 0.6 },
			{ t: 0.95, joints: { armR: { x: -0.2, z: -2.9 }, head: { z: 0.1 } }, elbowR: 0.3 },
			{ t: 1.25, joints: { armR: { x: -0.2, z: -2.3 }, head: { z: 0.1 } }, elbowR: 0.6 },
			{ t: 1.55, joints: { armR: { x: -0.2, z: -2.8 }, head: { z: 0.1 } }, elbowR: 0.3 },
			{ t: 2, joints: {} },
		],
	},
	{
		id: "clap",
		name: "Aplaudir",
		icon: "i:shine",
		duration: 0.8,
		loop: true,
		style: "smooth",
		keys: [
			{ t: 0, joints: { armR: { x: -1.3, z: -0.35 }, armL: { x: -1.3, z: 0.35 } }, elbowR: 0.5, elbowL: 0.5 },
			{ t: 0.2, joints: { armR: { x: -1.3, z: 0.42 }, armL: { x: -1.3, z: -0.42 } }, elbowR: 0.5, elbowL: 0.5 },
			{ t: 0.4, joints: { armR: { x: -1.3, z: -0.35 }, armL: { x: -1.3, z: 0.35 } }, elbowR: 0.5, elbowL: 0.5 },
			{ t: 0.6, joints: { armR: { x: -1.3, z: 0.42 }, armL: { x: -1.3, z: -0.42 } }, elbowR: 0.5, elbowL: 0.5 },
		],
	},
	{
		id: "bounce",
		name: "Baile bote",
		icon: "i:music",
		duration: 1,
		loop: true,
		style: "elastic",
		keys: [
			{ t: 0, joints: { armR: { z: -2.6 }, armL: { z: 0.3 }, head: { y: 0.2 }, torso: { y: 0.15 } }, lift: 0, kneeR: 0.4, kneeL: 0.4 },
			{ t: 0.25, joints: { armR: { z: -2.4 }, armL: { z: 0.5 }, head: { y: 0 }, torso: { y: 0 } }, lift: 0.12 },
			{ t: 0.5, joints: { armR: { z: -0.3 }, armL: { z: 2.6 }, head: { y: -0.2 }, torso: { y: -0.15 } }, lift: 0, kneeR: 0.4, kneeL: 0.4 },
			{ t: 0.75, joints: { armR: { z: -0.5 }, armL: { z: 2.4 }, head: { y: 0 }, torso: { y: 0 } }, lift: 0.12 },
		],
	},
	{
		id: "robot",
		name: "Baile robot",
		icon: "i:robot",
		duration: 2,
		loop: true,
		style: "stopmotion",
		keys: [
			{ t: 0, joints: { armR: { x: -1.57 }, armL: { x: -1.57 }, torso: { y: 0.4 }, head: { y: -0.4 } }, elbowR: 1.3, elbowL: 0 },
			{ t: 0.5, joints: { armR: { x: -1.57 }, armL: { x: -1.57 }, torso: { y: 0 }, head: { y: 0 } }, elbowR: 0, elbowL: 1.3 },
			{ t: 1, joints: { armR: { x: -1.57 }, armL: { x: -1.57 }, torso: { y: -0.4 }, head: { y: 0.4 } }, elbowR: 1.3, elbowL: 0 },
			{ t: 1.5, joints: { armR: { x: -1.57 }, armL: { x: -1.57 }, torso: { y: 0 }, head: { y: 0 } }, elbowR: 0, elbowL: 1.3 },
		],
	},
	{
		id: "laugh",
		name: "Reírse",
		icon: "i:laugh",
		duration: 1.6,
		loop: false,
		style: "heavy",
		keys: [
			{ t: 0, joints: {} },
			{ t: 0.3, joints: { torso: { x: -0.25 }, head: { x: -0.35 }, armR: { x: -0.6, z: 0.4 }, armL: { x: -0.6, z: -0.4 } }, elbowR: 1, elbowL: 1 },
			{ t: 0.5, joints: { torso: { x: -0.15 }, head: { x: -0.25 }, armR: { x: -0.6, z: 0.4 }, armL: { x: -0.6, z: -0.4 } }, elbowR: 1, elbowL: 1, lift: 0.03 },
			{ t: 0.7, joints: { torso: { x: -0.28 }, head: { x: -0.38 }, armR: { x: -0.6, z: 0.4 }, armL: { x: -0.6, z: -0.4 } }, elbowR: 1, elbowL: 1 },
			{ t: 0.9, joints: { torso: { x: -0.15 }, head: { x: -0.25 }, armR: { x: -0.6, z: 0.4 }, armL: { x: -0.6, z: -0.4 } }, elbowR: 1, elbowL: 1, lift: 0.03 },
			{ t: 1.15, joints: { torso: { x: -0.25 }, head: { x: -0.35 }, armR: { x: -0.6, z: 0.4 }, armL: { x: -0.6, z: -0.4 } }, elbowR: 1, elbowL: 1 },
			{ t: 1.6, joints: {} },
		],
	},
	{
		id: "point",
		name: "Señalar",
		icon: "i:point",
		duration: 1.6,
		loop: false,
		style: "cartoon",
		keys: [
			{ t: 0, joints: {} },
			{ t: 0.3, joints: { armR: { x: -1.6 }, torso: { y: -0.15 }, head: { y: 0.1 } } },
			{ t: 1.1, joints: { armR: { x: -1.55 }, torso: { y: -0.15 }, head: { y: 0.1 } } },
			{ t: 1.6, joints: {} },
		],
	},
	{
		id: "bow",
		name: "Reverencia",
		icon: "i:medal",
		duration: 2,
		loop: false,
		style: "heavy",
		keys: [
			{ t: 0, joints: {} },
			{ t: 0.6, joints: { torso: { x: 0.65 }, head: { x: 0.25 }, armR: { x: 0.25 }, armL: { x: 0.25 } } },
			{ t: 1.3, joints: { torso: { x: 0.6 }, head: { x: 0.25 }, armR: { x: 0.2 }, armL: { x: 0.2 } } },
			{ t: 2, joints: {} },
		],
	},
	{
		id: "cheer",
		name: "Saltar de alegría",
		icon: "i:party",
		duration: 1.3,
		loop: false,
		style: "cartoon",
		keys: [
			{ t: 0, joints: {} },
			{ t: 0.25, joints: { armR: { x: 0.35, z: -0.2 }, armL: { x: 0.35, z: 0.2 }, torso: { x: 0.15 } }, lift: -0.08, kneeR: 0.9, kneeL: 0.9 },
			{ t: 0.55, joints: { armR: { z: -2.9 }, armL: { z: 2.9 }, torso: { x: -0.05 }, head: { x: -0.25 } }, lift: 0.4, kneeR: 0.3, kneeL: 0.3 },
			{ t: 0.85, joints: { armR: { z: -2.6 }, armL: { z: 2.6 }, torso: { x: 0.1 } }, lift: -0.05, kneeR: 0.6, kneeL: 0.6 },
			{ t: 1.3, joints: {}, lift: 0, kneeR: 0, kneeL: 0 },
		],
	},
	{
		id: "think",
		name: "Pensar",
		icon: "i:think",
		duration: 2.4,
		loop: false,
		style: "smooth",
		keys: [
			{ t: 0, joints: {} },
			{ t: 0.5, joints: { armR: { x: -1.35, z: 0.45 }, armL: { x: -0.55, z: -0.55 }, head: { x: 0.12, z: 0.15 } }, elbowR: 2.1, elbowL: 1.5 },
			{ t: 1.9, joints: { armR: { x: -1.4, z: 0.45 }, armL: { x: -0.55, z: -0.55 }, head: { x: 0.05, z: 0.2 } }, elbowR: 2.1, elbowL: 1.5 },
			{ t: 2.4, joints: {} },
		],
	},
	{
		id: "flex",
		name: "Músculo",
		icon: "i:strong",
		duration: 1.8,
		loop: false,
		style: "cartoon",
		keys: [
			{ t: 0, joints: {} },
			{ t: 0.35, joints: { armR: FLEX_R, armL: FLEX_L, torso: { x: -0.08 } }, elbowR: 1.9, elbowL: 1.9 },
			{ t: 0.7, joints: { armR: FLEX_R, armL: FLEX_L, torso: { x: -0.12 } }, elbowR: 2.2, elbowL: 2.2, lift: 0.03 },
			{ t: 1.3, joints: { armR: FLEX_R, armL: FLEX_L, torso: { x: -0.08 } }, elbowR: 1.9, elbowL: 1.9 },
			{ t: 1.8, joints: {} },
		],
	},
	{
		// Showcase: every joint, jumps, elbows and knees, a different style per segment and tuned style knobs.
		id: "showcase",
		name: "Gran final",
		icon: "i:trophy",
		duration: 6.6,
		loop: false,
		style: "smooth",
		styleParams: { overshoot: 1.4, bounces: 4, weight: 1.3, fps: 7 },
		keys: [
			{ t: 0, joints: {}, style: "heavy" },
			// Wind-up: crouch, arms swung back.
			{ t: 0.55, joints: { ...CROUCH, torso: { x: 0.35 }, head: { x: -0.2 }, armR: { x: 0.9 }, armL: { x: 0.9 } }, elbowR: 0.4, elbowL: 0.4, kneeR: 1.2, kneeL: 1.2, lift: -0.12, style: "cartoon" },
			// Jump: arms up in a V, knees tucked.
			{ t: 1.0, joints: { legR: { x: -1.1 }, legL: { x: -0.5 }, torso: { x: -0.2 }, head: { x: -0.35 }, armR: { z: -2.7 }, armL: { z: 2.7 } }, elbowR: 0.2, elbowL: 0.2, kneeR: 2.0, kneeL: 1.3, lift: 0.6, style: "heavy" },
			// Landing.
			{ t: 1.5, joints: { ...CROUCH, torso: { x: 0.4 }, head: { x: -0.1 }, armR: { x: -0.5, z: -0.3 }, armL: { x: -0.5, z: 0.3 } }, elbowR: 0.3, elbowL: 0.3, kneeR: 1.2, kneeL: 1.2, lift: -0.13, style: "elastic" },
			// Hero pose: turned, pointing up, fist on the hip, feet apart.
			{ t: 2.2, joints: { body: { y: 0.35 }, torso: { x: -0.1 }, head: { x: -0.1, y: -0.3 }, armR: { x: -2.6 }, armL: HIP_L, legR: { z: -0.25 }, legL: { z: 0.25 } }, elbowL: 1.9, lift: -0.02, style: "stopmotion" },
			// Robot, in stop-motion.
			{ t: 2.8, joints: { armR: { x: -1.57 }, armL: { x: -1.57 }, torso: { y: 0.4 }, head: { y: -0.5 } }, elbowR: 1.5, elbowL: 0, style: "stopmotion" },
			{ t: 3.3, joints: { armR: { x: -1.57 }, armL: { x: -1.57 }, torso: { y: -0.4 }, head: { y: 0.5 } }, elbowR: 0, elbowL: 1.5, style: "stopmotion" },
			{ t: 3.8, joints: { armR: { x: -1.57 }, armL: { x: -1.57 }, head: { x: 0.3 } }, elbowR: 1.5, elbowL: 1.5, style: "elastic" },
			// Sway with waving arms, the whole body leaning.
			{ t: 4.4, joints: { body: { z: 0.12 }, torso: { z: -0.25 }, head: { z: 0.25 }, armR: { z: -2.9 }, armL: { z: 0.5 } }, elbowR: 0.5, style: "elastic" },
			{ t: 5.0, joints: { body: { z: -0.12 }, torso: { z: 0.25 }, head: { z: -0.25 }, armR: { z: -0.5 }, armL: { z: 2.9 } }, elbowL: 0.5, style: "smooth" },
			// Bow, with weight.
			{ t: 5.8, joints: { torso: { x: 0.9 }, head: { x: 0.35 }, armR: { x: -0.4 }, armL: { x: 0.5 } }, elbowR: 1.6, style: "heavy" },
			{ t: 6.6, joints: {} },
		],
	},
];

export const EMOTE_LIBRARY: EmoteClip[] = BUILTIN_CLIPS.map((clip) => ({ ...clip, builtin: true }));

/** The emotes the wheel shows by default when a map does not configure its own wheel. */
export const DEFAULT_WHEEL_IDS = ["wave", "clap", "bounce", "robot", "laugh", "point"];

export function getEmote(id: string | null | undefined): EmoteClip | undefined {
	if (!id) return undefined;
	return EMOTE_LIBRARY.find((clip) => clip.id === id);
}
