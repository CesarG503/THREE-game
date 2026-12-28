import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { normalizeVehicle, VEHICLE_SEATS, type VehicleDefinition, type VehicleSeatId } from '../../../server/shared/vehicleContract';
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
export const vehicleNoun = (vehicle: THREE.Object3D | null) => vehicle && isWheeled(vehicle) ? 'el vehículo' : 'la moto';

type Size = { x: number; y: number; z: number };
export function vehicleCollider(size: Size, props: any): RAPIER.ColliderDesc {
  const definition = readDefinition(props);
  if (definition?.controller !== 'wheeled') return motorbikeCollider(size);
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

/** Where a character's origin goes, in the vehicle's space, for hips at `hip` metres. */
export function seatPosition(vehicle: THREE.Object3D, seat: VehicleSeatId, props: any, hip: number, out = new THREE.Vector3()): THREE.Vector3 {
  const definition = vehicleDefinition(vehicle), place = definition?.seats.find(entry => entry.id === seat), size = vehicle.userData.originalScale;
  if (place && definition) return out.set(place.position[0] * size.x / definition.size[0], place.position[1] * size.y / definition.size[1] - hip, place.position[2] * size.z / definition.size[2]);
  const back = seat !== 'driver';
  return out.set(0, (back ? props.passengerSeatHeight : props.seatHeight) - size.y / 2 - hip, back ? props.passengerSeatOffsetZ : props.seatOffsetZ);
}
export const seatPose = (vehicle: THREE.Object3D, seat: VehicleSeatId) => vehicleDefinition(vehicle)?.seats.find(entry => entry.id === seat)?.pose ?? 'ride';
