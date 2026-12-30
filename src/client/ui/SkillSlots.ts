import { isArt } from '../../../server/shared/bladeArts';
import { artSettings } from './ArtSettings';
import { riftPanel } from './RiftPanel';
import { impactSettings } from './VortexSettings';
import {
  keyLabel,
  validBinding,
  bindings,
  RHYTHMS,
  SKILLS,
  defaultMode,
  skillKit,
  type Skill,
  type TimingMode,
} from '../../../server/shared/sword';
import { skillButton, skills, timingBar } from '../combat/BladeHUD';
import { SwordItem } from '../items/SwordItem';

export function skillSlots(menu: any, item: SwordItem) {
  const kit = item.blade;
  const root = document.createElement('div');
  root.innerHTML = `<style>
 .blade-kit {color:#d6e4ff;font:13px/1.4 system-ui;background:#0b1326bb;border-radius:12px;padding:12px;min-width:0}
 .blade-kit header{display:flex;align-items:center;justify-content:space-between;color:#f5d6a1;letter-spacing:1px;font-size:11px;font-weight:800}
 .blade-kit button:not([aria-label]),.blade-kit select{font:inherit;background:#1d2940;color:#e0edff;border:1px solid #4b5b78;border-radius:6px;padding:5px 8px;cursor:pointer;min-width:0}
 .blade-kit button:hover{filter:brightness(1.35)}
 .blade-kit label{display:grid;grid-template-columns:33% minmax(0,1fr);gap:5px;align-items:center;margin-top:7px}
 .blade-kit input{width:100%;accent-color:#83dfed;min-width:0}
 .blade-kit small{display:block;color:#a8bbd5;font-size:12px;margin:8px 0}
 .blade-kit [data-row]{display:flex;gap:22px 13px;flex-wrap:wrap;padding:16px 0 20px;justify-content:center}
 .blade-kit [data-row] [aria-pressed=true]{outline:2px solid #8bffed;outline-offset:4px}
 .blade-kit summary{color:#8de4f0;cursor:pointer;font-weight:600;padding:6px 0}
 .blade-kit footer{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}
 </style>
 <header>HABILIDADES <div><button data-less type="button" title="Quitar última ranura">−</button> <span data-count></span> <button data-more type="button" title="Añadir ranura">+</button></div> <button type="button" data-reset>Restablecer</button></header>
 <div data-row></div>
 <button type="button" data-echo style="width:100%;color:#9eeaff;margin-bottom:6px">+ Eco del reloj</button>
 <button type="button" data-descent style="width:100%;color:#ffbd83;margin-bottom:6px">+ Fire God Sword Descent</button>
 <button type="button" data-arts style="width:100%;color:#9ce8ff;margin-bottom:6px">+ Añadir las 3 técnicas de espada</button>
 <label>Activar con<button type="button" data-key></button></label>
 <label>Habilidad<select aria-label="Habilidad de la ranura"></select></label>
 <label>Ritmo<select aria-label="Modo de ritmo"></select></label>
 <small data-desc></small>
 <div data-tune style="background:#132038;border-radius:9px;padding:4px 10px 12px;margin-bottom:8px"></div>
 <details><summary>Barra de ritmo · Ajustes</summary>
 <label>Dificultad<select aria-label="Dificultad"><option>Fácil</option><option>Normal</option><option>Experto</option><option disabled>Personalizada</option></select></label>
 <div data-example style="margin:13px 3px"></div>
 <div data-sliders></div>
 <small>Un recorrido va de un extremo al otro. Pulsa en verde para mejorar el daño. Con «Exigir verde», fallar cancela la habilidad.</small>
 </details>
 <footer><button data-save type="button">Nueva copia</button><button data-copy type="button">Traer de mi espada</button></footer>
 <small data-result aria-live="polite">Selecciona una ranura o arrástrala a otra para intercambiar sus teclas.</small>`;
  root.className = 'blade-kit';
  const row = root.querySelector<HTMLElement>('[data-row]')!,
    info = root.querySelector<HTMLElement>('[data-result]')!;
  const [ability, mode, difficulty] = Array.from(root.querySelectorAll('select')) as [
    HTMLSelectElement,
    HTMLSelectElement,
    HTMLSelectElement,
  ];
  const preview = document.createElement('aside');
  preview.style.cssText =
    'text-align:left;width:100%;min-width:0;padding:14px;box-sizing:border-box;border-radius:12px;background:radial-gradient(ellipse at 80% 0,#314b63,transparent 56%),#0f1428;color:#e4f3ff;font:13px/1.4 system-ui';
  const previewTitle = document.createElement('strong');
  previewTitle.style.cssText = 'color:#a2e9ff;letter-spacing:1px;font-size:11px';
  previewTitle.textContent = 'EN PARTIDA';
  const previewList = document.createElement('div');
  const status = document.createElement('div');
  status.style.cssText = 'font-weight:bold;color:#ffdd94;margin-top:12px';
  const art = document.createElement('img');
  art.src = '/assets/astral-sword.svg';
  art.alt = '';
  art.style.cssText = 'width:50px;float:right;margin-left:8px';
  const title = document.createElement('h3');
  title.textContent = 'Defensa astral';
  title.style.cssText = 'font:bold 18px system-ui;margin:4px 0 18px;color:#fff4da';
  preview.append(art, previewTitle, title, previewList, status);
  const showPreview = () => {
    const host = menu.panelPlaceholder;
    if (!host || !root.closest('details')?.open) return;
    host.replaceChildren(preview);
  };
  let index = 0,
    drag = -1;
  for (const id of SKILLS) ability.add(new Option(skills[id][0], id));
  ability.add(new Option('Vaciar ranura', ''));
  const swap = (i: number, j: number) => {
    [kit.slots[i], kit.slots[j]] = [kit.slots[j]!, kit.slots[i]!];
  };
  const less = root.querySelector<HTMLButtonElement>('[data-less]')!,
    more = root.querySelector<HTMLButtonElement>('[data-more]')!,
    record = root.querySelector<HTMLButtonElement>('[data-key]')!,
    tune = root.querySelector<HTMLElement>('[data-tune]')!;
  less.onclick = () => {
    if (kit.slots.length > 1) {
      kit.slots.pop();
      kit.keys.pop();
      render();
    }
  };
  more.onclick = () => {
    const next: Skill | undefined = (['vortex', ...SKILLS] as Skill[]).find(
      (id) => !kit.slots.some((s) => s.skill === id),
    );
    if (!next || kit.slots.length >= SKILLS.length) return;
    index = kit.slots.length;
    kit.slots.push({ skill: next, mode: defaultMode(next) });
    kit.keys = bindings(kit.keys, kit.slots.length);
    render();
  };
  const addArts = root.querySelector<HTMLButtonElement>('[data-arts]')!;
  const addDescent = root.querySelector<HTMLButtonElement>('[data-descent]')!;
  const addEcho = root.querySelector<HTMLButtonElement>('[data-echo]')!;
  addDescent.onclick = () => addSpecial('descent', 'KeyY');
  addEcho.onclick = () => addSpecial('echo', 'KeyU');
  function addSpecial(skill: 'descent' | 'echo', code: string) {
    index = kit.slots.findIndex((s) => !s.skill);
    if (index < 0) {
      index = kit.slots.length;
      kit.keys = bindings([...kit.keys, code], index + 1);
    }
    kit.slots[index] = { skill, mode: 'off' };
    info.textContent = skills[skill][3];
    render();
  }
  const arts = ['flying', 'wave', 'pillar'] as const;
  addArts.onclick = () => {
    let selected = -1;
    for (const [i, skill] of arts.entries()) {
      if (kit.slots.some((s) => s.skill === skill)) continue;
      let pos = kit.slots.findIndex((s) => !s.skill);
      if (pos < 0) {
        pos = kit.slots.length;
        const key = ['KeyX', 'KeyC', 'KeyB'][i]!;
        kit.keys = bindings([...kit.keys, key], pos + 1);
      }
      kit.slots[pos] = { skill, mode: 'off' };
      if (selected < 0) selected = pos;
    }
    index = Math.max(0, selected);
    info.textContent = 'Técnicas añadidas. Selecciona cada icono para ajustar sus golpes.';
    render();
  };
  let recording: AbortController | undefined;
  record.onclick = () => {
    recording?.abort();
    recording = new AbortController();
    const { signal } = recording;
    record.textContent = 'Escuchando… · Esc cancela';
    info.textContent =
      'Pulsa una tecla, un botón del ratón o la rueda. WASD, espacio y Shift derecho se reservan para el movimiento.';
    // Keep the next mouse click from also toggling the button underneath.
    const shield = document.createElement('div');
    shield.style.cssText = 'position:fixed;inset:0;z-index:2147483647;cursor:crosshair;pointer-events:auto';
    shield.oncontextmenu = (e) => e.preventDefault();
    document.body.append(shield);
    signal.addEventListener('abort', () => shield.remove());
    const active = () => root.isConnected && !!root.offsetWidth;
    const capture = (e: KeyboardEvent | WheelEvent | MouseEvent) => {
      if (!active()) {
        recording?.abort();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      const key =
        e instanceof KeyboardEvent
          ? e.code
          : e instanceof WheelEvent
            ? e.deltaY > 0
              ? 'WheelDown'
              : 'WheelUp'
            : 'Mouse' + e.button;
      if (key === 'Escape') {
        info.textContent = 'Asignación cancelada.';
        render();
        return;
      }
      if (!validBinding(key) || e.metaKey || e.ctrlKey || e.altKey) {
        info.textContent = 'Control reservado. Prueba otro o pulsa Esc para cancelar.';
        return;
      }
      const old = kit.keys.indexOf(key);
      if (
        (key.startsWith('Wheel') && kit.slots[index]?.skill === 'rift') ||
        (kit.keys[index]?.startsWith('Wheel') && kit.slots[old]?.skill === 'rift')
      ) {
        info.textContent = 'RIFT necesita un control que puedas mantener pulsado.';
        return;
      }
      if (old >= 0) kit.keys[old] = kit.keys[index]!;
      kit.keys[index] = key;
      info.textContent =
        keyLabel(key) + (old >= 0 && old !== index ? ' · Controles intercambiados' : ' · Asignado');
      render();
    };
    const opts = { capture: true, passive: false, signal };
    window.addEventListener('keydown', capture, opts);
    window.addEventListener('mousedown', capture, opts);
    window.addEventListener('wheel', capture, opts);
    const timer = setTimeout(() => {
      info.textContent = 'Captura finalizada.';
      render();
    }, 10000);
    window.addEventListener('blur', () => render(), { signal });
    signal.addEventListener('abort', () => clearTimeout(timer));
  };
  function control(
    label: string,
    min: number,
    max: number,
    unit: string,
    value: number,
    set: (n: number) => void,
  ) {
    const l = document.createElement('label'),
      slider = document.createElement('input'),
      n = document.createElement('b');
    l.style.gridTemplateColumns = '1fr minmax(50px,1.4fr) 60px';
    slider.type = 'range';
    slider.min = String(min);
    slider.max = String(max);
    slider.value = String(value);
    slider.setAttribute('aria-label', label);
    n.textContent = value + unit;
    slider.oninput = () => {
      set(slider.valueAsNumber);
      n.textContent = slider.value + unit;
    };
    l.append(label, slider, n);
    tune.append(l);
    return slider;
  }
  function render() {
    recording?.abort();
    index = Math.min(kit.slots.length - 1, index);
    const missing = arts.filter((id) => !kit.slots.some((s) => s.skill === id));
    addEcho.hidden = kit.slots.some((s) => s.skill === 'echo');
    addDescent.hidden = kit.slots.some((s) => s.skill === 'descent');
    addArts.hidden = !missing.length;
    addArts.textContent =
      missing.length === 3
        ? '+ Añadir las 3 técnicas de espada'
        : '+ Añadir ' + missing.map((id) => skills[id][0]).join(' y ');
    less.disabled = kit.slots.length <= 1;
    more.disabled = kit.slots.length >= SKILLS.length;
    root.querySelector('[data-count]')!.textContent = kit.slots.length + ' / ' + SKILLS.length;
    record.textContent = keyLabel(kit.keys[index]!) + ' · Cambiar';
    tune.replaceChildren();
    const idNow = kit.slots[index]!.skill;
    const ri = kit.slots.findIndex((s) => s.skill === 'rift');
    if (kit.keys[ri]?.startsWith('Wheel')) {
      kit.keys[ri] = bindings([], SKILLS.length).find((k) => !kit.keys.includes(k))!;
      record.textContent = keyLabel(kit.keys[index]!) + ' · Cambiar';
      info.textContent =
        'RIFT necesita un control que puedas mantener pulsado. Se asignó ' + keyLabel(kit.keys[ri]!);
    }
    tune.hidden = !idNow;
    if (idNow) {
      const settings = kit.tuning[idNow];
      const l = document.createElement('label'),
        box = document.createElement('input');
      l.style.gridTemplateColumns = 'auto 20px';
      box.type = 'checkbox';
      box.checked = settings.chain;
      box.onchange = () => (settings.chain = box.checked);
      l.append('Permitir otros combos durante la habilidad', box);
      if (idNow !== 'descent' && idNow !== 'echo') tune.append(l);
      if (idNow === 'rift') tune.append(riftPanel(menu, kit, true));
      else if (idNow === 'pillar') {
        const p = kit.arts.pillar;
        tune.append(
          impactSettings({
            title: 'Hellfire Pillar',
            options: p.impact,
            pillar: p,
            hints: {
              Gravedad: 'El remate atrae a jugadores y objetos al extremo del recorrido durante la pausa.',
              Terreno:
                'La profundidad de la zanja se ajusta por separado. Si activas el remate, un tercio de los escombros se reserva para el cráter final.',
              Estallido:
                'El estallido ocurre al final del recorrido. Su daño se calcula por distancia y se suma al golpe de la columna.',
            },
          }),
        );
      } else if (isArt(idNow)) tune.append(artSettings(idNow, kit.arts));
      else control('Recarga', 60, 250, ' %', settings.cooldown, (n) => (settings.cooldown = n));
      if (idNow !== 'dash' && idNow !== 'rift' && !isArt(idNow))
        control('Daño', 10, 200, ' %', settings.damage, (n) => (settings.damage = n));
      if (idNow === 'dash') control('Velocidad', 60, 150, ' %', kit.runSpeed, (n) => (kit.runSpeed = n));
      if (idNow === 'guard') control('Empuje', 0, 14, ' m/s', kit.push, (n) => (kit.push = n));
      if (idNow === 'echo') {
        const e = kit.echo;
        const header = document.createElement('small');
        header.style.color = '#9eeaff';
        header.textContent = 'Marca · 12 s   /   Pilar · 65 de daño base   /   Recarga · 45 s base';
        tune.append(header);
        const radius = control('Radio de la escena', 5, 120, ' m', e.radius, (n) => {
          e.radius = n;
          e.field = Math.min(n, e.field);
        });
        radius.onchange = render;
        control('Radio del pilar', 1, Math.min(e.radius, 25), ' m', e.field, (n) => (e.field = n));
        control('Empuje de la onda', 0, 35, ' m/s', e.push, (n) => (e.push = n));
      }
      if (idNow === 'descent') {
        const d = kit.descent;
        const header = document.createElement('small');
        header.style.color = '#ffca87';
        header.textContent =
          'Cinemática compartida · El radio se mide desde el lanzador. El daño se mide desde la espada.';
        tune.append(header);
        control('Radio de la escena', 5, 120, ' m', d.radius, (n) => (d.radius = n));
        control('Duración de la caída', 1800, 9000, ' ms', d.duration, (n) => (d.duration = n));
        control('Tamaño de la espada', 50, 175, ' %', d.scale, (n) => (d.scale = n));
        control('Radio de atracción', 6, 30, ' m', d.field, (n) => (d.field = n));
        tune.append(
          impactSettings({
            title: 'Espada divina',
            options: d.options,
            hints: {
              Gravedad:
                'La gravedad afecta a los objetos durante la caída. Los jugadores de la escena permanecen inmóviles hasta el estallido.',
              Estallido: 'La pausa separa el momento en que la espada se clava del estallido final.',
            },
          }),
        );
      }
      if (idNow === 'vortex') {
        control('Radio de atracción', 6, 30, ' m', kit.vortexRadius, (n) => (kit.vortexRadius = n));
        tune.append(impactSettings({ title: 'Vórtice', options: kit.vortex, flightKey: kit.keys[index]! }));
      }
    }
    previewList.replaceChildren();
    row.replaceChildren();
    kit.slots.forEach(({ skill }, i) => {
      const b = skillButton(skill, i, kit.keys);
      b.draggable = true;
      b.setAttribute('aria-pressed', String(i === index));
      b.onclick = () => {
        index = i;
        render();
      };
      b.ondragstart = (e) => {
        drag = i;
        e.dataTransfer?.setData('text/plain', kit.keys[i]!);
      };
      b.ondragend = () => {
        drag = -1;
      };
      b.ondragover = (e) => {
        if (drag >= 0) e.preventDefault();
      };
      b.ondrop = (e) => {
        if (drag < 0) return;
        e.preventDefault();
        swap(i, drag);
        index = i;
        drag = -1;
        render();
      };
      row.append(b);
      const line = document.createElement('div');
      const [name, color] = skills[skill ?? 'empty'];
      line.style.cssText =
        'display:flex;align-items:center;gap:12px;border-top:1px solid #ffffff1c;padding:12px 0;cursor:pointer';
      const icon = b.cloneNode(true) as HTMLButtonElement;
      icon.style.width = '38px';
      icon.style.minWidth = '38px';
      icon.removeAttribute('aria-pressed');
      icon.removeAttribute('aria-label');
      icon.setAttribute('aria-hidden', 'true');
      icon.draggable = false;
      icon.tabIndex = -1;
      const words = document.createElement('div');
      words.style.color = i === index ? color : '#d3e3f6';
      const sub = document.createElement('small');
      sub.style.cssText = 'display:block;font-size:11px;color:#96adcc';
      sub.textContent = { off: 'Sin ritmo', bonus: 'Daño por ritmo', require: 'Exige verde' }[
        kit.slots[i]!.mode
      ];
      words.append(name, sub);
      line.append(icon, words);
      line.onclick = () => {
        index = i;
        render();
      };
      previewList.append(line);
    });
    const slot = kit.slots[index]!,
      id = slot.skill;
    ability.value = id ?? '';
    mode.replaceChildren(new Option('Sin barra', 'off'));
    if (id !== 'dash') mode.add(new Option('Ajustar daño', 'bonus'));
    mode.add(new Option('Exigir verde', 'require'));
    mode.value = slot.mode;
    mode.disabled = !id || id === 'rift';
    const hint =
      id === 'wave' && slot.mode !== 'off'
        ? ' Pulsa una vez para iniciar el ritmo y suelta la segunda pulsación en verde.'
        : slot.mode === 'off' || id === 'guard' || (id === 'cut' && slot.mode === 'bonus')
          ? ''
          : ' Pulsa la misma tecla dos veces para preparar y ejecutar.';
    root.querySelector('[data-desc]')!.textContent =
      keyLabel(kit.keys[index]!) +
      ' · ' +
      (id === 'wave' && kit.keys[index]!.startsWith('Wheel')
        ? 'La rueda salta de inmediato hacia la mira.'
        : skills[id ?? 'empty'][3]) +
      hint;
  }
  ability.onchange = () => {
    const skill = (ability.value || null) as Skill | null;
    const old = kit.slots.findIndex((a) => a.skill === skill);
    if (skill && old >= 0) swap(index, old);
    else kit.slots[index] = { skill, mode: defaultMode(skill) };
    render();
  };
  mode.onchange = () => {
    kit.slots[index]!.mode = mode.value as TimingMode;
    render();
  };
  const bar = timingBar();
  root.querySelector('[data-example]')!.append(bar);
  const refresh: (() => void)[] = [];
  function sync() {
    const r = kit.rhythm;
    status.textContent = 'Acierto ' + r.good + ' %   ·   Fallo ' + r.miss + ' %';
    for (const f of refresh) f();
    difficulty.value =
      Object.entries(RHYTHMS).find(([, v]) =>
        Object.keys(v).every((k) => v[k as keyof typeof r] === r[k as keyof typeof r]),
      )?.[0] ?? 'Personalizada';
    (bar.firstElementChild as HTMLElement).style.width = r.width + '%';
    const mark = bar.lastElementChild as HTMLElement;
    mark.getAnimations().forEach((a) => a.cancel());
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      mark.animate([{ left: '0%' }, { left: '100%' }], {
        duration: r.passMs,
        direction: 'alternate',
        iterations: Infinity,
      });
  }
  for (const [key, name, min, max, unit] of [
    ['passMs', 'Recorrido', 400, 1800, 'ms'],
    ['width', 'Zona verde', 8, 65, '%'],
    ['good', 'Acierto', 100, 250, '%'],
    ['miss', 'Fallo', 0, 100, '%'],
  ] as const) {
    const l = document.createElement('label');
    l.style.gridTemplateColumns = '1fr minmax(50px,1.4fr) 62px';
    const slider = document.createElement('input'),
      value = document.createElement('b');
    slider.type = 'range';
    slider.min = '' + min;
    slider.max = '' + max;
    slider.step = key === 'passMs' ? '10' : '1';
    slider.setAttribute('aria-label', name);
    slider.oninput = () => {
      kit.rhythm[key] = slider.valueAsNumber;
      sync();
    };
    l.append(name, slider, value);
    root.querySelector('[data-sliders]')!.append(l);
    refresh.push(() => {
      slider.value = '' + kit.rhythm[key];
      value.textContent = slider.value + ' ' + unit;
    });
  }
  difficulty.onchange = () => {
    Object.assign(kit.rhythm, RHYTHMS[difficulty.value as keyof typeof RHYTHMS]);
    sync();
  };
  root.querySelector<HTMLButtonElement>('[data-reset]')!.onclick = () => {
    Object.assign(kit, skillKit(new SwordItem().blade));
    render();
    sync();
  };
  root.querySelector<HTMLButtonElement>('[data-copy]')!.onclick = () => {
    const from = menu.game.inventoryManager.getCurrentItem();
    if (!(from instanceof SwordItem)) {
      info.textContent = 'Selecciona la espada de origen en tu inventario.';
      return;
    }
    Object.assign(kit, skillKit(from.blade));
    render();
    sync();
    info.textContent = 'Habilidades copiadas. Puedes ajustarlas sin modificar la espada de origen.';
  };
  root.querySelector<HTMLButtonElement>('[data-save]')!.onclick = () => {
    const inv = menu.game.inventoryManager,
      i = inv.slots.indexOf(null);
    if (i >= 0) inv.setItem(i, item.clone());
    info.textContent = i < 0 ? 'No quedan casillas libres.' : 'Espada guardada en la casilla ' + (i + 1);
  };
  render();
  sync();
  queueMicrotask(() => {
    const parent = root.closest('details');
    parent?.addEventListener('toggle', () => {
      if (parent.open) showPreview();
      else if (preview.parentElement === menu.panelPlaceholder)
        menu.panelPlaceholder.textContent = 'Selecciona un elemento para editar';
    });
  });
  return root;
}
