import * as THREE from 'three';
import { anchor, gripFor, inFront } from './Grip';
import { Resources, itemPath, itemPrefix } from '../../blocks/Resources';

// Front and back use the alpha-tested sprite. Only exposed texel edges need side walls.
export function extrude(data: Uint8ClampedArray, width: number, height: number) {
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const scale = 1 / Math.max(width, height),
    half = 1 / 32;
  function quad(coords: number[], uv: number[]) {
    const first = positions.length / 3;
    positions.push(...coords);
    uvs.push(...uv);
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const x = (width * scale) / 2,
    y = (height * scale) / 2;
  quad([-x, -y, half, x, -y, half, x, y, half, -x, y, half], [0, 0, 1, 0, 1, 1, 0, 1]);
  quad([x, -y, -half, -x, -y, -half, -x, y, -half, x, y, -half], [1, 0, 0, 0, 0, 1, 1, 1]);
  const solid = (u: number, v: number) =>
    u >= 0 && v >= 0 && u < width && v < height && data[(v * width + u) * 4 + 3]! >= 32;
  for (let v = 0; v < height; v++)
    for (let u = 0; u < width; u++) {
      if (!solid(u, v)) continue;
      const a = u * scale - x,
        b = a + scale,
        c = y - v * scale,
        d = c - scale;
      const s = (u + 0.5) / width,
        t = 1 - (v + 0.5) / height;
      const edge = (x1: number, y1: number, x2: number, y2: number) =>
        quad([x1, y1, half, x1, y1, -half, x2, y2, -half, x2, y2, half], [s, t, s, t, s, t, s, t]);
      if (!solid(u - 1, v)) edge(a, c, a, d);
      if (!solid(u + 1, v)) edge(b, d, b, c);
      if (!solid(u, v - 1)) edge(b, c, a, c);
      if (!solid(u, v + 1)) edge(a, d, b, d);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const color = new Float32Array(positions.length).fill(1);
  // The view model is unlit, so shade the narrow sides according to their orientation.
  for (let i = 8; i < positions.length / 3; i++) {
    const normal = geometry.getAttribute('normal');
    const shade = 0.67 + 0.22 * normal.getY(i) - 0.09 * normal.getX(i);
    color.fill(shade, 3 * i, 3 * i + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return geometry;
}

async function paint(resources: Resources, path: string, limit: number) {
  const source = await resources.image(path);
  if (!source) return;
  const bitmap = source.bitmap;
  const h = source.animation ? Math.min(bitmap.height, bitmap.width) : bitmap.height;
  const scale = Math.min(1, limit / Math.max(bitmap.width, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  if (path.startsWith('item/leather_') || path.endsWith('/leather')) {
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#a56c43';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'destination-in';
  }
  ctx.drawImage(bitmap, 0, 0, bitmap.width, h, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const overlay = path === 'item/filled_map' ? 'item/filled_map_markings' : path + '_overlay';
  if (resources.has('minecraft/textures/' + overlay + '.png')) {
    const layer = await resources.image(overlay);
    if (layer) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(layer.bitmap, 0, 0, canvas.width, canvas.height);
      layer.bitmap.close();
    }
  }
  return canvas;
}
function texture(canvas: HTMLCanvasElement) {
  const map = new THREE.CanvasTexture(canvas);
  map.magFilter = map.minFilter = THREE.NearestFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = false;
  return map;
}
type Model = {
  grip: ReturnType<typeof gripFor>;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  front: THREE.MeshBasicMaterial;
};
export class SpriteLibrary {
  private meshes = new Map<string, Promise<Model | undefined>>();
  private images = new Map<string, Promise<string>>();
  private armor = new Map<string, Promise<THREE.Texture | undefined>>();
  private closed = false;
  constructor(public resources: Resources) {}
  icon(id: string) {
    if (
      !this.resources.files.has(itemPrefix + id + '.png') &&
      !id.startsWith('leather_') &&
      !['firework_star', 'filled_map'].includes(id)
    )
      return Promise.resolve(itemPath(id));
    if (!this.images.has(id))
      this.images.set(
        id,
        paint(this.resources, 'item/' + id, 128)
          .then((c) => c?.toDataURL() ?? itemPath(id))
          .catch(() => itemPath(id)),
      );
    return this.images.get(id)!;
  }
  armorMap(mat: string, legs: boolean) {
    const path = 'entity/equipment/' + (legs ? 'humanoid_leggings' : 'humanoid') + '/' + mat;
    const legacy = 'models/armor/' + mat + (legs ? '_layer_2' : '_layer_1');
    const files = this.resources.files;
    const key =
      files.has('minecraft/textures/' + legacy + '.png') && !files.has('minecraft/textures/' + path + '.png')
        ? legacy
        : path;
    if (!this.armor.has(key))
      this.armor.set(
        key,
        paint(this.resources, key, 512)
          .then((c) => (c && !this.closed ? texture(c) : undefined))
          .catch(() => undefined),
      );
    return this.armor.get(key)!;
  }
  async get(id: string, bowLimbs = false) {
    const key = bowLimbs ? 'bow:limbs' : id;
    if (!this.meshes.has(key))
      this.meshes.set(
        key,
        this.make(id, bowLimbs).catch(() => undefined),
      );
    return this.meshes.get(key);
  }
  private async make(id: string, bowLimbs: boolean) {
    const canvas = await paint(this.resources, 'item/' + id, 128);
    if (!canvas || this.closed) return;
    const { width, height } = canvas;
    const ctx = canvas.getContext('2d')!;
    const image = ctx.getImageData(0, 0, width, height);
    const pixels = image.data;
    if (bowLimbs) {
      // Cut just the diagonal string between the two tips in the private
      // procedural copy. The icon and all classic draw frames stay intact.
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const u = ((x + 0.5) * 16) / width,
            v = ((y + 0.5) * 16) / height;
          if (Math.min(u, v) > 5 && u + v > 16.5) pixels[(y * width + x) * 4 + 3] = 0;
        }
      ctx.putImageData(image, 0, 0);
    }
    const geometry = extrude(pixels, width, height);
    const map = texture(canvas);
    const material = new THREE.MeshStandardMaterial({
      map,
      alphaTest: 0.125,
      roughness: 0.74,
      emissiveMap: map,
      emissive: 0x333333,
    });
    const front = new THREE.MeshBasicMaterial({
      map,
      vertexColors: true,
      alphaTest: 0.125,
      fog: false,
      toneMapped: false,
      transparent: true,
    });
    inFront(front);
    return { geometry, material, front, grip: gripFor(id, pixels, width, height) };
  }
  async show(group: THREE.Group, id: string, front = false, inHand = false) {
    group.userData.sprite = id;
    const part = await this.get(id);
    if (!part || this.closed || group.userData.sprite !== id) return;
    group.clear();
    const mesh = new THREE.Mesh(part.geometry, front ? part.front : part.material);
    if (inHand) anchor(mesh, part.grip);
    mesh.name = 'Ítem · ' + id;
    mesh.userData.ignoreRaycast = mesh.userData.ignorePlacementRaycast = true;
    mesh.raycast = () => {};
    mesh.renderOrder = front ? 10000 : 2;
    mesh.frustumCulled = !front;
    group.add(mesh);
  }
  dispose() {
    this.closed = true;
    for (const result of this.meshes.values())
      void result.then((model) => {
        if (!model) return;
        model.geometry.dispose();
        model.material.map?.dispose();
        model.material.dispose();
        model.front.dispose();
      });
    for (const result of this.armor.values()) void result.then((map) => map?.dispose());
    this.meshes.clear();
    this.armor.clear();
    this.images.clear();
  }
}
