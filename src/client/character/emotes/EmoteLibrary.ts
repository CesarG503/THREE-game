import * as THREE from "three";
import type { EmoteClip, EmoteKey, EmoteRot } from "./emote.types";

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

/** Same pose on the other side: right and left swap, sideways and twist angles flip. `keepArms` leaves the arms as they are (a dance hold). */
function mirrored(key: EmoteKey, t: number, keepArms = false): EmoteKey {
	const swap: Record<string, string> = { armR: "armL", armL: "armR", legR: "legL", legL: "legR" };
	const joints: EmoteKey["joints"] = {};
	for (const [joint, rot] of Object.entries(key.joints) as [keyof EmoteKey["joints"], EmoteRot][]) {
		if (keepArms && (joint === "armR" || joint === "armL")) {
			joints[joint] = { ...rot };
			continue;
		}
		const out: EmoteRot = {};
		if (rot.x !== undefined) out.x = rot.x;
		if (rot.y !== undefined) out.y = -rot.y;
		if (rot.z !== undefined) out.z = -rot.z;
		joints[(swap[joint] ?? joint) as keyof EmoteKey["joints"]] = out;
	}
	const next: EmoteKey = { t, joints, lift: key.lift, style: key.style };
	if (keepArms) {
		next.elbowR = key.elbowR;
		next.elbowL = key.elbowL;
	} else {
		if (key.elbowR !== undefined) next.elbowL = key.elbowR;
		if (key.elbowL !== undefined) next.elbowR = key.elbowL;
	}
	if (key.kneeR !== undefined) next.kneeL = key.kneeR;
	if (key.kneeL !== undefined) next.kneeR = key.kneeL;
	return next;
}

/**
 * Bachata basic (8 counts, about 130 bpm): side, together, side, tap with a hip pop, then the other way.
 * The feet cannot slide, so the side steps are a weight shift: the stepping leg opens, the hips sway
 * (whole body leans one way, torso back the other) and the free foot lifts on the tap.
 * Arms in a closed dance hold: left hand up holding the partner's, right hand low and forward.
 */
const BACHATA_BEAT = 0.46;
const BACHATA_STEP: EmoteKey = {
	t: 0,
	joints: { legR: { z: -0.2 }, legL: { z: 0.06 }, body: { z: -0.05 }, torso: { z: 0.08 }, head: { z: -0.04 }, armR: { x: -0.55, z: -0.3 }, armL: { x: -1.05, z: 0.2 } },
	elbowR: 1.35,
	elbowL: 1.75,
	kneeL: 0.3,
	kneeR: 0.12,
};
const BACHATA_TOGETHER: EmoteKey = {
	t: BACHATA_BEAT,
	joints: { body: { z: -0.02 }, torso: { z: 0.03 }, armR: { x: -0.5, z: -0.3 }, armL: { x: -1.0, z: 0.2 } },
	elbowR: 1.35,
	elbowL: 1.75,
	kneeR: 0.25,
	kneeL: 0.25,
	lift: -0.01,
};
const BACHATA_TAP: EmoteKey = {
	t: BACHATA_BEAT * 3,
	joints: { legR: { z: -0.1 }, legL: { x: -0.2, z: 0.05 }, body: { z: -0.09 }, torso: { z: 0.14 }, head: { z: -0.08 }, armR: { x: -0.6, z: -0.32 }, armL: { x: -1.1, z: 0.22 } },
	elbowR: 1.3,
	elbowL: 1.8,
	kneeL: 1.0,
	kneeR: 0.05,
	lift: 0.02,
};
const BACHATA_HALF: EmoteKey[] = [
	BACHATA_STEP,
	BACHATA_TOGETHER,
	// The step that leads into the tap overshoots a little: that is the hip pop.
	{ ...BACHATA_STEP, t: BACHATA_BEAT * 2, style: "cartoon" },
	BACHATA_TAP,
];

/**
 * Salsa basic "on 1" (about 170 bpm): forward break with the left foot, replace, together, pause;
 * back break with the right foot, replace, together, pause. Shoulders turn against the steps
 * and the bent arms swing with them; snappy cartoon timing with a small overshoot.
 */
