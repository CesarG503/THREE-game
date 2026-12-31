import { bundledItems, itemPrefix, type Resources } from '../../blocks/Resources';

export const armorSlots = ['helmet', 'chestplate', 'leggings', 'boots'] as const;
export type Slot = (typeof armorSlots)[number];
export const parts: Record<Slot, string> = {
  helmet: 'Casco',
  chestplate: 'Peto',
  leggings: 'Grebas',
  boots: 'Botas',
};
const materials: Record<string, string> = {
  wooden: 'madera',
  stone: 'piedra',
  leather: 'cuero',
  chainmail: 'cota de malla',
  golden: 'oro',
  copper: 'cobre',
  iron: 'hierro',
  diamond: 'diamante',
  netherite: 'netherita',
  oak: 'roble',
  birch: 'abedul',
  dark_oak: 'roble oscuro',
  mangrove: 'mangle',
  pale_oak: 'roble pálido',
  jungle: 'jungla',
  acacia: 'acacia',
  spruce: 'abeto',
  crimson: 'carmesí',
  warped: 'distorsionada',
  cherry: 'cerezo',
};
const types: Record<string, string> = {
  ...parts,
  pickaxe: 'Pico',
  axe: 'Hacha',
  hoe: 'Azada',
  shovel: 'Pala',
  spear: 'Lanza',
  sword: 'Espada',
  door: 'Puerta',
  trapdoor: 'Trampilla',
};
const armor: Record<string, number[]> = {
  leather: [1, 3, 2, 1],
  chainmail: [2, 5, 4, 1],
  golden: [2, 5, 3, 1],
  copper: [2, 4, 3, 1],
  iron: [2, 6, 5, 2],
  diamond: [3, 8, 6, 3],
  netherite: [3, 8, 6, 3],
};
const tiers: Record<string, [number, number, number]> = {
  wooden: [2, 59, 0],
  stone: [4, 131, 1],
  copper: [5, 190, 1],
  golden: [12, 32, 0],
  iron: [6, 250, 2],
  diamond: [8, 1561, 3],
  netherite: [9, 2031, 4],
};
const foods: Record<string, [string, number]> = {
  apple: ['Manzana', 4],
  golden_apple: ['Manzana dorada', 10],
  bread: ['Pan', 5],
  beetroot: ['Remolacha', 1],
  beetroot_soup: ['Sopa de remolacha', 6],
  carrot: ['Zanahoria', 3],
  golden_carrot: ['Zanahoria dorada', 6],
  potato: ['Patata', 1],
  poisonous_potato: ['Patata venenosa', 2],
  baked_potato: ['Patata asada', 5],
  beef: ['Carne cruda', 3],
  cooked_beef: ['Filete asado', 8],
  chicken: ['Pollo crudo', 2],
  cooked_chicken: ['Pollo asado', 6],
  mutton: ['Cordero crudo', 2],
  cooked_mutton: ['Cordero asado', 6],
  porkchop: ['Cerdo crudo', 3],
  cooked_porkchop: ['Cerdo asado', 8],
  rabbit: ['Conejo crudo', 3],
  cooked_rabbit: ['Conejo asado', 5],
  rabbit_stew: ['Estofado de conejo', 10],
  mushroom_stew: ['Estofado de setas', 6],
  suspicious_stew: ['Estofado sospechoso', 6],
  melon_slice: ['Rodaja de sandía', 2],
  sweet_berries: ['Bayas dulces', 2],
  glow_berries: ['Bayas luminosas', 2],
  chorus_fruit: ['Fruta coral', 4],
  cookie: ['Galleta', 2],
  cake: ['Pastel', 7],
  pumpkin_pie: ['Tarta de calabaza', 8],
  honey_bottle: ['Frasco de miel', 6],
  milk_bucket: ['Cubo de leche', 2],
  pufferfish: ['Pez globo', 1],
  salmon: ['Salmón', 2],
  cooked_salmon: ['Salmón cocinado', 6],
  cod: ['Bacalao', 2],
  cooked_cod: ['Bacalao cocinado', 5],
  tropical_fish: ['Pez tropical', 1],
  dried_kelp: ['Algas secas', 1],
  rotten_flesh: ['Carne podrida', 4],
  spider_eye: ['Ojo de araña', 2],
};
const effects: Record<string, string> = {
  healing: 'curación',
  harming: 'daño',
  poison: 'veneno',
  regeneration: 'regeneración',
  swiftness: 'rapidez',
  slowness: 'lentitud',
  night_vision: 'visión nocturna',
  strength: 'fuerza',
  weakness: 'debilidad',
  invisibility: 'invisibilidad',
  leaping: 'salto',
  fire_resistance: 'resistencia al fuego',
  slow_falling: 'caída lenta',
  luck: 'suerte',
  turtle_master: 'maestro tortuga',
  water_breathing: 'respiración acuática',
  weaving: 'tejido',
  oozing: 'rezumado',
  infested: 'infestación',
  wind_charged: 'carga de viento',
  freezing: 'congelación',
  water: 'agua',
};
const labels: Record<string, string> = {
  bow: 'Arco',
  arrow: 'Flecha',
  spectral_arrow: 'Flecha espectral',
  mace: 'Maza',
  trident: 'Tridente',
  shears: 'Tijeras',
  flint_and_steel: 'Mechero',
  brush: 'Pincel',
  spyglass: 'Catalejo',
  fishing_rod: 'Caña de pescar',
  carrot_on_a_stick: 'Caña con zanahoria',
  warped_fungus_on_a_stick: 'Caña con hongo distorsionado',
  bucket: 'Cubo vacío',
  water_bucket: 'Cubo de agua',
  lava_bucket: 'Cubo de lava',
  powder_snow_bucket: 'Cubo de nieve en polvo',
  axolotl_bucket: 'Cubo con ajolote',
  cod_bucket: 'Cubo con bacalao',
  salmon_bucket: 'Cubo con salmón',
  tadpole_bucket: 'Cubo con renacuajo',
  pufferfish_bucket: 'Cubo con pez globo',
  tropical_fish_bucket: 'Cubo con pez tropical',
  amethyst_shard: 'Fragmento de amatista',
  armadillo_scute: 'Escama de armadillo',
  armor_stand: 'Soporte de armadura',
  beetroot_seeds: 'Semillas de remolacha',
  blaze_powder: 'Polvo de blaze',
  blaze_rod: 'Vara de blaze',
  blue_egg: 'Huevo azul',
  bone: 'Hueso',
  bone_meal: 'Polvo de hueso',
  book: 'Libro',
  bowl: 'Cuenco',
  breeze_rod: 'Vara de brisa',
  brick: 'Ladrillo',
  brown_egg: 'Huevo marrón',
  charcoal: 'Carbón vegetal',
  chicken_spawn_egg: 'Huevo de gallina',
  clay_ball: 'Bola de arcilla',
  coal: 'Carbón',
  cocoa_beans: 'Semillas de cacao',
  copper_ingot: 'Lingote de cobre',
  copper_nugget: 'Pepita de cobre',
  cow_spawn_egg: 'Huevo de vaca',
  diamond: 'Diamante',
  dragon_breath: 'Aliento de dragón',
  echo_shard: 'Fragmento de eco',
  egg: 'Huevo',
  emerald: 'Esmeralda',
  enchanted_book: 'Libro encantado',
  ender: 'Ender',
  ender_eye: 'Ojo de ender',
  ender_pearl: 'Perla de ender',
  experience_bottle: 'Frasco de experiencia',
  feather: 'Pluma',
  fermented_spider_eye: 'Ojo de araña fermentado',
  filled_map: 'Mapa explorado',
  fire_charge: 'Carga ígnea',
  firework_rocket: 'Cohete',
  firework_star: 'Estrella de fuegos artificiales',
  flint: 'Pedernal',
  flower_pot: 'Maceta',
  ghast_tear: 'Lágrima de ghast',
  glass_bottle: 'Frasco de cristal',
  glistering_melon_slice: 'Sandía reluciente',
  glow_ink_sac: 'Saco de tinta luminosa',
  glow_item_frame: 'Marco luminoso',
  glowstone_dust: 'Polvo de piedra luminosa',
  goat_horn: 'Cuerno de cabra',
  gold_ingot: 'Lingote de oro',
  gold_nugget: 'Pepita de oro',
  gunpowder: 'Pólvora',
  heart_of_the_sea: 'Corazón del mar',
  honeycomb: 'Panal',
  ink_sac: 'Saco de tinta',
  iron_ingot: 'Lingote de hierro',
  iron_nugget: 'Pepita de hierro',
  item_frame: 'Marco',
  kelp: 'Algas',
  lapis_lazuli: 'Lapislázuli',
  lead: 'Correa',
  leather: 'Cuero',
  magma_cream: 'Crema de magma',
  map: 'Mapa vacío',
  name_tag: 'Etiqueta',
  nautilus_shell: 'Concha de nautilo',
  nether_brick: 'Ladrillo del Nether',
  nether_star: 'Estrella del Nether',
  nether_wart: 'Verruga del Nether',
  netherite_ingot: 'Lingote de netherita',
  netherite_scrap: 'Fragmento de netherita',
  ominous_bottle: 'Frasco ominoso',
  ominous_trial_key: 'Llave ominosa',
  painting: 'Cuadro',
  paper: 'Papel',
  phantom_membrane: 'Membrana de fantasma',
  pig_spawn_egg: 'Huevo de cerdo',
  pitcher_pod: 'Vaina de planta jarra',
  popped_chorus_fruit: 'Fruta coral horneada',
  prismarine_crystals: 'Cristales de prismarina',
  prismarine_shard: 'Fragmento de prismarina',
  pumpkin_seeds: 'Semillas de calabaza',
  quartz: 'Cuarzo',
  rabbit_foot: 'Pata de conejo',
  rabbit_hide: 'Piel de conejo',
  raw_copper: 'Cobre en bruto',
  raw_gold: 'Oro en bruto',
  raw_iron: 'Hierro en bruto',
  redstone: 'Polvo de redstone',
  resin_brick: 'Ladrillo de resina',
  resin_clump: 'Resina',
  saddle: 'Montura',
  shulker_shell: 'Caparazón de shulker',
  slime_ball: 'Bola de slime',
  snowball: 'Bola de nieve',
  stick: 'Palo',
  string: 'Hilo',
  sugar: 'Azúcar',
  torchflower_seeds: 'Semillas de antorcha',
  trial_key: 'Llave de prueba',
  turtle_scute: 'Escama de tortuga',
  wheat: 'Trigo',
  wheat_seeds: 'Semillas de trigo',
  wind_charge: 'Carga de viento',
  potion_bottle_drinkable: 'Frasco para beber',
  potion_bottle_splash: 'Frasco arrojadizo',
  potion_bottle_lingering: 'Frasco persistente',
};
export const totems = new Set([
  'oshdubh',
  'joujy',
  'lokaso',
  'qwert_ksd',
  'l3murr',
  'colusite',
  'totallynotme',
  'totem_of_undying',
]);
export const auxiliary = (id: string) =>
  /^(empty_armor_slot_.+|bow_pulling_\d+|fishing_rod_cast|filled_map_markings|3d_mace)$|(_overlay|_in_hand|_[ns])$/.test(
    id,
  );
