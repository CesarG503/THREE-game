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
    type: "welcome", playerId: "client", playerName: "Client", daySync: true, flowVersion: 1,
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
    { id:"listen", type:"wait_signal", listen:"switch", timeout:5, next:"mark", alternate:"late" },
    { id:"mark", type:"property", target:"actor", flag:"key", next:"check" },
    { id:"check", type:"condition", condition:"flag", flag:"key", next:"join", alternate:"late" },
    { id:"clock", type:"time_wait", duration:4, next:"join", signalStart:"timer", intervalSignals:[{time:2, signal:"two"}] },
    { id:"join", type:"join", next:"save" },
    { id:"save", type:"checkpoint", target:"actor", result:"saved", next:null },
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
      {type:"wait_signal",listen:"safe",next:"mark"},
      {type:"property",target:"actor",flag:"shield",id:"mark",next:"trap"},
      {id:"trap",type:"logic_trap",target,flag:"shield",listen:"safe",role:"red",count:2}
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
    {type:"wait_signal",listen:"switch",next:"save"},{id:"save",next:"fx",type:"checkpoint",checkpointMode:"fixed",point:{x:1,y:2,z:3}},
    {id:"fx",next:"timer",type:"emit_signal",signalName:"burst"},{id:"timer",type:"time_wait",duration:90}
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

test("01 goes directly to 11 and leaves the disconnected condition, timer and back-edge inert", async () => {
  const { matchPlan } = await vite.ssrLoadModule("/src/client/platform/matchSignals.ts");
  const blocks = [
    {id:"01",type:"time_wait",duration:2,next:"11"},
    {id:"02",type:"condition",listen:"boton",next:"04",alternate:"03"},
    {id:"03",type:"time_wait",duration:20,signalStart:"wrong",next:"01"},
    ...Array.from({length:7},(_,i)=>({id:String(i+4),type:"emit_signal",signalName:"wrong",next:"02"})),
    {id:"11",type:"end_game",next:"02"}
  ];
  const plan = matchPlan({},blocks);
  assert.deepEqual(plan.inputs,[]);
  const { day, messages, signals } = graph(plan.blocks,plan);
  day.control({action:"step",dir:1,revision:1},true,500);
  assert.equal(day.snapshot(1999).currentIndex,0);
  const state = day.snapshot(2000);
  assert.equal(state.currentIndex,10);
  assert.equal(state.status,"finished");
  assert.equal(state.totalTime,2);
  assert.deepEqual(state.flow.trace.map(s=>[s.index,s.to,s.at]),[[0,10,2],[10,-1,2]]);
  day.pulse("boton","a",1,5000);
  day.snapshot(80000);
  assert.deepEqual(signals(),[]);
  assert.equal(messages.filter(m=>m.action==="end_game").length,1);
});

test("missing exits close their own lane and an isolated component cannot subscribe or start", () => {
  for (const block of [
    {type:"emit_signal",signalName:"first"},
    {type:"condition",condition:"players",count:3,alternate:"skip"},
    {type:"condition",condition:"players",count:5,next:"skip"},
    {type:"wait_signal",listen:"missing",timeout:0.5,next:"skip"},
    {type:"loop_game",loopMode:"forever",next:"skip"}
  ]) {
    const {day,signals} = graph([{id:"first",...block},{id:"skip",type:"emit_signal",signalName:"wrong",next:"skip"}]);
    const state = day.snapshot(1500);
    assert.equal(state.status,"finished");
    assert.equal(state.flow.error,undefined);
    assert.deepEqual(state.flow.trace.map(s=>s.index),[0]);
    assert.ok(!signals().includes("wrong"));
  }
  const blank = graph([{type:"condition",condition:"players"},{type:"emit_signal",signalName:"wrong"}]);
  blank.day.snapshot(1);
  assert.deepEqual(blank.signals(),[]);
  const legacy = graph([{type:"time_wait",duration:1},{type:"emit_signal",signalName:"legacy"}]);
  legacy.day.snapshot(1000);
  assert.deepEqual(legacy.signals(),["legacy"]);
});

