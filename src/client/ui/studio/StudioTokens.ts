import { injectBaseTokens } from "@viper/ui-engine/core";

/**
 * VIPER STUDIO PREMIUM — Design Tokens System
 * Backed by the canonical `--vp-*` CSS custom properties from `@viper/ui-engine`.
 * Keeps the existing JS object shape so all Studio editors adopt `--vp-*` automatically.
 */
injectBaseTokens();

export const StudioTokens = {
	// Surfaces & Elevations
	colors: {
		surfaceBase: "var(--vp-bg, #1b2140)",
		surface1: "var(--vp-panel, #283059)",
		surface2: "var(--vp-panel-2, #333c6e)",
		surface3: "var(--vp-surface-hover, #3d4880)",
		surfaceActive: "var(--vp-surface-active, #495694)",

		// Borders & Dividers
		borderSubtle: "var(--vp-border-subtle, rgba(16, 20, 41, 0.65))",
		borderNormal: "var(--vp-border-normal, #101429)",
		borderStrong: "var(--vp-border-hover, #ffd447)",
		borderFocus: "var(--vp-border-focus, #ffd447)",

		// Typography
		textPrimary: "var(--vp-text, #fffdf5)",
		textSecondary: "var(--vp-muted, #c9d2f5)",
		textMuted: "var(--vp-subtle, #96a4db)",
		textDisabled: "var(--vp-text-disabled, #6673a8)",

		// Accent & Branding (Friendly Toon Sky Core)
		accent: "var(--vp-accent, #33d6ff)",
		accentHover: "var(--vp-accent-hover, #6ee4ff)",
		accentMuted: "var(--vp-accent-muted, rgba(51, 214, 255, 0.22))",
		accentBorder: "var(--vp-accent-border, #101429)",

		// State & Feedback Colors
		success: "var(--vp-success, #38e59b)",
		successBg: "var(--vp-success-bg, rgba(56, 229, 155, 0.22))",
		warning: "var(--vp-warning, #ffd447)",
		warningBg: "var(--vp-warning-bg, rgba(255, 212, 71, 0.24))",
		danger: "var(--vp-danger, #ff5c72)",
		dangerBg: "var(--vp-danger-bg, rgba(255, 92, 114, 0.24))",
		info: "var(--vp-info, #6b8eff)",
	},

	// Dimensions & Controls
	spacing: {
		xs: "var(--vp-space-1, 4px)",
		sm: "var(--vp-space-2, 8px)",
		md: "var(--vp-space-3, 12px)",
		lg: "var(--vp-space-4, 16px)",
		xl: "var(--vp-space-5, 24px)",
	},

	radii: {
		xs: "var(--vp-radius-xs, 6px)",
		sm: "var(--vp-radius-sm, 10px)",
		md: "var(--vp-radius, 14px)",
		lg: "var(--vp-radius-md, 18px)",
		pill: "var(--vp-radius-pill, 9999px)",
	},

	typography: {
		fontFamily: "var(--vp-font, 'Fredoka', 'Nunito', 'Inter', system-ui, sans-serif)",
		fontMono: "var(--vp-font-mono, 'JetBrains Mono', 'Fira Code', Consolas, monospace)",
		sizeXs: "var(--vp-text-xs, 10px)",
		sizeSm: "var(--vp-text-sm, 11px)",
		sizeMd: "var(--vp-text-md, 12px)",
		sizeLg: "var(--vp-text-lg, 13.5px)",
		sizeXl: "var(--vp-text-xl, 15.5px)",
		sizeTitle: "var(--vp-text-title, 19px)",
		weightNormal: 500,
		weightMedium: 600,
		weightSemiBold: 700,
		weightBold: 800,
	},

	shadows: {
		subtle: "var(--vp-shadow-subtle, 0 2px 0 #101429)",
		card: "var(--vp-shadow-card, 0 5px 0 #101429)",
		dropdown: "var(--vp-shadow-dropdown, 0 8px 0 #101429)",
		accentGlow: "var(--vp-shadow-accent, 0 4px 0 #101429)",
	},

	transitions: {
		fast: "all var(--vp-dur-fast, 140ms) var(--vp-ease, cubic-bezier(0.34, 1.56, 0.64, 1))",
		standard: "all var(--vp-dur-base, 240ms) var(--vp-ease, cubic-bezier(0.34, 1.56, 0.64, 1))",
	},
};
