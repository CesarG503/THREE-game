import * as THREE from 'three';
import type { VehicleDefinition, VehiclePart, VehicleSeatPlace, Vec3 } from '../../../server/shared/vehicleContract';

export type RiderBox = { center: Vec3; size: Vec3; rotation: Vec3 };
export type RiderPoints = { head: RiderBox; shoulderL: Vec3; shoulderR: Vec3; hipL: Vec3; hipR: Vec3; elbowL: Vec3; elbowR: Vec3; handL: Vec3; handR: Vec3; kneeL: Vec3; kneeR: Vec3; footL: Vec3; footR: Vec3 };
export type RiderFitIssue = { body: keyof RiderPoints; part: string; surface: 'roof' | 'door' | 'floor' | 'dashboard'; depth: number };

const v = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2]);
const tuple = (p: THREE.Vector3): Vec3 => [p.x, p.y, p.z];
const radians = (n: number) => THREE.MathUtils.degToRad(n);
const orientation = (rotation: readonly number[]) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation.map(radians) as [number, number, number]));
type Box = { id: string; center: THREE.Vector3; half: THREE.Vector3; q: THREE.Quaternion; control?: boolean };

function partBox(part: VehiclePart, mirror = false): Box {
  const q = orientation(part.rotation), center = v(part.position);
  if (mirror) {
    center.x = -center.x;
    // Reflection across X conjugates the rotation by the same reflection.
    q.set(q.x, -q.y, -q.z, q.w);
  }
  return { id: part.id, center, half: v(part.size).multiplyScalar(0.5), q, control: part.follows === 'steering' };
}

function glbBoxes(root: THREE.Object3D): Box[] {
  const boxes: Box[] = [], inverse = root.matrixWorld.clone().invert();
  root.traverseVisible(node => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry?.attributes.position || !mesh.visible || /(glass|vidrio|ventana|window)/i.test(node.name)) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (materials.length && materials.every(m => m && (m.transparent || m.opacity < 1))) return;
    const attr = mesh.geometry.attributes.position, bounds = new THREE.Box3();
    for (let i = 0; i < attr.count; i++) bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(attr, i));
    if (bounds.isEmpty()) return;
    const transform = inverse.clone().multiply(mesh.matrixWorld), center = bounds.getCenter(new THREE.Vector3()).applyMatrix4(transform);
    const translation = new THREE.Vector3(), q = new THREE.Quaternion(), scale = new THREE.Vector3();
    transform.decompose(translation, q, scale);
    const half = bounds.getSize(new THREE.Vector3()).multiply(scale).multiplyScalar(0.5);
    half.set(Math.abs(half.x), Math.abs(half.y), Math.abs(half.z));
    boxes.push({ id: node.name || node.uuid, center, half, q });
  });
  return boxes;
}

const measured = new WeakMap<THREE.Object3D, { key: string; boxes: Box[] }>();
/** Reading every vertex of a file once is enough: its pieces only change when something is hidden. */
function fileBoxes(root: THREE.Object3D, key: string): Box[] {
  let known = measured.get(root); if (known?.key !== key) measured.set(root, known = { key, boxes: glbBoxes(root) });
  return known.boxes.map(box => ({ ...box, center: box.center.clone(), half: box.half.clone(), q: box.q.clone() }));
}

function boxesFor(definition: VehicleDefinition, glb?: THREE.Object3D): Box[] {
  if (glb) {
    const boxes = fileBoxes(glb, definition.look.kind === 'glb' ? definition.look.hidden.join() : '');
    if (definition.look.kind === 'glb') {
      const look = definition.look, rotation = orientation(look.rotation), offset = v(look.offset);
      for (const box of boxes) { box.center.multiplyScalar(look.scale).applyQuaternion(rotation).add(offset); box.half.multiplyScalar(look.scale); box.q.premultiply(rotation); }
    }
    return boxes;
  }
  if (definition.look.kind !== 'parts') return [];
  return definition.look.parts.flatMap(part => part.finish === 'glass' ? [] : [partBox(part), ...(part.mirror ? [partBox(part, true)] : [])]);
}

