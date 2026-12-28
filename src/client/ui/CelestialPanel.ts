import './celestialPanel.css';
import { celestialSettings, celestialStyles, type CelestialSettings } from '../platform/CelestialSettings';

export class CelestialPanel {
  readonly element = document.createElement('div');
  private phases: HTMLButtonElement[] = [];
  private controls = new Map<keyof CelestialSettings, HTMLInputElement | HTMLSelectElement>();
  private state = celestialSettings();
  constructor(private update: (next: CelestialSettings) => void) {
    const root = this.element;
    root.className = 'celestial-settings';
    const section = (name: string) => {
      const card = document.createElement('section'),
        header = document.createElement('header');
      header.append(document.createElement('i'), name);
      card.append(header);
      root.append(card);
      return card;
    };
    const sun = section('Sol'),
      moon = section('Luna'),
      stars = section('Estrellas');
    const panel = (k: string) =>
      k === 'sun' || k.startsWith('ray') ? sun : k === 'stars' || k === 'twinkle' ? stars : moon;
    const row = (key: keyof CelestialSettings, title: string, el: HTMLSelectElement | HTMLInputElement) => {
      const label = document.createElement('label');
      label.style.cssText = 'display:flex;gap:6px;align-items:center;justify-content:space-between';
      el.setAttribute('aria-label', title);
      el.style.accentColor = '#f9bf60';
      label.append(title, el);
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
      row(key, name, input);
    };
    const range = (key: keyof CelestialSettings, name: string, min: number, max: number, step = 1) => {
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.style.cssText = 'width:36%;margin-left:auto;min-width:44px';
      const out = document.createElement('output');
      out.style.cssText = 'width:40px;text-align:right;color:#adc6eb';
      row(key, name, input).append(out);
      input.oninput = () => (out.textContent = input.value);
    };
    for (const k of ['sun', 'moon'] as const) {
      const select = document.createElement('select');
      select.style.cssText =
        'width:54%;border-radius:5px;border:1px solid #395071;color:#e9f3ff;background:#182841;padding:5px;';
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
      const b = document.createElement('button'),
        disc = document.createElement('span');
      b.type = 'button';
      disc.style.background = [
        '#0d182b',
        'linear-gradient(90deg,#0d182b 50%,#e1eeff 50%)',
        '#e1eeff',
        'linear-gradient(90deg,#e1eeff 50%,#0d182b 50%)',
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
      help.textContent = text;
      parent.append(help);
    };
    tip(sun, 'Ajusta el tamaño, el color y el halo por hora en la línea de tiempo.');
    tip(stars, 'El brillo respeta la visibilidad de las estrellas y la cobertura de nubes.');
    this.refresh();
  }
  refresh(input?: Partial<CelestialSettings>) {
    this.state = celestialSettings(input);
    this.phases.forEach((b, i) => b.setAttribute('aria-pressed', String(i * 25 === this.state.phase % 100)));
    for (const [k, el] of this.controls) {
      const value = this.state[k];
      if (el instanceof HTMLInputElement && typeof value === 'boolean') el.checked = value;
      else el.value = String(value);
      if (el.nextElementSibling) el.nextElementSibling.textContent = el.value;
      el.disabled =
        (k.startsWith('ray') && k !== 'rays' && !this.state.rays) || (k === 'period' && !this.state.autoPhase);
      el.parentElement!.style.opacity = el.disabled ? '.45' : '1';
    }
  }
}
