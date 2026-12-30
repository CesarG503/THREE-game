export const EDITOR_EXPLORER_CSS = `
#editor-hierarchy-explorer {
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  border-left: none;
  border-radius: 0 var(--vp-radius-lg) var(--vp-radius-lg) 0;
  background: var(--vp-panel);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.14), 6px 0 0 var(--vp-ink), 16px 0 36px rgba(10, 12, 26, 0.45);
  font-size: var(--vp-text-md);
  display: none;
  flex-direction: row;
  z-index: 2500;
  user-select: none;
  transform: translateX(-100%);
  opacity: 0;
  pointer-events: none;
  transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.22s ease;
}

#editor-hierarchy-explorer.open {
  transform: translateX(0);
  opacity: 1;
  pointer-events: auto;
}

#editor-hierarchy-explorer.resizing {
  transition: none;
  user-select: none;
}

#editor-hierarchy-explorer.is-collapsed {
  height: auto;
}

#editor-explorer-main {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--vp-panel);
}

.vp-exp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px 10px 14px;
  border-bottom: 2.5px solid var(--vp-ink);
  background: linear-gradient(180deg, var(--vp-surface-hover), var(--vp-panel-2));
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16);
  flex-shrink: 0;
}

.vp-exp-title-box {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-family: var(--vp-font-display);
  font-weight: 900;
  font-size: var(--vp-text-lg);
  color: var(--vp-text);
  text-shadow: 0 2px 0 var(--vp-ink);
}

.vp-exp-title-icon {
  --vp-item-accent: var(--vp-cyan);
  width: 28px;
  height: 28px;
}

.vp-exp-title-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vp-exp-shortcut {
  font-family: var(--vp-font-mono);
  font-size: var(--vp-text-xs);
  font-weight: 800;
  color: var(--vp-text);
  background: var(--vp-panel-3);
  border: 2px solid var(--vp-ink);
  border-bottom-width: 3px;
  border-radius: var(--vp-radius-xs);
  padding: 1px 6px;
  text-shadow: none;
  flex-shrink: 0;
}

.vp-exp-header-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.vp-exp-pane {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

.vp-exp-pane[hidden] {
  display: none;
}

.vp-exp-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 12px;
  background: var(--vp-panel-3);
  border-bottom: 2px solid var(--vp-ink);
  flex-shrink: 0;
}

.vp-exp-toolbar .vp-btn {
  white-space: nowrap;
}

.vp-exp-toolbar .vp-btn.vp-exp-btn-accent {
  --vp-item-accent: var(--vp-accent);
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--vp-item-accent) 26%, var(--vp-surface-hover)),
    color-mix(in srgb, var(--vp-item-accent) 18%, var(--vp-panel-2))
  );
  border-color: var(--vp-ink);
  color: var(--vp-text);
}

.vp-exp-toolbar .vp-btn.vp-exp-btn-accent .vp-icon {
  color: var(--vp-item-accent);
}

.vp-exp-toolbar .vp-btn.vp-exp-btn-accent:not(.is-active):not([aria-pressed="true"]):hover:not(:disabled) {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--vp-item-accent) 38%, var(--vp-surface-hover)),
    color-mix(in srgb, var(--vp-item-accent) 26%, var(--vp-panel-2))
  );
}

.vp-exp-toolbar .vp-btn.vp-exp-btn-solid,
.vp-exp-prefab-actions .vp-btn.vp-exp-btn-solid {
  --vp-item-accent: var(--vp-amber);
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--vp-item-accent) 82%, var(--vp-text)),
    var(--vp-item-accent)
  );
  border-color: var(--vp-ink);
  color: var(--vp-ink);
  text-shadow: none;
  box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, 0.42), 0 2px 0 var(--vp-ink);
}

.vp-exp-toolbar .vp-btn.vp-exp-btn-solid .vp-icon,
.vp-exp-prefab-actions .vp-btn.vp-exp-btn-solid .vp-icon {
  color: var(--vp-ink);
}

.vp-exp-toolbar .vp-btn[aria-pressed="true"],
.vp-exp-toolbar .vp-btn.is-active {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--vp-item-accent, var(--vp-accent)) 72%, var(--vp-text)),
    var(--vp-item-accent, var(--vp-accent))
  );
  color: var(--vp-ink);
  border-color: var(--vp-ink);
  text-shadow: none;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.45), 0 3px 0 var(--vp-ink);
}

.vp-exp-toolbar .vp-btn[aria-pressed="true"] .vp-icon,
.vp-exp-toolbar .vp-btn.is-active .vp-icon {
  color: var(--vp-ink);
}

.vp-exp-search-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  background: var(--vp-panel-2);
  border-bottom: 2px solid var(--vp-ink);
  flex-shrink: 0;
}

.vp-exp-search-line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.vp-exp-search-box {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  min-width: 0;
}

.vp-exp-search-icon {
  position: absolute;
  left: 10px;
  display: inline-flex;
  align-items: center;
  color: var(--vp-muted);
  pointer-events: none;
}

#editor-hierarchy-explorer .vp-exp-search-input {
  width: 100%;
  padding-left: 32px;
}

#editor-hierarchy-explorer .vp-exp-select {
  flex: 1;
  min-width: 0;
}

.vp-exp-filter-label {
  font-size: var(--vp-text-sm);
  font-weight: 800;
  color: var(--vp-muted);
}

.vp-exp-tree {
  padding: 10px 12px 14px;
  overflow-y: auto;
  overflow-x: hidden;
  flex: 1 1 auto;
  min-height: 80px;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 4px;
  background: var(--vp-bg);
  box-sizing: border-box;
}

.vp-exp-tree-btn {
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1.5px solid var(--vp-ink);
  border-radius: var(--vp-radius-xs);
  background: linear-gradient(180deg, var(--vp-surface-hover), var(--vp-panel-2));
  color: var(--vp-text);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 1.5px 0 var(--vp-ink);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-sizing: border-box;
}

.vp-exp-tree-btn:hover {
  color: var(--vp-ink);
  background: var(--vp-accent);
  border-color: var(--vp-ink);
}

.vp-exp-decouple {
  margin-top: 12px;
  flex-shrink: 0;
}

/* Library cards reusing shared .vp-card */
.vp-exp-library-list {
  padding: 10px 12px 14px;
  overflow-y: auto;
  overflow-x: hidden;
  flex: 1 1 auto;
  min-height: 80px;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--vp-bg);
  box-sizing: border-box;
}

.vp-exp-prefab-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.vp-exp-prefab-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.vp-exp-prefab-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-family: var(--vp-font-display);
  font-weight: 800;
  font-size: var(--vp-text-md);
  color: var(--vp-text);
}

.vp-exp-prefab-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vp-exp-prefab-icon {
  display: inline-flex;
  color: var(--vp-amber);
  flex-shrink: 0;
}

.vp-exp-prefab-desc {
  color: var(--vp-muted);
  font-size: var(--vp-text-sm);
  font-style: italic;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vp-exp-prefab-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: var(--vp-text-sm);
  font-weight: 700;
  color: var(--vp-muted);
}

.vp-exp-prefab-count {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.vp-exp-prefab-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}

.vp-exp-prefab-actions .vp-btn {
  flex: 1 1 auto;
  min-width: max-content;
  white-space: nowrap;
}

.vp-exp-prefab-actions .vp-btn.vp-exp-btn-json,
.vp-exp-prefab-actions .vp-btn.vp-exp-btn-more {
  flex: 0 0 auto;
}

.vp-exp-prefab-actions .vp-btn.vp-exp-btn-json {
  color: var(--vp-cyan);
}

.vp-exp-prefab-actions .vp-btn.vp-exp-btn-more {
  min-width: 30px;
  padding-inline: 8px;
}

.vp-exp-prefab-actions .vp-btn--icon {
  flex: 0 0 auto;
  min-width: 28px;
}

.vp-exp-prefab-actions .vp-btn.vp-exp-btn-json .vp-icon {
  color: var(--vp-cyan);
}

.vp-exp-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding: 0 8px 8px;
}

.vp-exp-properties {
  overflow-y: auto;
  background: var(--vp-bg);
  scrollbar-width: thin;
  scrollbar-color: var(--vp-surface-hover) var(--vp-panel-3);
}

.vp-exp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 36px 20px;
  gap: 10px;
  color: var(--vp-muted);
  font-size: var(--vp-text-md);
  height: 100%;
  min-height: 200px;
  box-sizing: border-box;
}

.vp-exp-empty-icon {
  --vp-item-accent: var(--vp-accent);
  width: 48px;
  height: 48px;
}

.vp-exp-empty-title {
  font-family: var(--vp-font-display);
  font-weight: 900;
  font-size: var(--vp-text-lg);
  color: var(--vp-text);
  text-shadow: 0 1.5px 0 var(--vp-ink);
}

.vp-exp-empty-hint {
  font-size: var(--vp-text-sm);
  font-weight: 600;
  color: var(--vp-muted);
  max-width: 230px;
  line-height: 1.5;
}

#editor-hierarchy-explorer *::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
#editor-hierarchy-explorer *::-webkit-scrollbar-track {
  background: var(--vp-panel-3);
}
#editor-hierarchy-explorer *::-webkit-scrollbar-thumb {
  background: var(--vp-surface-hover);
  border-radius: var(--vp-radius-pill);
  border: 2px solid var(--vp-panel-3);
}
#editor-hierarchy-explorer *::-webkit-scrollbar-thumb:hover {
  background: var(--vp-accent);
}

#viper-editor-toast {
  position: fixed;
  bottom: 60px;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--vp-panel);
  border: 2.5px solid var(--vp-ink);
  border-radius: var(--vp-radius-pill);
  padding: 8px 18px;
  color: var(--vp-text);
  font-size: var(--vp-text-md);
  font-weight: 800;
  font-family: var(--vp-font);
  pointer-events: none;
  z-index: 10000;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16), var(--vp-shadow-card);
  transition: opacity 0.3s ease;
}

@media (max-width: 760px) {
  #editor-hierarchy-explorer .vp-activity-item {
    min-width: 44px;
    min-height: 44px;
  }
}

.vp-exp-thumb {
  display: grid;
  place-items: center;
  aspect-ratio: 3/2;
  overflow: hidden;
  border: 2px solid var(--vp-ink);
  border-radius: var(--vp-radius);
  background: linear-gradient(160deg, var(--vp-panel-2), var(--vp-panel-3));
  box-shadow: inset 0 2px 0 var(--vp-gloss), 0 2px 0 var(--vp-ink);
  color: var(--vp-muted);
}
.vp-exp-meta { color: var(--vp-muted); font-size: var(--vp-text-xs); font-weight: 600; }

.vp-row-menu {
  position: fixed;
  z-index: 10000;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 190px;
  max-width: 100vw;
  max-height: 100vh;
  overflow: auto;
  padding: 6px;
  font-size: var(--vp-text-sm);
  font-weight: 600;
}
.vp-row-menu-sep {
  border-top: 1.5px solid var(--vp-border);
  margin: 4px 2px;
}
.vp-row-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-radius: var(--vp-radius-xs);
  background: transparent;
  color: var(--vp-text);
  text-align: left;
  font: inherit;
  cursor: pointer;
}
.vp-row-menu-item:hover:not(:disabled),
.vp-row-menu-item:focus-visible {
  background: var(--vp-surface-hover);
  outline: none;
}
.vp-row-menu-item.is-danger {
  color: var(--vp-red);
}
.vp-row-menu-item:disabled {
  opacity: 0.45;
  cursor: default;
}
.vp-row-menu-hint {
  color: var(--vp-muted);
  font-size: var(--vp-text-xs);
}
`;
