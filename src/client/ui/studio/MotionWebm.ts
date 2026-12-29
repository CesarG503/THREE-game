/**
 * Minimal WebM writer for Creative Export: one video track (VP9 or VP8) of chunks from the browser's VideoEncoder
 * (WebCodecs). Frames carry their own timestamps, so a slow machine still produces a video at the right speed.
 * Dependency-free on purpose: only the handful of Matroska elements a player needs.
 */

type Bytes = Uint8Array;

const concat = (parts: Bytes[]): Bytes => {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let offset = 0;
	for (const part of parts) { out.set(part, offset); offset += part.length; }
	return out;
};

/** 8-byte EBML size (0x01 + 7 bytes): simple and valid for any size we write. */
const size8 = (n: number): Bytes => {
	const out = new Uint8Array(8);
	out[0] = 0x01;
	for (let i = 7; i >= 1; i--) { out[i] = n & 0xff; n = Math.floor(n / 256); }
	return out;
};

const idBytes = (id: number): Bytes => {
	const out: number[] = [];
	while (id > 0) { out.unshift(id & 0xff); id = Math.floor(id / 256); }
	return Uint8Array.from(out);
};

const uint = (n: number): Bytes => {
	const out: number[] = [];
	do { out.unshift(n & 0xff); n = Math.floor(n / 256); } while (n > 0);
	return Uint8Array.from(out);
};

const el = (id: number, payload: Bytes | Bytes[]): Bytes => {
	const body = Array.isArray(payload) ? concat(payload) : payload;
	return concat([idBytes(id), size8(body.length), body]);
};
const str = (s: string): Bytes => new TextEncoder().encode(s);
const float64 = (n: number): Bytes => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, n); return b; };

export interface WebmChunk { timestampMs: number; keyFrame: boolean; data: Bytes; /** 1 video (default), 2 audio. */ track?: 1 | 2 }

export interface WebmAudioTrack { sampleRate: number; channels: number; /** OpusHead. */ codecPrivate: Bytes; preSkipNs: number }

export type MotionExportQuality = "draft" | "standard" | "high";
export function motionVideoBitrate(width: number, height: number, quality: MotionExportQuality = "standard"): number {
	const base = quality === "draft" ? 2_500_000 : quality === "high" ? 12_000_000 : 6_000_000;
	return Math.round(base * Math.max(1, width * height / (1280 * 720)));
}
export function validateMotionExportFps(fps: number): number {
	if (!Number.isFinite(fps) || fps < 12 || fps > 60) throw new Error("Los fps deben estar entre 12 y 60.");
	return fps;
}

/** OpusHead for Matroska CodecPrivate when the encoder does not give one. */
export function opusHead(channels: number, sampleRate: number, preSkip = 0): Bytes {
	const b = new Uint8Array(19);
	b.set(new TextEncoder().encode("OpusHead"), 0);
	const v = new DataView(b.buffer);
	b[8] = 1; b[9] = channels;
	v.setUint16(10, preSkip, true);
	v.setUint32(12, sampleRate, true);
	v.setInt16(16, 0, true);
	b[18] = 0;
	return b;
}

