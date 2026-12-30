import * as THREE from "three";
import { craftRange, handlingRange, onSprings, type Vec3, type VehicleDefinition } from "../../../../server/shared/vehicleContract";
import { vehicleFloor } from "../../vehicles/vehicleDefinition";
import { across, roundVec, type VehicleSelection } from "./vehicleDraft";
import { riderPoints } from "../../vehicles/riderFit";
import { LIMB_NAMES, LIMBS, placeLimb, type Limb } from "./vehicleExpression";
import { length as metres } from "./vehicleUi";

export type HandleKind = "radius" | "width" | "bump" | "droop" | "face" | "yaw" | "exit" | "entry" | "fov" | "distance" | "target" | "height" | "axis" | "draft" | "hinge" | "angle" | "limb" | "pivot" | "tip";
export interface HandleSpec {
 id: string; kind: HandleKind; label: string; at: Vec3;
 move: { type: "line"; direction: Vec3 } | { type: "plane"; normal: Vec3 } | { type: "arc"; center: Vec3; direction: Vec3 } | { type: "free" };
 color: string; value: string;
 /** One of many: its name shows only under the pointer. */
 quiet?: boolean;
}
/** One thing at a time over the vehicle: what is dragged now, and nothing else. `gizmo` are the arrows; `kinds`, the grips. */
export interface RigTool { id: "place" | "turn" | "size" | "extra"; key: "W" | "E" | "R" | "T"; label: string; hint: string; gizmo?: "translate" | "rotate" | "scale"; kinds: HandleKind[] }
const STEPS = "Con Shift se mueve sin pasos.";
/** The tools of what is chosen, by what it is and by how the vehicle moves. The first one is where it opens. */
export function toolsFor(d: VehicleDefinition, s: VehicleSelection | null): RigTool[] {
 if (!s) return [];
 const place = (label = "Mover", hint = `Arrastrá una flecha. ${STEPS}`): RigTool => ({ id: "place", key: "W", label, hint, gizmo: "translate", kinds: [] });
 if (s.kind === "part") return [place(), { id: "turn", key: "E", label: "Rotar", hint: `Arrastrá un aro. ${STEPS}`, gizmo: "rotate", kinds: [] }, { id: "size", key: "R", label: "Tamaño", hint: "Arrastrá un extremo. El cubo del medio cambia todo a la par.", gizmo: "scale", kinds: [] }];
 if (s.kind === "wheel") return [place(), { id: "size", key: "R", label: "Medidas", hint: `Arrastrá el borde para el radio y el costado para el ancho. ${STEPS}`, kinds: ["radius", "width"] }, ...(onSprings(d.controller) || d.controller === "plane" ? [{ id: "extra" as const, key: "T" as const, label: "Suspensión", hint: "Arrastrá cuánto sube y cuánto baja la rueda. Vale para este eje.", kinds: ["bump", "droop"] as HandleKind[] }] : [])];
 if (s.kind === "chassis") return [place(), { id: "size", key: "R", label: "Medidas", hint: "Arrastrá una cara. Con Alt crecen las dos a la vez.", kinds: ["face"] }, ...(d.craft?.kind === "hull" ? [{ id: "extra" as const, key: "T" as const, label: "Calado", hint: "Arrastrá la línea de agua: es cuánto se hunde.", kinds: ["draft"] as HandleKind[] }] : [])];
 if (s.kind === "seat") { const seat = d.seats.find((x) => x.id === s.ids[0]); return [place("Lugar"), { id: "size", key: "R", label: "Manos y pies", hint: "Arrastrá una mano o un pie hasta donde se apoya. Con Alt se mueve solo ese lado.", kinds: ["limb"] }, ...(seat && seat.id !== "driver" ? [{ id: "turn" as const, key: "E" as const, label: "Orientar", hint: "Arrastrá el punto para elegir hacia dónde mira.", kinds: ["yaw"] as HandleKind[] }] : []), ...(seat?.exit || seat?.entry ? [{ id: "extra" as const, key: "T" as const, label: "Subida y bajada", hint: "Arrastrá por el suelo dónde aparece al bajar.", kinds: ["exit", "entry"] as HandleKind[] }] : [])]; }
 if (s.kind === "camera") { const lens: RigTool = { id: "size", key: "R", label: "Lente", hint: "Arrastrá el punto: más abierto se ve más y parece más rápido.", kinds: ["fov"] }; return d.cameras.find((x) => x.id === s.ids[0])?.kind === "chase" ? [{ id: "place", key: "W", label: "Encuadre", hint: "Arrastrá la distancia y el punto al que mira.", kinds: ["target", "distance"] }, lens] : [place(), { id: "turn", key: "E", label: "Rotar", hint: `Arrastrá un aro. ${STEPS}`, gizmo: "rotate", kinds: [] }, lens]; }
 if (s.kind === "rotor") return [place(), { id: "turn", key: "E", label: "Eje", hint: "Tocá el eje alrededor del que gira.", kinds: ["axis"] }, { id: "size", key: "R", label: "Radio", hint: `Arrastrá la punta de la pala. ${STEPS}`, kinds: ["radius"] }];
 if (s.kind === "door") return [place("Bisagra", "Llevala al borde que no se mueve."), { id: "turn", key: "E", label: "Apertura", hint: "Arrastrá el punto hasta donde se abre.", kinds: ["angle"] }];
 if (s.kind === "light") return [place("Lugar"), { id: "turn", key: "E", label: "Dirección", hint: `Arrastrá un aro para apuntar la luz. ${STEPS}`, gizmo: "rotate", kinds: [] }];
 if (s.kind === "link") return [place("Punto de giro", "Llevalo a donde la pieza está sujeta."), { id: "turn", key: "E", label: "Eje", hint: "Tocá el eje alrededor del que se mueve.", kinds: ["axis"] }];
 if (s.kind === "joint") return [{ id: "place", key: "W", label: "Puntos", hint: `Rosa: dónde gira. Celeste: dónde toca o agarra. Arrastralos. ${STEPS}`, kinds: ["pivot", "tip"] }, { ...place("Con flechas", "Llevá el punto de giro a donde la pieza está unida: el hombro, la cadera, la base de la cola."), id: "extra", key: "T" }];
 if (s.kind === "chain") return [];
 if (s.kind === "motion") { const m = d.motions?.find((x) => x.id === s.ids[0]); return m?.play.kind === "poses" && d.joints?.length ? [{ id: "place", key: "W", label: "Puntos", hint: "Arrastrá un punto y la pieza lo sigue, con la que la sostiene. Con Alt se mueve ella sola.", kinds: ["tip"] }, { id: "turn", key: "E", label: "Girar", hint: "Tocá una pieza que se articula y arrastrá un aro. Queda en la pose elegida.", gizmo: "rotate", kinds: [] }, { ...place("Correr", "Arrastrá una flecha: la pieza se corre solo en esta pose."), id: "extra", key: "T" }] : []; }
 return s.kind === "node" ? [] : [place()];
}
const axes: Vec3[] = [[1,0,0],[0,1,0],[0,0,1]], colors = { wheel: "#35d3ff", chassis: "#ff9d3c", seat: "#5fe08a", camera: "#c58bff", rotor: "#ff7fa8", water: "#4aa8ff" };
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => roundVec(a.map((v,i) => v + b[i] * k));
const cm = metres, deg = (n: number) => `${Math.round(n)}°`;
const unit = (axis: number, sign = 1): Vec3 => axes[axis].map((v) => v * sign) as Vec3;
const cameraPoint = (c: VehicleDefinition["cameras"][number]): Vec3 => c.kind === "mount" ? c.position : [c.position[0], c.position[1] + Math.abs(c.position[2]) * Math.sin(-c.pitch * Math.PI / 180) * 0.6, Math.abs(c.position[2])];
const cameraUp = (c: VehicleDefinition["cameras"][number]): Vec3 => new THREE.Vector3(0,1,0).applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(c.pitch), THREE.MathUtils.degToRad(c.yaw), 0, "YXZ")).toArray() as Vec3;
const cameraRight = (c: VehicleDefinition["cameras"][number]): Vec3 => new THREE.Vector3(1,0,0).applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(c.pitch), THREE.MathUtils.degToRad(c.yaw), 0, "YXZ")).toArray() as Vec3;
const cameraForward = (c: VehicleDefinition["cameras"][number]): Vec3 => new THREE.Vector3(0,0,-1).applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(c.pitch), THREE.MathUtils.degToRad(c.yaw), 0, "YXZ")).toArray() as Vec3;
/** Between the arrows of the gizmo, where nothing covers it. */
const SLOPE: Vec3 = [0, Math.SQRT1_2, -Math.SQRT1_2];
export function handlesFor(d: VehicleDefinition, s: VehicleSelection | null, glb?: THREE.Object3D): HandleSpec[] {
 if (!s || s.ids.length !== 1) return [];
 const out: HandleSpec[] = [], id = s.ids[0];
 const line = (id: string, kind: HandleKind, label: string, at: Vec3, direction: Vec3, color: string, value: string) => out.push({ id, kind, label, at, move: { type: "line", direction }, color, value });
 const plane = (id: string, kind: HandleKind, label: string, at: Vec3, normal: Vec3, color: string, value: string) => out.push({ id, kind, label, at, move: { type: "plane", normal }, color, value });
 const arc = (id: string, kind: HandleKind, label: string, center: Vec3, direction: Vec3, at: Vec3, color: string, value: string) => out.push({ id, kind, label, at, move: { type: "arc", center, direction }, color, value });
 if (s.kind === "wheel") { const w = d.wheels.find(w => w.id === id); if (!w) return out; const side = Math.sign(w.position[0] || 1), x = unit(0,side);
  line("radius", "radius", "Radio", add(w.position, SLOPE, w.radius), SLOPE, colors.wheel, cm(w.radius));
  line("width", "width", "Ancho", add(w.position, x, w.width / 2), x, colors.wheel, cm(w.width));
  if (onSprings(d.controller) || d.controller === "plane") { const p = add(w.position, x, w.width), bump = w.suspension?.bump ?? d.handling.bump, droop = w.suspension?.droop ?? d.handling.droop; line("bump", "bump", "Sube", add(p, axes[1], bump), axes[1], colors.wheel, cm(bump)); line("droop", "droop", "Baja", add(p, axes[1], -droop), unit(1,-1), colors.wheel, cm(droop)); }
 } else if (s.kind === "chassis") { for (let i=0;i<3;i++) for (const sign of [-1,1]) { const dir = unit(i,sign); line(`face:${i}:${sign}`, "face", ["Ancho", "Alto", "Largo"][i], add(d.chassis.center, dir, d.chassis.size[i]/2), dir, colors.chassis, cm(d.chassis.size[i])); }
  if (d.craft?.kind === "hull") line("draft", "draft", "Calado", add(d.chassis.center, axes[1], -d.chassis.size[1]/2+d.craft.draft), axes[1], colors.water, cm(d.craft.draft));
 } else if (s.kind === "seat") { const seat = d.seats.find(x => x.id === id); if (!seat) return out;
  if (seat.id !== "driver") { const a = THREE.MathUtils.degToRad(seat.yaw ?? 0); arc("yaw", "yaw", "Orientación", seat.position, axes[1], add(seat.position, [Math.sin(a),0,Math.cos(a)], 0.5), colors.seat, deg(seat.yaw ?? 0)); }
  const body = riderPoints(d, seat, glb); for (const limb of LIMBS) out.push({ id: limb, kind: "limb", label: LIMB_NAMES[limb], at: roundVec(body[limb]), move: { type: "free" }, color: limb.startsWith("hand") ? "#ffd27a" : "#7db8ff", value: "" });
  for (const key of ["exit", "entry"] as const) if (seat[key]) plane(key, key, key === "exit" ? "Salida" : "Entrada", seat[key]!, axes[1], colors.seat, "");
  line("height", "height", "Altura", add(seat.position, axes[1], 0.25), axes[1], colors.seat, `${cm(seat.position[1] - vehicleFloor(d))} del suelo`);
 } else if (s.kind === "camera") { const c = d.cameras.find(x => x.id === id); if (!c) return out; const p = cameraPoint(c), up = cameraUp(c);
  if (c.kind === "chase") { plane("target", "target", "Objetivo", [c.position[0],c.position[1],0], axes[2], colors.camera, ""); line("distance", "distance", "Distancia", p, axes[2], colors.camera, cm(c.position[2])); }
  line("fov", "fov", "Campo de visión", add(add(add(p, cameraForward(c), 0.45), up, Math.tan(THREE.MathUtils.degToRad(c.fov/2))*0.45), cameraRight(c), Math.tan(THREE.MathUtils.degToRad(c.fov/2))*0.72), up, colors.camera, deg(c.fov));
 } else if (s.kind === "rotor") { const r = d.rotors?.find(x => x.id === id); if (!r) return out; const dir = r.axis === "x" ? axes[1] : axes[0]; line("radius", "radius", "Radio", add(r.position,dir,r.radius), dir, colors.rotor, cm(r.radius)); for (let i=0;i<3;i++) line(`axis:${i}`, "axis", ["Costado", "Arriba", "Frente"][i], add(r.position,axes[i],Math.max(0.45, i === 1 ? Math.min(1.3, r.radius * 0.35) : Math.min(2.4, r.radius * 0.65))), axes[i], colors.rotor, r.axis === "xyz"[i] ? "(actual)" : "");
 } else if (s.kind === "link") { const l = d.links?.find(x => x.id === id); if (l) for (let i=0;i<3;i++) line(`axis:${i}`, "axis", ["Costado", "Arriba", "Frente"][i], add(l.pivot,axes[i],0.22), axes[i], "#7ee0c0", l.axis === "xyz"[i] ? "(actual)" : "");
 } else if ((s.kind as string) === "door") { const door = d.doors?.find(x => x.id === id); if (!door) return out; const axis = "xyz".indexOf(door.axis), dir = axes[axis], base = axes[(axis+1)%3], v = new THREE.Vector3(...base).applyAxisAngle(new THREE.Vector3(...dir), THREE.MathUtils.degToRad(door.angle)).toArray() as Vec3; arc("angle", "angle", "Se abre", door.hinge, dir, add(door.hinge,v,0.5), colors.chassis, deg(Math.abs(door.angle))); }
 return out;
}
const clamp = (n: number, min: number, max: number) => Math.min(max,Math.max(min,n));
const rounded = (n: number) => Number(n.toFixed(4));
export function applyHandle(d: VehicleDefinition, before: VehicleDefinition, s: VehicleSelection, id: string, moved: { delta: Vec3; angle: number }, options: { snap: boolean; symmetry: boolean; fromCenter: boolean }, glb?: THREE.Object3D): void {
 const spec = handlesFor(before,s,glb).find(h => h.id === id); if (!spec) return;
 const step = (n: number, angle = false) => rounded(options.snap ? Math.round(n / (angle ? 5 : 0.01)) * (angle ? 5 : 0.01) : n);
 const scalar = spec.move.type === "line" ? moved.delta.reduce((n,v,i) => n + v * (spec.move.type === "line" ? spec.move.direction[i] : 0),0) : 0;
 const length = (base: number, change: number, min: number, max: number) => rounded(clamp(step(base + change),min,max));
 const pos = (base: Vec3, delta: Vec3, min: number, max: number): Vec3 => roundVec(base.map((v,i) => delta[i] === 0 ? v : clamp(step(v+delta[i]),min,max)));
 if (s.kind === "wheel") { const old = before.wheels.find(w => w.id === s.ids[0]), w = d.wheels.find(w => w.id === s.ids[0]); if (!old || !w) return;
  if (id === "radius") { const opposite = options.symmetry ? across(before.wheels,old) : undefined; w.radius = length(old.radius,scalar,0.08,Math.min(3,20-old.position[1]+old.radius, opposite ? 20-opposite.position[1]+opposite.radius : 3)); w.position = [...old.position]; w.position[1] = rounded(old.position[1]+w.radius-old.radius); }
  else if (id === "width") w.width = length(old.width,scalar*2,0.03,3);
  else if (id === "bump" || id === "droop") { const range = handlingRange(id), value = length(old.suspension?.[id] ?? before.handling[id],scalar,...range); for (const axle of d.wheels) if (Math.abs(axle.position[2] - old.position[2]) <= 0.25) axle.suspension = { ...axle.suspension, [id]: value }; }
  if (options.symmetry && (id === "radius" || id === "width")) { const otherOld = across(before.wheels,old), other = otherOld && d.wheels.find(x => x.id === otherOld.id); if (other && otherOld) { if (id === "radius") { other.radius = w.radius; other.position = [...otherOld.position]; other.position[1] = clamp(rounded(otherOld.position[1]+w.radius-otherOld.radius),-20,20); } else other.width = w.width; } }
 } else if (s.kind === "chassis") { if (id === "draft" && d.craft?.kind === "hull" && before.craft?.kind === "hull") d.craft.draft = length(before.craft.draft,scalar,...craftRange("hull","draft")); else if (id.startsWith("face:")) { const [,a,b] = id.split(":").map(Number), old = before.chassis, sign = b, factor = options.fromCenter ? 2 : 1, max = options.fromCenter ? 20 : Math.min(20, 2*(sign > 0 ? 20-old.center[a] : 20+old.center[a])+old.size[a]); d.chassis.size[a] = length(old.size[a],scalar*factor,0.1,max); d.chassis.center[a] = options.fromCenter ? old.center[a] : rounded(old.center[a]+sign*(d.chassis.size[a]-old.size[a])/2); }
 } else if (s.kind === "seat") { const old = before.seats.find(x => x.id === s.ids[0]), seat = d.seats.find(x => x.id === s.ids[0]); if (!old || !seat) return; if (spec.kind === "limb") { placeLimb(d, seat.id, id as Limb, spec.at.map((n, i) => step(n + moved.delta[i])) as Vec3, options.symmetry && !options.fromCenter); return; } if (id === "yaw") { const v = clamp(step((old.yaw ?? 0)+THREE.MathUtils.radToDeg(moved.angle),true),-180,180); if (v) seat.yaw = v; else delete seat.yaw; } else if (id === "height") seat.position = pos(old.position,[0,scalar,0],-20,20); else if ((id === "entry" || id === "exit") && old[id]) seat[id] = pos(old[id]!,[moved.delta[0],0,moved.delta[2]],-20,20);
 } else if (s.kind === "camera") { const old = before.cameras.find(x => x.id === s.ids[0]), c = d.cameras.find(x => x.id === s.ids[0]); if (!old || !c) return; if (id === "target") c.position = pos(old.position,[moved.delta[0],moved.delta[1],0],-30,30); else if (id === "distance") c.position = pos(old.position,[0,0,scalar],-30,30); else if (id === "fov") { const n = THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(old.fov/2))+scalar/0.45)); c.fov = rounded(clamp(step(n,true),30,110)); }
 } else if (s.kind === "rotor") { const old = before.rotors?.find(x => x.id === s.ids[0]), r = d.rotors?.find(x => x.id === s.ids[0]); if (!old || !r) return; if (id === "radius") r.radius = length(old.radius,scalar,0.05,15); else if (id.startsWith("axis:")) r.axis = (["x","y","z"] as const)[Number(id.slice(5))];
 } else if (s.kind === "link") { const l = d.links?.find(x => x.id === s.ids[0]); if (l && id.startsWith("axis:")) l.axis = (["x","y","z"] as const)[Number(id.slice(5))];
 } else if ((s.kind as string) === "door") { const old = before.doors?.find(x => x.id === s.ids[0]), door = d.doors?.find(x => x.id === s.ids[0]); if (old && door && id === "angle") door.angle = rounded(clamp(step(old.angle+THREE.MathUtils.radToDeg(moved.angle),true),-170,170)); }
}

