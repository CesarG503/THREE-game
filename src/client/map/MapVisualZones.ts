import * as THREE from "three";
import { LampPool } from "./LampPool";
import { StillBatches } from "./StillBatches";
import { VehicleCrowd } from "../vehicles/VehicleCrowd";

const CELL = 48;
const KEEP_MS = 3000;
const CHECK_MS = 100;
export const DEFAULT_MAP_DISTANCE = 160;
/** The camera of the game sees no further. */
export const MAX_MAP_DISTANCE = 1000;
/** What a map saved as its viewing distance, in metres; undefined when it says nothing usable. */
export function mapViewDistance(value: unknown): number | undefined {
  const metres = typeof value === "number" ? value : NaN;
  return Number.isFinite(metres) && metres > 0 ? Math.min(MAX_MAP_DISTANCE, Math.max(40, metres)) : undefined;
}

type Bounds = {
  box: THREE.Box3; transform: THREE.Matrix4; geometry?: THREE.BufferGeometry;
  children: number; first?: THREE.Object3D; size: THREE.Vector3; frame: number;
  cell?: number;
};
type Activate = (signal: AbortSignal) => void;
type Area = { box: THREE.Box3; cell?: number; transform: THREE.Matrix4 };
type Resource = { activate: Activate; controller?: AbortController; lastUsed: number; /** The room it took, loaded, when it was let go. */ left?: Area };
const managers = new WeakMap<THREE.Scene, MapVisualZones>();

// Scenes used for thumbnails and standalone tools have no streaming loop.
export const hasMapZones = (scene?: THREE.Scene) => scene && managers.has(scene);

export function zoneResource(scene: THREE.Scene | undefined, target: THREE.Object3D, key: string, activate?: Activate) {
  const manager = scene && managers.get(scene);
  if (manager) manager.bind(target, key, activate);
  else activate?.(new AbortController().signal);
}

/** Render residency is local to one scene. Never detach a game entity, stop a
 * controller, edit serialized flags or disable a Rapier collider to cull it. */
export class MapVisualZones {
  private resources = new Map<THREE.Object3D, Map<string, Resource>>();
  private bounds = new WeakMap<THREE.Object3D, Bounds>();
  private frame = 0;
  private cells = new Map<number, boolean>();
  private cellBox = new THREE.Box3();
  private eye = new THREE.Vector3();
  private frustum = new THREE.Frustum();
  private projection = new THREE.Matrix4();
  private expanded = new THREE.Box3();
  private hidden: THREE.Object3D[] = [];
  readonly still: StillBatches;
  readonly crowd: VehicleCrowd;
  private lamps: LampPool;
  private lampObjects: THREE.Object3D[] = [];

  constructor(private scene: THREE.Scene) { this.still = new StillBatches(scene); this.crowd = new VehicleCrowd(scene); this.crowd.waits = true; this.lamps = new LampPool(scene); managers.set(scene, this); }

  bind(target: THREE.Object3D, key: string, activate?: Activate) {
    let entries = this.resources.get(target);
    if (!entries) this.resources.set(target, entries = new Map());
    entries.get(key)?.controller?.abort();
    if (activate) { entries.set(key, { activate, lastUsed: 0 }); this.checked = -Infinity; }
    else entries.delete(key);
    if (!entries.size) this.resources.delete(target);
  }

