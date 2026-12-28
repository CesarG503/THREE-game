import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { VehiclePart, PartFinish, VehicleWheel } from "../../../server/shared/vehicleContract";

export type PartRange = { partId: string; start: number; count: number };
export type PartsMesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material> & { userData: { ranges: PartRange[]; follows: "body" | "steering" } };

export const partMaterials: Record<PartFinish, THREE.Material> = {
  paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, flatShading: true }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.65, roughness: 0.4, flatShading: true }),
  rubber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }),
  matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }),
  glass: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.45, roughness: 0.2, flatShading: true }),
  light: new THREE.MeshBasicMaterial({ vertexColors: true }),
};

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

function basicGeometry(part: VehiclePart): THREE.BufferGeometry {
  const [x, y, z] = part.size;
  switch (part.shape) {
    case "box": return part.bevel ? new RoundedBoxGeometry(x, y, z, 1, Math.min(part.bevel, x / 2, y / 2, z / 2)) : new THREE.BoxGeometry(x, y, z);
    case "panel": return new THREE.BoxGeometry(x, y, z);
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
      const g = new THREE.ExtrudeGeometry(shape, { depth: x, bevelEnabled: false });
      g.translate(0, 0, -x / 2); g.rotateY(-Math.PI / 2); return g;
    }
    case "lathe": {
      const points = (part.points?.length ? part.points : [[0, -0.5], [0.5, -0.5], [0.5, 0.5], [0, 0.5]]).map(([r, a]) => new THREE.Vector2(Math.abs(r), a * x));
      const g = new THREE.LatheGeometry(points, 14); g.rotateZ(-Math.PI / 2); g.scale(1, y, z); return g;
    }
  }
}

export function partGeometry(part: VehiclePart): THREE.BufferGeometry {
  const geometry = flat(basicGeometry(part));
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

export function buildParts(parts: VehiclePart[]): PartsMesh[] {
  const groups = new Map<string, VehiclePart[]>();
  for (const part of parts) { const key = `${part.follows === "steering" ? "steering" : "body"}:${part.finish}`; groups.set(key, [...groups.get(key) ?? [], part]); }
  return [...groups].map(([key, group]) => {
    let start = 0;
    const ranges: PartRange[] = [], geometries = group.map(part => {
      const g = partGeometry(part); colorGeometry(g, part.color);
      const count = g.getAttribute("position").count / 3;
      ranges.push({ partId: part.id, start, count }); start += count; return g;
    });
    const geometry = mergeGeometries(geometries); geometries.forEach(g => g.dispose());
    if (!geometry) throw new Error("No se pudieron unir las piezas.");
    const [follows, finish] = key.split(":") as ["body" | "steering", PartFinish];
    const mesh = new THREE.Mesh(geometry, partMaterials[finish]) as unknown as PartsMesh;
    mesh.userData = { ranges, follows }; return mesh;
  });
}

export function partAt(mesh: THREE.Object3D, faceIndex: number | null | undefined): string | undefined {
  if (faceIndex == null) return undefined;
  return (mesh.userData.ranges as PartRange[] | undefined)?.find(r => faceIndex >= r.start && faceIndex < r.start + r.count)?.partId;
}

export function wheelGeometry(style: VehicleWheel["style"], radius: number, width: number, color = "#c9d1d9"): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, tint: string) => { g = flat(g); colorGeometry(g, tint); pieces.push(g); };
  const cylinder = (r: number, w: number) => { const g = new THREE.CylinderGeometry(r, r, w, 14); g.rotateZ(-Math.PI / 2); return g; };
  add(cylinder(radius, width), "#202329");
  const rimRadius = radius * (style === "moto" ? 0.7 : 0.58);
  for (const side of [-1, 1]) {
    const rim = cylinder(rimRadius, width * 0.08); rim.translate(side * width * 0.51, 0, 0); add(rim, color);
    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.BoxGeometry(width * 0.1, rimRadius * 0.82, rimRadius * (style === "moto" ? 0.06 : 0.18));
      spoke.translate(side * width * 0.57, rimRadius * 0.45, 0); spoke.rotateX(i * Math.PI * 2 / 5); add(spoke, "#343a40");
    }
    const hub = cylinder(radius * 0.13, width * 0.12); hub.translate(side * width * 0.6, 0, 0); add(hub, color);
  }
  if (style === "offroad") for (let i = 0; i < 12; i++) {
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
  return geometry;
}
export const vehicleGeometryCacheSize = () => geometryCache.size;
