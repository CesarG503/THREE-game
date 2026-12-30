import * as THREE from "three";
import type { VehicleFeel } from "../../../server/shared/vehicleContract";
import { newGearState, normalizeGearbox, stepGearbox, type EngineId, type GearState, type VehicleGearbox } from "../../../server/shared/vehicleGearbox";
import { EngineSound, prepareEngines } from "./engineSound";
import { vehicleComfort } from "./vehicleComfort";
import { vehicleDefinition } from "./vehicleDefinition";

export interface EngineSignal { speed: number; maxSpeed: number; throttle: number; slip: number; airborne: boolean; /** 0–1: what turns the rotor or the propeller. Without it the sound follows the speed. */ power?: number; /** A real gearbox and the engine in it. Without them the revs are guessed from the speed. */ gears?: Readonly<GearState>; box?: Readonly<VehicleGearbox>; /** 0–1: the gas, when it is not what `throttle` says. */ gas?: number; /** 0–1: how much the boost pushes. */ turbo?: number; /** False while the engine waits to be started. */ on?: boolean; horn?: boolean; /** Sliding over something that is not tarmac. */ loose?: boolean }
const GEARS = 4, MAX_VOICES = 3, REACH = 45;
const VOICES = {
	motorbike: { low: 58, high: 235, wave: "sawtooth", rough: 0.5, cut: 620 },
	buggy: { low: 38, high: 165, wave: "sawtooth", rough: 0.8, cut: 480 },
	electric: { low: 120, high: 760, wave: "triangle", rough: 0, cut: 2200 },
	car: { low: 46, high: 190, wave: "triangle", rough: 0.42, cut: 700 },
	heavy: { low: 26, high: 84, wave: "sawtooth", rough: 0.95, cut: 360 },
	/** `beat`: blades per second at full power. */
	helicopter: { low: 34, high: 62, wave: "sawtooth", rough: 0.9, cut: 420, beat: 13, air: 0.24 },
	boat: { low: 44, high: 132, wave: "sawtooth", rough: 0.7, cut: 430, air: 0.2 },
	plane: { low: 52, high: 128, wave: "sawtooth", rough: 0.6, cut: 640, beat: 27, air: 0.14 },
	magic: { low: 196, high: 392, wave: "sine", rough: 0.04, cut: 1500, beat: 5, air: 0.1 },
	/** `still`: silent until it moves. The beat is its steps. */
	creature: { low: 34, high: 52, wave: "triangle", rough: 0.7, cut: 260, beat: 9, still: true },
} as const;

/** The two notes of each family. */
const HORNS: Partial<Record<keyof typeof VOICES, readonly [number, number]>> = { motorbike: [494, 622], buggy: [349, 440], electric: [523, 659], car: [370, 466], boat: [147, 185], heavy: [220, 277], magic: [784, 988], creature: [196, 233] };
export const hasHorn = (feel: VehicleFeel) => feel.horn !== "none" && Object.hasOwn(HORNS, feel.sound);
/** Sounds of something that burns petrol: the engine of its gearbox takes their place. */
const MOTORS = new Set<string>(["motorbike", "buggy", "car", "heavy"]);
const CRANK = 0.45;

/** Where a make-believe gearbox would be, 0–1. There is no engine simulation behind: it only gives the ear something to follow. */
export function virtualRevs(speed: number, maxSpeed: number, throttle: number) {
	const share = Math.min(1, Math.abs(speed) / Math.max(1, maxSpeed)), at = share * GEARS, gear = Math.min(GEARS - 1, Math.floor(at));
	return Math.min(1, 0.12 + (at - gear) * (gear ? 0.55 : 0.75) + (gear ? 0.2 : 0) + Math.abs(throttle) * 0.13);
}

