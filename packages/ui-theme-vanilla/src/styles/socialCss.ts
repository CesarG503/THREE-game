export const SOCIAL_CSS = `
/* VIPER Social & Invites: unified Vanilla Toon styling. */
.social-panel, .social-report { min-width: 0; }
.social-panel > :empty { display: none; }
.social-states { display: flex; flex-direction: column; gap: 8px; }
.social-states .vp-radio-row { width: 100%; }
.social-panel .vp-check-row { width: 100%; }
.social-reasons { padding: 0; margin: 0; border: 0; min-width: 0; }
.social-reasons legend { margin-bottom: 10px; }
.social-reasons .vp-radio-row { width: 100%; }
.social-panel :is(section, details, .social-person-text),
.social-invite-host .social-person-text { min-width: 0; }

.social-person {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
	min-width: 0;
	padding: 10px 12px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-2);
}
.social-person-text { display: flex; flex: 1 1 110px; flex-direction: column; overflow-wrap: anywhere; }
.social-name {
	font-family: var(--vp-font-display);
	font-size: 14.5px;
	font-weight: 900;
	overflow-wrap: anywhere;
}

.social-details {
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius);
	background: var(--vp-panel-3);
	padding: 0 12px 12px;
}
.social-details > summary {
	min-height: 44px;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	cursor: pointer;
	font-family: var(--vp-font-display);
	font-size: 14px;
	font-weight: 900;
	list-style: none;
}
.social-details > summary::after {
	content: "";
	width: 8px;
	height: 8px;
	border-right: 2.5px solid var(--vp-muted);
	border-bottom: 2.5px solid var(--vp-muted);
	transform: rotate(45deg);
	transition: transform var(--vp-dur-fast) var(--vp-ease);
}
.social-details[open]:not(.social-menu) > summary::after { transform: rotate(-135deg); }
.social-details[open] > :not(summary) { margin-top: 8px; }

.social-menu {
	position: relative;
	flex: 0 0 auto;
	border: 0;
	background: transparent;
	padding: 0;
}
.social-menu > summary {
	justify-content: center;
	min-height: 36px;
	width: 36px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-3);
	color: var(--vp-text);
	font-size: 20px;
	list-style: none;
	box-shadow: 0 2px 0 var(--vp-ink);
}
.social-menu > summary:hover {
	background: var(--vp-surface-hover);
	border-color: var(--vp-amber);
}
.social-menu > summary::after { content: none; }
.social-menu[open] > .social-menu-list {
	position: absolute;
	right: 0;
	top: calc(100% + 6px);
	z-index: 4;
	display: grid;
	gap: 6px;
	width: 176px;
	margin: 0;
	padding: 8px;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius);
	background: var(--vp-panel-3);
	box-shadow: var(--vp-shadow-dropdown);
}
.social-menu-list .pf-btn {
	min-height: 36px;
	justify-content: flex-start;
	font-size: 13px;
}

.social-confirm {
	padding: 10px 12px;
	border: 2px solid var(--vp-red);
	border-radius: var(--vp-radius-sm);
	background: color-mix(in srgb, var(--vp-red) 14%, var(--vp-panel-3));
	align-items: flex-start;
}

.social-invite-host {
	position: fixed;
	z-index: 10070;
	right: max(16px, env(safe-area-inset-right));
	bottom: max(16px, env(safe-area-inset-bottom));
	width: min(390px, calc(100vw - 32px));
	display: flex;
	flex-direction: column;
	gap: 12px;
	color: var(--vp-text);
	font-family: var(--vp-font);
	font-size: 14.5px;
	line-height: 1.45;
}
.social-invite-host:not(:empty) {
	padding: 16px;
	border: 3px solid var(--vp-ink);
	border-top: 6px solid var(--vp-cyan);
	border-radius: var(--vp-radius-lg);
	background: var(--vp-panel);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 24%, transparent),
		0 8px 0 var(--vp-ink);
}
.social-invite-host .social-person {
	border: 0;
	background: transparent;
	padding: 0;
}
.social-invite-host * { box-sizing: border-box; }
.social-invite-host :focus-visible { outline: 2.5px solid var(--vp-amber); outline-offset: 2px; }
@media (max-width: 680px) { .social-invite-host { top: max(16px, env(safe-area-inset-top)); bottom: auto; } }
`;
