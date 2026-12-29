import assert from "node:assert/strict";
import { after, test } from "node:test";
import * as THREE from "three";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { placePayload, payloadBounds } = await server.ssrLoadModule("/src/client/editor/prefabs/placePayload.ts");
const { PrefabPlacement } = await server.ssrLoadModule("/src/client/editor/prefabs/PrefabPlacement.ts");
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const fixture = () => ({ hierarchyNodes: [{ id: "a", pivot: { pos: { x: 1, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0 } } }, { id: "b", parentId: "a", pivot: { pos: { x: 2, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 } } }], objectsData: [{ pos: { x: 2, y: 1, z: 0 }, rot: { x: 0.2, y: 0.3, z: 0.4 }, originalScale: { x: 2, y: 1, z: 4 }, logicProperties: { waypoints: [{ x: 3, y: 0, z: 0 }] } }], rootNodeIds: ["a"] });

test("rigid placement moves nested pivots and stops without changing the input", () => {
 const input = fixture(), original = structuredClone(input);
 const matrix = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(10, 2, 3);
 const result = placePayload(input, matrix);
 near(result.objectsData[0].pos.x, 10); near(result.objectsData[0].pos.z, 1);
 near(result.hierarchyNodes[1].pivot.pos.z, 1); near(result.objectsData[0].logicProperties.waypoints[0].z, 0);
 const expected = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 0.3, 0.4)).premultiply(new THREE.Quaternion().setFromRotationMatrix(matrix));
 near(Math.abs(expected.dot(new THREE.Quaternion().setFromEuler(new THREE.Euler(...Object.values(result.objectsData[0].rot))))), 1);
 assert.deepEqual(input, original);
});

test("four turns restore positions and orientations", () => {
 const input = fixture(); let result = input;
 for (let i = 0; i < 4; i++) result = placePayload(result, new THREE.Matrix4().makeRotationY(Math.PI / 2));
 near(result.objectsData[0].pos.x, input.objectsData[0].pos.x);
 near(result.hierarchyNodes[1].pivot.pos.x, input.hierarchyNodes[1].pivot.pos.x);
 const a = new THREE.Quaternion().setFromEuler(new THREE.Euler(...Object.values(input.objectsData[0].rot)));
 const b = new THREE.Quaternion().setFromEuler(new THREE.Euler(...Object.values(result.objectsData[0].rot)));
 near(Math.abs(a.dot(b)), 1);
});

test("bounds enclose a turned box", () => {
 const o = fixture().objectsData[0]; o.pos = { x: 0, y: 0, z: 0 }; o.rot = { x: 0, y: Math.PI / 2, z: 0 };
 const size = payloadBounds([o]).getSize(new THREE.Vector3()); near(size.x, 4); near(size.y, 1); near(size.z, 2);
});

test("bounds of a ramp follow its run, not the order of its measures", () => {
 const o = fixture().objectsData[0]; o.type = "ramp"; o.pos = { x: 0, y: 7, z: 0 }; o.rot = { x: -Math.PI / 2, y: 0, z: 0 }; o.originalScale = { x: 14, y: 10, z: 30 };
 const box = payloadBounds([o]), size = box.getSize(new THREE.Vector3()); near(size.x, 30); near(size.y, 14); near(size.z, 10); near(box.min.y, 0);
});

test("translation moves absolute door stops and actor route points", () => {
 const input = fixture();
 input.objectsData[0].logicProperties.actor = { routines: [{ id: "main", name: "Ruta", points: [{ id: "p", pos: { x: 1, y: 2, z: 3 }, actions: [] }] }] };
 const result = placePayload(input, new THREE.Matrix4().makeTranslation(5, 6, 7));
 assert.deepEqual(result.objectsData[0].pos, { x: 7, y: 7, z: 7 });
 assert.deepEqual(result.objectsData[0].logicProperties.waypoints[0], { x: 8, y: 6, z: 7 });
 assert.deepEqual(result.objectsData[0].logicProperties.actor.routines[0].points[0].pos, { x: 6, y: 8, z: 10 });
});


