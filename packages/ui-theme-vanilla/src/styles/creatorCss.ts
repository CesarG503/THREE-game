export const CREATOR_CSS = `
.creator-view { gap: 32px; max-width: 760px; min-width: 0; font-size: 15px; color-scheme: dark; }
.creator-view .pf-stack > .pf-btn { align-self: flex-start; }
.creator-view a { align-self: flex-start; color: inherit; font-weight: 600; }
.creator-view section, .creator-form, .creator-report { min-width: 0; }
.creator-view p, .creator-report p { margin: 0; overflow-wrap: anywhere; }
.creator-view .pf-chip { min-height: 44px; }
.creator-form details > * + * { margin-top: 12px; }
.creator-fieldset { display: flex; flex-wrap: wrap; gap: 12px; padding: 0; border: 0; min-width: 0; }
.creator-footer { position: sticky; bottom: 0; padding: 16px 24px; background: var(--vp-ink); }
.creator-footer:has(.pf-error:empty) .pf-error { display: none; }
.creator-preview { display: block; width: 100%; height: auto; }
.creator-preview[hidden] { display: none; }
.creator-check { display: flex; align-items: center; gap: 10px; min-height: 44px; cursor: pointer; }
.creator-check input { width: 20px; height: 20px; accent-color: #8d63f5; }
.creator-select { width: auto; min-width: 150px; max-width: 100%; }
.creator-bar { width: 100%; background: var(--vp-panel-3); height: 8px; }
.creator-bar-fill { background: #8d63f5; height: 100%; }
.creator-steps { display: grid; gap: 14px; margin: 8px 0; }
.creator-step { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 16px; }
.creator-step > .creator-bar { grid-column: 1 / -1; }
.creator-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px 24px; margin: 8px 0; }
.creator-facts dt { color: var(--vp-muted); font-size: 14px; }
.creator-facts dd { margin: 2px 0 0; font-weight: 600; }
.creator-chart { width: 100%; min-height: 100px; }
.creator-table { width: 100%; text-align: left; border-collapse: collapse; }
.creator-table th, .creator-table td { padding: 6px; overflow-wrap: anywhere; }
.creator-report { margin-top: 24px; }
`;
