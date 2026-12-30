export const VEHICLE_EDITOR_CSS = `
/* Editor unificado de vehículos y dimensiones (--vp-* Toon) */
.vp-veh-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  min-width: 0;
  color: var(--vp-text);
  font-family: var(--vp-font);
  box-sizing: border-box;
}

.vp-veh-section--divider {
  margin-top: 6px;
  padding-top: 12px;
  border-top: 2px solid color-mix(in srgb, var(--vp-ink) 70%, var(--vp-panel-2));
}

.vp-veh-heading {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 2px 0 0;
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-md);
  font-weight: 900;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--vp-item-accent, var(--vp-cyan)) 78%, var(--vp-text));
  text-shadow: 0 1.5px 0 var(--vp-ink);
}

.vp-veh-heading .vp-icon {
  color: var(--vp-item-accent, var(--vp-cyan));
  flex-shrink: 0;
}

.vp-veh-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  background: var(--vp-panel-3);
  border: 2px solid var(--vp-ink);
  border-left: 4px solid var(--vp-item-accent, var(--vp-accent));
  border-radius: var(--vp-radius-sm);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.06), 0 3px 0 var(--vp-ink);
  box-sizing: border-box;
  min-width: 0;
}

.vp-veh-subgroup {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 0 8px 10px;
  border-left: 3px solid var(--vp-item-accent, var(--vp-accent));
  box-sizing: border-box;
  min-width: 0;
}

.vp-veh-damage-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 6px;
  padding-top: 10px;
  border-top: 2px solid color-mix(in srgb, var(--vp-danger) 75%, var(--vp-ink));
}

.vp-veh-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--vp-muted);
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-sm);
  font-weight: 800;
  min-width: 0;
}

.vp-veh-field > .vp-input,
.vp-veh-field > .vp-select {
  width: 100%;
  box-sizing: border-box;
}

.vp-veh-color-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 10px;
  background: var(--vp-panel-2);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.08), 0 2px 0 var(--vp-ink);
  color: var(--vp-text);
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-sm);
  font-weight: 800;
  box-sizing: border-box;
}

.vp-veh-color-row > .vp-color {
  width: 48px;
  height: 28px;
  flex-shrink: 0;
}

.vp-veh-check {
  width: 100%;
  margin: 0;
  padding: 7px 10px;
  font-size: var(--vp-text-md);
  font-weight: 700;
  box-sizing: border-box;
  cursor: pointer;
}

.vp-veh-check-label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.vp-veh-check-label .vp-icon {
  color: var(--vp-item-accent, var(--vp-accent));
  flex-shrink: 0;
}

.vp-veh-stat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  background: var(--vp-panel-2);
  border: 2px dashed color-mix(in srgb, var(--vp-muted) 45%, var(--vp-ink));
  border-radius: var(--vp-radius-sm);
  color: var(--vp-muted);
  font-family: var(--vp-font-mono);
  font-size: var(--vp-text-sm);
  font-weight: 700;
  box-sizing: border-box;
}

.vp-veh-targets-label {
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-sm);
  font-weight: 800;
  color: var(--vp-muted);
}

.vp-veh-hint {
  font-size: var(--vp-text-sm);
  line-height: 1.45;
  padding: 8px 10px;
  margin: 2px 0 0;
}

/* Dimensiones (X, Y, Z) y parámetros geométricos en ConstructionMenu */
.vp-veh-dim-box {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 4px;
  padding: 10px 12px;
  background: var(--vp-panel-3);
  border: 2px solid var(--vp-ink);
  border-left: 4px solid var(--vp-item-accent, var(--vp-amber));
  border-radius: var(--vp-radius-sm);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.06), 0 3px 0 var(--vp-ink);
  box-sizing: border-box;
}

.vp-veh-dim-title {
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-md);
  font-weight: 900;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 80%, var(--vp-text));
  text-shadow: 0 1.5px 0 var(--vp-ink);
}

.vp-veh-dim-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.vp-veh-dim-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.vp-veh-dim-cell > .vp-input {
  width: 100%;
  min-width: 0;
  padding-inline: 8px;
  text-align: center;
  box-sizing: border-box;
}

.vp-veh-dim-row {
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.vp-veh-dim-row > .vp-input {
  width: 88px;
  flex-shrink: 0;
  padding-inline: 8px;
  text-align: center;
  box-sizing: border-box;
}

.vp-veh-dim-sublabel {
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-sm);
  font-weight: 800;
  color: var(--vp-muted);
}
`;
