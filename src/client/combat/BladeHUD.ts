import { MIN_CHARGE, type Vortex } from '../../../server/shared/vortex';
import {
  keyLabel,
  cooldown,
  timingAt,
  type BladeClock,
  type Skill,
  type SkillKit,
} from '../../../server/shared/sword';

export const skills = {
  cut: [
    'Combo de tres cortes',
    '#66e8ff',
    'M5 34Q9 9 39 6Q15 16 5 34M15 40Q16 20 41 16Q23 24 15 40M26 39Q29 28 39 27Z',
    'Encadena hasta tres cortes. El ritmo se mide a partir del primero.',
  ],
  heavy: [
    'Golpe fuerte',
    '#ff7a68',
    'M6 5L30 22L28 26L39 29L25 30L20 42L20 31L6 37L16 27L2 24L18 23Z',
    'Golpea en un arco frontal.',
  ],
  guard: [
    'Defensa astral',
    '#83c4ff',
    'M22 2L39 9L36 28L22 42L8 28L5 9ZM22 7L10 12L12 26L22 36L32 26L34 12ZM22 11L26 23L22 30L18 23Z',
    'Protege durante 3 s. Clic izquierdo para soltar ocho hojas de Azure Blade Barrage hasta 19 m.',
  ],
  dash: [
    'Carrera astral',
    '#c2a0ff',
    'M2 14L25 14L17 5L43 22L15 39L24 28H1L29 22Z',
    'Corre 2,3 s. A los lados o hacia atrás empieza con una voltereta. Recarga al terminar.',
  ],
  rain: [
    'Lluvia astral',
    '#ffcf67',
    'M20 4H25V23L30 26L25 28L22 41L19 28L14 26L20 23ZM8 8H11V18L15 20L11 22L9 32L7 22L3 20L8 18ZM33 8H36V18L41 20L37 22L35 32L33 22L29 20L33 18Z',
    'Invoca espadas en un área de 5,5 m frente a ti.',
  ],
  flying: [
    'Grand Flying Slash',
    '#68efff',
    'M3 37Q11 5 41 6Q19 11 3 37M8 41Q16 15 42 14Q22 21 8 41M11 8L14 2L16 8L22 10L16 12L14 18L11 12L5 10Z',
    'Tres pulsaciones, tres cortes. En tierra avanzan rectos. En el aire siguen la cámara. Recarga tras el tercero.',
  ],
  wave: [
    'Energy Sword Wave',
    '#9facff',
    'M21 36L17 12L22 2L27 12L23 36ZM16 37L4 21L3 11L11 18ZM28 37L33 18L41 11L40 21ZM3 36Q22 43 41 36Q22 50 3 36Z',
    'Mantén para trazar el salto y suelta para caer. El primer golpe cubre el círculo y el segundo se abre hacia delante.',
  ],
  pillar: [
    'Hellfire Pillar',
    '#ff8a4a',
    'M22 42Q1 39 9 15Q10 23 15 22Q24 13 18 2Q33 8 31 25L37 15Q46 36 25 42Q33 34 23 23Q23 30 18 32Q15 36 22 42Z',
    'Sube sobre la columna de fuego y gira la cámara para guiarla. El anillo marca el rumbo.',
  ],
  rift: [
    'RIFT · Fractura',
    '#89f6ff',
    'M4 5L23 18L17 21L27 25L21 29L39 41L29 27L36 24L24 20L28 17ZM4 36L14 25L17 29ZM40 4L32 17L28 12Z',
    'Mantén para orientar la grieta y suelta para abrirla. Comparte la recarga con RIFT.',
  ],
  echo: [
    'Eco del reloj',
    '#97eaff',
    'M22 2A20 20 0 1 1 21.99 2ZM22 6A16 16 0 1 0 22.01 6ZM20 9H24V21L32 26L30 29L20 23ZM9 20H13V24H9ZM31 20H35V24H31ZM20 31H24V35H20Z',
    'Marca tu posición y sigue luchando. Si mueres en 12 s, el pilar te devuelve a la marca y una onda aparta a los demás.',
  ],
  descent: [
    'Fire God Sword Descent',
    '#ff884d',
    'M20 1H24V9L32 5L29 12H25V31L22 40L19 31V12H15L12 5L20 9ZM12 17Q2 26 17 36L10 34L4 39L9 27ZM32 14L35 26L41 20Q41 33 27 37Q35 28 32 14ZM1 42L17 38L22 42L27 38L43 42Z',
    'Detiene a quienes estén en el radio. La espada cae sobre el enemigo más cercano o sobre tu posición si estás solo.',
  ],
  vortex: [
    'Vórtice astral',
    '#ffb766',
    'M2 27Q8 12 26 8Q44 6 42 17Q33 10 20 17Q8 21 2 27M42 17Q37 35 18 36Q3 38 2 27Q12 34 24 27Q34 23 42 17M15 22a7 7 0 1 0 14 0a7 7 0 1 0 -14 0',
    'Asciende protegido y atrae a los rivales. Ajusta el vuelo, la gravedad y el estallido.',
  ],
  empty: [
    'Sin habilidad',
    '#a6a6b8',
    'M20 8H24V20H36V24H24V36H20V24H8V20H20Z',
    'Elige una habilidad para este botón.',
  ],
} as const;

