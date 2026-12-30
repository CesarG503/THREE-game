import type { UIComponentDefinition, UIThemePack } from "../types/index";

export const DEFAULT_THEME_ID = "vanilla";

/**
 * Resolves component definitions and tokens with inheritance and fallback:
 *   1. Explicit runtime override (`registerOverride`)
 *   2. Active theme (`activeThemeId`)
 *   3. Parent theme chain (`theme.extends`)
 *   4. Base `"vanilla"` theme
 */
export class ThemeResolver {
  private readonly themes = new Map<string, UIThemePack>();
  private readonly overrides = new Map<string, UIComponentDefinition<any, any>>();
  private activeThemeId: string = DEFAULT_THEME_ID;

  registerTheme(theme: UIThemePack): void {
    this.themes.set(theme.id, theme);
  }

  getTheme(id: string): UIThemePack | undefined {
    return this.themes.get(id);
  }

  listThemes(): UIThemePack[] {
    return Array.from(this.themes.values());
  }

  getActiveThemeId(): string {
    return this.activeThemeId;
  }

  setActiveTheme(themeId: string): boolean {
    if (!this.themes.has(themeId)) {
      return false;
    }
    this.activeThemeId = themeId;
    return true;
  }

  registerOverride<TState, TProps extends Record<string, unknown>>(
    type: string,
    definition: UIComponentDefinition<TState, TProps>,
  ): void {
    this.overrides.set(type, definition);
  }

  clearOverride(type: string): void {
    this.overrides.delete(type);
  }

  clearAllOverrides(): void {
    this.overrides.clear();
  }

  /** Returns the inheritance chain ordered from child (active) to root (vanilla). */
  getThemeChain(themeId: string = this.activeThemeId): UIThemePack[] {
    const chain: UIThemePack[] = [];
    const visited = new Set<string>();
    let currentId: string | undefined = themeId;

    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const theme = this.themes.get(currentId);
      if (!theme) break;
      chain.push(theme);
      currentId =
        theme.extends ?? (theme.id !== DEFAULT_THEME_ID ? DEFAULT_THEME_ID : undefined);
    }

    if (!visited.has(DEFAULT_THEME_ID)) {
      const vanilla = this.themes.get(DEFAULT_THEME_ID);
      if (vanilla) chain.push(vanilla);
    }

    return chain;
  }

  resolveTokens(themeId: string = this.activeThemeId): Record<string, string> {
    const merged: Record<string, string> = {};
    const chain = this.getThemeChain(themeId).reverse();
    for (const theme of chain) {
      if (theme.tokens) Object.assign(merged, theme.tokens);
    }
    return merged;
  }

  resolveStyles(themeId: string = this.activeThemeId): Array<{ id: string; css: string }> {
    const chain = this.getThemeChain(themeId).reverse();
    const styles: Array<{ id: string; css: string }> = [];
    for (const theme of chain) {
      if (theme.styles) styles.push({ id: theme.id, css: theme.styles });
    }
    return styles;
  }

  resolveComponent<TState = unknown, TProps extends Record<string, unknown> = Record<string, unknown>>(
    type: string,
    themeId: string = this.activeThemeId,
  ): UIComponentDefinition<TState, TProps> | undefined {
    const override = this.overrides.get(type);
    if (override) return override;

    for (const theme of this.getThemeChain(themeId)) {
      const def = theme.components[type];
      if (def) return def;
    }

    return undefined;
  }

  listAvailableComponentTypes(themeId: string = this.activeThemeId): string[] {
    const types = new Set<string>(this.overrides.keys());
    for (const theme of this.getThemeChain(themeId)) {
      for (const type of Object.keys(theme.components)) {
        types.add(type);
      }
    }
    return Array.from(types);
  }
}
