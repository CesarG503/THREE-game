import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { isSupportedVehicle, normalizeVehicle, VEHICLE_FAMILIES, VEHICLE_SEATS, vehicleBlockers, type VehicleDefinition, type VehicleSeatId } from '../../../server/shared/vehicleContract';
import { motorbikeCollider } from './MotorbikePhysics';

const known = new WeakMap<object, VehicleDefinition>();

/** The rig of a vehicle, or null for the historical motorcycle. Edits replace `logicProperties.vehicle`, never change it in place. */
export function vehicleDefinition(vehicle: THREE.Object3D): VehicleDefinition | null {
  const definition = readDefinition(vehicle.userData.logicProperties);
  vehicle.userData.vehicleDefinition = definition;
  return definition;
}
export function readDefinition(props: any): VehicleDefinition | null {
  const raw = props?.vehicle;
  if (!raw || typeof raw !== 'object') return null;
  let definition = known.get(raw);
  if (!definition) known.set(raw, definition = normalizeVehicle(raw));
  return definition;
}
export const isWheeled = (vehicle: THREE.Object3D) => vehicleDefinition(vehicle)?.controller === 'wheeled';
/** Moved by the rigid body with its own steps: everything but the motorcycle. */
export const isRigid = (vehicle: THREE.Object3D) => (vehicleDefinition(vehicle)?.controller ?? 'motorbike') !== 'motorbike';
export const vehicleFamily = (vehicle: THREE.Object3D) => VEHICLE_FAMILIES[vehicleDefinition(vehicle)?.controller ?? 'motorbike'];
export const vehicleNoun = (vehicle: THREE.Object3D | null) => vehicle ? vehicleFamily(vehicle).noun : 'la moto';

const reasons = new WeakMap<object, string | null>();
/** Why nobody can drive it, or null. A vehicle from a newer game is shown and left alone: never driven as something else. */
export function vehicleBlocker(vehicle: THREE.Object3D): string | null {
  const raw = vehicle.userData.logicProperties?.vehicle;
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object') return 'Este vehículo no se puede leer.';
  let reason = reasons.get(raw);
  if (reason === undefined) reasons.set(raw, reason = !isSupportedVehicle(raw) ? 'Este vehículo necesita una versión más nueva de VIPER.' : vehicleBlockers(readDefinition({ vehicle: raw })!)[0] ?? null);
  return reason;
}

/** Height, from the origin of the vehicle, of what it rests on: its wheels, its skids or the waterline of its hull. */
export function vehicleFloor({ controller, wheels, size, chassis, craft }: VehicleDefinition): number {
  if (craft?.kind === 'hull') return chassis.center[1] - chassis.size[1] / 2 + craft.draft;
  if (craft?.kind === 'hover' || craft?.kind === 'legs') return chassis.center[1] - chassis.size[1] / 2;
  return controller !== 'motorbike' && wheels.length > 2 ? Math.min(...wheels.map(w => w.position[1] - w.radius)) : -size[1] / 2;
}

type Size = { x: number; y: number; z: number };
export function vehicleCollider(size: Size, props: any): RAPIER.ColliderDesc {
  const definition = readDefinition(props);
  if (!definition || definition.controller === 'motorbike') return motorbikeCollider(size);
  const k = [size.x / definition.size[0], size.y / definition.size[1], size.z / definition.size[2]], { size: s, center: c } = definition.chassis;
  return motorbikeCollider({ x: s[0] * k[0], y: s[1] * k[1], z: s[2] * k[2] }).setTranslation(c[0] * k[0], c[1] * k[1], c[2] * k[2]);
}