test("the selected branch alone runs and an indefinite listener blocks that path until the right pulse", () => {
  for (const heard of [true,false]) {
    const {day, signals} = graph([
      {id:"time",type:"time_wait",duration:2,next:"test"},
      {id:"no",type:"emit_signal",signalName:"no",next:null},
      {id:"yes",type:"emit_signal",signalName:"yes",next:"wait"},
      {id:"test",type:"condition",listen:"switch",next:"yes",alternate:"no"},
      {id:"wait",type:"wait_signal",listen:"gate",next:"finish"},
      {id:"finish",type:"emit_signal",signalName:"done"}
    ]);
    if (heard) day.pulse("switch","a",1,1500);
    const snap = day.snapshot(5000);
    assert.equal(snap.flow.trace[1].alternate,!heard);
    assert.deepEqual(signals(),heard ? ["switch","yes"] : ["no"]);
    if (heard) {
      day.pulse("safe","a",1,7000);
      assert.equal(day.snapshot(90000).currentIndex,4);
      day.pulse("gate","a",1,91000);
      assert.deepEqual(signals(),["switch","yes","safe","gate","done"]);
      assert.deepEqual(day.snapshot(92000).flow.trace.map(s=>s.index),[0,3,2,4,5]);
    }
  }
});

test("a visual sequence never starts on an old calendar-only server", () => {
  const player = client(false,{...makePlan(),blocks:[{type:"end_game",id:"main"}]});
  const commands = [];
  player.net.sendDayControl = msg=>commands.push(msg);
  player.net.handleMessage({type:"welcome",daySync:true});
  player.sync.control("play",true);
  assert.match(player.sync.flowWarning,/Servidor/);
  assert.deepEqual(commands,[]);
});

test("trace patches carry only new steps, are capped and a snapshot never replays them", () => {
  const viewer = client(true);
  viewer.net.handleMessage({type:"welcome",daySync:true,flowVersion:1});
  const {day,messages} = graph([
    {id:"loop",type:"loop_game",loopMode:"count",count:60,delay:0.1,alternate:"emit",next:"end"},
    {id:"emit",type:"emit_signal",signalName:"ping",next:"loop"},
    {id:"end",type:"end_game"}
  ]);
  day.snapshot(110);
  const first = messages.at(-1).patch;
  assert.deepEqual(first.trace.map(t=>t.index),[0,1]);
  const snapshot = day.snapshot(5500);
  assert.equal(snapshot.flow.trace.length,48);
  assert.equal(messages.at(-1).patch.trace.length,48);
  viewer.net.handleMessage(structuredClone(snapshot));
  assert.deepEqual(viewer.signals,[]);
  const done = day.snapshot(6100);
  assert.ok(messages.at(-1).patch.trace.length < 48);
  viewer.net.handleMessage(structuredClone(messages.at(-1)));
  assert.deepEqual(viewer.sync.flow.trace,done.flow.trace);
  assert.deepEqual(viewer.signals,[]);
});

function threeTimers(join, durations = [2,1,3]) {
  return graph([
    {type:"fork",next:"a",alternate:"pair"},
    {id:"pair",type:"fork",next:"b",alternate:"c"},
    ...["a","b","c"].map((id,i)=>({type:"time_wait",id,duration:durations[i],signalEnd:id,next:"barrier"})),
    {id:"barrier",type:"join",result:"joined",next:"done",...join},
    {id:"done",type:"emit_signal",signalName:"done"}
  ]);
}

test("one join synchronizes three nested lanes, first or quorum, cancels or drains exactly once", () => {
  for (const [options, time, expected] of [
    [{},3,["b","a","c","joined","done"]],
    [{joinMode:"any",remaining:"cancel"},1,["b","joined","done"]],
    [{joinMode:"any",remaining:"continue"},3,["b","joined","done","a","c"]],
    [{joinMode:"count",count:2,remaining:"cancel"},2,["b","a","joined","done"]],
    [{joinMode:"count",count:2,remaining:"continue"},3,["b","a","joined","done","c"]]
  ]) {
    const {day,signals} = threeTimers(options);
    const mid=day.snapshot(1100);
    if (options.joinMode !== "any") assert.deepEqual(mid.flow.threads.find(t=>t.index===5).join,{arrived:1,required:options.count??3});
    const last=day.snapshot(12000);
    assert.equal(last.status,"finished");
    assert.equal(last.totalTime,time);
    assert.deepEqual(signals(),expected);
    assert.equal(last.flow.trace.filter(v=>v.index===5).length,1);
  }
  const simultaneous = threeTimers({joinMode:"any",remaining:"continue"},[1,1,1]);
  simultaneous.day.snapshot(1500);
  assert.equal(simultaneous.signals().filter(s=>s==="done").length,1);
  const invalid=threeTimers({joinMode:"count",count:4});
  assert.match(invalid.day.snapshot(5000).flow.error,/4 hilos/);
  assert.ok(!invalid.signals().includes("done"));
});

