import * as THREE from 'three';
import type { VehicleLight, VehicleSeatId, VehicleSignal } from '../../../server/shared/vehicleContract';
import { VEHICLE_SEATS } from '../../../server/shared/vehicleContract';
import { lampLevel, type VehicleLamps } from './vehicleParts';
import { vehicleDefinition } from './vehicleDefinition';
import type { VehicleVisual } from './VehicleModel';

const OFF: VehicleLamps = { on: false, braking: false, turbo: false };
/** How long a door stays open for whoever gets on or off. */
const OPEN = 0.75;

/** Optional fields keep packets from older clients valid. */
export function validLampState(state: any): boolean {
  return [state.lights, state.braking, state.high, state.reverse, state.cabin, state.engine].every(v => v === undefined || typeof v === 'boolean') &&
    (state.turn === undefined || state.turn === -1 || state.turn === 0 || state.turn === 1 || state.turn === 2) &&
    (state.flashPhase === undefined || typeof state.flashPhase === 'number' && Number.isFinite(state.flashPhase) && state.flashPhase >= 0 && state.flashPhase < 2 / 3);
}
export function lampsFromState(state: any): VehicleLamps {
  return { on: state.lights === true, braking: state.braking === true, turbo: state.turbo?.active === true,
    high: state.high === true, reverse: state.reverse === true, turn: state.turn ?? 0, cabin: state.cabin === true, engine: state.engine === true };
}

export interface LightCandidate<T> { vehicle: T; driven: boolean; occupied: boolean; distance: number; lamps: VehicleLamps; lights?: readonly VehicleLight[]; head: boolean }
export interface LightAssignment<T> { vehicle: T; light: VehicleLight | null; level: number }

/** Close matching headlights on another vehicle are represented by one beam. */
function paired(a: VehicleLight, b: VehicleLight) {
  return (a.signal === 'head' || a.signal === 'high') && a.signal === b.signal && a.position[0] * b.position[0] < 0 &&
    Math.abs(a.position[0] + b.position[0]) < 0.1 && Math.abs(a.position[0] - b.position[0]) <= 3 &&
    Math.abs(a.position[1] - b.position[1]) < 0.1 && Math.abs(a.position[2] - b.position[2]) < 0.1 &&
    Math.abs(a.yaw - b.yaw) <= 5 && Math.abs(a.pitch - b.pitch) <= 5 && a.color === b.color &&
    Math.abs(a.range - b.range) <= 2 && Math.abs(a.angle - b.angle) <= 2;
}

/** Pure selection: the local driver wins, then occupied vehicles nearest the camera. */
export function distributeVehicleLights<T>(candidates: readonly LightCandidate<T>[], capacity: number): LightAssignment<T>[] {
  const selected: LightAssignment<T>[] = [];
  const ordered = candidates.map((candidate, index) => ({ candidate, index })).filter(({ candidate }) => candidate.occupied)
    .sort((a, b) => Number(b.candidate.driven) - Number(a.candidate.driven) || a.candidate.distance - b.candidate.distance || a.index - b.index);
  for (const { candidate } of ordered) {
    if (selected.length >= capacity) break;
    if (candidate.lights === undefined) {
      if (candidate.head && candidate.lamps.on) selected.push({ vehicle: candidate.vehicle, light: null, level: 1 });
      continue;
    }
    const lit = candidate.lights.filter(light => light.intensity > 0 && lampLevel(light.signal, candidate.lamps) > 0), used = new Set<number>(), tight = lit.length > capacity;
    for (let i = 0; i < lit.length && selected.length < capacity; i++) {
      if (used.has(i)) continue;
      let light = lit[i]; const level = lampLevel(light.signal, candidate.lamps) / 2;
      if (!candidate.driven || tight) {
        const j = lit.findIndex((other, index) => index > i && !used.has(index) && paired(light, other));
        if (j >= 0) {
          const other = lit[j]; used.add(j);
          light = { ...light, position: light.position.map((v, axis) => (v + other.position[axis]) / 2) as VehicleLight['position'],
            yaw: (light.yaw + other.yaw) / 2, pitch: (light.pitch + other.pitch) / 2, intensity: Math.min(200, light.intensity + other.intensity), range: (light.range + other.range) / 2, angle: (light.angle + other.angle) / 2 };
        }
      }
      selected.push({ vehicle: candidate.vehicle, light, level });
    }
  }
  return selected;
}

/** What lights up and opens on every vehicle. */
export class VehicleBody {
  /** The lights key of whoever drives here. */
  wanted = false;
  high = false;
  turn: -1 | 0 | 1 | 2 = 0;
  private turned = false;
  private beams: THREE.SpotLight[] = [];
  private remote = new WeakMap<THREE.Object3D, VehicleLamps>();
  private remoteClock = new WeakMap<THREE.Object3D, { packet: object; phase: number; received: number }>();
  private doors = new Map<THREE.Object3D, { seats: string[]; until: Map<string, number>; amount: Map<string, number> }>();
  private time = 0;
  constructor(private scene: THREE.Scene, private seats: (vehicle: THREE.Object3D) => string[]) {}

