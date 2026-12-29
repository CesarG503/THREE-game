import { impactPanel, rockPanel } from './ImpactPanel';
import { RiftItem } from '../items/RiftItem';
import { debrisImpact, makeRift, riftRanges, MAX_RIFT_BODIES } from '../../../server/shared/rift';
export function riftPanel(menu: any, item: Pick<RiftItem, 'rift'>, embedded: true): HTMLElement;
export function riftPanel(menu: any, item: RiftItem): HTMLElement;
export function riftPanel(menu: any, item: Pick<RiftItem, 'rift'>, embedded = false) {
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
  if (embedded) {
    el.replaceChildren(el.querySelector('summary')!, options);
    el.open = true;
  }
  const style = document.createElement('select');
  style.setAttribute('aria-label', 'RIFT · Destrucción');
  style.add(new Option('Destrucción 1 · Clásica', '1'));
  style.add(new Option('Destrucción 2 · Fracturada', '2'));
  style.value = String(item.rift.destruction);
  style.style.cssText =
    'width:100%;border:1px solid #426785;border-radius:6px;background:#102339;color:#9ef4ff;padding:7px';
  const layers = rockPanel(item.rift);
  layers.hidden = item.rift.destruction !== 2;
  const fractured: HTMLElement[] = [];
  style.onchange = () => {
    item.rift.destruction = style.value === '2' ? 2 : 1;
    layers.hidden = item.rift.destruction !== 2;
    fractured.forEach((row) => (row.style.display = item.rift.destruction === 2 ? 'grid' : 'none'));
  };
  options.append(style);
  const fields = {
    scree: 'Restos del terreno · %',
    rockCount: 'Rocas con física',
    rockForce: 'Fuerza de salida · %',
    length: 'Longitud · m',
    width: 'Ancho · m',
    depth: 'Profundidad · m',
    ridgeHeight: 'Altura del surco · m',
    damage: 'Daño',
    walkSlow: 'Reducir marcha · %',
    turnSlow: 'Reducir giro · %',
    aura: 'Aura de manos · %',
    shake: 'Temblor · %',
    shakeRadius: 'Alcance del temblor · m',
    fallDensity: 'Densidad · kg/m³',
    fallBodies: 'Caídas simultáneas',
    fallMinHeight: 'Caída mínima · m',
    fallDamage: 'Daño por caída · %',
    fallMaxDamage: 'Tope por aplastamiento',
    fallStrength: 'Resistencia · kJ',
    cooldown: 'Recarga · s',
    flash: 'Distorsión y destello · %',
    pulse: 'Pulso de onda y color · %',
    lightning: 'Intensidad de rayos · %',
    chips: 'Astillas por pieza',
    impactDamage: 'Daño de escombros · %',
    impactMaxDamage: 'Tope de daño por golpe',
    impactSpeed: 'Velocidad mínima · m/s',
    impactPush: 'Empuje al jugador · %',
    impactMaxPush: 'Tope de empuje · m/s',
    impactInterval: 'Pausa entre golpes · ms',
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
  const group = (name: string, hint: string) => {
    const box = document.createElement('details');
    box.style.cssText = physical.style.cssText;
    box.innerHTML = `<summary style="color:#9cdfff;font-weight:600;cursor:pointer">${name}</summary>
      <div style="display:grid;gap:7px;margin-top:9px"></div><small style="display:block;color:#a7bfd1;margin-top:8px;line-height:1.4">${hint}</small>`;
    return { box, content: box.querySelector('div')! };
  };
  const windup = group(
    'Carga y cámara',
    'Las reducciones solo se aplican mientras mantienes el clic. El temblor disminuye con la distancia a la grieta. Usa 0 % para desactivarlo.',
  );
  const collapse = group(
    'Caída y aplastamiento',
    'La densidad y el volumen determinan el peso. El daño aumenta con la masa y la altura de caída. Aumenta la resistencia para que cueste más romper otra estructura.',
  );
  const structure = group(
    'Construcciones y prefabs',
    'Los restos que siguen apoyados conservan su colisión. Las astillas son visuales y desaparecen solas.',
  );
  const impacts = group(
    'Impactos en jugadores',
    'Cada fragmento solo golpea una vez a cada jugador. La pausa agrupa golpes del mismo lanzamiento. Pon el daño o el empuje a cero para desactivarlo.',
  );
  const sample = document.createElement('div');
  sample.style.cssText = 'background:#143149;border-radius:6px;color:#aff1ec;padding:9px;line-height:1.5';
  impacts.content.append(sample);
  function preview() {
    const cut = makeRift('demo', 'owner', 0, { x: 0, y: 0, z: 0 }, { dx: 1, dz: 0, tilt: 0 }, item.rift)!;
    const hit = debrisImpact(cut, { id: 'demo', victim: 'other', shard: 0, velocity: [1000, 0, 0] }, 0);
    sample.textContent = `A 10 m/s con ${cut.debrisMass} kg · ${hit?.damage ?? 0} de daño · ${(hit ? Math.hypot(hit.impulse.x, hit.impulse.y, hit.impulse.z) : 0).toFixed(1)} m/s de empuje`;
  }
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    const label = document.createElement('label');
    label.style.cssText =
      'display:grid;grid-template-columns:1fr minmax(50px,40%) 25px;align-items:center;gap:6px;';
    const input = document.createElement('input'),
      n = document.createElement('b');
    if (key === 'length') {
      const climate = group(
        'Clima tras el impacto',
        'El centro de la zona coincide con el centro de la grieta.',
      );
      climate.content.append(impactPanel(item.rift, false));
      options.append(layers, climate.box);
    }
    if (['rockCount', 'rockForce', 'scree'].includes(key)) {
      fractured.push(label);
      if (item.rift.destruction !== 2) label.style.display = 'none';
    }
    input.type = key === 'damage' ? 'number' : 'range';
    if (key === 'damage') {
      label.style.gridTemplateColumns = '1fr 40%';
      n.hidden = true;
      input.onchange = () => {
        input.value = String(item.rift.damage);
      };
    }
    if (key === 'depth' || key === 'ridgeHeight' || key === 'fallMinHeight') input.step = '0.1';
    input.min = String(riftRanges[key][0]);
    input.max = String(riftRanges[key][1]);
    input.value = String(item.rift[key]);
    input.style.cssText = 'width:100%;accent-color:#65deef';
    if (key === 'damage')
      input.style.cssText +=
        ';box-sizing:border-box;color:#e1f5ff;border-radius:6px;padding:6px 8px;border:1px solid #42708a;background:#081a29';
    input.setAttribute('aria-label', 'RIFT · ' + fields[key]);
    n.textContent = input.value;
    input.oninput = () => {
      if (!Number.isFinite(input.valueAsNumber)) return;
      item.rift[key] =
        key === 'damage'
          ? Math.min(riftRanges.damage[1], Math.max(0, Math.round(input.valueAsNumber)))
          : input.valueAsNumber;
      n.textContent = input.value;
      preview();
    };
    label.append(fields[key], input, n);
    (key.startsWith('fall')
      ? collapse.content
      : ['shake', 'aura', 'shakeRadius', 'walkSlow', 'turnSlow'].includes(key)
        ? windup.content
        : key === 'chips'
          ? structure.content
          : key.startsWith('impact')
            ? impacts.content
            : key.startsWith('debris')
              ? bodyFields
              : options
    ).append(label);
  }
  const switches = {
    breakProps: 'Romper construcciones',
    chainBreak: 'Destrucción en cadena',
    fallPlayers: 'Aplastar jugadores',
    fallPhysics: 'Caída física de estructuras',
    keepRemnants: 'Conservar secciones en pie',
    structuralGravity: 'Derrumbar al perder el apoyo',
    impactSelf: 'El lanzador también recibe impactos físicos',
    debrisPhysics: 'Activar física de escombros',
    debrisPlayers: 'Colisionar con jugadores',
  };
  function sync() {
    collapse.box.hidden = !item.rift.breakProps || !item.rift.structuralGravity;
    structure.box.hidden = physical.hidden = !item.rift.breakProps;
    impacts.box.hidden = !item.rift.breakProps || !item.rift.debrisPhysics || !item.rift.debrisPlayers;
    preview();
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
    if (k === 'fallPhysics' || k === 'chainBreak' || k === 'fallPlayers') collapse.content.prepend(line);
    else if (k === 'impactSelf') structure.content.append(line);
    else if (k === 'keepRemnants' || k === 'structuralGravity') structure.content.prepend(line);
    else if (k === 'debrisPlayers') bodyFields.prepend(line);
    else if (k === 'debrisPhysics') settings.append(line);
    else options.append(line);
  }
  settings.append(bodyFields);
  options.append(windup.box, structure.box, collapse.box, physical, impacts.box);
  sync();
  if (embedded || !(item instanceof RiftItem)) return el;
  const icon = el.querySelector('img')!;
  icon.ondragstart = (ev) => {
    menu.draggedItem = item;
    ev.dataTransfer?.setData('text/plain', item.id);
  };
  icon.ondragend = () => (menu.draggedItem = null);
  const [equip, reset] = el.querySelectorAll<HTMLButtonElement>(':scope > div > button');
  for (const b of [equip, reset])
    b.style.cssText =
      'border:1px solid #426785;background:#183348;color:#dcfaff;padding:7px;border-radius:6px;cursor:pointer';
  const out = el.querySelector(':scope > output')!;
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
