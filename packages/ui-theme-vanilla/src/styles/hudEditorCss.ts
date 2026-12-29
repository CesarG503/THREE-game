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
.vp-hud-layer.vp-check-row { cursor:grab; gap:6px; padding:6px; margin-bottom:8px; }
.vp-hud-layer.is-selected { --vp-item-accent:var(--vp-accent); border-color:var(--vp-accent); }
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
@media (max-width:540px) {
  .vp-hud-window .vp-modal-title { font-size:var(--vp-text-lg); }
  .vp-hud-window .vp-modal-header .vp-select, .vp-hud-window .vp-modal-header .vp-btn--accent { order:1; }
  .vp-hud-window .vp-modal-header .vp-select { flex:1 0 52%; min-width:0; max-width:none; }
  .vp-hud-body { flex-direction:column; }
  .vp-hud-layers { display:flex; gap:8px; flex:0 0 auto; border-right:none; border-bottom:2px solid var(--vp-ink); }
  .vp-hud-layer.vp-check-row { flex:none; margin:0; }
  .vp-hud-layer .vp-btn { white-space:nowrap; }
  .vp-hud-inspector { padding:10px; }
}
`;
