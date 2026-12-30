export const SETTINGS_PANEL_CSS = `
#overlay.vp-overlay {
  display: none;
  z-index: 4100;
}
#overlay.vp-overlay.is-open {
  display: block;
}

#settings-panel.vp-settings-modal {
  display: none;
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(680px, calc(100vw - 24px));
  max-height: min(90dvh, 760px);
  z-index: 4200;
}
#settings-panel.vp-settings-modal.is-open {
  display: flex;
}

/* Header */
.vp-settings-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.vp-settings-title-icon {
  --vp-item-accent: var(--vp-cyan);
  width: 34px;
  height: 34px;
}

/* Color-coded tab bar (reuses --vp-item-accent via applyVpItemAccent) */
.vp-settings-tabs {
  padding: var(--vp-space-2) var(--vp-space-3);
  border-bottom: 2.5px solid var(--vp-ink);
  background: var(--vp-panel-3);
  border-radius: 0;
  border-left: none;
  border-right: none;
  border-top: none;
  box-shadow: inset 0 3px 0 color-mix(in srgb, var(--vp-ink) 38%, transparent);
  flex-wrap: wrap;
  justify-content: flex-start;
  gap: 6px;
  flex-shrink: 0;
}
.vp-settings-tabs .vp-tab {
  --vp-item-accent: var(--vp-accent);
  flex: 1 0 auto;
  white-space: nowrap;
  gap: 7px;
  padding-inline: 12px;
  color: var(--vp-muted);
}
.vp-settings-tabs .vp-tab .vp-icon {
  color: var(--vp-item-accent);
}
.vp-settings-tabs .vp-tab:hover {
  border-color: var(--vp-item-accent);
  color: var(--vp-text);
  background: color-mix(in srgb, var(--vp-item-accent) 18%, var(--vp-panel-2));
}
.vp-settings-tabs .vp-tab.is-active {
  background: linear-gradient(180deg, color-mix(in srgb, var(--vp-item-accent) 68%, var(--vp-text)), var(--vp-item-accent));
  border-color: var(--vp-ink);
  color: var(--vp-ink);
  box-shadow: inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 85%, transparent), 0 3px 0 var(--vp-ink);
}
.vp-settings-tabs .vp-tab.is-active .vp-icon {
  color: var(--vp-ink);
}

.vp-settings-body {
  display: flex;
  flex-direction: column;
  gap: var(--vp-space-3);
}

/* Keep specificity above .vp-config-group so only the active tab pane shows. */
#settings-panel .vp-settings-pane,
#settings-panel .vp-settings-pane[hidden] {
  display: none;
}
#settings-panel .vp-settings-pane.is-active:not([hidden]) {
  display: flex;
}

/* Row tweaks on top of shared .vp-config-row / .vp-check-row */
#settings-panel .vp-config-group-head {
  margin: 0;
}
#settings-panel .vp-settings-row--check {
  width: 100%;
  margin: 0;
  cursor: pointer;
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease),
              background var(--vp-dur-fast) var(--vp-ease);
}
#settings-panel .vp-settings-row--check:hover {
  transform: translateY(-1px);
  border-color: var(--vp-item-accent);
  background: color-mix(in srgb, var(--vp-item-accent) 16%, var(--vp-panel-2));
}
.vp-settings-label-wrap {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  flex: 1;
}
.vp-settings-row-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  color: color-mix(in srgb, var(--vp-item-accent) 82%, var(--vp-text));
  flex-shrink: 0;
}
.vp-settings-label {
  font-size: var(--vp-text-md);
  font-weight: 700;
  color: var(--vp-text);
  min-width: 0;
}

.vp-settings-range-wrap {
  display: flex;
  align-items: center;
  gap: var(--vp-space-2);
  flex: 0 1 220px;
  min-width: 148px;
}
.vp-settings-range-wrap .vp-range {
  flex: 1;
  min-width: 0;
}
.vp-settings-range-val {
  min-width: 48px;
  padding: 3px 7px;
  border-radius: var(--vp-radius-xs);
  border: 1.5px solid var(--vp-ink);
  background: color-mix(in srgb, var(--vp-item-accent) 20%, var(--vp-panel-3));
  text-align: center;
  font-family: var(--vp-font-mono);
  font-size: var(--vp-text-sm);
  font-weight: 800;
  color: color-mix(in srgb, var(--vp-item-accent) 82%, var(--vp-text));
  font-variant-numeric: tabular-nums;
}

.vp-settings-select {
  width: auto;
  min-width: 150px;
  max-width: 55%;
}

.vp-settings-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 2px 0 0;
  padding: 9px 11px;
  border-radius: var(--vp-radius-sm);
  border: 2px solid color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 42%, var(--vp-ink));
  background: color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 12%, var(--vp-panel-3));
  font-size: var(--vp-text-sm);
  font-weight: 700;
  line-height: 1.4;
  color: var(--vp-muted);
}
.vp-settings-note-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 1px;
  color: color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 85%, var(--vp-text));
}
.vp-settings-note-icon .vp-icon {
  width: 16px;
  height: 16px;
}

.vp-settings-status {
  margin: 2px 0 0;
  line-height: 1.45;
}
.vp-settings-status:empty {
  display: none;
}

/* Session actions & footer with keycap hints */
.vp-settings-footer {
  flex-direction: column;
  align-items: stretch;
  gap: var(--vp-space-2);
}
.vp-settings-actions-slot:empty {
  display: none;
}
.vp-settings-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--vp-space-2);
  padding-bottom: var(--vp-space-2);
  border-bottom: 2px solid color-mix(in srgb, var(--vp-ink) 55%, transparent);
}
.vp-settings-actions [hidden] {
  display: none;
}
.vp-settings-actions .vp-btn {
  flex: 0 0 auto;
  white-space: nowrap;
}
.vp-settings-actions .vp-settings-leave {
  margin-inline-start: auto;
}
.vp-settings-resume {
  width: 100%;
}
.vp-settings-hint {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px 12px;
  font-size: var(--vp-text-xs);
  font-weight: 700;
  color: var(--vp-muted);
  text-align: center;
  line-height: 1.4;
}
.vp-settings-hint-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.vp-settings-hint kbd {
  display: inline-flex;
  align-items: center;
  padding: 2px 6px;
  border-radius: var(--vp-radius-xs);
  border: 1.5px solid var(--vp-ink);
  border-bottom-width: 2.5px;
  background: var(--vp-panel-3);
  color: var(--vp-text);
  font-family: var(--vp-font-mono);
  font-size: var(--vp-text-xs);
  font-weight: 800;
  line-height: 1.2;
}

@media (max-width: 760px) {
  #settings-panel.vp-settings-modal {
    width: calc(100vw - 20px);
    max-height: calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 20px);
  }
  .vp-settings-tabs .vp-tab {
    min-height: 38px;
  }
  .vp-settings-range-wrap {
    flex: 1 1 auto;
    min-width: 120px;
    max-width: 58%;
  }
  .vp-settings-select {
    min-width: 120px;
  }
  .vp-settings-actions .vp-settings-leave {
    margin-inline-start: 0;
  }
  .vp-settings-actions .vp-btn {
    flex: 1 1 auto;
    min-width: max-content;
  }
}

@media (max-height: 520px) and (orientation: landscape) {
  #settings-panel.vp-settings-modal {
    max-height: calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 12px);
  }
  #settings-panel.vp-settings-modal .vp-modal-header,
  #settings-panel.vp-settings-modal .vp-modal-footer {
    padding-block: var(--vp-space-2);
  }
  #settings-panel.vp-settings-modal .vp-modal-body {
    padding: var(--vp-space-2) var(--vp-space-3);
  }
}
`;
