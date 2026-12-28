import * as THREE from "three";

import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { findNode, freeModel, type ModelTreeNode } from "./VehicleModel";
import { VEHICLE_LIMITS } from "../../../server/shared/vehicleContract";

type Point = [number, number, number];
export interface SeparatedWheel { name: string; center: Point; radius: number; width: number }
export interface ImportedModel { scene: THREE.Group; animations: THREE.AnimationClip[] }
export interface ImportVariant { source: THREE.Group; bytes: ArrayBuffer }
export interface PreparedImport { original: ImportVariant; separated: ImportVariant | null; wheels: SeparatedWheel[]; warning?: string }
export function separatedWheelRefs(tree: readonly ModelTreeNode[], wheels: readonly SeparatedWheel[] = [], source?: THREE.Object3D): Set<string> {
 const names = new Set(wheels.map((wheel) => wheel.name)); return new Set(tree.filter((node) => names.has(node.name) || (source && findNode(source, node.ref)?.userData.viperSeparatedWheel === true)).map((node) => node.ref));
}

/** Keep the file's clips when the scene needs to be written again. */
export async function readImportModel(bytes: ArrayBuffer): Promise<ImportedModel> {
 const manager = new THREE.LoadingManager();
 manager.setURLModifier((url) => { if (/^(blob:|data:)/.test(url)) return url; throw new Error("El modelo pide un archivo de fuera."); });
 const { scene, animations } = await new GLTFLoader(manager).parseAsync(bytes, ""); return { scene, animations };
}

/** The analyzed scene is loaded from exactly the bytes that will be saved. */
export async function prepareWheelImport(input: ImportedModel, bytes: ArrayBuffer, skip = false): Promise<PreparedImport> {
 const original = { source: input.scene, bytes };
 if (skip) return { original, separated: null, wheels: [] };
 const found = separateWheels(input.scene);
 if (!found.changed) return { original, separated: null, wheels: [] };
 if (found.wheels.length > VEHICLE_LIMITS.wheels) {
  try { const untouched = await readImportModel(bytes); return { original: { source: untouched.scene, bytes }, separated: null, wheels: [], warning: `Encontré más de ${VEHICLE_LIMITS.wheels} posibles ruedas: dejé el modelo tal cual para que lo revisés.` }; }
  finally { freeModel(input.scene); }
 }
 let saved: ImportedModel | undefined;
 try {
  const data = await new GLTFExporter().parseAsync(input.scene, { binary: true, onlyVisible: false, animations: input.animations }) as ArrayBuffer;
  saved = await readImportModel(data); const untouched = await readImportModel(bytes);
  return { original: { source: untouched.scene, bytes }, separated: { source: saved.scene, bytes: data }, wheels: found.wheels };
 } catch {
  if (saved) freeModel(saved.scene); const untouched = await readImportModel(bytes);
  return { original: { source: untouched.scene, bytes }, separated: null, wheels: [], warning: "No pude preparar las ruedas: dejé el modelo tal cual para que lo revisés." };
 } finally { freeModel(input.scene); }
}
interface Island { mesh: THREE.Mesh; faces: number[]; min: Point; max: Point; center: Point; radius: number; width: number; round: boolean }
interface MeshData { mesh: THREE.Mesh; islands: Island[]; count: number }
const wheelName = /wheel|rueda|tire|tyre|llanta|neum[aá]tico/i;
const hasWheelName = (node: THREE.Object3D, root: THREE.Object3D) => { for (let n: THREE.Object3D | null = node; n; n = n.parent) { if (wheelName.test(n.name)) return true; if (n === root) break; } return false; };
const indexAt = (g: THREE.BufferGeometry, i: number) => g.index ? g.index.getX(i) : i;

