export const WORLD_PANEL_CSS = `
.terrain-world-options {
  --vp-item-accent: var(--vp-green);
  display: grid;
  gap: 10px;
  padding: 12px;
  border-top: 4px solid var(--vp-green);
  color: var(--vp-text);
  font: var(--vp-text-sm)/1.4 var(--vp-font);
  min-width: 0;
}
.terrain-world-options:hover { transform: none; }
.terrain-world-options p { margin: 0; }
.world-desert-title {
  color: var(--vp-amber);
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-sm);
  font-weight: 900;
  padding-top: 6px;
  border-top: 2px solid color-mix(in srgb, var(--vp-border) 60%, transparent);
}
.world-range-row,
.world-brush-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.world-range-row .vp-field-label,
.world-brush-row .vp-field-label {
  flex: 0 0 auto;
  font-family: var(--vp-font);
  font-size: var(--vp-text-xs);
  text-transform: none;
  letter-spacing: normal;
  color: var(--vp-text);
}
.world-range-row .vp-range {
  flex: 1;
  min-width: 40px;
  margin: 0;
}
.world-range-row output {
  min-width: 48px;
  text-align: right;
  color: var(--vp-green);
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-xs);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.world-brush-row .vp-select {
  margin-left: auto;
  max-width: 58%;
  flex: 0 1 220px;
}
.region-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
  gap: 6px;
}
.region-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 9px;
  background: var(--vp-panel-3);
  border-left: 5px solid var(--region, var(--vp-green));
  --vp-item-accent: var(--region, var(--vp-green));
  min-height: 36px;
}
.region-chip:hover { transform: none; }
.region-chip:not(:has(:checked)) { opacity: 0.65; }
.region-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
  font-size: var(--vp-text-xs);
  font-weight: 700;
  cursor: pointer;
}
.region-chip .vp-input {
  width: 56px;
  height: 28px;
  padding: 2px 6px;
  text-align: right;
  flex: none;
}
.world-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.world-actions .vp-btn {
  flex: 1 1 auto;
}
`;
