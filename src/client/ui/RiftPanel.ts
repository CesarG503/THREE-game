import { RiftItem } from '../items/RiftItem';
import { riftRanges, MAX_RIFT_BODIES } from '../../../server/shared/rift';
export function riftPanel(menu: any, item: RiftItem) {
  const el = document.createElement('details');
  el.style.cssText =
    'color:#cae9ff;background:linear-gradient(130deg,#11182a,#102f43);border:1px solid #396279;border-radius:9px;padding:12px;margin:0 0 10px;font-size:13px';
  el.innerHTML = `<summary style="cursor:pointer;font-weight:bold;letter-spacing:1px;color:#89f6ff">Magia · RIFT</summary>
    <div style="display:flex;gap:10px;align-items:center;padding-top:10px"><img draggable="true" width="56" alt="RIFT" src="/assets/rift.svg" style="cursor:grab">
    <div><b>Fractura</b><br>Mantén el clic para abrir el cielo. Sube o baja la mira para inclinar los bordes. Suelta para fracturar el suelo o cancela con clic derecho.</div></div>
    <section style="margin:12px 0;display:grid;gap:7px"></section>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button>Equipar</button><button>Restaurar terreno</button></div>
    <p style="line-height:1.4;color:#a6c4d7;margin:9px 0 0">Arrastra el icono a una casilla. Para Play, cópialo al inventario inicial del rol. Se conservan las últimas 10 grietas de la sala hasta reiniciar.</p>
    <output aria-live="polite"></output>`;
  const options = el.querySelector('section')!;
  const fields = {
    length: 'Longitud · m',
    width: 'Ancho · m',
    depth: 'Profundidad · m',
    damage: 'Daño',
    cooldown: 'Recarga · s',
    flash: 'Distorsión y destello · %',
    pulse: 'Pulso de onda y color · %',
    lightning: 'Intensidad de rayos · %',
    debrisCount: 'Máx. de fragmentos',
    debrisLife: 'Duración · s',
    debrisSize: 'Tamaño · %',
    debrisForce: 'Impulso · %',
    debrisMass: 'Masa por pieza · kg',
    debrisBounce: 'Rebote · %',
    debrisFriction: 'Fricción · %',
  };
  const physical = document.createElement('details');
  physical.style.cssText = 'border:1px solid #32516c;border-radius:8px;padding:9px;background:#091826';
  physical.innerHTML =
    '<summary style="color:#9cdfff;font-weight:600;cursor:pointer">Escombros físicos</summary><div style="display:grid;gap:7px;margin-top:9px"></div><small style="color:#a7bfd1;display:block;margin-top:8px">Hasta ' +
    MAX_RIFT_BODIES +
    ' cuerpos por sala. Cuando se alcanza el límite, los siguientes fragmentos son visuales.</small>';
  const settings = physical.querySelector('div')!;
  const bodyFields = document.createElement('fieldset');
  bodyFields.style.cssText = 'display:grid;gap:7px;border:none;padding:0;margin:0;min-width:0';
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    const label = document.createElement('label');
    label.style.cssText =
      'display:grid;grid-template-columns:1fr minmax(50px,40%) 25px;align-items:center;gap:6px;';
    const input = document.createElement('input'),
      n = document.createElement('b');
    input.type = 'range';
    input.min = String(riftRanges[key][0]);
    input.max = String(riftRanges[key][1]);
    input.value = String(item.rift[key]);
    input.style.cssText = 'width:100%;accent-color:#65deef';
    input.setAttribute('aria-label', 'RIFT · ' + fields[key]);
    n.textContent = input.value;
    input.oninput = () => {
      item.rift[key] = input.valueAsNumber;
      n.textContent = input.value;
    };
    label.append(fields[key], input, n);
    (key.startsWith('debris') ? bodyFields : options).append(label);
  }
  const switches = {
    cascade: 'Río y cascada',
    breakProps: 'Romper construcciones y derribar piezas sin apoyo',
    debrisPhysics: 'Activar física de escombros',
    debrisPlayers: 'Colisionar con jugadores',
  };
  function sync() {
    physical.hidden = !item.rift.breakProps;
    bodyFields.disabled = !item.rift.debrisPhysics;
    bodyFields.style.opacity = bodyFields.disabled ? '.5' : '1';
  }
  for (const k of Object.keys(switches) as (keyof typeof switches)[]) {
    const line = document.createElement('label'),
      input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = item.rift[k];
    input.onchange = () => {
      item.rift[k] = input.checked;
      sync();
    };
    input.style.accentColor = '#65deef';
    line.append(input, ' ' + switches[k]);
    if (k === 'debrisPlayers') bodyFields.prepend(line);
    else if (k === 'debrisPhysics') settings.append(line);
    else options.append(line);
  }
  settings.append(bodyFields);
  options.append(physical);
  sync();
  const icon = el.querySelector('img')!;
  icon.ondragstart = (ev) => {
    menu.draggedItem = item;
    ev.dataTransfer?.setData('text/plain', item.id);
  };
  icon.ondragend = () => (menu.draggedItem = null);
  const [equip, reset] = el.querySelectorAll('button');
  for (const b of [equip, reset])
    b.style.cssText =
      'border:1px solid #426785;background:#183348;color:#dcfaff;padding:7px;border-radius:6px;cursor:pointer';
  const out = el.querySelector('output')!;
  equip.onclick = () => {
    const inv = menu.game.inventoryManager;
    let idx = inv.slots.findIndex((s: any) => s?.id === item.id);
    if (idx < 0) idx = inv.capacity >= 5 && !inv.slots[4] ? 4 : inv.slots.indexOf(null);
    if (idx < 0) {
      out.textContent = 'Elige una casilla arrastrando el icono.';
      return;
    }
    inv.setItem(idx, item.clone());
    inv.selectSlot(idx);
    out.textContent = 'RIFT equipada en la casilla ' + (idx + 1);
  };
  reset.onclick = () => {
    menu.game.rifts.restore();
    out.textContent = 'Grietas restauradas.';
  };
  return el;
}
