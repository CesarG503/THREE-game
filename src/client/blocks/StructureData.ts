// Java Edition NBT is big endian. Skip unrelated tags without executing commands or loading entities.
export type Voxel = { id: string; state: Record<string, string> };
export type Structure = { size: [number, number, number]; palette: Voxel[]; runs: string; count: number };
export const structureType = 'java_structure';
const maxBytes = 48 * 1024 * 1024;
function fail(reason = 'Datos NBT incompletos o inválidos'): never {
  throw Error(reason);
}
async function unpack(file: Blob) {
  if (!file.size || file.size > maxBytes) fail('Selecciona un archivo de hasta 48 MB.');
  const header = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (header[0] === 10) return file.arrayBuffer();
  const kind =
    header[0] === 31 && header[1] === 139
      ? 'gzip'
      : header[0] === 120
        ? 'deflate'
        : fail('Se esperaba un archivo NBT de Java Edition.');
  const reader = file.stream().pipeThrough(new DecompressionStream(kind)).getReader();
  let size = 0;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > maxBytes) {
      await reader.cancel();
      fail('La estructura descomprimida supera 48 MB.');
    }
    chunks.push(value);
  }
  return new Blob(chunks).arrayBuffer();
}
function readNBT(data: ArrayBuffer) {
  const view = new DataView(data),
    text = new TextDecoder();
  let cursor = 0,
    quota = 5_000_000;
  function take(n: number) {
    const at = cursor;
    cursor += n;
    if (n < 0 || cursor > data.byteLength) fail();
    return at;
  }
  const byte = () => view.getUint8(take(1)),
    int = () => view.getInt32(take(4));
  function string() {
    const n = view.getUint16(take(2));
    return text.decode(new Uint8Array(data, take(n), n));
  }
  function tag(type: number, depth: number, keep = true): any {
    if (depth > 48 || --quota < 0) fail('Estructura NBT demasiado compleja.');
    switch (type) {
      case 1:
        return view.getInt8(take(1));
      case 2:
        return view.getInt16(take(2));
      case 3:
        return int();
      case 4:
      case 6:
        take(8);
        return;
      case 5:
        take(4);
        return;
      case 7: {
        const n = int();
        return new Uint8Array(data, take(n), n);
      }
      case 8:
        return string();
      case 9: {
        const t = byte(),
          n = int();
        if (n < 0 || n > 1_000_000) fail();
        const list = [];
        for (let i = 0; i < n; i++) {
          const value = tag(t, depth + 1, keep);
          if (keep) list.push(value);
        }
        return list;
      }
      case 10: {
        const result = Object.create(null);
        for (let t = byte(); t; t = byte()) {
          const key = string();
          const save =
            keep && !['nbt', 'Entities', 'entities', 'BlockEntities', 'Biomes', 'Metadata'].includes(key);
          const v = tag(t, depth + 1, save);
          if (save) result[key] = v;
        }
        return result;
      }
      case 11: {
        const n = int();
        if (!keep || n > 1024) {
          take(n * 4);
          return;
        }
        if (n < 0) fail();
        return Array.from({ length: n }, int);
      }
      case 12:
        take(int() * 8);
        return;
      default:
        fail();
    }
  }
  if (byte() !== 10) fail();
  string();
  return tag(10, 0);
}
function validSize(size: number[]) {
  if (
    !Array.isArray(size) ||
    size.length !== 3 ||
    !size.every((n) => Number.isInteger(n) && n > 0 && n <= 4096)
  )
    fail('Dimensiones inválidas.');
  const volume = size[0]! * size[1]! * size[2]!;
  if (volume > 16_777_216) fail('Se admiten hasta 16.777.216 celdas, incluido el aire.');
  return volume;
}
function voxel(name: string, props: Record<string, string> = {}): Voxel {
  if (typeof name !== 'string' || name.length > 2048) fail();
  const m = name.match(/^((?:[a-z0-9_.-]+:)?[a-z0-9_./-]+)(?:\[([^\]]*)\])?$/);
  if (!m || m[1]!.length > 256 || m[1]!.includes('..')) fail('Identificador de bloque inválido.');
  const id = m[1]!.includes(':') ? m[1]! : 'minecraft:' + m[1];
  const state: Record<string, string> = Object.create(null);
  const pairs = m[2] ? m[2].split(',').map((s) => s.split('=')) : Object.entries(props);
  if (pairs.length > 64) fail();
  for (const [k, v] of pairs) {
    if (
      !k ||
      !/^\w+$/.test(k) ||
      ['__proto__', 'constructor', 'prototype'].includes(k) ||
      typeof v !== 'string' ||
      v.length > 128
    )
      fail();
    state[k] = v;
  }
  return { id, state };
}
function varint(bytes: Uint8Array, offset: { i: number }) {
  let value = 0;
  for (let shift = 0; shift <= 28; shift += 7) {
    const n = bytes[offset.i++];
    if (n === undefined) fail('Datos de bloques truncados.');
    value += (n & 127) * 2 ** shift;
    if (n < 128) return value;
  }
  return fail('VarInt inválido.');
}
function encode(cells: Uint16Array) {
  let binary = '';
  const write = (n: number) => {
    while (n >= 128) {
      binary += String.fromCharCode(128 | (n & 127));
      n >>>= 7;
    }
    binary += String.fromCharCode(n);
  };
  for (let i = 0; i < cells.length;) {
    const value = cells[i]!,
      start = i++;
    while (cells[i] === value) i++;
    write(value);
    write(i - start);
  }
  return btoa(binary);
}
export function decode(s: Structure) {
  const length = validSize(s.size);
  if (
    !Array.isArray(s.palette) ||
    s.palette.length > 8192 ||
    typeof s.runs !== 'string' ||
    s.runs.length > 8_000_000
  )
    fail();
  for (const entry of s.palette) {
    if (
      !entry?.state ||
      typeof entry.state !== 'object' ||
      Array.isArray(entry.state) ||
      voxel(entry.id, entry.state).id !== entry.id
    )
      fail();
  }
  const bytes = Uint8Array.from(atob(s.runs), (c) => c.charCodeAt(0)),
    out = new Uint16Array(length);
  let index = 0,
    count = 0;
  const offset = { i: 0 };
  while (offset.i < bytes.length) {
    const val = varint(bytes, offset),
      run = varint(bytes, offset);
    if (!run || val > s.palette.length || index + run > length) fail();
    if (val) {
      count += run;
      out.fill(val, index, index + run);
    }
    index += run;
  }
  if (index !== length || count !== s.count || count > 500_000) fail();
  return out;
}
export async function parseStructure(file: Blob): Promise<Structure> {
  const nbt = readNBT(await unpack(file)),
    root = nbt.Schematic ?? nbt;
  const official = Array.isArray(root.blocks);
  const size = official ? root.size : [root.Width, root.Height, root.Length];
  const cells = new Uint16Array(validSize(size)),
    palette: Voxel[] = [];
  const ids = new Map<number, number>();
  function add(index: number, block: Voxel) {
    if (!Number.isSafeInteger(index) || index < 0 || ids.has(index) || ids.size >= 8192)
      fail('Paleta de bloques inválida o demasiado grande.');
    ids.set(
      index,
      /^minecraft:(air|cave_air|void_air|structure_void)$/.test(block.id) ? 0 : palette.push(block),
    );
  }
  if (official) {
    const source = root.palette ?? root.palettes?.[0];
    if (!Array.isArray(source)) fail('Falta la paleta de la estructura.');
    source.forEach((p, i) => add(i, voxel(p.Name, p.Properties)));
    for (const { state, pos } of root.blocks) {
      if (
        !ids.has(state) ||
        !Array.isArray(pos) ||
        pos.length !== 3 ||
        pos.some((n, i) => !Number.isInteger(n) || n < 0 || n >= size[i])
      )
        fail('Bloque fuera de la estructura o de la paleta.');
      cells[pos[0] + size[0] * (pos[2] + size[2] * pos[1])] = ids.get(state)!;
    }
  } else {
    const source = root.Blocks?.Palette ?? root.Palette,
      bytes = root.Blocks?.Data ?? root.BlockData;
    if (!source || !(bytes instanceof Uint8Array)) fail('Falta la paleta o los datos de Sponge Schematic.');
    for (const name of Object.keys(source)) add(source[name], voxel(name));
    const p = { i: 0 };
    for (let i = 0; i < cells.length; i++)
      cells[i] = ids.get(varint(bytes, p)) ?? fail('Índice fuera de la paleta.');
    if (p.i !== bytes.length) fail('El volumen no coincide con los datos de bloques.');
  }
  const count = cells.reduce((n, v) => n + Number(!!v), 0);
  if (!count || count > 500_000)
    fail('La estructura debe tener entre 1 y 500.000 bloques sólidos o decorativos.');
  return { size, palette, count, runs: encode(cells) };
}
