import type { MotionAudioCue, MotionTrackPhase } from "../../../../server/shared/viperMotionContract";

type AudioPort = Pick<HTMLAudioElement, "currentTime" | "duration" | "volume" | "loop" | "play" | "pause" | "src" | "addEventListener" | "removeEventListener">;
type ActiveCue = { audio: AudioPort; timers: ReturnType<typeof setTimeout>[]; ramp?: ReturnType<typeof setInterval>; ended?: () => void; metadata?: () => void };

/**
 * Small asset-backed audio scheduler shared by live screens and the Studio preview.
 * `loadSource` turns a library asset id into a playable URL; the renderer passes the same authorized loader
 * it uses for image layers, so the owner's private sounds play in the Studio and public ones in game.
 */
export class MotionAudioCues {
	private readonly active = new Set<ActiveCue>();
	private disposed = false;
	/** Bumped by stopAll(): sources still loading when the cues were stopped never start. */
	private generation = 0;
	constructor(private readonly cues: readonly MotionAudioCue[], private readonly loadSource?: (assetId: string) => Promise<string> | string, private readonly muted = false, private readonly createAudio: (url: string) => AudioPort = (url) => new Audio(url)) {}

	playPhase(phase: MotionTrackPhase, phaseStartMs = 0): void {
		if (this.disposed || this.muted || !this.loadSource) return;
		for (const cue of this.cues) if (cue.phase === phase) this.later(() => this.playCue(cue), phaseStartMs + (cue.at ?? 0));
	}

	/** Preview cues are positioned against the existing three-phase preview clock. */
	connectPreview(preview: { onUpdate(listener: (time: number, playing: boolean) => void): () => void; phases: Record<MotionTrackPhase, { start: number }> }): () => void {
		let wasPlaying = false;
		let soundEnabled = false;
		let lastTime = -1;
		const fired = new Set<string>();
		return preview.onUpdate((time, playing) => {
			if (!playing) {
				if (wasPlaying || lastTime !== time) this.stopAll();
				wasPlaying = false;
				soundEnabled = false;
				lastTime = time;
				if (time === 0) fired.clear();
				return;
			}
			if (wasPlaying && (time < lastTime - 50 || time - lastTime > 100)) {
				this.stopAll();
				soundEnabled = false;
				if (time < lastTime) fired.clear();
				lastTime = time;
				return;
			}
			if (!wasPlaying) {
				soundEnabled = time <= 50;
				if (!soundEnabled) this.stopAll();
				else fired.clear();
			}
			const from = lastTime < 0 ? 0 : lastTime;
			for (const cue of soundEnabled ? this.cues : []) {
				const cueTime = preview.phases[cue.phase].start + (cue.at ?? 0);
				if (!fired.has(cue.id) && cueTime >= from && cueTime <= time + 34) { fired.add(cue.id); this.playCue(cue); }
			}
			wasPlaying = true;
			lastTime = time;
		});
	}

	playCue(cue: MotionAudioCue): void {
		if (this.disposed || this.muted || !this.loadSource) return;
		const generation = this.generation;
		let source: Promise<string> | string;
		try { source = this.loadSource(cue.assetId); } catch { return; }
		if (typeof source === "string") { this.startCue(cue, source); return; }
		void source.then((url) => { if (!this.disposed && generation === this.generation) this.startCue(cue, url); }).catch(() => {});
	}

	private startCue(cue: MotionAudioCue, url: string): void {
		const audio = this.createAudio(url);
		const duration = cue.durationMs;
		const fadeIn = cue.fadeInMs ?? 0;
		const targetVolume = cue.volume ?? 0.8;
		const active: ActiveCue = { audio, timers: [] };
		this.active.add(active);
		audio.currentTime = (cue.trimStartMs ?? 0) / 1000;
		audio.loop = cue.loop === true && cue.phase === "ambient";
		audio.volume = fadeIn > 0 ? 0 : targetVolume;
		void audio.play().catch(() => {});
		active.ended = () => this.stop(active);
		audio.addEventListener("ended", active.ended);
		if (fadeIn > 0) this.ramp(active, 0, targetVolume, fadeIn);
		if (duration !== undefined) {
			this.scheduleCutoff(active, duration, cue.fadeOutMs ?? 0);
		} else if (!audio.loop) {
			const onMetadata = () => {
				audio.removeEventListener("loadedmetadata", onMetadata);
				active.metadata = undefined;
				if (Number.isFinite(audio.duration) && audio.duration > audio.currentTime) this.scheduleCutoff(active, (audio.duration - audio.currentTime) * 1000, cue.fadeOutMs ?? 0);
			};
			active.metadata = onMetadata;
			audio.addEventListener("loadedmetadata", onMetadata);
		}
	}

