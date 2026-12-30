import { families, heads, groups as headGroups, axisBlock } from './Families';
type Choice = Record<string, string[]>;
const toggle = ['false', 'true'],
  levels = ['1', '2', '3', '4'],
  age = ['0', '1', '2'];
const axis = ['y', 'x', 'z'],
  facing = ['up', 'north', 'east', 'south', 'west', 'down'];
const powered = { powered: toggle };
export const categories: Record<string, Record<string, string>> = {
  Construcción: {
    oak_fence_gate: 'Puerta de valla',
    scaffolding: 'Andamio',
    chain: 'Cadena',
    lightning_rod: 'Pararrayos',
    ladder: 'Escalera de mano',
  },
  Decoración: {
    chest: 'Cofre',
    ender_chest: 'Cofre de Ender',
    oak_sign: 'Cartel',
    oak_hanging_sign: 'Cartel colgante',
    painting: 'Cuadro',
    item_frame: 'Marco',
    flower_pot: 'Maceta',
    player_head: 'Cabeza',
    skeleton_skull: 'Calavera',
    candle: 'Vela',
    lantern: 'Linterna',
    armor_stand: 'Soporte de armadura',
    bell: 'Campana',
  },
  Taller: {
    lectern: 'Atril',
    stonecutter: 'Cortapiedras',
    grindstone: 'Afilador',
    enchanting_table: 'Mesa de encantamientos',
    brewing_stand: 'Soporte para pociones',
    cauldron: 'Caldero',
    anvil: 'Yunque',
  },
  Naturaleza: {
    red_mushroom: 'Seta roja',
    brown_mushroom: 'Seta marrón',
    vine: 'Lianas',
    glow_lichen: 'Liquen luminoso',
    sugar_cane: 'Caña de azúcar',
    bamboo: 'Bambú',
    big_dripleaf: 'Hoja de goteo grande',
    small_dripleaf: 'Hoja de goteo pequeña',
    lily_pad: 'Nenúfar',
    cocoa: 'Cacao',
    turtle_egg: 'Huevos de tortuga',
    sniffer_egg: 'Huevo de sniffer',
    pointed_dripstone: 'Espeleotema',
    amethyst_cluster: 'Cúmulo de amatista',
    brain_coral_fan: 'Coral de abanico',
    pink_petals: 'Pétalos rosas',
  },
  Mecanismos: {
    tripwire_hook: 'Gancho de cuerda',
    lever: 'Palanca',
    stone_button: 'Botón de piedra',
    oak_pressure_plate: 'Placa de presión',
    repeater: 'Repetidor',
    comparator: 'Comparador',
    hopper: 'Tolva',
    tripwire: 'Cuerda',
    sculk_sensor: 'Sensor de sculk',
    sculk_catalyst: 'Catalizador de sculk',
  },
  Terreno: { dirt_path: 'Camino de tierra', farmland: 'Tierra de cultivo', soul_sand: 'Arena de almas' },
  Especiales: {
    end_rod: 'Vara del End',
    dragon_egg: 'Huevo de dragón',
    cake: 'Pastel',
    end_portal_frame: 'Marco del portal del End',
  },
};
const groups: Record<string, string> = Object.create(null);
for (const [group, entries] of Object.entries(categories)) for (const id in entries) groups[id] = group;
for (const [group, items] of Object.entries({
  Construcción:
    'oak_stairs oak_slab oak_fence cobblestone_wall glass_pane iron_bars oak_door oak_trapdoor glass',
  Terreno: 'dirt grass_block gravel sand snow water lava',
  Naturaleza: 'oak_leaves short_grass fern cactus poppy dandelion oak_log',
  Decoración: 'bookshelf red_bed red_carpet torch glowstone',
  Taller: 'crafting_table',
  Mecanismos: 'rail',
  Especiales: 'fire',
}))
  for (const id of items.split(' ')) groups[id] = group;
