export const SPAWN_GROUPS_CSS = `
.spawn-groups {
  width: min(925px, 94vw);
  height: min(655px, 92dvh);
  box-sizing: border-box;
  padding: 0;
  overflow: hidden;
  border-radius: var(--vp-radius-lg);
  color: var(--vp-text);
  font: var(--vp-text-sm)/1.45 var(--vp-font);
}
.spawn-groups[open] { display: grid; grid-template-rows: auto minmax(0, 1fr); }
.spawn-groups::backdrop {
  background: color-mix(in srgb, var(--vp-ink) 68%, transparent);
  backdrop-filter: blur(5px);
}
.spawn-groups * { box-sizing: border-box; min-width: 0; }
.spawn-groups :is(h2, p) { margin: 0; }
.spawn-groups h2 { font-family: var(--vp-font-display); font-size: 21px; font-weight: 800; }
.spawn-groups :is(header, .sg-row) {
  display: flex;
  gap: 9px;
  align-items: center;
  justify-content: space-between;
}
.spawn-groups header {
  padding: 15px 22px;
  background: var(--vp-panel);
  border-bottom: 2.5px solid var(--vp-ink);
}
.spawn-groups .sg-row > .vp-input { flex: 1; }
.spawn-groups .sg-row > .vp-select { max-width: 36%; }

.spawn-groups .sg-body {
  display: grid;
  grid-template-columns: 215px minmax(0, 1fr);
  min-height: 0;
}
.spawn-groups aside {
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: var(--vp-panel);
  border-right: 2.5px solid var(--vp-ink);
  padding: 16px 12px;
  overflow: auto;
}
.spawn-groups aside .rs-eyebrow { margin: 1px 6px 4px; }
.spawn-groups .sg-group {
  position: relative;
  text-align: left;
  display: grid;
  gap: 4px;
  padding: 10px 10px 10px 28px;
  overflow-wrap: anywhere;
  cursor: pointer;
  color: var(--vp-text);
  font-family: var(--vp-font);
}
.spawn-groups .sg-group::before {
  content: "";
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--tint);
  border: 1.5px solid var(--vp-ink);
  position: absolute;
  left: 10px;
  top: 14px;
}
.spawn-groups .sg-group[aria-pressed="true"] {
  border-color: var(--vp-cyan);
  background: color-mix(in srgb, var(--vp-cyan) 14%, var(--vp-panel-2));
}

.spawn-groups .sg-main {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 16px 22px 0;
  gap: 12px;
}
.spawn-groups .sg-title {
  font-family: var(--vp-font-display);
  font-size: 18px;
  font-weight: 800;
}
.spawn-groups .sg-tabs {
  width: 100%;
}
.spawn-groups .sg-tabs .vp-tab {
  flex: 1;
}

.sg-content {
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--vp-surface-hover) transparent;
  padding: 3px;
}
.sg-content > .sg-row { margin-bottom: 12px; }
.sg-grid {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
}
.sg-tile:not([hidden]) { display: grid; grid-template-rows: 1fr auto; gap: 5px; }
.spawn-groups .sg-point {
  position: relative;
  text-align: left;
  padding: 10px 12px;
  cursor: pointer;
  color: var(--vp-text);
  font-family: var(--vp-font);
  align-content: start;
}
.sg-point:not([hidden]) { display: grid; gap: 5px; }
.sg-point strong, .sg-point .sg-owner {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sg-point .sg-number { font: 700 12px var(--vp-font-mono); color: var(--vp-muted); }
.sg-point .sg-coords { font: 11px var(--vp-font-mono); color: var(--vp-muted); white-space: pre-wrap; }
.sg-point .sg-owner { font-size: 11px; color: var(--tint); margin-top: 2px; font-weight: 700; }
.sg-point::after {
  content: "";
  position: absolute;
  right: 10px;
  top: 8px;
  border: 2px solid var(--vp-ink);
  border-radius: 5px;
  width: 18px;
  height: 18px;
  background: var(--vp-bg);
  text-align: center;
  font-size: 12px;
}
.spawn-groups .sg-point[aria-pressed="true"] {
  border-color: var(--vp-cyan);
  background: color-mix(in srgb, var(--vp-cyan) 14%, var(--vp-panel-3));
}
.sg-point[aria-pressed="true"]::after {
  content: "✓";
  background: var(--vp-cyan);
  border-color: var(--vp-ink);
  color: var(--vp-ink);
  line-height: 14px;
  font-weight: 900;
}

.spawn-groups footer {
  border-top: 2px solid var(--vp-ink);
  padding: 12px 0 16px;
  display: grid;
  gap: 9px;
}
.spawn-groups .sg-row strong {
  margin-right: auto;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.spawn-groups .sg-status { color: var(--vp-cyan); font-weight: 700; font-size: var(--vp-text-xs); }
.spawn-groups .sg-status:empty { display: none; }
.spawn-groups .sg-place { margin-left: 10px; }
.spawn-groups .sg-rules { flex-wrap: wrap; margin-bottom: 12px; }
.spawn-groups .rs-base { grid-template-columns: 1.3fr 0.6fr 1fr 1fr 34px; }
.spawn-groups .rs-base-remove { grid-area: auto; align-self: end; }

.rs-point-list { display: grid; gap: 6px; }
.rs-point-row {
  display: grid;
  grid-template-columns: 26px 1.4fr 1fr 1fr;
  gap: 7px;
  align-items: center;
  font-size: var(--vp-text-xs);
  color: var(--vp-muted);
  padding: 9px;
  overflow-wrap: anywhere;
}
.rs-point-row:hover { transform: none; }
.rs-point-row span:first-child { color: var(--vp-cyan); font-weight: 700; }

.spawn-settings .sg-open {
  justify-content: space-between;
  flex-wrap: wrap;
  width: 100%;
  height: auto;
  padding-block: 8px;
}
.spawn-settings .sg-tabs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(85px, 1fr));
}
.spawn-settings .sg-tabs .vp-tab {
  font-size: var(--vp-text-xs);
  padding: 0 6px;
}
.spawn-settings .sg-fields:not([hidden]) { display: grid; gap: 9px; }

.sg-has-bike { font-size: 11px; color: var(--vp-amber); font-weight: 700; }
.sg-bike {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px;
}
.sg-bike:hover { transform: none; }
.sg-bike img { width: 52px; height: 42px; object-fit: contain; }
.sg-bike div { display: grid; gap: 4px; overflow-wrap: anywhere; }
.sg-bike span { font-size: 12px; color: var(--vp-cyan); }
.spawn-settings .sg-bike-action { width: 100%; }
.spawn-settings .sg-bike-select { width: 100%; }

@media (max-width: 760px) {
  .spawn-groups .sg-body { grid-template-columns: 1fr; grid-template-rows: auto minmax(0, 1fr); }
  .spawn-groups aside {
    flex-direction: row;
    padding: 7px;
    overflow: auto;
    border-right: none;
    border-bottom: 2px solid var(--vp-ink);
  }
  .spawn-groups aside .rs-eyebrow { display: none; }
  .spawn-groups .sg-group { min-width: 150px; padding-block: 6px; }
  .spawn-groups .sg-main { padding: 10px 11px 0; gap: 8px; }
  .spawn-groups .rs-base { grid-template-columns: 1fr 1fr 30px; }
  .spawn-groups .rs-base-remove { grid-area: 1 / 3 / 3 / 4; align-self: center; }
  .spawn-groups .sg-row { flex-wrap: wrap; }
  .spawn-groups .sg-row > .vp-input { min-width: 115px; }
  .spawn-groups header { padding: 9px 13px; }
  .sg-grid { grid-template-columns: repeat(auto-fill, minmax(117px, 1fr)); }
}
`;
