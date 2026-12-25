import { el, ensureActorStyles } from "../actorUi";

const CSS_TEXT = `
#viper-actor-studio { --va-line: rgba(148,163,184,.16); --va-line-2: rgba(148,163,184,.32); --va-card: #111a26; --va-soft: color-mix(in srgb, var(--viper-accent) 15%, transparent); --va-muted: #a3b0c2;
	position: fixed; inset: 0; z-index: 1150; pointer-events: none; color: var(--viper-text); font: 14px/1.4 var(--viper-font-ui); }
#viper-actor-studio, #viper-actor-studio * { box-sizing: border-box; }
#viper-actor-studio button, #viper-actor-studio input, #viper-actor-studio select { font: inherit; color: inherit; } #viper-actor-studio button { cursor: pointer; } #viper-actor-studio button:disabled { opacity: .4; cursor: default; }
#viper-actor-studio :focus-visible { outline: 2px solid var(--viper-accent); outline-offset: 2px; }
#viper-actor-studio [hidden] { display: none !important; }
.vas-block { position: absolute; pointer-events: auto; background: rgba(9,13,20,.96); border: 0 solid var(--va-line-2); min-width: 0; min-height: 0; }
.vas-top { top: 0; left: 0; right: 0; height: 58px; display: flex; align-items: center; gap: 8px; padding: 0 12px; border-bottom-width: 1px; background: linear-gradient(180deg, #0e141e, #0a0e15); overflow-x: auto; scrollbar-width: none; }
.vas-side { top: 58px; left: 0; bottom: 0; width: 212px; border-right-width: 1px; display: flex; flex-direction: column; }
.vas-inspector { top: 58px; right: 0; bottom: 0; width: 340px; border-left-width: 1px; display: flex; flex-direction: column; }
.vas-bottom { left: 212px; right: 340px; bottom: 0; height: 150px; border-top-width: 1px; display: flex; flex-direction: column; }
#viper-actor-studio[data-left=off] .vas-side, #viper-actor-studio[data-right=off] .vas-inspector, #viper-actor-studio[data-bottom=off] .vas-sequence, #viper-actor-studio[data-actor=false] .vas-sequence { display: none; }
#viper-actor-studio[data-left=off] .vas-bottom { left: 0; } #viper-actor-studio[data-right=off] .vas-bottom { right: 0; } #viper-actor-studio[data-bottom=off] .vas-bottom, #viper-actor-studio[data-actor=false] .vas-bottom { height: 48px; } #viper-actor-studio:is([data-view=top], [data-view=pov]) .vas-cambar { display: none; }
.vas-brand { display: flex; align-items: center; gap: 9px; flex-shrink: 0; margin-right: 4px; } .vas-brand > span { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: var(--va-soft); color: var(--viper-accent); }
.vas-brand b { font: 700 14px/1.1 var(--viper-font-display); letter-spacing: .1em; text-transform: uppercase; white-space: nowrap; }
.vas-group { display: flex; gap: 2px; padding: 3px; border-radius: 11px; background: #0b121c; border: 1px solid var(--va-line); flex-shrink: 0; }
.vas-tool { display: inline-flex; align-items: center; gap: 6px; min-height: 34px; min-width: 34px; justify-content: center; padding: 0 9px; border: 0; border-radius: 8px; background: none; color: var(--va-muted) !important; font-weight: 600 !important; font-size: 13px !important; white-space: nowrap; }
.vas-tool:hover:not(:disabled) { color: var(--viper-text) !important; background: #17243a; } .vas-tool.on { color: var(--viper-text) !important; background: #22344d; box-shadow: inset 0 0 0 1px var(--viper-accent); }
.vas-spacer { flex: 1; }
.vas-save { display: flex; align-items: center; gap: 7px; font-size: 13px; color: #cbd5e1; white-space: nowrap; flex-shrink: 0; } .vas-save i { width: 8px; height: 8px; border-radius: 50%; background: #34d399; } .vas-save[data-state=dirty] i { background: #fbbf24; } .vas-save[data-state=error] { color: #fca5a5; } .vas-save[data-state=error] i { background: var(--viper-danger); }
.vas-top .va-btn { min-height: 38px; flex-shrink: 0; }
.vas-handle { position: absolute; pointer-events: auto; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; min-width: 34px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--va-line-2); background: rgba(9,13,20,.92); font-weight: 600 !important; font-size: 13px !important; } .vas-handle:hover { border-color: var(--viper-accent); }
.vas-handle.left { left: 220px; top: 66px; } #viper-actor-studio[data-left=off] .vas-handle.left { left: 8px; } .vas-handle.right { right: 348px; top: 66px; } #viper-actor-studio[data-right=off] .vas-handle.right { right: 8px; }
.vas-play { display: flex; align-items: center; gap: 7px; height: 47px; padding: 0 12px; flex-shrink: 0; } .vas-play .va-btn { min-height: 36px; }
.vas-state { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; font-size: 13px; } .vas-state i { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; background: #7d8ca1; } .vas-state span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vas-state[data-state=playing] i { background: #34d399; } .vas-state[data-state=paused] i, .vas-state[data-state=warn] i { background: #fbbf24; } .vas-state[data-state=warn] { color: #fde4a5; }
.vas-sequence { flex: 1; min-height: 0; border-top: 1px solid var(--va-line); overflow: hidden; }
.vas-cambar { position: absolute; pointer-events: auto; left: calc(var(--vas-left, 0px) + 12px); bottom: calc(var(--vas-bottom, 0px) + 12px); display: flex; align-items: center; gap: 10px; padding: 7px 12px; border-radius: 12px; background: rgba(9,13,20,.86); border: 1px solid var(--va-line-2); font-size: 13px; }
.vas-cambar input[type=range] { width: 96px; accent-color: var(--viper-accent); } .vas-cambar label { display: flex; align-items: center; gap: 7px; white-space: nowrap; } .vas-cambar output { min-width: 58px; font-variant-numeric: tabular-nums; } .vas-cambar .vas-times { min-width: 34px; } .vas-cambar input[type=checkbox] { width: 16px; height: 16px; accent-color: var(--viper-accent); }
.vas-cambar details { position: relative; } .vas-cambar summary { cursor: pointer; font-weight: 600; list-style: none; min-height: 28px; display: flex; align-items: center; gap: 6px; } .vas-more { position: absolute; bottom: 42px; left: -12px; display: flex; flex-direction: column; gap: 11px; padding: 13px; border-radius: 12px; background: #0b121c; border: 1px solid var(--va-line-2); }
.vas-guide { position: absolute; pointer-events: auto; top: 72px; left: calc((100vw + var(--vas-left, 0px) - var(--vas-right, 0px)) / 2); transform: translateX(-50%); width: min(520px, calc(100vw - var(--vas-left, 0px) - var(--vas-right, 0px) - 120px)); padding: 15px 17px; border-radius: 16px; background: rgba(9,13,20,.95); border: 1px solid var(--va-line-2); box-shadow: 0 18px 50px rgba(0,0,0,.5); }
.vas-guide h2 { margin: 0; flex: 1; font: 700 16px/1.2 var(--viper-font-display); letter-spacing: .04em; } .vas-guide dl { display: grid; grid-template-columns: auto 1fr; gap: 7px 14px; margin: 12px 0 0; } .vas-guide dt { font-weight: 700; } .vas-guide dd { margin: 0; color: #c5d0de; }
.vas-toast { position: absolute; pointer-events: auto; left: calc((100vw + var(--vas-left, 0px) - var(--vas-right, 0px)) / 2); bottom: calc(var(--vas-bottom, 0px) + 66px); transform: translateX(-50%); display: flex; align-items: center; gap: 12px; padding: 9px 10px 9px 15px; border-radius: 12px; background: #0b121c; border: 1px solid var(--va-line-2); box-shadow: 0 12px 34px rgba(0,0,0,.5); }
.vas-dialog-back { position: absolute; inset: 0; pointer-events: auto; display: grid; place-items: center; background: rgba(3,6,11,.62); } .vas-dialog { width: min(460px, calc(100vw - 32px)); padding: 19px; border-radius: 16px; background: #0d1420; border: 1px solid var(--va-line-2); } .vas-dialog h2 { margin: 0 0 8px; font: 700 18px/1.2 var(--viper-font-display); } .vas-dialog p { margin: 0 0 16px; color: #c5d0de; } .vas-dialog .va-row { flex-wrap: wrap; justify-content: flex-end; }
.vas-pad { position: absolute; pointer-events: auto; right: calc(var(--vas-right, 0px) + 12px); bottom: calc(var(--vas-bottom, 0px) + 12px); display: none; grid-template-columns: repeat(3, 44px); gap: 5px; } .vas-pad button { width: 44px; height: 44px; border-radius: 11px; border: 1px solid var(--va-line-2); background: rgba(9,13,20,.86); touch-action: none; } .vas-pad button:active { background: #22344d; }
.vas-list { display: flex; flex-direction: column; gap: 9px; min-height: 0; flex: 1; padding: 13px 10px; } .vas-list ul { list-style: none; margin: 0; padding: 0; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 5px; }
.vas-list > div:first-child { display: flex; flex-direction: column-reverse; gap: 7px; } .vas-list > div:first-child > span { color: var(--va-muted); font-size: 13px; white-space: nowrap; }
.vas-list { overflow-y: auto; } .vas-list > * { flex-shrink: 0; }
.vas-row { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; padding: 3px; border-radius: 11px; border: 1px solid transparent; background: var(--va-card); } .vas-row:hover { border-color: var(--va-line-2); } .vas-row.on { border-color: var(--viper-accent); background: var(--va-soft); }
.vas-row > button:not(.va-btn) { flex: 1 1 100%; display: flex; align-items: center; gap: 9px; min-height: 38px; min-width: 0; padding: 0 9px; border: 0; background: none; text-align: left; font-weight: 600; overflow-wrap: anywhere; } .vas-row > .va-btn { min-height: 34px; flex: 1; background: none; border-color: transparent; color: var(--va-muted); } .vas-row > .vas-badge { margin: 0 auto 4px 34px; flex-basis: auto; }
.vas-badge { font-size: 12px; padding: 2px 8px; border-radius: 99px; background: rgba(52,211,153,.16); color: #6ee7b7; white-space: nowrap; }
#viper-actor-studio #viper-actor-panel { position: static; flex: 1; width: 100%; max-height: none; min-height: 0; border: 0; border-radius: 0; box-shadow: none; background: none; }
#viper-actor-studio #viper-actor-panel .va-head { height: 124px; } #viper-actor-studio #viper-actor-panel .va-name { width: 138px; } #viper-actor-studio #viper-actor-panel .va-grid { max-height: none; } #viper-actor-studio #viper-actor-panel :is(.va-expand, .va-collapse, .va-close, .va-foot, .va-status, .va-studio) { display: none; }
#viper-actor-studio #viper-actor-panel .va-tabs { display: grid; grid-template-columns: repeat(4, auto); gap: 0; padding: 4px 6px 0; } #viper-actor-studio #viper-actor-panel .va-tabs button { height: 46px; padding: 0 2px; font-size: 13px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
#viper-actor-studio #viper-actor-panel .va-point-head :is(b, small) { white-space: normal; overflow-wrap: anywhere; }
.vas-empty { margin: auto; padding: 24px; text-align: center; color: var(--va-muted); } #viper-actor-panel.open ~ .vas-empty { display: none; }
body.viper-actor-studio-open :is(#game-hud-layer, #viper-editor-quick, #inventory-container, #crosshair, #viper-gizmo-mode-badge, #chat-hint, #chat-container, #editor-explorer, #aerial-grid-status) { visibility: hidden !important; }
body:is(.viper-actor-picking, .viper-actor-shot) .vas-guide { display: none; }
body.viper-actor-studio-open .vat-bubble { z-index: 1120; }
body.viper-actor-studio-open .vat-dialog { z-index: 1140; left: calc((100vw + var(--vas-left, 0px) - var(--vas-right, 0px)) / 2); bottom: calc(var(--vas-bottom, 0px) + 64px); max-width: calc(100vw - var(--vas-left, 0px) - var(--vas-right, 0px) - 24px); } body.viper-actor-studio-open .vat-dialog.vat-menu { bottom: auto; }
body.viper-actor-studio-open .va-hintbar { top: 68px; left: calc((100vw + var(--vas-left, 0px) - var(--vas-right, 0px)) / 2); max-width: calc(100vw - var(--vas-left, 0px) - var(--vas-right, 0px) - 110px); }
@media (max-width: 1720px) { .vas-brand b { display: none; } .vas-group:nth-of-type(4) .vas-tool.short span:not(.va-icon) { display: none; } }
@media (max-width: 1500px) { .vas-tool.short span:not(.va-icon) { display: none; } }
@media (max-width: 1440px) { .vas-side { width: 196px; } .vas-bottom { left: 196px; right: 336px; } .vas-inspector { width: 336px; } .vas-handle.left { left: 204px; } .vas-handle.right { right: 344px; } }
@media (max-width: 1240px) { .vas-tool span:not(.va-icon), .vas-save span { display: none; } }
@media (max-width: 900px), (pointer: coarse) { .vas-pad { display: grid; } }
@media (max-width: 900px) { .vas-side, .vas-inspector { width: min(360px, 100vw); z-index: 2; } .vas-bottom { left: 0 !important; right: 0 !important; } .vas-handle.left { left: 8px !important; } .vas-handle.right { right: 8px !important; } #viper-actor-studio:not([data-left=off]) .vas-handle.left, #viper-actor-studio:not([data-right=off]) .vas-handle.right { z-index: 3; top: auto; bottom: 8px; } .vas-cambar { display: none; } .vas-guide { width: calc(100vw - 24px); left: 50%; z-index: 4; } .vas-brand b { display: none; } .vas-top > .va-btn { position: sticky; right: 0; z-index: 1; } .vas-top > .va-btn.primary { right: 88px; } }
@media (max-width: 560px) { .vas-top > .va-btn { font-size: 0 !important; gap: 0; width: 42px; padding: 0; justify-content: center; } .vas-top > .va-btn.primary { right: 50px; } }
`;

export function ensureActorStudioStyles() {
	ensureActorStyles();
	if (!document.getElementById("viper-actor-studio-style")) document.head.append(el("style", { attrs: { id: "viper-actor-studio-style" } }, CSS_TEXT));
}