test("inner races do not cancel or hold their enclosing parallel", () => {
  for(const remaining of ["cancel","continue"]) {
    const {day,signals}=graph([
      {type:"fork",next:"main",alternate:"inner"},
      {id:"main",type:"time_wait",duration:3,signalEnd:"main",next:"outer"},
      {id:"inner",type:"fork",next:"quick",alternate:"slow"},
      {id:"quick",type:"time_wait",duration:1,next:"race"},
      {id:"slow",type:"time_wait",duration:5,signalEnd:"slow",next:"race"},
      {id:"race",type:"join",joinMode:"any",remaining,result:"winner",next:"outer"},
      {id:"outer",type:"join",result:"together"}
    ]);
    day.snapshot(3200);
    assert.deepEqual(signals(),["winner","main","together"]);
    day.snapshot(6000);
    assert.deepEqual(signals(),["winner","main","together",...(remaining==="continue"?["slow"]:[])]);
  }
});

test("waiting conditions accept past or fresh signals, retain the actor, and time out on the room clock",()=>{
  const condition = options => graph([
    {type:"time_wait",duration:1,next:"ask"},
    {id:"ask",type:"condition",listen:"switch",next:"yes",alternate:"no",...options},
    {id:"yes",type:"property",flag:"key",target:"actor",result:"yes",next:null},
    {id:"no",type:"emit_signal",signalName:"no"}
  ]);
  const immediate=condition({});
  immediate.day.snapshot(1500);
  assert.deepEqual(immediate.signals(),["no"]);
  for (const history of [true,false]) {
    const {day,signals}=condition({conditionMode:"wait",history});
    day.pulse("switch","b",1,500);
    const wait=day.snapshot(80000);
    assert.equal(wait.status,history?"finished":"playing");
    if (!history) day.pulse("switch","c",1,81000);
    assert.deepEqual(day.snapshot(90000).flow.flags,[[history?"b":"c",["key"]]]);
    assert.equal(signals().filter(id=>id==="yes").length,1);
  }
  const timed=condition({conditionMode:"wait",timeout:2.5});
  timed.day.control({action:"hold",thread:1,revision:1},true,2000);
  timed.day.control({action:"release",thread:1,revision:2},true,7000);
  assert.equal(timed.day.snapshot(8499).status,"playing");
  assert.equal(timed.day.snapshot(12000).totalTime,8.5);
  assert.deepEqual(timed.signals(),["no"]);
});

test("a property granted in a sibling lane releases a waiting condition",()=>{
  const {day,signals}=graph([
    {type:"fork",next:"watch",alternate:"delay"},
    {id:"watch",type:"condition",conditionMode:"wait",condition:"flag",flag:"key",next:"ok"},
    {id:"delay",type:"time_wait",duration:2,next:"give"},
    {id:"give",type:"property",flag:"key",next:null},
    {id:"ok",type:"emit_signal",signalName:"ready"}
  ]);
  assert.equal(day.snapshot(1999).flow.threads.length,2);
  assert.equal(day.snapshot(2000).status,"finished");
  assert.deepEqual(signals(),["ready"]);
});

test("late lanes from previous rounds cannot release a later join", () => {
  const {day,signals}=graph([
    {type:"loop_game",id:"loop",loopMode:"count",count:3,delay:0,alternate:"pair",next:null},
    {type:"fork",id:"pair",next:"fast",alternate:"late"},
    {type:"time_wait",id:"fast",duration:1,next:"race"},
    {type:"time_wait",id:"late",duration:2.5,signalEnd:"late",next:"race"},
    {type:"join",id:"race",joinMode:"any",remaining:"continue",result:"won",next:"loop"}
  ]);
  assert.equal(day.snapshot(10000).status,"finished");
  assert.deepEqual(signals(),["won","won","late","won","late","late"]);
});