	stopAll(): void { this.generation++; for (const timer of this.scheduled) clearTimeout(timer); this.scheduled.clear(); for (const active of [...this.active]) this.stop(active); }
	dispose(): void { if (this.disposed) return; this.disposed = true; for (const timer of this.scheduled) clearTimeout(timer); this.scheduled.clear(); this.stopAll(); }

	private readonly scheduled = new Set<ReturnType<typeof setTimeout>>();
	private later(fn: () => void, delay: number): void {
		const timer = setTimeout(() => { this.scheduled.delete(timer); if (!this.disposed) fn(); }, delay);
		this.scheduled.add(timer);
	}
	private ramp(active: ActiveCue, from: number, to: number, durationMs: number, done?: () => void): void {
		if (active.ramp) clearInterval(active.ramp);
		const start = Date.now();
		active.ramp = setInterval(() => {
			const ratio = Math.min(1, (Date.now() - start) / Math.max(1, durationMs));
			active.audio.volume = Math.max(0, Math.min(1, from + (to - from) * ratio));
			if (ratio >= 1) { clearInterval(active.ramp); active.ramp = undefined; done?.(); }
		}, 30);
	}
	private scheduleCutoff(active: ActiveCue, duration: number, fadeOut: number): void {
		const fadeMs = Math.min(fadeOut, duration);
		active.timers.push(setTimeout(() => {
			if (fadeMs) this.ramp(active, active.audio.volume, 0, fadeMs, () => this.stop(active));
			else this.stop(active);
		}, Math.max(0, duration - fadeMs)));
	}
	private stop(active: ActiveCue): void {
		if (!this.active.delete(active)) return;
		for (const timer of active.timers) clearTimeout(timer);
		if (active.ramp) clearInterval(active.ramp);
		if (active.ended) active.audio.removeEventListener("ended", active.ended);
		if (active.metadata) active.audio.removeEventListener("loadedmetadata", active.metadata);
		active.audio.pause();
		active.audio.src = "";
	}
}

/**
 * The composition's sound as one stereo buffer, scheduled with the same rules as playback (phase start + at,
 * trim, volume, fades, ambient loop until the exit, durationMs). For video export; null without cues.
 */
export async function renderMotionAudioMix(
	cues: readonly MotionAudioCue[],
	phases: Record<MotionTrackPhase, { start: number; end?: number }>,
	durationMs: number,
	load: (assetId: string) => Promise<ArrayBuffer>,
	sampleRate = 48000,
): Promise<AudioBuffer | null> {
	if (!cues.length || typeof OfflineAudioContext === "undefined") return null;
	const context = new OfflineAudioContext(2, Math.max(1, Math.ceil(durationMs / 1000 * sampleRate)), sampleRate);
	const decoded = new Map<string, AudioBuffer | null>();
	let scheduled = 0;
	for (const cue of cues) {
		if (!decoded.has(cue.assetId)) {
			try { decoded.set(cue.assetId, await context.decodeAudioData(await load(cue.assetId))); } catch { decoded.set(cue.assetId, null); }
		}
		const buffer = decoded.get(cue.assetId);
		if (!buffer) continue;
		const start = phases[cue.phase].start + (cue.at ?? 0);
		if (start >= durationMs) continue;
		const trim = Math.min((cue.trimStartMs ?? 0) / 1000, buffer.duration);
		const loop = cue.loop === true && cue.phase === "ambient";
		const natural = loop ? ((phases.ambient.end ?? durationMs) - start) : (buffer.duration - trim) * 1000;
		const length = Math.max(0, Math.min(cue.durationMs ?? natural, durationMs - start));
		if (length <= 0) continue;
		const source = context.createBufferSource();
		source.buffer = buffer;
		if (loop) { source.loop = true; source.loopStart = trim; }
		const gain = context.createGain();
		const volume = cue.volume ?? 0.8;
		const t0 = start / 1000, t1 = (start + length) / 1000;
		const fadeIn = Math.min((cue.fadeInMs ?? 0) / 1000, t1 - t0);
		gain.gain.setValueAtTime(fadeIn > 0 ? 0 : volume, t0);
		if (fadeIn > 0) gain.gain.linearRampToValueAtTime(volume, t0 + fadeIn);
		const fadeOut = Math.min((cue.fadeOutMs ?? 0) / 1000, t1 - t0 - fadeIn);
		if (fadeOut > 0) { gain.gain.setValueAtTime(volume, t1 - fadeOut); gain.gain.linearRampToValueAtTime(0, t1); }
		source.connect(gain).connect(context.destination);
		source.start(t0, trim);
		source.stop(t1);
		scheduled++;
	}
	return scheduled ? context.startRendering() : null;
}
