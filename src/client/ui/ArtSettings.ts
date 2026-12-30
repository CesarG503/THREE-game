import { artFields, type ArtName, type ArtOptions } from '../../../server/shared/bladeArts';
import { skills } from '../combat/BladeHUD';

const sections = {
  flying: [
    ['Trayectoria', 'range', 'radius', 'travel'],
    ['Combo', 'interval', 'combo', 'damage', 'finisher', 'push', 'cooldown'],
  ],
  wave: [
    ['Salto y caída', 'range', 'height', 'jump', 'radius', 'damage'],
    ['Abanico', 'delay', 'reach', 'angle', 'blades', 'travel', 'echo', 'push', 'cooldown'],
  ],
  pillar: [
    ['Ascenso y mira', 'height', 'aim', 'range'],
    ['Fuego', 'length', 'radius', 'travel', 'damage', 'push', 'cooldown'],
    ['Destrucción', 'depth', 'rocks'],
  ],
} as const;
export function artSettings(name: ArtName, all: ArtOptions) {
  const root = document.createElement('div'),
    accent = skills[name][1];
  const values: Record<string, number | boolean> = all[name];
  const header = document.createElement('div');
  header.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;margin:12px 0 8px';
  const caption = document.createElement('small');
  const summary = () => {
    const { wave: w, flying: f, pillar: p } = all;
    caption.textContent =
      name === 'flying'
        ? `Cortes  ${f.damage}  ›  ${f.damage}  ›  ${f.finisher}     ·     ${f.cooldown} s de recarga`
        : name === 'wave'
          ? `Caída  ${w.damage}   +   Onda  ${w.echo}     ·     ${w.blades} hojas   ·   ${w.cooldown} s`
          : `Ascenso  ${p.aim / 1000} s   ·   Barrido  ${p.length} m   ·   ${p.destroy ? 'Con fractura' : 'Sin fractura'}`;
  };
  caption.style.color = accent;
  summary();
  root.append(header, caption);
  const tabs: { button: HTMLButtonElement; panel: HTMLDivElement }[] = [];
  for (const [title, ...keys] of sections[name]) {
    const button = document.createElement('button'),
      panel = document.createElement('div');
    button.type = 'button';
    button.textContent = title;
    button.style.flex = '1 1 auto';
    button.onclick = () => {
      for (const t of tabs) {
        t.panel.hidden = t.button !== button;
        t.button.style.color = t.panel.hidden ? '#b1bfdb' : accent;
        t.button.style.borderColor = t.panel.hidden ? '#394763' : accent;
        t.button.setAttribute('aria-expanded', String(!t.panel.hidden));
      }
    };
    header.append(button);
    root.append(panel);
    tabs.push({ button, panel });
    if (title === 'Destrucción') {
      for (const [key, text] of [
        ['destroy', 'Abrir una grieta como RIFT'],
        ['props', 'Romper construcciones y prefabs'],
        ['rough', 'Destrucción 2 · Bordes irregulares'],
      ] as const) {
        const label = document.createElement('label'),
          box = document.createElement('input');
        label.style.gridTemplateColumns = '1fr 20px';
        box.type = 'checkbox';
        box.checked = all.pillar[key];
        box.onchange = () => {
          all.pillar[key] = box.checked;
          summary();
          sync();
        };
        box.dataset.key = key;
        label.append(text, box);
        panel.append(label);
      }
    }
    for (const key of keys) {
      const [label, unit, min, max, step] = artFields[name][key];
      const row = document.createElement('label'),
        slider = document.createElement('input'),
        value = document.createElement('output');
      row.style.gridTemplateColumns = 'minmax(89px,1fr) minmax(55px,1.25fr) 65px';
      slider.type = 'range';
      slider.setAttribute('aria-label', label);
      slider.style.accentColor = accent;
      Object.assign(slider, { min, max, step, value: values[key] });
      slider.dataset.key = key;
      value.style.cssText = 'font-variant-numeric:tabular-nums;text-align:right;color:' + accent;
      const update = () => {
        values[key] = slider.valueAsNumber;
        value.textContent = slider.value + ' ' + unit;
        summary();
      };
      slider.oninput = update;
      update();
      row.append(label, slider, value);
      panel.append(row);
    }
    function sync() {
      if (title !== 'Destrucción') return;
      for (const input of panel.querySelectorAll('input')) {
        const k = input.dataset.key;
        input.disabled = k !== 'destroy' && (!all.pillar.destroy || (k === 'rocks' && !all.pillar.rough));
        input.parentElement!.style.opacity = input.disabled ? '.5' : '1';
      }
    }
    sync();
  }
  tabs[0]?.button.click();
  return root;
}
