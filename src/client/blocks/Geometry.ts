import * as THREE from 'three';
import type { Quad, Shape } from './Models';
import type { Tile } from './Atlas';

export class Batch {
  get length() {
    return this.index.length;
  }
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private uvs: number[] = [];
  private rects: number[] = [];
  private tiles = new Set<Tile>();
  private index: number[] = [];
  add(face: Quad, transform: THREE.Matrix4, tint: THREE.Color) {
    const points = face.points.map((p) => p.clone().applyMatrix4(transform));
    const normal = THREE.Triangle.getNormal(points[0]!, points[1]!, points[2]!, new THREE.Vector3());
    const offset = this.positions.length / 3;
    const { x, y, w, h, page } = face.tile;
    this.tiles.add(face.tile);
    for (let i = 0; i < 4; i++) {
      const p = points[i]!,
        uv = face.uv[i]!;
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(normal.x, normal.y, normal.z);
      if (face.tint) this.colors.push(tint.r, tint.g, tint.b);
      else this.colors.push(1, 1, 1);
      // Keep samples inside this tile even at distant grazing angles.
      const u = THREE.MathUtils.clamp((uv[0]! / 16) * w, 0.5, w - 0.5);
      const v = THREE.MathUtils.clamp((uv[1]! / 16) * h, 0.5, h - 0.5);
      this.uvs.push((x + u) / page.size, 1 - (y + v) / page.size);
      this.rects.push(x, page.size - y - h, w, h);
    }
    this.index.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
  }
  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('labRect', new THREE.Uint16BufferAttribute(this.rects, 4));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.index);
    geometry.computeBoundingSphere();
    return geometry;
  }
  mesh(material: THREE.Material) {
    const mesh = new THREE.Mesh(this.build(), material);
    const tile = this.tiles.values().next().value;
    tile?.page.lab.bind(mesh, this.tiles);
    return mesh;
  }
}

// Orthographic thumbnails from the same quads as the world, without a second WebGL context.
export function thumbnail(shape: Shape, tint: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const view = new THREE.Vector3(1, 0.8, 1.4).normalize();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), view).normalize();
  const down = new THREE.Vector3().crossVectors(right, view);
  const project = (p: THREE.Vector3) => new THREE.Vector2(p.dot(right), p.dot(down));
  const box = new THREE.Box2().setFromPoints(shape.faces.flatMap((f) => f.points.map(project)));
  const center = box.getCenter(new THREE.Vector2()),
    size = box.getSize(new THREE.Vector2());
  const scale = 88 / Math.max(size.x, size.y, 0.1);
  const faces = shape.faces
    .map((f) => {
      const [a, b, c] = f.points;
      const normal = THREE.Triangle.getNormal(a!, b!, c!, new THREE.Vector3());
      return { f, normal, z: f.points.reduce((sum, p) => sum + p.dot(view), 0) };
    })
    .filter((p) => p.normal.dot(view) > 0)
    .sort((a, b) => a.z - b.z);
  for (const { f, normal } of faces) {
    const points = f.points.map((p) => project(p).sub(center).multiplyScalar(scale).addScalar(48));
    const { x, y, w, h, page } = f.tile;
    const [a, b, c] = f.uv.map(([u, v]) => new THREE.Vector2((u! / 16) * w, (v! / 16) * h));
    const source = new THREE.Matrix3().set(a!.x, b!.x, c!.x, a!.y, b!.y, c!.y, 1, 1, 1);
    if (!source.determinant()) continue;
    const [i, j, k] = points;
    const t = new THREE.Matrix3()
      .set(i!.x, j!.x, k!.x, i!.y, j!.y, k!.y, 1, 1, 1)
      .multiply(source.invert()).elements;
    ctx.save();
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(t[0], t[1], t[3], t[4], t[6], t[7]);
    ctx.drawImage(page.canvas, x, y, w, h, 0, 0, w, h);
    ctx.globalCompositeOperation = 'source-atop';
    if (f.tint) {
      ctx.fillStyle = tint;
      ctx.globalAlpha = 0.58;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = 'black';
    ctx.globalAlpha = normal.y > 0.5 ? 0 : normal.x > 0.5 ? 0.26 : 0.1;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  return canvas.toDataURL();
}