  /** Whether it has any lamp at all. */
  has(vehicle: THREE.Object3D | null): boolean {
    const definition = vehicle && vehicleDefinition(vehicle), look = definition?.look;
    return !!definition?.lights?.length || !!look && (look.kind === 'parts' ? look.parts.some(p => p.signal) : look.kind === 'glb' && !!Object.keys(look.signals ?? {}).length);
  }
  hasSignal(vehicle: THREE.Object3D | null, ...signals: VehicleSignal[]): boolean {
    const definition = vehicle && vehicleDefinition(vehicle), look = definition?.look;
    const found = look?.kind === 'parts' ? look.parts.some(p => p.signal && signals.includes(p.signal)) : look?.kind === 'glb' && Object.values(look.signals ?? {}).some(s => signals.includes(s));
    return !!found || !!definition?.lights?.some(light => signals.includes(light.signal));
  }
  private heads(vehicle: THREE.Object3D) { const look = vehicleDefinition(vehicle)?.look; return look?.kind === 'parts' ? look.parts.some(p => p.signal === 'head') : look?.kind === 'glb' && Object.values(look.signals ?? {}).includes('head'); }
  receive(vehicle: THREE.Object3D, lamps: VehicleLamps, packet?: { flashPhase?: number }) {
    this.remote.set(vehicle, lamps);
    const clock = this.remoteClock.get(vehicle);
    if (!packet) this.remoteClock.delete(vehicle);
    else if (clock?.packet !== packet) {
      if (packet.flashPhase === undefined) this.remoteClock.delete(vehicle);
      else this.remoteClock.set(vehicle, { packet, phase: packet.flashPhase, received: Date.now() / 1000 });
    }
  }
  toggle(vehicle: THREE.Object3D | null) { if (!this.hasSignal(vehicle, 'head', 'tail', 'nav')) return false; this.wanted = !this.wanted; return true; }
  control(vehicle: THREE.Object3D | null, action: 'lights' | 'high' | 'left' | 'right' | 'hazard') {
    if (action === 'lights') return this.toggle(vehicle);
    if (action === 'high') { if (!this.hasSignal(vehicle, 'high')) return false; this.high = !this.high; return true; }
    const left = this.hasSignal(vehicle, 'left'), right = this.hasSignal(vehicle, 'right');
    if (action === 'hazard' ? !left || !right : action === 'left' ? !left : !right) return false;
    const turn = action === 'hazard' ? 2 : action === 'left' ? -1 : 1;
    this.turn = this.turn === turn ? 0 : turn; this.turned = false; return true;
  }
  steer(steering: number, speed: number) {
    if (this.turn !== -1 && this.turn !== 1) return;
    if (Math.abs(speed) > 0.5 && steering * -this.turn > 0.25) this.turned = true;
    if (this.turned && Math.abs(steering) < 0.08) { this.turn = 0; this.turned = false; }
  }
  /** A door left open by hand, until somebody closes it or gets on. */
  setDoor(vehicle: THREE.Object3D, id: string, open: boolean) {
    let state = this.doors.get(vehicle); if (!state) this.doors.set(vehicle, state = { seats: this.seats(vehicle), until: new Map(), amount: new Map() });
    if (open) state.until.set(id, Infinity); else if (state.until.get(id) === Infinity) state.until.set(id, 0);
  }
  heldDoors(vehicle: THREE.Object3D): string[] { const out: string[] = []; for (const [id, until] of this.doors.get(vehicle)?.until ?? []) if (until === Infinity) out.push(id); return out; }
  receiveDoors(vehicle: THREE.Object3D, ids: readonly string[] = []) {
    for (const id of this.heldDoors(vehicle)) if (!ids.includes(id)) this.setDoor(vehicle, id, false);
    for (const door of vehicleDefinition(vehicle)?.doors ?? []) if (ids.includes(door.id)) this.setDoor(vehicle, door.id, true);
  }
  resetControls() { this.high = false; this.turn = 0; this.turned = false; }
  isDoorOpen(vehicle: THREE.Object3D) { for (const amount of this.doors.get(vehicle)?.amount.values() ?? []) if (amount > 0) return true; return false; }

