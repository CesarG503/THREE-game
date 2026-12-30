import { systemThemes } from "@viper/ui-engine/core";
import { vanillaSystemTheme } from "./system";

// Load before any screen or Studio module evaluates its styles.
if (!systemThemes.current) {
  systemThemes.register(vanillaSystemTheme);
  systemThemes.activate(vanillaSystemTheme.id);
}