/**
 * Dembow (about 115 bpm, 8 counts): a knee bounce on every beat with alternating shoulder pops,
 * a pumped arm with a hip pop, then a low bounce with the hands on the knees and a pop back up.
 * Every half beat is a key so the "ch" between beats reads: down on the beat, up on the "and".
 */
const DEMBOW_BEAT = 0.52;
const DEMBOW_HALF = DEMBOW_BEAT / 2;
const dembowDown = (side: 1 | -1): EmoteKey["joints"] => ({
	body: { z: 0.09 * side },
	torso: { z: -0.2 * side, x: 0.16, y: 0.18 * side },
	head: { x: 0.16, z: 0.08 * side },
	armR: side > 0 ? { x: -0.75, z: -0.5 } : { x: -0.25, z: -0.25 },
	armL: side > 0 ? { x: -0.25, z: 0.25 } : { x: -0.75, z: 0.5 },
	legR: { z: -0.12 },
	legL: { z: 0.12 },
});
const dembowUp = (side: 1 | -1): EmoteKey["joints"] => ({
	body: { z: -0.02 * side },
	torso: { z: 0.05 * side, x: -0.04 },
	head: { x: -0.06 },
	armR: { x: -0.4, z: -0.3 },
	armL: { x: -0.4, z: 0.3 },
	legR: { z: -0.12 },
	legL: { z: 0.12 },
});
const DEMBOW_KEYS: EmoteKey[] = [
	// 1-4: bounce on the beat, shoulder pop to alternating sides.
	...([1, -1, 1, -1] as const).flatMap((side, beat): EmoteKey[] => [
		{ t: DEMBOW_BEAT * beat, joints: dembowDown(side), elbowR: 1.75, elbowL: 1.75, kneeR: 0.8, kneeL: 0.8, lift: -0.09, style: "cartoon" },
		{ t: DEMBOW_BEAT * beat + DEMBOW_HALF, joints: dembowUp(side), elbowR: 1.3, elbowL: 1.3, kneeR: 0.1, kneeL: 0.1, lift: 0.03, style: "elastic" },
	]),
	// 5-6: right arm pumped up twice, hips pop to the side, left fist on the hip.
	...[0, 1].flatMap((n): EmoteKey[] => [
		{ t: DEMBOW_BEAT * (4 + n), joints: { body: { z: -0.1 }, torso: { z: 0.16, x: -0.08, y: -0.15 }, head: { x: -0.18, y: -0.2 }, armR: { z: -2.75 }, armL: HIP_L, legR: { z: -0.18 }, legL: { z: 0.08 } }, elbowR: 0.15, elbowL: 1.9, kneeR: 0.35, kneeL: 0.55, lift: -0.035, style: "cartoon" },
		{ t: DEMBOW_BEAT * (4 + n) + DEMBOW_HALF, joints: { body: { z: 0.05 }, torso: { z: -0.04, y: -0.08 }, head: { y: -0.12 }, armR: { z: -2.1, x: -0.3 }, armL: HIP_L, legR: { z: -0.18 }, legL: { z: 0.08 } }, elbowR: 1.1, elbowL: 1.9, kneeR: 0.1, kneeL: 0.2, lift: 0.005, style: "elastic" },
	]),
	// 7: low, hands on the knees, quick double bounce.
	{ t: DEMBOW_BEAT * 6, joints: { torso: { x: 0.55 }, head: { x: -0.35 }, armR: { x: -0.65, z: -0.15 }, armL: { x: -0.65, z: 0.15 }, legR: { x: -0.35, z: -0.2 }, legL: { x: -0.35, z: 0.2 } }, elbowR: 0.5, elbowL: 0.5, kneeR: 0.95, kneeL: 0.95, lift: -0.1, style: "heavy" },
	{ t: DEMBOW_BEAT * 6 + DEMBOW_HALF, joints: { torso: { x: 0.42 }, head: { x: -0.25 }, armR: { x: -0.6, z: -0.15 }, armL: { x: -0.6, z: 0.15 }, legR: { x: -0.25, z: -0.2 }, legL: { x: -0.25, z: 0.2 } }, elbowR: 0.5, elbowL: 0.5, kneeR: 0.6, kneeL: 0.6, lift: -0.065, style: "cartoon" },
	// 8: pop back up with both arms thrown open.
	{ t: DEMBOW_BEAT * 7, joints: { body: { x: -0.05 }, torso: { x: -0.15 }, head: { x: -0.2 }, armR: { z: -1.9, x: 0.2 }, armL: { z: 1.9, x: 0.2 }, legR: { z: -0.15 }, legL: { z: 0.15 } }, elbowR: 0.3, elbowL: 0.3, kneeR: 0.1, kneeL: 0.1, lift: 0.04, style: "elastic" },
	{ t: DEMBOW_BEAT * 7 + DEMBOW_HALF, joints: { torso: { x: 0.05 }, armR: { x: -0.45, z: -0.4 }, armL: { x: -0.45, z: 0.4 }, legR: { z: -0.12 }, legL: { z: 0.12 } }, elbowR: 1.5, elbowL: 1.5, kneeR: 0.4, kneeL: 0.4, lift: -0.03, style: "cartoon" },
];

