export const ACTOR_TALK_CSS = `
.vat-bubble, .vat-prompt, .vat-dialog {
  position: fixed;
  z-index: 9000;
  box-sizing: border-box;
  color: var(--vp-text);
  background: var(--vp-panel);
  border: 1.5px solid var(--vp-cyan);
  border-radius: var(--vp-radius);
  font-family: var(--vp-font);
  box-shadow: var(--vp-shadow-card);
}
.vat-bubble {
  z-index: 8900;
  top: 0;
  left: 0;
  max-width: calc(100vw - 24px);
  padding: 8px 12px;
  overflow-wrap: anywhere;
  transition: opacity 180ms;
  pointer-events: none;
}
.vat-name {
  font-family: var(--vp-font-display);
  font-weight: 700;
  color: var(--vp-cyan);
}
.vat-prompt {
  bottom: calc(112px + env(safe-area-inset-bottom));
  left: 50%;
  transform: translateX(-50%);
  min-height: 44px;
  padding: 8px 16px;
  cursor: pointer;
}
.vat-dialog {
  bottom: calc(12px + env(safe-area-inset-bottom));
  left: 50%;
  transform: translateX(-50%);
  width: min(680px, calc(100vw - 24px));
  max-height: 60vh;
  display: flex;
  flex-direction: column;
  padding: 16px;
  gap: 10px;
}
.vat-dialog.vat-menu {
  width: min(340px, calc(100vw - 24px));
  left: calc(50% + 24px);
  top: 50%;
  bottom: auto;
  transform: translateY(-50%);
}
.vat-dialog.vat-over {
  width: min(340px, calc(100vw - 24px));
  max-height: 46vh;
  padding: 12px;
}
body.viper-actor-shot :is(#inventory-container, #crosshair, #chat-hint) {
  visibility: hidden !important;
}
.vat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.vat-content {
  overflow-y: auto;
  min-height: 0;
}
.vat-message {
  font-size: var(--vp-text-lg);
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin-bottom: 12px;
}
.vat-choices {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.vat-button {
  min-height: 44px;
  border: 1.5px solid var(--vp-border-normal);
  border-radius: var(--vp-radius-sm);
  color: var(--vp-text);
  background: var(--vp-bg);
  font: var(--vp-text-md) var(--vp-font);
  text-align: left;
  padding: 8px 12px;
  cursor: pointer;
}
.vat-button:hover {
  border-color: var(--vp-cyan);
  background: var(--vp-surface-hover);
}
.vat-button:focus-visible, .vat-prompt:focus-visible {
  outline: 2px solid var(--vp-cyan);
  outline-offset: 2px;
}
.va-nameplate {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 900;
  pointer-events: none;
  text-align: center;
  color: var(--vp-text);
  text-shadow: 0 1px 3px var(--vp-ink), 0 0 5px var(--vp-ink);
  font: var(--vp-text-md) var(--vp-font);
  white-space: nowrap;
  transform-origin: top left;
  visibility: hidden;
}
.va-nameplate-name {
  font-weight: 700;
}
.va-nameplate-title {
  font-size: var(--vp-text-xs);
}
@media (min-width: 1000px) {
  body.viper-actor-open .vat-dialog:not(.vat-menu),
  body.viper-actor-open .vat-prompt {
    left: calc((100% - var(--va-panel, 0px)) / 2);
    max-width: calc(100vw - var(--va-panel, 0px) - 24px);
  }
  body.viper-actor-open .vat-dialog.vat-menu {
    left: calc((100% - var(--va-panel, 0px)) / 2 + 24px);
  }
}
@media (max-width: 699px) {
  .vat-dialog.vat-menu {
    left: 50%;
    top: auto;
    bottom: calc(12px + env(safe-area-inset-bottom));
    transform: translateX(-50%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .vat-bubble { transition: none; }
}
`;
