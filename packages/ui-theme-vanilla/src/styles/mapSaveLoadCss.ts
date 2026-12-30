export const MAP_SAVE_LOAD_CSS = `
.vp-map-files {
  display: none;
  flex: 1;
  min-height: 0;
  gap: 16px;
  padding: 4px 8px 10px 4px;
  overflow: auto;
  flex-wrap: wrap;
  align-content: stretch;
  color: var(--vp-text);
  font: 600 13px/1.4 var(--vp-font);
  text-align: left;
  scrollbar-width: thin;
  scrollbar-color: var(--vp-panel-2) var(--vp-panel-3);
  overscroll-behavior: contain;
}
.vp-map-files [hidden], .vp-map-message:empty { display: none; }
.vp-map-files .vp-config-group { min-width: 0; }
.vp-map-files .vp-config-group-head { margin: 0; flex-wrap: wrap; }
.vp-map-tools, .vp-map-sharing { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.vp-map-tools { flex: 1 1 280px; gap: 16px; }
.vp-map-viewer { flex: 2 1 395px; }
.vp-map-viewer .vp-config-group-head .vp-check-row {
  margin-left: auto;
  text-transform: none;
  letter-spacing: normal;
  text-shadow: none;
}
.vp-map-message { font-size: 12px; color: var(--vp-muted); overflow-wrap: anywhere; }
.vp-map-message[data-tone=success] { color: var(--vp-green); }
.vp-map-message[data-tone=warning] { color: var(--vp-amber); }
.vp-map-message[data-tone=danger] { color: var(--vp-red); }
.vp-map-files .vp-btn { min-width: 0; white-space: normal; }
.vp-map-file {
  display: block;
  width: 100%;
  box-sizing: border-box;
  padding: 5px;
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius);
  background: var(--vp-panel-3);
  color: var(--vp-muted);
  font: inherit;
  text-overflow: ellipsis;
  cursor: pointer;
}
.vp-map-file::file-selector-button {
  background: var(--vp-item-accent);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  color: var(--vp-ink);
  box-shadow: 0 2px var(--vp-ink);
  font: 800 12px var(--vp-font-display);
  padding: 6px;
  margin-right: 8px;
  cursor: pointer;
}
.vp-map-file:hover::file-selector-button { filter: brightness(1.1); }
.vp-map-actions, .vp-map-clear, .vp-map-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9px;
}
.vp-map-actions .vp-btn { flex: 1 1 auto; }
.vp-map-filters { margin: 0; border: 0; padding: 0; min-width: 0; }
.vp-map-filters legend { color: var(--vp-muted); padding: 0 0 7px; }
.vp-map-files .vp-check-row { padding: 5px 9px; font-size: 12px; gap: 6px; }
.vp-map-clear { padding-top: 10px; border-top: 2px solid var(--vp-panel-3); }
.vp-map-clear .vp-select { min-width: 0; flex: 1 1 180px; }
.vp-map-editor {
  position: relative;
  flex: 1 0 clamp(205px, 32vh, 330px);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius);
  background: var(--vp-panel-3);
  overflow: hidden;
  --vp-gutter: 54px;
}
.vp-map-editor.is-editing, .vp-map-editor:focus-within { border-color: var(--vp-item-accent); }
.vp-map-lines, .vp-map-code {
  position: absolute;
  inset: 0 0 0 var(--vp-gutter);
  width: calc(100% - var(--vp-gutter));
  height: 100%;
  box-sizing: border-box;
  border: 0;
  margin: 0;
  padding: 12px;
  white-space: pre;
  font: 13px/20px ui-monospace, monospace;
  font-variant-ligatures: none;
  letter-spacing: normal;
  text-align: left;
  background: transparent;
  color: var(--vp-text);
  overflow: auto;
  resize: none;
  outline: none;
  scrollbar-width: thin;
  scrollbar-color: var(--vp-panel-2) var(--vp-panel-3);
  overscroll-behavior: contain;
}
.vp-map-lines {
  inset: 0 auto 0 0;
  width: var(--vp-gutter);
  text-align: right;
  background: var(--vp-panel);
  color: var(--vp-muted);
  user-select: none;
  padding: 12px 7px 30px 0;
  overflow: hidden;
}
.vp-map-editor.is-editing pre { overflow: hidden; pointer-events: none; }
.vp-map-editor textarea { color: transparent; caret-color: var(--vp-text); }
.vp-map-editor textarea::selection { background: var(--vp-panel-2); color: var(--vp-text); }
.vp-json-key { color: var(--vp-cyan); }
.vp-json-string { color: var(--vp-green); }
.vp-json-number { color: var(--vp-magenta); }
.vp-json-boolean { color: var(--vp-amber); }
.vp-json-null { color: var(--vp-red); }
`;
