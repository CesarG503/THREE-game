import * as THREE from 'three';
import type { Tile } from './Atlas';
import type { Resources } from './Resources';
import type { LabSettings } from './LabSettings';
import { labMaterial } from './LabShader';

type MapKind = 'n' | 's';
type Pixels = { width: number; height: number; data: Uint8Array };
type Source = { path: string; bundled: boolean; cols: number; rows: number; frame: number };
type Info = { source: Source; pixels?: Partial<Record<MapKind, Pixels>>; current?: number };
const concurrency = 4;

// Canvas premultiplies alpha, destroying normal and specular values in dark or
// non-emissive pixels. Read the encoded channels directly without sRGB conversion.
async function rawPng(blob: Blob): Promise<Pixels | undefined> {
  if (blob.size < 33 || blob.size > 32 * 1024 * 1024) return;
  const header = new DataView(await blob.slice(0, 24).arrayBuffer());
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(16) * header.getUint32(20) > 4194304) return;
  const { decode, convertIndexedToRgb } = await import('fast-png');
  const image = decode(await blob.arrayBuffer());
  const { width, height, depth } = image;
  const bytes = image.palette ? convertIndexedToRgb(image) : image.data;
  const channels = bytes.length / (width * height);
  if (![1, 2, 3, 4].includes(channels)) return;
  if (channels === 4 && bytes instanceof Uint8Array) return { width, height, data: bytes };
  const scale = depth === 16 ? 1 / 257 : 1;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < bytes.length; i += channels, j += 4) {
    data[j] = bytes[i]! * scale;
    data[j + 1] = channels >= 3 ? bytes[i + 1]! * scale : data[j]!;
    data[j + 2] = channels >= 3 ? bytes[i + 2]! * scale : data[j]!;
    data[j + 3] = channels % 2 === 0 ? bytes[i + channels - 1]! * scale : 255;
  }
  return { width, height, data };
}

function texture(size: number, neutral: number[]) {
  const data = new Uint8Array(size * size * 4);
  new Uint32Array(data.buffer).fill(new Uint32Array(new Uint8Array(neutral).buffer)[0]!);
  const map = new THREE.DataTexture(data, size, size);
  map.flipY = true;
  map.magFilter = map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return map;
}

function blit(tile: Tile, source: Source, frame: Pixels, target: THREE.DataTexture) {
  // Companion maps can have a different resolution or a single shared frame.
  const animated =
    source.rows * source.cols > 1 &&
    frame.width % source.cols === 0 &&
    frame.height % source.rows === 0 &&
    frame.width * tile.h * source.rows === frame.height * tile.w * source.cols;
  const cols = animated ? source.cols : 1,
    rows = animated ? source.rows : 1;
  const width = frame.width / cols,
    height = frame.height / rows;
  const left = Math.floor((source.frame % cols) * width);
  const top = Math.floor((Math.floor(source.frame / cols) % rows) * height);
  const pixels = target.image.data;
  for (let y = 0; y < tile.h; y++) {
    const row = top + Math.floor(((y + 0.5) * height) / tile.h);
    const start = ((tile.y + y) * tile.page.size + tile.x) * 4;
    if (width === tile.w) {
      const offset = (row * frame.width + left) * 4;
      pixels.set(frame.data.subarray(offset, offset + tile.w * 4), start);
    } else
      for (let x = 0; x < tile.w; x++) {
        const col = left + Math.floor(((x + 0.5) * width) / tile.w);
        const offset = (row * frame.width + col) * 4;
        for (let c = 0; c < 4; c++) pixels[start + 4 * x + c] = frame.data[offset + c]!;
      }
  }
  target.needsUpdate = true;
  return animated;
}

