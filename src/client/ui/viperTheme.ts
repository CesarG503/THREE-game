/** VIPER design tokens and shared classes for death and loading screens. Classes only give defaults: inline template styles still win. */
const THEME_ID = "viper-theme";

export const VIPER_THEME_CSS = `
@font-face { font-family: 'Rajdhani'; font-style: normal; font-weight: 600; font-display: swap; src: url('/fonts/rajdhani-600.woff2') format('woff2'); }
@font-face { font-family: 'Rajdhani'; font-style: normal; font-weight: 700; font-display: swap; src: url('/fonts/rajdhani-700.woff2') format('woff2'); }
@font-face { font-family: 'Inter'; font-style: normal; font-weight: 400; font-display: swap; src: url('/fonts/inter-400.woff2') format('woff2'); }
@font-face { font-family: 'Inter'; font-style: normal; font-weight: 600; font-display: swap; src: url('/fonts/inter-600.woff2') format('woff2'); }
:root {
	--viper-accent: #00d2ff;
	--viper-bg: #090b0e;
	--viper-surface: rgba(8, 13, 22, 0.88);
	--viper-text: #f1f5f9;
	--viper-muted: rgba(241, 245, 249, 0.65);
	--viper-danger: #ff3b47;
	--viper-font-display: 'Rajdhani', 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
	--viper-font-ui: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
	--viper-font-mono: 'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace;
	--viper-space-1: 4px;
	--viper-space-2: 8px;
	--viper-space-3: 12px;
	--viper-space-4: 16px;
	--viper-space-5: 24px;
	--viper-space-6: 32px;
	--viper-radius-sm: 6px;
	--viper-radius-md: 10px;
	--viper-radius-lg: 14px;
	--viper-glow: 0 0 24px color-mix(in srgb, var(--viper-accent) 35%, transparent);
	--viper-blur: 10px;
	--viper-ease: cubic-bezier(0.22, 1, 0.36, 1);
	--viper-dur-fast: 150ms;
	--viper-dur-base: 250ms;
}
:where(.viper-title) {
	font-family: var(--viper-font-display);
	font-weight: 700;
	letter-spacing: 0.12em;
	text-transform: uppercase;
	color: var(--viper-text);
	text-shadow: 0 2px 14px rgba(0, 0, 0, 0.75), var(--viper-glow);
}
:where(.viper-subtitle) {
	font-family: var(--viper-font-ui);
	font-weight: 600;
	letter-spacing: 0.08em;
	color: var(--viper-muted);
}
:where(.viper-stats-card) {
	font-family: var(--viper-font-ui);
	border-radius: var(--viper-radius-lg);
	background: var(--viper-surface);
	backdrop-filter: blur(var(--viper-blur));
	box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45), var(--viper-glow);
}
:where(.viper-btn) {
	font-family: var(--viper-font-display);
	font-weight: 700;
	letter-spacing: 0.14em;
	text-transform: uppercase;
	border-radius: var(--viper-radius-md);
	transition: transform var(--viper-dur-fast) var(--viper-ease), filter var(--viper-dur-fast) var(--viper-ease), box-shadow var(--viper-dur-base) var(--viper-ease);
}
:where(.viper-btn--primary) {
	box-shadow: var(--viper-glow);
}
.viper-btn:focus-visible {
	outline: 2px solid var(--viper-accent);
	outline-offset: 3px;
}
:where(.viper-logo) {
	filter: drop-shadow(0 0 18px color-mix(in srgb, var(--viper-accent) 45%, transparent)) drop-shadow(0 2px 6px rgba(0, 0, 0, 0.6));
	margin-bottom: var(--viper-space-2);
}
:where(.viper-progress) {
	border-radius: 999px;
	box-shadow: var(--viper-glow);
}
`;

/** Injects the VIPER theme once. Safe in tests (fake DOM without head). */
export function ensureViperTheme(): void {
	if (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.head) return;
	if (document.getElementById(THEME_ID)) return;
	const style = document.createElement("style");
	style.id = THEME_ID;
	style.textContent = VIPER_THEME_CSS;
	document.head.appendChild(style);
}
