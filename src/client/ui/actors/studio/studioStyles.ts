import { ensureViperTheme } from "../../viperTheme";

export function ensureStudioStyles() {
	ensureViperTheme();
	if (document.getElementById("viper-actor-studio-style")) return;
	const style = document.createElement("style"); style.id = "viper-actor-studio-style";
	style.textContent = `
.st-context-menu { position:fixed; z-index:1300; display:flex; flex-direction:column; min-width:180px; padding:4px; border:1px solid #536174; border-radius:7px; background:#0e1622; box-shadow:0 8px 24px #0008 }
.st-context-menu button { justify-content:flex-start; font:500 13px var(--viper-font-ui); color:#f1f5f9; border:0; border-radius:4px; background:transparent; padding:7px 10px; cursor:pointer }
.st-context-menu button:hover,.st-context-menu button:focus { background:#22344d; outline:none }
body.viper-actor-studio canvas { overscroll-behavior:contain }
body.viper-actor-studio :is(#editor-hierarchy-explorer,#viper-editor-quick,#inventory-container,#crosshair,#chat-hint,#chat-container,#chat-messages,#chat-input-container,#chat-input,#game-hud-layer,#viper-gizmo-mode-badge,#aerial-grid-status,.vat-prompt) { display:none!important }
body.viper-actor-behind #viper-actor-studio { visibility:hidden }
#viper-actor-studio { --st-line:rgba(148,163,184,.16); --va-line-2:rgba(148,163,184,.32); --va-soft:color-mix(in srgb,var(--viper-accent) 15%,transparent); position:fixed; inset:0; z-index:1200; pointer-events:none; color:#f1f5f9; font:13px/1.3 var(--viper-font-ui); user-select:none }
#viper-actor-studio * { box-sizing:border-box }
#viper-actor-studio :is(.st-bar,.st-cast,.st-inspector,.st-transport,.st-widgets,.st-speed) { pointer-events:auto }
#viper-actor-studio button { font:600 13px var(--viper-font-ui); color:inherit; cursor:pointer; white-space:nowrap }
#viper-actor-studio .va-btn { display:inline-flex; align-items:center; justify-content:center; min-width:32px; min-height:32px; padding:0 8px; border-radius:7px; border:1px solid var(--st-line); background:#152031; gap:5px }
#viper-actor-studio .va-btn:hover:not(:disabled) { border-color:var(--viper-accent); background:#1a2940 }
#viper-actor-studio .va-btn:disabled { opacity:.4; cursor:default }
#viper-actor-studio .va-btn.on { border-color:var(--viper-accent); background:var(--va-soft) }
#viper-actor-studio .va-btn.primary { background:var(--viper-accent); border-color:transparent; color:#04121a }
#viper-actor-studio .va-btn.primary:hover:not(:disabled) { background:color-mix(in srgb,var(--viper-accent) 82%,white); border-color:transparent }
#viper-actor-studio :focus-visible { outline:2px solid var(--viper-accent); outline-offset:2px }
#viper-actor-studio .st-bar { position:absolute; top:0; left:0; right:0; height:44px; display:flex; align-items:center; gap:4px; padding:0 8px; background:#0b111a; border-bottom:1px solid var(--st-line); overflow:hidden }
#viper-actor-studio .st-brand { font:700 13px var(--viper-font-display); letter-spacing:.08em; white-space:nowrap; margin-right:5px }
#viper-actor-studio .st-brand:before { content:""; display:inline-block; width:4px; height:15px; margin-right:7px; vertical-align:-3px; border-radius:2px; background:var(--viper-accent) }
#viper-actor-studio .st-tools { display:flex; padding:2px; gap:2px; background:#0e1622; border:1px solid var(--st-line); border-radius:8px }
#viper-actor-studio .st-tools .va-btn { width:34px; height:32px; padding:0; background:transparent; border-color:transparent }
#viper-actor-studio .st-tools .va-btn.on { background:var(--va-soft); border-color:var(--viper-accent) }
#viper-actor-studio .st-tools .st-route { width:auto; padding:0 7px }
#viper-actor-studio .st-spacer { flex:1; min-width:0 }
#viper-actor-studio .st-sep { flex:none; height:22px; width:1px; background:var(--st-line); margin:0 3px }
#viper-actor-studio .st-status { max-width:220px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#a3b0c2 }
#viper-actor-studio .st-status.ok { color:#34d399 } #viper-actor-studio .st-status.error { color:#fb7185 }
#viper-actor-studio .st-cast { position:absolute; left:0; top:44px; bottom:0; width:48px; background:#0e1622; border-right:1px solid var(--st-line); display:flex; flex-direction:column }
#viper-actor-studio .st-cast.expanded { width:184px }
#viper-actor-studio .st-cast-head { display:flex; align-items:center; min-height:40px; padding:4px; gap:3px }
#viper-actor-studio .st-cast-head strong { flex:1; padding-left:6px }
#viper-actor-studio .st-cast-head .va-btn { padding:0; min-width:32px }
#viper-actor-studio .st-flip .va-icon { transform:scaleX(-1) }
#viper-actor-studio .st-cast-scroll { overflow:auto; display:flex; flex-direction:column; align-items:stretch; gap:3px; padding:4px }
#viper-actor-studio .st-cast-scroll > .va-btn { flex-shrink:0 }
#viper-actor-studio .st-cast-row { width:100%; min-height:34px; padding:0!important; border:0; background:transparent; justify-content:flex-start; overflow:hidden }
#viper-actor-studio .expanded .st-cast-row { display:flex; flex-direction:column; align-items:flex-start; gap:0; padding:2px 7px!important; text-align:left }
#viper-actor-studio .st-cast-name,#viper-actor-studio .st-cast-row small { width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
#viper-actor-studio .st-cast-row small { color:#a3b0c2; font-size:11.5px; font-weight:400 }
#viper-actor-studio .st-avatar,#viper-actor-studio .st-place { display:grid; place-items:center; width:34px; height:34px; flex:none; border-radius:50%; background:#22344d }
#viper-actor-studio .st-place { width:30px; height:30px; margin:2px; border-radius:6px; background:#ffd166; color:#18202a }
#viper-actor-studio .st-cast-row.on .st-avatar,#viper-actor-studio .st-cast-row.on .st-place { outline:2px solid var(--viper-accent); outline-offset:-2px }
#viper-actor-studio .st-empty { display:grid; gap:8px; padding:8px; color:#a3b0c2 }
#viper-actor-studio .st-section-title { display:block; margin:7px 0 3px; color:#a3b0c2; font-size:12px; text-transform:uppercase; letter-spacing:.05em }
#viper-actor-studio .st-inspector { position:absolute; top:44px; right:0; bottom:0; width:var(--st-right); overflow:auto; background:#0e1622; border-left:1px solid var(--st-line) }
#viper-actor-studio .st-inspector:empty { display:none }
#viper-actor-studio .st-inspector-head { display:flex; align-items:center; justify-content:space-between; gap:5px; min-height:40px; padding:4px 8px; border-bottom:1px solid var(--st-line) }
#viper-actor-studio .st-inspector-head strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
#viper-actor-studio .st-inspector-body { padding:5px 10px 10px; overflow:auto }
#viper-actor-studio .st-inspector-body p { margin:3px 0; color:#a3b0c2 }
#viper-actor-studio .st-object small { color:#a3b0c2 } #viper-actor-studio .st-row { display:flex; gap:4px; margin-top:4px }
#viper-actor-studio .st-controls { display:grid; grid-template-columns:max-content 1fr; align-items:center; gap:2px 7px; font-size:11px; color:#c5d0de }
#viper-actor-studio kbd { justify-self:start; font:11px var(--viper-font-ui); padding:1px 4px; border:1px solid var(--va-line-2); border-radius:4px; color:#f1f5f9; background:#152031 }
#viper-actor-studio .va-field { gap:1px; margin:3px 0 } #viper-actor-studio .va-label,#viper-actor-studio .va-value { font-size:12px }
#viper-actor-studio input[type=range] { width:100%; height:18px; margin:0; accent-color:var(--viper-accent) }
#viper-actor-studio .st-toggle { display:flex; width:100%; justify-content:space-between; border:0; background:transparent; min-height:25px; padding:2px 0; text-align:left; font-weight:400 }
#viper-actor-studio .st-toggle:is(.on,:hover):not(:disabled) { background:transparent }
#viper-actor-studio .st-toggle:after { content:""; width:24px; height:13px; border-radius:9px; background:#536174; border:3px solid #536174; box-shadow:inset 8px 0 #e2e8f0 }
#viper-actor-studio .st-toggle.on:after { background:var(--viper-accent); border-color:var(--viper-accent); box-shadow:inset -8px 0 #0b111a }
#viper-actor-studio .st-transport { position:absolute; bottom:0; left:var(--st-left); right:var(--st-right); height:44px; display:flex; align-items:center; gap:5px; padding:0 8px; background:#0b111a; border-top:1px solid var(--st-line) }
#viper-actor-studio .st-transport:empty { display:none } #viper-actor-studio .st-transport-label { max-width:200px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
#viper-actor-studio .st-points { flex:1; min-width:0; display:flex; align-items:center; gap:4px; overflow-x:auto; scrollbar-width:thin }
#viper-actor-studio .st-point { flex:none; max-width:180px } #viper-actor-studio .st-point > span:last-child { overflow:hidden; text-overflow:ellipsis }
#viper-actor-studio .st-point.current { box-shadow:inset 0 0 0 1px #34d399 }
#viper-actor-studio .st-number { display:grid; place-items:center; width:22px; height:22px; flex:none; border-radius:50%; background:var(--viper-accent); color:#04121a }
#viper-actor-studio .st-number.pass { background:transparent; color:var(--viper-accent); border:1px solid var(--viper-accent) } #viper-actor-studio .st-number.place { background:#ffd166; border-radius:5px }
#viper-actor-studio .st-muted { color:#a3b0c2; white-space:nowrap }
#viper-actor-studio .st-widgets { position:absolute; top:54px; right:calc(var(--st-right) + 10px); display:flex; flex-direction:column; align-items:center; gap:5px }
#viper-actor-studio .vsg { background:#0e1622; border:1px solid var(--st-line); box-shadow:none; font-family:var(--viper-font-ui) }
#viper-actor-studio .st-sight { position:relative } #viper-actor-studio .st-popover { position:absolute; right:calc(100% + 8px); top:0; width:180px; padding:8px; border:1px solid var(--va-line-2); border-radius:8px; background:#0e1622 }
#viper-actor-studio .st-popover select { font:inherit; color:inherit; width:100%; min-height:30px; background:#152031; border:1px solid var(--va-line-2); border-radius:5px }
#viper-actor-studio .st-speed { position:absolute; bottom:calc(var(--st-bottom) + 10px); right:calc(var(--st-right) + 10px); padding:5px 8px; border-radius:6px; background:#0e1622; border:1px solid var(--st-line); opacity:0; pointer-events:none; transition:opacity .2s }
#viper-actor-studio .st-speed.visible { opacity:1 }
#viper-actor-studio.maximized :is(.st-cast,.st-inspector,.st-transport) { display:none }
body.viper-actor-studio #viper-actor-panel.open { position:fixed; top:44px; left:auto; right:0; bottom:0; width:var(--st-right); max-width:none; max-height:none; border:0; border-left:1px solid rgba(148,163,184,.16); border-radius:0; box-shadow:none; z-index:1210 }
body.viper-actor-studio #viper-actor-panel[data-size] .va-head { height:84px }
body.viper-actor-studio #viper-actor-panel[data-size] .va-head canvas { display:block; left:auto; right:35px; width:90px; height:84px }
body.viper-actor-studio #viper-actor-panel[data-size] .va-name { left:10px; bottom:8px; width:calc(100% - 145px); font-size:15px!important }
body.viper-actor-studio #viper-actor-panel[data-size] .va-status { left:10px; top:8px; max-width:calc(100% - 145px) }
body.viper-actor-studio #viper-actor-panel[data-size] .va-collapse { display:inline-flex; top:8px; right:6px; bottom:auto; width:32px; min-width:32px; padding:0 }
body.viper-actor-studio #viper-actor-panel[data-size] .va-collapse:after { content:none } body.viper-actor-studio #viper-actor-panel[data-size] .va-collapse .va-icon { transform:none }
body.viper-actor-studio #viper-actor-panel[data-size] :is(.va-tabs,.va-body,.va-warnings) { display:flex }
body.viper-actor-studio #viper-actor-panel[data-size] .va-section:has(> .va-card) { display:flex; }
body.viper-actor-studio #viper-actor-panel[data-size] .va-body { display:flex; padding:12px 10px; gap:12px }
body.viper-actor-studio #viper-actor-panel[data-size] .va-tabs { padding:0 6px; gap:0 } body.viper-actor-studio #viper-actor-panel[data-size] .va-tabs button { flex:1 1 auto; height:36px; padding:0 4px; font-size:13px }
body.viper-actor-studio #viper-actor-panel :is(.va-studio-open,.va-close,.va-expand,.va-foot) { display:none!important }
body.viper-actor-studio:is(.viper-studio-maximized,.viper-studio-inspector-closed) #viper-actor-panel { display:none!important }
body.viper-actor-studio .va-hintbar { top:52px; left:calc(var(--st-left) + (100% - var(--st-left) - var(--st-right)) / 2); right:auto; transform:translateX(-50%); max-width:max(0px, calc(100vw - var(--st-left) - var(--st-right) - 240px)); padding:4px 4px 4px 12px; font-size:12.5px; flex-direction:row; align-items:center; gap:8px; border-radius:10px; user-select:none }
body.viper-actor-studio .va-hint-top { display:contents }
body.viper-actor-studio .va-hint-top > span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
body.viper-actor-studio .va-hint-top > .va-btn { order:1 }
body.viper-actor-studio .va-hint-controls { flex:none; flex-wrap:nowrap; gap:4px }
body.viper-actor-studio .va-hintbar .va-btn { min-height:30px; padding:0 10px; white-space:nowrap }
#viper-actor-studio .st-flight { position:absolute; left:var(--st-left); right:var(--st-right); top:var(--st-top); bottom:var(--st-bottom); pointer-events:none }
#viper-actor-studio .st-cross { position:absolute; left:50%; top:50%; width:18px; height:18px; transform:translate(-50%,-50%); filter:drop-shadow(0 0 1px #000); background:linear-gradient(#fff,#fff) 50% 50%/2px 18px no-repeat,linear-gradient(#fff,#fff) 50% 50%/18px 2px no-repeat }
#viper-actor-studio .st-flight-hint { position:absolute; left:50%; bottom:12px; transform:translateX(-50%); padding:5px 9px; border-radius:6px; background:#0e1622 }
#viper-actor-studio .st-help-backdrop { position:absolute; inset:var(--st-top) var(--st-right) var(--st-bottom) var(--st-left); display:grid; place-items:center; pointer-events:auto; background:#0008 }
#viper-actor-studio .st-help-sheet { display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:16px 22px; width:min(860px,94%); max-height:94%; overflow:auto; padding:20px; border:1px solid var(--st-line); border-radius:8px; background:#0e1622 }
#viper-actor-studio .st-help-sheet strong { display:block; margin-bottom:8px; font-size:13px }
#viper-actor-studio .st-flight-hint { max-width:94%; font-size:12px; color:#c5d0de; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
@media(max-width:1300px) { #viper-actor-studio .st-optional { display:none } #viper-actor-studio .st-tools .st-route { width:34px; padding:0 } }
@media(prefers-reduced-motion:reduce) { #viper-actor-studio * { transition:none!important; animation:none!important } }
`;
	document.head.append(style);
}
