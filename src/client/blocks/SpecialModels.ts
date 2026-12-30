import { familyOf, flora, tallPlant } from './Families';
import type { State, Element, XYZ } from './Catalog';

// Coordinates are in sixteenths, in the same local frame as Java model elements.
export function specialModel(
  id: string,
  s: State,
  box: typeof import('./Catalog').box,
  cross: typeof import('./Catalog').cross,
): Element[] | undefined {
  const result: Element[] = [];
  const original = id;
  const family = id.match(
    /^(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak|warped|crimson|bamboo)_(fence_gate|(?:wall_)?(?:hanging_)?sign|button|pressure_plate)$/,
  );
  const wood = (family?.[1] ?? 'oak') + '_planks',
    dark = 'spruce_planks',
    metal = 'iron_block',
    stone = 'stone',
    gold = 'gold_block';
  if (family) {
    const type = family[2]!;
    if (type.startsWith('wall_')) s = { ...s, mount: 'wall' };
    id = type === 'button' ? 'stone_button' : 'oak_' + type.replace(/^wall_/, '');
  }
  const on = s.powered === 'true';
  const n = (key: string, min: number, max: number) =>
    Math.max(min, Math.min(max, Math.floor(Number(s[key]) || min)));
  function part(
    texture: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    top = texture,
    bottom = texture,
  ) {
    const e = box([x, y, z], [x + w, y + h, z + d], 'block/' + texture, 'block/' + top, 'block/' + bottom);
    result.push(e);
    return e;
  }
  function tilt(e: Element, angle: number, origin: XYZ, axis = 'x') {
    e.rotation = { axis, angle, origin };
  }
  function sprite(texture: string, x = 0, y = 0, z = 0, w = 16, h = 16, tint = false) {
    for (const e of cross('block/' + texture, tint)) {
      e.from = [x, y, z + w / 2];
      e.to = [x + w, y + h, z + w / 2];
      e.rotation.origin = [x + w / 2, y + h / 2, z + w / 2];
      for (const f of Object.values(e.faces)) f.uv = [0, 0, 16, 16];
      result.push(e);
    }
  }
  function topSprite(texture: string, x: number, y: number, z: number, size: number, tint = false) {
    const face = { texture: 'block/' + texture, uv: [0, 0, 16, 16], tintindex: tint ? 0 : undefined };
    result.push({ from: [x, y, z], to: [x + size, y, z + size], faces: { up: face, down: face } });
  }
  function wall(texture: string, tint = false) {
    const face = { texture: 'block/' + texture, tintindex: tint ? 0 : undefined };
    result.push({ from: [0, 0, 0.1], to: [16, 16, 0.1], faces: { south: face, north: face } });
  }
  function rim(texture: string, y: number, h: number, edge: number, thick: number, top = texture) {
    const width = 16 - edge * 2;
    for (const a of [edge, 16 - edge - thick]) {
      part(texture, a, y, edge, thick, h, width, top);
      part(texture, edge + thick, y, a, width - 2 * thick, h, thick, top);
    }
  }
  function feet(mat: string, height: number, edge = 1, width = 2) {
    for (const x of [edge, 16 - edge - width])
      for (const z of [edge, 16 - edge - width]) part(mat, x, 0, z, width, height, width);
  }
  // Variant materials without an explicit blockstate model in the resource pack.
  function solid(side: string, top = side, bottom = top, front?: string, back?: string) {
    const cube = part(side, 0, 0, 0, 16, 16, 16, top, bottom);
    if (front) cube.faces.north!.texture = 'block/' + front;
    if (back) cube.faces.south!.texture = 'block/' + back;
    return result;
  }
  const series = familyOf(id);
  if (series === 'candle') id = 'candle';
  if (series === 'item_frame') id = 'item_frame';
  if (series === 'stone_button') id = 'stone_button';
  if (series === 'oak_pressure_plate') id = 'oak_pressure_plate';
  if (series === 'amethyst_cluster') {
    sprite(id);
    return result;
  }
  if (series === 'flower_pot' && id.startsWith('potted_')) {
    s = { ...s, plant: id.slice(7) };
    id = 'flower_pot';
  }
  if (id === 'azalea' || id === 'flowering_azalea') {
    sprite('azalea_plant');
    part(id + '_side', 0, 8, 0, 16, 8, 16, id + '_top');
    return result;
  }
  if (id === 'spore_blossom') {
    topSprite('spore_blossom_base', 0, 15.9, 0, 16);
    topSprite(id, 0, 14, 0, 16);
    return result;
  }
  if (id === 'pitcher_plant') {
    if (s.half === 'upper') sprite('pitcher_crop_top');
    else part('pitcher_crop_side', 4, 0, 4, 8, 16, 8, 'pitcher_crop_top', 'pitcher_crop_bottom');
    return result;
  }
  if (series === 'wheat' && id.endsWith('_stem')) {
    sprite(id, 0, 0, 0, 16, 16, true);
    return result;
  }
  if (series === 'wheat') {
    const age = n('age', 0, 7);
    const stage =
      id === 'carrots' || id === 'potatoes'
        ? Math.floor(age / 2)
        : id === 'nether_wart'
          ? [0, 1, 1, 2][Math.min(age, 3)]
          : age;
    sprite(id + '_stage' + stage);
    return result;
  }
  if (flora(id)) {
    const mat = tallPlant(id)
      ? id + (s.half === 'upper' ? '_top' : '_bottom')
      : id === 'cave_vines' && s.berries === 'true'
        ? 'cave_vines_lit'
        : id;
    sprite(
      mat,
      0,
      0,
      0,
      16,
      id.endsWith('_fan') ? 9 : 16,
      ['short_grass', 'tall_grass', 'fern', 'large_fern'].includes(id),
    );
    if (id === 'sunflower' && s.half === 'upper') sprite('sunflower_front', 2, 3, 3, 12, 12);
    return result;
  }
  if (id.endsWith('_wood') || id.endsWith('_hyphae'))
    return solid(id.replace(/_wood$/, '_log').replace(/_hyphae$/, '_stem'));
  if (
    /(bamboo_block|_pillar|^(stripped_)?(warped|crimson)_stem|chiseled_quartz_block|chiseled_tuff|chiseled_tuff_bricks|blackstone)$/.test(
      id,
    ) &&
    !id.includes('polished') &&
    !id.includes('gilded')
  )
    return solid(id, id + '_top');
  if (
    /_froglight$/.test(id) ||
    [
      'ancient_debris',
      'basalt',
      'polished_basalt',
      'bone_block',
      'hay_block',
      'mangrove_roots',
      'muddy_mangrove_roots',
      'target',
      'lodestone',
      'jukebox',
      'sculk_shrieker',
    ].includes(id)
  )
    return solid(id + '_side', id + '_top');
  if (['quartz_block', 'tnt', 'honey_block', 'reinforced_deepslate', 'dried_kelp_block'].includes(id)) {
    const key = id.replace('dried_kelp_block', 'dried_kelp');
    return solid(key + '_side', key + '_top', key + '_bottom');
  }
  if (series === 'furnace')
    return solid(
      id + '_side',
      id + '_top',
      id === 'smoker' ? 'smoker_bottom' : id + '_top',
      id + '_front' + (s.lit === 'true' ? '_on' : ''),
    );
  if (series === 'dispenser') return solid('furnace_side', 'furnace_top', 'furnace_top', id + '_front');
  if (series === 'piston')
    return solid('piston_side', id === 'piston' ? 'piston_top' : 'piston_top_sticky', 'piston_bottom');
  if (series === 'command_block')
    return solid(id + '_side', id + '_side', id + '_side', id + '_front', id + '_back');
  if (series === 'copper_bulb') return solid(id + (s.lit === 'true' ? '_lit' : '') + (on ? '_powered' : ''));
  if (['smooth_sandstone', 'smooth_red_sandstone'].includes(id)) return solid(id.slice(7) + '_top');
  if (id.endsWith('_nylium')) return solid(id + '_side', id, 'netherrack');
  if (series === 'shulker_box') {
    const mat = id === 'shulker_box' ? id : id.replace('_shulker_box', '_concrete');
    part(mat, 0, 0, 0, 16, 7, 16);
    part('shulker_box', 0.3, 7, 0.3, 15.4, 1, 15.4);
    part(mat, 0, 8, 0, 16, 8, 16);
    return result;
  }
  if (id === 'podzol' || id === 'mycelium') return solid(id + '_side', id + '_top', 'dirt');
  if (id.endsWith('_rail')) {
    topSprite(id + (on ? '_on' : ''), 0, 0.15, 0, 16);
    return result;
  }
  switch (id) {
    case 'conduit':
      part('conduit', 5, 5, 5, 6, 6, 6);
      break;
    case 'nether_portal':
      part('nether_portal', 0, 0, 6, 16, 16, 4);
      break;
    case 'frogspawn':
      topSprite(id, 0, 0.25, 0, 16);
      break;
    case 'sea_pickle':
      for (let i = 0; i < n('pickles', 1, 4); i++)
        part(id, 3 + (i % 2) * 7, 0, 3 + Math.floor(i / 2) * 7, 4, 7 - i, 4);
      break;
    case 'chorus_plant':
      part(id, 2, 0, 2, 12, 16, 12);
      break;
    case 'suspicious_gravel':
    case 'suspicious_sand':
      return solid(id + '_0');
    case 'frosted_ice':
      return solid(id + '_' + n('age', 0, 3));
    case 'snow_block':
      return solid('snow');
    case 'magma_block':
      return solid('magma');
    case 'smooth_quartz':
      return solid('quartz_block_bottom');
    case 'beehive':
      return solid('beehive_side', 'beehive_end', 'beehive_end', 'beehive_front');
    case 'chiseled_bookshelf':
      return solid(
        'chiseled_bookshelf_side',
        'chiseled_bookshelf_top',
        'chiseled_bookshelf_top',
        'chiseled_bookshelf_empty',
      );
    case 'barrel':
      return solid('barrel_side', s.open === 'true' ? 'barrel_top_open' : 'barrel_top', 'barrel_bottom');
    case 'pumpkin':
    case 'carved_pumpkin':
    case 'jack_o_lantern':
      return solid('pumpkin_side', 'pumpkin_top', 'pumpkin_top', id === 'pumpkin' ? undefined : id);
    case 'melon':
      return solid('melon_side', 'melon_top');
    case 'observer':
      return solid(
        'observer_side',
        'observer_top',
        'observer_top',
        'observer_front',
        on ? 'observer_back_on' : 'observer_back',
      );
    case 'redstone_lamp':
      return solid(s.lit === 'true' ? 'redstone_lamp_on' : 'redstone_lamp');
    case 'redstone_wire':
      topSprite('redstone_dust_line0', 0, 0.15, 0, 16, true);
      topSprite('redstone_dust_line1', 0, 0.16, 0, 16, true);
      if (on || Number(s.power) > 0) topSprite('redstone_dust_dot', 0, 0.18, 0, 16, true);
      break;
    case 'daylight_detector':
      part(
        'daylight_detector_side',
        0,
        0,
        0,
        16,
        6,
        16,
        s.inverted === 'true' ? 'daylight_detector_inverted_top' : 'daylight_detector_top',
      );
      break;
    case 'soul_torch':
    case 'redstone_torch': {
      const t = part(id + (id === 'redstone_torch' && s.lit === 'false' ? '_off' : ''), 7, 0, 7, 2, 10, 2);
      t.faces.up!.uv = [7, 6, 9, 8];
      break;
    }
    case 'soul_fire':
      sprite('soul_fire_0');
      break;
    case 'campfire':
    case 'soul_campfire': {
      for (const a of [1, 11]) {
        part('campfire_log', 0, 0, a, 16, 4, 4);
        part('campfire_log', a, 4, 0, 4, 4, 16);
      }
      if (s.lit === 'true') sprite(id + '_fire', 0, 5, 0, 16, 11);
      break;
    }
    case 'composter': {
      part('composter_bottom', 0, 0, 0, 16, 2, 16);
      rim('composter_side', 2, 14, 0, 2, 'composter_top');
      const level = n('level', 0, 8);
      if (level) topSprite(level === 8 ? 'composter_ready' : 'composter_compost', 2, 2 + level * 1.6, 2, 12);
      break;
    }

    case 'oak_fence_gate': {
      for (const x of [0, 14]) part(wood, x, 5, 7, 2, 11, 2);
      if (s.open === 'true')
        for (const x of [0, 14]) {
          part(wood, x, 6, 1, 2, 9, 2);
          for (const y of [6, 13]) part(wood, x, y, 3, 2, 2, 4);
        }
      else {
        part(wood, 6, 6, 7, 4, 9, 2);
        for (const y of [6, 13]) part(wood, 2, y, 7, 12, 2, 2);
      }
      break;
    }
    case 'scaffolding':
      feet('bamboo_stalk', 14, 0);
      part('scaffolding_side', 0, 14, 0, 16, 2, 16, 'scaffolding_top');
      if (s.bottom === 'true') part('scaffolding_bottom', 0, 0, 0, 16, 1, 16);
      break;
    case 'chain':
      sprite('chain');
      break;
    case 'lightning_rod':
      part('copper_block', 7, 0, 7, 2, 12, 2);
      part('lightning_rod', 6, 12, 6, 4, 4, 4);
      break;
    case 'ladder':
      wall('ladder');
      break;
    case 'wall_torch':
    case 'soul_wall_torch':
    case 'redstone_wall_torch': {
      const mat = id.replace('wall_', '') + (id === 'redstone_wall_torch' && s.lit === 'false' ? '_off' : '');
      const torch = part(mat, 7, 3, 0, 2, 10, 2);
      torch.faces.up!.uv = [7, 6, 9, 8];
      tilt(torch, 22.5, [8, 3, 1]);
      break;
    }
    case 'chest':
    case 'ender_chest': {
      const mat = id === 'chest' ? dark : 'obsidian',
        band = id === 'chest' ? 'dark_oak_planks' : 'purple_concrete';
      part(mat, 1, 0, 1, 14, 10, 14);
      rim(band, 8, 2, 1, 1);
      const lid = part(mat, 1, 10, 1, 14, 4, 14);
      const latch = part(id === 'chest' ? metal : gold, 7, 8, 15, 2, 4, 1);
      if (s.open === 'true') for (const piece of [lid, latch]) tilt(piece, -22.5, [8, 10, 1]);
      break;
    }
    case 'oak_sign':
    case 'oak_hanging_sign': {
      const hanging = id === 'oak_hanging_sign';
      const z = s.mount === 'wall' ? 0 : 7;
      part(wood, 0, hanging ? 2 : 7, z, 16, 9, 2);
      if (hanging)
        for (const x of [2, 13])
          tilt(
            part(metal, x, 11, 7, 1, 5, 1),
            s.attached === 'true' ? 0 : x === 2 ? -25 : 25,
            [x, 11, 7],
            'z',
          );
      else if (z) part(dark, 7, 0, 7, 2, 7, 2);
      for (let i = 0; i < 3; i++) part(dark, 2, hanging ? 4 + i * 2 : 9 + i * 2, z + 2, 12 - i * 2, 0.6, 0.1);
      break;
    }
    case 'painting':
    case 'item_frame': {
      const paint = id === 'painting',
        edge = paint ? 0 : 2;
      part(dark, edge, edge, 0, 16 - edge * 2, 16 - edge * 2, 1);
      part(
        paint
          ? s.design === 'night'
            ? 'black_concrete'
            : s.design === 'sunset'
              ? 'orange_wool'
              : 'light_blue_wool'
          : 'brown_wool',
        edge + 1,
        edge + 1,
        1,
        14 - edge * 2,
        14 - edge * 2,
        0.3,
      );
      if (paint) {
        part(s.design === 'night' ? 'white_wool' : 'yellow_wool', 10, 10, 1.4, 3, 3, 0.1);
        for (let i = 0; i < 7; i++) part('green_wool', 1 + i * 2, 1, 1.4, 2, 7 - Math.abs(i - 2), 0.1);
      } else if (s.display && s.display !== 'empty')
        tilt(part(s.display + '_block', 5, 5, 1.4, 6, 6, 1), 45, [8, 8, 2], 'z');
      break;
    }
    case 'flower_pot':
      part('terracotta', 5, 0, 5, 6, 5, 6, 'dirt');
      rim('terracotta', 5, 1, 4, 1);
      if (s.plant === 'cactus' || s.plant === 'bamboo')
        part(s.plant === 'cactus' ? 'cactus_side' : 'bamboo_stalk', 6, 5, 6, 4, 11, 4);
      else if (s.plant?.endsWith('azalea_bush')) {
        sprite(original + '_plant', 3, 5, 3, 10, 11);
        part(original + '_side', 3, 10, 3, 10, 5, 10, original + '_top');
      } else if (s.plant && s.plant !== 'empty' && /^[a-z_]+$/.test(s.plant))
        sprite(s.plant, 3, 5, 3, 10, 11, s.plant === 'fern');
      break;
    case 'player_head':
    case 'skeleton_skull': {
      const skull = id === 'skeleton_skull',
        y = s.mount === 'wall' ? 4 : 0,
        z = s.mount === 'wall' ? 0 : 4;
      part(skull ? 'bone_block_side' : 'terracotta', 4, y, z, 8, 8, 8);
      if (!skull)
        part(
          s.variant === 'gold' ? gold : s.variant === 'dark' ? 'black_wool' : 'brown_wool',
          4,
          y + 6,
          z,
          8,
          2.1,
          8.1,
        );
      for (const x of [5, 9]) part('black_wool', x, y + 3, z + 8, 2, skull ? 2 : 1, 0.1);
      part('black_wool', 6, y + 1, z + 8, 4, 1, 0.1);
      break;
    }
    case 'candle': {
      const count = n('candles', 1, 4);
      for (let j = 0; j < count; j++) {
        const x = count === 1 ? 7 : 5 + 4 * (j % 2),
          z = count < 3 ? 7 : 5 + 4 * Math.floor(j / 2),
          h = 7 - j;
        part(original === 'candle' ? 'white_wool' : original.replace('_candle', '_wool'), x, 0, z, 2, h, 2);
        part('black_wool', x + 0.7, h, z + 0.7, 0.6, 1, 0.6);
        if (s.lit !== 'false') sprite('fire_0', x - 0.5, h + 1, z - 0.5, 3, 4);
      }
      break;
    }
    case 'lantern':
    case 'soul_lantern': {
      const y = s.hanging === 'true' ? 3 : 0;
      part('deepslate', 5, y, 5, 6, 1, 6);
      part(id === 'lantern' ? 'glowstone' : 'sea_lantern', 5, y + 1, 5, 6, 6, 6);
      part('deepslate', 5, y + 7, 5, 6, 1, 6);
      part('deepslate', 6, y + 8, 6, 4, 2, 4);
      for (const x of [6.5, 9]) part('deepslate', x, y + 10, 7, 0.5, 2, 2);
      part('deepslate', 6.5, y + 12, 7, 3, 0.5, 2);
      break;
    }
    case 'armor_stand': {
      const top = s.half === 'upper';
      if (top) {
        part(dark, 7, 0, 7, 2, 14, 2);
        part(wood, 2, 5, 7, 12, 2, 2);
        for (const x of [4, 10]) part(wood, x, 0, 7, 2, 5, 2);
        if (s.arms === 'true') for (const x of [1, 13]) part(dark, x, 0, 7, 2, 7, 2);
      } else {
        part(stone, 2, 0, 2, 12, 1, 12);
        for (const x of [4, 10]) part(wood, x, 1, 7, 2, 12, 2);
        part(dark, 3, 13, 6, 10, 3, 4);
      }
      break;
    }
    case 'bell': {
      if (s.attachment === 'ceiling') part(dark, 6, 12, 6, 4, 4, 4);
      else if (s.attachment === 'single_wall') part(dark, 6, 12, 0, 4, 2, 9);
      else {
        for (const x of [1, 13]) part(stone, x, 0, 7, 2, 14, 2);
        part(wood, 1, 12, 7, 14, 2, 2);
      }
      part(gold, 5, 5, 5, 6, 7, 6);
      part(gold, 4, 3, 4, 8, 2, 8);
      part('iron_block', 7, 2, 7, 2, 1, 2);
      break;
    }
    case 'lectern':
      part('lectern_base', 0, 0, 0, 16, 2, 16);
      part('lectern_sides', 4, 2, 4, 8, 9, 8);
      tilt(part(wood, 0, 11, 1, 16, 2, 14, 'lectern_top'), 18, [8, 12, 8]);
      if (s.has_book === 'true') tilt(part('white_wool', 3, 13, 4, 10, 1, 8), 18, [8, 12, 8]);
      break;
    case 'stonecutter':
      part('stonecutter_side', 0, 0, 0, 16, 9, 16, 'stonecutter_top', 'stonecutter_bottom');
      result.push({
        from: [0, 0, 8],
        to: [16, 16, 8],
        faces: { north: { texture: 'block/stonecutter_saw' }, south: { texture: 'block/stonecutter_saw' } },
      });
      break;
    case 'grindstone':
      for (const x of [1, 12]) part(dark, x, 0, 6, 3, 11, 4);
      part('grindstone_round', 4, 4, 2, 8, 12, 12, 'grindstone_side');
      part('grindstone_pivot', 0, 8, 6, 16, 4, 4);
      break;
    case 'enchanting_table':
      part('enchanting_table_side', 0, 0, 0, 16, 12, 16, 'enchanting_table_top', 'enchanting_table_bottom');
      for (const x of [3, 8])
        tilt(part('white_wool', x, 14, 5, 5, 1, 6), x === 3 ? -12 : 12, [8, 14, 8], 'z');
      break;
    case 'brewing_stand':
      part('cobblestone', 2, 0, 2, 12, 2, 12);
      part(gold, 7, 2, 7, 2, 12, 2);
      for (let j = 0; j < n('bottles', 0, 3); j++) {
        const x = [2, 11, 6][j]!,
          z = j === 2 ? 2 : 10;
        part('red_stained_glass', x, 2, z, 3, 4, 3);
        part(metal, x + 1, 6, z + 1, 1, 1, 1);
      }
      break;
    case 'cauldron':
    case 'water_cauldron':
    case 'powder_snow_cauldron':
    case 'lava_cauldron': {
      feet('cauldron_side', 3, 0, 4);
      part('cauldron_side', 0, 3, 0, 16, 1, 16, 'cauldron_inner');
      rim('cauldron_side', 4, 12, 0, 2, 'cauldron_top');
      const level = id === 'lava_cauldron' ? 3 : n('level', 0, 3);
      if (level)
        topSprite(
          id === 'lava_cauldron'
            ? 'lava_still'
            : id === 'powder_snow_cauldron'
              ? 'powder_snow'
              : 'water_still',
          2,
          4 + 3.7 * level,
          2,
          12,
          id === 'cauldron' || id === 'water_cauldron',
        );
      break;
    }
    case 'anvil':
    case 'chipped_anvil':
    case 'damaged_anvil': {
      const top = ['anvil_top', 'chipped_anvil_top', 'damaged_anvil_top'][n('damage', 0, 2)];
      part('anvil', 2, 0, 2, 12, 4, 12);
      part('anvil', 4, 4, 3, 8, 1, 10);
      part('anvil', 5, 5, 4, 6, 5, 8);
      part('anvil', 3, 10, 0, 10, 6, 16, id === 'anvil' ? top : id + '_top');
      break;
    }
    case 'sculk_vein':
    case 'vine':
    case 'glow_lichen': {
      const tint = id === 'vine';
      const sides = ['north', 'east', 'south', 'west'].filter((side) => s[side] === 'true');
      if (s.mount === 'floor' || s.down === 'true') topSprite(id, 0, 0.1, 0, 16, tint);
      if (s.mount === 'ceiling' || s.up === 'true') topSprite(id, 0, 15.9, 0, 16, tint);
      for (const side of sides) {
        wall(id, tint);
        tilt(result.at(-1)!, ['north', 'west', 'south', 'east'].indexOf(side) * 90, [8, 8, 8], 'y');
      }
      if (!result.length) wall(id, tint);
      break;
    }
    case 'red_mushroom':
    case 'brown_mushroom':
    case 'sugar_cane':
      sprite(id, 0, 0, 0, 16, 16, id === 'sugar_cane');
      break;
    case 'bamboo':
      part('bamboo_stalk', 7, 0, 7, 2, 16, 2);
      if (s.leaves === 'small' || s.leaves === 'large') sprite('bamboo_' + s.leaves + '_leaves');
      break;
    case 'big_dripleaf':
    case 'small_dripleaf': {
      const big = id === 'big_dripleaf',
        upper = s.half === 'upper';
      sprite(
        big ? 'big_dripleaf_stem' : 'small_dripleaf_stem_' + (upper ? 'top' : 'bottom'),
        0,
        0,
        0,
        16,
        16,
        true,
      );
      if (big || upper) {
        topSprite(id + '_top', 0, 13, 0, 16, true);
        if (big) tilt(result.at(-1)!, s.tilt === 'full' ? 85 : s.tilt === 'partial' ? 30 : 0, [8, 13, 4]);
      }
      break;
    }
    case 'lily_pad':
      topSprite(id, 0, 1, 0, 16, true);
      break;
    case 'cocoa': {
      const a = n('age', 0, 2);
      part('cocoa_stage' + a, 6 - a, 7 - a * 2, 1, 4 + a * 2, 5 + a * 2, 4 + a * 2);
      part(dark, 7, 12, 0, 2, 2, 4);
      break;
    }
    case 'turtle_egg':
    case 'sniffer_egg': {
      const age = n('hatch', 0, 2),
        sniff = id === 'sniffer_egg';
      if (sniff) {
        const prefix = id + '_' + ['not_cracked', 'slightly_cracked', 'very_cracked'][age];
        part(prefix + '_north', 1, 0, 2, 14, 12, 12, prefix + '_top', prefix + '_bottom');
      } else
        for (let j = 0; j < n('eggs', 1, 4); j++)
          part(
            id + ['', '_slightly_cracked', '_very_cracked'][age],
            2 + (j % 2) * 7,
            0,
            2 + Math.floor(j / 2) * 7,
            5,
            7 - j,
            5,
          );
      break;
    }
    case 'pointed_dripstone':
      sprite('pointed_dripstone_up_' + (s.thickness || 'tip'));
      break;
    case 'pink_petals':
      for (let j = 0; j < n('flower_amount', 1, 4); j++)
        topSprite('pink_petals', (j % 2) * 8, 0.5, Math.floor(j / 2) * 8, 8);
      break;
    case 'lever':
      part('cobblestone', 5, 0, 4, 6, 3, 8);
      tilt(part('lever', 7, 2, 7, 2, 10, 2), on ? 42 : -42, [8, 2, 8]);
      break;
    case 'stone_button':
      part(
        family ? wood : original.startsWith('polished') ? 'polished_blackstone' : stone,
        5,
        0,
        6,
        6,
        on ? 1 : 2,
        4,
      );
      break;
    case 'oak_pressure_plate':
      part(
        family
          ? wood
          : original.startsWith('light_')
            ? gold
            : original.startsWith('heavy_')
              ? metal
              : original.replace('_pressure_plate', ''),
        1,
        0,
        1,
        14,
        on ? 0.5 : 1,
        14,
      );
      break;
    case 'comparator':
    case 'repeater': {
      part('smooth_stone', 0, 0, 0, 16, 2, 16, id + (on ? '_on' : ''));
      const torch = on ? 'redstone_torch' : 'redstone_torch_off';
      if (id === 'repeater') {
        part(torch, 7, 2, 1, 2, 5, 2);
        part(torch, 7, 2, 5 + n('delay', 1, 4) * 2, 2, 5, 2);
      } else {
        for (const x of [3, 11]) part(torch, x, 2, 10, 2, 5, 2);
        part(torch, 7, 2, 2, 2, s.mode === 'subtract' ? 6 : 3, 2);
      }
      break;
    }
    case 'hopper':
      rim('hopper_outside', 10, 6, 0, 2, 'hopper_top');
      part('hopper_outside', 0, 9, 0, 16, 1, 16, 'hopper_inside');
      part('hopper_outside', 4, 4, 4, 8, 5, 8);
      if (!s.facing || s.facing === 'down') part('hopper_outside', 6, 0, 6, 4, 4, 4);
      else part('hopper_outside', 6, 4, 0, 4, 4, 4);
      break;
    case 'tripwire_hook':
      part(wood, 5, 2, 0, 6, 10, 2);
      tilt(part(metal, 7, 6, 2, 2, 2, 8), on ? 25 : 0, [8, 6, 2]);
      part(metal, 5, on ? 2 : 6, 9, 6, 1, 1);
      break;
    case 'tripwire':
      part('white_wool', 0, s.attached === 'true' ? 3 : 0.5, 7.7, 16, 0.4, 0.6);
      break;
    case 'end_rod':
      part('purple_wool', 6, 0, 6, 4, 1, 4);
      part('quartz_block_top', 7, 1, 7, 2, 15, 2);
      break;
    case 'dragon_egg':
      for (const [y, w, h] of [
        [0, 8, 2],
        [2, 12, 3],
        [5, 14, 4],
        [9, 12, 3],
        [12, 8, 2],
        [14, 4, 2],
      ] as const)
        part(id, 8 - w / 2, y, 8 - w / 2, w, h, w);
      break;
    case 'sculk_sensor':
      part('sculk_sensor_side', 0, 0, 0, 16, 8, 16, 'sculk_sensor_top', 'sculk_sensor_bottom');
      for (const x of [0, 9])
        for (const z of [0, 9])
          sprite(
            'sculk_sensor_tendril_' + (s.sculk_sensor_phase === 'active' ? 'active' : 'inactive'),
            x,
            8,
            z,
            7,
            8,
          );
      break;
    case 'sculk_catalyst': {
      const suffix = s.bloom === 'true' ? '_bloom' : '';
      part(id + '_side' + suffix, 0, 0, 0, 16, 16, 16, id + '_top' + suffix, id + '_bottom');
      break;
    }
    case 'dirt_path':
    case 'grass_path':
      part('grass_path_side', 0, 0, 0, 16, 15, 16, 'grass_path_top', 'dirt');
      break;
    case 'farmland':
      part('dirt', 0, 0, 0, 16, 15, 16, s.moisture === '7' ? 'farmland_moist' : 'farmland');
      break;
    case 'soul_sand':
      part(id, 0, 0, 0, 16, 14, 16);
      break;
    case 'cake': {
      const a = n('bites', 0, 6);
      const cake = part('cake_side', 1 + a * 2, 0, 1, 14 - a * 2, 8, 14, 'cake_top', 'cake_bottom');
      if (a) cake.faces.west!.texture = 'block/cake_inner';
      break;
    }
    case 'end_portal_frame':
      part('end_stone', 0, 0, 0, 16, 13, 16, 'chiseled_stone_bricks');
      rim('dark_prismarine', 13, 1, 0, 2);
      if (s.eye === 'true') part('emerald_block', 4, 13, 4, 8, 3, 8);
      break;
    default:
      return undefined;
  }
  if (['stone_button', 'lever', 'grindstone'].includes(id) && s.face && s.face !== 'floor') {
    for (const e of result) {
      const [x, y, z] = e.from,
        [a, b, c] = e.to;
      if (s.face === 'ceiling') {
        e.from = [x, 16 - b, 16 - c];
        e.to = [a, 16 - y, 16 - z];
      } else {
        e.from = [x, 16 - c, y];
        e.to = [a, 16 - z, b];
      }
      if (e.rotation) e.rotation.origin = s.face === 'ceiling' ? [8, 14, 8] : [8, 8, 2];
    }
  }
  return result;
}
