export const ADVANCED_WEAPON_CSS = `
#advanced-weapon-config-panel {
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    background: rgba(0, 0, 0, 0.85);
    z-index: 9999;
    display: none;
    align-items: center;
    justify-content: center;
    font-family: var(--vp-font);
    color: var(--vp-text);
    backdrop-filter: blur(5px);
}
.awc-window {
    width: 95vw;
    max-width: 1600px;
    height: 90vh;
    background: var(--vp-panel);
    border-radius: var(--vp-radius-md);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: 0 20px 50px rgba(0,0,0,0.5);
    border: 1px solid var(--vp-ink);
    backdrop-filter: blur(10px);
}
.awc-header {
    height: 60px;
    background: var(--vp-panel-3);
    display: flex;
    align-items: center;
    padding: 0 20px;
    border-bottom: 1px solid var(--vp-ink);
}
.awc-back-btn { margin-right: 15px; }
.awc-title {
    font-family: var(--vp-font-display);
    font-size: 16px;
    font-weight: 600;
    letter-spacing: 1px;
    text-transform: uppercase;
}
.awc-body {
    display: flex;
    flex: 1;
    overflow: hidden;
}
/* SIDEBAR TABS */
.awc-sidebar {
    width: 180px;
    background: var(--vp-panel-3);
    border-right: 2px solid var(--vp-ink);
    display: flex;
    flex-direction: column;
    padding: 10px;
    gap: 8px;
    overflow-y: auto;
}
.awc-tab {
    padding: 10px;
    display: flex;
    flex-direction: column;
    cursor: pointer;
    text-align: left;
    font: inherit;
    color: var(--vp-text);
    background: var(--vp-panel);
    border: 2px solid var(--vp-ink);
    border-radius: var(--vp-radius-sm);
    box-shadow: 0 3px var(--vp-ink);
}
.awc-tab.active {
    background: var(--vp-accent);
    color: var(--vp-ink);
}
.awc-tab:hover:not(.active) { background: var(--vp-panel-2); }
.awc-tab-title {
    display: flex;
    align-items: center;
    gap: 6px;
    font: 800 13px var(--vp-font-display);
    margin-bottom: 4px;
}
.awc-tab-subtitle { font-size: 11px; }
.awc-tab:not(.active) .awc-tab-subtitle { color: var(--vp-muted); }
.awc-tab > * { pointer-events: none; }

/* PROPERTIES COLUMN */
.awc-properties {
    width: 320px;
    background: rgba(0, 0, 0, 0.3);
    border-right: 1px solid var(--vp-ink);
    overflow-y: auto;
    padding: 20px;
}
.awc-properties::-webkit-scrollbar { width: 8px; }
.awc-properties::-webkit-scrollbar-thumb { background: var(--vp-ink); border-radius: 4px; }
.awc-section-title {
    font-family: var(--vp-font-display);
    border-bottom: 2px solid var(--vp-accent);
    padding-bottom: 6px;
    font-size: 12px;
    font-weight: bold;
    color: var(--vp-muted);
    margin-bottom: 15px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}
.awc-prop-row {
    gap: 8px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
    font-size: 13px;
}
.awc-prop-label {
    color: var(--vp-text);
}
.awc-prop-value:not(.vp-check) { width: 48%; min-width: 0; }
/* MAIN PREVIEW COLUMN */
.awc-preview-col {
    min-width: 260px;
    box-sizing: border-box;
    overflow-y: auto;
    flex: 1;
    display: flex;
    flex-direction: column;
    background: transparent;
    padding: 20px;
}
.awc-preview-tabs {
    display: flex;
    margin-bottom: 15px;
    border-bottom: 1px solid var(--vp-ink);
}
.awc-preview-tab {
    border:0; background:none;
    padding: 10px 5px;
    flex:1; font-size: 11px;
    font-weight: 600;
    color: var(--vp-muted);
    cursor: pointer;
    border-bottom: 2px solid transparent;
}
.awc-preview-tab.active {
    color: var(--vp-accent);
    border-bottom-color: var(--vp-accent);
}
.awc-calibrating .awc-graphs { display:none; }
#awc-muzzle-tools { margin-top:10px; font-size:12px; }
#awc-muzzle-tools > div { display:flex; gap:6px; margin:7px 0; }
#awc-muzzle-tools label { flex:1; min-width:0; font-weight:600; }

#awc-muzzle-tools input { width:100%; box-sizing:border-box; margin-top:4px; }
#awc-muzzle-tools button { flex:1; cursor:pointer; }
#awc-muzzle-tools #awc-muzzle-test { flex:1.6; font-weight:600; }
#awc-muzzle-tools button:hover { border-color:var(--vp-accent); }
.awc-3d-view canvas { position:absolute; inset:0; }
.awc-3d-view {
    --vp-grid-axis: var(--vp-accent);
    --vp-grid-line: var(--vp-muted);
    flex: 1;
    background: var(--vp-panel-3);
    border: 1px solid var(--vp-ink);
    border-radius: var(--vp-radius);
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    overflow: hidden;
    min-height: 205px;
}
.awc-3d-placeholder {
    color: var(--vp-muted);
    font-size: 14px;
}
.awc-effect-toggles {
    margin-top: 15px;
    background: var(--vp-panel-2);
    padding: 15px;
    border-radius: var(--vp-radius);
    border: 1px solid var(--vp-ink);
}
.awc-effect-toggles-title {
    font-size: 12px;
    color: var(--vp-muted);
    margin-bottom: 10px;
    text-transform: uppercase;
}
.awc-toggles-container {
    display: flex;
    gap: 15px;
    flex-wrap: wrap;
}
.awc-toggle {
    display: flex;
    align-items: center;
    font-size: 12px;
    color: var(--vp-text);
    cursor: pointer;
}
.awc-toggle input {
    margin-right: 8px;
    accent-color: var(--vp-accent);
}
/* GRAPHS COLUMN */
.awc-graphs {
    width: 350px;
    background: rgba(0, 0, 0, 0.5);
    border-left: 1px solid var(--vp-ink);
    padding: 20px;
    overflow-y: auto;
}
.awc-graph-card {
    background: var(--vp-panel-2);
    border: 1px solid var(--vp-ink);
    border-radius: var(--vp-radius);
    padding: 15px;
    margin-bottom: 20px;
}
.awc-graph-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 10px;
}
.awc-graph-title {
    font-size: 12px;
    font-weight: bold;
    color: var(--vp-text);
    text-transform: uppercase;
}
.awc-graph-area {
    height: 150px;
    border-left: 1px solid var(--vp-ink);
    border-bottom: 1px solid var(--vp-ink);
    position: relative;
    margin-bottom: 15px;
}
/* Trajectory curve */
.awc-curve {
    position: absolute;
    top: 0; left: 0;
    width: 100%; height: 100%;
}
.awc-curve svg {
    width: 100%; height: 100%;
    overflow: visible;
}
.awc-graph-stats {
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: var(--vp-muted);
    text-align: center;
}
.awc-graph-stats div span {
    display: block;
    color: var(--vp-text);
    font-size: 13px;
    font-weight: 600;
    margin-top: 2px;
}

/* ADDITIONAL INFO */
.awc-info-list {
    list-style: none;
    padding: 0;
    margin: 0;
}
.awc-info-list li {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    margin-bottom: 8px;
}
.awc-info-list li span:first-child { color: var(--vp-muted); }
.awc-info-list li span:last-child { color: var(--vp-text); font-weight: 500; }

/* FOOTER */
.awc-footer {
    height: 60px;
    background: var(--vp-panel-3);
    border-top: 1px solid var(--vp-ink);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 20px;
}
`;
