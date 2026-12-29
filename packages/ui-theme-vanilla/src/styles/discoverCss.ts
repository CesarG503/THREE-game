export const DISCOVER_CSS = `
/* VIPER Discover: the games are the page. Flat background, no frames, text never over a busy image. */
.vd { color-scheme: dark; min-width: 0; min-height: 0; display: grid; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr); background: var(--vp-bg); font-size: 15px; line-height: 1.5; }
.vd [hidden] { display: none !important; }
.vd-top { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 16px clamp(16px, 3vw, 48px); padding-right: calc(clamp(16px, 3vw, 48px) + var(--scrollbar, 0px)); }
.vd-search { flex: 1 1 auto; max-width: 520px; margin: 0; }
.vd-search .pf-input { border-color: transparent; }
.vd-search .pf-input:hover { border-color: var(--vp-panel); }
.vd-top-side { display: flex; align-items: center; gap: 12px; }
.vd-switch { display: inline-flex; flex: 0 0 auto; padding: 4px; border-radius: 10px; background: var(--vp-bg); }
.vd-switch button { min-height: 36px; padding: 0 14px; border: 0; border-radius: 7px; background: transparent; color: var(--vp-muted); font: 600 14px/1 var(--vp-font); cursor: pointer; }
.vd-switch button:hover { color: var(--vp-text); }
.vd-switch button[aria-pressed="true"] { background: var(--vp-panel); color: var(--vp-text); }
.vd-count { display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; background: var(--vp-cyan); color: var(--vp-ink); font-size: 13px; }
.vd-account { flex: 0 0 auto; min-width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%; background: var(--vp-panel-2); color: var(--vp-text); font: 800 15px/1 var(--vp-font); cursor: pointer; }
.vd-account.is-guest { padding: 0 18px; border-radius: 10px; background: var(--vp-panel-3); }

.vd-scroll { min-height: 0; overflow: hidden auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
.vd-page { padding: 8px clamp(16px, 3vw, 48px) 72px; }
.vd-page > * + * { margin-top: 44px; }

/* Covers */
.vd-cover { position: relative; display: block; overflow: hidden; aspect-ratio: 16 / 9; border-radius: 10px; background: var(--vp-bg); }
.vd-cover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
/* Blocks, like the worlds themselves, in a color of each game. */
.vd-cover.is-drawn { background: conic-gradient(hsl(var(--hue) 38% 24%) 25%, hsl(var(--hue) 38% 21%) 0 50%, hsl(var(--hue) 40% 26%) 0 75%, hsl(var(--hue) 36% 22%) 0) var(--shift) 0 / 25cqw 25cqw; }
.vd-cover-mark { position: absolute; left: 7%; bottom: 4%; color: hsl(var(--hue) 72% 80%); font: 900 clamp(34px, 24cqw, 190px)/1 var(--vp-font); letter-spacing: -.04em; }
.vd-cover { container-type: inline-size; }

/* Headline */
.vd-hero-stage { position: relative; display: flex; align-items: center; min-height: clamp(340px, 50vh, 720px); }
.vd-hero-stage > .vd-cover { position: absolute; inset: 0 0 0 auto; width: 74%; height: 100%; aspect-ratio: auto; border-radius: 14px; mask-image: linear-gradient(to right, transparent 0, rgba(0, 0, 0, .28) 22%, var(--vp-ink) 52%); }
.vd-hero-stage > .is-drawn .vd-cover-mark { left: auto; right: 6%; }
.vd-hero-copy { position: relative; width: min(46%, 620px); padding: 28px 0; }
.vd-hero-copy > * { margin: 0; }
.vd-hero-reason { color: var(--vp-cyan); font-weight: 700; }
.vd-hero-title { margin-top: 6px; font-size: clamp(34px, 4.4vw, 76px); line-height: 1.08; font-weight: 900; letter-spacing: -.025em; overflow-wrap: anywhere; text-wrap: balance; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; padding-bottom: .08em; }
.vd-hero-about { margin-top: 14px; color: var(--vp-text); font-size: 17px; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.vd-hero-meta { margin-top: 10px; color: var(--vp-muted); }
.vd-hero-copy > .pf-row { margin-top: 24px; }
.vd-play { min-width: 128px; }
.vd-hero-copy .vd-play { min-height: 52px; min-width: 150px; font-size: 17px; }
.vd-hero-copy .pf-btn { min-height: 52px; }
.vd-hero-title.is-long { font-size: clamp(30px, 3.2vw, 56px); }
.vd-welcome { margin: 0 0 -12px; color: var(--vp-text); font-size: 17px; line-height: 1.4; }
.vd-picks { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-top: 18px; }
.vd-pick { display: flex; align-items: center; gap: 12px; min-width: 0; min-height: 60px; padding: 0 14px 0 0; border: 0; border-radius: 10px; background: transparent; color: var(--vp-muted); font: 600 14px/1.25 var(--vp-font); text-align: left; cursor: pointer; }
.vd-pick .vd-cover { flex: 0 0 clamp(96px, 34%, 168px); border-radius: 8px; opacity: .62; }
.vd-pick > span:last-child { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.vd-pick:hover, .vd-pick[aria-pressed="true"] { color: var(--vp-text); }
.vd-pick:hover .vd-cover, .vd-pick[aria-pressed="true"] .vd-cover { opacity: 1; }
.vd-pick[aria-pressed="true"] { background: var(--vp-bg); }

/* Rows */
.vd-genres { display: flex; flex-wrap: wrap; gap: 10px; }
.vd-section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin-bottom: 16px; }
.vd-section-head h2, .vd-browse-title { margin: 0; font-size: 22px; line-height: 1.2; font-weight: 800; letter-spacing: -.01em; }
/* Two games alone: side by side with their names next to them, instead of two giant covers. */
.vd-grid.is-wide .vd-card-main { display: grid; grid-template-columns: minmax(0, 11fr) minmax(0, 9fr); grid-template-rows: 1fr auto auto 1fr; column-gap: 20px; }
.vd-grid.is-wide .vd-cover { grid-row: 1 / -1; }
.vd-grid.is-wide .vd-card-name { grid-row: 2; margin: 0; font-size: 20px; }
.vd-grid.is-wide .vd-card-meta { grid-row: 3; }
.vd-grid.is-wide .vd-card-play { right: auto; left: calc((100cqw - 20px) * .55 - 54px); top: auto; bottom: 10px; }
.vd-grid { display: grid; grid-template-columns: repeat(var(--columns, 4), minmax(0, 1fr)); gap: 30px 20px; }
.vd-card { position: relative; min-width: 0; }
.vd-card-main { display: block; width: 100%; padding: 0; border: 0; border-radius: 10px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.vd-card-name { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; margin-top: 11px; padding-right: 4px; font-size: 16px; line-height: 1.3; font-weight: 700; overflow-wrap: anywhere; }
.vd-card-meta { display: block; overflow: hidden; margin-top: 2px; color: var(--vp-muted); font-size: 14px; line-height: 1.4; text-overflow: ellipsis; white-space: nowrap; }
.vd-card-main:hover .vd-card-name { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.vd-live { position: absolute; left: 8px; top: 8px; padding: 3px 9px; border-radius: 6px; background: var(--vp-ink); color: #5cf0b8; font-size: 13px; font-weight: 700; }
/* Sits on the cover's corner: 16:9 of the card's width, minus itself. */
.vd-card-play { position: absolute; right: 10px; top: calc(100cqw * 9 / 16 - 54px); display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 10px; background: #7c4dee; color: var(--vp-text); cursor: pointer; }
.vd-card { container-type: inline-size; }
.vd-card-play:hover { background: #8d63f5; }
@media (hover: hover) and (pointer: fine) {
	.vd-card-play { opacity: 0; transition: opacity .1s; }
	.vd-card:hover .vd-card-play, .vd-card:focus-within .vd-card-play { opacity: 1; }
}

/* Friends playing: who, where and one button to join them */
.vd-friend-row { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); gap: 16px 28px; }
.vd-friend { display: flex; align-items: center; gap: 16px; min-width: 0; }
.vd-friend .vd-cover { flex: 0 0 168px; }
.vd-friend-text { display: flex; flex: 1 1 auto; flex-direction: column; align-items: flex-start; min-width: 0; }
.vd-friend-who { display: flex; align-items: center; gap: 10px; min-width: 0; max-width: 100%; }
.vd-friend-who .pf-avatar { flex: 0 0 30px; width: 30px; height: 30px; font-size: 12px; }
.vd-friend-text strong { overflow-wrap: anywhere; line-height: 1.3; }
.vd-friend-text .pf-link { max-width: 100%; margin-bottom: 8px; text-align: left; overflow-wrap: anywhere; }

/* Browse */
.vd-browse-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px 24px; }
.vd-browse-title { font-size: clamp(24px, 2.4vw, 34px); overflow-wrap: anywhere; }
.vd-sort { display: flex; align-items: center; gap: 12px; color: var(--vp-muted); font-size: 14px; white-space: nowrap; }
.vd-sort .pf-input { width: auto; }
.vd-page > .vd-browse-bar + .vd-genres { margin-top: 18px; }
.vd-page > .vd-genres ~ .vd-grid { margin-top: 28px; }
.vd-page > .vd-genres ~ div:empty { margin: 0; }
.vd-more { display: flex; margin-inline: auto; min-width: 180px; }

/* Game page */
.is-center > .vd-sheet { position: relative; width: min(1040px, 100%); }
.vd-sheet > .pf-close { position: absolute; top: 14px; right: 14px; z-index: 3; background: var(--vp-ink); }
.vd-sheet-cover { border-radius: 0; aspect-ratio: auto; height: min(42vh, 480px); }
.vd-sheet-cover.is-drawn { height: 220px; }
.vd-sheet-body { display: flex; flex-direction: column; gap: 22px; padding: 26px 32px 28px; }
.vd-sheet-body > .vd-sheet-title { margin: 0; font-size: clamp(26px, 3.2vw, 42px); line-height: 1.08; font-weight: 900; letter-spacing: -.02em; overflow-wrap: anywhere; }
.vd-sheet-title + .pf-muted { margin-top: -14px; font-size: 15px; }
.vd-sheet-copy { margin: 0; max-width: 68ch; color: var(--vp-text); font-size: 16px; white-space: pre-line; overflow-wrap: anywhere; }
.vd-facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 18px 24px; margin: 0; }
.vd-facts dt { color: var(--vp-muted); font-size: 14px; }
.vd-facts dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.vd-sheet-foot { gap: 24px; }

.vd-skeleton { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 20px; }
.vd-skeleton span { aspect-ratio: 16 / 9; border-radius: 10px; background: var(--vp-bg); }
.vd-skeleton .vd-skeleton-hero { grid-column: 1 / -1; aspect-ratio: auto; height: clamp(340px, 50vh, 560px); margin-bottom: 24px; }

@media (max-width: 980px) {
	.vd-top { flex-wrap: wrap; gap: 12px; }
	.vd-search { flex-basis: 100%; max-width: none; }
	.vd-top-side { flex: 1 1 100%; }
	.vd-top-side > .vd-switch { margin-right: auto; }
	.vd-hero-stage { display: block; min-height: 0; }
	.vd-hero-stage > .vd-cover { position: relative; inset: auto; width: 100%; height: auto; max-height: 52vh; aspect-ratio: 16 / 9; mask-image: none; }
	.vd-hero-copy { width: auto; padding: 16px 0 0; }
	.vd-hero-copy > .pf-row { margin-top: 18px; }
	.vd-hero-copy > .pf-row .vd-play { flex: 1 1 auto; max-width: 280px; }
	.vd-picks { gap: 10px; }
	.vd-pick { display: block; min-height: 44px; padding: 0; background: none !important; }
	.vd-pick > span:last-child { display: none; }
	.vd-pick[aria-pressed="true"] .vd-cover::after { content: ""; position: absolute; inset: 0; border: 2px solid var(--vp-text); border-radius: inherit; }
}
@media (max-width: 760px) {
	.vd-page > * + * { margin-top: 34px; }
	.vd-genres { flex-wrap: nowrap; margin-inline: -16px; padding: 4px 16px; overflow-x: auto; scrollbar-width: none; }
	.vd-genres > * { flex: 0 0 auto; }
	.vd-grid { gap: 24px 14px; }
	.vd-friend .vd-cover { flex-basis: 128px; }
	.vd-sheet-cover { height: auto; aspect-ratio: 16 / 9; }
	.vd-sheet-body { padding: 20px 18px max(24px, env(safe-area-inset-bottom)); }
	.vd-sheet-actions .vd-play { flex: 1 1 100%; min-height: 50px; }
	.vd-skeleton { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 380px) {
	.vd-top { padding-left: 12px; padding-right: calc(12px + var(--scrollbar, 0px)); }
	.vd-top-side { gap: 8px; }
	.vd-switch button { padding: 0 8px; }
	.vd-friends { padding: 0 11px; }
}
@media (pointer: coarse) { .vd-switch button { min-height: 44px; } }
@media (forced-colors: active) { .vd-switch button[aria-pressed="true"], .vd-pick[aria-pressed="true"], .vd-card-play { outline: 2px solid Highlight; } }
`;
