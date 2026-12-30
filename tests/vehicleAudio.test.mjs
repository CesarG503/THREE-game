import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

let server, VehicleAudio, contexts = [];
const param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; }, setValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime(v) { this.value = v; } });
class Context {
  currentTime = 0; sampleRate = 100; state = 'running'; destination = {}; made = [];
  constructor() { contexts.push(this); }
  node(kind) { const n = { kind, live: false, gain: param(), frequency: param(), Q: param(), pan: param(), connect(to) { (n.to ??= []).push(to); return to; }, disconnect() {}, start() { n.live = true; }, stop() { n.live = false; } }; this.made.push(n); return n; }
  createBuffer() { return { getChannelData: () => new Float32Array(4) }; }
  createGain() { return this.node('gain'); } createStereoPanner() { return this.node('pan'); } createBiquadFilter() { return this.node('filter'); } createOscillator() { return this.node('osc'); } createBufferSource() { return this.node('source'); }
  resume() { this.state = 'running'; return Promise.resolve(); } suspend() { this.state = 'suspended'; return Promise.resolve(); }
}
before(async () => { globalThis.AudioContext = Context; server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); ({ VehicleAudio } = await server.ssrLoadModule('/src/client/vehicles/VehicleAudio.ts')); });
after(() => { delete globalThis.AudioContext; return server.close(); });
const camera = new THREE.PerspectiveCamera(), feel = (sound, extra) => ({ sound, soundPitch: 1, ...extra });
const still = { speed: 0, maxSpeed: 20, throttle: 0, slip: 0, airborne: false };
const play = (audio, vehicle, sound, signal, seconds = 0.02, inside = false) => { for (let t = 0; t < seconds; t += 0.02) audio.update([{ vehicle, feel: feel(sound), signal: { ...still, ...signal }, own: true, inside }], camera, 0.02); return [...audio.voices.values()][0]; };

test('the sound device opens with the first vehicle that sounds, once, and not for silent ones', () => {
  const audio = new VehicleAudio(), parked = (sound) => { const v = new THREE.Object3D(); if (sound) v.userData.logicProperties = { vehicle: { feel: { sound } } }; return v; };
  audio.warm([]); audio.warm([parked(), parked('none')]); assert.equal(contexts.length, 0);
  audio.warm([parked('none'), parked('car')]); assert.equal(contexts.length, 1); assert.equal(audio.active, 0);
  audio.warm([parked('buggy')]); play(audio, new THREE.Object3D(), 'car', {}); assert.equal(contexts.length, 1, 'getting on reuses it'); audio.dispose();
});
test('starter, idle and stop are heard in that order', () => {
  const audio = new VehicleAudio(), car = new THREE.Object3D(); let voice = play(audio, car, 'car', { on: false }); assert.equal(voice.engine.gain.value, 0);
  voice = play(audio, car, 'car', { on: true }); assert.ok(voice.crank.gain.value > 0); assert.equal(voice.engine.gain.value, 0);
  play(audio, car, 'car', { on: true }, 0.7); assert.equal(voice.crank.gain.value, 0); assert.ok(voice.engine.gain.value > 0.08, 'idles while still');
  play(audio, car, 'car', { on: false }); assert.equal(voice.engine.gain.value, 0); audio.dispose();
});
test('horns differ by family and fliers have none', () => {
  const audio = new VehicleAudio(), tones = {};
  for (const sound of ['motorbike', 'buggy', 'car', 'boat', 'electric']) { const v = new THREE.Object3D(), voice = play(audio, v, sound, { horn: true }); assert.ok(voice.horn.gain.value > 0); tones[voice.notes.at(-1).frequency.value] = sound; play(audio, v, sound, { horn: false }); assert.equal(voice.horn.gain.value, 0); audio.dispose(); }
  assert.equal(Object.keys(tones).length, 5); assert.equal(play(audio, new THREE.Object3D(), 'plane', { horn: true }).horn, null); audio.dispose();
});
test('ground, cabin and turbo change what is heard', () => {
  const audio = new VehicleAudio(), car = new THREE.Object3D(), voice = play(audio, car, 'car', { slip: 0.9 }); const road = voice.skidTone.frequency.value;
  play(audio, car, 'car', { slip: 0.9, loose: true }, 0.02, true); assert.ok(voice.skidTone.frequency.value < road); assert.ok(voice.wall.frequency.value < 2000);
  play(audio, car, 'car', { turbo: 1 }, 0.2); const c = contexts.at(-1), blows = () => c.made.filter(n => n.kind === 'filter' && n.type === 'highpass').length; assert.equal(blows(), 0);
  for (let i = 10; i >= 0; i--) play(audio, car, 'car', { turbo: i / 10 }); assert.equal(blows(), 1); audio.dispose();
});
test('everything it started is stopped', () => {
  const audio = new VehicleAudio(), c = contexts.at(-1); play(audio, new THREE.Object3D(), 'helicopter', { power: 1 }); audio.dispose();
  assert.equal(c.made.filter(n => n.live && n.type !== undefined && n.kind === 'osc').length, 0); assert.equal(audio.active, 0);
});
test('each engine is drawn from its own firing: it closes on itself, never clips and sounds different from the rest', async () => {
  const { drawEngine } = await server.ssrLoadModule('/src/client/vehicles/engineSound.ts'), { ENGINES } = await server.ssrLoadModule('/server/shared/vehicleGearbox.ts');
  const print = (d) => { const bands = [60, 120, 250, 500, 1000, 2000].map(hz => { let re = 0, im = 0, sum = 0; for (let k = 0; k < 6; k++) { re = im = 0; const f = hz * (1 + k * 0.13); for (let i = 0; i < d.length; i += 2) { re += d[i] * Math.cos(2 * Math.PI * f * i / 24000); im += d[i] * Math.sin(2 * Math.PI * f * i / 24000); } sum += re * re + im * im; } return Math.sqrt(sum); }), all = Math.hypot(...bands); return bands.map(b => b / all); };
  const seen = {};
  for (const id of Object.keys(ENGINES)) for (const revs of [0.2, 0.48, 0.9]) {
    const load = drawEngine(id, revs, true, 24000), coast = drawEngine(id, revs, false, 24000);
    for (const d of [load, coast]) { let top = 0, step = 0; for (let i = 0; i < d.length; i++) { assert.ok(Number.isFinite(d[i])); top = Math.max(top, Math.abs(d[i])); if (i) step = Math.max(step, Math.abs(d[i] - d[i - 1])); } assert.ok(top > 0.1 && top < 0.63, `${id} ${revs} ${top}`); assert.ok(Math.abs(d[0] - d.at(-1)) <= step, `${id} ${revs} seam`); }
    if (revs === 0.48) seen[id] = print(load);
  }
  const ids = Object.keys(seen); ids.forEach((a, i) => ids.slice(i + 1).forEach(b => assert.ok(Math.hypot(...seen[a].map((v, k) => v - seen[b][k])) > 0.12, `${a} and ${b} sound alike`)));
});
