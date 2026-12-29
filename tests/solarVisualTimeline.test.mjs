import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { normalizeSolarVisualTimeline: normalize, sampleSolarVisualPoints: sample, formatSolarPointTime } =
  await server.ssrLoadModule("/src/client/platform/solarVisualTimeline.ts");
const { DayCycle, chances, normalizeDayProfiles, environmentSignals } =
  await server.ssrLoadModule("/src/client/platform/dayCycle.ts");
const { interpolateTimelineState, normalizeTimeline, setKeyframeStartTime, setKeyframeDuration, formatTimeOfDayHHMM } =
  await server.ssrLoadModule("/src/client/platform/timelineDefaults.ts");
const { sampleCameraLayers } = await server.ssrLoadModule("/src/client/fx/DayCameraLayers.ts");
const { layer, normalizeCameraLayers } = await server.ssrLoadModule("/src/client/fx/CameraShaderSettings.ts");

const point = (id, time, size) => ({ id, time, size, glowIntensity: size, glowSize: size, color: "#ffffff" });

test("migrates existing sizes, colors and halos without changing the daytime plateau", () => {
  const timeline = normalize({
    solarPathSunriseTime: 4, solarPathSunsetTime: 20,
    solarVisualSunriseSize: 1.1, solarVisualNoonSize: 2, solarVisualSunsetSize: 3,
    solarVisualSunriseColor: "#ff9933", solarVisualMoonSize: 1.4, solarVisualMoonGlowIntensity: 1.7
  });
  assert.equal(sample(timeline.sun, 4).size, 1.1);
  assert.equal(sample(timeline.sun, 12).size, 2);
  assert.equal(sample(timeline.sun, 14).size, 2);
  assert.equal(sample(timeline.sun, 20).size, 3);
  assert.equal(sample(timeline.sun, 4).color, "#ff9933");
  assert.equal(sample(timeline.moon, 23).size, 1.4);
  assert.equal(sample(timeline.moon, 0).glowIntensity, 1.7);
});

test("interpolates all appearance values continuously through midnight", () => {
  const timeline = normalize({ solarVisualTimeline: { sun: [point("late", 22, 1), point("early", 2, 3)] } });
  for (const key of ["size", "glowIntensity", "glowSize"]) {
    assert.equal(sample(timeline.sun, 0)[key], 2);
    assert.ok(Math.abs(sample(timeline.sun, 23.99999)[key] - sample(timeline.sun, 0.00001)[key]) < 0.0001);
    assert.equal(sample(timeline.sun, 2)[key], 3);
    assert.ok(Math.abs(sample(timeline.sun, 1.99999)[key] - sample(timeline.sun, 2.00001)[key]) < 0.0001);
  }
});

test("a single point stays constant for the entire 24 hour cycle", () => {
  const timeline = normalize({ solarVisualTimeline: { moon: [point("only", 5, 1.25)] } });
  for (const hour of [0, 5, 12, 23.99, 24]) assert.equal(sample(timeline.moon, hour).size, 1.25);
});

test("round trips arbitrary independent solar and lunar points", () => {
  const source = { solarVisualTimeline: {
    sun: Array.from({ length: 48 }, (_, i) => point(`sun-${i}`, i / 2, 0.5 + i / 48)),
    moon: [point("moon-first", 1, 2), point("moon-second", 23, 3)]
  } };
  const timeline = normalize(source);
  assert.deepEqual(normalize(JSON.parse(JSON.stringify({ solarVisualTimeline: timeline }))), timeline);
  timeline.sun[0].size = 3;
  assert.equal(timeline.moon[0].size, 2);
  assert.equal(source.solarVisualTimeline.sun[0].size, 0.5);
});

test("normalizes duplicate midnight points, invalid values and minute precision", () => {
  const timeline = normalize({ solarVisualTimeline: {
    sun: [point("a", 24, 1), point("a", 0, 2), { id: "bad", time: 6, size: NaN, glowIntensity: 99, glowSize: 0, color: "invalid" }],
    moon: []
  } });
  assert.equal(timeline.sun.length, 2);
  assert.equal(timeline.sun[1].size, 0.72);
  assert.equal(timeline.sun[1].glowIntensity, 4);
  assert.equal(timeline.sun[1].glowSize, 0.2);
  assert.equal(timeline.sun[1].color, "#ffffff");
  assert.ok(timeline.moon.length);
  assert.equal(formatSolarPointTime(13 + 20 / 60), "13:20");
  assert.equal(formatSolarPointTime(24), "00:00");
});

test("camera overrides round-trip, interpolate continuous settings and distinguish empty from inherited", () => {
  const global = normalizeCameraLayers([{ ...layer("toon", 0.4), toon: { outlineColor: "#000000", outlineWidth: 1 } }, layer("bloom", 1)]);
  const timeline = normalizeTimeline([
    { id: "a", time: 0, cameraFadeMinutes: 60 },
    { id: "b", time: 6, cameraLayers: [{ ...layer("toon", 0.8), toon: { outlineColor: "#ffffff", outlineWidth: 3 } }, layer("blur", 0.4)] },
    { id: "c", time: 12, cameraLayers: [], transitionMode: "instant" }
  ]);
  const at = h => sampleCameraLayers(global, interpolateTimelineState(timeline, h));
  assert.deepEqual(normalizeTimeline(JSON.parse(JSON.stringify(timeline))), timeline);
  assert.equal(at(4), global);
  const mixed = at(5.5);
  assert.ok(Math.abs(mixed.find(r => r.effect === "bloom").strength - 0.5) < 1e-6);
  assert.ok(Math.abs(mixed.find(r => r.effect === "blur").strength - 0.2) < 1e-6);
  const toon = mixed.find(r => r.effect === "toon");
  assert.ok(Math.abs(toon.strength - 0.6) < 1e-6);
  assert.ok(Math.abs(toon.toon.outlineWidth - 2) < 1e-6);
  assert.equal(toon.toon.outlineColor, "#bcbcbc");
  assert.equal(global[0].toon.outlineWidth, 1);
  assert.deepEqual(at(12), []);
  assert.deepEqual(at(23.99), []);
  assert.equal(at(24), global);
});

