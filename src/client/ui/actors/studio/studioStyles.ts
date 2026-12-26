export function ensureStudioStyles() {
	if (document.getElementById("viper-actor-studio-style")) return;
	const style = document.createElement("style"); style.id = "viper-actor-studio-style";
	style.textContent = `
body.viper-actor-studio #editor-hierarchy-explorer, body.viper-actor-studio #viper-editor-quick, body.viper-actor-studio #inventory-container, body.viper-actor-studio #crosshair, body.viper-actor-studio #chat-hint, body.viper-actor-studio #viper-gizmo-mode-badge, body.viper-actor-studio #aerial-grid-status, body.viper-actor-studio .vat-prompt { display:none!important }
#viper-actor-studio { position:fixed; inset:0; z-index:1200; pointer-events:none; color:#d6e9ec; font:13px system-ui }
#viper-actor-studio .st-bar { position:absolute; top:0; left:0; right:0; height:44px; display:flex; align-items:center; gap:4px; padding:0 8px; box-sizing:border-box; background:#101e25; pointer-events:auto }
#viper-actor-studio strong { white-space:nowrap; margin-right:8px }
#viper-actor-studio button { color:inherit; background:#203740; border:1px solid #36535c; border-radius:4px; padding:6px; cursor:pointer; white-space:nowrap }
#viper-actor-studio button.on { background:#28616b }
#viper-actor-studio button:focus-visible { outline:2px solid #5ce1e6 }
#viper-actor-studio [role=status] { margin-left:auto; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
#viper-actor-studio .st-list { position:absolute; left:0; top:44px; bottom:0; width:var(--st-left); padding:4px; box-sizing:border-box; background:#15252d; pointer-events:auto; display:flex; flex-direction:column; gap:4px; overflow:auto }
@media(max-width:1499px) { #viper-actor-studio .st-list.expanded { width:184px } }
#viper-actor-studio .st-list button { overflow:hidden; text-overflow:ellipsis; flex-shrink:0 }
#viper-actor-studio.maximized .st-list { display:none }
#viper-actor-studio .st-orientation { position:absolute; top:52px; right:calc(var(--st-right) + 8px); pointer-events:auto }
#viper-actor-studio .st-help { position:absolute; right:0; top:44px; bottom:0; width:var(--st-right); box-sizing:border-box; padding:16px; background:#15252d; pointer-events:auto; line-height:1.8 }
body.viper-actor-studio:has(#viper-actor-panel.open) #viper-actor-studio .st-help, #viper-actor-studio.maximized .st-help { display:none }
body.viper-actor-studio #viper-actor-panel.open { position:fixed; top:44px; right:0; bottom:0; width:var(--st-right); max-width:none; border-radius:0; box-shadow:none; z-index:1210 }
body.viper-actor-studio #viper-actor-panel .va-studio-open, body.viper-actor-studio #viper-actor-panel .va-close, body.viper-actor-studio #viper-actor-panel .va-expand, body.viper-actor-studio #viper-actor-panel .va-foot { display:none!important }
body.viper-actor-studio:has(#viper-actor-studio.maximized) #viper-actor-panel { display:none!important }
body.viper-actor-studio .va-hintbar { left:calc(var(--st-left) + (100% - var(--st-left) - var(--st-right)) / 2); top:48px }
`; document.head.append(style);
}
