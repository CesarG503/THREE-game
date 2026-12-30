export const LOGIC_CSS = `
.vp-logic {
  display: none;
  flex: 1;
  gap: 14px;
  min-height: 0;
  overflow: hidden;
  color: var(--vp-text);
  font: 600 13px/1.35 var(--vp-font);
}
.vp-logic > .vp-config-group { flex: 1 1 0; min-width: 0; min-height: 0; padding: 12px; }
.vp-logic .vp-config-group-head { margin: 0; }
.vp-logic-scroll {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 2px 5px 7px 2px;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--vp-surface-hover) var(--vp-panel-3);
  min-height: 0;
  flex: 1;
}
.vp-logic-scroll > * { flex-shrink: 0; min-width: 0; }
.vp-logic-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 10px;
  padding: 12px;
  text-align: center;
  color: var(--vp-muted);
}
.vp-logic-empty .vp-icon { color: var(--vp-item-accent); }
.vp-logic-tree .vp-lib-section { padding: 9px; }
.vp-logic-tree .vp-lib-summary { margin: 0; border: 0; padding: 2px; font-size: 13px; }
.vp-logic-tree details[open] > summary > .vp-icon { transform: rotate(90deg); }
.vp-logic-tree .vp-badge { margin-left: auto; }
.vp-logic-tree summary:focus-visible, .vp-logic-pick:focus-visible {
  outline: 2px solid var(--vp-accent);
  outline-offset: 2px;
}
.vp-logic-list { display: grid; gap: 7px; margin-top: 9px; }
.vp-logic-item {
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--vp-panel-3);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius);
  box-shadow: 0 2px var(--vp-ink);
  padding: 4px;
  min-width: 0;
}
.vp-logic-item:has(.vp-logic-pick:hover) { background: var(--vp-panel); }
.vp-logic-item:has([aria-pressed="true"]) {
  border-color: var(--vp-item-accent);
  background: color-mix(in srgb, var(--vp-item-accent) 14%, var(--vp-panel-3));
}
.vp-logic-pick {
  flex: 1;
  min-width: 0;
  text-align: left;
  color: inherit;
  font: inherit;
  overflow-wrap: anywhere;
  padding: 6px;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.vp-logic-inspector {
  --vp-item-accent: var(--vp-cyan);
  flex: 1.2;
  gap: 10px;
  padding: 12px;
  background: var(--vp-panel-3);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius);
  text-align: left;
  overflow-wrap: anywhere;
  container-type: inline-size;
}
.vp-logic-heading {
  display: flex;
  gap: 7px;
  align-items: center;
  font: 800 14px var(--vp-font-display);
  color: var(--vp-item-accent, var(--vp-cyan));
  border-bottom: 2px solid var(--vp-panel-2);
  padding-bottom: 7px;
}
.vp-logic-note { color: var(--vp-muted); font-size: 12px; }
.vp-logic-stack, .vp-logic-card { display: flex; flex-direction: column; gap: 9px; min-width: 0; }
.vp-logic-card { background: var(--vp-panel); padding: 9px; border: 2px solid var(--vp-ink); border-radius: var(--vp-radius-sm); }
.vp-logic-line, .vp-logic-field {
  display: flex;
  justify-content: space-between;
  gap: 7px;
  align-items: center;
  min-width: 0;
}
.vp-logic-line { flex-wrap: wrap; }
.vp-logic-line > .vp-input { width: 112px; }
.vp-logic-field > :is(.vp-input, .vp-select, .vp-range) { width: 53%; min-width: 0; flex: none; }
.vp-logic-field > .vp-input[type=number] { width: 90px; }
.vp-logic-inspector .vp-check-row { font-size: 13px; padding: 7px 10px; }
.vp-logic-inspector :is(.vp-select, .vp-input, .vp-btn) { max-width: 100%; min-width: 0; }
.vp-logic-inspector .vp-btn { white-space: normal; }
.vp-logic-inspector .vp-tabs { flex-wrap: wrap; }
.vp-logic-gallery { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; max-height: 120px; overflow: auto; }
.vp-logic-thumb { aspect-ratio: 1; background: center/cover no-repeat; border: 2px solid var(--vp-ink); border-radius: var(--vp-radius-sm); cursor: pointer; }
.vp-logic-thumb.is-selected { border-color: var(--vp-accent); }
@container (max-width: 320px) {
  .vp-logic-field:has(.vp-select, .vp-input[type=text], .vp-range) { flex-direction: column; align-items: stretch; }
  .vp-logic-field > :is(.vp-select, .vp-input[type=text], .vp-range) { width: 100%; }
}
@media (max-width: 720px) {
  .vp-logic { flex-direction: column; overflow-y: auto; }
  .vp-logic > .vp-config-group { flex: none; height: 56vh; }
}
`;
