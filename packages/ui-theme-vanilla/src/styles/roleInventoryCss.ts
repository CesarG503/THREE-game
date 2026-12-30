export const ROLE_INVENTORY_CSS = `
.role-inventory {
  min-width: 0;
  color: var(--vp-text);
  font: var(--vp-text-sm)/1.4 var(--vp-font);
}
.role-inventory > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 8px;
  border-bottom: 2.5px solid color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 75%, rgba(255, 255, 255, 0.25));
}
.role-inventory > header .vp-config-group-head {
  flex: 1;
  margin: 0;
  padding-bottom: 0;
  border-bottom: none;
}
.role-inventory output {
  font-variant-numeric: tabular-nums;
  flex: none;
}
.role-inventory p,
.role-inventory small {
  display: block;
  margin: 0;
}
.role-kit-scroll {
  overflow-x: auto;
  overflow-y: hidden;
  padding: 2px 0;
}
.role-kit-slots {
  position: relative;
  margin: 0 auto;
  background: var(--vp-panel-3);
  border: 2.5px solid var(--vp-ink);
  border-radius: var(--vp-radius-md);
  box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.45);
}
.role-kit-slots .inventory-slot {
  cursor: pointer;
  min-height: 0 !important;
  user-select: none;
}
.role-kit-slots .inventory-slot > * { pointer-events: none; }
.role-kit-slots .inventory-slot:hover { border-color: var(--vp-amber); }
.role-kit-slots .inventory-slot:is(.receiving, :focus-visible) {
  outline: 2.5px solid var(--vp-cyan);
  outline-offset: 2px;
  background: var(--vp-panel-2);
}
.role-kit-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  flex-wrap: wrap;
}
.role-kit-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1 1 280px;
  min-width: 0;
  flex-wrap: wrap;
}
.role-kit-picker {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1 1 200px;
  min-width: 0;
  white-space: nowrap;
}
.role-kit-picker .vp-select {
  flex: 1;
  min-width: 0;
}
.role-kit-restock {
  --vp-item-accent: var(--vp-amber);
  flex: 0 1 auto;
  padding-block: 7px;
  font-size: var(--vp-text-sm);
}
#inventory-container .inventory-slot[draggable=true] { cursor: grab; }
#inventory-container .inventory-slot[draggable=true]:active { cursor: grabbing; }
`;
