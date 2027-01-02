import * as THREE from "three";
import type { EmoteJoint } from "./emote.types";
import { LIMB, limbTip, type EmotePose } from "./EmotePose";

/**
 * Plays emotes on a skinned GLB character (Mixamo, VRM, Blender "upper_arm.L" style rigs...).
 *
 * Emote poses are authored on the block character (PolygonModelSkin). Instead of copying joint angles,
 * which mean different things on every rig, this retargets by direction:
 * - head, torso and body turn by the same rotation they have on the block character;
 * - each upper arm / thigh is aimed where the block character's upper arm / thigh points,
 *   and each forearm / shin where its lower half points (elbow and knee bends included).
 * Everything is measured in a "character frame" (right, up, back) built from the rig itself,
 * so it does not matter which way the GLB faces or how its bones are oriented.
 */

type Side = "R" | "L";
interface LimbBones {
	upper: THREE.Object3D;
	lower: THREE.Object3D;
	end: THREE.Object3D;
}

/** Block character frame: it faces +Z, so its right is -X (see jointGroup in EmotePose). */
const POLY_BASIS = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
/** Block character hip height (legs are 12 px of 0.05625). */
const POLY_HIP_HEIGHT = 12 * (1 / 16) * 0.9;
const ELBOW_ARM = new THREE.Vector3(0, -LIMB.arm.a, 0);
const ELBOW_LEG = new THREE.Vector3(0, -LIMB.leg.a, 0);
const IDENTITY = new THREE.Quaternion();

export class GLBEmoteRig {
	readonly ok: boolean;
	private root: THREE.Object3D;
	private hips: THREE.Object3D | null = null;
	private spine: THREE.Object3D | null = null;
	private head: THREE.Object3D | null = null;
	private arms: Partial<Record<Side, LimbBones>> = {};
	private legs: Partial<Record<Side, LimbBones>> = {};
	/** Block-character space → GLB root space. */
	private toRoot = new THREE.Quaternion();
	private liftScale = 1;
	private saved: { node: THREE.Object3D; quaternion: THREE.Quaternion; position: THREE.Vector3 }[] = [];

	// Scratch objects, reused every frame.
	private qWorld = new THREE.Quaternion();
	private qA = new THREE.Quaternion();
	private qB = new THREE.Quaternion();
	private qC = new THREE.Quaternion();
	private vA = new THREE.Vector3();
	private vB = new THREE.Vector3();
	private vC = new THREE.Vector3();
	private euler = new THREE.Euler(0, 0, 0, "XYZ");

	constructor(root: THREE.Object3D) {
		this.root = root;
		this.findBones();
		this.ok = !!(this.hips && (this.arms.R || this.arms.L || this.legs.R || this.legs.L));
		if (this.ok) this.measureFrame();
	}

	get rightHand() {
		return this.arms.R?.end;
	}

	get leftHand() {
		return this.arms.L?.end;
	}

	handFrame(out: THREE.Quaternion) {
		return this.root.getWorldQuaternion(out).multiply(this.toRoot);
	}

	/** Two-bone IK in world coordinates, using the actual rig's upper and lower arm lengths. */
	reachHand(side: Side, target: THREE.Vector3, fromShoulder = false) {
		const arm = this.arms[side];
		if (!arm) return;
		const frame = this.handFrame(this.qWorld);
		const shoulder = arm.upper.getWorldPosition(this.vA);
		const elbow = arm.lower.getWorldPosition(this.vB);
		const a = shoulder.distanceTo(elbow), b = elbow.distanceTo(arm.end.getWorldPosition(this.vC));
		if (Math.min(a, b) < 1e-5) return;
		const axis = this.vC.copy(target);
		if (fromShoulder) axis.applyQuaternion(frame).multiplyScalar((a+b) / .5);
		else axis.sub(shoulder);
		const distance = THREE.MathUtils.clamp(axis.length(), Math.abs(a-b)+1e-6, a+b);
		if (axis.lengthSq() < 1e-10) return;
		axis.normalize();
		const along = (a*a - b*b + distance*distance) / (2*distance);
		const upper = elbow.set(side === "R" ? -1 : 1, -.85, -.25).applyQuaternion(frame);
		upper.addScaledVector(axis, -upper.dot(axis)).normalize()
			.multiplyScalar(Math.sqrt(Math.max(0, a*a - along*along))).addScaledVector(axis, along);
		const lower = axis.multiplyScalar(distance).sub(upper).normalize();
		this.aim(arm.upper, arm.lower, upper.normalize(), 1);
		this.aim(arm.lower, arm.end, lower, 1);
	}

	/** Call before the mixer runs: puts back the bones this rig moved last frame. */
	restore() {
		for (const entry of this.saved) {
			entry.node.quaternion.copy(entry.quaternion);
			entry.node.position.copy(entry.position);
		}
		this.saved.length = 0;
	}

