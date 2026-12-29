export const SERVER_SETTINGS_CSS = `
.room-settings,.spawn-settings{font:13px/1.45 var(--vp-font);color:var(--vp-text);--line:var(--vp-panel-2);--accent:#6ce6c9}
.room-settings{padding:14px;background:var(--vp-bg);border-radius:10px;display:grid;gap:14px}
.room-settings .rs-header,.room-settings .rs-stages{display:flex;gap:9px;align-items:center}
.room-settings .rs-header>:first-child{margin-right:auto}
.room-settings small{color:var(--accent);letter-spacing:1.25px;font-size:10px;font-weight:750}
.room-settings h3,.room-settings h4{margin:0;font-size:18px;color:var(--vp-text)}
.room-settings h4{font-size:14px}
.room-settings button{color:var(--vp-text);background:var(--vp-panel);padding:8px 13px;border:1px solid var(--vp-surface-hover);cursor:pointer;border-radius:7px;font:600 13px system-ui}
.room-settings button:hover:enabled{background:var(--vp-panel-2);border-color:#8dbbdb}
.rs-stages button{flex:1;display:grid;text-align:left;gap:3px;padding:12px 16px;background:var(--vp-bg)}
.rs-stages button.current{background:var(--vp-panel-3);border-color:#4ab79e;opacity:1;cursor:default}
.rs-stages button strong{font-size:16px;color:var(--vp-text)}
.rs-stages button span,.rs-note,.spawn-settings small{font-size:12px;color:var(--vp-muted);font-weight:400}
.rs-arrow{font-size:24px;color:#6ce6c9}
.rs-layout{display:grid;grid-template-columns:minmax(300px,.95fr) minmax(325px,1.15fr);gap:14px;align-items:start}
.rs-layout section,.spawn-settings,.rs-preview{display:grid;gap:10px}
.rs-layout section{border:1px solid var(--line);border-radius:9px;padding:15px;background:var(--vp-bg)}
.room-settings p{margin:0}
.rs-layout section>h4:not(:first-child),.rs-preview{border-top:1px solid var(--line);padding-top:12px}
.rs-preview:first-child{border:none;padding-top:0}
.rs-note,.rs-alert{line-height:1.5}
.rs-alert{color:#ffca8d}
.rs-layout label,.spawn-settings label{display:flex;justify-content:space-between;gap:8px;align-items:center;margin:0;font:13px system-ui;color:var(--vp-text)}
.rs-layout :is(select,input),.spawn-settings :is(select,input){font:13px system-ui;border:1px solid var(--vp-surface-hover);border-radius:6px;color:var(--vp-text);background:var(--vp-bg);width:48%;padding:7px;min-width:0;box-sizing:border-box}
.rs-layout input[type=number],.spawn-settings input[type=number]{width:86px}
.rs-layout input[type=checkbox],.spawn-settings input[type=checkbox]{width:17px;height:17px;accent-color:#61dec2}
.rs-layout table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
.rs-layout td,.rs-layout th{text-align:left;padding:7px;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
.rs-layout th{font-size:11px;color:var(--vp-muted);background:var(--vp-bg)}
.rs-layout td:nth-child(2){color:var(--accent)}
.rs-layout details{background:var(--vp-bg);border:1px solid var(--line);padding:9px;border-radius:6px}
.rs-layout summary{cursor:pointer;color:var(--vp-text)}
.spawn-settings{padding:10px 0;min-width:0}
@media(max-width:840px){.rs-layout{grid-template-columns:1fr}.room-settings .rs-header{flex-wrap:wrap}.rs-stages button{padding:9px}}
.room-settings .rs-add-portal,.rs-layout details.rs-portal{background:var(--vp-panel-3);border-color:#23768b;color:#75e6ef}
.rs-layout .rs-portal summary{color:#8fecf4;font-weight:600}
.rs-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
.rs-summary div,.rs-demo{display:grid;gap:3px;background:var(--vp-bg);border-radius:9px;padding:10px;text-align:center;color:var(--vp-muted);font-size:12px}
.rs-summary strong{font-size:20px;color:var(--accent)}
.rs-demo{border:1px solid var(--vp-panel-2);margin:10px 0}
.rs-demo strong{font-size:16px;color:var(--vp-text)}
.rs-profile,.rs-combos{display:grid;gap:9px;min-width:0}
.rs-profile>small{padding-top:10px;border-top:1px solid var(--vp-surface-hover)}
.rs-presets{display:flex;gap:6px;flex-wrap:wrap}
.rs-profile button,.rs-combos button{font-size:12px;padding:7px 9px}
.rs-base{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 28px;gap:6px;padding:8px;border-radius:8px;background:var(--vp-bg)}
.rs-layout .rs-base :is(input,select){width:100%}
.rs-base button{grid-area:1/3/3/4;padding:4px}
.rs-combos button{display:flex;align-items:center;justify-content:space-between;text-align:left;gap:8px;overflow-wrap:anywhere}
.rs-combos span{color:var(--vp-muted);text-align:right}
.room-settings button[aria-pressed=true]{background:var(--vp-panel);border-color:#5bdec0;color:#a0fbe8}
.rs-flow-profile:not([hidden]){display:flex;align-items:center;gap:12px;padding:6px 10px;border:1px solid var(--vp-panel-2);border-radius:9px;background:var(--vp-panel-3);color:#8ce8d9;font:600 13px system-ui}
.rs-flow-profile :is(select,button){padding:6px 10px;border-radius:6px;border:1px solid var(--vp-surface-hover);color:var(--vp-text);background:var(--vp-panel);font:inherit}
.rs-flow-profile button{margin-left:auto;cursor:pointer}
@media(min-width:1000px){.rs-layout .rs-sticky{position:sticky;top:0}}
.rs-layout .rs-base label{display:grid;gap:4px;color:var(--vp-muted);font-size:11px}
.rs-layout .rs-base label>*{min-width:0}
.rs-combos,.rs-mix-rows{max-height:175px;overflow:auto}
.rs-mix,.rs-mix-rows{display:grid;gap:6px}
.rs-mix{border-top:1px solid var(--line);padding-top:12px}
.rs-mix-rows label{padding:0 6px}
.rs-mix-rows input[type=number]{width:64px;padding:4px 6px}
.room-settings .spawn-settings small{letter-spacing:normal}
.rs-groups,.rs-launcher{display:grid;gap:11px;min-width:0;background:var(--vp-bg);border:1px solid var(--vp-surface-hover);border-radius:10px;padding:12px}
.rs-launcher .rs-presets{align-items:center}
.room-settings .rs-launcher button{padding:6px 9px}
.room-settings .rs-group-toggle{text-align:left;color:#89f2dd;border-color:#307666;background:var(--vp-panel-3)}
.rs-group-toggle::after{content:"＋";float:right}
.rs-group-toggle[aria-expanded=true]::after{content:"−"}
.rs-layout .rs-groups .rs-header select{flex:1}
.rs-members{display:grid;max-height:174px;overflow:auto}
.rs-member{display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--line);padding:5px 0;overflow-wrap:anywhere;flex-wrap:wrap}
.rs-member .rs-note{margin-left:auto}
.rs-member select{max-width:32%}
.rs-group-tabs{display:flex;gap:3px;overflow:auto;border-bottom:1px solid #42718a}
.room-settings .rs-group-tabs button{white-space:nowrap;background:transparent;border:none;border-radius:6px 6px 0 0;padding:8px}
.room-settings .rs-group-tabs [aria-selected=true]{background:var(--vp-panel);color:#83ffde;box-shadow:inset 0 -2px #59d9c9}
.room-settings button:disabled{opacity:.6;cursor:default}
.room-settings .rs-launcher button[data-recommended=true]{background:var(--vp-panel);border-color:#54cdb4;color:#9af6dc}
.rs-badge{display:inline-flex;align-items:center;gap:6px;max-width:100%;font:600 11px/1.45 system-ui;overflow-wrap:anywhere;vertical-align:middle;color:var(--vp-text)}
.rs-badge::before{content:"";display:inline-block;flex:none;width:9px;height:9px;border-radius:50%;background:var(--badge);box-shadow:0 0 0 1px #ffffff40}
.rs-badge.rs-group-tag::before{border-radius:2px}
.rs-badge.rs-group-tag{margin:0;color:var(--badge);background:var(--vp-panel-3);padding:3px 7px}
.rs-layout summary .rs-badge,#construction-menu .rs-logic-spawn .rs-badge{margin-inline-start:6px}
.rs-launcher .rs-group-tag{min-width:85px}
.rs-base-heading,.rs-origin{display:flex;align-items:center;flex-wrap:wrap;gap:7px}
.rs-base-heading{justify-content:space-between;border-top:1px solid var(--vp-surface-hover);padding-top:9px}
.rs-base .rs-spawn-field{display:grid;gap:4px;font:11px system-ui;color:var(--vp-muted);min-width:0}
.rs-name{display:flex;align-items:center;gap:4px;min-width:0}
.rs-name :is(strong,select,input){min-width:0;flex:1;overflow-wrap:anywhere}
.rs-profile .rs-name button,.rs-profile .rs-origin button{grid-area:auto;height:auto;padding:4px 7px;align-self:center}
.rs-profile .rs-name button{font-size:17px;line-height:1.3;color:#93e4da}
.rs-origin{grid-column:1/-1;border-top:1px solid var(--vp-panel-2);padding-top:6px;color:var(--vp-muted);font-size:11px;overflow-wrap:anywhere}
.rs-layout .rs-base label{justify-content:stretch}
.rs-role-field{display:flex;align-items:center;min-width:0;position:relative}
.rs-role-field .rs-role-tag{position:absolute;left:9px;pointer-events:none}
.rs-base .rs-role-field select{width:100%;padding-left:24px}
.rs-profile .rs-origin button{margin-left:auto;font-size:11px;padding:3px 6px}
.rs-point-list>div{align-items:center}
.rs-point-list .rs-name{min-width:0}
@media(max-width:650px){.rs-point-list>div{grid-template-columns:22px minmax(0,1fr)}}
.portal-choices{display:grid;gap:10px;min-width:0;padding:10px;background:var(--vp-bg);border:1px solid var(--vp-panel-2);border-radius:9px}
.portal-plan{display:flex;align-items:center;gap:2px;overflow:hidden;border-radius:5px;height:50px;background:repeating-linear-gradient(45deg,var(--vp-panel-3),var(--vp-panel-3) 4px,var(--vp-panel) 5px,var(--vp-panel) 6px)}
.portal-plan>div{cursor:pointer;opacity:.85}
.portal-side-tabs{display:flex;flex-wrap:wrap;gap:5px}
.portal-choices button{font:600 12px system-ui;color:var(--vp-text);background:var(--vp-panel);border:1px solid var(--vp-surface-hover);border-radius:6px;padding:6px 8px;cursor:pointer;overflow-wrap:anywhere}
.portal-side-tabs button{border-bottom:3px solid var(--side)}
.portal-side-tabs button[aria-pressed=true]{box-shadow:inset 0 0 0 1px var(--side);color:white}
.portal-choices input[type=range]{flex:1;min-width:40px;accent-color:#68e5cb;padding:0}
.portal-choices output{min-width:52px;text-align:right;color:#8eefd8;font:12px system-ui}
.portal-choices small{letter-spacing:normal;line-height:1.5;color:var(--vp-muted);font-weight:400}
.rs-catalog,.rs-cards{display:grid;gap:7px}
.rs-catalog .rs-presets{gap:4px}
.rs-catalog .rs-presets button{padding:6px;font-size:11px;background:var(--vp-panel-3);border-color:var(--vp-panel-2)}
.rs-catalog .rs-presets button[aria-selected=true]{color:#9cffea;border-color:#50dfc1;background:var(--vp-panel)}
.rs-cards{grid-template-columns:repeat(auto-fit,minmax(min(135px,100%),1fr))}
.rs-cards>button{text-align:left;display:grid;align-content:start;gap:4px;line-height:1.4}
.rs-cards button span,.rs-cards>span{color:var(--vp-muted);font:11px/1.45 system-ui}
.rs-cards>label,.rs-cards>span{grid-column:1/-1}
.rs-cards>button:disabled{opacity:.5}
.portal-extent{display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr));padding:9px;background:var(--vp-bg);border:1px solid var(--vp-panel-2);border-radius:9px}
.portal-extent>strong{font-size:12px;color:#92ebd7;align-self:center}
.spawn-settings .portal-extent select,.spawn-settings .portal-extent input[type=number]{width:100%;box-sizing:border-box;min-width:0}
.spawn-settings .portal-extent label{display:grid;gap:4px;font-size:11px;color:var(--vp-muted)}
`;