/** Split by triangles, welding positions before connectivity is tested. */
function islands(mesh: THREE.Mesh, matrix: THREE.Matrix4, tolerance: number): MeshData {
 const geometry = mesh.geometry, attr = geometry.getAttribute("position"), count = geometry.index?.count ?? attr.count, n = attr.count;
 const parent = new Int32Array(n), rank = new Uint8Array(n), points = new Float64Array(n * 3), cells = new Map<string, number[]>(), exact = new Map<string, number>(), v = new THREE.Vector3();
 for (let i = 0; i < n; i++) parent[i] = i;
 const find = (a: number): number => { let r = a; while (parent[r] !== r) r = parent[r]; while (parent[a] !== a) { const next = parent[a]; parent[a] = r; a = next; } return r; };
 const union = (a: number, b: number) => { a = find(a); b = find(b); if (a === b) return; if (rank[a] < rank[b]) [a, b] = [b, a]; parent[b] = a; if (rank[a] === rank[b]) rank[a]++; };
 for (let i = 0; i < n; i++) {
  v.fromBufferAttribute(attr, i).applyMatrix4(matrix); const at = i * 3; points[at] = v.x; points[at + 1] = v.y; points[at + 2] = v.z;
  const exactKey = `${v.x},${v.y},${v.z}`, same = exact.get(exactKey); if (same !== undefined) { union(i, same); continue; } exact.set(exactKey, i);
  const x = Math.floor(v.x / tolerance), y = Math.floor(v.y / tolerance), z = Math.floor(v.z / tolerance);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
   const list = cells.get(`${x + dx},${y + dy},${z + dz}`); if (!list) continue;
   for (const j of list) { const k = j * 3; if (Math.abs(points[k] - v.x) <= tolerance && Math.abs(points[k + 1] - v.y) <= tolerance && Math.abs(points[k + 2] - v.z) <= tolerance && Math.hypot(points[k] - v.x, points[k + 1] - v.y, points[k + 2] - v.z) <= tolerance) union(i, j); }
  }
  const key = `${x},${y},${z}`, list = cells.get(key); if (list) list.push(i); else cells.set(key, [i]);
 }
 for (let i = 0; i + 2 < count; i += 3) { const a = indexAt(geometry, i); union(a, indexAt(geometry, i + 1)); union(a, indexAt(geometry, i + 2)); }
 const groups = new Map<number, number[]>();
 for (let i = 0; i + 2 < count; i += 3) { const root = find(indexAt(geometry, i)), list = groups.get(root); if (list) list.push(i); else groups.set(root, [i]); }
 const result: Island[] = [];
 for (const faces of groups.values()) {
  const min: Point = [Infinity, Infinity, Infinity], max: Point = [-Infinity, -Infinity, -Infinity];
  for (const face of faces) for (let j = 0; j < 3; j++) { const at = indexAt(geometry, face + j) * 3; for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], points[at + k]); max[k] = Math.max(max[k], points[at + k]); } }
  const center: Point = [0, 1, 2].map((k) => (min[k] + max[k]) / 2) as Point, width = max[0] - min[0], height = max[1] - min[1], length = max[2] - min[2], radius = (height + length) / 4;
  let outer = 0, outside = 0, total = 0, sectors = 0;
  for (const face of faces) for (let j = 0; j < 3; j++) { const at = indexAt(geometry, face + j) * 3, y = points[at + 1] - center[1], z = points[at + 2] - center[2], r = Math.hypot(y, z); total++; if (r > radius * 1.16) outside++; if (r >= radius * 0.78 && r <= radius * 1.16) { outer++; sectors |= 1 << ((Math.floor((Math.atan2(y, z) + Math.PI) * 8 / (Math.PI * 2)) + 8) % 8); } }
  const sectorCount = sectors.toString(2).replace(/0/g, "").length;
  const round = radius > tolerance * 10 && width > radius * 0.1 && Math.min(height, length) > Math.max(height, length) * 0.72 && width < height * 1.8 && outer / total > 0.18 && outside / total < 0.08 && sectorCount >= 7;
  result.push({ mesh, faces, min, max, center, radius, width, round });
 }
 return { mesh, islands: result, count };
}

