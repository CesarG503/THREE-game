import type { UIThemePack } from "@viper/ui-engine/core";
import { hudComponents } from "@viper/ui-hud";
import { VANILLA_THEME_CSS } from "./styles/vanillaThemeCss";

export const vanillaTheme: UIThemePack = {
  id: "vanilla",
  label: "Vanilla Toon (--vp-*)",
  // Inherit system tokens through CSS. Only creator overrides belong on HUDStage.
  styles: VANILLA_THEME_CSS,
  components: hudComponents,
};

export * from "./system";
export { VANILLA_THEME_CSS };
// Compatibility for existing widget consumers.
export * from "@viper/ui-hud";
