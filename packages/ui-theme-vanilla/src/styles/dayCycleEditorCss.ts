export const DAY_CYCLE_EDITOR_CSS = `
.day-editor, .day-nav, .day-plan-row, .day-rows { display: grid; gap: 10px; min-width: 0; grid-template-columns: minmax(0, 1fr); }
.day-editor, .day-planner, .day-link, .day-scope {
  color-scheme: dark;
  color: var(--vp-text);
  font: 600 var(--vp-text-sm)/1.4 var(--vp-font);
  min-width: 0;
  --ink: var(--vp-muted);
  --accent: var(--vp-cyan);
  --stroke: var(--vp-ink);
  accent-color: var(--vp-cyan);
}
.day-actions, .day-link, .day-scope, .day-visibility {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
:is(.day-editor, .day-planner, .day-scope) :is(button:not(.vp-btn), select:not(.vp-select), input:not([type=radio], [type=checkbox], .vp-input)) {
  background: var(--vp-panel-3);
  color: var(--vp-text);
  border-radius: var(--vp-radius-sm);
  border: 2px solid var(--vp-ink);
  padding: 5px 9px;
  font-size: var(--vp-text-xs);
  font-weight: 600;
  font-family: var(--vp-font);
  box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.35);
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
}
:is(.day-editor, .day-planner, .day-scope) button:not(.vp-btn) {
  background: var(--vp-panel-2);
  box-shadow: inset 0 1.5px 0 var(--vp-gloss), 0 2px 0 var(--vp-ink);
  cursor: pointer;
}
:is(.day-editor, .day-planner, .day-scope) button[aria-pressed=true]:not(.vp-btn) {
  background: var(--vp-cyan);
  border-color: var(--vp-ink);
  color: var(--vp-ink);
}
:is(.day-editor, .day-planner, .day-scope) .vp-btn[aria-pressed=true] {
  background: var(--vp-cyan);
  border-color: var(--vp-ink);
  color: var(--vp-ink);
  text-shadow: none;
}
.day-nav .day-actions > span { margin-right: auto; color: var(--ink); font-size: var(--vp-text-xs); }
.day-tabs { display: flex; overflow-x: auto; gap: 6px; scrollbar-width: thin; padding-bottom: 3px; }
.day-tab { display: flex; flex: none; gap: 2px; }
.day-tab .vp-btn:first-child { white-space: nowrap; max-width: 180px; overflow: hidden; text-overflow: ellipsis; }
.day-tab .day-duplicate { padding: 0 7px; opacity: 0.8; }
.day-tab:hover .day-duplicate, .day-tab:focus-within .day-duplicate { opacity: 1; }
.day-strip { position: relative; display: flex; border-radius: var(--vp-radius-sm); border: 2px solid var(--vp-ink); isolation: isolate; margin: 4px 0; overflow: hidden; }
.day-editor .day-strip button { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; padding: 9px 4px; border-radius: 0; border: 0; border-right: 1px solid color-mix(in srgb, var(--vp-text) 40%, transparent); font-weight: 700; text-shadow: 0 1px 4px var(--vp-ink); color: var(--vp-text); box-shadow: inset 0 0 0 30px color-mix(in srgb, var(--vp-ink) 32%, transparent); }
.day-strip button:first-of-type { border-radius: 0; }
.day-strip button:last-child { border-radius: 0; border-right: 0; }
.day-strip button.day-custom { border-bottom: 3px solid var(--vp-purple); }
.day-strip i { pointer-events: none; position: absolute; top: -4px; bottom: -4px; width: 2px; z-index: 1; background: var(--vp-text); box-shadow: 0 0 5px var(--vp-ink); }
.day-strip i::before { content: ""; position: absolute; top: -2px; left: -3px; width: 8px; height: 8px; border-radius: 100%; background: var(--vp-text); }
.day-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(248px, 100%), 1fr)); gap: 10px; }
.day-cards article {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 8px;
  padding: 10px;
  background: var(--vp-panel);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius);
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 3px 0 var(--vp-ink);
  cursor: pointer;
}
.day-cards article[data-live=true] { border-top: 4px solid var(--vp-green); }
.day-cards article[data-active=true] { border-color: var(--vp-cyan); background: var(--vp-panel-2); }
.day-cards article small, .day-scope small, .day-plan-row small { color: var(--ink); font-size: 11px; }
.day-cards .day-title {
  flex: 1;
  justify-content: flex-start;
  text-align: left;
  font-family: var(--vp-font-display);
  font-size: 14px;
  font-weight: 800;
  color: var(--vp-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding-inline: 4px;
}
.day-cards .day-actions .vp-select { flex: auto; }
.day-times { display: grid; gap: 6px; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(60px, 0.85fr); }
.day-times label { min-width: 0; color: var(--ink); font-size: 11px; display: grid; gap: 3px; }
.day-times .vp-input { width: 100%; min-width: 0; max-width: 100%; height: 30px; padding: 2px 4px; letter-spacing: -0.3px; font-variant-numeric: tabular-nums; text-align: center; font-size: var(--vp-text-xs); box-sizing: border-box; }
.day-times input::-webkit-calendar-picker-indicator { width: 10px; margin: 0; padding: 0; }
.day-visibility { gap: 4px; display: grid; grid-template-columns: 0.7fr 1.2fr 1.1fr 0.9fr; }
.day-editor .day-visibility .vp-btn { padding: 4px 2px; font-size: 10.5px; height: 26px; }
.day-visibility .vp-btn[aria-pressed=false] { color: var(--vp-muted); text-decoration: line-through; }
.day-cards article > .vp-btn { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.day-cards .vp-btn.day-custom, .day-scope .vp-btn:nth-child(2)[aria-pressed=true] { background: var(--vp-purple); color: var(--vp-ink); border-color: var(--vp-ink); text-shadow: none; }
.day-notice { color: var(--vp-amber); font-weight: 600; }
.day-notice:empty { display: none; }
.day-scope { padding-bottom: 10px; border-bottom: 1.5px solid var(--vp-border); }
.day-scope small:first-of-type { flex-basis: 100%; }
.day-scope label { margin-top: 3px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.day-scope .vp-input { width: 72px; height: 30px; }
.day-link, .day-plan-row {
  padding: 8px 12px;
  background: var(--vp-panel);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius);
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 3px 0 var(--vp-ink);
}
.day-link {
  border-left: 4px solid var(--vp-amber);
  column-gap: 18px;
}
.day-link input[type=checkbox] {
  width: 17px;
  height: 17px;
  accent-color: var(--vp-amber);
  cursor: pointer;
}
.day-link label, .day-plan-row label { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.day-link label { font-size: var(--vp-text-sm); font-weight: 700; color: var(--vp-text); }
.day-link output {
  margin-left: auto;
  color: var(--vp-amber);
  font-family: var(--vp-font-display);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.day-planner {
  background: var(--vp-surface);
  border: 2.5px solid var(--vp-ink);
  box-shadow: inset 0 2px 0 var(--vp-gloss), var(--vp-shadow-dropdown);
  padding: 20px;
  border-radius: var(--vp-radius-lg);
  width: min(820px, 92vw);
  box-sizing: border-box;
  max-height: 88vh;
}
.day-planner[open] { display: flex; flex-direction: column; gap: 12px; }
.day-planner::backdrop { background: color-mix(in srgb, var(--vp-ink) 72%, transparent); backdrop-filter: blur(4px); }
.day-planner h2 { margin: 0 auto 0 0; font-family: var(--vp-font-display); font-size: 20px; font-weight: 800; color: var(--vp-cyan); }
.day-planner p { color: var(--vp-muted); font-size: 13px; margin: 0; }
.day-rows { display: flex; flex-direction: column; overflow: auto; min-height: 0; padding-right: 5px; }
.day-plan-row { flex: none; }
.day-plan-row strong { font-variant-numeric: tabular-nums; color: var(--ink); }
.day-plan-row .vp-input[type=text] { flex: 1 1 130px; }
.day-plan-row .vp-input[type=number] { width: 70px; }
.day-plan-row label { flex: 1 1 230px; color: var(--ink); font-size: 12px; }
.day-plan-row output { color: var(--accent); min-width: 64px; text-align: center; font-weight: 700; }
.day-planner > .day-actions:last-child .vp-btn:first-child { margin-right: auto; }
.day-editor[inert], .camera-shaders[inert] { opacity: 0.65; }
`;
