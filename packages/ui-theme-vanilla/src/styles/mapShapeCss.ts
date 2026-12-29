export const MAP_SHAPE_CSS = `
.vp-modal.vp-map-shape {
  width: min(1440px, 100%);
  height: 92dvh;
  max-height: 100%;
}
.vp-map-shape .vp-modal-body { display: flex; padding: 0; overflow: hidden; }
.map-shape-editor-main {
  display: grid;
  grid-template-columns: minmax(0, 1fr) min(360px, 48%);
  width: 100%;
  font-size: 13px;
}
.map-shape-editor-canvas { overflow: hidden; background: var(--vp-bg); cursor: crosshair; }
.map-shape-editor-canvas canvas { display: block; }
.map-shape-editor-sidebar {
  overflow: auto;
  padding: 0 16px 16px;
  background: var(--vp-panel-3);
  scrollbar-gutter: stable;
}
.map-shape-editor-sidebar > * + * { margin-top: 14px; }
.map-shape-editor-sidebar .vp-tabs {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  background: var(--vp-panel);
}
.map-shape-editor-sidebar .vp-tab { flex: 1; padding-inline: 4px; }
.mse-stack, .mse-section { display: flex; flex-direction: column; gap: 10px; }
.mse-section {
  padding: 12px;
  border-radius: var(--vp-radius-md);
  background: var(--vp-panel);
  overflow-wrap: anywhere;
}
.mse-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.mse-heading, .mse-section label, .mse-stack > label { font-weight: 800; }
.mse-group.vp-btn { flex: 1; justify-content: flex-start; min-width: 0; }
.mse-group span:last-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mse-group[aria-pressed=true] { border-color: var(--vp-border-focus); }
.mse-swatch { flex: 0 0 18px; height: 18px; border-radius: 50%; }
.mse-empty { grid-column: 1 / -1; color: var(--vp-muted); }
.mse-choices, .mse-settings {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.mse-settings { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.mse-row > .vp-input { width: 90px; }
.vp-map-shape :is(.vp-input, .vp-select, .vp-range) { min-width: 0; max-width: 100%; }
.mse-choices button {
  aspect-ratio: 1;
  min-width: 0;
  padding: 0;
  background-size: cover;
  background-position: center;
}
.mse-choices button[aria-pressed=true] { outline: 3px solid var(--vp-border-focus); }
@media (max-width: 700px) {
  #map-shape-editor { padding: 8px; }
  .vp-map-shape :is(button, input, select) { min-height: 40px; touch-action: manipulation; }
  .map-shape-editor-main { grid-template-columns: 100%; grid-template-rows: 40% 60%; }
  .map-shape-editor-sidebar { padding-inline: 8px; }
}
`;
