export const DISCOVER_CSS = `
/* VIPER Discover: unified Vanilla Toon styling matching the Lobby shell. */
.vd {
	color-scheme: dark;
	min-width: 0;
	min-height: 0;
	display: grid;
	grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
	background: transparent;
	font-family: var(--vp-font);
	font-size: 15px;
	line-height: 1.5;
	color: var(--vp-text);
}
.vd [hidden] { display: none !important; }

.vd-top {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	min-height: 76px;
	padding: 12px clamp(16px, 2.8vw, 32px);
	padding-right: calc(clamp(16px, 2.8vw, 32px) + var(--scrollbar, 0px));
	background: color-mix(in srgb, var(--vp-panel) 95%, transparent);
	border-bottom: 3px solid var(--vp-ink);
	box-shadow: 0 4px 0 color-mix(in srgb, var(--vp-ink) 28%, transparent);
}
.vd-search { flex: 1 1 auto; max-width: 480px; margin: 0; }
.vd-search .pf-input {
	height: 40px;
	min-height: 40px;
	border-radius: var(--vp-radius-pill);
	padding: 0 18px;
}
.vd-top-side { display: flex; align-items: center; gap: 10px; flex-wrap: nowrap; }

/* Segmented Toon view switch (Clásica / Discover) */
.vd-switch {
	display: inline-flex;
	flex: 0 0 auto;
	padding: 4px;
	gap: 4px;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius-pill);
	background: var(--vp-panel-3);
	box-shadow: inset 0 2px 0 color-mix(in srgb, var(--vp-ink) 45%, transparent);
}
.vd-switch button {
	min-height: 30px;
	padding: 0 13px;
	border: 2px solid transparent;
	border-radius: var(--vp-radius-pill);
	background: transparent;
	color: var(--vp-muted);
	font-family: var(--vp-font-display);
	font-size: 13px;
	font-weight: 800;
	line-height: 1;
	cursor: pointer;
	transition:
		background var(--vp-dur-fast) var(--vp-ease),
		color var(--vp-dur-fast) var(--vp-ease),
		border-color var(--vp-dur-fast) var(--vp-ease),
		transform var(--vp-dur-fast) var(--vp-ease);
}
.vd-switch button:hover { color: var(--vp-text); }
.vd-switch button[aria-pressed="true"] {
	border-color: var(--vp-ink);
	background: linear-gradient(180deg, color-mix(in srgb, var(--vp-purple) 78%, var(--vp-text)), var(--vp-purple));
	color: var(--vp-text);
	text-shadow: 0 1.5px 0 var(--vp-ink);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 36%, transparent),
		0 2px 0 var(--vp-ink);
}

.vd-count {
	display: inline-grid;
	place-items: center;
	min-width: 22px;
	height: 22px;
	padding: 0 6px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-pill);
	background: var(--vp-amber);
	color: var(--vp-ink);
	font-family: var(--vp-font-display);
	font-size: 12px;
	font-weight: 900;
}

.vd-account.is-guest {
	flex: 0 0 auto;
	height: 40px;
	padding: 0 16px;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius);
	background: linear-gradient(180deg, var(--vp-accent-hover), var(--vp-cyan));
	color: var(--vp-ink);
	font-family: var(--vp-font-display);
	font-size: 14px;
	font-weight: 900;
	line-height: 1;
	cursor: pointer;
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 48%, transparent),
		0 3px 0 var(--vp-ink);
	transition: transform var(--vp-dur-fast) var(--vp-ease);
}
.vd-account.is-guest:hover { transform: translateY(-2px); }
.vd-friends[hidden] { display: none; }

.vd-scroll {
	min-height: 0;
	overflow: hidden auto;
	overscroll-behavior: contain;
	scrollbar-gutter: stable;
}
.vd-scroll::-webkit-scrollbar { width: 10px; }
.vd-scroll::-webkit-scrollbar-thumb {
	background: var(--vp-surface-hover);
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-pill);
}

.vd-page { padding: 24px clamp(16px, 2.8vw, 32px) 64px; }
.vd-page > * + * { margin-top: 32px; }

/* Covers */
.vd-cover {
	position: relative;
	display: block;
	overflow: hidden;
	aspect-ratio: 16 / 9;
	border-radius: var(--vp-radius);
	background: var(--vp-panel-3);
	container-type: inline-size;
}
.vd-cover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.vd-cover.is-drawn {
	background: conic-gradient(
		hsl(var(--hue) 40% 26%) 25%,
		hsl(var(--hue) 40% 22%) 0 50%,
		hsl(var(--hue) 42% 28%) 0 75%,
		hsl(var(--hue) 38% 23%) 0
	) var(--shift) 0 / 25cqw 25cqw;
}
.vd-cover-mark {
	position: absolute;
	left: 7%;
	bottom: 4%;
	color: hsl(var(--hue) 78% 82%);
	font-family: var(--vp-font-display);
	font-size: clamp(34px, 24cqw, 190px);
	line-height: 1;
	font-weight: 900;
	letter-spacing: -0.04em;
	text-shadow: 0 4px 0 color-mix(in srgb, var(--vp-ink) 75%, transparent);
}

/* Hero showcase card */
.vd-hero-stage {
	position: relative;
	display: flex;
	align-items: flex-end;
	min-height: clamp(320px, 44vh, 480px);
	padding: 32px 36px;
	border: 3px solid var(--vp-ink);
	border-radius: var(--vp-radius-lg);
	background: var(--vp-panel);
	box-shadow:
		inset 0 3px 0 color-mix(in srgb, var(--vp-gloss) 20%, transparent),
		0 8px 0 var(--vp-ink);
	overflow: hidden;
}
.vd-hero-stage > .vd-cover {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	aspect-ratio: auto;
	border-radius: 0;
}
.vd-hero-stage::after {
	content: "";
	position: absolute;
	inset: 0;
	pointer-events: none;
	background:
		linear-gradient(95deg, color-mix(in srgb, var(--vp-panel) 62%, transparent) 0%, color-mix(in srgb, var(--vp-panel) 26%, transparent) 44%, transparent 78%),
		linear-gradient(0deg, color-mix(in srgb, var(--vp-ink) 52%, transparent) 0%, transparent 48%);
}
.vd-hero-stage > .is-drawn .vd-cover-mark { left: auto; right: 5%; bottom: 6%; }
.vd-hero-copy { position: relative; z-index: 2; width: min(560px, 100%); }
.vd-hero-copy > * { margin: 0; }
.vd-hero-reason {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin-bottom: 10px;
	padding: 4px 12px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-pill);
	background: var(--vp-amber);
	color: var(--vp-ink);
	font-family: var(--vp-font-display);
	font-size: 12.5px;
	font-weight: 900;
	box-shadow: 0 2.5px 0 var(--vp-ink);
}
.vd-hero-title {
	margin-top: 4px;
	font-family: var(--vp-font-display);
	font-size: clamp(32px, 4vw, 58px);
	line-height: 1.04;
	font-weight: 900;
	letter-spacing: 0.005em;
	overflow-wrap: anywhere;
	text-wrap: balance;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 3;
	overflow: hidden;
	padding-bottom: 0.08em;
	paint-order: stroke fill;
	-webkit-text-stroke: 5px var(--vp-ink);
	filter: drop-shadow(0 4px 0 var(--vp-ink));
}
.vd-hero-title.is-long { font-size: clamp(28px, 3vw, 44px); }
.vd-hero-about {
	margin-top: 12px;
	color: color-mix(in srgb, var(--vp-text) 96%, var(--vp-muted));
	font-size: 15.5px;
	font-weight: 700;
	line-height: 1.45;
	text-shadow: 0 2px 6px color-mix(in srgb, var(--vp-ink) 92%, transparent);
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
}
.vd-hero-meta {
	margin-top: 8px;
	color: color-mix(in srgb, var(--vp-text) 86%, var(--vp-muted));
	font-size: 13.5px;
	font-weight: 800;
	text-shadow: 0 2px 5px color-mix(in srgb, var(--vp-ink) 92%, transparent);
}
.vd-hero-copy > .pf-row { margin-top: 20px; }
.vd-play { min-width: 128px; }
.vd-hero-copy .vd-play { min-height: 48px; min-width: 146px; font-size: 16px; }
.vd-hero-copy .pf-btn { min-height: 48px; }

.vd-welcome {
	margin: 0 0 -16px;
	padding: 10px 14px;
	border: 2.5px solid var(--vp-ink);
	border-left: 5px solid var(--vp-cyan);
	border-radius: var(--vp-radius);
	background: var(--vp-panel);
	color: var(--vp-text);
	font-size: 14.5px;
	font-weight: 700;
	box-shadow: 0 3px 0 var(--vp-ink);
}

.vd-picks {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 12px;
	margin-top: 16px;
}
.vd-pick {
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
	min-height: 62px;
	padding: 6px 10px 6px 6px;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius);
	background: var(--vp-panel);
	color: var(--vp-muted);
	font-family: var(--vp-font-display);
	font-size: 13.5px;
	font-weight: 800;
	line-height: 1.2;
	text-align: left;
	cursor: pointer;
	box-shadow: 0 3px 0 var(--vp-ink);
	transition:
		transform var(--vp-dur-fast) var(--vp-ease),
		border-color var(--vp-dur-fast) var(--vp-ease),
		background var(--vp-dur-fast) var(--vp-ease),
		color var(--vp-dur-fast) var(--vp-ease);
}
.vd-pick .vd-cover {
	flex: 0 0 clamp(78px, 34%, 132px);
	border-radius: var(--vp-radius-xs, 6px);
	border: 2px solid var(--vp-ink);
	opacity: 0.78;
}
.vd-pick > span:last-child {
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
	overflow-wrap: anywhere;
}
.vd-pick:hover {
	color: var(--vp-text);
	transform: translateY(-2px);
	border-color: var(--vp-amber);
}
.vd-pick:hover .vd-cover,
.vd-pick[aria-pressed="true"] .vd-cover { opacity: 1; }
.vd-pick[aria-pressed="true"] {
	border-color: var(--vp-amber);
	background: color-mix(in srgb, var(--vp-amber) 18%, var(--vp-panel-2));
	color: var(--vp-text);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 24%, transparent),
		0 4px 0 var(--vp-ink);
}

/* Genre chips & section headers */
.vd-genres { display: flex; flex-wrap: wrap; gap: 8px; }
.vd-section-head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 16px;
	margin-bottom: 14px;
}
.vd-section-head h2, .vd-browse-title {
	margin: 0;
	font-family: var(--vp-font-display);
	font-size: 23px;
	line-height: 1.18;
	font-weight: 900;
	text-shadow: 0 2.5px 0 var(--vp-ink);
}

/* Game cards */
.vd-grid {
	display: grid;
	grid-template-columns: repeat(var(--columns, 4), minmax(0, 1fr));
	gap: 20px;
}
.vd-grid.is-wide .vd-card-main {
	display: grid;
	grid-template-columns: minmax(0, 11fr) minmax(0, 9fr);
	grid-template-rows: 1fr auto auto 1fr;
	column-gap: 18px;
}
.vd-grid.is-wide .vd-cover {
	grid-row: 1 / -1;
	border-bottom: 0;
	border-right: 3px solid var(--vp-ink);
}
.vd-grid.is-wide .vd-card-name { grid-row: 2; margin: 0; padding: 0 14px 0 0; font-size: 19px; }
.vd-grid.is-wide .vd-card-meta { grid-row: 3; padding: 0 14px 0 0; }
.vd-grid.is-wide .vd-card-play {
	right: auto;
	left: calc((100cqw - 18px) * 0.55 - 52px);
	top: auto;
	bottom: 10px;
}

.vd-card {
	position: relative;
	min-width: 0;
	container-type: inline-size;
	border: 3px solid var(--vp-ink);
	border-radius: var(--vp-radius-lg);
	background: var(--vp-panel);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 16%, transparent),
		0 6px 0 var(--vp-ink);
	overflow: hidden;
	transition:
		transform var(--vp-dur-fast) var(--vp-ease),
		box-shadow var(--vp-dur-fast) var(--vp-ease);
}
.vd-card:hover {
	transform: translateY(-3px);
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 24%, transparent),
		0 9px 0 var(--vp-ink);
}
.vd-card-main {
	display: block;
	width: 100%;
	height: 100%;
	padding: 0;
	border: 0;
	background: none;
	color: inherit;
	font: inherit;
	text-align: left;
	cursor: pointer;
}
.vd-card-main > .vd-cover {
	border-radius: 0;
	border-bottom: 3px solid var(--vp-ink);
}
.vd-card-name {
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
	padding: 12px 14px 0;
	font-family: var(--vp-font-display);
	font-size: 16.5px;
	line-height: 1.25;
	font-weight: 900;
	overflow-wrap: anywhere;
	text-shadow: 0 2px 0 var(--vp-ink);
}
.vd-card-meta {
	display: block;
	overflow: hidden;
	padding: 3px 14px 14px;
	color: var(--vp-muted);
	font-size: 13px;
	font-weight: 700;
	line-height: 1.4;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.vd-card-main:hover .vd-card-name { color: var(--vp-amber); }

.vd-live {
	position: absolute;
	left: 10px;
	top: 10px;
	padding: 3px 10px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-pill);
	background: var(--vp-green);
	color: var(--vp-ink);
	font-family: var(--vp-font-display);
	font-size: 12px;
	font-weight: 900;
	box-shadow: 0 2px 0 var(--vp-ink);
}

.vd-card-play {
	position: absolute;
	right: 10px;
	top: calc(100cqw * 9 / 16 - 52px);
	display: grid;
	place-items: center;
	width: 42px;
	height: 42px;
	padding: 0;
	border: 2.5px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: linear-gradient(180deg, var(--vp-accent-hover), var(--vp-cyan));
	color: var(--vp-ink);
	cursor: pointer;
	box-shadow:
		inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 58%, transparent),
		0 3px 0 var(--vp-ink);
	transition: transform var(--vp-dur-fast) var(--vp-ease), opacity var(--vp-dur-fast) var(--vp-ease);
}
.vd-card-play:hover { transform: scale(1.06); }
@media (hover: hover) and (pointer: fine) {
	.vd-card-play { opacity: 0; }
	.vd-card:hover .vd-card-play, .vd-card:focus-within .vd-card-play { opacity: 1; }
}

/* Friends playing */
.vd-friend-row {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr));
	gap: 16px;
}
.vd-friend {
	display: flex;
	align-items: center;
	gap: 14px;
	min-width: 0;
	padding: 12px;
	border: 3px solid var(--vp-ink);
	border-top: 5px solid var(--vp-green);
	border-radius: var(--vp-radius-lg);
	background: var(--vp-panel);
	box-shadow: 0 5px 0 var(--vp-ink);
}
.vd-friend .vd-cover {
	flex: 0 0 132px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
}
.vd-friend-text {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	align-items: flex-start;
	min-width: 0;
	gap: 4px;
}
.vd-friend-who { display: flex; align-items: center; gap: 8px; min-width: 0; max-width: 100%; }
.vd-friend-who .pf-avatar { flex: 0 0 30px; width: 30px; height: 30px; font-size: 11px; }
.vd-friend-text strong {
	font-family: var(--vp-font-display);
	font-size: 15px;
	overflow-wrap: anywhere;
	line-height: 1.25;
}
.vd-friend-text .pf-link { max-width: 100%; margin-bottom: 4px; text-align: left; overflow-wrap: anywhere; }

/* Browse */
.vd-browse-bar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 14px 20px;
}
.vd-browse-title { font-size: clamp(24px, 2.4vw, 32px); overflow-wrap: anywhere; }
.vd-sort {
	display: flex;
	align-items: center;
	gap: 10px;
	color: var(--vp-muted);
	font-family: var(--vp-font-display);
	font-size: 13.5px;
	font-weight: 800;
	white-space: nowrap;
}
.vd-sort .pf-input { width: auto; min-height: 38px; padding-block: 6px; }
.vd-page > .vd-browse-bar + .vd-genres { margin-top: 16px; }
.vd-page > .vd-genres ~ .vd-grid { margin-top: 24px; }
.vd-page > .vd-genres ~ div:empty { margin: 0; }
.vd-more { display: flex; margin-inline: auto; min-width: 180px; }

/* Game sheet modal */
.is-center > .vd-sheet { position: relative; width: min(920px, 100%); }
.vd-sheet > .pf-close { position: absolute; top: 14px; right: 14px; z-index: 3; }
.vd-sheet-cover {
	border-radius: 0;
	aspect-ratio: auto;
	height: min(40vh, 380px);
	border-bottom: 3px solid var(--vp-ink);
}
.vd-sheet-cover.is-drawn { height: 210px; }
.vd-sheet-body { display: flex; flex-direction: column; gap: 18px; padding: 22px 26px 26px; }
.vd-sheet-body > .vd-sheet-title {
	margin: 0;
	font-family: var(--vp-font-display);
	font-size: clamp(26px, 3.2vw, 38px);
	line-height: 1.08;
	font-weight: 900;
	text-shadow: 0 3px 0 var(--vp-ink);
	overflow-wrap: anywhere;
}
.vd-sheet-title + .pf-muted { margin-top: -10px; font-size: 14.5px; font-weight: 700; }
.vd-sheet-copy {
	margin: 0;
	max-width: 68ch;
	color: var(--vp-text);
	font-size: 15px;
	line-height: 1.5;
	white-space: pre-line;
	overflow-wrap: anywhere;
}
.vd-facts {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
	gap: 10px;
	margin: 0;
}
.vd-facts > div {
	padding: 10px 12px;
	border: 2px solid var(--vp-ink);
	border-radius: var(--vp-radius-sm);
	background: var(--vp-panel-2);
}
.vd-facts dt { color: var(--vp-muted); font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; }
.vd-facts dd { margin: 2px 0 0; font-family: var(--vp-font-display); font-weight: 800; font-size: 14.5px; overflow-wrap: anywhere; }
.vd-sheet-foot {
	gap: 18px;
	padding-top: 12px;
	border-top: 2px solid color-mix(in srgb, var(--vp-ink) 65%, transparent);
}

/* Loading skeleton */
.vd-skeleton { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px; }
.vd-skeleton span {
	aspect-ratio: 16 / 9;
	border: 3px solid var(--vp-ink);
	border-radius: var(--vp-radius-lg);
	background: var(--vp-panel);
	opacity: 0.72;
}
.vd-skeleton .vd-skeleton-hero {
	grid-column: 1 / -1;
	aspect-ratio: auto;
	height: clamp(300px, 42vh, 440px);
	margin-bottom: 12px;
}

@media (max-width: 980px) {
	.vd-top { flex-wrap: wrap; gap: 10px; padding-block: 10px; }
	.vd-search { flex-basis: 100%; max-width: none; }
	.vd-top-side { flex: 1 1 100%; }
	.vd-top-side > .vd-switch { margin-right: auto; }
	.vd-hero-stage { min-height: 280px; padding: 22px; }
	.vd-hero-copy { width: 100%; }
	.vd-hero-copy > .pf-row .vd-play { flex: 1 1 auto; max-width: 260px; }
	.vd-picks { gap: 8px; }
	.vd-pick { display: block; min-height: 44px; padding: 4px; }
	.vd-pick .vd-cover { width: 100%; flex: none; }
	.vd-pick > span:last-child { display: none; }
}
@media (max-width: 760px) {
	.vd-page { padding: 14px 12px 48px; }
	.vd-page > * + * { margin-top: 24px; }
	.vd-genres { flex-wrap: nowrap; margin-inline: -12px; padding: 4px 12px; overflow-x: auto; scrollbar-width: none; }
	.vd-genres > * { flex: 0 0 auto; }
	.vd-grid { gap: 14px; }
	.vd-friend .vd-cover { flex-basis: 104px; }
	.vd-sheet-cover { height: auto; aspect-ratio: 16 / 9; }
	.vd-sheet-body { padding: 18px 16px max(22px, env(safe-area-inset-bottom)); }
	.vd-sheet-actions .vd-play { flex: 1 1 100%; min-height: 48px; }
	.vd-skeleton { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 380px) {
	.vd-top { padding-left: 10px; padding-right: calc(10px + var(--scrollbar, 0px)); }
	.vd-top-side { gap: 6px; }
	.vd-switch button { padding: 0 9px; font-size: 12px; }
	.vd-friends { padding: 0 10px; }
}
@media (pointer: coarse) { .vd-switch button { min-height: 38px; } }
@media (forced-colors: active) { .vd-switch button[aria-pressed="true"], .vd-pick[aria-pressed="true"], .vd-card-play { outline: 2px solid Highlight; } }
`;
