export const OBJECT_INSPECTOR_CSS = `
#object-inspector {
  position: relative;
  width: 100%;
  height: auto;
  display: none;
  flex-direction: column;
  padding: 12px;
  gap: 12px;
  box-sizing: border-box;
  background: transparent;
  border: none;
  border-radius: 0;
  box-shadow: none;
  color: var(--vp-text);
  font-family: var(--vp-font);
  font-size: var(--vp-text-sm);
  overflow-y: visible;
}

#object-inspector,
#object-inspector * {
  box-sizing: border-box;
}

#object-inspector .vp-oi-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* ---- Sections (Toon config-group parity) ---- */
#object-inspector .vp-oi-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 10px;
  background: var(--vp-panel);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius);
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 3px 0 var(--vp-ink);
}

#object-inspector .vp-oi-section-title {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0 0 2px;
  padding-bottom: 6px;
  border-bottom: 1.5px solid var(--vp-border);
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-xs);
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--vp-text);
}

#object-inspector .vp-oi-section-title .vp-config-group-icon {
  width: 22px;
  height: 22px;
  border-radius: var(--vp-radius-xs);
}

#object-inspector .vp-oi-section.vp-config-group {
  border-top: 4px solid var(--vp-item-accent, var(--vp-cyan));
  padding-top: 9px;
}

/* ---- Layout helpers ---- */
#object-inspector .vp-oi-grid3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

#object-inspector .vp-oi-grid2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

#object-inspector .vp-oi-nudge-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  margin-top: 4px;
}

#object-inspector .vp-oi-nudge-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 5px;
  border-top: 3px solid var(--vp-oi-axis, var(--vp-cyan));
}

#object-inspector .vp-oi-axis-x { --vp-oi-axis: var(--vp-red); }
#object-inspector .vp-oi-axis-y { --vp-oi-axis: var(--vp-green); }
#object-inspector .vp-oi-axis-z { --vp-oi-axis: var(--vp-indigo); }

#object-inspector .vp-oi-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--vp-text-sm);
  color: var(--vp-text);
}

#object-inspector .vp-oi-row--start {
  justify-content: flex-start;
}

#object-inspector .vp-oi-row--wrap {
  flex-wrap: wrap;
}

#object-inspector .vp-oi-check-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--vp-text-sm);
  font-weight: 600;
  color: var(--vp-text);
  cursor: pointer;
}

#object-inspector .vp-oi-check-row--between {
  justify-content: space-between;
}

#object-inspector .vp-oi-custom-row {
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
  font-size: var(--vp-text-sm);
  font-weight: 600;
  color: var(--vp-muted);
}

#object-inspector .vp-oi-custom-row .vp-input {
  width: 82px;
}

/* ---- Number fields with axis accent ---- */
#object-inspector .vp-oi-num {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

#object-inspector .vp-oi-num.has-axis {
  border-left: 3px solid var(--vp-oi-axis, var(--vp-cyan));
  padding-left: 5px;
}

#object-inspector .vp-oi-num-label {
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: var(--vp-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

#object-inspector .vp-oi-num.has-axis .vp-oi-num-label {
  color: var(--vp-oi-axis, var(--vp-muted));
}

#object-inspector .vp-oi-field-label {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: var(--vp-muted);
  min-width: 0;
}

#object-inspector .vp-oi-sub-label {
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: var(--vp-muted);
  margin: 4px 0 2px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

/* ---- Callouts & hints ---- */
#object-inspector .vp-oi-hint {
  padding: 7px 9px;
  border-radius: var(--vp-radius-sm);
  border: 1.5px solid color-mix(in srgb, var(--vp-cyan) 45%, var(--vp-ink));
  background: color-mix(in srgb, var(--vp-cyan) 10%, var(--vp-panel-3));
  color: var(--vp-cyan);
  font-size: var(--vp-text-xs);
  line-height: 1.45;
  font-weight: 600;
}

#object-inspector .vp-oi-status {
  padding: 6px 8px;
  border-radius: var(--vp-radius-sm);
  border: 1.5px solid var(--vp-border);
  background: var(--vp-panel-3);
  color: var(--vp-muted);
  font-size: var(--vp-text-xs);
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
}

#object-inspector .vp-oi-empty {
  grid-column: 1 / -1;
  color: var(--vp-muted);
  font-size: var(--vp-text-xs);
  padding: 6px 0;
}

#object-inspector .vp-oi-panel-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 6px;
  padding: 9px;
  background: var(--vp-panel-3);
  border: 1.5px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.35);
}

#object-inspector .vp-oi-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

#object-inspector .vp-oi-actions > .vp-btn,
#object-inspector .vp-oi-modes > .vp-btn {
  flex: 1 1 auto;
  min-width: max-content;
  white-space: nowrap;
}

#object-inspector .vp-oi-modes {
  display: flex;
  gap: 5px;
  margin-top: 2px;
}

#object-inspector .vp-oi-btn-curve.is-active {
  background: var(--vp-cyan);
  border-color: var(--vp-ink);
  color: var(--vp-ink);
  text-shadow: none;
}

#object-inspector .vp-oi-btn-curve-amber.is-active {
  background: var(--vp-amber);
  border-color: var(--vp-ink);
  color: var(--vp-ink);
  text-shadow: none;
}

/* ---- Color, opacity & palette ---- */
#object-inspector .vp-oi-color-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

#object-inspector .vp-color {
  flex: none;
}

#object-inspector .vp-oi-opacity {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
}

#object-inspector .vp-oi-opacity-label {
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: var(--vp-muted);
  flex: none;
}

#object-inspector .vp-oi-opacity .vp-range {
  flex: 1 1 auto;
  min-width: 56px;
}

#object-inspector .vp-oi-opacity-num {
  width: 54px;
  flex: none;
  padding: 4px 6px;
  font-size: var(--vp-text-xs);
  text-align: center;
}

#object-inspector .vp-oi-palette {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 2px;
}

#object-inspector .vp-oi-swatch {
  width: 24px;
  height: 24px;
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-xs);
  box-shadow: 0 2px 0 var(--vp-ink);
  cursor: pointer;
  transition: transform 0.12s var(--vp-ease);
}

#object-inspector .vp-oi-swatch:hover {
  transform: translateY(-1px) scale(1.08);
  border-color: var(--vp-cyan);
}

/* ---- Texture grids ---- */
#object-inspector .vp-oi-tex-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 4px;
  min-height: 32px;
}

#object-inspector .vp-oi-tex-tile {
  aspect-ratio: 1;
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  box-shadow: 0 2px 0 var(--vp-ink);
  background-color: var(--vp-panel-3);
  background-size: cover;
  background-position: center;
  cursor: pointer;
  transition: transform 0.12s var(--vp-ease), border-color 0.12s ease;
}

#object-inspector .vp-oi-tex-tile:hover {
  transform: translateY(-1px);
  border-color: var(--vp-cyan);
}

#object-inspector .vp-oi-tex-tile--pixel {
  image-rendering: pixelated;
}

#object-inspector .vp-oi-fit-select {
  width: 148px;
  max-width: 100%;
}

/* ---- Compact overrides for shared .vp-* inputs inside narrow inspector ---- */
#object-inspector .vp-input,
#object-inspector .vp-select,
#object-inspector .vp-textarea {
  padding: 5px 8px;
  font-size: var(--vp-text-sm);
  border-radius: var(--vp-radius-sm);
  min-width: 0;
}

#object-inspector .vp-select {
  padding-right: 26px;
}

#object-inspector .vp-btn--xs {
  padding: 0 7px;
  font-size: var(--vp-text-xs);
}

/* ---- Unified styling for dynamic sub-inspectors (Door, Rim, Fuel, Road, Logic, Spikes, Tubes, Subsurface) ---- */
#object-inspector :is(input[type="number"], input[type="text"], textarea, select):not(.vp-input):not(.vp-select):not(.vp-textarea):not(.atp-input):not(.wmp-input) {
  background: var(--vp-panel-3) !important;
  color: var(--vp-text) !important;
  border: 2px solid var(--vp-ink) !important;
  border-radius: var(--vp-radius-sm) !important;
  font-family: var(--vp-font) !important;
  font-size: var(--vp-text-sm) !important;
  font-weight: 600 !important;
  box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.4) !important;
  box-sizing: border-box !important;
  outline: none !important;
}

#object-inspector :is(input[type="number"], input[type="text"], textarea, select):not(.vp-input):not(.vp-select):not(.vp-textarea):focus-visible {
  border-color: var(--vp-cyan) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--vp-cyan) 35%, transparent) !important;
}

#object-inspector input[type="checkbox"]:not(.vp-check) {
  accent-color: var(--vp-cyan);
  width: 16px;
  height: 16px;
  cursor: pointer;
}

#object-inspector input[type="range"]:not(.vp-range) {
  accent-color: var(--vp-cyan);
  cursor: pointer;
}

#object-inspector input[type="color"]:not(.vp-color) {
  -webkit-appearance: none !important;
  appearance: none !important;
  width: 44px;
  height: 32px;
  padding: 2px !important;
  border: 2.5px solid var(--vp-ink) !important;
  border-radius: var(--vp-radius-sm) !important;
  background: var(--vp-panel-3) !important;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.14), 0 3px 0 var(--vp-ink) !important;
  cursor: pointer;
  box-sizing: border-box !important;
}

#object-inspector input[type="color"]:not(.vp-color)::-webkit-color-swatch-wrapper {
  padding: 0;
}

#object-inspector input[type="color"]:not(.vp-color)::-webkit-color-swatch,
#object-inspector input[type="color"]:not(.vp-color)::-moz-color-swatch {
  border: 2px solid var(--vp-ink);
  border-radius: calc(var(--vp-radius-sm) - 3px);
}

#object-inspector button:not(.vp-btn):not(.vp-item-card):not(.vp-tab):not(.atp-btn):not(.wmp-btn) {
  background: var(--vp-panel-2) !important;
  color: var(--vp-text) !important;
  border: 2px solid var(--vp-ink) !important;
  border-radius: var(--vp-radius-sm) !important;
  font-family: var(--vp-font) !important;
  font-weight: 700 !important;
  box-shadow: inset 0 1.5px 0 var(--vp-gloss), 0 2px 0 var(--vp-ink) !important;
  cursor: pointer;
  transition: transform 0.12s var(--vp-ease), background-color 0.12s ease;
}

#object-inspector button:not(.vp-btn):not(.vp-item-card):not(.vp-tab):not(.atp-btn):not(.wmp-btn):hover:not(:disabled) {
  background: var(--vp-surface-hover) !important;
  transform: translateY(-1px);
}

#object-inspector button:not(.vp-btn):not(.vp-item-card):not(.vp-tab):not(.atp-btn):not(.wmp-btn):active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: inset 0 1px 0 var(--vp-gloss), 0 1px 0 var(--vp-ink) !important;
}

#object-inspector button:not(.vp-btn):not(.vp-item-card):not(.vp-tab):disabled {
  opacity: 0.45;
  cursor: default;
}

#object-inspector details {
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  background: var(--vp-panel-3);
  padding: 6px 8px;
}

#object-inspector summary {
  cursor: pointer;
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-xs);
  font-weight: 800;
  color: var(--vp-cyan);
  list-style-position: inside;
}

#object-inspector details[open] > summary {
  margin-bottom: 6px;
}

#object-inspector .vp-oi-subsurface {
  grid-column: 1 / -1;
  padding: 0;
  overflow: hidden;
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  background: var(--vp-panel-3);
  box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.35), 0 2px 0 var(--vp-ink);
}

#object-inspector .vp-oi-sss-summary {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 10px;
  margin: 0;
  list-style: none;
  color: var(--vp-cyan);
  background: linear-gradient(180deg, var(--vp-panel-2), var(--vp-panel-3));
  user-select: none;
}

#object-inspector .vp-oi-sss-summary::-webkit-details-marker {
  display: none;
}

#object-inspector .vp-oi-sss-summary::after {
  content: "▸";
  margin-left: auto;
  color: var(--vp-muted);
  transition: transform 0.14s var(--vp-ease);
}

#object-inspector .vp-oi-subsurface[open] > .vp-oi-sss-summary {
  margin-bottom: 0;
  border-bottom: 2px solid var(--vp-border);
}

#object-inspector .vp-oi-subsurface[open] > .vp-oi-sss-summary::after {
  transform: rotate(90deg);
}

#object-inspector .vp-oi-sss-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
}

#object-inspector .vp-oi-sss-toggle {
  padding-bottom: 6px;
  border-bottom: 1.5px solid var(--vp-border);
}

#object-inspector .vp-oi-sss-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

#object-inspector .vp-oi-sss-label {
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: var(--vp-text);
  min-width: 0;
}

#object-inspector .vp-oi-sss-input {
  width: 84px;
  flex: 0 0 auto;
  text-align: center;
}

#object-inspector .vp-oi-section :is(label, span):not(.vp-config-group-icon):not(.vp-icon):not(.vp-badge):not(.vp-badge-label) {
  color: var(--vp-text);
}

#object-inspector .vp-btn :is(span, .vp-icon) {
  color: inherit;
}

#object-inspector .vp-oi-section .vp-config-group-icon .vp-icon {
  color: inherit;
}

#object-inspector .vp-oi-section .vp-oi-num.has-axis .vp-oi-num-label {
  color: var(--vp-oi-axis, var(--vp-muted));
}

#object-inspector .vp-oi-section .vp-oi-field-label,
#object-inspector .vp-oi-section .vp-oi-sub-label,
#object-inspector .vp-oi-section .vp-oi-opacity-label,
#object-inspector .vp-oi-section .vp-oi-empty,
#object-inspector .vp-oi-section .vp-oi-status {
  color: var(--vp-muted);
}

#object-inspector .vp-oi-section .vp-oi-hint {
  color: var(--vp-cyan);
}
`;
