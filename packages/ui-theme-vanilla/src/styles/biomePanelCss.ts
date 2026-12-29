export const BIOME_PANEL_CSS = `
.biome-panel {
  font-size: 13px;
  color: var(--vp-text);
  container-type: inline-size;
  accent-color: #68ddc4;
}
.biome-panel .biome-heading {
  display: grid;
  gap: 5px;
  background: linear-gradient(105deg, var(--vp-panel-2), var(--vp-panel));
  border-radius: 8px;
  padding: 12px;
  border-left: 3px solid #6dddc8;
}
.biome-panel small {
  color: var(--vp-muted);
  font-size: 12px;
  line-height: 1.5;
  grid-column: 1 / -1;
  font-variant-numeric: tabular-nums;
}
.biome-panel .biome-tabs,
.biome-panel .biome-grid,
.biome-panel .biome-modes {
  display: grid;
  gap: 6px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.biome-panel .biome-tabs {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.biome-panel .biome-tabs button {
  font-weight: 600;
}
.biome-panel button,
.biome-panel select {
  font: inherit;
  min-width: 0;
  background: var(--vp-panel-3);
  color: var(--vp-muted);
  border: 1px solid var(--vp-surface-hover);
  border-radius: 6px;
  padding: 7px 5px;
  white-space: normal;
  cursor: pointer;
}
.biome-panel button:hover {
  border-color: #76bfbf;
  color: white;
}
.biome-panel button[aria-pressed='true'] {
  background: var(--vp-panel);
  color: #95f7d7;
  border-color: #49bc9c;
}
.biome-panel .biome-choice {
  display: flex;
  gap: 6px;
  justify-content: space-between;
  align-items: center;
  padding: 5px 0;
}
.biome-panel .biome-range {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px;
  padding: 8px;
  border-radius: 6px;
  background: var(--vp-bg);
}
.biome-panel .biome-range output {
  color: #77e8c9;
  font-variant-numeric: tabular-nums;
}
.biome-panel .biome-range input {
  grid-column: 1/-1;
  width: 100%;
  min-width: 0;
  margin: 0;
  cursor: pointer;
}
.biome-panel summary {
  cursor: pointer;
  color: var(--vp-muted);
  padding: 7px 0;
}
@container (max-width: 340px) {
  .biome-panel .biome-grid {
    grid-template-columns: 1fr;
  }
}

.biome-panel .biome-ratio {
  display: flex;
  height: 10px;
  background: var(--vp-bg);
  overflow: hidden;
  border-radius: 6px;
}
.biome-panel .biome-modes button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px;
  text-align: left;
}
.biome-panel .biome-modes svg {
  stroke: currentColor;
  fill: none;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  width: 22px;
  height: 22px;
  flex: none;
  color: #8fc1e1;
}
.biome-panel .biome-modes button:nth-child(2) svg,
.biome-panel .biome-modes button:nth-child(9) svg {
  color: #f9ca82;
}
.biome-panel .biome-modes button:nth-child(10) svg {
  color: #f29974;
}
.biome-panel .biome-modes button[aria-pressed='true'] svg {
  color: #89f8dc;
}
@container (min-width: 680px) {
  .biome-panel .biome-modes {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
  .biome-panel .biome-modes button {
    flex-direction: column;
    text-align: center;
  }
  .biome-panel .biome-modes svg {
    width: 26px;
    height: 26px;
  }
}
`;
