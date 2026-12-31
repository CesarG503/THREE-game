export const CONSTRUCTION_LIBRARY_CSS = `
/* ---- Construction Menu Shell & Header ---- */
#construction-menu.vp-construction-shell {
  background: color-mix(in srgb, var(--vp-bg, #1b2140) 94%, transparent);
  backdrop-filter: blur(var(--vp-blur, 4px));
  border: 3px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-lg, 22px);
  color: var(--vp-text, #fffdf5);
  font-family: var(--vp-font, system-ui, sans-serif);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.14), var(--vp-shadow-dropdown, 0 8px 0 #101429);
}

#construction-menu ::-webkit-scrollbar {
  width: 9px;
  height: 9px;
}
#construction-menu ::-webkit-scrollbar-track {
  background: var(--vp-panel-3, #1f2648);
  border-radius: var(--vp-radius-pill, 9999px);
}
#construction-menu ::-webkit-scrollbar-thumb {
  background: var(--vp-surface-hover, #3d4880);
  border: 2px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-pill, 9999px);
}
#construction-menu ::-webkit-scrollbar-thumb:hover {
  background: var(--vp-amber, #ffd447);
}

.vp-construction-header {
  display: flex;
  align-items: center;
  gap: var(--vp-space-2, 8px);
  margin-bottom: var(--vp-space-4, 16px);
  padding-bottom: var(--vp-space-3, 12px);
  border-bottom: 2px solid color-mix(in srgb, var(--vp-muted) 28%, transparent);
  overflow-x: auto;
  flex-shrink: 0;
}

.vp-construction-header .vp-tabs {
  flex: 0 0 auto;
}

/* ---- Object & Logic Library Sections ---- */
.vp-lib-section {
  background: var(--vp-panel-2, #333c6e);
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-md, 18px);
  padding: var(--vp-space-3, 12px);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.1), 0 4px 0 var(--vp-ink, #101429);
  box-sizing: border-box;
}

.vp-lib-summary {
  display: flex;
  align-items: center;
  gap: var(--vp-space-2, 8px);
  font-family: var(--vp-font-display, var(--vp-font));
  font-size: var(--vp-text-xl, 15.5px);
  font-weight: 800;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--vp-text, #fffdf5);
  text-shadow: 0 2px 0 var(--vp-ink, #101429);
  cursor: pointer;
  outline: none;
  user-select: none;
  padding-bottom: var(--vp-space-2, 8px);
  margin-bottom: var(--vp-space-3, 12px);
  border-bottom: 2px solid color-mix(in srgb, var(--vp-amber) 55%, rgba(255, 255, 255, 0.2));
}

.vp-lib-summary::-webkit-details-marker {
  color: var(--vp-amber, #ffd447);
}

.vp-lib-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  grid-auto-rows: 126px;
  gap: 11px;
}

/* ---- Right Customizer Panel ---- */
.java-items .ji-armor { display: flex; gap: 6px; flex-wrap: wrap; width: 100%; }
.java-items .ji-armor button { flex: 1 1 86px; height: auto; gap: 6px; flex-direction: column; padding: 6px; }
.java-items .ji-armor img { width: 32px; height: 32px; }
.java-items .ji-armor button:disabled { opacity: .6; cursor: default; }
.java-items [data-item] { height: 126px; }
.ji-info p { text-align: left; line-height: 1.5; margin: 4px 0; }
.ji-info .vp-input { width: 70px; }
:is(.java-blocks, .java-items) .jb-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 12px 0;
}
:is(.java-blocks, .java-items) .jb-tools strong { flex: 1 1 140px; overflow-wrap: anywhere; }
:is(.java-blocks, .java-items) .jb-tools :is(small,output,.vp-input) { width: 100%; }
:is(.java-blocks, .java-items) .jb-tools small, .jb-inspector small { color: var(--vp-muted); line-height: 1.45; }
:is(.java-blocks, .java-items) .jb-tools output:empty, :is(.java-blocks, .java-items) [hidden] { display: none; }
:is(.java-blocks, .java-items) .jb-categories { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
:is(.java-blocks, .java-items) .vp-lib-grid { grid-template-columns: repeat(auto-fill, minmax(100px,1fr)); grid-auto-rows: auto; }
.java-blocks [data-block] { position: relative; height: 126px; }
.java-blocks .jb-count {
  position: absolute; top: 5px; right: 5px; padding: 2px 6px;
  border-radius: var(--vp-radius-md); background: var(--vp-panel-3); color: var(--vp-accent);
  font-size: var(--vp-text-xs); font-variant-numeric: tabular-nums; pointer-events: none;
}
.java-blocks .jb-variants {
  grid-column: 1 / -1; min-width: 0; padding: 10px;
  border-radius: var(--vp-radius-md); background: var(--vp-panel-3);
  border: 1px solid var(--vp-border); color: var(--vp-text);
}
.java-blocks .jb-variant-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.java-blocks .jb-swatches {
  display: grid; grid-template-columns: repeat(auto-fill,minmax(54px,1fr));
  gap: 6px; max-height: 194px; overflow-y: auto; scrollbar-width: thin; padding: 2px;
}
.java-blocks [data-variant] {
  background: var(--vp-panel-2); padding: 1px; border: 2px solid transparent; cursor: pointer;
  border-radius: var(--vp-radius-md); min-width: 0;
}
.java-blocks [data-variant]:is(:hover,:focus-visible) { border-color: var(--vp-accent); }
.java-blocks [data-variant][aria-pressed=true] { border-color: var(--vp-amber); background: var(--vp-surface-hover); }
.java-blocks [data-variant] img { width: 100%; aspect-ratio: 1; display: block; }
:is(.java-blocks, .java-items) img, .jb-inspector img { image-rendering: pixelated; }
:is(.java-blocks, .java-items) [data-more] { margin-top: 12px; }
.vp-lib-empty:has(.jb-inspector) { min-width: 0; align-items: start; }
.jb-inspector, .jb-states { display: grid; gap: 7px; width: 100%; min-width: 0; }
.jb-inspector .jb-states:empty, .jb-inspector output:empty { display: none; }
.jb-identity { display: flex; align-items: center; gap: 12px; text-align: left; }
.jb-identity > div { display: grid; min-width: 0; gap: 4px; }
.jb-inspector { color: var(--vp-text); font-size: var(--vp-text-sm); }
.jb-inspector img {
  width: 76px; height: 76px; flex-shrink: 0; cursor: grab; padding: 4px;
  border: 1px solid var(--vp-border); background: var(--vp-panel-3);
  border-radius: var(--vp-radius-md);
}
.jb-inspector strong { font-family: var(--vp-font-display); font-size: 18px; }
.jb-inspector code { font-size: var(--vp-text-xs); overflow-wrap: anywhere; color: var(--vp-accent); }
.jb-states label { display: flex; text-align: left; justify-content: space-between; align-items: center; gap: 6px; }
.jb-states .vp-select { width: 56%; min-width: 0; }
.jb-inspector output, :is(.java-blocks, .java-items) output { color: var(--vp-accent); font-size: var(--vp-text-xs); }

.vp-lib-panel {
  flex: 1;
  background: var(--vp-panel-2, #333c6e);
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-md, 18px);
  padding: var(--vp-space-4, 16px);
  display: flex;
  flex-direction: column;
  gap: var(--vp-space-3, 12px);
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--vp-surface-hover, #3d4880) var(--vp-panel-3, #1f2648);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.1), 0 4px 0 var(--vp-ink, #101429);
  box-sizing: border-box;
}

.vp-lib-preview {
  --vp-item-accent: var(--vp-accent, #33d6ff);
  width: 128px;
  height: 128px;
  background: color-mix(in srgb, var(--vp-item-accent) 18%, var(--vp-panel-3, #1f2648));
  border: 3px dashed color-mix(in srgb, var(--vp-item-accent) 80%, var(--vp-ink, #101429));
  border-radius: var(--vp-radius-md, 18px);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease),
              background var(--vp-dur-fast) var(--vp-ease);
}

.vp-lib-preview:hover {
  transform: scale(1.03);
  border-color: var(--vp-amber, #ffd447);
  background: color-mix(in srgb, var(--vp-item-accent) 26%, var(--vp-panel-3, #1f2648));
}

/* ---- Special Card (Calles / Pistas) ---- */
.vp-lib-road-card {
  background: color-mix(in srgb, var(--vp-accent, #33d6ff) 18%, var(--vp-panel-3, #1f2648));
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-md, 18px);
  padding: 12px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16), 0 4px 0 var(--vp-ink, #101429);
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease),
              background var(--vp-dur-fast) var(--vp-ease),
              box-shadow var(--vp-dur-fast) var(--vp-ease);
}

.vp-lib-road-card:hover {
  transform: translateY(-2px);
  background: color-mix(in srgb, var(--vp-accent, #42dcff) 28%, var(--vp-panel-3, #1f2648));
  border-color: var(--vp-amber, #ffda57);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.24), 0 6px 0 var(--vp-ink, #101429);
}

/* ---- Color & Texture Swatches (chunky TOON tiles) ---- */
.vp-lib-swatch {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  border: 2.5px solid var(--vp-ink, #101429);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.28), 0 2.5px 0 var(--vp-ink, #101429);
  cursor: pointer;
  box-sizing: border-box;
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease);
}

.vp-lib-swatch:hover {
  transform: translateY(-2px) scale(1.1);
  border-color: var(--vp-amber, #ffda57);
}

.vp-lib-swatch:active {
  transform: translateY(1px) scale(0.96);
}

#construction-menu .texture-btn {
  width: 100%;
  aspect-ratio: 1;
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-sm, 10px);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16), 0 3px 0 var(--vp-ink, #101429);
  cursor: pointer;
  background-size: cover;
  background-position: center;
  box-sizing: border-box;
  transition: transform var(--vp-dur-fast) var(--vp-ease),
              border-color var(--vp-dur-fast) var(--vp-ease),
              box-shadow var(--vp-dur-fast) var(--vp-ease);
}

#construction-menu .texture-btn:hover {
  transform: translateY(-2px) scale(1.04);
  border-color: var(--vp-amber, #ffda57);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.24), 0 5px 0 var(--vp-ink, #101429);
}

#construction-menu .texture-btn.is-selected {
  border: 3px solid var(--vp-success, #45f0a6);
  box-shadow: 0 0 0 2px var(--vp-ink, #101429), 0 4px 0 var(--vp-ink, #101429);
}

.vp-lib-empty {
  flex: 1;
  display: grid;
  place-items: center;
  color: var(--vp-muted);
  text-align: center;
}
.vp-lib-editor, .vp-lib-controls {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  gap: 10px;
  color: var(--vp-text);
}
.vp-lib-editor { display: none; align-items: center; gap: 15px; }
.vp-lib-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  flex-wrap: wrap;
  border-bottom: 2px solid var(--vp-border);
  padding-bottom: 10px;
  gap: 10px;
}
.vp-lib-title {
  margin: 0;
  flex: 1 1 110px;
  min-width: 0;
  overflow-wrap: anywhere;
  text-align: left;
  font: 800 var(--vp-text-title)/1.2 var(--vp-font-display);
  letter-spacing: .03em;
}
.vp-lib-hint { margin-top: auto; color: var(--vp-muted); font-size: 12px; text-align: center; }

/* ---- Logic / Material Draft Group ---- */
.vp-lib-logic-group {
  width: 100%;
  box-sizing: border-box;
  gap: 8px;
  padding: 12px;
}
.vp-lib-logic-group .vp-config-group-head {
  margin: 0 0 2px;
}
.vp-lib-draft-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-width: 0;
}
.vp-lib-draft-row .vp-field-label {
  flex: 1 1 auto;
  min-width: 0;
  color: var(--vp-text);
  font-size: 13px;
  font-weight: 700;
}
.vp-lib-draft-input {
  width: 104px;
  min-width: 0;
  flex: 0 0 auto;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.vp-lib-draft-input[type="text"] {
  width: 132px;
  text-align: left;
}
.vp-lib-draft-select {
  width: 136px;
  max-width: 56%;
  flex: 0 0 auto;
}
.vp-lib-draft-check {
  width: 100%;
  box-sizing: border-box;
}
`;