class Voice {
	private main: OscillatorNode; private under: OscillatorNode; private filter: BiquadFilterNode; private engine: GainNode; private skid: GainNode; private wind: GainNode; private jet: GainNode; private jetTone: BiquadFilterNode; private out: GainNode; private pan: StereoPannerNode; private beat: OscillatorNode | null = null; private spec: { beat?: number; air?: number };
	private loops: AudioBufferSourceNode[] = [];
	private revs = 0.1; private motor: EngineSound | null = null; private wasGas = 0; private angry = 0; private since = 9; bangs = 0;
	private on = false; private cranked = 0; private boosted = 0; private crank: GainNode; private horn: GainNode | null = null; private wall: BiquadFilterNode; private skidTone!: BiquadFilterNode; private notes: OscillatorNode[] = [];
	constructor(private context: AudioContext, private noise: AudioBuffer, private kind: keyof typeof VOICES, readonly engineId?: EngineId) {
		const c = context, v = VOICES[kind], gain = (value: number) => { const g = c.createGain(); g.gain.value = value; return g; };
		this.out = gain(0); this.pan = c.createStereoPanner(); this.wall = c.createBiquadFilter(); this.wall.type = "lowpass"; this.wall.frequency.value = 20000;
		this.out.connect(this.wall).connect(this.pan).connect(c.destination);
		this.filter = c.createBiquadFilter(); this.filter.type = "lowpass"; this.filter.frequency.value = v.cut;
		this.engine = gain(0); this.spec = v as { beat?: number; air?: number };
		if (this.spec.beat) {
			// The blades open and close the sound as they pass.
			const chop = gain(0.62), depth = gain(0.38); this.beat = c.createOscillator(); this.beat.frequency.value = 1; this.beat.connect(depth).connect(chop.gain); this.beat.start();
			this.filter.connect(chop).connect(this.engine); this.engine.connect(this.out);
		} else this.filter.connect(this.engine).connect(this.out);
		this.main = c.createOscillator(); this.main.type = v.wave; this.main.connect(this.filter);
		this.under = c.createOscillator(); this.under.type = "square"; const under = gain(v.rough * 0.5); this.under.connect(under).connect(this.filter);
		this.main.frequency.value = v.low; this.under.frequency.value = v.low / 2;
		this.main.start(); this.under.start();
		const loop = (type: BiquadFilterType, frequency: number, q: number) => {
			const source = c.createBufferSource(), filter = c.createBiquadFilter(), level = gain(0);
			source.buffer = noise; source.loop = true; filter.type = type; filter.frequency.value = frequency; filter.Q.value = q;
			source.connect(filter).connect(level).connect(this.out); source.start(0, Math.random()); this.loops.push(source);
			return { level, filter };
		};
		const skid = loop("bandpass", 950, 2.5); this.skid = skid.level; this.skidTone = skid.filter; this.wind = loop("lowpass", 520, 0.3).level;
		const jet = loop("bandpass", 260, 0.8); this.jet = jet.level; this.jetTone = jet.filter;
		const note = (type: OscillatorType, hz: number, to: AudioNode) => { const o = c.createOscillator(); o.type = type; o.frequency.value = hz; o.connect(to); o.start(); this.notes.push(o); return o; };
		// The starter: a coarse note chopped a few times before the engine catches.
		this.crank = gain(0); this.crank.connect(this.out); const teeth = gain(0.5); teeth.connect(this.crank); note("square", v.low * 1.7, teeth); const chug = gain(0.5); chug.connect(teeth.gain); note("sine", 11, chug);
		if (engineId) this.motor = new EngineSound(c, engineId, this.out);
		const horn = HORNS[kind];
		if (horn) { const tone = c.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = horn[0] * 5; this.horn = gain(0); tone.connect(this.horn).connect(this.out); for (const hz of horn) note("sawtooth", hz, tone); }
	}
	update(s: EngineSignal, pitch: number, volume: number, pan: number, dt: number, inside = false) {
		const now = this.context.currentTime, v = VOICES[this.kind], share = Math.min(1, Math.abs(s.speed) / Math.max(1, s.maxSpeed));
		// The revs of a gearbox already have their own weight: smoothing them again would hide the change.
		if (this.motor && s.gears) this.revs = s.gears.revs;
		else this.revs += ((s.power === undefined ? virtualRevs(s.speed, s.maxSpeed, s.throttle) : 0.1 + 0.8 * s.power + 0.1 * share) - this.revs) * (1 - Math.exp(-9 * dt));
		const on = s.on !== false; if (on && !this.on) this.cranked = CRANK; this.on = on; this.cranked = Math.max(0, this.cranked - dt);
		const lit = on && !this.cranked; if (!lit) this.revs *= Math.exp(-6 * dt);
		const boost = s.turbo ?? 0, hz = (v.low + (v.high - v.low) * this.revs) * pitch * (1 + 0.16 * boost), load = Math.abs(s.throttle), to = (param: AudioParam, value: number, lag = 0.05) => param.setTargetAtTime(value, now, lag);
		to(this.main.frequency, hz); to(this.under.frequency, hz / 2);
		to(this.filter.frequency, v.cut * (0.8 + this.revs * 1.8 + load * 0.9));
		to(this.engine.gain, lit && !this.motor ? (0.09 + 0.07 * this.revs + 0.05 * load) * ("still" in v ? s.airborne ? 0 : Math.min(1, share * 6) : 1) : 0, lit ? 0.08 : 0.14);
		if (this.motor && s.gears && s.box) this.run(s, s.gears, s.box, pitch * (1 + 0.05 * boost), volume, dt, lit, inside);
		to(this.crank.gain, on && this.cranked ? 0.09 : 0, 0.02);
		if (this.horn) to(this.horn.gain, s.horn ? 0.12 : 0, 0.012);
		// Behind the glass the high end is lost.
		to(this.wall.frequency, inside ? 1500 : 20000, 0.12);
		to(this.skidTone.frequency, s.loose ? 380 : 950, 0.08); to(this.skidTone.Q, s.loose ? 0.6 : 2.5, 0.08);
		// A jet that opens as it pushes, over whatever engine it has.
		to(this.jet.gain, lit || boost ? boost * 0.34 : 0, boost > this.boosted ? 0.03 : 0.1); to(this.jetTone.frequency, 260 + 1100 * boost + 500 * share, 0.12);
		if (boost > 0.05 && this.boosted < 0.05) this.burst(volume);
		if (this.boosted > 0.5 && boost < 0.3) { this.release(volume); this.boosted = 0; } else this.boosted = Math.max(boost, boost < 0.05 ? 0 : this.boosted);
		to(this.skid.gain, s.airborne ? 0 : Math.min(0.32, Math.max(0, s.slip - 0.25) * 0.6), 0.04);
		to(this.wind.gain, share * share * 0.3 + boost * 0.12 + (this.spec.air ?? 0) * Math.max(share, this.spec.beat ? this.revs : 0), 0.15);
		if (this.beat) to(this.beat.frequency, Math.max(0.6, this.spec.beat! * this.revs), 0.1);
		to(this.out.gain, volume, 0.06); to(this.pan.pan, pan, 0.06);
	}
	/** An engine with gears: what is heard is where its revs and its gas really are. */
	private run(s: EngineSignal, gears: Readonly<GearState>, box: Readonly<VehicleGearbox>, pitch: number, volume: number, dt: number, lit: boolean, inside: boolean) {
		const changing = gears.cut > 0, gas = changing ? gears.blip > 0 ? 0.8 : 0 : gears.blip > 0 ? 0.8 : s.gas ?? (s.throttle * s.speed < -0.5 ? 0 : Math.abs(s.throttle));
		this.motor!.update(gears.revs, gas, pitch, dt, lit, gears.limiter === 1 ? 0.8 : changing && gears.blip <= 0 ? 0.55 : 0);
		// Unburnt petrol going off in the pipe: once at each change up, and a few times after letting go high up.
		if (gears.since < this.since && gears.since < 0.1 && gears.blip <= 0) this.bang(volume * (gears.shove > 0 ? 1.25 : 0.7), inside);
		this.since = gears.since;
		if (box.pops && lit) {
			if (this.wasGas > 0.5 && gas < 0.1 && !changing && gears.revs > 0.55) this.angry = 1.1;
			if (gas > 0.2) this.angry = 0;
			if (this.angry > 0) { this.angry -= dt; if (Math.random() < dt * 11 * Math.min(1, this.angry) * gears.revs) this.bang(volume * (0.35 + Math.random() * 0.5), inside); }
			if (gears.limiter === 1 && Math.random() < dt * 5) this.bang(volume * 0.4, inside);
		}
		if (!changing) this.wasGas = gas;
	}
	private bang(volume: number, inside: boolean) {
		this.bangs++;
		const c = this.context, now = c.currentTime, source = c.createBufferSource(), filter = c.createBiquadFilter(), level = c.createGain();
		source.buffer = this.noise; filter.type = "lowpass"; filter.frequency.setValueAtTime((inside ? 600 : 2200) * (0.7 + Math.random() * 0.6), now); filter.frequency.exponentialRampToValueAtTime(120, now + 0.09); level.gain.setValueAtTime(0.38 * volume, now); level.gain.exponentialRampToValueAtTime(0.0005, now + 0.13);
		source.connect(filter).connect(level).connect(this.pan); source.start(now, Math.random(), 0.15);
	}
	/** The blow when the turbo lights. */
	private burst(volume: number) {
		const c = this.context, now = c.currentTime, source = c.createBufferSource(), filter = c.createBiquadFilter(), level = c.createGain();
		source.buffer = this.noise; filter.type = "lowpass"; filter.frequency.setValueAtTime(180, now); filter.frequency.exponentialRampToValueAtTime(2400, now + 0.12); filter.frequency.exponentialRampToValueAtTime(200, now + 0.5); level.gain.setValueAtTime(0.5 * volume, now); level.gain.exponentialRampToValueAtTime(0.0005, now + 0.5);
		source.connect(filter).connect(level).connect(this.pan); source.start(now, Math.random(), 0.55);
	}
	/** The valve that empties the turbo when it lets go. */
	private release(volume: number) {
		const c = this.context, now = c.currentTime, source = c.createBufferSource(), filter = c.createBiquadFilter(), level = c.createGain();
		source.buffer = this.noise; filter.type = "highpass"; filter.frequency.value = 2600; level.gain.setValueAtTime(0.22 * volume, now); level.gain.exponentialRampToValueAtTime(0.0005, now + 0.38);
		source.connect(filter).connect(level).connect(this.pan); source.start(now, Math.random(), 0.4);
	}
	stop() {
		this.out.gain.setTargetAtTime(0, this.context.currentTime, 0.08);
		const end = this.context.currentTime + 0.5;
		this.motor?.stop(end); for (const node of [this.main, this.under, ...this.loops, ...this.notes, ...(this.beat ? [this.beat] : [])]) node.stop(end);
		this.main.onended = () => { this.out.disconnect(); this.wall.disconnect(); this.pan.disconnect(); };
	}
}

