export const ACTOR_PANEL_CSS = `
#viper-actor-panel { --va-line: var(--vp-border); --va-line-2: var(--vp-border); --va-card: var(--vp-panel-3); --va-soft: color-mix(in srgb, var(--vp-cyan) 15%, transparent); --va-muted: var(--vp-muted);
	position: fixed; z-index: 1200; top: 12px; right: 12px; bottom: 12px; width: min(372px, calc(100vw - 24px)); display: none; flex-direction: column; overflow: hidden;
	color: var(--vp-text); background: color-mix(in srgb, var(--vp-bg) 95%, transparent); border: 1px solid var(--va-line-2); border-radius: 16px; box-shadow: 0 18px 50px color-mix(in srgb, var(--vp-ink) 55%, transparent); font: 14px/1.4 var(--vp-font); }
#viper-actor-panel.open { display: flex; }
#viper-actor-panel, #viper-actor-panel * { box-sizing: border-box; }
#viper-actor-panel :focus-visible { outline: 2px solid var(--vp-cyan); outline-offset: 2px; }
#viper-actor-panel ::-webkit-scrollbar { width: 8px; } #viper-actor-panel ::-webkit-scrollbar-thumb { background: var(--vp-panel-2); border-radius: 8px; }
.va-head[hidden] { display: none; } .va-warnings { display: flex; flex-direction: column; gap: 6px; padding: 0 12px; flex-shrink: 0; } .va-warnings > * { margin-bottom: 8px; } .va-card > .va-fields { padding-top: 11px; } #viper-actor-panel summary { cursor: pointer; min-height: 32px; font-weight: 600; }
body.viper-actor-open #viper-editor-quick { right: calc(var(--va-panel, 0px) + 16px) !important; } body.viper-actor-picking #viper-editor-quick, body.viper-actor-behind :is(#viper-actor-panel, #viper-actor-overlay, #viper-actor-overlay *, #viper-editor-quick) { visibility: hidden; } body.viper-actor-open #chat-hint { visibility: hidden; } body.viper-actor-open #viper-gizmo-mode-badge { bottom: 112px !important; }
@media (min-width: 761px) { body.viper-actor-open #inventory-container { left: calc((100vw - var(--va-panel, 0px)) / 2) !important; transform: translateX(-50%) !important; } body.viper-actor-open .va-hintbar { left: calc((100vw - var(--va-panel, 0px)) / 2); max-width: calc(100vw - var(--va-panel, 0px) - 26px); } }
.va-icon { display: inline-flex; line-height: 0; flex-shrink: 0; }
.va-head { position: relative; flex-shrink: 0; height: 196px; background: radial-gradient(120% 90% at 50% 100%, var(--vp-panel-2) 0%, var(--vp-bg) 70%); border-bottom: 1px solid var(--va-line); }
.va-head canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: grab; }
.va-head .va-name { position: absolute; left: 12px; bottom: 10px; width: 176px; min-height: 36px; padding: 7px 11px; font: 700 18px/1.2 var(--vp-font-display) !important; background: color-mix(in srgb, var(--vp-bg) 60%, transparent); }
.va-status { position: absolute; left: 12px; top: 12px; max-width: calc(100% - 68px); display: flex; align-items: center; gap: 7px; padding: 4px 11px; border-radius: var(--vp-radius-pill); font: 700 13px/1.2 var(--vp-font-display); background: color-mix(in srgb, var(--vp-panel) 90%, transparent); border: 2px solid var(--vp-ink); box-shadow: inset 0 1px 0 var(--vp-gloss), 0 2px 0 var(--vp-ink); }
.va-status i { width: 8px; height: 8px; border-radius: 50%; background: var(--vp-muted); flex-shrink: 0; } .va-status span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.va-status[data-state=playing] i { background: var(--vp-green); box-shadow: 0 0 8px var(--vp-green); } .va-status[data-state=paused] i, .va-status[data-state=warn] i { background: var(--vp-amber); }
.va-close, .va-expand, .va-collapse { position: absolute; top: 10px; }
.va-close { right: 10px; } .va-collapse { right: 50px; } .va-expand { right: 90px; }
.va-status { max-width: calc(100% - 150px); }
.va-head .va-studio-open { position: absolute; left: 12px; top: 48px; min-height: 30px; padding: 0 11px; border-radius: 99px; font-size: 13px; }
#viper-actor-panel[data-size=collapsed] .va-studio-open { display: none; } @media (max-width: 900px) { .va-head .va-studio-open { display: none; } }
#viper-actor-panel[data-size=expanded] { width: min(620px, 48vw); }
#viper-actor-panel[data-size=expanded] .va-head { height: 136px; }
#viper-actor-panel[data-size=expanded] textarea.va-input { min-height: 110px; }
@media (min-width: 1240px) { #viper-actor-panel[data-size=expanded] .va-body:has(> .va-card) { display: grid; grid-template-columns: repeat(2, minmax(260px, 1fr)); align-content: start; align-items: start; } #viper-actor-panel[data-size=expanded] .va-body:has(> .va-card) > :not(.va-card) { grid-column: 1 / -1; } #viper-actor-panel[data-size=expanded] .va-section:has(> .va-card) { display: grid; grid-template-columns: repeat(2, minmax(280px, 1fr)); } #viper-actor-panel[data-size=expanded] .va-section:has(> .va-card) > :not(.va-card) { grid-column: 1 / -1; } }
#viper-actor-panel[data-size=collapsed] { width: 216px; bottom: auto; }
#viper-actor-panel[data-size=collapsed] .va-head { height: 145px; }
#viper-actor-panel[data-size=collapsed] .va-head canvas, #viper-actor-panel[data-size=collapsed] .va-expand, #viper-actor-panel[data-size=collapsed] .va-close, #viper-actor-panel[data-size=collapsed] .va-tabs, #viper-actor-panel[data-size=collapsed] .va-body, #viper-actor-panel[data-size=collapsed] .va-warnings { display: none; }
#viper-actor-panel[data-size=collapsed] .va-status { left: 8px; top: 8px; max-width: calc(100% - 16px); }
#viper-actor-panel[data-size=collapsed] .va-name { left: 8px; bottom: 52px; width: calc(100% - 16px); }
#viper-actor-panel[data-size=collapsed] .va-collapse { top: auto; bottom: 6px; right: 8px; width: calc(100% - 16px); background: var(--vp-surface-hover); }
#viper-actor-panel[data-size=collapsed] .va-collapse::after { content: "Abrir panel"; margin-left: 6px; } #viper-actor-panel[data-size=collapsed] .va-collapse .va-icon { transform: scaleX(-1); }
#viper-actor-panel[data-size=collapsed] .va-foot { flex-wrap: nowrap; gap: 4px; padding: 8px; }
#viper-actor-panel[data-size=collapsed] .va-foot .va-spacer { display: none; } @media (min-width: 761px) { #viper-actor-panel[data-size=collapsed] .va-foot [data-key=play-isolated] { display: none; } }
.va-body { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 12px 20px; display: flex; flex-direction: column; gap: 16px; }
.va-foot { flex-shrink: 0; display: flex; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--va-line); background: var(--vp-bg); }
.va-foot .va-spacer { flex: 1; }
.va-section { display: flex; flex-direction: column; gap: 9px; } .va-h { margin: 0; font: 700 15px/1.2 var(--vp-font-display); letter-spacing: .05em; }
.va-field { display: flex; flex-direction: column; gap: 5px; } .va-label { font-size: 13px; font-weight: 600; color: var(--vp-muted); } .va-hint { font-size: 13px; color: var(--va-muted); }
.va-row { display: flex; align-items: center; gap: 8px; } .va-row > .va-label { flex: 1; } .va-value { font-variant-numeric: tabular-nums; font-size: 13px; }
.va-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(98px, 1fr)); gap: 7px; max-height: 236px; overflow-y: auto; padding: 2px; }
.va-tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 74px; min-width: 0; padding: 8px 4px; border-radius: 11px; background: var(--va-card); border: 1px solid var(--va-line); font-size: 13px; }
.va-tile:hover { border-color: var(--va-line-2); } .va-tile.on { border-color: var(--vp-cyan); background: var(--va-soft); }
.va-tile > span:last-child { max-width: 100%; overflow: hidden; overflow-wrap: anywhere; line-height: 1.2; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; } .va-tile canvas { width: 32px; height: 32px; image-rendering: pixelated; border-radius: 4px; }
.va-note { padding: 9px 11px; border-radius: 10px; font-size: 13px; background: var(--vp-panel-3); border: 1px solid var(--va-line); color: var(--vp-muted); } .va-note.warn { background: color-mix(in srgb, var(--vp-amber) 10%, transparent); border-color: color-mix(in srgb, var(--vp-amber) 45%, transparent); color: var(--vp-amber); }
.va-preset { display: flex; align-items: center; gap: 11px; width: 100%; text-align: left; padding: 11px; border-radius: 12px; background: var(--va-card); border: 1px solid var(--va-line-2); }
.va-preset:hover { border-color: var(--vp-cyan); } .va-preset b { display: block; } .va-preset small { font-size: 13px; color: var(--va-muted); }
.va-card { border-radius: 12px; background: var(--va-card); border: 1px solid var(--va-line); } .va-card.now { border-color: var(--vp-green); box-shadow: 0 0 0 1px var(--vp-green); } .va-card.sel { border-color: var(--vp-cyan); }
.va-point-head { display: flex; align-items: center; gap: 9px; width: 100%; min-height: 48px; padding: 7px 10px; background: none; border: 0; text-align: left; } .va-point-head > div { flex: 1; min-width: 0; }
.va-point-head b, .va-point-head small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .va-point-head small { font-size: 13px; color: var(--va-muted); }
.va-num { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0; font-weight: 700; background: var(--vp-cyan); color: var(--vp-ink); } .va-num.pass { background: none; color: var(--vp-cyan); border: 2px solid var(--vp-cyan); } .va-num.place { background: var(--vp-amber); border-radius: 9px; } .va-num.bad { background: var(--vp-danger); color: var(--vp-text); }
.va-point-body { display: flex; flex-direction: column; gap: 9px; padding: 2px 10px 11px; }
.va-action { border-radius: 10px; background: var(--vp-bg); border: 1px solid var(--va-line); } .va-action.now { border-color: var(--vp-green); } .va-action.bad { border-color: color-mix(in srgb, var(--vp-amber) 60%, transparent); }
.va-action > .va-row { min-height: 40px; padding-left: 10px; gap: 2px; } .va-action > .va-row > button:first-child { flex: 1; min-width: 0; min-height: 40px; text-align: left; background: none; border: 0; padding: 4px 0; }
.va-action .va-btn.ghost { min-width: 32px; min-height: 36px; padding: 0 6px; } .va-fields { display: flex; flex-direction: column; gap: 9px; padding: 4px 10px 11px; }
.va-menu { display: flex; flex-direction: column; border-radius: 11px; border: 1px solid var(--va-line-2); background: var(--vp-bg); overflow: hidden; } .va-menu button { display: block; text-align: left; padding: 9px 12px; background: none; border: 0; border-bottom: 1px solid var(--va-line); } .va-menu button:last-child { border: 0; } .va-menu button:hover { background: var(--vp-panel-2); } .va-menu b { display: block; } .va-menu small { font-size: 13px; color: var(--va-muted); }
#viper-actor-overlay { position: fixed; inset: 0; z-index: 1100; pointer-events: none; overflow: hidden; font: 700 14px/1 var(--vp-font); }
.va-mark { position: absolute; left: 0; top: 0; min-width: 32px; height: 32px; padding: 0 9px; border-radius: 16px; border: 2px solid var(--vp-ink); background: var(--vp-cyan); color: var(--vp-ink); font: inherit; pointer-events: auto; cursor: grab; touch-action: none; box-shadow: 0 2px 10px color-mix(in srgb, var(--vp-ink) 55%, transparent); white-space: nowrap; }
.va-mark:hover { filter: brightness(1.15); } .va-mark:active { cursor: grabbing; } .va-mark:focus-visible { outline: 2px solid var(--vp-text); outline-offset: 2px; } .va-mark.sel { box-shadow: 0 0 0 3px var(--vp-text), 0 2px 12px color-mix(in srgb, var(--vp-ink) 60%, transparent); }
.va-mark.pass { background: var(--vp-panel-3); color: var(--vp-cyan); border-color: var(--vp-cyan); } .va-mark.place, .va-mark.use { background: var(--vp-amber); border-radius: 9px; } .va-mark.target { background: var(--vp-amber); opacity: .8; } .va-mark.target:is(:hover, :focus-visible) { opacity: 1; border-radius: 9px; z-index: 2; } .va-mark.target:is(:hover, :focus-visible)::after { content: attr(data-more); margin-left: 5px; } .va-mark.bad { background: var(--vp-danger); color: var(--vp-text); }
.va-mark.auto { min-width: 14px; width: 14px; height: 14px; padding: 0; border-radius: 50%; background: var(--vp-panel-3); border-color: var(--vp-cyan); }
.va-ghost-label { position: absolute; left: 0; top: 0; pointer-events: none; } .va-ghost-label.warn { background: var(--vp-danger); border-color: var(--vp-ink); color: var(--vp-text); text-shadow: 0 1px 0 var(--vp-ink); } .va-ghost-label[hidden] { display: none; }
.va-corners { padding-left: 14px; border-left: 2px dashed var(--vp-cyan); margin-left: 14px; }
.va-mark.insert { min-width: 28px; height: 28px; padding: 0; background: color-mix(in srgb, var(--vp-bg) 85%, transparent); color: var(--vp-text); border-color: color-mix(in srgb, var(--vp-text) 55%, transparent); cursor: pointer; }
.va-hintbar { position: fixed; z-index: 1300; top: 16px; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: stretch; gap: 8px; max-width: calc(100vw - 24px); padding: 8px 8px 8px 16px; font: 600 var(--vp-text-sm)/1.35 var(--vp-font); } .va-hintbar[hidden] { display: none; } .va-hintbar.warn { border-color: var(--vp-amber); background: color-mix(in srgb, var(--vp-amber) 14%, var(--vp-panel)); color: var(--vp-amber); }
.va-hint-top { display: flex; align-items: center; justify-content: space-between; gap: 14px; } .va-hint-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-right: 0; } .va-hint-controls > * { flex: 0 0 auto; white-space: nowrap; } .va-hint-controls select { width: auto; } .va-hint-controls[hidden] { display: none; }
.va-hint-controls .va-btn, .va-hint-controls select { color: var(--vp-text); min-height: 36px; white-space: nowrap; } .va-hint-controls .va-segmented { flex: 0 0 auto; } .va-hint-controls .va-segmented button { white-space: nowrap; font: inherit; font-weight: 600; padding: 0 12px; }
body.viper-actor-directing :is(#game-hud-layer, #viper-editor-quick, #inventory-container, #crosshair, #viper-gizmo-mode-badge) { visibility: hidden !important; }
@media (max-width: 760px) { .va-hint-controls { overflow-x: auto; } }
@media (max-width: 760px) { .va-hintbar { left: 8px; right: 8px; top: 8px; transform: none; max-width: none; font-size: 13px; } .va-hint-controls { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; } #viper-actor-panel[data-size=expanded] { width: 100%; max-height: 88vh; } #viper-actor-panel[data-size=collapsed] { width: 100%; bottom: 0; } #viper-actor-panel[data-size=collapsed] .va-head { height: 96px; } #viper-actor-panel[data-size=collapsed] .va-name { width: 35%; bottom: 8px; } #viper-actor-panel[data-size=collapsed] .va-collapse { width: 42%; bottom: 8px; } #viper-actor-panel[data-size=collapsed] .va-foot { flex-wrap: nowrap; } body.viper-actor-open #viper-editor-quick { right: 18px !important; } body.viper-actor-open #inventory-container { visibility: hidden; } #viper-actor-panel { background: var(--vp-bg); top: auto; left: 0; right: 0; bottom: 0; width: 100%; max-height: 58vh; border-radius: 16px 16px 0 0; } body.viper-actor-open #viper-gizmo-mode-badge { bottom: auto !important; top: 72px !important; } .va-head { height: 96px; } .va-status { top: 8px; } .va-body { padding-top: 10px; gap: 11px; } .va-segmented button { padding: 0 3px; font-size: 13px; } .va-foot { padding-bottom: max(10px, env(safe-area-inset-bottom)); } }
.va-tabs.vp-tabs { margin: 6px 8px; flex: none; overflow-x: auto; }
.va-tabs .vp-tab { flex: 1; padding-inline: 6px; font-size: var(--vp-text-md); }
.va-segmented.vp-tabs { gap: 3px; padding: 3px; overflow-x: auto; }
.va-segmented .vp-tab { flex: 1; padding: 0 6px; font-size: var(--vp-text-md); }
#viper-actor-panel button:not(.vp-btn, .vp-tab) {
  color: var(--vp-text);
  font-family: var(--vp-font);
  cursor: pointer;
}
#viper-actor-panel button:disabled { cursor: default; opacity: .45; }
#viper-actor-panel :is(.va-point-head, .va-tile, .va-preset):hover:not(:disabled) {
  background: var(--vp-surface-hover);
}
.va-btn.wide, .va-input, .va-field .vp-range { width: 100%; }
.va-input { min-width: 0; }
textarea.va-input { resize: vertical; min-height: 62px; }
.va-btn.on:not(.st-toggle) { border-color: var(--vp-cyan); background: var(--vp-panel-2); color: var(--vp-cyan); }
.va-row > .va-btn { min-width: 0; padding-inline: 7px; }
.va-head .va-btn { padding-inline: 6px; }
.va-foot { flex-wrap: wrap; }
.va-foot .va-btn { padding-inline: 8px; }
.va-body .va-btn { height: auto; min-height: 32px; white-space: normal; }
.va-body .va-section, .va-body > * { flex-shrink: 0; }
.va-card { box-shadow: inset 0 2px var(--vp-gloss); }
`;
