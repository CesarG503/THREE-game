import type { EmoteClip } from "../character/emotes/emote.types";

const LEGS = { legR: { x: -1.42, z: 0.05 }, legL: { x: -1.42, z: -0.05 } };
const KNEES = { kneeR: 1.35, kneeL: 1.35 };

/** Sitting, breathing slowly with the hands on the lap. */
export const SIT: EmoteClip = {
	id: "sit", name: "Sentarse", icon: "🪑", duration: 4, loop: true, style: "smooth",
	keys: [0, 2].map((t) => ({ t, joints: { ...LEGS, torso: { x: t ? -0.07 : -0.04 }, head: { x: t ? 0.03 : 0 }, armR: { x: -0.32, z: 0.08 }, armL: { x: -0.32, z: -0.08 } }, elbowR: 0.55, elbowL: 0.55, ...KNEES })),
};
const PREFIX = "sit-";

/** Another emote done without getting up: its arms, body and head over seated legs. */
export function seated(clip: EmoteClip): EmoteClip {
	if (clip.id === SIT.id || clip.id.startsWith(PREFIX)) return clip;
	return { ...clip, id: PREFIX + clip.id, keys: clip.keys.map(({ lift: _lift, joints, ...key }) => { const { body: _body, ...rest } = joints; return { ...key, joints: { ...rest, ...LEGS }, ...KNEES }; }) };
}

/** The clip an id stands for, also the ones another client is showing. */
export function clipFor(id: string | null | undefined, find: (id: string) => EmoteClip | null | undefined): EmoteClip | null {
	if (!id) return null;
	const own = find(id);
	if (own) return own;
	if (id === SIT.id) return SIT;
	const base = id.startsWith(PREFIX) ? find(id.slice(PREFIX.length)) : null;
	return base ? seated(base) : null;
}

/** From the top of a seat down to the character's origin, for scale 1: its hips sink a little into it. */
export const SEAT_DROP = 0.61;
/** Seconds to go down or get up. */
export const SEAT_SECONDS = 0.55;
