import * as THREE from "three";
const attr = (mesh: THREE.Mesh, name: string) => mesh.geometry.attributes[name] as THREE.BufferAttribute | undefined;

type Part = { mesh: THREE.Mesh; matrix: THREE.Matrix4; geometry: THREE.BufferGeometry; pos: number; uv: number; material: THREE.MeshStandardMaterial; version: number; color: THREE.Color; map: THREE.Texture | null; mapVersion: number; transform: THREE.Matrix3; cast: boolean; receive: boolean; look: number[]; id?: number; geometryId?: number };
type Entry = { object: THREE.Object3D; parts: Part[]; changed: number; batch?: Batch; seen: boolean };
/** What a material can change without telling: colours and numbers are read by every draw, so they have no version. */
const look = (m: THREE.MeshStandardMaterial, i: number): number => i === 0 ? m.emissive.getHex() : i === 1 ? m.emissiveIntensity : i === 2 ? m.roughness : i === 3 ? m.metalness : i === 4 ? m.opacity : i === 5 ? Number(m.transparent) : i === 6 ? Number(m.visible) : m.side;
const LOOKS = [0, 1, 2, 3, 4, 5, 6, 7];
/** How often a piece that cannot be batched is looked at again. */
const RETRY_MS = 1000;
type Batch = { mesh: THREE.BatchedMesh; material: THREE.MeshStandardMaterial; map: THREE.Texture | null; entries: Set<Entry>; vertices: number; indices: number; usedVertices: number; usedIndices: number; instances: number; capacity: number; wasteVertices: number; wasteIndices: number };

export class StillBatches {
  static enabled = true;
  private entries = new Map<THREE.Object3D, Entry>();
  private batches = new Map<string, Batch>();
  private active: Batch[] = [];
  /** The batches drawn in this frame, and a number that changes with anything that changes their shape. */
  readonly shown: THREE.BatchedMesh[] = [];
  version = 0;
  /** Whether a batch leaves itself out of a shadow that already has it. */
  skips: ((shadowCamera: THREE.Camera) => boolean) | null = null;
  private culled = new Set<THREE.Object3D>();
  private last = 0;
  private placed = false;
  private refused = new WeakMap<THREE.Object3D, number>();
  private uv = new THREE.Vector2();
  private inverse = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  constructor(private scene: THREE.Scene) {}

  private eligible(object: THREE.Object3D, mesh: THREE.Mesh) {
    const m = mesh.material as THREE.MeshStandardMaterial, g = mesh.geometry, t = m?.map;
    const data = object.userData, md = mesh.userData;
    if (g) for (const name in g.morphAttributes) if (g.morphAttributes[name]?.length) return false;
    if (m) for (const name in m) if (name !== "map" && (m as any)[name]?.isTexture) return false;
    return mesh.isMesh && !(mesh as any).isSkinnedMesh && !(mesh as any).isInstancedMesh && !(mesh as any).isBatchedMesh &&
      mesh.children.length === 0 && mesh.visible && mesh.layers.mask === 1 && mesh.renderOrder === 0 &&
      !Object.hasOwn(mesh, "onBeforeRender") && mesh.matrixWorld.determinant() > 0 &&
      !!g?.attributes.position &&
      !Array.isArray(m) && m?.type === "MeshStandardMaterial" && m.visible && !m.transparent && m.opacity === 1 && m.alphaTest === 0 &&
      m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && !m.wireframe && !m.clippingPlanes?.length &&
      !t?.userData.animatedPath && !(t as any)?.isCanvasTexture && !(t as any)?.isVideoTexture &&
      !data.animatedPath && !data.worldMotion && !md.animatedPath && !md.worldMotion &&
      data.textureSettings?.subsurface?.enabled !== true && !data.logicProperties?.sequences?.length && !data.waypoints && !data.logicProperties?.waypoints;
  }

  private parts(object: THREE.Object3D): THREE.Mesh[] | null {
    if (!object.userData.isEditableMapObject || !object.userData.mapObjectType || object.layers.mask !== 1 || object.renderOrder !== 0 || Object.hasOwn(object, "onBeforeRender")) return null;
    object.updateWorldMatrix(false, true);
    const meshes = (object as THREE.Mesh).isMesh ? [object as THREE.Mesh] : object.userData.mapObjectType === "stairs" ? object.children as THREE.Mesh[] : [];
    return meshes.length && meshes.every(mesh => this.eligible(object, mesh)) ? meshes : null;
  }

  private snapshot(mesh: THREE.Mesh): Part {
    const material = mesh.material as THREE.MeshStandardMaterial, map = material.map;
    if (map?.matrixAutoUpdate) map.updateMatrix();
    return { mesh, matrix: mesh.matrixWorld.clone(), geometry: mesh.geometry, pos: attr(mesh, "position")!.version, uv: attr(mesh, "uv")?.version ?? -1, material, version: material.version, color: material.color.clone(), map, mapVersion: map?.version ?? -1, transform: map ? map.matrix.clone() : new THREE.Matrix3(), cast: mesh.castShadow, receive: mesh.receiveShadow, look: LOOKS.map(i => look(material, i)) };
  }

