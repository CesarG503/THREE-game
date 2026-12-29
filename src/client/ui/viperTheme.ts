import { injectBaseTokens } from "@viper/ui-engine/core";

/** VIPER design tokens and shared classes for death and loading screens. Classes only give defaults: inline template styles still win. */
const THEME_ID = "viper-theme";

export const VIPER_THEME_CSS = `
@font-face { font-family: 'Rajdhani'; font-style: normal; font-weight: 600; font-display: swap; src: url('/fonts/rajdhani-600.woff2') format('woff2'); }
@font-face { font-family: 'Rajdhani'; font-style: normal; font-weight: 700; font-display: swap; src: url('/fonts/rajdhani-700.woff2') format('woff2'); }
@font-face { font-family: 'Inter'; font-style: normal; font-weight: 400; font-display: swap; src: url('/fonts/inter-400.woff2') format('woff2'); }
@font-face { font-family: 'Inter'; font-style: normal; font-weight: 600; font-display: swap; src: url('/fonts/inter-600.woff2') format('woff2'); }
:where(.viper-title) {
	font-family: var(--viper-font-display);
	font-weight: 900;
	letter-spacing: 0.06em;
	text-transform: uppercase;
	color: var(--viper-text);
	paint-order: stroke fill;
	-webkit-text-stroke: 5px var(--vp-ink, #101429);
	filter: drop-shadow(0 4px 0 var(--vp-ink, #101429));
}
:where(.viper-subtitle) {
	font-family: var(--viper-font-ui);
	font-weight: 700;
	letter-spacing: 0.04em;
	color: var(--viper-muted);
}
:where(.viper-stats-card) {
	font-family: var(--viper-font-ui);
	border: 3px solid var(--vp-ink, #101429);
	border-radius: var(--viper-radius-lg);
	background: var(--viper-surface);
	box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16), 0 7px 0 var(--vp-ink, #101429);
}
:where(.viper-btn) {
	font-family: var(--viper-font-display);
	font-weight: 800;
	letter-spacing: 0.06em;
	text-transform: uppercase;
	border: 2.5px solid var(--vp-ink, #101429);
	border-radius: var(--viper-radius-md);
	box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.25), 0 4px 0 var(--vp-ink, #101429);
	transition: transform var(--viper-dur-fast) var(--viper-ease), filter var(--viper-dur-fast) var(--viper-ease), box-shadow var(--viper-dur-fast) var(--viper-ease);
}
:where(.viper-btn--primary) {
	box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.35), 0 5px 0 var(--vp-ink, #101429);
}
.viper-btn:focus-visible {
	outline: 3px solid var(--vp-amber, #ffd447);
	outline-offset: 3px;
}
:where(.viper-logo) {
	filter: drop-shadow(0 4px 0 var(--vp-ink, #101429));
	margin-bottom: var(--viper-space-2);
}
:where(.viper-progress) {
	border: 2.5px solid var(--vp-ink, #101429);
	border-radius: 999px;
	box-shadow: 0 3px 0 var(--vp-ink, #101429);
}
`;

/** Injects the canonical `--vp-*` tokens (with `--viper-*` compat aliases) and shared screen classes once. Safe in tests (fake DOM without head). */
export function ensureViperTheme(): void {
	if (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.head) return;
	injectBaseTokens({ includeCompatAliases: true });
	if (document.getElementById(THEME_ID)) return;
	const style = document.createElement("style");
	style.id = THEME_ID;
	style.textContent = VIPER_THEME_CSS;
	document.head.appendChild(style);
}
