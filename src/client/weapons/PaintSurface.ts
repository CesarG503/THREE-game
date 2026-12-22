import {wetPaint} from "../paint/WetPaint";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import type { ShotLiquid } from "../../../server/shared/shotLiquid";
import { paintAtlas } from "./PaintMask";

const steps = 10;
const vertices = (steps + 1) ** 2;
const indices = steps * steps * 6;
const capacity = 512;
const unit = new THREE.Vector3(1, 1, 1);
const up = new THREE.Vector3(0, 1, 0);
const axes = [new THREE.Vector3(1, 0, 0), up, new THREE.Vector3(0, 0, 1)];

export function surfaceContact(collider: RAPIER.Collider, center: THREE.Vector3, incoming: THREE.Vector3) {
  // The physics position is the centre of the swept ball, not the painted face.
  const projection = collider.projectPoint(center, false);
  if (!projection) return null;
  const point = new THREE.Vector3().copy(projection.point);
  const normal = center.clone().sub(point);
  if (normal.lengthSq() < 1e-8 || normal.dot(incoming) > 0) {
    const dir = incoming.clone().normalize();
    if (!dir.lengthSq()) dir.set(0, -1, 0);
    const ray = new RAPIER.Ray(center.clone().addScaledVector(dir, -0.3), dir);
    const hit = collider.castRayAndGetNormal(ray, 0.6, false);
    if (!hit) return null;
    point.copy(ray.pointAt(hit.timeOfImpact));
    normal.copy(hit.normal);
  }
  return { point, normal: normal.normalize() };
}

