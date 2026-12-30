// Shared controls for sword slots. Mount only the selected section, even
// when the climate and debris editors contain many nested controls.
export function skillTabs(
  host: HTMLElement,
  titles: string[],
  draw: (title: string, panel: HTMLElement, refresh: () => void) => void,
) {
  const bar = document.createElement('div'),
    panel = document.createElement('div');
  bar.style.cssText =
    'display:flex;flex-wrap:wrap;gap:4px;margin:12px 0 10px;border-top:1px solid #475571;padding-top:12px';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Ajustes de la habilidad');
  host.append(bar, panel);
  const buttons = titles.map((title) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = title;
    b.style.cssText = 'flex:1;padding:5px 6px;font-size:12px;white-space:nowrap';
    b.onclick = () => show(title);
    bar.append(b);
    return b;
  });
  function show(title: string) {
    buttons.forEach((b, i) => {
      const active = titles[i] === title;
      b.setAttribute('aria-pressed', String(active));
      b.style.background = active ? '#ffcf8a' : '#1d2940';
      b.style.color = active ? '#37230c' : '#dce6fa';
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
  label.style.gridTemplateColumns = '1fr 20px';
  input.type = 'checkbox';
  input.checked = checked;
  input.onchange = () => write(input.checked);
  label.append(name, input);
  host.append(label);
  return input;
}
export type SkillRange = readonly [string, string, number, number, number, number];
export function skillRange(host: HTMLElement, field: SkillRange, n: number, write: (next: number) => void) {
  const [name, unit, min, max, step] = field;
  const label = document.createElement('label'),
    input = document.createElement('input'),
    output = document.createElement('b');
  label.style.gridTemplateColumns = 'minmax(94px,1.3fr) minmax(44px,1fr) 68px';
  input.type = 'range';
  input.setAttribute('aria-label', name);
  Object.assign(input, { min, max, step, value: n });
  output.style.cssText = 'text-align:right;font-variant-numeric:tabular-nums;color:#ffdcaa';
  const refresh = (value: number, limit = max, locked = false) => {
    input.disabled = locked;
    input.max = String(limit);
    input.value = String(value);
    output.textContent = locked ? '∞' : input.value + ' ' + unit;
    label.style.opacity = locked ? '.6' : '1';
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
  button.style.fontSize = '11px';
  button.textContent = 'Restablecer ' + title.toLowerCase();
  button.onclick = reset;
  host.append(button);
}