	/** Call after the mixer wrote this frame's pose. `w` is the emote's blend weight (0..1). */
	apply(pose: EmotePose, w: number) {
		if (!this.ok || w <= 0) return;
		this.root.updateMatrixWorld(true);
		this.root.getWorldQuaternion(this.qWorld).multiply(this.toRoot); // block space → world

		const body = this.jointQuat(pose, "body", new THREE.Quaternion());
		const torso = this.jointQuat(pose, "torso", new THREE.Quaternion());
		const head = this.jointQuat(pose, "head", new THREE.Quaternion());
		const bodyTorso = body.clone().multiply(torso);

		if (pose.joints.body && this.hips) this.turn(this.hips, body, w);
		if (pose.lift !== undefined && this.hips) this.lift(this.hips, pose.lift * w);
		// Children already carry the parent's turn: add only what is new at each level.
		if (pose.joints.torso && this.spine) this.turn(this.spine, conjugate(torso, body), w);
		if (pose.joints.head && this.head) this.turn(this.head, conjugate(head, bodyTorso), w);

		this.limb(pose, "armR", "R", true, bodyTorso, pose.bends.elbowR, w);
		this.limb(pose, "armL", "L", true, bodyTorso, pose.bends.elbowL, w);
		this.limb(pose, "legR", "R", false, body, pose.bends.kneeR, w);
		this.limb(pose, "legL", "L", false, body, pose.bends.kneeL, w);
	}

	// ---------------------------------------------------------------------
	// Posing
	// ---------------------------------------------------------------------

	private jointQuat(pose: EmotePose, joint: EmoteJoint, out: THREE.Quaternion): THREE.Quaternion {
		const v = pose.joints[joint];
		if (!v) return out.identity();
		this.euler.set(v.x ?? 0, v.y ?? 0, v.z ?? 0, "XYZ");
		return out.setFromEuler(this.euler);
	}

	/** Turns `bone` by a block-space rotation, blended by `w`. */
	private turn(bone: THREE.Object3D, blockRotation: THREE.Quaternion, w: number) {
		// World rotation = qWorld · R · qWorld⁻¹
		const delta = this.qA.copy(this.qWorld).multiply(blockRotation).multiply(this.qB.copy(this.qWorld).invert());
		this.rotateWorld(bone, this.blend(delta, w));
	}

	private limb(pose: EmotePose, joint: EmoteJoint, side: Side, isArm: boolean, parent: THREE.Quaternion, bend: number | undefined, w: number) {
		const bones = isArm ? this.arms[side] : this.legs[side];
		if (!bones || (!pose.joints[joint] && bend === undefined)) return;
		const rotation = this.jointQuat(pose, joint, this.qC).premultiply(parent);
		const elbow = this.vA.copy(isArm ? ELBOW_ARM : ELBOW_LEG);
		const tip = limbTip(isArm, bend ?? 0, this.vB);
		const lowerDir = this.vC.copy(tip).sub(elbow).applyQuaternion(rotation).applyQuaternion(this.qWorld).normalize();
		const upperDir = elbow.applyQuaternion(rotation).applyQuaternion(this.qWorld).normalize();
		this.aim(bones.upper, bones.lower, upperDir, w);
		this.aim(bones.lower, bones.end, lowerDir, w);
	}

	/** Rotates `bone` so the direction to `child` points along `dir` (world), keeping its twist. */
	private aim(bone: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3, w: number) {
		const from = bone.getWorldPosition(new THREE.Vector3());
		const current = child.getWorldPosition(new THREE.Vector3()).sub(from);
		if (current.lengthSq() < 1e-10) return;
		const delta = new THREE.Quaternion().setFromUnitVectors(current.normalize(), dir);
		this.rotateWorld(bone, this.blend(delta, w));
	}

