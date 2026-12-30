import { ENGINES, type EngineId } from "../../../server/shared/vehicleGearbox";

/** How an engine fires: `at` is when each cylinder goes off in its cycle of two turns, `hits` how hard, and the pipe it is heard through. */
interface Firing { at: readonly number[]; hits: readonly number[]; /** Hz, seconds it rings and weight, of what comes out of the pipe. */ pipe: readonly (readonly [number, number, number])[]; /** Hiss of each blow. */ rasp: number; /** Metal knock of a diesel. */ knock?: number; level: number }
const even = (n: number) => Array.from({ length: n }, (_, i) => i / n);
const FIRING: Record<EngineId, Firing> = {
	sport: { at: even(4), hits: [1, 0.86, 0.95, 0.82], pipe: [[190, 0.006, 1], [520, 0.0035, 0.8], [1350, 0.0016, 0.5]], rasp: 0.4, level: 0.8 },
	// Forty-five degrees between cylinders: that is where its limp comes from.
	twin: { at: [0, 0.4375], hits: [1, 0.85], pipe: [[92, 0.02, 1], [235, 0.009, 0.65], [610, 0.004, 0.3]], rasp: 0.38, level: 1 },
	single: { at: [0], hits: [1], pipe: [[125, 0.014, 1], [340, 0.007, 0.8], [980, 0.0028, 0.4]], rasp: 0.55, level: 1 },
	street: { at: even(4), hits: [1, 0.94, 0.98, 0.9], pipe: [[115, 0.011, 1], [270, 0.006, 0.45], [640, 0.0025, 0.16]], rasp: 0.2, level: 0.85 },
	race: { at: even(6), hits: [1, 0.92, 0.97, 0.88, 0.95, 0.9], pipe: [[170, 0.007, 1], [430, 0.004, 0.75], [1100, 0.0019, 0.45]], rasp: 0.3, level: 0.8 },
	// The two sides of a V8 share pipes unevenly: the same time between blows, but never the same blow.
	v8: { at: even(8), hits: [1, 0.55, 0.92, 0.7, 0.62, 1, 0.5, 0.85], pipe: [[78, 0.022, 1], [165, 0.012, 0.8], [420, 0.005, 0.35]], rasp: 0.32, level: 1 },
	diesel: { at: even(6), hits: [1, 0.9, 0.96, 0.86, 0.98, 0.9], pipe: [[62, 0.026, 1], [145, 0.013, 0.7], [330, 0.006, 0.25]], rasp: 0.25, knock: 0.5, level: 1 },
};
/** Shares of the revs that are drawn whole. In between two of them are mixed, so that the pipe keeps its size while the blows come closer. */
export const STEPS = [0.2, 0.48, 0.9] as const;

/** A piece of the engine turning steadily, that closes on itself. The gas open is sharp; let go it is dull and irregular. */
export function drawEngine(id: EngineId, revs: number, gas: boolean, rate: number): Float32Array<ArrayBuffer> {
	const spec = FIRING[id], cycle = 120 / (ENGINES[id].redline * revs), cycles = Math.max(4, Math.round(0.8 / cycle)), size = Math.max(1, Math.round(cycles * cycle * rate)), out = new Float32Array(size);
	let seed = 1; for (const c of id + revs + gas) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
	const chance = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
	const longest = Math.max(...spec.pipe.map((p) => p[1])) * 6, reach = Math.min(size, Math.ceil(longest * rate));
	// Four blows that are never quite alike, laid down again and again.
	const blows = Array.from({ length: 4 }, () => {
		const blow = new Float32Array(reach); let soft = 0;
		for (let i = 0; i < reach; i++) {
			const t = i / rate, rise = Math.min(1, t / (gas ? 0.0005 : 0.0016)); let v = 0;
			spec.pipe.forEach(([hz, ring, weight], k) => { v += weight * (gas || k === 0 ? 1 : 0.28 / k) * Math.exp(-t / ring) * Math.sin(2 * Math.PI * hz * t + 0.5 * k); });
			soft += (chance() * 2 - 1 - soft) * (gas ? 0.55 : 0.16);
			blow[i] = rise * (v + spec.rasp * (gas ? 1 : 0.7) * soft * Math.exp(-t / (spec.pipe[0][1] * 0.8)) + (spec.knock ?? 0) * (gas ? 1 : 0.6) * Math.exp(-t / 0.0012) * Math.sin(2 * Math.PI * 1850 * t));
		}
		return blow;
	});
	for (let n = 0; n < cycles; n++) spec.at.forEach((at, k) => {
		const from = Math.round(((n + at + (chance() - 0.5) * 0.006) / cycles) * size), hit = spec.hits[k] * (gas ? 0.92 + chance() * 0.16 : 0.45 + chance() * 0.75), blow = blows[Math.floor(chance() * 4)];
		for (let i = 0; i < reach; i++) out[(((from + i) % size) + size) % size] += blow[i] * hit;
	});
	let sum = 0, middle = 0; for (const v of out) middle += v; middle /= size; for (let i = 0; i < size; i++) { out[i] -= middle; sum += out[i] * out[i]; }
	const scale = (0.13 * spec.level) / Math.max(1e-6, Math.sqrt(sum / size));
	// Rounded at the top instead of cut: a pipe never clips.
	for (let i = 0; i < size; i++) out[i] = Math.tanh(out[i] * scale * 1.6) / 1.6;
	return out;
}