const signalBlocks = [
  {type:"wait_signal"},
  {type:"condition",condition:"heard",conditionMode:"wait"},
  {type:"logic_trap",trapSignal:true,conditionMode:"wait",target:"actor"}
];

test("zero always inspects immediately, without reusing the pulse on a return visit", () => {
  for (const block of signalBlocks) {
    const {day,signals}=graph([
      {type:"time_wait",duration:1,next:"test"},
      {...block,id:"test",listen:"switch",timeout:0,next:"yes",alternate:"no"},
      {id:"yes",type:"emit_signal",signalName:"yes",next:"test"},
      {id:"no",type:"emit_signal",signalName:"no"}
    ]);
    day.pulse("switch","a",1,800);
    const snapshot=day.snapshot(1500);
    assert.equal(snapshot.totalTime,1);
    assert.equal(snapshot.status,"finished");
    assert.deepEqual(signals(),["switch","yes","no"]);
    assert.equal(snapshot.flow.error,undefined);
    const missing=graph([{...block,timeout:0,listen:"switch",alternate:"no"},
      {id:"no",type:"emit_signal",signalName:"absent"}]);
    assert.equal(missing.day.snapshot(10).totalTime,0);
    assert.deepEqual(missing.signals(),["absent"]);
  }
});

test("unlimited listeners, conditions and gated traps rearm even when returning at the same timestamp", () => {
  for (const block of signalBlocks) {
    const {day,signals}=graph([
      {type:"time_wait",duration:1,next:"test"},
      {...block,id:"test",listen:"switch",next:"again",alternate:"no"},
      {id:"again",type:"emit_signal",signalName:"ok",next:"test"},
      {id:"no",type:"emit_signal",signalName:"wrong"}
    ]);
    day.pulse("switch","a",1,100);
    assert.equal(day.snapshot(7200000).currentIndex,1);
    assert.deepEqual(signals(),["switch"]);
    day.pulse("switch","b",1,7200001);
    assert.deepEqual(signals(),["switch","switch","ok"]);
    day.pulse("switch","c",1,7200001);
    assert.deepEqual(signals(),["switch","switch","ok","switch","ok"]);
    assert.equal(day.snapshot(7200500).currentIndex,1);
    if (block.type === "logic_trap") assert.deepEqual(day.snapshot(7200500).flow.eliminated.map(([id])=>id),["b","c"]);
  }
});

test("a new round discards the prior activation even for history and immediate checks", () => {
  for (const block of signalBlocks) for (const timeout of [0,0.5]) {
    const {day,signals}=graph([
      {type:"loop_game",id:"loop",loopMode:"count",count:2,delay:0,alternate:"delay",next:null},
      {type:"time_wait",id:"delay",duration:1,next:"test"},
      {...block,id:"test",listen:"safe",history:true,timeout,next:"yes",alternate:"no"},
      {id:"yes",type:"emit_signal",signalName:"yes",next:"loop"},
      {id:"no",type:"emit_signal",signalName:"no",next:"loop"}
    ]);
    day.pulse("safe","a",1,500);
    assert.equal(day.snapshot(5000).totalTime,2+timeout);
    assert.deepEqual(signals(),["safe","yes","no"]);
  }
});

test("inactive trap checks each player in each round and keeps the window open for other players", () => {
  const {day,messages}=graph([
    {type:"loop_game",id:"loop",loopMode:"count",count:2,delay:0,alternate:"trap",next:null},
    {id:"trap",type:"logic_trap",target:"inactive",listen:"safe",conditionMode:"wait",timeout:3,next:"loop"}
  ]);
  day.pulse("safe","a",1,500);
  day.pulse("safe","b",1,1500);
  assert.equal(messages.some(m=>m.action==="kill_player"),false);
  day.snapshot(3000);
  assert.deepEqual(messages.filter(m=>m.action==="kill_player").map(m=>m.targets),[["c","d"]]);
  day.respawn("c");
  day.respawn("d");
  day.pulse("safe","c",1,3400);
  day.pulse("safe","d",1,4500);
  day.snapshot(6200);
  assert.deepEqual(messages.filter(m=>m.action==="kill_player").map(m=>m.targets),[["c","d"],["a","b"]]);
});

