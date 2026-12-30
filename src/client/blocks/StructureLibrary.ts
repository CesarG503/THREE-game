import type { PlatformPrefabDto, PrefabDataPayload } from '../editor/prefabs/PrefabTypes';
import { parseStructure, decode, structureType, type Structure } from './StructureData';

function preview(data: Structure) {
  const [w, h, l] = data.size,
    grid = decode(data);
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  const colors = data.palette.map((p) => {
    const id = p.id;
    if (/black|obsidian/.test(id)) return '#34323c';
    if (/white|birch/.test(id)) return '#e6dfce';
    if (/light_gray|smooth/.test(id)) return '#beb9b4';
    if (/gray|stone|andesite/.test(id)) return '#787984';
    if (/water|blue/.test(id)) return '#379aef';
    if (/leaves|grass|green/.test(id)) return '#71b94d';
    if (/torch|lantern|gold/.test(id)) return '#ffd257';
    if (/planks|fence|slab/.test(id)) return '#cca167';
    if (/mangrove|red|acacia/.test(id)) return '#b86a49';
    return '#825439';
  });
  const s = Math.min(214 / (0.88 * l + 0.48 * w), 140 / (h + 0.44 * w + 0.24 * l));
  // Far-to-near projection, skipping the interior of each volume.
  ctx.translate(120, 80);
  ctx.scale(s, s);
  const draw = (x: number, y: number, z: number, fill: string) => {
    const u = 0.88 * (z - l / 2) - 0.48 * (x - w / 2),
      v = h / 2 - y + 0.44 * (x - w / 2) + 0.24 * (z - l / 2);
    ctx.fillStyle = fill;
    ctx.fillRect(u - 0.7, v - 0.85, 1.42, 1.75);
    ctx.fillStyle = '#ffffff40';
    ctx.fillRect(u - 0.7, v - 0.85, 1.42, 0.35);
    ctx.fillStyle = '#0003';
    ctx.fillRect(u - 0.7, v - 0.5, 0.48, 1.4);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let z = 0; z < l; z++) {
        const i = x + w * (z + l * y),
          a = grid[i]!;
        if (a && !(x + 1 < w && grid[i + 1] && z + 1 < l && grid[i + w] && grid[i + w * l]))
          draw(x + 0.5, y + 0.5, z + 0.5, colors[a - 1]!);
      }
  return { image: canvas.toDataURL(), size: data.size.join(' × ') };
}
export async function structurePrefab(blob: Blob, name: string, id: string): Promise<PlatformPrefabDto> {
  const structure = await parseStructure(blob);
  const [x, y, z] = structure.size;
  const pos = { x: 0, y: y / 2, z: 0 },
    uuid = 'structure';
  const data: PrefabDataPayload = {
    format: 'viper-prefab',
    schemaVersion: '1.0',
    name,
    category: 'Minecraft',
    pivot: { x: 0, y: 0, z: 0 },
    hierarchy: [
      { id: 'root', name, isGroup: true, type: 'group', parentId: null, order: 0 },
      { id: uuid, name, type: structureType, parentId: 'root', order: 0, isGroup: false },
    ],
    objects: [
      {
        uuid,
        type: structureType,
        parentId: 'root',
        customName: name,
        color: 0xffffff,
        originalScale: { x, y, z },
        pos,
        rot: { x: 0, y: 0, z: 0 },
        logicProperties: { structure },
      },
    ],
  };
  const now = new Date().toISOString();
  return {
    id,
    slug: id,
    name,
    version: 1,
    versionCount: 1,
    isPublished: false,
    createdAt: now,
    updatedAt: now,
    category: data.category,
    objectCount: structure.count,
    data,
    preview: preview(structure),
    description: 'Java Edition · ' + structure.palette.length + ' materiales',
  };
}
let catalogue: Promise<PlatformPrefabDto[]> | undefined;
export function structureExamples() {
  return (catalogue ??= Promise.allSettled(
    [
      ['burro.schem', 'Burro'],
      ['puente.schem', 'Puente de los faroles'],
      ['fuente.nbt', 'Fuente del patio'],
    ].map(async ([file, label]) => {
      const response = await fetch('/assets/schem/' + file);
      if (!response.ok) throw Error('No se encontró ' + file);
      return structurePrefab(await response.blob(), label!, 'schem:' + file);
    }),
  ).then((results) =>
    results.flatMap((result) => {
      if (result.status === 'fulfilled') return [result.value];
      catalogue = undefined;
      console.warn(result.reason);
      return [];
    }),
  ));
}
