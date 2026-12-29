export const PLATFORM_CSS = `
/* Shared pieces of VIPER Platform. Strictly consumes global Vanilla Toon --vp-* tokens. */
.pf-backdrop {
	color-scheme: dark;
	position: fixed;
	inset: 0;
	z-index: 10060;
	display: flex;
	background: color-mix(in srgb, var(--vp-ink) 74%, transparent);
	backdrop-filter: blur(4px);
	font-family: var(--vp-font);
	color: var(--vp-text);
}
.pf-backdrop, .pf-backdrop *, .pf-notice { box-sizing: border-box; }
.pf-backdrop.is-center { align-items: center; justify-content: center; padding: 24px; }
.pf-backdrop.is-side { justify-content: flex-end; padding: 14px; }

.pf-dialog {
	background: var(--vp-panel);
	border: 3px solid var(--vp-ink);
	box-shadow:
		inset 0 3px 0 color-mix(in srgb, var(--vp-gloss) 28%, transparent),
		0 10px 0 var(--vp-ink);
	outline: none;
	overflow: auto;
	overscroll-behavior: contain;
	max-height: 100%;
	font-size: 15px;
	line-height: 1.5;
	color: var(--vp-text);
}
.pf-dialog:focus-visible { outline: none !important; }
.is-center > .pf-dialog { width: min(680px, 100%); border-radius: var(--vp-radius-xl, 22px); }
.is-side > .pf-dialog { width: min(440px, 100%); height: 100%; border-radius: var(--vp-radius-xl, 22px); }

.pf-dialog-head {
	position: sticky;
	top: 0;
	z-index: 3;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 14px;
	padding: 16px 18px 14px 22px;
	background: linear-gradient(180deg, var(--vp-panel-2), var(--vp-panel));
	border-bottom: 3px solid var(--vp-ink);
	box-shadow: inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 24%, transparent);
}
.pf-dialog-body {
	display: flex;
	flex-direction: column;
	gap: 18px;
	padding: 18px 22px 24px;
}

.pf-title {
	margin: 0;
	font-family: var(--vp-font-display);
	font-size: 22px;
	line-height: 1.18;
	font-weight: 900;
	text-shadow: 0 2.5px 0 var(--vp-ink);
	overflow-wrap: anywhere;
}
.pf-subtitle {
	margin: 0;
	font-family: var(--vp-font-display);
	font-size: 16px;
	line-height: 1.25;
	font-weight: 900;
	text-shadow: 0 1.5px 0 var(--vp-ink);
}
.pf-muted { margin: 0; color: var(--vp-muted); font-size: 13.5px; line-height: 1.45; }
.pf-error {
	margin: 0;
	padding: 9px 12px;
	border-radius: var(--vp-radius-sm);
	border: 2px solid var(--vp-ink);
	background: color-mix(in srgb, var(--vp-red) 20%, var(--vp-panel-3));
	color: color-mix(in srgb, var(--vp-red) 72%, var(--vp-text));
	font-size: 13.5px;
	font-weight: 800;
}
.pf-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.pf-stack { display: flex; flex-direction: column; gap: 12px; }

/* The display of these classes would otherwise win over the attribute. */
[class*="pf-"][hidden] { display: none !important; }

.pf-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	min-height: 42px;
	padding: 0 16px;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius);
	background: linear-gradient(180deg, var(--vp-surface-hover), var(--vp-panel-2));
	color: var(--vp-text);
	font-family: var(--vp-font-display);
	font-size: 14px;
	font-weight: 900;
	line-height: 1;
	cursor: pointer;
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 26%, transparent),
		0 3px 0 var(--vp-ink);
	transition:
		transform var(--vp-dur-fast) var(--vp-ease),
		background var(--vp-dur-fast) var(--vp-ease),
		box-shadow var(--vp-dur-fast) var(--vp-ease);
}
.pf-btn:hover:not(:disabled) {
	transform: translateY(-2px);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 36%, transparent),
		0 5px 0 var(--vp-ink);
}
.pf-btn:active:not(:disabled) {
	transform: translateY(2px);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 18%, transparent),
		0 1px 0 var(--vp-ink);
}
.pf-btn.is-primary {
	background: linear-gradient(180deg, var(--vp-accent-hover), var(--vp-cyan));
	color: var(--vp-ink);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 58%, transparent),
		0 3px 0 var(--vp-ink);
}
.pf-btn.is-primary:hover:not(:disabled) {
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 70%, transparent),
		0 5px 0 var(--vp-ink);
}
.pf-btn.is-danger {
	background: linear-gradient(180deg, color-mix(in srgb, var(--vp-red) 78%, var(--vp-text)), var(--vp-red));
	color: var(--vp-ink);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 48%, transparent),
		0 3px 0 var(--vp-ink);
}
.pf-btn.is-small { min-height: 36px; padding: 0 13px; font-size: 13px; border-radius: var(--vp-radius-sm); }
.pf-btn:disabled { opacity: 0.55; cursor: not-allowed; }

.pf-icon-btn {
	display: inline-grid;
	place-items: center;
	flex: 0 0 auto;
	width: 38px;
	height: 38px;
	padding: 0;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: linear-gradient(180deg, var(--vp-surface-hover), var(--vp-panel-2));
	color: var(--vp-text);
	cursor: pointer;
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 24%, transparent),
		0 3px 0 var(--vp-ink);
	transition:
		transform var(--vp-dur-fast) var(--vp-ease),
		background var(--vp-dur-fast) var(--vp-ease),
		color var(--vp-dur-fast) var(--vp-ease);
}
.pf-icon-btn:hover {
	background: var(--vp-amber);
	color: var(--vp-ink);
	transform: translateY(-1px);
}
.pf-icon-btn:active {
	transform: translateY(2px);
	box-shadow: 0 1px 0 var(--vp-ink);
}

.pf-link {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	min-height: 30px;
	padding: 0 4px;
	border: 0;
	background: none;
	color: var(--vp-cyan);
	font-family: var(--vp-font-display);
	font-size: 13.5px;
	font-weight: 800;
	text-decoration: underline;
	text-decoration-color: color-mix(in srgb, var(--vp-cyan) 48%, transparent);
	text-underline-offset: 4px;
	cursor: pointer;
}
.pf-link:hover {
	color: var(--vp-amber);
	text-decoration-color: currentColor;
}

.pf-field {
	display: flex;
	flex-direction: column;
	gap: 7px;
	font-family: var(--vp-font-display);
	font-size: 13.5px;
	font-weight: 800;
	color: var(--vp-text);
}
.pf-input {
	width: 100%;
	min-height: 42px;
	padding: 9px 13px;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-3);
	box-shadow: inset 0 3px 0 color-mix(in srgb, var(--vp-ink) 45%, transparent);
	color: var(--vp-text);
	font-family: var(--vp-font);
	font-size: 14px;
	font-weight: 600;
	line-height: 1.4;
	outline: none;
	transition: border-color var(--vp-dur-fast) var(--vp-ease);
}
.pf-input::placeholder { color: var(--vp-muted); opacity: 0.9; }
.pf-input:focus { border-color: var(--vp-amber); }
textarea.pf-input { min-height: 92px; resize: vertical; }
select.pf-input { appearance: auto; cursor: pointer; }

.pf-chip {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-height: 36px;
	padding: 0 14px;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius-pill);
	background: var(--vp-panel-2);
	color: var(--vp-text);
	font-family: var(--vp-font-display);
	font-size: 13px;
	font-weight: 800;
	cursor: pointer;
	white-space: nowrap;
	box-shadow: 0 2.5px 0 var(--vp-ink);
	transition:
		transform var(--vp-dur-fast) var(--vp-ease),
		background var(--vp-dur-fast) var(--vp-ease),
		color var(--vp-dur-fast) var(--vp-ease);
}
.pf-chip:hover {
	transform: translateY(-1px);
	border-color: var(--vp-amber);
	background: color-mix(in srgb, var(--vp-amber) 18%, var(--vp-panel-2));
}
.pf-chip[aria-pressed="true"] {
	border-color: var(--vp-ink);
	background: linear-gradient(180deg, color-mix(in srgb, var(--vp-amber) 72%, var(--vp-text)), var(--vp-amber));
	color: var(--vp-ink);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 68%, transparent),
		0 2.5px 0 var(--vp-ink);
}

.pf-switch {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	min-height: 46px;
	padding: 8px 12px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-2);
	color: var(--vp-text);
	font-size: 14px;
	font-weight: 700;
	cursor: pointer;
	transition:
		border-color var(--vp-dur-fast) var(--vp-ease),
		background var(--vp-dur-fast) var(--vp-ease);
}
.pf-switch:hover {
	border-color: var(--vp-item-accent, var(--vp-cyan));
	background: color-mix(in srgb, var(--vp-item-accent, var(--vp-cyan)) 14%, var(--vp-panel-2));
}
.pf-switch input {
	flex: 0 0 auto;
	width: 20px;
	height: 20px;
	accent-color: var(--vp-item-accent, var(--vp-purple));
	cursor: pointer;
}
.pf-switch small { display: block; color: var(--vp-muted); font-size: 12.5px; font-weight: 600; }

.pf-avatar {
	position: relative;
	display: inline-grid;
	place-items: center;
	flex: 0 0 auto;
	width: 42px;
	height: 42px;
	border-radius: 50%;
	border: 2.5px solid var(--vp-ink);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 40%, transparent),
		0 2.5px 0 var(--vp-ink);
	color: var(--vp-text);
	font-family: var(--vp-font-display);
	font-weight: 900;
	font-size: 14px;
	text-shadow: 0 1.5px 0 var(--vp-ink);
}
.pf-avatar[data-status]::after {
	content: "";
	position: absolute;
	right: -2px;
	bottom: -2px;
	width: 14px;
	height: 14px;
	border: 2.5px solid var(--vp-ink);
	border-radius: 50%;
	background: var(--vp-muted);
}
.pf-avatar[data-status="online"]::after { background: var(--vp-cyan); }
.pf-avatar[data-status="playing"]::after { background: var(--vp-green); }
.pf-avatar[data-status="dnd"]::after { background: var(--vp-amber); }

.pf-state {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 8px;
	padding: 24px;
	border: 2.5px dashed color-mix(in srgb, var(--vp-border-strong) 80%, var(--vp-ink));
	border-radius: var(--vp-radius-lg);
	background: color-mix(in srgb, var(--vp-panel-3) 72%, transparent);
}
.pf-state strong {
	font-family: var(--vp-font-display);
	font-size: 20px;
	line-height: 1.2;
	font-weight: 900;
	text-shadow: 0 2px 0 var(--vp-ink);
}
.pf-state p { margin: 0; max-width: 56ch; color: var(--vp-muted); font-size: 14px; }
.pf-state .pf-row { margin-top: 8px; }

.pf-notice {
	position: fixed;
	left: 50%;
	bottom: max(22px, env(safe-area-inset-bottom));
	z-index: 10080;
	display: flex;
	align-items: center;
	gap: 16px;
	max-width: calc(100vw - 32px);
	padding: 12px 18px;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius);
	background: linear-gradient(180deg, var(--vp-panel-2), var(--vp-panel));
	color: var(--vp-text);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 26%, transparent),
		0 5px 0 var(--vp-ink);
	font-family: var(--vp-font-display);
	font-size: 14px;
	font-weight: 800;
	line-height: 1.3;
	transform: translateX(-50%);
}
.pf-notice .pf-link { color: var(--vp-amber); }

:is(.pf-backdrop, .pf-notice, .vp-shell) :focus-visible {
	outline: 2.5px solid var(--vp-amber);
	outline-offset: 2px;
}

@media (prefers-reduced-motion: no-preference) {
	.is-side > .pf-dialog { animation: pf-in 0.2s var(--vp-ease); }
	@keyframes pf-in { from { transform: translateX(28px); opacity: 0.4; } }
}
@media (max-width: 680px) {
	.pf-backdrop.is-center { align-items: flex-end; padding: 0; }
	.pf-backdrop.is-side { padding: 0; }
	.is-center > .pf-dialog { border-radius: var(--vp-radius-xl, 22px) var(--vp-radius-xl, 22px) 0 0; max-height: 96dvh; }
	.is-side > .pf-dialog { border-radius: 0; }
	.pf-dialog-head { padding-left: 16px; }
	.pf-dialog-body { padding-inline: 16px; padding-bottom: max(22px, env(safe-area-inset-bottom)); }
}
@media (pointer: coarse) { .pf-chip, .pf-btn.is-small, .pf-link { min-height: 44px; } }
@media (forced-colors: active) { .pf-btn, .pf-icon-btn, .pf-dialog, .pf-notice { border: 1px solid ButtonText; } }
`;
