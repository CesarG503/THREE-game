import type { EmoteClip } from "./emote.types";

/**
 * Built-in emotes. Joints use the character's physical sides (see emote.types.ts).
 * Non-looping clips start and end on the neutral pose so they enter and leave smoothly.
 */
export const EMOTE_LIBRARY: EmoteClip[] = [
	{
		id: "wave",
		name: "Saludo",
		icon: "👋",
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
		icon: "👏",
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
		icon: "🕺",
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
		icon: "🤖",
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
		icon: "😂",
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
		icon: "👉",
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
];

export function getEmote(id: string | null | undefined): EmoteClip | undefined {
	if (!id) return undefined;
	return EMOTE_LIBRARY.find((clip) => clip.id === id);
}
