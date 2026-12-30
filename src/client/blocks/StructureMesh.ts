import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { blocks, tintFor } from './BlockWorld';
import { Batch } from './Geometry';
import { decode, type Structure } from './StructureData';
import { permeable } from './Catalog';
import type { Shape } from './Models';

const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
// Survive editor hot reloads without adding a copy of the grid to saved userData.
const gridKey: unique symbol = Symbol.for('viper.structureGrid');
type StructureObject = THREE.Object3D & { [gridKey]?: { size: THREE.Vector3; cells: Uint16Array } };

export function structureCellAt(group: StructureObject | null, point: THREE.Vector3, normal: THREE.Vector3) {
  const grid = group?.[gridKey];
  if (!grid || !group) return;
  const half = grid.size.clone().multiplyScalar(0.5);
  const local = group.worldToLocal(point.clone().addScaledVector(normal, -1e-4)).add(half).floor();
  const { x, y, z } = local;
  if (x < 0 || y < 0 || z < 0 || x >= grid.size.x || y >= grid.size.y || z >= grid.size.z) return;
  const index = grid.cells[x + grid.size.x * (z + y * grid.size.z)]!;
  const data: Structure = group.userData.logicProperties.structure;
  const block = data.palette[index - 1];
  if (block) return { ...block, center: group.localToWorld(local.addScalar(0.5).sub(half)) };
}

// Check occupied cells in the building's local frame. Empty space under a bridge stays usable.
export function structureOverlaps(group: StructureObject, box: THREE.Box3) {
  const grid = group[gridKey];
  if (!grid) return false;
  group.updateWorldMatrix(true, false);
  const local = box
    .clone()
    .applyMatrix4(group.matrixWorld.clone().invert())
    .translate(grid.size.clone().multiplyScalar(0.5));
  const lo = local.min.floor().max(new THREE.Vector3()),
    hi = local.max.ceil().min(grid.size);
  for (let y = lo.y; y < hi.y; y++)
    for (let z = lo.z; z < hi.z; z++)
      for (let x = lo.x; x < hi.x; x++) {
        if (grid.cells[x + grid.size.x * (z + y * grid.size.z)]) return true;
      }
  return false;
}

// Individual faces belong to batches. Snap against the hit cell instead of the entire batch.
export function snapToStructure(
  group: StructureObject,
  point: THREE.Vector3,
  normal: THREE.Vector3,
  size: THREE.Vector3,
) {
  const grid = group[gridKey];
  if (!grid) return point.clone().addScaledVector(normal, 0.5);
  const origin = new THREE.Box3()
    .setFromCenterAndSize(new THREE.Vector3(), grid.size)
    .applyMatrix4(group.matrixWorld).min;
  const pos = point.clone().sub(origin);
  const axes = ['x', 'y', 'z'] as const;
  const main = axes.reduce((a, b) => (Math.abs(normal[a]) > Math.abs(normal[b]) ? a : b));
  for (const axis of axes) {
    const sign = Math.sign(normal[axis]);
    const offset = (size[axis] % 2) / 2;
    pos[axis] =
      axis === main
        ? Math.floor(pos[axis] - sign * 1e-4) + 0.5 + (sign * (1 + size[axis])) / 2
        : Math.round(pos[axis] - offset) + offset;
  }
  return pos.add(origin);
}

