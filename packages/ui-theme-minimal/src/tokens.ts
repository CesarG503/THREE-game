/**
 * Minimalist & flat design token overrides derived from `VP_VANILLA_TOKENS`.
 * Keeps the same `--vp-*` semantic contract while replacing the playful Toon
 * aesthetic with neutral charcoal surfaces, subtle 1px hairlines, restrained
 * accents, crisp neo-grotesque typography, tight radii, and flat elevation.
 *
 * Note: `--vp-ink` stays very dark (`#111318`) because vanilla rules reuse it
 * as the foreground color on bright accent/primary/success controls and badges.
 * Structural borders are overridden to `--vp-border` in `minimalSystemCss.ts`.
 */
export const VP_MINIMAL_TOKENS: Readonly<Record<string, string>> = {
  // Neutral slate/charcoal surfaces
  "--vp-bg": "#111318",
  "--vp-panel": "#181b22",
  "--vp-panel-2": "#20242d",
  "--vp-panel-3": "#14171e",
  "--vp-surface": "rgba(24, 27, 34, 0.96)",
  "--vp-surface-hover": "#282d38",
  "--vp-surface-active": "#323846",

  // Flat hairline borders (no gloss highlight)
  "--vp-ink": "#111318",
  "--vp-gloss": "transparent",
  "--vp-border": "#2c3240",
  "--vp-border-subtle": "rgba(255, 255, 255, 0.08)",
  "--vp-border-normal": "#343b4b",
  "--vp-border-hover": "#5b667e",
  "--vp-border-strong": "#434c60",
  "--vp-border-focus": "#5ea0ff",

  // Crisp neutral text
  "--vp-text": "#f1f3f7",
  "--vp-muted": "#9aa3b5",
  "--vp-subtle": "#747e94",
  "--vp-text-disabled": "#555e70",

  // Restrained semantic palette (calm saturation, preserved meaning)
  "--vp-cyan": "#56b6e8",
  "--vp-green": "#4cc38a",
  "--vp-purple": "#9e8cfc",
  "--vp-magenta": "#e07ab2",
  "--vp-red": "#e56b6f",
  "--vp-amber": "#e6be5c",
  "--vp-indigo": "#7c9cf5",

  // Semantic aliases
  "--vp-accent": "#5ea0ff",
  "--vp-accent-hover": "#7bb4ff",
  "--vp-accent-muted": "rgba(94, 160, 255, 0.16)",
  "--vp-accent-border": "#5ea0ff",
  "--vp-success": "#4cc38a",
  "--vp-success-bg": "rgba(76, 195, 138, 0.14)",
  "--vp-warning": "#e6be5c",
  "--vp-warning-bg": "rgba(230, 190, 92, 0.14)",
  "--vp-danger": "#e56b6f",
  "--vp-danger-bg": "rgba(229, 107, 111, 0.14)",
  "--vp-info": "#7c9cf5",

  // Clean geometric sans typography
  "--vp-font":
    '"Inter", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
  "--vp-font-display":
    '"Inter", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
  "--vp-font-mono":
    '"JetBrains Mono", "Fira Code", ui-monospace, Consolas, "Courier New", monospace',

  // Tight flat radii
  "--vp-radius-xs": "2px",
  "--vp-radius-sm": "4px",
  "--vp-radius": "6px",
  "--vp-radius-md": "8px",
  "--vp-radius-lg": "10px",
  "--vp-radius-pill": "9999px",

  // Flat elevation & crisp non-bouncy motion
  "--vp-blur": "0px",
  "--vp-shadow-subtle": "none",
  "--vp-shadow-card": "none",
  "--vp-shadow-dropdown": "0 8px 24px rgba(0, 0, 0, 0.36)",
  "--vp-shadow-accent": "0 0 0 1px var(--vp-accent)",
  "--vp-glow": "0 0 0 2px color-mix(in srgb, var(--vp-accent) 45%, transparent)",
  "--vp-ease": "cubic-bezier(0.2, 0, 0, 1)",
  "--vp-dur-fast": "120ms",
  "--vp-dur-base": "180ms",
};
