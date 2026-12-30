// The selector stores real identifiers, so switching packs and loading schematics use the same models.
type Pair = [string, string];
export const families = new Map<string, Map<string, string>>();
const parents = new Map<string, string>();
export const heads: Pair[] = [];
export const groups: Record<string, string> = Object.create(null);
export const familyOf = (id: string) => parents.get(id) ?? id;
function add(root: string, id: string, label: string) {
  if (!families.has(root)) families.set(root, new Map());
  families.get(root)!.set(id, label);
  parents.set(id, root);
}
function head(id: string, label: string, group = 'Materiales') {
  heads.push([id, label]);
  groups[id] = group;
}
function list(root: string, names: Record<string, string>) {
  for (const [id, label] of Object.entries(names)) add(root, id, label);
}

const woods = {
  oak: 'roble',
  spruce: 'abeto',
  birch: 'abedul',
  jungle: 'jungla',
  acacia: 'acacia',
  dark_oak: 'roble oscuro',
  mangrove: 'mangle',
  cherry: 'cerezo',
  pale_oak: 'roble pálido',
  crimson: 'carmesí',
  warped: 'distorsionado',
  bamboo: 'bambú',
};
const woodForms = {
  planks: 'Tablas',
  stairs: 'Escalera',
  slab: 'Losa',
  fence: 'Valla',
  fence_gate: 'Puerta de valla',
  door: 'Puerta',
  trapdoor: 'Trampilla',
  sign: 'Cartel',
  hanging_sign: 'Cartel colgante',
  button: 'Botón',
  pressure_plate: 'Placa',
};
head('oak_sapling', 'Brote de roble', 'Naturaleza');
for (const [wood, label] of Object.entries(woods)) {
  for (const [form, title] of Object.entries(woodForms)) {
    add(form === 'button' ? 'stone_button' : 'oak_' + form, wood + '_' + form, title + ' de ' + label);
  }
  const fungus = wood === 'crimson' || wood === 'warped';
  for (const stripped of ['', 'stripped_']) {
    const base = stripped + wood;
    const suffix = stripped ? ' sin corteza' : '';
    add(
      'oak_log',
      base + (fungus ? '_stem' : wood === 'bamboo' ? '_block' : '_log'),
      'Tronco de ' + label + suffix,
    );
    if (wood !== 'bamboo')
      add('oak_log', base + (fungus ? '_hyphae' : '_wood'), 'Madera de ' + label + suffix);
  }
  if (!fungus && wood !== 'bamboo') {
    add('oak_leaves', wood + '_leaves', 'Hojas de ' + label);
    add('oak_sapling', wood + (wood === 'mangrove' ? '_propagule' : '_sapling'), 'Brote de ' + label);
  }
}
list('oak_leaves', { azalea_leaves: 'Hojas de azalea', flowering_azalea_leaves: 'Azalea en flor' });
add('oak_planks', 'bamboo_mosaic', 'Mosaico de bambú');
for (const form of ['door', 'trapdoor'])
  add('oak_' + form, 'iron_' + form, form === 'door' ? 'Puerta de hierro' : 'Trampilla de hierro');
const colors = {
  white: 'Blanco',
  light_gray: 'Gris claro',
  gray: 'Gris',
  black: 'Negro',
  brown: 'Marrón',
  red: 'Rojo',
  orange: 'Naranja',
  yellow: 'Amarillo',
  lime: 'Lima',
  green: 'Verde',
  cyan: 'Cian',
  light_blue: 'Azul claro',
  blue: 'Azul',
  purple: 'Morado',
  magenta: 'Magenta',
  pink: 'Rosa',
};
head('white_concrete', 'Hormigón');
head('white_concrete_powder', 'Cemento');
head('terracotta', 'Terracota');
head('white_glazed_terracotta', 'Azulejos');
head('shulker_box', 'Caja de shulker', 'Decoración');
for (const [form, root, name] of [
  ['wool', 'white_wool', 'Lana'],
  ['carpet', 'red_carpet', 'Alfombra'],
  ['bed', 'red_bed', 'Cama'],
  ['candle', 'candle', 'Vela'],
  ['stained_glass', 'glass', 'Cristal'],
  ['stained_glass_pane', 'glass_pane', 'Panel de cristal'],
  ['concrete', 'white_concrete', 'Hormigón'],
  ['concrete_powder', 'white_concrete_powder', 'Cemento'],
  ['terracotta', 'terracotta', 'Terracota'],
  ['glazed_terracotta', 'white_glazed_terracotta', 'Azulejo'],
  ['shulker_box', 'shulker_box', 'Caja de shulker'],
] as const)
  for (const [color, label] of Object.entries(colors)) add(root, color + '_' + form, name + ' · ' + label);
