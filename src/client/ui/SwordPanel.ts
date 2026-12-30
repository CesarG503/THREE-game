import { createVpButton, injectVpSystemStyles, syncVpRange } from '@viper/ui-components';
import { skillSlots } from './SkillSlots';
import { impactStyles, impactPresets, type ImpactStyle } from '../combat/ImpactFrames';
import { SwordItem, bladeSequence, type BladeStyle } from '../items/SwordItem';

export function swordPanel(menu: any, item: SwordItem) {
  injectVpSystemStyles();
  const panel = document.createElement('details');
  panel.className = 'vp-weapon-panel vp-weapon-panel--sword';
  panel.innerHTML = `<summary class="vp-weapon-summary">Espada · Defensa astral</summary>
 <div class="vp-weapon-hero"><img alt="Defensa astral" draggable="true" width="56" src="/assets/astral-sword.svg"><div class="vp-weapon-hero-desc"><b>Defensa astral</b>Arrastra la espada al inventario para guardar una copia con tus ajustes.</div></div>
 <div data-skills></div>
 <label class="vp-weapon-field">Impact Frames<select class="vp-select" aria-label="Impact Frames"><option value="auto">Secuencia según el ataque</option>${Object.entries(
   impactStyles,
 )
   .map(([k, v]) => `<option value="${k}">${v[0]}</option>`)
   .join(
     '',
   )}<option value="custom">Mi secuencia…</option><option value="none">Sin destellos</option></select></label>
 <div data-beats hidden></div><section class="vp-weapon-section"></section>
 <label class="vp-check-row"><input class="vp-check" type="checkbox"> Elegir colores</label><div class="vp-weapon-colors" hidden><label>Luz <input class="vp-color" type="color" value="#ffe799"></label> <label>Tinta <input class="vp-color" type="color" value="#16112f"></label></div>
 <p class="vp-weapon-note">La vista previa produce destellos breves.</p>
 <div class="vp-weapon-actions"><button type="button" class="vp-btn vp-btn--secondary vp-btn--sm">Probar impacto</button><button type="button" class="vp-btn vp-btn--accent vp-btn--sm">Equipar</button></div><output class="vp-weapon-output" aria-live="polite"></output>`;
  const image = panel.querySelector('img')!;
  image.ondragstart = (e) => {
    menu.draggedItem = item;
    e.dataTransfer?.setData('text/plain', item.id);
  };
  image.ondragend = () => (menu.draggedItem = null);
  const opt = item.blade,
    select = panel.querySelector('select')!;
  select.value = opt.style;
  const timeline = panel.querySelector<HTMLElement>('[data-beats]')!;
  const refresh = () => {
    timeline.hidden = opt.style !== 'custom';
    timeline.replaceChildren();
    if (timeline.hidden) return;
    const caption = document.createElement('small');
    caption.className = 'vp-weapon-beats-caption';
    const count = () =>
      (caption.textContent =
        'Duración · ' +
        Math.round((opt.beats.reduce((a, b) => a + b.frames, 0) * 1000) / 60 / opt.speed) +
        ' ms a 60 FPS');
    count();
    timeline.append(caption);
    opt.beats.forEach((beat, i) => {
      const row = document.createElement('div');
      row.className = 'vp-weapon-beats-row';
      const style = document.createElement('select'),
        frames = document.createElement('input');
      style.className = 'vp-select';
      frames.className = 'vp-input';
      for (const [key, [name]] of Object.entries(impactStyles)) style.add(new Option(name, key));
      style.setAttribute('aria-label', 'Estilo ' + (i + 1));
      style.value = beat.style;
      frames.type = 'number';
      frames.min = '1';
      frames.max = beat.style === 'negative' ? '2' : '18';
      frames.value = String(beat.frames);
      frames.title = 'Fotogramas';
      frames.setAttribute('aria-label', 'Fotogramas ' + (i + 1));
      frames.onchange = () => {
        beat.frames = Math.max(1, Math.min(Number(frames.max), Math.round(frames.valueAsNumber) || 1));
        frames.value = String(beat.frames);
        count();
      };
      style.onchange = () => {
        beat.style = style.value as ImpactStyle;
        if (beat.style === 'negative') beat.frames = Math.min(2, beat.frames);
        refresh();
      };
      const up = createVpButton({
        label: '↑',
        variant: 'secondary',
        size: 'xs',
        title: 'Adelantar estilo',
        disabled: i === 0,
        onClick: () => {
          opt.beats.splice(i, 1);
          opt.beats.splice(i - 1, 0, beat);
          refresh();
        },
      });
      const remove = createVpButton({
        label: '×',
        variant: 'danger',
        size: 'xs',
        title: 'Quitar estilo',
        disabled: opt.beats.length === 1,
        onClick: () => {
          opt.beats.splice(i, 1);
          refresh();
        },
      });
      row.append(style, frames, up, remove);
      timeline.append(row);
    });
    if (opt.beats.length < 6)
      timeline.append(
        createVpButton({
          label: 'Añadir estilo',
          icon: 'add',
          variant: 'tinted',
          accent: 'var(--vp-amber)',
          size: 'xs',
          onClick: () => {
            opt.beats.push({ style: 'electric', frames: 6 });
            refresh();
          },
        }),
      );
  };
  refresh();
  select.onchange = () => {
    opt.style = select.value as BladeStyle;
    refresh();
  };
  for (const [key, name, min, max, factor, unit] of [
    ['intensity', 'Intensidad', 0, 100, 100, '%'],
    ['speed', 'Velocidad', 25, 200, 100, '%'],
    ['stop', 'Pausa base', 0, 120, 1, 'ms'],
  ] as const) {
    const l = document.createElement('label');
    l.className = 'vp-weapon-slider-row';
    const input = document.createElement('input'),
      v = document.createElement('b');
    input.type = 'range';
    input.className = 'vp-range';
    input.min = String(min);
    input.max = String(max);
    input.value = String(opt[key] * factor);
    input.setAttribute('aria-label', name);
    const update = () => {
      opt[key] = input.valueAsNumber / factor;
      syncVpRange(input);
      v.textContent = input.value + ' ' + unit;
    };
    input.oninput = () => {
      update();
      if (key === 'speed') refresh();
    };
    update();
    l.append(name, input, v);
    panel.querySelector('section')!.append(l);
  }
  const custom = panel.querySelector<HTMLInputElement>('[type=checkbox]')!,
    colors = panel.querySelectorAll<HTMLInputElement>('[type=color]');
  const sync = () => {
    colors[0]!.parentElement!.parentElement!.hidden = !custom.checked;
    opt.primary = custom.checked ? colors[0]!.value : undefined;
    opt.ink = custom.checked ? colors[1]!.value : undefined;
  };
  custom.checked = !!opt.primary;
  if (opt.primary) colors[0]!.value = opt.primary;
  if (opt.ink) colors[1]!.value = opt.ink;
  custom.onchange = sync;
  colors.forEach((c) => (c.oninput = sync));
  sync();
  const [preview, equip] = panel.querySelectorAll('.vp-weapon-actions > button') as NodeListOf<HTMLButtonElement>;
  preview!.onclick = () => {
    if (opt.style === 'none') return;
    menu.game.impacts.play(bladeSequence(opt, impactPresets.heavy!), { ...opt, stopMs: 0 });
  };
  equip!.onclick = () => {
    const inv = menu.game.inventoryManager;
    let i = inv.getCurrentItem()?.id === item.id ? inv.currentSlotIndex : -1;
    if (i < 0) i = inv.slots.indexOf(null);
    if (i >= 0) {
      inv.setItem(i, item.clone());
      inv.selectSlot(i);
    }
    panel.querySelector(':scope > output')!.textContent =
      i < 0 ? 'Arrastra la espada a la casilla que quieras reemplazar.' : 'Equipada en la casilla ' + (i + 1);
  };
  panel.querySelector('[data-skills]')!.append(skillSlots(menu, item));
  return panel;
}
