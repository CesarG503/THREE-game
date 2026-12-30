import type * as THREE from "three";
import { ENGINES, gearMoment, gearName, GEARED, newGearState, normalizeGearbox, revsShown, stepGearbox, type GearDrive, type GearInput, type GearState, type VehicleGearbox } from "../../../server/shared/vehicleGearbox";
import { vehicleDefinition } from "./vehicleDefinition";

/** `light`: `now` is the moment to change, `late` is on the limiter and `good` that it was done in its moment. */
export interface GearReading { gear: string; revs: number; rpm: number; /** Share of the revs where the red starts. */ red: number; redline: number; light?: "now" | "late" | "good" }
/** The gearbox of every vehicle that has one: each keeps its own gear and revs, whoever drives it. */
export class VehicleGears {
	private states = new WeakMap<THREE.Object3D, GearState>();
	private settings = new WeakMap<object, VehicleGearbox | null>();
	private asked = 0;

	of(vehicle: THREE.Object3D | null): VehicleGearbox | null {
		const raw = vehicle?.userData.logicProperties?.gearbox;
		if (!raw || typeof raw !== "object" || !GEARED.includes(vehicleDefinition(vehicle!)?.controller ?? "motorbike")) return null;
		let box = this.settings.get(raw);
		if (box === undefined) this.settings.set(raw, box = normalizeGearbox(raw));
		return box;
	}
	state(vehicle: THREE.Object3D) {
		let state = this.states.get(vehicle);
		if (!state) this.states.set(vehicle, state = newGearState());
		return state;
	}
	/** One gear up or down, by hand. False when it changes on its own. */
	ask(vehicle: THREE.Object3D | null, way: 1 | -1): boolean {
		if (this.of(vehicle)?.mode !== "manual") return false;
		this.asked = way; return true;
	}
	/** With whoever drives here. */
	step(vehicle: THREE.Object3D, dt: number, input: GearInput): GearDrive | null {
		const box = this.of(vehicle), shift = this.asked; this.asked = 0;
		return box ? stepGearbox(box, this.state(vehicle), dt, { ...input, shift }) : null;
	}
	/** What somebody else drives: only its speed arrives, and the gear that goes with it is worked out here. */
	follow(vehicle: THREE.Object3D, dt: number, speed: number, maxSpeed: number, reverseSpeed: number, throttle: number): { gears: GearState; box: VehicleGearbox } | undefined {
		const box = this.of(vehicle); if (!box) return undefined;
		stepGearbox({ ...box, mode: "auto" }, this.state(vehicle), dt, { speed, maxSpeed, reverseSpeed, throttle, grounded: true });
		return { gears: this.state(vehicle), box };
	}
	/** For the instruments. */
	read(vehicle: THREE.Object3D | null): GearReading | undefined {
		const box = this.of(vehicle); if (!box) return undefined;
		const state = this.state(vehicle!), { gear, revs } = state, moment = gearMoment(box, state);
		return { gear: gearName(gear), revs, rpm: revsShown(box, revs), red: ENGINES[box.engine].red, redline: box.redline, light: moment ?? (state.shove > 0 ? "good" : undefined) };
	}
	forget(vehicle: THREE.Object3D) { this.states.delete(vehicle); }
}