test("an unlimited inactive trap ignores earlier and held pulses and can release without any victims", () => {
  const {day,messages,signals}=graph([
    {type:"time_wait",duration:1,next:"trap"},
    {id:"trap",type:"logic_trap",target:"inactive",listen:"safe",conditionMode:"wait",result:"passed"}
  ]);
  day.pulse("safe","a",1,100);
  day.pulse("safe","b",1,1100);
  day.control({action:"hold",thread:1,revision:1},true,1200);
  day.pulse("safe","c",1,1250);
  day.control({action:"release",thread:1,revision:2},true,1300);
  day.pulse("safe","d",1,1400);
  day.pulse("safe","a",1,1600);
  assert.equal(day.snapshot(100000).status,"playing");
  day.pulse("safe","c",1,100010);
  assert.equal(day.snapshot(100011).status,"finished");
  assert.equal(signals().at(-1),"passed");
  assert.equal(messages.some(m=>m.action==="kill_player"),false);
});

test("a wired negative branch stays dormant until a deadline is configured", async () => {
  const {flowGraph}=await vite.ssrLoadModule("/server/shared/flowGraph.ts");
  for (const block of signalBlocks) {
    const blocks=[{...block,listen:"safe",alternate:"unused"},{id:"unused",type:"time_wait",duration:10}];
    assert.deepEqual([...flowGraph(blocks).reachable],[0]);
    assert.deepEqual([...flowGraph(blocks,{includeDormant:true}).reachable],[0,1]);
    assert.equal(flowGraph(blocks).blocks[0].alternate,"unused");
    for (const timeout of [0,1]) {
      blocks[0].timeout=timeout;
      assert.deepEqual([...flowGraph(blocks).reachable],[0,1]);
    }
  }
});

test("Play starts a single persistent victory watcher alongside the clock, even across loops and a hold", () => {
  const roster = participants().slice(0,1);
  const messages = [];
  const day = new RoomDayCycle(m=>messages.push(structuredClone(m)),()=>roster,false);
  const plan = {...makePlan(),cycleEnabled:false,blocks:[
    {id:"clock",type:"time_wait",duration:1,signalEnd:"tick",next:"loop"},
    {id:"loop",type:"loop_game",loopMode:"forever",delay:.05,alternate:"clock"},
    {id:"win",type:"condition",playStart:true,condition:"players",metric:"alive",compare:"==",count:1,
      minContenders:2,conditionMode:"wait",next:"end"},
    {id:"end",type:"end_game"},
    {id:"unused",type:"emit_signal",signalName:"wrong"}
  ]};
  day.control({action:"play",revision:0,plan},true,0);
  const lanes = now=>day.snapshot(now).flow.threads;
  assert.deepEqual(lanes(100).map(t=>[t.thread,t.index,t.at,t.armed]),[[1,0,0,undefined],[2,2,0,false]]);
  const initial = messages.length;
  for(let t=150;t<950;t+=50) lanes(t);
  assert.equal(messages.length,initial);
  roster.push(...participants().slice(1));
  assert.equal(lanes(960)[1].armed,true);
  assert.deepEqual(lanes(4000).map(t=>[t.thread,t.index,t.measured]),[[1,0,undefined],[2,2,4]]);
  assert.deepEqual(messages.filter(m=>m.type==="daySignal").map(m=>m.signal),["tick","tick","tick"]);
  day.control({action:"hold",thread:1,revision:1},true,4100);
  roster.pop();
  roster[1].alive=false;
  assert.equal(lanes(5000)[1].measured,2);
  roster[2].alive=false;
  const final = day.snapshot(5500);
  assert.equal(final.status,"finished");
  assert.equal(final.flow.threads.length,0);
  assert.equal(messages.filter(m=>m.action==="end_game").length,1);
  day.control({action:"play",revision:final.revision,plan},true,6000);
  assert.equal(lanes(6150)[1].armed,false);
});

