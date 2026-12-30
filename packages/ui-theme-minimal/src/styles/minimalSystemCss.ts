/**
 * Minimalist & flat stylesheet layered on top of `vanillaSystemTheme.styles`.
 * Strips chunky ink outlines, glossy top highlights, hard comic offset shadows,
 * text shadows, gradients, and playful hover/press lifts while preserving every
 * layout, focus-visible ring, ARIA state, and semantic accent contract.
 */
export const MINIMAL_SYSTEM_CSS = `
/* ---- Base Surfaces, Cards & Typography ---- */
.vp-surface,
.vp-panel,
.vp-card {
  border: 1px solid var(--vp-border);
  background: var(--vp-panel);
  box-shadow: none;
}

.vp-card:hover {
  border-color: var(--vp-border-hover);
  background: var(--vp-panel-2);
  transform: none;
  box-shadow: none;
}

.vp-panel-title,
.vp-toast,
.vp-modal-title,
.vp-config-title,
.vp-config-group-head,
.vp-item-card-label,
.vp-lib-summary,
.vp-exp-title-box,
.vp-exp-empty-title,
.pf-title,
.pf-subtitle,
.pf-avatar,
.pf-state strong,
.vd-section-head h2,
.vd-browse-title,
.vd-hero-title,
.vd-hero-about,
.vd-hero-meta,
.vd-cover-mark,
.vp-weapon-summary,
.chat-message .sender,
.vp-brand {
  text-shadow: none;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.vp-divider {
  height: 1px;
  background: var(--vp-border);
}

.vp-empty {
  border: 1px dashed var(--vp-border-normal);
  border-radius: var(--vp-radius-md);
  background: var(--vp-panel-3);
  font-weight: 500;
}

.vp-toast {
  font-weight: 500;
}

/* ---- Buttons (flat, no 3D press offset, no gradients) ---- */
.vp-btn,
.vp-primary-btn,
.vp-secondary-btn,
.vp-danger-btn,
.vp-ghost-btn {
  height: 36px;
  padding: 0 var(--vp-space-3);
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius);
  background: var(--vp-panel-2);
  color: var(--vp-text);
  font-size: var(--vp-text-md);
  font-weight: 500;
  letter-spacing: 0;
  box-shadow: none;
}

.vp-btn:focus-visible,
.vp-primary-btn:focus-visible,
.vp-secondary-btn:focus-visible,
.vp-danger-btn:focus-visible,
.vp-ghost-btn:focus-visible,
.vp-icon-btn:focus-visible,
.vp-tab:focus-visible,
.vp-input:focus-visible,
.vp-textarea:focus-visible,
.vp-select:focus-visible,
.vp-color:focus-visible,
.vp-range:focus-visible,
.vp-check:focus-visible,
.vp-radio:focus-visible,
.vp-item-card:focus-visible,
.vp-activity-item:focus-visible {
  outline: 2px solid var(--vp-border-focus);
  outline-offset: 2px;
}

.vp-btn:hover:not(:disabled),
.vp-primary-btn:hover:not(:disabled),
.vp-secondary-btn:hover:not(:disabled),
.vp-danger-btn:hover:not(:disabled),
.vp-ghost-btn:hover:not(:disabled) {
  transform: none;
  filter: none;
  box-shadow: none;
  background: var(--vp-surface-hover);
  border-color: var(--vp-border-hover);
}

.vp-btn:active:not(:disabled),
.vp-primary-btn:active:not(:disabled),
.vp-secondary-btn:active:not(:disabled),
.vp-danger-btn:active:not(:disabled),
.vp-ghost-btn:active:not(:disabled) {
  transform: none;
  box-shadow: none;
  background: var(--vp-surface-active);
}

.vp-btn:disabled,
.vp-primary-btn:disabled,
.vp-secondary-btn:disabled,
.vp-danger-btn:disabled,
.vp-ghost-btn:disabled,
.vp-icon-btn:disabled {
  box-shadow: none;
  opacity: 0.45;
}

/* Declare icon button base before semantic variants so variant colors win. */
.vp-btn--icon {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-sm);
  background: var(--vp-panel-2);
  box-shadow: none;
}

.vp-btn--icon:not(.vp-btn--primary):not(.vp-btn--accent):not(.vp-btn--success):not(.vp-btn--tinted):not(.vp-btn--secondary):not(.vp-btn--danger):not(.vp-btn--ghost):hover:not(:disabled) {
  color: var(--vp-text);
  background: var(--vp-surface-hover);
  border-color: var(--vp-border-hover);
  transform: none;
  box-shadow: none;
}

.vp-btn--icon:active:not(:disabled) {
  transform: none;
  box-shadow: none;
  background: var(--vp-surface-active);
}

.vp-primary-btn,
.vp-btn--primary {
  background: var(--vp-accent);
  border-color: transparent;
  color: var(--vp-ink);
  text-shadow: none;
}

.vp-primary-btn:hover:not(:disabled),
.vp-btn--primary:hover:not(:disabled) {
  background: var(--vp-accent-hover);
  border-color: transparent;
}

.vp-primary-btn:disabled,
.vp-btn--primary:disabled {
  opacity: 0.45;
  filter: none;
}

.vp-btn--accent {
  background: var(--vp-accent);
  border-color: transparent;
  color: var(--vp-ink);
}

.vp-btn--accent:hover:not(:disabled) {
  background: var(--vp-accent-hover);
  border-color: transparent;
}

.vp-btn--success {
  background: var(--vp-success);
  border-color: transparent;
  color: var(--vp-ink);
}

.vp-btn--success:hover:not(:disabled) {
  background: color-mix(in srgb, var(--vp-success) 88%, #fff);
  border-color: transparent;
}

.vp-btn--tinted {
  --vp-btn-tint: var(--vp-item-accent, var(--vp-accent));
  background: color-mix(in srgb, var(--vp-btn-tint) 14%, transparent);
  border-color: color-mix(in srgb, var(--vp-btn-tint) 36%, transparent);
  color: var(--vp-text);
}

.vp-btn--tinted:hover:not(:disabled) {
  background: color-mix(in srgb, var(--vp-btn-tint) 22%, transparent);
  border-color: color-mix(in srgb, var(--vp-btn-tint) 58%, transparent);
}

.vp-btn--tinted:active:not(:disabled) {
  background: color-mix(in srgb, var(--vp-btn-tint) 28%, transparent);
  border-color: var(--vp-btn-tint);
}

.vp-secondary-btn,
.vp-btn--secondary {
  background: var(--vp-panel-2);
  border-color: var(--vp-border);
  color: var(--vp-text);
}

.vp-danger-btn,
.vp-btn--danger {
  background: var(--vp-danger);
  border-color: transparent;
  color: var(--vp-ink);
  text-shadow: none;
}

.vp-danger-btn:hover:not(:disabled),
.vp-btn--danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--vp-danger) 88%, #fff);
  border-color: transparent;
}

.vp-ghost-btn,
.vp-btn--ghost {
  background: transparent;
  border-color: transparent;
  color: var(--vp-muted);
  box-shadow: none;
}

.vp-ghost-btn:hover:not(:disabled),
.vp-btn--ghost:hover:not(:disabled) {
  color: var(--vp-text);
  border-color: transparent;
  background: var(--vp-surface-hover);
  box-shadow: none;
}

.vp-btn--sm {
  height: 32px;
  padding: 0 var(--vp-space-3);
  border-radius: var(--vp-radius-sm);
  box-shadow: none;
}

.vp-btn--sm:hover:not(:disabled),
.vp-btn--xs:hover:not(:disabled) {
  box-shadow: none;
}

.vp-btn--xs {
  height: 26px;
  padding: 0 var(--vp-space-2);
  border-width: 1px;
  border-radius: var(--vp-radius-sm);
  box-shadow: none;
}

/* Keep icon buttons square after size overrides. */
.vp-btn--icon.vp-btn--sm {
  width: 32px;
  height: 32px;
  padding: 0;
}

.vp-btn--icon.vp-btn--xs {
  width: 26px;
  height: 26px;
  padding: 0;
}

/* ---- Forms & Controls ---- */
.vp-field-label {
  font-weight: 500;
  letter-spacing: 0;
  color: var(--vp-muted);
}

.vp-input,
.vp-textarea,
.vp-select {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius);
  background-color: var(--vp-panel-3);
  padding: 8px 11px;
  font-size: var(--vp-text-md);
  font-weight: 400;
  box-shadow: none;
}

.vp-input:hover,
.vp-textarea:hover,
.vp-select:hover {
  border-color: var(--vp-border-hover);
  background-color: var(--vp-panel-3);
}

.vp-input:focus,
.vp-textarea:focus,
.vp-select:focus {
  border-color: var(--vp-border-focus);
  box-shadow: 0 0 0 2px var(--vp-accent-muted);
}

.vp-select {
  border-left: 3px solid var(--vp-item-accent, var(--vp-border));
  background-color: var(--vp-panel-3);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%239aa3b5' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
  background-size: 14px 14px;
}

.vp-select:hover {
  border-color: var(--vp-item-accent, var(--vp-border-hover));
  border-left-color: var(--vp-item-accent, var(--vp-border-hover));
  background-color: var(--vp-panel-2);
}

.vp-select:focus {
  border-color: var(--vp-item-accent, var(--vp-border-focus));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 22%, transparent);
}

.vp-color {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-sm);
  background: var(--vp-panel-3);
  box-shadow: none;
}

.vp-color:hover {
  transform: none;
  border-color: var(--vp-border-hover);
}

.vp-color::-webkit-color-swatch {
  border: 1px solid var(--vp-border-subtle);
  border-radius: calc(var(--vp-radius-sm) - 2px);
}

.vp-color::-moz-color-swatch {
  border: 1px solid var(--vp-border-subtle);
  border-radius: calc(var(--vp-radius-sm) - 2px);
}

.vp-range {
  height: 4px;
  border: 0;
  border-radius: var(--vp-radius-pill);
  box-shadow: none;
  background: linear-gradient(
    90deg,
    var(--vp-item-accent, var(--vp-accent)) 0%,
    var(--vp-item-accent, var(--vp-accent)) var(--vp-range-pct),
    var(--vp-border-normal) var(--vp-range-pct),
    var(--vp-border-normal) 100%
  );
}

.vp-range::-webkit-slider-thumb {
  width: 14px;
  height: 14px;
  margin-top: -5px;
  border: 2px solid var(--vp-bg);
  background: var(--vp-item-accent, var(--vp-accent));
  box-shadow: none;
}

.vp-range::-webkit-slider-thumb:hover,
.vp-range:active::-webkit-slider-thumb {
  transform: scale(1.1);
}

.vp-range::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border: 2px solid var(--vp-bg);
  background: var(--vp-item-accent, var(--vp-accent));
  box-shadow: none;
}

.vp-check-row,
.vp-radio-row,
.vp-toggle-row {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius);
  background: var(--vp-panel-2);
  box-shadow: none;
  font-weight: 500;
}

.vp-check-row:hover,
.vp-radio-row:hover:has(.vp-radio:enabled) {
  transform: none;
  background: var(--vp-surface-hover);
  border-color: var(--vp-item-accent, var(--vp-border-hover));
}

.vp-check {
  width: 18px;
  height: 18px;
  border: 1.5px solid var(--vp-border-strong);
  border-radius: var(--vp-radius-sm);
  background: var(--vp-panel-3);
  box-shadow: none;
}

.vp-check:checked {
  border-color: var(--vp-item-accent, var(--vp-accent));
  background: var(--vp-item-accent, var(--vp-accent));
  box-shadow: none;
}

.vp-check:checked::after {
  left: 4.5px;
  top: 1px;
  width: 5px;
  height: 9px;
  border-width: 0 2px 2px 0;
}

.vp-radio {
  width: 18px;
  height: 18px;
  border: 1.5px solid var(--vp-border-strong);
  background: var(--vp-panel-3);
  box-shadow: none;
}

.vp-radio:checked,
[role="menuitemradio"][aria-checked="true"] > .vp-radio {
  border-color: var(--vp-item-accent, var(--vp-accent));
  background: var(--vp-item-accent, var(--vp-accent));
  box-shadow: none;
}

.vp-radio::after {
  width: 7px;
  height: 7px;
}

/* ---- Badges & Callouts ---- */
.vp-badge {
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-pill);
  background: var(--vp-panel-2);
  color: var(--vp-text);
  font-size: var(--vp-text-sm);
  font-weight: 500;
  box-shadow: none;
}

.vp-badge.dark {
  background: var(--vp-panel-3);
  border-color: var(--vp-border);
  color: var(--vp-muted);
}

.vp-badge--sm {
  height: 20px;
  padding: 0 7px;
  font-weight: 600;
  box-shadow: none;
}

.vp-badge--accent {
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 18%, transparent);
  border-color: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 40%, transparent);
  color: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 85%, var(--vp-text));
}

.vp-badge--success {
  background: var(--vp-success-bg);
  border-color: color-mix(in srgb, var(--vp-success) 38%, transparent);
  color: var(--vp-success);
}

.vp-badge--warning {
  background: var(--vp-warning-bg);
  border-color: color-mix(in srgb, var(--vp-warning) 38%, transparent);
  color: var(--vp-warning);
}

.vp-badge--danger {
  background: var(--vp-danger-bg);
  border-color: color-mix(in srgb, var(--vp-danger) 38%, transparent);
  color: var(--vp-danger);
  text-shadow: none;
}

.vp-badge--muted {
  background: var(--vp-panel-2);
  border-color: var(--vp-border);
  color: var(--vp-muted);
}

.vp-badge--compact {
  box-shadow: none;
}

.vp-callout {
  border: 1px solid var(--vp-border);
  border-left: 3px solid var(--vp-accent);
  border-radius: var(--vp-radius);
  background: var(--vp-panel-2);
  box-shadow: none;
}

.vp-callout-title {
  font-weight: 600;
}

/* ---- Tabs ---- */
.vp-tabs {
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius);
  background: var(--vp-panel-3);
  box-shadow: none;
}

.vp-tab {
  height: 30px;
  padding: 0 var(--vp-space-3);
  border: 1px solid transparent;
  border-radius: var(--vp-radius-sm);
  font-weight: 500;
}

.vp-tab:hover {
  transform: none;
  background: var(--vp-panel-2);
}

.vp-tab.is-active {
  background: var(--vp-surface-active);
  border-color: var(--vp-border-normal);
  color: var(--vp-text);
  box-shadow: none;
}

/* ---- Item Accent Tinting & Collectible Cards ---- */
.vp-accent-tinted {
  border: 1px solid color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 35%, var(--vp-border));
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 10%, var(--vp-panel));
  box-shadow: none;
}

.vp-accent-tinted:hover:not(:disabled) {
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 16%, var(--vp-panel));
  border-color: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 60%, var(--vp-border));
}

.vp-item-card {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-md);
  background: var(--vp-panel);
  box-shadow: none;
}

.vp-item-card::before {
  height: 3px;
  border-bottom: 0;
}

.vp-item-card:hover {
  transform: none;
  background: var(--vp-panel-2);
  border-color: var(--vp-border-hover);
  box-shadow: none;
}

.vp-item-card:active {
  transform: none;
  background: var(--vp-surface-active);
  box-shadow: none;
}

.vp-item-card.is-selected {
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 14%, var(--vp-panel-2));
  border: 1.5px solid var(--vp-item-accent, var(--vp-accent));
  box-shadow: none;
}

.vp-item-card-swatch {
  border: 1px solid var(--vp-bg);
  box-shadow: none;
}

.vp-item-card-img {
  filter: none;
}

.vp-item-card-icon {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-sm);
  background: var(--vp-panel-2);
  box-shadow: none;
}

.vp-item-card-label {
  font-weight: 500;
}

/* ---- Modals & Overlays ---- */
.vp-overlay {
  background: rgba(0, 0, 0, 0.56);
  backdrop-filter: none;
}

.vp-modal {
  border: 1px solid var(--vp-border-normal);
  border-radius: var(--vp-radius-lg);
  background: var(--vp-panel);
  box-shadow: var(--vp-shadow-dropdown);
}

.vp-modal-header {
  border-bottom: 1px solid var(--vp-border);
  background: var(--vp-panel);
  box-shadow: none;
}

.vp-modal-footer {
  border-top: 1px solid var(--vp-border);
  background: var(--vp-panel-3);
}

/* ---- Activity Bar, Dock & Hierarchy Tree ---- */
.vp-dock-glass {
  background: var(--vp-panel);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  border: 1px solid var(--vp-border);
  box-shadow: none;
}

.vp-activity-bar {
  width: 48px;
  border-right: 1px solid var(--vp-border);
  background: var(--vp-panel-3);
  box-shadow: none;
}

.vp-activity-item {
  width: 34px;
  height: 34px;
  border: 1px solid transparent;
  border-radius: var(--vp-radius-sm);
  background: transparent;
  color: var(--vp-muted);
  box-shadow: none;
}

.vp-activity-item:hover {
  transform: none;
  color: var(--vp-text);
  background: var(--vp-panel-2);
  border-color: var(--vp-border);
  box-shadow: none;
}

.vp-activity-item.is-active {
  color: var(--vp-item-accent, var(--vp-accent));
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 14%, transparent);
  border-color: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 35%, transparent);
  box-shadow: none;
}

.vp-tree-row {
  border: 1px solid transparent;
  border-left: 2px solid transparent;
  border-radius: var(--vp-radius-sm);
  font-weight: 500;
}

.vp-tree-row:hover {
  background: var(--vp-panel-2);
  border-color: transparent;
}

.vp-tree-row.is-selected {
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 12%, transparent);
  border-color: transparent;
  border-left-color: var(--vp-item-accent, var(--vp-accent));
}

.vp-tree-row.is-active {
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 18%, transparent);
  border-color: transparent;
  border-left-color: var(--vp-item-accent, var(--vp-accent));
  box-shadow: none;
}

.vp-resizer-v:hover,
.vp-resizer-v.active {
  box-shadow: none;
}

.vp-dropzone {
  border-width: 1px;
  border-color: var(--vp-border-normal);
  background: var(--vp-panel-3);
}

/* ---- Config Panels & Inspector ---- */
.vp-config-header {
  border-bottom: 1px solid var(--vp-border);
}

.vp-config-pane,
.vp-config-sidebar,
.vp-config-simbar {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-md);
  box-shadow: none;
}

.vp-config-group {
  border: 1px solid var(--vp-border);
  border-top: 2px solid var(--vp-item-accent, var(--vp-accent));
  border-radius: var(--vp-radius-md);
  background: var(--vp-panel);
  box-shadow: none;
}

.vp-config-group-head {
  border-bottom: 1px solid var(--vp-border);
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--vp-text);
}

.vp-config-group-icon {
  border: 0;
  border-radius: var(--vp-radius-sm);
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 18%, transparent);
  color: var(--vp-item-accent, var(--vp-accent));
  box-shadow: none;
}

.vp-config-group .vp-tabs .vp-tab.is-active {
  background: var(--vp-surface-active);
  color: var(--vp-text);
}

.vp-config-section-title {
  border-bottom: 1px solid var(--vp-border);
  color: var(--vp-muted);
  font-weight: 600;
}

.vp-config-row,
.vp-config-role-item {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius);
  box-shadow: none;
  font-weight: 500;
}

.vp-config-role-item {
  border-left-width: 3px;
}

.vp-config-role-item:hover {
  transform: none;
}

.active-logic-block {
  border: 1px solid var(--vp-accent) !important;
  box-shadow: var(--vp-shadow-accent);
}

/* ---- Explorer, Object Inspector & Construction Library ---- */
#editor-hierarchy-explorer {
  border-radius: 0;
  border-right: 1px solid var(--vp-border);
  box-shadow: none;
}

.vp-exp-header {
  border-bottom: 1px solid var(--vp-border);
  background: var(--vp-panel);
  box-shadow: none;
}

.vp-exp-shortcut {
  border: 1px solid var(--vp-border);
  font-weight: 600;
}

.vp-exp-toolbar,
.vp-exp-search-row {
  border-bottom: 1px solid var(--vp-border);
}

.vp-exp-toolbar .vp-btn.vp-exp-btn-accent,
.vp-exp-toolbar .vp-btn.vp-exp-btn-solid,
.vp-exp-prefab-actions .vp-btn.vp-exp-btn-solid,
.vp-exp-toolbar .vp-btn[aria-pressed="true"],
.vp-exp-toolbar .vp-btn.is-active,
.vp-exp-tree-btn {
  background: var(--vp-panel-2);
  border-color: var(--vp-border);
  box-shadow: none;
}

.vp-exp-toolbar .vp-btn.vp-exp-btn-solid,
.vp-exp-prefab-actions .vp-btn.vp-exp-btn-solid,
.vp-exp-toolbar .vp-btn[aria-pressed="true"],
.vp-exp-toolbar .vp-btn.is-active {
  background: var(--vp-item-accent, var(--vp-accent));
  border-color: transparent;
  color: var(--vp-ink);
}

.vp-exp-thumb {
  border: 1px solid var(--vp-border);
  background: var(--vp-panel-2);
  box-shadow: none;
}

#viper-editor-toast {
  border: 1px solid var(--vp-border-normal);
  border-radius: var(--vp-radius-md);
  box-shadow: var(--vp-shadow-dropdown);
  font-weight: 500;
}

#object-inspector .vp-oi-section {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-md);
  box-shadow: none;
}

#object-inspector .vp-oi-section.vp-config-group {
  border-top: 2px solid var(--vp-item-accent, var(--vp-accent));
}

#object-inspector .vp-oi-section-title {
  border-bottom: 1px solid var(--vp-border);
  font-weight: 600;
}

#object-inspector .vp-oi-section-title .vp-config-group-icon {
  color: var(--vp-item-accent, var(--vp-accent));
}

#object-inspector .vp-oi-subsurface {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-sm);
  box-shadow: none;
}

#object-inspector .vp-oi-sss-summary {
  background: var(--vp-panel-2);
  font-weight: 600;
}

/* ---- Initial Loading & Route Loading Screen ---- */
#loading {
  padding: 10px 18px;
  border-radius: var(--vp-radius-md);
  border: 1px solid var(--vp-border);
  background: var(--vp-panel);
  color: var(--vp-text);
  font-family: var(--vp-font);
  font-size: 14px;
  font-weight: 600;
  text-shadow: none;
  box-shadow: none;
}

html[data-route-loading] #viper-route-loading {
  background: var(--vp-bg);
}

#viper-route-loading .loading-card {
  border: 1px solid var(--vp-border);
  border-top: 2px solid var(--vp-accent);
  border-radius: var(--vp-radius-lg);
  background: var(--vp-panel);
  box-shadow: none;
}

#viper-route-loading .loading-mark {
  width: 34px;
  height: 34px;
  border: 2.5px solid var(--vp-border);
  border-top-color: var(--vp-accent);
  border-right-color: var(--vp-accent);
  box-shadow: none;
}

#viper-route-loading .loading-title {
  font-family: var(--vp-font);
  font-size: 18px;
  font-weight: 600;
  text-shadow: none;
}

#viper-route-loading .loading-sub {
  font-weight: 500;
}

#viper-route-loading .loading-track {
  height: 4px;
  border: 0;
  background: var(--vp-panel-3);
  box-shadow: none;
}

#viper-route-loading .loading-bar {
  background: var(--vp-accent);
}

html[data-route-loading="error"] #viper-route-loading .loading-card {
  border-top-color: var(--vp-danger, var(--vp-red));
}

#construction-menu.vp-construction-shell {
  border: 1px solid var(--vp-border-normal);
  border-radius: var(--vp-radius-lg);
  background: var(--vp-bg);
  backdrop-filter: none;
  box-shadow: var(--vp-shadow-dropdown);
}

.vp-construction-header {
  border-bottom: 1px solid var(--vp-border);
}

.vp-lib-section,
.vp-lib-panel {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-md);
  background: var(--vp-panel);
  box-shadow: none;
}

.vp-lib-summary {
  border-bottom: 1px solid var(--vp-border);
  font-weight: 600;
}

.vp-lib-preview {
  border: 1px dashed var(--vp-border-normal);
  border-radius: var(--vp-radius-md);
  background: var(--vp-panel-3);
}

.vp-lib-preview:hover {
  transform: none;
  border-color: var(--vp-accent);
}

.vp-lib-road-card {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-md);
  background: color-mix(in srgb, var(--vp-accent) 10%, var(--vp-panel-2));
  box-shadow: none;
}

.vp-lib-road-card:hover {
  transform: none;
  border-color: var(--vp-border-hover);
  background: color-mix(in srgb, var(--vp-accent) 16%, var(--vp-panel-2));
  box-shadow: none;
}

.vp-lib-swatch {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-sm);
  box-shadow: none;
}

.vp-lib-swatch:hover {
  transform: none;
  border-color: var(--vp-border-hover);
  box-shadow: 0 0 0 1px var(--vp-border-hover);
}

.vp-lib-swatch:active {
  transform: none;
}

#construction-menu .texture-btn {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-sm);
  box-shadow: none;
}

#construction-menu .texture-btn:hover {
  transform: none;
  border-color: var(--vp-border-hover);
  box-shadow: none;
}

#construction-menu .texture-btn.is-selected {
  border: 2px solid var(--vp-success);
  box-shadow: none;
}

/* ---- Settings, Chat, Combat & Editor Overlays ---- */
.vp-settings-tabs {
  border-bottom: 1px solid var(--vp-border);
  box-shadow: none;
}

.vp-settings-tabs .vp-tab.is-active {
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 18%, var(--vp-panel-2));
  border-color: color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 42%, transparent);
  color: var(--vp-text);
  box-shadow: none;
}

.vp-settings-tabs .vp-tab.is-active .vp-icon {
  color: var(--vp-item-accent, var(--vp-accent));
}

#settings-panel .vp-settings-row--check:hover {
  transform: none;
}

.chat-message,
#chat-input-container {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius);
  box-shadow: none;
  font-weight: 400;
}

.chat-message.is-own {
  border-left: 2px solid var(--vp-accent);
}

.vp-weapon-panel,
.vp-weapon-panel--sword,
.vp-weapon-panel--rift {
  border: 1px solid var(--vp-border);
  border-top: 2px solid var(--vp-item-accent, var(--vp-accent));
  border-radius: var(--vp-radius-md);
  background: var(--vp-panel);
  box-shadow: none;
}

.vp-weapon-hero,
.vp-weapon-hero img,
.blade-kit,
.blade-kit-tune,
.blade-kit-preview,
.blade-kit-preview-art {
  border: 1px solid var(--vp-border);
  box-shadow: none;
}

.blade-kit-preview {
  background: var(--vp-panel-2);
}

.blade-kit-preview-title,
.blade-kit-preview-status,
.blade-kit header {
  color: var(--vp-text);
  text-shadow: none;
}

.vortex-tuning-tabs .vp-tab.is-active {
  background: var(--vp-accent);
  border-color: transparent;
}

#aerial-grid-status,
#viper-gizmo-mode-badge {
  border: 1px solid var(--vp-border);
  box-shadow: none;
}

#viper-editor-quick [aria-pressed="true"],
#viper-editor-tool-strip [aria-pressed="true"],
#viper-observer-view .ob-list [aria-pressed="true"],
.viper-flight-pad [data-down="true"] {
  background: var(--vp-accent);
  border-color: transparent;
  color: var(--vp-ink);
}

/* ---- Studios (Emote / Actor) ---- */
#emote-studio .es-top,
#emote-studio .es-side {
  background: var(--vp-panel);
  border-color: var(--vp-border);
  border-width: 1px;
}

#emote-studio .es-inspector {
  border-left: 1px solid var(--vp-border);
}

#emote-studio .es-tile,
#emote-studio .es-card,
#emote-studio .es-row,
#emote-studio .es-style,
#emote-studio .es-emoji-btn,
#emote-studio .es-wheel,
#emote-studio .es-wheel-center,
#emote-studio .es-wheel-slot,
#emote-studio .es-tip {
  border: 1px solid var(--vp-border);
  background: var(--vp-panel-2);
  box-shadow: none;
}

#emote-studio .es-tile:hover {
  transform: none;
  border-color: var(--vp-border-hover);
}

#emote-studio .es-tile.sel {
  background: color-mix(in srgb, var(--es-accent) 14%, var(--vp-panel-2));
  border-color: var(--es-accent);
  box-shadow: none;
}

#emote-studio .es-view {
  background: var(--vp-bg);
}

#emote-studio .es-toggle {
  border: 1px solid var(--vp-border-normal);
}

#viper-actor-panel {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-lg);
  box-shadow: var(--vp-shadow-dropdown);
}

.va-status,
.va-mark {
  border: 1px solid var(--vp-border);
  box-shadow: none;
}

/* ---- Platform Shell & Shared Dialogs (.vp-shell / .pf-*) ---- */
.vp-shell {
  background: var(--vp-bg);
}

.vp-sidebar {
  border-right: 1px solid var(--vp-border);
  box-shadow: none;
}

.vp-brand-mark {
  border: 0;
  border-radius: var(--vp-radius-sm);
  background: var(--vp-accent);
  box-shadow: none;
}

.vp-nav-secondary {
  border-top: 1px solid var(--vp-border);
}

.vp-nav-btn {
  height: 38px;
  border: 1px solid transparent;
  border-radius: var(--vp-radius);
  font-weight: 500;
}

.vp-nav-btn:hover {
  transform: none;
  border-color: transparent;
  box-shadow: none;
  background: var(--vp-panel-2);
}

.vp-nav-btn.is-active {
  background: var(--vp-surface-active);
  border-color: var(--vp-border);
  box-shadow: none;
  color: var(--vp-text);
  text-shadow: none;
}

.vp-nav-btn.is-active:not(.is-create) .vp-nav-icon,
.vp-nav-btn.is-active:not(.is-create) .vp-icon {
  filter: none;
}

.vp-nav-btn.is-create {
  background: var(--vp-accent);
  border-color: transparent;
  box-shadow: none;
  color: var(--vp-ink);
  text-shadow: none;
}

.vp-nav-btn.is-create:hover {
  background: var(--vp-accent-hover);
  border-color: transparent;
  box-shadow: none;
  color: var(--vp-ink);
  transform: none;
}

.vp-nav-btn.is-create:active {
  background: var(--vp-accent);
  box-shadow: none;
  transform: none;
}

.vp-nav-btn.is-create .vp-nav-icon,
.vp-nav-btn.is-create .vp-icon {
  color: var(--vp-ink);
  filter: none;
}

.vp-topbar {
  border-bottom: 1px solid var(--vp-border);
  background: var(--vp-panel);
  box-shadow: none;
}

.vp-search {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius);
  box-shadow: none;
  font-weight: 400;
}

.vp-search:focus {
  border-color: var(--vp-border-focus);
}

.vp-status-pill {
  border: 1px solid color-mix(in srgb, var(--vp-success) 38%, transparent);
  background: var(--vp-success-bg);
  color: var(--vp-success);
  font-weight: 500;
  box-shadow: none;
}

.vp-avatar,
.pf-avatar {
  border: 1px solid var(--vp-border);
  box-shadow: none;
}

.vp-avatar:hover {
  transform: none;
  border-color: var(--vp-border-hover);
}

.vp-section-title,
.vp-map-title {
  text-shadow: none;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.vp-hero {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-lg);
  box-shadow: none;
}

.vp-hero-title {
  -webkit-text-stroke: 0;
  filter: none;
  text-shadow: none;
  font-weight: 700;
}

.vp-map-card,
.vp-session-card {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-lg);
  box-shadow: none;
}

.vp-map-card:hover,
.vp-session-card:hover {
  transform: none;
  border-color: var(--vp-border-hover);
  box-shadow: none;
}

.vp-map-pill {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-pill);
  background: var(--vp-panel-2);
  color: var(--vp-text);
  box-shadow: none;
  font-weight: 500;
}

.vp-shell .vp-recent-item,
.vp-shell .vp-rank-item {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius);
  background: var(--vp-panel-2);
}

.vp-dot-avatar {
  border: 1px solid var(--vp-border);
  box-shadow: none;
  font-weight: 600;
}

.vp-shell .vp-card-manage {
  border-top: 1px solid var(--vp-border);
}

.vp-profile-header,
.vp-skin-stage,
.vp-skin-tile {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-lg);
  box-shadow: none;
}

.vp-skin-tile:hover,
.vp-skin-tile.is-active {
  transform: none;
  border-color: var(--vp-accent);
  box-shadow: 0 0 0 1px var(--vp-accent);
}

.vp-skin-active {
  border: 0;
  background: var(--vp-accent);
  color: var(--vp-ink);
  font-weight: 600;
}

.pf-backdrop {
  background: rgba(0, 0, 0, 0.56);
  backdrop-filter: none;
}

.pf-dialog {
  border: 1px solid var(--vp-border-normal);
  box-shadow: var(--vp-shadow-dropdown);
}

.is-center > .pf-dialog,
.is-side > .pf-dialog {
  border-radius: var(--vp-radius-lg);
}

.pf-dialog-head {
  border-bottom: 1px solid var(--vp-border);
  background: var(--vp-panel);
  box-shadow: none;
}

.pf-btn,
.pf-icon-btn,
.pf-chip,
.pf-switch,
.pf-input,
.pf-error,
.pf-notice {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius);
  box-shadow: none;
  font-weight: 500;
}

.pf-btn {
  min-height: 36px;
  background: var(--vp-panel-2);
}

.pf-btn:hover:not(:disabled),
.pf-icon-btn:hover,
.pf-chip:hover {
  transform: none;
  box-shadow: none;
  border-color: var(--vp-border-hover);
  background: var(--vp-surface-hover);
  color: var(--vp-text);
}

.pf-btn:active:not(:disabled),
.pf-icon-btn:active {
  transform: none;
  box-shadow: none;
  background: var(--vp-surface-active);
}

.pf-btn.is-primary {
  background: var(--vp-accent);
  border-color: transparent;
  color: var(--vp-ink);
}

.pf-btn.is-danger {
  background: var(--vp-danger);
  border-color: transparent;
  color: var(--vp-ink);
}

.pf-icon-btn {
  background: var(--vp-panel-2);
}

.pf-input {
  min-height: 38px;
  background: var(--vp-panel-3);
  font-weight: 400;
}

.pf-input:focus {
  border-color: var(--vp-border-focus);
}

.pf-chip {
  min-height: 32px;
  border-radius: var(--vp-radius-pill);
}

.pf-chip[aria-pressed="true"] {
  background: var(--vp-surface-active);
  border-color: var(--vp-border-hover);
  color: var(--vp-text);
  box-shadow: none;
}

.pf-state {
  border: 1px dashed var(--vp-border-normal);
  border-radius: var(--vp-radius-md);
  background: var(--vp-panel-3);
}

.pf-notice {
  background: var(--vp-panel-2);
  border-color: var(--vp-border-normal);
  box-shadow: var(--vp-shadow-dropdown);
}

/* ---- Discover (.vd-*) ---- */
.vd-top {
  border-bottom: 1px solid var(--vp-border);
  background: var(--vp-panel);
  box-shadow: none;
}

.vd-switch {
  border: 1px solid var(--vp-border);
  background: var(--vp-panel-3);
  box-shadow: none;
  padding: 2px;
}

.vd-switch button {
  border: 1px solid transparent;
  font-weight: 500;
}

.vd-switch button[aria-pressed="true"] {
  border-color: var(--vp-border);
  background: var(--vp-surface-active);
  color: var(--vp-text);
  text-shadow: none;
  box-shadow: none;
}

.vd-count {
  border: 0;
  background: var(--vp-accent);
  color: var(--vp-ink);
  font-weight: 600;
}

.vd-account.is-guest {
  border: 0;
  border-radius: var(--vp-radius);
  background: var(--vp-accent);
  color: var(--vp-ink);
  font-weight: 500;
  box-shadow: none;
}

.vd-account.is-guest:hover {
  transform: none;
  background: var(--vp-accent-hover);
}

.vd-hero-stage,
.vd-card,
.vd-pick,
.vd-welcome {
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-lg);
  box-shadow: none;
}

.vd-hero-reason {
  border: 0;
  box-shadow: none;
  font-weight: 600;
}

.vd-hero-title {
  -webkit-text-stroke: 0;
  filter: none;
  font-weight: 700;
}

.vd-welcome {
  border-left: 3px solid var(--vp-accent);
  border-radius: var(--vp-radius);
  font-weight: 500;
}

.vd-pick {
  border-radius: var(--vp-radius);
  font-weight: 500;
}

.vd-pick .vd-cover {
  border: 1px solid var(--vp-border);
}

.vd-pick:hover,
.vd-card:hover {
  transform: none;
  border-color: var(--vp-border-hover);
  box-shadow: none;
}

.vd-pick[aria-pressed="true"] {
  border-color: var(--vp-accent);
  background: var(--vp-panel-2);
  box-shadow: none;
}

.vd-grid.is-wide .vd-cover {
  border-right: 1px solid var(--vp-border);
}

@media (prefers-reduced-motion: reduce) {
  .vp-btn,
  .vp-card,
  .vp-item-card,
  .vp-tab,
  .vp-activity-item,
  .vp-tree-row,
  .vp-nav-btn,
  .vp-map-card,
  .vp-session-card,
  .vp-lib-swatch,
  #construction-menu .texture-btn,
  .vp-lib-road-card,
  .vp-skin-tile,
  .pf-btn,
  .pf-chip,
  .vd-card,
  .vd-pick {
    transition: none;
  }
}
`;