/** Rebuild only used vertices so bounds do not include triangles in other pieces. */
function subset(source: THREE.BufferGeometry, faces: number[]): THREE.BufferGeometry {
 const result = new THREE.BufferGeometry(), oldToNew = new Map<number, number>(), vertices: number[] = [], indices: number[] = [];
 for (const face of faces) for (let j = 0; j < 3; j++) { const old = indexAt(source, face + j); let next = oldToNew.get(old); if (next === undefined) { next = vertices.length; oldToNew.set(old, next); vertices.push(old); } indices.push(next); }
 for (const [name, input] of Object.entries(source.attributes)) {
  const attr = input as THREE.BufferAttribute | THREE.InterleavedBufferAttribute, array = attr.array, Ctor = array.constructor as { new(length: number): typeof array }, values = new Ctor(vertices.length * attr.itemSize);
  for (let i = 0; i < vertices.length; i++) for (let j = 0; j < attr.itemSize; j++) values[i * attr.itemSize + j] = attr instanceof THREE.InterleavedBufferAttribute ? attr.data.array[vertices[i] * attr.data.stride + attr.offset + j] : attr.array[vertices[i] * attr.itemSize + j];
  const copy = attr instanceof THREE.Float16BufferAttribute ? new THREE.Float16BufferAttribute(values, attr.itemSize, attr.normalized) : new THREE.BufferAttribute(values, attr.itemSize, attr.normalized); copy.name = attr.name; copy.setUsage(attr instanceof THREE.InterleavedBufferAttribute ? attr.data.usage : attr.usage); if (attr instanceof THREE.BufferAttribute) copy.gpuType = attr.gpuType; result.setAttribute(name, copy);
 }
 result.setIndex(indices); result.name = source.name; result.userData = { ...source.userData };
 for (const group of source.groups) { let start = -1; for (let i = 0; i <= faces.length; i++) { const included = i < faces.length && faces[i] >= group.start && faces[i] + 2 < group.start + group.count; if (included && start < 0) start = i; else if (!included && start >= 0) { result.addGroup(start * 3, (i - start) * 3, group.materialIndex); start = -1; } } }
 const drawStart = source.drawRange.start, drawEnd = drawStart + source.drawRange.count, first = faces.findIndex((face) => face >= drawStart && face + 2 < drawEnd), visible = faces.filter((face) => face >= drawStart && face + 2 < drawEnd).length;
 if (first >= 0) result.setDrawRange(first * 3, visible * 3); else result.setDrawRange(0, 0);
 result.computeBoundingBox(); result.computeBoundingSphere(); return result;
}
function commonAncestor(nodes: THREE.Object3D[]): THREE.Object3D {
 let ancestor = nodes[0]; while (!nodes.every((node) => { for (let n: THREE.Object3D | null = node; n; n = n.parent) if (n === ancestor) return true; return false; })) ancestor = ancestor.parent!;
 return ancestor;
}

