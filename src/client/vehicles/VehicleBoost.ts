import type * as THREE from 'three';
import { newTurboState, normalizeTurbo, stepTurbo, type TurboState, type VehicleTurbo } from '../../../server/shared/vehicleGameplay';

/** The boost of every vehicle: each one keeps its own reserve, whoever drives it. */
export class VehicleBoost {
  private states = new WeakMap<THREE.Object3D, TurboState & { push: number }>();
  private settings = new WeakMap<object, VehicleTurbo | null>();

  of(vehicle: THREE.Object3D | null): VehicleTurbo | null {
    const raw = vehicle?.userData.logicProperties?.turbo;
    if (!raw || typeof raw !== 'object') return null;
    let turbo = this.settings.get(raw);
    if (turbo === undefined) this.settings.set(raw, turbo = normalizeTurbo(raw));
    return turbo;
  }
  state(vehicle: THREE.Object3D) {
    let state = this.states.get(vehicle);
    if (!state) this.states.set(vehicle, state = { ...newTurboState(), push: 0 });
    return state;
  }
  /** What it adds now, already eased: it comes in over a third of a second and leaves the same way. */
  step(vehicle: THREE.Object3D, dt: number, input: Parameters<typeof stepTurbo>[3]): { power: number; speed: number; burn: number } | null {
    const turbo = this.of(vehicle); if (!turbo) return null;
    const state = this.state(vehicle), wanted = stepTurbo(turbo, state, dt, input);
    state.push += Math.max(-dt / 0.35, Math.min(dt / 0.3, wanted - state.push));
    // Without fuel, or broken, nothing pushes: only the speed it had is let go little by little.
    return state.push > 0 ? { power: input.able ? turbo.power * state.push : 0, speed: turbo.speed * state.push, burn: turbo.mode === 'fuel' && state.active ? turbo.burn : 0 } : null;
  }
  /** Fills by itself with nobody at the controls. */
  idle(vehicle: THREE.Object3D, dt: number) { if (this.of(vehicle)) { this.step(vehicle, dt, { key: false, speed: 0, grounded: true, able: false, fuel: 0 }); this.state(vehicle).active = false; } }
  /** A pad or a recharge zone. Only what the vehicle says it takes. */
  charge(vehicle: THREE.Object3D, share: number) { const turbo = this.of(vehicle); if (turbo?.mode !== 'pads' || !(share > 0)) return false; const state = this.state(vehicle); state.reserve = Math.min(1, state.reserve + share); return true; }
  refill(vehicle: THREE.Object3D) { this.states.delete(vehicle); }

  /** For the others in the room. */
  share(vehicle: THREE.Object3D) { if (!this.of(vehicle)) return undefined; const { reserve, active } = this.state(vehicle); return { reserve: Math.round(reserve * 100) / 100, active }; }
  static valid(value: any) { return value === undefined || (value && typeof value === 'object' && typeof value.active === 'boolean' && typeof value.reserve === 'number' && value.reserve >= 0 && value.reserve <= 1); }
  /** What another player says is left. It never fills faster than its creator allowed: a reserve that comes back too soon is cut here. */
  receive(vehicle: THREE.Object3D, value: { reserve: number; active: boolean } | undefined, dt: number) {
    const turbo = this.of(vehicle); if (!turbo || !value) return;
    const state = this.state(vehicle), most = turbo.mode === 'pads' ? 1 : state.reserve + (turbo.mode === 'recharge' ? dt / turbo.recharge : 0) + 0.02;
    state.reserve = Math.min(value.reserve, most); state.active = value.active && (turbo.mode === 'fuel' || value.reserve > 0); state.push = state.active ? 1 : 0;
  }
}
