import type { SystemTheme } from "@viper/ui-engine/core";
import { VP_MINIMAL_TOKENS } from "./tokens";
import { MINIMAL_SYSTEM_CSS } from "./styles/minimalSystemCss";

export const minimalSystemTheme: SystemTheme = {
  schemaVersion: 1,
  id: "minimal",
  name: "Minimal Flat",
  version: "1.0.0",
  extends: "vanilla",
  tokens: VP_MINIMAL_TOKENS,
  styles: MINIMAL_SYSTEM_CSS,
};

export { VP_MINIMAL_TOKENS, MINIMAL_SYSTEM_CSS };