test("another Play root can hear the first instant pulse and finish without stopping its siblings",()=>{
  const {day,signals}=graph([
    {id:"start",type:"emit_signal",signalName:"start",next:"clock"},
    {id:"clock",type:"time_wait",duration:5},
    {id:"listen",playStart:true,type:"wait_signal",listen:"start",next:"emit"},
    {id:"emit",type:"emit_signal",signalName:"heard",next:"end"},
    {id:"end",type:"end_thread"},
    {id:"idle",playStart:true,type:"wait_signal",listen:"gate"}
  ]);
  assert.deepEqual(day.snapshot(250).flow.threads.map(t=>t.index),[1,5]);
  assert.deepEqual(signals(),["start","heard"]);
  assert.deepEqual(day.snapshot(5500).flow.threads.map(t=>t.index),[5]);
  day.pulse("gate","a",1,6000);
  assert.equal(day.snapshot(6010).status,"finished");
});

test("victory conditions compare players, live teams, eliminated teams, roles and team subsets",async()=>{
  const {teamAssignments}=await vite.ssrLoadModule("/server/shared/playerConditions.ts");
  const teams=teamAssignments({teamProfiles:{A:"blue",B:"blue",C:"red"},playerTeams:{a:"A",b:"B",c:"B"}});
  assert.deepEqual(teams.roles,{red:"C"});
  const cases=[
    [{count:4},true], [{count:5},false],
    [{compare:"==",count:4},true], [{compare:"!=",count:4},false],
    [{compare:"<",count:4},false], [{compare:">",count:4},false],
    [{compare:"<=",count:4},true], [{compare:">=",count:4},true],
    [{metric:"alive",count:2},true], [{metric:"dead",count:2},true],
    [{metric:"alive",role:"blue",count:0},true], [{metric:"alive",team:"B",count:1},true],
    [{metric:"players",team:"B",role:"red",count:1},true],
    [{metric:"teams",count:3},true], [{metric:"aliveTeams",count:2},true],
    [{metric:"deadTeams",count:1},true], [{metric:"aliveTeams",groupBy:"role",count:1},true]
  ];
  for(const [config,expected] of cases) {
    const {day,signals}=graph([
      {id:"trap",type:"logic_trap",target:"role",role:"blue",next:"check"},
      {id:"check",type:"condition",condition:"players",...(config.metric?{compare:"=="}:{}),...config,next:"ok",alternate:"no"},
      {id:"ok",type:"emit_signal",signalName:"yes"}, {id:"no",type:"emit_signal",signalName:"no"}
    ],{teams});
    day.snapshot(100);
    assert.deepEqual(signals(),[expected?"yes":"no"],JSON.stringify(config));
  }
});

test("last team keeps watching through a teammate death, respawn and disconnect",()=>{
  const roster=participants();
  const day=new RoomDayCycle(()=>{},()=>roster,false);
  day.control({action:"play",revision:0,plan:{...makePlan(),cycleEnabled:false,
    teams:{players:{a:"1",b:"1",c:"2"},roles:{}},blocks:[
      {type:"time_wait",id:"clock",duration:20},
      {id:"last",playStart:true,type:"condition",condition:"players",conditionMode:"wait",metric:"aliveTeams",
        compare:"==",count:1,minContenders:2,next:"end"},
      {id:"end",type:"end_game"}
    ]}},true,0);
  assert.equal(day.snapshot(100).flow.threads[1].measured,2);
  roster[0].alive=false;
  assert.equal(day.snapshot(200).status,"playing");
  roster[0].alive=true;
  roster[1].alive=false;
  assert.equal(day.snapshot(300).status,"playing");
  roster.splice(2,1);
  assert.equal(day.snapshot(400).status,"finished");
});

test("the room rejects malformed starts and invalid victory rules",async()=>{
  const {validFlow}=await vite.ssrLoadModule("/server/shared/MatchFlow.ts");
  const blocks=Array.from({length:32},(_,i)=>({id:String(i),type:"condition",playStart:true,condition:"players"}));
  assert.equal(validFlow({blocks}),true);
  assert.equal(validFlow({blocks:[...blocks,{...blocks[0],id:"extra"}]}),false);
  for(const field of [{metric:"unknown"},{compare:"="},{minContenders:-1},{count:1.5},{playStart:"yes"}])
    assert.equal(validFlow({blocks:[{...blocks[0],...field}]}),false);
});

