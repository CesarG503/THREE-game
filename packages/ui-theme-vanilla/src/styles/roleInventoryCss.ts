export const ROLE_INVENTORY_CSS = `
.role-inventory {
  grid-column: 1 / -1;
  min-width: 0;
  padding: 18px 0 12px;
  border-top: 1px solid var(--vp-surface-hover);
  color: var(--vp-text);
  font: 14px/1.4 var(--vp-font);
}
.role-inventory header, .role-kit-actions, .role-inventory label {
  display: flex;
  align-items: center;
  gap: 10px;
}
.role-inventory header {justify-content: space-between}
.role-inventory h4 {margin: 0; color: var(--vp-text); font-size: 16px}
.role-inventory output {color: var(--vp-muted); font-variant-numeric: tabular-nums}
.role-inventory p, .role-inventory small {display: block; color: var(--vp-muted); margin: 6px 0 0}
.role-kit-scroll {overflow: auto; padding: 10px 0}
.role-kit-slots {
  position: relative;

  background: rgba(0,0,0,.5);
  border: 1px solid rgba(255,255,255,.1);
  border-radius: 12px;
}
.role-kit-slots {margin: 0 auto}
.role-kit-slots .inventory-slot {cursor: pointer; min-height: 0 !important; user-select: none}
.role-kit-slots .inventory-slot > * {pointer-events: none}
.role-kit-slots .inventory-slot:hover {border-color: var(--vp-muted)}
.role-kit-slots .inventory-slot:is(.receiving,:focus-visible) {
  outline: 2px solid var(--vp-cyan);
  outline-offset: 2px;
  background: var(--vp-panel);
}
.role-kit-actions label {flex: 1; min-width: 0; white-space: nowrap}
.role-kit-actions select {flex: 1; min-width: 0}
.role-kit-actions button:disabled {opacity: .45; cursor: default}
.role-kit-restock {margin-top: 12px; cursor: pointer}
.role-kit-restock input {accent-color: #9ac7f7; margin: 0}
#inventory-container .inventory-slot[draggable=true] {cursor: grab}
#inventory-container .inventory-slot[draggable=true]:active {cursor: grabbing}
`;
