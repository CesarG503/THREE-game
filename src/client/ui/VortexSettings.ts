import { impactPanel, rockPanel } from './ImpactPanel';
import { vortexControls, vortexOptions, type VortexOptions } from '../../../server/shared/vortex';
import type { SkillKit } from '../../../server/shared/sword';

type Param = keyof typeof vortexControls;
const sections: [string, [Param, string, string][], string][] = [
  [
    'Vuelo',
    [
      ['airSpeed', 'Movilidad aérea', 'm/s'],
      ['height', 'Altura', 'm'],
      ['range', 'Alcance de la mira', 'm'],
      ['charge', 'Tiempo en el aire', 's'],
    ],
    'WASD para volar, salto para subir y agacharse para bajar. El anillo marca la explosión. En modo temporizado vuelve a pulsar para lanzar antes.',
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
      ['scree', 'Restos del terreno', '%'],
      ['rockCount', 'Rocas con física', ''],
      ['rockForce', 'Fuerza de salida', '%'],
    ],
    'El núcleo absorbe los prefabs por su centro. En Destrucción 2, las rocas salen al explotar. Pon 0 en Rocas con física para dejar solo restos decorativos.',
  ],
  [
    'Estallido',
    [
      ['pause', 'Pausa al impactar', 's'],
      ['push', 'Impulso radial', '%'],
      ['shake', 'Temblor de cámara', '%'],
      ['heat', 'Distorsión térmica', '%'],
    ],
    'El anillo de la mira indica el alcance máximo del impulso y del daño.',
  ],
  [
    'Fuego',
    [
      ['fire', 'Fuego temporal', 's'],
      ['fireSpread', 'Extensión extra', 'm'],
      ['fireSpeed', 'Propagación', 'm/s'],
      ['fireClimb', 'Salto entre alturas', 'm'],
      ['fireDamage', 'Daño por pulso', 'PV'],
      ['fireInterval', 'Entre pulsos', 's'],
    ],
    'Duración 0 apaga el fuego. Daño 0 deja solo el efecto. Extensión 0 limita las llamas al impacto. Los focos superpuestos comparten el tiempo entre golpes.',
  ],
  [
    'Aspecto',
    [
      ['fireMix', 'Estilo ilustrado', '%'],
      ['fireHeight', 'Altura de llamas', '%'],
      ['fireSpeedFX', 'Ritmo visual', '%'],
      ['fireTurbulence', 'Turbulencia', '%'],
      ['fireFade', 'Duración del apagado', 's'],
      ['fireSmoke', 'Humo', '%'],
      ['fireSparks', 'Chispas por foco', ''],
      ['fireWind', 'Influencia del viento', '%'],
    ],
    'El viento del bioma al encenderse se comparte en la sala. La altura y el ritmo visual conservan el área de daño y la duración.',
  ],
  ['Clima', [], ''],
];