/** Separates confidently identified wheels in place. Coordinates are in the source's local space. */
export function separateWheels(source: THREE.Object3D): { wheels: SeparatedWheel[]; changed: boolean } {
 source.updateWorldMatrix(true, true);
 const sourceInverse = source.matrixWorld.clone().invert(), box = new THREE.Box3(), meshes: THREE.Mesh[] = [], names = new Set<string>(); let triangles = 0;
 source.traverse((node) => { names.add(node.name); const mesh = node as THREE.Mesh; if (!mesh.isMesh || !mesh.geometry?.getAttribute("position")) return; const position = mesh.geometry.getAttribute("position"); triangles += (mesh.geometry.index?.count ?? position.count) / 3; meshes.push(mesh); const bounds = mesh.geometry.boundingBox?.clone() ?? new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute); box.union(bounds.applyMatrix4(sourceInverse.clone().multiply(mesh.matrixWorld))); });
 if (box.isEmpty()) return { wheels: [], changed: false };
 const size = box.getSize(new THREE.Vector3()), sideways = size.x > size.z * 1.15, orientation = new THREE.Matrix4(); if (sideways) orientation.makeRotationY(Math.PI / 2);
 const measured = orientation.clone().multiply(sourceInverse), measuredBox = box.clone().applyMatrix4(orientation);
 const dimensions = measuredBox.getSize(new THREE.Vector3()), tolerance = Math.max(dimensions.x, dimensions.y, dimensions.z) * 1e-5;
 if (!Number.isFinite(tolerance) || !tolerance) return { wheels: [], changed: false };
 const data: MeshData[] = [];
 for (const mesh of meshes) {
  const geometry = mesh.geometry, aligned = (n: number) => !Number.isFinite(n) || n % 3 === 0;
  if ((mesh as THREE.SkinnedMesh).isSkinnedMesh || Object.keys(geometry.morphAttributes).length || (mesh as THREE.InstancedMesh).isInstancedMesh || !aligned(geometry.index?.count ?? geometry.getAttribute("position").count) || !aligned(geometry.drawRange.start) || !aligned(geometry.drawRange.count) || geometry.groups.some((g) => !aligned(g.start) || !aligned(g.count)) || (triangles > 150000 && !hasWheelName(mesh, source))) continue;
  data.push(islands(mesh, measured.clone().multiply(mesh.matrixWorld), tolerance));
 }
 const all = data.flatMap((d) => d.islands), low = measuredBox.min.y, mid = (measuredBox.max.x + measuredBox.min.x) / 2;
 const round = all.filter((p) => p.round && p.radius >= dimensions.z * 0.025 && p.radius <= dimensions.z * 0.3 && p.min[1] <= low + Math.max(p.radius * 0.55, dimensions.y * 0.12));
 const tyres = round.filter((p, index) => !round.some((big, other) => {
  if (big === p || Math.hypot(big.center[1] - p.center[1], big.center[2] - p.center[2]) >= big.radius * 0.2 || p.min[0] < big.min[0] - tolerance * 2 || p.max[0] > big.max[0] + tolerance * 2) return false;
  return big.radius > p.radius * 1.15 || (big.radius >= p.radius * 0.85 && (big.width > p.width + tolerance || (Math.abs(big.width - p.width) <= tolerance && (big.faces.length > p.faces.length || (big.faces.length === p.faces.length && other < index)))));
 }));
 // A tyre, its rim and its covers drawn as rounds side by side are one wheel, and so are twin wheels.
 const candidates: Island[] = [];
 for (const p of tyres.sort((a, b) => b.radius * b.width - a.radius * a.width)) {
  const whole = candidates.find((k) => Math.hypot(k.center[1] - p.center[1], k.center[2] - p.center[2]) < k.radius * 0.25 && p.radius < k.radius * 1.1 && Math.max(k.min[0], p.min[0]) - Math.min(k.max[0], p.max[0]) < k.radius * 0.3);
  if (!whole) { candidates.push({ ...p, min: [...p.min], max: [...p.max], center: [...p.center] }); continue; }
  whole.min[0] = Math.min(whole.min[0], p.min[0]); whole.max[0] = Math.max(whole.max[0], p.max[0]); whole.width = whole.max[0] - whole.min[0]; whole.center[0] = (whole.max[0] + whole.min[0]) / 2;
 }
 const paired = (a: Island, b: Island) => a !== b && Math.abs(a.radius - b.radius) < Math.max(a.radius, b.radius) * 0.2 && Math.abs(a.center[1] - b.center[1]) < Math.max(a.radius, b.radius) * 0.45 && Math.abs(a.center[2] - b.center[2]) < a.radius * 0.5 && Math.abs(a.center[0] + b.center[0] - 2 * mid) < a.radius * 0.7 && Math.abs(a.center[0] - b.center[0]) > a.width;
 const eligible = candidates.filter((a) => candidates.some((b) => paired(a, b) || (a !== b && Math.abs(a.center[0] - mid) < a.radius * 0.5 && Math.abs(b.center[0] - mid) < b.radius * 0.5 && Math.abs(a.radius - b.radius) < Math.max(a.radius, b.radius) * 0.2 && Math.abs(a.center[1] - b.center[1]) < Math.max(a.radius, b.radius) * 0.45 && Math.abs(a.center[2] - b.center[2]) > a.radius * 2)) || (Math.abs(a.center[0] - mid) < a.radius * 0.35 && candidates.some((b) => Math.abs(a.center[2] - b.center[2]) > a.radius * 2 && candidates.some((c) => paired(b, c)))));
 const selected = eligible.filter((a) => { const own = data.find((d) => d.mesh === a.mesh)!; return !hasWheelName(a.mesh, source) || eligible.filter((b) => b.mesh === a.mesh).length > 1 || own.islands.some((b) => b.faces !== a.faces && (b.radius > a.radius * 1.4 || Math.abs(b.center[2] - a.center[2]) > a.radius * 1.3)); });
 if (!selected.length) return { wheels: [], changed: false };
 const assignments = new Map<Island, number>();
 for (const p of all) {
  if (assignments.has(p)) continue; let best = -1, score = Infinity;
  for (let i = 0; i < selected.length; i++) {
   const w = selected[i], dx = Math.abs(p.center[0] - w.center[0]), dy = Math.abs(p.center[1] - w.center[1]), dz = Math.abs(p.center[2] - w.center[2]);
   if (p.min[0] < w.min[0] - tolerance * 2 || p.max[0] > w.max[0] + tolerance * 2 || dy + (p.max[1] - p.min[1]) / 2 > w.radius * 1.03 || dz + (p.max[2] - p.min[2]) / 2 > w.radius * 1.03) continue;
   const matrix = measured.clone().multiply(p.mesh.matrixWorld), attr = p.mesh.geometry.getAttribute("position"), point = new THREE.Vector3(); let inside = true;
   for (const face of p.faces) { for (let j = 0; j < 3; j++) { point.fromBufferAttribute(attr, indexAt(p.mesh.geometry, face + j)).applyMatrix4(matrix); if (Math.hypot(point.y - w.center[1], point.z - w.center[2]) > w.radius * 1.03 + tolerance * 2) { inside = false; break; } } if (!inside) break; }
   const distance = Math.hypot(dx, dy, dz); if (inside && distance < score) { score = distance; best = i; }
  }
  if (best >= 0) assignments.set(p, best);
 }
 const buckets = selected.map(() => new Map<THREE.Mesh, number[]>());
 for (const [part, i] of assignments) { const bucket = buckets[i], list = bucket.get(part.mesh); if (list) list.push(...part.faces); else bucket.set(part.mesh, [...part.faces]); }
 const wheels: SeparatedWheel[] = []; let serial = 0;
 for (let i = 0; i < selected.length; i++) {
  const tire = selected[i], bucket = buckets[i], parent = commonAncestor([...bucket.keys()]), local = new THREE.Vector3(...tire.center).applyMatrix4(measured.clone().multiply(parent.matrixWorld).invert()), group = new THREE.Group(); do { group.name = `Wheel_separated_${++serial}`; } while (names.has(group.name)); names.add(group.name); group.userData.viperSeparatedWheel = true; group.position.copy(local);
  const sourceRotation = source.getWorldQuaternion(new THREE.Quaternion()), parentRotation = parent.getWorldQuaternion(new THREE.Quaternion()), axisRotation = new THREE.Quaternion().setFromRotationMatrix(orientation).invert(); group.quaternion.copy(parentRotation.invert().multiply(sourceRotation).multiply(axisRotation)); parent.add(group); group.updateWorldMatrix(true, false);
  for (const [mesh, faces] of bucket) { const piece = mesh.clone(false); piece.geometry = subset(mesh.geometry, faces.sort((a, b) => a - b)); piece.name = `${group.name}_part`; piece.matrixAutoUpdate = false; piece.matrix.copy(group.matrixWorld).invert().multiply(mesh.matrixWorld); piece.matrix.decompose(piece.position, piece.quaternion, piece.scale); group.add(piece); }
  const center = new THREE.Vector3(...tire.center).applyMatrix4(orientation.clone().invert()).toArray() as Point; wheels.push({ name: group.name, center, radius: tire.radius, width: tire.width });
 }
 for (const item of data) { const removed = new Set(item.islands.filter((p) => assignments.has(p)).flatMap((p) => p.faces)); if (!removed.size) continue; const keep: number[] = []; for (let face = 0; face + 2 < item.count; face += 3) if (!removed.has(face)) keep.push(face); item.mesh.geometry = subset(item.mesh.geometry, keep); }
 source.updateWorldMatrix(true, true); return { wheels, changed: true };
}
