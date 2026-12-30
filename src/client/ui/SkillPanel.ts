import { syncVpRange } from '@viper/ui-components';

// Shared controls for sword slots. Mount only the selected section, even
// when the climate and debris editors contain many nested controls.
export function skillTabs(
  host: HTMLElement,
  titles: string[],
  draw: (title: string, panel: HTMLElement, refresh: () => void) => void,
) {
  const bar = document.createElement('div'),
    panel = document.createElement('div');
  bar.className = 'vp-tabs vortex-tuning-tabs';
  panel.className = 'vortex-tuning-fields';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Ajustes de la habilidad');
  host.append(bar, panel);
  const buttons = titles.map((title) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = title;
    b.className = 'vp-tab';
    b.onclick = () => show(title);
    bar.append(b);
    return b;
  });
  function show(title: string) {
    buttons.forEach((b, i) => {
      const active = titles[i] === title;
      b.setAttribute('aria-pressed', String(active));
      b.classList.toggle('is-active', active);
    });
    panel.replaceChildren();
    draw(title, panel, () => show(title));
  }
  show(titles[0]!);
}
export function skillCheck(
  host: HTMLElement,
  name: string,
  checked: boolean,
  write: (next: boolean) => void,
) {
  const label = document.createElement('label'),
    input = document.createElement('input');
  label.className = 'vp-check-row';
  input.className = 'vp-check';
  input.type = 'checkbox';
  input.checked = checked;
  input.onchange = () => write(input.checked);
  label.append(input, name);
  host.append(label);
  return input;
}
export type SkillRange = readonly [string, string, number, number, number, number];
export function skillRange(host: HTMLElement, field: SkillRange, n: number, write: (next: number) => void) {
  const [name, unit, min, max, step] = field;
  const label = document.createElement('label'),
    input = document.createElement('input'),
    output = document.createElement('b');
  label.className = 'blade-kit-slider-row';
  input.className = 'vp-range';
  input.type = 'range';
  input.setAttribute('aria-label', name);
  Object.assign(input, { min, max, step, value: n });
  const refresh = (value: number, limit = max, locked = false) => {
    input.disabled = locked;
    input.max = String(limit);
    input.value = String(value);
    output.textContent = locked ? '∞' : input.value + ' ' + unit;
    syncVpRange(input);
  };
  input.oninput = () => {
    refresh(input.valueAsNumber, Number(input.max));
    write(input.valueAsNumber);
  };
  refresh(n);
  label.append(name, input, output);
  host.append(label);
  return refresh;
}
export function skillReset(host: HTMLElement, title: string, reset: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'vp-btn vp-btn--secondary vp-btn--xs';
  button.textContent = 'Restablecer ' + title.toLowerCase();
  button.onclick = reset;
  host.append(button);
}
