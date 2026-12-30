export const BIOME_PANEL_CSS = `
.biome-panel {
  display: grid;
  gap: 10px;
  font: var(--vp-text-sm)/1.45 var(--vp-font);
  color: var(--vp-text);
  container-type: inline-size;
  --vp-item-accent: var(--vp-cyan);
}
.biome-heading {
  display: grid;
  gap: 3px;
  padding: 11px 14px;
  border-left: 5px solid var(--vp-cyan);
}
.biome-heading:hover { transform: none; }
.biome-heading strong {
  font-family: var(--vp-font-display);
  font-size: 15px;
  font-weight: 900;
}
.biome-panel small {
  line-height: 1.45;
  grid-column: 1 / -1;
  font-variant-numeric: tabular-nums;
}
.biome-tabs {
  display: grid;
  gap: 5px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.biome-tabs .vp-tab {
  height: 30px;
  padding: 0 6px;
  font-size: var(--vp-text-sm);
}
.biome-grid,
.biome-modes {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.biome-choice {
  padding: 7px 10px;
  font-size: var(--vp-text-sm);
}
.biome-select-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.biome-select-row .vp-select {
  width: 110px;
  flex: 0 0 auto;
}
.biome-range {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 6px;
  padding: 9px 10px;
  background: var(--vp-panel-3);
}
.biome-range:hover { transform: none; }
.biome-range .vp-field-label {
  font-family: var(--vp-font);
  font-size: var(--vp-text-xs);
  text-transform: none;
  letter-spacing: normal;
  color: var(--vp-text);
}
.biome-range output {
  color: var(--vp-item-accent, var(--vp-cyan));
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-xs);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.biome-range .vp-range {
  grid-column: 1 / -1;
  width: 100%;
  min-width: 0;
  margin: 0;
}
.biome-fold {
  display: block;
  padding: 8px 10px;
  background: var(--vp-panel);
}
.biome-fold:hover { transform: none; }
.biome-fold > summary {
  cursor: pointer;
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-sm);
  font-weight: 800;
  color: var(--vp-text);
  padding: 2px 0;
  list-style-position: inside;
}
.biome-fold > .biome-grid {
  padding-top: 8px;
}
.biome-ratio {
  display: flex;
  height: 12px;
  background: var(--vp-panel-3);
  border: 2px solid var(--vp-ink);
  overflow: hidden;
  border-radius: var(--vp-radius-pill);
}
.biome-mode-btn {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  padding: 9px 10px;
  text-align: left;
  height: auto;
}
.biome-mode-btn svg {
  stroke: currentColor;
  fill: none;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  width: 20px;
  height: 20px;
  flex: none;
}
.impact-controls {
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-sm);
  background: var(--vp-panel-2);
}

.impact-controls[hidden] { display: none; }
.impact-controls .impact-curve {
  height: 19px;
  background: linear-gradient(100deg, var(--vp-cyan), var(--vp-green) 55%, transparent);
}

.impact-controls .biome-modes { margin: 8px 0; }

@container (max-width: 340px) {
  .biome-grid { grid-template-columns: 1fr; }
}
@container (min-width: 680px) {
  .biome-modes { grid-template-columns: repeat(5, minmax(0, 1fr)); }
  .biome-mode-btn {
    flex-direction: column;
    justify-content: center;
    text-align: center;
  }
  .biome-mode-btn svg { width: 24px; height: 24px; }
}
`;
