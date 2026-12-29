export const SERVER_SETTINGS_CSS = `
.room-settings, .spawn-settings {
  font: var(--vp-text-sm)/1.45 var(--vp-font);
  color: var(--vp-text);
  box-sizing: border-box;
}
.room-settings {
  display: grid;
  gap: 14px;
}
.room-settings *, .spawn-settings * { box-sizing: border-box; }
.room-settings p { margin: 0; }
.room-settings h3, .room-settings h4 {
  margin: 0;
  font-family: var(--vp-font-display);
  font-weight: 800;
  color: var(--vp-text);
}
.room-settings h3 { font-size: 18px; }
.room-settings .rs-eyebrow {
  display: block;
  color: var(--vp-item-accent, var(--vp-cyan));
  font-family: var(--vp-font-display);
  letter-spacing: 0.1em;
  font-size: 10px;
  font-weight: 800;
}

.room-settings .rs-header,
.room-settings .rs-stages {
  display: flex;
  gap: 10px;
  align-items: center;
}
.room-settings .rs-header > :first-child { margin-right: auto; }
.rs-header .vp-btn { flex: 0 0 auto; white-space: nowrap; }

/* Stage cards: 01 Lobby (Purple) -> 02 Game (Green) */
.rs-stages .rs-stage-card {
  flex: 1;
  display: grid;
  text-align: left;
  gap: 3px;
  padding: 12px 16px;
  border-top: 5px solid var(--vp-item-accent, var(--vp-purple));
  color: var(--vp-text);
  font-family: var(--vp-font);
  cursor: pointer;
}
.rs-stages .rs-stage-card strong {
  font-family: var(--vp-font-display);
  font-size: 16px;
  color: var(--vp-text);
}
.rs-stages .rs-stage-card.current {
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-purple)) 18%, var(--vp-panel));
  border-color: var(--vp-item-accent, var(--vp-purple));
  cursor: default;
}
.rs-stages .rs-stage-card.current:hover {
  transform: none;
}
.rs-arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}

/* Two-column layout using canonical .vp-config-group sections */
.rs-layout {
  display: grid;
  grid-template-columns: minmax(300px, 0.95fr) minmax(325px, 1.15fr);
  gap: 14px;
  align-items: start;
}
.rs-layout > .vp-config-group {
  min-width: 0;
}
.rs-subhead {
  font-size: var(--vp-text-md);
  color: var(--vp-item-accent, var(--vp-cyan));
  padding-top: 8px;
  border-top: 2px solid color-mix(in srgb, var(--vp-item-accent, var(--vp-cyan)) 28%, transparent);
}
.rs-header .rs-subhead {
  padding-top: 0;
  border-top: none;
}
.rs-note { line-height: 1.45; margin: 0; }
.rs-alert { margin: 0; }

/* Horizontal field layout inside config groups */
.rs-field {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.rs-field > .vp-field-label {
  flex: 1 1 auto;
  min-width: 0;
  text-transform: none;
  letter-spacing: normal;
  font-family: var(--vp-font);
  font-size: var(--vp-text-sm);
  font-weight: 700;
  color: var(--vp-text);
}
.rs-field > :is(.vp-input, .vp-select) {
  flex: 0 0 48%;
  width: 48%;
  min-width: 0;
}
.rs-field > .vp-input[type="number"],
.rs-sample-input {
  width: 92px;
  flex: 0 0 92px;
}

/* Details cards & Portals */
.rs-item {
  display: block;
  padding: 10px 12px;
  text-align: left;
}
.rs-item > summary {
  cursor: pointer;
  color: var(--vp-text);
  font-weight: 700;
  list-style-position: inside;
}
.rs-item.rs-portal {
  --vp-item-accent: var(--vp-magenta);
  border-top: 4px solid var(--vp-magenta);
  background: color-mix(in srgb, var(--vp-magenta) 9%, var(--vp-panel));
}
.rs-item.rs-portal > summary {
  color: var(--vp-magenta);
}
.rs-item:hover { transform: none; }
.spawn-settings {
  display: grid;
  gap: 10px;
  padding: 10px 0 2px;
  min-width: 0;
}

/* Preview / table / KPI stats */
.rs-preview {
  display: grid;
  gap: 10px;
  border-top: 2px solid color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 30%, transparent);
  padding-top: 12px;
}
.rs-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.rs-stat, .rs-demo {
  display: grid;
  gap: 3px;
  padding: 10px;
  text-align: center;
}
.rs-stat:nth-child(1) { border-top: 4px solid var(--vp-cyan); }
.rs-stat:nth-child(1) strong { color: var(--vp-cyan); }
.rs-stat:nth-child(2) { border-top: 4px solid var(--vp-green); }
.rs-stat:nth-child(2) strong { color: var(--vp-green); }
.rs-stat:nth-child(3) { border-top: 4px solid var(--vp-amber); }
.rs-stat:nth-child(3) strong { color: var(--vp-amber); }
.rs-stat strong { font-family: var(--vp-font-display); font-size: 20px; }
.rs-stat:hover, .rs-demo:hover { transform: none; }
.rs-demo {
  margin: 10px 0;
  --vp-item-accent: var(--vp-purple);
  border-top: 4px solid var(--vp-purple);
}
.rs-demo strong { font-family: var(--vp-font-display); font-size: 16px; color: var(--vp-text); }

.rs-table {
  border-collapse: collapse;
  width: 100%;
  font-variant-numeric: tabular-nums;
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  overflow: hidden;
  background: var(--vp-panel-3);
}
.rs-table td, .rs-table th {
  text-align: left;
  padding: 7px 9px;
  border-bottom: 1.5px solid var(--vp-border);
  overflow-wrap: anywhere;
}
.rs-table th {
  font-size: 11px;
  color: var(--vp-muted);
  background: var(--vp-panel-2);
  font-family: var(--vp-font-display);
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.rs-table td:nth-child(2) { color: var(--vp-green); font-weight: 700; }

/* Match profile editor & base rows */
.rs-profile, .rs-combos { display: grid; gap: 9px; min-width: 0; }
.rs-profile > .rs-eyebrow {
  padding-top: 10px;
  border-top: 2px solid color-mix(in srgb, var(--vp-border) 60%, transparent);
}
.rs-presets { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.rs-catalog, .rs-cards { display: grid; gap: 8px; }
.rs-catalog .vp-tabs {
  flex-wrap: wrap;
}
.rs-catalog .vp-tab {
  height: 28px;
  padding: 0 10px;
  font-size: var(--vp-text-sm);
}
.rs-cards {
  grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr));
}
.rs-cards > .rs-preset-card {
  display: grid;
  justify-items: start;
  align-content: start;
  gap: 3px;
  text-align: left;
  height: auto;
  padding: 9px 11px;
  white-space: normal;
}
.rs-cards > .rs-preset-card .vp-field-hint {
  color: var(--vp-muted);
  font-weight: 600;
  font-size: var(--vp-text-xs);
  line-height: 1.35;
}
.rs-cards > .rs-field,
.rs-cards > span {
  grid-column: 1 / -1;
}

.rs-base {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 32px;
  gap: 8px;
  padding: 10px;
  align-items: end;
}
.rs-base:hover { transform: none; }
.rs-base .vp-input,
.rs-base .vp-select { width: 100%; }
.rs-base-remove { grid-area: 1 / 3 / 3 / 4; align-self: center; }
.rs-base-heading, .rs-origin {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
}
.rs-base-heading {
  justify-content: space-between;
  border-top: 2px solid color-mix(in srgb, var(--vp-border) 60%, transparent);
  padding-top: 9px;
}
.rs-base-field,
.rs-spawn-field {
  min-width: 0;
  gap: 4px;
}
.rs-name {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.rs-name :is(strong, select, input) {
  min-width: 0;
  flex: 1;
  overflow-wrap: anywhere;
}
.rs-origin {
  grid-column: 1 / -1;
  border-top: 1.5px solid color-mix(in srgb, var(--vp-border) 50%, transparent);
  padding-top: 7px;
  color: var(--vp-muted);
  font-size: var(--vp-text-xs);
  overflow-wrap: anywhere;
}
.rs-origin .vp-btn { margin-left: auto; }
.rs-role-field {
  display: flex;
  align-items: center;
  min-width: 0;
  position: relative;
}
.rs-role-field .rs-role-tag {
  position: absolute;
  left: 9px;
  pointer-events: none;
}
.rs-role-field .vp-select {
  width: 100%;
  padding-left: 28px;
}

.rs-combos, .rs-mix-rows { max-height: 185px; overflow: auto; }
.rs-combo-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  text-align: left;
  gap: 8px;
  width: 100%;
  overflow-wrap: anywhere;
}
.rs-combo-btn span {
  text-align: right;
  font-size: var(--vp-text-xs);
  opacity: 0.85;
}
.rs-mix, .rs-mix-rows { display: grid; gap: 8px; }
.rs-mix {
  border-top: 2px solid color-mix(in srgb, var(--vp-border) 60%, transparent);
  padding-top: 12px;
}

/* Groups & Launcher cards (Indigo accent) */
.rs-groups, .rs-launcher {
  --vp-item-accent: var(--vp-indigo);
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 12px;
  border-top: 4px solid var(--vp-indigo);
}
.rs-groups:hover, .rs-launcher:hover { transform: none; }
.rs-group-toggle {
  justify-content: space-between;
  width: 100%;
}
.rs-group-toggle::after {
  content: "＋";
  margin-left: auto;
  font-weight: 900;
}
.rs-group-toggle[aria-expanded="true"]::after {
  content: "−";
}
.rs-groups .rs-header .vp-select { flex: 1; }
.rs-members { display: grid; max-height: 174px; overflow: auto; }
.rs-member {
  display: flex;
  align-items: center;
  gap: 8px;
  border-bottom: 1.5px solid color-mix(in srgb, var(--vp-border) 55%, transparent);
  padding: 6px 0;
  overflow-wrap: anywhere;
  flex-wrap: wrap;
}
.rs-member .rs-note { margin-left: auto; }
.rs-member .vp-select { max-width: 42%; flex: 0 1 auto; }
.rs-group-tabs {
  overflow-x: auto;
  width: 100%;
}
.rs-group-tabs .vp-tab {
  flex: 0 0 auto;
}

/* Active match flow profile banner (used by GameConfigPanel.ts) */
.rs-flow-profile:not([hidden]) {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 7px 12px;
  border: 2px solid var(--vp-ink);
  border-left: 4px solid var(--vp-purple);
  border-radius: var(--vp-radius);
  background: var(--vp-panel);
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 3px 0 var(--vp-ink);
  color: var(--vp-purple);
  font: 700 var(--vp-text-sm) var(--vp-font-display);
}
.rs-flow-profile .vp-btn { margin-left: auto; }
.rs-flow-profile .vp-select { width: auto; max-width: 320px; padding: 5px 28px 5px 10px; font-size: var(--vp-text-sm); }

/* Badges */
.rs-badge {
  vertical-align: middle;
}
.rs-badge.rs-role-tag:empty {
  width: 12px;
  height: 12px;
  min-width: 12px;
  padding: 0;
  border-radius: 50%;
}
.rs-layout summary .rs-badge,
#construction-menu .rs-logic-spawn .rs-badge {
  margin-inline-start: 6px;
}
.rs-launcher .rs-group-tag { min-width: 85px; justify-content: center; }

/* Portal extent & team selection cards */
.portal-extent {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 10px;
  --vp-item-accent: var(--vp-magenta);
  border-top: 4px solid var(--vp-magenta);
}
.portal-extent:hover { transform: none; }
.portal-extent > strong {
  font-size: var(--vp-text-xs);
  font-family: var(--vp-font-display);
  color: var(--vp-magenta);
  align-self: center;
}
.portal-extent .vp-select,
.portal-extent .vp-input { width: 100%; min-width: 0; }

.portal-choices {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 10px;
  --vp-item-accent: var(--vp-magenta);
  border-top: 4px solid var(--vp-magenta);
}
.portal-choices:hover { transform: none; }
.portal-plan {
  display: flex;
  align-items: center;
  gap: 2px;
  overflow: hidden;
  border-radius: var(--vp-radius-xs);
  border: 2px solid var(--vp-ink);
  height: 50px;
  background: repeating-linear-gradient(45deg, var(--vp-panel-3), var(--vp-panel-3) 4px, var(--vp-panel) 5px, var(--vp-panel) 6px);
}
.portal-plan > div { cursor: pointer; opacity: 0.9; }
.portal-side-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.portal-side-btn.is-active {
  border-color: var(--vp-item-accent, var(--vp-magenta));
  box-shadow: inset 0 0 0 1.5px var(--vp-item-accent, var(--vp-magenta)), 0 2.5px 0 var(--vp-ink);
}
.portal-side-controls { display: grid; gap: 8px; }
.portal-range-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.portal-range-row .vp-field-label { min-width: 48px; }
.portal-range-row .vp-range { flex: 1; min-width: 40px; }
.portal-range-row output {
  min-width: 56px;
  text-align: right;
  color: var(--vp-item-accent, var(--vp-magenta));
  font: 700 var(--vp-text-xs) var(--vp-font);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 840px) {
  .rs-layout { grid-template-columns: 1fr; }
  .room-settings .rs-header { flex-wrap: wrap; }
  .rs-stages .rs-stage-card { padding: 9px; }
  .rs-field { flex-direction: column; align-items: stretch; }
  .rs-field > :is(.vp-input, .vp-select) { flex: none; width: 100%; }
}
@media (min-width: 1000px) { .rs-layout .rs-sticky { position: sticky; top: 0; } }
@media (max-width: 650px) { .rs-point-list > div { grid-template-columns: 22px minmax(0, 1fr); } }
`;