export function skillButton(move: Skill | null, index: number, keys: string[]) {
  const [name, color, path] = skills[move ?? 'empty'];
  const key = keyLabel(keys[index]!);
  const b = document.createElement('button');
  b.type = 'button';
  b.title = name + ' · ' + key;
  b.setAttribute('aria-label', b.title);
  b.style.cssText = `position:relative;pointer-events:auto;cursor:pointer;display:grid;place-items:center;width:clamp(38px,6vh,56px);aspect-ratio:1;padding:0;background:radial-gradient(ellipse at 35% 24%,${color}63,#170d32 62%);border-radius:50%;border:2px solid #ebc883;color:${color};box-shadow:inset 0 0 1px 2px #402312,0 0 0 2px #79512e,0 4px 10px #0008;`;
  b.innerHTML = `<svg viewBox="0 0 44 44" width="78%" style="pointer-events:none;filter:drop-shadow(0 0 5px currentColor)" fill="currentColor"><path d="${path}"/></svg><span style="position:absolute;inset:0;border-radius:50%;display:grid;place-items:center;font:700 15px system-ui;color:white;text-shadow:0 1px 5px black"></span><b style="position:absolute;top:85%;padding:2px 6px;background:#1c1328;border:1px solid #cba25a;border-radius:9px;font:700 10px system-ui;color:#fff4d4"></b>`;
  b.querySelector('b')!.textContent = key;
  return b;
}
export function timingBar() {
  const bar = document.createElement('div');
  bar.style.cssText =
    'position:relative;height:12px;margin:8px 0;border:1px solid #ffda91;border-radius:7px;background:linear-gradient(#fc646a,#8c182c);box-shadow:0 0 0 2px #170f1e,0 4px 14px #0008';
  bar.innerHTML =
    '<div style="position:absolute;inset:0;margin:auto;background:linear-gradient(#7affba,#00af69);box-shadow:0 0 10px #56ffb499;border-inline:1px solid white"></div><b style="position:absolute;top:-5px;height:22px;width:4px;background:white;box-shadow:0 0 0 1px #452445,0 0 8px white;border-radius:2px;transform:translateX(-50%)"></b>';
  return bar;
}
export class BladeHUD {
  private root = document.createElement('div');
  private label = document.createElement('div');
  private bar = timingBar();
  private buttons: HTMLButtonElement[] = [];
  private kit?: SkillKit;
  private feedback = '';
  private until = 0;
  constructor(
    private press: (i: number) => void,
    private release: (key: string) => void,
  ) {
    this.root.dataset.playerHud = 'blade';
    this.root.style.cssText =
      'position:fixed;left:50%;bottom:clamp(175px,22vh,215px);transform:translateX(-50%);display:flex;gap:20px clamp(5px,1vw,14px);flex-wrap:wrap;justify-content:center;width:max-content;max-width:90vw;z-index:88;pointer-events:none;background:linear-gradient(90deg,transparent,#130e26de 23%,#100d23de 77%,transparent);padding:5px 22px 12px;border-radius:60px;font:700 11px system-ui;color:#fff4cb';
    this.label.style.cssText =
      'position:absolute;bottom:108%;left:-28px;right:-28px;letter-spacing:1px;text-shadow:0 1px 4px #000,0 1px 8px #000;text-align:center;';
    this.root.append(this.label);
    this.bar.dataset.timing = 'combat';
    document.body.append(this.root);
  }
  notice(text: string, now: number) {
    this.feedback = text;
    this.until = now + 360;
  }
  hide() {
    this.root.style.display = 'none';
    this.until = 0;
  }
  show(
    now: number,
    kit: SkillKit,
    state: BladeClock,
    charging?: Vortex,
    holdingRift = false,
    artTitle = '',
    echoMs = 0,
  ) {
    this.root.style.display = 'flex';
    if (
      this.kit !== kit ||
      this.buttons.length !== kit.slots.length ||
      kit.slots.some((s, i) => this.buttons[i]?.dataset.code !== s.skill + '|' + kit.keys[i])
    ) {
      this.kit = kit;
      for (const b of this.buttons) b.remove();
      this.buttons = kit.slots.map(({ skill }, i) => {
        const b = skillButton(skill, i, kit.keys);
        b.dataset.code = skill + '|' + kit.keys[i];
        b.onpointerdown = (e) => {
          e.preventDefault();
          e.stopPropagation();
          b.setPointerCapture(e.pointerId);
          this.press(i);
        };
        b.onlostpointercapture = () => {
          if (skill === 'vortex' || skill === 'rift' || skill === 'wave') this.release(kit.keys[i]!);
        };
        this.root.append(b);
        return b;
      });
    }
    const step = now - state.last <= 930 ? state.step : 0;
    const w = state.window && state.window.end > now ? state.window : undefined;
    const running = (state.runUntil ?? 0) > now;
    let title = step
      ? 'COMBO  ' + [1, 2, 3].map((i) => (i <= step ? '◆' : '◇')).join(' ')
      : running
        ? 'CARRERA ASTRAL'
        : 'DEFENSA ASTRAL';
    if (state.flying && now < state.flying.end)
      title = 'CORTE AÉREO  ' + [1, 2, 3].map((i) => (i <= state.flying!.step ? '◆' : '◇')).join(' ');
    if (w) {
      const key = keyLabel(kit.keys[kit.slots.findIndex((s) => s.skill === w.skill)]!);
      if (w.skill === 'guard')
        title = 'IZQ · Azure Blade Barrage  ' + ((w.end - now) / 1000).toFixed(1) + ' s';
      else if (w.skill !== 'cut' || w.mode === 'require')
        title = key + ' · ' + (w.mode === 'require' ? 'Pulsa en verde' : 'Pulsa de nuevo');
    }
    if (charging && !w) {
      const key = keyLabel(kit.keys[kit.slots.findIndex((s) => s.skill === 'vortex')] ?? '');
      title = charging.options.hold
        ? '∞ · SUELTA ' + key + ' PARA LANZAR'
        : (now - charging.stamp < MIN_CHARGE ? 'CARGANDO VÓRTICE' : key + ' · LANZAR VÓRTICE') +
          '  ' +
          ((charging.launch - now) / 1000).toFixed(1) +
          ' s';
    }
    if (holdingRift)
      title =
        'RIFT · SUELTA ' +
        keyLabel(kit.keys[kit.slots.findIndex((s) => s.skill === 'rift')]!) +
        ' PARA FRACTURAR';
    if (artTitle) title = artTitle;
    if (this.until > now) title = this.feedback;
    if (this.label.firstChild?.nodeValue !== title)
      this.label.replaceChildren(document.createTextNode(title));
    if (w && w.mode !== 'off') {
      if (!this.bar.parentNode) this.label.append(this.bar);
      const { green, x } = timingAt(now - w.start, kit.rhythm);
      const mark = this.bar.lastElementChild as HTMLElement;
      mark.style.backgroundColor = green ? '#ecff9c' : '#ffffff';
      (this.bar.firstElementChild as HTMLElement).style.width = kit.rhythm.width + '%';
      (this.bar.lastElementChild as HTMLElement).style.left = x * 100 + '%';
    } else this.bar.remove();
    kit.slots.forEach(({ skill }, i) => {
      const b = this.buttons[i]!,
        text = b.querySelector('span')!;
      const ms = skill ? (state.ready[skill] ?? 0) - now : 0;
      const active =
        (skill === 'echo' && echoMs > 0) ||
        (holdingRift && skill === 'rift') ||
        (charging && skill === 'vortex') ||
        (skill === 'dash' && running) ||
        skill === w?.skill;
      b.style.outline = active ? '2px solid #8ffff4' : '';
      const v =
        skill === 'echo' && echoMs > 0
          ? String(Math.ceil(echoMs / 1000))
          : active && (skill === 'dash' || skill === 'vortex')
            ? '▶'
            : skill === 'guard' && active
              ? '◆'
              : ms > 0 && skill !== 'cut'
                ? (Math.ceil(ms / 100) * 0.1).toFixed(1)
                : '';
      if (text.textContent === v) return;
      text.textContent = v;
      text.style.background =
        v && skill && !active
          ? `conic-gradient(#050420bf ${Math.min(100, (ms / cooldown(kit, skill, skill === 'flying' ? state.flying?.step : 1)) * 100)}%,transparent 0)`
          : 'transparent';
    });
  }
  dispose() {
    this.root.remove();
  }
}
