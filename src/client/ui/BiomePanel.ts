import { createVpButton, injectVpSystemStyles, syncVpRange } from '@viper/ui-components';
import {
  activeClimate,
  activeMix,
  climateFor,
  climateRanges,
  mixtureFor,
  plants,
  profileKey,
  rockFaces,
  rockRanges,
  skies,
} from '../weather/BiomeManager';
import type { BiomeClimateProfile, Mixture, Sky } from '../weather/BiomeManager';
import type { TerrainSettings } from '../terrain/TerrainSettings';
import type { Weather } from '../weather/DynamicWeather';

const climateControls: Partial<Record<keyof typeof climateRanges, [string, string]>> = {
  temperature: ['Temperatura media', ' °C'],
  swing: ['Cambio día / noche', ' °C'],
  humidity: ['Humedad', '%'],
  wind: ['Viento', ' m/s'],
  direction: ['Dirección', '°'],
  gust: ['Ráfagas', '%'],
  clouds: ['Nubes base', '%'],
  mist: ['Bruma base', '%'],
  intensity: ['Intensidad', '%'],
  particles: ['Partículas', '%'],
  leaves: ['Hojas al viento', '%'],
  period: ['Duración por estado', ' s'],
  transition: ['Transición', ' s'],
  lightningInterval: ['Intervalo de rayos', ' s'],
};
const rockLabels = {
  size: 'Tamaño',
  irregularity: 'Irregularidad',
  erosion: 'Erosión',
  flatten: 'Aplanamiento',
  variation: 'Variación de color',
};
const cloud = 'M7 16a4 4 0 0 1-1-7.9A6.5 6.5 0 0 1 18 9a3.5 3.5 0 0 1 0 7H7Z';
const icons: Record<Sky | 'auto', string> = {
  auto: 'M20 10a8 8 0 0 0-14-4L3 9m0-5v5h5m-4 5a8 8 0 0 0 14 4l3-3m0 5v-5h-5',
  clear:
    'M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  cloudy: cloud,
  rain: cloud + ' M8 19l-1 2m6-2-1 2m6-2-1 2',
  storm: 'M7 16a4 4 0 0 1-1-7.9A6.5 6.5 0 0 1 18 9a3.5 3.5 0 0 1 0 7h-1M14 10l-5 6h5l-4 6',
  snow: 'M12 2v20M4 7l16 10M4 17L20 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l4-1-1-4M20 13l-4 1 1 4M7 18l1-4-4-1M17 6l-1 4 4 1',
  fog: cloud + ' M4 19h13m-8 3h12',
  blizzard: 'M2 8h10a3 3 0 1 0-3-3M3 12h16a2 2 0 1 0-2-2M4 16h10a2 2 0 1 1-2 2',
  sand: 'M2 12c6-5 10 6 20-1M3 17c7-4 13 6 18-1M6 6h.5M12 8h.5M17 4h.5',
  ash: 'M2 20l7-9h6l7 9H2M9 11l3 4 3-4M12 8l1-4m3 4 4-3M8 8 5 4',
};
function icon(parent: HTMLElement, mode: Sky | 'auto') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'),
    path = document.createElementNS(ns, 'path');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  path.setAttribute('d', icons[mode]);
  svg.append(path);
  parent.prepend(svg);
}
const swatches = ['#65ae80', '#b6cf62', '#a8adae', '#cfa479', '#ed97ae', '#55bdab'];
const tabs = ['Clima', 'Mezcla', 'Rocas'] as const;
function el<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = '', cls = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = cls;
  parent.append(node);
  return node;
}
// Both terrain biomes and temporary zones edit the same climate profile.
let rangeId = 0;
export class ClimateControls {
  private open = new Set<string>();
  constructor(protected root: HTMLElement) {
    injectVpSystemStyles();
    root.classList.add('biome-panel');
  }
  protected action(parent: HTMLElement, text: string, click: () => void, cls = '') {
    const b = createVpButton({ label: text, variant: 'secondary', size: 'sm', className: cls || undefined, onClick: click });
    parent.append(b);
    return b;
  }
  protected fold(text: string, parent = this.root) {
    const d = el(parent, 'details', '', 'vp-card biome-fold');
    el(d, 'summary', text);
    d.open = this.open.has(text);
    d.ontoggle = () => {
      if (d.isConnected) d.open ? this.open.add(text) : this.open.delete(text);
    };
    return el(d, 'div', '', 'biome-grid');
  }
  protected check(parent: HTMLElement, label: string, value: boolean, change: (v: boolean) => void) {
    const row = el(parent, 'label', '', 'vp-check-row biome-choice');
    const i = el(row, 'input', '', 'vp-check');
    i.type = 'checkbox';
    i.checked = value;
    i.onchange = () => change(i.checked);
    el(row, 'span', label);
  }
  protected range(
    parent: HTMLElement,
    label: string,
    value: number,
    limits: readonly number[],
    unit: string,
    change: (n: number) => void,
    step = 1,
  ) {
    const row = el(parent, 'label', '', 'vp-card biome-range');
    el(row, 'span', label, 'vp-field-label');
    const output = el(row, 'output', value + unit);
    const i = el(row, 'input', '', 'vp-range');
    i.type = 'range';
    row.htmlFor = i.id = 'climate-range-' + ++rangeId;
    i.setAttribute('aria-label', label);
    i.min = String(limits[0]);
    i.max = String(limits[1]);
    i.step = String(step);
    i.value = String(value);
    syncVpRange(i);
    i.oninput = () => { output.textContent = i.value + unit; syncVpRange(i); };
    i.onchange = () => change(i.valueAsNumber);
  }
  protected climate(
    p: BiomeClimateProfile,
    change: (delta: Partial<BiomeClimateProfile>) => void,
    parent = this.root,
  ) {
    const grid = el(parent, 'div', '', 'biome-modes');
    for (const [mode, label] of Object.entries({ auto: 'Automático', ...skies })) {
      const active = mode === p.mode;
      const b = createVpButton({
        label,
        variant: active ? 'accent' : 'secondary',
        size: 'sm',
        className: 'biome-mode-btn' + (active ? ' is-active' : ''),
        onClick: () => change({ mode: mode as Sky | 'auto' }),
      });
      icon(b, mode as Sky | 'auto');
      b.setAttribute('aria-pressed', String(active));
      grid.append(b);
    }
    const slider = (parent: HTMLElement, k: keyof typeof climateRanges) => {
      const [name, unit] = climateControls[k]!;
      this.range(
        parent,
        name,
        p[k],
        climateRanges[k],
        unit,
        (n) => change({ [k]: n }),
        k === 'wind' ? 0.5 : 1,
      );
    };
    const base = el(parent, 'div', '', 'biome-grid');
    slider(base, 'intensity');
    slider(base, 'wind');
    if (p.mode === 'auto') {
      const auto = this.fold('Frecuencia y transiciones', parent);
      slider(auto, 'period');
      slider(auto, 'transition');
      el(
        auto,
        'small',
        'Los pesos se reparten proporcionalmente. Cero excluye un estado. Si todos son cero, el cielo queda despejado.',
      );
      for (const k of Object.keys(skies) as Sky[])
        this.range(auto, skies[k], p.probabilities[k], [0, 100], '', (n) =>
          change({ probabilities: { ...p.probabilities, [k]: n } }),
        );
    }
    const profile = this.fold('Temperatura, humedad y viento', parent);
    for (const k of ['temperature', 'swing', 'humidity', 'direction', 'gust', 'clouds', 'mist'] as const)
      slider(profile, k);
    const fx = this.fold('Cielo, luz y efectos', parent);
    for (const [k, label] of [
      ['atmosphere', 'Cielo atmosférico'],
      ['lighting', 'Iluminación climática'],
      ['wetSurfaces', 'Charcos y nieve'],
      ['lightning', 'Rayos y destellos'],
    ] as const)
      this.check(fx, label, p[k], (v) => change({ [k]: v }));
    slider(fx, 'particles');
    slider(fx, 'leaves');
    if (p.lightning) slider(fx, 'lightningInterval');
  }
}
export class BiomePanel extends ClimateControls {
  private tab: (typeof tabs)[number] = 'Clima';
  private status?: HTMLElement;
  private snapshot = '';
  private settings: TerrainSettings;
  constructor(
    root: HTMLElement,
    private patch: (delta: Partial<TerrainSettings>) => void,
  ) {
    super(root);
  }
  refresh(settings: TerrainSettings) {
    this.settings = settings;
    const sig = JSON.stringify([
      profileKey(settings),
      activeClimate(settings),
      activeMix(settings),
      settings.enabled,
      settings.foliage,
      settings.grassEnabled,
      settings.natureDensity,
    ]);
    if (sig === this.snapshot) return;
    this.snapshot = sig;
    this.draw();
  }
  report(w?: Weather, location?: string) {
    if (!this.status?.isConnected || !w || !this.root.closest('details')?.open) return;
    const text = [
      ...(this.settings.world.enabled && location ? ['Aquí · ' + location] : []),
      skies[w.mode],
      Math.round(w.temperature) + ' °C',
      Math.round(100 * w.humidity) + ' % HR',
      w.speed.toFixed(1) + ' m/s',
    ].join(' · ');
    if (text !== this.status.textContent) this.status.textContent = text;
  }
  private draw() {
    const s = this.settings,
      key = profileKey(s),
      p = activeClimate(s),
      mix = activeMix(s);
    if (!p || !mix) return;
    const change = (delta: Partial<BiomeClimateProfile>) =>
      this.patch({ climates: { ...this.settings.climates, [key]: { ...p, ...delta } } });
    const adjust = (delta: Partial<Mixture>) =>
      this.patch({ mixtures: { ...this.settings.mixtures, [key]: { ...mix, ...delta } } });
    this.root.replaceChildren();
    this.status = undefined;
    const header = el(this.root, 'div', '', 'vp-card biome-heading');
    el(header, 'strong', s.landscapeName || 'Paisaje personalizado');
    this.status = el(
      header,
      'small',
      !s.enabled
        ? 'Activa el terreno para ver los cambios'
        : p.enabled
          ? p.mode === 'auto'
            ? 'Clima automático'
            : skies[p.mode]
          : 'Clima desactivado',
      'vp-field-hint',
    );
    const bar = el(this.root, 'div', '', 'vp-tabs biome-tabs');
    for (const tab of tabs) {
      const active = this.tab === tab;
      const b = el(bar, 'button', tab, 'vp-tab' + (active ? ' is-active' : ''));
      b.type = 'button';
      b.onclick = () => {
        this.tab = tab;
        this.draw();
      };
      b.setAttribute('aria-pressed', String(active));
    }
    if (this.tab === 'Clima') {
      this.check(this.root, 'Activar clima del bioma', p.enabled, (enabled) => change({ enabled }));
      if (!p.enabled) {
        el(
          this.root,
          'small',
          'Al activarlo, este paisaje tendrá su propio clima y viento. El ciclo del día conserva sus ajustes.',
          'vp-field-hint',
        );
        return;
      }
      this.climate(p, change);
      this.root.append(createVpButton({ label: 'Restablecer clima del bioma', icon: 'refresh', variant: 'secondary', size: 'sm', onClick: () => change(climateFor(key)) }));
    } else {
      if (!s.foliage || !s.natureDensity)
        this.root.append(createVpButton({
          label: 'Activar elementos naturales',
          icon: 'sparkles',
          variant: 'success',
          size: 'sm',
          onClick: () => this.patch({ foliage: true, natureDensity: s.natureDensity || 1 }),
        }));
      if (this.tab === 'Mezcla') {
        this.check(this.root, 'Personalizar mezcla', mix.enabled, (enabled) => adjust({ enabled }));
        if (!mix.enabled) {
          el(
            this.root,
            'small',
            'Se usa la distribución natural del paisaje. Personalízala para combinar especies y piedras.',
            'vp-field-hint',
          );
          return;
        }
        el(
          this.root,
          'small',
          'Reparte los espacios aptos. Si los pesos superan 100, se ajustan en proporción. El césped crece debajo.',
          'vp-field-hint',
        );
        const keys = Object.keys(plants) as (keyof typeof plants)[];
        const total = Math.max(
          100,
          keys.reduce((sum, k) => sum + mix[k], 0),
        );
        const chart = el(this.root, 'div', '', 'biome-ratio');
        const box = el(this.root, 'div', '', 'biome-grid');
        keys.forEach((k, i) => {
          const part = el(chart, 'span'),
            ratio = (100 * mix[k]) / total;
          part.style.width = ratio + '%';
          part.style.background = swatches[i]!;
          part.title = plants[k] + ' · ' + Math.round(ratio) + ' %';
          this.range(box, plants[k], mix[k], [0, 100], '', (n) => adjust({ [k]: n }));
          (box.lastElementChild as HTMLElement).style.borderLeft = '4px solid ' + swatches[i];
          (box.lastElementChild as HTMLElement).style.setProperty('--vp-item-accent', swatches[i]!);
        });
        this.check(this.root, 'Césped 3D', s.grassEnabled, (v) => this.patch({ grassEnabled: v }));
        if (s.grassEnabled)
          this.range(this.root, 'Cobertura de césped', mix.grass, [0, 100], '%', (grass) => adjust({ grass }));
        this.root.append(createVpButton({ label: 'Restablecer mezcla', icon: 'refresh', variant: 'secondary', size: 'sm', onClick: () => adjust({ ...mixtureFor(key), rock: mix.rock }) }));
      } else {
        const rock = mix.rock;
        el(this.root, 'small', 'Los ajustes se aplican a rocas y piedras. A distancia se reducen las caras.', 'vp-field-hint');
        const row = el(this.root, 'label', '', 'biome-select-row');
        el(row, 'span', 'Caras por roca', 'vp-field-label');
        const select = el(row, 'select', '', 'vp-select');
        for (const f of rockFaces) select.add(new Option(String(f), String(f), false, f === rock.faces));
        select.onchange = () => adjust({ rock: { ...rock, faces: Number(select.value) } });
        const box = el(this.root, 'div', '', 'biome-grid');
        for (const k of Object.keys(rockRanges) as (keyof typeof rockRanges)[])
          this.range(
            box,
            rockLabels[k],
            rock[k],
            rockRanges[k],
            k === 'size' ? '×' : '%',
            (n) => adjust({ rock: { ...rock, [k]: n } }),
            k === 'size' ? 0.1 : 1,
          );
        this.root.append(createVpButton({ label: 'Restablecer rocas', icon: 'refresh', variant: 'secondary', size: 'sm', onClick: () => adjust({ rock: mixtureFor(key).rock }) }));
      }
    }
  }
}
