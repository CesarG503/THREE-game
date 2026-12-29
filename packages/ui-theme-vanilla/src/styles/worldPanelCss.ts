export const WORLD_PANEL_CSS = `
.terrain-world-options {
  display: grid;
  gap: 10px;
  padding: 10px;
  background: var(--vp-bg);
  border: 1px solid var(--vp-panel-2);
  border-radius: 8px;
  color: var(--vp-text);
  font: 13px/1.4 system-ui;
  min-width: 0;
}
.terrain-world-options > label:first-child,
.terrain-world-options strong {
  color: #81e2bc;
  font-weight: 650;
}
.terrain-world-options label,
.terrain-world-options .region-list > div {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.terrain-world-options input {
  accent-color: var(--region, #77dcb2);
  margin: 0;
  cursor: pointer;
}
.terrain-world-options input[type='range'] {
  flex: 1;
  min-width: 30px;
}
.terrain-world-options output {
  min-width: 48px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.terrain-world-options p {
  color: var(--vp-muted);
  margin: 0;
  font-size: 12px;
}
.terrain-world-options .region-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 184px), 1fr));
  gap: 4px;
}
.terrain-world-options .region-list > div {
  background: var(--vp-panel-3);
  padding: 5px 7px;
  border-radius: 4px;
  border-left: 3px solid var(--region);
  justify-content: space-between;
  min-height: 29px;
  font-size: 12px;
}
.terrain-world-options .region-list > div:not(:has(:checked)) {
  opacity: 0.68;
}
.terrain-world-options :is(button, select, input[type='number']) {
  border: 1px solid var(--vp-surface-hover);
  background: var(--vp-bg);
  border-radius: 5px;
  color: var(--vp-text);
  padding: 5px;
  font: inherit;
}
.terrain-world-options input[type='number'] {
  width: 46px;
  max-width: 30%;
  padding: 3px;
}
.terrain-world-options select {
  margin-left: auto;
  max-width: 55%;
}
.terrain-world-options .world-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.terrain-world-options button {
  flex: auto;
  cursor: pointer;
}
.terrain-world-options button:last-child {
  background: #206647;
}
.terrain-world-options button:hover {
  border-color: #83dbae;
}
`;
