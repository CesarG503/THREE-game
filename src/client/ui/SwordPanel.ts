import { skillSlots } from './SkillSlots';
import { impactStyles, impactPresets, type ImpactStyle } from '../combat/ImpactFrames';
import { SwordItem, bladeSequence, type BladeStyle } from '../items/SwordItem';
export function swordPanel(menu: any, item: SwordItem) {
  const panel = document.createElement('details');
  panel.style.cssText =
    'color:#d8e6fa;background:linear-gradient(128deg,#16132b,#142841);border:1px solid #655375;border-radius:10px;padding:12px;margin-bottom:10px;font:13px/1.5 system-ui;';
  panel.innerHTML = `<summary style="cursor:pointer;letter-spacing:.6px;font-weight:bold;color:#ffdaa1">Espada · Defensa astral</summary>
 <div style="display:flex;gap:12px;margin:12px 0;align-items:center"><img alt="Defensa astral" draggable="true" width="62" src="/assets/astral-sword.svg" style="cursor:grab"><div><b>Defensa astral</b><br>Arrastra la espada al inventario para guardar una copia con tus ajustes.</div></div>
 <div data-skills></div>
 <label style="display:grid;gap:5px;margin:10px 0">Impact Frames<select aria-label="Impact Frames" style="padding:7px;background:#11172a;border:1px solid #535684;border-radius:5px;color:white"><option value="auto">Secuencia según el ataque</option>${Object.entries(
   impactStyles,
 )
   .map(([k, v]) => `<option value="${k}">${v[0]}</option>`)
   .join(
     '',
   )}<option value="custom">Mi secuencia…</option><option value="none">Sin destellos</option></select></label>
 <div data-beats hidden></div><section></section>
 <label><input type="checkbox"> Elegir colores</label><div hidden><label>Luz <input type="color" value="#ffe799"></label> <label>Tinta <input type="color" value="#16112f"></label></div>
 <p style="color:#b3c8e0">La vista previa produce destellos breves.</p>
 <button>Probar impacto</button> <button>Equipar</button><output style="display:block" aria-live="polite"></output>`;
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
  const button = (title: string, action: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = title;
    b.onclick = action;
    b.style.cssText =
      'cursor:pointer;border-radius:5px;padding:4px;color:#ffe4ae;border:1px solid #5a5c80;background:#292644';
    return b;
  };
  const refresh = () => {
    timeline.hidden = opt.style !== 'custom';
    timeline.replaceChildren();
    if (timeline.hidden) return;
    const caption = document.createElement('small');
    const count = () =>
      (caption.textContent =
        'Duración · ' +
        Math.round((opt.beats.reduce((a, b) => a + b.frames, 0) * 1000) / 60 / opt.speed) +
        ' ms a 60 FPS');
    count();
    timeline.append(caption);
    opt.beats.forEach((beat, i) => {
      const row = document.createElement('div');
      row.style.cssText =
        'display:grid;grid-template-columns:minmax(0,1fr) 52px 26px 26px;gap:4px;margin:5px 0';
      const style = document.createElement('select'),
        frames = document.createElement('input');
      for (const [key, [name]] of Object.entries(impactStyles)) style.add(new Option(name, key));
      style.setAttribute('aria-label', 'Estilo ' + (i + 1));
      style.value = beat.style;
      frames.type = 'number';
      frames.min = '1';
      frames.max = beat.style === 'negative' ? '2' : '18';
      frames.value = String(beat.frames);
      frames.title = 'Fotogramas';
      frames.setAttribute('aria-label', 'Fotogramas ' + (i + 1));
      for (const el of [frames, style])
        el.style.cssText =
          'background:#0b1830;color:white;min-width:0;padding:3px;border-radius:4px;border:1px solid #545575';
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
      const up = button('↑', () => {
        opt.beats.splice(i, 1);
        opt.beats.splice(i - 1, 0, beat);
        refresh();
      });
      up.disabled = i === 0;
      up.title = 'Adelantar estilo';
      const remove = button('×', () => {
        opt.beats.splice(i, 1);
        refresh();
      });
      remove.disabled = opt.beats.length === 1;
      remove.title = 'Quitar estilo';
      row.append(style, frames, up, remove);
      timeline.append(row);
    });
    if (opt.beats.length < 6)
      timeline.append(
        button('+ Estilo', () => {
          opt.beats.push({ style: 'electric', frames: 6 });
          refresh();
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
    l.style.cssText =
      'display:grid;align-items:center;grid-template-columns:1fr 40% 52px;gap:4px;margin:7px 0';
    const input = document.createElement('input'),
      v = document.createElement('b');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.value = String(opt[key] * factor);
    input.style.cssText = 'accent-color:#c6b1ff;min-width:0';
    input.setAttribute('aria-label', name);
    const update = () => {
      opt[key] = input.valueAsNumber / factor;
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
  const [preview, equip] = panel.querySelectorAll(':scope > button') as NodeListOf<HTMLButtonElement>;
  for (const b of [preview, equip])
    b.style.cssText =
      'cursor:pointer;border-radius:6px;background:#252544;border:1px solid #766595;color:#ffeacf;padding:7px 10px';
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
    panel.querySelector('output')!.textContent =
      i < 0 ? 'Arrastra la espada a la casilla que quieras reemplazar.' : 'Equipada en la casilla ' + (i + 1);
  };
  panel.querySelector('[data-skills]')!.append(skillSlots(menu, item));
  return panel;
}
