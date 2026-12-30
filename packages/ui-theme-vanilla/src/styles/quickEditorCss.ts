export const QUICK_EDITOR_CSS = `
.vp-mq-overlay { position:fixed;inset:0;z-index:10045; background:rgba(4,7,12,0.84);backdrop-filter:blur(6px); display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box; font-family:var(--vp-font);color:var(--vp-text); }
.vp-mq-dialog { width:min(1120px, 96vw);height:min(720px, 92vh); display:flex;flex-direction:column;overflow:hidden;    }
.vp-mq-header { display:flex;align-items:center;justify-content:space-between;gap:12px; padding:12px 18px;background:var(--vp-panel-2); border-bottom:1px solid var(--vp-border);flex-shrink:0; }
.vp-mq-title-wrap { display:flex;flex-direction:column;gap:2px;min-width:0; }
.vp-mq-heading { margin:0;font-size:15px;font-weight:700;color:var(--vp-text); }
.vp-mq-subtitle { font-size:12px;color:var(--vp-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }
.vp-mq-close-x-btn { width:32px;flex-shrink:0 }
.vp-mq-body { display:flex;flex:1;min-height:0;overflow:hidden; }
.vp-mq-sidebar { width:360px;flex:0 0 360px;min-height:0;overflow-y:auto; padding:14px 16px;box-sizing:border-box; border-right:1px solid var(--vp-border); background:var(--vp-panel); display:flex;flex-direction:column;gap:14px; }
.vp-mq-preview-col { flex:1;min-width:0;min-height:0;display:flex;flex-direction:column; justify-content:center;gap:12px;padding:16px 18px;box-sizing:border-box; background:var(--vp-bg);overflow:hidden; }
.vp-mq-stage-wrap { position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center; background:var(--vp-ink);border:1px solid var(--vp-border); border-radius:10px;padding:10px;box-sizing:border-box;overflow:hidden; }
.vp-mq-stage-box { position:relative;width:100%;max-height:100%;aspect-ratio:16 / 9; border-radius:6px;overflow:hidden;background:#090b0e; box-shadow:0 12px 36px rgba(0,0,0,0.65); }
.vp-mq-stage-viewport { position:absolute;top:0;left:0;width:1920px;height:1080px; transform-origin:top left;pointer-events:none;overflow:hidden; }
.vp-mq-stage-error-box { display:none;position:absolute;inset:0;align-items:center;justify-content:center; padding:20px;text-align:center;background:rgba(9,11,14,0.92); color:var(--vp-amber);font-size:12.5px;line-height:1.45; }
.vp-mq-fs-exit-btn { position:absolute;top:16px;right:16px;z-index:20 }
.vp-mq-reduced-notice { font-size:12px;color:var(--vp-muted); background:var(--vp-panel-2);border:1px solid var(--vp-border); border-radius:6px;padding:6px 10px; }
.vp-mq-transport { display:flex;flex-direction:column;gap:8px;padding:10px 12px;flex-shrink:0; background:var(--vp-panel-2);border:1px solid var(--vp-border); border-radius:8px; }
.vp-mq-transport-top-row { display:flex;align-items:center;gap:8px; }
.vp-mq-play-pause-btn { width:32px;flex-shrink:0 }
.vp-mq-restart-btn { width:32px;flex-shrink:0 }
.vp-mq-scrubber { flex:1;min-width:60px; }
.vp-mq-time-label { font-family:ui-monospace, monospace;font-size:12px; color:var(--vp-muted);min-width:86px;text-align:right;white-space:nowrap; }
.vp-mq-fullscreen-btn { width:32px;flex-shrink:0 }
.vp-mq-transport-bottom-row { display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap; }
.vp-mq-phase-group { display:inline-flex;align-items:center;gap:6px; }
.vp-mq-footer { display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap; padding:12px 18px;background:var(--vp-panel-2); border-top:1px solid var(--vp-border);flex-shrink:0; }
.vp-mq-status { font-size:12px;font-weight:600;color:var(--vp-muted);min-height:18px;flex:1;min-width:160px; }
.vp-mq-footer-actions { display:flex;align-items:center;gap:10px;flex-shrink:0; }
.vp-mq-card { display:flex;flex-direction:column;gap:8px;padding:11px 12px;  }
.vp-mq-title { margin:0;font-size:12px;font-weight:800;letter-spacing:0.6px;text-transform:uppercase;color:var(--vp-accent); }
.vp-mq-section-body { display:flex;flex-direction:column;gap:8px; }
.vp-mq-field-wrap { display:flex;flex-direction:column;gap:4px; }
.vp-mq-label-span { font-size:12px;font-weight:600;color:var(--vp-muted); }
.vp-mq-input { width:100%;min-width:0; }
.vp-mq-vars-header { font-size:12px;color:var(--vp-muted);margin-top:2px; }
.vp-mq-vars-wrap { display:flex;flex-wrap:wrap;gap:5px; }
.vp-mq-picker-row { display:flex;align-items:center;gap:10px; }
.vp-mq-hex-label { font-family:ui-monospace, monospace;font-size:12px;color:var(--vp-text);font-weight:600; }
.vp-mq-accent-caption { font-size:12px;color:var(--vp-muted);margin-left:auto; }
.vp-mq-swatches-row { display:flex;align-items:center;gap:7px;flex-wrap:wrap; }
.vp-mq-swatch { width:24px;height:24px;border-radius:999px;cursor:pointer; border:2px solid rgba(255,255,255,0.22); transition:transform 0.12s ease;padding:0; }
.vp-mq-template-colors-box { display:flex;flex-direction:column;gap:7px;margin-top:4px;padding-top:10px; border-top:1px solid var(--vp-border); }
.vp-mq-template-colors-heading { font-size:12px;font-weight:700;color:var(--vp-text); }
.vp-mq-row { display:flex;align-items:center;gap:10px; }
.vp-mq-param-name { flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; font-size:12px;color:var(--vp-muted); }
.vp-mq-param-hex { font-family:ui-monospace, monospace;font-size:12px;font-weight:600;flex-shrink:0; }
.vp-mq-font-select { width:100%;min-width:0; }
.vp-mq-all-row { display:flex;align-items:center;gap:7px;font-size:12px;color:var(--vp-muted);cursor:pointer; }
.vp-mq-bg-select { width:100%;min-width:0; }
.vp-mq-reason { margin:0;font-size:12px;line-height:1.4;color:var(--vp-muted); }
.vp-mq-int-wrap { display:flex;flex-direction:column;gap:4px; }
.vp-mq-int-header { display:flex;justify-content:space-between;font-size:12px;color:var(--vp-muted); }
.vp-mq-int-val { font-family:ui-monospace, monospace;color:var(--vp-accent);font-weight:700; }
.vp-mq-int-slider { width:100%; }
.vp-mq-spd-wrap { display:flex;flex-direction:column;gap:4px; }
.vp-mq-spd-header { display:flex;justify-content:space-between;font-size:12px;color:var(--vp-muted); }
.vp-mq-spd-val { font-family:ui-monospace, monospace;color:var(--vp-accent);font-weight:700; }
.vp-mq-spd-slider { width:100%; }
.vp-mq-title-anim-box { display:flex;flex-direction:column;gap:8px;margin-top:4px;padding-top:10px; border-top:1px solid var(--vp-border); }
.vp-mq-title-anim-heading { font-size:12px;font-weight:700;color:var(--vp-text); }
.vp-mq-wrap { display:flex;flex-direction:column;gap:4px; }
.vp-mq-lbl { font-size:12px;font-weight:600;color:var(--vp-muted); }
.vp-mq-sel { width:100%;min-width:0; }
.vp-mq-title-anim-reason { display:none;margin:0;font-size:12px;line-height:1.35;color:var(--vp-amber); }
.vp-mq-more-body { display:flex;flex-direction:column;gap:8px;padding:10px 2px 2px; }
.vp-mq-reset-tpl-btn { width:100% }
.viper-motion-quick-editor-modal button:focus-visible,
.viper-motion-quick-editor-modal input:focus-visible,
.viper-motion-quick-editor-modal select:focus-visible,
.viper-motion-quick-editor-modal summary:focus-visible,
.viper-motion-quick-editor-modal [tabindex]:focus-visible {
	outline: 2px solid var(--vp-accent) !important;
	outline-offset: 2px !important;
}
.viper-mqe-btn:not(:disabled):hover {
	filter: brightness(1.12);
}
.viper-mqe-chip:not(:disabled):hover {
	border-color: var(--vp-accent) !important;
	color: var(--vp-text) !important;
}
.viper-mqe-swatch:hover {
	transform: scale(1.1);
}
.viper-mqe-stage-wrap:fullscreen {
	background: var(--vp-ink) !important;
	display: flex !important;
	align-items: center !important;
	justify-content: center !important;
	padding: 0 !important;
	border: none !important;
	border-radius: 0 !important;
}
.viper-mqe-stage-wrap:fullscreen .viper-mqe-stage-box {
	width: min(100vw, calc(100vh * 16 / 9)) !important;
	max-height: 100vh !important;
	border-radius: 0 !important;
}
.viper-mqe-fs-exit.vp-btn {
	display: none;
}
.viper-mqe-stage-wrap:fullscreen .viper-mqe-fs-exit.vp-btn {
	display: inline-flex;
}
.viper-mqe-details > summary {
	list-style: none;
	cursor: pointer;
	user-select: none;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding: 8px 10px;
	border-radius: 6px;
	background: var(--vp-panel-2);
	border: 1px solid var(--vp-border);
	font-size: 12px;
	font-weight: 600;
	color: var(--vp-muted);
}
.viper-mqe-details > summary::-webkit-details-marker {
	display: none;
}
.viper-mqe-details[open] .viper-mqe-chevron {
	transform: rotate(90deg);
}
.viper-mqe-chevron {
	transition: transform 0.14s ease;
	display: inline-flex;
}
@media (max-width: 700px) {
	.viper-motion-quick-editor-modal { padding: 8px !important; }
	.viper-mqe-dialog { width: 100% !important; height: calc(100dvh - 16px) !important; }
	.viper-mqe-body { flex-direction: column !important; }
	.viper-mqe-preview-col {
		order: 0; flex: 0 0 240px !important; width: 100% !important;
		padding: 8px !important; gap: 6px !important;
		border-bottom: 1px solid var(--vp-border);
	}
	.viper-mqe-stage-wrap { padding: 4px !important; }
	.viper-mqe-sidebar {
		order: 1; flex: 1 1 auto !important; width: 100% !important;
		border-right: 0 !important; padding: 10px 12px !important;
	}
	.viper-mqe-footer { flex-wrap: wrap; gap: 8px !important; padding: 8px 12px !important; }
	.viper-mqe-footer-actions { width: 100%; justify-content: space-between; gap: 6px !important; }
	.viper-mqe-footer-actions > button { white-space: nowrap; padding: 8px !important; }
}
.vp-mq-dialog .vp-btn[aria-pressed=true] { background:var(--vp-accent); color:var(--vp-ink); text-shadow:none; }
.vp-mq-sidebar :is(.vp-select,.vp-color):disabled { opacity:.48; cursor:not-allowed; }
.vp-mq-sidebar > *, .vp-mq-card { flex-shrink:0; }
.vp-mq-card { background:var(--vp-panel-2); }
.vp-mq-footer-actions { flex-wrap:wrap; max-width:100%; }
.vp-mq-status[data-tone=warning] { color:var(--vp-amber); }
.vp-mq-status[data-tone=error] { color:var(--vp-danger); }
.vp-mq-status[data-tone=success] { color:var(--vp-success); }
.vp-mq-status[data-tone=busy] { color:var(--vp-accent); }
.vp-mq-transport-top-row { flex-wrap:wrap; }
@media (max-width: 700px) {
  .vp-mq-preview-col { flex-basis:min(38dvh, 340px) !important; overflow:auto; }
  .vp-mq-footer-actions .vp-btn { white-space:normal; height:auto; }
  .vp-mq-footer { max-height:30dvh; overflow:auto; }
}
`;