test("a fork with one output detached for Play never accumulates phantom threads",()=>{
  for (const port of ["next","alternate"]) {
    const {day,signals}=graph([
      {id:"fork",type:"fork",[port]:"timer"},
      {id:"timer",type:"time_wait",duration:.1,signalEnd:"tick",next:"fork"},
      {id:"watch",type:"condition",playStart:true,condition:"players",metric:"alive",compare:"==",count:1,conditionMode:"wait"}
    ]);
    const state=day.snapshot(10010);
    assert.equal(state.flow.error,undefined);
    assert.deepEqual(state.flow.threads.map(t=>[t.thread,t.index]),[[1,1],[2,2]]);
    assert.equal(signals().length,100);
  }
});

test("a starting victory watcher is armed before simultaneous eliminations",()=>{
  const {day,signals}=graph([
    {id:"trap",type:"logic_trap",target:"role",role:"blue"},
    {id:"win",type:"condition",playStart:true,condition:"players",metric:"aliveTeams",groupBy:"role",compare:"==",count:1,
      minContenders:2,conditionMode:"wait",next:"award"},
    {id:"award",type:"emit_signal",signalName:"last_team"}
  ]);
  assert.equal(day.snapshot(20).status,"finished");
  assert.deepEqual(signals(),["last_team"]);
});

const north = {id:"north",goal:2,gates:["stripe","hill","bend"],ordered:true,loop:true,wait:true}
const raceGraph = (listen, extra={}) => graph([
  {id:"wait", type:"time_wait",duration:1,next:"start"},
  {id:"start", type:"emit_signal",signalName:"raceStart:north",next:"victory"},
  {id:"victory", type:"condition",conditionMode:"wait",listen,next:"end"},
  {id:"end", type:"end_game"}
], {races:[north,{...north,id:"south"}],inputs:[listen],...extra})

test("the scheduled circuit starts at the emit block and only awards valid returns across the line",()=>{
  const {day,signals,messages} = raceGraph("win:north")
  assert.deepEqual(day.snapshot(950).raceSessions,[])
  const callback = () => assert.fail("invalid crossing was accepted")
  day.crossGate("a","north","old","stripe",0,callback,960)
  const start = day.snapshot(1000)
  assert.deepEqual(start.raceSessions.map(([key])=>key),["north"])
  const token = start.raceSessions[0][1]
  day.crossGate("a","south",token,"stripe",0,callback,1005)
  day.pulse("win:north","a",1,1010)
  const cross=(gate,laps,cb=()=>{})=>day.crossGate("a","north",token,gate,laps,cb,1020)
  cross("bend",0,callback)
  cross("stripe",0)
  cross("stripe",1,callback)
  cross("hill",0)
  cross("bend",0)
  cross("stripe",1)
  assert.equal(day.snapshot(1020).status,"playing")
  const saved=day.snapshot(1020,"a").raceResume[0]
  assert.deepEqual(saved.visited,["stripe"])
  assert.equal(saved.laps,1)
  assert.deepEqual(day.snapshot(1020,"b").raceResume,[])
  cross("stripe",2,callback)
  cross("hill",1)
  cross("bend",1)
  cross("stripe",2,(done,n)=>{assert(done);assert.equal(n,1)})
  cross("stripe",2,callback)
  assert.equal(day.snapshot(1030).status,"finished")
  assert.deepEqual(signals(),["raceStart:north","lap:north","lap:north/1","lap:north","lap:north/2",
    "finish:north","win:north","teamWin:north","teamWin:north/blue"])
  assert.equal(messages.filter(m=>m.action==="end_game").length,1)
})

test("first team over the line and first complete role can differ, even with simultaneous arrivals",()=>{
  const {day,signals,messages}=raceGraph("teamAll:north",{races:[{...north,loop:false,goal:1,gates:["end"]}]})
  const token=day.snapshot(1000).raceSessions[0][1]
  const ranks=[]
  const finish=id=>day.crossGate(id,"north",token,"end",1,(_,n)=>ranks.push(n),1100)
  finish("a");finish("a");finish("c")
  assert.equal(day.snapshot(1100).status,"playing")
  assert(!signals().includes("teamAll:north"))
  finish("d");finish("b")
  assert.deepEqual(ranks,[1,2,3])
  assert.equal(day.snapshot(1100).status,"finished")
  assert.deepEqual(signals().filter(s=>s.startsWith("team")),["teamWin:north","teamWin:north/blue","teamAll:north","teamAll:north/red"])
  const win=messages.find(m=>m.signal==="teamAll:north")
  assert.equal(win.actor,"d")
  assert.equal(win.raceRole,"red")
})

