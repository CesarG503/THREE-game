import type { UIThemePack } from "@viper/ui-engine/core";
import { MINIMAL_HUD_CSS } from "./styles/minimalHudCss";

export const minimalTheme: UIThemePack = {
  id: "minimal",
  label: "Minimal Flat (--vp-*)",
  extends: "vanilla",
  // Inherit system tokens through CSS and vanilla HUD widgets through ThemeResolver.
  styles: MINIMAL_HUD_CSS,
  components: {},
};

export * from "./system";
export { MINIMAL_HUD_CSS };
