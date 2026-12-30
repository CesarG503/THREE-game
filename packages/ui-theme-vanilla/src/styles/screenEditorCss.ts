export const SCREEN_EDITOR_CSS = `
.vp-spe-overlay { position:fixed;inset:0;z-index:10020; background:rgba(4,7,12,0.84);backdrop-filter:blur(6px); display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box; }
.vp-spe-shell { width:min(1240px, 100%);height:min(820px, 100%);    overflow:hidden;display:flex;flex-direction:column; }
.vp-spe-root { display:flex;flex-direction:column;width:100%;height:100%;min-height:0; background:var(--vp-bg);color:var(--vp-text); font-family:var(--vp-font);font-size:12px; }
.vp-spe-topbar { display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap; padding:10px 14px;background:var(--vp-panel); border-bottom:1px solid var(--vp-border);flex-shrink:0; }
.vp-spe-body { display:flex;flex:1;min-height:0;overflow:hidden; }
.vp-spe-left { display:flex;align-items:center;gap:8px;min-width:0; }
.vp-spe-title-wrap { display:flex;align-items:center;gap:6px;min-width:0; }
.vp-spe-title { font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px; }
.vp-spe-right { display:flex;align-items:center;gap:6px;flex-wrap:wrap; }
.vp-spe-apply-pill { font-size:12px;font-weight:600;max-width:260px; }
.vp-spe-error-banner { font-weight:600; display:flex;align-items:center;justify-content:space-between;gap:10px; padding:8px 14px;background:color-mix(in srgb, var(--vp-danger) 14%, var(--vp-panel)); border-bottom:1px solid color-mix(in srgb, var(--vp-danger) 40%, transparent); color:var(--vp-danger);font-size:12px;flex-shrink:0; }
.vp-spe-left-pane { max-width:48%;min-width:300px; display:flex;flex-direction:column;min-height:0; background:var(--vp-panel); border-right:1px solid var(--vp-border); }
.vp-spe-head { padding:12px;border-bottom:1px solid var(--vp-border);display:flex;flex-direction:column;gap:10px; }
.vp-spe-create-row { display:grid;grid-template-columns:1fr 1fr;gap:6px; }
.vp-spe-filters-row { display:flex;gap:6px; }
.vp-spe-scroll { flex:1;min-height:0;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:14px; }
.vp-spe-none-card { display:flex;align-items:center;gap:10px;width:100%;text-align:left; padding:10px;cursor:pointer;color:var(--vp-text);  font-family:inherit; }
.vp-spe-thumb { width:68px;height:42px;border-radius:5px;flex-shrink:0; display:flex;align-items:center;justify-content:center; background:radial-gradient(circle at 50% 35%, rgba(148,163,184,0.12), #090b0e 78%); border:1px solid var(--vp-border); color:var(--vp-muted);font-size:12px;font-weight:700; }
.vp-spe-meta { display:flex;flex-direction:column;gap:2px;min-width:0;flex:1; }
.vp-spe-name { font-size:12px; }
.vp-spe-desc { font-size:12px;color:var(--vp-muted);line-height:1.3; }
.vp-spe-tpl-title { font-size:12px;font-weight:800;letter-spacing:1px;color:var(--vp-accent); }
.vp-spe-tpl-grid { display:flex;flex-direction:column;gap:8px; }
.vp-spe-card { display:flex;flex-direction:column;gap:8px;padding:10px;cursor:pointer;  }
.vp-spe-top-row { display:flex;gap:10px;align-items:center; }
.vp-spe-template-thumb { width:68px;height:42px;border-radius:5px;flex-shrink:0;border:1px solid var(--vp-border); }
.vp-spe-badges { display:flex;align-items:center;gap:4px;flex-wrap:wrap;justify-content:flex-end;flex-shrink:0; }
.vp-spe-actions { display:flex;gap:6px;justify-content:flex-end; }
.vp-spe-saved-header { display:flex;align-items:center;justify-content:space-between;margin-top:4px; }
.vp-spe-saved-title { font-size:12px;font-weight:800;letter-spacing:1px;color:var(--vp-accent); }
.vp-spe-loading { font-size:12px;color:var(--vp-muted);padding:8px 0; }
.vp-spe-err-box { font-size:12px;color:var(--vp-amber);background:color-mix(in srgb, var(--vp-amber) 14%, var(--vp-panel));border:1px solid color-mix(in srgb, var(--vp-amber) 27%, transparent);padding:8px;border-radius:6px; }
.vp-spe-empty { font-size:12px;color:var(--vp-muted);padding:8px;background:var(--vp-panel-2);border-radius:6px; }
.vp-spe-list { display:flex;flex-direction:column;gap:8px; }
.vp-spe-saved-card { display:flex;flex-direction:column;gap:6px;padding:10px;cursor:pointer;  }
.vp-spe-row { display:flex;align-items:center;justify-content:space-between;gap:8px; }
.vp-spe-saved-name { font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
.vp-spe-info { font-size:12px;color:var(--vp-muted); }
.vp-spe-mode-bar { display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:8px 12px;border-bottom:1px solid var(--vp-border);background:var(--vp-panel);flex-shrink:0; }
.vp-spe-ro-box { margin:10px 12px 0;padding:10px;border-radius:7px;background:color-mix(in srgb, var(--vp-amber) 14%, var(--vp-panel));border:1px solid color-mix(in srgb, var(--vp-amber) 40%, transparent);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-shrink:0; }
.vp-spe-txt { font-size:12px;color:var(--vp-text);line-height:1.35; }
.vp-spe-dup { flex-shrink:0 }
.vp-spe-editor-panel-host { display:flex;flex-direction:column;flex:1;min-height:0; }
.vp-spe-advanced-scroll { flex:1;min-height:0;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:12px; }
.vp-spe-wrapper { display:flex;flex-direction:column;gap:12px; }
.vp-spe-phase-header { font-size:12px;letter-spacing:1.1px;color:var(--vp-accent); }
.vp-spe-tracks-header { font-size:12px;letter-spacing:1.1px;color:var(--vp-accent);margin-top:4px; }
.vp-spe-catalog-loading { font-size:12px;color:var(--vp-muted); }
.vp-spe-curve-heading { font-size:12px;letter-spacing:1.1px;color:var(--vp-accent);margin-top:4px; }
.vp-spe-pane { flex:1;min-width:0;display:flex;flex-direction:column;gap:12px; padding:16px;background:var(--vp-bg); overflow:hidden; }
.vp-spe-header { display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap; }
.vp-spe-label { display:flex;align-items:center;gap:6px; }
.vp-spe-preview-actions { display:flex;align-items:center;gap:6px; }
.vp-spe-stage-wrap { flex:1;min-height:0;display:flex;align-items:center;justify-content:center; }
.vp-spe-stage { position:relative;width:100%;max-height:100%;aspect-ratio:16 / 9; border-radius:10px;overflow:hidden; border:1px solid var(--vp-border); background:repeating-conic-gradient(#121824 0% 25%, #0b0f17 0% 50%) 50% / 18px 18px; box-shadow:0 12px 32px rgba(0,0,0,0.55); }
.vp-spe-controls { display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 12px;border-radius:8px;background:var(--vp-panel);border:1px solid var(--vp-border); }
.vp-spe-lbl { font-size:12px;color:var(--vp-muted);font-weight:600; }
.vp-spe-slider { flex:1;min-width:60px; }
.vp-spe-pct { font-size:12px;font-family:ui-monospace, monospace;color:var(--vp-accent);min-width:44px;text-align:right; }
.vp-spe-ind-lbl { display:flex;align-items:center;gap:5px;font-size:12px;color:var(--vp-muted);cursor:pointer; }
.vp-spe-role-select { max-width:100%; }
.vp-spe-hint { margin-left:auto;font-size:12px;color:var(--vp-muted); }
.vp-spe-close-btn { position:fixed;top:18px;right:18px;z-index:10060 }

.vp-spe-left-pane { width:420px; }
.vp-spe-left-pane[data-view=advanced] { width:480px; }
.vp-spe-left-pane[data-view=gallery] { width:440px; }
.vp-spe-root .vp-btn[aria-pressed=true] { background:var(--vp-accent); color:var(--vp-ink); text-shadow:none; }
.vp-spe-root .is-selected { border-color:var(--vp-accent); background:var(--vp-surface-active); }
.vp-spe-root .is-readonly { pointer-events:none; opacity:0.65; }
.vp-spe-scroll > *, .vp-spe-advanced-scroll > * { flex-shrink:0; }
.vp-spe-root .vp-card { background-color:var(--vp-panel-2); }
.vp-spe-actions, .vp-spe-preview-actions, .vp-spe-header, .vp-spe-row, .vp-spe-top-row { flex-wrap:wrap; }
.vp-spe-root .screen-editor-save-status { font-size:12px; font-weight:600; color:var(--vp-muted); }
.vp-spe-root :is(.screen-editor-save-status,.screen-editor-apply-status):is([data-tone=accent],[data-tone=busy]) { color:var(--vp-accent); }
.vp-spe-root .screen-editor-save-status[data-tone=warning] { color:var(--vp-amber); }
.vp-spe-root .screen-editor-save-status[data-tone=danger], .vp-spe-apply-pill[data-tone=error] { color:var(--vp-danger); }
.vp-spe-root .screen-editor-save-status[data-tone=success], .vp-spe-apply-pill[data-tone=ok] { color:var(--vp-success); }
@media (max-width: 760px) {
  .vp-spe-overlay { padding:6px; }
  .vp-spe-topbar { max-height:28dvh; overflow:auto; }
  .vp-spe-body { flex-direction:column; overflow:auto; }
  .vp-spe-left-pane { min-width:0; max-width:100%; flex:1 0 280px; }
  .vp-spe-pane { flex:0 0 300px; padding:8px; overflow:auto; }
  .vp-spe-title-wrap, .vp-spe-right, .vp-spe-badges { flex-wrap:wrap; max-width:100%; }
  .vp-spe-create-row { grid-template-columns:1fr; }
}
`;
