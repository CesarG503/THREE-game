/** Studio controls over the viewport. These use the service theme, including in Observer. */
export const EDITOR_OVERLAY_CSS = `
#viper-editor-quick, #viper-editor-tool-strip, #viper-editor-view-bar, .vp-prefab-bar {
  position: fixed;
  display: flex;
  align-items: center;
  gap: 8px;
}
#viper-editor-quick {
  z-index: 990;
  right: 16px;
  top: 14px;
  max-width: calc(100vw - 32px);
  padding: 2px 3px 6px;
  overflow-x: auto;
  scrollbar-width: thin;
  pointer-events: none;
}
#viper-editor-quick .vp-btn { flex: none; pointer-events: auto; white-space: nowrap; }
#viper-editor-tool-strip {
  z-index: 991;
  top: 76px;
  flex-direction: column;
  max-height: calc(100dvh - 92px);
  overflow-y: auto;
  padding: 6px;
  gap: 5px;
}
#viper-editor-tool-strip .vp-btn { flex: none; width: 36px; height: 36px; }
#viper-editor-tool-strip .vp-btn:nth-child(3) { margin-top: 6px; }
#viper-editor-quick [aria-pressed=true], #viper-editor-tool-strip [aria-pressed=true],
#viper-observer-view .ob-list [aria-pressed=true], .viper-flight-pad [data-down=true] {
  color: var(--vp-ink);
  background: var(--vp-cyan);
  border-color: var(--vp-ink);
}
#aerial-grid-status, #viper-gizmo-mode-badge {
  position: fixed;
  pointer-events: none;
  padding: 6px 14px;
  background: var(--vp-panel);
  color: var(--vp-cyan);
  box-shadow: inset 0 2px 0 var(--vp-gloss), var(--vp-shadow-card);
}
#aerial-grid-status { top: 16px; left: 12px; z-index: 980; }
#viper-gizmo-mode-badge { bottom: 24px; left: 50%; transform: translateX(-50%); z-index: 9999; transition: opacity .2s; }
#viper-editor-view-bar, .vp-prefab-bar {
  left: 50%;
  transform: translateX(-50%);
  padding: 8px 12px;
  font-size: var(--vp-text-sm);
  font-weight: 600;
  justify-content: center;
  max-width: min(760px, 92vw);
}
#viper-editor-view-bar { top: 72px; z-index: 985; width: max-content; max-width: calc(100vw - 270px); }
.vp-prefab-bar { z-index: 10000; bottom: 90px; flex-wrap: wrap; width: max-content; }
.vp-prefab-label, .vp-prefab-warning { flex-basis: 100%; text-align: center; }
.vp-prefab-label { font-weight: 600; }
.vp-prefab-warning { color: var(--vp-amber); }
.vp-prefab-edit-label { padding: 0 6px; }
.vp-prefab-edit-hint { display: block; color: var(--vp-muted); font-size: var(--vp-text-xs); }
#viper-prefab-editing { z-index: 9000; bottom: auto; top: 74px; }
body.viper-prefab-editing #viper-editor-view-bar { display: none; }
body.viper-editor-view :is(#inventory-container,#crosshair,#game-hud-layer,#vp-hud-stage) { visibility: hidden !important; }
.vsg { position: fixed; right: 16px; top: 74px; z-index: 985; width: 110px; padding: 6px; text-align: center; }
.vsg > svg { display: block; width: 88px; height: 88px; margin: auto; overflow: visible; }
.vsg [role=button] { cursor: pointer; }
.vsg [role=button]:focus-visible circle { stroke: var(--vp-text); stroke-width: 2; }
.vsg .vp-btn { width: 100%; }
.vsg [role=menu] { position: absolute; right: 0; top: 100%; z-index: 2; min-width: 155px; padding: 5px; }
.vsg [role=menuitemradio] { justify-content: flex-start; }
.vsg [aria-checked=true] { color: var(--vp-cyan); }

body.viper-observer :is(#editor-hierarchy-explorer,#viper-editor-quick,#viper-editor-tool-strip,#inventory-container,#crosshair,#chat-hint,#chat-container,#chat-messages,#chat-input-container,#chat-input,#game-hud-layer,#vp-hud-stage,#viper-gizmo-mode-badge,#aerial-grid-status,.vat-prompt) { display: none !important; }
#viper-observer-view {
  position: fixed;
  inset: 0;
  z-index: 1200;
  pointer-events: none;
  color: var(--vp-text);
  font: 600 var(--vp-text-sm)/1.35 var(--vp-font);
}
#viper-observer-view.small {
  inset: auto 16px 16px auto;
  width: min(max(34vw, 270px), 420px, calc(100vw - 32px));
  aspect-ratio: 16/9;
  border-radius: var(--vp-radius);
  box-shadow: 0 0 0 3px var(--vp-ink), var(--vp-shadow-card);
}
#viper-observer-view [hidden], #viper-observer-view.small .ob-full,
#viper-observer-view:not(.small) .ob-small, .viper-flight-pad[hidden] { display: none !important; }
.ob-bar {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 2px 3px 7px;
  overflow-x: auto;
  scrollbar-width: thin;
  pointer-events: auto;
}
.ob-bar > * { flex: none; white-space: nowrap; }
.ob-bar a { text-decoration: none; }
.ob-status {
  padding: 9px 14px;
  margin-right: auto;
  max-width: 30vw;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--vp-cyan);
}
.ob-column {
  position: absolute;
  top: 76px;
  left: 14px;
  width: min(240px, 46vw);
  max-height: calc(100dvh - 218px);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow: auto;
  pointer-events: auto;
}
.ob-column > * { flex-shrink: 0; }
.ob-column .ob-list { flex-shrink: 1; min-height: 50px; }
.ob-column small, .ob-list p { color: var(--vp-muted); font-size: var(--vp-text-xs); margin: 0; }
.ob-list { overflow: auto; display: grid; gap: 4px; padding: 2px; }
.ob-list .vp-btn { justify-content: flex-start; text-align: left; white-space: normal; overflow-wrap: anywhere; }
.ob-column .vp-check-row { border-top: 1px solid var(--vp-border); padding-top: 9px; }
.ob-pad { position: absolute; bottom: 16px; left: 14px; }
.viper-flight-pad {
  display: grid;
  grid-template-columns: repeat(3, 44px) auto;
  gap: 5px;
  padding: 7px;
  pointer-events: auto;
}
.viper-flight-pad .vp-btn { min-height: 42px; gap: 2px; padding: 0 5px; touch-action: none; }
.viper-flight-pad button:first-child { grid-column: 2; }
.viper-flight-pad button:nth-child(2) { grid-area: 2 / 1; }
.viper-flight-pad button:nth-child(3) { grid-area: 2 / 2; }
.viper-flight-pad button:nth-child(4) { grid-area: 2 / 3; }
.viper-flight-pad button:nth-child(5) { grid-area: 1 / 4; }
.viper-flight-pad button:nth-child(6) { grid-area: 2 / 4; }
.ob-cross, .ob-coach, .ob-flight-line { position: absolute; left: 50%; transform: translateX(-50%); }
.ob-cross { top: 50%; transform: translate(-50%,-50%); font-size: 24px; text-shadow: 0 1px 3px var(--vp-ink); }
.ob-coach, .ob-flight-line { bottom: 24px; padding: 9px 15px; text-align: center; max-width: calc(100% - 550px); }
.ob-flight-line { bottom: 90px; }
@media (prefers-reduced-motion:no-preference) {
  @keyframes ob-pulse { 50% { border-color: var(--vp-cyan); } }
  .ob-pulse { animation: ob-pulse 1.3s infinite; }
}
@media (max-width: 900px) {
  #viper-editor-quick { left: 6px; right: 6px; max-width: none; pointer-events: auto; }
  #viper-editor-view-bar { top: auto; bottom: 16px; max-width: 90vw; flex-wrap: wrap; text-align: center; }
  .ob-coach, .ob-flight-line { right: 12px; left: 280px; transform: none; max-width: none; }
  #viper-editor-quick { justify-content: safe flex-end; gap: 6px; }
  #viper-editor-quick .vp-btn { width: 40px; height: 40px; padding: 0; }
  #viper-editor-quick .vp-btn > span:not(.vp-icon) { display: none; }
  .ob-column { padding: 8px; }
  .ob-column small { display: none; }
}
@media (max-width: 600px) {
  .ob-bar { left: 5px; right: 5px; gap: 4px; }
  .ob-bar .ob-status { min-width: 0; flex-shrink: 1; padding-inline: 6px; }
  .ob-bar .vp-btn { min-width: 36px; min-height: 38px; }
  .ob-bar .ob-full.vp-btn span:not(.vp-icon) { display: none; }
  .ob-bar .vp-btn { padding-inline: 8px; }
  .ob-column { width: min(220px, 68vw); max-height: calc(100dvh - 300px); }
  .ob-coach, .ob-flight-line { left: 12px; bottom: 135px; }
  .ob-flight-line { bottom: 197px; }
}
@media (max-height: 500px) {
  .ob-column { width: min(230px, 42vw); top: 68px; max-height: calc(100dvh - 76px); }
  .ob-pad { left: auto; right: 12px; bottom: 12px; }
  .ob-coach, .ob-flight-line { left: auto; bottom: 134px; right: 12px; width: 40vw; transform: none; max-width: none; }
  .ob-flight-line { bottom: 202px; }
}
`;