  private box(object: THREE.Object3D) {
    const geometry = (object as THREE.Mesh).geometry;
    const dims = object.userData.originalScale;
    let state = this.bounds.get(object);
    if (state?.frame === this.frame) return state;
    if (!state) {
      state = { box: new THREE.Box3(), transform: new THREE.Matrix4(), children: -1, size: new THREE.Vector3(), frame: -1 };
      this.bounds.set(object, state);
    }
    state.frame = this.frame;
    object.updateWorldMatrix(object.parent !== this.scene, false);
    if (!state.transform.equals(object.matrixWorld) || state.geometry !== geometry ||
        state.children !== object.children.length || state.first !== object.children[0] ||
        (dims && !state.size.equals(dims))) {
      state.geometry = geometry;
      state.children = object.children.length;
      state.first = object.children[0];
      if (dims) state.size.copy(dims);
      state.transform.copy(object.matrixWorld);
      state.box.setFromObject(object);
      if (state.box.isEmpty()) state.box.expandByPoint(new THREE.Vector3().setFromMatrixPosition(object.matrixWorld));
      // Only share a decision when the entire volume fits in one tile.
      // Long walls, roads and rotated objects spanning several tiles use
      // their own world bounds so their pivot cannot hide a nearby end.
      const { min, max } = state.box;
      const x = Math.round(min.x / CELL), y = Math.round(min.y / CELL), z = Math.round(min.z / CELL);
      state.cell = x === Math.round(max.x / CELL) && y === Math.round(max.y / CELL) && z === Math.round(max.z / CELL)
        ? (x * 65536 + y) * 65536 + z : undefined;
    }
    return state;
  }

  private wanted(state: Pick<Bounds, "box" | "cell">, distance: number) {
    const key = state.cell;
    let box = state.box;
    if (key !== undefined) {
      const cached = this.cells.get(key);
      if (cached !== undefined) return cached;
      const center = this.cellBox.min.copy(box.min).divideScalar(CELL).round().multiplyScalar(CELL);
      this.cellBox.max.copy(center).addScalar(CELL / 2);
      center.addScalar(-CELL / 2);
      box = this.cellBox;
    }
    const d = box.distanceToPoint(this.eye);
    const load = d <= distance + CELL && (d <= CELL * 1.5 ||
      this.frustum.intersectsBox(this.expanded.copy(box).expandByScalar(CELL)));
    if (key !== undefined) this.cells.set(key, load);
    return load;
  }

  private consider(object: THREE.Object3D, distance: number) {
    if (!object.visible || (!object.userData.isEditableMapObject && !object.userData.isMapLevel) || object.userData.isEditorGroupPivot) return;
    const bounds = this.box(object).box;
    // A light can influence a visible surface even if its helper is offscreen.
    if (object.userData.mapObjectType === "logic_light") {
      const range = Number(object.userData.physicalLight?.distance);
      if (!(range > 0)) return;
      distance += range;
    }
    if (bounds.distanceToPoint(this.eye) > distance) {
      object.visible = false;
      this.hidden.push(object);
    } else if (object.userData.isMapLevel) {
      this.cullParts(object, distance, true);
    } else if (object.userData.isRoadTrack || object.userData.mapObjectType?.startsWith("environment_")) {
      this.cullParts(object, distance);
    }
  }

  private cullParts(object: THREE.Object3D, distance: number, level = false) {
    for (const child of object.children) {
      if (!child.visible) continue;
      if ((level && (child as THREE.Mesh).isMesh) || child.userData.isRoadSector || child.userData.roadStructure || child.name === "FinishLine") {
        if (this.box(child).box.distanceToPoint(this.eye) > distance) {
          child.visible = false;
          this.hidden.push(child);
          continue;
        }
      }
      if (child.children.length) this.cullParts(child, distance, level);
    }
  }

