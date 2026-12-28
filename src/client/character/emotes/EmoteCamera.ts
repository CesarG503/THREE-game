/**
 * Cinematic emotes: optional camera shots stored inside an emote clip.
 *
 * Shots are captured in the emote studio and replayed by the player who plays the emote (never by the players who
 * watch it). They live in the character's own space, measured in character heights: x right, y up from the feet,
 * z forward (the way the character faces). So the same emote frames a short or a tall character, anywhere in any
 * map. Pure data and math: the studio and the game each own their camera and apply the sample themselves.
 */
import { hudEasing } from "../../ui/deathScreen/DeathHudRuntime";

export type EmoteCameraEase = "cut" | "fast" | "smooth" | "slow" | "custom";
export type Vec3 = [number, number, number];

export interface EmoteCameraKey {
	/** Seconds from the start of the clip. */
	t: number;
	/** Camera and the point it looks at, in character space (character heights). */
	pos: Vec3;
	target: Vec3;
	/** Vertical field of view in degrees. */
	fov: number;
	/** How the camera gets to this shot from the previous one. Defaults to "smooth". */
	ease?: EmoteCameraEase;
	/** Custom curve (cubic Bézier, CSS order) when ease is "custom". */
	curve?: [number, number, number, number];
}

export interface EmoteCamera {
	keys: EmoteCameraKey[];
	/** "follow": the shot moves with the character; "start": it stays where the emote began. */
	anchor?: "follow" | "start";
	/** Slow turn around the character, in degrees per second (negative turns the other way). */
	orbit?: number;
}

export const EMOTE_CAMERA_EASES: readonly { id: EmoteCameraEase; label: string }[] = [
	{ id: "cut", label: "Corte" },
	{ id: "fast", label: "Rápida" },
	{ id: "smooth", label: "Suave" },
	{ id: "slow", label: "Lenta" },
	{ id: "custom", label: "Curva" },
];

export const EMOTE_CAMERA_LIMITS = { maxKeys: 16, maxPos: 12, maxTarget: 3, minFov: 15, maxFov: 100, maxOrbit: 90 };

function finite(v: unknown): number | null {
	const n = typeof v === "number" ? v : Number(v);
	return Number.isFinite(n) ? n : null;
}

function clamp(v: number, min: number, max: number) {
	return Math.min(max, Math.max(min, v));
}

function vec(raw: unknown, max: number): Vec3 | null {
	if (!Array.isArray(raw) || raw.length !== 3) return null;
	const out = raw.map((v) => finite(v));
	if (out.some((v) => v === null)) return null;
	return (out as number[]).map((v) => clamp(v, -max, max)) as Vec3;
}

const EASE_IDS = EMOTE_CAMERA_EASES.map((e) => e.id);

/** Validates the camera of a clip (map config, library, network). Returns undefined when there is none worth keeping. */
export function normalizeEmoteCamera(raw: unknown, duration: number): EmoteCamera | undefined {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
	const src = raw as Record<string, unknown>;
	const keys: EmoteCameraKey[] = [];
	for (const k of Array.isArray(src.keys) ? src.keys.slice(0, EMOTE_CAMERA_LIMITS.maxKeys) : []) {
		if (!k || typeof k !== "object") continue;
		const r = k as Record<string, unknown>;
		const pos = vec(r.pos, EMOTE_CAMERA_LIMITS.maxPos);
		const target = vec(r.target, EMOTE_CAMERA_LIMITS.maxTarget);
		if (!pos || !target) continue;
		const key: EmoteCameraKey = {
			t: clamp(finite(r.t) ?? 0, 0, duration),
			pos,
			target,
			fov: clamp(finite(r.fov) ?? 45, EMOTE_CAMERA_LIMITS.minFov, EMOTE_CAMERA_LIMITS.maxFov),
		};
		if (EASE_IDS.includes(r.ease as EmoteCameraEase) && r.ease !== "smooth") key.ease = r.ease as EmoteCameraEase;
		if (key.ease === "custom") {
			const c = Array.isArray(r.curve) && r.curve.length === 4 ? r.curve.map((v) => finite(v)) : null;
			if (c && c.every((v) => v !== null)) {
				const [x1, y1, x2, y2] = c as number[];
				key.curve = [clamp(x1, 0, 1), clamp(y1, -1, 2), clamp(x2, 0, 1), clamp(y2, -1, 2)];
			} else delete key.ease;
		}
		keys.push(key);
	}
	if (!keys.length) return undefined;
	keys.sort((a, b) => a.t - b.t);
	const out: EmoteCamera = { keys };
	if (src.anchor === "start") out.anchor = "start";
	const orbit = finite(src.orbit);
	if (orbit) out.orbit = clamp(orbit, -EMOTE_CAMERA_LIMITS.maxOrbit, EMOTE_CAMERA_LIMITS.maxOrbit);
	return out;
}

const SMOOTH = hudEasing("inOutCubic");
const SLOW = hudEasing("inOutSine");
const FAST = hudEasing("outCubic");

/** Progress (0..1) of the move into `key`, `k` being the time progress of the segment. */
function progress(key: EmoteCameraKey, k: number): number {
	switch (key.ease) {
		case "cut": return 1;
		// A quick move that lands on time: it waits, then gets there in the last third of the segment.
		case "fast": return k < 2 / 3 ? 0 : FAST((k - 2 / 3) * 3);
		case "slow": return SLOW(k);
		case "custom": return key.curve ? hudEasing(undefined, key.curve)(k) : SMOOTH(k);
		default: return SMOOTH(k);
	}
}

export interface EmoteCameraSample { pos: Vec3; target: Vec3; fov: number }

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerp3 = (a: Vec3, b: Vec3, k: number): Vec3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/**
 * The shot at clip time `t`: held before the first key and after the last, blended between keys. `orbitTime` is
 * the time the orbit has been turning (a looping emote keeps turning while its shots start over).
 */
export function sampleEmoteCamera(camera: EmoteCamera, t: number, orbitTime = t): EmoteCameraSample {
	const keys = camera.keys;
	let out: EmoteCameraSample;
	if (t <= keys[0].t) out = { pos: [...keys[0].pos], target: [...keys[0].target], fov: keys[0].fov };
	else {
		let i = keys.length - 1;
		while (i > 0 && keys[i].t > t) i--;
		const a = keys[i];
		const b = keys[i + 1];
		if (!b) out = { pos: [...a.pos], target: [...a.target], fov: a.fov };
		else {
			const span = b.t - a.t;
			const k = span > 1e-6 ? progress(b, (t - a.t) / span) : 1;
			out = { pos: lerp3(a.pos, b.pos, k), target: lerp3(a.target, b.target, k), fov: lerp(a.fov, b.fov, k) };
		}
	}
	if (camera.orbit) {
		// Turn the camera around the target's vertical axis.
		const angle = ((camera.orbit * Math.PI) / 180) * orbitTime;
		const dx = out.pos[0] - out.target[0];
		const dz = out.pos[2] - out.target[2];
		const c = Math.cos(angle);
		const s = Math.sin(angle);
		out.pos = [out.target[0] + dx * c + dz * s, out.pos[1], out.target[2] - dx * s + dz * c];
	}
	return out;
}
