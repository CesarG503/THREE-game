import { createVpButton, syncVpRange } from '@viper/ui-components';
import { environmentGroup } from './environmentMenu';
import { labControls, labKeys, normalizeLab, type LabKey, type LabSettings } from '../blocks/LabSettings';
import './CameraShaderPanel.css';

export class BlockShaderPanel {
  readonly element = document.createElement('section');
  private enabled = document.createElement('input');
  private controls = document.createElement('div');
  private fields = new Map<LabKey, { slider: HTMLInputElement; output: HTMLOutputElement }>();
  private settings = normalizeLab();

  constructor(private apply: (settings: LabSettings) => void) {
    const title = document.createElement('h3');
    title.textContent = 'Shaders de bloques · LabPBR';
    this.element.className = 'camera-shaders block-lab';
    this.element.setAttribute('aria-label', title.textContent);
    environmentGroup(this.element, title, 'sparkles', 'var(--vp-cyan)');
    const toggle = document.createElement('label');
    this.enabled.type = 'checkbox';
    this.enabled.className = 'vp-check';
    this.enabled.onchange = () => this.commit({ ...this.settings, enabled: this.enabled.checked });
    toggle.append(this.enabled, 'Activar LabPBR');
    const description = document.createElement('small');
    description.textContent =
      'Usa los mapas _n y _s del pack para dar relieve, brillo y emisión a bloques y construcciones.';
    const actions = document.createElement('div');
    actions.className = 'shader-actions';
    actions.append(toggle);
    for (const [name, overrides, hint] of [
      ['Simplista', {}, 'Restablecer el relieve y los reflejos recomendados'],
      ['Ligero', { depth: 0 }, 'Conservar las normales y el brillo sin calcular la profundidad'],
    ] as const) {
      actions.append(
        createVpButton({
          label: name,
          title: hint,
          variant: 'secondary',
          size: 'sm',
          onClick: () => this.commit({ enabled: true, ...overrides }),
        }),
      );
    }
    const grid = document.createElement('div');
    grid.className = 'art-grid';
    for (const key of labKeys) {
      const [name, max] = labControls[key];
      const label = document.createElement('label');
      label.className = 'art-control art-range';
      const text = document.createElement('span');
      text.textContent = name;
      const output = document.createElement('output');
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'vp-range';
      slider.min = '0';
      slider.max = String(max);
      slider.step = '0.05';
      slider.setAttribute('aria-label', name);
      slider.oninput = () => this.commit({ ...this.settings, [key]: slider.valueAsNumber });
      label.append(text, slider, output);
      grid.append(label);
      this.fields.set(key, { slider, output });
    }
    const hint = document.createElement('small');
    hint.textContent =
      'Usa luz lateral para resaltar las hendiduras. El modo Ligero omite la profundidad y las sombras de relieve.';
    this.controls.append(grid, hint);
    this.element.append(title, description, actions, this.controls);
    this.refresh();
  }

  private commit(input: Partial<LabSettings>) {
    this.refresh(input);
    this.apply(this.settings);
  }

  refresh(input?: Partial<LabSettings>) {
    this.settings = normalizeLab(input);
    this.enabled.checked = this.settings.enabled;
    this.controls.hidden = !this.settings.enabled;
    for (const [key, { slider, output }] of this.fields) {
      slider.value = String(this.settings[key]);
      output.value = this.settings[key].toFixed(2);
      syncVpRange(slider);
    }
  }
}
