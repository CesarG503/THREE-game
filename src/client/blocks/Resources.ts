// All pack paths are local logical identifiers. Never fetch a URL supplied by a model.
const bundled = new Set<string>(import.meta.env.BLOCK_PACK_FILES || []);
const base = '/assets/texture_pack/Simplista%2064x%20R36/assets/';
export const itemPrefix = 'minecraft/textures/item/';
export const itemPath = (key: string) => base + itemPrefix + key + '.png';
export const bundledItems = [...bundled]
  .filter((path) => path.startsWith(itemPrefix) && path.endsWith('.png'))
  .map((path) => path.slice(itemPrefix.length, -4))
  .sort();
export const defaultName = 'Simplista 64× · R36';
const limit = 256 * 1024 * 1024;
type Read = () => Promise<Blob>;
export function resource(id: string, category: 'models' | 'blockstates' | 'textures') {
  if (typeof id !== 'string' || !/^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(id) || id.includes('..')) return '';
  const [ns, name] = (id.includes(':') ? id : 'minecraft:' + id).split(':');
  return ns + '/' + category + '/' + name + (category === 'textures' ? '.png' : '.json');
}
export class Resources {
  name = defaultName;
  files = new Map<string, Read>();
  private jsonCache = new Map<string, Promise<any>>();
  get extraIds() {
    const ids = new Set<string>();
    for (const path of this.files.keys()) {
      const match = path.match(/^([^/]+)\/(?:blockstates|models\/block)\/(.+)\.json$/);
      if (match) ids.add(match[1] + ':' + match[2]);
    }
    return Array.from(ids).sort();
  }
  has(path: string) {
    return this.files.has(path) || bundled.has(path);
  }
  async read(path: string, fallback = false) {
    if (!fallback && this.files.has(path)) {
      try {
        return await this.files.get(path)!();
      } catch {
        /* corrupt entry */
      }
    }
    if (bundled.has(path)) {
      const response = await fetch(base + path, { signal: AbortSignal.timeout(15000) });
      if (response.ok) return response.blob();
    }
    return null;
  }
  json(path: string) {
    if (!this.jsonCache.has(path))
      this.jsonCache.set(
        path,
        (async () => {
          for (const fallback of [false, true]) {
            try {
              const data = await this.read(path, fallback);
              if (data && data.size <= 2_000_000) return JSON.parse(await data.text());
            } catch {
              /* fall through to the bundled resource */
            }
            if (!this.files.has(path)) break;
          }
          return null;
        })(),
      );
    return this.jsonCache.get(path)!;
  }
  async image(id: string) {
    const paths = [resource(id, 'textures')];
    if (/^(minecraft:)?block\/pale_oak_sapling$/.test(id))
      paths.push(resource('block/birch_sapling', 'textures'));
    if (/^(minecraft:)?block\/short_grass$/.test(id)) paths.push(resource('block/grass', 'textures'));
    if (/^(minecraft:)?block\/grass$/.test(id)) paths.push(resource('block/short_grass', 'textures'));
    for (const fallback of [false, true])
      for (const path of paths) {
        if (!(fallback ? bundled : this.files).has(path)) continue;
        try {
          const file = await this.read(path, fallback);
          if (!file || file.size < 24) continue;
          const header = new DataView(await file.slice(0, 24).arrayBuffer());
          if (header.getUint32(0) !== 0x89504e47 || header.getUint32(16) * header.getUint32(20) > 16_777_216)
            continue;
          const bitmap = await createImageBitmap(file);
          const metadata =
            fallback || this.files.has(path + '.mcmeta') ? await this.json(path + '.mcmeta') : null;
          return { bitmap, animation: metadata?.animation, path, bundled: fallback };
        } catch {
          /* unsupported image */
        }
      }
    return null;
  }
}

export async function readPack(files: File[]) {
  if (!files.length || files.reduce((sum, f) => sum + f.size, 0) > limit)
    throw Error('Elige un pack de hasta 256 MB.');
  const pack = new Resources();
  const first = files[0]!;
  let bytes = 0;
  function add(path: string, size: number, read: Read) {
    const match = path
      .replaceAll('\\', '/')
      .match(
        /(?:^|\/)assets\/([a-z0-9_.-]+\/(?:textures|models|blockstates)\/[a-z0-9_./-]+\.(?:png|json|png\.mcmeta))$/,
      );
    if (!match || path.includes('..')) return;
    if (
      !Number.isSafeInteger(size) ||
      size < 0 ||
      size > 32 * 1024 * 1024 ||
      (bytes += size) > limit * 2 ||
      pack.files.size >= 30000
    )
      throw Error('Este pack supera el límite de recursos descomprimidos.');
    pack.files.set(match[1]!, read);
  }
  if (files.length === 1 && /\.zip$/i.test(first.name)) {
    const { default: JSZip } = await import('jszip');
    const archive = await JSZip.loadAsync(first);
    pack.name = first.name;
    archive.forEach((path, entry) => {
      if (!entry.dir) add(path, (entry as any)._data?.uncompressedSize, () => entry.async('blob'));
    });
  } else {
    pack.name = first.webkitRelativePath.split('/')[0] || 'Pack local';
    for (const file of files) add(file.webkitRelativePath, file.size, async () => file);
  }
  if (!pack.files.size) throw Error('No se encontraron texturas o modelos de Java Edition en assets/.');
  return pack;
}

// Personal visual preference. Map data only contains resource IDs and block state.
export function savedFiles(files?: File[]): Promise<File[]> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('viper-java-resources', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('packs');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('packs', files ? 'readwrite' : 'readonly');
      const store = tx.objectStore('packs');
      // File structured cloning can drop webkitRelativePath. Store it explicitly for folder imports.
      const op = files
        ? store.put(
            files.map((file) => ({ file, path: file.webkitRelativePath })),
            'active',
          )
        : store.get('active');
      tx.oncomplete = () => {
        db.close();
        if (files) return resolve(files);
        const stored = op.result || [];
        resolve(
          stored.map(({ file, path }: { file: File; path: string }) => {
            if (path && !file.webkitRelativePath)
              Object.defineProperty(file, 'webkitRelativePath', { value: path });
            return file;
          }),
        );
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