/** Steering pivot and rim radius in definition coordinates, if the source contains one. */
export function riderWheel(definition: VehicleDefinition, glb?: THREE.Object3D): { center: Vec3; radius: number } | undefined {
  if (definition.look.kind === 'parts') {
    const parts = definition.look.parts.filter(part => part.follows === 'steering');
    if (!parts.length) return undefined;
    const bounds = new THREE.Box3();
    for (const part of parts) for (const box of [partBox(part), ...(part.mirror ? [partBox(part, true)] : [])]) {
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) bounds.expandByPoint(new THREE.Vector3(box.half.x * x, box.half.y * y, box.half.z * z).applyQuaternion(box.q).add(box.center));
    }
    const size = bounds.getSize(new THREE.Vector3());
    return { center: tuple(bounds.getCenter(new THREE.Vector3())), radius: Math.max(size.x, size.y) / 2 };
  }
  if (definition.look.kind !== 'glb' || !definition.look.steering || !glb) return undefined;
  const ref = definition.look.steering, colon = ref.indexOf(':');
  if (colon < 0) return undefined;
  let node: THREE.Object3D | undefined = glb;
  const path = ref.slice(0, colon);
  if (path) for (const index of path.split('/')) node = node?.children[Number(index)];
  if (!node || node.name.slice(0, 60) !== ref.slice(colon + 1)) return undefined;
  const inverse = glb.matrixWorld.clone().invert(), bounds = new THREE.Box3();
  node.traverse(child => {
    const mesh = child as THREE.Mesh, attr = mesh.geometry?.attributes.position;
    if (!mesh.isMesh || !attr) return;
    const transform = inverse.clone().multiply(mesh.matrixWorld);
    for (let i = 0; i < attr.count; i++) bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(attr, i).applyMatrix4(transform));
  });
  if (bounds.isEmpty()) return undefined;
  const look = definition.look, center = bounds.getCenter(new THREE.Vector3()).multiplyScalar(look.scale).applyQuaternion(orientation(look.rotation)).add(v(look.offset));
  return { center: tuple(center), radius: Math.max(...bounds.getSize(new THREE.Vector3()).toArray()) * look.scale / 2 };
}

/** Highest floor below the hips, from actual floor pieces or the chassis. */
function floorAt(definition: VehicleDefinition, seat: VehicleSeatPlace, boxes: Box[]): number | undefined {
  const origin = v(seat.position), direction = new THREE.Vector3(0, -1, 0);
  let highest = -Infinity;
  for (const box of boxes) {
    if (!/(piso|floor|suelo|alfombra|mat)/i.test(box.id)) continue;
    const inv = box.q.clone().invert(), localRay = new THREE.Ray(origin.clone().sub(box.center).applyQuaternion(inv), direction.clone().applyQuaternion(inv));
    const hit = localRay.intersectBox(new THREE.Box3(box.half.clone().negate(), box.half), new THREE.Vector3());
    if (hit) highest = Math.max(highest, hit.applyQuaternion(box.q).add(box.center).y);
  }
  if (highest > -Infinity) return highest;
  const { center, size } = definition.chassis, top = center[1] + size[1] / 2;
  return top <= seat.position[1] ? top : undefined;
}

