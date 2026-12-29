export const MATCH_FLOW_EDITOR_CSS = `
#construction-menu.match-layout { width: min(1520px, 96vw) !important; height: 93vh !important; top: 3.5vh !important; padding: 15px 18px !important; }
.match-config { min-height: 0; min-width: 0; isolation: isolate; }
.match-config > .match-controls { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.match-controls > div:first-child { flex: 1; min-width: 268px; }
.match-controls .day-link { padding: 7px 12px; min-height: 32px; }
.match-controls button[data-active=true] { outline: 2.5px solid var(--vp-cyan); outline-offset: 2px; }

.match-flow {
  --edge: var(--vp-ink);
  --muted: var(--vp-muted);
  --accent: var(--vp-cyan);
  box-sizing: border-box;
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  background: var(--vp-bg);
  border: 2.5px solid var(--vp-ink);
  border-radius: var(--vp-radius-md);
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 4px 0 var(--vp-ink);
  color: var(--vp-text);
  text-align: left;
  font: var(--vp-text-sm)/1.4 var(--vp-font);
}
.match-flow * { box-sizing: border-box; }
.match-flow :is(button, select, input) {
  font: inherit;
  color: var(--vp-text);
  border-radius: var(--vp-radius-sm);
  background: var(--vp-panel-3);
  border: 2px solid var(--vp-ink);
  min-width: 0;
  margin: 0;
}
.match-flow :is(button, select) { cursor: pointer; }
.match-flow button {
  font-size: var(--vp-text-xs);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 9px;
  white-space: nowrap;
  box-shadow: inset 0 1.5px 0 var(--vp-gloss), 0 2px 0 var(--vp-ink);
  transition: transform var(--vp-dur-fast) var(--vp-ease), border-color var(--vp-dur-fast) ease, background-color var(--vp-dur-fast) ease;
}
.match-flow button:hover:not(:disabled),
.match-flow button.on {
  background: var(--vp-surface-hover);
  border-color: var(--vp-cyan);
  transform: translateY(-1px);
}
.match-flow button:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: inset 0 1px 0 var(--vp-gloss), 0 1px 0 var(--vp-ink);
}
.match-flow button:disabled { opacity: 0.42; cursor: default; }
.match-flow :focus-visible { outline: 2.5px solid var(--vp-cyan); outline-offset: 2px; }
.match-flow .mf-main {
  background: var(--vp-cyan);
  color: var(--vp-ink);
  border-color: var(--vp-ink);
}
.match-flow .mf-main:hover:not(:disabled) {
  background: color-mix(in srgb, var(--vp-cyan) 82%, var(--vp-text));
  border-color: var(--vp-ink);
}
.match-flow .mf-danger { color: var(--vp-red); }

.mf-head, .mf-palette, .mf-tools, .mf-foot, .mf-row { display: flex; gap: 6px; align-items: center; }
.mf-head {
  padding: 9px 11px;
  background: var(--vp-panel);
  border-bottom: 2.5px solid var(--vp-ink);
  flex-wrap: wrap;
}
.mf-palette { flex: 1; overflow-x: auto; scrollbar-width: thin; min-width: 200px; flex-wrap: wrap; overflow: visible; gap: 5px; }
.mf-palette button { background: var(--vp-panel-2); flex: none; font-size: 11px; padding: 6px 7px; gap: 5px; }
.mf-palette button:before, .mf-dot {
  content: "";
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
  flex: none;
  background: var(--tone, var(--vp-cyan));
  border: 1.5px solid var(--vp-ink);
}
.mf-palette button:before { width: 8px; height: 8px; }
.mf-palette button[draggable=true] { cursor: grab; }
.mf-tools { gap: 4px; align-self: flex-start; }
.mf-tools button { min-width: 30px; padding-inline: 7px; }

.mf-grid { display: grid; grid-template-columns: minmax(0, 1fr) clamp(245px, 23vw, 310px); min-height: 0; flex: 1; }
.mf-viewport {
  position: relative;
  overflow: hidden;
  touch-action: none;
  cursor: grab;
  user-select: none;
  outline: none;
  background: var(--vp-bg) radial-gradient(var(--vp-panel-2) 1.5px, transparent 1.5px) 0 0 / 22px 22px;
}
.mf-viewport:active { cursor: grabbing; }
.mf-stage { position: absolute; top: 0; left: 0; transform-origin: 0 0; width: 0; height: 0; }
.mf-stage > svg { overflow: visible; position: absolute; pointer-events: none; }

.mf-node {
  cursor: grab;
  position: absolute;
  width: 188px;
  border-radius: var(--vp-radius);
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 4px 0 var(--vp-ink);
  border: 2.5px solid var(--vp-ink);
  background: var(--vp-panel-2);
  padding: 10px 12px 7px;
  touch-action: none;
  line-height: 1.25;
}
.mf-node[data-selected=true] {
  border-color: var(--tone, var(--vp-cyan));
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 0 0 2px color-mix(in srgb, var(--tone, var(--vp-cyan)) 45%, transparent), 0 4px 0 var(--vp-ink);
}
.mf-node[data-running=true] { outline: 2.5px solid var(--vp-cyan); outline-offset: 3px; border-color: var(--vp-cyan); }
.mf-node[data-running=true] .mf-id { color: var(--vp-ink); background: var(--vp-cyan); }
.mf-node[data-offline=true]:not([data-selected=true]) { opacity: 0.64; border-style: dashed; }
.mf-node[data-offline=true] .mf-entry { color: var(--vp-muted); }
.mf-node[data-visited=true] {
  border-color: var(--vp-indigo);
  background: var(--vp-panel);
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 0 0 2px color-mix(in srgb, var(--vp-indigo) 32%, transparent), 0 4px 0 var(--vp-ink);
}
.mf-node[data-visited=true]:not([data-running=true]) .mf-id { background: var(--vp-indigo); color: var(--vp-ink); }
.mf-node .mf-id {
  padding: 2px 6px;
  border-radius: var(--vp-radius-xs);
  border: 1.5px solid var(--vp-ink);
  font: 700 10px/1.2 var(--vp-font-mono);
  background: var(--vp-bg);
  color: var(--vp-text);
}
.mf-node b { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 13px; font-family: var(--vp-font-display); }
.mf-node .mf-summary { height: 23px; padding-top: 5px; color: var(--vp-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 12px; }
.mf-node .mf-in { position: absolute; left: -7px; top: 29px; background: var(--vp-bg); border: 2px solid var(--vp-muted); width: 12px; height: 12px; border-radius: 50%; }
.mf-node .mf-entry { position: absolute; top: -24px; left: 0; color: var(--vp-cyan); font-family: var(--vp-font-display); font-size: 10px; font-weight: 800; letter-spacing: 0.08em; }
.mf-node .mf-entry.mf-extra { color: var(--vp-indigo); white-space: nowrap; }
.mf-node button.mf-out {
  display: flex;
  width: 100%;
  position: relative;
  justify-content: flex-end;
  background: none;
  padding: 0 2px;
  height: 24px;
  border: 0;
  border-top: 1.5px solid var(--vp-border);
  border-radius: 0;
  box-shadow: none;
  color: var(--wire);
  font-size: 11px;
  touch-action: none;
}
.mf-node button.mf-out:hover:not(:disabled) { transform: none; background: transparent; border-color: var(--vp-border); }
.mf-node button.mf-out:disabled { opacity: 0.85; }
.mf-node .mf-out[data-taken=true] { opacity: 1; color: var(--vp-cyan); }
.mf-out:after {
  content: "";
  position: absolute;
  right: -19px;
  height: 12px;
  width: 12px;
  border-radius: 50%;
  background: var(--wire);
  border: 2px solid var(--vp-ink);
  box-shadow: 0 0 0 1px var(--wire);
}
.mf-out:hover:after, .mf-out.on:after { box-shadow: 0 0 0 5px color-mix(in srgb, var(--vp-text) 24%, transparent); }
.mf-out[data-taken=true]:after { background: var(--vp-cyan); box-shadow: 0 0 8px var(--vp-cyan); }
.mf-stage path[data-taken=true] { stroke: var(--vp-cyan); stroke-width: 3; stroke-dasharray: 9 4; }
.match-flow[data-playing=true] .mf-stage path[data-taken=true] { animation: mf-current 1s linear infinite; }
@keyframes mf-current { to { stroke-dashoffset: -26; } }
@media (prefers-reduced-motion: reduce) { .match-flow[data-playing=true] .mf-stage path[data-taken=true] { animation: none; } }

.mf-side {
  overflow-y: auto;
  min-height: 0;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 11px;
  border-left: 2.5px solid var(--vp-ink);
  background: var(--vp-panel);
  scrollbar-width: thin;
}
.mf-side > * { flex: none; }
.mf-side h3, .mf-empty h3 { font-family: var(--vp-font-display); font-size: 16px; font-weight: 800; margin: 0; color: var(--vp-text); }
.mf-side p, .mf-empty p { margin: 0; color: var(--vp-muted); font-size: 12px; line-height: 1.5; }
.mf-side label { display: grid; gap: 5px; color: var(--vp-text); font-size: 12px; font-weight: 600; min-width: 0; }
.mf-side label:is(.mf-check) { display: flex; align-items: center; gap: 7px; }
.mf-side :is(input:not([type=checkbox]), select) { width: 100%; background: var(--vp-panel-3); min-height: 34px; color: var(--vp-text); padding: 5px 8px; }
.mf-side input[type=checkbox] { accent-color: var(--vp-cyan); width: 16px; height: 16px; }
.mf-side .mf-row { flex-wrap: wrap; }
.mf-side .mf-row > * { flex: 1; min-width: 0; }
.mf-side .mf-row button { padding: 6px; font-size: 11px; }
.mf-side .mf-kicker { color: var(--vp-cyan); font-family: var(--vp-font-display); font-size: 10px; letter-spacing: 0.1em; font-weight: 800; text-transform: uppercase; padding-top: 5px; }
.mf-side .mf-example {
  white-space: normal;
  display: grid;
  gap: 4px;
  text-align: left;
  justify-content: stretch;
  padding: 12px;
  background: var(--vp-panel-3);
}
.mf-example strong { font-size: 13px; color: var(--vp-text); font-family: var(--vp-font-display); }
.mf-example span { font-weight: 400; color: var(--vp-muted); }
.mf-side hr { height: 1.5px; border: none; background: var(--vp-border); width: 100%; margin: 1px 0; }

.mf-foot {
  background: var(--vp-panel);
  border-top: 2.5px solid var(--vp-ink);
  padding: 7px 12px;
  font-size: 11px;
  color: var(--vp-muted);
  min-height: 36px;
  gap: 12px;
}
.mf-foot output { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mf-foot strong { color: var(--vp-cyan); font-size: 11px; font-family: var(--vp-font-display); }

.mf-empty {
  position: absolute;
  inset: 0;
  margin: auto;
  width: min(420px, 84%);
  height: max-content;
  text-align: center;
  display: grid;
  gap: 12px;
  justify-items: center;
  cursor: default;
  padding: 20px;
  background: color-mix(in srgb, var(--vp-panel) 92%, transparent);
  border: 2.5px solid var(--vp-ink);
  border-radius: var(--vp-radius-md);
  box-shadow: inset 0 2px 0 var(--vp-gloss), var(--vp-shadow-card);
}
.mf-empty h3 { font-size: 21px; }
.mf-empty p { max-width: 325px; font-size: 13px; }
.mf-empty .mf-row { flex-wrap: wrap; justify-content: center; }

.mf-preview { display: flex; gap: 14px; align-items: center; margin-bottom: 6px; }
.mf-preview span {
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  background: var(--vp-panel-3);
  box-shadow: 0 2px 0 var(--vp-ink);
  padding: 10px 13px;
  color: var(--vp-text);
  position: relative;
  font-size: 12px;
  font-weight: 700;
}
.mf-preview span + span:before { content: ""; position: absolute; top: 50%; left: -16px; width: 14px; border-top: 2px solid var(--vp-cyan); }
.mf-preview span:first-child { color: var(--vp-cyan); border-color: var(--vp-cyan); }

.mf-running {
  display: grid;
  gap: 5px;
  color: var(--vp-cyan);
  padding: 8px 10px;
  background: var(--vp-panel-3);
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
}
.mf-lane { display: flex; align-items: center; gap: 5px; font-size: 12px; font-variant-numeric: tabular-nums; }
.mf-lane span { flex: 1; }
.mf-lane button { width: 26px; height: 24px; padding: 0; }
.match-flow .mf-warning { color: var(--vp-amber); }

.mf-trace { display: grid; gap: 5px; max-height: 205px; overflow: auto; scrollbar-width: thin; color: var(--vp-muted); font-size: 12px; }
.mf-trace button { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; text-align: left; padding: 6px 9px; background: var(--vp-panel-3); border-color: var(--vp-ink); }
.mf-trace small { grid-column: 1 / -1; font: 10px var(--vp-font-mono); color: var(--vp-muted); }
.mf-trace b { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--vp-text); }
.mf-trace span { color: var(--vp-cyan); }
.mf-trace button:first-child { border-color: var(--vp-cyan); }

.mf-picker { display: grid; gap: 6px; font-size: 12px; color: var(--vp-text); min-width: 0; }
.mf-picker > button { justify-content: space-between; min-height: 34px; color: var(--vp-cyan); }
.mf-picker > button span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mf-sources {
  max-height: min(250px, 30vh);
  overflow: auto;
  scrollbar-width: thin;
  overscroll-behavior: contain;
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-sm);
  background: var(--vp-bg);
}
.mf-sources summary { cursor: pointer; padding: 8px 10px; color: var(--vp-text); font-weight: 700; }
.mf-sources details + details { border-top: 1.5px solid var(--vp-border); }
.mf-sources summary small { float: right; color: var(--vp-cyan); font: 11px var(--vp-font-mono); }
.mf-sources details[open] summary, .mf-sources summary:hover { background: var(--vp-panel-2); color: var(--vp-cyan); }
.mf-sources button { display: grid; gap: 2px; justify-content: start; border: none; border-radius: 0; box-shadow: none; width: 100%; background: var(--vp-panel-3); text-align: left; white-space: normal; overflow-wrap: anywhere; padding: 8px 12px; }
.mf-sources button small { color: var(--vp-muted); font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mf-sources p { padding: 8px 10px; }

.mf-starts {
  display: grid;
  gap: 6px;
  padding: 10px;
  border-radius: var(--vp-radius-sm);
  border: 2px solid var(--vp-ink);
  background: var(--vp-panel-3);
}
.mf-starts strong { font-size: 12px; color: var(--vp-indigo); font-family: var(--vp-font-display); }
.mf-side .mf-starts p { font-size: 11px; }
.mf-side .mf-add-start { color: var(--vp-text); background: var(--vp-panel-2); border-color: var(--vp-ink); }
.mf-side .mf-victory button { white-space: normal; color: var(--vp-green); background: var(--vp-panel-3); border-color: var(--vp-ink); line-height: 1.35; }
.mf-comparison { display: grid; gap: 8px; grid-template-columns: minmax(0, 1fr) 72px; }
.mf-side .mf-reading {
  white-space: pre-line;
  line-height: 1.65;
  background: var(--vp-panel-3);
  color: var(--vp-cyan);
  padding: 10px;
  border: 2px solid var(--vp-ink);
  border-left: 4px solid var(--vp-cyan);
  border-radius: var(--vp-radius-sm);
  overflow-wrap: anywhere;
}

.mf-node .mf-origin {
  position: absolute;
  right: 0;
  top: -23px;
  font-size: 10px;
  font-weight: 700;
  line-height: 16px;
  padding: 0 6px;
  border: 1.5px solid var(--vp-ink);
  border-radius: var(--vp-radius-pill);
  color: var(--vp-cyan);
  background: var(--vp-panel-3);
}
.mf-node[data-origin="Mapa"] .mf-origin { background: var(--vp-panel); color: var(--vp-indigo); }
.mf-node[data-origin="Ajustado"] .mf-origin { background: var(--vp-panel); color: var(--vp-text); }
.mf-node[data-origin="Victoria"] .mf-origin { background: var(--vp-panel-3); color: var(--vp-amber); }
.mf-node[data-origin] .mf-entry { font-size: 9px; letter-spacing: 0.04em; top: -20px; }

.match-layout > .construction-tabs { font-size: 16px !important; white-space: nowrap; gap: 26px !important; margin-bottom: 12px !important; }
.match-layout > .construction-help { display: none; }

@media (max-width: 950px) {
  .mf-grid { grid-template-columns: minmax(0, 1fr) 230px; }
  .mf-side { padding: 10px; }
  .mf-tools { gap: 2px; }
  .mf-tools button { min-width: 24px; padding: 6px; }
  .match-controls .day-link { font-size: 11px; column-gap: 8px; }
  .mf-foot > span { display: none; }
}
@media (max-height: 740px) {
  .match-config, .match-config > div { gap: 5px !important; }
  .match-config .match-controls > div { padding: 4px 7px !important; }
  .mf-head { padding: 5px; }
  .mf-foot { min-height: 26px; padding: 4px 10px; }
}
`;
