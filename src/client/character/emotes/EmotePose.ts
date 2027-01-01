import * as THREE from "three";
import { LimbBender } from "../models/bending/LimbBender";
import type { EmoteBend, EmoteClip, EmoteJoint, EmoteKey, EmoteStyle } from "./emote.types";
import { EMOTE_BENDS, EMOTE_JOINTS } from "./emote.types";
import { HEAVY_LAG, resolveStyleParams, styleEase } from "./EmoteStyles";

export const AXES = ["x", "y", "z"] as const;
export type Axis = (typeof AXES)[number];

/** A sampled pose: only the joints/axes the clip animates are present. */
export interface EmotePose {
	joints: Partial<Record<EmoteJoint, Partial<Record<Axis, number>>>>;
	lift?: number;
	bends: Partial<Record<EmoteBend, number>>;
}

/** Which joint axes, bends and lift a clip touches at all (anything else is left to the base animation). */
export interface EmoteUsage {
	axes: Map<EmoteJoint, Axis[]>;
	lift: boolean;
	bends: EmoteBend[];
}

export function clipUsage(clip: EmoteClip): EmoteUsage {
	const axes = new Map<EmoteJoint, Axis[]>();
	for (const joint of EMOTE_JOINTS) {
		const used = AXES.filter((axis) => clip.keys.some((key) => key.joints[joint]?.[axis] !== undefined));
		if (used.length) axes.set(joint, used);
	}
	return {
		axes,
		lift: clip.keys.some((key) => key.lift !== undefined),
		bends: EMOTE_BENDS.filter((bend) => clip.keys.some((key) => key[bend] !== undefined)),
	};
}

/** Sorted copy of the clip keys (the player and the studio both rely on time order). */
export function sortedKeys(clip: EmoteClip): EmoteKey[] {
	return [...clip.keys].sort((a, b) => a.t - b.t);
}

interface Segment {
	a: EmoteKey;
	b: EmoteKey;
	/** Raw 0..1 progress inside the segment. */
	u: number;
	/** Segment start time (in clip time) and its length. */
	start: number;
	span: number;
}

function findSegment(clip: EmoteClip, keys: EmoteKey[], t: number): Segment {
	const first = keys[0];
	const last = keys[keys.length - 1];
	if (keys.length === 1) return { a: first, b: first, u: 0, start: first.t, span: 0 };

	if (clip.loop) {
		const d = Math.max(clip.duration, last.t + 0.001);
		t = ((t % d) + d) % d;
		if (t < first.t || t >= last.t) {
			// Wrap segment: last key back to the first one.
			const span = d - last.t + first.t;
			const into = t >= last.t ? t - last.t : d - last.t + t;
			return { a: last, b: first, u: span > 0 ? into / span : 1, start: t >= last.t ? last.t : last.t - d, span };
		}
	} else {
		if (t <= first.t) return { a: first, b: first, u: 0, start: first.t, span: 0 };
		if (t >= last.t) return { a: last, b: last, u: 0, start: last.t, span: 0 };
	}

	for (let i = 0; i < keys.length - 1; i++) {
		const a = keys[i];
		const b = keys[i + 1];
		if (t >= a.t && t < b.t) {
			const span = b.t - a.t;
			return { a, b, u: span > 0 ? (t - a.t) / span : 1, start: a.t, span };
		}
	}
	return { a: last, b: last, u: 0, start: last.t, span: 0 };
}

/** Eased progress for a segment, honoring per-pose styles and stop-motion frame holds. */
function easedSegment(clip: EmoteClip, keys: EmoteKey[], t: number, styleOverride?: EmoteStyle): Segment & { e: number; style: EmoteStyle } {
	const seg = findSegment(clip, keys, t);
	const style = styleOverride || seg.a.style || clip.style;
	const params = resolveStyleParams(clip.styleParams);
	let u = seg.u;
	if (style === "stopmotion" && seg.span > 0) {
		const local = u * seg.span;
		const step = 1 / Math.max(1, params.fps);
		u = Math.min(1, (Math.floor(local / step) * step) / seg.span);
	}
	return { ...seg, style, e: styleEase(style, u, params) };
}

/**
 * Samples the clip at time `t` (seconds, already multiplied by speed).
 * Heavy style makes arms and head lag behind the body.
 */
