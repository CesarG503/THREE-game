import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { VEHICLE_SIGNALS, type VehiclePart, type PartFinish, type VehicleSignal, type VehicleWheel } from "../../../server/shared/vehicleContract";

export type PartRange = { partId: string; start: number; count: number };
export type PartsMesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material> & { userData: { ranges: PartRange[]; follows: string; signal?: VehicleSignal } };

/** What each finish is on its own. A file that leaves VIPER takes these; on screen `solidMaterial` draws all but glass at once. */
export const partMaterials: Record<PartFinish, THREE.Material> = {
  paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, flatShading: true }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.65, roughness: 0.4, flatShading: true }),
  rubber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }),
  matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }),
  // What sits behind a window is drawn whichever comes first.
  glass: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, opacity: 0.45, roughness: 0.2, flatShading: true }),
  light: new THREE.MeshBasicMaterial({ vertexColors: true }),
};
/** The same glass for whoever looks through it from the seat: the road matters more than the window. */
const cabinGlass = (partMaterials.glass as THREE.MeshStandardMaterial).clone(); cabinGlass.opacity = 0.12;
export function seeThroughGlass(vehicle: THREE.Object3D, inside: boolean) {
  const from = inside ? partMaterials.glass : cabinGlass, to = inside ? cabinGlass : partMaterials.glass;
  vehicle.traverse(node => { const mesh = node as THREE.Mesh; if (mesh.isMesh && mesh.material === from) mesh.material = to; });
}
/** Roughness, metalness and own light of each vertex. */
const FINISH: Record<PartFinish, [number, number, number]> = { paint: [0.55, 0, 0], metal: [0.4, 0.65, 0], rubber: [1, 0, 0], matte: [0.9, 0, 0], glass: [0.2, 0, 0], light: [1, 0, 1] };
/** One material for every opaque finish: a vehicle is a couple of draws and not one per finish. */
export const solidMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, flatShading: true });
solidMaterial.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 finish;\nvarying vec3 vFinish;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFinish = finish;");
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vFinish;")
    .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = vFinish.x;")
    .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = vFinish.y;")
    .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vFinish.z;\ndiffuseColor.rgb *= 1.0 - vFinish.z;");
};
solidMaterial.customProgramCacheKey = () => "vehicle-solid";
/** A lamp is the same for every vehicle: off, on or shining. Changing it swaps one shared material for another and draws nothing more. */
export type LampLevel = 0 | 1 | 2;
export const lampMaterials: readonly THREE.Material[] = [
  new THREE.MeshStandardMaterial({ vertexColors: true, color: "#8f8f8f", roughness: 0.3, flatShading: true }), new THREE.MeshBasicMaterial({ vertexColors: true, color: "#9c9c9c" }), new THREE.MeshBasicMaterial({ vertexColors: true }),
];
export interface VehicleLamps { on: boolean; braking: boolean; turbo: boolean; high?: boolean; reverse?: boolean; turn?: -1 | 0 | 1 | 2; cabin?: boolean; engine?: boolean; doorOpen?: boolean; time?: number }
export const lampLevel = (signal: VehicleSignal, l: VehicleLamps): LampLevel => {
  const flash = Math.floor((l.time ?? 0) * 3) % 2 === 0;
  switch (signal) {
    case "head": case "nav": return l.on ? 2 : 0;
    case "high": return l.high ? 2 : 0;
    case "reverse": return l.reverse ? 2 : 0;
    case "left": return flash && (l.turn === -1 || l.turn === 2) ? 2 : 0;
    case "right": return flash && (l.turn === 1 || l.turn === 2) ? 2 : 0;
    case "cabin": return l.cabin || l.doorOpen ? 2 : 0;
    case "beacon": return l.engine && flash ? 2 : 0;
    case "turbo": return l.turbo ? 2 : 0;
    case "brake": return l.braking ? 2 : 0;
    case "tail": return l.braking ? 2 : l.on ? 1 : 0;
  }
};
const groupOf = (part: VehiclePart) => `${part.follows ?? "body"}:${part.signal ?? (part.finish === "glass" ? "glass" : "solid")}`;
/** What is drawn apart: each thing that moves, and glass. */
export const partGroups = (parts: readonly VehiclePart[]) => [...new Set(parts.map(groupOf))];
/** The same triangles, a mesh for each finish: for files that only know plain materials. */
export function splitFinishes(geometry: THREE.BufferGeometry): { geometry: THREE.BufferGeometry; material: THREE.Material }[] | null {
  const finish = geometry.getAttribute("finish");
  if (!finish) return null;
  const faces = new Map<string, number[]>();
  for (let i = 0; i < finish.count; i += 3) { const key = [finish.getX(i), finish.getY(i), finish.getZ(i)].map(v => v.toFixed(2)).join(); (faces.get(key) ?? faces.set(key, []).get(key)!).push(i); }
  return (Object.keys(FINISH) as PartFinish[]).flatMap(id => {
    const list = faces.get(FINISH[id].map(v => v.toFixed(2)).join());
    if (!list) return [];
    const result = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "color"]) {
      const from = geometry.getAttribute(name), to = new Float32Array(list.length * 9);
      list.forEach((start, n) => { for (let v = 0; v < 3; v++) for (let c = 0; c < 3; c++) to[n * 9 + v * 3 + c] = from.getComponent(start + v, c); });
      result.setAttribute(name, new THREE.BufferAttribute(to, 3));
    }
    return [{ geometry: result, material: partMaterials[id] }];
  });
}

