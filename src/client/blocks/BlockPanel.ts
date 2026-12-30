import { createVpIcon, createVpItemCard } from '@viper/ui-components';
import { MapObjectItem } from '../items/MapObjectItem';
import { blockType, defaults, dimensions, palette, permeable, shortId, type State } from './Catalog';
import { category, choices, labels as propertyLabels } from './BlockTypes';
import { blocks, tintFor } from './BlockWorld';
import { resource } from './Resources';
import { thumbnail } from './Geometry';

type Entry = { id: string; label: string; group: string };
const builtins = palette.map(([id, label]) => ({ id: 'minecraft:' + id, label, group: category(id) }));
const initialPage = builtins.length + 12;
const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
export function blockPanel(menu: any) {
  const root = document.createElement('details');
  root.className = 'vp-lib-section java-blocks';
  root.innerHTML = `<summary class="vp-lib-summary">Bloques · Minecraft Java Edition</summary>
    <div class="jb-tools">
      <strong data-pack></strong>
      <button type="button" class="vp-btn vp-btn--secondary vp-btn--sm" data-zip>Importar ZIP</button>
      <button type="button" class="vp-btn vp-btn--secondary vp-btn--sm" data-dir>Carpeta</button>
      <button type="button" class="vp-btn vp-btn--ghost vp-btn--sm" data-reset>Restaurar</button>
      <input type="file" hidden accept=".zip" aria-label="Pack ZIP">
      <input type="file" hidden webkitdirectory multiple aria-label="Carpeta de recursos">
      <small>El pack se guarda en este navegador. Los mapas conservan los identificadores de los bloques.</small>
      <output aria-live="polite"></output>
      <input class="vp-input" type="search" placeholder="Buscar por nombre o ID…" aria-label="Buscar bloques">
    </div><div class="jb-categories" role="group" aria-label="Categorías de bloques"></div>
    <div class="vp-lib-grid"></div>
    <button type="button" class="vp-btn vp-btn--secondary vp-btn--sm" data-more>Ver más bloques</button>`;
  root.querySelector('summary')!.prepend(createVpIcon('widget', { size: 16 }));
  const grid = root.querySelector<HTMLElement>('.vp-lib-grid')!;
  const filters = root.querySelector<HTMLElement>('.jb-categories')!;
  const status = root.querySelector('output')!;
  const [zip, dir, search] = Array.from(root.querySelectorAll('input')) as [
    HTMLInputElement,
    HTMLInputElement,
    HTMLInputElement,
  ];
  const more = root.querySelector<HTMLButtonElement>('[data-more]')!;
  const panel = document.createElement('div');
  panel.className = 'jb-inspector';
  let entries: Entry[] = [],
    pageSize = initialPage,
    group = 'Todos',
    traversable = false,
    selected: Entry | undefined,
    state: State = {},
    tint = '',
    version = 0;
  let world: ReturnType<typeof blocks>;
  const inventory = menu.inventoryManager;
  function item(entry: Entry) {
    const it = new MapObjectItem(entry.id, entry.label, blockType, '', 0xffffff, dimensions(entry.id));
    it.logicProperties = {
      blockId: entry.id,
      blockState: entry === selected ? { ...state } : {},
      blockTint: entry === selected ? tint : tintFor(entry.id),
      isTraversable: entry === selected ? traversable : permeable(entry.id),
    };
    const card = Array.from(grid.querySelectorAll<HTMLElement>('[data-block]')).find(
      (c) => c.dataset.block === entry.id,
    );
    const icon = entry === selected ? panel.querySelector('img')?.src : card?.querySelector('img')?.src;
    if (icon) it.iconPath = icon;
    return it;
  }
  function equip(entry: Entry) {
    const slot = inventory.slots.findIndex((s: any) => s?.id === entry.id);
    const i = slot < 0 ? inventory.slots.indexOf(null) : slot;
    const result =
      i < 0 ? 'Arrastra el bloque a una casilla para reemplazarla.' : 'Equipado en la casilla ' + (i + 1);
    if (i >= 0) {
      inventory.setItem(i, item(entry));
      inventory.selectSlot(i);
    }
    panel.querySelector('output')!.textContent = result;
  }
  async function inspect(entry: Entry) {
    if (selected?.id !== entry.id) {
      state = {};
      tint = tintFor(entry.id);
      traversable = permeable(entry.id);
    }
    selected = entry;
    menu.container
      .querySelectorAll('.vp-item-card.is-selected')
      .forEach((c: HTMLElement) => c.classList.remove('is-selected'));
    for (const c of grid.querySelectorAll<HTMLElement>('[data-block]'))
      c.classList.toggle('is-selected', c.dataset.block === entry.id);
    menu.panelEditor.style.display = 'none';
    menu.panelPlaceholder.style.display = '';
    menu.panelPlaceholder.replaceChildren(panel);
    menu.libraryPanel.scrollTop = 0;
    const size = dimensions(entry.id);
    panel.innerHTML = `<img alt="" draggable="true"><strong></strong><code></code>
      <small>${size.x} × ${size.y} × ${size.z} · R para girar</small>
      <div class="jb-states"></div>
      <label class="vp-check-row"><input type="checkbox" class="vp-check"> Ajustar a cuadrícula</label>
      <label class="vp-check-row"><input type="checkbox" class="vp-check" data-pass> Atravesable</label>
      <button type="button" class="vp-btn vp-btn--accent vp-btn--sm">Equipar bloque</button>
      <output aria-live="polite"></output>`;
    panel.querySelector('strong')!.textContent = entry.label;
    panel.querySelector('code')!.textContent = entry.id;
    const snap = panel.querySelector('input')!;
    const pass = panel.querySelector<HTMLInputElement>('[data-pass]')!;
    pass.checked = traversable;
    pass.disabled = permeable(entry.id);
    pass.onchange = () => {
      traversable = pass.checked;
    };
    snap.checked = menu.game.placementManager.snapToGrid;
    snap.onchange = () => {
      menu.game.placementManager.snapToGrid = snap.checked;
      const original = document.getElementById('chk-snap-grid') as HTMLInputElement | null;
      if (original) original.checked = snap.checked;
    };
    panel.querySelector('button')!.onclick = () => equip(entry);
    const preview = panel.querySelector('img')!;
    preview.ondragstart = (e) => drag(e, entry);
    preview.ondragend = () => (menu.draggedItem = null);
    const controls = panel.querySelector('.jb-states')!;
    const models = world.models;
    async function update() {
      const revision = ++version;
      try {
        const shape = await models.get(entry.id, state);
        if (revision !== version) return;
        preview.src = thumbnail(shape, tint);
        if (shape.faces.some((f) => f.tint) && !controls.querySelector('[type=color]')) {
          const label = document.createElement('label');
          label.textContent = 'Tinte de bioma';
          const input = document.createElement('input');
          input.type = 'color';
          input.className = 'vp-color';
          input.value = tint;
          input.oninput = () => {
            tint = input.value;
            preview.src = thumbnail(shape, tint);
          };
          label.append(input);
          controls.append(label);
        }
      } catch {
        if (revision === version) panel.querySelector('output')!.textContent = 'No se pudo leer este modelo.';
      }
    }
    void update();
    const def = await models.resources.json(resource(entry.id, 'blockstates'));
    if (!panel.contains(controls)) return;
    const options = new Map<string, Set<string>>();
    for (const key of Object.keys(def?.variants || {}))
      for (const part of key.split(',')) {
        const [k, v] = part.split('=');
        if (!k || !v || !/^\w+$/.test(k) || ['part', '__proto__', 'constructor', 'prototype'].includes(k))
          continue;
        if (!options.has(k)) options.set(k, new Set());
        options.get(k)!.add(v);
      }
    const id = shortId(entry.id);
    if (id === 'oak_door' || id === 'oak_trapdoor') options.set('open', new Set(['false', 'true']));
    if (id === 'oak_door') options.delete('half');
    if (id === 'oak_stairs') options.set('half', new Set(['bottom', 'top']));
    if (id === 'snow') options.set('layers', new Set(['1', '2', '3', '4', '5', '6', '7', '8']));
    for (const [key, values] of Object.entries(choices[id] || {}))
      if (!options.has(key)) options.set(key, new Set(values));
    const labels: State = {
      ...propertyLabels,
      open: 'Apertura',
      half: 'Mitad',
      type: 'Posición',
      top: 'Superior',
      bottom: 'Inferior',
      true: 'Sí',
      false: 'No',
      layers: 'Capas',
      snowy: 'Con nieve',
      facing: 'Orientación',
    };
    for (const [key, values] of options) {
      if (values.size < 2) continue;
      const label = document.createElement('label'),
        select = document.createElement('select');
      select.className = 'vp-select';
      label.textContent = id === 'oak_stairs' && key === 'shape' ? 'Forma' : labels[key] || key;
      for (const v of values) select.add(new Option(labels[v] || v, v));
      select.value = state[key] ?? defaults(id)[key] ?? select.value;
      if (select.selectedIndex < 0) select.selectedIndex = 0;
      state[key] = select.value;
      select.onchange = () => {
        state[key] = select.value;
        void update();
      };
      label.append(select);
      controls.append(label);
    }
    if (options.size) void update();
  }
  function drag(e: DragEvent, entry: Entry) {
    menu.draggedItem = item(entry);
    e.dataTransfer?.setData('text/plain', 'item');
  }
  function render() {
    const q = normalize(search.value.trim());
    const matches = entries.filter((e) => normalize(e.label + ' ' + e.id).includes(q));
    const list = matches.filter((e) => group === 'Todos' || e.group === group);
    for (const button of filters.querySelectorAll('button')) {
      const name = button.dataset.group!;
      const count = name === 'Todos' ? matches.length : matches.filter((e) => e.group === name).length;
      button.textContent = name + ' (' + count + ')';
      button.setAttribute('aria-pressed', String(group === name));
      button.className = 'vp-btn vp-btn--xs vp-btn--' + (group === name ? 'accent' : 'secondary');
    }
    more.hidden = list.length <= pageSize;
    grid.replaceChildren();
    if (!list.length) grid.textContent = 'Sin resultados';
    for (const entry of list.slice(0, pageSize)) {
      const card = createVpItemCard({
        label: entry.label,
        title: entry.id,
        color: 0x77ba84,
        showSwatch: false,
        draggable: true,
        selected: entry === selected,
        onClick: () => void inspect(entry),
      });
      card.setAttribute('aria-label', entry.label);
      card.dataset.block = entry.id;
      const image = document.createElement('img');
      image.className = 'vp-item-card-img';
      image.alt = '';
      image.draggable = false;
      card.prepend(image);
      card.ondblclick = () => equip(entry);
      card.ondragstart = (e) => drag(e, entry);
      card.ondragend = () => (menu.draggedItem = null);
      grid.append(card);
      void world.models
        .get(entry.id)
        .then((shape) => {
          if (grid.contains(card)) image.src = thumbnail(shape, tintFor(entry.id));
        })
        .catch(() => (card.title = 'Modelo no disponible'));
    }
  }
  function refresh() {
    const { resources } = world.models;
    const ids = new Set(builtins.map((e) => e.id));
    entries = [
      ...builtins,
      ...resources.extraIds
        .filter((id) => !ids.has(id))
        .map((id) => ({ id, label: id.split(':')[1]!.replaceAll('_', ' '), group: 'Del pack' })),
    ];
    const groups = new Set(['Todos', ...entries.map((e) => e.group)]);
    if (!groups.has(group)) group = 'Todos';
    filters.replaceChildren();
    for (const name of groups) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.group = name;
      button.onclick = () => {
        group = name;
        pageSize = initialPage;
        render();
      };
      filters.append(button);
    }
    root.querySelector('[data-pack]')!.textContent = resources.name + ' · ' + entries.length + ' piezas';
    render();
    if (selected && panel.isConnected) {
      const replacement = entries.find((e) => e.id === selected!.id);
      if (replacement) void inspect(replacement);
      else {
        selected = undefined;
        menu.panelPlaceholder.textContent = 'Selecciona un elemento para editar';
      }
    }
    for (const it of inventory.slots)
      if (it?.type === blockType) {
        const props = it.logicProperties;
        world.models
          .get(props.blockId, props.blockState)
          .then((shape) => {
            it.iconPath = thumbnail(shape, props.blockTint || tintFor(props.blockId));
            inventory.updateUI();
          })
          .catch(() => {});
      }
  }
  async function install(files: File[]) {
    const buttons = root.querySelectorAll('button');
    buttons.forEach((b) => (b.disabled = true));
    status.textContent = 'Leyendo recursos…';
    const previous = world.models;
    try {
      search.value = '';
      group = 'Todos';
      await world.install(files);
      status.textContent = files.length
        ? 'Pack aplicado. Los recursos faltantes usan Simplista.'
        : 'Pack original restaurado.';
    } catch (e) {
      status.textContent =
        previous === world.models
          ? 'No se pudo abrir el pack. ' + (e as Error).message
          : 'Pack aplicado solo en esta sesión.';
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  }
  root.querySelector<HTMLButtonElement>('[data-zip]')!.onclick = () => zip.click();
  root.querySelector<HTMLButtonElement>('[data-dir]')!.onclick = () => dir.click();
  root.querySelector<HTMLButtonElement>('[data-reset]')!.onclick = () => void install([]);
  for (const input of [zip, dir])
    input.onchange = () => {
      if (input.files?.length) void install(Array.from(input.files));
      input.value = '';
    };
  search.oninput = () => {
    pageSize = initialPage;
    render();
  };
  more.onclick = () => {
    pageSize += 48;
    render();
  };
  root.ontoggle = () => {
    if (root.open && !world) {
      world = blocks(menu.game.sceneManager.scene);
      world.events.addEventListener('change', refresh);
      refresh();
    }
    if (!root.open && panel.parentElement === menu.panelPlaceholder) {
      menu.panelPlaceholder.textContent = 'Selecciona un elemento para editar';
      if (menu.selectedItem) {
        menu.panelPlaceholder.style.display = 'none';
        menu.panelEditor.style.display = 'flex';
      }
    }
  };
  return root;
}
