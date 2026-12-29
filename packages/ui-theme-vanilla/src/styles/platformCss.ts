export const PLATFORM_CSS = `
/* Shared pieces of VIPER Platform. Uses service theme tokens. */
.pf-backdrop { color-scheme: dark; position: fixed; inset: 0; z-index: 10060; display: flex; background: rgba(2, 3, 8, .72); font-family: var(--vp-font); color: var(--vp-text); }
.pf-backdrop, .pf-backdrop * , .pf-notice { box-sizing: border-box; }
.pf-backdrop.is-center { align-items: center; justify-content: center; padding: 24px; }
.pf-backdrop.is-side { justify-content: flex-end; }
.pf-dialog { background: var(--vp-ink); outline: none; overflow: auto; overscroll-behavior: contain; max-height: 100%; font-size: 15px; line-height: 1.5; }
.pf-dialog:focus-visible { outline: none !important; }
.is-center > .pf-dialog { width: min(640px, 100%); border-radius: 14px; }
.is-side > .pf-dialog { width: min(420px, 100%); height: 100%; }
.pf-dialog-head { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 18px 16px 14px 24px; background: inherit; }
.pf-dialog-body { display: flex; flex-direction: column; gap: 24px; padding: 4px 24px 28px; }
.pf-title { margin: 0; font-size: 22px; line-height: 1.2; font-weight: 800; overflow-wrap: anywhere; }
.pf-subtitle { margin: 0; font-size: 16px; line-height: 1.3; font-weight: 700; }
.pf-muted { margin: 0; color: var(--vp-muted); font-size: 14px; }
.pf-error { margin: 0; color: #ff9dab; font-size: 14px; }
.pf-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.pf-stack { display: flex; flex-direction: column; gap: 12px; }

/* The display of these classes would otherwise win over the attribute. */
[class*="pf-"][hidden] { display: none !important; }
.pf-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 18px; border: 0; border-radius: 10px; background: var(--vp-panel); color: var(--vp-text); font: 700 15px/1 var(--vp-font); cursor: pointer; transition: background-color .12s; }
.pf-btn:hover { background: var(--vp-panel); }
.pf-btn.is-primary { background: #7c4dee; color: var(--vp-text); }
.pf-btn.is-primary:hover { background: #8d63f5; }
.pf-btn.is-danger { background: var(--vp-panel-3); color: var(--vp-text); }
.pf-btn.is-danger:hover { background: var(--vp-panel); }
.pf-btn.is-small { min-height: 38px; padding: 0 14px; font-size: 14px; }
.pf-btn:disabled { opacity: .55; cursor: default; }
.pf-icon-btn { display: inline-grid; place-items: center; flex: 0 0 auto; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 10px; background: transparent; color: var(--vp-text); cursor: pointer; }
.pf-icon-btn:hover { background: var(--vp-panel-3); }
.pf-link { min-height: 32px; padding: 0; border: 0; background: none; color: var(--vp-text); font: 600 14px/1.3 var(--vp-font); text-decoration: underline; text-decoration-color: var(--vp-muted); text-underline-offset: 4px; cursor: pointer; }
.pf-link:hover { text-decoration-color: currentColor; }

.pf-field { display: flex; flex-direction: column; gap: 8px; font-size: 14px; font-weight: 700; }
.pf-input { width: 100%; min-height: 44px; padding: 10px 14px; border: 1px solid var(--vp-panel); border-radius: 10px; background: var(--vp-bg); color: var(--vp-text); font: 400 15px/1.4 var(--vp-font); }
.pf-input::placeholder { color: var(--vp-muted); opacity: 1; }
textarea.pf-input { min-height: 96px; resize: vertical; }
select.pf-input { appearance: auto; }
.pf-chip { min-height: 38px; padding: 0 15px; border: 1px solid var(--vp-panel); border-radius: 999px; background: transparent; color: var(--vp-text); font: 600 14px/1 var(--vp-font); cursor: pointer; white-space: nowrap; }
.pf-chip:hover { border-color: var(--vp-muted); color: var(--vp-text); }
.pf-chip[aria-pressed="true"] { border-color: var(--vp-text); background: var(--vp-text); color: var(--vp-ink); }
.pf-switch { display: flex; align-items: center; justify-content: space-between; gap: 20px; min-height: 44px; cursor: pointer; }
.pf-switch input { flex: 0 0 auto; width: 22px; height: 22px; accent-color: #7c4dee; }
.pf-switch small { display: block; color: var(--vp-muted); font-size: 13px; font-weight: 400; }

.pf-avatar { position: relative; display: inline-grid; place-items: center; flex: 0 0 auto; width: 44px; height: 44px; border-radius: 50%; color: var(--vp-text); font-weight: 800; font-size: 15px; }
.pf-avatar[data-status]::after { content: ""; position: absolute; right: -1px; bottom: -1px; width: 13px; height: 13px; border: 3px solid var(--vp-ink); border-radius: 50%; background: var(--vp-muted); }
.pf-avatar[data-status="online"]::after { background: #08d9ff; }
.pf-avatar[data-status="playing"]::after { background: #00d38a; }
.pf-avatar[data-status="dnd"]::after { background: #ffb86b; }

.pf-state { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 32px 0; }
.pf-state strong { font-size: 20px; line-height: 1.25; }
.pf-state p { margin: 0; max-width: 56ch; color: var(--vp-muted); }
.pf-state .pf-row { margin-top: 12px; }
.pf-notice { position: fixed; left: 50%; bottom: max(24px, env(safe-area-inset-bottom)); z-index: 10080; display: flex; align-items: center; gap: 18px; max-width: calc(100vw - 32px); padding: 14px 20px; border-radius: 12px; background: var(--vp-text); color: var(--vp-ink); font: 600 15px/1.35 var(--vp-font); transform: translateX(-50%); }
.pf-notice .pf-link { color: var(--vp-ink); }

:is(.pf-backdrop, .pf-notice, .vp-shell) :focus-visible { outline: 2px solid var(--vp-cyan); outline-offset: 2px; }

@media (prefers-reduced-motion: no-preference) {
	.is-side > .pf-dialog { animation: pf-in .16s ease-out; }
	@keyframes pf-in { from { transform: translateX(24px); opacity: .4; } }
}
@media (max-width: 680px) {
	.pf-backdrop.is-center { align-items: flex-end; padding: 0; }
	.is-center > .pf-dialog { border-radius: 14px 14px 0 0; max-height: 96dvh; }
	.pf-dialog-head { padding-left: 18px; }
	.pf-dialog-body { padding-inline: 18px; padding-bottom: max(24px, env(safe-area-inset-bottom)); }
}
@media (pointer: coarse) { .pf-chip, .pf-btn.is-small, .pf-link { min-height: 44px; } }
@media (forced-colors: active) { .pf-btn, .pf-icon-btn, .pf-dialog, .pf-notice { border: 1px solid ButtonText; } }
.pf-pause-actions { margin: 0 0 20px; }
.pf-pause-actions [hidden] { display: none; }
`;
