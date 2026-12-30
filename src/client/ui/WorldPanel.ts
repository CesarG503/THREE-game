import { createVpButton, injectVpSystemStyles, syncVpRange } from '@viper/ui-components';
import { TERRAIN_PRESETS } from '../terrain/TerrainSettings';
import type { TerrainSettings } from '../terrain/TerrainSettings';
import { toggleWorld, type WorldBiomes } from '../terrain/WorldBiomes';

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
    injectVpSystemStyles();
    this.element.className = 'vp-card terrain-world-options';
    this.brush.className = 'vp-select';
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
    const check = (text: string, state: boolean, fn: (checked: boolean) => void, parent = root, rowCls = 'vp-check-row') => {
      const label = document.createElement('label');
      label.className = rowCls;
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'vp-check';
      input.checked = state;
      input.onchange = () => fn(input.checked);
      input.setAttribute('aria-label', text);
      const caption = document.createElement('span');
      caption.textContent = text;
      label.append(input, caption);
      parent.append(label);
      return input;
    };
    const slider = (text: string, k: 'scale' | 'transition' | 'warp' | 'oasis' | 'flora', min = 0, max = 100) => {
      const label = document.createElement('label');
      label.className = 'world-range-row';
      const caption = document.createElement('span');
      caption.className = 'vp-field-label';
      caption.textContent = text;
      const r = document.createElement('input');
      r.className = 'vp-range';
      r.type = 'range';
      r.min = String(min);
      r.max = String(max);
      r.value = String(w[k]);
      r.setAttribute('aria-label', text);
      syncVpRange(r);
      const out = document.createElement('output');
      const show = () => { out.textContent = r.value + (k === 'scale' ? ' m' : '%'); syncVpRange(r); };
      r.oninput = show;
      show();
      r.onchange = () => update({ [k]: r.valueAsNumber });
      label.append(caption, r, out);
      root.append(label);
    };
    check('Mundo abierto', w.enabled, (enabled) => this.patch(toggleWorld(s, enabled)));
    if (w.enabled) {
      const hint = document.createElement('p');
      hint.className = 'vp-field-hint';
      hint.textContent =
        'Marca los paisajes y ajusta su peso relativo. La semilla define el reparto. Al desmarcar un bioma se conservan sus trazos.';
      root.append(hint);
      const grid = document.createElement('div');
      grid.className = 'region-list';
      for (const name of Object.keys(TERRAIN_PRESETS)) {
        const item = document.createElement('div');
        item.className = 'vp-card region-chip';
        const weight = w.weights[name];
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
          'region-toggle',
        );
        toggle.disabled = !!weight && names.length === 1;
        item.style.setProperty('--region', regionColor(name));
        if (weight) {
          const n = document.createElement('input');
          n.className = 'vp-input';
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
      const row = document.createElement('label');
      row.className = 'world-brush-row';
      const brushLabel = document.createElement('span');
      brushLabel.className = 'vp-field-label';
      brushLabel.textContent = 'Pincel y perfil de clima';
      row.append(brushLabel, this.brush);
      root.append(row);
      actions.append(
        createVpButton({ label: 'Otra semilla', icon: 'shuffle', variant: 'secondary', size: 'sm', onClick: () => this.patch({ seed: Math.floor(Math.random() * 999999) }) }),
        createVpButton({ label: 'Pintar en mapa', icon: 'map', variant: 'secondary', size: 'sm', onClick: () => this.start(false) }),
        createVpButton({ label: 'Pintar en 3D', icon: 'edit', variant: 'success', size: 'sm', onClick: () => this.start(true) }),
      );
      root.append(actions);
    }
    if (w.enabled ? w.weights.Desierto : s.biome === 'desert') {
      const title = document.createElement('strong');
      title.className = 'world-desert-title';
      title.textContent = 'Desierto · dunas y vegetación';
      root.append(title);
      slider('Frecuencia de oasis', 'oasis');
      slider('Flora del desierto', 'flora');
      check('Rodadoras con viento fuerte o tormenta', w.tumbleweeds, (v) => update({ tumbleweeds: v }));
    }
  }
}
