type Mode = "translate" | "rotate" | "scale";

export class EditorToolStrip {
 private element: HTMLDivElement;
 private timer: ReturnType<typeof setInterval>;
 private buttons: HTMLButtonElement[] = [];
 constructor(private game: any) {
  const element = this.element = document.createElement("div");
  element.id = "viper-editor-tool-strip";
  element.setAttribute("role", "toolbar");
  element.setAttribute("aria-label", "Herramientas de edición");
  element.style.cssText = "position:fixed;top:76px;left:8px;z-index:991;display:flex;flex-direction:column;gap:4px;padding:4px;border:1px solid #365766;border-radius:8px;background:#102631";
  const entries: [string, string, string, () => void][] = [
   ["Deshacer", "Ctrl+Z", "M18 8H8l4-4M8 8c8 0 10 3 10 8", () => this.historyAction("undo")],
   ["Rehacer", "Ctrl+Y", "M6 8h10l-4-4m4 4C8 8 6 11 6 16", () => this.historyAction("redo")],
   ["Mover", "R", "M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3", () => this.setMode("translate")],
   ["Girar", "R", "M19 8a8 8 0 1 0 1 7M19 3v5h-5", () => this.setMode("rotate")],
   ["Tamaño", "R", "M4 20 20 4M13 4h7v7M4 13v7h7", () => this.setMode("scale")],
  ];
  for (const [label, key, path, run] of entries) {
   const button = document.createElement("button");
   button.type = "button"; button.title = `${label} (${key})`; button.setAttribute("aria-label", label);
   button.style.cssText = "width:34px;height:34px;padding:6px;border:1px solid #52717c;border-radius:5px;background:#183541;color:#eff;cursor:pointer";
   button.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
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
  const visible = game.gameMode === "editor" && !game.actorStudio?.active && !game.vehicleStudio?.active && !game.observerCamera?.active && !explorer?.prefabPlacement?.active;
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
   button.style.background = active ? "#1d6470" : "#183541";
  });
 }
 dispose() { clearInterval(this.timer); this.element.remove(); }
}
