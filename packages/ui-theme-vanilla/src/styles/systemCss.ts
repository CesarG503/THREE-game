/**
 * Shared `--vp-*` design system stylesheet for Platform, Studio, overlays, and modals.
 * Styled with a friendly **Toon / Cartoon** aesthetic: thick ink outlines, chunky
 * offset hard shadows, glossy top highlights, plump rounded corners, and bouncy
 * spring interactions. Intentionally independent from `HUDStage` / user `UiPack` themes.
 */
export const VP_SYSTEM_CSS = `
/* ---- Icons (Solar offline via iconify-icon) ---- */
.vp-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1em;
  height: 1em;
  flex-shrink: 0;
  vertical-align: middle;
  line-height: 1;
}

/* ---- Surfaces & Cards ---- */
.vp-surface {
  background: var(--vp-surface);
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius);
  box-shadow: inset 0 2px 0 var(--vp-gloss, rgba(255, 255, 255, 0.22)), var(--vp-shadow-card);
  color: var(--vp-text);
  font-family: var(--vp-font);
  box-sizing: border-box;
}

.vp-panel,
.vp-card {
  border: 2.5px solid var(--vp-ink, #101429);
  background: color-mix(in srgb, var(--vp-panel) 96%, transparent);
  border-radius: var(--vp-radius);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.12), var(--vp-shadow-card);
  color: var(--vp-text);
  font-family: var(--vp-font);
  box-sizing: border-box;
}

.vp-panel {
  overflow: hidden;
}

.vp-card {
  padding: var(--vp-space-3);
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease),
              background var(--vp-dur-fast) var(--vp-ease),
              box-shadow var(--vp-dur-fast) var(--vp-ease);
}

.vp-card:hover {
  border-color: var(--vp-border-hover);
  transform: translateY(-2px);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.18), 0 7px 0 var(--vp-ink, #101429);
}

.vp-panel-title {
  margin: 0 0 14px;
  font-family: var(--vp-font-display);
  font-size: 17px;
  font-weight: 800;
  color: var(--vp-text);
  letter-spacing: 0.01em;
  text-shadow: 0 2px 0 var(--vp-ink, #101429);
}

.vp-divider {
  height: 2px;
  border: 0;
  border-radius: 999px;
  margin: var(--vp-space-3) 0;
  background: color-mix(in srgb, var(--vp-muted) 32%, transparent);
}

.vp-empty {
  border: 2.5px dashed color-mix(in srgb, var(--vp-muted) 55%, var(--vp-ink, #101429));
  border-radius: var(--vp-radius-md);
  padding: 28px;
  color: var(--vp-muted);
  background: color-mix(in srgb, var(--vp-panel-3) 82%, transparent);
  font-weight: 700;
  text-align: center;
  box-sizing: border-box;
}

.vp-toast {
  min-height: 20px;
  color: var(--vp-amber);
  font-family: var(--vp-font-display);
  font-size: 13.5px;
  font-weight: 800;
  text-shadow: 0 2px 0 var(--vp-ink, #101429);
}

/* ---- Buttons (chunky toy arcade buttons with ink outline & 3D press) ---- */
.vp-btn,
.vp-primary-btn,
.vp-secondary-btn,
.vp-danger-btn,
.vp-ghost-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--vp-space-2);
  height: 42px;
  padding: 0 var(--vp-space-4);
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius);
  background: var(--vp-panel-2);
  color: var(--vp-text);
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-lg);
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.015em;
  cursor: pointer;
  user-select: none;
  box-sizing: border-box;
  box-shadow: inset 0 2px 0 var(--vp-gloss, rgba(255, 255, 255, 0.22)), 0 4px 0 var(--vp-ink, #101429);
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              background var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease),
              box-shadow var(--vp-dur-fast) var(--vp-ease),
              filter var(--vp-dur-fast) var(--vp-ease),
              opacity var(--vp-dur-fast) var(--vp-ease);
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
.vp-select:focus-visible {
  outline: 3px solid var(--vp-border-focus);
  outline-offset: 2px;
}

.vp-btn:disabled,
.vp-primary-btn:disabled,
.vp-secondary-btn:disabled,
.vp-danger-btn:disabled,
.vp-ghost-btn:disabled,
.vp-icon-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  box-shadow: 0 2px 0 var(--vp-ink, #101429);
}

.vp-btn:hover:not(:disabled),
.vp-primary-btn:hover:not(:disabled),
.vp-secondary-btn:hover:not(:disabled),
.vp-danger-btn:hover:not(:disabled),
.vp-ghost-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  filter: brightness(1.06);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.3), 0 6px 0 var(--vp-ink, #101429);
}

.vp-btn:active:not(:disabled),
.vp-primary-btn:active:not(:disabled),
.vp-secondary-btn:active:not(:disabled),
.vp-danger-btn:active:not(:disabled),
.vp-ghost-btn:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.14), 0 1px 0 var(--vp-ink, #101429);
}

.vp-icon-btn,
.vp-btn--icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--vp-space-2);
  min-width: 0;
}

/* Declare .vp-btn--icon before semantic variants so variant colors/borders win. */
.vp-btn--icon {
  width: 34px;
  height: 34px;
  padding: 0;
  background: var(--vp-panel-2);
  border: 2px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-sm);
  color: var(--vp-text);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16), 0 3px 0 var(--vp-ink, #101429);
}

.vp-btn--icon:not(.vp-btn--primary):not(.vp-btn--accent):not(.vp-btn--success):not(.vp-btn--tinted):not(.vp-btn--secondary):not(.vp-btn--danger):not(.vp-btn--ghost):hover:not(:disabled) {
  color: var(--vp-ink, #101429);
  background: var(--vp-amber);
  border-color: var(--vp-ink, #101429);
  transform: translateY(-2px);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.36), 0 5px 0 var(--vp-ink, #101429);
}

.vp-btn--icon:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: 0 1px 0 var(--vp-ink, #101429);
}

.vp-primary-btn,
.vp-btn--primary {
  background: linear-gradient(180deg, color-mix(in srgb, var(--vp-purple) 88%, #fff), var(--vp-purple));
  color: var(--vp-ink);
  text-shadow: none;
}

.vp-primary-btn:disabled,
.vp-btn--primary:disabled {
  opacity: 1;
  filter: grayscale(0.8);
}

.vp-btn--accent {
  background: linear-gradient(180deg, var(--vp-accent-hover), var(--vp-accent));
  color: var(--vp-ink, #101429);
  text-shadow: none;
}

.vp-btn--success {
  background: linear-gradient(180deg, color-mix(in srgb, var(--vp-success) 82%, #fff), var(--vp-success));
  border-color: var(--vp-ink, #101429);
  color: var(--vp-ink, #101429);
  text-shadow: none;
}

.vp-btn--tinted {
  --vp-btn-tint: var(--vp-item-accent, var(--vp-accent));
  background: color-mix(in srgb, var(--vp-btn-tint) 20%, var(--vp-panel-2));
  border-color: color-mix(in srgb, var(--vp-btn-tint) 55%, transparent);
  color: var(--vp-text);
}
.vp-btn--tinted:hover:not(:disabled) {
  background: color-mix(in srgb, var(--vp-btn-tint) 28%, var(--vp-panel-2));
  border-color: color-mix(in srgb, var(--vp-btn-tint) 85%, transparent);
}
.vp-btn--tinted:active:not(:disabled) {
  background: color-mix(in srgb, var(--vp-btn-tint) 24%, var(--vp-panel-3));
  border-color: var(--vp-btn-tint);
}

.vp-secondary-btn,
.vp-btn--secondary {
  background: linear-gradient(180deg, var(--vp-surface-hover), var(--vp-panel-2));
  color: var(--vp-text);
  border-color: var(--vp-ink, #101429);
}

.vp-danger-btn,
.vp-btn--danger {
  background: linear-gradient(180deg, color-mix(in srgb, var(--vp-danger) 86%, #fff), var(--vp-danger));
  border-color: var(--vp-ink, #101429);
  color: #fffdf5;
  text-shadow: 0 1.5px 0 var(--vp-ink, #101429);
}

.vp-ghost-btn,
.vp-btn--ghost {
  background: color-mix(in srgb, var(--vp-panel-3) 60%, transparent);
  border-color: color-mix(in srgb, var(--vp-ink, #101429) 85%, transparent);
  color: var(--vp-muted);
  box-shadow: 0 2px 0 color-mix(in srgb, var(--vp-ink, #101429) 65%, transparent);
}

.vp-ghost-btn:hover:not(:disabled),
.vp-btn--ghost:hover:not(:disabled) {
  color: var(--vp-text);
  border-color: var(--vp-ink, #101429);
  background: var(--vp-surface-hover);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16), 0 4px 0 var(--vp-ink, #101429);
}

.vp-btn--sm {
  height: 34px;
  padding: 0 var(--vp-space-3);
  font-size: var(--vp-text-md);
  border-radius: var(--vp-radius-sm);
  box-shadow: inset 0 2px 0 var(--vp-gloss, rgba(255, 255, 255, 0.22)), 0 3px 0 var(--vp-ink, #101429);
}

.vp-btn--sm:hover:not(:disabled) {
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.3), 0 5px 0 var(--vp-ink, #101429);
}

.vp-btn--xs {
  height: 28px;
  padding: 0 var(--vp-space-2);
  font-size: var(--vp-text-sm);
  border-radius: var(--vp-radius-sm);
  border-width: 2px;
  box-shadow: inset 0 1.5px 0 var(--vp-gloss, rgba(255, 255, 255, 0.2)), 0 2px 0 var(--vp-ink, #101429);
}

.vp-btn--xs:hover:not(:disabled) {
  box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, 0.28), 0 4px 0 var(--vp-ink, #101429);
}

.vp-btn--icon.vp-btn--sm {
  width: 34px;
  height: 34px;
  padding: 0;
}

.vp-btn--icon.vp-btn--xs {
  width: 28px;
  height: 28px;
  padding: 0;
}

/* ---- Forms & Controls (plump, tactile & recessed) ---- */
.vp-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.vp-field-label {
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-md);
  font-weight: 800;
  color: var(--vp-text);
  letter-spacing: 0.015em;
}

.vp-field-hint {
  font-size: var(--vp-text-sm);
  color: var(--vp-muted);
  line-height: 1.35;
}

.vp-input,
.vp-textarea,
.vp-select {
  width: 100%;
  border: 2px solid var(--vp-ink, #101429);
  background: var(--vp-panel-3);
  color: var(--vp-text);
  border-radius: var(--vp-radius);
  padding: 10px 13px;
  font: inherit;
  font-size: var(--vp-text-lg);
  font-weight: 600;
  outline: none;
  box-sizing: border-box;
  box-shadow: inset 0 3px 0 rgba(16, 20, 41, 0.45);
  transition: border-color var(--vp-dur-fast) var(--vp-ease),
              background var(--vp-dur-fast) var(--vp-ease),
              box-shadow var(--vp-dur-fast) var(--vp-ease);
}

.vp-input:hover,
.vp-textarea:hover,
.vp-select:hover {
  border-color: color-mix(in srgb, var(--vp-accent) 70%, var(--vp-ink, #101429));
  background-color: color-mix(in srgb, var(--vp-panel-3) 84%, var(--vp-panel-2));
}

.vp-input:focus,
.vp-textarea:focus,
.vp-select:focus {
  border-color: var(--vp-amber);
  box-shadow: inset 0 3px 0 rgba(16, 20, 41, 0.45), 0 0 0 3px color-mix(in srgb, var(--vp-amber) 35%, transparent);
}

/* Keep native numeric validation and keyboard stepping without the browser spinner. */
.vp-input[type="number"] {
  -moz-appearance: textfield;
  appearance: textfield;
  min-width: 0;
}
.vp-input[type="number"]::-webkit-inner-spin-button,
.vp-input[type="number"]::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.vp-select {
  min-width: 0;
  text-overflow: ellipsis;
  appearance: none;
  -webkit-appearance: none;
  padding-right: 32px;
  border-left: 5px solid var(--vp-item-accent, var(--vp-ink, #101429));
  background-color: color-mix(in srgb, var(--vp-item-accent, transparent) 10%, var(--vp-panel-3));
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23fffdf5' stroke-width='3.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 9px center;
  background-size: 16px 16px;
  cursor: pointer;
}

.vp-select:hover {
  border-color: var(--vp-item-accent, var(--vp-accent));
  border-left-color: var(--vp-item-accent, var(--vp-accent));
  background-color: color-mix(in srgb, var(--vp-item-accent, var(--vp-panel-2)) 18%, var(--vp-panel-3));
}

.vp-select:focus {
  border-color: var(--vp-item-accent, var(--vp-amber));
  box-shadow: inset 0 3px 0 rgba(16, 20, 41, 0.45), 0 0 0 3px color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 38%, transparent);
}

.vp-select option {
  background: var(--vp-panel-2);
  color: var(--vp-text);
}

.vp-color {
  -webkit-appearance: none;
  appearance: none;
  width: 48px;
  height: 36px;
  padding: 3px;
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-sm);
  background: var(--vp-panel-3);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.14), 0 3px 0 var(--vp-ink, #101429);
  cursor: pointer;
  box-sizing: border-box;
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease);
}

.vp-color:hover {
  transform: translateY(-1px);
  border-color: var(--vp-amber);
}

.vp-color:focus-visible {
  outline: 3px solid var(--vp-border-focus);
  outline-offset: 2px;
}

.vp-color::-webkit-color-swatch-wrapper {
  padding: 0;
}

.vp-color::-webkit-color-swatch {
  border: 2px solid var(--vp-ink, #101429);
  border-radius: calc(var(--vp-radius-sm) - 3px);
}

.vp-color::-moz-color-swatch {
  border: 2px solid var(--vp-ink, #101429);
  border-radius: calc(var(--vp-radius-sm) - 3px);
}

.vp-textarea {
  min-height: 110px;
  resize: vertical;
}

.vp-range {
  --vp-range-pct: 0%;
  width: 100%;
  height: 12px;
  margin: 4px 0;
  appearance: none;
  -webkit-appearance: none;
  background: linear-gradient(
    90deg,
    var(--vp-item-accent, var(--vp-accent)) 0%,
    var(--vp-item-accent, var(--vp-accent)) var(--vp-range-pct),
    var(--vp-panel-3) var(--vp-range-pct),
    var(--vp-panel-3) 100%
  );
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-pill);
  box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.35), 0 2px 0 var(--vp-ink, #101429);
  accent-color: var(--vp-item-accent, var(--vp-accent));
  cursor: pointer;
  box-sizing: border-box;
}

.vp-range:focus-visible {
  outline: 3px solid var(--vp-item-accent, var(--vp-border-focus));
  outline-offset: 3px;
}

.vp-range::-webkit-slider-runnable-track {
  height: 100%;
  border-radius: var(--vp-radius-pill);
  background: transparent;
}

.vp-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 22px;
  height: 22px;
  margin-top: -7.5px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 82%, #fff);
  border: 2.5px solid var(--vp-ink, #101429);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.55), 0 2.5px 0 var(--vp-ink, #101429);
  transition: transform var(--vp-dur-fast) var(--vp-ease);
}

.vp-range::-webkit-slider-thumb:hover {
  transform: scale(1.16);
}

.vp-range:active::-webkit-slider-thumb {
  transform: scale(1.06);
}

.vp-range::-moz-range-track {
  height: 100%;
  border-radius: var(--vp-radius-pill);
  background: transparent;
}

.vp-range::-moz-range-thumb {
  width: 19px;
  height: 19px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 82%, #fff);
  border: 2.5px solid var(--vp-ink, #101429);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.55), 0 2.5px 0 var(--vp-ink, #101429);
}

.vp-check-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border: 2px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius);
  background: color-mix(in srgb, var(--vp-item-accent, transparent) 10%, var(--vp-panel-2));
  color: var(--vp-text);
  font-family: var(--vp-font);
  font-size: var(--vp-text-md);
  font-weight: 700;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.08), 0 2.5px 0 var(--vp-ink, #101429);
  cursor: pointer;
  user-select: none;
  box-sizing: border-box;
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              background var(--vp-dur-fast) var(--vp-ease);
}

.vp-check-row:hover {
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-surface-hover)) 18%, var(--vp-panel-2));
  transform: translateY(-1px);
}

.vp-check-row label {
  flex: 1;
  cursor: pointer;
  color: var(--vp-text);
  line-height: 1.3;
}

.vp-check {
  appearance: none;
  -webkit-appearance: none;
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  margin: 0;
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: 7px;
  background: var(--vp-panel-3);
  box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.45);
  cursor: pointer;
  position: relative;
  transition: background var(--vp-dur-fast) var(--vp-ease),
              transform var(--vp-dur-fast) var(--vp-ease);
}

.vp-check:checked {
  background: var(--vp-item-accent, var(--vp-green));
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.4);
}

.vp-check:checked::after {
  content: "";
  position: absolute;
  left: 5px;
  top: 1px;
  width: 6px;
  height: 11px;
  border: solid var(--vp-ink, #101429);
  border-width: 0 3px 3px 0;
  transform: rotate(42deg);
}

.vp-check:focus-visible {
  outline: 3px solid var(--vp-border-focus);
  outline-offset: 2px;
}

/* Radio groups and decorative menuitemradio indicators */
.vp-radio {
  appearance: none;
  -webkit-appearance: none;
  box-sizing: border-box;
  display: inline-grid;
  place-items: center;
  vertical-align: middle;
  width: 22px;
  height: 22px;
  flex: none;
  margin: 0;
  cursor: pointer;
  border-radius: 50%;
  border: 2px solid var(--vp-ink);
  background: var(--vp-panel-3);
  box-shadow: inset 0 3px 0 var(--vp-ink), 0 2px 0 var(--vp-ink);
}
.vp-radio::after {
  content: "";
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--vp-ink);
  transform: scale(0);
}
.vp-radio:checked,
[role="menuitemradio"][aria-checked="true"] > .vp-radio {
  background: var(--vp-item-accent, var(--vp-cyan));
  box-shadow: inset 0 3px 0 var(--vp-gloss), 0 2px 0 var(--vp-ink);
}
.vp-radio:checked::after,
[role="menuitemradio"][aria-checked="true"] > .vp-radio::after {
  transform: scale(1);
}
.vp-radio:focus-visible {
  outline: 3px solid var(--vp-border-focus);
  outline-offset: 3px;
}
.vp-radio-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius-md);
  background: var(--vp-panel-2);
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 2px 0 var(--vp-ink);
  color: var(--vp-text);
  font: 700 var(--vp-text-md)/1.35 var(--vp-font);
  cursor: pointer;
}
.vp-radio-row:has(.vp-radio:checked) {
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-cyan)) 18%, var(--vp-panel));
  border-color: var(--vp-item-accent, var(--vp-cyan));
}
.vp-radio-row:hover:has(.vp-radio:enabled), .vp-radio:enabled:hover {
  border-color: var(--vp-item-accent, var(--vp-cyan));
}
.vp-radio:disabled, .vp-radio-row:has(.vp-radio:disabled) { cursor: not-allowed; }
.vp-radio:disabled:not(.vp-radio-row .vp-radio), .vp-radio-row:has(.vp-radio:disabled) { opacity: .58; }
@media (prefers-reduced-motion: no-preference) {
  .vp-radio::after { transition: transform var(--vp-dur-fast) var(--vp-ease); }
}
@media (forced-colors: active) {
  input.vp-radio { appearance: auto; }
  input.vp-radio::after { content: none; }
}

.vp-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border: 2px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius);
  padding: 13px 14px;
  background: var(--vp-panel-2);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.08), 0 3px 0 var(--vp-ink, #101429);
  box-sizing: border-box;
}

.vp-toggle-row input {
  width: 20px;
  height: 20px;
  accent-color: var(--vp-green);
  cursor: pointer;
}

/* ---- Sticker Badges & Comic Callouts ---- */
.vp-badge {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 13px;
  background: #fffdf5;
  border: 2px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-pill);
  box-shadow: inset 0 2px 0 #fff, 0 2.5px 0 var(--vp-ink, #101429);
  color: var(--vp-ink, #101429);
  font-family: var(--vp-font-display);
  font-size: 12px;
  font-weight: 800;
  white-space: nowrap;
  box-sizing: border-box;
}

.vp-badge.dark {
  background: var(--vp-panel-3);
  color: var(--vp-text);
  border-color: var(--vp-ink, #101429);
}

.vp-badge--sm {
  height: 23px;
  padding: 0 9px;
  border-radius: var(--vp-radius-pill);
  font-size: var(--vp-text-xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  box-shadow: 0 2px 0 var(--vp-ink, #101429);
}

.vp-badge--accent {
  background: var(--vp-item-accent, var(--vp-accent));
  border-color: var(--vp-ink, #101429);
  color: var(--vp-ink, #101429);
}

.vp-badge--success {
  background: var(--vp-success);
  border-color: var(--vp-ink, #101429);
  color: var(--vp-ink, #101429);
}

.vp-badge--warning {
  background: var(--vp-warning);
  border-color: var(--vp-ink, #101429);
  color: var(--vp-ink, #101429);
}

.vp-badge--danger {
  background: var(--vp-danger);
  border-color: var(--vp-ink, #101429);
  color: #fffdf5;
  text-shadow: 0 1px 0 var(--vp-ink, #101429);
}

.vp-badge--muted {
  background: var(--vp-panel-2);
  border-color: var(--vp-ink, #101429);
  color: var(--vp-muted);
}

/* Compact data badges preserve units and mixed-case labels. */
.vp-badge--compact {
  max-width: 100%;
  min-width: 0;
  height: 22px;
  gap: 4px;
  padding: 0 7px;
  font-size: var(--vp-text-sm);
  line-height: 1;
  font-variant-numeric: tabular-nums;
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 2px 0 var(--vp-ink);
}
.vp-badge > .vp-icon { flex: none; }
.vp-badge-label { overflow: hidden; text-overflow: ellipsis; }

.vp-callout {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: var(--vp-space-3);
  border-radius: var(--vp-radius);
  border: 2.5px solid var(--vp-ink, #101429);
  border-left: 6px solid var(--vp-accent);
  background: var(--vp-panel-2);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.08), 0 3px 0 var(--vp-ink, #101429);
  color: var(--vp-text);
  font-family: var(--vp-font);
  font-size: var(--vp-text-md);
  line-height: 1.45;
  box-sizing: border-box;
}

.vp-callout-title {
  font-family: var(--vp-font-display);
  font-weight: 800;
  font-size: var(--vp-text-lg);
}

.vp-callout--accent {
  background: color-mix(in srgb, var(--vp-accent) 18%, var(--vp-panel-2));
  border-left-color: var(--vp-accent);
}

.vp-callout--success {
  background: color-mix(in srgb, var(--vp-success) 18%, var(--vp-panel-2));
  border-left-color: var(--vp-success);
  color: color-mix(in srgb, var(--vp-success) 75%, #fffdf5);
}

.vp-callout--warning {
  background: color-mix(in srgb, var(--vp-warning) 20%, var(--vp-panel-2));
  border-left-color: var(--vp-warning);
  color: color-mix(in srgb, var(--vp-warning) 78%, #fffdf5);
}

.vp-callout--danger {
  background: color-mix(in srgb, var(--vp-danger) 20%, var(--vp-panel-2));
  border-left-color: var(--vp-danger);
  color: color-mix(in srgb, var(--vp-danger) 70%, #fffdf5);
}

/* ---- Tabs (plump pill tray with bouncy active pill) ---- */
.vp-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px;
  border-radius: var(--vp-radius-md);
  border: 2.5px solid var(--vp-ink, #101429);
  background: var(--vp-panel-3);
  box-shadow: inset 0 3px 0 rgba(16, 20, 41, 0.5);
  box-sizing: border-box;
}

.vp-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 var(--vp-space-3);
  border: 2px solid transparent;
  border-radius: var(--vp-radius-sm);
  background: transparent;
  color: var(--vp-muted);
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-md);
  font-weight: 800;
  cursor: pointer;
  white-space: nowrap;
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              background var(--vp-dur-fast) var(--vp-ease),
              color var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease),
              box-shadow var(--vp-dur-fast) var(--vp-ease);
}

.vp-tab:hover {
  color: var(--vp-text);
  background: color-mix(in srgb, var(--vp-panel-2) 70%, transparent);
  transform: translateY(-1px);
}

.vp-tab.is-active {
  background: linear-gradient(180deg, var(--vp-accent-hover), var(--vp-accent));
  border-color: var(--vp-ink, #101429);
  color: var(--vp-ink, #101429);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.45), 0 3px 0 var(--vp-ink, #101429);
}

/* ---- Reusable Item-Accent Tinting (collectible sticker cards) ---- */
.vp-accent-tinted {
  --vp-item-accent: var(--vp-accent);
  border: 2.5px solid var(--vp-ink, #101429);
  background: color-mix(in srgb, var(--vp-item-accent) 22%, var(--vp-panel));
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16), 0 3px 0 var(--vp-ink, #101429);
  color: var(--vp-text);
}

.vp-accent-tinted:hover:not(:disabled) {
  background: color-mix(in srgb, var(--vp-item-accent) 32%, var(--vp-panel));
  border-color: var(--vp-ink, #101429);
}

.vp-item-card {
  --vp-item-accent: var(--vp-accent);
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 12px 8px 10px;
  border-radius: var(--vp-radius-md);
  border: 2.5px solid var(--vp-ink, #101429);
  background: color-mix(in srgb, var(--vp-item-accent) 20%, var(--vp-panel));
  color: var(--vp-text);
  font-family: var(--vp-font);
  cursor: pointer;
  user-select: none;
  box-sizing: border-box;
  overflow: hidden;
  outline: none;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16), 0 4px 0 var(--vp-ink, #101429);
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              background var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease),
              box-shadow var(--vp-dur-fast) var(--vp-ease);
}

.vp-item-card::before {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 7px;
  background: var(--vp-item-accent);
  border-bottom: 2px solid var(--vp-ink, #101429);
  pointer-events: none;
}

.vp-item-card:hover {
  transform: translateY(-3px) scale(1.02);
  background: color-mix(in srgb, var(--vp-item-accent) 30%, var(--vp-panel));
  border-color: var(--vp-ink, #101429);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.25), 0 7px 0 var(--vp-ink, #101429);
}

.vp-item-card:active {
  transform: translateY(2px) scale(0.98);
  box-shadow: 0 2px 0 var(--vp-ink, #101429);
}

.vp-item-card:focus-visible {
  outline: 3px solid var(--vp-amber);
  outline-offset: 2px;
}

.vp-item-card.is-selected {
  background: color-mix(in srgb, var(--vp-item-accent) 36%, var(--vp-panel-2));
  border: 3px solid var(--vp-amber);
  box-shadow: 0 0 0 2px var(--vp-ink, #101429), 0 5px 0 var(--vp-ink, #101429);
}

.vp-item-card-swatch {
  position: absolute;
  top: 11px;
  right: 7px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--vp-item-accent);
  border: 2px solid var(--vp-ink, #101429);
  box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, 0.45);
  pointer-events: none;
}

.vp-item-card-img {
  width: 58px;
  height: 58px;
  object-fit: contain;
  pointer-events: none;
  filter: drop-shadow(0 3px 0 rgba(16, 20, 41, 0.7));
}

.vp-item-card-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: var(--vp-radius);
  background: color-mix(in srgb, var(--vp-item-accent) 30%, var(--vp-panel-3));
  border: 2px solid var(--vp-ink, #101429);
  color: var(--vp-text);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.2), 0 2px 0 var(--vp-ink, #101429);
  pointer-events: none;
}

.vp-item-card-label {
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-md);
  font-weight: 800;
  line-height: 1.18;
  text-align: center;
  color: var(--vp-text);
  text-shadow: 0 1.5px 0 var(--vp-ink, #101429);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  max-width: 100%;
  pointer-events: none;
}

.vp-item-card-sub {
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: var(--vp-muted);
  text-align: center;
  pointer-events: none;
}

/* ---- Overlays & Modals (chunky toy dialog boxes) ---- */
.vp-overlay {
  position: fixed;
  inset: 0;
  z-index: 4200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--vp-space-4);
  background: color-mix(in srgb, var(--vp-ink, #101429) 70%, transparent);
  backdrop-filter: blur(var(--vp-blur));
  box-sizing: border-box;
}

.vp-modal {
  display: flex;
  flex-direction: column;
  width: min(720px, 100%);
  max-height: min(90dvh, 840px);
  overflow: hidden;
  border: 3px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-lg);
  background: var(--vp-panel);
  color: var(--vp-text);
  font-family: var(--vp-font);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.14), 0 10px 0 var(--vp-ink, #101429), 0 22px 44px rgba(10, 12, 26, 0.45);
  box-sizing: border-box;
}

.vp-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--vp-space-3);
  padding: var(--vp-space-3) var(--vp-space-4);
  border-bottom: 2.5px solid var(--vp-ink, #101429);
  background: linear-gradient(180deg, var(--vp-surface-hover), var(--vp-panel-2));
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16);
  flex-shrink: 0;
}

.vp-modal-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.vp-modal-title {
  margin: 0;
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-title);
  font-weight: 900;
  letter-spacing: 0.02em;
  color: var(--vp-text);
  text-shadow: 0 2px 0 var(--vp-ink, #101429);
}

.vp-modal-subtitle {
  margin: 0;
  font-size: var(--vp-text-sm);
  font-weight: 600;
  color: var(--vp-muted);
}

.vp-modal-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: var(--vp-space-4);
}

.vp-modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--vp-space-2);
  padding: var(--vp-space-3) var(--vp-space-4);
  border-top: 2.5px solid var(--vp-ink, #101429);
  background: var(--vp-panel-2);
  flex-shrink: 0;
}

/* ---- Reusable Glass Dock, Activity Bar, Tree Row & Resizer ---- */
.vp-dock-glass {
  background: color-mix(in srgb, var(--vp-panel) 74%, transparent);
  backdrop-filter: blur(18px) saturate(135%);
  -webkit-backdrop-filter: blur(18px) saturate(135%);
  border: 1.5px solid color-mix(in srgb, var(--vp-text) 16%, transparent);
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--vp-gloss) 85%, transparent),
    0 18px 42px color-mix(in srgb, var(--vp-ink) 56%, transparent);
  color: var(--vp-text);
  font-family: var(--vp-font);
  box-sizing: border-box;
}

.vp-activity-bar {
  width: 54px;
  flex-shrink: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px 0;
  gap: 8px;
  background: var(--vp-panel-3);
  border-right: 2.5px solid var(--vp-ink, #101429);
  box-shadow: inset -2px 0 0 rgba(255, 255, 255, 0.05);
  box-sizing: border-box;
}

.vp-activity-item {
  --vp-item-accent: var(--vp-accent);
  position: relative;
  width: 40px;
  height: 40px;
  padding: 0;
  border-radius: var(--vp-radius-sm);
  border: 2px solid var(--vp-ink, #101429);
  background: linear-gradient(180deg, var(--vp-surface-hover), var(--vp-panel-2));
  color: var(--vp-text);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.14), 0 3px 0 var(--vp-ink, #101429);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  box-sizing: border-box;
  transition: color var(--vp-dur-fast) var(--vp-ease),
              background var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease),
              box-shadow var(--vp-dur-fast) var(--vp-ease),
              transform var(--vp-dur-fast) var(--vp-ease);
}

.vp-activity-item:hover {
  color: var(--vp-text);
  background: color-mix(in srgb, var(--vp-item-accent) 20%, var(--vp-panel-2));
  border-color: var(--vp-ink, #101429);
  box-shadow: 0 3px 0 var(--vp-ink, #101429);
  transform: translateY(-1px);
}

.vp-activity-item:focus-visible {
  outline: 3px solid var(--vp-border-focus);
  outline-offset: 1px;
}

.vp-activity-item.is-active {
  color: var(--vp-ink, #101429);
  background: linear-gradient(180deg, color-mix(in srgb, var(--vp-item-accent) 68%, var(--vp-text)), var(--vp-item-accent));
  border-color: var(--vp-ink, #101429);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.45), 0 3px 0 var(--vp-ink, #101429);
}

.vp-tree-row {
  --vp-tree-depth: 0;
  --vp-item-accent: var(--vp-accent);
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  min-width: 0;
  padding: 6px 8px 6px calc(var(--vp-tree-depth) * 16px + 8px);
  border-radius: var(--vp-radius-sm);
  border: 2px solid transparent;
  border-left: 4px solid transparent;
  background: transparent;
  color: var(--vp-muted);
  font-size: var(--vp-text-md);
  font-weight: 700;
  cursor: grab;
  flex-shrink: 0;
  box-sizing: border-box;
  transition: background var(--vp-dur-fast) ease,
              color var(--vp-dur-fast) ease,
              border-color var(--vp-dur-fast) ease,
              box-shadow var(--vp-dur-fast) ease,
              opacity 110ms ease;
}

.vp-tree-row:hover {
  background: var(--vp-panel-2);
  border-color: var(--vp-ink, #101429);
  color: var(--vp-text);
}

.vp-tree-row.is-selected {
  background: color-mix(in srgb, var(--vp-item-accent) 18%, var(--vp-panel-2));
  border-color: var(--vp-ink, #101429);
  border-left-color: var(--vp-item-accent);
  color: var(--vp-text);
}

.vp-tree-row.is-active {
  background: color-mix(in srgb, var(--vp-item-accent) 26%, var(--vp-panel-2));
  border-color: var(--vp-ink, #101429);
  border-left-color: var(--vp-item-accent);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.14), 0 3px 0 var(--vp-ink, #101429);
  color: var(--vp-text);
}

.vp-tree-row.is-prefab-root {
  border-left-color: var(--vp-amber);
}

.vp-tree-row.is-prefab-member {
  border-left-color: color-mix(in srgb, var(--vp-amber) 72%, var(--vp-ink, #101429));
}

.vp-tree-row.is-dragging {
  opacity: 0.42;
}

.vp-tree-row.is-drop-before {
  border-top: 3px solid var(--vp-accent);
}

.vp-tree-row.is-drop-after {
  border-bottom: 3px solid var(--vp-accent);
}

.vp-tree-row.is-drop-inside {
  outline: 2.5px dashed var(--vp-success);
  outline-offset: -1px;
  background: color-mix(in srgb, var(--vp-success) 20%, var(--vp-panel-2));
}

.vp-tree-row.is-drop-invalid {
  border-color: var(--vp-danger);
  background: color-mix(in srgb, var(--vp-danger) 20%, var(--vp-panel-2));
}

.vp-tree-leading {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
}

.vp-tree-fold,
.vp-tree-fold-spacer {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.vp-tree-fold {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--vp-subtle);
  cursor: pointer;
}

.vp-tree-fold:hover {
  color: var(--vp-text);
  background: color-mix(in srgb, var(--vp-text) 10%, transparent);
}

.vp-tree-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: color-mix(in srgb, var(--vp-item-accent) 82%, var(--vp-text));
}

.vp-tree-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1 1 auto;
  min-width: 0;
}

.vp-tree-badge {
  font-family: var(--vp-font-mono);
  font-size: 9.5px;
  font-weight: 700;
  color: var(--vp-amber);
  background: color-mix(in srgb, var(--vp-amber) 16%, transparent);
  border: 1px solid color-mix(in srgb, var(--vp-amber) 55%, transparent);
  border-radius: var(--vp-radius-xs);
  padding: 0 4px;
  white-space: nowrap;
  flex-shrink: 0;
}

.vp-tree-actions {
  display: flex;
  align-items: center;
  gap: 3px;
  opacity: 1;
  flex-shrink: 0;
}

.vp-tree-row:hover .vp-tree-actions,
.vp-tree-row:focus-within .vp-tree-actions,
.vp-tree-row.is-selected .vp-tree-actions {
  opacity: 1;
}

.vp-resizer-v {
  position: absolute;
  top: 0;
  right: 0;
  width: 6px;
  height: 100%;
  cursor: col-resize;
  z-index: 2510;
  background: transparent;
  transition: background var(--vp-dur-fast) ease, box-shadow var(--vp-dur-fast) ease;
}

.vp-resizer-v:hover,
.vp-resizer-v.active {
  background: color-mix(in srgb, var(--vp-accent) 70%, transparent);
  box-shadow: 0 0 10px color-mix(in srgb, var(--vp-accent) 45%, transparent);
}

.vp-dropzone {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 9px 10px;
  border: 1.5px dashed color-mix(in srgb, var(--vp-text) 24%, transparent);
  border-radius: var(--vp-radius-sm);
  background: color-mix(in srgb, var(--vp-text) 4%, transparent);
  color: var(--vp-muted);
  font-size: var(--vp-text-sm);
  font-weight: 600;
  text-align: center;
  transition: border-color var(--vp-dur-fast) ease,
              background var(--vp-dur-fast) ease,
              color var(--vp-dur-fast) ease;
}

.vp-dropzone.is-dragover {
  border-color: var(--vp-accent);
  background: color-mix(in srgb, var(--vp-accent) 16%, transparent);
  color: var(--vp-text);
}

@media (prefers-reduced-motion: reduce) {
  .vp-btn,
  .vp-primary-btn,
  .vp-secondary-btn,
  .vp-danger-btn,
  .vp-ghost-btn,
  .vp-icon-btn,
  .vp-card,
  .vp-item-card,
  .vp-tab,
  .vp-activity-item,
  .vp-activity-item::before,
  .vp-tree-row {
    transition: none;
  }
}

/* ---- Initial Loading & Route Loading (Vanilla Toon) ---- */
#loading {
  padding: 12px 22px;
  border-radius: var(--vp-radius-lg, 18px);
  border: 3px solid var(--vp-ink, #101429);
  background: var(--vp-panel, #283059);
  color: var(--vp-text, #fffdf5);
  font-family: var(--vp-font-display, "Fredoka", "Nunito", system-ui, sans-serif);
  font-size: 18px;
  font-weight: 900;
  text-shadow: 0 2px 0 var(--vp-ink, #101429);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16), 0 6px 0 var(--vp-ink, #101429);
}

html[data-route-loading] #viper-route-loading {
  color: var(--vp-text, #fffdf5);
  font-family: var(--vp-font, "Nunito", system-ui, -apple-system, sans-serif);
  background:
    radial-gradient(circle, rgba(255,255,255,0.06) 1.5px, transparent 1.5px),
    radial-gradient(circle at 82% 16%, color-mix(in srgb, var(--vp-magenta, #ff6eb4) 24%, transparent), transparent 36%),
    radial-gradient(circle at 16% 84%, color-mix(in srgb, var(--vp-cyan, #33d6ff) 22%, transparent), transparent 34%),
    var(--vp-bg, #1b2140);
  background-size: 26px 26px, 100% 100%, 100% 100%, 100% 100%;
}

#viper-route-loading .loading-card {
  border-radius: var(--vp-radius-xl, 22px);
  border: 3px solid var(--vp-ink, #101429);
  border-top: 6px solid var(--vp-cyan, #33d6ff);
  background: var(--vp-panel, #283059);
  box-shadow:
    inset 0 3px 0 rgba(255,255,255,0.18),
    0 8px 0 var(--vp-ink, #101429);
}

#viper-route-loading .loading-mark {
  width: 46px;
  height: 46px;
  border: 5px solid var(--vp-panel-3, #1f2648);
  border-top-color: var(--vp-cyan, #33d6ff);
  border-right-color: var(--vp-amber, #ffd447);
  box-shadow: 0 3px 0 var(--vp-ink, #101429);
}

#viper-route-loading .loading-title {
  font-family: var(--vp-font-display, "Fredoka", "Nunito", system-ui, sans-serif);
  font-size: 22px;
  font-weight: 900;
  text-shadow: 0 2.5px 0 var(--vp-ink, #101429);
}

#viper-route-loading .loading-sub {
  font-weight: 700;
}

#viper-route-loading .loading-track {
  height: 12px;
  border: 2.5px solid var(--vp-ink, #101429);
  background: var(--vp-panel-3, #1f2648);
  box-shadow: inset 0 2px 0 rgba(16,20,41,0.45);
}

#viper-route-loading .loading-bar {
  background: linear-gradient(90deg, var(--vp-purple, #8d6bff), var(--vp-cyan, #33d6ff));
}
`;
