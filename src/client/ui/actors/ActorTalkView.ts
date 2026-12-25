import type { TalkView } from '../../../../server/shared/actorTalk';
import { ensureViperTheme } from '../viperTheme';

/** `half` = half the width of the character on screen, to stand beside it when there is no room above. */
export interface ScreenPoint { x: number; y: number; visible: boolean; half?: number }

const STYLE_ID = 'viper-actor-talk-style';
const CSS = `
.vat-bubble,.vat-prompt,.vat-dialog { position:fixed; z-index:9000; box-sizing:border-box; color:var(--viper-text); background:var(--viper-surface); border:1px solid var(--viper-accent); border-radius:var(--viper-radius-md); font-family:var(--viper-font-ui); box-shadow:0 8px 24px rgba(0,0,0,.4); }
.vat-bubble { z-index:8900; top:0; left:0; max-width:calc(100vw - 24px); padding:8px 12px; overflow-wrap:anywhere; transition:opacity 180ms; pointer-events:none; }
.vat-name { font-family:var(--viper-font-display); font-weight:700; color:var(--viper-accent); }
.vat-prompt { bottom:calc(112px + env(safe-area-inset-bottom)); left:50%; transform:translateX(-50%); min-height:44px; padding:8px 16px; cursor:pointer; }
.vat-dialog { bottom:calc(12px + env(safe-area-inset-bottom)); left:50%; transform:translateX(-50%); width:min(680px, calc(100vw - 24px)); max-height:60vh; display:flex; flex-direction:column; padding:16px; gap:10px; }
.vat-dialog.vat-menu { width:min(340px, calc(100vw - 24px)); left:calc(50% + 24px); top:50%; bottom:auto; transform:translateY(-50%); }
.vat-dialog.vat-over { width:min(340px, calc(100vw - 24px)); max-height:46vh; padding:12px; }
body.viper-actor-shot :is(#inventory-container, #crosshair, #chat-hint) { visibility:hidden !important; }
.vat-header { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.vat-content { overflow-y:auto; min-height:0; }
.vat-message { font-size:16px; line-height:1.5; white-space:pre-wrap; overflow-wrap:anywhere; margin-bottom:12px; }
.vat-choices { display:flex; flex-direction:column; gap:8px; }
.vat-button { min-height:44px; border:1px solid rgba(148,163,184,.35); border-radius:var(--viper-radius-sm); color:var(--viper-text); background:var(--viper-bg); font:15px var(--viper-font-ui); text-align:left; padding:8px 12px; cursor:pointer; }
.vat-button:hover { border-color:var(--viper-accent); }
.vat-button:focus-visible,.vat-prompt:focus-visible { outline:2px solid var(--viper-accent); outline-offset:2px; }
@media(min-width:1000px) { body.viper-actor-open .vat-dialog:not(.vat-menu),body.viper-actor-open .vat-prompt { left:calc((100% - var(--va-panel, 0px)) / 2); max-width:calc(100vw - var(--va-panel, 0px) - 24px); } body.viper-actor-open .vat-dialog.vat-menu { left:calc((100% - var(--va-panel, 0px)) / 2 + 24px); } }
@media(max-width:699px) { .vat-dialog.vat-menu { left:50%; top:auto; bottom:calc(12px + env(safe-area-inset-bottom)); transform:translateX(-50%); } }
@media(prefers-reduced-motion:reduce) { .vat-bubble { transition:none; } }
`;

type Bubble = { node: HTMLDivElement; name: HTMLDivElement; text: HTMLDivElement; timer: ReturnType<typeof setTimeout> | null };

export class ActorTalkView {
  private bubbles = new Map<string, Bubble>();
  private prompt: HTMLButtonElement | null = null;
  private dialog: HTMLDivElement | null = null;
  private buttons: HTMLButtonElement[] = [];
  private exitButton: HTMLButtonElement | null = null;
  private choices: TalkView['choices'] = [];
  private step = 0;
  private callbacks: { choose(choiceId: string, step: number): void; exit(): void } | null = null;
  private disposed = false;

