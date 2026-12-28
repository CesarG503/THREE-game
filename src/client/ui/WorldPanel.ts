import { TERRAIN_PRESETS } from '../terrain/TerrainSettings';
import type { TerrainSettings } from '../terrain/TerrainSettings';
import { toggleWorld, type WorldBiomes } from '../terrain/WorldBiomes';
import './worldPanel.css';

const colors = [
  '#81ad57',
  '#98af89',
  '#c0def3',
  '#689ea7',
  '#4ac4cd',
  '#edb573',
  '#baa57f',
  '#43968d',
  '#d69c43',
  '#b4cd56',
  '#f6d18e',
  '#8d819a',
  '#c57650',
  '#567443',
  '#bd5748',
  '#1abd79',
];
export const regionColor = (name: string) => colors[Object.keys(TERRAIN_PRESETS).indexOf(name)] ?? '#a5b697';

export class WorldPanel {
  readonly element = document.createElement('div');
  readonly brush = document.createElement('select');
  private fingerprint = '';
  constructor(
    private patch: (delta: Partial<TerrainSettings>) => void,
    private choose: () => void,
    private start: (three: boolean) => void,
  ) {
    this.element.className = 'terrain-world-options';
    this.brush.setAttribute('aria-label', 'Bioma del pincel');
    this.brush.onchange = () => this.choose();
  }
  refresh(s: TerrainSettings) {
    const w = s.world,
      key = JSON.stringify([w, s.biome, s.enabled, s.seed]);
    if (this.fingerprint === key) return;
    this.fingerprint = key;
    const root = this.element;
    root.replaceChildren();
    const names = Object.keys(w.weights);
    const prev = this.brush.value;
    this.brush.replaceChildren(...names.map((name) => new Option(name, name)));
    if (names.includes(prev)) this.brush.value = prev;
    const update = (delta: Partial<WorldBiomes>) => this.patch({ world: { ...w, ...delta } });
    const check = (text: string, state: boolean, fn: (checked: boolean) => void, parent = root) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = state;
      input.onchange = () => fn(input.checked);
      input.setAttribute('aria-label', text);
      label.append(input, text);
      parent.append(label);
      return input;
    };
    const slider = (text: string, k: 'scale' | 'transition' | 'warp' | 'oasis' | 'flora', min = 0, max = 100) => {
      const label = document.createElement('label'),
        r = document.createElement('input'),
        out = document.createElement('output');
      r.type = 'range';
      r.min = String(min);
      r.max = String(max);
      r.value = String(w[k]);
      r.setAttribute('aria-label', text);
      const show = () => (out.textContent = r.value + (k === 'scale' ? ' m' : '%'));
      r.oninput = show;
      show();
      r.onchange = () => update({ [k]: r.valueAsNumber });
      label.append(text, r, out);
      root.append(label);
    };
    check('Mundo abierto', w.enabled, (enabled) => this.patch(toggleWorld(s, enabled)));
    if (w.enabled) {
      const hint = document.createElement('p');
      hint.textContent =
        'Marca los paisajes y ajusta su peso relativo. La semilla define el reparto. Al desmarcar un bioma se conservan sus trazos.';
      root.append(hint);
      const grid = document.createElement('div');
      grid.className = 'region-list';
      for (const name of Object.keys(TERRAIN_PRESETS)) {
        const item = document.createElement('div'),
          weight = w.weights[name];
        const toggle = check(
          name,
          !!weight,
          (on) => {
            const weights = { ...w.weights };
            if (on) weights[name] = 30;
            else delete weights[name];
            update({ weights });
          },
          item,
        );
        toggle.disabled = !!weight && names.length === 1;
        item.style.setProperty('--region', regionColor(name));
        if (weight) {
          const n = document.createElement('input');
          n.type = 'number';
          n.min = '1';
          n.max = '100';
          n.value = String(weight);
          n.setAttribute('aria-label', 'Peso de ' + name);
          n.onchange = () => {
            n.value = String(Math.max(1, Math.min(100, Math.round(n.valueAsNumber || 1))));
            update({ weights: { ...w.weights, [name]: +n.value } });
          };
          item.append(n);
        }
        grid.append(item);
      }
      root.append(grid);
      slider('Tamaño de región', 'scale', 16, 1200);
      slider('Transición', 'transition', 8);
      slider('Irregularidad', 'warp');
      const actions = document.createElement('div');
      actions.className = 'world-actions';
      const button = (text: string, fn: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.onclick = fn;
        actions.append(b);
      };
      button('Otra semilla', () => this.patch({ seed: Math.floor(Math.random() * 999999) }));
      const row = document.createElement('label');
      row.append('Pincel y perfil de clima', this.brush);
      root.append(row);
      button('Pintar en mapa', () => this.start(false));
      button('Pintar en 3D', () => this.start(true));
      root.append(actions);
    }
    if (w.enabled ? w.weights.Desierto : s.biome === 'desert') {
      const title = document.createElement('strong');
      title.textContent = 'Desierto · dunas y vegetación';
      root.append(title);
      slider('Frecuencia de oasis', 'oasis');
      slider('Flora del desierto', 'flora');
      check('Rodadoras con viento fuerte o tormenta', w.tumbleweeds, (v) => update({ tumbleweeds: v }));
    }
  }
}