type Set = { load: AudioBuffer; coast: AudioBuffer }[];
const drawn = new WeakMap<BaseAudioContext, Map<EngineId, Set>>();
const RATE = 24000;
function buffers(context: BaseAudioContext, id: EngineId, only?: number): Set | null {
	let all = drawn.get(context); if (!all) drawn.set(context, all = new Map());
	let set = all.get(id); if (!set) all.set(id, set = []);
	const make = (revs: number, gas: boolean) => { const data = drawEngine(id, revs, gas, RATE), buffer = context.createBuffer(1, data.length, RATE); buffer.copyToChannel(data, 0); return buffer; };
	for (let i = set.length; i < STEPS.length; i++) { set.push({ load: make(STEPS[i], true), coast: make(STEPS[i], false) }); if (only !== undefined && i >= only) return null; }
	return set;
}
/** Draws the engines that a map has, one bit each time, before anybody gets on. */
export function prepareEngines(context: BaseAudioContext, ids: Iterable<EngineId>) {
	const left = [...new Set<EngineId>(ids)];
	const next = () => { const id = left[0]; if (!id) return; if (buffers(context, id, drawn.get(context)?.get(id)?.length ?? 0) || drawn.get(context)!.get(id)!.length === STEPS.length) left.shift(); if (left.length) setTimeout(next, 30); };
	setTimeout(next, 0);
}

/** An engine running. Whoever owns it says its revs and its gas every frame. */
export class EngineSound {
	private layers: { source: AudioBufferSourceNode; gain: GainNode; revs: number; gas: boolean }[] = [];
	private body: BiquadFilterNode; private level: GainNode; private gas = 0;
	constructor(private context: BaseAudioContext, readonly id: EngineId, to: AudioNode) {
		this.body = context.createBiquadFilter(); this.body.type = "lowpass"; this.body.frequency.value = 900; this.body.Q.value = 0.4;
		this.level = context.createGain(); this.level.gain.value = 0; this.body.connect(this.level).connect(to);
		buffers(context, id)!.forEach((step, i) => { for (const gas of [true, false]) {
			const source = context.createBufferSource(), gain = context.createGain(); source.buffer = gas ? step.load : step.coast; source.loop = true; gain.gain.value = 0;
			source.connect(gain).connect(this.body); source.start(0, 0); this.layers.push({ source, gain, revs: STEPS[i], gas });
		} });
	}
	/** `hush` 0–1 is what a change or the limiter takes away. */
	update(revs: number, gas: number, pitch: number, dt: number, lit: boolean, hush = 0) {
		const now = this.context.currentTime, at = Math.max(0.05, revs), set = (param: AudioParam, value: number, lag: number) => param.setTargetAtTime(value, now, lag);
		this.gas += (gas - this.gas) * (1 - Math.exp(-(gas > this.gas ? 22 : 14) * dt));
		const [a, b, c] = STEPS, mix = at <= a ? [1, 0, 0] : at < b ? [1 - (at - a) / (b - a), (at - a) / (b - a), 0] : at < c ? [0, 1 - (at - b) / (c - b), (at - b) / (c - b)] : [0, 0, 1];
		this.layers.forEach((layer, i) => { set(layer.source.playbackRate, at / layer.revs * pitch, 0.012); set(layer.gain.gain, Math.sqrt(mix[i >> 1] * (layer.gas ? this.gas : 1 - this.gas)), 0.02); });
		set(this.body.frequency, 700 + 2600 * at + 5200 * this.gas * (0.35 + 0.65 * at), 0.03);
		set(this.level.gain, lit ? (0.3 + 0.7 * at) * (0.5 + 0.5 * this.gas) * (1 - hush) : 0, hush ? 0.006 : lit ? 0.02 : 0.12);
	}
	stop(at: number) { for (const { source } of this.layers) source.stop(at); }
}
