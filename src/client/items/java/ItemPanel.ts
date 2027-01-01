import { createVpIcon, createVpButton, createVpItemCard } from '@viper/ui-components';
import { armorSlots, groups, itemCatalog, parts, visualEffects, type Entry } from './Catalog';
import type { JavaGear } from './JavaGear';
import { JavaItem } from './JavaItem';

function hint(entry: Entry) {
  if (entry.slot)
    return 'Clic derecho en la casilla o con la pieza en la mano para vestirla. Pulsa su icono en Equipo para quitarla.';
  if (entry.effect && visualEffects.has(entry.effect))
    return (
      (entry.action === 'eat' ? 'Clic derecho para beber.' : 'Clic derecho para lanzar.') +
      ' Esta variante solo tiene animación.'
    );
  if (entry.action === 'eat')
    return (
      'Clic derecho para comer o beber. Cambiar de casilla interrumpe la animación.' +
      (['carrot', 'potato'].includes(entry.id) ? ' Sobre tierra de cultivo, el clic derecho la planta.' : '')
    );
  if (entry.id === 'arrow' || entry.id === 'spectral_arrow')
    return 'Guárdala en la barra y usa el arco para disparar.';
  if (entry.action === 'throw')
    return 'Clic derecho para lanzar.' + (entry.id === 'trident' ? ' Clic izquierdo para golpear.' : '');
  if (entry.action === 'bow')
    return 'Mantén pulsado para tensar y suelta para disparar. En partida necesitas flechas.';
  if (entry.action === 'fish') return 'Apunta al agua y haz clic para lanzar la caña.';
  if (entry.action === 'zoom') return 'Mantén pulsado para acercar la vista.';
  if (entry.action === 'place') return 'Clic derecho sobre un bloque para colocar la pieza.';
  if (entry.kind === 'sword')
    return 'Defensa astral · Clic izquierdo para encadenar cortes y derecho para cubrirte. Ataca durante la guardia para contraatacar. Mayús izquierda para esquivar y Z para lluvia de espadas.';
  if (entry.weapon) return 'Clic izquierdo para atacar.';
  if (entry.action === 'mine') {
    const extra: Record<string, string> = {
      axe: 'Descorteza troncos con clic derecho.',
      hoe: 'Prepara la tierra con clic derecho.',
      shovel: 'Crea caminos con clic derecho.',
      flint_and_steel: 'Clic derecho para encender fuego.',
      brush: 'Clic derecho para limpiar arena o grava sospechosa.',
    };
    return (
      'Mantén el clic izquierdo sobre un bloque para romperlo. ' +
      (extra[entry.kind] ?? extra[entry.id] ?? '')
    );
  }
  if (entry.id === 'bone_meal' || entry.id.endsWith('_seeds'))
    return 'Clic derecho sobre un cultivo o tierra de cultivo.';
  if (['bucket', 'water_bucket', 'lava_bucket', 'powder_snow_bucket'].includes(entry.id))
    return 'Clic derecho para recoger o verter el contenido.';
  if (entry.category === 'Tótems') return 'Sostenlo para sobrevivir a un golpe letal.';
  return 'Equípalo para sostenerlo. Haz clic para levantarlo.';
}
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
export function itemPanel(menu: any) {
  const gear: JavaGear = menu.game.javaGear,
    inv = menu.inventoryManager;
  const root = document.createElement('details');
  root.className = 'vp-lib-section java-items';
  root.innerHTML = `<summary class="vp-lib-summary">Ítems · Minecraft Java Edition</summary>
 <div class="jb-tools"><strong></strong><small>Selecciona para ver sus usos. Doble clic para equipar o arrastra a la barra.</small>
 <div class="ji-armor" role="group" aria-label="Equipo"></div><output aria-live="polite"></output>
 <input class="vp-input" type="search" placeholder="Buscar ítems por nombre o ID…" aria-label="Buscar ítems"></div>
 <div class="jb-categories" role="group" aria-label="Categorías de ítems"></div>
 <div class="vp-lib-grid"></div>`;
  root.querySelector('summary')!.prepend(createVpIcon('package', { size: 16 }));
  const filters = root.querySelector<HTMLElement>('.jb-categories')!,
    grid = root.querySelector<HTMLElement>('.vp-lib-grid')!,
    search = root.querySelector('input')!,
    armor = root.querySelector<HTMLElement>('.ji-armor')!,
    status = root.querySelector('output')!;
  const panel = document.createElement('div');
  panel.className = 'jb-inspector ji-info';
  let entries: Entry[] = [],
    category = 'Todos',
    selected = '',
    count = 1,
    limit = 60;
  const more = createVpButton({
    label: 'Ver más ítems',
    variant: 'secondary',
    size: 'sm',
    onClick: () => {
      limit += 60;
      render();
    },
  });
  more.dataset.more = '';
  root.append(more);
  function updateArmor() {
    root.querySelector('strong')!.textContent = 'Equipo · ' + gear.wear.defense + ' / 20 de defensa';
    armor.replaceChildren();
    for (const slot of armorSlots) {
      const worn = gear.wear.worn.get(slot);
      const label = worn ? 'Quitar ' + worn.name : parts[slot];
      const button = createVpButton({
        title: label,
        ariaLabel: label,
        variant: 'secondary',
        size: 'sm',
        onClick: () => {
          status.textContent = gear.unequip(slot)
            ? 'Pieza devuelta al inventario.'
            : 'Necesitas una casilla vacía.';
        },
      });
      const img = document.createElement('img');
      img.alt = '';
      button.disabled = !worn;
      const art = gear.world.sprites;
      void art.icon(worn?.key ?? 'empty_armor_slot_' + slot).then((url) => (img.src = url));
      button.append(img, parts[slot]);
      armor.append(button);
    }
  }
  function make(entry: Entry) {
    const item = new JavaItem(entry.id);
    item.count = Math.min(item.maxStack, entry.id === selected ? count : 1);
    return item;
  }
  function drag(e: DragEvent, entry: Entry) {
    menu.draggedItem = make(entry);
    e.dataTransfer?.setData('text/plain', entry.id);
  }
  function equip(entry: Entry) {
    const item = make(entry);
    let index = inv.slots.findIndex((i: any) => i?.type === item.type && i.key === item.key);
    if (index < 0) index = inv.slots.indexOf(null);
    const message =
      index < 0
        ? 'Barra llena. Arrastra el ítem a la casilla que quieras reemplazar.'
        : 'Equipado en la casilla ' + (index + 1);
    if (index >= 0) {
      inv.setItem(index, item);
      inv.selectSlot(index);
    }
    const output = panel.querySelector('output') ?? status;
    output.textContent = message;
  }
  function inspect(entry: Entry) {
    if (selected !== entry.id) count = 1;
    selected = entry.id;
    menu.container
      .querySelectorAll('.vp-item-card.is-selected')
      .forEach((el: HTMLElement) => el.classList.remove('is-selected'));
    grid
      .querySelectorAll<HTMLElement>('[data-item]')
      .forEach((card) => card.classList.toggle('is-selected', card.dataset.item === entry.id));
    menu.panelEditor.style.display = 'none';
    menu.panelPlaceholder.style.display = '';
    menu.panelPlaceholder.replaceChildren(panel);
    menu.libraryPanel.scrollTop = 0;
    panel.innerHTML = `<div class="jb-identity"><img alt="" draggable="true"><div><strong></strong><code></code><small></small></div></div><p></p><div class="jb-states"></div>`;
    panel.querySelector('strong')!.textContent = entry.name;
    panel.querySelector('code')!.textContent = 'minecraft:' + entry.id;
    const stats = [entry.category];
    if (entry.defense) stats.push('+' + entry.defense + ' defensa');
    if (entry.uses) stats.push(entry.uses + ' usos');
    if (entry.kind === 'sword') stats.push('Defensa astral');
    else if (entry.tool || (entry.weapon && entry.damage > 1)) stats.push(entry.damage + ' daño');
    if (entry.food) stats.push('+' + entry.food * 2 + ' salud');
    panel.querySelector('small')!.textContent = stats.join(' · ');
    panel.querySelector('p')!.textContent = hint(entry);
    const img = panel.querySelector('img')!;
    void gear.world.sprites.icon(entry.id).then((url) => (img.src = url));
    img.ondragstart = (e) => drag(e, entry);
    img.ondragend = () => (menu.draggedItem = null);
    if (make(entry).maxStack > 1) {
      const label = document.createElement('label');
      label.textContent = 'Cantidad';
      const input = document.createElement('input');
      input.className = 'vp-input';
      input.type = 'number';
      input.min = '1';
      input.max = '64';
      input.value = String(count);
      input.oninput = () => (count = Math.min(64, Math.max(1, Math.trunc(input.valueAsNumber) || 1)));
      input.onchange = () => (input.value = String(count));
      label.append(input);
      panel.querySelector('.jb-states')!.append(label);
    }
    const out = document.createElement('output');
    out.setAttribute('aria-live', 'polite');
    panel.append(
      createVpButton({ label: 'Equipar ítem', variant: 'accent', size: 'sm', onClick: () => equip(entry) }),
      out,
    );
  }
  function render() {
    const q = fold(search.value.trim());
    const matches = entries.filter((e) => fold(e.name + ' minecraft:' + e.id).includes(q));
    const visible = matches.filter((e) => category === 'Todos' || e.category === category);
    filters.replaceChildren();
    for (const name of ['Todos', ...groups]) {
      if (name !== 'Todos' && !entries.some((e) => e.category === name)) continue;
      const n = name === 'Todos' ? matches.length : matches.filter((e) => e.category === name).length;
      const button = createVpButton({
        label: name + ' (' + n + ')',
        variant: name === category ? 'accent' : 'secondary',
        size: 'xs',
        onClick: () => {
          category = name;
          limit = 60;
          render();
        },
      });
      button.setAttribute('aria-pressed', String(name === category));
      filters.append(button);
    }
    more.hidden = visible.length <= limit;
    grid.replaceChildren();
    if (!visible.length) grid.textContent = 'Sin resultados';
    for (const entry of visible.slice(0, limit)) {
      const card = createVpItemCard({
        label: entry.name,
        title: 'minecraft:' + entry.id,
        showSwatch: false,
        draggable: true,
        selected: selected === entry.id,
        onClick: () => inspect(entry),
      });
      card.dataset.item = entry.id;
      card.setAttribute('aria-label', entry.name);
      card.ondblclick = () => equip(entry);
      card.ondragstart = (e) => drag(e, entry);
      card.ondragend = () => (menu.draggedItem = null);
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.className = 'vp-item-card-img';
      card.prepend(img);
      grid.append(card);
      void gear.world.sprites.icon(entry.id).then((url) => (img.src = url));
    }
  }
  function refresh() {
    if (!root.open) return;
    entries = itemCatalog(gear.world.models.resources);
    if (!entries.some((e) => e.category === category)) category = 'Todos';
    updateArmor();
    render();
    const active = entries.find((e) => e.id === selected);
    if (panel.isConnected) {
      if (active) inspect(active);
      else panel.remove();
    }
  }
  search.oninput = () => {
    limit = 60;
    category = 'Todos';
    render();
  };
  root.ontoggle = refresh;
  const options = { signal: menu.game.inputEvents.signal };
  gear.addEventListener(
    'armor',
    () => {
      if (root.open) updateArmor();
    },
    options,
  );
  gear.world.events.addEventListener('change', refresh, options);
  return root;
}