test("the clock crosses multiple days and emits intervals, exits and entries in order", () => {
  const cfg = { dayCycleMode: "ordered", cycleSpeed: 0.25, dayNightProfiles: [
    { id: "a", signalStart: "day", signalEnd: "end", timeline: [
      { time: 0, id: "night", signalStart: "night", signalEnd: "dawn", intervalSignals: [
        { time: 1800, signal: "past" }, { time: 3 * 3600, signal: "three" }, { time: 7 * 3600, signal: "ignored" }
      ] },
      { time: 6, id: "light", signalStart: "light", signalEnd: "dark", intervalSignals: [
        { time: 3600, signal: "seven" }, { time: 9 * 3600, mode: "Activar en el momento", signal: "nine" }
      ] }
    ] },
    { id: "skip", enabled: false },
    { id: "b", signalStart: "next", signalEnd: "repeat", timeline: [{ time: 0, id: "only", signalStart: "only" }] }
  ] };
  normalizeDayProfiles(cfg);
  const clock = new DayCycle(cfg, 1, true);
  const list = [], emit = name => list.push(name);
  clock.start(emit);
  clock.advance(5, emit);
  clock.advance(0, emit);
  clock.advance(42, emit);
  assert.deepEqual(list, ["day","night","three","dawn","light","seven","nine","dark","end","next","only","repeat","day","night"]);
  assert.equal(clock.day, 2);
  assert.equal(cfg.timeOfDay, 0);
  assert.equal(environmentSignals(cfg).has("nine"), true);
  clock.reset();
  assert.equal(clock.day, 0);
  assert.equal(cfg.timeOfDay, 1);
});

test("ordered, fixed and weighted day choices repeat and agree across clients", () => {
  const profiles = Array.from({ length: 30 }, (_, i) => ({ id: String(i), weight: i === 7 ? 1 : i === 17 ? 3 : 0 }));
  const cfg = { dayNightProfiles: profiles, dayCycleMode: "ordered", cycleSpeed: 0.25 };
  normalizeDayProfiles(cfg);
  assert.deepEqual(chances(profiles, "weighted", "0").filter(Boolean), [0.25, 0.75]);
  assert.deepEqual(chances(profiles, "single", "7").filter(Boolean), [1]);
  assert.ok(chances(profiles, "random", "0").every(p => p === 1 / 30));
  const order = new DayCycle(cfg, 0, true);
  const silent = () => {};
  for (let i = 0; i < 32; i++) {
    assert.equal(cfg.activeTimelineProfileId, String(i % 30));
    order.advance(24, silent);
  }
  cfg.dayCycleMode = "weighted";
  const other = structuredClone(cfg);
  const a = new DayCycle(cfg, 0, true, 57);
  const b = new DayCycle(other, 0, true, 57);
  const selected = new Set();
  for (let i = 0; i < 60; i++) {
    a.advance(24, silent);
    b.advance(24, silent);
    assert.equal(cfg.activeTimelineProfileId, other.activeTimelineProfileId);
    selected.add(cfg.activeTimelineProfileId);
  }
  assert.deepEqual(selected, new Set(["7", "17"]));
});

test("the last state blends toward the actual next day, including a profile without a midnight key", () => {
  const cfg = { dayCycleMode: "ordered", cycleSpeed: 0.25, dayNightProfiles: [
    { id: "a", timeline: [{ time: 0, cameraLayers: [] }, { time: 18, cameraLayers: [] }] },
    { id: "b", timeline: [{ time: 6, cameraLayers: [layer("bloom", 1)] }, { time: 18, cameraLayers: [] }] }
  ] };
  normalizeDayProfiles(cfg);
  const clock = new DayCycle(cfg, 21, true);
  const sampleAt = t => sampleCameraLayers([], interpolateTimelineState(cfg.dayNightTimeline, t, clock.nextMidnight));
  assert.equal(sampleAt(21)[0].strength, 0.25);
  const before = sampleAt(23.99999)[0].strength;
  clock.advance(3, () => {});
  assert.ok(Math.abs(before - sampleAt(0)[0].strength) < 0.00001);
});

test("minute-precise state edits protect adjacent times and explicit star visibility", () => {
  const list = normalizeTimeline([{ id: "a", time: 0, enableStars: false, sunElevation: -10 }, { id: "b", time: 6 }, { id: "c", time: 7 }]);
  assert.equal(interpolateTimelineState(list, 0).enableStars, false);
  assert.deepEqual(setKeyframeStartTime(list, "a", 6), list);
  assert.deepEqual(setKeyframeDuration(list, "a", 9), list);
  assert.equal(formatTimeOfDayHHMM(setKeyframeStartTime(list, "b", 5 + 17 / 60)[1].time), "05:17");
});
