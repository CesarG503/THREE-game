export const RANDOM_AREA_PANEL_CSS = `
.random-area {
  --accent:#5ce1c0;
  display:grid;
  grid-template-columns:minmax(0,1fr);
  gap:9px;
  padding:12px;
  border:1px solid var(--vp-surface-hover);
  border-radius:9px;
  background:var(--vp-bg);
  color:var(--vp-text);
  font:12px/1.45 var(--vp-font);
}
.random-area strong {color:var(--accent);font-size:11px;letter-spacing:1px;text-transform:uppercase}
.random-area small {color:var(--vp-muted);font-size:11px}
.random-area label,.random-area .mf-picker>button {display:flex;align-items:center;gap:7px}
.random-area label {cursor:pointer}
.random-area input:not([type=checkbox]),.random-area select,.random-area .mf-picker>button {
  background:var(--vp-bg);color:var(--vp-text);border:1px solid var(--vp-surface-hover);border-radius:6px;
  padding:7px;min-width:0;width:100%;box-sizing:border-box;font:inherit
}
.random-area input[type=checkbox] {width:15px;height:15px;margin:0;accent-color:var(--accent);flex:none}
.random-area input[type=number] {width:70px;margin-left:auto}
.random-area :disabled {opacity:.48}
.random-area .mf-picker>button,.random-area .mf-sources button {cursor:pointer;color:var(--accent)}
.random-area .mf-sources button:hover {background:var(--vp-panel-2)}
`;
