const STYLE_ID = "viper-hud-suppression-style";
const counts: Record<string, number> = {};
function ensureStyle(): void {
    if (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.head || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
        "body.viper-hud-suppressed [data-hud-suppressible='true']",
        "body.viper-hud-suppressed [data-hud-suppressible='true'] *",
        "body.viper-hud-suppressed #inventory-container",
        "body.viper-hud-suppressed #inventory-container *",
        "body.viper-hud-suppressed #chat-hint",
        "body.viper-hud-suppressed #hud-health",
        "body.viper-hud-suppressed #hud-health *",
        "body.viper-hud-suppressed #hud-stamina",
        "body.viper-hud-suppressed #hud-stamina *",
        "body.viper-hud-suppressed #hud-jump",
        "body.viper-hud-suppressed #hud-jump *",
    ].join(", ") + " { visibility: hidden !important; }";
    document.head.appendChild(style);
}
function apply(): void {
    if (typeof document === "undefined") return;
    const active = Object.values(counts).some((n) => n > 0);
    document.body?.classList?.toggle?.("viper-hud-suppressed", active);
}
export function suppressGameHud(reason: string): void { ensureStyle(); counts[reason] = (counts[reason] || 0) + 1; apply(); }
export function releaseGameHud(reason: string): void { counts[reason] = Math.max(0, (counts[reason] || 0) - 1); apply(); }
export function resetGameHud(reason: string): void { counts[reason] = 0; apply(); }