  /** Runs for every piece in every frame: only comparisons, `eligible` has already said the rest.
   * A piece that only moved follows inside its batch: taking a whole house out would draw it piece by piece while it is dragged. */
  private unchanged(entry: Entry) {
    let moved = false;
    const object = entry.object, data = object.userData;
    if (data.logicProperties?.sequences?.length || data.logicProperties?.waypoints || data.textureSettings?.subsurface?.enabled === true) return false;
    if (object.parent !== this.scene || !object.userData.isEditableMapObject || object.layers.mask !== 1 || object.renderOrder !== 0 || Object.hasOwn(object, "onBeforeRender") || ((object as THREE.Mesh).isMesh ? entry.parts.length !== 1 || object.children.length !== 0 : object.userData.mapObjectType !== "stairs" || object.children.length !== entry.parts.length)) return false;
    if (!this.placed || object.children.length) object.updateWorldMatrix(false, true);
    for (let i = 0; i < entry.parts.length; i++) {
      const p = entry.parts[i], mesh = p.mesh, m = mesh.material as THREE.MeshStandardMaterial, t = m?.map;
      if (mesh !== object && object.children[i] !== mesh) return false;
      if (t?.matrixAutoUpdate) t.updateMatrix();
      if (!mesh.visible || mesh.children.length || p.geometry !== mesh.geometry || p.pos !== attr(mesh, "position")!.version || p.uv !== (attr(mesh, "uv")?.version ?? -1) || p.material !== m || p.version !== m.version || !p.color.equals(m.color) || p.map !== t || p.mapVersion !== (t?.version ?? -1) || (t && !p.transform.equals(t.matrix)) || p.cast !== mesh.castShadow || p.receive !== mesh.receiveShadow || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false;
      for (const at of LOOKS) if (p.look[at] !== look(m, at)) return false;
      if (!p.matrix.equals(mesh.matrixWorld)) moved = true;
    }
    if (moved) {
      // Mirrored pieces need their faces the other way round, and that is per material.
      if (!entry.batch || entry.parts.some((p) => !(p.mesh.matrixWorld.determinant() > 0))) return false;
      for (const p of entry.parts) { p.matrix.copy(p.mesh.matrixWorld); entry.batch.mesh.setMatrixAt(p.id!, this.place(p.matrix)); }
      this.version++;
    }
    return true;
  }

  private key(p: Part) {
    const m = p.material, t = p.map, g = p.geometry;
    const layout = Object.keys(g.attributes).sort().map(k => { const a = g.attributes[k]; return `${k}:${a.itemSize}:${a.normalized}:${a.array.constructor.name}`; }).join(",");
    return [t?.source.uuid, t?.wrapS, t?.wrapT, t?.magFilter, t?.minFilter, t?.colorSpace, t?.flipY, t?.anisotropy, m.roughness, m.metalness, m.emissive.getHex(), m.emissiveIntensity, m.side, m.flatShading, m.fog, m.toneMapped, p.cast, p.receive, m.vertexColors, m.depthTest, m.depthWrite, m.blending, m.envMapIntensity, m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, !!g.index, layout].join("|");
  }

  private create(p: Part): Batch {
    const material = p.material.clone(); material.color.setRGB(1, 1, 1);
    const map = p.map?.clone() ?? null;
    if (map) { map.offset.set(0, 0); map.repeat.set(1, 1); map.center.set(0, 0); map.rotation = 0; map.matrixAutoUpdate = true; map.updateMatrix(); }
    material.map = map;
    const vertices = Math.max(16, p.geometry.attributes.position.count * 4), indices = Math.max(16, (p.geometry.index?.count ?? 0) * 4);
    const mesh = new THREE.BatchedMesh(4, vertices, indices, material);
    mesh.name = "still-batch"; mesh.visible = false; mesh.castShadow = p.cast; mesh.receiveShadow = p.receive;
    // Its bounds do not follow the pieces that come and go: each piece is culled on its own instead.
    mesh.frustumCulled = false; mesh.perObjectFrustumCulled = true; mesh.sortObjects = true; mesh.raycast = () => {};
    mesh.userData.ignoreRaycast = mesh.userData.ignorePlacementRaycast = true;
    const draw = mesh.onBeforeShadow;
    mesh.onBeforeShadow = (renderer, object, camera, shadowCamera, ...rest) => {
      if (this.skips?.(shadowCamera)) (mesh as any)._multiDrawCount = 0;
      else draw.call(mesh, renderer, object, camera, shadowCamera, ...rest);
    };
    this.scene.add(mesh);
    return { mesh, material, map, entries: new Set(), vertices, indices, usedVertices: 0, usedIndices: 0, instances: 0, capacity: 4, wasteVertices: 0, wasteIndices: 0 };
  }

  private place(matrix: THREE.Matrix4) { return this.local.multiplyMatrices(this.inverse.copy(this.scene.matrixWorld).invert(), matrix); }

  private add(entry: Entry, batch: Batch) {
    for (const p of entry.parts) {
      const g = p.geometry.clone(), v = g.attributes.position.count, n = g.index?.count ?? 0;
      if (p.map && g.attributes.uv) {
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) { this.uv.fromBufferAttribute(uv as THREE.BufferAttribute, i).applyMatrix3(p.transform); uv.setXY(i, this.uv.x, this.uv.y); }
      }
      if (batch.usedVertices + v > batch.vertices || batch.usedIndices + n > batch.indices) {
        while (batch.usedVertices + v > batch.vertices) batch.vertices *= 2;
        while (batch.usedIndices + n > batch.indices) batch.indices *= 2;
        batch.mesh.setGeometrySize(batch.vertices, batch.indices);
      }
      if (batch.instances === batch.capacity) { batch.capacity *= 2; batch.mesh.setInstanceCount(batch.capacity); }
      p.geometryId = batch.mesh.addGeometry(g); g.dispose();
      p.id = batch.mesh.addInstance(p.geometryId); batch.mesh.setMatrixAt(p.id, this.place(p.matrix)); batch.mesh.setColorAt(p.id, p.color);
      batch.usedVertices += v; batch.usedIndices += n; batch.instances++;
    }
    entry.batch = batch; batch.entries.add(entry); this.version++;
  }

