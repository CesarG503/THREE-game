/**
 * Scoped stylesheet for the vanilla theme pack — **Toon / Cartoon Edition**.
 * Every rule is scoped under `:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"])`
 * and consumes `--vp-*` tokens so themes extending `vanilla` inherit friendly fallback styles
 * while keeping zero specificity for overrides.
 */
export const VANILLA_THEME_CSS = `
@keyframes vpCounterPop {
  0%   { transform: scale(1) rotate(0deg); }
  38%  { transform: scale(1.22) rotate(-4deg); }
  70%  { transform: scale(0.96) rotate(2deg); }
  100% { transform: scale(1) rotate(0deg); }
}

@keyframes vpFloatOut {
  0%   { transform: translate(-50%, -50%) scale(0.55) rotate(-6deg); opacity: 0; }
  18%  { transform: translate(-50%, -102%) scale(1.28) rotate(3deg); opacity: 1; }
  34%  { transform: translate(-50%, -118%) scale(1.05) rotate(-1deg); opacity: 1; }
  100% { transform: translate(-50%, -210%) scale(0.95) rotate(0deg); opacity: 0; }
}

@keyframes vpToonStripeSlide {
  from { background-position: 0 0, 0 0; }
  to   { background-position: 28px 0, 0 0; }
}

@keyframes vpToonStripeSlideY {
  from { background-position: 0 0, 0 0; }
  to   { background-position: 0 -28px, 0 0; }
}

/* ---- Meter (candy glossy bar / chunky circle / cartoon hearts / bold simple) ---- */
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter {
  display: flex;
  align-items: center;
  gap: var(--vp-space-2, 8px);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter--vertical {
  flex-direction: column-reverse;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter-track {
  position: relative;
  overflow: hidden;
  box-sizing: border-box;
  width: var(--vp-meter-w, 260px);
  height: var(--vp-meter-h, 14px);
  min-height: 8px;
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 32px);
  border-radius: var(--vp-radius-pill, 9999px);
  background: var(--vp-panel-3, #1f2648);
  border: 2px solid var(--vp-ink, #101429);
  box-shadow: inset 0 2px 0 rgba(16, 20, 41, 0.45), 0 2px 0 var(--vp-ink, #101429);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter-track::after {
  content: "";
  position: absolute;
  left: 6px;
  right: 6px;
  top: 2px;
  height: 30%;
  border-radius: 9999px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.42), rgba(255, 255, 255, 0));
  pointer-events: none;
  z-index: 2;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter-fill {
  width: calc(var(--vp-pct, 100) * 1%);
  height: 100%;
  border-radius: var(--vp-radius-pill, 9999px);
  background-image:
    linear-gradient(
      -45deg,
      rgba(255, 255, 255, 0.18) 25%,
      transparent 25%,
      transparent 50%,
      rgba(255, 255, 255, 0.18) 50%,
      rgba(255, 255, 255, 0.18) 75%,
      transparent 75%,
      transparent
    ),
    linear-gradient(90deg, var(--vp-color-start, var(--vp-danger)), var(--vp-color-end, #ff9b70));
  background-size: 28px 28px, 100% 100%;
  background-repeat: repeat, no-repeat;
  background-position: 0 0, 0 0;
  animation: vpToonStripeSlide 1.2s linear infinite;
  box-shadow: inset 0 -3px 0 rgba(16, 20, 41, 0.2);
  transition: width 200ms var(--vp-ease, cubic-bezier(0.34, 1.56, 0.64, 1)),
              height 200ms var(--vp-ease, cubic-bezier(0.34, 1.56, 0.64, 1));
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter--vertical .vp-meter-fill {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100%;
  height: calc(var(--vp-pct, 100) * 1%);
  background-image:
    linear-gradient(
      -45deg,
      rgba(255, 255, 255, 0.18) 25%,
      transparent 25%,
      transparent 50%,
      rgba(255, 255, 255, 0.18) 50%,
      rgba(255, 255, 255, 0.18) 75%,
      transparent 75%,
      transparent
    ),
    linear-gradient(to top, var(--vp-color-start, var(--vp-danger)), var(--vp-color-end, #ff9b70));
  background-size: 28px 28px, 100% 100%;
  background-repeat: repeat, no-repeat;
  background-position: 0 0, 0 0;
  animation: vpToonStripeSlideY 1.2s linear infinite;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter-text {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--vp-text, #fffdf5);
  font-family: var(--vp-font-display, system-ui, sans-serif);
  font-size: clamp(9px, 1.5vmin, 14px);
  font-weight: 900;
  letter-spacing: 0.03em;
  paint-order: stroke fill;
  -webkit-text-stroke: 3px var(--vp-ink, #101429);
  pointer-events: none;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter-circle {
  width: clamp(44px, 7vmin, 72px);
  height: clamp(44px, 7vmin, 72px);
  transform: rotate(-90deg);
  filter: drop-shadow(0 4px 0 var(--vp-ink, #101429));
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter-circle-bg {
  fill: var(--vp-panel-3, #1f2648);
  stroke: var(--vp-ink, #101429);
  stroke-width: 14;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter-circle-fill {
  fill: transparent;
  stroke: var(--vp-color-start, var(--vp-accent));
  stroke-width: 10;
  stroke-linecap: round;
  stroke-dasharray: 251.33;
  stroke-dashoffset: calc(251.33 * (1 - var(--vp-ratio, 1)));
  transition: stroke-dashoffset 180ms var(--vp-ease, ease);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter-hearts {
  font-size: clamp(18px, 3vmin, 28px);
  color: var(--vp-color-start, var(--vp-danger));
  letter-spacing: 0.06em;
  filter: drop-shadow(0 3px 0 var(--vp-ink, #101429));
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter-simple {
  font-family: var(--vp-font-display, system-ui, sans-serif);
  font-size: clamp(24px, 4.8vmin, 44px);
  font-weight: 900;
  color: var(--vp-color-start, var(--vp-danger));
  paint-order: stroke fill;
  -webkit-text-stroke: 5px var(--vp-ink, #101429);
  filter: drop-shadow(0 4px 0 var(--vp-ink, #101429));
}

/* ---- Hotbar / Inventory (chunky toy slot tray) ---- */
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar {
  display: grid;
  gap: var(--vp-hotbar-pad, 8px);
  padding: var(--vp-hotbar-pad, 10px);
  max-width: calc(100vw - 24px);
  grid-template-columns: repeat(var(--vp-hotbar-cols, 9), var(--vp-slot-size, 50px));
  grid-auto-rows: var(--vp-slot-size, 50px);
  background: var(--vp-panel, #283059);
  border: 3px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-lg, 22px);
  box-shadow: inset 0 3px 0 rgba(255, 255, 255, 0.16), 0 6px 0 var(--vp-ink, #101429);
  box-sizing: border-box;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar--free {
  display: block;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar-slot {
  position: relative;
  width: var(--vp-slot-size, 50px);
  height: var(--vp-slot-size, 50px);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--vp-radius, 14px);
  border: 2.5px solid var(--vp-ink, #101429);
  background: var(--vp-panel-3, #1f2648);
  color: var(--vp-text, #fffdf5);
  font-family: var(--vp-font-display, system-ui, sans-serif);
  cursor: pointer;
  user-select: none;
  box-sizing: border-box;
  box-shadow: inset 0 3px 0 rgba(16, 20, 41, 0.45), 0 3px 0 var(--vp-ink, #101429);
  transition: transform var(--vp-dur-fast, 140ms) var(--vp-ease, cubic-bezier(0.34, 1.56, 0.64, 1)),
              border-color var(--vp-dur-fast, 140ms) var(--vp-ease, ease),
              background var(--vp-dur-fast, 140ms) var(--vp-ease, ease),
              box-shadow var(--vp-dur-fast, 140ms) var(--vp-ease, ease);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar-slot:hover {
  background: var(--vp-panel-2, #333c6e);
  transform: translateY(-2px);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar-slot.is-active {
  background: linear-gradient(180deg, color-mix(in srgb, var(--vp-accent) 45%, #fff), var(--vp-accent));
  border: 3px solid var(--vp-amber, #ffd447);
  color: var(--vp-ink, #101429);
  transform: translateY(-4px) scale(1.06);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.55), 0 0 0 2px var(--vp-ink, #101429), 0 6px 0 var(--vp-ink, #101429);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar-slot.is-drag-over {
  border-color: var(--vp-amber, #ffd447);
  transform: scale(1.05);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar-slot-num {
  position: absolute;
  top: 2px;
  left: 4px;
  z-index: 2;
  min-width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 2px;
  border-radius: 5px;
  background: var(--vp-panel-2, #333c6e);
  border: 1.5px solid var(--vp-ink, #101429);
  font-size: clamp(8px, 1.1vmin, 10px);
  color: var(--vp-text, #fffdf5);
  font-weight: 900;
  line-height: 1;
  pointer-events: none;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar-slot.is-active .vp-hotbar-slot-num {
  background: var(--vp-amber, #ffd447);
  color: var(--vp-ink, #101429);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar-slot-icon {
  position: relative;
  z-index: 1;
  width: 72%;
  height: 72%;
  object-fit: contain;
  pointer-events: none;
  filter: drop-shadow(0 2px 0 rgba(16, 20, 41, 0.55));
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar-slot-label {
  position: relative;
  z-index: 1;
  font-size: 10px;
  font-weight: 800;
  text-align: center;
  padding: 0 3px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
  pointer-events: none;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar-durability {
  position: absolute;
  width: 68%;
  height: 7px;
  left: 16%;
  bottom: 2px;
  z-index: 2;
  pointer-events: none;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-hotbar-slot-count {
  position: absolute;
  right: 3px;
  bottom: 2px;
  z-index: 2;
  padding: 0 4px;
  border-radius: 6px;
  background: var(--vp-ink, #101429);
  font-size: 10px;
  font-weight: 900;
  color: var(--vp-amber, #ffd447);
  line-height: 1.3;
  pointer-events: none;
}

/* ---- Timer (3 playful cartoon variants) ---- */
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-timer {
  display: flex;
  align-items: center;
  justify-content: center;
  font-variant-numeric: tabular-nums;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-timer--style1 {
  font-family: var(--vp-font-display, system-ui, sans-serif);
  font-size: clamp(22px, 4.2vmin, 38px);
  font-weight: 900;
  color: var(--vp-ink, #101429);
  background: linear-gradient(180deg, var(--vp-accent-hover, #6ee4ff), var(--vp-accent, #33d6ff));
  padding: clamp(6px, 1.2vmin, 10px) clamp(16px, 3vmin, 30px);
  border-radius: var(--vp-radius-pill, 9999px);
  border: 3px solid var(--vp-ink, #101429);
  box-shadow: inset 0 3px 0 rgba(255, 255, 255, 0.5), 0 5px 0 var(--vp-ink, #101429);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-timer--style2 {
  font-family: var(--vp-font-display, system-ui, sans-serif);
  font-size: clamp(28px, 5vmin, 48px);
  font-weight: 900;
  color: var(--vp-text, #fffdf5);
  paint-order: stroke fill;
  -webkit-text-stroke: 6px var(--vp-ink, #101429);
  filter: drop-shadow(0 4px 0 var(--vp-ink, #101429));
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-timer--style3 {
  font-family: var(--vp-font-display, system-ui, sans-serif);
  font-size: clamp(22px, 4vmin, 36px);
  font-weight: 900;
  letter-spacing: 0.04em;
  color: var(--vp-ink, #101429);
  background: linear-gradient(180deg, #ffe680, var(--vp-amber, #ffd447));
  padding: 6px clamp(18px, 4vmin, 36px);
  border-radius: var(--vp-radius-md, 18px);
  border: 3px solid var(--vp-ink, #101429);
  box-shadow: inset 0 3px 0 rgba(255, 255, 255, 0.55), 0 6px 0 var(--vp-ink, #101429);
}

/* ---- Counter (sticker pill badge) ---- */
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-counter {
  display: flex;
  align-items: center;
  gap: var(--vp-space-2, 8px);
  padding: clamp(6px, 1vmin, 9px) clamp(12px, 2vmin, 18px);
  font-size: clamp(16px, 2.5vmin, 22px);
  background: var(--vp-panel, #283059);
  border: 3px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-pill, 9999px);
  color: var(--vp-counter-color, #ff8243);
  font-family: var(--vp-font-display, system-ui, sans-serif);
  font-weight: 900;
  paint-order: stroke fill;
  -webkit-text-stroke: 3px var(--vp-ink, #101429);
  user-select: none;
  box-shadow: inset 0 3px 0 rgba(255, 255, 255, 0.18), 0 5px 0 var(--vp-ink, #101429);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-counter-icon {
  width: 1.25em;
  height: 1.25em;
  object-fit: contain;
  filter: drop-shadow(0 2px 0 var(--vp-ink, #101429));
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-counter.is-pulse {
  animation: vpCounterPop 240ms var(--vp-ease, cubic-bezier(0.34, 1.56, 0.64, 1));
}

/* ---- Prompts (bubbly comic speech pills & 3D keycaps) ---- */
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt {
  transform: translate(-50%, -50%);
  align-items: center;
  font-family: var(--vp-font-display, system-ui, sans-serif);
  color: var(--vp-text, #fffdf5);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt--pill {
  gap: var(--vp-space-2, 8px);
  background: var(--vp-panel, #283059);
  border: 3px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-pill, 9999px);
  padding: 6px 14px 6px 7px;
  font-size: 13.5px;
  font-weight: 800;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.18), 0 4px 0 var(--vp-ink, #101429);
  white-space: nowrap;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt-key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  height: 26px;
  padding: 0 7px;
  border-radius: var(--vp-radius-sm, 10px);
  border: 2.5px solid var(--vp-ink, #101429);
  background: linear-gradient(180deg, #ffe680, var(--vp-prompt-accent, var(--vp-amber, #ffd447)));
  color: var(--vp-ink, #101429);
  font-family: var(--vp-font-display, system-ui, sans-serif);
  font-weight: 900;
  font-size: 13.5px;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.45), 0 2.5px 0 var(--vp-ink, #101429);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt--circle,
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt--progress {
  flex-direction: column;
  gap: 8px;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt-ring {
  position: relative;
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  filter: drop-shadow(0 4px 0 var(--vp-ink, #101429));
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt-ring svg {
  position: absolute;
  inset: 0;
  transform: rotate(-90deg);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt-ring-bg {
  fill: var(--vp-panel, #283059);
  stroke: var(--vp-ink, #101429);
  stroke-width: 7;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt-ring-fill {
  fill: none;
  stroke: var(--vp-prompt-accent, var(--vp-accent, #33d6ff));
  stroke-width: 5;
  stroke-linecap: round;
  stroke-dasharray: 163.36;
  stroke-dashoffset: calc(163.36 * (1 - var(--vp-progress, 0)));
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt-ring-key {
  position: relative;
  z-index: 1;
  font-family: var(--vp-font-display, sans-serif);
  font-weight: 900;
  font-size: 21px;
  paint-order: stroke fill;
  -webkit-text-stroke: 3.5px var(--vp-ink, #101429);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt-caption {
  background: var(--vp-panel, #283059);
  border: 2.5px solid var(--vp-ink, #101429);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.14), 0 3px 0 var(--vp-ink, #101429);
  padding: 4px 12px;
  border-radius: var(--vp-radius-pill, 9999px);
  font-size: 13px;
  font-weight: 800;
  white-space: nowrap;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt-bar-track {
  width: 210px;
  height: 15px;
  background: var(--vp-panel-3, #1f2648);
  border: 3px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius-pill, 9999px);
  box-shadow: 0 3px 0 var(--vp-ink, #101429);
  overflow: hidden;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-prompt-bar-fill {
  width: calc(var(--vp-progress, 0) * 100%);
  height: 100%;
  border-radius: var(--vp-radius-pill, 9999px);
  background: var(--vp-prompt-accent, var(--vp-accent, #33d6ff));
  transition: width 120ms var(--vp-ease, ease);
}

/* ---- Floating Text (comic pop numbers) ---- */
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-floating-root {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-floating-item {
  position: absolute;
  font-family: var(--vp-font-display, system-ui, sans-serif);
  font-weight: 900;
  paint-order: stroke fill;
  -webkit-text-stroke: 5px var(--vp-ink, #101429);
  filter: drop-shadow(0 4px 0 var(--vp-ink, #101429));
  pointer-events: none;
  animation: vpFloatOut 1s var(--vp-ease, ease-out) forwards;
}

/* ---- Stunt Banner (comic action badge) ---- */
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt {
  container-type: size;
  --stunt-tone: var(--vp-cyan);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt[data-status="perfect"] { --stunt-tone: var(--vp-green); }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt[data-status="rough"] { --stunt-tone: var(--vp-amber); }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt[data-status="crash"] { --stunt-tone: var(--vp-red); }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt [hidden] { display: none; }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-banner {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.46em;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  font: 800 min(4.1cqw, 10.4cqh)/1.1 var(--vp-font-display);
  font-variant-numeric: tabular-nums;
  background: radial-gradient(ellipse at top, var(--vp-panel-2), var(--vp-panel) 82%);
  border: 3px solid var(--vp-ink);
  border-radius: var(--vp-radius-lg);
  box-shadow: inset 0 3px 0 var(--vp-gloss), 0 6px 0 var(--vp-ink);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-banner:has(.vp-stunt-total:not([hidden])) { font-size: min(4cqw, 8.6cqh); }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-row {
  display: flex;
  gap: 0.5em;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-chip, :where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-total {
  display: inline-flex;
  align-items: center;
  gap: 0.38em;
  color: var(--vp-text);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-chip {
  background: var(--vp-panel-3);
  border: 0.18em solid var(--vp-ink);
  border-radius: var(--vp-radius-pill);
  padding: 0.2em 0.8em;
  box-shadow: inset 0 1px 0 var(--vp-gloss), 0 0.16em 0 var(--vp-ink);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt iconify-icon {
  width: 1em !important;
  height: 1em !important;
  color: var(--vp-cyan);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-chip--combo {
  background: linear-gradient(135deg, var(--vp-amber), var(--vp-magenta));
  color: var(--vp-ink);
  transform: rotate(-2deg);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-chip--combo iconify-icon { color: inherit; }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-landing {
  background: color-mix(in srgb, var(--stunt-tone) 12%, var(--vp-panel-3));
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-landing iconify-icon { color: var(--stunt-tone); }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-total iconify-icon, :where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt[data-status="perfect"] .vp-stunt-landing iconify-icon { color: var(--vp-amber); }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-score {
  font-size: 2.5em;
  font-weight: 900;
  color: var(--stunt-tone);
  paint-order: stroke fill;
  -webkit-text-stroke: 0.14em var(--vp-ink);
  filter: drop-shadow(0 0.1em 0 var(--vp-ink));
  line-height: 1.05;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt [data-ref="tricks"] { font-size: 0.82em; gap: 0.25em; }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt [data-ref="tricks"]:has(:nth-child(2)) { font-size: 0.64em; }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-stunt-pop .vp-stunt-score { animation: vp-stunt-pop 240ms var(--vp-ease); }
@keyframes vp-stunt-pop { from { transform: scale(1.18); } to { transform: scale(1); } }

/* ---- Territory / PaintScore (glossy cartoon paint tube) ---- */
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory {
  container-type: size;
  position: relative;
  color: var(--vp-text, #fffdf5);
  font: 900 14px/1 var(--vp-font-display, system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  max-width: calc(100vw - 24px);
  filter: drop-shadow(0 4px 0 var(--vp-ink, #101429));
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-board {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 4%;
  position: relative;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-caption {
  position: absolute;
  left: 50%;
  top: 4%;
  transform: translateX(-50%);
  font-size: min(2.4cqw, 12.5cqh);
  letter-spacing: 0.08em;
  paint-order: stroke fill;
  -webkit-text-stroke: 3.5px var(--vp-ink, #101429);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-line {
  position: relative;
  flex: 1;
  min-height: 0;
  container-type: size;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-glass {
  position: absolute;
  inset: 31% 0 0;
  overflow: hidden;
  border-radius: 999px;
  isolation: isolate;
  background: var(--vp-panel-3, #1f2648);
  border: 3px solid var(--vp-ink, #101429);
  box-shadow: inset 0 4px 0 rgba(16, 20, 41, 0.45);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-fluid {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-glass::before,
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-glass::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  z-index: 1;
  pointer-events: none;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-glass::before {
  box-shadow: inset 0 -4px 0 rgba(16, 20, 41, 0.25);
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-glass::after {
  inset: 10% 3% auto;
  height: 24%;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.34), rgba(255, 255, 255, 0));
  border-radius: 999px;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-team {
  position: absolute;
  left: 5%;
  top: 0;
  width: 38%;
  height: 100%;
  display: grid;
  grid-template-rows: 27% 47% 26%;
  align-items: center;
  z-index: 2;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-team.right { left: auto; right: 5%; text-align: right; }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-team span {
  color: var(--ink);
  font-size: min(3.4cqw, 20cqh);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  paint-order: stroke fill;
  -webkit-text-stroke: 3.5px var(--vp-ink, #101429);
  line-height: 1.3;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-team strong {
  font-size: min(6.6cqw, 36cqh);
  letter-spacing: -0.02em;
  font-weight: 900;
  paint-order: stroke fill;
  -webkit-text-stroke: 4px var(--vp-ink, #101429);
  white-space: nowrap;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-team small {
  font-size: min(3.4cqw, 19cqh);
  align-self: start;
  paint-order: stroke fill;
  -webkit-text-stroke: 2.5px var(--vp-ink, #101429);
  white-space: nowrap;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-line.solo .vp-territory-team { width: 75%; }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-line.solo .vp-territory-team span { max-width: 48%; }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-line.compact .vp-territory-glass { top: 0; }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-line.compact .vp-territory-team { width: 90%; display: flex; gap: 2cqw; }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-line.compact span { font-size: min(4cqw, 48cqh); flex: 1; color: var(--vp-text, #fffdf5); }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-line.compact strong { font-size: min(5cqw, 58cqh); order: 1; }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-line.compact small { align-self: center; font-size: min(3cqw, 42cqh); }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-team.percent-only { grid-template-rows: 31% 69%; }
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-territory-line:not(.compact) .vp-territory-team.percent-only strong { font-size: min(6.65cqw, 42cqh); }

/* ---- Mobile Touch Controls (chunky arcade buttons) ---- */
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .viper-touch-controls button {
  font-family: var(--vp-font-display, system-ui, sans-serif);
  font-weight: 800;
  border: 2.5px solid var(--vp-ink, #101429);
  border-radius: var(--vp-radius, 14px);
  background: color-mix(in srgb, var(--vp-panel, #283059) 90%, transparent);
  color: var(--vp-text, #fffdf5);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.2), 0 4px 0 var(--vp-ink, #101429);
  transition: transform 90ms var(--vp-ease, ease), background 90ms ease;
}
:where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .viper-touch-controls button:active {
  transform: translateY(3px);
  background: var(--vp-accent, #33d6ff);
  color: var(--vp-ink, #101429);
  box-shadow: 0 1px 0 var(--vp-ink, #101429);
}

@media (prefers-reduced-motion: reduce) {
  :where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-meter-fill {
    animation: none;
  }
  :where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-counter.is-pulse {
    animation: none;
  }
}
`;
