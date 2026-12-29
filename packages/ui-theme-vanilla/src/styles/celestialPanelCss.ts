export const CELESTIAL_PANEL_CSS = `
.celestial-settings {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: 8px;
  color: var(--vp-text);
  font: 12px system-ui;
}
.celestial-settings section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 12px;
  background: linear-gradient(115deg, var(--vp-panel-3), var(--vp-bg));
  border: 1px solid var(--vp-panel-2);
  border-radius: 8px;
}
.celestial-settings section:first-child {
  background: linear-gradient(115deg, var(--vp-panel), var(--vp-bg));
}
.celestial-settings header {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 650;
  font-size: 14px;
  margin-bottom: 3px;
}
.celestial-settings header i {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: radial-gradient(ellipse at 38% 32%, var(--vp-text), #ffe994 36%, #ff9845);
  box-shadow: 0 0 12px #ffb22c99;
}
.celestial-settings section:nth-child(2) header i {
  background:
    radial-gradient(circle at 62% 33%, var(--vp-muted) 0 9%, transparent 11%),
    radial-gradient(circle at 33% 65%, var(--vp-muted) 0 14%, transparent 16%),
    radial-gradient(ellipse at 43% 35%, var(--vp-text), #9cbbed);
  box-shadow: 0 0 12px #86bfff99;
}
.celestial-settings section:last-child header i {
  background: var(--vp-text);
  clip-path: polygon(50% 0, 60% 39%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%);
}
.celestial-settings small {
  font-size: 11px;
  color: var(--vp-muted);
}
.celestial-settings input[type='range'] {
  flex: 1;
  max-width: 54%;
}
.celestial-settings section:not(:first-child) input {
  accent-color: #9dc8ff !important;
}
.celestial-settings .phase-preview {
  display: flex;
  gap: 6px;
  justify-content: space-between;
  margin-top: auto;
  padding-top: 6px;
}
.celestial-settings .phase-preview button {
  border: 1px solid transparent;
  background: var(--vp-bg);
  color: var(--vp-text);
  flex: 1;
  cursor: pointer;
  font: 11px system-ui;
  padding: 5px 0;
  border-radius: 5px;
  display: grid;
  gap: 5px;
  justify-items: center;
}
.celestial-settings .phase-preview button:is(:hover, [aria-pressed='true']) {
  background: var(--vp-panel-2);
  border-color: #8db7f8;
}
.celestial-settings .phase-preview span {
  display: block;
  width: 15px;
  height: 15px;
  border: 1px solid var(--vp-muted);
  border-radius: 50%;
}
`;