  update(vehicles: readonly THREE.Object3D[], dt: number, mounted: THREE.Object3D | null, own: VehicleLamps | null, camera?: THREE.Camera | null) {
    this.time += dt;
    const flashTime = Date.now() / 1000;
    const candidates: LightCandidate<THREE.Object3D>[] = [], eye = camera?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(), point = new THREE.Vector3();
    let configured = false, ownLights = false;
    for (const vehicle of vehicles) {
      const definition = vehicleDefinition(vehicle), visual = vehicle as VehicleVisual; if (!definition) continue;
      if (definition.lights !== undefined) configured = true;
      if (definition.lights?.length) ownLights = true;
      if (definition.doors?.length && visual.openDoor) this.swing(vehicle, visual, dt);
      const remote = vehicle !== mounted || !own, clock = remote && vehicle.userData.vehicleDriver ? this.remoteClock.get(vehicle) : undefined;
      const lamps = { ...(remote ? vehicle.userData.vehicleDriver ? this.remote.get(vehicle) ?? OFF : OFF : own), time: clock ? clock.phase + Math.max(0, flashTime - clock.received) : flashTime, doorOpen: this.isDoorOpen(vehicle) };
      if (visual.setLamps) visual.setLamps(lamps);
      const occupied = !remote || !!vehicle.userData.vehicleDriver;
      if (occupied) candidates.push({ vehicle, driven: !remote, occupied, distance: vehicle.getWorldPosition(point).distanceToSquared(eye), lamps, lights: definition.lights, head: this.heads(vehicle) });
    }
    if (this.doors.size > vehicles.length) for (const vehicle of this.doors.keys()) if (!vehicle.parent) this.doors.delete(vehicle);
    if (ownLights) this.reserve(3);
    this.shine(candidates, configured);
  }
  private swing(vehicle: THREE.Object3D, visual: VehicleVisual, dt: number) {
    const seats = this.seats(vehicle); let state = this.doors.get(vehicle);
    if (!state) this.doors.set(vehicle, state = { seats, until: new Map(), amount: new Map() });
    const moved = VEHICLE_SEATS.filter((_, i) => seats[i] !== state!.seats[i]) as VehicleSeatId[]; state.seats = seats;
    if (moved.length) for (const door of vehicleDefinition(vehicle)!.doors!) if (!door.seat || moved.includes(door.seat)) state.until.set(door.id, this.time + OPEN);
    for (const [id, until] of state.until) {
      const now = state.amount.get(id) ?? 0, next = this.time < until ? Math.min(1, now + dt / 0.22) : Math.max(0, now - dt / 0.35);
      state.amount.set(id, next); visual.openDoor(id, next * next * (3 - 2 * next));
      if (!next && this.time >= until) state.until.delete(id);
    }
  }
  /** Adding a light makes every material be built again, about a second of pause. A map with vehicles that bring their own lights has the three from its first picture; the rest get one when somebody turns it on. */
  private reserve(count: number) {
    for (let i = this.beams.length; i < count; i++) {
      const beam = new THREE.SpotLight('#fff2d6', 0, 46, 0.55, 0.6, 1.1); beam.name = 'vehicle-beam'; beam.castShadow = false;
      for (const o of [beam, beam.target]) { o.userData.ignoreRaycast = o.userData.ignorePlacementRaycast = true; this.scene.add(o); }
      this.beams.push(beam);
    }
  }
  private shine(candidates: readonly LightCandidate<THREE.Object3D>[], configured: boolean) {
    const wanted = configured && candidates.some(c => c.lights?.length && c.occupied) ? 3 : 1, selected = distributeVehicleLights(candidates, Math.max(this.beams.length, wanted));
    if (!selected.length && !this.beams.length) return;
    const capacity = selected.some(s => s.light) ? 3 : Math.max(1, this.beams.length);
    this.reserve(capacity);
    this.beams.forEach((beam, i) => {
      const assignment = selected[i]; if (!assignment) { beam.intensity = 0; return; }
      const { vehicle, light, level } = assignment, size = vehicle.userData.originalScale;
      if (!light) {
        beam.position.set(0, 0.05, -size.z / 2).applyQuaternion(vehicle.quaternion).add(vehicle.position);
        beam.target.position.set(0, -1.6, -size.z / 2 - 14).applyQuaternion(vehicle.quaternion).add(vehicle.position);
        beam.color.set('#fff2d6'); beam.distance = 46; beam.decay = 1.1; beam.angle = 0.55; beam.intensity = 60;
      } else {
        const definition = vehicleDefinition(vehicle)!;
        const local = new THREE.Vector3(...light.position).multiply(new THREE.Vector3(size.x / definition.size[0], size.y / definition.size[1], size.z / definition.size[2]));
        const direction = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(light.pitch), THREE.MathUtils.degToRad(light.yaw), 0, 'YXZ')).applyQuaternion(vehicle.getWorldQuaternion(new THREE.Quaternion()));
        beam.position.copy(vehicle.localToWorld(local)); beam.target.position.copy(beam.position).add(direction);
        beam.color.set(light.color); beam.distance = light.range; beam.angle = THREE.MathUtils.degToRad(light.angle); beam.intensity = light.intensity * level;
        // From where the lamp is, light only grazes the road: a bright patch by the bumper and nothing beyond. From a little higher it reaches the end of its range evenly.
        const road = (light.signal === 'head' || light.signal === 'high') && light.pitch <= 0 && light.pitch > -30;
        beam.decay = road ? 0.3 : 1.1;
        if (road) { beam.position.y += 1.2; beam.target.position.y += 1.27; }
      }
      beam.target.updateMatrixWorld();
    });
  }
  dispose() { for (const beam of this.beams) { beam.target.removeFromParent(); beam.removeFromParent(); beam.dispose(); } this.beams = []; this.doors.clear(); }
}