/** Builds a playable WebM file. Exported for tests. */
export function buildWebm(options: { codec: "V_VP9" | "V_VP8"; width: number; height: number; durationMs: number; chunks: WebmChunk[]; audio?: WebmAudioTrack }): Bytes {
	const header = el(0x1a45dfa3, [
		el(0x4286, uint(1)), el(0x42f7, uint(1)), el(0x42f2, uint(4)), el(0x42f3, uint(8)),
		el(0x4282, str("webm")), el(0x4287, uint(2)), el(0x4285, uint(2)),
	]);
	const info = el(0x1549a966, [el(0x2ad7b1, uint(1_000_000)), el(0x4d80, str("Viper Motion")), el(0x5741, str("Viper Motion")), el(0x4489, float64(options.durationMs))]);
	const video = el(0xae, [
		el(0xd7, uint(1)), el(0x73c5, uint(1)), el(0x83, uint(1)), el(0x86, str(options.codec)),
		el(0xe0, [el(0xb0, uint(options.width)), el(0xba, uint(options.height))]),
	]);
	const a = options.audio;
	const audio = a ? el(0xae, [
		el(0xd7, uint(2)), el(0x73c5, uint(2)), el(0x83, uint(2)), el(0x86, str("A_OPUS")), el(0x63a2, a.codecPrivate),
		el(0x56aa, uint(a.preSkipNs)), el(0x56bb, uint(80_000_000)),
		el(0xe1, [el(0xb5, float64(a.sampleRate)), el(0x9f, uint(a.channels))]),
	]) : null;
	const tracks = el(0x1654ae6b, audio ? [video, audio] : video);
	const clusters: Bytes[] = [];
	let current: { start: number; blocks: Bytes[] } | null = null;
	const flush = () => { if (current) clusters.push(el(0x1f43b675, [el(0xe7, uint(current.start)), ...current.blocks])); current = null; };
	const ordered = [...options.chunks].sort((x, y) => x.timestampMs - y.timestampMs || (x.track ?? 1) - (y.track ?? 1));
	for (const chunk of ordered) {
		const t = Math.round(chunk.timestampMs);
		const isVideo = (chunk.track ?? 1) === 1;
		if (!current || (isVideo && chunk.keyFrame) || t - current.start > 30000) { flush(); current = { start: t, blocks: [] }; }
		const head = new Uint8Array(4);
		head[0] = 0x80 | (chunk.track ?? 1);
		new DataView(head.buffer).setInt16(1, t - current.start);
		head[3] = chunk.keyFrame ? 0x80 : 0x00;
		current.blocks.push(el(0xa3, concat([head, chunk.data])));
	}
	flush();
	return concat([header, el(0x18538067, [info, tracks, ...clusters])]);
}

/** Video encoder config the browser supports (VP9, then VP8), or null without WebCodecs. */
export async function pickWebCodecsConfig(width: number, height: number, fps: number, quality: MotionExportQuality = "standard"): Promise<{ config: VideoEncoderConfig; codec: "V_VP9" | "V_VP8" } | null> {
	validateMotionExportFps(fps);
	if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
	for (const [codec, track] of [["vp09.00.10.08", "V_VP9"], ["vp8", "V_VP8"]] as const) {
		const config: VideoEncoderConfig = { codec, width, height, bitrate: motionVideoBitrate(width, height, quality), framerate: fps };
		try { if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, codec: track }; } catch { /* next */ }
	}
	return null;
}

/**
 * Opus track for the video from a mixed AudioBuffer (AudioEncoder, 48 kHz stereo), or null when the browser
 * cannot encode Opus: the video is then exported without sound.
 */
export async function encodeOpusTrack(buffer: AudioBuffer): Promise<{ track: WebmAudioTrack; chunks: WebmChunk[] } | null> {
	if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") return null;
	const config: AudioEncoderConfig = { codec: "opus", sampleRate: buffer.sampleRate, numberOfChannels: buffer.numberOfChannels, bitrate: 128_000 };
	try { if (!(await AudioEncoder.isConfigSupported(config)).supported) return null; } catch { return null; }
	const chunks: WebmChunk[] = [];
	let description: Bytes | null = null;
	let failure: unknown = null;
	const encoder = new AudioEncoder({
		output: (chunk, meta) => {
			if (!description && meta?.decoderConfig?.description) {
				const d = meta.decoderConfig.description;
				description = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)) : new Uint8Array((d as ArrayBuffer).slice(0));
			}
			const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
			chunks.push({ track: 2, timestampMs: chunk.timestamp / 1000, keyFrame: true, data });
		},
		error: (error) => { failure = error; },
	});
	encoder.configure(config);
	const frames = 4800; // 100 ms per AudioData
	const channels = buffer.numberOfChannels;
	for (let offset = 0; offset < buffer.length && !failure; offset += frames) {
		const count = Math.min(frames, buffer.length - offset);
		const planar = new Float32Array(count * channels);
		for (let c = 0; c < channels; c++) planar.set(buffer.getChannelData(c).subarray(offset, offset + count), c * count);
		const data = new AudioData({ format: "f32-planar", sampleRate: buffer.sampleRate, numberOfFrames: count, numberOfChannels: channels, timestamp: Math.round(offset / buffer.sampleRate * 1_000_000), data: planar });
		encoder.encode(data);
		data.close();
	}
	await encoder.flush();
	encoder.close();
	if (failure) return null;
	const head: Bytes = description ?? opusHead(channels, buffer.sampleRate);
	const preSkip = new DataView(head.buffer, head.byteOffset).getUint16(10, true);
	return { track: { sampleRate: buffer.sampleRate, channels, codecPrivate: head, preSkipNs: Math.round(preSkip / 48000 * 1e9) }, chunks };
}
