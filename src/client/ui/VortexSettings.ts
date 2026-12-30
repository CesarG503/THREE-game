import { impactPanel, rockPanel } from './ImpactPanel';
import { vortexControls, vortexOptions, type VortexOptions } from '../../../server/shared/vortex';
import { artFields, pillarOptions, type ArtOptions } from '../../../server/shared/bladeArts';
import { skillTabs, skillCheck, skillRange, skillReset } from './SkillPanel';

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

type ImpactProfile = {
  title: string;
  options: VortexOptions;
  flightKey?: string;
  pillar?: ArtOptions['pillar'];
  hints?: Record<string, string>;
};
const rideControls = [
  'height',
  'aim',
  'range',
  'length',
  'radius',
  'travel',
  'damage',
  'push',
  'cooldown',
] as const;
export function impactSettings({ title, options: o, flightKey, pillar: p, hints }: ImpactProfile) {
  const box = document.createElement('section');
  box.className = 'vortex-tuning';
  const wheel = flightKey?.startsWith('Wheel');
  if (wheel) o.hold = false;
  const titles = sections.map(([label]) => label).slice(flightKey ? 0 : 1);
  if (p) titles.unshift('Recorrido');
  skillTabs(box, titles, (section, fields, refresh) => {
    const note = (text: string) => {
      const hint = document.createElement('small');
      hint.textContent = text;
      fields.append(hint);
    };
    const defaults = p ? pillarOptions() : vortexOptions();
    const custom: Array<keyof typeof artFields.pillar> = [];
    function slider(key: keyof typeof artFields.pillar) {
      if (!p) return;
      custom.push(key);
      skillRange(fields, artFields.pillar[key], p[key], (n) => (p[key] = n));
    }
    if (p) {
      skillCheck(fields, 'Estallido al terminar el recorrido', p.burst, (on) => {
        p.burst = on;
        refresh();
      });
      if (section === 'Recorrido') {
        note(
          'Sube sobre la columna y dirige el barrido con la cámara. Cada rival recibe un golpe por recorrido.',
        );
        rideControls.forEach(slider);
        skillReset(fields, section, () => {
          for (const id of rideControls) p[id] = artFields.pillar[id][5];
          refresh();
        });
        return;
      }
      if (!p.burst && section !== 'Terreno') {
        note('Activa el estallido para ajustar el remate. La columna y la zanja funcionan por separado.');
        return;
      }
      if (section === 'Gravedad') slider('field');
      if (section === 'Estallido') slider('burstDamage');
      if (section === 'Terreno') {
        skillCheck(fields, 'Abrir una grieta como RIFT', p.destroy, (on) => {
          p.destroy = on;
          refresh();
        });
        if (!p.destroy) {
          note(
            'El suelo y las construcciones quedan intactos. El fuego y el empuje del remate siguen disponibles.',
          );
          return;
        }
        skillCheck(fields, 'Romper construcciones y prefabs', p.props, (on) => {
          p.props = on;
          refresh();
        });
        slider('depth');
      }
      if (section === 'Clima' && !p.destroy) {
        note('Activa la grieta en Terreno para crear clima alrededor del cráter.');
        return;
      }
    }
    if (section === 'Clima') {
      fields.append(impactPanel(o, true));
      return;
    }
    const [, params, hint] = sections.find(([label]) => label === section)!;
    const items = params.filter(
      ([id]) =>
        !p ||
        (id !== 'rockCount' &&
          (p.burst || !['ground', 'structures', 'core', 'depth'].includes(id)) &&
          (p.props || !['structures', 'core'].includes(id))),
    );
    if (section === 'Vuelo') {
      const input = skillCheck(fields, 'Mantener sin límite hasta soltar', o.hold, (on) => {
        o.hold = on;
        refresh();
      });
      input.disabled = !!wheel;
    }
    if (section === 'Terreno') {
      const select = document.createElement('select');
      select.setAttribute('aria-label', title + ' · Destrucción');
      select.add(new Option('Destrucción 1 · Clásica', '1'));
      select.add(new Option('Destrucción 2 · Fracturada', '2'));
      if (p) o.destruction = p.rough ? 2 : 1;
      select.value = String(o.destruction);
      select.onchange = () => {
        o.destruction = Number(select.value);
        if (p) p.rough = o.destruction === 2;
        refresh();
      };
      fields.append(select);
      if (p?.rough) slider('rocks');
    }
    if (section === 'Fuego') {
      skillCheck(fields, 'Propagar a construcciones', o.fireStructures, (on) => (o.fireStructures = on));
      skillCheck(fields, 'Dañar también al lanzador', o.fireSelf, (on) => (o.fireSelf = on));
    }
    if (section === 'Aspecto') {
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
          refresh();
        };
        group.append(btn);
      }
      fields.append(group);
    }

    let core: ReturnType<typeof skillRange> | undefined;
    for (const [id, name, unit] of items) {
      if (id === 'fireMix' && o.fireStyle !== 'hybrid') continue;
      if (o.destruction !== 2 && ['scree', 'rockCount', 'rockForce'].includes(id)) continue;
      const label = p && id === 'depth' ? 'Profundidad del cráter' : name;
      const update = skillRange(fields, [label, unit, ...vortexControls[id]], o[id], (value) => {
        o[id] = value;
        if (id === 'structures') {
          o.core = Math.min(o.core, value);
          core?.(o.core, Math.min(vortexControls.core[1], value));
        }
      });
      if (id === 'core') {
        core = update;
        update(o.core, Math.min(o.structures, vortexControls.core[1]));
      }
      if (id === 'charge' && o.hold) update(o.charge, undefined, true);
    }
    if (section === 'Terreno' && o.destruction === 2) fields.append(rockPanel(o));
    note(
      section === 'Vuelo' && wheel
        ? 'Para mantener la carga, asigna una tecla o un botón en lugar de la rueda.'
        : section === 'Vuelo' && o.hold
          ? 'WASD para volar, salto para subir y agacharse para bajar. Suelta para lanzar tras la carga mínima de 0,85 s.'
          : (hints?.[section] ?? hint),
    );
    skillReset(fields, section, () => {
      for (const [id] of items) o[id] = defaults[id];
      if (p) for (const id of custom) p[id] = artFields.pillar[id][5];
      if (section === 'Vuelo') o.hold = false;
      if (section === 'Aspecto') o.fireStyle = defaults.fireStyle;
      if (section === 'Terreno') {
        o.destruction = defaults.destruction;
        o.rocks = defaults.rocks;
        if (p) {
          p.rough = true;
          p.props = true;
          p.rocks = artFields.pillar.rocks[5];
        }
      }
      if (section === 'Fuego') {
        o.fireStructures = defaults.fireStructures;
        o.fireSelf = defaults.fireSelf;
      }
      refresh();
    });
  });
  return box;
}