test("repeated circuit starts clear the score and reject stale crossings without resetting sibling lanes",()=>{
  const {day,signals}=graph([
    {id:"run",type:"emit_signal",signalName:"raceStart:north",next:"again"},
    {id:"again",type:"wait_signal",listen:"switch",next:"run"},
    {id:"other",type:"time_wait",duration:60,playStart:true}
  ],{races:[{...north,loop:false,goal:1,gates:["end"]}]})
  const first=day.snapshot(10).raceSessions[0][1]
  const cross=(session,cb=()=>{})=>day.crossGate("a","north",session,"end",1,cb,50)
  cross(first)
  day.pulse("switch","b",1,50)
  const state=day.snapshot(50,"a")
  assert.equal(state.flow.threads.length,2)
  assert.deepEqual(state.raceResume,[])
  const next=state.raceSessions[0][1]
  assert.notEqual(first,next)
  cross(first,()=>assert.fail("old session"))
  cross(next,(_,n)=>assert.equal(n,1))
  assert.equal(signals().filter(s=>s==="win:north").length,2)
})

test("automatic track lanes preserve legacy links, manual copies and other tracks on removal",async()=>{
  const {raceBlocks}=await vite.ssrLoadModule("/src/client/roads/RoadRaceFlow.ts")
  const legacy=[{type:"time_wait",duration:30},{type:"emit_signal",signalName:"manual"}]
  const a=raceBlocks(legacy,"road:a",true,"first")
  assert.equal(a[0].next,a[1].id)
  const b=raceBlocks(a,"road:b",true,"all")
  assert.equal(raceBlocks(b,"road:b",true,"all"),b)
  const c=raceBlocks(b,"road:a",true,"team")
  assert.equal(c[3].listen,"teamWin:road:a")
  const clean=raceBlocks(c,"road:a",false)
  assert.deepEqual(clean.map(b=>b.id),[...b.slice(0,2),...b.slice(5)].map(b=>b.id))
  assert.equal(clean[2].playStart,true)
  assert.equal(clean[3].listen,"teamAll:road:b")
  assert.equal(raceBlocks(clean,"road:b",false).length,2)
})

test("camera blocks replicate the current view without replaying earlier camera changes", t => {
  const {day, messages, signals} = graph([
    {id:"intro",type:"camera_profile",profileId:"sky",next:"wait"},
    {id:"wait",type:"time_wait",duration:3,next:"reset"},
    {id:"reset",type:"camera_profile",profileId:"",next:"last"},
    {id:"last",type:"time_wait",duration:5,next:null},
    {id:"detached",type:"camera_profile",profileId:"unused"}
  ]);
  t.after(()=>day.dispose());
  const viewer = client(false);
  const views = [];
  viewer.game.playerConfigManager = {setSequenceCamera:id=>views.push(id)};
  const snapshot = day.snapshot(1000);
  assert.equal(snapshot.flow.cameraProfileId,"sky");
  viewer.sync.receive(snapshot);
  viewer.sync.receive(day.snapshot(1500));
  assert.deepEqual(views,["sky"]);
  day.tick(3500);
  for (const m of messages) if (m.patch) viewer.sync.receive(m);
  assert.deepEqual(views,["sky",null]);
  assert.equal(day.snapshot(4000).flow.cameraProfileId,null);
  const late = client(false);
  late.game.playerConfigManager = viewer.game.playerConfigManager;
  late.sync.receive(day.snapshot(4000));
  assert.deepEqual(views,["sky",null]);
  assert.deepEqual(signals(),[]);
});

test("legacy camera lists preserve their order and reset on stop", t => {
  const {day} = graph([
    {uuid:"old-camera",type:"camera_profile",profileId:"classic"},
    {uuid:"old-wait",type:"time_wait",duration:10}
  ]);
  t.after(()=>day.dispose());
  const viewer = client(false);
  const views = [];
  viewer.game.playerConfigManager = {setSequenceCamera:id=>views.push(id)};
  const state = day.snapshot(500);
  assert.equal(state.flow.threads[0].index,1);
  viewer.sync.receive(state);
  day.control({action:"stop",revision:state.revision},true,1000);
  viewer.sync.receive(day.snapshot(1000));
  assert.deepEqual(views,["classic",null]);
});
