export const MATCH_FLOW_EDITOR_CSS = `
#construction-menu.match-layout{width:min(1520px,96vw)!important;height:93vh!important;top:3.5vh!important;padding:15px 18px!important}
.match-config{min-height:0;min-width:0;isolation:isolate}
.match-config>.match-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.match-controls>div:first-child{flex:1;min-width:268px;background:var(--vp-bg)!important;border-color:var(--vp-panel-2)!important}
.match-controls .day-link{padding:7px 12px;background:var(--vp-bg);border-color:var(--vp-panel-2);min-height:32px}
.match-controls button{border-radius:6px!important;background:var(--vp-panel)!important}
.match-controls button[data-active=true]{outline:1px solid #49dbbb}
.match-flow{--edge:var(--vp-panel-2);--muted:var(--vp-muted);--accent:#62e5c2;box-sizing:border-box;display:flex;flex:1;min-height:0;flex-direction:column;overflow:hidden;background:var(--vp-bg);border:1px solid var(--edge);border-radius:11px;color:var(--vp-text);text-align:left;font:13px/1.4 var(--vp-font)}
.match-flow *{box-sizing:border-box}
.match-flow :is(button,select,input){font:inherit;color:inherit;border-radius:6px;background:var(--vp-panel-3);border:1px solid var(--vp-panel-2);min-width:0;margin:0}
.match-flow :is(button,select){cursor:pointer}
.match-flow button{font-size:12px;font-weight:550;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:6px 9px;white-space:nowrap}
.match-flow button:hover:not(:disabled),.match-flow button.on{background:var(--vp-panel-2);border-color:#71adbf}
.match-flow button:disabled{opacity:.38;cursor:default}
.match-flow :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.match-flow .mf-main{background:#6ae2be;color:var(--vp-bg);border-color:transparent}
.match-flow .mf-main:hover:not(:disabled){background:#94f7da}
.match-flow .mf-danger{color:#ff9c9c}
.mf-head,.mf-palette,.mf-tools,.mf-foot,.mf-row{display:flex;gap:6px;align-items:center}
.mf-head{padding:9px 11px;background:var(--vp-panel-3);border-bottom:1px solid var(--edge);flex-wrap:wrap}
.mf-palette{flex:1;overflow-x:auto;scrollbar-width:thin;min-width:200px}
.mf-palette button{background:var(--vp-panel)}
.mf-palette button:before,.mf-dot{content:"";width:8px;height:8px;border-radius:50%;display:inline-block;flex:none;background:var(--tone,#8cefd8)}
.mf-palette button[draggable=true]{cursor:grab}
.mf-tools{gap:4px}
.mf-tools button{min-width:30px}
.mf-grid{display:grid;grid-template-columns:minmax(0,1fr) clamp(245px,23vw,310px);min-height:0;flex:1}
.mf-viewport{position:relative;overflow:hidden;touch-action:none;cursor:grab;user-select:none;outline:none;background:var(--vp-bg) radial-gradient(var(--vp-panel-2) 1px,transparent 1.25px) 0 0/20px 20px}
.mf-viewport:active{cursor:grabbing}
.mf-stage{position:absolute;top:0;left:0;transform-origin:0 0;width:0;height:0}
.mf-stage>svg{overflow:visible;position:absolute;pointer-events:none}
.mf-node{cursor:grab;position:absolute;width:184px;border-radius:10px;box-shadow:0 5px 14px #0005;border:1px solid var(--vp-surface-hover);background:var(--vp-panel-3);padding:10px 12px 7px;touch-action:none;line-height:1.25}
.mf-node[data-selected=true]{border-color:var(--tone);box-shadow:0 0 0 2px color-mix(in srgb,var(--tone) 27%,transparent),0 7px 15px #0005}
.mf-node[data-running=true]{outline:2px solid var(--accent);outline-offset:3px}
.mf-node[data-running=true] .mf-id{color:var(--vp-bg);background:var(--accent)}
.mf-node .mf-id{padding:2px 5px;border-radius:4px;font:10px/1.2 ui-monospace,monospace;background:var(--vp-bg);color:var(--vp-text)}
.mf-node b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px}
.mf-node .mf-summary{height:23px;padding-top:5px;color:var(--vp-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px}
.mf-node .mf-in{position:absolute;left:-6px;top:29px;background:var(--vp-bg);border:2px solid var(--vp-muted);width:11px;height:11px;border-radius:50%}
.mf-node .mf-entry{position:absolute;top:-24px;left:0;color:#70e8cc;font-size:10px;font-weight:750;letter-spacing:.09em}
.mf-node button.mf-out{display:flex;width:100%;position:relative;justify-content:flex-end;background:none;padding:0 2px;height:24px;border:0;border-top:1px solid var(--vp-panel-2);border-radius:0;color:var(--wire);font-size:11px}
.mf-out:after{content:"";position:absolute;right:-19px;height:12px;width:12px;border-radius:50%;background:var(--wire);border:2px solid var(--vp-panel-3);box-shadow:0 0 0 1px var(--wire)}
.mf-out:hover:after,.mf-out.on:after{box-shadow:0 0 0 5px #ffffff38}
.mf-side{overflow-y:auto;min-height:0;padding:14px;display:flex;flex-direction:column;gap:11px;border-left:1px solid var(--edge);background:var(--vp-bg);scrollbar-width:thin}
.mf-side>*{flex:none}
.mf-side h3,.mf-empty h3{font-size:16px;letter-spacing:-.02em;margin:0;color:var(--vp-text)}
.mf-side p,.mf-empty p{margin:0;color:var(--vp-muted);font-size:12px;line-height:1.5}
.mf-side label{display:grid;gap:5px;color:var(--vp-text);font-size:12px;min-width:0}
.mf-side label:is(.mf-check){display:flex;align-items:center;gap:7px}
.mf-side :is(input:not([type=checkbox]),select){width:100%;background:var(--vp-bg);min-height:33px;color:var(--vp-text);padding:5px 7px}
.mf-side input[type=checkbox]{accent-color:var(--accent)}
.mf-side .mf-row>*{flex:1;min-width:0}
.mf-side .mf-row button{padding:6px}
.mf-side .mf-kicker{color:var(--accent);font-size:10px;letter-spacing:.12em;font-weight:700;text-transform:uppercase;padding-top:5px}
.mf-side .mf-example{white-space:normal;display:grid;gap:4px;text-align:left;justify-content:stretch;padding:12px;background:var(--vp-panel-3)}
.mf-example strong{font-size:13px;color:var(--vp-text)}
.mf-example span{font-weight:400;color:var(--vp-muted)}
.mf-side hr{height:1px;border:none;background:var(--edge);width:100%;margin:1px 0}
.mf-foot{background:var(--vp-panel-3);border-top:1px solid var(--edge);padding:7px 12px;font-size:11px;color:var(--muted);min-height:34px}
.mf-foot output{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mf-foot strong{color:var(--accent);font-size:11px}
.mf-empty{position:absolute;inset:0;margin:auto;width:min(410px,82%);height:max-content;text-align:center;display:grid;gap:12px;justify-items:center;cursor:default}
.mf-empty h3{font-size:21px}
.mf-empty p{max-width:325px;font-size:13px}
.mf-empty .mf-row{flex-wrap:wrap;justify-content:center}
.mf-preview{display:flex;gap:14px;align-items:center;margin-bottom:6px}
.mf-preview span{border:1px solid var(--vp-surface-hover);border-radius:9px;background:var(--vp-panel-3);padding:10px 13px;color:var(--vp-text);position:relative;font-size:12px}
.mf-preview span+span:before{content:"";position:absolute;top:50%;left:-15px;width:14px;border-top:1px solid var(--accent)}
.mf-preview span:first-child{color:var(--accent);border-color:var(--vp-muted)}
.mf-running{color:var(--accent);padding:7px 9px;background:var(--vp-panel-3);border-radius:5px}
.match-flow .mf-warning{color:#ffc385}
@media(max-width:950px){.mf-grid{grid-template-columns:minmax(0,1fr) 230px}.mf-side{padding:10px}.mf-tools{gap:2px}.mf-tools button{min-width:24px;padding:6px}.match-controls .day-link{font-size:11px;column-gap:8px}.mf-foot>span{display:none}}
@media(max-height:740px){.match-config,.match-config>div{gap:5px!important}.match-config .match-controls>div{padding:4px 7px!important}.mf-head{padding:5px}.mf-foot{min-height:26px;padding:4px 10px}}

.match-layout>.construction-tabs{font-size:16px!important;white-space:nowrap;gap:26px!important;margin-bottom:12px!important}
.match-layout>.construction-help{display:none}
.mf-palette{flex-wrap:wrap;overflow:visible;gap:5px}
.mf-palette button{flex:none;font-size:11px;padding:6px 7px;gap:5px}
.mf-palette button:before{width:6px;height:6px}
.mf-tools{align-self:flex-start}
.mf-side .mf-row{flex-wrap:wrap}
.mf-side .mf-row button{font-size:11px}

.mf-palette button{padding:6px 5px;gap:4px}
.mf-palette{gap:4px}
.mf-node button.mf-out:disabled{opacity:.85}
.mf-node button.mf-out{touch-action:none}
.mf-foot{gap:12px}
.mf-side .mf-example strong{letter-spacing:0}

.mf-running{display:grid;gap:5px}
.mf-lane{display:flex;align-items:center;gap:5px;font-size:12px;font-variant-numeric:tabular-nums}
.mf-lane span{flex:1}
.mf-lane button{width:26px;height:24px;padding:0}
.mf-palette button{padding-inline:4px}
.mf-tools button{padding-inline:7px}

.mf-node[data-offline=true]:not([data-selected=true]){opacity:.64;border-style:dashed}
.mf-node[data-offline=true] .mf-entry{color:var(--vp-muted)}
.mf-node[data-visited=true]{border-color:#72c2ff;background:var(--vp-panel);box-shadow:0 0 0 2px #62b8ff24}
.mf-node[data-visited=true]:not([data-running=true]) .mf-id{background:#95d2ff;color:var(--vp-panel-3)}
.mf-node[data-running=true]{background:var(--vp-panel-3);border-color:#62e5c2}
.mf-node .mf-out[data-taken=true]{opacity:1;color:#a5dcff}
.mf-out[data-taken=true]:after{background:#92d5ff;box-shadow:0 0 7px #72c2ff}
.mf-stage path[data-taken=true]{stroke:#86ccff;stroke-width:3;stroke-dasharray:9 4}
.match-flow[data-playing=true] .mf-stage path[data-taken=true]{animation:mf-current 1s linear infinite}
@keyframes mf-current{to{stroke-dashoffset:-26}}
@media (prefers-reduced-motion:reduce){.match-flow[data-playing=true] .mf-stage path[data-taken=true]{animation:none}}
.mf-trace{display:grid;gap:4px;max-height:205px;overflow:auto;scrollbar-width:thin;color:var(--muted);font-size:12px}
.mf-trace button{display:grid;grid-template-columns:1fr auto;gap:2px 8px;text-align:left;padding:6px 9px;background:var(--vp-panel-3);border-color:var(--vp-panel-2)}
.mf-trace small{grid-column:1/-1;font:10px ui-monospace,monospace;color:var(--vp-muted)}
.mf-trace b{min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--vp-text)}
.mf-trace span{color:#91d3ff}
.mf-trace button:first-child{border-color:#5695bf}

.mf-picker{display:grid;gap:6px;font-size:12px;color:var(--vp-text);min-width:0}
.mf-picker>button{justify-content:space-between;min-height:34px;color:var(--accent)}
.mf-picker>button span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mf-sources{max-height:min(250px,30vh);overflow:auto;scrollbar-width:thin;overscroll-behavior:contain;border:1px solid var(--vp-surface-hover);border-radius:7px;background:var(--vp-bg)}
.mf-sources summary{cursor:pointer;padding:8px 10px;color:var(--vp-text);font-weight:600}
.mf-sources details+details{border-top:1px solid var(--vp-panel)}
.mf-sources summary small{float:right;color:var(--accent);font:11px monospace}
.mf-sources details[open] summary,.mf-sources summary:hover{background:var(--vp-panel);color:var(--accent)}
.mf-sources button{display:grid;gap:2px;justify-content:start;border:none;border-radius:0;width:100%;background:var(--vp-panel-3);text-align:left;white-space:normal;overflow-wrap:anywhere;padding:8px 12px}
.mf-sources button small{color:var(--vp-muted);font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mf-sources p{padding:8px 10px}

.mf-node .mf-entry.mf-extra{color:#a5cdff;white-space:nowrap}
.mf-starts{display:grid;gap:6px;padding:9px;border-radius:8px;border:1px solid var(--vp-surface-hover);background:var(--vp-panel-3)}
.mf-starts strong{font-size:12px;color:#a5cdff}
.mf-side .mf-starts p{font-size:11px}
.mf-side .mf-add-start{color:var(--vp-text);background:var(--vp-panel-2);border-color:#427ca5}
.mf-side .mf-victory button{white-space:normal;color:#9bf2d7;background:var(--vp-panel-3);border-color:var(--vp-surface-hover);line-height:1.35}
.mf-comparison{display:grid;gap:8px;grid-template-columns:minmax(0,1fr) 72px}
.mf-side .mf-reading{white-space:pre-line;line-height:1.65;background:var(--vp-panel-3);color:#83e9df;padding:10px;border:1px solid #2a6170;border-radius:8px;overflow-wrap:anywhere}
.mf-node .mf-origin{position:absolute;right:0;top:-23px;font-size:10px;font-weight:650;line-height:16px;padding:0 5px;border:1px solid var(--vp-surface-hover);border-radius:5px;color:#85edd8;background:var(--vp-panel-3)}
.mf-node[data-origin="Mapa"] .mf-origin{background:var(--vp-panel);border-color:var(--vp-surface-hover);color:#a5cdff}
.mf-node[data-origin="Ajustado"] .mf-origin{background:var(--vp-panel);border-color:var(--vp-muted);color:var(--vp-text)}
.mf-node[data-origin="Victoria"] .mf-origin{background:var(--vp-panel-3);border-color:var(--vp-surface-hover);color:#ffda8a}
.mf-node[data-origin] .mf-entry{font-size:9px;letter-spacing:.04em;top:-20px}
`;
