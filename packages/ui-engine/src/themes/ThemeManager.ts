/** Trusted application modules only. Creator UiPacks use the scoped ThemeResolver. */
export interface SystemTheme {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly extends?: string;
  readonly tokens: Readonly<Record<string, string>>;
  readonly styles: string;
}

export function serializeSystemTokens(tokens: SystemTheme["tokens"]): string {
  return ":root {\n" + Object.entries(tokens).map(([key, value]) => `\t${key}: ${value};`).join("\n") + "\n}\n";
}

export class ThemeManager {
  private readonly themes = new Map<string, SystemTheme>();
  private active?: SystemTheme;

  get current(): SystemTheme | undefined { return this.active; }

  register(theme: SystemTheme): void {
    if (!theme || theme.schemaVersion !== 1 || typeof theme.id !== "string" || !/^[a-z][a-z0-9-]*$/.test(theme.id) ||
        typeof theme.name !== "string" || !theme.name.trim() ||
        typeof theme.version !== "string" || !theme.version.trim() || typeof theme.styles !== "string" ||
        !theme.tokens || typeof theme.tokens !== "object" || Array.isArray(theme.tokens)) {
      throw new Error("Invalid system theme");
    }
    if (this.themes.has(theme.id)) throw new Error(`Duplicate system theme: ${theme.id}`);
    // Parents must already be registered and cannot be replaced, so cycles are impossible.
    const parent = theme.extends === undefined ? undefined : this.themes.get(theme.extends);
    if (theme.extends !== undefined && !parent) throw new Error(`Unknown parent: ${theme.extends}`);
    for (const [key, value] of Object.entries(theme.tokens)) {
      if (!/^--vp-[a-zA-Z0-9-]+$/.test(key) || typeof value !== "string" || !value.trim() || /[{};]/.test(value)) {
        throw new Error(`Invalid system token: ${key}`);
      }
    }
    const tokens = Object.freeze({ ...parent?.tokens, ...theme.tokens });
    for (const key of ["--vp-bg", "--vp-text", "--vp-panel", "--vp-accent", "--vp-font"]) {
      if (!(key in tokens)) throw new Error(`Missing system token: ${key}`);
    }
    const styles = parent ? parent.styles + "\n" + theme.styles : theme.styles;
    this.themes.set(theme.id, Object.freeze({ ...theme, tokens, styles }));
  }

  activate(id: string): void {
    const theme = this.themes.get(id);
    if (!theme) throw new Error(`Unknown system theme: ${id}`);
    this.mount(theme);
    this.active = theme;
  }

  ensureMounted(): void {
    if (this.active && typeof document !== "undefined" && !document.getElementById("vp-system-styles")) {
      this.mount(this.active);
    }
  }

  private mount(theme: SystemTheme): void {
    if (typeof document === "undefined" || !document.head) return;
    const css = serializeSystemTokens(theme.tokens) + theme.styles;
    let style = document.getElementById("vp-system-styles");
    if (!style) {
      style = document.createElement("style");
      style.id = "vp-system-styles";
      document.head.appendChild(style);
    }
    style.textContent = css;
    document.documentElement.dataset.vpSystemTheme = theme.id;
  }
}

export const systemThemes = new ThemeManager();
