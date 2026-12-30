import { heads, solidId, flora, tallPlant } from './Families';
import { extraBlocks, passThrough, choices } from './BlockTypes';
import { specialModel } from './SpecialModels';
export const blockType = 'java_block';
export const palette = [
  ['stone', 'Piedra'],
  ['dirt', 'Tierra'],
  ['grass_block', 'Césped'],
  ['cobblestone', 'Roca'],
  ['stone_bricks', 'Ladrillos de piedra'],
  ['bricks', 'Ladrillos'],
  ['sand', 'Arena'],
  ['gravel', 'Grava'],
  ['oak_planks', 'Tablas de roble'],
  ['oak_log', 'Tronco de roble'],
  ['oak_leaves', 'Hojas de roble'],
  ['bookshelf', 'Librería'],
  ['crafting_table', 'Mesa de trabajo'],
  ['glass', 'Cristal'],
  ['iron_block', 'Hierro'],
  ['gold_block', 'Oro'],
  ['diamond_ore', 'Mineral de diamante'],
  ['obsidian', 'Obsidiana'],
  ['glowstone', 'Piedra luminosa'],
  ['white_wool', 'Lana blanca'],
  ['oak_stairs', 'Escalera'],
  ['oak_slab', 'Losa'],
  ['oak_fence', 'Valla'],
  ['cobblestone_wall', 'Muro'],
  ['glass_pane', 'Panel de cristal'],
  ['iron_bars', 'Barrotes'],
  ['oak_door', 'Puerta'],
  ['oak_trapdoor', 'Trampilla'],
  ['red_bed', 'Cama roja'],
  ['red_carpet', 'Alfombra'],
  ['snow', 'Nieve'],
  ['torch', 'Antorcha'],
  ['rail', 'Raíl'],
  ['cactus', 'Cactus'],
  ['short_grass', 'Hierba'],
  ['fern', 'Helecho'],
  ['poppy', 'Amapola'],
  ['dandelion', 'Diente de león'],
  ['water', 'Agua'],
  ['lava', 'Lava'],
  ['fire', 'Fuego'],
  ...extraBlocks,
  ...heads,
] as const;
export type State = Record<string, string>;
export type XYZ = [number, number, number];
export const directions = {
  east: [1, 0, 0],
  west: [-1, 0, 0],
  up: [0, 1, 0],
  down: [0, -1, 0],
  north: [0, 0, -1],
  south: [0, 0, 1],
} satisfies Record<string, XYZ>;
export type Side = keyof typeof directions;
export const sides = Object.keys(directions) as Side[];
export const horizontal = ['north', 'east', 'south', 'west'] as const;
export const shortId = (id: string) => id.replace(/^minecraft:/, '');
export function dimensions(id: string) {
  return {
    x: 1,
    y:
      id.endsWith('_door') ||
      tallPlant(shortId(id)) ||
      ['small_dripleaf', 'armor_stand'].includes(shortId(id))
        ? 2
        : 1,
    z: id.endsWith('_bed') ? 2 : 1,
  };
}
export function permeable(id: string) {
  return (
    passThrough.has(shortId(id)) ||
    flora(shortId(id)) ||
    ['sculk_vein', 'soul_fire', 'nether_portal', 'frogspawn', 'redstone_wire', 'glow_item_frame'].includes(
      shortId(id),
    ) ||
    /_(sign|button|torch|rail)$/.test(id) ||
    ['water', 'lava', 'fire', 'short_grass', 'fern', 'poppy', 'dandelion', 'torch', 'rail'].includes(
      shortId(id),
    )
  );
}
export function connecting(id: string) {
  return /(_fence|_wall|_pane|iron_bars)$/.test(id);
}
export function defaults(id: string): State {
  const state: State = {
    snowy: 'false',
    axis: 'y',
    half: 'bottom',
    type: 'bottom',
    facing: 'north',
    shape: 'straight',
    waterlogged: 'false',
    open: 'false',
    powered: 'false',
    hinge: 'left',
    persistent: 'true',
    distance: '1',
    up: 'true',
    layers: '1',
    part: 'foot',
    occupied: 'false',
    lit: 'true',
    level: '0',
  };
  if (id.endsWith('_door')) state.half = 'lower';
  if (id === 'vine' || id === 'glow_lichen') state.up = 'false';
  if (id.endsWith('rail')) state.shape = 'north_south';
  for (const [key, values] of Object.entries(choices[id] || {})) state[key] = values[0]!;
  for (const side of horizontal) state[side] = id.endsWith('_wall') ? 'none' : 'false';
  return state;
}
type Face = { texture: string; uv?: number[]; tintindex?: number; cullface?: Side; rotation?: number };
export type Element = { from: XYZ; to: XYZ; faces: Partial<Record<Side, Face>>; rotation?: any };
export type TextureRef = string | { sprite: string; force_translucent?: boolean };
export type Model = { textures?: Record<string, TextureRef>; elements?: Element[]; parent?: string };
export function box(from: XYZ, to: XYZ, texture: string, top = texture, bottom = top, tint = false): Element {
  const faces: Element['faces'] = {};
  for (const side of sides) {
    const axis = directions[side].findIndex((n) => n !== 0);
    const boundary = directions[side][axis] === 1 ? to[axis] === 16 : from[axis] === 0;
    faces[side] = {
      texture: side === 'up' ? top : side === 'down' ? bottom : texture,
      tintindex: tint ? 0 : undefined,
      cullface: boundary ? side : undefined,
    };
  }
  return { from, to, faces };
}
export function cross(texture: string, tint: boolean) {
  return [-45, 45].map((angle) => {
    const face = { texture, tintindex: tint ? 0 : undefined };
    return {
      from: [0, 0, 8],
      to: [16, 16, 8],
      faces: { north: face, south: face },
      rotation: { angle, axis: 'y', origin: [8, 8, 8], rescale: true },
    } as Element;
  });
}
function rails(state: State, texture: string, kind: string) {
  const pane = kind === 'pane',
    wall = kind === 'wall',
    r = pane ? 1 : wall ? 4 : 2;
  const parts = [box([8 - r, 0, 8 - r], [8 + r, 16, 8 + r], texture)];
  const halfWidth = pane ? 1 : wall ? 3 : 1;
  for (const side of horizontal) {
    if (!['true', 'low', 'tall'].includes(state[side]!)) continue;
    const [x, , z] = directions[side];
    for (const [bottom, top] of (pane || wall
      ? [[0, pane || state[side] === 'tall' ? 16 : 14]]
      : [
          [6, 9],
          [12, 15],
        ]) as [number, number][]) {
      parts.push(
        box(
          [x < 0 ? 0 : x > 0 ? 8 + r : 8 - halfWidth, bottom, z < 0 ? 0 : z > 0 ? 8 + r : 8 - halfWidth],
          [x < 0 ? 8 - r : x > 0 ? 16 : 8 + halfWidth, top, z < 0 ? 8 - r : z > 0 ? 16 : 8 + halfWidth],
          texture,
        ),
      );
    }
  }
  return parts;
}

