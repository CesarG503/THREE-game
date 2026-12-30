export const SCREEN_BASIC_CSS = `
.vp-sbp-box { display:flex;flex-direction:column;gap:9px;padding:11px; }
.vp-sbp-heading { font-size:12px;letter-spacing:1.1px;color:var(--vp-accent);text-transform:uppercase; }
.vp-sbp-wrap { display:flex;flex-direction:column;gap:4px;min-width:0; }
.vp-sbp-lbl { font-size:12px;font-weight:600;color:var(--vp-muted); }
.vp-sbp-h { font-size:12px;color:var(--vp-muted);line-height:1.35; }
.vp-sbp-root { display:flex;flex-direction:column;gap:12px;padding:12px;overflow-y:auto;flex:1;min-height:0; }
.vp-sbp-summary-row { display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 8px;border-radius:6px;background:var(--vp-panel);border:1px solid var(--vp-border); }
.vp-sbp-comp-name { font-size:12px;color:var(--vp-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
.vp-sbp-comp-stats { font-size:12px;font-family:ui-monospace, monospace;color:var(--vp-accent);flex-shrink:0; }
.vp-sbp-input { width:100%;min-width:0; }
.vp-sbp-chips-wrap { display:flex;flex-wrap:wrap;gap:5px; }
.vp-sbp-swatches-wrap { display:flex;flex-wrap:wrap;gap:8px; }
.vp-sbp-item { display:inline-flex;align-items:center;gap:5px;padding:3px 6px;border-radius:5px;background:var(--vp-panel);border:1px solid var(--vp-border); }
.vp-sbp-hex-lbl { font-size:12px;font-family:ui-monospace, monospace;color:var(--vp-muted); }
.vp-sbp-bg-select { width:100%;min-width:0; }
.vp-sbp-image-row { display:flex;align-items:center;gap:8px;flex-wrap:wrap; }
.vp-sbp-image-status { font-size:12px;color:var(--vp-muted);flex:1 1 140px; }
.vp-sbp-thumb { width:40px;height:40px;object-fit:contain;border-radius:4px;background:var(--vp-panel);border:1px solid var(--vp-border); }
.vp-sbp-alt-input { width:100%;min-width:0; }
.vp-sbp-remove-btn { align-self:flex-start }
.vp-sbp-note { margin:0;font-size:12px;color:var(--vp-muted);line-height:1.4; }
.vp-sbp-name-input { width:100%;min-width:0; }
.vp-sbp-desc-input { width:100%;min-width:0; }
.vp-sbp-kind-row { display:grid;grid-template-columns:1fr 1fr;gap:6px; }
.vp-sbp-btn { flex-direction:column;align-items:flex-start;white-space:normal;height:auto;text-align:left; }
.vp-sbp-title-span { font-size:12px;font-weight:700; }
.vp-sbp-desc-span { font-size:12px;color:var(--vp-muted);line-height:1.25; }
.vp-sbp-pub-label { display:flex;align-items:center;gap:8px;font-size:12px;color:var(--vp-muted); }
.vp-sbp-title-input { width:100%;min-width:0; }
.vp-sbp-sub-input { width:100%;min-width:0; }
.vp-sbp-colors-grid { display:grid;grid-template-columns:1fr 1fr;gap:10px; }
.vp-sbp-accent-wrap { display:flex;align-items:center;gap:6px; }
.vp-sbp-accent-hex { font-size:12px;font-family:ui-monospace, monospace;color:var(--vp-muted); }
.vp-sbp-bg-wrap { display:flex;align-items:center;gap:6px; }
.vp-sbp-transp-label { display:flex;align-items:center;gap:4px;font-size:12px;color:var(--vp-muted); }
.vp-sbp-tone-select { width:100%;min-width:0; }
.vp-sbp-status { font-size:12px;min-height:14px;color:var(--vp-muted);display:none; }
.vp-sbp-drop-zone { border:1.5px dashed var(--vp-border-hover); border-radius:8px; padding:14px 12px; text-align:center; background:var(--vp-panel); color:var(--vp-muted); display:flex;flex-direction:column;align-items:center;gap:6px; transition:var(--vp-dur-fast); }
.vp-sbp-drop-title { font-size:12px;font-weight:700;color:var(--vp-text); }
.vp-sbp-drop-hint { font-size:12px;color:var(--vp-muted); }
.vp-sbp-assets-list { display:flex;flex-direction:column;gap:6px; }
.vp-sbp-row { display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:6px;background:var(--vp-panel);border:1px solid var(--vp-border); }
.vp-sbp-left { display:flex;align-items:center;gap:8px;min-width:0;flex:1; }
.vp-sbp-asset-thumb { width:28px;height:20px;object-fit:cover;border-radius:3px;border:1px solid var(--vp-border);flex-shrink:0; }
.vp-sbp-info { display:flex;flex-direction:column;min-width:0; }
.vp-sbp-asset-label { font-size:12px;font-weight:700;color:var(--vp-text); }
.vp-sbp-val { font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
.vp-sbp-actions { display:flex;align-items:center;gap:4px;flex-shrink:0; }
.vp-sbp-picker-wrap { display:none;flex-direction:column;gap:4px;padding:6px 8px;background:var(--vp-bg);border:1px solid var(--vp-border);border-radius:6px; }
.vp-sbp-loading { font-size:12px;color:var(--vp-muted); }
.vp-sbp-empty { font-size:12px;color:var(--vp-muted); }
.vp-sbp-err-span { font-size:12px;color:var(--vp-danger); }
.vp-sbp-asset-slot { display:flex;flex-direction:column;gap:4px; }
.vp-sbp-prog-toggle-label { display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:var(--vp-text); }
.vp-sbp-mode-select { width:100%;min-width:0; }
.vp-sbp-tpl-input { width:100%;min-width:0; }
.vp-sbp-checks-row { display:flex;gap:14px;flex-wrap:wrap; }
.vp-sbp-pct-lbl { display:flex;align-items:center;gap:6px;font-size:12px;color:var(--vp-muted); }
.vp-sbp-stage-lbl { display:flex;align-items:center;gap:6px;font-size:12px;color:var(--vp-muted); }
.vp-sbp-dur-row { display:grid;grid-template-columns:1fr 84px;gap:8px;align-items:center; }
.vp-sbp-dur-slider { width:100%; }
.vp-sbp-dur-number { width:100%;min-width:0; }

.vp-sbp-box { background:var(--vp-panel-2); flex-shrink:0; }
.vp-sbp-drop-zone.is-dragging { background:var(--vp-surface-active); border-color:var(--vp-accent); }
.vp-sbp-status[data-tone=error], .vp-sbp-image-status[data-tone=error] { color:var(--vp-danger); }
.vp-sbp-status[data-tone=success] { color:var(--vp-success); }
.vp-sbp-box .vp-color:disabled { opacity:.45; }
.vp-sbp-box .vp-input, .vp-sbp-box .vp-select { background-color:var(--vp-panel); }
@media (max-width: 760px) {
  .vp-sbp-colors-grid, .vp-sbp-kind-row { grid-template-columns:1fr; }
}
`;