export class VehicleHandles {
 readonly group = new THREE.Group();
 private sphere = new THREE.SphereGeometry(1, 12, 8); private box = new THREE.BoxGeometry(1.5,1.5,1.5);
 private materials = new Map<string, THREE.MeshBasicMaterial>();
 private objects = new Map<string, { spec: HandleSpec; mesh: THREE.Mesh }>();
 private over: HandleSpec | null = null; private active: HandleSpec | null = null; private pointer = -1;
 private ray = new THREE.Raycaster(); private mouse = new THREE.Vector2(); private projected = new THREE.Vector3(); private eye = new THREE.Vector3(); private origin = new THREE.Vector3(); private direction = new THREE.Vector3(); private temp = new THREE.Vector3(); private point = new THREE.Vector3(); private start = new THREE.Vector3(); private startVector = new THREE.Vector3(); private plane = new THREE.Plane();
 constructor(private canvas: HTMLElement, private camera: () => THREE.PerspectiveCamera, private callbacks: { move(id: string, moved: { delta: Vec3; angle: number }, event: PointerEvent): void; done(): void; hover(spec: HandleSpec | null): void }) {}
 get hovered() { return this.over; } get dragging() { return this.active; }
 set(specs: HandleSpec[]) {
  const ids = new Set(specs.map(s => s.id)); for (const [id, item] of this.objects) if (!ids.has(id)) { this.group.remove(item.mesh); this.objects.delete(id); }
  for (const spec of specs) { let item = this.objects.get(spec.id); let material = this.materials.get(spec.color); if (!material) { material = new THREE.MeshBasicMaterial({ color: spec.color, depthTest: false, depthWrite: false }); this.materials.set(spec.color,material); }
   if (!item) { const mesh = new THREE.Mesh(spec.kind === "face" ? this.box : this.sphere,material); mesh.renderOrder = 1000; mesh.layers.set(0); this.group.add(mesh); this.objects.set(spec.id,item = { spec, mesh }); }
   item.spec = spec; item.mesh.geometry = spec.kind === "face" ? this.box : this.sphere; item.mesh.material = material; item.mesh.position.fromArray(spec.at);
  }
  if (this.over) { const next = this.objects.get(this.over.id)?.spec ?? null; if (!next) this.callbacks.hover(null); this.over = next; }
 }
 update() {
  const camera = this.camera(), rect = this.canvas.getBoundingClientRect(); camera.updateMatrixWorld(); this.group.updateMatrixWorld(); camera.getWorldPosition(this.eye);
  for (const item of this.objects.values()) { item.mesh.getWorldPosition(this.projected); this.projected.applyMatrix4(camera.matrixWorldInverse); const depth = -this.projected.z; item.mesh.visible = depth > camera.near && depth < camera.far && rect.height > 0; if (!item.mesh.visible) continue; const pixels = item.spec.id === this.over?.id ? 12 : 9; const scale = pixels * 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov/2)) / (rect.height * camera.zoom); item.mesh.scale.setScalar(scale); }
 }
 /** Where each grip is on the screen, in pixels of the canvas, for its label. */
 places(): { spec: HandleSpec; x: number; y: number; on: boolean }[] {
  const camera = this.camera(), rect = this.canvas.getBoundingClientRect(), out: { spec: HandleSpec; x: number; y: number; on: boolean }[] = [];
  for (const { spec, mesh } of this.objects.values()) if (mesh.visible) { this.projected.fromArray(spec.at).project(camera); out.push({ spec, x: (this.projected.x + 1) * rect.width / 2, y: (1 - this.projected.y) * rect.height / 2, on: spec.id === (this.active ?? this.over)?.id }); }
  return out;
 }
 private pick(e: PointerEvent): HandleSpec | null {
  const camera = this.camera(), rect = this.canvas.getBoundingClientRect(); if (!rect.width || !rect.height) return null; camera.updateMatrixWorld(); this.group.updateMatrixWorld(); camera.getWorldPosition(this.eye); let best: HandleSpec | null = null, distance = 14*14, depth = Infinity;
  for (const item of this.objects.values()) { item.mesh.getWorldPosition(this.projected); this.temp.copy(this.projected).applyMatrix4(camera.matrixWorldInverse); if (-this.temp.z <= camera.near || -this.temp.z >= camera.far) continue; const z = this.eye.distanceToSquared(this.projected); this.projected.project(camera); const x = rect.left+(this.projected.x+1)*rect.width/2-e.clientX, y = rect.top+(1-this.projected.y)*rect.height/2-e.clientY, n = x*x+y*y; if (n < distance-1e-6 || (Math.abs(n-distance)<1e-6 && z<depth)) { best = item.spec; distance = n; depth = z; } }
  return best;
 }
 private solve(e: PointerEvent, spec: HandleSpec): boolean {
  const rect = this.canvas.getBoundingClientRect(); if (!rect.width || !rect.height) return false; this.mouse.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2); this.camera().updateMatrixWorld(); this.ray.setFromCamera(this.mouse,this.camera());
  if (spec.move.type === "line") { this.origin.fromArray(spec.at); this.direction.fromArray(spec.move.direction).normalize(); const ray = this.ray.ray, b = ray.direction.dot(this.direction), denom = 1-b*b; if (denom < 0.0001) return false; this.temp.copy(ray.origin).sub(this.origin); const t = (this.direction.dot(this.temp)-b*ray.direction.dot(this.temp))/denom; this.point.copy(this.origin).addScaledVector(this.direction,t); return true; }
  if (spec.move.type === "free") { this.camera().getWorldDirection(this.direction); this.origin.fromArray(spec.at); this.plane.setFromNormalAndCoplanarPoint(this.direction,this.origin); return !!this.ray.ray.intersectPlane(this.plane,this.point); }
  this.direction.fromArray(spec.move.type === "plane" ? spec.move.normal : spec.move.direction).normalize(); this.origin.fromArray(spec.move.type === "plane" ? spec.at : spec.move.center); this.plane.setFromNormalAndCoplanarPoint(this.direction,this.origin); if (Math.abs(this.direction.dot(this.ray.ray.direction)) < 0.0001) return false; return !!this.ray.ray.intersectPlane(this.plane,this.point);
 }
 pointerdown(e: PointerEvent): boolean { if (this.active || e.button !== 0) return false; const spec = this.pick(e); if (!spec) return false; this.active = spec; this.pointer = e.pointerId; if (this.solve(e,spec)) { this.start.copy(this.point); if (spec.move.type === "arc") this.startVector.copy(this.point).sub(this.origin).normalize(); } else { this.start.set(NaN,NaN,NaN); } this.canvas.setPointerCapture?.(e.pointerId); if (spec.kind === "axis") this.callbacks.move(spec.id,{ delta: [0,0,0], angle: 0 },e); return true; }
 pointermove(e: PointerEvent): boolean { if (this.active) { if (e.pointerId !== this.pointer) return false; const spec = this.active; if (!Number.isFinite(this.start.x) || !this.solve(e,spec)) return true; let angle = 0; if (spec.move.type === "arc") { this.temp.copy(this.point).sub(this.origin).normalize(); angle = Math.atan2(this.direction.dot(this.projected.crossVectors(this.startVector,this.temp)),this.startVector.dot(this.temp)); } this.callbacks.move(spec.id,{ delta: this.point.sub(this.start).toArray() as Vec3, angle },e); return true; }
  const next = this.pick(e); if (next?.id !== this.over?.id) { this.over = next; this.callbacks.hover(next); } else this.over = next; return !!next;
 }
 pointerup(e: PointerEvent): boolean { if (!this.active || e.pointerId !== this.pointer) return false; this.active = null; this.pointer = -1; this.canvas.releasePointerCapture?.(e.pointerId); this.callbacks.done(); return true; }
 cancel() { if (!this.active) return; const id = this.pointer; this.active = null; this.pointer = -1; this.canvas.releasePointerCapture?.(id); this.callbacks.done(); }
 dispose() { this.cancel(); this.group.clear(); this.objects.clear(); this.sphere.dispose(); this.box.dispose(); for (const material of this.materials.values()) material.dispose(); this.materials.clear(); this.over = null; }
}