function flat(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const result = geometry.index ? geometry.toNonIndexed() : geometry;
  if (result !== geometry) geometry.dispose();
  for (const key of Object.keys(result.attributes)) if (key !== "position") result.deleteAttribute(key);
  result.computeVertexNormals();
  return result;
}

function reverse(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute("position");
  for (let i = 0; i < p.count; i += 3) {
    const x = p.getX(i + 1), y = p.getY(i + 1), z = p.getZ(i + 1);
    p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
    p.setXYZ(i + 2, x, y, z);
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
}

/** The wave runs along z, so only what lies along it is cut, about every 12 cm. A turned piece needs both ways. */
const waveCuts = (part: VehiclePart, wave: boolean): [number, number] => {
  const cuts = (length: number) => Math.min(24, Math.max(1, Math.round(length / 0.12))), turned = Math.abs(Math.sin(THREE.MathUtils.degToRad(part.rotation[1]))) > 0.02;
  return wave ? [turned ? cuts(part.size[0]) : 1, cuts(part.size[2])] : [1, 1];
};
function basicGeometry(part: VehiclePart, wave = false): THREE.BufferGeometry {
  const [cx, cz] = waveCuts(part, wave);
  const [x, y, z] = part.size;
  switch (part.shape) {
    case "box": return part.bevel ? new RoundedBoxGeometry(x, y, z, 1, Math.min(part.bevel, x / 2, y / 2, z / 2)) : new THREE.BoxGeometry(x, y, z, cx, 1, cz);
    case "panel": return new THREE.BoxGeometry(x, y, z, cx, 1, cz);
    case "cylinder": { const g = new THREE.CylinderGeometry(0.5, 0.5, x, 14); g.rotateZ(-Math.PI / 2); g.scale(1, y, z); return g; }
    case "sphere": return new THREE.SphereGeometry(0.5, 10, 6).scale(x, y, z);
    case "tube": {
      const shape = new THREE.Shape();
      shape.absarc(0, 0, 0.5, 0, Math.PI * 2, false);
      const hole = new THREE.Path(); hole.absarc(0, 0, 0.38, 0, Math.PI * 2, true); shape.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(shape, { depth: x, bevelEnabled: false, curveSegments: 7 });
      g.translate(0, 0, -x / 2); g.rotateY(Math.PI / 2); g.scale(1, y, z); return g;
    }
    case "wedge": {
      // The slope rises towards +Z.
      const shape = new THREE.Shape().moveTo(-z / 2, -y / 2).lineTo(z / 2, -y / 2).lineTo(z / 2, y / 2).lineTo(-z / 2, -y / 2);
      const g = new THREE.ExtrudeGeometry(shape, { depth: x, bevelEnabled: false });
      g.translate(0, 0, -x / 2); g.rotateY(-Math.PI / 2); return g;
    }
    case "profile": {
      // Outline x is longitudinal Z; outline y is height, extrusion is X.
      const points = part.points?.length ? part.points : [[-0.5, -0.5], [0.5, -0.5], [0, 0.5]];
      const shape = new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a * z, b * y)));
      // Rounded towards the inside: the piece keeps its size.
      const bevel = Math.min(part.bevel ?? 0, x * 0.45, y * 0.2, z * 0.2);
      const g = new THREE.ExtrudeGeometry(shape, { depth: x - bevel * 2, bevelEnabled: bevel > 0.001, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2 });
      g.translate(0, 0, bevel - x / 2); g.rotateY(-Math.PI / 2); return g;
    }
    case "lathe": {
      const points = (part.points?.length ? part.points : [[0, -0.5], [0.5, -0.5], [0.5, 0.5], [0, 0.5]]).map(([r, a]) => new THREE.Vector2(Math.abs(r), a * x));
      const g = new THREE.LatheGeometry(points, 14); g.rotateZ(-Math.PI / 2); g.scale(1, y, z); return g;
    }
  }
}

export function partGeometry(part: VehiclePart, wave = false): THREE.BufferGeometry {
  const geometry = flat(basicGeometry(part, wave));
  const rotation = new THREE.Euler(...part.rotation.map(v => THREE.MathUtils.degToRad(v)) as [number, number, number], "XYZ");
  geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rotation));
  geometry.translate(...part.position);
  if (!part.mirror) return geometry;
  const mirrored = geometry.clone(); mirrored.scale(-1, 1, 1); reverse(mirrored);
  const merged = mergeGeometries([geometry, mirrored]); geometry.dispose(); mirrored.dispose();
  if (!merged) throw new Error("No se pudo unir la pieza.");
  return merged;
}

