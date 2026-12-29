export const EMOTE_WHEEL_CSS = `
#emote-wheel {
  position:fixed; inset:0; z-index:9000; display:none; flex-direction:column;
  align-items:center; justify-content:safe center; gap:16px; padding:16px; box-sizing:border-box;
  overflow:auto; background:radial-gradient(circle, color-mix(in srgb, var(--vp-ink) 36%, transparent), color-mix(in srgb, var(--vp-ink) 70%, transparent));
  font:600 13px var(--vp-font); color:var(--vp-text); user-select:none;
}
#emote-wheel.open { display:flex; }
#emote-wheel > * { flex:none; }
#emote-wheel .ew-ring { position:relative; width:min(420px, 100%, max(300px, 60dvh)); aspect-ratio:1; }
#emote-wheel .ew-center {
  position:absolute; inset:28%; display:flex; flex-direction:column; align-items:center; justify-content:center;
  pointer-events:none; text-align:center; overflow-wrap:anywhere; text-shadow:0 2px 4px var(--vp-ink);
}
#emote-wheel .ew-center b { max-width:100%; font:800 18px var(--vp-font-display); }
#emote-wheel .ew-center span { color:var(--vp-muted); }
#emote-wheel .ew-item {
  position:absolute; width:23%; aspect-ratio:1; translate:-50% -50%; border-radius:50%; padding:4px;
  display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px;
  font:700 12px var(--vp-font); cursor:pointer;
}
#emote-wheel .ew-item:is(:focus-visible,:hover) { background:var(--vp-surface-hover); border-color:var(--vp-accent); }
#emote-wheel .ew-icon { font-size:32px; line-height:1; }
#emote-wheel .ew-name { max-width:90%; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
#emote-wheel .ew-key { position:absolute; top:8%; right:19%; font-size:10px; color:var(--vp-muted); }
#emote-wheel .ew-styles { display:flex; flex-wrap:wrap; justify-content:center; gap:8px; max-width:100%; }
#emote-wheel .ew-chip.on { background:var(--vp-accent); color:var(--vp-ink); text-shadow:none; }
#emote-wheel .ew-hint { text-align:center; padding:6px 12px; border-radius:var(--vp-radius); background:var(--vp-bg); }
`;
