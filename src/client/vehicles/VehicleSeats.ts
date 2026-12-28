import { VEHICLE_SEATS, type VehicleSeatId } from '../../../server/shared/vehicleContract';
export type VehicleSeat = VehicleSeatId;

/** Older clients only published a driver. Resolve racing claims identically on every client. */
export function resolveVehicleSeats(claims: Array<{ id: string; seat: VehicleSeat }>, seats: readonly VehicleSeat[] = ['driver', 'passenger']): Map<string, VehicleSeat> {
  const result = new Map<string, VehicleSeat>();
  const ordered = [...claims].sort((a, b) => a.id.localeCompare(b.id));
  for (const seat of seats) {
    const winner = ordered.find(claim => claim.seat === seat);
    if (winner) result.set(winner.id, seat);
  }
  for (const claim of ordered) {
    if (result.has(claim.id)) continue;
    const free = seats.find(seat => ![...result.values()].includes(seat));
    if (free) result.set(claim.id, free);
  }
  return result;
}
export const isVehicleSeat = (seat: unknown): seat is VehicleSeat => VEHICLE_SEATS.includes(seat as VehicleSeat);
