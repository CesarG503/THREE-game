import assert from "node:assert/strict";
import { after, test } from "node:test";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket, WebSocketServer } from "ws";
import { createServer } from "vite";

const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => vite.close());
const { RoomDayCycle } = await vite.ssrLoadModule("/server/game/RoomDayCycle.ts");
const { RoomManager } = await vite.ssrLoadModule("/server/managers/RoomManager.ts");
const { MessageRouter } = await vite.ssrLoadModule("/server/handlers/MessageRouter.ts");
const { registerHandlers } = await vite.ssrLoadModule("/server/handlers/Handlers.ts");
const { handleJoinRoom } = await vite.ssrLoadModule("/server/handlers/Joinroom.ts");
const { NetworkManager } = await vite.ssrLoadModule("/src/client/network/NetworkManager.ts");
const { RoomDaySync } = await vite.ssrLoadModule("/src/client/network/RoomDaySync.ts");
const { normalizeDayProfiles } = await vite.ssrLoadModule("/src/client/platform/dayCycle.ts");
const { interpolateTimelineState } = await vite.ssrLoadModule("/src/client/platform/timelineDefaults.ts");
const { sampleCameraLayers } = await vite.ssrLoadModule("/src/client/fx/DayCameraLayers.ts");

const bloom = strength => ({ effect: "bloom", enabled: true, strength });
const makePlan = () => ({
  linked: true, startHour: 23.9, mode: "ordered", speed: 0.25, activeId: "cold",
  profiles: [
    { id: "cold", name: "Frío", signalStart: "cold", signalEnd: "end-cold", timeline: [
      { id: "night", time: 0, signalStart: "night", signalEnd: "end-night", cameraLayers: [] }
    ] },
    { id: "sun", name: "Sol", signalStart: "sun", timeline: [
      { id: "dawn", time: 0, signalStart: "dawn", cameraLayers: [bloom(0.8)], intervalSignals: [{ time: 180, signal: "bell" }] },
      { id: "noon", time: 12, signalStart: "noon" }
    ] }
  ],
  visual: { cameraLayers: [bloom(0.2)], solarPathSunriseTime: 5.5 },
  blocks: [{ type: "time_wait", duration: 60, signalStart: "match", intervalSignals: [{ time: 0.2, signal: "go" }] }]
});

function client(editor, plan = makePlan()) {
  const net = new NetworkManager(null, null, "world");
  net.editorSession = editor;
  const signals = [];
  const environmentConfig = { dayNightProfiles: plan.profiles, activeTimelineProfileId: plan.activeId,
    dayCycleMode: plan.mode, cycleSpeed: plan.speed, ...plan.visual };
  normalizeDayProfiles(environmentConfig);
  const gameConfig = { environmentCycle: { enabled: plan.linked, startHour: plan.startHour }, sequences: plan.blocks };
  const game = {
    gameMode: editor ? "editor" : "play", networkManager: net, environmentConfig, gameConfig, sceneManager: { cameraShaders: {} },
    constructionMenu: editor ? { logicSystem: { gameConfig, configRuntime: {}, stopConfig() {} } } : undefined,
    emitSignal: id => signals.push(id)
  };
  const sync = game.roomDay = new RoomDaySync(game);
  return { game, net, sync, signals };
}

function view({ game, sync, net }, now) {
  net.serverNow = () => now;
  sync.update();
  const env = game.environmentConfig;
  const sample = interpolateTimelineState(env.dayNightTimeline, env.timeOfDay, game.dayCycle?.nextMidnight, true);
  return { day: game.dayCycle?.day, profile: env.activeTimelineProfileId, state: env.selectedEnvironmentStateId,
    hour: env.timeOfDay, layers: sampleCameraLayers(env.cameraLayers, sample), elapsed: game.sceneManager.cameraShaders.roomTime };
}

