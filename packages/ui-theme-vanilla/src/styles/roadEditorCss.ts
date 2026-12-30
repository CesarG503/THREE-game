export const ROAD_EDITOR_CSS = `
.vp-modal.vp-road-editor {
  --road-face: linear-gradient(var(--vp-surface-active), var(--vp-panel-2));
  --road-raised: inset 0 2px 0 var(--vp-gloss), var(--vp-shadow-subtle);
  --road-well: color-mix(in srgb, var(--vp-ink) 72%, var(--vp-panel));
  --road-inset: inset 0 3px 0 var(--vp-ink), 0 1px 0 var(--vp-gloss);
  --road-icon-opacity: .84;
  width: min(1560px, 100%);
  height: min(94dvh, 1100px);
  max-height: 100%;
  font-size: 12px;
  user-select: none;
}
.vp-road-editor [hidden] { display: none; }
.vp-road-editor .vp-modal-header { padding: 10px 14px; }
.vp-road-editor .vp-modal-title { font-size: 17px; }
.vp-road-editor .vp-modal-body { display: flex; overflow: hidden; padding: 0; }
.road-workspace, .road-content, .road-center {
  display: flex;
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  position: relative;
}
.road-workspace, .road-center { flex-direction: column; }
.road-center { background: var(--vp-bg); }
.road-header, .road-row, .road-swatches {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex-wrap: wrap;
}
.road-header, .road-row { justify-content: space-between; }
.road-header { flex: 1; }
.road-header > .road-row { flex-wrap: nowrap; }
.road-header .vp-input { width: 155px; }
.road-header .vp-select { max-width: 210px; }
.road-test { position: relative; z-index: 20; }
.road-choices { display: none; position: absolute; top: 100%; right: 0; padding-top: 6px; width: 246px; }
.road-list, .road-toolbar {
  padding: 8px;
  border: 2px solid var(--vp-ink);
  background: linear-gradient(var(--vp-panel-2), var(--vp-panel));
  border-radius: var(--vp-radius-md);
  box-shadow: inset 0 2px 0 var(--vp-gloss), var(--vp-shadow-card);
}
.road-list { display: grid; gap: 6px; }
.road-message { padding: 8px 16px; background: var(--vp-panel-3); color: var(--vp-amber); }
.road-message:empty { display: none; }
.road-sidebar {
  display: flex;
  flex-direction: column;
  width: 354px;
  flex: none;
  padding: 12px;
  overflow: auto;
  box-sizing: border-box;
  background: var(--vp-panel-3);
  border-right: 2px solid var(--vp-ink);
}
.road-tabs.vp-tabs, .road-two, .city-street-tools, .city-street-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}
.road-tabs.vp-tabs {
  flex: none;
  padding: 7px 7px 10px;
  gap: 8px 6px;
  background: var(--vp-panel);
  box-shadow: inset 0 2px 0 var(--vp-gloss), var(--vp-shadow-card);
}
.road-tabs .vp-tab:last-child { grid-column: 1 / -1; }
.road-tabs .vp-tab .vp-icon { flex: none; }
.road-tabs .vp-tab:not(.is-active) .vp-icon {
  opacity: var(--road-icon-opacity);
  color: var(--road-icon-color, var(--vp-cyan));
}
.road-tabs [data-vp-icon-alias="moveHorizontal"],
.road-tabs [data-vp-icon-alias="flag"] { --road-icon-color: var(--vp-amber); }
.road-tabs [data-vp-icon-alias="palette"],
.road-tabs [data-vp-icon-alias="bolt"] { --road-icon-color: var(--vp-magenta); }
.road-tabs [data-vp-icon-alias="ascent"],
.road-tabs [data-vp-icon-alias="map"] { --road-icon-color: var(--vp-green); }
.road-tabs [data-vp-icon-alias="move"],
.road-tabs [data-vp-icon-alias="refresh"] { --road-icon-color: var(--vp-purple); }
.road-tabs .vp-tab {
  justify-content: flex-start;
  padding: 5px 8px;
  text-align: left;
  border-color: var(--vp-ink);
  box-shadow: var(--road-raised);
  transition-property: transform, box-shadow;
  font-size: 12px;
  min-height: 36px;
  height: 100%;
  white-space: normal;
  line-height: 1.15;
}
.road-fields, .road-stack, .road-panel, .road-scroll, .city-street-panel, .city-street-fields label {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
.road-fields { overflow: auto; margin-top: 12px; padding: 5px 4px 12px; gap: 12px; }
.road-scroll { max-height: 138px; overflow: auto; padding: 3px; }
.road-heading {
  display: flex;
  align-items: center;
  gap: 7px;
  font: 800 13px/1.2 var(--vp-font-display);
  color: var(--vp-accent);
}
.road-heading::before {
  content: "";
  width: 5px;
  height: 13px;
  border-radius: var(--vp-radius-pill);
  background: currentColor;
  box-shadow: var(--vp-shadow-subtle);
}
.road-help, .city-street-panel p { margin: 0; line-height: 1.45; color: var(--vp-muted); }
.road-panel, .road-form {
  padding: 10px;
  border-radius: var(--vp-radius-md);
  background: var(--vp-panel);
}
.road-three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.road-field { display: grid; grid-template-columns: 1fr 84px; align-items: center; gap: 4px; }
.road-field .vp-range, .road-empty { grid-column: 1 / -1; }
.road-readout { display: inline-flex; gap: 5px; align-items: center; white-space: nowrap; }
.road-auto::before, .road-manual::before {
  content: "";
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 5px;
  border-radius: 50%;
  background: currentColor;
}
.road-auto { color: var(--vp-success); }
.road-manual { color: var(--vp-amber); }
.vp-road-editor .road-error { color: var(--vp-red); }
.vp-road-editor :is(.vp-input, .vp-select, .vp-range, input[type=file]) { min-width: 0; max-width: 100%; box-sizing: border-box; }
/* Keep field boundaries visible on both nested panels and the profile drawer. */
.vp-road-editor :is(.vp-input, .vp-select) {
  padding: 5px 7px;
  font-size: 12px;
  background-color: var(--road-well);
}
.vp-road-editor :is(.vp-input, .vp-select, .vp-color, .vp-range, .vp-check:not(:checked)) {
  border-color: var(--vp-ink);
  box-shadow: var(--road-inset);
}
.vp-road-editor :is(.vp-input, .vp-select, .vp-color, .vp-range, .vp-check):hover {
  border-color: var(--vp-accent);
}
.vp-road-editor :is(.vp-input, .vp-select, .vp-color, .vp-range, .vp-check):focus-visible {
  outline: 2px solid var(--vp-border-focus);
  outline-offset: 2px;
}
.vp-road-editor .vp-check-row { padding: 7px 9px; font-size: 12px; }
.vp-road-editor .vp-check:not(:checked) { background: var(--road-well); }
.vp-road-editor .vp-range {
  background: linear-gradient(to right, var(--vp-accent) var(--vp-range-pct), var(--vp-surface-active) var(--vp-range-pct));
}
.road-tabs .vp-tab:not(.is-active),
.vp-road-editor .vp-btn--secondary:where(:not(.road-texture, .road-swatch, .road-segment, .road-grip, [aria-pressed=true], :disabled)) {
  color: var(--vp-text);
  background: var(--road-face);
  border-color: var(--vp-ink);
  box-shadow: var(--road-raised);
}
.road-tabs .vp-tab:not(.is-active):hover,
.vp-road-editor .vp-btn--secondary:where(:not(.road-texture, .road-swatch, .road-segment, .road-grip, [aria-pressed=true], :disabled)):hover {
  background: linear-gradient(color-mix(in srgb, var(--vp-indigo) 35%, var(--vp-panel-2)), var(--vp-surface-hover));
}
.road-tabs .vp-tab:active, .vp-road-editor .vp-btn--secondary:not(:disabled):active {
  transform: translateY(2px);
  box-shadow: inset 0 2px 0 var(--vp-ink);
}
.vp-road-editor .vp-btn--danger { color: var(--vp-ink); text-shadow: none; }
.vp-road-editor .vp-btn:disabled { opacity: 1; color: var(--vp-muted); background: var(--vp-panel); box-shadow: none; }
.vp-road-editor .vp-btn--secondary[aria-pressed=true]:not(.road-swatch, .road-texture, .road-segment) {
  color: var(--vp-ink);
  background: linear-gradient(var(--vp-accent-hover), var(--vp-accent));
  border-color: var(--vp-ink);
  box-shadow: var(--road-raised);
}
.vp-road-editor .vp-btn:is(.road-swatch, .road-texture) { border-color: var(--vp-ink); box-shadow: var(--road-raised); }
.vp-road-editor .vp-btn:is(.road-swatch, .road-texture)[aria-pressed=true] {
  outline: 2px solid var(--vp-accent);
  outline-offset: 1px;
}
.road-field:has(> .vp-btn) { grid-template-columns: minmax(0, 1fr) 84px auto; }
.road-sidebar .vp-btn { height: auto; min-height: 30px; padding-block: 5px; min-width: 0; white-space: normal; overflow-wrap: anywhere; }
.vp-road-editor .road-segment[aria-pressed=true] { border-color: var(--vp-accent); box-shadow: inset 0 0 0 1px var(--vp-accent); }
.road-swatches { justify-content: start; }
.road-swatch.vp-btn { width: 23px; min-height: 23px; height: 23px; padding: 0; border-radius: 50%; }
.road-texture.vp-btn { width: 100%; height: auto; position: relative; aspect-ratio: 1; padding: 0; overflow: hidden; background: var(--vp-bg) center / cover; }
.road-caption { position: absolute; inset: auto 0 0; padding: 4px; background: var(--vp-surface); color: var(--vp-text); font-size: 11px; }
.road-axis-tag, .road-axis-underline { display: block; background: currentColor; }
.road-axis-tag { width: 4px; height: 12px; }
.road-axis-underline { height: 2px; }
.road-axis-lbl { font-weight: 800; }
.city-mark-palette button[draggable] { cursor: grab; }
.city-mark-palette button[draggable]:active { cursor: grabbing; }

.road-canvas, .road-profile-canvas { color: var(--vp-muted); }
.road-canvas { flex: 1 1 0; min-height: 0; width: 100%; height: 0; cursor: crosshair; }
.road-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  position: absolute;
  bottom: calc(var(--road-profile-height, 0px) + 10px);
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: calc(100% - 24px);
  overflow-x: auto;
  box-sizing: border-box;
  z-index: 2;
}
.road-toolbar > * { flex: none; white-space: nowrap; }
.road-zoom { min-width: 40px; text-align: center; }
.road-separator { width: 1px; height: 18px; background: var(--vp-muted); }
.road-profile {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: none;
  max-height: 55%;
  overflow: auto;
  background: var(--vp-panel-3);
  border-top: 2px solid var(--vp-ink);
  padding: 6px 14px;
  box-sizing: border-box;
}
.road-profile > * { flex: none; }
.vp-road-editor .road-profile .vp-btn.road-launch[aria-pressed=true] { background: var(--vp-amber); }
.vp-road-editor .road-profile .vp-btn.road-landing[aria-pressed=true] { background: var(--vp-green); }
.road-profile .vp-input { width: 84px; }
.road-profile .vp-select { max-width: 45%; }
.road-profile-canvas, .road-sketch, .road-brush { display: block; width: 100%; background: var(--vp-bg); border-radius: 8px; }
.road-profile-canvas { height: 62px; cursor: crosshair; }
.road-brush { height: 38px; cursor: crosshair; touch-action: none; }
.road-structure { height: 82px; overflow: auto; }
.road-timeline { display: grid; gap: 2px; position: relative; margin: 0 22px 0 48px; }
.road-lane { display: flex; height: 17px; position: relative; }
.road-lane-label { position: absolute; right: 100%; padding-right: 4px; font-size: 9px; line-height: 17px; }
.road-segment.vp-btn, .road-grip.vp-btn {
  min-width: 0;
  min-height: 0;
  height: auto;
  padding: 0 2px;
  border: 1px solid var(--vp-ink);
  border-radius: 3px;
  font-size: 10px;
  overflow: hidden;
  white-space: nowrap;
  box-shadow: none;
  transform: none;
}
.road-segment.vp-btn { flex: 0 0 auto; color: var(--vp-text); }
.road-resize { height: 8px; cursor: ns-resize; touch-action: none; background: linear-gradient(transparent 35%, var(--vp-muted) 35% 65%, transparent 65%); }
.road-selection { position: absolute; top: 0; bottom: 0; pointer-events: none; border: 1px solid var(--vp-cyan); }
.road-grip.vp-btn { position: absolute; top: 0; bottom: 0; width: 11px; pointer-events: auto; cursor: ew-resize; touch-action: none; }
.road-grip[data-edge=start] { left: -5px; }
.road-grip[data-edge=end] { right: -5px; }
.road-form { display: flex; align-items: end; flex-wrap: wrap; gap: 6px; }
@media (max-width: 1050px) {
  .vp-road-editor .vp-modal-title-group { display: none; }
  .road-sidebar { width: 310px; }
}
@media (max-width: 740px) {
  #road-track-editor { padding: 5px; }
  .vp-road-editor .vp-modal-header { padding: 6px; align-items: flex-start; }
  .road-header > .road-row { width: 100%; }
  .road-header .vp-select, .road-header .vp-input { width: 48%; }
  .road-choices { left: 0; right: auto; }
  .road-content { flex-direction: column; }
  .road-sidebar { width: 100%; height: 38%; padding: 8px; }
  .road-tabs.vp-tabs { display: flex; overflow-x: auto; }
  .road-toolbar { gap: 4px; padding: 6px; max-width: calc(100% - 10px); }
  .road-toolbar .vp-btn { padding-inline: 6px; }
  .road-toolbar .vp-btn > span:last-child:not(:only-child) { display: none; }
  .road-tabs .vp-tab { flex: none; white-space: nowrap; }
  .road-profile { padding: 4px; }
}
`;
