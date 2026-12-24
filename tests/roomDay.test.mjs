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
  const previous = net.serverNow;
  net.serverNow = () => now;
  try { sync.update(); } finally { net.serverNow = previous; }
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

const participants = () => ["a", "b", "c", "d"].map((id, i) => ({
  id, role: i < 2 ? "blue" : "red", position: { x: i, y: 1, z: 2 }
}));

function graph(blocks, extra = {}) {
  const messages = [];
  const day = new RoomDayCycle(msg => messages.push(structuredClone(msg)), participants, false);
  const plan = { ...makePlan(), cycleEnabled: false, inputs: ["switch","gate","safe"], blocks, ...extra };
  day.control({ action: "play", plan, revision: 0 }, true, 0);
  return { day, messages, signals: () => messages.filter(m => m.type === "daySignal" && !m.action).map(m => m.signal) };
}

test("signal listeners resume only their lane, join exactly once and retain the triggering player", () => {
  const { day, signals } = graph([
    { type:"fork", next:"listen", alternate:"clock" },
    { id:"listen", type:"wait_signal", listen:"switch", timeout:5, alternate:"late" },
    { type:"property", target:"actor", flag:"key" },
    { type:"condition", condition:"flag", flag:"key", next:"join", alternate:"late" },
    { id:"clock", type:"time_wait", duration:4, next:"join", signalStart:"timer", intervalSignals:[{time:2, signal:"two"}] },
    { id:"join", type:"join" },
    { type:"checkpoint", target:"actor", result:"saved", next:null },
    { id:"late", type:"emit_signal", signalName:"late" }
  ]);
  assert.deepEqual(day.snapshot(500).flow.threads.map(t => t.index), [1,4]);
  day.pulse("switch","b",1,1000);
  assert.deepEqual(day.snapshot(1500).flow.flags, [["b",["key"]]]);
  assert.deepEqual(day.snapshot(1500).flow.threads.map(t => t.index), [5,4]);
  day.pulse("switch","c",1,2000);
  const final = day.snapshot(4500);
  assert.equal(final.status,"finished");
  assert.deepEqual(final.flow.checkpoints, [["b",{x:1,y:1,z:2}]]);
  assert.deepEqual(signals(),["timer","switch","two","switch","saved"]);
});

test("timeout branches, paused input, repeat counts, conditional exit and a guard for cycles without waits", () => {
  const { day, signals } = graph([
    {type:"wait_signal",listen:"switch",timeout:2,alternate:"loop",next:null},
    {type:"loop_game",id:"loop",loopMode:"count",count:3,delay:0.25,alternate:"tick",next:"until"},
    {type:"emit_signal",id:"tick",signalName:"pulse",next:"loop"},
    {type:"loop_game",id:"until",loopMode:"until",listen:"gate",delay:0.2,alternate:"work",next:"done"},
    {type:"emit_signal",id:"work",signalName:"work",next:"until"},
    {type:"emit_signal",id:"done",signalName:"done"}
  ]);
  day.control({action:"pause",revision:1},true,500);
  day.pulse("switch","a",1,5000);
  day.control({action:"play",revision:2},true,5500);
  day.pulse("gate","a",1,8200);
  assert.deepEqual(signals(),["pulse","pulse","pulse","work","work","gate","done"]);
  const broken = graph([{type:"condition",id:"x",alternate:"x"}]).day.snapshot(1);
  assert.match(broken.flow.error,/Bucle sin espera/);
  assert.equal(broken.status,"finished");
});

test("trap victims are selected once by role, sample without replacement, flag and individual action", () => {
  for (const [target, expected] of [["role",["c","d"]],["inactive",["a","c","d"]],["missing",["a","c","d"]],["marked",["b"]],["random",null]]) {
    const { day, messages } = graph([
      {type:"wait_signal",listen:"safe"},
      {type:"property",target:"actor",flag:"shield"},
      {type:"logic_trap",target,flag:"shield",listen:"safe",role:"red",count:2}
    ]);
    day.pulse("safe","b",1,500);
    const victims = messages.find(m => m.action === "kill_player").targets;
    if (expected) assert.deepEqual(victims,expected);
    else assert.equal(new Set(victims).size, 2);
    assert.deepEqual(day.snapshot(1000).flow.eliminated.map(([id]) => id), victims);
  }
});

test("logic traps respect role immunity before selecting victims or emitting deaths", () => {
  for (const enabled of [true, false]) {
    const { day, signals } = graph([{type:"logic_trap",target:"random",count:4}], {
      inputs:["player_death"], logicDeath:{ enabled, roles:{red:!enabled} }
    });
    assert.deepEqual(day.snapshot(1).flow.eliminated.map(([id]) => id).sort(), enabled ? ["a","b"] : ["c","d"]);
    assert.deepEqual(signals(), ["player_death", "player_death"]);
  }
});

