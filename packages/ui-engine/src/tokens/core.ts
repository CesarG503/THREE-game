import { systemThemes } from "../themes/ThemeManager";
const ALIAS_STYLE_ID = "vp-ui-engine-compat-aliases";
const THEME_STYLE_PREFIX = "vp-ui-theme-style-";

/**
 * Optional compatibility layer mapping legacy `--viper-*` tokens to `--vp-*`
 * so death/loading screens keep working seamlessly during gradual migration.
 */
export const VP_COMPAT_ALIASES_CSS = `:root {
\t--viper-accent: var(--vp-accent);
\t--viper-bg: var(--vp-bg);
\t--viper-surface: var(--vp-surface);
\t--viper-text: var(--vp-text);
\t--viper-muted: var(--vp-muted);
\t--viper-danger: var(--vp-danger);
\t--viper-font-display: var(--vp-font-display);
\t--viper-font-ui: var(--vp-font);
\t--viper-font-mono: var(--vp-font-mono);
\t--viper-space-1: var(--vp-space-1);
\t--viper-space-2: var(--vp-space-2);
\t--viper-space-3: var(--vp-space-3);
\t--viper-space-4: var(--vp-space-4);
\t--viper-space-5: var(--vp-space-5);
\t--viper-space-6: var(--vp-space-6);
\t--viper-radius-sm: var(--vp-radius-sm);
\t--viper-radius-md: var(--vp-radius-md);
\t--viper-radius-lg: var(--vp-radius-lg);
\t--viper-glow: var(--vp-glow);
\t--viper-blur: var(--vp-blur);
\t--viper-ease: var(--vp-ease);
\t--viper-dur-fast: var(--vp-dur-fast);
\t--viper-dur-base: var(--vp-dur-base);
}
`;

export interface InjectBaseTokensOptions {
  /** Also map `--viper-*` aliases onto `--vp-*`. Defaults to false. */
  includeCompatAliases?: boolean;
}

export function injectBaseTokens(options: InjectBaseTokensOptions = {}): void {
  if (typeof document === "undefined" || !document.head) return;

  systemThemes.ensureMounted();

  if (options.includeCompatAliases && !document.getElementById(ALIAS_STYLE_ID)) {
    const aliasStyle = document.createElement("style");
    aliasStyle.id = ALIAS_STYLE_ID;
    aliasStyle.textContent = VP_COMPAT_ALIASES_CSS;
    document.head.appendChild(aliasStyle);
  }
}

export function applyThemeTokens(
  target: HTMLElement,
  tokens: Readonly<Record<string, string>> | undefined,
): void {
  if (!tokens) return;
  for (const [key, value] of Object.entries(tokens)) {
    target.style.setProperty(key, value);
  }
}

export function clearThemeTokens(
  target: HTMLElement,
  keys: Iterable<string>,
): void {
  for (const key of keys) {
    target.style.removeProperty(key);
  }
}

export function injectThemeStyles(themeId: string, css: string | undefined): void {
  if (!css || typeof document === "undefined" || !document.head) return;
  const id = `${THEME_STYLE_PREFIX}${themeId}`;
  const existing = document.getElementById(id);
  if (existing) {
    if (existing.textContent !== css) existing.textContent = css;
    return;
  }
  const style = document.createElement("style");
  style.id = id;
  style.dataset.uiTheme = themeId;
  style.textContent = css;
  document.head.appendChild(style);
}