  private checked = -Infinity;
  private loadedAt = 0;
  private checkedAt = new THREE.Vector3(Infinity, 0, 0);
  private loadNearby(now: number, distance: number) {
    // With nothing waiting, ten looks a second are plenty to ask for a texture a whole cell before it is seen.
    if (now >= this.checked && now - this.checked < CHECK_MS && this.eye.distanceToSquared(this.checkedAt) < CELL) return;
    this.checkedAt.copy(this.eye);
    const queue: { resource: Resource; distance: number }[] = [];
    for (const [target, entries] of this.resources) {
      let root = target, visible = target.visible;
      while (root.parent) {
        root = root.parent;
        visible &&= root.visible;
      }
      if (root !== this.scene) {
        for (const resource of entries.values()) resource.controller?.abort();
        this.resources.delete(target);
        continue;
      }
      const state = this.box(target);
      // Keep the immediate surroundings warm in every direction. Beyond that,
      // request only cells in front of this camera plus a one-cell turn margin.
      let wanted = visible && this.wanted(state, distance);
      // A ring road or a merged wall may surround a large empty area.
      // Only the sector views draw the parent surface in a partitioned mesh.
      if (wanted && state.geometry?.drawRange.count === 0) {
        wanted = target.children.some(child => child.visible && child.userData.isRoadSector &&
          this.wanted(this.box(child), distance));
      }
      for (const resource of entries.values()) {
        // Loaded and unloaded it may measure differently: what was let go for being out of view must not come back for its smaller stand-in, over and over.
        const back = wanted && (resource.controller || !resource.left?.transform.equals(state.transform) || this.wanted(resource.left, distance));
        if (back) {
          resource.lastUsed = now;
          if (!resource.controller) queue.push({ resource, distance: state.box.distanceToPoint(this.eye) });
        } else if (resource.controller && now - resource.lastUsed > KEEP_MS) {
          resource.left = { box: state.box.clone(), cell: state.cell, transform: state.transform.clone() };
          resource.controller.abort();
          resource.controller = undefined;
        }
      }
    }
    this.checked = queue.length ? -Infinity : now;
    // Limit work after a teleport or a big map load. Reprioritize each frame.
    queue.sort((a,b) => a.distance - b.distance);
    // A share of the frame, as the batches do: at ten frames per second, sixteen a frame left a big map bare for most of a minute.
    const frame = Math.min(200, Math.max(0, now - this.loadedAt)); this.loadedAt = now;
    const deadline = performance.now() + Math.max(4, Math.min(20, frame * 0.1));
    for (const { resource } of queue.slice(0, Math.max(16, Math.round(frame * 0.8)))) {
      resource.controller = new AbortController();
      resource.activate(resource.controller.signal);
      // Procedural textures and grass generation can cost more than a URL request.
      if (performance.now() >= deadline) break;
    }
  }

  render(camera: THREE.PerspectiveCamera, distance: number, draw: () => void, now = performance.now()) {
    camera.updateWorldMatrix(true, false);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    distance = Math.min(distance, camera.far);
    this.scene.updateWorldMatrix(true, false);
    this.frame++;
    this.cells.clear();
    this.loadNearby(now, distance);
    // Visibility changes last for this render pass only. Gameplay, editor
    // picking, other cameras and outgoing network snapshots see the real flags.
    try {
      for (const object of this.scene.children) {
        if (object.name === "map-terrain") {
          for (const part of object.children) this.consider(part, distance);
        } else this.consider(object, distance);
        if (object.visible && object.userData.mapObjectType === "logic_light") this.lampObjects.push(object);
      }
      this.lamps.prepare(this.lampObjects, this.frustum, this.eye, now);
      this.still.prepare(this.hidden, now, true);
      this.crowd.prepare(this.frustum);
      draw();
    } finally {
      this.crowd.finish();
      this.still.finish();
      this.lamps.finish();
      this.lampObjects.length = 0;
      for (const object of this.hidden) object.visible = true;
      this.hidden.length = 0;
    }
  }

  /** The renderer has just drawn the map with this camera. */
  drew(renderer: THREE.WebGLRenderer, camera: THREE.Camera) { this.lamps.drew(renderer, camera, performance.now()); this.crowd.drew(renderer, camera); }

  /** A whole map has just been put in the scene. */
  mapLoaded() { this.lamps.mapLoaded(); }

  dispose() {
    this.crowd.dispose();
    this.still.dispose();
    this.lamps.dispose();
    for (const entries of this.resources.values()) {
      for (const resource of entries.values()) resource.controller?.abort();
    }
    this.resources.clear();
    managers.delete(this.scene);
  }
}