/** Engine, tyres and wind, made on the fly: no sound files. One context per page, a few voices, silent and suspended when nobody drives. */
export class VehicleAudio {
	private static context: AudioContext | null = null;
	private static noise: AudioBuffer | null = null;
	private static users = new Set<VehicleAudio>();
	private voices = new Map<THREE.Object3D, Voice>();
	private lastHit = -Infinity;
	private local = new THREE.Vector3();
	get active() { return this.voices.size; }

	private context(): AudioContext | null {
		if (typeof AudioContext === "undefined") return null;
		if (!VehicleAudio.context) {
			const c = VehicleAudio.context = new AudioContext(), noise = VehicleAudio.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), data = noise.getChannelData(0);
			for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
		}
		return VehicleAudio.context;
	}
	/** Opening the sound device can hold the page for half a second, so it is done with the first picture of a map that has vehicles that sound, not when somebody gets on. It stays suspended until then. */
	warm(vehicles: readonly THREE.Object3D[]) {
		if (VehicleAudio.context || !vehicleComfort().sound) return;
		if (!vehicles.some((vehicle) => (vehicleDefinition(vehicle)?.feel?.sound ?? "none") !== "none")) return;
		const context = this.context(), engines = vehicles.flatMap((v) => (MOTORS.has(vehicleDefinition(v)?.feel?.sound ?? "") ? normalizeGearbox(v.userData.logicProperties?.gearbox)?.engine ?? [] : []));
		if (context && engines.length) prepareEngines(context, engines);
	}
	/** Everyone being driven right now. Whoever is not in the list falls silent. */
	update(driven: { vehicle: THREE.Object3D; feel: VehicleFeel; signal: EngineSignal; own: boolean; inside?: boolean }[], camera: THREE.Camera | undefined, dt: number) {
		const { sound } = vehicleComfort();
		const heard = !sound || !camera || (typeof document !== "undefined" && document.hidden) ? [] : driven.filter((d) => d.feel.sound !== "none")
			.map((d) => ({ ...d, away: d.vehicle.position.distanceTo(camera.position) })).filter((d) => d.own || d.away < REACH).sort((a, b) => Number(b.own) - Number(a.own) || a.away - b.away).slice(0, MAX_VOICES);
		for (const [vehicle, voice] of this.voices) if (!heard.some((h) => h.vehicle === vehicle)) { voice.stop(); this.voices.delete(vehicle); }
		if (!heard.length) { this.rest(); return; }
		const context = this.context();
		if (!context) return;
		VehicleAudio.users.add(this);
		if (context.state === "suspended") void context.resume().catch(() => {});
		for (const { vehicle, feel, signal, away, own, inside } of heard) {
			let voice = this.voices.get(vehicle);
			const engine = signal.gears && signal.box && MOTORS.has(feel.sound) ? signal.box.engine : undefined;
			// Another engine is another voice; the horn and the tyres start again with it.
			if (voice && voice.engineId !== engine) { voice.stop(); voice = undefined; }
			if (!voice) this.voices.set(vehicle, voice = new Voice(context, VehicleAudio.noise!, feel.sound as keyof typeof VOICES, engine));
			this.local.copy(vehicle.position).applyMatrix4(camera!.matrixWorldInverse);
			voice.update(signal, feel.soundPitch, sound * (own ? 1 : 0.8) / (1 + Math.max(0, away - 5) / 7), own ? 0 : THREE.MathUtils.clamp(this.local.x / 20, -0.8, 0.8), dt, inside);
		}
	}
	/** Lets a creator hear an engine without driving: pulled through three gears and let go. */
	listen(box: VehicleGearbox, sound: string, pitch: number) {
		const context = this.context(), volume = vehicleComfort().sound; if (!context || !volume || !MOTORS.has(sound)) return;
		void context.resume().catch(() => {}); clearInterval(this.trial); this.trialVoice?.stop();
		const voice = this.trialVoice = new Voice(context, VehicleAudio.noise!, sound as keyof typeof VOICES, box.engine), state = newGearState(), auto = { ...box, mode: "auto" as const, gears: 3 }; let v = 0, at = 0;
		VehicleAudio.users.add(this);
		this.trial = setInterval(() => {
			const dt = 1 / 40, throttle = at < 0.8 ? 0 : at < 4 ? 1 : 0; at += dt;
			for (let i = 0; i < 2; i++) { const d = stepGearbox(auto, state, dt / 2, { speed: v, maxSpeed: 20, reverseSpeed: 5, throttle, grounded: true }); v = throttle ? Math.min(20, d.limit, v + 9 * d.pull * dt / 2) : Math.max(0, v - (3 + d.hold) * dt / 2); }
			voice.update({ speed: v, maxSpeed: 20, throttle, slip: 0, airborne: false, gears: state, box }, pitch, volume, 0, dt);
			if (at > 6.4) { clearInterval(this.trial); voice.stop(); if (this.trialVoice === voice) this.trialVoice = null; if (!this.voices.size) this.rest(); }
		}, 25);
	}
	private trial: ReturnType<typeof setInterval> | undefined; private trialVoice: Voice | null = null;
	/** Bangs at the exhaust so far, for whoever draws their flame. */
	pops(vehicle: THREE.Object3D) { return this.voices.get(vehicle)?.bangs ?? 0; }
	/** A knock or a landing. `strength` 0–1. */
	hit(strength: number) {
		const { sound } = vehicleComfort(), context = VehicleAudio.context;
		if (!context || !sound || !this.voices.size || context.currentTime - this.lastHit < 0.12) return;
		this.lastHit = context.currentTime;
		const source = context.createBufferSource(), filter = context.createBiquadFilter(), level = context.createGain(), now = context.currentTime;
		source.buffer = VehicleAudio.noise; filter.type = "lowpass"; filter.frequency.setValueAtTime(420, now); filter.frequency.exponentialRampToValueAtTime(70, now + 0.22);
		level.gain.setValueAtTime(Math.min(0.9, 0.15 + strength * 0.8) * sound, now); level.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
		source.connect(filter).connect(level).connect(context.destination); source.start(now, Math.random(), 0.3);
	}
	private rest() {
		if (!VehicleAudio.users.delete(this) || VehicleAudio.users.size) return;
		const { context } = VehicleAudio;
		setTimeout(() => { if (!VehicleAudio.users.size && context?.state === "running") void context.suspend().catch(() => {}); }, 700);
	}
	dispose() { clearInterval(this.trial); this.trialVoice?.stop(); this.trialVoice = null; for (const voice of this.voices.values()) voice.stop(); this.voices.clear(); this.rest(); }
}
