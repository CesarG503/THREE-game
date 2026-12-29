import { injectVpSystemStyles } from "@viper/ui-components";

const STYLE_ID = "viperio-platform-styles";

export function injectPlatformStyles() {
	injectVpSystemStyles();
	if (document.getElementById(STYLE_ID)) return;

	const style = document.createElement("style");
	style.id = STYLE_ID;
	style.textContent = `
		.vp-shell,
		.vp-shell * {
			box-sizing: border-box;
		}

		.vp-shell {
			position: fixed;
			inset: 0;
			display: grid;
			grid-template-columns: 260px minmax(0, 1fr);
			background:
				radial-gradient(circle, rgba(255, 255, 255, 0.06) 1.5px, transparent 1.5px),
				radial-gradient(circle at 84% 12%, color-mix(in srgb, var(--vp-magenta) 26%, transparent), transparent 36%),
				radial-gradient(circle at 12% 82%, color-mix(in srgb, var(--vp-cyan) 22%, transparent), transparent 32%),
				var(--vp-bg);
			background-size: 26px 26px, 100% 100%, 100% 100%, 100% 100%;
			color: var(--vp-text);
			font-family: var(--vp-font);
			z-index: 3000;
			overflow: hidden;
		}

		.vp-sidebar {
			border-right: 3px solid var(--vp-ink, #101429);
			background: var(--vp-panel);
			box-shadow: 4px 0 0 rgba(16, 20, 41, 0.28);
			padding: 24px 16px;
			display: flex;
			flex-direction: column;
			min-height: 0;
			overflow-y: auto;
			overflow-x: hidden;
			scrollbar-gutter: stable;
		}

		.vp-sidebar::-webkit-scrollbar,
		.vp-content::-webkit-scrollbar {
			width: 10px;
		}

		.vp-sidebar::-webkit-scrollbar-thumb,
		.vp-content::-webkit-scrollbar-thumb {
			background: var(--vp-surface-hover);
			border: 2px solid var(--vp-ink, #101429);
			border-radius: 999px;
		}

		.vp-brand {
			display: flex;
			align-items: center;
			gap: 12px;
			font-family: var(--vp-font-display);
			font-size: 28px;
			font-weight: 900;
			letter-spacing: 0.01em;
			text-shadow: 0 3px 0 var(--vp-ink, #101429);
			margin: 0 10px 32px;
			flex: 0 0 auto;
		}

		.vp-brand-mark {
			width: 40px;
			height: 32px;
			border-radius: 999px;
			display: inline-grid;
			place-items: center;
			background: linear-gradient(180deg, var(--vp-accent-hover), var(--vp-cyan));
			border: 2.5px solid var(--vp-ink, #101429);
			box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.55), 0 3px 0 var(--vp-ink, #101429);
			color: var(--vp-ink, #101429);
			flex: 0 0 auto;
		}

		.vp-shell .vp-icon,
		.vp-shell .vp-nav-icon,
		.vp-shell .vp-brand-icon {
			display: inline-block;
			width: 1.15em;
			height: 1.15em;
			font-size: 18px;
			line-height: 1;
			flex: 0 0 auto;
		}

		.vp-brand-icon {
			font-size: 22px;
		}

		.vp-nav {
			display: flex;
			flex-direction: column;
			gap: 4px;
			flex: 0 0 auto;
		}

		.vp-nav-secondary {
			margin-top: auto;
			padding-top: 18px;
			border-top: 2px solid color-mix(in srgb, var(--vp-ink) 60%, transparent);
		}

		.vp-nav-group-label {
			padding: 0 12px 6px;
			font-family: var(--vp-font-display);
			font-size: 11px;
			font-weight: 900;
			letter-spacing: 0.08em;
			text-transform: uppercase;
			color: var(--vp-muted);
		}

		.vp-nav-btn {
			width: 100%;
			height: 44px;
			border: 2.5px solid transparent;
			background: transparent;
			color: var(--vp-muted);
			border-radius: var(--vp-radius);
			padding: 0 12px;
			display: flex;
			align-items: center;
			gap: 10px;
			font-family: var(--vp-font-display);
			font-size: 14.5px;
			font-weight: 800;
			cursor: pointer;
			text-align: left;
			transition: transform var(--vp-dur-fast) var(--vp-ease),
						background var(--vp-dur-fast) var(--vp-ease),
						border-color var(--vp-dur-fast) var(--vp-ease),
						box-shadow var(--vp-dur-fast) var(--vp-ease);
		}

		.vp-nav-btn:hover {
			background: var(--vp-panel-2);
			border-color: var(--vp-ink, #101429);
			box-shadow: 0 3px 0 var(--vp-ink, #101429);
			transform: translateY(-1px);
			color: var(--vp-text);
		}

		.vp-nav-btn.is-active {
			background: linear-gradient(180deg, color-mix(in srgb, var(--vp-purple) 84%, var(--vp-text)), var(--vp-purple));
			border-color: var(--vp-ink, #101429);
			box-shadow: inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 35%, transparent), 0 3px 0 var(--vp-ink, #101429);
			color: var(--vp-text);
			text-shadow: 0 1.5px 0 var(--vp-ink, #101429);
		}

		.vp-nav-btn.is-active:not(.is-create) .vp-nav-icon,
		.vp-nav-btn.is-active:not(.is-create) .vp-icon {
			color: var(--vp-text);
			filter: drop-shadow(0 1.5px 0 var(--vp-ink, #101429));
		}

		.vp-nav-btn.is-create {
			background: linear-gradient(180deg, var(--vp-accent-hover), var(--vp-cyan));
			border-color: var(--vp-ink, #101429);
			box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.48), 0 3px 0 var(--vp-ink, #101429);
			color: var(--vp-ink, #101429);
			text-shadow: none;
		}

		.vp-nav-btn.is-create .vp-nav-icon,
		.vp-nav-btn.is-create .vp-icon {
			color: var(--vp-ink, #101429);
			filter: none;
		}

		.vp-nav-icon {
			width: 22px;
			text-align: center;
			color: inherit;
		}

		.vp-main {
			min-width: 0;
			min-height: 0;
			display: grid;
			grid-template-rows: 76px minmax(0, 1fr);
			overflow: hidden;
		}

		.vp-topbar {
			border-bottom: 3px solid var(--vp-ink, #101429);
			display: flex;
			align-items: center;
			gap: 18px;
			padding: 0 32px;
			background: color-mix(in srgb, var(--vp-panel) 95%, transparent);
			box-shadow: 0 4px 0 rgba(16, 20, 41, 0.24);
		}

		.vp-search {
			width: min(520px, 48vw);
			height: 40px;
			border: 2.5px solid var(--vp-ink, #101429);
			background: var(--vp-panel-3);
			box-shadow: inset 0 3px 0 rgba(16, 20, 41, 0.45);
			color: var(--vp-text);
			border-radius: 999px;
			outline: none;
			padding: 0 18px;
			font-family: var(--vp-font);
			font-size: 14px;
			font-weight: 600;
		}

		.vp-search:focus {
			border-color: var(--vp-amber);
		}

		.vp-top-actions {
			margin-left: auto;
			display: flex;
			align-items: center;
			gap: 12px;
		}

		.vp-status-pill {
			height: 34px;
			display: inline-flex;
			align-items: center;
			gap: 8px;
			padding: 0 14px;
			border: 2.5px solid var(--vp-ink, #101429);
			background: var(--vp-green);
			border-radius: 999px;
			color: var(--vp-ink, #101429);
			font-family: var(--vp-font-display);
			font-size: 12.5px;
			font-weight: 900;
			box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.42), 0 3px 0 var(--vp-ink, #101429);
		}

		.vp-avatar {
			width: 40px;
			height: 40px;
			padding: 0;
			flex: 0 0 auto;
			border-radius: 50%;
			display: grid;
			place-items: center;
			background: linear-gradient(135deg, var(--vp-amber), var(--vp-magenta));
			color: var(--vp-ink, #101429);
			font-family: var(--vp-font-display);
			font-size: 14px;
			font-weight: 900;
			line-height: 1;
			border: 2.5px solid var(--vp-ink, #101429);
			box-shadow: inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 48%, transparent), 0 3px 0 var(--vp-ink, #101429);
			cursor: pointer;
			transition: transform var(--vp-dur-fast) var(--vp-ease);
		}
		.vp-avatar:hover {
			transform: translateY(-2px);
		}

		.vp-content {
			min-height: 0;
			height: 100%;
			overflow: auto;
			display: grid;
			grid-template-columns: minmax(0, 1fr) 320px;
			gap: 32px;
			padding: 32px;
			align-content: start;
			overscroll-behavior: contain;
		}

		.vp-feed {
			min-width: 0;
			display: flex;
			flex-direction: column;
			gap: 30px;
		}

		.vp-rail {
			display: flex;
			flex-direction: column;
			gap: 24px;
			min-width: 0;
		}

		.vp-section-title {
			margin: 0 0 16px;
			font-family: var(--vp-font-display);
			font-size: 26px;
			line-height: 1.15;
			font-weight: 900;
			text-shadow: 0 3px 0 var(--vp-ink, #101429);
		}

		.vp-hero {
			position: relative;
			min-height: 360px;
			border: 3px solid var(--vp-ink, #101429);
			border-radius: var(--vp-radius-lg);
			overflow: hidden;
			background:
				linear-gradient(100deg, color-mix(in srgb, var(--vp-panel) 66%, transparent), color-mix(in srgb, var(--vp-panel-2) 28%, transparent)),
				url("/assets/textures/obj/concrete.png");
			background-size: auto, 320px 320px;
			display: flex;
			align-items: flex-end;
			padding: 36px 40px;
			box-shadow: inset 0 3px 0 rgba(255, 255, 255, 0.16), 0 8px 0 var(--vp-ink, #101429);
		}

		.vp-hero::after {
			content: "";
			position: absolute;
			inset: 0;
			background:
				radial-gradient(circle at 86% 24%, color-mix(in srgb, var(--vp-amber) 24%, transparent), transparent 28%),
				linear-gradient(125deg, transparent 0 56%, rgba(51, 214, 255, 0.16) 57% 61%, transparent 62%),
				linear-gradient(145deg, transparent 0 70%, rgba(255, 110, 180, 0.18) 71% 75%, transparent 76%);
			pointer-events: none;
		}

		.vp-hero-body {
			position: relative;
			z-index: 1;
			width: min(620px, 100%);
		}

		.vp-badge-row {
			display: flex;
			gap: 10px;
			flex-wrap: wrap;
			margin-bottom: 22px;
		}

		.vp-hero-title {
			margin: 0;
			font-family: var(--vp-font-display);
			font-size: clamp(34px, 4vw, 52px);
			line-height: 1;
			font-weight: 900;
			letter-spacing: 0.01em;
			paint-order: stroke fill;
			-webkit-text-stroke: 5px var(--vp-ink, #101429);
			filter: drop-shadow(0 4px 0 var(--vp-ink, #101429));
		}

		.vp-hero-copy {
			color: color-mix(in srgb, var(--vp-text) 90%, var(--vp-muted));
			font-size: 17px;
			line-height: 1.45;
			max-width: 680px;
			margin: 16px 0 24px;
		}

		.vp-hero-meta {
			display: flex;
			flex-wrap: wrap;
			gap: 16px;
			color: var(--vp-text);
			font-size: 14px;
			font-weight: 800;
			margin-bottom: 28px;
		}

		.vp-meta-item,
		.vp-actions {
			display: flex;
			gap: 12px;
			flex-wrap: wrap;
		}

		.vp-card-grid {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
			gap: 20px;
		}

		.vp-map-card,
		.vp-session-card {
			border: 3px solid var(--vp-ink, #101429);
			background: var(--vp-panel);
			border-radius: var(--vp-radius-lg);
			box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.12), 0 6px 0 var(--vp-ink, #101429);
			overflow: hidden;
			transition: transform var(--vp-dur-fast) var(--vp-ease),
						box-shadow var(--vp-dur-fast) var(--vp-ease);
		}

		.vp-map-card:hover,
		.vp-session-card:hover {
			transform: translateY(-3px);
			box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.18), 0 9px 0 var(--vp-ink, #101429);
		}

		.vp-map-card {
			min-height: 282px;
			display: flex;
			flex-direction: column;
		}

		.vp-map-preview {
			height: 150px;
			position: relative;
			background:
				linear-gradient(180deg, rgba(5, 7, 13, 0.08), rgba(5, 7, 13, 0.88)),
				url("/assets/textures/obj/brick.png");
			background-size: auto, 220px 220px;
		}

		.vp-map-preview.alt-1 {
			background:
				linear-gradient(180deg, rgba(5, 7, 13, 0.08), rgba(5, 7, 13, 0.88)),
				url("/assets/textures/obj/wood.png");
		}

		.vp-map-preview.alt-2 {
			background:
				linear-gradient(180deg, rgba(5, 7, 13, 0.08), rgba(5, 7, 13, 0.88)),
				url("/assets/textures/obj/hierro.png");
		}

		.vp-map-preview::after {
			content: "";
			position: absolute;
			inset: 18px;
			border: 1px solid rgba(8, 217, 255, 0.24);
			background:
				linear-gradient(90deg, transparent 24%, rgba(8, 217, 255, 0.18) 25% 26%, transparent 27% 74%, rgba(139, 92, 246, 0.18) 75% 76%, transparent 77%),
				linear-gradient(0deg, transparent 24%, rgba(255, 255, 255, 0.11) 25% 26%, transparent 27% 74%, rgba(255, 255, 255, 0.11) 75% 76%, transparent 77%);
			border-radius: var(--vp-radius);
		}

		.vp-map-pill {
			position: absolute;
			right: 14px;
			bottom: 14px;
			z-index: 1;
			background: var(--vp-amber);
			color: var(--vp-ink, #101429);
			border: 2.5px solid var(--vp-ink, #101429);
			border-radius: var(--vp-radius-pill);
			box-shadow: 0 2.5px 0 var(--vp-ink, #101429);
			padding: 5px 11px;
			font-family: var(--vp-font-display);
			font-size: 12px;
			font-weight: 900;
		}

		.vp-map-body {
			padding: 18px;
			display: flex;
			flex-direction: column;
			gap: 10px;
			flex: 1;
		}

		.vp-map-title {
			margin: 0;
			font-family: var(--vp-font-display);
			font-size: 19px;
			line-height: 1.2;
			font-weight: 900;
			text-shadow: 0 2px 0 var(--vp-ink, #101429);
		}

		.vp-map-copy,
		.vp-muted {
			color: var(--vp-muted);
			font-size: 13px;
			line-height: 1.45;
		}

		.vp-map-stats {
			display: flex;
			flex-wrap: wrap;
			gap: 12px;
			color: color-mix(in srgb, var(--vp-text) 82%, var(--vp-muted));
			font-size: 12px;
			font-weight: 800;
			margin-top: auto;
		}

		.vp-card-actions {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
			gap: 10px;
			margin-top: 8px;
		}

		.vp-shell .vp-card-manage {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 6px;
			padding-top: 10px;
			margin-top: 2px;
			border-top: 2px solid color-mix(in srgb, var(--vp-ink) 55%, transparent);
		}

		.vp-shell .vp-card-manage .vp-card-delete {
			margin-inline-start: auto;
		}

		.vp-shell .vp-card-links {
			display: flex;
			flex-wrap: wrap;
			gap: 4px 18px;
		}

		.vp-shell .vp-card-links .pf-link.is-danger {
			margin-left: auto;
			color: var(--vp-danger);
		}

		.vp-shell .vp-map-card > .vd-cover {
			border-radius: 0;
			flex: 0 0 auto;
		}

		.vp-shell .vp-panel {
			padding: 20px;
			min-width: 0;
			overflow: hidden;
		}

		.vp-shell .vp-activity-list,
		.vp-shell .vp-rank-list {
			display: flex;
			flex-direction: column;
			gap: 14px;
			min-width: 0;
		}

		.vp-shell .vp-recent-item,
		.vp-shell .vp-rank-item {
			display: grid;
			grid-template-columns: 36px minmax(0, 1fr);
			gap: 12px;
			align-items: center;
			min-width: 0;
			width: 100%;
			padding: 8px 10px;
			border-radius: var(--vp-radius-sm);
			border: 2px solid color-mix(in srgb, var(--vp-ink) 70%, transparent);
			background: var(--vp-panel-2);
		}

		.vp-shell .vp-activity-copy,
		.vp-shell .vp-rank-copy {
			min-width: 0;
			overflow-wrap: anywhere;
		}

		.vp-shell .vp-activity-copy strong,
		.vp-shell .vp-rank-copy strong {
			display: block;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.vp-shell .vp-activity-copy .vp-muted,
		.vp-shell .vp-rank-copy .vp-muted {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.vp-dot-avatar {
			width: 36px;
			height: 36px;
			flex-shrink: 0;
			border-radius: 50%;
			display: grid;
			place-items: center;
			background: var(--vp-panel-2);
			border: 2.5px solid var(--vp-ink, #101429);
			box-shadow: 0 2.5px 0 var(--vp-ink, #101429);
			color: var(--vp-cyan);
			font-family: var(--vp-font-display);
			font-weight: 900;
		}

		.vp-form {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 320px;
			gap: 22px;
		}

		.vp-fieldset {
			display: flex;
			flex-direction: column;
			gap: 14px;
		}

		.vp-label {
			display: flex;
			flex-direction: column;
			gap: 8px;
			color: var(--vp-text);
			font-family: var(--vp-font-display);
			font-size: 13.5px;
			font-weight: 900;
		}

		.vp-profile-header {
			border: 3px solid var(--vp-ink, #101429);
			background: var(--vp-panel);
			border-radius: var(--vp-radius-lg);
			box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.14), 0 6px 0 var(--vp-ink, #101429);
			padding: 18px 20px;
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 16px;
			margin-bottom: 26px;
		}

		.vp-skin-layout {
			display: grid;
			grid-template-columns: minmax(300px, 1.05fr) minmax(280px, 0.95fr);
			gap: 20px;
			align-items: stretch;
		}

		.vp-skin-preview-panel,
		.vp-skin-library-panel {
			min-height: 410px;
			display: flex;
			flex-direction: column;
			gap: 14px;
		}

		.vp-skin-stage {
			position: relative;
			min-height: 310px;
			flex: 1;
			border: 3px solid var(--vp-ink, #101429);
			border-radius: var(--vp-radius-lg);
			background:
				radial-gradient(circle at 50% 48%, color-mix(in srgb, var(--vp-cyan) 26%, transparent), transparent 52%),
				var(--vp-panel-3);
			box-shadow: inset 0 4px 0 rgba(16, 20, 41, 0.45);
			overflow: hidden;
		}

		.vp-skin-stage::after {
			content: "360";
			position: absolute;
			left: 50%;
			bottom: 14px;
			transform: translateX(-50%);
			color: rgba(255, 255, 255, 0.58);
			font-size: 12px;
			font-weight: 950;
			pointer-events: none;
		}

		.vp-skin-canvas {
			width: 100%;
			height: 100%;
			display: block;
		}

		.vp-skin-controls {
			display: grid;
			grid-template-columns: repeat(4, minmax(0, 1fr));
			gap: 8px;
		}

		.vp-skin-controls .vp-icon-btn {
			min-height: 38px;
			padding: 0 10px;
			font-size: 12px;
		}

		.vp-skin-grid {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(78px, 1fr));
			gap: 10px;
		}

		.vp-skin-tile {
			position: relative;
			aspect-ratio: 1;
			border: 2.5px solid var(--vp-ink, #101429);
			background: var(--vp-panel-3);
			border-radius: var(--vp-radius);
			box-shadow: 0 3px 0 var(--vp-ink, #101429);
			cursor: pointer;
			overflow: hidden;
			padding: 8px;
			transition: transform var(--vp-dur-fast) var(--vp-ease), border-color var(--vp-dur-fast) var(--vp-ease);
		}

		.vp-skin-tile:hover,
		.vp-skin-tile.is-active {
			border-color: var(--vp-amber);
			transform: translateY(-2px);
			box-shadow: 0 0 0 2px var(--vp-ink, #101429), 0 5px 0 var(--vp-ink, #101429);
		}

		.vp-skin-tile-preview {
			display: block;
			width: 100%;
			height: 100%;
			background-color: var(--vp-panel-3);
			background-repeat: no-repeat;
			background-size: 250% 250%;
			background-position: 8% 8%;
			image-rendering: pixelated;
			border-radius: 6px;
		}

		.vp-skin-active {
			position: absolute;
			right: 6px;
			bottom: 6px;
			background: var(--vp-cyan);
			color: var(--vp-ink);
			border: 2px solid var(--vp-ink);
			border-radius: var(--vp-radius-xs, 6px);
			padding: 2px 6px;
			font-family: var(--vp-font-display);
			font-size: 11px;
			font-weight: 900;
		}

		.vp-skin-empty {
			min-height: 78px;
			border: 1px dashed var(--vp-border-strong);
			border-radius: var(--vp-radius);
			display: grid;
			place-items: center;
			color: var(--vp-muted);
			font-size: 12px;
			text-align: center;
			padding: 10px;
		}

		.vp-skin-upload-btn {
			width: 100%;
			min-height: 48px;
			margin-top: auto;
		}

		@media (max-width: 980px) {
			.vp-shell {
				grid-template-columns: 76px minmax(0, 1fr);
			}

			.vp-brand-text,
			.vp-nav-label,
			.vp-nav-group-label {
				display: none;
			}

			.vp-sidebar {
				padding: 20px 10px;
			}

			.vp-brand {
				margin: 0 auto 28px;
				justify-content: center;
			}

			.vp-nav-btn {
				justify-content: center;
				padding: 0;
			}

			.vp-content {
				grid-template-columns: 1fr;
			}

			.vp-rail {
				display: none;
			}

			.vp-form {
				grid-template-columns: 1fr;
			}

			.vp-skin-layout {
				grid-template-columns: 1fr;
			}
		}

		@media (max-width: 680px) {
			.vp-shell {
				grid-template-columns: 1fr;
				grid-template-rows: auto minmax(0, 1fr);
				padding-top: env(safe-area-inset-top);
				padding-bottom: env(safe-area-inset-bottom);
			}

			.vp-sidebar {
				flex-direction: row;
				align-items: center;
				overflow-x: auto;
				overflow-y: hidden;
				border-right: 0;
				border-bottom: 1px solid var(--vp-border);
				min-width: 0;
				padding: 8px max(8px, env(safe-area-inset-right)) 8px max(8px, env(safe-area-inset-left));
				scrollbar-width: none;
			}

			.vp-sidebar::-webkit-scrollbar { display: none; }

			.vp-brand {
				margin: 0 10px 0 0;
			}

			.vp-nav,
			.vp-nav-secondary {
				flex-direction: row;
				margin-top: 0;
				padding-top: 0;
				border-top: 0;
				gap: 4px;
			}

			.vp-nav-btn { width: auto; min-width: 44px; flex: 0 0 44px; min-height: 44px; padding: 0; justify-content: center; }
			/* Six sections fit any phone. Profile and signing out live behind the account button. */
			.vp-brand, .vp-nav-btn[data-view="profile"], .vp-nav-btn.is-logout { display: none; }
			.vp-sidebar { justify-content: space-between; scrollbar-gutter: auto; }
			.vp-nav { flex: 1 1 auto; justify-content: space-around; }
			.vp-sidebar .vp-nav-btn { flex: 0 1 52px; }

			.vp-main {
				grid-template-rows: auto minmax(0, 1fr);
				min-height: 0;
			}

			.vp-topbar {
				padding: 10px 12px;
				flex-wrap: wrap;
				gap: 8px;
			}

			.vp-search {
				width: 100%;
				order: 2;
			}

			.vp-top-actions {
				margin-left: 0;
				width: 100%;
			}

			.vp-content {
				padding: 12px;
				min-height: 0;
				overflow-y: auto;
			}

			.vp-hero {
				min-height: 260px;
				padding: clamp(18px, 6vw, 26px);
			}

			.vp-profile-header {
				align-items: stretch;
				flex-direction: column;
			}

			.vp-skin-controls {
				grid-template-columns: repeat(2, minmax(0, 1fr));
			}
		}

		@media (max-width: 380px) {
			.vp-nav, .vp-nav-secondary { gap: 0; }
			.vp-sidebar .vp-nav-btn { min-width: 40px; }
			.vp-content { padding: 8px; }
			.vp-topbar { padding: 8px; }
			.vp-top-actions { flex-wrap: wrap; gap: 6px; }
			.vp-primary-btn, .vp-secondary-btn, .vp-danger-btn, .vp-ghost-btn { min-height: 44px; padding: 9px 11px; }
			.vp-hero-title { font-size: clamp(28px, 10vw, 42px); }
			.vp-card-grid { grid-template-columns: minmax(0, 1fr); }
		}

		@media (pointer: coarse) {
			.vp-nav-btn, .vp-icon-btn, .vp-card-actions button, .vp-skin-controls button { min-height: 44px; }
			.vp-shell { height: 100vh; height: 100dvh; }
		}
	`;
	document.head.appendChild(style);
}
