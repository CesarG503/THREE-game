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

export const EMOTE_JOINT_LABELS: Record<EmoteJoint, string> = {
	head: "Cabeza",
	torso: "Torso",
	armR: "Brazo der.",
	armL: "Brazo izq.",
	legR: "Pierna der.",
	legL: "Pierna izq.",
	body: "Cuerpo",
};

export type EmoteStyle = "smooth" | "cartoon" | "elastic" | "heavy" | "stopmotion";

export const EMOTE_STYLES: readonly { id: EmoteStyle; label: string }[] = [
	{ id: "smooth", label: "Suave" },
	{ id: "cartoon", label: "Caricatura" },
	{ id: "elastic", label: "Elástico" },
	{ id: "heavy", label: "Pesado" },
	{ id: "stopmotion", label: "Stop-motion" },
];

/** Tuning knobs for the motion styles. Every field is optional; missing ones use DEFAULT_STYLE_PARAMS. */
export interface EmoteStyleParams {
	/** Caricatura: how far the limbs wind up and overshoot (0 = none, 1 = classic, 3 = wild). */
	overshoot?: number;
	/** Elástico: how many wobbles before settling (1..8). */
	bounces?: number;
	/** Pesado: how much the arms and head lag behind the body (0..3). */
	weight?: number;
	/** Stop-motion: frames per second (2..24). */
	fps?: number;
}

export type EmoteBend = "elbowR" | "elbowL" | "kneeR" | "kneeL";
export const EMOTE_BENDS: readonly EmoteBend[] = ["elbowR", "elbowL", "kneeR", "kneeL"];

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
	/** Elbow / knee flex (0..2.5) per physical side. */
	elbowR?: number;
	elbowL?: number;
	kneeR?: number;
	kneeL?: number;
	/** Style used to travel from this pose to the next one; defaults to the clip's style. */
	style?: EmoteStyle;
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
	styleParams?: EmoteStyleParams;
	/** Playback speed multiplier (0.25..3). */
	speed?: number;
	/** Optional cinematic camera, played only for the player who plays the emote (see EmoteCamera.ts). */
	camera?: import("./EmoteCamera").EmoteCamera;
	/** Studio, capture and video presentation only; never applied to the shared in-game world. */
	presentation?: { light?: "studio" | "neon" | "sunset" | "drama" | "hero"; intensity?: number; background?: { kind: "none" | "color" | "gradient"; colors?: string[] } };
	/** Built-in emotes ship with the game; custom ones live in the map's gameConfig.emotes. */
	builtin?: boolean;
}
