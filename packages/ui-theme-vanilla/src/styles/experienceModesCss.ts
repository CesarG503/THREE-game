/** Service chrome only. Thumbnail rendering and authored screen artwork live outside the theme. */
export const EXPERIENCE_MODES_CSS = `
@media (max-width: 600px) {
  .vp-config-tabbar .vp-tabs { width: 100%; min-width: 0; }
  .vp-config-tabbar .vp-tab { flex: 1; min-width: 0; padding-inline: 3px; white-space: normal; height: auto; }
}
.vp-construction-shell[data-active-tab="gameConfig"]:has(.vp-config-modes-open) {
  --vp-construction-height: clamp(70%, 680px, 86%);
}
.viper-em-panel {
  container: experience-modes / inline-size;
  display: flex;
  flex-direction: column;
  flex: none;
  min-width: 0;
  gap: 14px;
  padding: 4px 6px 12px;
  color: var(--vp-text);
  font: 600 13px/1.4 var(--vp-font);
}
.viper-em-panel [hidden] { display: none; }
.viper-em-topbar, .viper-em-card, .viper-em-details {
  background: var(--vp-panel);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-md);
  box-shadow: inset 0 2px 0 var(--vp-gloss), var(--vp-shadow-subtle);
}
.viper-em-topbar, .viper-em-selector, .viper-em-toolbar-actions, .viper-em-row,
.viper-em-card-header, .viper-em-card-header strong, .viper-em-summary-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.viper-em-topbar, .viper-em-toolbar-actions, .viper-em-row { flex-wrap: wrap; }
.viper-em-topbar { padding: 10px; justify-content: space-between; }
.viper-em-selector { flex: 1 1 300px; }
.viper-em-selector label { font-weight: 800; }
.viper-em-selector .vp-select { flex: 1; max-width: 320px; }
.viper-em-toolbar-actions { justify-content: flex-end; }
.viper-em-menu-wrap { position: relative; }
.viper-em-menu {
  position: absolute;
  z-index: 10;
  top: calc(100% + 8px);
  right: 0;
  display: grid;
  gap: 5px;
  min-width: 180px;
  padding: 8px;
  background: var(--vp-panel-2);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-md);
  box-shadow: var(--vp-shadow-dropdown);
}
.viper-em-menu .vp-btn { justify-content: flex-start; }
.viper-em-unsaved-btn.vp-btn {
  --save-tone: var(--vp-amber);
  color: var(--vp-ink);
  background: var(--save-tone);
  white-space: normal;
  height: auto;
  min-height: 32px;
  padding-block: 5px;
  text-shadow: none;
}
.viper-em-unsaved-btn[data-state=success] { --save-tone: var(--vp-success); }
.viper-em-unsaved-btn[data-state=error] { --save-tone: var(--vp-danger); }
.viper-em-unsaved-btn[data-state=busy] { --save-tone: var(--vp-accent); cursor: wait; }
.viper-em-panel :is(.vp-input, .vp-select, .vp-range) { min-width: 0; max-width: 100%; }
.viper-em-panel :is(.vp-input, .vp-select) {
  padding-block: 7px;
  font-size: 13px;
  background-color: color-mix(in srgb, var(--vp-ink) 65%, var(--vp-panel));
  box-shadow: inset 0 2px 0 var(--vp-ink), 0 1px 0 var(--vp-gloss);
}
.viper-em-panel .vp-check-row { min-width: 0; padding: 8px 10px; font-size: 12px; }
.viper-em-panel .vp-check-row:has(:checked) { background: color-mix(in srgb, var(--vp-green) 9%, var(--vp-panel-2)); }
.viper-em-panel :is(summary, [tabindex]):focus-visible { outline: 3px solid var(--vp-border-focus); outline-offset: 2px; }

.viper-em-cards-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.viper-em-card, .viper-em-gallery .viper-death-gallery-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  gap: 10px;
  padding: 10px;
  min-width: 0;
  height: auto;
  white-space: normal;
  text-align: left;
}
.viper-em-card { --slot-tone: var(--vp-cyan); }
.viper-em-card[data-slot-id=death] { --slot-tone: var(--vp-magenta); }
.viper-em-card[data-slot-id=transitionInPresetId] { --slot-tone: var(--vp-green); }
.viper-em-card[data-slot-id=transitionOutPresetId] { --slot-tone: var(--vp-amber); }
.viper-em-card-header { justify-content: space-between; flex-wrap: wrap; }
.viper-em-card-header strong {
  font: 800 15px/1.2 var(--vp-font-display);
  color: var(--slot-tone, var(--vp-text));
}
.viper-em-card-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.viper-em-card-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: auto; }
.viper-em-card-actions .vp-btn { padding-inline: 4px; }
.viper-em-card-actions [data-action=customize] { grid-column: 1 / -1; }
.viper-em-card-actions [data-action=change] { grid-column: 1; grid-row: 1; }
.viper-em-card-actions [data-action=play] { grid-column: 2; grid-row: 1; }
.viper-em-thumb-stage {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  flex: none;
  box-sizing: border-box;
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  overflow: hidden;
  background: var(--vp-bg);
}
.viper-em-thumb-fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 12px;
  text-align: center;
  color: var(--vp-muted);
  background: radial-gradient(var(--vp-panel), var(--vp-ink));
}
.viper-em-thumb-fallback span { overflow-wrap: anywhere; }
.vp-modal.viper-em-gallery { width: min(1180px, 100%); }
.viper-em-gallery .vp-modal-body {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 255px), 1fr));
  gap: 14px;
}
.viper-em-gallery .viper-em-thumb-stage { pointer-events: none; }
.viper-em-gallery .viper-death-gallery-card[aria-pressed=true] { border-color: var(--vp-accent); }
.viper-em-close-preview { position: fixed; top: 18px; right: 18px; z-index: 10060; }

.viper-em-rules-view, .viper-em-details-body, .viper-em-protection, .viper-em-stack, .viper-em-wide {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.viper-em-details { overflow: hidden; }
.viper-em-details > summary {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  list-style: none;
  cursor: pointer;
  background: linear-gradient(var(--vp-surface-hover), var(--vp-panel-2));
  box-shadow: inset 0 2px 0 var(--vp-gloss);
}
.viper-em-details > summary:hover { background: var(--vp-surface-active); }
.viper-em-details > summary:focus-visible { outline-offset: -4px; }
.viper-em-details > summary::-webkit-details-marker { display: none; }
.viper-em-summary-title { font: 800 14px/1.3 var(--vp-font-display); }
.viper-em-summary-title .vp-icon { color: var(--vp-accent); flex: none; }
.viper-em-chevron { transition: transform var(--vp-dur-fast) var(--vp-ease); }
.viper-em-details[open] .viper-em-chevron { transform: rotate(90deg); }
.viper-em-details-summary-text {
  flex: 1;
  text-align: right;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 12px;
  color: var(--vp-muted);
}
.viper-em-details-body { padding: 12px; border-top: 2px solid var(--vp-ink); }
.viper-em-identity { display: grid; grid-template-columns: 95px minmax(0, 1fr); align-items: center; gap: 8px; }
.viper-em-action, .viper-em-protection {
  padding: 10px;
  background: var(--vp-panel-3);
  border-radius: var(--vp-radius);
}
.viper-em-action { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto auto; align-items: center; gap: 8px; }
.viper-em-row { justify-content: space-between; }
.viper-em-row > :is(.vp-select,.vp-range,.viper-em-role-name) { flex: 1 1 150px; }
.viper-em-row > .vp-input { width: 85px; }
.viper-em-heading { font-weight: 800; }
.viper-em-value, .viper-em-protection > strong { color: var(--vp-accent); }
.viper-em-hint { font-size: 12px; line-height: 1.45; margin: 0; color: var(--vp-muted); }
.viper-em-columns, .viper-em-options, .viper-em-causes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  align-items: start;
  gap: 10px;
}
.viper-em-causes { align-items: stretch; }
.viper-em-wide { grid-column: 1 / -1; }
.viper-em-columns.is-disabled { opacity: .6; }
@container experience-modes (max-width: 960px) {
  .viper-em-cards-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container experience-modes (max-width: 620px) {
  .viper-em-action { grid-template-columns: 1fr auto; }
  .viper-em-action > :is(.vp-input, .vp-select) { grid-column: 1 / -1; }
  .viper-em-details > summary { flex-direction: column; align-items: stretch; gap: 4px; }
  .viper-em-details-summary-text { flex: auto; text-align: left; }
  .viper-em-toolbar-actions, .viper-em-segmented { width: 100%; }
  .viper-em-segmented .vp-tab { flex: 1; padding-inline: 5px; white-space: normal; font-size: 12px; height: auto; min-height: 34px; }
}
@container experience-modes (max-width: 480px) {
  .viper-em-cards-grid, .viper-em-identity { grid-template-columns: 1fr; }
  .viper-em-selector { flex-wrap: wrap; }
  .viper-em-selector label { display: none; }
}
`;
