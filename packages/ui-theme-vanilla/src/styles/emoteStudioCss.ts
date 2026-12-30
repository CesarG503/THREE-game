export const EMOTE_STUDIO_CSS = `
#emote-studio { position: fixed; inset: 0; z-index: 9500; display: none; flex-direction: column;
	background: var(--vp-bg); color: var(--vp-text); font: 13px/1.35 var(--vp-font);
	--es-panel: var(--vp-panel); --es-card: var(--vp-panel-2); --es-line: var(--vp-border-subtle); --es-line-2: var(--vp-border-normal);
	--es-muted: var(--vp-muted); --es-accent: var(--vp-accent); --es-accent-soft: color-mix(in srgb, var(--es-accent) 16%, transparent);
	--es-danger: var(--vp-danger); --es-ok: var(--vp-success); --es-warn: var(--vp-amber); }
#emote-studio.open { display: flex; }
#emote-studio * { box-sizing: border-box; }
#emote-studio ::-webkit-scrollbar { width: 8px; height: 8px; }
#emote-studio ::-webkit-scrollbar-thumb { background: var(--vp-surface-hover); border-radius: 8px; }
#emote-studio ::-webkit-scrollbar-track { background: transparent; }

#emote-studio .es-top { display: flex; align-items: center; gap: 8px; height: 58px; padding: 0 14px; flex-shrink: 0; background: linear-gradient(180deg, var(--vp-panel), var(--vp-bg)); border-bottom: 2.5px solid var(--vp-ink); }
#emote-studio .es-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
#emote-studio .es-logo { display:grid; place-items:center; width:36px; height:36px; padding:0; flex:none; background:var(--vp-accent); color:var(--vp-ink); border-radius:var(--vp-radius-sm); }
#emote-studio .es-title { font-family: var(--vp-font-display); font-weight: 700; letter-spacing: .14em; text-transform: uppercase; font-size: 15px; line-height: 1; white-space: nowrap; }
#emote-studio .es-sub { font-size: 12px; color: var(--es-muted); margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 240px; }
#emote-studio .es-sep { width: 1px; height: 26px; background: var(--es-line-2); margin: 0 6px; flex-shrink: 0; }
#emote-studio .es-spacer { flex: 1; min-width: 8px; }

#emote-studio .es-btn.icon { width: 34px; padding: 0; font-size: 16px; }
#emote-studio .es-loop[aria-pressed=true] { color:var(--vp-accent); border-color:var(--vp-accent); }

#emote-studio .es-body { flex: 1; display: flex; min-height: 0; }
#emote-studio .es-side { width: 304px; flex-shrink: 0; display: flex; flex-direction: column; min-height: 0; background: var(--es-panel); border-right: 2.5px solid var(--vp-ink); }
#emote-studio .es-tabs { display: grid; grid-template-columns: repeat(5, 1fr); gap: 3px; min-width: 0; padding: 10px; border-bottom: 1px solid var(--es-line); }
#emote-studio .es-tab { display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 0; height: auto; min-height: 50px; padding: 7px 0 6px; border-radius: 10px; background: transparent; border: 1px solid transparent; color: var(--es-muted); font-size: 10px; letter-spacing: -0.01em; font-weight: 600; }
#emote-studio .es-tab span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#emote-studio .es-i { display: inline-flex; align-items: center; justify-content: center; line-height: 0; flex-shrink: 0; }
#emote-studio .es-tab .es-i { opacity: .75; }
#emote-studio .es-tab:hover { color: var(--vp-text); background: var(--vp-panel-2); }
#emote-studio .es-tab.on { color: var(--vp-ink); background: var(--vp-accent); border-color: var(--vp-ink); text-shadow: none; }
#emote-studio .es-tab.on .es-i { opacity: 1; color: inherit; }
#emote-studio .es-side-body { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px; }
#emote-studio .es-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 10px; font-family: var(--vp-font-display); font-size: 13px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: var(--vp-text); }
#emote-studio .es-h small { font-family: var(--vp-font); font-size: 11px; letter-spacing: 0; text-transform: none; color: var(--es-muted); font-weight: 600; }
#emote-studio .es-note { font-size: 12px; color: var(--es-muted); line-height: 1.45; }
#emote-studio .es-label { font-size: 11.5px; font-weight: 600; color: var(--es-muted); margin: 2px 0 6px; }

#emote-studio .es-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
#emote-studio .es-tile { position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 0; padding: 12px 8px 10px; border-radius: var(--vp-radius); cursor: pointer; text-align: center;
	background: linear-gradient(180deg, var(--vp-panel-2), var(--vp-panel-3)); border: 2px solid var(--vp-ink); box-shadow: inset 0 2px 0 var(--vp-gloss), 0 3px 0 var(--vp-ink); transition: border-color .15s, transform .15s var(--vp-ease), box-shadow .15s; }
#emote-studio .es-tile:hover { border-color: var(--vp-cyan); transform: translateY(-1px); }
#emote-studio .es-tile.sel { border-color: var(--es-accent); box-shadow: inset 0 2px 0 var(--vp-gloss), 0 0 0 2px var(--es-accent), 0 3px 0 var(--vp-ink); background: linear-gradient(180deg, color-mix(in srgb, var(--es-accent) 16%, var(--vp-panel-2)), var(--vp-panel-3)); }
#emote-studio .es-tile-ico { font-size: 30px; line-height: 1; height: 38px; display: grid; place-items: center; }
#emote-studio .es-tile-name { font-weight: 600; font-size: 12.5px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#emote-studio .es-tile-meta { font-size: 11px; color: var(--es-muted); }
#emote-studio .es-tile-x { position: absolute; top: 5px; right: 5px; width: 22px; height: 22px; border-radius: 7px; border: none; background: transparent; color: var(--es-muted); opacity: 0; font-size: 12px; }
#emote-studio .es-tile:hover .es-tile-x { opacity: 1; }
#emote-studio .es-tile-x:hover { background: color-mix(in srgb, var(--es-danger) 20%, transparent); color: var(--es-danger); }
#emote-studio .es-tile-badge { position: absolute; top: 7px; left: 7px; font-size: 10px; font-weight: 700; color: var(--es-accent); background: var(--es-accent-soft); border-radius: 5px; padding: 1px 5px; }
#emote-studio .es-tile.new { border-style: dashed; border-color: color-mix(in srgb, var(--es-accent) 45%, transparent); background: transparent; color: var(--es-accent); justify-content: center; }
#emote-studio .es-tile.new .es-tile-ico { font-size: 26px; }
#emote-studio .es-tile-hover { position: absolute; left: 6px; right: 6px; bottom: 6px; font-size: 11px; font-weight: 700; color: var(--vp-ink); background: var(--es-accent); border-radius: 6px; padding: 3px 0; opacity: 0; transform: translateY(4px); transition: .15s; }
#emote-studio .es-tile:hover .es-tile-hover { opacity: 1; transform: none; }

#emote-studio .es-wheel { position: relative; width: 224px; height: 224px; margin: 0 auto 4px; border-radius: 50%; border: 2.5px solid var(--vp-ink); box-shadow: inset 0 2px 0 var(--vp-gloss), 0 3px 0 var(--vp-ink);
	background: radial-gradient(circle, transparent 0 30%, color-mix(in srgb, var(--vp-text) 3%, transparent) 31% 100%), conic-gradient(var(--vp-panel-3), var(--vp-panel-2), var(--vp-panel-3), var(--vp-panel-2), var(--vp-panel-3)); }
#emote-studio .es-wheel-center { position: absolute; left: 50%; top: 50%; width: 64px; height: 64px; margin: -32px 0 0 -32px; border-radius: 50%; display: grid; place-items: center; background: var(--vp-bg); border: 2px solid var(--vp-ink); box-shadow: inset 0 2px 0 var(--vp-gloss);
	font-family: var(--vp-font-display); font-weight: 700; font-size: 24px; color: var(--es-accent); text-shadow: 0 0 12px color-mix(in srgb, var(--es-accent) 60%, transparent); }
#emote-studio .es-wheel-slot { position: absolute; width: 42px; height: 42px; margin: -21px 0 0 -21px; border-radius: 50%; display: grid; place-items: center; font-size: 21px; background: var(--vp-bg); border: 2px solid var(--vp-ink); box-shadow: 0 2px 0 var(--vp-ink); }
#emote-studio .es-wheel-slot small { position: absolute; bottom: -5px; right: -5px; font-size: 9px; font-weight: 700; background: var(--vp-surface-hover); color: var(--vp-muted); border-radius: 6px; padding: 0 4px; }
#emote-studio .es-wheel-slot.empty { border-style: dashed; opacity: .3; }
#emote-studio .es-list { display: flex; flex-direction: column; gap: 6px; }
#emote-studio .es-row { display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 5px 8px; border-radius: var(--vp-radius-sm); border: 2px solid var(--vp-ink); background: var(--es-card); box-shadow: inset 0 1.5px 0 var(--vp-gloss), 0 2px 0 var(--vp-ink); }
#emote-studio .es-row .es-num { width: 16px; text-align: center; font-size: 11px; font-weight: 700; color: var(--es-muted); }
#emote-studio .es-row .es-ico { font-size: 18px; width: 22px; text-align: center; }
#emote-studio .es-row .es-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
#emote-studio .es-row.clickable { cursor: pointer; }
#emote-studio .es-row.clickable:hover { border-color: color-mix(in srgb, var(--es-accent) 50%, transparent); }
#emote-studio .es-mini { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 7px; background: none; border: none; padding: 0; color: var(--es-muted); font-size: 11px; }
#emote-studio .es-mini:hover:not(:disabled) { color: var(--vp-text); background: var(--vp-panel-2); }
#emote-studio .es-mini:disabled { opacity: .25; cursor: default; }
#emote-studio .es-mini.x:hover:not(:disabled) { color: var(--es-danger); }

#emote-studio .es-view { flex: 1; position: relative; min-width: 0; overflow: hidden; container-type: inline-size; background: radial-gradient(120% 90% at 50% 36%, var(--vp-panel-2) 0%, var(--vp-panel) 50%, var(--vp-bg) 100%); }
#emote-studio .es-view canvas { display: block; width: 100%; height: 100%; }
#emote-studio .es-ov { position: absolute; display: flex; gap: 6px; align-items: center; pointer-events: none; }
#emote-studio .es-ov > * { pointer-events: auto; }
#emote-studio .es-ov.tl { left: 12px; top: 12px; }
@container (max-width: 940px) { #emote-studio .es-ov.tl { display: none; } }
#emote-studio .es-ov.tr { right: 12px; top: 12px; }
#emote-studio .es-ov.tc { left: 50%; top: 56px; transform: translateX(-50%); }
#emote-studio .es-ov.bl { row-gap:9px; left: 12px; bottom: 12px; flex-wrap: wrap; right: 12px; }
#emote-studio .es-tip { position: absolute; display: none; pointer-events: none; padding: 4px 10px; border-radius: var(--vp-radius-pill); background: var(--vp-panel); border: 2px solid var(--vp-ink); box-shadow: inset 0 1px 0 var(--vp-gloss), 0 2px 0 var(--vp-ink); color: var(--vp-text); font-size: 11.5px; font-weight: 700; white-space: nowrap; transform: translate(14px, 14px); }

#emote-studio .es-inspector { width: 344px; flex-shrink: 0; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px; background: var(--es-panel); border-left: 2.5px solid var(--vp-ink); }
#emote-studio .es-card { background: var(--es-card); border: 2px solid var(--vp-ink); border-radius: var(--vp-radius); padding: 13px; box-shadow: inset 0 2px 0 var(--vp-gloss), 0 3px 0 var(--vp-ink); }
#emote-studio .es-ident { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; }
#emote-studio .es-emoji-btn { width: 52px; height: 52px; border-radius: var(--vp-radius); font-size: 28px; flex-shrink: 0; background: var(--vp-panel-3); border: 2px solid var(--vp-ink); box-shadow: inset 0 2px 0 var(--vp-gloss), 0 2px 0 var(--vp-ink); }
#emote-studio .es-emoji-btn:hover { border-color: var(--es-accent); }
#emote-studio input.es-name-input { flex: 1; font-size: 16px; font-weight: 600; padding: 11px 12px; }
#emote-studio .es-emoji-pop { display: grid; grid-template-columns: repeat(8, 1fr); gap: 2px; padding: 8px; margin: -4px 0 12px; border-radius: var(--vp-radius); background: var(--vp-bg); border: 2px solid var(--vp-ink); box-shadow: var(--vp-shadow-card); }
#emote-studio .es-emoji-pop button { border: none; background: transparent; font-size: 19px; padding: 4px 0; border-radius: 7px; }
#emote-studio .es-emoji-pop button:hover, #emote-studio .es-emoji-pop button.on { background: var(--vp-panel-2); }
#emote-studio .es-emoji-pop input { grid-column: 1 / -1; margin-top: 6px; }
#emote-studio .es-emoji-pop button.ico { display: grid; place-items: center; color: var(--vp-muted); padding: 6px 0; }
#emote-studio .es-emoji-pop button.ico.on, #emote-studio .es-emoji-pop button.ico:hover { color: var(--es-accent); }
#emote-studio .es-pop-label { grid-column: 1 / -1; font-size: 10.5px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--es-muted); margin: 4px 2px 2px; }
#emote-studio .es-tile-ico { color: var(--es-accent); }
#emote-studio .es-tile.new .es-tile-ico { color: inherit; }
#emote-studio .es-emoji-btn { display: grid; place-items: center; color: var(--es-accent); }
#emote-studio .es-wheel-slot { color: var(--vp-text); }
#emote-studio .es-ico { display: inline-flex; justify-content: center; color: var(--vp-muted); }
#emote-studio .es-sub .emote-icon { vertical-align: -2px; }
#emote-studio .es-tile-x { display: grid; place-items: center; }
#emote-studio .es-field { display: grid; grid-template-columns: 100px 1fr 54px; align-items: center; gap: 8px; margin-bottom: 6px; }
#emote-studio .es-field.two { grid-template-columns: 100px 1fr; }
#emote-studio .es-field label { color: var(--es-muted); font-size: 12px; }
#emote-studio .es-field output { text-align: right; font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 600; color: var(--vp-text); }
#emote-studio .es-switch { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0 2px; }
#emote-studio .es-switch b { display: block; font-size: 12.5px; font-weight: 600; }
#emote-studio .es-switch span { display: block; font-size: 11.5px; color: var(--es-muted); margin-top: 1px; }
#emote-studio .es-toggle { position: relative; width: 38px; height: 22px; border-radius: 999px; background: var(--vp-surface-hover); border: 2px solid var(--vp-ink); flex-shrink: 0; transition: background .2s; }
#emote-studio .es-toggle::after { content: ""; position: absolute; top: 1px; left: 1px; width: 16px; height: 16px; border-radius: 50%; background: var(--vp-text); transition: transform .2s var(--vp-ease); }
#emote-studio .es-toggle.on { background: var(--es-accent); }
#emote-studio .es-toggle.on::after { transform: translateX(16px); }
#emote-studio .es-styles { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; margin-bottom: 8px; }
#emote-studio .es-style { display: flex; flex-direction: column; align-items: center; gap: 3px; line-height: 1.15; text-align: center; padding: 7px 1px 6px; border-radius: var(--vp-radius-sm); background: var(--vp-panel); border: 2px solid var(--vp-ink); box-shadow: 0 2px 0 var(--vp-ink); font-size: 10.5px; font-weight: 700; color: var(--es-muted); }
#emote-studio .es-style svg { width: 46px; height: 28px; display: block; }
#emote-studio .es-style:hover { color: var(--vp-text); border-color: var(--es-line-2); }
#emote-studio .es-style.on { color: var(--vp-text); border-color: var(--c); background: color-mix(in srgb, var(--c) 12%, var(--vp-panel)); box-shadow: 0 0 0 1px var(--c) inset, 0 4px 16px color-mix(in srgb, var(--c) 20%, transparent); }
#emote-studio .es-style-desc { font-size: 12px; color: var(--vp-muted); margin: 0 0 10px; line-height: 1.4; }
#emote-studio .es-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--c); margin-right: 6px; flex-shrink: 0; }
#emote-studio .es-pill { font-family: var(--vp-font); font-size: 11px; font-weight: 700; letter-spacing: 0; text-transform: none; padding: 3px 8px; border-radius: 999px; background: var(--es-accent-soft); color: var(--es-accent); }
#emote-studio .es-chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 0 0 12px; }
#emote-studio .es-bodymap { display: flex; gap: 12px; align-items: center; margin-bottom: 10px; padding: 8px; border-radius: var(--vp-radius); background: var(--vp-bg); border: 2px solid var(--vp-ink); box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.35); }
#emote-studio .es-bodymap svg { width: 96px; height: 140px; flex-shrink: 0; }
#emote-studio .es-bodymap .part { cursor: pointer; fill: color-mix(in srgb, var(--c) 18%, var(--vp-panel)); stroke: color-mix(in srgb, var(--c) 55%, transparent); stroke-width: 1.5; transition: fill .15s; }
#emote-studio .es-bodymap .part:hover { fill: color-mix(in srgb, var(--c) 45%, var(--vp-panel)); }
#emote-studio .es-bodymap .part.on { fill: var(--c); stroke: var(--vp-text); }
#emote-studio .es-part-info b { display: block; font-family: var(--vp-font-display); font-size: 18px; letter-spacing: .06em; text-transform: uppercase; color: var(--c); }
#emote-studio .es-part-info span { display: block; margin-top: 4px; font-size: 12px; color: var(--es-muted); line-height: 1.4; }
#emote-studio .es-actions { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; margin-top: 10px; }
#emote-studio .es-actions .es-btn { height: auto; padding: 7px 2px 6px; flex-direction: column; gap: 2px; font-size: 10.5px; }
#emote-studio .es-actions .es-btn .es-i { margin-bottom: 2px; }
#emote-studio .es-fold-toggle { width: 100%; background: none; border: none; padding: 0; cursor: pointer; text-align: left; }
#emote-studio .es-card > .es-fold-toggle.es-h { margin-bottom: 0; }
#emote-studio .es-card > .es-fold-toggle.es-h + .es-fold-body { margin-top: 10px; }
#emote-studio .es-fold-right { display: inline-flex; align-items: center; gap: 8px; color: var(--es-muted); }
#emote-studio .es-fold { margin: 4px 0 2px; border-top: 1px solid var(--es-line); padding-top: 8px; }
#emote-studio .es-fold-h { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 600; color: var(--vp-muted); padding: 2px 0; }
#emote-studio .es-fold-h:hover { color: var(--vp-text); }
#emote-studio .es-fold-h + .es-fold-body { margin-top: 8px; }
#emote-studio .es-guide { position: absolute; left: 50%; bottom: 56px; transform: translateX(-50%); width: min(600px, calc(100% - 32px)); padding: 14px 16px; display: none; flex-direction: column; gap: 12px; border-top: 4px solid var(--es-accent); z-index: 4; }
#emote-studio .es-guide.open { display: flex; }
#emote-studio .es-guide-title { font-family: var(--vp-font-display); font-weight: 800; letter-spacing: .06em; text-transform: uppercase; font-size: 14px; color: var(--es-accent); text-shadow: 0 1.5px 0 var(--vp-ink); }
#emote-studio .es-guide-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
#emote-studio .es-guide-step { display: flex; gap: 9px; align-items: flex-start; }
#emote-studio .es-guide-step i { flex-shrink: 0; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-size: 12px; font-weight: 800; background: var(--es-accent); color: var(--vp-ink); border: 2px solid var(--vp-ink); box-shadow: 0 2px 0 var(--vp-ink); }
#emote-studio .es-guide-step b { display: block; font-size: 12.5px; margin-bottom: 3px; color: var(--vp-text); }
#emote-studio .es-guide-step span { display: block; font-size: 11.5px; line-height: 1.4; color: var(--vp-muted); }
#emote-studio .es-guide-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 8px; border-bottom: 1.5px solid var(--vp-border); }
#emote-studio .es-dialog-back { position: absolute; inset: 0; z-index: 5; display: grid; place-items: center; background: color-mix(in srgb, var(--vp-ink) 60%, transparent); backdrop-filter: blur(3px); }
#emote-studio .es-dialog { width: min(420px, calc(100% - 32px)); padding: 20px; border-radius: var(--vp-radius-lg); background: var(--vp-surface); border: 2.5px solid var(--vp-ink); box-shadow: inset 0 2px 0 var(--vp-gloss), var(--vp-shadow-dropdown); }
#emote-studio .es-dialog-title { font-family: var(--vp-font-display); font-weight: 700; font-size: 17px; letter-spacing: .04em; margin-bottom: 8px; }
#emote-studio .es-dialog-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
#emote-studio .es-keys { display: flex; flex-wrap: wrap; gap: 8px 12px; font-size: 11.5px; color: var(--es-muted); padding: 2px 4px; }
#emote-studio kbd { font: 600 10.5px var(--vp-font); padding: 2px 6px; border-radius: 5px; background: var(--vp-panel-2); border: 1px solid var(--es-line-2); border-bottom-width: 2px; color: var(--vp-text); margin-right: 4px; }
#emote-studio .es-empty-card { text-align: center; padding: 30px 18px; }
#emote-studio .es-empty-card .big { color: var(--es-accent); margin-bottom: 10px; }
#emote-studio .es-empty-title { font-family: var(--vp-font-display); font-weight: 700; letter-spacing: .08em; text-transform: uppercase; font-size: 17px; margin-bottom: 6px; }
#emote-studio .es-empty-actions { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }

#emote-studio .es-timeline { display: flex; align-items: center; gap: 14px; padding: 10px 14px 12px; flex-shrink: 0; background: linear-gradient(0deg, var(--vp-panel), var(--vp-bg)); border-top: 2.5px solid var(--vp-ink); }
#emote-studio .es-transport { display: flex; align-items: center; gap: 6px; }
#emote-studio .es-status { min-width:0; max-width:320px; }
#emote-studio .es-status .vp-badge { max-width:100%; }
#emote-studio .es-seg .vp-tab { padding-inline:8px; height:26px; font-size:12px; }
#emote-studio .es-legend i { width:9px; height:9px; border-radius:var(--vp-radius-pill); }
#emote-studio .es-legend .vp-btn { border-radius:var(--vp-radius-pill); }
#emote-studio .es-play { width:34px; padding:0; flex:none; }
#emote-studio .es-time { font: 600 12px var(--vp-font-mono); color: var(--vp-text); min-width: 112px; padding-left: 4px; }
#emote-studio .es-time small { color: var(--es-muted); font-size: 11px; }
#emote-studio .es-trackwrap { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
#emote-studio .es-ruler { position: relative; height: 16px; margin: 0 13px; cursor: pointer; }
#emote-studio .es-ruler span { position: absolute; top: 0; transform: translateX(-50%); font: 10px var(--vp-font-mono); color: var(--es-muted); pointer-events: none; }
#emote-studio .es-lane { position: relative; height: 48px; border-radius: var(--vp-radius-sm); background: var(--vp-bg); border: 2px solid var(--vp-ink); box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.35); }
#emote-studio .es-track { position: absolute; top: 0; bottom: 0; left: 12px; right: 12px; cursor: pointer; }
#emote-studio .es-gridline { position: absolute; top: 6px; bottom: 6px; width: 1px; background: color-mix(in srgb, var(--vp-muted) 12%, transparent); pointer-events: none; }
#emote-studio .es-seg-bar { position: absolute; top: 50%; height: 6px; margin-top: -3px; border-radius: 6px; background: var(--c); opacity: .55; pointer-events: none; }
#emote-studio .es-seg-bar.loop { background: repeating-linear-gradient(90deg, var(--c) 0 6px, transparent 6px 11px); opacity: .5; }
#emote-studio .es-key { position: absolute; top: 50%; width: 16px; height: 16px; margin: -11px 0 0 -8px; transform: rotate(45deg); border-radius: 3px; background: var(--vp-surface-hover); border: 2px solid var(--vp-muted); cursor: ew-resize; transition: background .15s, box-shadow .15s, border-color .15s; }
#emote-studio .es-key:hover { border-color: var(--vp-text); }
#emote-studio .es-key.sel { background: var(--es-accent); border-color: var(--vp-text); box-shadow: 0 0 14px color-mix(in srgb, var(--es-accent) 70%, transparent); }
#emote-studio .es-key.ghost { background: var(--vp-bg); border-style: dashed; cursor: pointer; }
#emote-studio .es-key-n { position: absolute; bottom: 2px; transform: translateX(-50%); font-size: 9.5px; font-weight: 700; color: var(--es-muted); pointer-events: none; }
#emote-studio .es-key-n.sel { color: var(--es-accent); }
#emote-studio .es-head { position: absolute; top: -20px; bottom: -2px; width: 2px; margin-left: -1px; background: var(--vp-danger); pointer-events: none; box-shadow: 0 0 8px color-mix(in srgb, var(--vp-danger) 70%, transparent); }
#emote-studio .es-head::before { content: ""; position: absolute; top: 0; left: -5px; width: 12px; height: 9px; background: var(--vp-danger); clip-path: polygon(0 0, 100% 0, 50% 100%); }
#emote-studio .es-key-actions { display: flex; gap: 6px; }
#emote-studio button:not(.vp-btn) { font-family:inherit; cursor:pointer; }
#emote-studio :is(.vp-input,.vp-select,.vp-range) { min-width:0; max-width:100%; }
#emote-studio :is(.vp-input,.vp-select) { width:100%; padding:5px 8px; font-size:12px; background-color:var(--vp-bg); }
#emote-studio .es-top { overflow-x:auto; }
#emote-studio .es-top .vp-btn { flex-shrink:0; }
#emote-studio button:not(.vp-btn):focus-visible { outline:2px solid var(--vp-border-focus); outline-offset:-2px; }
#emote-studio .es-inspector > *, #emote-studio .es-side-body > * { flex-shrink:0; }
#emote-studio .es-actions .vp-btn { min-width:0; white-space:normal; }
@media (max-width:960px) {
  #emote-studio .es-body, #emote-studio .es-timeline { overflow-x:auto; }
  #emote-studio .es-view { min-width:min(88vw,360px); }
  #emote-studio .es-inspector { width:min(94vw,344px); }
  #emote-studio .es-trackwrap { min-width:220px; }
  #emote-studio .es-top > *, #emote-studio .es-timeline > * { flex-shrink:0; }
  #emote-studio .es-guide-steps { grid-template-columns: 1fr; }
}
`;
