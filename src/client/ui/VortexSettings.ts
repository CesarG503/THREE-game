import { syncVpRange } from '@viper/ui-components';
import { vortexControls, vortexOptions, type VortexOptions } from '../../../server/shared/vortex';
import type { SkillKit } from '../../../server/shared/sword';

type Param = keyof typeof vortexControls;
const sections: [string, [Param, string, string][], string][] = [
  [
    'Vuelo',
    [
      ['airSpeed', 'Movilidad aérea', 'm/s'],
      ['height', 'Altura', 'm'],
      ['charge', 'Tiempo en el aire', 's'],
    ],
    'Muévete con WASD. En modo temporizado vuelve a pulsar para lanzar antes.',
  ],
  [
    'Gravedad',
    [
      ['pull', 'Atracción', '%'],
      ['gravity', 'Gravedad restante', '%'],
      ['resistance', 'Control al resistir', '%'],
      ['objects', 'Fuerza sobre objetos', '%'],
    ],
    'El centro tira más fuerte. Con más control puedes escapar caminando en sentido contrario. El 100 % conserva la gravedad normal.',
  ],
  [
    'Terreno',
    [
      ['ground', 'Radio del suelo', 'm'],
      ['depth', 'Profundidad', 'm'],
      ['structures', 'Construcciones', 'm'],
      ['core', 'Prefabs completos', 'm'],
    ],
    'La grieta se abre en tres etapas. El núcleo absorbe el prefab completo si su centro está dentro. Respeta las piezas indestructibles.',
  ],
  [
    'Estallido',
    [
      ['pause', 'Pausa al impactar', 's'],
      ['push', 'Impulso radial', '%'],
      ['shake', 'Temblor de cámara', '%'],
      ['heat', 'Distorsión térmica', '%'],
      ['fire', 'Fuego temporal', 's'],
    ],
    'El fuego es visual y se extingue solo. Usa 0 s para apagarlo.',
  ],
];

export function vortexSettings(kit: SkillKit, key: string) {
  const box = document.createElement('section');
  box.className = 'vortex-tuning';
  const o = kit.vortex;
  const tabs = document.createElement('div'),
    fields = document.createElement('div');
  tabs.className = 'vp-tabs vortex-tuning-tabs';
  fields.className = 'vortex-tuning-fields';
  box.append(tabs, fields);
  const wheel = key.startsWith('Wheel');
  if (wheel) o.hold = false;
  const buttons = sections.map(([title], idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'vp-tab';
    b.textContent = title;
    b.onclick = () => show(idx);
    tabs.append(b);
    return b;
  });
  function show(index: number) {
    buttons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === index));
      b.classList.toggle('is-active', i === index);
    });
    const [, items, hint] = sections[index]!;
    fields.replaceChildren();
    const values = new Map<Param, () => void>();
    if (index === 0) {
      const l = document.createElement('label'),
        check = document.createElement('input');
      l.className = 'vp-check-row';
      check.type = 'checkbox';
      check.className = 'vp-check';
      check.checked = o.hold;
      check.disabled = wheel;
      check.onchange = () => {
        o.hold = check.checked;
        show(0);
      };
      l.append(check, 'Mantener sin límite hasta soltar');
      fields.append(l);
    }
    for (const [id, name, unit] of items) {
      const [min, max, step] = vortexControls[id];
      const label = document.createElement('label'),
        input = document.createElement('input'),
        value = document.createElement('b');
      label.className = 'blade-kit-slider-row';
      input.type = 'range';
      input.className = 'vp-range';
      input.setAttribute('aria-label', name);
      input.min = String(min);
      input.step = String(step);
      if (id === 'charge' && o.hold) {
        input.disabled = true;
        label.style.opacity = '.6';
      }
      values.set(id, () => {
        input.max = String(id === 'core' ? Math.min(o.structures, max) : max);
        input.value = String(o[id]);
        syncVpRange(input);
        value.textContent = input.disabled ? '∞' : o[id] + ' ' + unit;
      });
      input.oninput = () => {
        o[id] = input.valueAsNumber;
        if (id === 'structures') o.core = Math.min(o.core, o.structures);
        values.forEach((fn) => fn());
      };
      label.append(name, input, value);
      fields.append(label);
    }
    values.forEach((fn) => fn());
    const note = document.createElement('small'),
      reset = document.createElement('button');
    note.textContent =
      index === 0 && wheel
        ? 'Para mantener la carga, asigna una tecla o un botón en lugar de la rueda.'
        : index === 0 && o.hold
          ? 'Mantén el control para volar. Suéltalo para lanzar hacia donde miras tras la carga mínima de 0,85 s.'
          : hint;
    reset.type = 'button';
    reset.className = 'vp-btn vp-btn--secondary vp-btn--xs';
    reset.textContent = 'Restablecer ' + sections[index]![0].toLowerCase();
    reset.onclick = () => {
      const defaults: VortexOptions = vortexOptions();
      for (const [id] of items) o[id] = defaults[id];
      if (index === 0) o.hold = false;
      show(index);
    };
    fields.append(note, reset);
  }
  show(0);
  return box;
}
