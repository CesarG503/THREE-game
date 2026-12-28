import type { MotionComposition } from "../../../../server/shared/viperMotionContract";

type Resolve = (layerId: string) => HTMLElement | undefined;
interface PreviewClock { onUpdate(listener: (time: number, playing: boolean) => void): () => void }

/**
 * Layer `life` (when a layer exists on the composition clock): hidden before `start`, hidden again after `end`.
 * It toggles `visibility`, so it never fights the layer's own opacity tracks, and the same instant always gives
 * the same picture whether the clock plays, is scrubbed or seeks (preview) or runs live (game).
 */
export class MotionLayerLifecycle {
	private readonly entries: Array<{ id: string; start: number; end: number }>;
	private timers: ReturnType<typeof setTimeout>[] = [];

	constructor(composition: MotionComposition, private readonly resolve: Resolve) {
		const speed = composition.speed ?? 1;
		this.entries = (composition.layers || [])
			.filter((layer) => layer.life && !layer.hidden && !layer.spatial) // spatial layers: SpatialCompositionScene draws them by the same rule
			.map((layer) => ({ id: layer.id, start: (layer.life!.start ?? 0) / speed, end: layer.life!.end !== undefined ? layer.life!.end / speed : Infinity }));
		this.spatial = (composition.layers || [])
			.filter((layer) => layer.life && !layer.hidden && layer.spatial)
			.map((layer) => ({ start: (layer.life!.start ?? 0) / speed, end: layer.life!.end !== undefined ? layer.life!.end / speed : Infinity }));
	}

	/** Spatial layers with a life: drawn by SpatialCompositionScene, counted here so the entrance lasts long enough. */
	private readonly spatial: Array<{ start: number; end: number }>;

	get active(): boolean { return this.entries.length > 0; }

	/** The last instant a layer appears or leaves (playback ms): the entrance should last at least this long. */
	get lastInstant(): number {
		return [...this.entries, ...this.spatial].reduce((max, e) => Math.max(max, e.start, Number.isFinite(e.end) ? e.end : 0), 0);
	}

	/** Shows each layer as it is at `timeMs` of the playback clock (enter starts at 0). */
	apply(timeMs: number): void {
		for (const entry of this.entries) {
			const node = this.resolve(entry.id);
			if (node) node.style.visibility = timeMs >= entry.start && timeMs < entry.end ? "" : "hidden";
		}
	}

	connectPreview(preview: PreviewClock): () => void {
		return this.active ? preview.onUpdate((time) => this.apply(time)) : () => {};
	}

	/** Live playback from 0 (game): the start state now, then one timer per change. */
	playLive(): void {
		this.stop();
		this.apply(0);
		const instants = new Set<number>();
		for (const entry of this.entries) { if (entry.start > 0) instants.add(entry.start); if (Number.isFinite(entry.end)) instants.add(entry.end); }
		for (const at of instants) this.timers.push(setTimeout(() => this.apply(at), at));
	}

	/** The composed frame (posters, reduced motion): every layer as it is at the end of the entrance. */
	applyFinal(enterEndMs: number): void { this.apply(enterEndMs); }

	stop(): void {
		for (const timer of this.timers) clearTimeout(timer);
		this.timers = [];
	}
}