export function category(id: string) {
  return groups[id] || headGroups[id] || 'Materiales';
}
export const extraBlocks = Object.values(categories).flatMap((group) => Object.entries(group));
export const passThrough = new Set(
  'vine glow_lichen tripwire tripwire_hook painting item_frame red_mushroom brown_mushroom sugar_cane pink_petals brain_coral_fan lever stone_button oak_sign oak_hanging_sign ladder small_dripleaf'.split(
    ' ',
  ),
);
export const choices: Record<string, Choice> = {
  oak_fence_gate: { open: toggle },
  chain: { axis },
  oak_log: { axis },
  lightning_rod: { facing },
  amethyst_cluster: { facing },
  end_rod: { facing },
  scaffolding: { bottom: toggle },
  lantern: { hanging: toggle },
  candle: { candles: levels, lit: ['true', 'false'] },
  chest: { open: toggle },
  ender_chest: { open: toggle },
  oak_sign: { mount: ['floor', 'wall'] },
  oak_hanging_sign: { attached: toggle },
  item_frame: { display: ['empty', 'diamond', 'gold', 'emerald'] },
  painting: { design: ['landscape', 'sunset', 'night'] },
  flower_pot: { plant: ['empty', 'poppy', 'dandelion', 'fern', 'red_mushroom'] },
  armor_stand: { arms: toggle },
  bell: { attachment: ['floor', 'ceiling', 'single_wall'] },
  player_head: { variant: ['brown', 'dark', 'gold'] },
  skeleton_skull: { mount: ['floor', 'wall'] },
  lectern: { has_book: toggle },
  grindstone: { face: ['floor', 'wall', 'ceiling'] },
  brewing_stand: { bottles: ['0', '1', '2', '3'] },
  cauldron: { level: ['0', '1', '2', '3'] },
  anvil: { damage: age },
  bamboo: { leaves: ['none', 'small', 'large'] },
  big_dripleaf: { tilt: ['none', 'partial', 'full'] },
  cocoa: { age },
  turtle_egg: { eggs: levels, hatch: age },
  sniffer_egg: { hatch: age },
  pointed_dripstone: {
    vertical_direction: ['up', 'down'],
    thickness: ['tip', 'frustum', 'middle', 'base', 'tip_merge'],
  },
  pink_petals: { flower_amount: levels },
  lever: { ...powered, face: ['floor', 'wall', 'ceiling'] },
  tripwire_hook: powered,
  stone_button: { ...powered, face: ['wall', 'floor', 'ceiling'] },
  oak_pressure_plate: powered,
  repeater: { ...powered, delay: levels },
  comparator: { ...powered, mode: ['compare', 'subtract'] },
  hopper: { facing: ['down', 'north', 'south', 'east', 'west'] },
  rail: { shape: ['north_south', 'east_west'] },
  tripwire: { attached: toggle },
  sculk_sensor: { sculk_sensor_phase: ['inactive', 'active'] },
  sculk_catalyst: { bloom: toggle },
  farmland: { moisture: ['0', '1', '2', '3', '4', '5', '6', '7'] },
  cake: { bites: ['0', '1', '2', '3', '4', '5', '6'] },
  end_portal_frame: { eye: toggle },
  oak_door: { hinge: ['left', 'right'] },
  oak_trapdoor: { half: ['bottom', 'top'] },
  oak_slab: { type: ['bottom', 'top', 'double'] },
  oak_stairs: { shape: ['straight', 'inner_left', 'inner_right', 'outer_left', 'outer_right'] },
  grass_block: { snowy: toggle },
  vine: { mount: ['wall', 'ceiling'] },
  glow_lichen: { mount: ['wall', 'floor', 'ceiling'] },
  water: { level: ['0', '1', '2', '3', '4', '5', '6', '7'] },
  lava: { level: ['0', '1', '2', '3', '4', '5', '6', '7'] },
};
for (const [root, entries] of families)
  for (const id of entries.keys()) {
    if (axisBlock(id)) choices[id] = { axis };
    else if (
      choices[root] &&
      !choices[id] &&
      !['snow', 'vine', 'grass_block', 'flower_pot', 'cauldron', 'anvil'].includes(root)
    )
      choices[id] = choices[root]!;
  }