	private lift(bone: THREE.Object3D, amount: number) {
		if (!bone.parent) return;
		this.save(bone);
		const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.qWorld);
		const world = bone.getWorldPosition(new THREE.Vector3()).addScaledVector(up, amount * this.liftScale);
		bone.position.copy(bone.parent.worldToLocal(world));
		bone.updateMatrixWorld(true);
	}

	private rotateWorld(bone: THREE.Object3D, delta: THREE.Quaternion) {
		if (!bone.parent) return;
		this.save(bone);
		const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(delta);
		const parentWorld = bone.parent.getWorldQuaternion(new THREE.Quaternion());
		bone.quaternion.copy(parentWorld.invert().multiply(world));
		bone.updateMatrixWorld(true);
	}

	private blend(delta: THREE.Quaternion, w: number): THREE.Quaternion {
		return w >= 1 ? delta : new THREE.Quaternion().slerpQuaternions(IDENTITY, delta, w);
	}

	private save(node: THREE.Object3D) {
		if (this.saved.some((entry) => entry.node === node)) return;
		this.saved.push({ node, quaternion: node.quaternion.clone(), position: node.position.clone() });
	}

	// ---------------------------------------------------------------------
	// Rig discovery
	// ---------------------------------------------------------------------

	private findBones() {
		this.root.updateMatrixWorld(true);
		const bones: { node: THREE.Object3D; base: string; side: Side | null; depth: number }[] = [];
		this.root.traverse((node) => {
			if (!(node as THREE.Bone).isBone) return;
			let depth = 0;
			for (let p = node.parent; p; p = p.parent) depth++;
			bones.push({ node, ...parseBoneName(node.name), depth });
		});
		const pick = (test: (base: string) => boolean, side: Side | null = null) =>
			bones.filter((b) => b.side === side && test(b.base)).sort((a, b) => a.depth - b.depth)[0]?.node ?? null;

		this.hips = pick((b) => /(hips?|pelvis)$/.test(b));
		this.spine = pick((b) => /(spine|chest|abdomen|torso)/.test(b));
		this.head = pick((b) => /head$/.test(b) && !/(top|end|nub)/.test(b));
		for (const side of ["R", "L"] as Side[]) {
			const upperArm = pick((b) => /(upperarm|(^|[^e])arm)$/.test(b) && !/(fore|lower|twist|shoulder|clavicle)/.test(b), side);
			const upperLeg = pick((b) => /(upleg|upperleg|thigh)$/.test(b) && !/twist/.test(b), side);
			const arm = chain(upperArm);
			const leg = chain(upperLeg);
			if (arm) this.arms[side] = arm;
			if (leg) this.legs[side] = leg;
		}
	}

	/** Builds the character frame (right, up, back) from the rig as loaded, and the lift scale. */
	private measureFrame() {
		this.root.updateMatrixWorld(true);
		const toLocal = this.root.matrixWorld.clone().invert();
		const local = (node: THREE.Object3D) => node.getWorldPosition(new THREE.Vector3()).applyMatrix4(toLocal);

		const pairR = this.arms.R?.upper ?? this.legs.R?.upper;
		const pairL = this.arms.L?.upper ?? this.legs.L?.upper;
		const right = pairR && pairL ? local(pairR).sub(local(pairL)) : new THREE.Vector3(-1, 0, 0);
		const up = new THREE.Vector3(0, 1, 0);
		right.y = 0;
		if (right.lengthSq() < 1e-8) right.set(-1, 0, 0);
		right.normalize();
		const back = new THREE.Vector3().crossVectors(right, up).normalize();
		const rigBasis = new THREE.Matrix4().makeBasis(right, up, back);
		// Block space → rig space: rigBasis · POLY_BASIS⁻¹ (both are orthonormal).
		const map = rigBasis.multiply(POLY_BASIS.clone().transpose());
		this.toRoot.setFromRotationMatrix(map);

		// Lift is authored for the block character's size: scale it to this rig's hip height.
		if (this.hips) {
			const hipY = local(this.hips).y;
			const footY = this.legs.R ? local(this.legs.R.end).y : 0;
			const height = hipY - Math.min(0, footY);
			if (height > 0.01) this.liftScale = height / POLY_HIP_HEIGHT;
		}
	}
}

/** Rotation R expressed under parent P: P · R · P⁻¹. */
function conjugate(r: THREE.Quaternion, p: THREE.Quaternion): THREE.Quaternion {
	return p.clone().multiply(r).multiply(p.clone().invert());
}

/**
 * upper → its first bone child → that one's first bone child (shoulder → elbow → wrist, hip → knee → ankle).
 * Rigs whose shin or forearm has no child bone (feet driven by IK targets elsewhere) get an invisible tip
 * that continues the limb straight, as long as the upper part.
 */
function chain(upper: THREE.Object3D | null): LimbBones | null {
	if (!upper) return null;
	const firstBone = (node: THREE.Object3D) => node.children.find((c) => (c as THREE.Bone).isBone) ?? null;
	const lower = firstBone(upper);
	if (!lower) return null;
	const end = firstBone(lower) ?? lower.getObjectByName(VIRTUAL_TIP) ?? virtualTip(upper, lower);
	return { upper, lower, end };
}

const VIRTUAL_TIP = "emoteVirtualTip";

function virtualTip(upper: THREE.Object3D, lower: THREE.Object3D): THREE.Object3D {
	const a = upper.getWorldPosition(new THREE.Vector3());
	const b = lower.getWorldPosition(new THREE.Vector3());
	const tip = new THREE.Object3D();
	tip.name = VIRTUAL_TIP;
	lower.add(tip);
	tip.position.copy(lower.worldToLocal(b.clone().multiplyScalar(2).sub(a)));
	tip.updateMatrixWorld(true);
	return tip;
}

/** "mixamorig:LeftForeArm", "UpperArm_L", "J_Bip_R_UpperLeg", "thigh.L" → base name without side, and the side. */
export function parseBoneName(name: string): { base: string; side: Side | null } {
	const tokens = name
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.split(/[\s_.:\-]+/)
		.map((t) => t.toLowerCase())
		.filter(Boolean);
	let side: Side | null = null;
	const rest: string[] = [];
	for (const token of tokens) {
		if (token === "left" || token === "l") side = "L";
		else if (token === "right" || token === "r") side = "R";
		else if (!/^mixamorig\d*$/.test(token)) rest.push(token);
	}
	return { base: rest.join("").replace(/[^a-z]/g, ""), side };
}