export function vortexSettings(kit: SkillKit, key: string, descent = false) {
  const box = document.createElement('section');
  box.className = 'vortex-tuning';
  const o = descent ? kit.descent.options : kit.vortex;
  const tabs = document.createElement('div'),
    fields = document.createElement('div');
  tabs.style.cssText =
    'display:flex;flex-wrap:wrap;gap:4px;margin:12px 0 10px;border-top:1px solid #475571;padding-top:12px';
  box.append(tabs, fields);
  const wheel = key.startsWith('Wheel');
  if (wheel) o.hold = false;
  const buttons = sections.map(([title], idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = title;
    b.hidden = descent && idx === 0;
    b.style.cssText = 'flex:1;padding:5px 6px;font-size:12px;outline:none';
    b.onclick = () => show(idx);
    tabs.append(b);
    return b;
  });
  function show(index: number) {
    buttons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === index));
      b.style.background = i === index ? '#ffcf8a' : '#1d2940';
      b.style.color = i === index ? '#37230c' : '#dce6fa';
    });
    const [, items, hint] = sections[index]!;
    fields.replaceChildren();
    if (sections[index]![0] === 'Clima') {
      fields.append(impactPanel(o, true));
      return;
    }
    const values = new Map<Param, () => void>();
    if (index === 0) {
      const l = document.createElement('label'),
        check = document.createElement('input');
      l.style.gridTemplateColumns = '1fr 20px';
      check.type = 'checkbox';
      check.checked = o.hold;
      check.disabled = wheel;
      check.onchange = () => {
        o.hold = check.checked;
        show(0);
      };
      l.append('Mantener sin límite hasta soltar', check);
      fields.append(l);
    }
    if (index === 2) {
      const select = document.createElement('select');
      select.setAttribute('aria-label', descent ? 'Espada divina · Destrucción' : 'Vórtice · Destrucción');
      select.add(new Option('Destrucción 1 · Clásica', '1'));
      select.add(new Option('Destrucción 2 · Fracturada', '2'));
      select.value = String(o.destruction);
      select.onchange = () => {
        o.destruction = Number(select.value);
        show(index);
      };
      fields.append(select);
    }
    if (index === 4) {
      for (const [key, label] of [
        ['fireStructures', 'Propagar a construcciones'],
        ['fireSelf', 'Dañar también al lanzador'],
      ] as const) {
        const l = document.createElement('label'),
          check = document.createElement('input');
        l.style.gridTemplateColumns = '1fr 20px';
        check.type = 'checkbox';
        check.checked = o[key];
        check.onchange = () => (o[key] = check.checked);
        l.append(label, check);
        fields.append(l);
      }
    }
    if (index === 5) {
      const group = document.createElement('div');
      group.style.cssText = 'display:flex;gap:6px;margin:8px 0 12px';
      group.setAttribute('aria-label', 'Estilo de fuego');
      for (const [value, title, base] of [
        ['realistic', 'Realista', '#c95216'],
        ['stylized', 'Ilustrado', '#902744'],
        ['hybrid', 'Híbrido', '#ac482a'],
      ] as const) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = title;
        btn.setAttribute('aria-pressed', String(o.fireStyle === value));
        btn.style.cssText =
          'flex:1;border:1px solid ' +
          (o.fireStyle === value ? '#ffd079' : '#415573') +
          ';color:#fff4e2;border-radius:8px;padding:10px 2px;background:linear-gradient(160deg,#241c32,' +
          (o.fireStyle === value ? base : '#243049') +
          ')';
        btn.onclick = () => {
          o.fireStyle = value;
          show(index);
        };
        group.append(btn);
      }
      fields.append(group);
    }
    for (const [id, name, unit] of items) {
      if (id === 'fireMix' && o.fireStyle !== 'hybrid') continue;
      if (o.destruction !== 2 && ['scree', 'rockForce', 'rockCount'].includes(id)) continue;
      const [min, max, step] = vortexControls[id];
      const label = document.createElement('label'),
        input = document.createElement('input'),
        value = document.createElement('b');
      label.style.gridTemplateColumns = 'minmax(94px,1.3fr) minmax(44px,1fr) 68px';
      input.type = 'range';
      input.setAttribute('aria-label', name);
      input.min = String(min);
      input.step = String(step);
      if (id === 'charge' && o.hold) {
        input.disabled = true;
        label.style.opacity = '.6';
      }
      value.style.cssText = 'text-align:right;font-variant-numeric:tabular-nums;color:#ffdcaa';
      values.set(id, () => {
        input.max = String(id === 'core' ? Math.min(o.structures, max) : max);
        input.value = String(o[id]);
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
    if (index === 2 && o.destruction === 2) fields.append(rockPanel(o));
    const note = document.createElement('small'),
      reset = document.createElement('button');
    note.textContent =
      index === 0 && wheel
        ? 'Para mantener la carga, asigna una tecla o un botón en lugar de la rueda.'
        : index === 0 && o.hold
          ? 'WASD para volar, salto para subir y agacharse para bajar. Suéltalo para lanzar hacia donde miras tras la carga mínima de 0,85 s.'
          : hint;
    reset.type = 'button';
    reset.textContent = 'Restablecer ' + sections[index]![0].toLowerCase();
    reset.style.fontSize = '11px';
    reset.onclick = () => {
      const defaults: VortexOptions = vortexOptions();
      for (const [id] of items) o[id] = defaults[id];
      if (index === 0) o.hold = false;
      if (index === 5) o.fireStyle = defaults.fireStyle;
      if (index === 2) {
        o.destruction = defaults.destruction;
        o.rocks = defaults.rocks;
      }
      if (index === 4) {
        o.fireStructures = defaults.fireStructures;
        o.fireSelf = defaults.fireSelf;
      }
      show(index);
    };
    if (descent && index === 1)
      note.textContent =
        'La gravedad afecta a los objetos durante la caída. Los jugadores de la escena permanecen inmóviles hasta el estallido.';
    if (descent && index === 3)
      note.textContent = 'La pausa separa el momento en que la espada se clava del estallido final.';
    fields.append(note, reset);
  }
  show(descent ? 1 : 0);
  return box;
}