export const validKey = (id: string) =>
  typeof id === 'string' &&
  /^[a-z0-9][a-z0-9_/-]{0,127}$/.test(id) &&
  !id.split(/[\/_]/).some((part) => part in Object.prototype) &&
  !auxiliary(id);
export const groups = [
  'Herramientas',
  'Armas',
  'Armaduras',
  'Comida',
  'Pociones',
  'Utilidades',
  'Construcción',
  'Materiales',
  'Tótems',
  'Del pack',
];
export const throws = new Set([
  'egg',
  'blue_egg',
  'brown_egg',
  'snowball',
  'fire_charge',
  'wind_charge',
  'ender_pearl',
  'experience_bottle',
  'firework_rocket',
]);
export const visualEffects = new Set([
  'water_breathing',
  'infested',
  'weaving',
  'oozing',
  'wind_charged',
  'invisibility',
]);
const bottles: Record<string, string> = {
  potion_bottle_drinkable: 'potion',
  potion_bottle_splash: 'splash_potion',
  potion_bottle_lingering: 'lingering_potion',
};
export function describe(id: string) {
  const [family, effect] = (bottles[id] ? bottles[id] + '/water' : id).split('/');
  const kind = id.slice(id.lastIndexOf('_') + 1);
  const material = id.slice(0, -1 - kind.length);
  const slot = armor[material] && armorSlots.find((v) => v === kind);
  const defense = slot ? armor[material]![armorSlots.indexOf(slot)]! : 0;
  const [speed, durability, boost] = tiers[material] ?? [1, 0, 0];
  const tool = !!tiers[material] && ['pickaxe', 'axe', 'shovel', 'hoe', 'spear', 'sword'].includes(kind);
  const weapon =
    ['bow', 'trident', 'mace', 'arrow', 'spectral_arrow'].includes(id) ||
    (tool && ['sword', 'spear'].includes(kind));
  const food = foods[id]?.[1] ?? 0;
  const potion = effect && ['potion', 'splash_potion', 'lingering_potion'].includes(family!);
  const place =
    ['door', 'trapdoor'].includes(kind) ||
    ['armor_stand', 'flower_pot', 'painting', 'item_frame', 'glow_item_frame'].includes(id);
  const name =
    foods[id]?.[0] ??
    labels[id] ??
    (potion
      ? (family === 'potion' ? 'Poción' : family === 'splash_potion' ? 'Arrojadiza' : 'Persistente') +
        ' de ' +
        (effects[effect!] ?? effect)
      : totems.has(id)
        ? 'Tótem · ' + id
        : types[kind] && materials[material]
          ? types[kind] + ' de ' + materials[material]
          : id.replaceAll('_', ' '));
  const category = slot
    ? 'Armaduras'
    : food
      ? 'Comida'
      : potion
        ? 'Pociones'
        : weapon
          ? 'Armas'
          : tool || ['brush', 'shears', 'flint_and_steel', 'fishing_rod', 'spyglass'].includes(id)
            ? 'Herramientas'
            : place
              ? 'Construcción'
              : totems.has(id)
                ? 'Tótems'
                : throws.has(id) ||
                    /bucket$|book$|map$|seeds$|stick$|_egg$|horn$|bottle$|key$|^lead$|^saddle$|^bone_meal$/.test(
                      id,
                    )
                  ? 'Utilidades'
                  : bundledItems.includes(id)
                    ? 'Materiales'
                    : 'Del pack';
  const uses = tool
    ? durability
    : ((
        {
          bow: 384,
          shears: 238,
          fishing_rod: 64,
          flint_and_steel: 64,
          brush: 64,
          trident: 250,
          mace: 500,
        } as Record<string, number>
      )[id] ?? 0);
  const damage = tool
    ? (kind === 'sword' ? 5 : kind === 'axe' ? 6 : kind === 'spear' ? 5 : 2) + boost
    : id === 'mace'
      ? 10
      : id === 'trident'
        ? 9
        : 1;
  const action = slot
    ? 'wear'
    : food || (potion && family === 'potion')
      ? 'eat'
      : id === 'bow'
        ? 'bow'
        : throws.has(id) || potion || id === 'trident'
          ? 'throw'
          : place
            ? 'place'
            : id === 'spyglass'
              ? 'zoom'
              : id === 'fishing_rod'
                ? 'fish'
                : tool || ['brush', 'shears', 'flint_and_steel', 'mace'].includes(id)
                  ? 'mine'
                  : 'hold';
  return {
    id,
    name,
    category,
    action,
    food,
    kind,
    material,
    slot,
    defense,
    uses,
    speed: tool ? speed : 1,
    damage,
    effect: potion ? effect : undefined,
    tool,
    weapon,
  };
}
export type Entry = ReturnType<typeof describe>;
export function itemCatalog(resources: Resources) {
  const ids = new Set(bundledItems);
  for (const path of resources.files.keys())
    if (path.startsWith(itemPrefix) && path.endsWith('.png')) ids.add(path.slice(itemPrefix.length, -4));
  return [...ids]
    .filter(validKey)
    .map(describe)
    .sort(
      (a, b) => groups.indexOf(a.category) - groups.indexOf(b.category) || a.name.localeCompare(b.name, 'es'),
    );
}
