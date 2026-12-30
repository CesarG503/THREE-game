/**
 * Scoped HUD stylesheet for the `minimal` theme pack extending `vanilla`.
 * Removes diagonal moving stripes, gloss highlights, heavy `-webkit-text-stroke`
 * outlines, and comic drop-shadows while preserving layout, sizing, and motion.
 */
export const MINIMAL_HUD_CSS = `
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-meter-track {
  border: 1px solid var(--vp-border, #2c3240);
  background: var(--vp-panel-3, #14171e);
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-meter-track::after {
  display: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-meter-fill {
  background-image: none;
  background-color: var(--vp-color-start, var(--vp-accent));
  animation: none;
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-meter-text {
  font-weight: 600;
  -webkit-text-stroke: 0;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-meter-circle,
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-meter-hearts,
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-meter-simple {
  filter: none;
  -webkit-text-stroke: 0;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-meter-circle-bg {
  stroke: var(--vp-border, #2c3240);
  stroke-width: 10;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-meter-circle-fill {
  stroke-width: 8;
}

/* ---- Hotbar ---- */
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-hotbar {
  border: 1px solid var(--vp-border, #2c3240);
  border-radius: var(--vp-radius-md, 8px);
  background: color-mix(in srgb, var(--vp-panel, #181b22) 92%, transparent);
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-hotbar-slot {
  border: 1px solid var(--vp-border, #2c3240);
  border-radius: var(--vp-radius, 6px);
  background: var(--vp-panel-3, #14171e);
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-hotbar-slot:hover {
  transform: none;
  background: var(--vp-panel-2, #20242d);
  border-color: var(--vp-border-hover, #5b667e);
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-hotbar-slot.is-active {
  transform: none;
  background: color-mix(in srgb, var(--vp-accent) 22%, var(--vp-panel-2));
  border: 1.5px solid var(--vp-accent);
  color: var(--vp-text);
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-hotbar-slot-num {
  border: 0;
  border-radius: var(--vp-radius-xs, 2px);
  background: color-mix(in srgb, var(--vp-panel-2) 90%, transparent);
  color: var(--vp-muted);
  font-weight: 600;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-hotbar-slot.is-active .vp-hotbar-slot-num {
  background: var(--vp-accent);
  color: var(--vp-ink);
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-hotbar-slot-icon {
  filter: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-hotbar-slot-count {
  border-radius: var(--vp-radius-xs, 2px);
  background: var(--vp-bg, #111318);
  color: var(--vp-text);
  font-weight: 600;
}

/* ---- Timer & Counter ---- */
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-timer--style1,
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-timer--style3 {
  border: 1px solid var(--vp-border, #2c3240);
  border-radius: var(--vp-radius-md, 8px);
  background: var(--vp-panel, #181b22);
  color: var(--vp-text);
  font-weight: 600;
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-timer--style2 {
  -webkit-text-stroke: 0;
  filter: none;
  font-weight: 700;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.55);
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-counter {
  border: 1px solid var(--vp-border, #2c3240);
  border-radius: var(--vp-radius-md, 8px);
  background: var(--vp-panel, #181b22);
  -webkit-text-stroke: 0;
  font-weight: 600;
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-counter-icon {
  filter: none;
}

/* ---- Prompts ---- */
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-prompt--pill,
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-prompt-caption {
  border: 1px solid var(--vp-border, #2c3240);
  border-radius: var(--vp-radius-md, 8px);
  background: var(--vp-panel, #181b22);
  font-weight: 500;
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-prompt-key {
  border: 1px solid var(--vp-border-normal, #343b4b);
  border-radius: var(--vp-radius-sm, 4px);
  background: var(--vp-accent);
  color: var(--vp-ink);
  font-weight: 600;
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-prompt-ring {
  filter: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-prompt-ring-bg {
  stroke: var(--vp-border, #2c3240);
  stroke-width: 4;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-prompt-ring-fill {
  stroke-width: 4;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-prompt-ring-key {
  -webkit-text-stroke: 0;
  font-weight: 700;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-prompt-bar-track {
  border: 1px solid var(--vp-border, #2c3240);
  box-shadow: none;
}

/* ---- Floating Text, Stunt Banner & Territory ---- */
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-floating-item {
  -webkit-text-stroke: 0;
  filter: none;
  font-weight: 700;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.55);
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-stunt-banner {
  background: var(--vp-panel);
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-lg);
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-stunt-chip {
  border: 1px solid var(--vp-border);
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-stunt-chip--combo {
  background: var(--vp-accent);
  transform: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-stunt-score {
  -webkit-text-stroke: 0;
  filter: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-territory {
  filter: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-territory-glass {
  border: 1px solid var(--vp-border, #2c3240);
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-territory-glass::before,
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-territory-glass::after {
  display: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-territory-caption,
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-territory-team span,
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-territory-team strong,
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .vp-territory-team small {
  -webkit-text-stroke: 0;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
}

/* ---- Mobile Touch Controls ---- */
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .viper-touch-controls button {
  border: 1px solid var(--vp-border, #2c3240);
  border-radius: var(--vp-radius, 6px);
  font-weight: 500;
  box-shadow: none;
}
:where([data-ui-theme="minimal"], [data-ui-themes~="minimal"]) .viper-touch-controls button:active {
  transform: none;
  box-shadow: none;
}
`;