test("server orders calendar and match signals, rejects stale commands, pauses and resets", t => {
  const events = [];
  const day = new RoomDayCycle(m => events.push(m));
  t.after(() => day.dispose());
  const plan = makePlan();
  const play = { type: "dayControl", action: "play", revision: 0, plan };
  day.control(play, false, 1000);
  day.control({ ...play, plan: { ...plan, profiles: [] } }, true, 1000);
  assert.equal(day.snapshot(1000), undefined);
  day.control(play, true, 1000);
  day.control(play, true, 1000);
  day.control({ action: "pause", revision: 1 }, true, 1350);
  const paused = day.snapshot(20000);
  assert.equal(paused.status, "paused");
  assert.equal(paused.day, 1);
  assert.ok(Math.abs(paused.hour - 0.25) < 1e-8);
  assert.equal(paused.sequence, 9);
  const signals = events.filter(m => m.type === "daySignal");
  assert.deepEqual(signals.map(e => e.signal), ["cold", "night", "match", "end-night", "end-cold", "sun", "dawn", "bell", "go"]);
  assert.deepEqual(signals.map(e => e.sequence), [1,2,3,4,5,6,7,8,9]);
  const late = client(false);
  late.net.handleMessage({ type: "welcome", daySync: true, dayState: paused });
  late.net.handleMessage(signals.at(-1));
  assert.deepEqual(late.signals, []);
  assert.ok(Math.abs(view(late, 90000).hour - paused.hour) < 1e-8);
  day.control({ action: "play", revision: 2 }, true, 20000);
  day.control({ action: "visual", plan: { ...plan, speed: 0.5 }, revision: 3 }, true, 20250);
  day.control({ action: "pause", revision: 3 }, true, 20750);
  const faster = day.snapshot(20750);
  assert.equal(faster.status, "playing");
  assert.equal(faster.seed, paused.seed);
  assert.ok(Math.abs(faster.hour - 1.5) < 1e-8);
  assert.equal(faster.sequence, paused.sequence);
  day.control({ action: "stop", revision: 4 }, true, 20750);
  const stopped = day.snapshot(80000);
  assert.deepEqual([stopped.status, stopped.day, stopped.hour, stopped.totalTime], ["stopped", 0, 23.9, 0]);
  day.control({ ...play, revision: 5 }, true, 80000);
  assert.equal(day.snapshot(80000).run, paused.run + 1);
  assert.deepEqual(events.slice(-2).map(e => e.signal), ["cold", "night"]);
});

test("weighted day, next-midnight blend and shader animation survive a late map load without replay", t => {
  const early = client(true);
  const late = client(false);
  early.net.handleMessage({ type: "welcome", daySync: true });
  const day = new RoomDayCycle(m => early.net.handleMessage(structuredClone(m)));
  t.after(() => day.dispose());
  const plan = { ...makePlan(), mode: "weighted", blocks: [] };
  plan.profiles[0].weight = 3;
  plan.profiles[1].weight = 2;
  day.control({ action: "play", revision: 0, plan }, true, 1000);
  const snapshot = day.snapshot(340000);
  late.net.handleMessage({ type: "welcome", daySync: true, dayState: structuredClone(snapshot) });
  late.game.environmentConfig = {};
  late.game.dayCycle = undefined;
  late.sync.mapLoaded();
  for (let d = 0; d < 30; d++) {
    const now = 340000 + d * 24000 + 20900;
    const a = view(early, now), b = view(late, now);
    assert.deepEqual(a, b);
    assert.equal(a.day, 15 + d);
    assert.equal(late.game.environmentConfig.solarPathSunriseTime, 5.5);
  }
  assert.deepEqual(late.signals, []);
});