  private remove(entry: Entry) {
    const b = entry.batch;
    if (!b) return;
    this.version++;
    for (const p of entry.parts) {
      b.mesh.deleteInstance(p.id!); b.mesh.deleteGeometry(p.geometryId!); b.instances--;
      b.wasteVertices += p.geometry.attributes.position.count; b.wasteIndices += p.geometry.index?.count ?? 0;
    }
    b.entries.delete(entry); entry.batch = undefined;
    if (!b.entries.size) {
      this.scene.remove(b.mesh); b.mesh.dispose(); b.material.dispose(); b.map?.dispose();
      for (const [key, value] of this.batches) if (value === b) this.batches.delete(key);
    } else if (b.wasteVertices > b.usedVertices / 2) {
      b.mesh.optimize(); b.usedVertices -= b.wasteVertices; b.usedIndices -= b.wasteIndices; b.wasteVertices = b.wasteIndices = 0;
    }
  }

  /** `placed`: whoever calls has already brought the world matrix of every piece up to date in this frame. */
  prepare(hidden: THREE.Object3D[], now: number, placed = false) {
    this.placed = placed;
    if (!StillBatches.enabled) return;
    for (const entry of this.entries.values()) entry.seen = false;
    const waiting = new Map<string, Entry[]>();
    this.culled.clear(); for (const object of hidden) this.culled.add(object);
    for (const object of this.scene.children) {
      if (!object.userData.isEditableMapObject) continue;
      let entry = this.entries.get(object);
      if (entry) {
        entry.seen = true;
        const culled = !object.visible && this.culled.has(object);
        if (culled) object.visible = true;
        const unchanged = object.visible && this.unchanged(entry);
        if (culled) object.visible = false;
        if (!unchanged) { this.remove(entry); this.entries.delete(object); entry = undefined; }
      }
      if (!entry) {
        if (!object.visible) continue;
        if (now < (this.refused.get(object) ?? 0)) continue;
        const meshes = this.parts(object);
        if (!meshes) { this.refused.set(object, now + RETRY_MS); continue; }
        entry = { object, parts: meshes.map(m => this.snapshot(m)), changed: now, seen: true };
        this.entries.set(object, entry);
      }
      if (!entry.batch && now - entry.changed >= 1000) {
        const key = this.key(entry.parts[0]);
        if (entry.parts.every(p => this.key(p) === key)) {
          let group = waiting.get(key); if (!group) waiting.set(key, group = []); group.push(entry);
        }
      }
    }
    for (const [object, entry] of this.entries) if (!entry.seen) { this.remove(entry); this.entries.delete(object); }
    // A share of the frame, not a fixed time: a slow scene is the one that needs its batches soonest.
    const deadline = performance.now() + Math.min(60, Math.max(3, (now - this.last) * 0.15)); this.last = now;
    for (const [key, group] of waiting) {
      let batch = this.batches.get(key);
      if (!batch && group.length >= 4) { batch = this.create(group[0].parts[0]); this.batches.set(key, batch); }
      if (!batch) continue;
      for (const entry of group) { this.add(entry, batch); if (performance.now() >= deadline) break; }
      if (performance.now() >= deadline) break;
    }
    for (const batch of this.batches.values()) {
      let shown = false;
      for (const entry of batch.entries) {
        const visible = entry.object.visible;
        for (const p of entry.parts) if (batch.mesh.getVisibleAt(p.id!) !== visible) { batch.mesh.setVisibleAt(p.id!, visible); this.version++; }
        if (visible) { entry.object.visible = false; hidden.push(entry.object); shown = true; }
      }
      if (shown) { batch.mesh.visible = true; this.active.push(batch); if (batch.mesh.castShadow) this.shown.push(batch.mesh); }
    }
  }

  finish() { for (const batch of this.active) batch.mesh.visible = false; this.active.length = this.shown.length = 0; }
  dispose() { this.finish(); for (const entry of this.entries.values()) this.remove(entry); this.entries.clear(); }
}
