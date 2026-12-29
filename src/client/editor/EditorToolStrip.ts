import type { createVpButton } from "@viper/ui-components";
import type { VpIconName } from "@viper/ui-engine/core";
type Mode = "translate" | "rotate" | "scale";

export class EditorToolStrip {
 private element: HTMLDivElement;
 private timer: ReturnType<typeof setInterval>;
 private buttons: HTMLButtonElement[] = [];
 constructor(private game: any, makeButton: typeof createVpButton) {
  const element = this.element = document.createElement("div");
  element.id = "viper-editor-tool-strip";
  element.setAttribute("role", "toolbar");
  element.setAttribute("aria-label", "Herramientas de edición");
  element.className = "vp-surface";
  const entries: [string, string, VpIconName, () => void][] = [
   ["Deshacer", "Ctrl+Z", "undo", () => this.historyAction("undo")],
   ["Rehacer", "Ctrl+Y", "redo", () => this.historyAction("redo")],
   ["Mover", "R", "move", () => this.setMode("translate")],
   ["Girar", "R", "rotateRight", () => this.setMode("rotate")],
   ["Tamaño", "R", "maximize", () => this.setMode("scale")],
  ];
  for (const [label, key, icon, run] of entries) {
   const button = makeButton({ icon, iconSize: 19, variant: "icon", title: `${label} (${key})`, ariaLabel: label });
   button.onpointerdown = event => event.preventDefault();
   button.onclick = () => { run(); this.refresh(); };
   element.appendChild(button); this.buttons.push(button);
  }
  document.body.appendChild(element);
  this.refresh();
  this.timer = setInterval(() => this.refresh(), 200);
 }
 private historyAction(action: "undo" | "redo") {
  if (this.game.editorHistory?.[action]()) this.game.editorExplorer?.renderTree();
 }
 private setMode(mode: Mode) {
  const gizmo = this.game.objectInspector?.transformGizmo;
  const target = this.game.editorSelection?.getActiveObject?.() || gizmo?.target || this.game.objectInspector?.selectedObject;
  if (!gizmo || !target) return;
  if (!gizmo.target) gizmo.attach(target);
  gizmo.setMode(mode);
  gizmo.showModeIndicator(gizmo.getMode());
 }
 refresh() {
  const game = this.game, explorer = game.editorExplorer, gizmo = game.objectInspector?.transformGizmo;
  const visible = game.gameMode === "editor" && !game.actorStudio?.active && !game.observerCamera?.active && !explorer?.prefabPlacement?.active;
  this.element.style.display = visible ? "flex" : "none";
  const left = explorer?.isVisible ? Math.max(0, explorer.container.getBoundingClientRect().right) + 8 : 8;
  this.element.style.left = `${left}px`;
  this.buttons[0].disabled = !game.editorHistory?.canUndo();
  this.buttons[1].disabled = !game.editorHistory?.canRedo();
  const target = game.editorSelection?.getActiveObject?.() || gizmo?.target || game.objectInspector?.selectedObject;
  (["translate", "rotate", "scale"] as Mode[]).forEach((mode, i) => {
   const button = this.buttons[i + 2], active = gizmo?.getMode() === mode;
   button.disabled = !gizmo || !target;
   button.setAttribute("aria-pressed", String(active));
  });
 }
 dispose() { clearInterval(this.timer); this.element.remove(); }
}