function limb(origin: THREE.Vector3, target: THREE.Vector3, parent: THREE.Quaternion, scale: number, arm: boolean): { joint: Vec3; tip: Vec3 } {
  const a = (arm ? 0.225 : 0.3375) * scale, b = 0.3375 * scale;
  const delta = target.clone().sub(origin).applyQuaternion(parent.clone().invert()), distance = delta.length();
  const d = THREE.MathUtils.clamp(distance, Math.abs(a - b) + 0.01 * scale, a + b);
  const angle = Math.min(2.5, Math.acos(THREE.MathUtils.clamp((d * d - a * a - b * b) / (2 * a * b), -1, 1))), phi = arm ? -angle : angle;
  const tip = new THREE.Vector3(0, -a - b * Math.cos(phi), -b * Math.sin(phi));
  const direction = distance > 1e-8 ? delta.normalize() : new THREE.Vector3(0, -1, 0);
  const rotation = new THREE.Quaternion().setFromUnitVectors(tip.clone().normalize(), direction);
  return { joint: tuple(new THREE.Vector3(0, -a, 0).applyQuaternion(rotation).applyQuaternion(parent).add(origin)), tip: tuple(tip.applyQuaternion(rotation).applyQuaternion(parent).add(origin)) };
}

function posedLimb(origin: THREE.Vector3, parent: THREE.Quaternion, scale: number, arm: boolean, rotation: Vec3, bend: number): { joint: Vec3; tip: Vec3 } {
  const a = (arm ? 0.225 : 0.3375) * scale, b = 0.3375 * scale, q = parent.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)));
  const phi = arm ? -bend : bend;
  return { joint: tuple(new THREE.Vector3(0, -a, 0).applyQuaternion(q).add(origin)), tip: tuple(new THREE.Vector3(0, -a - b * Math.cos(phi), -b * Math.sin(phi)).applyQuaternion(q).add(origin)) };
}

/** Anatomical reference points in vehicle coordinates, using the skin's metre dimensions. */
export function riderPoints(definition: VehicleDefinition, seat: VehicleSeatPlace, glb?: THREE.Object3D): RiderPoints {
  const body = seat.body, scale = body?.scale ?? 1, hip = v(seat.position), yaw = radians(seat.yaw ?? 0), lean = radians(body?.lean ?? (seat.pose === 'recline' ? -25 : 0));
  const frame = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const skinFrame = frame.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
  const torso = skinFrame.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), lean));
  const at = (x: number, y: number, z: number, q = frame) => new THREE.Vector3(x, y, z).multiplyScalar(scale).applyQuaternion(q).add(hip);
  const shoulderL = at(0.3375, 0.5625, 0, torso), shoulderR = at(-0.3375, 0.5625, 0, torso);
  const legX = seat.pose === 'sit' || seat.pose === 'recline' ? 0.13 : seat.pose === 'ride' ? (seat.id === 'driver' ? 0.31 : 0.3) : 0.1125;
  const hipL = at(legX, 0, 0, skinFrame), hipR = at(-legX, 0, 0, skinFrame);
  const boxes = boxesFor(definition, glb), floor = floorAt(definition, seat, boxes);
  const steering = riderWheel(definition, glb), radius = steering?.radius ?? 0;
  const handL = body?.handL ? v(body.handL) : steering && seat.id === 'driver' ? v(steering.center).add(new THREE.Vector3(-radius, 0, 0)) : at(-0.12, 0.12, -0.3);
  const handR = body?.handR ? v(body.handR) : steering && seat.id === 'driver' ? v(steering.center).add(new THREE.Vector3(radius, 0, 0)) : at(0.12, 0.12, -0.3);
  const foot = (side: number) => { const p = at(side * 0.12, -0.30, -0.42); if (floor !== undefined) p.y = floor + 0.1125 * scale; return p; };
  const footL = body?.footL ? v(body.footL) : foot(-1), footR = body?.footR ? v(body.footR) : foot(1);
  const headRotation = torso.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), radians(body?.head ?? 0)));
  const headCenter = at(0, 0.675, 0, torso).add(new THREE.Vector3(0, 0.225 * scale, 0).applyQuaternion(headRotation)), headEuler = new THREE.Euler().setFromQuaternion(headRotation, 'XYZ');
  const restArm = (left: boolean) => seat.pose === 'hang' ? [Math.PI, 0, 0] as Vec3 : seat.pose === 'stand' ? [0, 0, 0] as Vec3 : seat.id === 'driver' ? [-1, left ? 0.08 : -0.08, left ? 0.08 : -0.08] as Vec3 : [0, 0, left ? 0.06 : -0.06] as Vec3;
  const restLeg = (left: boolean) => seat.pose === 'stand' || seat.pose === 'hang' ? [0, 0, 0] as Vec3 : seat.pose === 'crouch' ? [-1, 0, 0] as Vec3 : [-1.15, left ? 0.12 : -0.12, left ? 0.22 : -0.22] as Vec3;
  const armL = seat.pose === 'sit' || body?.handL ? limb(shoulderL, handL, torso, scale, true) : posedLimb(shoulderL, torso, scale, true, restArm(true), 0);
  const armR = seat.pose === 'sit' || body?.handR ? limb(shoulderR, handR, torso, scale, true) : posedLimb(shoulderR, torso, scale, true, restArm(false), 0);
  const bend = seat.pose === 'stand' || seat.pose === 'hang' ? 0 : seat.pose === 'crouch' ? 1.8 : seat.id === 'driver' ? 1.35 : 1.4;
  const legL = seat.pose === 'sit' || seat.pose === 'recline' || body?.footL ? limb(hipL, footL, skinFrame, scale, false) : posedLimb(hipL, skinFrame, scale, false, restLeg(true), bend);
  const legR = seat.pose === 'sit' || seat.pose === 'recline' || body?.footR ? limb(hipR, footR, skinFrame, scale, false) : posedLimb(hipR, skinFrame, scale, false, restLeg(false), bend);
  return {
    head: { center: tuple(headCenter), size: [0.495 * scale, 0.495 * scale, 0.495 * scale], rotation: [headEuler.x, headEuler.y, headEuler.z].map(THREE.MathUtils.radToDeg) as Vec3 },
    shoulderL: tuple(shoulderL), shoulderR: tuple(shoulderR), hipL: tuple(hipL), hipR: tuple(hipR),
    elbowL: armL.joint, elbowR: armR.joint, handL: armL.tip, handR: armR.tip,
    kneeL: legL.joint, kneeR: legR.joint, footL: legL.tip, footR: legR.tip
  };
}

