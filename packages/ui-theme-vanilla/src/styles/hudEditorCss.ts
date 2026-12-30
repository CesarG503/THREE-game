export const HUD_EDITOR_CSS = `
.vp-hud-window .vp-modal-header { flex-wrap:wrap; cursor:move; gap:8px; }
.vp-hud-window .vp-modal-title { flex:1; pointer-events:none; }
.vp-hud-window .vp-modal-header .vp-select { width:auto; max-width:175px; }
.vp-hud-body { display:flex; flex:1; min-height:0; overflow:hidden; }
.vp-hud-layers, .vp-hud-inspector { overflow:auto; overscroll-behavior:contain; min-width:0; }
.vp-hud-layers {
  flex:0 0 34%; box-sizing:border-box; padding:10px;
  border-right:2px solid var(--vp-ink); background:var(--vp-bg);
}
.vp-hud-layer.vp-check-row { cursor:grab; gap:6px; padding:6px; margin-bottom:8px; flex-wrap:wrap; }
.vp-hud-layer.is-selected { --vp-item-accent:var(--vp-accent); border-color:var(--vp-accent); }
.vp-hud-layer.is-anchored { border-style:solid; }
.vp-hud-layer-parent {
  flex:0 0 100%; padding-left:24px; font-size:11px; color:var(--vp-muted);
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis; pointer-events:none;
}
.vp-hud-drop-target {
  position:absolute; box-sizing:border-box; pointer-events:none;
  border:2px dashed var(--vp-amber); border-radius:6px;
  background:color-mix(in srgb, var(--vp-amber) 14%, transparent);
}
.vp-hud-drop-target-label {
  position:absolute; left:0; top:-20px; padding:1px 6px; border-radius:4px;
  font-size:11px; font-weight:700; white-space:nowrap;
  background:var(--vp-amber); color:var(--vp-ink); border:1px solid var(--vp-ink);
}
.vp-hud-layer .vp-btn {
  /* The row owns pointer interactions. Keep the button focusable by keyboard. */
  pointer-events:none;
  flex:1; min-width:0; justify-content:flex-start; padding:0 3px; height:auto;
  background:transparent; border:0; box-shadow:none; color:inherit; font-size:var(--vp-text-md);
  white-space:normal; text-align:left; overflow-wrap:anywhere;
}
.vp-hud-inspector { flex:1; padding:14px; }
.vp-hud-heading { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px; overflow-wrap:anywhere; }
.vp-hud-inspector .vp-tabs { margin-bottom:14px; }
.vp-hud-inspector .vp-tab { flex:1; padding:0 4px; }
.vp-hud-inspector .vp-field {
  display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr);
  align-items:center; margin-bottom:10px; overflow-wrap:anywhere;
}
.vp-hud-inspector .vp-field > :last-child { min-width:0; width:100%; box-sizing:border-box; }
.vp-hud-inspector .vp-check-row { justify-content:space-between; margin-bottom:10px; }
.vp-hud-range-row { display:flex; align-items:center; gap:6px; min-width:0; }
.vp-hud-range-row .vp-range { flex:1; min-width:0; }
.vp-hud-range-row .vp-btn { flex:0 0 auto; min-width:24px; padding:0 6px; }
.vp-hud-range-value {
  flex:0 0 auto; min-width:22px; text-align:center;
  font-size:var(--vp-text-sm, 12px); font-weight:800; font-variant-numeric:tabular-nums;
}
[data-ui-stage="preview"] .vp-hotbar--free .vp-hotbar-slot { cursor:grab; touch-action:none; }
[data-ui-stage="preview"] .vp-hotbar--free .vp-hotbar-slot:hover { transform:none; }
[data-ui-stage="preview"] .vp-hotbar--free .vp-hotbar-slot:active { cursor:grabbing; transform:none; }
@media (max-width:540px) {
  .vp-hud-window .vp-modal-title { font-size:var(--vp-text-lg); }
  .vp-hud-window .vp-modal-header .vp-select, .vp-hud-window .vp-modal-header .vp-btn--accent { order:1; }
  .vp-hud-window .vp-modal-header .vp-select { flex:1 0 52%; min-width:0; max-width:none; }
  .vp-hud-body { flex-direction:column; }
  .vp-hud-layers { display:flex; gap:8px; flex:0 0 auto; border-right:none; border-bottom:2px solid var(--vp-ink); }
  .vp-hud-layer.vp-check-row { flex:none; margin:0; flex-wrap:nowrap; }
  .vp-hud-layer-parent { display:none; }
  .vp-hud-layer .vp-btn { white-space:nowrap; }
  .vp-hud-inspector { padding:10px; }
}
`;
