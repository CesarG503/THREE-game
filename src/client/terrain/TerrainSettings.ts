import { normalizeWorld, worldDefaults } from './WorldBiomes';
import type { WorldBiomes } from './WorldBiomes';
import { climateFor, mixtureFor } from '../weather/BiomeManager';
import type { BiomeClimateProfile, Mixture } from '../weather/BiomeManager';
export const BIOMES = ['classic','wetlands','savanna','fields','coast','caves','mesas','temperate','volcanic','jungle','desert'] as const;
export type Biome = (typeof BIOMES)[number];
export type TerrainMode = 'map' | 'custom' | 'infinite';
export type TerrainTool = 'biome' | 'dig' | 'dirt' | 'mud' | 'gravel' | 'sand' | 'vegetation' | 'mountain' | 'lake' | 'rect_flatten' | 'ramp' | 'raise' | 'lower' | 'flatten' | 'water' | 'dry' | 'snow' | 'grass' | 'no_grass' | 'rock' | 'natural';
export interface TerrainStroke {
  /** Runtime only. Not accepted from authored or network map strokes. */
  fracture?:import("../../../server/shared/rift").RiftCast;
  landscape?:string; x2?: number; z2?: number; blend?: number; endHeight?: number;
  tool: TerrainTool; x: number; z: number; radius: number; strength: number; height: number;
}
interface NatureChoice {grassEnabled?:boolean; treeStyle:'polygon'|'mixed'|'ez'; ezRatio:number; natureDensity:number}
export interface TerrainSettings extends NatureChoice {
  enabled: boolean; mode: TerrainMode; seed: number;
  width: number; depth: number; centerX: number; centerZ: number;
  height: number; baseHeight: number; scale: number; octaves: number;
  persistence: number; lacunarity: number; ridges: number; erosion: number;
  chunkSize: number; resolution: number; viewDistance: number;
  waterEnabled: boolean; waterMode: 'sea' | 'painted'; waterLevel: number;
  waterColor: string; waterOpacity: number; waveSpeed: number;
  snowEnabled: boolean; snowLine: number; snowBlend: number; snowSlope: number;
  rockSlope: number; shoreWidth: number;
  biome: Biome;
  world: WorldBiomes;
  climates:Record<string,BiomeClimateProfile>;
  mixtures:Record<string,Mixture>;
  landscapeName:string;
  natureByLandscape:Record<string,NatureChoice>;
  water2: boolean;
  valley: boolean; foliage: boolean;
  dirtColor: string; gravelColor: string; mudColor: string; vegetationColor: string;
  grassColor: string; rockColor: string; sandColor: string; snowColor: string;
  spawnPlateau: number; spawnHeight: number; collision: boolean;
  grassEnabled: boolean;
  grassColorA: string; grassColorB: string;
  grassSpacing: number; grassBladesPerPoint: number; grassClusterRadius: number;
  grassHeightMin: number; grassHeightMax: number;
  grassWidthMin: number; grassWidthMax: number;
  grassBaseDarkness: number; grassColorSamples: number;
  grassWindSpeed: number; grassWindSize: number; grassWindDisplacement: number; grassUpBias: number;
  grassShoreMargin: number; grassShoreFade: number;
  grassSlopeMax: number; grassSlopeFade: number;
  grassSnowFade: number;
  grassPatchScale: number; grassPatchContrast: number;
  grassEdgeFade: number; grassMaxDistance: number;
  strokes: TerrainStroke[];
}
export const DEFAULT_TERRAIN: TerrainSettings = {
  enabled: false, mode: 'map', seed: 137, width: 100, depth: 100, centerX: 0, centerZ: 0,
  height: 35, baseHeight: -4, scale: 70, octaves: 5, persistence: 0.5, lacunarity: 2,
  ridges: 0.35, erosion: 0.3, chunkSize: 32, resolution: 64, viewDistance: 2,
  waterEnabled: true, waterMode: 'sea', waterLevel: 0, waterColor: '#248ca8', waterOpacity: 0.75, waveSpeed: 1,
  snowEnabled: true, snowLine: 20, snowBlend: 5, snowSlope: 0.7, rockSlope: 0.65, shoreWidth: 2,
  world:worldDefaults, landscapeName:'', natureByLandscape:{}, climates:{}, mixtures:{}, biome: 'classic', treeStyle: 'polygon', ezRatio: 0.5, natureDensity: 1, water2: false,
  valley: false, foliage: true,
  dirtColor: '#ad8057', gravelColor: '#aea79a', mudColor: '#72503d', vegetationColor: '#53843b',
  grassColor: '#88b946', rockColor: '#aba698', sandColor: '#e4c58a', snowColor: '#edf5ff',
  spawnPlateau: 8, spawnHeight: 1, collision: true,
  grassEnabled: true,
  grassColorA: '#b7d958', grassColorB: '#49913c',
  grassSpacing: 0.32, grassBladesPerPoint: 18, grassClusterRadius: 0.26,
  grassHeightMin: 0.21, grassHeightMax: 0.46,
  grassWidthMin: 0.046, grassWidthMax: 0.103,
  grassBaseDarkness: 0.47, grassColorSamples: 4,
  grassWindSpeed: 0.8, grassWindSize: 1.5, grassWindDisplacement: 0.12, grassUpBias: 1.5,
  grassShoreMargin: 1.2, grassShoreFade: 3.0,
  grassSlopeMax: 0.65, grassSlopeFade: 0.3,
  grassSnowFade: 4.0,
  grassPatchScale: 28, grassPatchContrast: 0.45,
  grassEdgeFade: 4.0, grassMaxDistance: 40,
  strokes: [],
};
const limits: Partial<Record<keyof TerrainSettings, [number, number]>> = {
  ezRatio: [0,1], natureDensity: [0,2],
  seed: [0, 2147483647], width: [10, 100000], depth: [10, 100000], centerX: [-1e6, 1e6], centerZ: [-1e6, 1e6],
  height: [0, 1000], baseHeight: [-2000, 2000], scale: [5, 5000], octaves: [1, 12], persistence: [0.1, 0.9],
  lacunarity: [1.2, 3], ridges: [0, 1], erosion: [0, 3], chunkSize: [16, 256], resolution: [8, 128], viewDistance: [1, 4],
  waterLevel: [-2000, 2000], waterOpacity: [0.05, 1], waveSpeed: [0, 5], snowLine: [-2000, 3000], snowBlend: [0.1, 200],
  snowSlope: [0, 2], rockSlope: [0.05, 3], shoreWidth: [0.1, 100], spawnPlateau: [0, 200], spawnHeight: [-2000, 2000],
  grassSpacing: [0.2, 5], grassBladesPerPoint: [1, 60], grassClusterRadius: [0.05, 3],
  grassHeightMin: [0.05, 3], grassHeightMax: [0.05, 4],
  grassWidthMin: [0.01, 0.5], grassWidthMax: [0.01, 0.8],
  grassBaseDarkness: [0, 1], grassColorSamples: [2, 12],
  grassWindSpeed: [0, 5], grassWindSize: [0.2, 15], grassWindDisplacement: [0, 2], grassUpBias: [0, 5],
  grassShoreMargin: [-5, 50], grassShoreFade: [0.1, 50],
  grassSlopeMax: [0.05, 3], grassSlopeFade: [0.05, 2],
  grassSnowFade: [0.1, 50],
  grassPatchScale: [2, 200], grassPatchContrast: [0, 1],
  grassEdgeFade: [0, 50], grassMaxDistance: [15, 72],
};
const integerFields = new Set(['seed', 'octaves', 'resolution', 'viewDistance', 'grassBladesPerPoint', 'grassColorSamples']);
export function normalizeTerrain(raw: Partial<TerrainSettings> | null = {}): TerrainSettings {
  // Offer the valley on new maps. Older saved recipes keep their original relief.
  const fresh = !raw || !Object.keys(raw).length;
  const input:Partial<TerrainSettings> = fresh ? {...TERRAIN_PRESETS['Valle de montaña'],treeStyle:'mixed',landscapeName:'Valle de montaña'} : raw;
  const result = { ...DEFAULT_TERRAIN, strokes: [] } as TerrainSettings;
  for (const key of Object.keys(limits) as (keyof TerrainSettings)[]) {
    const [min, max] = limits[key]!;
    const value = Number(input[key] ?? DEFAULT_TERRAIN[key]);
    let n = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : Number(DEFAULT_TERRAIN[key]);
    if (integerFields.has(key)) n = Math.round(n);
    (result as any)[key] = n;
  }
  for (const key of ['enabled', 'waterEnabled', 'snowEnabled', 'collision', 'grassEnabled', 'valley', 'foliage', 'water2'] as const) result[key] = typeof input[key] === 'boolean' ? input[key] : DEFAULT_TERRAIN[key];
  for (const key of ['dirtColor', 'gravelColor', 'mudColor', 'vegetationColor', 'waterColor', 'grassColor', 'rockColor', 'sandColor', 'snowColor', 'grassColorA', 'grassColorB'] as const) result[key] = /^#[\da-f]{6}$/i.test(input[key] || '') ? input[key]! : DEFAULT_TERRAIN[key];
  result.grassHeightMax = Math.max(result.grassHeightMin, result.grassHeightMax);
  result.grassWidthMax = Math.max(result.grassWidthMin, result.grassWidthMax);
  result.mode = ['map', 'custom', 'infinite'].includes(input.mode!) ? input.mode! : 'map';
  result.biome = BIOMES.includes(input.biome!) ? input.biome! : 'classic';
  result.treeStyle = input.treeStyle==='mixed'||input.treeStyle==='ez' ? input.treeStyle : 'polygon';
  result.landscapeName = Object.hasOwn(TERRAIN_PRESETS,input.landscapeName??'') ? input.landscapeName! :
    Object.keys(TERRAIN_PRESETS).find(k=>TERRAIN_PRESETS[k]!.biome===result.biome) ?? '';
  result.world=normalizeWorld(input.world,Object.keys(TERRAIN_PRESETS));
  result.climates={};
  result.mixtures={};
  // Existing maps keep their lighting and distribution until the author opts in.
  for (const key of [...Object.keys(TERRAIN_PRESETS),'custom']) {
    const active=key===(result.landscapeName||'custom');
    if(result.world.enabled && result.world.weights[key]) {
      result.climates[key]=climateFor(key,input.climates?.[key]);
      result.mixtures[key]=mixtureFor(key,input.mixtures?.[key]);
      continue;
    }
    if (active || input.climates?.[key]) result.climates[key]=climateFor(key,input.climates?.[key]??{enabled:fresh||(result.biome==='jungle'||result.biome==='desert')});
    if (active || input.mixtures?.[key]) result.mixtures[key]=mixtureFor(key,input.mixtures?.[key]??{enabled:(result.biome==='jungle'||result.biome==='desert')});
  }
  result.natureByLandscape={};
  for(const key of Object.keys(TERRAIN_PRESETS)) {
    const choice=input.natureByLandscape?.[key];
    if(!choice || !['polygon','mixed','ez'].includes(choice.treeStyle)) continue;
    if(!Number.isFinite(choice.ezRatio)||!Number.isFinite(choice.natureDensity)) continue;
    result.natureByLandscape[key]={treeStyle:choice.treeStyle,ezRatio:Math.min(1,Math.max(0,choice.ezRatio)),
      natureDensity:Math.min(2,Math.max(0,choice.natureDensity)),
      ...(typeof choice.grassEnabled==='boolean'?{grassEnabled:choice.grassEnabled}:{})};
  }
  result.waterMode = input.waterMode === 'painted' ? 'painted' : 'sea';
  const coordinate = (value: number) => Math.max(-1e6, Math.min(1e6, value));
  const endpoint = (value: number | undefined, origin: number) => coordinate(Number.isFinite(value) ? Math.max(coordinate(origin)-2000, Math.min(coordinate(origin)+2000,value!)) : origin);
  const tools = ['biome','dig', 'dirt', 'mud', 'gravel', 'sand', 'vegetation', 'mountain', 'lake', 'rect_flatten', 'ramp', 'raise', 'lower', 'flatten', 'water', 'dry', 'snow', 'grass', 'no_grass', 'rock', 'natural'];
  result.strokes = Array.isArray(input.strokes) ? input.strokes.filter(s => s && (s.tool!=='biome'||Object.hasOwn(TERRAIN_PRESETS,s.landscape??'')) && tools.includes(s.tool) && [s.x, s.z, s.radius, s.strength, s.height].every(Number.isFinite)).map(s => ({
    tool: s.tool, ...(s.tool==='biome'?{landscape:s.landscape}:{}), x: coordinate(s.x), z: coordinate(s.z),
    ...((s.tool === 'rect_flatten' || s.tool === 'ramp') ? {
      x2: endpoint(s.x2, s.x),
      z2: endpoint(s.z2, s.z),
      blend: Number.isFinite(s.blend) ? Math.max(0.1,Math.min(200,s.blend!)) : 8,
      endHeight: Math.max(-2000,Math.min(2000,Number.isFinite(s.endHeight) ? s.endHeight! : s.height)),
    } : {}),
    radius: s.tool === 'dig' ? Math.max(0.25, Math.min(64, s.radius)) : Math.max(1, Math.min(500, s.radius)), strength: Math.max(0, Math.min(100, s.strength)), height: s.tool === 'dig' ? Math.max(-1e6, Math.min(1e6, s.height)) : Math.max(-2000, Math.min(2000, s.height)),
  })) : [];
  return result;
}
export const voxelHeight = (s:TerrainSettings) => Math.max(s.chunkSize/s.resolution,s.height/96);
export const minimumShovelRadius = (s:TerrainSettings) => Math.max(0.5,voxelHeight(s)*1.6);
export interface TerrainBounds { minX: number; maxX: number; minZ: number; maxZ: number }
export function terrainBounds(settings: TerrainSettings, environment: any): TerrainBounds | null {
  if (settings.mode === 'infinite') return null;
  let width = settings.width, depth = settings.depth, x = settings.centerX, z = settings.centerZ;
  if (settings.mode === 'map') {
    width = Math.max(10, Number(environment.mapSizeX) || 100);
    depth = environment.shapeType === 'circle' ? width : Math.max(10, Number(environment.mapSizeZ) || 100);
    x = z = 0;
    if (environment.shapeType === 'custom' && environment.customGrid?.length) {
      const size = Number(environment.customCellSize) || 10;
      const cells = environment.customGrid.map((key: string) => key.split(',').map(Number)).filter((p: number[]) => p.length === 2 && p.every(Number.isFinite));
      if (cells.length) {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const [cx, cz] of cells) { minX = Math.min(minX, cx * size - size / 2); maxX = Math.max(maxX, cx * size + size / 2); minZ = Math.min(minZ, cz * size - size / 2); maxZ = Math.max(maxZ, cz * size + size / 2); }
        return { minX, maxX, minZ, maxZ };
      }
    }
  }
  return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
}
const landscape = {
  snowEnabled:false, waterEnabled:true, water2:true, spawnPlateau:3, spawnHeight:1,
  ridges:0.08, grassShoreMargin:0.12, grassShoreFade:0.86, grassPatchContrast:0.32,
  treeStyle:'mixed', rockSlope:0.92,
} as const;
export const TERRAIN_PRESETS: Record<string, Partial<TerrainSettings>> = {
  'Valle de montaña': {
    valley: true, spawnHeight: 3, spawnPlateau: 4, baseHeight: 3, height: 30, scale: 56,
    rockSlope: 1.1, snowLine: 22, grassSlopeMax: 1.04, grassShoreMargin: 0.45, grassShoreFade: 1.4,
    grassPatchContrast: 0.26, rockColor: '#bc9971', grassColor: '#98c249', grassColorA: '#c7e868', grassColorB: '#68aa42',
  },
  'Pradera de granito': {
    valley: true, spawnHeight: 4, spawnPlateau: 5, baseHeight: 4, height: 24, scale: 48,
    rockSlope: 1, snowLine: 17, grassSlopeMax: 0.94, grassColor: '#5a9b43', rockColor: '#a7adb1',
    dirtColor: '#aa9880', grassColorA: '#86bf4d', grassColorB: '#368141', grassHeightMax: 0.31,
  },
  'Montañas alpinas': { height: 60, scale: 100, ridges: 0.65, erosion: 0.5, baseHeight: -8, snowLine: 28, waterLevel: 0, snowEnabled: true, waterEnabled: true },
  'Colinas y lagos': { height: 22, scale: 60, ridges: 0.1, erosion: 0.3, baseHeight: -7, snowLine: 30, waterLevel: 0, snowEnabled: false, waterEnabled: true },
  'Archipiélago': { height: 35, scale: 55, ridges: 0.2, erosion: 0.1, baseHeight: -20, snowLine: 40, waterLevel: 0, snowEnabled: false, waterEnabled: true },
  'Desierto': {
    biome:'desert', height:14, scale:34, ridges:0.08, erosion:0.45, baseHeight:0.8,
    spawnHeight:3, spawnPlateau:3, snowEnabled:false, waterEnabled:true, grassEnabled:false,
    waterColor:'#168989', grassColor:'#bc9a59', rockColor:'#965533', sandColor:'#f4b16a',
    gravelColor:'#a86d45',dirtColor:'#cf8754',rockSlope:1.32,shoreWidth:.7,
  },
  'Detallista': {
    height: 115, baseHeight: -10, scale: 130, octaves: 9, persistence: 0.52, lacunarity: 2.05, ridges: 0.45, erosion: 1.1,
    resolution: 64, viewDistance: 3, spawnPlateau: 0,
    waterEnabled: true, waterMode: 'sea', waterLevel: 16, shoreWidth: 2.5, waterColor: '#4c6d89', waterOpacity: 0.88,
    snowEnabled: true, snowLine: 70, snowBlend: 10, snowSlope: 0.85, rockSlope: 0.38,
    grassColor: '#5c8a3c', rockColor: '#8d7f6e', sandColor: '#9c927d', snowColor: '#f3f7ff',
    grassEnabled: true, grassColorA: '#55aa22', grassColorB: '#266611',
    grassSlopeMax: 0.42, grassSlopeFade: 0.22, grassShoreMargin: 0.8, grassShoreFade: 2.5,
  },
  'Pantano y humedales': {
    ...landscape, biome:'wetlands', baseHeight:0.05, height:5, scale:18, spawnHeight:0.65,
    grassColor:'#507339', vegetationColor:'#295637', mudColor:'#503d2f', waterColor:'#21534b',
    grassColorA:'#97b958', grassColorB:'#367055', shoreWidth:0.62, waveSpeed:0.13, ezRatio:0.7,
  },
  'Sabana': {
    ...landscape, biome:'savanna', height:9, baseHeight:1.65, scale:48, treeStyle:'polygon',
    grassColor:'#ceaf58', vegetationColor:'#b7a052', dirtColor:'#b76a38', rockColor:'#b75c44',
    grassColorA:'#ebd57c', grassColorB:'#ac863a', grassHeightMax:0.67, grassSpacing:0.39,
    shoreWidth:0.7, waterColor:'#79aca2', waveSpeed:0.26,
  },
  'Campo y praderas': {
    ...landscape, biome:'fields', height:10, scale:41, baseHeight:2.6, spawnHeight:2.2,
    grassColor:'#80ac4e', vegetationColor:'#d4a641', grassColorA:'#b2d160', grassColorB:'#649341',
    waterColor:'#3d8583', shoreWidth:0.65, dirtColor:'#af8051', waveSpeed:1.5,
  },
  'Costa y acantilados': {
    ...landscape, biome:'coast', height:27, scale:38, baseHeight:0, spawnHeight:1.52, shoreWidth:3.6,
    rockColor:'#937466', sandColor:'#f2c995', grassColor:'#7d993f', waterColor:'#168799',
    grassColorA:'#c0c55b', grassColorB:'#709448', waveSpeed:1.3, waterOpacity:0.89,
  },
  'Cuevas y cavernas': {
    ...landscape, biome:'caves', height:18, scale:27, baseHeight:0, spawnHeight:0.88,
    grassEnabled:false, rockColor:'#665549', gravelColor:'#7e7368', dirtColor:'#483b32',
    mudColor:'#403d42', waterColor:'#197381', shoreWidth:0.9, waveSpeed:1.7,
  },
  'Mesetas y altiplanos': {
    ...landscape, biome:'mesas', height:26, baseHeight:1, scale:36, spawnHeight:1.3,
    waterEnabled:false, rockColor:'#b15a37', dirtColor:'#c68048', gravelColor:'#9e6348',
    grassColor:'#b09b53', vegetationColor:'#898048', grassSpacing:0.62, grassHeightMax:0.28,
    grassColorA:'#cca95e', grassColorB:'#807447', treeStyle:'polygon',
  },
  'Bosque templado': {
    ...landscape, biome:'temperate', height:21, scale:44, baseHeight:3.4, spawnHeight:2.5,
    grassColor:'#638345', vegetationColor:'#6c6433', dirtColor:'#86492d', waterColor:'#255154',
    grassColorA:'#93aa46', grassColorB:'#456434', grassHeightMax:0.29, ezRatio:0.68, waveSpeed:0.48,
  },
  'Terreno volcánico': {
    ...landscape, biome:'volcanic', height:30, scale:38, baseHeight:1.2, spawnHeight:2.1,
    waterEnabled:false, grassEnabled:false, rockColor:'#332e34', gravelColor:'#6c6265',
    dirtColor:'#302429', mudColor:'#492c26', treeStyle:'polygon', ridges:0.45,
  },
  'Selva tropical': {
    ...landscape, biome:'jungle', height:16, baseHeight:2.6, scale:34, spawnHeight:2.2,
    ezRatio:0.64, natureDensity:1.25, grassColor:'#487633', grassColorA:'#9ec853', grassColorB:'#34863f',
    waterColor:'#3a9f90', grassHeightMax:0.49, mudColor:'#564332', rockColor:'#718276',
  },
};

export function applyLandscape(current:TerrainSettings, name:string):TerrainSettings {
  if(!Object.hasOwn(TERRAIN_PRESETS,name)) return current;
  const {mode,width,depth,centerX,centerZ,seed,strokes,natureByLandscape}=current;
  const alpine=name==='Montañas alpinas';
  const patch:Partial<TerrainSettings>=alpine ? {spawnHeight:25,treeStyle:'mixed'} :
    TERRAIN_PRESETS[name]!.valley ? {treeStyle:'mixed'} : {};
  return normalizeTerrain({...DEFAULT_TERRAIN,...TERRAIN_PRESETS[name],...patch,...natureByLandscape[name],
    climates:{...current.climates,[name]:current.climates?.[name]??climateFor(name)},
    mixtures:{...current.mixtures,[name]:current.mixtures?.[name]??mixtureFor(name)},
    landscapeName:name,natureByLandscape,world:{...current.world,enabled:false},enabled:true,mode,width,depth,centerX,centerZ,seed,strokes});
}
