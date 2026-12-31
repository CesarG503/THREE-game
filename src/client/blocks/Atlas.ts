import * as THREE from 'three';
import { Resources } from './Resources';
import { LabPage } from './LabPage';
import { normalizeLab, type LabSettings } from './LabSettings';

// With MSAA, the pixel center can be outside a face even when a sample is inside.
// Interpolate UVs at a covered sample so alphaTest cannot read the next tile or empty atlas.
export const atlasShader: THREE.Material['onBeforeCompile'] = (shader) => {
  for (const stage of ['vertex', 'fragment'] as const) {
    const chunk = `uv_pars_${stage}` as const;
    const key = `${stage}Shader` as const;
    shader[key] = shader[key].replace(
      '#include <' + chunk + '>',
      THREE.ShaderChunk[chunk].replace('varying vec2 vMapUv;', 'centroid varying vec2 vMapUv;'),
    );
  }
};

type Frame = { index: number; time: number };
export function sequence(meta: any, count: number): Frame[] {
  const frames: unknown[] =
    Array.isArray(meta?.frames) && meta.frames.length
      ? meta.frames.slice(0, 8192)
      : Array.from({ length: Math.min(count, 8192) }, (_, i) => i);
  const out = frames
    .map((v: any) => ({
      index: v?.index ?? v,
      time: Math.max(1, Math.min(12000, Number(v?.time ?? meta?.frametime) || 1)),
    }))
    .filter((f) => Number.isInteger(f.index) && f.index >= 0 && f.index < count);
  return out.length ? out : [{ index: 0, time: 1 }];
}

export class Page {
  canvas = document.createElement('canvas');
  ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  texture: THREE.CanvasTexture;
  materials: THREE.MeshLambertMaterial[];
  lab: LabPage;
  x = 0;
  y = 0;
  row = 0;
  constructor(
    public size: number,
    public animated: boolean,
    resources: Resources,
    config: LabSettings,
  ) {
    this.canvas.width = this.canvas.height = size;
    this.ctx.imageSmoothingEnabled = false;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.materials = [false, true].map(
      (transparent) =>
        new THREE.MeshLambertMaterial({
          map: this.texture,
          vertexColors: true,
          alphaTest: transparent ? 0.01 : 0.45,
          transparent,
          depthWrite: !transparent,
          side: THREE.FrontSide,
        }),
    );
    for (const material of this.materials) material.onBeforeCompile = atlasShader;
    this.lab = new LabPage(resources, size, this.materials, config);
  }
  fits(w: number, h: number) {
    return w <= this.size && (this.x + w <= this.size ? this.y : this.y + this.row) + h <= this.size;
  }
  reserve(w: number, h: number) {
    if (this.x + w > this.size) {
      this.y += this.row;
      this.row = this.x = 0;
    }
    const tile = {
      x: this.x,
      y: this.y,
      w,
      h,
      page: this,
      cutout: false,
      translucent: false,
      missing: false,
    };
    this.row = Math.max(h, this.row);
    this.x += w;
    return tile;
  }
  dispose() {
    this.lab.dispose();
    this.texture.dispose();
    this.materials.forEach((m) => m.dispose());
    this.canvas.width = 0;
  }
}
export type Tile = ReturnType<Page['reserve']>;
export class Atlas {
  private pages: Page[] = [];
  private tiles = new Map<string, Promise<Tile>>();
  private animations = new Set<{ draw: (tick: number) => void; bitmap: ImageBitmap }>();
  private last = -1;
  private disposed = false;
  private config = normalizeLab();
  constructor(private resources: Resources) {}
  configure(config: LabSettings) {
    this.config = config;
    this.pages.forEach((page) => page.lab.configure(config));
  }
  tile(id: string) {
    id = id.replace(/^minecraft:/, '');
    if (!this.tiles.has(id)) this.tiles.set(id, this.load(id));
    return this.tiles.get(id)!;
  }
  private async load(id: string): Promise<Tile> {
    const image = await this.resources.image(id);
    if (this.disposed) {
      image?.bitmap.close();
      throw Error('Pack cerrado');
    }
    const bitmap = image?.bitmap,
      meta = image?.animation;
    const side = bitmap ? Math.min(bitmap.width, bitmap.height) : 16;
    const w = meta
      ? Math.max(1, Math.floor(+meta.width || (meta.height ? bitmap!.width : side)))
      : bitmap?.width || 16;
    const h = meta
      ? Math.max(1, Math.floor(+meta.height || (meta.width ? bitmap!.height : side)))
      : bitmap?.height || 16;
    if (w > 2048 || h > 2048 || this.pages.length > 16) {
      bitmap?.close();
      throw Error('Límite del atlas alcanzado');
    }
    const cols = Math.max(1, Math.floor((bitmap?.width || w) / w));
    const frames = sequence(meta, cols * Math.floor((bitmap?.height || h) / h));
    const animated = frames.length > 1;
    let page = this.pages.find((p) => p.animated === animated && p.fits(w, h));
    if (!page) {
      // Keep animated uploads small even with thousands of static tiles.
      page = new Page(
        Math.max(animated ? 256 : 1024, THREE.MathUtils.ceilPowerOfTwo(Math.max(w, h))),
        animated,
        this.resources,
        this.config,
      );
      this.pages.push(page);
    }
    const tile = page.reserve(w, h),
      { x, y } = tile,
      { ctx, texture } = page;
    if (!bitmap) {
      tile.missing = true;
      ctx.fillStyle = '#272033';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#d233ce';
      ctx.fillRect(x, y, w / 2, h / 2);
      ctx.fillRect(x + w / 2, y + h / 2, w / 2, h / 2);
      texture.needsUpdate = true;
      return tile;
    }
    const source = {
      path: image!.path,
      bundled: image!.bundled,
      cols,
      rows: Math.max(1, Math.floor(bitmap.height / h)),
      frame: 0,
    };
    page.lab.register(tile, source);
    const length = frames.reduce((sum, f) => sum + f.time, 0);
    let previous = -1;
    const blit = (i: number) =>
      ctx.drawImage(bitmap, (i % cols) * w, Math.floor(i / cols) * h, w, h, x, y, w, h);
    const draw = (tick: number) => {
      let time = tick % length,
        i = 0;
      while (i < frames.length - 1 && time >= frames[i]!.time) time -= frames[i++]!.time;
      if (previous === i && !meta?.interpolate) return;
      previous = i;
      source.frame = frames[i]!.index;
      ctx.clearRect(x, y, w, h);
      blit(frames[i]!.index);
      if (meta?.interpolate && time > 0) {
        ctx.globalAlpha = time / frames[i]!.time;
        blit(frames[(i + 1) % frames.length]!.index);
        ctx.globalAlpha = 1;
      }
      texture.needsUpdate = true;
    };
    draw(0);
    const pixels = ctx.getImageData(x, y, w, h).data;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] === 0) tile.cutout = true;
      else if (pixels[i] !== 255) {
        tile.translucent = true;
        break;
      }
    }
    if (animated) this.animations.add({ bitmap, draw });
    else bitmap.close();
    return tile;
  }
  update(ms: number) {
    const tick = Math.floor(ms / 50);
    if (this.last === tick) return;
    this.last = tick;
    for (const { draw } of this.animations) draw(tick);
    if (this.config.enabled) for (const page of this.pages) page.lab.update();
  }
  dispose() {
    this.disposed = true;
    this.animations.forEach((a) => a.bitmap.close());
    this.pages.forEach((p) => p.dispose());
    this.animations.clear();
    this.tiles.clear();
  }
}
