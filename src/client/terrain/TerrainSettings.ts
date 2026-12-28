export type TerrainMode = 'map' | 'custom' | 'infinite';
export type TerrainTool = 'dig' | 'dirt' | 'mud' | 'gravel' | 'sand' | 'vegetation' | 'mountain' | 'lake' | 'rect_flatten' | 'ramp' | 'raise' | 'lower' | 'flatten' | 'water' | 'dry' | 'snow' | 'grass' | 'no_grass' | 'rock' | 'natural';
export interface TerrainStroke {
  x2?: number; z2?: number; blend?: number; endHeight?: number;
  tool: TerrainTool; x: number; z: number; radius: number; strength: number; height: number;
}
export interface TerrainSettings {
  enabled: boolean; mode: TerrainMode; seed: number;
  width: number; depth: number; centerX: number; centerZ: number;
  height: number; baseHeight: number; scale: number; octaves: number;
  persistence: number; lacunarity: number; ridges: number; erosion: number;
  chunkSize: number; resolution: number; viewDistance: number;
  waterEnabled: boolean; waterMode: 'sea' | 'painted'; waterLevel: number;
  waterColor: string; waterOpacity: number; waveSpeed: number;
  snowEnabled: boolean; snowLine: number; snowBlend: number; snowSlope: number;
  rockSlope: number; shoreWidth: number;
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
  const input = raw && Object.keys(raw).length ? raw : TERRAIN_PRESETS['Valle de montaña']!;
  const result = { ...DEFAULT_TERRAIN, strokes: [] } as TerrainSettings;
  for (const key of Object.keys(limits) as (keyof TerrainSettings)[]) {
    const [min, max] = limits[key]!;
    const value = Number(input[key] ?? DEFAULT_TERRAIN[key]);
    let n = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : Number(DEFAULT_TERRAIN[key]);
    if (integerFields.has(key)) n = Math.round(n);
    (result as any)[key] = n;
  }
  for (const key of ['enabled', 'waterEnabled', 'snowEnabled', 'collision', 'grassEnabled', 'valley', 'foliage'] as const) result[key] = typeof input[key] === 'boolean' ? input[key] : DEFAULT_TERRAIN[key];
  for (const key of ['dirtColor', 'gravelColor', 'mudColor', 'vegetationColor', 'waterColor', 'grassColor', 'rockColor', 'sandColor', 'snowColor', 'grassColorA', 'grassColorB'] as const) result[key] = /^#[\da-f]{6}$/i.test(input[key] || '') ? input[key]! : DEFAULT_TERRAIN[key];
  result.grassHeightMax = Math.max(result.grassHeightMin, result.grassHeightMax);
  result.grassWidthMax = Math.max(result.grassWidthMin, result.grassWidthMax);
  result.mode = ['map', 'custom', 'infinite'].includes(input.mode!) ? input.mode! : 'map';
  result.waterMode = input.waterMode === 'painted' ? 'painted' : 'sea';
  const coordinate = (value: number) => Math.max(-1e6, Math.min(1e6, value));
  const endpoint = (value: number | undefined, origin: number) => coordinate(Number.isFinite(value) ? Math.max(coordinate(origin)-2000, Math.min(coordinate(origin)+2000,value!)) : origin);
  const tools = ['dig', 'dirt', 'mud', 'gravel', 'sand', 'vegetation', 'mountain', 'lake', 'rect_flatten', 'ramp', 'raise', 'lower', 'flatten', 'water', 'dry', 'snow', 'grass', 'no_grass', 'rock', 'natural'];
  result.strokes = Array.isArray(input.strokes) ? input.strokes.filter(s => s && tools.includes(s.tool) && [s.x, s.z, s.radius, s.strength, s.height].every(Number.isFinite)).map(s => ({
    tool: s.tool, x: coordinate(s.x), z: coordinate(s.z),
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
  'Desierto': { height: 20, scale: 90, ridges: 0.2, erosion: 0.8, baseHeight: 0, snowEnabled: false, waterEnabled: false, grassEnabled: false, grassColor: '#bc9a59', rockColor: '#90734e' },
  'Detallista': {
    height: 115, baseHeight: -10, scale: 130, octaves: 9, persistence: 0.52, lacunarity: 2.05, ridges: 0.45, erosion: 1.1,
    resolution: 64, viewDistance: 3, spawnPlateau: 0,
    waterEnabled: true, waterMode: 'sea', waterLevel: 16, shoreWidth: 2.5, waterColor: '#4c6d89', waterOpacity: 0.88,
    snowEnabled: true, snowLine: 70, snowBlend: 10, snowSlope: 0.85, rockSlope: 0.38,
    grassColor: '#5c8a3c', rockColor: '#8d7f6e', sandColor: '#9c927d', snowColor: '#f3f7ff',
    grassEnabled: true, grassColorA: '#55aa22', grassColorB: '#266611',
    grassSlopeMax: 0.42, grassSlopeFade: 0.22, grassShoreMargin: 0.8, grassShoreFade: 2.5,
  },
};