for (const [id] of heads) if (axisBlock(id)) choices[id] = { axis };
for (const id of [
  'furnace',
  'blast_furnace',
  'smoker',
  'campfire',
  'soul_campfire',
  'redstone_lamp',
  'redstone_torch',
])
  choices[id] = { lit: toggle };
for (const id of ['powered_rail', 'activator_rail', 'detector_rail'])
  choices[id] = { ...choices.rail, ...powered };
for (const id of families.get('copper_bulb')!.keys()) choices[id] = { lit: toggle, ...powered };
for (const id of [
  'wheat',
  'carrots',
  'potatoes',
  'beetroots',
  'sweet_berry_bush',
  'nether_wart',
  'frosted_ice',
])
  choices[id] = {
    age: Array.from({ length: ['wheat', 'carrots', 'potatoes'].includes(id) ? 8 : 4 }, (_, i) => String(i)),
  };
choices.sea_pickle = { pickles: levels };
choices.water_cauldron = choices.powder_snow_cauldron = { level: ['1', '2', '3'] };
choices.nether_portal = { axis: ['x', 'z'] };
choices.barrel = { open: toggle };
choices.daylight_detector = { inverted: toggle };
choices.composter = { level: Array.from({ length: 9 }, (_, i) => String(i)) };
choices.observer = powered;
choices.cave_vines = { berries: toggle };
choices.redstone_wire = powered;
export const labels: Record<string, string> = {
  pickles: 'Pepinos',
  berries: 'Bayas',
  inverted: 'Invertido',
  axis: 'Eje',
  facing: 'Orientación',
  up: 'Arriba',
  down: 'Abajo',
  north: 'Norte',
  east: 'Este',
  south: 'Sur',
  west: 'Oeste',
  straight: 'Recta',
  inner_left: 'Interior izquierda',
  inner_right: 'Interior derecha',
  outer_left: 'Exterior izquierda',
  outer_right: 'Exterior derecha',
  bottom: 'Inferior',
  hanging: 'Colgante',
  candles: 'Velas',
  lit: 'Encendido',
  mount: 'Montaje',
  floor: 'Suelo',
  wall: 'Pared',
  ceiling: 'Techo',
  single_wall: 'Pared',
  attached: 'Sujeción',
  display: 'Contenido',
  empty: 'Vacío',
  diamond: 'Diamante',
  gold: 'Oro',
  emerald: 'Esmeralda',
  design: 'Diseño',
  landscape: 'Paisaje',
  sunset: 'Atardecer',
  night: 'Noche',
  plant: 'Planta',
  poppy: 'Amapola',
  dandelion: 'Diente de león',
  fern: 'Helecho',
  red_mushroom: 'Seta roja',
  arms: 'Brazos',
  attachment: 'Soporte',
  variant: 'Variante',
  dark: 'Oscuro',
  brown: 'Castaño',
  has_book: 'Con libro',
  face: 'Montaje',
  bottles: 'Pociones',
  level: 'Nivel',
  damage: 'Desgaste',
  leaves: 'Hojas',
  none: 'Ninguno',
  small: 'Pequeñas',
  large: 'Grandes',
  tilt: 'Inclinación',
  partial: 'Parcial',
  full: 'Completa',
  age: 'Maduración',
  eggs: 'Huevos',
  hatch: 'Grietas',
  vertical_direction: 'Dirección',
  thickness: 'Grosor',
  tip: 'Punta',
  frustum: 'Tronco',
  middle: 'Centro',
  base: 'Base',
  tip_merge: 'Unión',
  flower_amount: 'Flores',
  powered: 'Activado',
  delay: 'Retardo',
  mode: 'Modo',
  compare: 'Comparar',
  subtract: 'Restar',
  shape: 'Dirección',
  north_south: 'Norte–sur',
  east_west: 'Este–oeste',
  sculk_sensor_phase: 'Fase',
  inactive: 'Inactivo',
  active: 'Activo',
  bloom: 'Floración',
  moisture: 'Humedad',
  bites: 'Mordiscos',
  eye: 'Con ojo',
  hinge: 'Bisagra',
  left: 'Izquierda',
  right: 'Derecha',
  double: 'Doble',
};
