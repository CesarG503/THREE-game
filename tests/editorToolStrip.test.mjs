import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/client/editor/EditorToolStrip.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { EditorToolStrip } = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
class Element {
 constructor() { this.children = []; this.style = {}; this.attributes = {}; }
 appendChild(child) { this.children.push(child); child.parent = this; }
 setAttribute(key, value) { this.attributes[key] = value; }
 remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
 click() { if (!this.disabled) this.onclick(); }
}
test("strip tracks history, gizmo, visibility and disposal", () => {
 const old = globalThis.document; const body = new Element();
 globalThis.document = { body, createElement: () => new Element() };
 let undo = false, redo = false, mode = "translate", renders = 0;
 const gizmo = { target: {}, getMode: () => mode, setMode: value => { mode = value; }, showModeIndicator() {} };
 const game = { gameMode: "editor", editorHistory: { canUndo: () => undo, canRedo: () => redo, undo: () => { undo = false; redo = true; return true; }, redo: () => { redo = false; undo = true; return true; } }, objectInspector: { transformGizmo: gizmo }, editorExplorer: { isVisible: true, container: { getBoundingClientRect: () => ({ right: 320 }) }, prefabPlacement: { active: false }, renderTree: () => renders++ } };
 const makeButton = ({ ariaLabel, icon }) => {
  const button = document.createElement("button");
  button.setAttribute("aria-label", ariaLabel);
  button.icon = icon;
  return button;
 };
 const strip = new EditorToolStrip(game, makeButton), bar = body.children[0], buttons = bar.children;
 try {
  assert.deepEqual(buttons.map(button => button.icon), ["undo", "redo", "move", "rotateRight", "maximize"]);
  assert.equal(buttons[0].disabled, true); assert.equal(buttons[1].disabled, true); assert.equal(bar.style.left, "328px");
  undo = true; strip.refresh(); buttons[0].click(); assert.equal(renders, 1); assert.equal(buttons[1].disabled, false);
  buttons[1].click(); assert.equal(buttons[0].disabled, false);
  buttons[3].click(); assert.equal(mode, "rotate"); assert.equal(buttons[3].attributes["aria-pressed"], "true");
  mode = "scale"; strip.refresh(); assert.equal(buttons[4].attributes["aria-pressed"], "true");
  let prevented = false; buttons[2].onpointerdown({ preventDefault() { prevented = true; } }); assert.ok(prevented);
  game.editorExplorer.prefabPlacement.active = true; strip.refresh(); assert.equal(bar.style.display, "none");
  game.editorExplorer.prefabPlacement.active = false; game.actorStudio = { active: true }; strip.refresh(); assert.equal(bar.style.display, "none");
 } finally { strip.dispose(); globalThis.document = old; }
 assert.equal(body.children.length, 0);
});
test("header exposes all former actions in the row and menu", async () => {
 const explorer = await readFile(new URL("../src/client/editor/explorer/EditorExplorer.ts", import.meta.url), "utf8");
 for (const label of ["Nuevo grupo", "Nuevo subgrupo", "Desagrupar", "Sacar del grupo", "Mostrar conexiones:", "Mover solo el centro:", "Exportar a archivo", "Importar de archivo"]) assert.ok(explorer.includes(label), label);
 for (const button of ["btnGroupSelection", "btnDuplicate", "btnDeleteSelection", "btnSavePrefab", "more"]) assert.match(explorer, new RegExp(`\\b${button}\\b`));
});
