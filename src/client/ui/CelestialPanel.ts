import { injectVpSystemStyles, syncVpRange } from '@viper/ui-components';
import { celestialSettings, celestialStyles, type CelestialSettings } from '../platform/CelestialSettings';

export class CelestialPanel {
  readonly element = document.createElement('div');
  private phases: HTMLButtonElement[] = [];
  private controls = new Map<keyof CelestialSettings, HTMLInputElement | HTMLSelectElement>();
  private state = celestialSettings();
  constructor(private update: (next: CelestialSettings) => void) {
    injectVpSystemStyles();
    const root = this.element;
    root.className = 'celestial-settings';
    const section = (name: string, accent: string) => {
      const card = document.createElement('section');
      card.className = 'vp-card celestial-card';
      card.style.setProperty('--vp-item-accent', accent);
      const header = document.createElement('header');
      header.append(document.createElement('i'), name);
      card.append(header);
      root.append(card);
      return card;
    };
    const sun = section('Sol', 'var(--vp-amber)'),
      moon = section('Luna', 'var(--vp-cyan)'),
      stars = section('Estrellas', 'var(--vp-purple)');
    const panel = (k: string) =>
      k === 'sun' || k.startsWith('ray') ? sun : k === 'stars' || k === 'twinkle' ? stars : moon;
    const row = (key: keyof CelestialSettings, title: string, el: HTMLSelectElement | HTMLInputElement, isBool = false) => {
      const label = document.createElement('label');
      label.className = isBool ? 'vp-check-row celestial-check' : 'celestial-row';
      el.setAttribute('aria-label', title);
      if (isBool) {
        const caption = document.createElement('span');
        caption.textContent = title;
        label.append(el, caption);
      } else {
        const caption = document.createElement('span');
        caption.className = 'vp-field-label';
        caption.textContent = title;
        label.append(caption, el);
      }
      panel(key).append(label);
      this.controls.set(key, el);
      el.onchange = () => {
        const value =
          el instanceof HTMLSelectElement ? el.value : el.type === 'checkbox' ? el.checked : el.valueAsNumber;
        const next = celestialSettings({ ...this.state, [key]: value });
        this.refresh(next);
        this.update(next);
      };
      return label;
    };
    const check = (key: keyof CelestialSettings, name: string) => {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'vp-check';
      row(key, name, input, true);
    };
    const range = (key: keyof CelestialSettings, name: string, min: number, max: number, step = 1) => {
      const input = document.createElement('input');
      input.type = 'range';
      input.className = 'vp-range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      const out = document.createElement('output');
      out.className = 'celestial-output';
      row(key, name, input).append(out);
      input.oninput = () => { out.textContent = input.value; syncVpRange(input); };
    };
    for (const k of ['sun', 'moon'] as const) {
      const select = document.createElement('select');
      select.className = 'vp-select';
      for (const [value, label] of Object.entries(celestialStyles)) select.add(new Option(label, value));
      row(k, k === 'sun' ? 'Estilo del Sol' : 'Estilo de la Luna', select);
    }
    check('rays', 'Rayos solares');
    range('rayStrength', 'Intensidad de rayos', 0, 100);
    range('rayLength', 'Alcance de rayos', 2, 40);
    range('rayCount', 'Número de rayos', 4, 40);
    check('autoPhase', 'Fases con los días del juego');
    range('phase', 'Fase inicial (%)', 0, 100);
    range('period', 'Duración lunar (días)', 1, 365, 0.01);
    range('tilt', 'Giro lunar (°)', -180, 180);
    range('stars', 'Brillo estelar', 0, 100);
    range('twinkle', 'Parpadeo', 0, 100);
    const presets = document.createElement('div');
    presets.className = 'phase-preview';
    for (const [i, name] of ['Nueva', 'Creciente', 'Llena', 'Menguante'].entries()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vp-btn vp-btn--secondary vp-btn--xs phase-btn';
      const disc = document.createElement('span');
      disc.style.background = [
        'var(--vp-ink)',
        'linear-gradient(90deg,var(--vp-ink) 50%,var(--vp-text) 50%)',
        'var(--vp-text)',
        'linear-gradient(90deg,var(--vp-text) 50%,var(--vp-ink) 50%)',
      ][i]!;
      b.append(disc, name);
      b.onclick = () => {
        const phase = this.controls.get('phase')!;
        phase.value = String(i * 25);
        phase.dispatchEvent(new Event('change'));
      };
      this.phases.push(b);
      presets.append(b);
    }
    moon.append(presets);
    const tip = (parent: HTMLElement, text: string) => {
      const help = document.createElement('small');
      help.className = 'vp-field-hint';
      help.textContent = text;
      parent.append(help);
    };
    tip(sun, 'Ajusta el tamaño, el color y el halo por hora en la línea de tiempo.');
    tip(stars, 'El brillo respeta la visibilidad de las estrellas y la cobertura de nubes.');
    this.refresh();
  }
  refresh(input?: Partial<CelestialSettings>) {
    this.state = celestialSettings(input);
    this.phases.forEach((b, i) => {
      const active = i * 25 === this.state.phase % 100;
      b.setAttribute('aria-pressed', String(active));
      b.classList.toggle('is-active', active);
    });
    for (const [k, el] of this.controls) {
      const value = this.state[k];
      if (el instanceof HTMLInputElement && typeof value === 'boolean') el.checked = value;
      else el.value = String(value);
      if (el instanceof HTMLInputElement && el.type === 'range') syncVpRange(el);
      if (el.nextElementSibling?.tagName === 'OUTPUT') el.nextElementSibling.textContent = el.value;
      el.disabled =
        (k.startsWith('ray') && k !== 'rays' && !this.state.rays) || (k === 'period' && !this.state.autoPhase);
      el.parentElement!.style.opacity = el.disabled ? '.5' : '1';
    }
  }
}
