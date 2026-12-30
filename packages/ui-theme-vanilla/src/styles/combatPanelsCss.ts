export const COMBAT_PANELS_CSS = `
/* ---- Weapon & Magic Config Panels (Library E) ---- */
.vp-weapon-panel {
  --vp-item-accent: var(--vp-cyan);
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--vp-item-accent) 12%, var(--vp-panel-2)) 0%,
    var(--vp-panel) 100%
  );
  border: 2.5px solid var(--vp-ink);
  border-top: 4px solid var(--vp-item-accent);
  border-radius: var(--vp-radius-md);
  padding: 12px;
  color: var(--vp-text);
  font-family: var(--vp-font);
  font-size: var(--vp-text-sm);
  line-height: 1.45;
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 4px 0 var(--vp-ink);
  box-sizing: border-box;
}

.vp-weapon-panel * {
  box-sizing: border-box;
}

.vp-weapon-panel--sword {
  --vp-item-accent: var(--vp-amber);
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--vp-purple) 22%, var(--vp-panel-2)) 0%,
    color-mix(in srgb, var(--vp-amber) 10%, var(--vp-panel)) 100%
  );
}

.vp-weapon-panel--rift {
  --vp-item-accent: var(--vp-cyan);
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--vp-cyan) 16%, var(--vp-panel-2)) 0%,
    var(--vp-panel) 100%
  );
}

.vp-weapon-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-xl);
  font-weight: 800;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--vp-item-accent) 78%, var(--vp-text));
  text-shadow: 0 2px 0 var(--vp-ink);
  cursor: pointer;
  outline: none;
  user-select: none;
  list-style-position: inside;
}

.vp-weapon-summary::marker,
.vp-weapon-summary::-webkit-details-marker {
  color: var(--vp-item-accent);
}

.vp-weapon-panel[open] > .vp-weapon-summary {
  padding-bottom: 8px;
  margin-bottom: 12px;
  border-bottom: 2px solid color-mix(in srgb, var(--vp-item-accent) 45%, var(--vp-border));
}

.vp-weapon-hero {
  display: flex;
  gap: 12px;
  align-items: center;
  margin: 0 0 12px;
  padding: 10px;
  border-radius: var(--vp-radius-sm);
  border: 2px solid var(--vp-ink);
  background: color-mix(in srgb, var(--vp-panel-3) 86%, transparent);
  box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.35);
}

.vp-weapon-hero img {
  width: 56px;
  height: 56px;
  object-fit: contain;
  flex: none;
  padding: 4px;
  border-radius: var(--vp-radius-sm);
  border: 2px solid var(--vp-ink);
  background: color-mix(in srgb, var(--vp-item-accent) 18%, var(--vp-bg));
  cursor: grab;
}

.vp-weapon-hero b {
  display: block;
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-lg);
  color: var(--vp-text);
  margin-bottom: 2px;
}

.vp-weapon-hero-desc {
  font-size: var(--vp-text-xs);
  color: var(--vp-muted);
  line-height: 1.4;
}

.vp-weapon-section {
  display: grid;
  gap: 8px;
  margin: 12px 0;
}

.vp-weapon-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: var(--vp-muted);
  margin: 8px 0;
}

.vp-weapon-slider-row {
  display: grid;
  grid-template-columns: minmax(90px, 1fr) minmax(70px, 42%) 56px;
  align-items: center;
  gap: 8px;
  font-size: var(--vp-text-xs);
  font-weight: 600;
  color: var(--vp-text);
}

.vp-weapon-slider-row b {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: color-mix(in srgb, var(--vp-item-accent) 82%, var(--vp-text));
}

.vp-weapon-damage-row {
  display: grid;
  grid-template-columns: 1fr 40%;
  align-items: center;
  gap: 8px;
  font-size: var(--vp-text-xs);
  font-weight: 600;
  color: var(--vp-text);
}

.vp-weapon-beats-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 56px 28px 28px;
  align-items: center;
  gap: 5px;
  margin: 5px 0;
}

.vp-weapon-beats-caption {
  display: block;
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: var(--vp-item-accent);
  margin-bottom: 4px;
}

.vp-weapon-colors {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin: 8px 0;
}

.vp-weapon-colors label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: var(--vp-muted);
}

.vp-weapon-colors[hidden] {
  display: none;
}

.vp-weapon-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.vp-weapon-note {
  margin: 8px 0 0;
  font-size: var(--vp-text-xs);
  line-height: 1.45;
  color: var(--vp-muted);
}

.vp-weapon-output {
  display: block;
  margin-top: 6px;
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: color-mix(in srgb, var(--vp-item-accent) 85%, var(--vp-text));
}

.vp-weapon-output:empty {
  display: none;
}

.vp-weapon-subgroup {
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  padding: 9px 10px;
  background: var(--vp-panel-3);
  box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.3);
}

.vp-weapon-subgroup > summary {
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-sm);
  font-weight: 800;
  color: color-mix(in srgb, var(--vp-item-accent) 82%, var(--vp-text));
  cursor: pointer;
  user-select: none;
}

.vp-weapon-subgroup-body {
  display: grid;
  gap: 8px;
  margin-top: 9px;
}

.vp-weapon-subgroup-hint {
  display: block;
  color: var(--vp-muted);
  font-size: var(--vp-text-xs);
  line-height: 1.45;
  margin-top: 8px;
}

.vp-weapon-fieldset {
  display: grid;
  gap: 8px;
  border: none;
  padding: 0;
  margin: 0;
  min-width: 0;
}

.vp-weapon-fieldset:disabled {
  opacity: 0.5;
}

.vp-weapon-sample {
  padding: 8px 10px;
  border-radius: var(--vp-radius-sm);
  border: 1.5px solid color-mix(in srgb, var(--vp-cyan) 45%, var(--vp-ink));
  background: color-mix(in srgb, var(--vp-cyan) 12%, var(--vp-bg));
  color: var(--vp-cyan);
  font-size: var(--vp-text-xs);
  font-weight: 700;
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
}

.vp-weapon-panel .vp-input,
.vp-weapon-panel .vp-select {
  padding: 5px 8px;
  font-size: var(--vp-text-sm);
  border-radius: var(--vp-radius-sm);
  min-width: 0;
}

.vp-weapon-panel .vp-select {
  padding-right: 26px;
}

.vp-weapon-panel .vp-range {
  width: 100%;
  min-width: 0;
}

/* ---- Sword Skill Kit (.blade-kit) ---- */
.blade-kit {
  --vp-item-accent: var(--vp-amber);
  color: var(--vp-text);
  font-family: var(--vp-font);
  font-size: var(--vp-text-sm);
  line-height: 1.4;
  background: var(--vp-panel-3);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius);
  padding: 12px;
  min-width: 0;
  box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.35);
}

.blade-kit header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--vp-amber);
  letter-spacing: 0.06em;
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-xs);
  font-weight: 800;
}

.blade-kit header > div {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.blade-kit-label {
  display: grid;
  grid-template-columns: 34% minmax(0, 1fr);
  gap: 6px;
  align-items: center;
  margin-top: 8px;
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: var(--vp-muted);
}

.blade-kit-slider-row {
  display: grid;
  grid-template-columns: minmax(76px, 1fr) minmax(56px, 1.3fr) 58px;
  gap: 8px;
  align-items: center;
  margin-top: 8px;
  font-size: var(--vp-text-xs);
  font-weight: 600;
  color: var(--vp-text);
}

.blade-kit-slider-row b {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--vp-amber);
}

.blade-kit small {
  display: block;
  color: var(--vp-muted);
  font-size: var(--vp-text-xs);
  line-height: 1.4;
  margin: 8px 0;
}

.blade-kit [data-row] {
  display: flex;
  gap: 20px 12px;
  flex-wrap: wrap;
  padding: 14px 0 18px;
  justify-content: center;
}

.blade-kit [data-row] [aria-pressed="true"] {
  outline: 2.5px solid var(--vp-cyan);
  outline-offset: 3px;
}

.blade-kit-add {
  display: grid;
  gap: 6px;
}

.blade-kit-add .vp-btn {
  width: 100%;
  height: auto;
  min-height: 30px;
  white-space: normal;
}

.blade-kit-add [hidden],
.vp-weapon-panel [hidden] {
  display: none;
}

.blade-kit .blade-kit-hint {
  color: var(--vp-item-accent);
  font-weight: 700;
}

.blade-kit-tune {
  background: var(--vp-panel);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  padding: 8px 10px 10px;
  margin-bottom: 8px;
}

.blade-kit-tune[hidden] {
  display: none;
}

.blade-kit-example {
  margin: 12px 3px;
}

.blade-kit footer {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 10px;
}

.blade-kit .vp-check-row {
  margin-top: 6px;
  font-size: var(--vp-text-xs);
}

/* ---- Sword Right-Panel Preview ---- */
.blade-kit-preview {
  width: 100%;
  min-width: 0;
  padding: 14px;
  text-align: left;
  border-radius: var(--vp-radius-md);
  border: 2.5px solid var(--vp-ink);
  border-top: 4px solid var(--vp-amber);
  background: radial-gradient(ellipse at 85% 0%, color-mix(in srgb, var(--vp-purple) 34%, transparent), transparent 60%), var(--vp-panel-2);
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 4px 0 var(--vp-ink);
  color: var(--vp-text);
  font-family: var(--vp-font);
  font-size: var(--vp-text-sm);
  line-height: 1.4;
}

.blade-kit-preview-kicker {
  font-family: var(--vp-font-display);
  color: var(--vp-cyan);
  letter-spacing: 0.08em;
  font-size: var(--vp-text-xs);
  font-weight: 800;
}

.blade-kit-preview-title {
  font-family: var(--vp-font-display);
  font-weight: 900;
  font-size: 18px;
  margin: 4px 0 14px;
  color: color-mix(in srgb, var(--vp-amber) 60%, var(--vp-text));
  text-shadow: 0 2px 0 var(--vp-ink);
}

.blade-kit-preview-art {
  width: 52px;
  height: 52px;
  object-fit: contain;
  float: right;
  margin-left: 8px;
  padding: 4px;
  border-radius: var(--vp-radius-sm);
  border: 2px solid var(--vp-ink);
  background: color-mix(in srgb, var(--vp-amber) 16%, var(--vp-bg));
}

.blade-kit-preview-row {
  display: flex;
  align-items: center;
  width: 100%;
  text-align: left;
  font: inherit;
  color: inherit;
  background: transparent;
  border: none;
  gap: 12px;
  border-top: 1.5px solid var(--vp-border);
  padding: 10px 8px 14px;
  cursor: pointer;
}

.blade-kit-preview-row:hover {
  background: color-mix(in srgb, var(--vp-surface-hover) 45%, transparent);
}

.blade-kit-preview-row[aria-pressed="true"] {
  color: var(--vp-cyan);
  background: color-mix(in srgb, var(--vp-cyan) 12%, transparent);
  box-shadow: inset 3px 0 var(--vp-cyan);
}

.blade-kit-preview-row small {
  display: block;
  font-size: var(--vp-text-xs);
  color: var(--vp-muted);
}

.blade-kit-preview-status {
  font-weight: 800;
  color: var(--vp-amber);
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1.5px solid var(--vp-border);
  font-variant-numeric: tabular-nums;
}

/* ---- Vortex Settings inside Blade Kit ---- */
.vortex-tuning {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1.5px solid var(--vp-border);
}

.vortex-tuning-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 10px;
}

.vortex-tuning-tabs .vp-tab {
  flex: 1 1 auto;
  height: 28px;
  padding: 0 8px;
  font-size: var(--vp-text-xs);
}

.vortex-tuning-tabs .vp-tab.is-active {
  background: var(--vp-amber);
  color: var(--vp-ink);
  border-color: var(--vp-ink);
  text-shadow: none;
}

.blade-kit-slider-row:has(input:disabled) {
  opacity: .6;
}

.vortex-tuning-fields {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
`;
