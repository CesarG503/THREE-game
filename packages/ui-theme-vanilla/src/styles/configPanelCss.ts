export const CONFIG_PANEL_CSS = `
.vp-config-block-actions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
  gap: var(--vp-space-2);
}

.vp-config-root {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--vp-space-3);
  color: var(--vp-text);
  font-family: var(--vp-font);
  min-height: 0;
  position: relative;
  box-sizing: border-box;
}

.vp-config-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--vp-space-3);
  padding-bottom: var(--vp-space-2);
  border-bottom: 2px solid color-mix(in srgb, var(--vp-muted) 28%, transparent);
  flex-shrink: 0;
}

.vp-config-title {
  margin: 0;
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-title);
  font-weight: 900;
  letter-spacing: 0.02em;
  color: var(--vp-text);
  text-shadow: 0 2px 0 var(--vp-ink, #101429);
}

.vp-config-tabbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--vp-space-2);
  flex-wrap: wrap;
  flex-shrink: 0;
}

.vp-config-pane {
  display: flex;
  flex-direction: column;
  gap: var(--vp-space-3);
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--vp-space-3);
  background: var(--vp-panel-3);
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-md);
  box-shadow: inset 0 3px 0 rgba(16, 20, 41, 0.4);
  box-sizing: border-box;
}

.vp-config-sidebar {
  width: 248px;
  display: flex;
  flex-direction: column;
  gap: var(--vp-space-2);
  padding: var(--vp-space-3);
  background: var(--vp-panel-2);
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-md);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.1), 0 4px 0 var(--vp-ink, #101429);
  box-sizing: border-box;
  flex-shrink: 0;
  position: sticky;
  top: 0;
  height: fit-content;
}

.vp-config-section-title {
  margin: 0 0 var(--vp-space-2);
  padding-bottom: 6px;
  border-bottom: 2px solid color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 68%, rgba(255, 255, 255, 0.25));
  color: color-mix(in srgb, var(--vp-item-accent, var(--vp-amber)) 82%, #fffdf5);
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-sm);
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  display: flex;
  align-items: center;
  gap: 8px;
}

.vp-config-group {
  --vp-item-accent: var(--vp-accent);
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: var(--vp-radius-md);
  border: 2.5px solid var(--vp-ink, #101429);
  border-top: 6px solid var(--vp-item-accent);
  background: color-mix(in srgb, var(--vp-item-accent) 13%, var(--vp-panel));
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.12), 0 4px 0 var(--vp-ink, #101429);
  box-sizing: border-box;
}

.vp-config-group-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
  margin-bottom: 2px;
  border-bottom: 2.5px solid color-mix(in srgb, var(--vp-item-accent) 75%, rgba(255, 255, 255, 0.25));
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-md);
  font-weight: 900;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--vp-item-accent) 72%, #fffdf5);
  text-shadow: 0 1.5px 0 var(--vp-ink, #101429);
}

.vp-config-group-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: var(--vp-radius-sm);
  border: 2px solid var(--vp-ink, #101429);
  background: var(--vp-item-accent);
  color: var(--vp-ink, #101429);
  box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, 0.45), 0 2px 0 var(--vp-ink, #101429);
  flex-shrink: 0;
}

.vp-config-group .vp-tabs .vp-tab.is-active {
  background: linear-gradient(180deg, color-mix(in srgb, var(--vp-item-accent) 72%, #fff), var(--vp-item-accent));
  color: var(--vp-ink, #101429);
}

.vp-config-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--vp-space-3);
  padding: 10px 12px;
  background: var(--vp-panel-2);
  border: 2px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.08), 0 3px 0 var(--vp-ink, #101429);
  box-sizing: border-box;
}

.vp-config-role-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--vp-space-2);
  padding: 9px 10px;
  border-radius: var(--vp-radius-sm);
  border: 2px solid var(--vp-ink, #101429);
  border-left-width: 5px;
  background: var(--vp-panel-3);
  color: var(--vp-text);
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-lg);
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 2px 0 var(--vp-ink, #101429);
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              background var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease);
}

.vp-config-role-item:hover {
  background: var(--vp-surface-hover);
  transform: translateY(-1px);
}

.vp-config-role-item.is-selected {
  background: color-mix(in srgb, var(--vp-accent) 26%, var(--vp-panel-2));
  border-top-color: var(--vp-amber);
  border-right-color: var(--vp-amber);
  border-bottom-color: var(--vp-amber);
  font-weight: 800;
}

.vp-config-simbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  background: var(--vp-panel-2);
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.1), 0 3px 0 var(--vp-ink, #101429);
  flex-shrink: 0;
}

.vp-config-time {
  font-family: var(--vp-font-mono);
  font-size: var(--vp-text-lg);
  font-weight: 700;
  color: var(--vp-accent);
}

.vp-config-scroll::-webkit-scrollbar,
.game-config-scroll::-webkit-scrollbar,
.player-config-scroll::-webkit-scrollbar {
  width: 7px;
  height: 7px;
}

.vp-config-scroll::-webkit-scrollbar-track,
.game-config-scroll::-webkit-scrollbar-track,
.player-config-scroll::-webkit-scrollbar-track {
  background: var(--vp-panel-3);
  border-radius: var(--vp-radius-pill);
}

.vp-config-scroll::-webkit-scrollbar-thumb,
.game-config-scroll::-webkit-scrollbar-thumb,
.player-config-scroll::-webkit-scrollbar-thumb {
  background: var(--vp-border-normal);
  border-radius: var(--vp-radius-pill);
}

.vp-config-scroll::-webkit-scrollbar-thumb:hover,
.game-config-scroll::-webkit-scrollbar-thumb:hover,
.player-config-scroll::-webkit-scrollbar-thumb:hover {
  background: var(--vp-border-hover);
}

.vp-role-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  align-items: start;
}

.vp-role-col {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

@media (max-width: 900px) {
  .vp-role-grid {
    grid-template-columns: 1fr;
  }
}

.active-logic-block {
  border: 2px solid var(--vp-accent) !important;
  box-shadow: var(--vp-shadow-accent);
  transition: border-color var(--vp-dur-fast) var(--vp-ease),
              box-shadow var(--vp-dur-fast) var(--vp-ease);
}
`;
