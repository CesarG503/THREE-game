export const ACTOR_STUDIO_CSS = `
.st-context-menu { position:fixed; z-index:1300; display:flex; flex-direction:column; min-width:180px; padding:7px; gap:4px; border:1px solid var(--vp-surface-hover); border-radius:var(--vp-radius-sm); background:var(--vp-panel); box-shadow:var(--vp-shadow-card) }
body.viper-actor-studio canvas { overscroll-behavior:contain }
body.viper-actor-studio :is(#editor-hierarchy-explorer,#viper-editor-quick,#inventory-container,#crosshair,#chat-hint,#chat-container,#chat-messages,#chat-input-container,#chat-input,#game-hud-layer,#vp-hud-stage,#viper-editor-tool-strip,#viper-gizmo-mode-badge,#aerial-grid-status,.vat-prompt) { display:none!important }
body.viper-actor-behind #viper-actor-studio { visibility:hidden }
#viper-actor-studio { --st-line:var(--vp-border); --va-line-2:var(--vp-border); --va-soft:color-mix(in srgb,var(--vp-cyan) 15%,transparent); position:fixed; inset:0; z-index:1200; pointer-events:none; color:var(--vp-text); font:var(--vp-text-md)/1.35 var(--vp-font); user-select:none }
#viper-actor-studio * { box-sizing:border-box }
#viper-actor-studio :is(.st-bar,.st-cast,.st-inspector,.st-transport,.st-widgets,.st-speed) { pointer-events:auto }
#viper-actor-studio :focus-visible { outline:2px solid var(--vp-cyan); outline-offset:2px }
#viper-actor-studio .st-bar { position:absolute; top:0; left:0; right:0; height:var(--st-top); display:flex; align-items:center; gap:6px; padding:0 10px; background:var(--vp-bg); border-bottom:2px solid var(--vp-ink); overflow-x:auto; scrollbar-width:thin }
#viper-actor-studio .st-brand { font:700 13px var(--vp-font-display); letter-spacing:.08em; white-space:nowrap; margin-right:5px }
#viper-actor-studio .st-brand:before { content:""; display:inline-block; width:4px; height:15px; margin-right:7px; vertical-align:-3px; border-radius:2px; background:var(--vp-cyan) }
#viper-actor-studio .st-tools { display:flex; padding:4px; gap:4px; background:var(--vp-panel); border:1px solid var(--st-line); border-radius:8px }
#viper-actor-studio .st-tools .st-route,#viper-actor-studio .st-bar .st-focus { width:auto; padding:0 9px }
#viper-actor-studio .st-spacer { flex:1; min-width:0 }
#viper-actor-studio .st-sep { flex:none; height:22px; width:1px; background:var(--st-line); margin:0 3px }
#viper-actor-studio .st-status { max-width:220px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--vp-muted) }
#viper-actor-studio .st-status.ok { color:var(--vp-green) } #viper-actor-studio .st-status.error { color:var(--vp-red) }
#viper-actor-studio .st-cast { position:absolute; left:0; top:var(--st-top); bottom:0; width:var(--st-left); background:var(--vp-panel); border-right:1px solid var(--st-line); display:flex; flex-direction:column }
#viper-actor-studio .st-cast-head { display:flex; align-items:center; min-height:40px; padding:4px; gap:3px }
#viper-actor-studio .st-cast-head strong { flex:1; padding-left:6px }
#viper-actor-studio .st-cast-head .va-btn { padding:0; min-width:32px }
#viper-actor-studio .st-flip .va-icon { transform:scaleX(-1) }
#viper-actor-studio .st-cast-scroll { overflow:auto; display:flex; flex-direction:column; align-items:stretch; gap:3px; padding:4px }
#viper-actor-studio .st-cast-scroll > .va-btn { flex-shrink:0 }
#viper-actor-studio .st-cast-row { width:100%; min-height:40px; height:auto; padding:2px; justify-content:center; overflow:hidden }
#viper-actor-studio .expanded .st-cast-row { display:flex; flex-direction:column; align-items:flex-start; gap:0; padding:5px 7px; text-align:left }
#viper-actor-studio .st-cast-name,#viper-actor-studio .st-cast-row small { width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
#viper-actor-studio .st-cast-row small { color:var(--vp-muted); font-size:11.5px; font-weight:400 }
#viper-actor-studio .st-avatar,#viper-actor-studio .st-place { display:grid; place-items:center; width:34px; height:34px; flex:none; border-radius:50%; background:var(--vp-surface-hover) }
#viper-actor-studio .st-place { width:30px; height:30px; margin:2px; border-radius:6px; background:var(--vp-amber); color:var(--vp-ink) }
#viper-actor-studio .st-cast-row.on .st-avatar,#viper-actor-studio .st-cast-row.on .st-place { outline:2px solid var(--vp-cyan); outline-offset:-2px }
#viper-actor-studio .st-empty { display:grid; gap:8px; padding:8px; color:var(--vp-muted) }
#viper-actor-studio .st-section-title { display:block; margin:7px 0 3px; color:var(--vp-muted); font-size:12px; text-transform:uppercase; letter-spacing:.05em }
#viper-actor-studio .st-inspector { position:absolute; top:var(--st-top); right:0; bottom:0; width:var(--st-right); overflow:auto; background:var(--vp-panel); border-left:1px solid var(--st-line) }
#viper-actor-studio .st-inspector:empty { display:none }
#viper-actor-studio .st-inspector-head { display:flex; align-items:center; justify-content:space-between; gap:5px; min-height:40px; padding:4px 8px; border-bottom:1px solid var(--st-line) }
#viper-actor-studio .st-inspector-head strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
#viper-actor-studio .st-inspector-body { padding:5px 10px 10px; overflow:auto }
#viper-actor-studio .st-inspector-body p { margin:3px 0; color:var(--vp-muted) }
#viper-actor-studio .st-object small { color:var(--vp-muted) } #viper-actor-studio .st-row { display:flex; gap:4px; margin-top:4px }
#viper-actor-studio .st-controls { display:grid; grid-template-columns:max-content 1fr; align-items:center; gap:2px 7px; font-size:11px; color:var(--vp-muted) }
#viper-actor-studio kbd { justify-self:start; font:11px var(--vp-font); padding:1px 4px; border:1px solid var(--va-line-2); border-radius:4px; color:var(--vp-text); background:var(--vp-panel) }
#viper-actor-studio .va-field { gap:1px; margin:3px 0 } #viper-actor-studio .va-label,#viper-actor-studio .va-value { font-size:12px }
#viper-actor-studio .st-transport { position:absolute; bottom:0; left:var(--st-left); right:var(--st-right); height:var(--st-bottom); display:flex; align-items:center; gap:5px; padding:0 8px; background:var(--vp-bg); border-top:1px solid var(--st-line) }
#viper-actor-studio .st-transport:empty { display:none } #viper-actor-studio .st-transport-label { max-width:200px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
#viper-actor-studio .st-points { flex:1; min-width:0; display:flex; align-items:center; gap:4px; overflow-x:auto; scrollbar-width:thin }
#viper-actor-studio .st-point { flex:none; max-width:180px } #viper-actor-studio .st-point > span:last-child { overflow:hidden; text-overflow:ellipsis }
#viper-actor-studio .st-point.current { box-shadow:inset 0 0 0 1px var(--vp-green) }
#viper-actor-studio .st-number { display:grid; place-items:center; width:22px; height:22px; flex:none; border-radius:50%; background:var(--vp-cyan); color:var(--vp-ink) }
#viper-actor-studio .st-number.pass { background:transparent; color:var(--vp-cyan); border:1px solid var(--vp-cyan) } #viper-actor-studio .st-number.place { background:var(--vp-amber); border-radius:5px }
#viper-actor-studio .st-muted { color:var(--vp-muted); white-space:nowrap }
#viper-actor-studio .st-widgets { position:absolute; top:calc(var(--st-top) + 10px); right:calc(var(--st-right) + 10px); display:flex; flex-direction:column; align-items:center; gap:5px }
#viper-actor-studio .st-sight { position:relative } #viper-actor-studio .st-popover { position:absolute; right:calc(100% + 8px); top:0; width:212px; padding:10px; display:grid; gap:7px; max-height:55dvh; overflow:auto }
#viper-actor-studio .st-speed { position:absolute; bottom:calc(var(--st-bottom) + 10px); right:calc(var(--st-right) + 10px); color:var(--vp-cyan); opacity:0; pointer-events:none; transition:opacity .2s }
#viper-actor-studio .st-speed.visible { opacity:1 }
#viper-actor-studio.maximized :is(.st-cast,.st-inspector,.st-transport) { display:none }
body.viper-actor-studio #viper-actor-panel.open { position:fixed; top:var(--st-top); left:auto; right:0; bottom:0; width:var(--st-right); max-width:none; max-height:none; border:0; border-left:1px solid var(--vp-border); border-radius:0; box-shadow:none; z-index:1210 }
body.viper-actor-studio #viper-actor-panel[data-size] .va-head { height:96px }
body.viper-actor-studio #viper-actor-panel[data-size] .va-head canvas { display:block; left:auto; right:35px; width:90px; height:96px }
body.viper-actor-studio #viper-actor-panel[data-size] .va-name { left:10px; bottom:10px; width:calc(100% - 145px); font-size:15px!important }
body.viper-actor-studio #viper-actor-panel[data-size] .va-status { left:10px; top:10px; max-width:calc(100% - 145px) }
body.viper-actor-studio #viper-actor-panel[data-size] .va-collapse { display:inline-flex; top:8px; right:6px; bottom:auto; width:32px; min-width:32px; padding:0 }
body.viper-actor-studio #viper-actor-panel[data-size] .va-collapse:after { content:none } body.viper-actor-studio #viper-actor-panel[data-size] .va-collapse .va-icon { transform:none }
body.viper-actor-studio #viper-actor-panel[data-size] :is(.va-tabs,.va-body,.va-warnings) { display:flex }
body.viper-actor-studio #viper-actor-panel[data-size] .va-section:has(> .va-card) { display:flex; }
body.viper-actor-studio #viper-actor-panel[data-size] .va-body { display:flex; padding:12px 10px; gap:12px }
body.viper-actor-studio #viper-actor-panel[data-size] .va-tabs { padding:0 6px; gap:0 } body.viper-actor-studio #viper-actor-panel[data-size] .va-tabs button { flex:1 1 auto; height:36px; padding:0 4px; font-size:13px }
body.viper-actor-studio #viper-actor-panel :is(.va-studio-open,.va-close,.va-expand,.va-foot) { display:none!important }
body.viper-actor-studio:is(.viper-studio-maximized,.viper-studio-inspector-closed) #viper-actor-panel { display:none!important }
body.viper-actor-studio .va-hintbar { top:calc(var(--st-top) + 8px); left:calc(var(--st-left) + (100% - var(--st-left) - var(--st-right)) / 2); right:auto; transform:translateX(-50%); max-width:max(0px, calc(100vw - var(--st-left) - var(--st-right) - 240px)); padding:4px 4px 4px 12px; font-size:12.5px; flex-direction:row; align-items:center; gap:8px; border-radius:var(--vp-radius-sm); user-select:none }
body.viper-actor-studio .va-hint-top { display:contents }
body.viper-actor-studio .va-hint-top > span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
body.viper-actor-studio .va-hint-top > .va-btn { order:1 }
body.viper-actor-studio .va-hint-controls { flex:none; flex-wrap:nowrap; gap:4px }
body.viper-actor-studio .va-hintbar .va-btn { min-height:30px; padding:0 10px; white-space:nowrap }
#viper-actor-studio .st-flight { position:absolute; left:var(--st-left); right:var(--st-right); top:var(--st-top); bottom:var(--st-bottom); pointer-events:none }
#viper-actor-studio .st-cross { position:absolute; left:50%; top:50%; width:18px; height:18px; transform:translate(-50%,-50%); filter:drop-shadow(0 0 1px var(--vp-ink)); background:linear-gradient(var(--vp-text),var(--vp-text)) 50% 50%/2px 18px no-repeat,linear-gradient(var(--vp-text),var(--vp-text)) 50% 50%/18px 2px no-repeat }
#viper-actor-studio .st-flight-hint { position:absolute; left:50%; bottom:12px; transform:translateX(-50%); max-width:94%; padding:7px 14px; font-size:var(--vp-text-xs); font-weight:600; color:var(--vp-text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
#viper-actor-studio .st-help-backdrop { position:absolute; inset:var(--st-top) var(--st-right) var(--st-bottom) var(--st-left); display:grid; place-items:center; pointer-events:auto; background:color-mix(in srgb,var(--vp-ink) 55%,transparent) }
#viper-actor-studio .st-help-sheet { display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:16px 22px; width:min(860px,94%); max-height:94%; overflow:auto; padding:20px }
#viper-actor-studio .st-help-sheet strong { display:block; margin-bottom:8px; font-size:13px }
@media(max-width:1300px) { #viper-actor-studio .st-optional { display:none } #viper-actor-studio .st-tools .st-route,#viper-actor-studio .st-bar .st-focus { width:34px; padding:0 } }
@media(prefers-reduced-motion:reduce) { #viper-actor-studio * { transition:none!important; animation:none!important } }
.st-context-menu .vp-btn { justify-content: flex-start; }
#viper-actor-studio .st-bar > .va-btn, #viper-actor-studio .st-tools, #viper-actor-studio .st-brand { flex: none; }
#viper-actor-studio .st-tools .va-btn { min-width: 32px; padding-inline: 6px; }
#viper-actor-studio .st-tools .va-btn.on { background: var(--vp-cyan); border-color: var(--vp-ink); color: var(--vp-ink); }
#viper-actor-studio .st-cast-row.on { border-color: var(--vp-cyan); color: var(--vp-cyan); }
#viper-actor-studio .st-cast-row:hover:not(:disabled) { background: var(--vp-surface-hover); }
#viper-actor-studio .st-cast-row small { line-height: 1.3; }
#viper-actor-studio .st-cast-head { gap: 4px; padding: 6px; }
#viper-actor-studio .st-cast-scroll { gap: 7px; padding: 6px; }
#viper-actor-studio .st-cast-name { font-weight: 700; }
#viper-actor-studio .st-cast-head strong { font: 700 var(--vp-text-md) var(--vp-font-display); }
#viper-actor-studio .st-inspector-body { display: grid; gap: 10px; }
#viper-actor-studio .st-inspector-head { background: var(--vp-panel-3); padding: 8px 10px; }
#viper-actor-studio .st-widgets .vsg { position: relative; inset: auto; z-index: auto; }
#viper-actor-studio .st-toggle { justify-content: flex-start; font-size: var(--vp-text-md); }
#viper-actor-studio .st-toggle .vp-check { flex: none; }
#viper-actor-studio .st-transport { overflow-x: auto; scrollbar-width: thin; }
#viper-actor-studio .st-transport > .vp-btn { flex: none; }
#viper-actor-studio .st-points { padding-block: 5px; min-width: 64px; }
#viper-actor-studio .st-help-sheet { border-radius: var(--vp-radius); box-shadow: var(--vp-shadow-card); }
#viper-actor-studio .st-help-sheet strong { color: var(--vp-cyan); font-family: var(--vp-font-display); }
#viper-actor-studio .viper-flight-pad { position:absolute; left:calc(var(--st-left) + 12px); bottom:calc(var(--st-bottom) + 12px); pointer-events:none; }
@media(max-width:1150px) {
  #viper-actor-studio .st-bar { gap: 4px; }
  #viper-actor-studio .st-bar .vp-btn { padding-inline: 7px; }
  #viper-actor-studio .st-status { max-width: 94px; }
}
`;
