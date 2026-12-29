export type RowMenuItem = { label: string; hint?: string; disabled?: boolean; danger?: boolean; run: () => void } | "separator";
let currentClose: (() => void) | null = null;

export function openRowMenu({ x, y, items, returnFocus }: { x: number; y: number; items: RowMenuItem[]; returnFocus: HTMLElement }): void {
 currentClose?.();
 const menu = document.createElement("div");
 menu.setAttribute("role", "menu");
 menu.tabIndex = -1;
 menu.style.cssText = "position:fixed;z-index:10000;min-width:190px;max-width:100vw;max-height:100vh;overflow:auto;box-sizing:border-box;padding:4px;background:#202733;color:white;border:1px solid #64748b;border-radius:5px;box-shadow:0 4px 18px #0009;font:12px sans-serif";
 const enabled: HTMLButtonElement[] = [];
 let closed = false;
 const close = () => {
  if (closed) return;
  closed = true;
  document.removeEventListener("pointerdown", outside, true);
  document.removeEventListener("focusin", focusOutside, true);
  window.removeEventListener("blur", close);
  window.removeEventListener("scroll", close, true);
  window.removeEventListener("resize", close);
  menu.remove();
  if (currentClose === close) currentClose = null;
  returnFocus.focus({ preventScroll: true });
 };
 const outside = (event: Event) => { if (!menu.contains(event.target as Node)) close(); };
 const focusOutside = (event: Event) => { if (!menu.contains(event.target as Node)) close(); };
 for (const item of items) {
  if (item === "separator") { const line = document.createElement("div"); line.setAttribute("role", "separator"); line.style.cssText = "border-top:1px solid #475569;margin:4px 0"; menu.appendChild(line); continue; }
  const button = document.createElement("button"); button.type = "button"; button.setAttribute("role", "menuitem"); button.disabled = !!item.disabled; button.tabIndex = -1;
  button.style.cssText = `display:flex;justify-content:space-between;gap:24px;width:100%;padding:6px 8px;border:0;background:transparent;color:${item.danger ? "#fca5a5" : "inherit"};text-align:left;font:inherit;cursor:pointer`;
  const label = document.createElement("span"); label.textContent = item.label; button.appendChild(label);
  if (item.hint) { const hint = document.createElement("span"); hint.textContent = item.hint; hint.style.opacity = ".65"; button.appendChild(hint); }
  if (!item.disabled) enabled.push(button); else button.style.opacity = ".45";
  button.addEventListener("click", () => { if (!closed && !item.disabled) { close(); item.run(); } });
  menu.appendChild(button);
 }
 menu.addEventListener("keydown", (event: KeyboardEvent) => {
  event.stopPropagation();
  const index = enabled.indexOf(document.activeElement as HTMLButtonElement);
  if (event.key === "Escape") { event.preventDefault(); close(); }
  else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (!event.repeat) enabled[index]?.click(); }
  else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
   event.preventDefault(); if (!enabled.length) return;
   const next = event.key === "Home" ? 0 : event.key === "End" ? enabled.length - 1 : index < 0 ? (event.key === "ArrowDown" ? 0 : enabled.length - 1) : (index + (event.key === "ArrowDown" ? 1 : -1) + enabled.length) % enabled.length;
   enabled[next].focus();
  }
 });
 menu.addEventListener("keyup", event => event.stopPropagation());
 document.body.appendChild(menu);
 const rect = menu.getBoundingClientRect();
 menu.style.left = `${Math.max(0, Math.min(x, window.innerWidth - rect.width))}px`;
 menu.style.top = `${Math.max(0, Math.min(y, window.innerHeight - rect.height))}px`;
 currentClose = close;
 document.addEventListener("pointerdown", outside, true);
 document.addEventListener("focusin", focusOutside, true);
 window.addEventListener("blur", close);
 window.addEventListener("scroll", close, true);
 window.addEventListener("resize", close);
 (enabled[0] ?? menu).focus();
}
