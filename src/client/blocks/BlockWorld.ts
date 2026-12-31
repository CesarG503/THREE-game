import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Models, type Shape } from './Models';
import { Resources, savedFiles, readPack } from './Resources';
import {
  connecting,
  dimensions,
  directions,
  horizontal,
  permeable,
  shortId,
  sides,
  type State,
} from './Catalog';
import { Batch } from './Geometry';
import { normalizeLab, type LabSettings } from './LabSettings';
import { SpriteLibrary } from '../items/java/Sprite';

const V = THREE.Vector3;
// Keep a single atlas on a live scene across editor hot reloads. Do not serialize it as userData.
const runtimeKey: unique symbol = Symbol.for('viper.blockWorld');
type BlockScene = THREE.Scene & { [runtimeKey]?: BlockWorld };
const cell = (p: THREE.Vector3) => [p.x, p.y, p.z].map((n) => Math.round(n * 1000)).join(',');
const chunk = (p: THREE.Vector3) => [p.x, p.y, p.z].map((n) => Math.floor(n / 16)).join(',');
const bounds = new Map<string, THREE.BufferGeometry>();
const ray = new THREE.Ray(),
  inverse = new THREE.Matrix4(),
  point = new V();
export function tintFor(name: string) {
  if (shortId(name) === 'redstone_wire') return '#ff2720';
  return shortId(name) === 'water' ? '#4198ec' : '#79c05a';
}

// An editable transform with bounds, not a drawable mesh. The only draw calls are chunk batches.
class Block extends THREE.Object3D {
  geometry: THREE.BufferGeometry;
  shape?: Shape;
  pose = new THREE.Matrix4();
  center = new V();
  enabled = false;
  region = '';
  generation = 0;
  world: RAPIER.World;
  constructor(size: { x: number; y: number; z: number }, world: RAPIER.World) {
    super();
    this.world = world;
    const key = JSON.stringify(size);
    if (!bounds.has(key)) {
      const geo = new THREE.BufferGeometry();
      geo.boundingBox = new THREE.Box3().setFromCenterAndSize(new V(), new V(size.x, size.y, size.z));
      bounds.set(key, geo);
    }
    this.geometry = bounds.get(key)!;
  }
  get blockId(): string {
    return this.userData.logicProperties.blockId;
  }
  override raycast(caster: THREE.Raycaster, hits: THREE.Intersection[]) {
    if (!this.visible) return;
    ray.copy(caster.ray).applyMatrix4(inverse.copy(this.matrixWorld).invert());
    if (!ray.intersectsBox(this.geometry.boundingBox!)) return;
    const boxes = this.shape?.boxes;
    const parts = boxes?.length && !permeable(this.blockId) ? boxes : [this.geometry.boundingBox!];
    let best = Infinity,
      result: THREE.Intersection | undefined;
    for (const box of parts) {
      if (!ray.intersectBox(box, point)) continue;
      const normal = new V();
      for (let axis = 0; axis < 3; axis++) {
        const n = point.getComponent(axis);
        if (Math.abs(n - box.min.getComponent(axis)) < 1e-5) {
          normal.setComponent(axis, -1);
          break;
        }
        if (Math.abs(n - box.max.getComponent(axis)) < 1e-5) {
          normal.setComponent(axis, 1);
          break;
        }
      }
      const hit = point.clone().applyMatrix4(this.matrixWorld);
      const distance = hit.distanceTo(caster.ray.origin);
      if (distance < caster.near || distance > caster.far || distance >= best) continue;
      best = distance;
      result = { object: this, point: hit, distance, face: { a: 0, b: 1, c: 2, normal, materialIndex: 0 } };
    }
    if (result) hits.push(result);
  }
  physics(shape: Shape) {
    const body: RAPIER.RigidBody = this.userData.rigidBody;
    if (!body?.isValid() || permeable(this.blockId)) return;
    const parts = shape.full ? [this.geometry.boundingBox!] : shape.boxes;
    const boxes = parts.filter((b) => {
      const s = b.getSize(new V());
      return Math.min(s.x, s.y, s.z) > 0.001;
    });
    if (!boxes.length) return;
    while (body.numColliders()) this.world.removeCollider(body.collider(0), false);
    for (const box of boxes.length > 64 ? [this.geometry.boundingBox!] : boxes) {
      const { x, y, z } = box.getSize(new V()).multiplyScalar(0.5);
      const p = box.getCenter(new V());
      const desc = RAPIER.ColliderDesc.cuboid(x, y, z).setTranslation(p.x, p.y, p.z);
      desc.setSensor(!!this.userData.logicProperties.isTraversable);
      this.world.createCollider(desc, body);
    }
  }
}