// The vertices live in collider space. Even a moving, rotated platform keeps
// its own marks without sharing UVs with the opposite side or another mesh.
export function paintPatch(
  collider: RAPIER.Collider,
  point: THREE.Vector3,
  normal: THREE.Vector3,
  paint: ShotLiquid,
) {
  const q = new THREE.Quaternion().copy(collider.rotation());
  const inverse = q.clone().invert();
  const origin = new THREE.Vector3().copy(collider.translation());
  const n = normal.clone().applyQuaternion(inverse);
  const center = point.clone().sub(origin).applyQuaternion(inverse);
  const vertical = up.clone().applyQuaternion(inverse);
  const wall = Math.abs(normal.y) < 0.55;
  const column = Math.round(paint.splatter * 3);
  const r = paint.radius;
  const positions: number[] = [],
    normals: number[] = [],
    uvs: number[] = [],
    faces: number[] = [];
  const variant = Math.floor(point.x * 31 + point.y * 7 + point.z * 13) & 3;
  function vertex(p: THREE.Vector3, dir: THREE.Vector3, u: number, v: number) {
    positions.push(p.x, p.y, p.z);
    normals.push(dir.x, dir.y, dir.z);
    if (!wall && variant >= 2) [u, v] = [v, 1 - u];
    if (variant & 1) u = 1 - u;
    uvs.push((column + u) / 4, ((wall ? 1 : 0) + v) / 2);
  }

  const shape = collider.shapeType();
  if (shape === RAPIER.ShapeType.Cuboid) {
    // Exact clipping for floors, walls and blocks. No grid sampling needed.
    const half = new THREE.Vector3().copy(collider.halfExtents());
    const axis = axes.reduce((a, b) => (Math.abs(a.dot(n)) > Math.abs(b.dot(n)) ? a : b));
    const sign = Math.sign(n.dot(axis));
    n.copy(axis).multiplyScalar(sign);
    const y = axes
      .filter((a) => a !== axis)
      .reduce((a, b) => (Math.abs(a.dot(vertical)) > Math.abs(b.dot(vertical)) ? a : b))
      .clone();
    if (y.dot(vertical) < 0) y.negate();
    const x = y.clone().cross(n);
    const width = Math.abs(x.dot(half)),
      height = Math.abs(y.dot(half));
    const cx = center.dot(x),
      cy = center.dot(y);
    const p = new THREE.Vector3();
    for (const sy of [-1, 1])
      for (const sx of [-1, 1]) {
        const dx = THREE.MathUtils.clamp(cx + sx * r, -width, width) - cx;
        const dy = THREE.MathUtils.clamp(cy + sy * r, -height, height) - cy;
        p.copy(center).addScaledVector(x, dx).addScaledVector(y, dy);
        vertex(p, n, 0.5 + dx / (2 * r), 0.5 + dy / (2 * r));
      }
    faces.push(0, 1, 2, 2, 1, 3);
  } else if (shape === RAPIER.ShapeType.Cylinder && Math.abs(n.y) < 0.1) {
    const radius = collider.radius(),
      half = collider.halfHeight();
    const span = Math.min(1.28, r / radius),
      heading = Math.atan2(n.x, n.z);
    const dir = new THREE.Vector3(),
      local = new THREE.Vector3();
    for (let i = 0; i <= steps; i++) {
      const angle = heading + ((2 * i) / steps - 1) * span;
      dir.set(Math.sin(angle), 0, Math.cos(angle));
      for (const s of [-1, 1]) {
        const y = THREE.MathUtils.clamp(center.y + s * r, -half, half);
        local
          .copy(dir)
          .multiplyScalar(radius / Math.cos(span / steps))
          .setY(y);
        vertex(local, dir, i / steps, 0.5 + (y - center.y) / (2 * r));
      }
      const a = i * 2;
      if (i < steps) faces.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  } else if (shape === RAPIER.ShapeType.Ball) {
    // Direct spherical projection avoids a grid of ray queries. Account for
    // the sagitta of each chord so triangles do not sink inside the sphere.
    const radius = collider.radius();
    const span = Math.min(1.28, r / radius);
    const tangent = new THREE.Vector3()
      .crossVectors(wall ? up : axes[0], normal)
      .normalize()
      .applyQuaternion(inverse);
    const bitangent = n.clone().cross(tangent);
    const local = new THREE.Vector3(),
      dir = new THREE.Vector3();
    for (let j = 0; j <= steps; j++)
      for (let i = 0; i <= steps; i++) {
        const a = ((2 * i) / steps - 1) * span,
          b = ((2 * j) / steps - 1) * span;
        const arc = Math.hypot(a, b);
        const k = arc > 0 ? Math.sin(arc) / arc : 1;
        dir
          .copy(n)
          .multiplyScalar(Math.cos(arc))
          .addScaledVector(tangent, a * k)
          .addScaledVector(bitangent, b * k);
        local.copy(dir).multiplyScalar(radius * (1 + 1.1 * (span / steps) ** 2));
        vertex(local, dir, i / steps, j / steps);
        if (i < steps && j < steps) {
          const v = j * (steps + 1) + i,
            w = v + steps + 1;
          faces.push(v, v + 1, w, w, v + 1, w + 1);
        }
      }
  } else {
    // Sample only the collider that was struck. Reject back faces and gaps
    // instead of projecting through a curve or across a hole in a road.
    const tangent = new THREE.Vector3().crossVectors(wall ? up : axes[0], normal).normalize();
    const bitangent = normal.clone().cross(tangent);
    const depth = r * 0.65 + 0.025;
    const ray = new RAPIER.Ray(new THREE.Vector3(), normal.clone().negate());
    const from = new THREE.Vector3(),
      local = new THREE.Vector3(),
      dir = new THREE.Vector3();
    const ids = new Int16Array(vertices).fill(-1);
    let k = 0;
    for (let j = 0; j <= steps; j++)
      for (let i = 0; i <= steps; i++, k++) {
        const u = i / steps,
          v = j / steps;
        from
          .copy(point)
          .addScaledVector(tangent, (2 * u - 1) * r)
          .addScaledVector(bitangent, (2 * v - 1) * r)
          .addScaledVector(normal, depth);
        ray.origin = from;
        const hit = collider.castRayAndGetNormal(ray, 2 * depth, false);
        if (!hit || dir.copy(hit.normal).dot(normal) < 0.32) continue;
        local.copy(from).addScaledVector(normal, -hit.timeOfImpact).sub(origin).applyQuaternion(inverse);
        ids[k] = positions.length / 3;
        vertex(local, dir.applyQuaternion(inverse), u, v);
      }
    const triangle = (a: number, b: number, c: number) => {
      if (a < 0 || b < 0 || c < 0) return;
      faces.push(a, b, c);
    };
    for (let j = 0; j < steps; j++)
      for (let i = 0; i < steps; i++) {
        const a = j * (steps + 1) + i,
          b = a + steps + 1;
        triangle(ids[a], ids[a + 1], ids[b]);
        triangle(ids[b], ids[a + 1], ids[b + 1]);
      }
    if (!faces.length) return null;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(faces);
  geo.computeBoundingSphere();
  return geo;
}

type Anchor = { collider: RAPIER.Collider; ids: Set<number>; matrix: THREE.Matrix4; moving: boolean };
type Mark = { anchor: Anchor; expires: number; order: number };
export class PaintSurface {
  private readonly material = new THREE.MeshStandardMaterial({
    ...paintAtlas(),
    bumpScale: 0.008,
    alphaTest: 0.38,
    roughness: 0.28,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -3,
  });
  private readonly mesh = new THREE.BatchedMesh(capacity, capacity * vertices, capacity * indices, this.material);
  private readonly marks: (Mark | null)[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly anchors = new Map<RAPIER.Collider, Anchor>();
  private lastId = -1;
  private lastPoint = new THREE.Vector3();
  private lastNormal = new THREE.Vector3();
  private lastPaint?: ShotLiquid;
  private readonly color = new THREE.Color();
  private readonly position = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private time = 0;
  private nextCheck = 0;
  private sequence = 0;

  constructor(scene: THREE.Scene) {
    wetPaint(this.material);
    this.mesh.name = "Liquid paint";
    this.mesh.frustumCulled = false; // BatchedMesh culls individual patches.
    this.mesh.raycast = () => {};
    this.mesh.userData.ignoreRaycast = true;
    this.mesh.renderOrder = 2;
    this.mesh.setCustomSort((list) =>
      list.sort((a, b) => this.marks[a.start / indices]!.order - this.marks[b.start / indices]!.order),
    );
    scene.add(this.mesh);
  }

  private transform(collider: RAPIER.Collider) {
    return this.matrix.compose(
      this.position.copy(collider.translation()),
      this.rotation.copy(collider.rotation()),
      unit,
    );
  }

  stamp(collider: RAPIER.Collider, point: THREE.Vector3, normal: THREE.Vector3, paint: ShotLiquid) {
    const expires = paint.duration ? this.time + paint.duration : Infinity;
    const last = this.marks[this.lastId],
      style = this.lastPaint;
    // A stationary stream renews the wet spot instead of adding overdraw.
    if (
      last?.anchor.collider === collider &&
      style?.radius === paint.radius &&
      style.splatter === paint.splatter &&
      this.lastPoint.distanceToSquared(point) < (paint.radius * 0.1) ** 2 &&
      this.lastNormal.dot(normal) > 0.99 &&
      last.anchor.matrix.equals(this.transform(collider))
    ) {
      if(style.color!==paint.color)this.mesh.setColorAt(this.lastId,this.color.set(paint.color));
      this.lastPaint=paint;
      last.expires = expires;
      last.order = ++this.sequence;
      return;
    }
    const patch = paintPatch(collider, point, normal, paint);
    if (!patch) return;
    let id = this.marks.indexOf(null);
    if (id < 0 && this.marks.length < capacity) {
      id = this.mesh.addInstance(this.mesh.addGeometry(patch, vertices, indices));
    } else {
      if (id < 0) {
        id = 0;
        for (let i = 1; i < capacity; i++) if (this.marks[i]!.order < this.marks[id]!.order) id = i;
      }
      const previous = this.marks[id]?.anchor;
      if (previous) {
        previous.ids.delete(id);
        if (!previous.ids.size) this.anchors.delete(previous.collider);
      }
      this.mesh.setGeometryAt(id, patch);
      this.mesh.setVisibleAt(id, true);
    }
    patch.dispose();
    let anchor = this.anchors.get(collider);
    if (!anchor) {
      const body = collider.parent();
      anchor = {
        collider,
        matrix: this.transform(collider).clone(),
        moving: !!body && !body.isFixed(),
        ids: new Set(),
      };
      this.anchors.set(collider, anchor);
    }
    anchor.ids.add(id);
    this.marks[id] = { anchor, expires, order: ++this.sequence };
    this.lastId = id;
    this.lastPaint = paint;
    this.lastPoint.copy(point);
    this.lastNormal.copy(normal);
    this.mesh.setColorAt(id, this.color.set(paint.color));
    this.mesh.setMatrixAt(id, anchor.matrix);
  }

  update(dt: number) {
    this.time += dt;
    const check = this.time >= this.nextCheck;
    if (check) this.nextCheck = this.time + 0.25;
    for (const anchor of this.anchors.values()) {
      if (!anchor.moving && !check) continue;
      const { collider, ids, matrix } = anchor;
      const valid = collider.isValid();
      if (valid && check) {
        const body = collider.parent();
        anchor.moving = !!body && !body.isFixed();
      }
      const moved = valid && !matrix.equals(this.transform(collider));
      if (moved) matrix.copy(this.matrix);
      if (!moved && valid && !check) continue;
      for (const id of ids) {
        if (!valid || this.time >= this.marks[id]!.expires) {
          this.mesh.setVisibleAt(id, false);
          this.marks[id] = null;
          ids.delete(id);
        } else if (moved) this.mesh.setMatrixAt(id, matrix);
      }
      if (!ids.size) this.anchors.delete(collider);
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.material.map?.dispose();
    this.material.bumpMap?.dispose();
    this.material.dispose();
    this.anchors.clear();
    this.marks.length = 0;
  }
}
