/**
 * Emotes: short body animations built from a few key poses.
 *
 * Joint names are the character's PHYSICAL sides. The skin faces +Z, so its
 * physical right side is the -X side, which PolygonModelSkin calls
 * `leftArmGroup` / `leftLegGroup` (see the note in RiderPose).
 *
 * Rotation conventions (radians):
 * - arms/legs x < 0 swings the limb forward; armR z < 0 / armL z > 0 raises it sideways.
 * - torso x < 0 leans back, x > 0 leans forward; y twists.
 * - head x < 0 looks up.
 */
export type EmoteJoint = "head" | "torso" | "armR" | "armL" | "legR" | "legL" | "body";

export const EMOTE_JOINTS: readonly EmoteJoint[] = ["head", "torso", "armR", "armL", "legR", "legL", "body"];

export type EmoteStyle = "smooth" | "cartoon" | "elastic" | "heavy" | "stopmotion";

export const EMOTE_STYLES: readonly { id: EmoteStyle; label: string }[] = [
	{ id: "smooth", label: "Suave" },
	{ id: "cartoon", label: "Caricatura" },
	{ id: "elastic", label: "Elástico" },
	{ id: "heavy", label: "Pesado" },
	{ id: "stopmotion", label: "Stop-motion" },
];

export interface EmoteRot {
	x?: number;
	y?: number;
	z?: number;
}

export interface EmoteKey {
	/** Seconds from the start of the clip. */
	t: number;
	joints: Partial<Record<EmoteJoint, EmoteRot>>;
	/** Extra vertical offset of the whole body, in world units. */
	lift?: number;
	/** Elbow / knee flex (0..1.5) per physical side; uses LimbBender. */
	elbowR?: number;
	elbowL?: number;
	kneeR?: number;
	kneeL?: number;
}

export interface EmoteClip {
	id: string;
	name: string;
	icon: string;
	/** Clip length in seconds. A looping clip wraps from the last key back to the first. */
	duration: number;
	loop: boolean;
	/** The style the clip was designed for; the player may override it. */
	style: EmoteStyle;
	keys: EmoteKey[];
}