/** userData field with whoever sits there. The first two are the ones every other system already reads. */
export const seatField = (seat: VehicleSeatId) => `vehicle${seat[0].toUpperCase()}${seat.slice(1)}`;
export const isOccupied = (vehicle: THREE.Object3D) => VEHICLE_SEATS.some(seat => vehicle.userData[seatField(seat)]);
export function vehicleSeats(vehicle: THREE.Object3D): VehicleSeatId[] {
  if (vehicle.userData.logicProperties?.twoSeatsEnabled === false) return ['driver'];
  const seats = vehicleDefinition(vehicle)?.seats;
  return seats?.length ? VEHICLE_SEATS.filter(id => seats.some(seat => seat.id === id)) : ['driver', 'passenger'];
}
export const freeSeat = (vehicle: THREE.Object3D) => vehicleSeats(vehicle).find(seat => !vehicle.userData[seatField(seat)]) ?? null;

/** The seat for whoever comes from `from` (in the vehicle's space): the one entered closest by, or the first free one when nobody said where to get on. */
export function seatFrom(vehicle: THREE.Object3D, from: THREE.Vector3): VehicleSeatId | null {
  const definition = vehicleDefinition(vehicle), size = vehicle.userData.originalScale;
  if (!definition?.seats.some(s => s.entry)) return freeSeat(vehicle);
  const away = (id: VehicleSeatId) => { const place = definition.seats.find(s => s.id === id), at = place?.entry ?? place?.position; return at ? Math.hypot(...at.map((v, i) => v * [size.x, size.y, size.z][i] / definition.size[i] - from.getComponent(i))) : Infinity; };
  return vehicleSeats(vehicle).filter(seat => !vehicle.userData[seatField(seat)]).sort((a, b) => away(a) - away(b))[0] ?? null;
}

/** Motion of the seat's anchor relative to its rest frame. */
export function seatFrame(vehicle: THREE.Object3D, seat: VehicleSeatId, out?: THREE.Matrix4): THREE.Matrix4 | null {
  const definition = vehicleDefinition(vehicle), place = definition?.seats.find(entry => entry.id === seat), anchor = place?.anchor;
  const visual = vehicle as THREE.Object3D & { anchorMatrix?: (id: string, out: THREE.Matrix4) => unknown; lifeMatrix?: (at: readonly number[], out: THREE.Matrix4) => boolean };
  if (!anchor) { if (!definition?.life || !visual.lifeMatrix) return null; const frame = out ?? new THREE.Matrix4(); return visual.lifeMatrix(place!.position, frame) ? frame : null; }
  if (!visual.anchorMatrix) return null;
  const frame = out ?? new THREE.Matrix4();
  frame.identity();
  return visual.anchorMatrix?.(anchor, frame) === false ? null : frame;
}

/** Where a character's origin goes, in the vehicle's space, for hips at `hip` metres. */
export function seatPosition(vehicle: THREE.Object3D, seat: VehicleSeatId, props: any, hip: number, out = new THREE.Vector3(), frame?: THREE.Matrix4 | null): THREE.Vector3 {
  const definition = vehicleDefinition(vehicle), place = definition?.seats.find(entry => entry.id === seat), size = vehicle.userData.originalScale;
  if (place && definition) {
    out.set(place.position[0] * size.x / definition.size[0], place.position[1] * size.y / definition.size[1], place.position[2] * size.z / definition.size[2]);
    hip *= place.body?.scale ?? 1;
    if (frame) return out.applyMatrix4(frame).add(new THREE.Vector3(0, -hip, 0).transformDirection(frame).multiplyScalar(hip));
    return out.setY(out.y - hip);
  }
  const back = seat !== 'driver';
  return out.set(0, (back ? props.passengerSeatHeight : props.seatHeight) - size.y / 2 - hip, back ? props.passengerSeatOffsetZ : props.seatOffsetZ);
}
/** Which way a passenger looks, in radians from the front. Whoever drives always looks ahead. */
export const seatTurn = (vehicle: THREE.Object3D, seat: VehicleSeatId) => seat === 'driver' ? 0 : (vehicleDefinition(vehicle)?.seats.find(entry => entry.id === seat)?.yaw ?? 0) * Math.PI / 180;
export const seatPose = (vehicle: THREE.Object3D, seat: VehicleSeatId) => vehicleDefinition(vehicle)?.seats.find(entry => entry.id === seat)?.pose ?? 'ride';
