import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/client/editor/explorer/RowMenu.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { openRowMenu } = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);

class Element extends EventTarget {
 constructor() { super(); this.children = []; this.style = {}; this.attributes = {}; }
 appendChild(child) { this.children.push(child); child.parent = this; return child; }
 remove() { this.removed = true; if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); }
 setAttribute(key, value) { this.attributes[key] = value; }
 contains(node) { return node === this || this.children.some(child => child.contains(node)); }
 focus() { document.activeElement = this; }
 click() { this.dispatchEvent(new Event("click")); }
 getBoundingClientRect() { return { width: 180, height: 120 }; }
}
function env() {
 const old = { document: globalThis.document, window: globalThis.window };
 const doc = new EventTarget(); doc.body = new Element(); doc.createElement = () => new Element();
 const win = new EventTarget(); win.innerWidth = 300; win.innerHeight = 200;
 globalThis.document = doc; globalThis.window = win;
 return { doc, win, restore: () => Object.assign(globalThis, old) };
}
function key(menu, key) { const e = new Event("keydown", { cancelable: true }); Object.defineProperty(e, "key", { value: key }); menu.dispatchEvent(e); }

test("keyboard skips unavailable items and Enter runs once", () => {
 const e = env(); try {
  let calls = 0; const back = new Element();
  openRowMenu({ x: 0, y: 0, returnFocus: back, items: [{ label: "Uno", run() {} }, "separator", { label: "No", disabled: true, run() { assert.fail(); } }, { label: "Dos", run() { calls++; } }] });
  const menu = e.doc.body.children[0]; assert.equal(e.doc.activeElement, menu.children[0]);
  key(menu, "ArrowDown"); assert.equal(e.doc.activeElement, menu.children[3]);
  key(menu, "Home"); assert.equal(e.doc.activeElement, menu.children[0]);
  key(menu, "End"); assert.equal(e.doc.activeElement, menu.children[3]);
  key(menu, "ArrowUp"); assert.equal(e.doc.activeElement, menu.children[0]);
  key(menu, "ArrowDown"); key(menu, "Enter"); key(menu, "Enter");
  assert.equal(calls, 1); assert.equal(menu.removed, true); assert.equal(e.doc.activeElement, back);
 } finally { e.restore(); }
});

test("Escape restores focus and opening another menu closes the first", () => {
 const e = env(); try {
  const first = new Element(), second = new Element(), items = [{ label: "Acción", run() {} }];
  openRowMenu({ x: 0, y: 0, items, returnFocus: first }); const menu = e.doc.body.children[0];
  openRowMenu({ x: 0, y: 0, items, returnFocus: second }); assert.equal(menu.removed, true);
  const next = e.doc.body.children[0]; key(next, "Escape"); assert.equal(next.removed, true); assert.equal(e.doc.activeElement, second);
 } finally { e.restore(); }
});

test("position stays inside the window", () => {
 const e = env(); try {
  openRowMenu({ x: 290, y: 195, returnFocus: new Element(), items: [] });
  const menu = e.doc.body.children[0]; assert.equal(menu.style.left, "120px"); assert.equal(menu.style.top, "80px"); key(menu, "Escape");
 } finally { e.restore(); }
});
