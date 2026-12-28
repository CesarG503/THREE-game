import * as THREE from 'three';
import type { VehicleSeatId } from '../../../server/shared/vehicleContract';
import { VEHICLE_SEATS } from '../../../server/shared/vehicleContract';
import type { VehicleLamps } from './vehicleParts';
import { vehicleDefinition } from './vehicleDefinition';
import type { VehicleVisual } from './VehicleModel';

const OFF: VehicleLamps = { on: false, braking: false, turbo: false };
/** How long a door stays open for whoever gets on or off. */
const OPEN = 0.75;

/** What lights up and opens on every vehicle. The lamps are paint; the only real light is the one of the vehicle being driven. */
export class VehicleBody {
  /** The lights key of whoever drives here. */
  wanted = false;
  private beam: THREE.SpotLight | null = null;
  private remote = new WeakMap<THREE.Object3D, VehicleLamps>();
  private doors = new Map<THREE.Object3D, { seats: string[]; until: Map<string, number>; amount: Map<string, number> }>();
  private time = 0;
  constructor(private scene: THREE.Scene, private seats: (vehicle: THREE.Object3D) => string[]) {}

  /** Whether it has any lamp at all. */
  has(vehicle: THREE.Object3D | null): boolean {
    const look = vehicle && vehicleDefinition(vehicle)?.look;
    return !!look && (look.kind === 'parts' ? look.parts.some(p => p.signal) : look.kind === 'glb' && !!look.signals);
  }
  private heads(vehicle: THREE.Object3D) { const look = vehicleDefinition(vehicle)?.look; return look?.kind === 'parts' ? look.parts.some(p => p.signal === 'head') : look?.kind === 'glb' && Object.values(look.signals ?? {}).includes('head'); }
  receive(vehicle: THREE.Object3D, lamps: VehicleLamps) { this.remote.set(vehicle, lamps); }
  toggle(vehicle: THREE.Object3D | null) { if (!this.has(vehicle)) return false; this.wanted = !this.wanted; return true; }

  update(vehicles: readonly THREE.Object3D[], dt: number, mounted: THREE.Object3D | null, own: VehicleLamps | null) {
    this.time += dt;
    for (const vehicle of vehicles) {
      const definition = vehicleDefinition(vehicle), visual = vehicle as VehicleVisual; if (!definition) continue;
      if (visual.setLamps) visual.setLamps(vehicle === mounted && own ? own : vehicle.userData.vehicleDriver ? this.remote.get(vehicle) ?? OFF : OFF);
      if (definition.doors?.length && visual.openDoor) this.swing(vehicle, visual, dt);
    }
    if (this.doors.size > vehicles.length) for (const vehicle of this.doors.keys()) if (!vehicle.parent) this.doors.delete(vehicle);
    this.shine(own?.on && mounted && this.heads(mounted) ? mounted : null);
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
  /** Made the first time somebody turns the lights on, and then only dimmed: adding a light makes every material be built again. */
  private shine(vehicle: THREE.Object3D | null) {
    if (!vehicle) { if (this.beam) this.beam.intensity = 0; return; }
    if (!this.beam) {
      this.beam = new THREE.SpotLight('#fff2d6', 0, 46, 0.55, 0.6, 1.1); this.beam.name = 'vehicle-beam'; this.beam.castShadow = false;
      for (const o of [this.beam, this.beam.target]) { o.userData.ignoreRaycast = o.userData.ignorePlacementRaycast = true; this.scene.add(o); }
    }
    const size = vehicle.userData.originalScale;
    this.beam.position.set(0, 0.05, -size.z / 2).applyQuaternion(vehicle.quaternion).add(vehicle.position);
    this.beam.target.position.set(0, -1.6, -size.z / 2 - 14).applyQuaternion(vehicle.quaternion).add(vehicle.position); this.beam.target.updateMatrixWorld();
    this.beam.intensity = 60;
  }
  dispose() { this.beam?.target.removeFromParent(); this.beam?.removeFromParent(); this.beam?.dispose(); this.beam = null; this.doors.clear(); }
}
