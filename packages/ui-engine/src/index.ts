// Legacy entry. New packages depend on /core to avoid a circular dependency.
export * from "./core";
export * from "@viper/ui-components";
export { VP_VANILLA_TOKENS, VP_SYSTEM_CSS } from "@viper/ui-theme-vanilla/system";
import "@viper/ui-theme-vanilla/install";
import { serializeSystemTokens } from "./themes/ThemeManager";
import { vanillaSystemTheme } from "@viper/ui-theme-vanilla/system";

export const VP_BASE_TOKENS_CSS = serializeSystemTokens(vanillaSystemTheme.tokens);
