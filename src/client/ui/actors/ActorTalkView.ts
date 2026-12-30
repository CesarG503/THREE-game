import type { TalkView } from '../../../../server/shared/actorTalk';
import { injectVpSystemStyles } from '@viper/ui-components';

/** `half` = half the width of the character on screen, to stand beside it when there is no room above. */
export interface ScreenPoint { x: number; y: number; visible: boolean; half?: number }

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
    injectVpSystemStyles();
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

  private canvasBounds() {
    const rect = document.querySelector?.("canvas")?.getBoundingClientRect();
    return rect && rect.width && rect.height ? rect : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  }

  moveBubble(id: string, at: ScreenPoint): void {
    const bubble = this.bubbles.get(id);
    if (!bubble) return;
    bubble.node.style.visibility = at.visible ? 'visible' : 'hidden';
    if (!at.visible) return;
    const rect = bubble.node.getBoundingClientRect();
    const bounds = this.canvasBounds();
    const x = Math.max(bounds.left + 12, Math.min(at.x - rect.width / 2, bounds.right - rect.width - 12));
    const y = Math.max(bounds.top + 12, Math.min(at.y - rect.height, bounds.bottom - rect.height - 12));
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
    const bounds = this.canvasBounds();
    const { width, height } = dialog.getBoundingClientRect(), clamp = (value: number, size: number, start: number, limit: number) => Math.round(Math.max(start + 12, Math.min(value, limit - size - 12)));
    const panel = parseFloat(getComputedStyle(document.body).getPropertyValue('--va-panel')) || 0;
    const right = Math.min(bounds.right, window.innerWidth - panel), half = at.half ?? 0, above = at.y - height >= bounds.top + 12;
    const beside = at.x + half + width + 12 <= right ? at.x + half : at.x - half - width >= bounds.left + 12 ? at.x - half - width : at.x - width / 2;
    dialog.style.cssText = `left:${clamp(above ? at.x - width / 2 : beside, width, bounds.left, right)}px;top:${clamp(above ? at.y - height : at.y, height, bounds.top, bounds.bottom)}px;bottom:auto;transform:none`;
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
