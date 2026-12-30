import { injectVpSystemStyles } from "@viper/ui-components";

/**
 * Lobby shell and platform styles live inside the active SystemTheme
 * (`LOBBY_SHELL_CSS` / `PLATFORM_CSS` / `DISCOVER_CSS` / `SOCIAL_CSS` / `CREATOR_CSS`)
 * so switching global themes updates every Lobby surface, button, shadow, and hover rule.
 */
export function injectPlatformStyles() {
	injectVpSystemStyles();
}