function overlap(a: Box, b: Box): number {
  const axesA = [0, 1, 2].map(i => new THREE.Vector3().setComponent(i, 1).applyQuaternion(a.q));
  const axesB = [0, 1, 2].map(i => new THREE.Vector3().setComponent(i, 1).applyQuaternion(b.q));
  const axes = [...axesA, ...axesB, ...axesA.flatMap(x => axesB.map(y => x.clone().cross(y)))], delta = b.center.clone().sub(a.center);
  let depth = Infinity;
  for (const axis of axes) {
    if (axis.lengthSq() < 1e-10) continue;
    axis.normalize();
    const radius = (box: Box, basis: THREE.Vector3[]) => basis.reduce((sum, x, i) => sum + Math.abs(axis.dot(x)) * box.half.getComponent(i), 0);
    const amount = radius(a, axesA) + radius(b, axesB) - Math.abs(delta.dot(axis));
    if (amount <= 1e-7) return 0;
    depth = Math.min(depth, amount);
  }
  return depth;
}

const PADDED = /(asiento|almohad|respaldo|butaca|headrest|seat|banco|cushion)/;
const NAMED = /(techo|roof|forro|puerta|door|lateral|costado|pared|piso|floor|suelo|tablero|dashboard)/;
/** What the head goes into when the whole body moves by so much. The body and the pieces are measured once, for whoever asks many times. */
export function headTouches(definition: VehicleDefinition, seat: VehicleSeatPlace, glb?: THREE.Object3D): (by: THREE.Vector3) => Map<string, number> {
  const { head } = riderPoints(definition, seat, glb), rest = v(head.center), box: Box = { id: 'head', center: rest.clone(), half: v(head.size).multiplyScalar(0.5), q: orientation(head.rotation) }, reach = box.half.length();
  const walls = boxesFor(definition, glb).filter((part) => {
    const label = part.id.toLowerCase(), size = [part.half.x * 2, part.half.y * 2, part.half.z * 2];
    return !part.control && !PADDED.test(label) && (NAMED.test(label) || (Math.min(...size) <= 0.3 && Math.max(...size) >= 0.4));
  }).map((part) => ({ part, reach: part.half.length() + reach }));
  return (by) => {
    box.center.copy(rest).add(by); const out = new Map<string, number>();
    for (const wall of walls) if (box.center.distanceToSquared(wall.part.center) < wall.reach * wall.reach) { const depth = overlap(box, wall.part); if (depth) out.set(wall.part.id, Math.max(depth, out.get(wall.part.id) ?? 0)); }
    return out;
  };
}

