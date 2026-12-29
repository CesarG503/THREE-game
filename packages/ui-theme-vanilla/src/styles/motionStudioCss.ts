export const MOTION_STUDIO_CSS = `
.viper-death-studio-shell * { box-sizing: border-box; }
.viper-studio-splitter-v {
	width: 4px;
	cursor: col-resize;
	background: var(--vp-border-subtle);
	transition: background 0.15s ease;
	z-index: 20;
	position: relative;
}
.viper-studio-splitter-v:hover, .viper-studio-splitter-v:active {
	background: var(--vp-accent);
}
.viper-studio-splitter-h {
	height: 4px;
	cursor: row-resize;
	background: var(--vp-border-subtle);
	transition: background 0.15s ease;
	z-index: 20;
	position: relative;
}
.viper-studio-splitter-h:hover, .viper-studio-splitter-h:active {
	background: var(--vp-accent);
}
.viper-death-studio-shell .custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
.viper-death-studio-shell .custom-scrollbar::-webkit-scrollbar-track { background: var(--vp-panel); }
.viper-death-studio-shell .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--vp-border-normal); border-radius: 3px; }
.viper-death-studio-shell .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: var(--vp-border-hover); }
@media (max-width: 1499px) {
	.studio-top-bar .studio-topbar-secondary-btn .studio-topbar-btn-label { display: none; }
	.studio-top-bar .studio-topbar-secondary-btn { padding: 4px 7px !important; gap: 0 !important; }
}
.studio-panel-collapse-btn {
	width: 22px;
	flex: 0 0 22px;
	background: var(--vp-panel-2);
	border: none;
	color: var(--vp-muted);
	cursor: pointer;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 0;
	transition: var(--vp-dur-fast);
}
.studio-panel-collapse-btn:hover {
	background: var(--vp-surface-hover);
	color: var(--vp-accent);
}
@keyframes studioFadeIn { from { opacity: 0; } to { opacity: 1; } }

.viper-death-studio-shell {
  position:relative; display:flex; flex-direction:column; width:100%; height:100%; overflow:hidden;
  color:var(--vp-text); font-family:var(--vp-font); background:var(--vp-bg);
}
.viper-death-studio-shell .studio-top-bar {
  display:flex; align-items:center; justify-content:space-between; gap:8px;
  flex:none; height:46px; min-width:0; padding:0 10px; overflow-x:auto; scrollbar-width:thin;
  background:var(--vp-panel); border-bottom:1px solid var(--vp-border-subtle);
  user-select:none; z-index:30;
}
.vp-motion-left, .vp-motion-center, .vp-motion-right, .vp-motion-history, .vp-motion-tools {
  display:flex; align-items:center; gap:6px; flex:none;
}
.vp-motion-title { font:800 14px var(--vp-font-display); color:var(--vp-accent); letter-spacing:.5px; }
.studio-top-bar .studio-save-indicator { display:flex; align-items:center; gap:5px; font-size:12px; color:var(--vp-success); }
.studio-top-bar .studio-save-indicator[data-dirty=true] { color:var(--vp-amber); }
.vp-motion-center .vp-tabs { padding:3px; gap:3px; }
.vp-motion-center .vp-tab { height:27px; padding:0 8px; font-size:12px; }
.vp-motion-tools .vp-btn[aria-pressed=true] { color:var(--vp-ink); background:var(--vp-accent); text-shadow:none; }
.studio-top-bar .vp-btn:has(> .vp-icon:only-child) { padding:0; width:28px; }
.studio-save-map-btn[data-save-error=true] { background:var(--vp-danger); color:var(--vp-ink); }
.studio-topbar-more-menu {
  position:fixed; z-index:1300; min-width:185px; max-height:80dvh; overflow:auto;
  display:flex; flex-direction:column; gap:3px; padding:6px; box-shadow:var(--vp-shadow-dropdown);
}
.studio-topbar-more-menu .vp-btn { flex:none; justify-content:flex-start; }
.vp-motion-separator { height:1px; background:var(--vp-border-subtle); margin:4px 2px; }
.vp-motion-code { background:var(--vp-panel-2); padding:10px; }
.vp-motion-summary { cursor:pointer; color:var(--vp-accent); font-weight:800; }
.vp-motion-help, .vp-motion-result { font-size:12px; line-height:1.5; margin:6px 0; color:var(--vp-muted); }
.vp-motion-code .vp-input { width:100%; resize:vertical; background:var(--vp-bg); font:12px/1.5 ui-monospace,monospace; }
.vp-motion-css { height:130px; margin-bottom:6px; }
.vp-motion-json { height:170px; }
.vp-motion-result { white-space:pre-wrap; overflow-wrap:anywhere; }
.vp-motion-result[data-tone=danger] { color:var(--vp-danger); }
.vp-motion-result[data-tone=warning] { color:var(--vp-amber); }
.vp-motion-result[data-tone=success] { color:var(--vp-success); }
.vp-motion-actions { display:flex; flex-wrap:wrap; gap:7px; }
@media (max-width:1400px) {
  .vp-motion-title, .studio-top-bar .studio-save-indicator span, .studio-topbar-windows-btn .studio-topbar-btn-label,
  .studio-topbar-recompose-btn .studio-topbar-btn-label { display:none; }
}

.studio-activity-tab.vp-tab {
  flex-direction:column; gap:3px; justify-content:center; min-height:48px; padding:4px 1px;
  width:100%; height:auto; white-space:normal; overflow-wrap:anywhere; font-size:10px;
}
.vp-motion-action.vp-btn { min-height:38px; height:auto; justify-content:flex-start; white-space:normal; text-align:left; }
.vp-motion-section, .vp-motion-fields, .vp-motion-field {
  display:flex; flex-direction:column; gap:8px; min-width:0;
}
.vp-motion-section, .vp-motion-fold-section { flex:none; background:var(--vp-panel-2); }
.vp-motion-field { gap:4px; }
.vp-motion-heading { font-size:12px; font-weight:800; color:var(--vp-accent); }
.vp-motion-label { font-size:12px; color:var(--vp-muted); }
.vp-motion-value, .vp-motion-time, .vp-motion-zoom { color:var(--vp-accent); font:600 12px ui-monospace, monospace; }
.vp-motion-field :is(.vp-input,.vp-select) {
  flex:1 1 auto; min-width:0; width:100%; height:32px; padding:4px 8px; font-size:12px; background-color:var(--vp-bg);
}
.vp-motion-field .vp-color { width:32px; height:28px; flex:none; }
.vp-motion-field .vp-range { width:100%; min-width:0; }
.vp-motion-anchor-grid { display:grid; grid-template-columns:repeat(3,26px); gap:5px; }
.vp-motion-anchor-grid .vp-btn { padding:0; width:26px; height:26px; }
.vp-motion-fold-section { padding:0; overflow:hidden; }
.vp-motion-fold.vp-btn {
  width:100%; min-height:34px; height:auto; padding:7px 10px; justify-content:space-between;
  text-align:left; white-space:normal; font-size:12px; border-radius:0;
}
.vp-motion-fields { padding:10px; border-top:1px solid var(--vp-border-subtle); }
.vp-motion-audio { display:flex; flex-direction:column; gap:8px; border-top:1.5px solid var(--vp-border); padding-top:10px; }
.vp-motion-audio-title { font:800 var(--vp-text-xs) var(--vp-font-display); color:var(--vp-accent); letter-spacing:.06em; }
.vp-motion-audio-notice { font-size:var(--vp-text-xs); color:var(--vp-amber); min-height:0; }
.vp-motion-audio-notice:empty { display:none; }
.vp-motion-audio-card { display:flex; flex-direction:column; gap:6px; padding:9px; background:var(--vp-panel-3); }
.vp-motion-audio-card :is(.vp-select,.vp-input) { padding:4px 8px; font-size:var(--vp-text-xs); border-radius:var(--vp-radius-sm); background-color:var(--vp-bg); }
.vp-motion-audio-grid { display:grid; grid-template-columns:1fr 1fr; gap:6px; }
.vp-motion-audio-field { display:flex; flex-direction:column; gap:3px; font-size:var(--vp-text-xs); color:var(--vp-muted); font-weight:600; }
.vp-motion-audio-field .vp-input { width:100%; }
.vp-motion-audio-loop { grid-column:1 / -1; font-size:var(--vp-text-xs); }
.vp-motion-row, .vp-motion-value-row, .vp-motion-transport { display:flex; align-items:center; gap:6px; }
.vp-motion-value-row, .vp-motion-transport { justify-content:space-between; }
.vp-motion-transport {
  flex:none; height:42px; padding:0 8px; overflow-x:auto; scrollbar-width:thin;
  background:var(--vp-panel-2); border-bottom:1px solid var(--vp-border-subtle);
}
.vp-motion-transport > .vp-motion-row { flex:none; white-space:nowrap; }
.vp-motion-transport .vp-btn { padding-inline:6px; font-size:11px; }
.vp-motion-transport .vp-btn[aria-pressed=true], .vp-motion-anchor-grid .vp-btn[aria-pressed=true] {
  background:var(--vp-accent); color:var(--vp-ink); text-shadow:none;
}
.vp-layer-panel { position:fixed; top: 48px; right: 12px; bottom: 12px; width: min(540px, calc(100% - 24px)); background: var(--vp-panel); border: 1px solid var(--vp-accent-border); border-radius: var(--vp-radius); box-shadow: var(--vp-shadow-dropdown); display: flex; flex-direction: column; z-index: 1200; overflow: hidden; }
.vp-layer-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; background: var(--vp-panel-2); border-bottom: 1px solid var(--vp-border-subtle); }
.vp-layer-title-el { color: var(--vp-text); font-size: var(--vp-text-md); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vp-layer-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; padding: 8px 12px; background: var(--vp-panel); border-bottom: 1px solid var(--vp-border-subtle); }
.vp-layer-tab-group { display: flex; align-items: center; gap: 4px; }
.vp-layer-action-group { display: flex; align-items: center; gap: 5px; }
.vp-layer-json-wrap { position: relative; flex: 1; min-height: 0; background: var(--vp-bg); overflow: hidden; }
.vp-layer-highlight-pre { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 12px; border: 0; box-sizing: border-box; font: 12px/1.55 var(--vp-font-mono); tab-size: 2; white-space: pre; word-wrap: normal; letter-spacing: 0; overflow: auto; color: var(--vp-text); pointer-events: none; overflow: hidden; }
.vp-layer-textarea { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 12px; border: 0; box-sizing: border-box; font: 12px/1.55 var(--vp-font-mono); tab-size: 2; white-space: pre; word-wrap: normal; letter-spacing: 0; overflow: auto; background: transparent; color: transparent; caret-color: var(--vp-text); resize: none; outline: none; }
.vp-layer-anime-wrap { display: none; flex: 1; min-height: 0; background: var(--vp-bg); overflow: auto; padding: 12px; box-sizing: border-box; }
.vp-layer-anime-pre { margin: 0; font: 12px/1.55 var(--vp-font-mono); color: var(--vp-text); white-space: pre-wrap; word-break: break-word; }
.vp-layer-status-el { padding: 8px 12px; background: var(--vp-panel-2); border-top: 1px solid var(--vp-border-subtle); color: var(--vp-success); font-size: 11px; font-family: var(--vp-font-mono); white-space: pre-wrap; max-height: 110px; overflow-y: auto; }
.vp-layer-panel.is-embedded { position:absolute; }
.vp-layer-panel.is-docked { position:relative; inset:auto; width:100%; height:100%; border:none; border-radius:0; box-shadow:none; z-index:auto; }
.vp-layer-action-group { flex-wrap:wrap; }
.studio-floating-canvas-controls {
  position:absolute; top:12px; left:14px; z-index:40; display:flex; align-items:center; gap:6px;
  max-width:calc(100% - 28px); padding:5px 8px; overflow-x:auto; scrollbar-width:thin; user-select:none;
  background:color-mix(in srgb, var(--vp-panel) 92%, transparent); backdrop-filter:blur(10px);
  border-radius:var(--vp-radius-md); box-shadow:var(--vp-shadow-subtle);
}
.studio-floating-canvas-controls > * { flex:none; }
.studio-floating-canvas-controls .vp-select { height:28px; width:auto; max-width:136px; font-size:12px; padding-block:2px; }
.studio-floating-canvas-controls .vp-btn { padding-inline:6px; }
.vp-canvas-divider { width:1px; height:18px; background:var(--vp-border-subtle); }
.vp-layer-tab-group .vp-btn[aria-pressed=true], .studio-floating-canvas-controls .vp-btn[aria-pressed=true] {
  background:var(--vp-accent); color:var(--vp-ink); text-shadow:none;
}
.studio-agent-dot { width:8px; height:8px; flex:none; border-radius:50%; background:var(--vp-muted); }
.studio-agent-dot[data-state=read] { background:var(--vp-success); }
.studio-agent-dot[data-state=active] { background:var(--vp-accent); }
.studio-agent-dot[data-state=pending] { background:var(--vp-amber); }
.studio-status-bar {
  height:24px; display:flex; align-items:center; justify-content:space-between;
  padding:0 12px; background:var(--vp-panel); border-top:1px solid var(--vp-border-subtle);
  color:var(--vp-muted); font-size:var(--vp-text-xs); user-select:none; z-index:30;
}

/* Windows menu (StudioDock) */
.viper-windows-menu {
  position:fixed; z-index:2500; width:320px; max-height:min(640px, calc(100vh - 80px)); overflow:auto;
  background:var(--vp-panel); border:1px solid var(--vp-border-normal); border-radius:var(--vp-radius);
  box-shadow:var(--vp-shadow-dropdown); color:var(--vp-text); font:12px var(--vp-font);
  padding:6px; display:flex; flex-direction:column; gap:2px;
}
.viper-windows-menu h3 {
  margin:8px 8px 4px; font-size:var(--vp-text-xs); letter-spacing:.08em; text-transform:uppercase;
  color:var(--vp-subtle); font-weight:700;
}
.viper-windows-menu .vwm-row { display:flex; align-items:center; gap:4px; }
.viper-windows-menu .vwm-form-row { padding:4px 6px; }
.viper-windows-menu .vwm-text { display:flex; flex-direction:column; min-width:0; }
.viper-windows-menu button:not(.vp-btn) {
  font:inherit; color:inherit; background:transparent; border:1px solid transparent;
  border-radius:var(--vp-radius-xs); cursor:pointer;
}
.viper-windows-menu .vwm-item {
  flex:1; display:flex; align-items:center; gap:8px; text-align:left; padding:6px 8px; min-height:28px;
}
.viper-windows-menu .vwm-item:hover, .viper-windows-menu .vwm-item:focus-visible {
  background:var(--vp-panel-2); outline:none; border-color:var(--vp-border-subtle);
}
.viper-windows-menu .vwm-item:focus-visible { border-color:var(--vp-border-focus); }
.viper-windows-menu .vwm-mark { width:14px; color:var(--vp-accent); font-weight:800; text-align:center; flex:none; }
.viper-windows-menu .vwm-sub { color:var(--vp-muted); font-size:var(--vp-text-sm); }
.viper-windows-menu .vwm-mini { padding:3px 6px; color:var(--vp-muted); font-size:var(--vp-text-sm); flex:none; }
.viper-windows-menu .vwm-mini:hover, .viper-windows-menu .vwm-mini:focus-visible {
  color:var(--vp-text); background:var(--vp-panel-2); outline:none;
}
.viper-windows-menu .vwm-mini.danger:hover { color:var(--vp-danger); }
.viper-windows-menu input {
  flex:1; min-width:0; background:var(--vp-bg); color:var(--vp-text);
  border:1px solid var(--vp-border-normal); border-radius:var(--vp-radius-xs);
  padding:5px 7px; font:inherit;
}
.viper-windows-menu input:focus { outline:2px solid var(--vp-border-focus); outline-offset:-1px; }
.viper-windows-menu .vwm-primary {
  background:var(--vp-accent); color:var(--vp-ink); font-weight:700; padding:5px 10px; flex:none;
}
.viper-windows-menu hr { border:none; border-top:1px solid var(--vp-border-subtle); margin:4px 2px; }

/* Agent (WebMCP) popover & approval dialog */
.viper-agent-pop {
  position:fixed; z-index:2500; width:340px; max-width:calc(100vw - 16px);
  background:var(--vp-panel); border:1px solid var(--vp-border-normal); border-radius:var(--vp-radius);
  box-shadow:var(--vp-shadow-dropdown); color:var(--vp-text); font:12px var(--vp-font);
  padding:10px; display:flex; flex-direction:column; gap:8px;
}
.viper-agent-pop h3 { margin:0; font-size:var(--vp-text-lg); color:var(--vp-text); }
.viper-agent-pop p { margin:0; color:var(--vp-muted); line-height:1.4; }
.viper-agent-pop .vap-modes { display:flex; flex-direction:column; gap:6px; }
.viper-agent-pop .vap-mode { align-items:flex-start; }
.viper-agent-pop .vap-mode-text { display:flex; flex-direction:column; gap:2px; }
.viper-agent-pop .vap-sub { color:var(--vp-muted); font-size:var(--vp-text-sm); font-weight:500; }
.viper-agent-pop ul { margin:0; padding-left:16px; max-height:120px; overflow:auto; color:var(--vp-muted); }
.viper-agent-pop button:not(.vp-btn), .viper-agent-confirm button:not(.vp-btn) {
  font:inherit; border-radius:var(--vp-radius-xs); cursor:pointer; padding:6px 10px;
  border:1px solid var(--vp-border-normal); background:var(--vp-panel-2); color:var(--vp-text);
}
.viper-agent-pop button:focus-visible, .viper-agent-confirm button:focus-visible {
  outline:2px solid var(--vp-border-focus); outline-offset:1px;
}
.viper-agent-pop .vap-danger {
  border-color:color-mix(in srgb, var(--vp-danger) 55%, transparent); color:var(--vp-danger);
}
.viper-agent-confirm-backdrop {
  position:fixed; inset:0; z-index:3000;
  background:color-mix(in srgb, var(--vp-ink) 55%, transparent);
  display:flex; align-items:center; justify-content:center;
}
.viper-agent-confirm {
  width:min(420px, calc(100vw - 32px)); background:var(--vp-panel);
  border:1px solid color-mix(in srgb, var(--vp-accent) 45%, transparent);
  border-radius:var(--vp-radius-md); padding:16px; color:var(--vp-text);
  font:var(--vp-text-lg) var(--vp-font); display:flex; flex-direction:column; gap:10px;
  box-shadow:var(--vp-shadow-dropdown);
}
.viper-agent-confirm h3 { margin:0; font-size:var(--vp-text-xl); }
.viper-agent-confirm .vac-summary {
  padding:8px 10px; background:var(--vp-bg); border:1px solid var(--vp-border-subtle);
  border-radius:var(--vp-radius-sm); font:12px var(--vp-font-mono); overflow-wrap:anywhere;
}
.viper-agent-confirm .vac-note { margin:0; color:var(--vp-muted); font-size:var(--vp-text-md); }
.viper-agent-confirm .vac-actions { display:flex; gap:8px; justify-content:flex-end; }
.viper-agent-confirm .vac-ok {
  background:var(--vp-accent); color:var(--vp-ink); border-color:var(--vp-accent); font-weight:700;
}

/* Motion Value Graph */
.vp-value-graph {
  background:var(--vp-bg); border:1px solid var(--vp-border-normal); border-radius:var(--vp-radius-sm);
  padding:10px; color:var(--vp-text); font:var(--vp-text-sm) var(--vp-font);
}
.vp-value-graph-heading {
  font-weight:700; letter-spacing:.08em; margin-bottom:6px; color:var(--vp-accent);
}
.vp-value-graph-svg { width:100%; height:auto; display:block; }
.vp-value-graph-grid { stroke:var(--vp-border-subtle); stroke-width:1; }
.vp-value-graph-label { fill:var(--vp-muted); font-size:10px; font-family:var(--vp-font-mono); }
.vp-value-graph-line {
  fill:none; stroke:var(--vp-accent); stroke-width:2.5; stroke-linecap:round; stroke-linejoin:round;
}
.vp-value-graph-point {
  fill:var(--vp-accent); stroke:var(--vp-ink); stroke-width:2; cursor:pointer;
}
.vp-value-graph-point.is-selected { fill:var(--vp-text); }
.vp-value-graph-point:focus-visible { outline:2px solid var(--vp-border-focus); }

/* Command Palette */
.studio-command-palette-backdrop {
  position:fixed; inset:0; z-index:2500;
  background:color-mix(in srgb, var(--vp-ink) 56%, transparent);
  display:flex; align-items:flex-start; justify-content:center;
  padding:64px 16px 24px; font-family:var(--vp-font);
}
.studio-command-palette-dialog {
  width:min(620px, 100%); max-height:min(520px, calc(100vh - 96px));
  background:var(--vp-panel-2); border:1px solid var(--vp-border-hover);
  border-radius:var(--vp-radius-md); box-shadow:var(--vp-shadow-dropdown);
  display:flex; flex-direction:column; overflow:hidden; color:var(--vp-text);
}
.scp-search-wrap {
  display:flex; align-items:center; gap:10px; padding:12px 14px;
  border-bottom:1px solid var(--vp-border-subtle); background:var(--vp-panel);
}
.scp-search-icon { display:inline-flex; align-items:center; flex-shrink:0; color:var(--vp-subtle); }
.scp-input {
  flex:1; min-width:0; background:transparent; border:none; outline:none;
  color:var(--vp-text); font:var(--vp-text-lg) var(--vp-font);
}
.scp-kbd {
  font-family:var(--vp-font-mono); font-size:var(--vp-text-xs); color:var(--vp-subtle);
  background:var(--vp-panel-2); border:1px solid var(--vp-border-subtle);
  border-radius:var(--vp-radius-sm); padding:2px 6px; flex-shrink:0;
}
.scp-listbox {
  flex:1; overflow-y:auto; padding:6px; display:flex; flex-direction:column; gap:2px;
}
.scp-empty {
  padding:20px 12px; text-align:center; font-size:var(--vp-text-md); color:var(--vp-subtle);
}
.scp-row {
  display:flex; flex-direction:column; gap:3px; padding:8px 10px;
  border-radius:var(--vp-radius-md); border:1px solid transparent; background:transparent;
  cursor:pointer; transition:all var(--vp-dur-fast) var(--vp-ease);
}
.scp-row.is-active {
  background:var(--vp-surface-active); border-color:var(--vp-accent-border);
}
.scp-row[aria-disabled=true] { opacity:0.52; cursor:not-allowed; }
.scp-row[aria-disabled=true].is-active { border-color:var(--vp-border-normal); }
.scp-row-main { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.scp-row-left { display:flex; align-items:center; gap:8px; min-width:0; flex:1; }
.scp-row-title {
  font-size:var(--vp-text-md); font-weight:600; color:var(--vp-text);
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
}
.scp-row[aria-disabled=true] .scp-row-title { color:var(--vp-muted); }
.scp-row-cat {
  font-size:var(--vp-text-xs); color:var(--vp-muted); background:var(--vp-panel);
  border:1px solid var(--vp-border-subtle); border-radius:var(--vp-radius-pill);
  padding:1px 7px; flex-shrink:0;
}
.scp-row-shortcut {
  font-family:var(--vp-font-mono); font-size:var(--vp-text-xs); color:var(--vp-subtle);
  background:var(--vp-panel); border:1px solid var(--vp-border-subtle);
  border-radius:var(--vp-radius-sm); padding:2px 6px; flex-shrink:0;
}
.scp-row-reason { font-size:var(--vp-text-sm); color:var(--vp-subtle); }
.scp-confirm-bar {
  display:flex; align-items:center; justify-content:space-between; gap:8px;
  margin-top:4px; padding:5px 8px; border-radius:var(--vp-radius-sm);
  background:var(--vp-danger-bg); border:1px solid var(--vp-danger);
}
.scp-confirm-text { font-size:var(--vp-text-sm); font-weight:600; color:var(--vp-danger); }
.scp-confirm-actions { display:flex; align-items:center; gap:6px; }
.scp-confirm-btn {
  background:var(--vp-danger); color:var(--vp-ink); border:none;
  border-radius:var(--vp-radius-xs); padding:2px 8px;
  font-size:var(--vp-text-xs); font-weight:700; cursor:pointer;
}
.scp-cancel-btn {
  background:var(--vp-panel-2); color:var(--vp-muted); border:1px solid var(--vp-border-normal);
  border-radius:var(--vp-radius-xs); padding:2px 8px; font-size:var(--vp-text-xs); cursor:pointer;
}

/* Studio Bézier Graph Editor */
.studio-graph-editor {
  display:flex; flex-direction:column; gap:8px;
  background:var(--vp-panel-2); border:1px solid var(--vp-border-subtle);
  border-radius:var(--vp-radius-md); padding:10px; user-select:none; box-sizing:border-box;
}
.sge-header {
  display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px;
}
.sge-title-row { display:flex; align-items:center; gap:6px; }
.sge-title {
  font-size:var(--vp-text-sm); font-weight:700; color:var(--vp-text); letter-spacing:0.3px;
}
.sge-actions { display:flex; align-items:center; gap:4px; }
.sge-action-btn {
  background:var(--vp-surface-hover); border:1px solid var(--vp-border-normal);
  color:var(--vp-muted); padding:3px 6px; border-radius:var(--vp-radius-sm);
  cursor:pointer; display:flex; align-items:center; gap:4px; font-size:11px;
}
.sge-action-btn.is-copied { color:var(--vp-accent); }
.sge-presets {
  display:flex; gap:4px; overflow-x:auto; padding-bottom:2px; scrollbar-width:none;
}
.sge-pill {
  background:var(--vp-panel); border:1px solid var(--vp-border-subtle); color:var(--vp-subtle);
  padding:2px 8px; border-radius:var(--vp-radius-pill); font-size:10px; font-weight:500;
  cursor:pointer; white-space:nowrap; transition:border-color 0.15s, color 0.15s;
}
.sge-pill:hover, .sge-pill:focus-visible {
  border-color:var(--vp-accent); color:var(--vp-text); outline:none;
}
.sge-svg-wrap {
  position:relative; width:100%; height:140px; background:var(--vp-panel);
  border:1px solid var(--vp-border-subtle); border-radius:var(--vp-radius-sm);
  overflow:hidden; display:flex; align-items:center; justify-content:center;
}
.sge-svg { display:block; overflow:visible; width:100%; height:100%; }
.sge-grid { stroke:var(--vp-border-subtle); stroke-width:1; }
.sge-axis { stroke:color-mix(in srgb, var(--vp-muted) 40%, transparent); }
.sge-diag { stroke:color-mix(in srgb, var(--vp-muted) 22%, transparent); stroke-dasharray:2 2; }
.sge-tangent-1 { stroke:color-mix(in srgb, var(--vp-accent) 55%, transparent); stroke-width:1.5; }
.sge-tangent-2 { stroke:color-mix(in srgb, var(--vp-magenta) 55%, transparent); stroke-width:1.5; }
.sge-curve { fill:none; stroke:var(--vp-accent); stroke-width:2.5; }
.sge-anchor { fill:var(--vp-subtle); }
.sge-handle-1 { fill:var(--vp-accent); stroke:var(--vp-text); stroke-width:1.5; cursor:grab; }
.sge-handle-2 { fill:var(--vp-magenta); stroke:var(--vp-text); stroke-width:1.5; cursor:grab; }
.sge-handle-1.is-dragging, .sge-handle-2.is-dragging { cursor:grabbing; }
.sge-num-row {
  display:grid; grid-template-columns:repeat(4, 1fr); gap:6px; align-items:center;
}
.sge-num-cell { display:flex; flex-direction:column; gap:2px; }
.sge-num-label { font-size:9px; font-weight:600; color:var(--vp-accent); white-space:nowrap; }
.sge-num-label.is-p2 { color:var(--vp-magenta); }
.sge-num-input {
  background:var(--vp-panel); color:var(--vp-text); border:1px solid var(--vp-border-normal);
  border-radius:var(--vp-radius-sm); padding:3px 5px; font-size:11px;
  font-family:var(--vp-font-mono); outline:none; width:100%; box-sizing:border-box;
}
.sge-num-input:focus { border-color:var(--vp-border-focus); }
.sge-preview-track {
  position:relative; height:16px; background:var(--vp-panel);
  border:1px solid var(--vp-border-subtle); border-radius:var(--vp-radius-sm);
  overflow:hidden; display:flex; align-items:center; padding:0 6px;
}
.sge-track-line { width:100%; height:2px; background:var(--vp-surface-hover); }
.sge-preview-dot {
  position:absolute; left:6px; top:3px; width:10px; height:10px; border-radius:50%;
  background:var(--vp-accent); box-shadow:var(--vp-shadow-accent);
  transition:transform 0.05s linear;
}

/* Studio Background Manager & Gallery Modal */
.sbm-panel { display:flex; flex-direction:column; gap:14px; padding:12px; }
.sbm-gallery-btn {
  display:flex; align-items:center; justify-content:center; gap:8px; width:100%;
  padding:8px 12px; background:var(--vp-surface-hover); color:var(--vp-accent);
  border:1px solid var(--vp-accent-border); border-radius:var(--vp-radius-sm);
  font-size:var(--vp-text-sm); font-weight:600; cursor:pointer;
  transition:all var(--vp-dur-fast) var(--vp-ease);
}
.sbm-box {
  background:var(--vp-panel-2); border:1px solid var(--vp-border-subtle);
  border-radius:var(--vp-radius-sm); padding:10px;
  display:flex; flex-direction:column; gap:10px;
}
.sbm-section-title {
  font-size:10px; font-weight:700; color:var(--vp-accent); letter-spacing:0.5px;
}
.sbm-section-title.is-muted { color:var(--vp-subtle); }
.sbm-control { display:flex; flex-direction:column; gap:4px; }
.sbm-label-row {
  display:flex; justify-content:space-between; align-items:center;
  font-size:11px; color:var(--vp-muted);
}
.sbm-value { font-family:var(--vp-font-mono); color:var(--vp-accent); }
.sbm-range { width:100%; cursor:pointer; }
.sbm-row { display:flex; justify-content:space-between; align-items:center; font-size:11px; color:var(--vp-muted); }
.sbm-select {
  background:var(--vp-panel); color:var(--vp-text); border:1px solid var(--vp-border-normal);
  border-radius:var(--vp-radius-sm); padding:2px 6px; font-size:11px; outline:none;
}
.sbm-grad-wrap {
  border-top:1px solid var(--vp-border-subtle); padding-top:8px;
  display:flex; flex-direction:column; gap:6px;
}
.sbm-grad-title { color:var(--vp-text); font-weight:600; font-size:11px; }
.sbm-colors-row { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.sbm-color-input {
  width:100%; height:26px; border:1px solid var(--vp-border-normal);
  border-radius:var(--vp-radius-xs); background:transparent; cursor:pointer;
}
.sbm-quick-grid { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.sbm-quick-card {
  height:70px; background-size:cover; background-position:center;
  border:1px solid var(--vp-border-subtle); border-radius:var(--vp-radius-sm);
  cursor:pointer; position:relative; overflow:hidden; display:flex; align-items:flex-end;
  padding:5px; box-sizing:border-box; transition:all var(--vp-dur-fast) var(--vp-ease);
}
.sbm-quick-card:hover { border-color:var(--vp-accent); }
.sbm-quick-label {
  font-size:9px; font-weight:600; color:var(--vp-text);
  background:color-mix(in srgb, var(--vp-ink) 84%, transparent);
  padding:2px 5px; border-radius:3px; white-space:nowrap; overflow:hidden;
  text-overflow:ellipsis; width:100%;
}
.studio-gallery-modal-overlay {
  position:fixed; inset:0; background:color-mix(in srgb, var(--vp-ink) 78%, transparent);
  backdrop-filter:blur(8px); z-index:10000000;
  display:flex; align-items:center; justify-content:center; padding:24px;
}
.sbm-modal {
  width:900px; max-width:95vw; height:640px; max-height:90vh;
  background:var(--vp-panel); border:1px solid var(--vp-border-normal);
  border-radius:var(--vp-radius-md); box-shadow:var(--vp-shadow-dropdown);
  display:flex; flex-direction:column; overflow:hidden;
}
.sbm-modal-header {
  padding:14px 20px; background:var(--vp-panel-2);
  border-bottom:1px solid var(--vp-border-subtle);
  display:flex; align-items:center; justify-content:space-between;
}
.sbm-modal-title-row { display:flex; align-items:center; gap:8px; }
.sbm-modal-title { color:var(--vp-text); font-size:var(--vp-text-lg); }
.sbm-close-btn {
  background:transparent; border:none; color:var(--vp-muted); cursor:pointer;
  padding:4px; border-radius:var(--vp-radius-sm); display:flex; align-items:center;
}
.sbm-tabs {
  padding:8px 16px; background:var(--vp-panel);
  border-bottom:1px solid var(--vp-border-subtle);
  display:flex; gap:6px; overflow-x:auto; scrollbar-width:none;
}
.sbm-tab {
  padding:4px 10px; font-size:11px; border-radius:var(--vp-radius-sm);
  border:1px solid var(--vp-border-subtle); background:transparent;
  color:var(--vp-muted); cursor:pointer; white-space:nowrap;
  transition:all var(--vp-dur-fast) var(--vp-ease);
}
.sbm-tab.is-active {
  border-color:var(--vp-accent); background:var(--vp-surface-hover); color:var(--vp-accent);
}
.sbm-grid {
  flex:1; overflow-y:auto; padding:16px; display:grid;
  grid-template-columns:repeat(auto-fill, minmax(180px, 1fr));
  grid-gap:14px; background:var(--vp-bg);
}
.sbm-card {
  background:var(--vp-panel-2); border:1px solid var(--vp-border-subtle);
  border-radius:var(--vp-radius-md); overflow:hidden; cursor:pointer;
  transition:all var(--vp-dur-fast) var(--vp-ease); display:flex; flex-direction:column;
}
.sbm-card:hover { border-color:var(--vp-accent); transform:translateY(-2px); }
.sbm-thumb {
  height:105px; width:100%; background-size:cover; background-position:center;
  border-bottom:1px solid var(--vp-border-subtle);
}
.sbm-card-info { padding:8px 10px; display:flex; flex-direction:column; gap:2px; }
.sbm-card-name {
  font-size:var(--vp-text-sm); font-weight:600; color:var(--vp-text);
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
}
.sbm-card-genre { font-size:10px; color:var(--vp-subtle); text-transform:uppercase; }
`;
