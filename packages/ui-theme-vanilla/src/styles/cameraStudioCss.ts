export const CAMERA_STUDIO_CSS = `
.camera-studio-overlay {
    position: fixed;
    inset: 0;
    z-index: 15000;
    padding: clamp(0px, 1.5vw, 24px);
    display: grid;
    background: #070b11ea;
}
.camera-studio-overlay, .camera-quick {
    color: var(--vp-text);
    font: 14px Inter, var(--vp-font);
    --camera-surface: var(--vp-bg);
    --camera-border: var(--vp-panel-2);
    --camera-accent: #54dcf5;
    --camera-muted: var(--vp-muted);
    color-scheme: dark;
}
.camera-studio-overlay *, .camera-quick * { box-sizing: border-box; }
.camera-studio-overlay [hidden] { display: none !important; }
.camera-studio-overlay button, .camera-quick button {
    background: var(--vp-panel-3);
    border: 1px solid var(--camera-border);
    border-radius: 8px;
    padding: 9px 13px;
    color: inherit;
    font: inherit;
    cursor: pointer;
}
.camera-studio-overlay :is(button, input, select):focus-visible, .camera-quick :is(button, input):focus-visible {
    outline: 2px solid var(--camera-accent);
    outline-offset: 2px;
}
.camera-studio-overlay button[aria-pressed=true] { background: var(--vp-panel); border-color: #28758c; color: var(--camera-accent); }
.camera-gallery, .camera-detail {
    width: 100%;
    min-height: 0;
    max-width: 1620px;
    margin-inline: auto;
    background: var(--vp-bg);
    border: 1px solid var(--camera-border);
    border-radius: 16px;
    overflow: auto;
}
.camera-studio-topbar {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 16px clamp(14px, 2vw, 28px);
    border-bottom: 1px solid var(--camera-border);
}
.camera-studio-topbar h1 { margin: 0; font-size: 20px; }
.camera-studio-topbar p { margin: 4px 0 0; color: var(--camera-muted); }
.camera-studio-brand { min-width: 0; flex: 1; }
.camera-gallery-scroll { max-width: 1400px; margin: auto; padding: clamp(16px, 3vw, 44px); }
.camera-gallery-intro h2 { margin: 0 0 9px; font-size: clamp(27px, 3.2vw, 48px); letter-spacing: -.04em; }
.camera-gallery-intro p { color: var(--camera-muted); margin: 0 0 22px; }
.camera-time-sequence { margin: 18px 0 28px; padding: 18px; border: 1px solid var(--vp-panel-2); border-radius: 14px; background: linear-gradient(125deg, var(--vp-bg), var(--vp-bg) 70%); }
.camera-time-sequence-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
.camera-time-sequence h3 { margin: 0 0 5px; font-size: 16px; }
.camera-time-sequence p { margin: 0 0 12px; color: var(--camera-muted); line-height: 1.45; }
.camera-time-sequence-toggle { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; color: var(--camera-accent); }
.camera-time-sequence-toggle input { accent-color: var(--camera-accent); }
.camera-time-sequence-rows { display: grid; gap: 7px; }
.camera-time-sequence-row { display: grid; grid-template-columns: 100px 78px 20px minmax(160px,1fr) auto; align-items: center; gap: 8px; padding: 8px; border: 1px solid var(--vp-panel-2); border-radius: 9px; background: var(--vp-bg); }
.camera-time-sequence-row label { color: var(--camera-muted); }
.camera-time-sequence-row input, .camera-time-sequence-row select { min-width: 0; width: 100%; padding: 7px; color: inherit; background: var(--vp-bg); border: 1px solid var(--vp-panel-2); border-radius: 6px; }
.camera-time-sequence-row span { color: var(--camera-muted); }
.camera-time-sequence-row button { padding: 6px 9px; }
.camera-time-sequence-row button:disabled { opacity: .45; cursor: default; }
.camera-time-sequence-footer { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.camera-time-sequence-note { flex: 1 1 240px; color: var(--camera-muted); }
.camera-time-sequence button.camera-sequence-cinematic { border-color: #36748a; color: var(--camera-accent); }
.camera-time-sequence button:disabled { opacity: .45; cursor: default; }
.camera-gallery-filters { display: flex; gap: 7px; flex-wrap: wrap; margin-bottom: 26px; }
.camera-gallery-filters button:last-child { margin-inline-start: auto; }
.camera-section-heading { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px; margin-bottom: 14px; }
.camera-section-heading h3 { margin: 0; font-size: 15px; }
.camera-section-heading span { color: var(--camera-muted); }
.camera-gallery-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
.camera-gallery-grid .camera-card { width: 100%; overflow: hidden; padding: 0; text-align: start; display: block; background: var(--camera-surface); border-radius: 13px; }
.camera-card:hover { border-color: #3a96af; }
.camera-card-thumb {
    display: block;
    aspect-ratio: 16 / 9;
    background: radial-gradient(ellipse, var(--vp-panel-2), var(--vp-bg));
    background-size: cover;
    background-position: center;
}
.camera-card-copy { display: grid; gap: 5px; padding: 14px 17px 18px; }
.camera-card-title { font-size: 18px; font-weight: 700; }
.camera-card-meta { grid-row: 1; color: var(--camera-accent); font-size: 12px; }
.camera-card-desc { color: var(--camera-muted); line-height: 1.45; }
.camera-create-card { min-height: 160px; }
.camera-create-card span { display: block; text-align: center; }
.camera-studio-thumb-stage { position: fixed; left: -1200px; top: 0; width: 480px; height: 270px; pointer-events: none; }
.camera-studio-thumb-stage canvas { width: 100%; height: 100%; }
.camera-studio-thumb-stage [data-camera-preview-overlay] { display: none !important; }

.camera-detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(270px, 320px);
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: 0 clamp(14px, 2vw, 30px);
}
.camera-detail .camera-studio-topbar, .camera-status { grid-column: 1 / -1; }
.camera-stage, .camera-inspector { min-width: 0; min-height: 0; }
.camera-stage {
    padding: 10px 0 8px clamp(14px, 2vw, 28px);
    display: flex;
    flex-direction: column;
    gap: 7px;
}
.camera-stage-header { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: baseline; }
.camera-stage-header strong { font-size: clamp(20px, 2.2vw, 32px); letter-spacing: -.03em; }
.camera-muted, .camera-help { color: var(--camera-muted); font-size: 12px; }
.camera-stage-host {
    position: relative;
    flex: 1;
    min-height: 0;
    max-height: clamp(280px, min(52vh, calc(100vh - 330px)), 520px);
    overflow: hidden;
    border-radius: 12px;
    background: radial-gradient(ellipse, var(--vp-panel-2), var(--vp-ink));
}
.camera-stage-host canvas { display: block; width: 100%; height: 100%; object-fit: contain; }
.camera-transport [data-camera-preview-overlay] { position: static !important; flex-wrap: wrap; padding: 0 !important; }
.camera-inspector {
    align-self: stretch;
    overflow: auto;
    margin: 16px clamp(14px, 2vw, 28px) 12px 0;
    display: flex;
    flex-direction: column;
    gap: 9px;
    padding: 14px;
    border: 1px solid var(--camera-border);
    border-radius: 12px;
    background: var(--camera-surface);
}
.camera-inspector > strong { font-size: 16px; }
.camera-inspector :is(select, input[type=number]) {
    max-width: 100%;
    background: var(--vp-bg);
    color: inherit;
    border: 1px solid var(--camera-border);
    border-radius: 5px;
    padding: 5px;
}
.camera-depth { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2px; }
.camera-depth button { padding-inline: 2px; font-size: 12px; }
.camera-inspector details { border-top: 1px solid var(--camera-border); }
.camera-inspector summary { cursor: pointer; padding: 8px 0; font-weight: 600; }
.camera-controls { display: grid; gap: 8px; }
.camera-control { display: grid; grid-template-columns: minmax(0,1fr) minmax(50px, .8fr) 53px; align-items: center; gap: 7px; }
.camera-control input, .camera-quick input { margin: 0; width: 100%; accent-color: var(--camera-accent); }
.camera-status { padding: 12px clamp(14px, 2vw, 28px); border-top: 1px solid var(--camera-border); }
.camera-status, .camera-stage-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.camera-map-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-inline-start: auto; }
@media (min-width: 721px) and (max-height: 820px) {
    .camera-status { padding-block: 4px; gap: 2px 8px; }
    .camera-stage-actions { gap: 2px 8px; }
    .camera-assignment-controls { gap: 3px 8px; }
}
.camera-chip { font-size: 12px; color: var(--camera-muted); }
.camera-chip[data-state=unsaved] { color: #ffcf84; }
.camera-chip[data-state=saved] { color: #99e8bd; }
.camera-stage-actions { width: 100%; }
.camera-assignment-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; }
.camera-assignment-controls label { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.camera-assignment-controls select {
    min-width: 0;
    max-width: min(200px, 50vw);
    background: var(--vp-ink);
    color: var(--vp-text);
    border: 1px solid var(--camera-border);
    border-radius: 6px;
    padding: 6px;
}
.camera-assignment-controls small { color: var(--camera-muted); }
.camera-assignment-hint { flex-basis: 100%; }
.camera-assignment-controls [data-camera-assign]:enabled,
.camera-map-actions [data-camera-save-action=save]:enabled {
    background: #55dcf4;
    color: var(--vp-bg);
    border-color: #55dcf4;
    font-weight: 650;
}

.camera-quick {
    position: fixed;
    z-index: 3000;
    right: 16px;
    top: 16px;
    max-width: calc(100vw - 32px);
    width: 280px;
    display: grid;
    gap: 10px;
    padding: 15px;
    border: 1px solid var(--camera-border);
    border-radius: 12px;
    background: #0d1622f2;
}
.camera-quick small { color: var(--camera-muted); }
.camera-quick label { display: grid; grid-template-columns: 1fr auto; gap: 5px; }
.camera-quick output { color: var(--camera-accent); }
.camera-quick input { grid-column: 1 / -1; }
@media (max-width: 950px) {
    .camera-gallery-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
}
@media (max-width: 720px) {
    .camera-detail { display: block; border-radius: 0; }
    .camera-studio-topbar { flex-wrap: wrap; gap: 8px; }
    .camera-studio-topbar p { display: none; }
    .camera-detail .camera-studio-brand { order: -1; flex-basis: 100%; }
    .camera-stage { padding: 12px 14px 0; }
    .camera-stage-host { flex: initial; min-height: 0; aspect-ratio: 16 / 9; }
    .camera-inspector { margin: 10px 14px 14px; overflow: visible; }
    .camera-gallery, .camera-gallery-grid .camera-card { border-radius: 9px; }
    .camera-status .camera-stage-actions { width: 100%; }
    .camera-quick { top: auto; bottom: 12px; }
}
@media (max-width: 540px) {
    .camera-gallery-grid { grid-template-columns: 1fr; }
    .camera-gallery-filters button:last-child { margin-inline-start: 0; }
    .camera-time-sequence { padding: 13px; }
    .camera-time-sequence-row { grid-template-columns: minmax(74px, .8fr) 72px 14px auto; gap: 6px; }
    .camera-time-sequence-row select { grid-column: 1 / 4; }
    .camera-time-sequence-row button { grid-column: 4; grid-row: 1 / span 2; }
    .camera-time-sequence-footer > button { flex: 1 1 145px; }
}
`;