class Element extends EventTarget { contains(node) { return node === this || (this.children ?? []).some?.((c) => c.contains?.(node)) || false; }
 constructor() { super(); this.style = {}; this.children = []; this.attributes = {}; this.textContent = ""; }
 append(...children) { this.children.push(...children); }
 remove() { this.removed = true; }
 setAttribute(key, value) { this.attributes[key] = value; }
 getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; }
}
function environment() {
 const old = { window: globalThis.window, document: globalThis.document, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame };
 const win = new EventTarget(), body = new Element(), canvas = new Element(), scene = new THREE.Scene();
 globalThis.window = win; globalThis.document = { body, createElement: () => new Element() };
 let next = 0; const frames = new Map();
 globalThis.requestAnimationFrame = fn => { frames.set(++next, fn); return next; };
 globalThis.cancelAnimationFrame = id => frames.delete(id);
 const flush = () => { const batch = [...frames.values()]; frames.clear(); batch.forEach(fn => fn()); };
 const interaction = { ended: 0, begin(owner, cancel) { this.cancel = cancel; return true; }, end() { this.ended++; }, markHandled() {} };
 const game = { interaction, gameMode: "editor", sceneManager: { scene, renderer: { domElement: canvas }, camera: new THREE.PerspectiveCamera() }, editableMapObjects: [], editorExplorer: { isVisible: true } };
 return { game, win, canvas, scene, interaction, flush, restore: () => Object.assign(globalThis, old) };
}

test("preview cancel cleans the scene and ends its gesture", () => {
 const env = environment(); try {
  let cancelled = 0; const placement = new PrefabPlacement(env.game, () => ({ x: 0, y: 0, z: 0 }), () => {});
  assert.equal(placement.start({ name: "Casa", payload: fixture(), onConfirm: () => assert.fail(), onCancel: () => cancelled++ }), true);
  assert.equal(env.scene.children.length, 1); placement.cancel();
  assert.equal(env.scene.children.length, 0); assert.equal(env.interaction.ended, 1); assert.equal(cancelled, 1); assert.equal(placement.active, false);
 } finally { env.restore(); }
});

test("placement keys change the result and repeated confirmation runs once", () => {
 const env = environment(); try {
  let result, calls = 0; const placement = new PrefabPlacement(env.game, () => ({ x: 0, y: 0, z: 0 }), () => {});
  placement.start({ name: "Casa", payload: fixture(), onConfirm: p => { result = p; calls++; }, onCancel: () => assert.fail() });
  const key = (key, extras = {}) => placement.handleKey({ key, ...extras });
  assert.equal(key("w"), false); assert.equal(key("Escape"), false); assert.equal(key("r"), true); assert.equal(key("g"), true); assert.equal(key("PageUp"), true);
  assert.equal(key("Enter"), true); key("Enter"); env.flush(); env.flush();
  assert.equal(calls, 1); assert.equal(env.scene.children.length, 0); assert.equal(env.interaction.ended, 1); assert.ok(result.objectsData[0].pos.y > 0.25);
 } finally { env.restore(); }
});


test("double click confirms only once", () => {
 const env = environment(); try {
  let calls = 0; const placement = new PrefabPlacement(env.game, () => ({ x: 0, y: 0, z: 0 }), () => {});
  placement.start({ name: "Casa", payload: fixture(), onConfirm: () => calls++, onCancel: () => {} });
  const send = type => { const e = new Event(type, { cancelable: true }); Object.defineProperties(e, { target: { value: env.canvas }, button: { value: 0 }, clientX: { value: 10 }, clientY: { value: 10 } }); env.win.dispatchEvent(e); };
  send("pointerdown"); send("pointerup"); send("click"); send("pointerdown"); send("pointerup"); send("click");
  env.flush(); env.flush(); assert.equal(calls, 1); assert.equal(env.scene.children.length, 0);
 } finally { env.restore(); }
});