type Region = { blocks: Set<Block>; pending: Set<Block>; meshes: THREE.Mesh[] };
export class BlockWorld {
  structures = 0;
  models = new Models(new Resources());
  sprites = new SpriteLibrary(this.models.resources);
  private lab = normalizeLab();
  private regions = new Map<string, Region>();
  private cells = new Map<string, Block>();
  private dirty = new Set<string>();
  private records = new Set<Block>();
  private refresh = new Set<Block>();
  private revision = 0;
  private closed = false;
  events = new EventTarget();
  ready: Promise<void>;
  constructor(private scene: BlockScene) {
    this.ready = savedFiles()
      .then(async (files) => {
        if (files.length) {
          const pack = await readPack(files);
          if (!this.revision && !this.closed) this.activate(pack);
        }
      })
      .catch(() => {
        /* Storage may be disabled. Keep the built-in pack. */
      });
  }
  configureLab(settings: LabSettings) {
    this.lab = settings;
    this.models.atlas.configure(settings);
  }
  async install(files: File[]) {
    const pack = files.length ? await readPack(files) : new Resources();
    if (this.closed) return;
    this.activate(pack);
    await savedFiles(files);
  }
  private activate(pack: Resources) {
    this.revision++;
    this.regions.forEach((region) => this.clear(region));
    this.models.atlas.dispose();
    this.models = new Models(pack);
    this.sprites.dispose();
    this.sprites = new SpriteLibrary(pack);
    this.models.atlas.configure(this.lab);
    for (const block of this.records) {
      block.generation++;
      block.shape = undefined;
      this.regions.get(block.region)?.pending.add(block);
      this.refresh.add(block);
      this.dirty.add(block.region);
    }
    this.events.dispatchEvent(new Event('change'));
  }
  register(block: Block) {
    this.records.add(block);
    this.locate(block);
  }
  unregister(block: Block) {
    block.generation++;
    this.records.delete(block);
    this.refresh.delete(block);
    this.unlink(block);
  }
  private neighbour(b: Block, axis: THREE.Vector3) {
    const candidate = this.cells.get(cell(axis.clone().add(b.center)));
    return candidate?.enabled ? candidate : undefined;
  }
  private changed(b: Block) {
    this.dirty.add(b.region);
    for (const side of sides) {
      const other = this.neighbour(b, new V(...directions[side]));
      if (!other) continue;
      this.dirty.add(other.region);
      if (connecting(other.blockId)) this.refresh.add(other);
    }
  }
  private unlink(b: Block) {
    if (!b.region) return;
    if (this.cells.get(cell(b.center)) === b) this.cells.delete(cell(b.center));
    this.regions.get(b.region)?.blocks.delete(b);
    this.regions.get(b.region)?.pending.delete(b);
    this.changed(b);
  }
  private locate(b: Block) {
    this.unlink(b);
    b.updateMatrix();
    b.pose.copy(b.matrix);
    b.center.copy(b.position);
    b.enabled = b.visible;
    b.region = chunk(b.center);
    if (!this.regions.has(b.region))
      this.regions.set(b.region, { blocks: new Set(), pending: new Set(), meshes: [] });
    const region = this.regions.get(b.region)!;
    region.blocks.add(b);
    if (!b.shape) region.pending.add(b);
    if (b.enabled) this.cells.set(cell(b.center), b);
    this.changed(b);
    this.refresh.add(b);
  }
  private resolve(b: Block) {
    const generation = ++b.generation;
    const state: State = { ...b.userData.logicProperties.blockState };
    if (connecting(b.blockId))
      for (const side of horizontal) {
        const n = this.neighbour(b, new V(...directions[side]).applyQuaternion(b.quaternion));
        const connected =
          n &&
          !permeable(n.blockId) &&
          (connecting(n.blockId) || n.blockId.endsWith('_fence_gate') || n.shape?.full);
        state[side] = b.blockId.endsWith('_wall') ? (connected ? 'low' : 'none') : String(!!connected);
      }
    const p = b.center;
    const seed =
      (Math.imul(Math.round(p.x * 8), 73856093) ^
        Math.imul(Math.round(p.y * 8), 19349663) ^
        Math.imul(Math.round(p.z * 8), 83492791)) >>>
      0;
    this.models
      .get(b.blockId, state, seed / 4294967296)
      .then((shape) => {
        if (generation !== b.generation || this.closed || shape === b.shape) return;
        const changed = b.shape?.full !== shape.full;
        b.shape = shape;
        b.physics(shape);
        if (changed) this.changed(b);
        else this.dirty.add(b.region);
      })
      .catch((error) => {
        if (generation === b.generation && !this.closed) console.warn('Modelo de bloque', b.blockId, error);
      })
      .finally(() => {
        if (generation === b.generation) this.regions.get(b.region)?.pending.delete(b);
      });
  }
  private clear(region: Region) {
    for (const mesh of region.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    region.meshes.length = 0;
  }
  private rebuild(key: string) {
    const region = this.regions.get(key);
    if (!region) return;
    this.clear(region);
    if (!region.blocks.size) {
      this.regions.delete(key);
      return;
    }
    const batches = new Map<THREE.Material, Batch>();
    for (const b of region.blocks) {
      if (!b.enabled || !b.shape) continue;
      const tint = new THREE.Color(b.userData.logicProperties.blockTint || tintFor(b.blockId));
      const unit = b.scale.x === 1 && b.scale.y === 1 && b.scale.z === 1;
      for (const face of b.shape.faces) {
        if (face.cull && unit) {
          const other = this.neighbour(b, face.cull.clone().applyQuaternion(b.quaternion));
          if (other?.shape && other.scale.equals(b.scale)) {
            const same = other.blockId === b.blockId;
            if (other.shape.opaque || (same && other.shape.full && !b.blockId.endsWith('_leaves'))) continue;
            if (same && !face.cull.y && ['water', 'lava'].includes(shortId(b.blockId))) continue;
          }
        }
        const material = face.tile.page.materials[face.blend ? 1 : 0]!;
        if (!batches.has(material)) batches.set(material, new Batch());
        batches.get(material)!.add(face, b.pose, tint);
      }
    }
    for (const [material, batch] of batches) {
      const mesh = batch.mesh(material);
      mesh.name = 'Bloques · ' + key;
      mesh.userData.blockChunk = key;
      mesh.userData.ignoreRaycast = true;
      mesh.raycast = () => {};
      mesh.castShadow = !material.transparent;
      mesh.receiveShadow = true;
      region.meshes.push(mesh);
      this.scene.add(mesh);
    }
  }
  update() {
    // Three's transforms are edited in place by the inspector, undo, and logic tools.
    for (const b of this.records) {
      if (b.visible !== b.enabled || !b.pose.equals(b.matrix)) this.locate(b);
    }
    let quota = 128;
    for (const b of this.refresh) {
      this.refresh.delete(b);
      this.resolve(b);
      if (!--quota) break;
    }
    const start = performance.now();
    let remaining = 2;
    for (const key of this.dirty) {
      // Coalesce loading a large map into a single build per region.
      if (this.regions.get(key)?.pending.size) continue;
      this.dirty.delete(key);
      this.rebuild(key);
      if (!--remaining || performance.now() - start > 3) break;
    }
    if (this.records.size || this.structures) this.models.atlas.update(start);
  }
  dispose() {
    this.closed = true;
    this.regions.forEach((region) => this.clear(region));
    this.models.atlas.dispose();
    this.sprites.dispose();
    delete this.scene[runtimeKey];
  }
}
export function blocks(scene: BlockScene) {
  return (scene[runtimeKey] ??= new BlockWorld(scene));
}
export function configureBlockLighting(scene: BlockScene | undefined, settings: LabSettings) {
  if (scene && (settings.enabled || scene[runtimeKey])) blocks(scene).configureLab(settings);
}
export function updateBlocks(scene: BlockScene) {
  scene[runtimeKey]?.update();
}
export function disposeBlocks(scene: BlockScene) {
  scene[runtimeKey]?.dispose();
}
export function makeBlock(
  scene: BlockScene,
  world: RAPIER.World,
  item: any,
  colliders: RAPIER.ColliderDesc[],
) {
  const input = item.logicProperties?.blockId;
  const id =
    typeof input === 'string' && input.length < 256 && /^[a-z0-9_./:-]+$/.test(input)
      ? input
      : 'minecraft:stone';
  item.logicProperties = { ...item.logicProperties, blockId: id };
  const size = (item.scale = dimensions(id));
  const block = new Block(size, world);
  block.addEventListener('added', () => blocks(scene).register(block));
  block.addEventListener('removed', () => scene[runtimeKey]?.unregister(block));
  if (!permeable(id)) colliders.push(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2));
  return block;
}