const SALSA_BEAT = 0.35;
const SALSA_ARMS_A = { armR: { x: -0.45, z: -0.18 }, armL: { x: -0.15, z: 0.22 } };
const SALSA_ARMS_B = { armR: { x: -0.15, z: -0.22 }, armL: { x: -0.45, z: 0.18 } };
const SALSA_ARMS_MID = { armR: { x: -0.3, z: -0.2 }, armL: { x: -0.3, z: 0.2 } };
const SALSA_ELBOWS = { elbowR: 1.55, elbowL: 1.55 };
const SALSA_KEYS: EmoteKey[] = [
	// 1: left foot forward, weight onto it.
	{ t: 0, joints: { legL: { x: -0.5 }, legR: { x: 0.08 }, torso: { y: 0.16 }, body: { z: 0.03 }, head: { y: -0.08 }, ...SALSA_ARMS_A }, ...SALSA_ELBOWS, kneeL: 0.12, kneeR: 0.25, lift: -0.02 },
	// 2: weight back onto the right foot.
	{ t: SALSA_BEAT, joints: { legL: { x: -0.28 }, legR: { x: 0.02 }, torso: { y: 0.06 }, body: { z: -0.03 }, ...SALSA_ARMS_MID }, ...SALSA_ELBOWS, kneeL: 0.08, kneeR: 0.2, lift: -0.01 },
	// 3: left foot back beside the right.
	{ t: SALSA_BEAT * 2, joints: { torso: { y: -0.04 }, body: { z: 0.02 }, ...SALSA_ARMS_MID }, ...SALSA_ELBOWS, kneeL: 0.22, kneeR: 0.22, lift: -0.012 },
	// 4: pause.
	{ t: SALSA_BEAT * 3, joints: { torso: { y: -0.06 }, head: { y: 0.05 }, ...SALSA_ARMS_MID }, ...SALSA_ELBOWS, kneeL: 0.18, kneeR: 0.18, lift: -0.008 },
	// 5: right foot back, weight onto it.
	{ t: SALSA_BEAT * 4, joints: { legR: { x: 0.46 }, legL: { x: -0.08 }, torso: { y: -0.16 }, body: { z: -0.03 }, head: { y: 0.08 }, ...SALSA_ARMS_B }, ...SALSA_ELBOWS, kneeR: 0.4, kneeL: 0.25, lift: -0.02 },
	// 6: weight forward onto the left foot.
	{ t: SALSA_BEAT * 5, joints: { legR: { x: 0.26 }, legL: { x: -0.02 }, torso: { y: -0.06 }, body: { z: 0.03 }, ...SALSA_ARMS_MID }, ...SALSA_ELBOWS, kneeR: 0.3, kneeL: 0.2, lift: -0.01 },
	// 7: right foot back beside the left.
	{ t: SALSA_BEAT * 6, joints: { torso: { y: 0.04 }, body: { z: -0.02 }, ...SALSA_ARMS_MID }, ...SALSA_ELBOWS, kneeL: 0.22, kneeR: 0.22, lift: -0.012 },
	// 8: pause.
	{ t: SALSA_BEAT * 7, joints: { torso: { y: 0.06 }, head: { y: -0.05 }, ...SALSA_ARMS_MID }, ...SALSA_ELBOWS, kneeL: 0.18, kneeR: 0.18, lift: -0.008 },
];

