import "@viper/ui-theme-vanilla/install";
import { systemThemes } from "@viper/ui-engine/core";
import { minimalSystemTheme } from "./system";

let registered = false;

/**
 * Registers the `minimal` derived theme once after `vanilla` is available.
 * Does not override the currently active theme so `vanilla` stays the default
 * until explicitly activated via `systemThemes.activate("minimal")`.
 */
export function registerMinimalSystemTheme(): void {
  if (registered) return;
  try {
    systemThemes.register(minimalSystemTheme);
  } catch (err) {
    if (!(err instanceof Error) || !err.message.includes("Duplicate system theme: minimal")) {
      throw err;
    }
  }
  registered = true;
}

registerMinimalSystemTheme();
