export const CAMERA_STUDIO_CSS = `
.camera-studio-overlay {
    position: fixed;
    inset: 0;
    z-index: 15000;
    padding: clamp(0px, 1.5vw, 24px);
    display: grid;
    background: color-mix(in srgb, var(--vp-ink) 84%, transparent);
    backdrop-filter: blur(6px);
}
.camera-studio-overlay,
.camera-quick {
    color: var(--vp-text);
    font: var(--vp-text-sm)/1.45 var(--vp-font);
    color-scheme: dark;
}
.camera-studio-overlay *,
.camera-quick * { box-sizing: border-box; }
.camera-studio-overlay [hidden] { display: none !important; }

/* Landing card when Camera Studio is closed inside Config Partida */
.camera-exit-wrap {
    display: grid;
    place-items: center;
    min-height: 50vh;
    padding: 20px;
}
.camera-exit-card {
    --vp-item-accent: var(--vp-cyan);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    max-width: 380px;
    width: 100%;
    padding: 28px 24px;
    text-align: center;
    border-top: 5px solid var(--vp-cyan);
}
.camera-exit-card:hover { transform: none; }
.camera-exit-card h2 {
    margin: 0;
    font-family: var(--vp-font-display);
    font-size: 22px;
    font-weight: 900;
}
.camera-exit-card p { margin: 0 0 6px; }

/* Shell surfaces */
.camera-gallery,
.camera-detail {
    width: 100%;
    min-height: 0;
    max-width: 1620px;
    margin-inline: auto;
    overflow: auto;
}
.camera-studio-topbar {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px clamp(14px, 2vw, 24px);
    background: var(--vp-panel);
    border-bottom: 2.5px solid var(--vp-ink);
}
.camera-studio-brand {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    flex: 1;
}
.camera-brand-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    flex: none;
    border-radius: var(--vp-radius-sm);
    border: 2px solid var(--vp-ink);
    background: var(--vp-cyan);
    color: var(--vp-ink);
    box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.45), 0 2.5px 0 var(--vp-ink);
}
.camera-brand-icon--sm {
    width: 24px;
    height: 24px;
    border-radius: 7px;
}
.camera-brand-text { min-width: 0; }
.camera-studio-topbar h1 {
    margin: 0;
    font-family: var(--vp-font-display);
    font-size: 20px;
    font-weight: 900;
    line-height: 1.15;
}
.camera-studio-topbar p {
    margin: 2px 0 0;
    color: var(--vp-muted);
    font-size: var(--vp-text-xs);
}
.camera-eyebrow {
    display: block;
    color: var(--vp-cyan);
    font-family: var(--vp-font-display);
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.1em;
}

/* Gallery intro & quick description */
.camera-gallery-scroll {
    max-width: 1400px;
    margin: auto;
    padding: clamp(16px, 2.5vw, 36px);
}
.camera-gallery-intro {
    --vp-item-accent: var(--vp-cyan);
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 18px 22px;
    margin-bottom: 18px;
    border-top: 5px solid var(--vp-cyan);
}
.camera-gallery-intro:hover { transform: none; }
.camera-gallery-intro h2 {
    margin: 0;
    font-family: var(--vp-font-display);
    font-size: clamp(24px, 3vw, 38px);
    font-weight: 900;
    letter-spacing: -0.02em;
    line-height: 1.1;
}
.camera-gallery-intro p { margin: 0; font-size: var(--vp-text-sm); }

/* Time sequence editor inside gallery */
.camera-time-sequence { margin: 0 0 24px; }
.camera-time-sequence-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
}
.camera-time-sequence-header > div { flex: 1 1 280px; }
.camera-time-sequence h3 { margin: 0 0 6px; }
.camera-time-sequence p { margin: 0; line-height: 1.45; }
.camera-time-sequence-toggle {
    flex: 0 0 auto;
    white-space: nowrap;
    --vp-item-accent: var(--vp-amber);
}
.camera-time-sequence-rows { display: grid; gap: 8px; }
.camera-time-sequence-row {
    display: grid;
    grid-template-columns: 112px 84px 18px minmax(160px, 1fr) auto;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
}
.camera-time-sequence-row:hover { transform: none; }
.camera-time-sequence-row :is(.vp-input, .vp-select) { min-width: 0; width: 100%; }
.camera-time-sequence-footer {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 4px;
}
.camera-time-sequence-note { flex: 1 1 240px; }

/* Filter tabs */
.camera-gallery-filters {
    flex-wrap: wrap;
    margin-bottom: 22px;
}
.camera-gallery-filters .vp-tab:last-child { margin-inline-start: auto; }

/* Gallery sections & cards */
.camera-section-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 12px;
    margin-bottom: 14px;
}
.camera-section-heading h3 {
    margin: 0;
    font-family: var(--vp-font-display);
    font-size: 16px;
    font-weight: 900;
}
.camera-section-heading span {
    color: var(--vp-muted);
    font-size: var(--vp-text-xs);
}
.camera-gallery-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
}
.camera-gallery-grid .camera-card {
    width: 100%;
    overflow: hidden;
    padding: 0;
    text-align: start;
    display: flex;
    flex-direction: column;
    color: var(--vp-text);
    font-family: var(--vp-font);
    cursor: pointer;
}
.camera-card:hover { border-color: var(--vp-cyan); }
.camera-card:focus-visible { outline: 3px solid var(--vp-border-focus); outline-offset: 2px; }
.camera-card-thumb {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    background: radial-gradient(ellipse, var(--vp-panel-2), var(--vp-ink));
    background-size: cover;
    background-position: center;
    border-bottom: 2.5px solid var(--vp-ink);
}
.camera-profile-badge {
    position: absolute;
    top: 8px;
    left: 8px;
}
.camera-card-copy {
    display: grid;
    gap: 4px;
    padding: 13px 16px 16px;
}
.camera-card-title {
    font-family: var(--vp-font-display);
    font-size: 17px;
    font-weight: 800;
    color: var(--vp-text);
}
.camera-card-meta {
    grid-row: 1;
    color: var(--vp-cyan);
    font-family: var(--vp-font-display);
    font-size: 11px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
}
.camera-card-desc {
    color: var(--vp-muted);
    font-size: var(--vp-text-xs);
    line-height: 1.45;
}
.camera-create-card {
    min-height: 190px;
    align-items: center;
    justify-content: center;
    border-style: dashed;
    border-color: color-mix(in srgb, var(--vp-cyan) 55%, var(--vp-ink));
    background: color-mix(in srgb, var(--vp-cyan) 6%, var(--vp-panel));
}
.camera-create-card > span {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 20px;
    text-align: center;
}
.camera-create-card strong {
    font-family: var(--vp-font-display);
    font-size: 16px;
}
.camera-studio-thumb-stage {
    position: fixed;
    left: -1200px;
    top: 0;
    width: 480px;
    height: 270px;
    pointer-events: none;
}
.camera-studio-thumb-stage canvas { width: 100%; height: 100%; }
.camera-studio-thumb-stage [data-camera-preview-overlay] { display: none !important; }

/* Detail Studio layout */
.camera-detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(280px, 336px);
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: 0 clamp(14px, 2vw, 24px);
}
.camera-detail .camera-studio-topbar,
.camera-status { grid-column: 1 / -1; }
.camera-stage,
.camera-inspector { min-width: 0; min-height: 0; }
.camera-stage {
    padding: 12px 0 8px clamp(14px, 2vw, 24px);
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.camera-stage-header {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: center;
}
.camera-stage-header strong {
    font-family: var(--vp-font-display);
    font-size: clamp(20px, 2.2vw, 30px);
    font-weight: 900;
    letter-spacing: -0.02em;
}
.camera-stage-host {
    position: relative;
    flex: 1;
    min-height: 0;
    max-height: clamp(280px, min(52vh, calc(100vh - 330px)), 520px);
    overflow: hidden;
    border-radius: var(--vp-radius-md);
    border: 2.5px solid var(--vp-ink);
    box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.5), 0 4px 0 var(--vp-ink);
    background: radial-gradient(ellipse, var(--vp-panel-2), var(--vp-ink));
}
.camera-stage-host canvas { display: block; width: 100%; height: 100%; object-fit: contain; }
.camera-transport [data-camera-preview-overlay] {
    position: static !important;
    flex-wrap: wrap;
    padding: 0 !important;
}

/* Inspector sidebar */
.camera-inspector {
    align-self: stretch;
    overflow: auto;
    margin: 14px clamp(14px, 2vw, 24px) 12px 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    --vp-item-accent: var(--vp-cyan);
    border-top: 5px solid var(--vp-cyan);
}
.camera-inspector:hover { transform: none; }
.camera-inspector-head {
    display: flex;
    align-items: center;
    gap: 8px;
    font-family: var(--vp-font-display);
    font-size: 15px;
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--vp-cyan);
}
.camera-depth {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
}
.camera-depth .vp-tab {
    padding: 0 4px;
    font-size: var(--vp-text-xs);
    height: 28px;
}
.camera-group {
    display: block;
    padding: 8px 10px;
    background: var(--vp-panel-3);
}
.camera-group:hover { transform: none; }
.camera-group > summary {
    cursor: pointer;
    font-family: var(--vp-font-display);
    font-weight: 800;
    font-size: var(--vp-text-sm);
    color: var(--vp-text);
    padding: 2px 0;
    list-style-position: inside;
}
.camera-controls {
    display: grid;
    gap: 9px;
    padding-top: 8px;
}
.camera-control {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(56px, 0.9fr) 58px;
    align-items: center;
    gap: 6px 8px;
}
.camera-control .vp-field-label {
    font-family: var(--vp-font);
    font-size: var(--vp-text-xs);
    text-transform: none;
    letter-spacing: normal;
    color: var(--vp-text);
}
.camera-control .vp-range {
    width: 100%;
    margin: 0;
    --vp-item-accent: var(--vp-cyan);
}
.camera-control .vp-input {
    width: 100%;
    min-width: 0;
    padding: 4px 6px;
    font-size: var(--vp-text-xs);
    text-align: right;
}
.camera-unit {
    grid-column: 3;
    text-align: right;
    color: var(--vp-muted);
    font-size: 10px;
    font-weight: 700;
    margin-top: -4px;
}
.camera-profile-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
}
.camera-help { margin: 0; }

/* Roles section inside Inspector */
.camera-roles-title {
    margin: 0;
    font-family: var(--vp-font-display);
    font-size: 14px;
    font-weight: 900;
    color: var(--vp-indigo);
}
.camera-role-card {
    --vp-item-accent: var(--vp-indigo);
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 10px;
    border-top: 4px solid var(--vp-indigo);
}
.camera-role-card:hover { transform: none; }
.camera-role-name {
    font-family: var(--vp-font-display);
    font-size: 14px;
    font-weight: 800;
}
.camera-role-check {
    padding: 6px 9px;
    font-size: var(--vp-text-xs);
}

/* Status bar & inline status card */
.camera-status {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px clamp(14px, 2vw, 24px);
    background: var(--vp-panel);
    border-top: 2.5px solid var(--vp-ink);
}
.camera-stage-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    width: 100%;
}
.camera-assignment-controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 10px;
}
.camera-role-select-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
}
.camera-role-select-wrap .vp-select {
    min-width: 0;
    max-width: min(210px, 50vw);
    padding-block: 5px;
    font-size: var(--vp-text-sm);
}
.camera-assignment-hint { flex-basis: 100%; }
.camera-map-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-inline-start: auto;
}
.camera-chip[data-state="active"] { color: var(--vp-cyan); }
.camera-chip[data-state="preview"] { color: var(--vp-amber); }

.camera-inline-status {
    --vp-item-accent: var(--vp-cyan);
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-top: 4px solid var(--vp-cyan);
}
.camera-inline-status:hover { transform: none; }
.camera-inline-status-row {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
}

/* Floating quick test bar */
.camera-quick {
    position: fixed;
    z-index: 3000;
    right: 16px;
    top: 16px;
    max-width: calc(100vw - 32px);
    width: 296px;
    display: grid;
    gap: 10px;
    padding: 15px;
    --vp-item-accent: var(--vp-amber);
    border-top: 5px solid var(--vp-amber);
}
.camera-quick-title {
    font-family: var(--vp-font-display);
    font-size: 16px;
    font-weight: 900;
}
.camera-quick-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 6px;
    align-items: center;
}
.camera-quick-row output {
    color: var(--vp-amber);
    font-family: var(--vp-font-display);
    font-weight: 800;
    font-size: var(--vp-text-sm);
    font-variant-numeric: tabular-nums;
}
.camera-quick-row .vp-range {
    grid-column: 1 / -1;
    width: 100%;
    --vp-item-accent: var(--vp-amber);
}

@media (min-width: 721px) and (max-height: 820px) {
    .camera-status { padding-block: 5px; gap: 4px 8px; }
    .camera-stage-actions { gap: 4px 8px; }
    .camera-assignment-controls { gap: 4px 8px; }
}
@media (max-width: 950px) {
    .camera-gallery-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
    .camera-detail { display: block; border-radius: 0; }
    .camera-studio-topbar { flex-wrap: wrap; gap: 8px; }
    .camera-studio-topbar p { display: none; }
    .camera-detail .camera-studio-brand { order: -1; flex-basis: 100%; }
    .camera-stage { padding: 12px 14px 0; }
    .camera-stage-host { flex: initial; min-height: 0; aspect-ratio: 16 / 9; }
    .camera-inspector { margin: 10px 14px 14px; overflow: visible; }
    .camera-quick { top: auto; bottom: 12px; }
}
@media (max-width: 540px) {
    .camera-gallery-grid { grid-template-columns: 1fr; }
    .camera-gallery-filters .vp-tab:last-child { margin-inline-start: 0; }
    .camera-time-sequence-row {
        grid-template-columns: minmax(78px, 0.9fr) 74px 14px auto;
        gap: 6px;
    }
    .camera-time-sequence-row .vp-select { grid-column: 1 / 4; }
    .camera-time-sequence-row .vp-btn { grid-column: 4; grid-row: 1 / span 2; }
    .camera-time-sequence-footer > .vp-btn { flex: 1 1 145px; }
}
`;