  constructor(private readonly host: HTMLElement = document.body) {
    ensureViperTheme();
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      document.head.appendChild(style);
    }
  }

  setBubble(id: string, name: string, text: string): void {
    if (this.disposed) return;
    let bubble = this.bubbles.get(id);
    if (!bubble) {
      const node = document.createElement('div');
      node.className = 'vat-bubble';
      node.style.visibility = 'hidden';
      const nameNode = document.createElement('div'); nameNode.className = 'vat-name';
      const textNode = document.createElement('div');
      node.append(nameNode, textNode); this.host.appendChild(node);
      bubble = { node, name: nameNode, text: textNode, timer: null };
      this.bubbles.set(id, bubble);
    }
    if (bubble.timer !== null) { clearTimeout(bubble.timer); bubble.timer = null; }
    bubble.node.style.opacity = '1';
    bubble.name.textContent = name; bubble.text.textContent = text;
  }

  /** What is left of the window: Actors Studio covers the edges. */
  private free() {
    const px = (name: string) => parseFloat(document.body.style.getPropertyValue?.(name)) || 0;
    return { left: px('--vas-left') + 12, top: px('--vas-top') + 12, right: window.innerWidth - px('--vas-right') - 12, bottom: window.innerHeight - px('--vas-bottom') - 12 };
  }

  moveBubble(id: string, at: ScreenPoint): void {
    const bubble = this.bubbles.get(id);
    if (!bubble) return;
    bubble.node.style.visibility = at.visible ? 'visible' : 'hidden';
    if (!at.visible) return;
    const rect = bubble.node.getBoundingClientRect();
    const free = this.free();
    const x = Math.max(free.left, Math.min(at.x - rect.width / 2, free.right - rect.width));
    const y = Math.max(free.top, Math.min(at.y - rect.height, free.bottom - rect.height));
    bubble.node.style.transform = `translate(${x}px, ${y}px)`;
  }

  removeBubble(id: string): void {
    const bubble = this.bubbles.get(id);
    if (!bubble || bubble.timer !== null) return;
    bubble.node.style.opacity = '0';
    bubble.timer = setTimeout(() => { bubble.node.remove(); this.bubbles.delete(id); }, 180);
  }

  setPrompt(text: string | null, onPress?: () => void): void {
    this.prompt?.remove(); this.prompt = null;
    if (text === null || this.disposed) return;
    const button = document.createElement('button'); button.type = 'button'; button.className = 'vat-prompt';
    button.textContent = text; button.onclick = onPress ?? null;
    this.host.appendChild(button); this.prompt = button;
  }

  openTalk(view: TalkView, step: number, on: { choose(choiceId: string, step: number): void; exit(): void }): void {
    if (this.disposed) return;
    if (!this.dialog) {
      this.dialog = document.createElement('div');
      this.dialog.setAttribute('role', 'dialog');
      this.host.appendChild(this.dialog);
      window.addEventListener('keydown', this.onKeyDown, true);
    }
    const dialog = this.dialog;
    dialog.className = `vat-dialog${view.style === 'menu' ? ' vat-menu' : view.style === 'bubble' ? ' vat-over' : ''}`;
    if (view.style !== 'bubble') dialog.style.cssText = '';
    dialog.setAttribute('aria-label', view.actorName);
    dialog.replaceChildren();
    this.step = step; this.callbacks = on; this.choices = view.choices.slice(0, 5);
    const header = document.createElement('div'); header.className = 'vat-header';
    const name = document.createElement('div'); name.className = 'vat-name'; name.textContent = view.actorName;
    const exit = document.createElement('button'); exit.type = 'button'; exit.className = 'vat-button'; exit.textContent = 'Salir';
    exit.onclick = () => this.callbacks?.exit(); this.exitButton = exit;
    header.append(name, exit);
    const content = document.createElement('div'); content.className = 'vat-content';
    const message = document.createElement('div'); message.className = 'vat-message'; message.setAttribute('aria-live', 'polite'); message.textContent = view.text;
    const choices = document.createElement('div'); choices.className = 'vat-choices';
    this.buttons = this.choices.map((choice, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'vat-button';
      button.textContent = `${index + 1} · ${choice.label}`;
      button.onclick = () => this.callbacks?.choose(choice.id, this.step);
      choices.appendChild(button); return button;
    });
    content.append(message, choices); dialog.append(header, content);
    (this.buttons[0] ?? exit).focus();
  }

  /** Keeps a talk shown over its character there; when the character is off screen it waits at the bottom. */
  moveTalk(at: ScreenPoint): void {
    const { dialog } = this;
    if (!dialog?.classList.contains('vat-over')) return;
    if (!at.visible) { dialog.style.cssText = ''; return; }
    const { width, height } = dialog.getBoundingClientRect(), free = this.free(), clamp = (value: number, size: number, from: number, to: number) => Math.round(Math.max(from, Math.min(value, to - size)));
    const panel = parseFloat(getComputedStyle(document.body).getPropertyValue('--va-panel')) || 0;
    const right = free.right - (free.top > 12 ? 0 : panel), half = at.half ?? 0, above = at.y - height >= free.top;
    const beside = at.x + half + width <= right ? at.x + half : at.x - half - width >= free.left ? at.x - half - width : at.x - width / 2;
    dialog.style.cssText = `left:${clamp(above ? at.x - width / 2 : beside, width, free.left, right)}px;top:${clamp(above ? at.y - height : at.y, height, free.top, free.bottom)}px;bottom:auto;transform:none`;
  }

  closeTalk(): void {
    if (!this.dialog) return;
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.dialog.remove(); this.dialog = null; this.buttons = []; this.exitButton = null; this.callbacks = null; this.choices = [];
  }

  get isOpen(): boolean { return this.dialog !== null; }

  dispose(): void {
    if (this.disposed) return;
    this.closeTalk(); this.prompt?.remove(); this.prompt = null;
    for (const bubble of this.bubbles.values()) { if (bubble.timer !== null) clearTimeout(bubble.timer); bubble.node.remove(); }
    this.bubbles.clear(); this.disposed = true;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const index = Number(event.key) - 1;
    if (/^[1-5]$/.test(event.key) && this.choices[index]) {
      event.preventDefault(); event.stopPropagation(); this.callbacks?.choose(this.choices[index]!.id, this.step); return;
    }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && this.buttons.length) {
      event.preventDefault(); event.stopPropagation();
      const current = this.buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = current < 0 ? (event.key === 'ArrowDown' ? 0 : this.buttons.length - 1) : (current + (event.key === 'ArrowDown' ? 1 : -1) + this.buttons.length) % this.buttons.length;
      this.buttons[next]!.focus(); return;
    }
    if (event.key === 'Tab' && this.exitButton) {
      event.preventDefault(); event.stopPropagation();
      const focusable = [...this.buttons, this.exitButton];
      const current = focusable.indexOf(document.activeElement as HTMLButtonElement);
      const next = current < 0 ? (event.shiftKey ? focusable.length - 1 : 0) : (current + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
      focusable[next]!.focus();
    }
  };
}