export function samplePose(clip: EmoteClip, keys: EmoteKey[], usage: EmoteUsage, t: number, styleOverride?: EmoteStyle): EmotePose {
	const pose: EmotePose = { joints: {}, bends: {} };
	if (!keys.length) return pose;
	const params = resolveStyleParams(clip.styleParams);
	const base = easedSegment(clip, keys, t, styleOverride);

	for (const [joint, axes] of usage.axes) {
		let seg = base;
		const lag = (HEAVY_LAG[joint] || 0) * params.weight;
		// Follow-through: arms and head trail behind on heavy segments (clip style, wheel override or per-pose style).
		if (lag > 0 && base.style === "heavy") {
			const lagT = clip.loop ? t - lag : Math.max(0, t - lag);
			seg = easedSegment(clip, keys, lagT, styleOverride);
		}
		const out: Partial<Record<Axis, number>> = {};
		for (const axis of axes) {
			const from = seg.a.joints[joint]?.[axis] ?? 0;
			const to = seg.b.joints[joint]?.[axis] ?? 0;
			out[axis] = from + (to - from) * seg.e;
		}
		pose.joints[joint] = out;
	}
	if (usage.lift) pose.lift = (base.a.lift ?? 0) + ((base.b.lift ?? 0) - (base.a.lift ?? 0)) * base.e;
	for (const bend of usage.bends) {
		pose.bends[bend] = (base.a[bend] ?? 0) + ((base.b[bend] ?? 0) - (base.a[bend] ?? 0)) * base.e;
	}
	return pose;
}

// ---------------------------------------------------------------------------
// Applying a pose to PolygonModelSkin
// ---------------------------------------------------------------------------

export const PIXEL = (1 / 16) * 0.9;
/** The torso group pivots at the feet; rotations keep the hips in place like RiderPose does. */
export const HIP = new THREE.Vector3(0, 0.625, 0);

