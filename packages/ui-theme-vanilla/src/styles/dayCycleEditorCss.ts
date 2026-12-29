export const DAY_CYCLE_EDITOR_CSS = `
.day-editor, .day-nav, .day-plan-row, .day-rows {display:grid;gap:10px;min-width:0;grid-template-columns:minmax(0,1fr)}
.day-editor, .day-planner, .day-link, .day-scope {
  color-scheme:dark;color:var(--vp-text);font:13px/1.4 var(--vp-font);min-width:0;
  --ink:var(--vp-muted);--accent:#72ebd8;--stroke:var(--vp-panel-2);accent-color:#65dfcd;
}
.day-actions, .day-link, .day-scope, .day-visibility {
  display:flex;align-items:center;flex-wrap:wrap;gap:6px;
}
:is(.day-editor,.day-planner,.day-link,.day-scope) :is(button,select,input:not([type=radio],[type=checkbox])) {
  background:var(--vp-panel);color:var(--vp-text);border-radius:6px;border:1px solid var(--stroke);padding:6px 9px;
  font-size:12px;font-family:inherit;box-sizing:border-box;min-width:0;max-width:100%;
}
:is(.day-editor,.day-planner,.day-scope) :is(button,select) {cursor:pointer}
:is(.day-editor,.day-planner,.day-scope) button:hover:enabled {background:var(--vp-panel-2);border-color:var(--vp-muted)}
:is(.day-editor,.day-planner,.day-scope) :disabled {opacity:.45;cursor:default}
:is(.day-editor,.day-planner,.day-scope) :is(button.day-primary,button[aria-pressed=true],.day-tab[data-active=true] button:first-child) {
  background:var(--vp-panel);border-color:#418e85;color:#a3fff0;
}
.day-nav .day-actions span {margin-right:auto;color:var(--ink);font-size:12px}
.day-tabs {display:flex;overflow-x:auto;gap:6px;scrollbar-width:thin;padding-bottom:3px}
.day-tab {display:flex;flex:none}
.day-tab button:first-child {border-radius:6px 0 0 6px;white-space:nowrap;max-width:180px;overflow:hidden;text-overflow:ellipsis}
.day-tab button.day-duplicate {border-radius:0 6px 6px 0;padding:0 7px;opacity:.65;font-size:17px}
.day-tab:hover .day-duplicate,.day-tab:focus-within .day-duplicate {opacity:1;color:var(--accent)}
.day-tab:is(:hover,:focus-within) .day-duplicate::after {content:" Duplicar ciclo";font-size:11px;vertical-align:2px}
.day-strip {position:relative;display:flex;border-radius:6px;isolation:isolate;margin:4px 0}
.day-editor .day-strip button {overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:9px 0;border-radius:0;border:0;border-right:1px solid #fff6;font-weight:650;text-shadow:0 1px 4px var(--vp-ink);color:white;box-shadow:inset 0 0 0 30px #0a142155}
.day-strip button:first-of-type {border-radius:6px 0 0 6px}
.day-strip button:last-child {border-radius:0 6px 6px 0}
.day-strip button.day-custom {border-bottom:3px solid #cbb0ff}
.day-strip i {pointer-events:none;position:absolute;top:-4px;bottom:-4px;width:2px;z-index:1;background:white;box-shadow:0 0 5px var(--vp-ink)}
.day-strip i::before {content:"";position:absolute;top:-2px;left:-3px;width:8px;height:8px;border-radius:100%;background:white}
.day-cards {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(222px,100%),1fr));gap:8px}
.day-cards article {min-width:0;display:grid;grid-template-columns:minmax(0,1fr);align-content:start;gap:8px;padding:10px;background:var(--vp-panel-3);border:1px solid var(--vp-panel-2);border-radius:9px;cursor:pointer}
.day-cards article[data-live=true] {box-shadow:inset 0 3px #63dbc9}
.day-cards article[data-active=true] {border-color:#66dacc;background:var(--vp-panel)}
.day-cards article small,.day-scope small,.day-plan-row small {color:var(--ink);font-size:11px}
.day-cards button.day-title {flex:1;text-align:left;font-size:14px;font-weight:650;color:var(--vp-text);background:transparent;padding:3px 0;border:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.day-cards .day-actions :is(select,button:not(.day-title)) {padding:4px 7px}
.day-cards .day-actions select {flex:auto}
.day-times {display:grid;gap:5px;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 54px}
.day-times label {min-width:0;color:var(--ink);font-size:11px;display:grid;gap:3px}
.day-times input[type=time], .day-times input[type=number] {width:100%;padding:4px 1px;letter-spacing:-.4px;font-variant-numeric:tabular-nums;background:var(--vp-bg);text-align:center}
.day-times input::-webkit-calendar-picker-indicator {width:10px;margin:0;padding:0}
.day-visibility {gap:4px;display:grid;grid-template-columns:.7fr 1.2fr 1.1fr .9fr}
.day-editor .day-visibility button {flex:auto;padding:4px 2px;font-size:10.5px}
.day-visibility button[aria-pressed=false] {color:var(--vp-muted);text-decoration:line-through}
.day-cards article>button {overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.day-cards button.day-custom,.day-scope button:nth-child(2)[aria-pressed=true] {background:var(--vp-panel-2);color:var(--vp-text);border-color:#9279c5}
.day-notice {color:#ffca88}
.day-notice:empty {display:none}
.day-scope {padding-bottom:10px;border-bottom:1px solid var(--stroke)}
.day-scope small:first-of-type {flex-basis:100%}
.day-scope label {margin-top:3px}
.day-scope input {width:68px}
.day-link, .day-plan-row {padding:10px;background:var(--vp-panel-3);border:1px solid var(--stroke);border-radius:7px}
.day-link, .day-scope label, .day-plan-row label, .day-link label {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.day-link {column-gap:24px}
.day-link output {margin-left:auto;color:var(--accent);font-variant-numeric:tabular-nums}
.day-planner {background:var(--vp-bg);border:1px solid var(--vp-surface-hover);padding:20px;border-radius:14px;width:min(820px,92vw);box-sizing:border-box;max-height:88vh}
.day-planner[open] {display:flex;flex-direction:column;gap:12px}
.day-planner::backdrop {background:#070c12cf}
.day-planner h2 {margin:0 auto 0 0;font-size:20px}
.day-planner p {color:var(--vp-muted);font-size:13px;margin:0}
.day-rows {display:flex;flex-direction:column;overflow:auto;min-height:0;padding-right:5px}
.day-plan-row {flex:none}
.day-plan-row strong {font-variant-numeric:tabular-nums;color:var(--ink)}
.day-plan-row input[type=text] {flex:1 1 130px}
.day-plan-row input[type=number] {width:70px}
.day-plan-row label {flex:1 1 230px;color:var(--ink);font-size:12px}
.day-plan-row output {color:var(--accent);min-width:64px;text-align:center}
.day-planner>.day-actions:last-child button:first-child {margin-right:auto}
.day-editor[inert],.camera-shaders[inert] {opacity:.65}
`;
