import { systemThemes } from "@viper/ui-engine/core";
import { vanillaSystemTheme } from "@viper/ui-theme-vanilla/system";
import { minimalSystemTheme } from "@viper/ui-theme-minimal/system";
import { SERVICE_THEME } from "./serviceTheme";

systemThemes.register(vanillaSystemTheme);
systemThemes.register(minimalSystemTheme);
systemThemes.activate(SERVICE_THEME);