add('glass', 'tinted_glass', 'Cristal tintado');

const rock: Record<string, string> = {
  stone: 'piedra',
  smooth_stone: 'piedra lisa',
  cobblestone: 'roca',
  mossy_cobblestone: 'roca musgosa',
  stone_brick: 'ladrillos de piedra',
  mossy_stone_brick: 'ladrillos musgosos',
  brick: 'ladrillos',
  andesite: 'andesita',
  diorite: 'diorita',
  granite: 'granito',
  polished_andesite: 'andesita pulida',
  polished_diorite: 'diorita pulida',
  polished_granite: 'granito pulido',
  sandstone: 'arenisca',
  red_sandstone: 'arenisca roja',
  smooth_sandstone: 'arenisca lisa',
  smooth_red_sandstone: 'arenisca roja lisa',
  cut_sandstone: 'arenisca cortada',
  cut_red_sandstone: 'arenisca roja cortada',
  cobbled_deepslate: 'pizarra rocosa',
  polished_deepslate: 'pizarra pulida',
  deepslate_brick: 'ladrillos de pizarra',
  deepslate_tile: 'baldosas de pizarra',
  tuff: 'toba',
  polished_tuff: 'toba pulida',
  tuff_brick: 'ladrillos de toba',
  mud_brick: 'adobe',
  nether_brick: 'ladrillos del Nether',
  red_nether_brick: 'ladrillos rojos del Nether',
  blackstone: 'piedra negra',
  polished_blackstone: 'piedra negra pulida',
  polished_blackstone_brick: 'ladrillos de piedra negra pulida',
  prismarine: 'prismarina',
  dark_prismarine: 'prismarina oscura',
  prismarine_brick: 'ladrillos de prismarina',
  end_stone_brick: 'ladrillos del End',
  purpur: 'púrpur',
  quartz: 'cuarzo',
  smooth_quartz: 'cuarzo liso',
  bamboo_mosaic: 'mosaico de bambú',
};
const walls = new Set(
  'cobblestone mossy_cobblestone stone_brick mossy_stone_brick brick andesite diorite granite sandstone red_sandstone cobbled_deepslate polished_deepslate deepslate_brick deepslate_tile tuff polished_tuff tuff_brick mud_brick nether_brick red_nether_brick blackstone polished_blackstone polished_blackstone_brick prismarine end_stone_brick'.split(
    ' ',
  ),
);
export function solidId(base: string) {
  if (Object.hasOwn(woods, base)) return base + '_planks';
  if (/(brick|tile)$/.test(base)) return base + 's';
  return ['quartz', 'purpur'].includes(base) ? base + '_block' : base;
}
for (const [id, label] of Object.entries(rock)) {
  if (!['stone', 'cobblestone', 'brick', 'stone_brick', 'bamboo_mosaic'].includes(id)) {
    const root = id.includes('sandstone')
      ? 'sandstone'
      : id.endsWith('brick')
        ? 'stone_bricks'
        : id.includes('cobble')
          ? 'cobblestone'
          : 'stone';
    add(root, solidId(id), label[0]!.toUpperCase() + label.slice(1));
  }
  add('oak_slab', id + '_slab', 'Losa de ' + label);
  if (!['smooth_stone', 'cut_sandstone', 'cut_red_sandstone'].includes(id))
    add('oak_stairs', id + '_stairs', 'Escalera de ' + label);
  if (walls.has(id)) add('cobblestone_wall', id + '_wall', 'Muro de ' + label);
}
head('sandstone', 'Arenisca');
head('copper_block', 'Cobre');
head('copper_grate', 'Rejilla de cobre', 'Construcción');
head('copper_bulb', 'Bombilla de cobre', 'Mecanismos');
for (const [stage, title] of [
  ['', 'Natural'],
  ['exposed_', 'Expuesto'],
  ['weathered_', 'Desgastado'],
  ['oxidized_', 'Oxidado'],
] as const) {
  for (const [shape, root, name] of [
    ['copper', 'copper_block', 'Cobre'],
    ['cut_copper', 'copper_block', 'Cobre cortado'],
    ['chiseled_copper', 'copper_block', 'Cobre cincelado'],
    ['copper_grate', 'copper_grate', 'Rejilla de cobre'],
    ['copper_bulb', 'copper_bulb', 'Bombilla de cobre'],
    ['cut_copper_stairs', 'oak_stairs', 'Escalera de cobre'],
    ['cut_copper_slab', 'oak_slab', 'Losa de cobre'],
    ['copper_door', 'oak_door', 'Puerta de cobre'],
    ['copper_trapdoor', 'oak_trapdoor', 'Trampilla de cobre'],
  ] as const)
    add(root, stage + (!stage && shape === 'copper' ? 'copper_block' : shape), name + ' · ' + title);
}
for (const [ore, name] of Object.entries({
  coal: 'carbón',
  iron: 'hierro',
  copper: 'cobre',
  gold: 'oro',
  redstone: 'redstone',
  lapis: 'lapislázuli',
  diamond: 'diamante',
  emerald: 'esmeralda',
})) {
  for (const prefix of ['', 'deepslate_'])
    add('diamond_ore', prefix + ore + '_ore', 'Mineral de ' + name + (prefix ? ' en pizarra' : ''));
  if (!['copper', 'gold', 'iron'].includes(ore)) add('iron_block', ore + '_block', 'Bloque de ' + name);
  if (['copper', 'gold', 'iron'].includes(ore))
    add('iron_block', 'raw_' + ore + '_block', 'Bloque de ' + name + ' en bruto');
}
list('diamond_ore', {
  nether_gold_ore: 'Oro del Nether',
  nether_quartz_ore: 'Cuarzo del Nether',
  ancient_debris: 'Escombros ancestrales',
});
list('iron_block', {
  netherite_block: 'Netherita',
  amethyst_block: 'Amatista',
  budding_amethyst: 'Drusa de amatista',
  bone_block: 'Bloque de huesos',
  quartz_pillar: 'Pilar de cuarzo',
  purpur_pillar: 'Pilar púrpur',
});
list('stone', {
  bedrock: 'Roca madre',
  calcite: 'Calcita',
  deepslate: 'Pizarra profunda',
  dripstone_block: 'Espeleotema sólido',
  basalt: 'Basalto',
  polished_basalt: 'Basalto pulido',
  smooth_basalt: 'Basalto liso',
  gilded_blackstone: 'Piedra negra áurea',
  reinforced_deepslate: 'Pizarra reforzada',
  end_stone: 'Piedra del End',
  netherrack: 'Netherrack',
});
list('stone_bricks', {
  chiseled_stone_bricks: 'Piedra cincelada',
  cracked_stone_bricks: 'Piedra agrietada',
  chiseled_deepslate: 'Pizarra cincelada',
  cracked_deepslate_bricks: 'Pizarra agrietada',
  cracked_deepslate_tiles: 'Baldosas agrietadas',
  chiseled_polished_blackstone: 'Piedra negra cincelada',
  cracked_polished_blackstone_bricks: 'Ladrillos negros agrietados',
  chiseled_nether_bricks: 'Nether cincelado',
  cracked_nether_bricks: 'Nether agrietado',
  chiseled_tuff: 'Toba cincelada',
  chiseled_tuff_bricks: 'Ladrillos de toba cincelados',
  quartz_bricks: 'Ladrillos de cuarzo',
  chiseled_quartz_block: 'Cuarzo cincelado',
});
list('sandstone', {
  chiseled_sandstone: 'Arenisca cincelada',
  chiseled_red_sandstone: 'Arenisca roja cincelada',
});
list('sand', { red_sand: 'Arena roja', suspicious_sand: 'Arena sospechosa' });
list('dirt', {
  coarse_dirt: 'Tierra estéril',
  rooted_dirt: 'Tierra con raíces',
  podzol: 'Podsol',
  mycelium: 'Micelio',
  clay: 'Arcilla',
  mud: 'Barro',
  packed_mud: 'Barro compacto',
  muddy_mangrove_roots: 'Raíces de mangle embarradas',
  mangrove_roots: 'Raíces de mangle',
});
list('grass_block', {
  moss_block: 'Musgo',
  pale_moss_block: 'Musgo pálido',
  crimson_nylium: 'Necelio carmesí',
  warped_nylium: 'Necelio distorsionado',
});
list('red_carpet', { moss_carpet: 'Alfombra de musgo', pale_moss_carpet: 'Alfombra de musgo pálido' });
list('snow', { snow_block: 'Bloque de nieve', powder_snow: 'Nieve en polvo' });
head('ice', 'Hielo', 'Terreno');
list('ice', { blue_ice: 'Hielo azul', packed_ice: 'Hielo compacto', frosted_ice: 'Hielo escarchado' });
list('soul_sand', { soul_soil: 'Tierra de almas', magma_block: 'Magma' });
list('obsidian', { crying_obsidian: 'Obsidiana llorosa' });
list('glowstone', {
  sea_lantern: 'Linterna marina',
  shroomlight: 'Brillongo',
  ochre_froglight: 'Luz de rana ocre',
  pearlescent_froglight: 'Luz de rana nacarada',
  verdant_froglight: 'Luz de rana verde',
});
list('torch', { soul_torch: 'Antorcha de almas', redstone_torch: 'Antorcha de redstone' });
add('lantern', 'soul_lantern', 'Linterna de almas');
add('fire', 'soul_fire', 'Fuego de almas');
add('item_frame', 'glow_item_frame', 'Marco luminoso');
list('rail', {
  powered_rail: 'Raíl propulsor',
  activator_rail: 'Raíl activador',
  detector_rail: 'Raíl detector',
});
add('stone_button', 'polished_blackstone_button', 'Botón de piedra negra');
list('oak_pressure_plate', {
  stone_pressure_plate: 'Placa de piedra',
  polished_blackstone_pressure_plate: 'Placa de piedra negra',
  light_weighted_pressure_plate: 'Placa ligera',
  heavy_weighted_pressure_plate: 'Placa pesada',
});
add('oak_fence', 'nether_brick_fence', 'Valla del Nether');
list('amethyst_cluster', {
  small_amethyst_bud: 'Brote de amatista pequeño',
  medium_amethyst_bud: 'Brote de amatista mediano',
  large_amethyst_bud: 'Brote de amatista grande',
});
list('poppy', {
  allium: 'Allium',
  azure_bluet: 'Houstonia',
  cornflower: 'Aciano',
  blue_orchid: 'Orquídea azul',
  red_tulip: 'Tulipán rojo',
  pink_tulip: 'Tulipán rosa',
  orange_tulip: 'Tulipán naranja',
  white_tulip: 'Tulipán blanco',
  oxeye_daisy: 'Margarita',
  lily_of_the_valley: 'Lirio del valle',
  wither_rose: 'Rosa del Wither',
  torchflower: 'Antorflor',
  lilac: 'Lila',
  sunflower: 'Girasol',
  rose_bush: 'Rosal',
  peony: 'Peonía',
});
list('short_grass', {
  tall_grass: 'Hierba alta',
  short_dry_grass: 'Hierba seca',
  tall_dry_grass: 'Hierba seca alta',
  dead_bush: 'Arbusto seco',
  bush: 'Arbusto',
  seagrass: 'Hierba marina',
  tall_seagrass: 'Hierba marina alta',
  nether_sprouts: 'Brotes del Nether',
  crimson_roots: 'Raíces carmesí',
  warped_roots: 'Raíces distorsionadas',
  hanging_roots: 'Raíces colgantes',
});
add('fern', 'large_fern', 'Helecho grande');
list('red_mushroom', {
  crimson_fungus: 'Hongo carmesí',
  warped_fungus: 'Hongo distorsionado',
  brown_mushroom_block: 'Bloque de seta marrón',
  red_mushroom_block: 'Bloque de seta roja',
  mushroom_stem: 'Tallo de seta',
  nether_wart_block: 'Verrugas del Nether',
  warped_wart_block: 'Verrugas distorsionadas',
});
list('vine', {
  weeping_vines: 'Enredaderas lloronas',
  twisting_vines: 'Enredaderas retorcidas',
  cave_vines: 'Enredaderas de cueva',
  pale_hanging_moss: 'Musgo colgante',
  kelp: 'Alga',
});
for (const [color, label] of Object.entries({
  brain: 'cerebro',
  bubble: 'burbuja',
  fire: 'fuego',
  horn: 'cuerno',
  tube: 'tubo',
}))
  for (const [suffix, title] of [
    ['_fan', 'Abanico'],
    ['', 'Coral'],
    ['_block', 'Bloque de coral'],
  ] as const)
    for (const dead of ['', 'dead_'])
      add('brain_coral_fan', dead + color + '_coral' + suffix, title + ' ' + label + (dead ? ' muerto' : ''));
