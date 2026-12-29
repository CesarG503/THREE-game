export const SPAWN_GROUPS_CSS = `
.spawn-groups,.spawn-settings{--mint:#69e3c7;--edge:var(--vp-panel-2);--quiet:var(--vp-muted);--ink:var(--vp-text);color-scheme:dark}
.spawn-groups{width:min(925px,94vw);height:min(655px,92dvh);box-sizing:border-box;padding:0;overflow:hidden;border-radius:17px;border:1px solid var(--vp-surface-hover);box-shadow:0 24px 100px #01060b9e;background:var(--vp-bg);color:var(--ink);font:14px/1.45 var(--vp-font)}
.spawn-groups[open]{display:grid;grid-template-rows:auto minmax(0,1fr)}
.spawn-groups::backdrop{background:#020911a8;backdrop-filter:blur(5px)}
.spawn-groups *{box-sizing:border-box;min-width:0}
.spawn-groups :is(h2,p){margin:0}
.spawn-groups h2{font-size:21px;font-weight:700;letter-spacing:-.55px}
.spawn-groups :is(header,.sg-row){display:flex;gap:9px;align-items:center;justify-content:space-between}
.spawn-groups header{padding:15px 22px;border-bottom:1px solid var(--edge)}
.spawn-groups small{color:var(--mint);font-weight:700;font-size:10px;letter-spacing:1.35px}
.spawn-groups :is(button,select,input),.sg-tabs button,.spawn-settings .sg-open{font:600 13px system-ui;color:var(--vp-text);cursor:pointer;padding:9px 12px;background:var(--vp-panel);border:1px solid var(--vp-surface-hover);border-radius:8px;transition:background .14s,border-color .14s}
.spawn-groups :is(select,input){background:var(--vp-bg);font-weight:450;padding:9px}
.spawn-groups input{cursor:text}
.spawn-groups .sg-row>input{flex:1}
.spawn-groups :is(button,select):enabled:hover,.sg-tabs button:hover,.spawn-settings .sg-open:hover{border-color:#80afc9;background-color:var(--vp-panel-2)}
.spawn-groups button:disabled,.sg-open:disabled{opacity:.45;cursor:default}
.spawn-groups :focus-visible,.sg-tabs button:focus-visible,.spawn-settings .sg-open:focus-visible{outline:2px solid #8ebcf8;outline-offset:1px}
.spawn-groups .sg-done{background:var(--mint);border-color:var(--mint);padding-inline:19px;color:var(--vp-bg)}
.spawn-groups button.sg-done:enabled:hover{background:#a3f9e1}
.spawn-groups .sg-body{display:grid;grid-template-columns:210px minmax(0,1fr);min-height:0}
.spawn-groups aside{display:flex;flex-direction:column;gap:8px;background:var(--vp-bg);border-right:1px solid var(--edge);padding:20px 12px;overflow:auto}
.spawn-groups aside small{color:var(--quiet);margin:1px 9px 6px}
.spawn-groups .sg-group{position:relative;background:transparent;border-color:transparent;text-align:left;display:grid;gap:5px;padding:12px 8px 12px 28px;overflow-wrap:anywhere}
.spawn-groups .sg-group::before{content:"";width:9px;height:9px;border-radius:50%;background:var(--tint);position:absolute;left:10px;top:16px}
.spawn-groups .sg-group[aria-pressed=true]{background:var(--vp-panel);border-color:var(--vp-surface-hover)}
.spawn-groups .sg-group span,.spawn-groups .sg-muted,.spawn-groups .sg-status{color:var(--quiet);font-size:12px;font-weight:450}
.spawn-groups .sg-main{display:flex;flex-direction:column;min-height:0;padding:16px 22px 0;gap:12px}
.spawn-groups .sg-title{font-size:18px;background:transparent;border-color:transparent;font-weight:680;padding:4px 6px;margin-left:-6px;color:var(--ink)}
.spawn-groups .sg-title:hover{border-color:var(--vp-surface-hover)}
.sg-tabs{display:flex;gap:4px;background:var(--vp-ink);border:1px solid var(--vp-panel-2);padding:4px;border-radius:10px}
.sg-tabs button{flex:1;padding:8px;background:transparent;border-color:transparent;font-weight:600;color:var(--quiet)}
.sg-tabs button[aria-selected=true],.spawn-groups .sg-rules [aria-selected=true]{color:var(--mint);background:var(--vp-panel);border-color:var(--vp-surface-hover)}
.sg-content{flex:1;min-height:0;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--vp-surface-hover) transparent;padding:3px}
.sg-content>.sg-row{margin-bottom:12px}
.sg-grid{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(142px,1fr))}
.spawn-groups .sg-point{position:relative;text-align:left;background:var(--vp-panel-3);padding:10px 12px;border-color:var(--vp-panel-2)}
.sg-point:not([hidden]){display:grid;gap:5px}
.sg-point strong,.sg-point .sg-owner{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sg-point .sg-number{font:700 12px ui-monospace,monospace;color:var(--quiet)}
.sg-point .sg-coords{font:11px ui-monospace,monospace;color:var(--vp-muted);white-space:pre-wrap}
.sg-point .sg-owner{font-size:11px;color:var(--tint);margin-top:2px}
.sg-point::after{content:"";position:absolute;right:10px;top:8px;border:1px solid var(--vp-muted);border-radius:5px;width:16px;height:16px;text-align:center;font-size:12px}
.spawn-groups .sg-point[aria-pressed=true]{border-color:var(--mint);background:var(--vp-panel-3)}
.sg-point[aria-pressed=true]::after{content:"✓";background:var(--mint);border-color:var(--mint);color:var(--vp-bg)}
.spawn-groups footer{border-top:1px solid var(--edge);padding:12px 0 16px;display:grid;gap:9px}
.spawn-groups .sg-row strong{margin-right:auto;font-size:13px;overflow-wrap:anywhere}
.spawn-groups .sg-status{color:var(--mint)}
.spawn-groups .sg-status:empty{display:none}
.spawn-groups .sg-rules{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}
.spawn-groups .rs-profile>label{display:grid;grid-template-columns:1fr 1.4fr;align-items:center;gap:6px}
.spawn-groups .rs-base{grid-template-columns:1.3fr .6fr 1fr 1fr 34px}
.spawn-groups .rs-base label{display:grid;gap:4px;font-size:12px;color:var(--quiet)}
.spawn-groups .rs-base button{grid-area:auto;align-self:end;height:37px}
.rs-point-list{display:grid;gap:4px}
.rs-point-list>div{display:grid;grid-template-columns:25px 1.4fr 1fr 1fr;gap:7px;background:var(--vp-panel-3);font-size:12px;color:var(--vp-muted);padding:9px;border-radius:6px;overflow-wrap:anywhere}
.rs-point-list span:first-child{color:#77e7cf}
.spawn-settings .sg-open{display:grid;gap:5px;background:var(--vp-panel-3);border-color:#32776b;color:var(--mint);text-align:left}
.sg-open span{font-size:12px;color:var(--vp-text);overflow-wrap:anywhere}
.spawn-settings .sg-tabs button{padding:6px 3px;font-size:12px}
.spawn-settings .sg-fields:not([hidden]){display:grid;gap:9px}
@media(max-width:760px){
 .spawn-groups .sg-body{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}
 .spawn-groups aside{flex-direction:row;padding:7px;overflow:auto}
 .spawn-groups aside small{display:none}
 .spawn-groups .sg-group{min-width:150px;padding-block:6px}
 .spawn-groups .sg-main{padding:10px 11px 0;gap:8px}
 .spawn-groups .rs-base{grid-template-columns:1fr 1fr 30px}
 .spawn-groups .rs-base button{grid-area:1/3/3/4;align-self:center}
 .spawn-groups .sg-row{flex-wrap:wrap}
 .spawn-groups .sg-row>input{min-width:115px}
 .spawn-groups header{padding:9px 13px}
 .sg-grid{grid-template-columns:repeat(auto-fill,minmax(117px,1fr))}
}
.spawn-groups .rs-profile{gap:7px}
.spawn-groups .rs-profile>small{padding-top:7px}
.spawn-groups .rs-profile .rs-presets button{padding:6px 8px;font-size:12px}
.spawn-groups .rs-profile>label :is(input,select){padding-block:6px}
.spawn-groups .rs-note,.spawn-groups .rs-alert{font-size:12px}
.spawn-groups .sg-row select{max-width:34%}
.spawn-groups .rs-spawn-field{font-size:12px;color:var(--quiet)}
.spawn-groups .rs-base .rs-name button,.spawn-groups .rs-base .rs-origin button{grid-area:auto;height:auto;align-self:center}
.sg-tile:not([hidden]){display:grid;grid-template-rows:1fr auto;gap:3px}
.spawn-groups .sg-tile .sg-point{align-content:start}
.spawn-groups .sg-copy,.spawn-groups .sg-place{font-size:12px;padding:6px 8px;color:#a3ddf9;background:var(--vp-panel-3)}
.spawn-groups .sg-place{margin-left:10px}
.sg-has-bike{font-size:11px;color:#ffca88}
.spawn-settings .sg-tabs{display:grid;grid-template-columns:repeat(auto-fit,minmax(85px,1fr))}
.spawn-settings .sg-tabs button{min-width:66px;font-size:11px}
.sg-bike{display:flex;align-items:center;gap:10px;border:1px solid var(--vp-surface-hover);border-radius:8px;background:var(--vp-panel-3);padding:9px}
.sg-bike img{width:52px;height:42px;object-fit:contain}
.sg-bike div{display:grid;gap:4px;overflow-wrap:anywhere}
.sg-bike span{font-size:12px;color:#8ae4cf}
.spawn-settings button.sg-bike-action{border:1px solid var(--vp-surface-hover);background:var(--vp-panel);color:#9ef0db;border-radius:7px;padding:9px;font:600 12px system-ui;cursor:pointer}
.spawn-settings button.sg-bike-action:hover{background:var(--vp-panel-2)}
.spawn-settings select.sg-bike-select{width:100%}
`;