/** Reports penetrations against solid oriented part boxes or the supplied GLB meshes. */
export function riderFit(definition: VehicleDefinition, seat: VehicleSeatPlace, glb?: THREE.Object3D): RiderFitIssue[] {
  const points = riderPoints(definition, seat, glb), scale = seat.body?.scale ?? 1, boxes = boxesFor(definition, glb), issues: RiderFitIssue[] = [];
  const head: Box = { id: 'head', center: v(points.head.center), half: v(points.head.size).multiplyScalar(0.5), q: orientation(points.head.rotation) };
  const bodies: Array<[keyof RiderPoints, Box]> = [['head', head]];
  for (const name of ['elbowL', 'elbowR', 'handL', 'handR', 'kneeL', 'kneeR', 'footL', 'footR'] as const) bodies.push([name, { id: name, center: v(points[name]), half: new THREE.Vector3(0.1125, 0.1125, 0.1125).multiplyScalar(scale), q: new THREE.Quaternion() }]);
  for (const [name, from, to] of [['elbowL', 'shoulderL', 'elbowL'], ['elbowR', 'shoulderR', 'elbowR'], ['handL', 'elbowL', 'handL'], ['handR', 'elbowR', 'handR'], ['kneeL', 'hipL', 'kneeL'], ['kneeR', 'hipR', 'kneeR'], ['footL', 'kneeL', 'footL'], ['footR', 'kneeR', 'footR']] as const) {
    const start = v(points[from]), end = v(points[to]), delta = end.clone().sub(start), length = delta.length();
    if (!length) continue;
    bodies.push([name, { id: name, center: start.add(end).multiplyScalar(0.5), half: new THREE.Vector3(0.1125 * scale, length * 0.5, 0.1125 * scale), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()) }]);
  }
  for (const part of boxes) {
    const label = part.id.toLowerCase();
    if (part.control || PADDED.test(label)) continue;
    let surface: RiderFitIssue['surface'] | undefined;
    if (/(techo|roof|forro)/.test(label)) surface = 'roof';
    else if (/(puerta|door|lateral|costado|pared)/.test(label)) surface = 'door';
    else if (/(piso|floor|suelo)/.test(label)) surface = 'floor';
    else if (/(tablero|dashboard)/.test(label)) surface = 'dashboard';
    if (!surface) {
      // Imported meshes may have arbitrary names: classify large panels by their thinnest axis.
      const full = part.half.clone().multiplyScalar(2), minimum = Math.min(full.x, full.y, full.z);
      if (minimum > 0.3 || Math.max(full.x, full.y, full.z) < 0.4) continue;
      if (minimum === full.y) surface = part.center.y > seat.position[1] + 0.5 ? 'roof' : 'floor';
      else if (minimum === full.x) surface = 'door';
      else surface = 'dashboard';
    }
    for (const [name, box] of bodies) {
      const depth = overlap(box, part);
      if (depth) {
        const existing = issues.find(issue => issue.body === name && issue.part === part.id && issue.surface === surface);
        if (existing) existing.depth = Math.max(existing.depth, depth);
        else issues.push({ body: name, part: part.id, surface, depth });
      }
    }
  }
  return issues;
}
