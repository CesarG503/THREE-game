export const CREATOR_CSS = `
/* VIPER Creator, Preferences & Moderation: unified Vanilla Toon styling. */
.creator-view {
	gap: 18px;
	max-width: 820px;
	min-width: 0;
	font-family: var(--vp-font);
	font-size: 14.5px;
	color-scheme: dark;
}
.creator-view .vp-config-group {
	gap: 12px;
}
.creator-view .vp-config-group-head {
	margin: 0;
}
.creator-view .pf-stack > .pf-btn { align-self: flex-start; }
.creator-view a {
	align-self: flex-start;
	color: var(--vp-cyan);
	font-family: var(--vp-font-display);
	font-weight: 800;
}
.creator-view a:hover { color: var(--vp-amber); }
.creator-view section, .creator-form, .creator-report { min-width: 0; }
.creator-view p, .creator-report p { margin: 0; overflow-wrap: anywhere; }
.creator-view .pf-chip { min-height: 38px; }

.creator-form details {
	padding: 12px 14px;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius);
	background: var(--vp-panel-2);
}
.creator-form details > summary {
	font-family: var(--vp-font-display);
	font-weight: 900;
	font-size: 14.5px;
	cursor: pointer;
}
.creator-form details > * + * { margin-top: 12px; }

.creator-fieldset {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	padding: 12px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-3);
	min-width: 0;
}
.creator-fieldset .vp-check-row {
	flex: 1 1 130px;
	min-width: 0;
}
.creator-fieldset legend {
	padding: 0 6px;
	font-family: var(--vp-font-display);
	font-size: 13px;
	font-weight: 900;
	color: var(--vp-muted);
}

.creator-footer {
	position: sticky;
	bottom: 0;
	padding: 14px 22px;
	background: linear-gradient(180deg, var(--vp-panel), var(--vp-panel-2));
	border-top: 3px solid var(--vp-ink);
}
.creator-footer:has(.pf-error:empty) .pf-error { display: none; }

.creator-preview {
	display: block;
	width: 100%;
	height: auto;
	border: 3px solid var(--vp-ink);
	border-radius: var(--vp-radius);
	box-shadow: 0 4px 0 var(--vp-ink);
	background: var(--vp-panel-3);
}
.creator-preview[hidden] { display: none; }

.creator-check {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 40px;
	padding: 6px 12px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-2);
	font-size: 14px;
	font-weight: 700;
	cursor: pointer;
	transition:
		border-color var(--vp-dur-fast) var(--vp-ease),
		background var(--vp-dur-fast) var(--vp-ease);
}
.creator-check:hover {
	border-color: var(--vp-cyan);
	background: color-mix(in srgb, var(--vp-cyan) 14%, var(--vp-panel-2));
}
.creator-check input {
	width: 18px;
	height: 18px;
	accent-color: var(--vp-cyan);
	cursor: pointer;
}

.creator-select { width: auto; min-width: 160px; max-width: 100%; }

.creator-bar {
	width: 100%;
	height: 10px;
	overflow: hidden;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-pill);
	background: var(--vp-panel-3);
}
.creator-bar-fill {
	height: 100%;
	background: linear-gradient(90deg, var(--vp-purple), var(--vp-cyan));
	border-radius: var(--vp-radius-pill);
}

.creator-steps { display: grid; gap: 12px; margin: 4px 0; }
.creator-step {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	gap: 6px 16px;
	padding: 10px 12px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-2);
}
.creator-step > .creator-bar { grid-column: 1 / -1; }

.creator-facts {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
	gap: 10px;
	margin: 4px 0;
}
.creator-facts > div {
	padding: 10px 12px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-2);
}
.creator-facts dt { color: var(--vp-muted); font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; }
.creator-facts dd { margin: 2px 0 0; font-family: var(--vp-font-display); font-weight: 900; font-size: 15px; }

.creator-chart {
	width: 100%;
	min-height: 110px;
	padding: 8px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-3);
}
.creator-chart-line--open { stroke: var(--vp-purple); }
.creator-chart-line--join { stroke: var(--vp-cyan); }

.creator-table {
	width: 100%;
	text-align: left;
	border-collapse: separate;
	border-spacing: 0;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-2);
	overflow: hidden;
}
.creator-table caption {
	caption-side: top;
	text-align: left;
	padding-bottom: 6px;
	font-size: 12.5px;
	font-weight: 700;
	color: var(--vp-muted);
}
.creator-table th, .creator-table td {
	padding: 8px 10px;
	border-bottom: 1.5px solid color-mix(in srgb, var(--vp-ink) 55%, transparent);
	overflow-wrap: anywhere;
}
.creator-table th {
	background: var(--vp-panel-3);
	font-family: var(--vp-font-display);
	font-size: 12.5px;
	font-weight: 900;
	color: var(--vp-muted);
}
.creator-table tr:last-child td { border-bottom: 0; }

.creator-report {
	padding: 14px;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius);
	background: var(--vp-panel-2);
	box-shadow: 0 4px 0 var(--vp-ink);
}
.creator-report-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	flex-wrap: wrap;
}
.creator-health-card {
	padding: 12px 14px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-2);
}
.creator-forget-confirm {
	padding: 10px 12px;
	border: 2px solid var(--vp-red);
	border-radius: var(--vp-radius-sm);
	background: color-mix(in srgb, var(--vp-red) 14%, var(--vp-panel-3));
}
`;
