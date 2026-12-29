import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { nodeRef, type VehicleDefinition } from "../../../server/shared/vehicleContract";

type Batch = { geometry: THREE.BufferGeometry; material: THREE.Material; cast: boolean; receive: boolean; order: number; layer: number; culled: boolean; paths: string[] };
type Entry = { batches: Batch[]; users: number };
const cache = new WeakMap<THREE.Object3D, Map<string, Entry>>();

/** Keeps the original tree intact while its static leaves share drawings. */
export function joinVehicleMeshes(source: THREE.Object3D, model: THREE.Object3D, definition: VehicleDefinition, clips: readonly THREE.AnimationClip[], anchors?: ReadonlyMap<string, THREE.Object3D>): () => void {
 if (definition.look.kind !== "glb") return () => {};
 const look = definition.look, excluded = new Set<THREE.Object3D>(), byRef = new Map<string, THREE.Object3D>();
 const index = (node: THREE.Object3D, path: number[]) => { byRef.set(nodeRef(path, node.name), node); node.children.forEach((child, i) => index(child, [...path, i])); }; index(model, []);
 const refs = [...definition.wheels, ...(definition.rotors ?? []), ...(definition.doors ?? []), ...(definition.links ?? []), ...(definition.joints ?? []), ...(definition.chain?.segments ?? [])].flatMap(item => item.node ? [item.node] : []);
 refs.push(...look.hidden, ...Object.keys(look.signals ?? {})); if (look.steering) refs.push(look.steering);
 for (const ref of refs) { const node = (anchors ?? byRef).get(ref); if (node) node.traverse(child => excluded.add(child)); }
 if ((definition.motions ?? []).some(m => m.play.kind === "wave" && !m.play.joint)) return () => {};
 // Protect every clip, including those that may be selected later.
 for (const clip of clips) for (const track of clip.tracks) {
  let target: THREE.Object3D | null = null;
  try { const parsed = THREE.PropertyBinding.parseTrackName(track.name); target = THREE.PropertyBinding.findNode(model, parsed.nodeName) as THREE.Object3D | null; } catch { return () => {}; }
  if (!target) return () => {}; target.traverse(child => excluded.add(child));
 }
 const materials: THREE.Material[] = []; model.traverse((node: any) => { if (node.isMesh) for (const material of Array.isArray(node.material) ? node.material : [node.material]) if (!materials.includes(material)) materials.push(material); });
 const tinted = new Set(materials.filter((_, i) => !!look.tints[i]));
 model.updateWorldMatrix(true, true);
 const groups = new Map<string, { meshes: THREE.Mesh[]; paths: string[]; matrices: THREE.Matrix4[] }>();
 for (const [ref, node] of byRef) {
  const mesh = node as THREE.Mesh, geometry = mesh.geometry, material = mesh.material as THREE.Material;
  if (!mesh.isMesh || mesh.children.length || (mesh as THREE.SkinnedMesh).isSkinnedMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || excluded.has(mesh) || !geometry?.isBufferGeometry || !material || Array.isArray(material) || material.transparent || tinted.has(material) || mesh.morphTargetInfluences || Object.keys(geometry.morphAttributes).length || geometry.groups.length || geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity || !geometry.getAttribute("position") || (geometry.index?.count ?? geometry.getAttribute("position").count) % 3 || Object.hasOwn(mesh, "onBeforeRender") || Object.hasOwn(mesh, "onAfterRender") || Object.hasOwn(mesh, "onBeforeShadow")) continue;
  let visible = true; for (let p: THREE.Object3D | null = mesh; p && p !== model.parent; p = p.parent) if (!p.visible || excluded.has(p)) { visible = false; break; }
  if (!visible) continue;
  const attributes = Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b));
  if (attributes.some(([, a]) => (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute || a.count !== geometry.getAttribute("position").count || (a as THREE.BufferAttribute).gpuType !== THREE.FloatType)) continue;
  if (["position", "normal", "tangent"].some(name => geometry.getAttribute(name) && !(geometry.getAttribute(name).array instanceof Float32Array))) continue;
  if (mesh.customDepthMaterial || mesh.customDistanceMaterial) continue;
  const signature = attributes.map(([name, a]) => `${name}:${a.itemSize}:${a.normalized}:${a.array.constructor.name}`).join("|");
  const matrix = new THREE.Matrix4(); for (let p: THREE.Object3D | null = mesh; p && p !== model; p = p.parent) matrix.premultiply(p.matrix);
  if (Math.abs(matrix.determinant()) < 1e-12) continue;
  const key = [material.uuid, signature, mesh.castShadow, mesh.receiveShadow, mesh.renderOrder, mesh.layers.mask, mesh.frustumCulled].join(";");
  let group = groups.get(key); if (!group) groups.set(key, group = { meshes: [], paths: [], matrices: [] }); group.meshes.push(mesh); group.paths.push(ref); group.matrices.push(matrix);
 }
 const eligible = [...groups.values()].filter(g => g.meshes.length > 1); if (!eligible.length) return () => {};
 const key = JSON.stringify(eligible.map(g => g.meshes.map((m, i) => [g.paths[i], m.geometry.uuid, (m.material as THREE.Material).uuid, g.matrices[i].elements, m.castShadow, m.receiveShadow, m.renderOrder, m.layers.mask, m.frustumCulled])));
 let entries = cache.get(source); if (!entries) cache.set(source, entries = new Map()); let entry = entries.get(key);
 if (!entry) {
  const batches: Batch[] = [];
  for (const group of eligible) {
   const pieces = group.meshes.map((mesh, i) => {
    const g = mesh.geometry.clone(), count = g.getAttribute("position").count;
    if (!g.index) g.setIndex(Array.from({ length: count }, (_, n) => n));
    g.applyMatrix4(group.matrices[i]);
    if (group.matrices[i].determinant() < 0) { const idx = g.index!, tangent = g.getAttribute("tangent"); for (let j = 0; j + 2 < idx.count; j += 3) { const a = idx.getX(j + 1); idx.setX(j + 1, idx.getX(j + 2)); idx.setX(j + 2, a); } if (tangent?.itemSize === 4) for (let j = 0; j < tangent.count; j++) tangent.setW(j, -tangent.getW(j)); }
    return g;
   });
   const geometry = mergeGeometries(pieces); pieces.forEach(g => g.dispose()); if (!geometry) continue;
   const mesh = group.meshes[0]; batches.push({ geometry, material: mesh.material as THREE.Material, cast: mesh.castShadow, receive: mesh.receiveShadow, order: mesh.renderOrder, layer: mesh.layers.mask, culled: mesh.frustumCulled, paths: group.paths });
  }
  if (!batches.length) return () => {}; entry = { batches, users: 0 }; entries.set(key, entry);
 }
 entry.users++; const active = entry, owner = entries, originals: THREE.Object3D[] = [], joined: THREE.Mesh[] = [];
 for (const batch of active.batches) {
  for (const ref of batch.paths) { const node = byRef.get(ref)!; node.visible = false; originals.push(node); }
  const mesh = new THREE.Mesh(batch.geometry, batch.material); mesh.castShadow = batch.cast; mesh.receiveShadow = batch.receive; mesh.renderOrder = batch.order; mesh.layers.mask = batch.layer; mesh.frustumCulled = batch.culled; mesh.userData.sharedMaterial = true; model.add(mesh); joined.push(mesh);
 }
 let released = false; return () => { if (released) return; released = true; originals.forEach(node => { node.visible = true; }); joined.forEach(mesh => mesh.removeFromParent()); if (--active.users === 0) { active.batches.forEach(batch => batch.geometry.dispose()); owner.delete(key); } };
}
