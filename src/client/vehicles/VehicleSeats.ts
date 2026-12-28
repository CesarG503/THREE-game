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
type Decided = Partial<Record<string, string>>;
/**
 * The server's word on one vehicle. Until it answers, whoever just sat down keeps the seat on their own screen;
 * `lost` means it said no and there is nothing left for them there.
 */
export function decidedSeats(claims: Array<{ id: string; seat: VehicleSeat }>, decided: Decided, seats: readonly VehicleSeat[], me?: { id: string; seat: VehicleSeat; waiting: boolean }): { seats: Map<string, VehicleSeat>; lost: boolean } {
  const result = new Map<string, VehicleSeat>(), here = new Set(claims.map(claim => claim.id));
  for (const seat of seats) { const id = decided[seat]; if (id && id !== me?.id && here.has(id)) result.set(id, seat); }
  if (!me) return { seats: result, lost: false };
  const mine = seats.find(seat => decided[seat] === me.id);
  if (me.waiting) { for (const [id, seat] of result) if (seat === me.seat) result.delete(id); result.set(me.id, me.seat); return { seats: result, lost: false }; }
  if (mine) { result.set(me.id, mine); return { seats: result, lost: false }; }
  // Somebody was faster: the next free seat, if there is one, has to be asked for as well.
  const free = seats.find(seat => !decided[seat]);
  if (free) result.set(me.id, free);
  return { seats: result, lost: !free };
}
export const isVehicleSeat = (seat: unknown): seat is VehicleSeat => VEHICLE_SEATS.includes(seat as VehicleSeat);
