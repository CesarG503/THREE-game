/**
 * Canonical vanilla design tokens using the `--vp-*` prefix.
 * Styled with a friendly, tactile **Toon / Cartoon** aesthetic:
 * cozy indigo-berry surfaces (keeping readability for in-progress unified panels),
 * crisp dark-ink outlines, chunky offset shadows, glossy highlights, candy accents,
 * plump rounded radii, and bouncy spring motion.
 */
export const VP_VANILLA_TOKENS: Readonly<Record<string, string>> = {
  // Surfaces & backgrounds (cozy vibrant twilight-berry, friendly & high contrast)
  "--vp-bg": "#1b2140",
  "--vp-panel": "#283059",
  "--vp-panel-2": "#333c6e",
  "--vp-panel-3": "#1f2648",
  "--vp-surface": "rgba(40, 48, 89, 0.96)",
  "--vp-surface-hover": "#3d4880",
  "--vp-surface-active": "#495694",

  // Cartoon ink & borders
  "--vp-ink": "#101429",
  "--vp-gloss": "rgba(255, 255, 255, 0.22)",
  "--vp-border": "#101429",
  "--vp-border-subtle": "rgba(16, 20, 41, 0.65)",
  "--vp-border-normal": "#101429",
  "--vp-border-hover": "#ffd447",
  "--vp-border-strong": "#101429",
  "--vp-border-focus": "#ffd447",

  // Text (warm cream-white for friendly contrast)
  "--vp-text": "#fffdf5",
  "--vp-muted": "#c9d2f5",
  "--vp-subtle": "#96a4db",
  "--vp-text-disabled": "#6673a8",

  // Candy / Toy palette (lifted for clear separation on indigo-berry panels)
  "--vp-cyan": "#42dcff",
  "--vp-green": "#45f0a6",
  "--vp-purple": "#b592ff",
  "--vp-magenta": "#ff82c1",
  "--vp-red": "#ff7084",
  "--vp-amber": "#ffda57",
  "--vp-indigo": "#8aa6ff",

  // Semantic aliases
  "--vp-accent": "#42dcff",
  "--vp-accent-hover": "#7ee8ff",
  "--vp-accent-muted": "rgba(66, 220, 255, 0.24)",
  "--vp-accent-border": "#101429",
  "--vp-success": "#45f0a6",
  "--vp-success-bg": "rgba(69, 240, 166, 0.24)",
  "--vp-warning": "#ffda57",
  "--vp-warning-bg": "rgba(255, 218, 87, 0.26)",
  "--vp-danger": "#ff7084",
  "--vp-danger-bg": "rgba(255, 112, 132, 0.26)",
  "--vp-info": "#8aa6ff",

  // Typography (plump, friendly rounded stack with offline Inter/Rajdhani fallback)
  "--vp-font":
    '"Fredoka", "Nunito", "Varela Round", "Arial Rounded MT Bold", "Segoe UI Rounded", ui-rounded, "Inter", "Segoe UI", system-ui, -apple-system, sans-serif',
  "--vp-font-display":
    '"Fredoka", "Baloo 2", "Arial Rounded MT Bold", "Segoe UI Rounded", ui-rounded, "Nunito", "Rajdhani", "Inter", system-ui, sans-serif',
  "--vp-font-mono":
    '"JetBrains Mono", "Fira Code", Consolas, "Courier New", monospace',
  "--vp-text-xs": "10px",
  "--vp-text-sm": "11px",
  "--vp-text-md": "12px",
  "--vp-text-lg": "13.5px",
  "--vp-text-xl": "15.5px",
  "--vp-text-title": "19px",

  // Spacing scale
  "--vp-space-1": "4px",
  "--vp-space-2": "8px",
  "--vp-space-3": "12px",
  "--vp-space-4": "16px",
  "--vp-space-5": "24px",
  "--vp-space-6": "32px",

  // Plump cartoon radii
  "--vp-radius-xs": "6px",
  "--vp-radius-sm": "10px",
  "--vp-radius": "14px",
  "--vp-radius-md": "18px",
  "--vp-radius-lg": "22px",
  "--vp-radius-pill": "9999px",

  // Hard comic elevation, minimal blur & bouncy spring motion
  "--vp-blur": "4px",
  "--vp-shadow-subtle": "0 2px 0 #101429",
  "--vp-shadow-card": "0 5px 0 #101429",
  "--vp-shadow-dropdown": "0 8px 0 #101429, 0 18px 36px rgba(10, 12, 26, 0.45)",
  "--vp-shadow-accent": "0 4px 0 #101429, 0 0 0 2px color-mix(in srgb, var(--vp-accent) 45%, transparent)",
  "--vp-glow": "0 4px 0 #101429, 0 0 0 3px color-mix(in srgb, var(--vp-accent) 45%, transparent)",
  "--vp-ease": "cubic-bezier(0.34, 1.56, 0.64, 1)",
  "--vp-dur-fast": "140ms",
  "--vp-dur-base": "240ms",
};
