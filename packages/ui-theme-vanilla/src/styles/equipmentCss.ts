export const EQUIPMENT_CSS = `
.vp-equipment {
  display: none;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  min-width: 0;
  text-align: left;
  container-type: inline-size;
}
.vp-equipment, .vp-shot-panel, .vp-shot-field {
  font: 600 13px/1.35 var(--vp-font);
  color: var(--vp-text);
}
.vp-equipment .vp-config-group { min-width: 0; padding: 12px; }
.vp-equipment .vp-config-group-head { margin: 0; }
.vp-equipment-row, .vp-equipment-mix > div, .vp-shot-field, .vp-shot-bar, .vp-shot-preview {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.vp-equipment-row, .vp-shot-field {
  justify-content: space-between;
  overflow-wrap: anywhere;
}
.vp-equipment-row.vp-check-row { padding: 7px 9px; font-size: 13px; }
.vp-equipment-row .vp-check { order: 1; flex: none; }
.vp-equipment-row .vp-select { width: 54%; min-width: 0; flex: none; }
.vp-equipment-row .vp-input, .vp-equipment-mix .vp-input, .vp-shot-field .vp-input {
  width: 82px;
  flex: none;
  text-align: center;
}
.vp-equipment-mix > div + div { margin-top: 6px; }
.vp-equipment-mix .vp-range { min-width: 0; flex: 1; }
.vp-equipment-mix .vp-range[hidden] { display: none; }
.vp-equipment-mix .vp-range[hidden] + .vp-input { width: 100%; }
.vp-equipment-mix .vp-btn, .vp-shot-bar .vp-btn { flex: none; }
@container (max-width: 340px) {
  .vp-equipment-row:has(.vp-select) { flex-direction: column; align-items: stretch; gap: 4px; }
  .vp-equipment-row .vp-select { width: 100%; }
}
.vp-shot-panel {
  background: var(--vp-panel-3);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius);
  padding: 10px;
  margin: 6px 0;
  text-align: left;
}
.vp-shot-summary, .vp-shot-heading {
  font-weight: 800;
  color: var(--vp-item-accent, var(--vp-accent));
}
.vp-shot-summary { cursor: pointer; }
.vp-shot-heading { border-top: 2px solid var(--vp-panel-2); padding-top: 10px; }
.vp-shot-field, .vp-shot-bar { margin: 9px 0; font-size: 12px; }
.vp-shot-field .vp-range { width: 34%; min-width: 0; margin-left: auto; }
.vp-shot-field .vp-color { width: 58px; }
.vp-shot-bar .vp-select { flex: 1; min-width: 0; }
.vp-shot-value { min-width: 42px; text-align: right; color: var(--vp-cyan); font-variant-numeric: tabular-nums; }
.vp-shot-hint { font-size: 11px; line-height: 1.45; color: var(--vp-muted); }
.vp-shot-preview { padding: 6px; background: var(--vp-panel); border-radius: var(--vp-radius-sm); font-size: 11px; }
.vp-shot-sample { width: 66px; height: 66px; border-radius: var(--vp-radius-xs); background: var(--vp-panel-3); }
.vp-shot-ring {
  flex: none;
  width: 60px;
  height: 60px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 2px solid var(--vp-amber);
  background: color-mix(in srgb, var(--vp-amber) 25%, transparent);
}
.vp-shot-ring.has-falloff {
  background: radial-gradient(color-mix(in srgb, var(--vp-amber) 65%, transparent), transparent 70%);
}
`;