const PENDULO_MID: EmoteKey["joints"] = { armR: { z: -0.45 }, armL: { z: 0.45 }, legR: { z: -0.14 }, legL: { z: 0.14 } };
const PENDULO_KEYS: EmoteKey[] = [
	{ t: 0, joints: { body: { z: 0.18 }, torso: { y: 0.25, z: -0.1 }, head: { z: -0.08 }, armR: { x: -0.55, z: 0.65 }, armL: { x: 0.45, z: 0.55 }, legR: { z: -0.14 }, legL: { z: 0.14 } } },
	{ t: 0.2, joints: PENDULO_MID, kneeR: 0.3, kneeL: 0.3, lift: -0.04 },
	{ t: 0.4, joints: { body: { z: -0.18 }, torso: { y: -0.25, z: 0.1 }, head: { z: 0.08 }, armL: { x: -0.55, z: -0.65 }, armR: { x: 0.45, z: -0.55 }, legR: { z: -0.14 }, legL: { z: 0.14 } } },
	{ t: 0.6, joints: PENDULO_MID, kneeR: 0.3, kneeL: 0.3, lift: -0.04 },
	{ t: 0.8, joints: { body: { z: 0.18 }, torso: { y: -0.2, z: -0.1 }, head: { z: -0.08 }, armR: { x: 0.5, z: 0.65 }, armL: { x: -0.55, z: 0.55 }, legR: { z: -0.14 }, legL: { z: 0.14 } } },
	{ t: 1.0, joints: PENDULO_MID, kneeR: 0.3, kneeL: 0.3, lift: -0.04 },
	{ t: 1.2, joints: { body: { z: -0.18 }, torso: { y: 0.2, z: 0.1 }, head: { z: 0.08 }, armL: { x: 0.5, z: -0.65 }, armR: { x: -0.55, z: -0.55 }, legR: { z: -0.14 }, legL: { z: 0.14 } } },
	{ t: 1.4, joints: PENDULO_MID, kneeR: 0.3, kneeL: 0.3, lift: -0.04 },
];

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
		id: "bachata",
		name: "Bachata",
		icon: "i:heart",
		duration: BACHATA_BEAT * 8,
		loop: true,
		style: "smooth",
		styleParams: { overshoot: 0.7 },
		keys: [...BACHATA_HALF, ...BACHATA_HALF.map((key, i) => mirrored(key, BACHATA_BEAT * (4 + i), true))],
	},
	{
		id: "salsa",
		name: "Salsa",
		icon: "i:fire",
		duration: SALSA_BEAT * 8,
		loop: true,
		style: "cartoon",
		styleParams: { overshoot: 0.45 },
		keys: SALSA_KEYS,
	},
	{
		id: "dembow",
		name: "Dembow",
		icon: "i:bolt",
		duration: DEMBOW_BEAT * 8,
		loop: true,
		style: "cartoon",
		styleParams: { overshoot: 0.9, bounces: 2 },
		keys: DEMBOW_KEYS,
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
	{
		id: "diagonal",
		name: "Golpe diagonal",
		icon: "i:bolt",
		duration: 1.8,
		loop: false,
		style: "cartoon",
		styleParams: { overshoot: 1.5 },
		keys: [
			{ t: 0, joints: {} },
			{ t: 0.25, joints: { torso: { y: 0.35, x: 0.1 }, head: { y: -0.2 }, armR: { x: 0.4, z: -0.4 }, armL: { x: 0.3, z: 0.4 } }, elbowR: 0.6, elbowL: 0.6, kneeR: 0.35, kneeL: 0.35, lift: -0.04 },
			{ t: 0.55, joints: { torso: { y: 0.35, x: 0.15, z: 0.12 }, head: { x: 0.55, y: 0.35, z: 0.25 }, armR: { x: 0, z: -2.35 }, armL: { x: -1.45, z: -0.65 }, legR: { z: -0.18 }, legL: { z: 0.18 } }, elbowR: 0.05, elbowL: 2.1, kneeR: 0.25, kneeL: 0.15, lift: -0.02, style: "smooth" },
			{ t: 1.35, joints: { torso: { y: 0.35, x: 0.18, z: 0.12 }, head: { x: 0.58, y: 0.35, z: 0.25 }, armR: { x: 0, z: -2.35 }, armL: { x: -1.45, z: -0.65 }, legR: { z: -0.18 }, legL: { z: 0.18 } }, elbowR: 0.05, elbowL: 2.1, kneeR: 0.25, kneeL: 0.15, lift: -0.02 },
			{ t: 1.8, joints: {} },
		],
		camera: {
			anchor: "follow",
			keys: [
				{ t: 0, pos: [0, 0.8, 2.6], target: [0, 0.75, 0], fov: 48 },
				{ t: 0.55, pos: [-0.8, 0.85, 2.8], target: [0, 0.8, 0], fov: 46, ease: "fast" },
				{ t: 1.35, pos: [-0.8, 0.85, 2.8], target: [0, 0.8, 0], fov: 46, ease: "slow" },
				{ t: 1.8, pos: [0, 0.9, 2.5], target: [0, 0.75, 0], fov: 50, ease: "smooth" },
			],
		},
	},
	{
		id: "dominio",
		name: "Dominio absoluto",
		icon: "i:tpose",
		duration: 3,
		loop: true,
		style: "heavy",
		styleParams: { weight: 0.4 },
		keys: [
			{ t: 0, joints: { armR: { z: -1.57 }, armL: { z: 1.57 }, torso: { x: -0.05 }, head: { x: -0.08 } }, lift: 0.06 },
			{ t: 1.5, joints: { armR: { z: -1.57 }, armL: { z: 1.57 }, torso: { x: -0.08 }, head: { x: -0.12 } }, lift: 0.18 },
			{ t: 3, joints: { armR: { z: -1.57 }, armL: { z: 1.57 }, torso: { x: -0.05 }, head: { x: -0.08 } }, lift: 0.06 },
		],
		camera: {
			anchor: "follow",
			orbit: 12,
			keys: [
				{ t: 0, pos: [0, 0.75, 2.8], target: [0, 0.85, 0], fov: 46 },
				{ t: 1.5, pos: [0, 0.75, 2.8], target: [0, 0.85, 0], fov: 46, ease: "slow" },
				{ t: 3, pos: [0, 0.75, 2.8], target: [0, 0.85, 0], fov: 46, ease: "slow" },
			],
		},
	},
	{
		id: "pendulo",
		name: "Péndulo frenético",
		icon: "i:music",
		duration: 1.6,
		loop: true,
		style: "elastic",
		styleParams: { bounces: 2 },
		keys: PENDULO_KEYS,
		camera: {
			anchor: "follow",
			orbit: -10,
			keys: [
				{ t: 0, pos: [0, 0.8, 2.9], target: [0, 0.7, 0], fov: 48 },
				{ t: 0.8, pos: [0, 0.8, 2.9], target: [0, 0.7, 0], fov: 48, ease: "cut" },
			],
		},
	},
	{
		id: "esquiva",
		name: "Esquiva imposible",
		icon: "i:target",
		duration: 3.4,
		loop: false,
		style: "heavy",
		styleParams: { overshoot: 1.2, weight: 1.2 },
		keys: [
			{ t: 0, joints: {}, style: "cartoon" },
			{ t: 0.45, joints: { torso: { x: -0.95 }, head: { x: 0.35 }, armR: { x: -0.3, z: -1.45 }, armL: { x: -0.3, z: 1.45 }, legR: { x: -0.55, z: -0.15 }, legL: { x: -0.55, z: 0.15 } }, elbowR: 0.35, elbowL: 0.35, kneeR: 1.35, kneeL: 1.35, lift: -0.28, style: "heavy" },
			{ t: 1.45, joints: { torso: { x: -1.02, z: 0.06 }, head: { x: 0.35, y: 0.15 }, armR: { x: -0.55, z: -1.75 }, armL: { x: 0.15, z: 1.65 }, legR: { x: -0.58, z: -0.15 }, legL: { x: -0.58, z: 0.15 } }, elbowR: 0.45, elbowL: 0.25, kneeR: 1.4, kneeL: 1.4, lift: -0.3, style: "heavy" },
			{ t: 2.5, joints: { torso: { x: -0.92, z: -0.05 }, head: { x: 0.35, y: -0.12 }, armR: { x: 0.1, z: -1.6 }, armL: { x: -0.5, z: 1.75 }, legR: { x: -0.55, z: -0.15 }, legL: { x: -0.55, z: 0.15 } }, elbowR: 0.25, elbowL: 0.45, kneeR: 1.35, kneeL: 1.35, lift: -0.27, style: "smooth" },
			{ t: 3.4, joints: {} },
		],
		camera: {
			anchor: "follow",
			orbit: 12,
			keys: [
				{ t: 0, pos: [0, 0.8, 2.4], target: [0, 0.7, 0], fov: 48 },
				{ t: 0.55, pos: [2.3, 0.75, 1.6], target: [0, 0.6, 0], fov: 46, ease: "custom", curve: [0.1, 0.9, 0.2, 1] },
				{ t: 2.6, pos: [2.3, 0.75, 1.6], target: [0, 0.6, 0], fov: 46, ease: "slow" },
				{ t: 3.4, pos: [0, 0.85, 2.4], target: [0, 0.75, 0], fov: 48, ease: "smooth" },
			],
		},
	},
	{
		id: "palma",
		name: "No puede ser",
		icon: "i:sad",
		duration: 2.4,
		loop: false,
		style: "heavy",
		styleParams: { weight: 1.4 },
		keys: [
			{ t: 0, joints: {} },
			{ t: 0.65, joints: { armR: { x: -1.55, z: 0.45 }, armL: { x: 0.08, z: 0.12 }, head: { x: 0.35 }, torso: { x: 0.14 } }, elbowR: 2.0, elbowL: 0.2, lift: -0.03 },
			{ t: 1.1, joints: { armR: { x: -1.55, z: 0.45 }, armL: { x: 0.08, z: 0.12 }, head: { x: 0.36, y: 0.22 }, torso: { x: 0.15 } }, elbowR: 2.0, elbowL: 0.2, lift: -0.03 },
			{ t: 1.4, joints: { armR: { x: -1.55, z: 0.45 }, armL: { x: 0.08, z: 0.12 }, head: { x: 0.36, y: -0.22 }, torso: { x: 0.15 } }, elbowR: 2.0, elbowL: 0.2, lift: -0.03 },
			{ t: 1.7, joints: { armR: { x: -1.55, z: 0.45 }, armL: { x: 0.08, z: 0.12 }, head: { x: 0.34, y: 0.16 }, torso: { x: 0.12 } }, elbowR: 2.0, elbowL: 0.2, lift: -0.02, style: "smooth" },
			{ t: 2.4, joints: {} },
		],
		camera: {
			anchor: "follow",
			keys: [
				{ t: 0, pos: [0, 0.9, 2.4], target: [0, 0.85, 0], fov: 48 },
				{ t: 0.7, pos: [0.35, 0.9, 2.4], target: [0, 0.8, 0], fov: 44, ease: "slow" },
				{ t: 1.8, pos: [0.35, 0.9, 2.4], target: [0, 0.8, 0], fov: 44, ease: "slow" },
				{ t: 2.4, pos: [0, 0.9, 2.4], target: [0, 0.85, 0], fov: 48, ease: "smooth" },
			],
		},
	},
	{
		id: "sin_mirar",
		name: "Sin mirar atrás",
		icon: "i:fire",
		duration: 3.6,
		loop: false,
		style: "heavy",
		styleParams: { weight: 1.1 },
		keys: [
			{ t: 0, joints: {}, style: "smooth" },
			{ t: 0.4, joints: { body: { y: 3.14 }, torso: { x: -0.06 }, head: { x: -0.1 } }, style: "heavy" },
			{ t: 0.85, joints: { body: { y: 3.14, z: 0.04 }, torso: { x: -0.08, y: 0.2 }, head: { x: -0.12 }, legL: { x: -0.65 }, legR: { x: 0.45 }, armR: { x: -0.6, z: -0.15 }, armL: { x: 0.45, z: 0.15 } }, elbowR: 0.35, elbowL: 0.25, kneeL: 0.2, kneeR: 0.45, lift: -0.02, style: "heavy" },
			{ t: 1.6, joints: { body: { y: 3.14, z: -0.04 }, torso: { x: -0.08, y: -0.2 }, head: { x: -0.14 }, legR: { x: -0.65 }, legL: { x: 0.45 }, armL: { x: -0.6, z: 0.15 }, armR: { x: 0.45, z: -0.15 } }, elbowR: 0.25, elbowL: 0.35, kneeR: 0.2, kneeL: 0.45, lift: -0.02, style: "heavy" },
			{ t: 2.35, joints: { body: { y: 3.14, z: 0.04 }, torso: { x: -0.08, y: 0.2 }, head: { x: -0.14 }, legL: { x: -0.65 }, legR: { x: 0.45 }, armR: { x: -0.6, z: -0.15 }, armL: { x: 0.45, z: 0.15 } }, elbowR: 0.35, elbowL: 0.25, kneeL: 0.2, kneeR: 0.45, lift: -0.02, style: "heavy" },
			{ t: 3.1, joints: { body: { y: 3.14 }, torso: { x: -0.08 }, head: { x: -0.12 }, armR: { z: -0.18 }, armL: { z: 0.18 } }, style: "smooth" },
			{ t: 3.6, joints: {} },
		],
		camera: {
			anchor: "start",
			keys: [
				{ t: 0, pos: [0, 0.7, -3.2], target: [0, 0.75, 0], fov: 55 },
				{ t: 0.6, pos: [0.4, 0.6, -3.8], target: [0, 0.75, 0], fov: 42, ease: "slow" },
				{ t: 3.2, pos: [0.4, 0.6, -3.8], target: [0, 0.75, 0], fov: 42, ease: "slow" },
				{ t: 3.6, pos: [0, 0.75, -3.2], target: [0, 0.75, 0], fov: 52, ease: "smooth" },
			],
		},
	},
	{
		id: "actitud",
		name: "Actitud pro",
		icon: "i:cool",
		duration: 2.6,
		loop: false,
		style: "cartoon",
		styleParams: { overshoot: 1.1 },
		keys: [
			{ t: 0, joints: {} },
			{ t: 0.55, joints: { body: { y: 0.45 }, torso: { x: -0.06 }, head: { x: -0.05, y: -0.35 }, armR: { x: -1.5, z: 0.45 }, armL: HIP_L, legR: { z: -0.14 }, legL: { z: 0.14 } }, elbowR: 2.05, elbowL: 1.9, style: "smooth" },
			{ t: 1.25, joints: { body: { y: 0.45 }, torso: { x: -0.08 }, head: { x: -0.12, y: -0.38 }, armR: { x: -1.5, z: 0.45 }, armL: HIP_L, legR: { z: -0.14 }, legL: { z: 0.14 } }, elbowR: 2.05, elbowL: 1.9, style: "smooth" },
			{ t: 1.55, joints: { body: { y: 0.45 }, torso: { x: -0.1 }, head: { x: -0.24, y: -0.4 }, armR: { x: -0.25, z: -0.35 }, armL: HIP_L, legR: { z: -0.16 }, legL: { z: 0.16 } }, elbowR: 0.4, elbowL: 1.9, lift: 0.02, style: "smooth" },
			{ t: 2.1, joints: { body: { y: 0.45 }, torso: { x: -0.09 }, head: { x: -0.22, y: -0.4 }, armR: { x: -0.25, z: -0.35 }, armL: HIP_L, legR: { z: -0.16 }, legL: { z: 0.16 } }, elbowR: 0.4, elbowL: 1.9, lift: 0.01, style: "smooth" },
			{ t: 2.6, joints: {} },
		],
		camera: {
			anchor: "follow",
			keys: [
				{ t: 0, pos: [0.6, 0.85, 2.5], target: [0, 0.8, 0], fov: 48 },
				{ t: 0.6, pos: [0.55, 0.85, 2.5], target: [0, 0.78, 0], fov: 44, ease: "fast" },
				{ t: 2.0, pos: [0.55, 0.85, 2.5], target: [0, 0.78, 0], fov: 44, ease: "slow" },
				{ t: 2.6, pos: [0.6, 0.85, 2.5], target: [0, 0.8, 0], fov: 48, ease: "smooth" },
			],
		},
	},
	{
		id: "aterrizaje",
		name: "Aterrizaje épico",
		icon: "i:rocket",
		duration: 3.2,
		loop: false,
		style: "heavy",
		styleParams: { overshoot: 1.3, bounces: 2, weight: 1.3 },
		keys: [
			{ t: 0, joints: {}, style: "cartoon" },
			{ t: 0.45, joints: { legR: { x: -1.1 }, legL: { x: -0.85 }, torso: { x: 0.25 }, head: { x: 0.2 }, armR: { x: -0.7, z: -0.5 }, armL: { x: 0.4, z: 0.8 } }, elbowR: 0.9, elbowL: 0.6, kneeR: 1.9, kneeL: 1.7, lift: 0.85, style: "heavy" },
			{ t: 0.85, joints: { legR: { x: -0.95, z: -0.2 }, legL: { x: 0.45, z: 0.25 }, torso: { x: 0.85, y: 0.25 }, head: { x: 0.35 }, armR: { x: -0.95, z: 0.15 }, armL: { x: 0.75, z: 0.95 } }, elbowR: 0.05, elbowL: 0.4, kneeR: 1.7, kneeL: 1.7, lift: -0.28, style: "heavy" },
			{ t: 1.9, joints: { legR: { x: -0.95, z: -0.2 }, legL: { x: 0.45, z: 0.25 }, torso: { x: 0.85, y: 0.2 }, head: { x: -0.3 }, armR: { x: -0.95, z: 0.15 }, armL: { x: 0.7, z: 0.9 } }, elbowR: 0.05, elbowL: 0.4, kneeR: 1.7, kneeL: 1.7, lift: -0.28, style: "elastic" },
			{ t: 2.5, joints: { torso: { x: -0.1 }, head: { x: -0.18 }, armR: { z: -0.35 }, armL: { z: 0.35 }, legR: { z: -0.18 }, legL: { z: 0.18 } }, elbowR: 0.25, elbowL: 0.25, lift: 0.02, style: "smooth" },
			{ t: 3.2, joints: {} },
		],
		camera: {
			anchor: "follow",
			orbit: 10,
			keys: [
				{ t: 0, pos: [0.8, 1.6, 2.2], target: [0, 0.7, 0], fov: 52 },
				{ t: 0.45, pos: [0.8, 2.2, 2.0], target: [0, 1.1, 0], fov: 58, ease: "fast" },
				{ t: 0.85, pos: [1.3, 0.45, 2.3], target: [0, 0.45, 0], fov: 44, ease: "cut" },
				{ t: 1.9, pos: [1.3, 0.45, 2.3], target: [0, 0.45, 0], fov: 44, ease: "slow" },
				{ t: 2.5, pos: [0.5, 0.95, 2.3], target: [0, 0.8, 0], fov: 44, ease: "slow" },
				{ t: 3.2, pos: [0, 0.85, 2.5], target: [0, 0.75, 0], fov: 48, ease: "smooth" },
			],
		},
	},
];

export const EMOTE_LIBRARY: EmoteClip[] = BUILTIN_CLIPS.map((clip) => ({ ...clip, builtin: true }));

/** The emotes the wheel shows by default when a map does not configure its own wheel. */
export const DEFAULT_WHEEL_IDS = ["wave", "clap", "bounce", "robot", "laugh", "point", "bachata", "salsa", "dembow"];

export function getEmote(id: string | null | undefined): EmoteClip | undefined {
	if (!id) return undefined;
	return EMOTE_LIBRARY.find((clip) => clip.id === id);
}
