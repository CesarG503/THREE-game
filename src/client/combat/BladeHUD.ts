import type { BladeMove } from '../../../server/shared/sword';
import { BLADE_MOVES } from '../../../server/shared/sword';

const actions = [
  [
    'cut',
    'IZQ',
    'Combo de tres cortes',
    '#66e8ff',
    'M5 34Q9 9 39 6Q15 16 5 34M15 40Q16 20 41 16Q23 24 15 40M26 39Q29 28 39 27Z',
  ],
  ['heavy', 'DER', 'Golpe fuerte', '#ff7a68', 'M6 5L30 22L28 26L39 29L25 30L20 42L20 31L6 37L16 27L2 24L18 23Z'],
  ['dash', 'SHIFT', 'Impulso direccional', '#b298ff', 'M2 14L25 14L17 5L43 22L15 39L24 28H1L29 22Z'],
  [
    'rain',
    'Z',
    'Lluvia astral',
    '#ffcf67',
    'M20 4H25V23L30 26L25 28L22 41L19 28L14 26L20 23ZM8 8H11V18L15 20L11 22L9 32L7 22L3 20L8 18ZM33 8H36V18L41 20L37 22L35 32L33 22L29 20L33 18Z',
  ],
] as const;
export class BladeHUD {
  private root = document.createElement('div');
  private label = document.createElement('div');
  private buttons: HTMLButtonElement[] = [];
  constructor(press: (move: BladeMove) => void) {
    this.root.style.cssText =
      'position:fixed;left:50%;bottom:clamp(105px,14vh,164px);transform:translateX(-50%);display:flex;gap:14px;z-index:88;pointer-events:none;background:linear-gradient(90deg,transparent,#130e26de 23%,#100d23de 77%,transparent);padding:5px 22px 12px;border-radius:60px;font:700 11px system-ui;color:#fff4cb';
    this.label.style.cssText =
      'position:absolute;bottom:100%;left:0;right:0;letter-spacing:2px;text-shadow:0 1px 4px #000,0 1px 8px #000;text-align:center;';
    this.root.append(this.label);
    for (const [move, key, name, color, path] of actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = name + ' · ' + key;
      b.setAttribute('aria-label', name);
      b.style.cssText = `position:relative;pointer-events:auto;cursor:pointer;display:grid;place-items:center;width:clamp(38px,6vh,56px);aspect-ratio:1;padding:0;background:radial-gradient(ellipse at 35% 24%,${color}63,#170d32 62%);border-radius:50%;border:2px solid #ebc883;color:${color};box-shadow:inset 0 0 1px 2px #402312,0 0 0 2px #79512e,0 4px 10px #0008;`;
      b.innerHTML = `<svg viewBox="0 0 44 44" width="78%" style="filter:drop-shadow(0 0 5px currentColor)" fill="currentColor"><path d="${path}"/></svg><span style="position:absolute;inset:0;border-radius:50%;display:grid;place-items:center;font:700 16px system-ui;color:white;text-shadow:0 1px 5px black"></span><b style="position:absolute;top:85%;padding:2px 6px;background:#1c1328;border:1px solid #cba25a;border-radius:9px;font:700 10px system-ui;color:#fff4d4">${key}</b>`;
      b.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        press(move);
      };
      this.root.append(b);
      this.buttons.push(b);
    }
    document.body.append(this.root);
  }
  show(visible: boolean, now: number, ready: Partial<Record<BladeMove, number>>, step: number) {
    this.root.style.display = visible ? 'flex' : 'none';
    if (!visible) return;
    const title = step ? 'COMBO  ' + [1, 2, 3].map((i) => (i <= step ? '◆' : '◇')).join(' ') : 'FILO ASTRAL';
    if (this.label.textContent !== title) this.label.textContent = title;
    actions.forEach(([key], i) => {
      const text = this.buttons[i]!.querySelector('span')!,
        ms = (ready[key] ?? 0) - now;
      const v = ms > 0 && key !== 'cut' ? (ms * 0.001).toFixed(1) : '';
      if (text.textContent === v) return;
      text.textContent = v;
      text.style.background = v
        ? `conic-gradient(#050420bf ${Math.min(100, (ms / BLADE_MOVES[key].recovery) * 100)}%,transparent 0)`
        : 'transparent';
    });
  }
  dispose() {
    this.root.remove();
  }
}