// Templates for resource packs which rely on the game's built-in parent models.
export function template(name: string, state: State, bedSkin = false): Model {
  const id = shortId(name)
    .replace(/^block\//, '')
    .replace(/^waxed_(?=.*copper)/, '');
  const tex = 'block/' + id;
  const special = specialModel(id, state, box, cross);
  if (special) return { elements: special };
  const cube = (side: string, top = side, bottom = top, tint = false) =>
    box([0, 0, 0], [16, 16, 16], side, top, bottom, tint);
  let elements: Element[];
  if (id === 'cube_all') elements = [cube('#all')];
  else if (id === 'cube') {
    const shape = cube('#all');
    for (const side of sides) shape.faces[side]!.texture = '#' + side;
    elements = [shape];
  } else if (id === 'cube_bottom_top') elements = [cube('#side', '#top', '#bottom')];
  else if (id === 'cube_column' || id === 'cube_column_horizontal') elements = [cube('#side', '#end')];
  else if (id === 'cube_top') elements = [cube('#side', '#top', '#side')];
  else if (id === 'orientable' || id === 'orientable_with_bottom') {
    const shape = cube('#side', '#top', id === 'orientable' ? '#top' : '#bottom');
    shape.faces.north!.texture = '#front';
    elements = [shape];
  } else if (id === 'grass_block_snow')
    elements = [cube('block/grass_block_snow', 'block/snow', 'block/dirt')];
  else if (id === 'grass_block' && state.snowy === 'true')
    elements = [cube('block/grass_block_snow', 'block/snow', 'block/dirt')];
  else if (id === 'sandstone' || id === 'red_sandstone')
    elements = [cube(tex, tex + '_top', tex + '_bottom')];
  else if (id === 'grass_block') {
    const base = cube(tex + '_side', tex + '_top', 'block/dirt');
    base.faces.up!.tintindex = 0;
    const overlay = cube(tex + '_side_overlay', tex + '_top', tex + '_top', true);
    delete overlay.faces.up;
    delete overlay.faces.down;
    elements = [base, overlay];
  } else if (id.endsWith('_log')) elements = [cube(tex, tex + '_top')];
  else if (id.endsWith('_leaves') || id === 'leaves') {
    const leaves = id === 'leaves' ? '#all' : tex;
    elements = [cube(leaves, leaves, leaves, true)];
  } else if (id === 'bookshelf' || id === 'crafting_table') {
    const shape = cube(
      id === 'bookshelf' ? tex : tex + '_side',
      id === 'bookshelf' ? 'block/oak_planks' : tex + '_top',
      'block/oak_planks',
    );
    if (id === 'crafting_table') shape.faces.north!.texture = tex + '_front';
    elements = [shape];
  } else if (['cross', 'tinted_cross', 'short_grass', 'fern', 'poppy', 'dandelion', 'fire'].includes(id)) {
    elements = cross(
      id.endsWith('cross') ? '#cross' : id === 'fire' ? 'block/fire_0' : tex,
      ['short_grass', 'fern', 'tinted_cross'].includes(id),
    );
  } else if (id === 'torch' || id === 'template_torch') {
    const torch = box([7, 0, 7], [9, 10, 9], id === 'torch' ? tex : '#torch');
    torch.faces.up!.uv = [7, 6, 9, 8];
    elements = [torch];
  } else if (id === 'water' || id === 'lava')
    elements = [
      box(
        [0, 0, 0],
        [16, 15 - 2 * (Math.abs(Number(state.level) || 0) % 8), 16],
        tex + '_still',
        tex + '_still',
        tex + '_still',
        id === 'water',
      ),
    ];
  else if (id === 'cactus')
    elements = [box([1, 0, 1], [15, 16, 15], tex + '_side', tex + '_top', tex + '_bottom')];
  else if (id === 'rail')
    elements = [
      { from: [0, 0.1, 0], to: [16, 0.1, 16], faces: { up: { texture: tex }, down: { texture: tex } } },
    ];
  else if (id.endsWith('_slab') || id === 'slab' || id === 'slab_top') {
    if (state.type === 'double' && id.endsWith('_slab')) return { elements: [cube(materialFor(id))] };
    const upper = id === 'slab_top' || state.type === 'top';
    elements = [
      id.startsWith('slab')
        ? box([0, upper ? 8 : 0, 0], [16, upper ? 16 : 8, 16], '#side', '#top', '#bottom')
        : box([0, upper ? 8 : 0, 0], [16, upper ? 16 : 8, 16], materialFor(id)),
    ];
  } else if (id === 'stairs' || id.endsWith('_stairs')) {
    const upper = state.half === 'top';
    const mat = id === 'stairs' ? '#side' : materialFor(id);
    const step = (a: XYZ, b: XYZ) =>
      box(a, b, mat, id === 'stairs' ? '#top' : mat, id === 'stairs' ? '#bottom' : mat);
    const shape = state.shape || 'straight',
      left = shape.endsWith('_left');
    const lower = upper ? 0 : 8;
    elements = [step([0, upper ? 8 : 0, 0], [16, upper ? 16 : 8, 16])];
    if (!shape.startsWith('outer')) elements.push(step([8, lower, 0], [16, lower + 8, 16]));
    if (shape.startsWith('outer') || shape.startsWith('inner')) {
      const x = shape.startsWith('outer') ? 8 : 0,
        z = left ? 0 : 8;
      elements.push(step([x, lower, z], [x + 8, lower + 8, z + 8]));
    }
    for (const piece of elements.slice(1)) delete piece.faces[upper ? 'up' : 'down'];
  } else if (id === 'fence_post') elements = [box([6, 0, 6], [10, 16, 10], '#texture')];
  else if (id === 'fence_side')
    elements = [box([7, 6, 0], [9, 9, 6], '#texture'), box([7, 12, 0], [9, 15, 6], '#texture')];
  else if (connecting(id)) {
    const pane = id.endsWith('_pane') || id === 'iron_bars';
    elements = rails(
      state,
      pane
        ? tex.replace('_pane', '')
        : id.endsWith('_wall')
          ? materialFor(id)
          : id === 'nether_brick_fence'
            ? 'block/nether_bricks'
            : tex.replace('_fence', '_planks'),
      pane ? 'pane' : id.endsWith('_wall') ? 'wall' : 'fence',
    );
  } else if (id.endsWith('_door'))
    elements = [box([0, 0, 0], [3, 16, 16], tex + (state.half === 'upper' ? '_top' : '_bottom'))];
  else if (id.endsWith('_trapdoor')) {
    const y = state.half === 'top' ? 13 : 0;
    elements = [
      state.open === 'true' ? box([0, 0, 13], [16, 16, 16], tex) : box([0, y, 0], [16, y + 3, 16], tex),
    ];
  } else if (id.endsWith('_bed')) {
    const head = state.part === 'head';
    const mat = bedSkin ? 'entity/bed/' + id.slice(0, -4) : tex.replace('_bed', '_wool');
    const mattress = box([0, 3, 0], [16, 9, 16], mat);
    if (bedSkin) {
      const v = head ? 0 : 22;
      mattress.faces.up!.uv = [1.5, (v + 6) / 4, 5.5, (v + 22) / 4];
      mattress.faces.west!.uv = [0, (v + 6) / 4, 1.5, (v + 22) / 4];
      mattress.faces.east!.uv = [5.5, (v + 6) / 4, 7, (v + 22) / 4];
      mattress.faces.north!.uv = mattressEdge(v);
      mattress.faces.south!.uv = mattressEdge(v);
    }
    elements = [
      mattress,
      ...[0, 13].map((x) => box([x, 0, head ? 0 : 13], [x + 3, 3, head ? 3 : 16], 'block/oak_planks')),
    ];
    if (head && !bedSkin) elements.push(box([1, 9, 1], [15, 10, 7], 'block/white_wool'));
  } else if (id === 'snow' || id.endsWith('_carpet') || id === 'carpet')
    elements = [
      box(
        [0, 0, 0],
        [16, id === 'snow' ? Math.min(16, Math.max(1, Number(state.layers) || 1) * 2) : 1, 16],
        id === 'carpet' ? '#wool' : tex.replace(/moss_carpet$/, 'moss_block').replace('_carpet', '_wool'),
      ),
    ];
  else elements = [cube(tex)];
  return { elements };
}
function materialFor(id: string) {
  const base = solidId(id.replace(/_(stairs|slab|wall)$/, ''));
  return (
    'block/' +
    (base === 'smooth_quartz'
      ? 'quartz_block_bottom'
      : base === 'quartz_block'
        ? 'quartz_block_side'
        : base.match(/^smooth_(red_)?sandstone$/)
          ? base.slice(7) + '_top'
          : base)
  );
}
function mattressEdge(y: number) {
  return [1.5, y / 4, 5.5, (y + 6) / 4];
}
