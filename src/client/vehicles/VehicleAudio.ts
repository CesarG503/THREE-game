import * as THREE from "three";
import type { VehicleFeel } from "../../../server/shared/vehicleContract";
import { vehicleComfort } from "./vehicleComfort";

export interface EngineSignal { speed: number; maxSpeed: number; throttle: number; slip: number; airborne: boolean; /** 0–1: what turns the rotor or the propeller. Without it the sound follows the speed. */ power?: number; /** 0–1: how much the boost pushes. */ turbo?: number }
const GEARS = 4, MAX_VOICES = 3, REACH = 45;
const VOICES = {
	motorbike: { low: 58, high: 235, wave: "sawtooth", rough: 0.5, cut: 620 },
	buggy: { low: 38, high: 165, wave: "sawtooth", rough: 0.8, cut: 480 },
	electric: { low: 120, high: 760, wave: "triangle", rough: 0, cut: 2200 },
	car: { low: 46, high: 190, wave: "triangle", rough: 0.42, cut: 700 },
	/** `beat`: blades per second at full power. */
	helicopter: { low: 34, high: 62, wave: "sawtooth", rough: 0.9, cut: 420, beat: 13, air: 0.24 },
	boat: { low: 44, high: 132, wave: "sawtooth", rough: 0.7, cut: 430, air: 0.2 },
	plane: { low: 52, high: 128, wave: "sawtooth", rough: 0.6, cut: 640, beat: 27, air: 0.14 },
} as const;

/** Where a make-believe gearbox would be, 0–1. There is no engine simulation behind: it only gives the ear something to follow. */
export function virtualRevs(speed: number, maxSpeed: number, throttle: number) {
	const share = Math.min(1, Math.abs(speed) / Math.max(1, maxSpeed)), at = share * GEARS, gear = Math.min(GEARS - 1, Math.floor(at));
	return Math.min(1, 0.12 + (at - gear) * (gear ? 0.55 : 0.75) + (gear ? 0.2 : 0) + Math.abs(throttle) * 0.13);
}

class Voice {
	private main: OscillatorNode; private under: OscillatorNode; private filter: BiquadFilterNode; private engine: GainNode; private skid: GainNode; private wind: GainNode; private out: GainNode; private pan: StereoPannerNode; private beat: OscillatorNode | null = null; private spec: { beat?: number; air?: number };
	private loops: AudioBufferSourceNode[] = [];
	private revs = 0.1;
	constructor(private context: AudioContext, noise: AudioBuffer, private kind: keyof typeof VOICES) {
		const c = context, v = VOICES[kind], gain = (value: number) => { const g = c.createGain(); g.gain.value = value; return g; };
		this.out = gain(0); this.pan = c.createStereoPanner(); this.out.connect(this.pan).connect(c.destination);
		this.filter = c.createBiquadFilter(); this.filter.type = "lowpass"; this.filter.frequency.value = v.cut;
		this.engine = gain(0.16); this.spec = v as { beat?: number; air?: number };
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
			return level;
		};
		this.skid = loop("bandpass", 950, 2.5); this.wind = loop("lowpass", 520, 0.3);
	}
	update(s: EngineSignal, pitch: number, volume: number, pan: number, dt: number) {
		const now = this.context.currentTime, v = VOICES[this.kind], share = Math.min(1, Math.abs(s.speed) / Math.max(1, s.maxSpeed));
		this.revs += ((s.power === undefined ? virtualRevs(s.speed, s.maxSpeed, s.throttle) : 0.1 + 0.8 * s.power + 0.1 * share) - this.revs) * (1 - Math.exp(-9 * dt));
		const boost = s.turbo ?? 0, hz = (v.low + (v.high - v.low) * this.revs) * pitch * (1 + 0.12 * boost), load = Math.abs(s.throttle), to = (param: AudioParam, value: number, lag = 0.05) => param.setTargetAtTime(value, now, lag);
		to(this.main.frequency, hz); to(this.under.frequency, hz / 2);
		to(this.filter.frequency, v.cut * (0.8 + this.revs * 1.8 + load * 0.9));
		to(this.engine.gain, 0.09 + 0.07 * this.revs + 0.05 * load, 0.08);
		to(this.skid.gain, s.airborne ? 0 : Math.min(0.32, Math.max(0, s.slip - 0.25) * 0.6), 0.04);
		to(this.wind.gain, share * share * 0.3 + boost * 0.22 + (this.spec.air ?? 0) * Math.max(share, this.spec.beat ? this.revs : 0), 0.15);
		if (this.beat) to(this.beat.frequency, Math.max(0.6, this.spec.beat! * this.revs), 0.1);
		to(this.out.gain, volume, 0.06); to(this.pan.pan, pan, 0.06);
	}
	stop() {
		this.out.gain.setTargetAtTime(0, this.context.currentTime, 0.08);
		const end = this.context.currentTime + 0.5;
		for (const node of [this.main, this.under, ...this.loops, ...(this.beat ? [this.beat] : [])]) node.stop(end);
		this.main.onended = () => { this.out.disconnect(); this.pan.disconnect(); };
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
	/** Everyone being driven right now. Whoever is not in the list falls silent. */
	update(driven: { vehicle: THREE.Object3D; feel: VehicleFeel; signal: EngineSignal; own: boolean }[], camera: THREE.Camera | undefined, dt: number) {
		const { sound } = vehicleComfort();
		const heard = !sound || !camera || (typeof document !== "undefined" && document.hidden) ? [] : driven.filter((d) => d.feel.sound !== "none")
			.map((d) => ({ ...d, away: d.vehicle.position.distanceTo(camera.position) })).filter((d) => d.own || d.away < REACH).sort((a, b) => Number(b.own) - Number(a.own) || a.away - b.away).slice(0, MAX_VOICES);
		for (const [vehicle, voice] of this.voices) if (!heard.some((h) => h.vehicle === vehicle)) { voice.stop(); this.voices.delete(vehicle); }
		if (!heard.length) { this.rest(); return; }
		const context = this.context();
		if (!context) return;
		VehicleAudio.users.add(this);
		if (context.state === "suspended") void context.resume().catch(() => {});
		for (const { vehicle, feel, signal, away, own } of heard) {
			let voice = this.voices.get(vehicle);
			if (!voice) this.voices.set(vehicle, voice = new Voice(context, VehicleAudio.noise!, feel.sound as keyof typeof VOICES));
			this.local.copy(vehicle.position).applyMatrix4(camera!.matrixWorldInverse);
			voice.update(signal, feel.soundPitch, sound * (own ? 1 : 0.8) / (1 + Math.max(0, away - 5) / 7), own ? 0 : THREE.MathUtils.clamp(this.local.x / 20, -0.8, 0.8), dt);
		}
	}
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
	dispose() { for (const voice of this.voices.values()) voice.stop(); this.voices.clear(); this.rest(); }
}