export class LabPage {
  private info = new Map<Tile, Info>();
  private bindings = new Map<THREE.Mesh, { tiles: Set<Tile>; slot: number }>();
  private active?: ReturnType<typeof labMaterial>[];
  private maps?: Record<MapKind, THREE.DataTexture>;
  private generation = 0;
  private queue: Tile[] = [];
  private requested = new Set<Tile>();
  private running = 0;
  private animated = new Set<Tile>();
  private closed = false;
  constructor(
    private resources: Resources,
    private size: number,
    private flat: THREE.MeshLambertMaterial[],
    private config: LabSettings,
  ) {}
  private companion(source: Source, kind: MapKind) {
    const path = source.path.replace(/\.png$/, '_' + kind + '.png');
    // A custom albedo must never inherit unrelated Simplista details.
    if (!source.bundled) return this.resources.files.get(path);
    if (this.resources.has(path)) return () => this.resources.read(path);
  }
  register(tile: Tile, source: Source) {
    if (this.companion(source, 'n') || this.companion(source, 's')) this.info.set(tile, { source });
  }
  bind(mesh: THREE.Mesh, tiles: Set<Tile>) {
    const slot = this.flat.indexOf(mesh.material as THREE.MeshLambertMaterial);
    if (slot < 0 || ![...tiles].some((t) => this.info.has(t))) return;
    const binding = { slot, tiles };
    mesh.addEventListener('added', () => {
      if (this.closed) return;
      this.bindings.set(mesh, binding);
      this.apply(mesh, binding);
    });
    mesh.addEventListener('removed', () => this.bindings.delete(mesh));
  }
  configure(config: LabSettings) {
    const toggled = config.enabled !== this.config.enabled;
    this.config = config;
    if (!toggled) {
      this.active?.forEach((m) => m.configure(config));
      return;
    }
    for (const [mesh, binding] of this.bindings) this.apply(mesh, binding);
    if (!config.enabled) this.release();
  }
  private apply(mesh: THREE.Mesh, { slot, tiles }: { slot: number; tiles: Set<Tile> }) {
    if (!this.config.enabled) {
      mesh.material = this.flat[slot]!;
      return;
    }
    if (!this.active) {
      const n = texture(this.size, [127, 127, 255, 255]),
        s = texture(this.size, [0, 10, 0, 255]);
      this.maps = { n, s };
      this.active = this.flat.map((base) => labMaterial(base, n, s, this.config));
    }
    mesh.material = this.active[slot]!.material;
    for (const tile of tiles) {
      if (!this.info.has(tile) || this.requested.has(tile)) continue;
      this.requested.add(tile);
      this.queue.push(tile);
    }
    this.pump();
  }
  private pump() {
    while (this.running < concurrency && this.queue.length) {
      const tile = this.queue.shift()!;
      this.running++;
      const generation = this.generation;
      void this.load(tile, generation).finally(() => {
        if (this.generation === generation) {
          this.running--;
          this.pump();
        }
      });
    }
  }
  private async load(tile: Tile, generation: number) {
    const info = this.info.get(tile)!;
    for (const kind of ['n', 's'] as const) {
      if (this.generation !== generation) return;
      const read = this.companion(info.source, kind);
      if (!read) continue;
      try {
        const file = await read();
        if (this.generation !== generation) return;
        const frame = file && (await rawPng(file));
        if (this.generation !== generation) return;
        if (!frame) continue;
        if (blit(tile, info.source, frame, this.maps![kind])) {
          (info.pixels ??= {})[kind] = frame;
          this.animated.add(tile);
        }
      } catch {
        // A malformed or missing channel stays neutral; the base texture remains usable.
      }
    }
  }
  update() {
    for (const tile of this.animated) {
      const info = this.info.get(tile)!;
      const { source, pixels } = info;
      if (info.current === source.frame) continue;
      info.current = source.frame;
      for (const kind of ['n', 's'] as const)
        if (pixels?.[kind]) blit(tile, source, pixels[kind], this.maps![kind]);
    }
  }
  private release() {
    this.generation++;
    this.running = 0;
    this.queue.length = 0;
    this.requested.clear();
    this.active?.forEach((m) => m.material.dispose());
    this.active = undefined;
    this.maps?.n.dispose();
    this.maps?.s.dispose();
    this.maps = undefined;
    this.animated.clear();
    for (const entry of this.info.values()) {
      delete entry.pixels;
      delete entry.current;
    }
  }
  dispose() {
    this.closed = true;
    this.release();
    this.bindings.clear();
    this.info.clear();
  }
}