/** PolygonModelSkin group for each physical joint (the +Z-facing skin's physical right is its -X "left" group). */
export function jointGroup(skin: any, joint: EmoteJoint): THREE.Object3D | null {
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

export function bendGroup(skin: any, bend: EmoteBend): THREE.Object3D | null {
	switch (bend) {
		case "elbowR": return skin.leftArmGroup;
		case "elbowL": return skin.rightArmGroup;
		case "kneeR": return skin.leftLegGroup;
		case "kneeL": return skin.rightLegGroup;
	}
}

export const isArmBend = (bend: EmoteBend) => bend === "elbowR" || bend === "elbowL";

/**
 * Folds a limb mesh at its middle joint. Same vertex layout and cache as LimbBender ("joint"),
 * but it also folds in the negative direction, which elbows need to bend forward.
 */
export function foldLimb(mesh: THREE.Mesh, angle: number) {
	if (!mesh?.geometry) return;
	if (Math.abs(angle) < 0.001) {
		LimbBender.bend(mesh, "none", 0);
		return;
	}
	const geometry = mesh.geometry;
	const posAttr = geometry.attributes.position as THREE.BufferAttribute;
	if (!geometry.userData.originalPositions) {
		geometry.userData.originalPositions = new Float32Array(posAttr.array);
		geometry.userData.isBended = false;
	}
	const original = geometry.userData.originalPositions as Float32Array;
	const current = posAttr.array as Float32Array;
	for (let i = 0; i < original.length; i += 3) {
		const y0 = original[i + 1];
		const z0 = original[i + 2];
		let phi = 0;
		if (y0 < -1) phi = angle;
		else if (y0 < 1) phi = angle * ((1 - y0) / 2);
		const cos = Math.cos(phi);
		const sin = Math.sin(phi);
		current[i] = original[i];
		current[i + 1] = y0 * cos - z0 * sin;
		current[i + 2] = y0 * sin + z0 * cos;
	}
	posAttr.needsUpdate = true;
	geometry.userData.isBended = true;
	geometry.computeVertexNormals();
}

/** Bends the limb and its outer skin layer (never an equipped item's mesh). Arms fold forward, legs backward. */
export function bendLimb(skin: any, bend: EmoteBend, amount: number) {
	const group = bendGroup(skin, bend);
	if (!group) return;
	const angle = isArmBend(bend) ? -amount : amount;
	// The combat grip follows an articulated wrist. Use the same two-segment
	// bend as limbTip while this layer drives the skin, preserving the role setting.
	const jelly = skin.limbBending === "jelly" && !skin.motion?.frame;
	group.children.slice(0, 2).forEach((child) => {
		if (!(child instanceof THREE.Mesh)) return;
		if (jelly) LimbBender.bend(child, "jelly", angle);
		else foldLimb(child, angle);
	});
}

/**
 * Writes `pose` over whatever the joints hold now, blended by `w` (0..1).
 * The caller is responsible for restoring the base pose next frame.
 */
export function writePose(skin: any, pose: EmotePose, w: number) {
	for (const joint of EMOTE_JOINTS) {
		const values = pose.joints[joint];
		if (!values) continue;
		const node = jointGroup(skin, joint);
		if (!node) continue;
		for (const axis of AXES) {
			const v = values[axis];
			if (v !== undefined) node.rotation[axis] = THREE.MathUtils.lerp(node.rotation[axis], v, w);
		}
		if (joint === "torso" && (values.x !== undefined || values.z !== undefined)) {
			const q = new THREE.Quaternion().setFromEuler(node.rotation);
			node.position.copy(HIP).sub(HIP.clone().applyQuaternion(q));
		}
	}
	if (pose.lift !== undefined && skin.pivotGroup) skin.pivotGroup.position.y += pose.lift * w;
	for (const bend of EMOTE_BENDS) {
		const amount = pose.bends[bend];
		if (amount !== undefined) bendLimb(skin, bend, amount * w);
	}
}

// ---------------------------------------------------------------------------
// Posing helpers for the studio
// ---------------------------------------------------------------------------

/** Lengths (shoulder/hip to joint, joint to tip) of the skin's limbs, in group space. */
export const LIMB = {
	arm: { a: 4 * PIXEL, b: 6 * PIXEL },
	leg: { a: 6 * PIXEL, b: 6 * PIXEL },
};

/** Tip of a limb (hand or foot) in the limb group's own space, for a given fold amount. */
export function limbTip(isArm: boolean, amount: number, out = new THREE.Vector3()): THREE.Vector3 {
	const { a, b } = isArm ? LIMB.arm : LIMB.leg;
	const phi = isArm ? -amount : amount;
	return out.set(0, -a - b * Math.cos(phi), -b * Math.sin(phi));
}

/**
 * Two-segment IK for a limb: returns the group rotation and fold that put the tip on `targetParent`
 * (a point in the limb group's parent space).
 */
export function solveLimb(group: THREE.Object3D, isArm: boolean, targetParent: THREE.Vector3, lengths = isArm ? LIMB.arm : LIMB.leg): { rotation: THREE.Euler; amount: number } {
	const { a, b } = lengths;
	const toTarget = targetParent.clone().sub(group.position);
	const dist = THREE.MathUtils.clamp(toTarget.length(), Math.abs(a - b) + 0.01, a + b);
	const cosPhi = THREE.MathUtils.clamp((dist * dist - a * a - b * b) / (2 * a * b), -1, 1);
	const amount = Math.min(2.5, Math.acos(cosPhi));
	const phi = isArm ? -amount : amount;
	const tip = new THREE.Vector3(0, -a-b*Math.cos(phi), -b*Math.sin(phi)).normalize();
	const dir = toTarget.lengthSq() > 1e-8 ? toTarget.normalize() : new THREE.Vector3(0, -1, 0);
	const q = new THREE.Quaternion().setFromUnitVectors(tip, dir);
	return { rotation: new THREE.Euler().setFromQuaternion(q, "XYZ"), amount };
}

/** Rotation that turns `restDir` (in joint space) toward `targetDir` (in parent space), keeping an existing twist about Y. */
export function aimJoint(restDir: THREE.Vector3, targetDir: THREE.Vector3, keepTwistY = 0): THREE.Euler {
	const q = new THREE.Quaternion().setFromUnitVectors(restDir.clone().normalize(), targetDir.clone().normalize());
	if (keepTwistY) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), keepTwistY));
	return new THREE.Euler().setFromQuaternion(q, "XYZ");
}

const MIRROR_JOINT: Record<EmoteJoint, EmoteJoint> = { head: "head", torso: "torso", body: "body", armR: "armL", armL: "armR", legR: "legL", legL: "legR" };
const MIRROR_BEND: Record<EmoteBend, EmoteBend> = { elbowR: "elbowL", elbowL: "elbowR", kneeR: "kneeL", kneeL: "kneeR" };

/** Left/right mirror of a pose: sides swap and Y/Z rotations flip sign. */
export function mirrorKey(key: EmoteKey): EmoteKey {
	const joints: EmoteKey["joints"] = {};
	for (const joint of EMOTE_JOINTS) {
		const rot = key.joints[joint];
		if (!rot) continue;
		const out: Partial<Record<Axis, number>> = {};
		if (rot.x !== undefined) out.x = rot.x;
		if (rot.y !== undefined) out.y = -rot.y;
		if (rot.z !== undefined) out.z = -rot.z;
		joints[MIRROR_JOINT[joint]] = out;
	}
	const next: EmoteKey = { ...key, joints };
	for (const bend of EMOTE_BENDS) delete next[bend];
	for (const bend of EMOTE_BENDS) {
		if (key[bend] !== undefined) next[MIRROR_BEND[bend]] = key[bend];
	}
	return next;
}