test("WebSocket room shares one run with a late player, even after the initiating editor leaves", { timeout: 10000 }, async t => {
  const room = new RoomManager(), router = new MessageRouter();
  registerHandlers(router);
  const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  const clients = [];
  t.after(() => {
    for (const c of clients) c.net.socket.terminate();
    for (const ws of server.clients) ws.terminate();
    for (const d of room.days.values()) d.dispose();
    server.close();
  });
  await once(server, "listening");
  server.on("connection", ws => {
    ws.on("message", data => {
      const msg = JSON.parse(data);
      if (msg.type === "joinRoom") handleJoinRoom(ws, msg, room);
      else router.dispatch({ room, roomId: ws.roomId, playerId: ws.playerId, ws }, msg);
    });
    ws.on("close", () => room.removePlayer(ws.roomId, ws.playerId));
  });
  const until = async predicate => {
    for (let i = 0; i < 400 && !predicate(); i++) await delay(5);
    assert.ok(predicate());
  };
  async function join(editor) {
    const c = client(editor);
    clients.push(c);
    c.messages = [];
    const ws = c.net.socket = new WebSocket("ws://127.0.0.1:" + server.address().port);
    await once(ws, "open");
    c.net.isConnected = true;
    ws.on("message", data => {
      const m = JSON.parse(data);
      c.messages.push(m);
      if (["welcome", "daySignal", "dayState"].includes(m.type)) c.net.handleMessage(m);
    });
    ws.send(JSON.stringify({ type: "joinRoom", roomId: "world", editor, playerName: "Player" }));
    await until(() => c.net.playerId);
    return c;
  }
  const host = await join(true), peer = await join(true);
  host.sync.control("play", true);
  peer.sync.control("play", true);
  await until(() => peer.signals.includes("go") && host.signals.includes("go"));
  assert.deepEqual(peer.signals, host.signals);
  assert.equal(host.signals.length, 9);
  const late = await join(false);
  assert.deepEqual(late.signals, []);
  assert.equal(late.messages[0].dayState.day, 1);
  const now = Date.now();
  const a = view(host, now), b = view(late, now);
  assert.equal(a.profile, "sun");
  assert.equal(a.profile, b.profile);
  assert.ok(Math.abs(a.hour - b.hour) < 1e-8);
  assert.ok(Math.abs(a.layers[0].strength - b.layers[0].strength) < 1e-8);
  host.net.socket.close();
  await until(() => room.getRoomSize("world") === 2);
  peer.sync.control("pause", true);
  await until(() => late.messages.some(m => m.status === "paused"));
  assert.deepEqual(view(peer, now), view(late, now + 50000));
  peer.sync.control("play", true);
  await until(() => late.messages.some(m => m.status === "playing"));
  const run = late.messages[0].dayState.run;
  const shared = room.days.get("world");
  shared.tick(Date.now() + 13000);
  await until(() => late.signals.length && peer.signals.includes("noon"));
  const packet = late.messages.find(m => m.type === "daySignal");
  late.net.handleMessage(packet);
  late.net.handleMessage({ ...packet, run: run - 1, sequence: 100 });
  assert.deepEqual(late.signals, ["noon"]);
  assert.equal(peer.signals.filter(s => s === "noon").length, 1);
  peer.net.socket.close();
  late.net.socket.close();
  await until(() => !room.days.has("world"));
});

test("a play-only room starts once from its map and a reconnect skips past signals", t => {
  const player = client(false);
  const day = new RoomDayCycle(m => player.net.handleMessage(structuredClone(m)));
  t.after(() => day.dispose());
  const welcome = snapshot => player.net.handleMessage({
    type: "welcome", playerId: "client", playerName: "Client", daySync: true,
    serverTime: 1000, dayState: snapshot
  });
  const commands = [];
  player.net.sendDayControl = msg => { commands.push(msg); return true; };
  player.sync.mapLoaded();
  assert.equal(player.sync.update(), true);
  assert.equal(commands.length, 0);
  welcome();
  assert.equal(commands.length, 1);
  assert.equal(commands[0].action, "open");
  day.control(commands[0], false, 1000);
  day.control(commands[0], false, 1000);
  day.control({ action: "stop", revision: 1 }, false, 1000);
  assert.equal(day.snapshot(1350).status, "playing");
  const before = player.signals.slice();
  assert.equal(before.length, 9);
  player.net.onDayUnavailable();
  player.net.supportsRoomDay = false;
  day.tick(15000);
  const snapshot = day.snapshot(15000);
  welcome(snapshot);
  player.sync.mapLoaded();
  assert.equal(commands.length, 1);
  assert.deepEqual(player.signals, before);
  assert.equal(view(player, 15000).state, "noon");
  day.tick(25500);
  assert.deepEqual(player.signals.slice(before.length), ["cold", "night"]);
});

test("manual playback and live camera edits retain the room clock, then reset to noon", t => {
  const a = client(true), b = client(false);
  const day = new RoomDayCycle(m => {
    a.net.handleMessage(structuredClone(m));
    b.net.handleMessage(structuredClone(m));
  });
  t.after(() => day.dispose());
  for (const c of [a, b]) c.net.supportsRoomDay = true;
  let now = 1000;
  a.net.sendDayControl = msg => { day.control(msg, true, now); return true; };
  a.game.environmentConfig.timeOfDay = 23.9;
  a.sync.control("play", false);
  now = 1500;
  const seed = a.game.dayCycle.seed;
  a.game.environmentConfig.cameraLayers = [bloom(0.9)];
  a.sync.control("visual", false);
  assert.equal(b.game.environmentConfig.cameraLayers[0].strength, 0.9);
  assert.equal(b.game.dayCycle.seed, seed);
  assert.deepEqual(view(a, now), view(b, now));
  assert.equal(b.game.dayCycle.day, 1);
  assert.deepEqual(b.signals, ["cold", "night", "end-night", "end-cold", "sun", "dawn", "bell"]);
  a.sync.control("stop", false);
  assert.equal(b.game.dayCycle, undefined);
  assert.equal(b.game.environmentConfig.timeOfDay, 12);
  assert.equal(b.game.sceneManager.cameraShaders.roomTime, undefined);
});
