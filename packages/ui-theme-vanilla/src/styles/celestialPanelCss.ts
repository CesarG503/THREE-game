export const CELESTIAL_PANEL_CSS = `
.celestial-settings {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: 12px;
  color: var(--vp-text);
  font: var(--vp-text-sm)/1.4 var(--vp-font);
}
.celestial-card {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
  padding: 13px;
  border-top: 5px solid var(--vp-item-accent, var(--vp-amber));
}
.celestial-card:hover { transform: none; }
.celestial-card > header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 8px;
  border-bottom: 2px solid color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 40%, transparent);
  font-family: var(--vp-font-display);
  font-weight: 900;
  font-size: 15px;
  color: var(--vp-item-accent, var(--vp-amber));
}
.celestial-card > header i {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1.5px solid var(--vp-ink);
  background: radial-gradient(ellipse at 38% 32%, var(--vp-text), color-mix(in srgb, var(--vp-amber) 70%, #fff) 40%, var(--vp-amber));
  box-shadow: 0 0 10px color-mix(in srgb, var(--vp-amber) 55%, transparent);
}
.celestial-card:nth-child(2) > header i {
  background:
    radial-gradient(circle at 62% 33%, var(--vp-muted) 0 9%, transparent 11%),
    radial-gradient(circle at 33% 65%, var(--vp-muted) 0 14%, transparent 16%),
    radial-gradient(ellipse at 43% 35%, var(--vp-text), var(--vp-cyan));
  box-shadow: 0 0 10px color-mix(in srgb, var(--vp-cyan) 45%, transparent);
}
.celestial-card:last-child > header i {
  background: var(--vp-purple);
  clip-path: polygon(50% 0, 60% 39%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%);
  box-shadow: none;
}
.celestial-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.celestial-row .vp-field-label {
  flex: 1 1 auto;
  min-width: 0;
  font-family: var(--vp-font);
  font-size: var(--vp-text-xs);
  text-transform: none;
  letter-spacing: normal;
  color: var(--vp-text);
}
.celestial-row .vp-select {
  flex: 0 0 52%;
  width: 52%;
}
.celestial-row .vp-range {
  flex: 0 0 38%;
  min-width: 48px;
  margin: 0;
}
.celestial-output {
  width: 38px;
  flex: none;
  text-align: right;
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-xs);
  font-weight: 800;
  color: var(--vp-item-accent, var(--vp-amber));
  font-variant-numeric: tabular-nums;
}
.celestial-check {
  padding: 7px 10px;
  font-size: var(--vp-text-sm);
}
.phase-preview {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin-top: auto;
  padding-top: 6px;
}
.phase-btn {
  display: grid;
  justify-items: center;
  gap: 4px;
  height: auto;
  padding: 6px 4px;
  font-size: 11px;
}
.phase-btn.is-active {
  border-color: var(--vp-cyan);
  background: color-mix(in srgb, var(--vp-cyan) 18%, var(--vp-panel-2));
}
.phase-btn span {
  display: block;
  width: 15px;
  height: 15px;
  border: 1.5px solid var(--vp-ink);
  border-radius: 50%;
}
`;
