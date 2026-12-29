export const SOCIAL_CSS = `
.social-panel, .social-report { min-width: 0; }
.social-panel > :empty { display: none; }
.social-states { display: flex; flex-direction: column; }
.social-panel :is(section, details, .social-person-text), .social-invite-host .social-person-text { min-width: 0; }
.social-person { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; min-width: 0; }
.social-person-text { display: flex; flex: 1 1 110px; flex-direction: column; overflow-wrap: anywhere; }
.social-name { font-weight: 700; overflow-wrap: anywhere; }
.social-details > summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; font-weight: 700; }
.social-details > summary::after { content: "▾"; margin-left: 12px; }
.social-details[open]:not(.social-menu) > summary::after { content: "▴"; }
.social-details[open] > :not(summary) { margin-top: 12px; }
.social-menu { position: relative; flex: 0 0 auto; }
.social-menu > summary { justify-content: center; width: 44px; border-radius: 10px; font-size: 22px; list-style: none; }
.social-menu > summary:hover { background: var(--vp-panel-3); }
.social-menu > summary::after { content: none; }
.social-menu[open] > .social-menu-list { position: absolute; right: 0; top: 100%; z-index: 3; display: grid; width: 180px; margin: 4px 0 0; padding: 6px; border-radius: 10px; background: var(--vp-panel-3); }
.social-menu-list .pf-btn { justify-content: flex-start; }
.social-menu-list .pf-btn:hover { background: var(--vp-panel-2); }
.social-confirm { padding-left: 56px; align-items: flex-start; }
.social-choice { display: flex; align-items: center; gap: 12px; min-height: 44px; cursor: pointer; }
.social-choice input { width: 22px; height: 22px; flex: 0 0 auto; accent-color: #7c4dee; }
.social-reasons { padding: 0; margin: 0; border: 0; min-width: 0; }
.social-reasons legend { margin-bottom: 12px; }
.social-invite-host { position: fixed; z-index: 10070; right: max(16px, env(safe-area-inset-right)); bottom: max(16px, env(safe-area-inset-bottom)); width: min(380px, calc(100vw - 32px)); display: flex; flex-direction: column; gap: 12px; color: var(--vp-text); font: 15px/1.5 var(--vp-font); }
.social-invite-host:not(:empty) { padding: 18px; background: var(--vp-panel-3); border-radius: 12px; }
.social-invite-host * { box-sizing: border-box; }
.social-invite-host :focus-visible { outline: 2px solid var(--vp-cyan); outline-offset: 2px; }
@media (max-width: 680px) { .social-invite-host { top: max(16px, env(safe-area-inset-top)); bottom: auto; } }
`;
