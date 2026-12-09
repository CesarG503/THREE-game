import * as THREE from "three";
import { EMOTE_JOINTS, type EmoteJoint } from "./emote.types";
import { AXES, type EmotePose } from "./EmotePose";

/**
 * Plays emotes on a simple block rig whose parts already follow the block character's conventions
 * (faces +Z, limbs hang along -Y from their pivot), like the old "Polígonos" model.
 * It has no elbows or knees, so bends are skipped; the torso turns about the hips.
 */
export interface BasicEmoteParts {
	head?: THREE.Object3D | null;
	torso?: THREE.Object3D | null;
	armR?: THREE.Object3D | null;
	armL?: THREE.Object3D | null;
	legR?: THREE.Object3D | null;
	legL?: THREE.Object3D | null;
	/** Everything that moves up and down with "Altura" (torso and legs). */
	lift?: THREE.Object3D[];
	/** Hip point in the torso's parent space, so torso turns keep the hips in place. */
	hip?: THREE.Vector3;
	/** Top-level parts of the figure: the whole-body turn ("Cuerpo") rotates them about the hip. */
	body?: THREE.Object3D[];
}

export class BasicEmoteRig {
	private parts: BasicEmoteParts;
	private torsoRest: THREE.Vector3 | null;
	private saved: { node: THREE.Object3D; rotation: THREE.Euler; position: THREE.Vector3 }[] = [];

	constructor(parts: BasicEmoteParts) {
		this.parts = parts;
		this.torsoRest = parts.torso ? parts.torso.position.clone() : null;
	}

	/** Call before the base animation runs. */
	restore() {
		for (const entry of this.saved) {
			entry.node.rotation.copy(entry.rotation);
			entry.node.position.copy(entry.position);
		}
		this.saved.length = 0;
	}

	/** Call after the base animation; `w` is the emote's blend weight. */
	apply(pose: EmotePose, w: number) {
		if (w <= 0) return;
		for (const joint of EMOTE_JOINTS) {
			const values = pose.joints[joint];
			const node = this.node(joint);
			if (!values || !node) continue;
			this.save(node);
			for (const axis of AXES) {
				const v = values[axis];
				if (v !== undefined) node.rotation[axis] = THREE.MathUtils.lerp(node.rotation[axis], v, w);
			}
			if (joint === "torso" && this.parts.hip && this.torsoRest) {
				const q = new THREE.Quaternion().setFromEuler(node.rotation);
				node.position.copy(this.torsoRest).sub(this.parts.hip).applyQuaternion(q).add(this.parts.hip);
			}
		}
		if (pose.lift !== undefined) {
			for (const node of this.parts.lift ?? []) {
				this.save(node);
				node.position.y += pose.lift * w;
			}
		}
		const body = pose.joints.body;
		if (body && this.parts.body && this.parts.hip) {
			const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(body.x ?? 0, body.y ?? 0, body.z ?? 0));
			turn.slerp(new THREE.Quaternion(), 1 - w);
			const pivot = this.parts.hip.clone();
			pivot.y += (pose.lift ?? 0) * w;
			for (const node of this.parts.body) {
				this.save(node);
				node.position.sub(pivot).applyQuaternion(turn).add(pivot);
				node.quaternion.premultiply(turn);
			}
		}
	}

	private node(joint: EmoteJoint): THREE.Object3D | null {
		if (joint === "body") return null;
		return this.parts[joint] ?? null;
	}

	private save(node: THREE.Object3D) {
		if (this.saved.some((entry) => entry.node === node)) return;
		this.saved.push({ node, rotation: node.rotation.clone(), position: node.position.clone() });
	}
}