head('wheat', 'Trigo', 'Naturaleza');
list('wheat', {
  carrots: 'Zanahorias',
  potatoes: 'Patatas',
  beetroots: 'Remolachas',
  sweet_berry_bush: 'Bayas dulces',
  nether_wart: 'Verrugas del Nether',
});
head('pumpkin', 'Calabaza', 'Naturaleza');
list('pumpkin', {
  carved_pumpkin: 'Calabaza tallada',
  jack_o_lantern: 'Calabaza iluminada',
  melon: 'Sandía',
  hay_block: 'Bala de heno',
  dried_kelp_block: 'Algas secas',
});
head('furnace', 'Horno', 'Taller');
list('furnace', { blast_furnace: 'Alto horno', smoker: 'Ahumador' });
head('piston', 'Pistón', 'Mecanismos');
add('piston', 'sticky_piston', 'Pistón pegajoso');
head('dispenser', 'Dispensador', 'Mecanismos');
add('dispenser', 'dropper', 'Soltador');
head('campfire', 'Hoguera', 'Decoración');
add('campfire', 'soul_campfire', 'Hoguera de almas');
list('sculk_catalyst', { sculk: 'Sculk', sculk_shrieker: 'Chillador de sculk' });
add('glow_lichen', 'sculk_vein', 'Vena de sculk');
for (const [category, names] of Object.entries({
  Taller: { barrel: 'Barril', composter: 'Compostador', beehive: 'Colmena', lodestone: 'Magnetita' },
  Mecanismos: {
    observer: 'Observador',
    redstone_lamp: 'Lámpara de redstone',
    redstone_wire: 'Polvo de redstone',
    daylight_detector: 'Sensor solar',
    target: 'Diana',
    tnt: 'Dinamita',
    note_block: 'Bloque musical',
    jukebox: 'Tocadiscos',
  },
  Naturaleza: {
    cobweb: 'Telaraña',
    sponge: 'Esponja',
    honey_block: 'Miel',
    honeycomb_block: 'Panal',
    slime_block: 'Slime',
    chorus_flower: 'Flor de chorus',
  },
  Especiales: { beacon: 'Faro', spawner: 'Generador', command_block: 'Bloque de comandos' },
}))
  for (const [id, name] of Object.entries(names)) head(id, name, category);