function colorGeometry(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  const c = new THREE.Color(color), colors = new Float32Array(geometry.getAttribute("position").count * 3);
  for (let i = 0; i < colors.length; i += 3) { colors[i] = c.r; colors[i + 1] = c.g; colors[i + 2] = c.b; }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

export function buildParts(parts: VehiclePart[], waves?: ReadonlySet<string>): PartsMesh[] {
  const groups = new Map<string, VehiclePart[]>();
  for (const part of parts) { const key = groupOf(part); groups.set(key, [...groups.get(key) ?? [], part]); }
  return [...groups].map(([key, group]) => {
    let start = 0;
    const ranges: PartRange[] = [], geometries = group.map(part => {
      const g = partGeometry(part, !!waves && (waves.has("*") || waves.has(part.follows ?? "body"))); colorGeometry(g, part.color);
      const count = g.getAttribute("position").count / 3, look = new Float32Array(count * 9);
      for (let i = 0; i < look.length; i++) look[i] = FINISH[part.finish][i % 3];
      if (part.finish !== "glass" && !part.signal) g.setAttribute("finish", new THREE.BufferAttribute(look, 3));
      ranges.push({ partId: part.id, start, count }); start += count; return g;
    });
    const geometry = mergeGeometries(geometries); geometries.forEach(g => g.dispose());
    if (!geometry) throw new Error("No se pudieron unir las piezas.");
    const at = key.lastIndexOf(":"), follows = key.slice(0, at), kind = key.slice(at + 1), signal = VEHICLE_SIGNALS.find(s => s === kind);
    const mesh = new THREE.Mesh(geometry, signal ? lampMaterials[0] : kind === "glass" ? partMaterials.glass : solidMaterial) as unknown as PartsMesh;
    mesh.userData = { ranges, follows, ...(signal ? { signal } : {}) }; return mesh;
  });
}

export function partAt(mesh: THREE.Object3D, faceIndex: number | null | undefined): string | undefined {
  if (faceIndex == null) return undefined;
  return (mesh.userData.ranges as PartRange[] | undefined)?.find(r => faceIndex >= r.start && faceIndex < r.start + r.count)?.partId;
}

/** `roller`: the ones inside a track, which the belt covers. */
export function wheelGeometry(style: VehicleWheel["style"], radius: number, width: number, color = "#c9d1d9", roller = false): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, tint: string) => { g = flat(g); colorGeometry(g, tint); pieces.push(g); };
  const cylinder = (r: number, w: number) => { const g = new THREE.CylinderGeometry(r, r, w, 14); g.rotateZ(-Math.PI / 2); return g; };
  add(cylinder(radius, width), "#202329");
  const rimRadius = radius * (style === "moto" ? 0.7 : 0.58);
  for (const side of [-1, 1]) {
    const rim = cylinder(rimRadius, width * 0.08); rim.translate(side * width * 0.51, 0, 0); add(rim, color);
    for (let i = 0; i < 5 && !roller; i++) {
      const spoke = new THREE.BoxGeometry(width * 0.1, rimRadius * 0.82, rimRadius * (style === "moto" ? 0.06 : 0.18));
      spoke.translate(side * width * 0.57, rimRadius * 0.45, 0); spoke.rotateX(i * Math.PI * 2 / 5); add(spoke, "#343a40");
    }
    if (roller) continue;
    const hub = cylinder(radius * 0.13, width * 0.12); hub.translate(side * width * 0.6, 0, 0); add(hub, color);
  }
  if (style === "offroad" && !roller) for (let i = 0; i < 12; i++) {
    const block = new THREE.BoxGeometry(width * 0.82, radius * 0.2, radius * 0.24);
    block.translate(0, radius * 0.96, 0); block.rotateX(i * Math.PI / 6); add(block, "#292d30");
  }
  const result = mergeGeometries(pieces); pieces.forEach(g => g.dispose());
  if (!result) throw new Error("No se pudo crear la rueda.");
  return result;
}

/** Same shape, same buffers, however many vehicles use it. Bounded: what falls out is only freed from the GPU, so one still on screen simply uploads again. */
const geometryCache = new Map<string, THREE.BufferGeometry>();
export function shareVehicleGeometry(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = geometryCache.get(key) ?? create();
  geometryCache.delete(key); geometryCache.set(key, geometry);
  if (geometryCache.size > 96) { const [oldest, unused] = geometryCache.entries().next().value!; geometryCache.delete(oldest); unused.dispose(); }
  geometry.userData.sharedVehicle = true;
  return geometry;
}
export const vehicleGeometryCacheSize = () => geometryCache.size;
