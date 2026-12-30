export const LOBBY_PORTALS_CSS = `
.portal-badge:not([hidden]){--tone:#71dcff;display:grid;grid-template-columns:auto auto;column-gap:14px;row-gap:4px;align-items:center;z-index:45;position:fixed;left:0;top:0;transform-origin:50% 100%;pointer-events:none;user-select:none;padding:10px 13px 13px;border-radius:13px;border:1px solid var(--tone);box-shadow:0 5px 18px #030f1e52;background:linear-gradient(140deg,#102c47f7,#051426f2);color:white;font:600 13px/1.3 system-ui}
.portal-badge[data-active=true]{--tone:#62ffd3}
.portal-badge::after{content:"";position:absolute;bottom:-5px;left:calc(50% - 4px);width:8px;height:8px;transform:rotate(45deg);background:var(--vp-bg);border:solid var(--tone);border-width:0 1px 1px 0}
.portal-badge strong{font-size:16px;max-width:195px;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}
.portal-badge b{grid-row:1/3;grid-column:2;color:var(--tone);font-size:20px;letter-spacing:-.5px;font-variant-numeric:tabular-nums}
.portal-badge span{color:var(--vp-text)}
.portal-badge i{grid-column:1/-1;background:var(--vp-panel-2);height:4px;border-radius:3px;overflow:hidden;margin-top:5px}
.portal-badge i::before{content:"";display:block;background:var(--tone);width:var(--filled);height:100%;transition:width .22s}
.portal-badge[data-full=true]{--tone:#ffbb75;background:linear-gradient(135deg,#35281ef5,#181826fa)}
.portal-badge .portal-teams{grid-column:1/-1;display:flex;gap:5px;flex-wrap:wrap;max-width:300px;max-height:90px;overflow:hidden}
.portal-teams div{border-bottom:3px solid var(--side);background:#071322bd;padding:4px 7px;border-radius:5px;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.portal-teams div[data-selected=true]{outline:1px solid var(--side);background:var(--vp-panel)}
.portal-badge small{grid-column:1/-1;max-width:268px;color:var(--vp-text);font-weight:500}
`;