add('sponge', 'wet_sponge', 'Esponja mojada');
add('bookshelf', 'chiseled_bookshelf', 'Librería cincelada');
list('command_block', {
  chain_command_block: 'Comando en cadena',
  repeating_command_block: 'Comando repetitivo',
});
export const tallPlant = (id: string) =>
  /^(pitcher_plant|rose_bush|peony|lilac|sunflower|large_fern|tall_grass|tall_seagrass)$/.test(id);
export const flora = (id: string) =>
  ['poppy', 'oak_sapling', 'short_grass', 'fern', 'wheat'].includes(familyOf(id)) ||
  /(_coral(_fan)?|_fungus|_vines)$/.test(id) ||
  ['cobweb', 'kelp', 'pale_hanging_moss'].includes(id);

add('gravel', 'suspicious_gravel', 'Grava sospechosa');
export const axisBlock = (id: string) =>
  /(_log|_wood|_hyphae|_pillar|_froglight|bamboo_block|(?:crimson|warped)_stem)$/.test(id) ||
  ['basalt', 'polished_basalt', 'bone_block', 'hay_block'].includes(id);
list('anvil', { chipped_anvil: 'Yunque mellado', damaged_anvil: 'Yunque dañado' });
list('cauldron', {
  water_cauldron: 'Caldero de agua',
  lava_cauldron: 'Caldero de lava',
  powder_snow_cauldron: 'Caldero de nieve',
});
list('oak_sapling', { azalea: 'Azalea', flowering_azalea: 'Azalea en flor' });
list('poppy', { pitcher_plant: 'Planta odre', spore_blossom: 'Flor de esporas' });
list('wheat', {
  pumpkin_stem: 'Tallo de calabaza',
  melon_stem: 'Tallo de sandía',
  attached_pumpkin_stem: 'Tallo unido de calabaza',
  attached_melon_stem: 'Tallo unido de sandía',
});
list('brain_coral_fan', { sea_pickle: 'Pepino de mar' });
add('chorus_flower', 'chorus_plant', 'Planta de chorus');
add('lily_pad', 'frogspawn', 'Huevos de rana');
head('conduit', 'Canalizador', 'Especiales');
head('nether_portal', 'Portal del Nether', 'Especiales');
for (const plant of [
  'oak_sapling',
  'poppy',
  'red_mushroom',
  'fern',
  'cactus',
  'bamboo',
  'dead_bush',
  'dandelion',
  'brown_mushroom',
  'azalea',
  'flowering_azalea',
  'crimson_fungus',
  'warped_fungus',
  'crimson_roots',
  'warped_roots',
]) {
  const source = new Map([[plant, plant]]);
  for (const [id, label] of families.get(plant) ?? []) source.set(id, label);
  for (const [id, label] of source) {
    if (tallPlant(id) || id.endsWith('_block') || id === 'spore_blossom' || id === 'mushroom_stem') continue;
    const labelBase =
      heads.find(([key]) => key === id)?.[1] ||
      (
        {
          poppy: 'Amapola',
          red_mushroom: 'Seta roja',
          brown_mushroom: 'Seta marrón',
          fern: 'Helecho',
          cactus: 'Cactus',
          bamboo: 'Bambú',
          dead_bush: 'Arbusto seco',
          dandelion: 'Diente de león',
          crimson_roots: 'Raíces carmesí',
          warped_roots: 'Raíces distorsionadas',
        } as Record<string, string>
      )[id] ||
      label;
    add('flower_pot', 'potted_' + id + (id.endsWith('azalea') ? '_bush' : ''), 'Maceta · ' + labelBase);
  }
}
