import type { EmoteClip, EmoteStyle } from "./emote.types";
import { EMOTE_STYLES } from "./emote.types";
import { getEmote } from "./EmoteLibrary";
import { normalizeEmoteClip } from "./emoteConfig";
import type { EmotePlayer } from "./EmotePlayer";

/**
 * Emotes over the network, inside the regular `playerUpdate.state` (the server relays it untouched).
 *
 *   state.emote = { id, n, t, s?, c? } while an emote plays, null otherwise
 *   - n: play counter, so the same emote played twice still restarts on the other side;
 *   - t: seconds into the emote, so late joiners start in step;
 *   - s: style override picked on the wheel;
 *   - c: the clip itself for custom emotes, sent now and then (others may not have the map's latest emotes).
 * Whatever arrives is validated with the same normalizer as a map load before anything plays.
 */
export interface EmoteNetState {
	id: string;
	n: number;
	t: number;
	s?: EmoteStyle;
	c?: EmoteClip;
}

const CLIP_RESEND_MS = 2000;
const MAX_CLIP_BYTES = 12000;
const ID_RE = /^[a-z0-9_-]{1,40}$/;
const STYLE_IDS = new Set<string>(EMOTE_STYLES.map((s) => s.id));

/** Local player → network. One per game. */
export class EmoteSender {
	private sentCount = -1;
	private clipSentAt = 0;

	state(player: EmotePlayer | null | undefined, now = Date.now()): EmoteNetState | null {
		const clip = player?.currentClip;
		if (!player || !clip || player.currentId === null) return null;
		const out: EmoteNetState = { id: clip.id, n: player.playCount, t: Math.round(player.elapsed * 100) / 100 };
		const style = player.currentStyleOverride;
		if (style) out.s = style;
		if (!getEmote(clip.id)) {
			const fresh = this.sentCount !== player.playCount;
			if (fresh || now - this.clipSentAt > CLIP_RESEND_MS) {
				const size = JSON.stringify(clip).length;
				if (size <= MAX_CLIP_BYTES) {
					out.c = clip;
					this.clipSentAt = now;
				}
			}
		}
		this.sentCount = player.playCount;
		return out;
	}
}

type Resolver = (id: string) => EmoteClip | undefined;
let mapResolver: Resolver | null = null;

/** The game registers how to find the map's own emotes by id (custom emotes saved in the map). */
export function setEmoteResolver(resolver: Resolver | null) {
	mapResolver = resolver;
}

/** Network → a remote player's EmotePlayer. One per remote player. */
export class EmoteReceiver {
	private playing = -1;
	private clips = new Map<string, EmoteClip>();

	receive(raw: unknown, player: EmotePlayer) {
		const net = parse(raw);
		if (!net) {
			this.playing = -1;
			if (player.currentId !== null) player.stop();
			return;
		}
		if (net.c) {
			const clip = normalizeEmoteClip(net.c);
			if (clip && clip.id === net.id) {
				if (this.clips.size >= 16 && !this.clips.has(clip.id)) this.clips.delete(this.clips.keys().next().value as string);
				this.clips.set(clip.id, clip);
			}
		}
		if (net.n === this.playing) return;
		const clip = getEmote(net.id) || this.clips.get(net.id) || mapResolver?.(net.id);
		if (!clip) return; // A custom emote we have not received yet: try again on the next update.
		this.playing = net.n;
		player.play(clip, net.s, net.t);
	}

	/** Riding, dying, teleporting: drop the emote without a fade. */
	reset(player: EmotePlayer) {
		this.playing = -1;
		player.cancel();
	}
}

function parse(raw: unknown): (Omit<EmoteNetState, "c"> & { c?: unknown }) | null {
	if (!raw || typeof raw !== "object") return null;
	const r = raw as Record<string, unknown>;
	if (typeof r.id !== "string" || !ID_RE.test(r.id)) return null;
	const n = Number(r.n);
	const t = Number(r.t);
	if (!Number.isFinite(n) || !Number.isFinite(t)) return null;
	return {
		id: r.id,
		n,
		t: Math.min(600, Math.max(0, t)),
		s: typeof r.s === "string" && STYLE_IDS.has(r.s) ? (r.s as EmoteStyle) : undefined,
		c: r.c,
	};
}
