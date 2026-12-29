export const CHAT_CSS = `
/* Chat unificado con el sistema Vanilla Toon (--vp-*) */
#chat-container {
  position: absolute;
  bottom: 20px;
  left: 20px;
  width: min(350px, calc(100vw - 40px));
  z-index: 100;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-family: var(--vp-font);
  color: var(--vp-text);
  box-sizing: border-box;
  pointer-events: none;
}

#chat-messages {
  max-height: 220px;
  overflow-y: auto;
  padding: 2px 4px 4px 2px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  scrollbar-width: thin;
  scrollbar-color: var(--vp-surface-hover) transparent;
}

#chat-messages:empty {
  display: none;
}

#chat-messages::-webkit-scrollbar {
  width: 6px;
}

#chat-messages::-webkit-scrollbar-track {
  background: transparent;
}

#chat-messages::-webkit-scrollbar-thumb {
  background: var(--vp-surface-hover);
  border-radius: var(--vp-radius-pill);
  border: 1px solid var(--vp-ink);
}

.chat-message {
  pointer-events: auto;
  align-self: flex-start;
  max-width: 100%;
  padding: 7px 11px;
  border-radius: var(--vp-radius-sm);
  border: 2px solid var(--vp-ink);
  background: color-mix(in srgb, var(--vp-panel) 94%, transparent);
  color: var(--vp-text);
  font-size: var(--vp-text-lg);
  font-weight: 600;
  line-height: 1.35;
  box-shadow: inset 0 1.5px 0 color-mix(in srgb, var(--vp-gloss) 75%, transparent), 0 3px 0 var(--vp-ink);
  word-wrap: break-word;
  overflow-wrap: anywhere;
  box-sizing: border-box;
  animation: vpChatPop 0.2s var(--vp-ease);
  transition: opacity 0.45s ease, transform 0.35s ease;
}

.chat-message.is-own {
  border-left: 4px solid var(--vp-cyan);
  background: color-mix(in srgb, var(--vp-cyan) 14%, var(--vp-panel));
}

.chat-message .sender {
  font-family: var(--vp-font-display);
  font-weight: 900;
  margin-right: 6px;
  text-shadow: 0 1.5px 0 var(--vp-ink);
}

.chat-message.system {
  color: var(--vp-muted);
  font-style: italic;
  background: color-mix(in srgb, var(--vp-panel-3) 92%, transparent);
}

.chat-message.is-leaving {
  opacity: 0;
  transform: translateY(-4px);
}

@keyframes vpChatPop {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

#chat-input-container {
  pointer-events: auto;
  padding: 6px;
  border-radius: var(--vp-radius);
  border: 2.5px solid var(--vp-ink);
  background: var(--vp-panel);
  box-shadow: inset 0 2px 0 color-mix(in srgb, var(--vp-gloss) 75%, transparent), 0 4px 0 var(--vp-ink);
  box-sizing: border-box;
}

#chat-input-container[hidden] {
  display: none;
}

#chat-input {
  width: 100%;
  height: 38px;
  padding: 0 12px;
  font-size: var(--vp-text-lg);
  box-sizing: border-box;
}

#chat-input:focus {
  border-color: var(--vp-border-focus);
}

#chat-hint {
  pointer-events: none;
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: var(--vp-radius-pill);
  border: 1.5px solid color-mix(in srgb, var(--vp-ink) 55%, transparent);
  background: color-mix(in srgb, var(--vp-panel) 52%, transparent);
  color: color-mix(in srgb, var(--vp-text) 78%, transparent);
  font-family: var(--vp-font-display);
  font-size: var(--vp-text-sm);
  font-weight: 700;
  letter-spacing: 0.02em;
  opacity: 0.55;
  transition: opacity 0.6s ease;
  box-sizing: border-box;
}

#chat-hint.is-quiet {
  opacity: 0.2;
}

#chat-hint.hidden {
  display: none;
}

.vp-chat-hint-desktop {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.vp-chat-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: var(--vp-radius-xs);
  border: 1.5px solid color-mix(in srgb, var(--vp-ink) 70%, transparent);
  background: color-mix(in srgb, var(--vp-panel-2) 72%, transparent);
  color: var(--vp-amber);
  font-family: var(--vp-font-mono);
  font-size: var(--vp-text-xs);
  font-weight: 800;
  line-height: 1;
  box-sizing: border-box;
}

@media (max-width: 760px) {
  #chat-container {
    left: max(10px, env(safe-area-inset-left));
    top: max(56px, env(safe-area-inset-top));
    bottom: auto;
    width: min(280px, calc(100vw - 20px));
  }
  #chat-messages {
    max-height: min(24dvh, 160px);
  }
  #chat-input {
    min-height: 44px;
    font-size: 16px;
  }
  #chat-hint .vp-chat-hint-desktop {
    display: none;
  }
  #chat-hint::after {
    content: "Toca ☰ → Chat para escribir";
    font-size: var(--vp-text-sm);
  }
}

@media (max-height: 520px) and (orientation: landscape) {
  #chat-hint .vp-chat-hint-desktop {
    display: none;
  }
  #chat-hint::after {
    content: "Toca ☰ → Chat para escribir";
    font-size: var(--vp-text-sm);
  }
}
`;
