const STYLE_ID = "vp-hud-suppression-style";
const counts: Record<string, number> = {};

function ensureStyle(): void {
  if (
    typeof document === "undefined" ||
    typeof document.getElementById !== "function" ||
    !document.head ||
    document.getElementById(STYLE_ID)
  ) {
    return;
  }
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = [
    "body.vp-hud-suppressed [data-hud-suppressible='true']",
    "body.vp-hud-suppressed [data-hud-suppressible='true'] *",
  ].join(", ") + " { visibility: hidden !important; }";
  document.head.appendChild(style);
}

function apply(): void {
  if (typeof document === "undefined") return;
  const active = Object.values(counts).some((n) => n > 0);
  document.body?.classList?.toggle?.("vp-hud-suppressed", active);
}

export function suppressHud(reason: string): void {
  ensureStyle();
  counts[reason] = (counts[reason] || 0) + 1;
  apply();
}

export function releaseHud(reason: string): void {
  counts[reason] = Math.max(0, (counts[reason] || 0) - 1);
  apply();
}

export function resetHud(reason: string): void {
  counts[reason] = 0;
  apply();
}

export function isHudSuppressed(): boolean {
  return Object.values(counts).some((n) => n > 0);
}