test("a late snapshot seeks an object past many loops and sends only changed clocks", async () => {
  const { MotionClock } = await vite.ssrLoadModule("/server/shared/motionClock.ts");
  const path = {object:"door",index:0,active:false,loop:true,start:["switch"],toggle:[],
    steps:[{hold:0,travel:2,wait:[]},{hold:1,travel:2,wait:[]}]};
  const { day, messages } = graph([{type:"wait_signal",listen:"gate"}],{
    once:["switch"], motions:[path,...Array.from({length:300},(_,i)=>({...path,object:"other"+i,start:[]}))]
  });
  day.pulse("switch","a",1,1000);
  day.pulse("switch","a",1,1100);
  const changed = messages.filter(m => m.patch?.routes.length);
  assert.equal(changed.length,1);
  assert.equal(changed[0].patch.routes.length,1);
  assert.ok(JSON.stringify(changed[0]).length < 700);
  const snapshot = day.snapshot(50002000);
  const route = new MotionClock(path);
  route.state = snapshot.flow.motions[0];
  assert.deepEqual(route.sample(snapshot.totalTime),{index:0,alpha:0.5});
  const wait = new MotionClock({...path,active:true,steps:[{hold:1,travel:1,wait:["x"]},{hold:0,travel:2,wait:[]}]});
  assert.deepEqual(wait.sample(99999),{index:0,alpha:0});
  wait.pulse("x",99999);
  assert.equal(wait.sample(99999.75).alpha,0.75);
  assert.deepEqual(wait.sample(100010),{index:0,alpha:0});
});

test("hidden sockets receive a compact current state on return; a rotated resume token preserves identity", async () => {
  const room = new RoomManager(), router = new MessageRouter();
  registerHandlers(router);
  const join = (resumeToken,editor=false) => {
    const messages = [];
    const ws = { readyState:WebSocket.OPEN, send:s=>messages.push(JSON.parse(s)) };
    handleJoinRoom(ws,{type:"joinRoom",roomId:"match",playerName:"Example",editor,resumeToken},room);
    const ctx={ws,room,roomId:"match",playerId:ws.playerId};
    return {ws,messages,send:msg=>router.dispatch(ctx,msg)};
  };
  const a=join(undefined,true), b=join();
  const plan={...makePlan(),cycleEnabled:false,inputs:["switch"],blocks:[
    {type:"wait_signal",listen:"switch"},{type:"checkpoint",checkpointMode:"fixed",point:{x:1,y:2,z:3}},
    {type:"emit_signal",signalName:"burst"},{type:"time_wait",duration:90}
  ]};
  await a.send({type:"dayControl",action:"play",revision:0,plan});
  await b.send({type:"matchSync",id:1,hidden:true});
  b.messages.length=0;
  const msg = {type:"matchPulse",run:1,serial:1,signal:"switch"};
  await a.send(msg);
  await a.send(msg);
  room.days.get("match").tick(Date.now()+4000);
  assert.equal(b.messages.length,0);
  await b.send({type:"matchSync",id:2});
  assert.deepEqual(b.messages.map(m=>m.type),["matchSynced"]);
  const snap=b.messages[0].state;
  assert.equal(snap.currentIndex,3);
  assert.ok(snap.timer>3.9);
  assert.equal(snap.flow.heard.find(([id])=>id==="switch")[1],1);
  assert.equal(a.messages.filter(m=>m.signal==="burst").length,1);
  const identity=b.ws.playerId, token=b.ws.resumeToken;
  room.removePlayer("match",identity);
  const c=join(token);
  assert.equal(c.ws.playerId,identity);
  assert.notEqual(c.ws.resumeToken,token);
  assert.ok(c.messages[0].dayState.flow.checkpoints.some(([id])=>id===identity));
  assert.equal(c.messages.filter(m=>m.type==="daySignal").length,0);
  room.removePlayer("match",identity);
  room.removePlayer("match",a.ws.playerId);
  assert.equal(room.days.size,0);
});

test("one lane can be held and resumed while its sibling keeps the original deadline", () => {
  const {day, signals} = graph([
    {type:"fork",next:"a",alternate:"b"},
    {type:"time_wait",id:"a",duration:3,signalEnd:"A",next:null},
    {type:"time_wait",id:"b",duration:4,signalEnd:"B",next:null}
  ]);
  day.control({action:"hold",thread:1,revision:1},true,1000);
  assert.equal(day.snapshot(5000).flow.threads[0].held,1);
  assert.deepEqual(signals(),["B"]);
  day.control({action:"release",thread:1,revision:2},true,5500);
  day.tick(7490);
  assert.deepEqual(signals(),["B"]);
  day.tick(7500);
  assert.deepEqual(signals(),["B","A"]);
});
