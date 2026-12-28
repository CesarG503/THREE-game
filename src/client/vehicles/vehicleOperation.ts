import type * as THREE from "three";
import type { VehicleOperation } from "../../../server/shared/vehicleContract";
import { vehicleDefinition } from "./vehicleDefinition";
import { isMotorbikeBroken } from "./VehicleDurability";

/** Seconds an engine left on keeps running with nobody aboard. */
export const UNATTENDED = 20;
/** m/s under which one may get off when it asks to stop first. */
export const EXIT_SPEED = 5 / 3.6;
interface State { engine: boolean; parking: boolean; alone: number }
/** Outside the object on purpose: nothing of this is ever saved, copied or exported. */
const states = new WeakMap<THREE.Object3D, State>();
const stateOf = (vehicle: THREE.Object3D) => { let s = states.get(vehicle); if (!s) states.set(vehicle, s = { engine: false, parking: false, alone: 0 }); return s; };

/** Only what its creator turned on. Without it one gets on, drives and gets off, as always. */
export const operationOf = (vehicle: THREE.Object3D | null): VehicleOperation | undefined => (vehicle ? vehicleDefinition(vehicle)?.operation : undefined);
/** A brake for parking needs wheels on the ground. */
const brakes = (vehicle: THREE.Object3D) => { const d = vehicleDefinition(vehicle); return !!d?.operation?.parkingBrake && (d.controller === "motorbike" || d.controller === "wheeled" || d.controller === "tracked" || d.controller === "plane"); };
const canRun = (vehicle: THREE.Object3D) => { const props = vehicle.userData.logicProperties; return !isMotorbikeBroken(props) && props.consumableUse > 0; };

/** Whether the engine turns. By itself while somebody drives, or when it was started by hand. */
export function engineOn(vehicle: THREE.Object3D, driven = !!vehicle.userData.vehicleDriver): boolean {
	return operationOf(vehicle)?.engine === "manual" ? stateOf(vehicle).engine && canRun(vehicle) : driven && canRun(vehicle);
}
/** False only for an engine that waits for its key: everything else drives as it always did. */
export const engineAllows = (vehicle: THREE.Object3D) => operationOf(vehicle)?.engine !== "manual" || stateOf(vehicle).engine;
export const parked = (vehicle: THREE.Object3D) => brakes(vehicle) && stateOf(vehicle).parking;

/** What to say, or null when this vehicle has no such key. */
export function toggleEngine(vehicle: THREE.Object3D): string | null {
	if (operationOf(vehicle)?.engine !== "manual") return null;
	const state = stateOf(vehicle), props = vehicle.userData.logicProperties;
	if (state.engine) { state.engine = false; return "Motor apagado"; }
	if (isMotorbikeBroken(props)) return "No arranca: está averiado";
	if (!(props.consumableUse > 0)) return "No arranca: sin combustible";
	state.engine = true; state.alone = 0;
	return "Motor en marcha";
}
export function toggleParking(vehicle: THREE.Object3D): string | null {
	if (!brakes(vehicle)) return null;
	const state = stateOf(vehicle); state.parking = !state.parking;
	return state.parking ? "Freno de estacionamiento puesto" : "Freno de estacionamiento suelto";
}
/** Whoever leaves the wheel leaves it braked. */
export function leaveWheel(vehicle: THREE.Object3D) { if (brakes(vehicle)) stateOf(vehicle).parking = true; }
export function tickOperation(vehicle: THREE.Object3D, dt: number, occupied: boolean) {
	if (operationOf(vehicle)?.engine !== "manual") return;
	const state = stateOf(vehicle);
	if (!state.engine) return;
	state.alone = occupied ? 0 : state.alone + dt;
	if (state.alone >= UNATTENDED || !canRun(vehicle)) state.engine = false;
}
export function holdsExit(vehicle: THREE.Object3D, speed: number) {
	return !!operationOf(vehicle)?.exitStopped && Math.abs(speed) > EXIT_SPEED && !vehicle.userData.vehicleToppled && !isMotorbikeBroken(vehicle.userData.logicProperties);
}

export interface SharedOperation { engine?: boolean; parking?: boolean; doors?: string[] }
export function shareOperation(vehicle: THREE.Object3D, doors: string[]): SharedOperation {
	const { engine, parking } = stateOf(vehicle);
	return { engine, parking, ...(doors.length ? { doors } : {}) };
}
export const validOperation = (value: any): boolean => value === undefined || !!value && typeof value === "object" && !Array.isArray(value) &&
	[value.engine, value.parking].every((v) => v === undefined || typeof v === "boolean") &&
	(value.doors === undefined || Array.isArray(value.doors) && value.doors.length <= 8 && value.doors.every((id: unknown) => typeof id === "string" && id.length <= 40));
export function receiveOperation(vehicle: THREE.Object3D, value: SharedOperation | undefined) {
	if (!value || !operationOf(vehicle)) return;
	const state = stateOf(vehicle);
	if (value.engine !== undefined) { if (value.engine !== state.engine) state.alone = 0; state.engine = value.engine; }
	if (value.parking !== undefined) state.parking = value.parking;
}

export type VehicleStatus = "parked" | "occupied" | "running" | "off" | "damaged" | "disabled" | "destroyed";
/** Read from what already exists; nothing here is stored. */
export function vehicleStatus(vehicle: THREE.Object3D): VehicleStatus {
	const props = vehicle.userData.logicProperties ?? {}, u = vehicle.userData;
	if (isMotorbikeBroken(props)) return !vehicle.visible || u.invisible ? "destroyed" : "disabled";
	if (engineOn(vehicle)) return props.durabilityEnabled && props.durability < props.maxDurability * 0.35 ? "damaged" : "running";
	const occupied = !!(u.vehicleDriver || u.vehiclePassenger || u.vehiclePassenger2 || u.vehiclePassenger3);
	if (occupied) return u.vehicleDriver && operationOf(vehicle)?.engine === "manual" ? "off" : "occupied";
	return "parked";
}
/** The one thing that keeps it from moving, for the instruments. */
export function operationNotice(vehicle: THREE.Object3D, keys: { engine: string; parking: string }): string {
	if (!canRun(vehicle)) return "";
	return !engineAllows(vehicle) ? `MOTOR APAGADO · ${keys.engine}` : parked(vehicle) ? `FRENO PUESTO · ${keys.parking}` : "";
}
