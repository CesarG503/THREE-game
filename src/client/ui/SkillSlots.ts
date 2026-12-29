import { injectVpSystemStyles, syncVpRange } from '@viper/ui-components';
import { vortexSettings } from './VortexSettings';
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
  injectVpSystemStyles();
  const kit = item.blade;
  const root = document.createElement('div');
  root.className = 'blade-kit';
  root.innerHTML = `<header>HABILIDADES <div><button data-less type="button" class="vp-btn vp-btn--secondary vp-btn--xs" title="Quitar última ranura">−</button> <span data-count></span> <button data-more type="button" class="vp-btn vp-btn--secondary vp-btn--xs" title="Añadir ranura">+</button></div> <button type="button" class="vp-btn vp-btn--ghost vp-btn--xs" data-reset>Restablecer</button></header>
 <div data-row></div>
 <label class="blade-kit-label">Activar con<button type="button" class="vp-btn vp-btn--secondary vp-btn--xs" data-key></button></label>
 <label class="blade-kit-label">Habilidad<select class="vp-select" aria-label="Habilidad de la ranura"></select></label>
 <label class="blade-kit-label">Ritmo<select class="vp-select" aria-label="Modo de ritmo"></select></label>
 <small data-desc></small>
 <div data-tune class="blade-kit-tune"></div>
 <details class="vp-weapon-subgroup"><summary>Barra de ritmo · Ajustes</summary>
 <div class="vp-weapon-subgroup-body">
 <label class="blade-kit-label">Dificultad<select class="vp-select" aria-label="Dificultad"><option>Fácil</option><option>Normal</option><option>Experto</option><option disabled>Personalizada</option></select></label>
 <div data-example class="blade-kit-example"></div>
 <div data-sliders></div>
 <small class="vp-weapon-subgroup-hint">Un recorrido va de un extremo al otro. Pulsa en verde para mejorar el daño. Con «Exigir verde», fallar cancela la habilidad.</small>
 </div>
 </details>
 <footer><button data-save type="button" class="vp-btn vp-btn--primary vp-btn--xs">Nueva copia</button><button data-copy type="button" class="vp-btn vp-btn--secondary vp-btn--xs">Traer de mi espada</button></footer>
 <small data-result aria-live="polite">Selecciona una ranura o arrástrala a otra para intercambiar sus teclas.</small>`;
  const row = root.querySelector<HTMLElement>('[data-row]')!,
    info = root.querySelector<HTMLElement>('[data-result]')!;
  const [ability, mode, difficulty] = Array.from(root.querySelectorAll('select')) as [
    HTMLSelectElement,
    HTMLSelectElement,
    HTMLSelectElement,
  ];
  const preview = document.createElement('aside');
  preview.className = 'blade-kit-preview';
  const previewTitle = document.createElement('strong');
  previewTitle.className = 'blade-kit-preview-kicker';
  previewTitle.textContent = 'EN PARTIDA';
  const previewList = document.createElement('div');
  const status = document.createElement('div');
  status.className = 'blade-kit-preview-status';
  const art = document.createElement('img');
  art.src = '/assets/astral-sword.svg';
  art.alt = '';
  art.className = 'blade-kit-preview-art';
  const title = document.createElement('h3');
  title.textContent = 'Defensa astral';
  title.className = 'blade-kit-preview-title';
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
    l.className = 'blade-kit-slider-row';
    slider.type = 'range';
    slider.className = 'vp-range';
    slider.min = String(min);
    slider.max = String(max);
    slider.value = String(value);
    slider.setAttribute('aria-label', label);
    syncVpRange(slider);
    n.textContent = value + unit;
    slider.oninput = () => {
      syncVpRange(slider);
      set(slider.valueAsNumber);
      n.textContent = slider.value + unit;
    };
    l.append(label, slider, n);
    tune.append(l);
  }
  function render() {
    recording?.abort();
    index = Math.min(kit.slots.length - 1, index);
    less.disabled = kit.slots.length <= 1;
    more.disabled = kit.slots.length >= SKILLS.length;
    root.querySelector('[data-count]')!.textContent = kit.slots.length + ' / ' + SKILLS.length;
    record.textContent = keyLabel(kit.keys[index]!) + ' · Cambiar';
    tune.replaceChildren();
    const idNow = kit.slots[index]!.skill;
    tune.hidden = !idNow;
    if (idNow) {
      const settings = kit.tuning[idNow];
      const l = document.createElement('label'),
        box = document.createElement('input');
      l.className = 'vp-check-row';
      box.type = 'checkbox';
      box.className = 'vp-check';
      box.checked = settings.chain;
      box.onchange = () => (settings.chain = box.checked);
      l.append(box, 'Permitir otros combos durante la habilidad');
      tune.append(l);
      control('Recarga', 60, 250, ' %', settings.cooldown, (n) => (settings.cooldown = n));
      if (idNow !== 'dash') control('Daño', 10, 200, ' %', settings.damage, (n) => (settings.damage = n));
      if (idNow === 'dash') control('Velocidad', 60, 150, ' %', kit.runSpeed, (n) => (kit.runSpeed = n));
      if (idNow === 'guard') control('Empuje', 0, 14, ' m/s', kit.push, (n) => (kit.push = n));
      if (idNow === 'vortex') {
        control('Radio de atracción', 6, 30, ' m', kit.vortexRadius, (n) => (kit.vortexRadius = n));
        tune.append(vortexSettings(kit, kit.keys[index]!));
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
      line.className = 'blade-kit-preview-row';
      const [name, color] = skills[skill ?? 'empty'];
      const icon = b.cloneNode(true) as HTMLButtonElement;
      icon.style.width = '38px';
      icon.style.minWidth = '38px';
      icon.removeAttribute('aria-pressed');
      icon.removeAttribute('aria-label');
      icon.setAttribute('aria-hidden', 'true');
      icon.draggable = false;
      icon.tabIndex = -1;
      const words = document.createElement('div');
      if (i === index) words.style.color = color;
      const sub = document.createElement('small');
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
    mode.disabled = !id;
    const hint =
      slot.mode === 'off' || id === 'guard' || (id === 'cut' && slot.mode === 'bonus')
        ? ''
        : ' Pulsa la misma tecla dos veces para preparar y ejecutar.';
    root.querySelector('[data-desc]')!.textContent =
      keyLabel(kit.keys[index]!) + ' · ' + skills[id ?? 'empty'][3] + hint;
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
    l.className = 'blade-kit-slider-row';
    const slider = document.createElement('input'),
      value = document.createElement('b');
    slider.type = 'range';
    slider.className = 'vp-range';
    slider.min = '' + min;
    slider.max = '' + max;
    slider.step = key === 'passMs' ? '10' : '1';
    slider.setAttribute('aria-label', name);
    slider.oninput = () => {
      kit.rhythm[key] = slider.valueAsNumber;
      syncVpRange(slider);
      sync();
    };
    l.append(name, slider, value);
    root.querySelector('[data-sliders]')!.append(l);
    refresh.push(() => {
      slider.value = '' + kit.rhythm[key];
      syncVpRange(slider);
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
