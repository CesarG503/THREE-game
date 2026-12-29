import * as T from 'three';
import { riftMask, type RiftCast } from '../../../server/shared/rift';
import type { RiftRemnants } from './RiftFracture';
import type { Break } from './RiftStructures';

// One rigid visual transform for the whole building during free fall. Geometry
// and materials are borrowed. Only the shards after impact are dynamic bodies.
export class PrefabFall {
  private groups: { root: T.Group; start: T.Vector3; drop: number; side: number }[] = [];
  private releases: (() => void)[] = [];
  readonly pieces: Break[] = [];
  readonly seconds: number;
  constructor(g: any, cut: RiftCast, parts: Break[], remnants?: RiftRemnants) {
    const grouped = new Map<string, Break[]>();
    const gravity = Math.max(1, Math.abs(g.world.gravity.y));
    let delay = 0;
    let budget = 512;
    for (const part of parts) {
      if (!part.prefab) {
        this.pieces.push(part);
        continue;
      }
      if (!grouped.has(part.prefab)) grouped.set(part.prefab, []);
      grouped.get(part.prefab)!.push(part);
    }
    for (const members of grouped.values()) {
      const bounds = new T.Box3();
      for (const part of members) bounds.union(part.bounds);
      const start = bounds.getCenter(new T.Vector3());
      const side = (start.x - cut.x) * cut.dz - (start.z - cut.z) * cut.dx >= 0 ? 1 : -1;
      const terrain = g.proceduralTerrain;
      const height = terrain.settings.enabled
        ? terrain.field.height(start.x, start.z)
        : -riftMask(cut, start.x, start.z) * cut.depth;
      const drop = T.MathUtils.clamp(bounds.min.y - height, 0.22, gravity * 0.5 * 0.95 ** 2);
      delay = Math.max(delay, Math.sqrt((2 * drop) / gravity));
      const root = new T.Group();
      root.name = 'RIFT · caída de prefab';
      root.position.copy(start);
      root.userData.ignorePlacementRaycast = true;
      const offset = new T.Vector3(0, -drop, 0);
      for (const part of members) {
        const remains = budget ? remnants?.takeForFall(part.object) : undefined;
        const source = remains ? new T.Box3().setFromObject(remains.group) : part.bounds.clone();
        if (source.isEmpty()) source.copy(part.bounds);
        this.pieces.push({
          ...part,
          source: source.translate(offset),
          fallSpeed: Math.min(12, Math.sqrt(2 * gravity * drop)),
        });
        if (remains) {
          const surface = remains.group;
          surface.position.copy(start).negate();
          root.add(surface);
          this.releases.push(remains.dispose);
          budget = Math.max(0, budget - surface.children.length);
          continue;
        }
        if (!budget) continue;
        const borrow = (node: T.Object3D) => {
          const m = node as T.Mesh;
          if (!budget || !m.isMesh || m.userData.ignorePlacementRaycast || (m as T.InstancedMesh).isInstancedMesh)
            return;
          const copy = new T.Mesh(m.geometry, m.material);
          copy.matrixAutoUpdate = false;
          copy.matrix.makeTranslation(-start.x, -start.y, -start.z).multiply(m.matrixWorld);
          copy.raycast = () => {};
          copy.userData.ignorePlacementRaycast = true;
          root.add(copy);
          budget--;
        };
        const obj = part.object;
        if ((obj as T.Mesh).isMesh) borrow(obj);
        else for (const child of obj.children) child.traverseVisible(borrow);
      }
      g.sceneManager.scene.add(root);
      this.groups.push({ root, start, drop, side });
    }
    this.seconds = delay;
  }
  update(age: number) {
    const t = T.MathUtils.clamp(age / this.seconds, 0, 1);
    for (const { root, start, drop, side } of this.groups) {
      root.position.y = start.y - drop * t * t;
      root.rotation.z = side * t * t * Math.min(0.11, drop * 0.032);
    }
  }
  dispose() {
    for (const { root } of this.groups) {
      root.removeFromParent();
      root.clear();
    }
    this.groups = [];
    for (const release of this.releases.splice(0)) release();
  }
}