// One editor transform and rigid body per building, batches only for the visible surface.
export function structureMesh(scene: THREE.Scene, data: Structure, world?: RAPIER.World) {
  const group = new THREE.Group();
  const runtime = blocks(scene);
  const [w, h, l] = data.size;
  const cells = decode(data);
  (group as StructureObject)[gridKey] = { size: new THREE.Vector3(w, h, l), cells };
  let version = 0;
  const clear = () => {
    for (const child of group.children.slice()) {
      (child as THREE.Mesh).geometry.dispose();
      child.removeFromParent();
    }
    const body = group.userData.rigidBody;
    if (world && body?.isValid()) while (body.numColliders()) world.removeCollider(body.collider(0), false);
  };
  async function load() {
    const current = ++version;
    await runtime.ready;
    if (current !== version) return;
    const models = runtime.models;
    const shapes: Shape[] = [];
    const solid: boolean[] = [],
      tints: THREE.Color[] = [];
    const regions = new Map<number, number[]>(),
      stride = w * l,
      used = new Set<number>();
    let frame = performance.now();
    for (let i = 0; i < cells.length; i++) {
      if ((i & 65535) === 0 && performance.now() - frame > 5) {
        await nextFrame();
        if (current !== version) return;
        frame = performance.now();
      }
      if (!cells[i]) continue;
      used.add(cells[i]!);
      const x = i % w,
        z = Math.floor(i / w) % l,
        y = Math.floor(i / stride);
      const key = (x >> 4) + 256 * ((z >> 4) + 256 * (y >> 4));
      if (!regions.has(key)) regions.set(key, []);
      regions.get(key)!.push(i);
    }
    const indices = Array.from(used);
    for (let start = 0; start < indices.length; start += 16) {
      await Promise.all(
        indices.slice(start, start + 16).map(async (index) => {
          const { id, state } = data.palette[index - 1]!;
          shapes[index] = await models.get(id, state, 0, true);
          solid[index] = !permeable(id);
          tints[index] = new THREE.Color(tintFor(id));
        }),
      );
      if (current !== version) return;
    }
    group.userData.missingBlocks = indices.filter(
      (i) => !shapes[i]!.faces.length || shapes[i]!.faces.some((f) => f.tile.missing),
    ).length;
    clear();
    let faces = 0;
    const pose = new THREE.Matrix4();
    for (const indices of regions.values()) {
      const batches = new Map<THREE.Material, [Batch, Batch]>();
      for (const i of indices) {
        const index = cells[i]!,
          shape = shapes[index]!;
        const x = i % w,
          z = Math.floor(i / w) % l,
          y = Math.floor(i / stride);
        pose.makeTranslation(x + 0.5 - w / 2, y + 0.5 - h / 2, z + 0.5 - l / 2);
        for (const face of shape.faces) {
          const d = face.cull;
          if (
            d &&
            x + d.x >= 0 &&
            x + d.x < w &&
            z + d.z >= 0 &&
            z + d.z < l &&
            y + d.y >= 0 &&
            y + d.y < h
          ) {
            const near = cells[i + d.x + d.z * w + d.y * stride]!;
            if (near && (shapes[near]!.opaque || (near === index && (shape.full || (!d.y && face.blend)))))
              continue;
          }
          if (++faces > 1_500_000) throw Error('Demasiadas caras en esta construcción');
          const mat = face.tile.page.materials[face.blend ? 1 : 0]!;
          if (!batches.has(mat)) batches.set(mat, [new Batch(), new Batch()]);
          batches.get(mat)![solid[index] ? 1 : 0].add(face, pose, tints[index]!);
        }
      }
      for (const [mat, pair] of batches)
        for (const [type, batch] of pair.entries()) {
          if (!batch.length) continue;
          const geo = batch.build();
          const mesh = new THREE.Mesh(geo, mat);
          mesh.castShadow = !mat.transparent;
          mesh.receiveShadow = true;
          mesh.userData.sharedBlockMaterial = true;
          if (!world) {
            mesh.raycast = () => {};
            mesh.userData.ignoreRaycast = true;
          }
          group.add(mesh);
          const body = group.userData.rigidBody;
          if (type === 1 && world && body?.isValid()) {
            const desc = RAPIER.ColliderDesc.trimesh(
              geo.getAttribute('position').array as Float32Array,
              new Uint32Array(geo.index!.array),
            );
            desc.setSensor(!!group.userData.logicProperties?.isTraversable);
            world.createCollider(desc, body);
          }
        }
      if (performance.now() - frame > 5) {
        await nextFrame();
        if (current !== version) return;
        frame = performance.now();
      }
    }
    group.userData.structureReady = true;
  }
  const refresh = () => {
    // The previous pack has released its atlas. Keep collision until replacement geometry is ready.
    for (const child of group.children) child.visible = false;
    group.userData.structureReady = false;
    delete group.userData.structureError;
    const task = load(),
      generation = version;
    task.catch((e) => {
      if (version === generation) {
        clear();
        group.userData.structureError = String(e);
        console.warn('Estructura', e);
      }
    });
  };
  group.addEventListener('added', () => {
    runtime.structures++;
    runtime.events.addEventListener('change', refresh);
    refresh();
  });
  group.addEventListener('removed', () => {
    version++;
    runtime.structures--;
    runtime.events.removeEventListener('change', refresh);
    clear();
  });
  return group;
}
