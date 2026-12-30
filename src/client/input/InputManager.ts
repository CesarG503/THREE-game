import { isTextInput } from "./InteractionCoordinator";
import { vehicleComfort } from "../vehicles/vehicleComfort";
import type { InputManagerOptions, InputState } from "../types";

/** A standard gamepad, as driving reads it. */
export interface PadState {
  /** Right trigger minus left trigger, -1 to 1. */ throttle: number;
  /** Left stick, -1 (left) to 1. */ steer: number;
  lookX: number; lookY: number;
  a: boolean; b: boolean; x: boolean; horn: boolean;
  /** Buttons that went down since the last reading. */
  pressed: { exit: boolean; lights: boolean; camera: boolean; gearDown?: boolean; gearUp?: boolean };
}
/** Nothing inside the dead zone, then gentle near the centre. */
export const stickCurve = (value: number) => { const past = (Math.abs(value) - 0.12) / 0.88; return past > 0 ? Math.sign(value) * Math.min(1, past) ** 1.6 : 0; };

export class InputManager {
  private events = new AbortController();
  pointerTarget: EventTarget | null = null;
  keys: InputState;
  isPaused: boolean;
  enabled: boolean;
  options: Required<InputManagerOptions>;
  uiCheckCallback: (() => boolean) | null = null;
  movementCheckCallback: (() => boolean) | null = null;
  actionCheckCallback: (() => boolean) | null = null;
  lastShiftTime: number = 0;
  doubleShiftTapped: boolean = false;
  private pads = new Set<number>();
  private padButtons: boolean[] | null = null;

  constructor(options: InputManagerOptions = {}) {
    this.keys = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      jump: false,
      crouch: false,
      attack: false,
      aim: false,
      run: false
    };

    this.isPaused = false;
    this.options = {
      enabled: options.enabled ?? true,
      pauseEvents: options.pauseEvents ?? true
    };
    this.enabled = this.options.enabled;

    document.addEventListener("keydown", (e) => this.onKeyDown(e), { signal: this.events.signal });
    document.addEventListener("keyup", (e) => this.onKeyUp(e), { signal: this.events.signal });

    document.addEventListener("gamePauseChanged", (e) => {
      if (!this.options.pauseEvents) return;
      const event = e as CustomEvent<{ isPaused: boolean }>;
      this.isPaused = event.detail.isPaused;
      if (this.isPaused) {
        this.reset();
      }
    }, { signal: this.events.signal });

    window.addEventListener("blur", () => this.reset(), { signal: this.events.signal });
    window.addEventListener("gamepadconnected", (e) => this.pads.add((e as GamepadEvent).gamepad.index), { signal: this.events.signal });
    window.addEventListener("gamepaddisconnected", (e) => this.pads.delete((e as GamepadEvent).gamepad.index), { signal: this.events.signal });
    document.addEventListener("mousedown", (e) => {
      if (this.pointerTarget && e.target !== this.pointerTarget) return;
      if (this.isPaused || !this.enabled || isTextInput(e.target) || isTextInput(document.activeElement)) return;
      const isActionBlocked = this.actionCheckCallback ? this.actionCheckCallback() : this.uiCheckCallback?.();
      if (isActionBlocked) return;
      if (e.button === 0) this.keys.attack = true;
      if (e.button === 2) this.keys.aim = true;
    }, { signal: this.events.signal });

    document.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.keys.attack = false;
      if (e.button === 2) this.keys.aim = false;
    }, { signal: this.events.signal });
  }

  dispose() { this.events.abort(); this.reset(); }

  resetMovement() {
    this.keys.forward = false;
    this.keys.backward = false;
    this.keys.left = false;
    this.keys.right = false;
    this.keys.jump = false;
    this.keys.crouch = false;
    if (this.keys.run !== undefined) this.keys.run = false;
    this.keys.turbo = false;
    this.doubleShiftTapped = false;
  }

  reset() {
    this.resetMovement();
    this.keys.attack = false;
    this.keys.aim = false;
  }

  private get pad(): Gamepad | null {
    if (!this.pads.size) return null;
    for (const pad of navigator.getGamepads()) if (pad?.connected && pad.mapping === "standard") return pad;
    return null;
  }

  /** Only asked for while driving. Without a gamepad it does not even look. */
  pollPad(inPreview = false): PadState | null {
    const pad = this.pad;
    const blocked = !!pad && (this.isPaused || !this.enabled || isTextInput(document.activeElement) || !inPreview && !!(this.movementCheckCallback ? this.movementCheckCallback() : this.uiCheckCallback?.()));
    if (!pad || blocked) { this.padButtons = null; return null; }
    const down = pad.buttons.map((button) => button.pressed), before = this.padButtons;
    this.padButtons = down;
    const went = (i: number) => !!before && !!down[i] && !before[i];
    const trigger = (i: number) => { const value = pad.buttons[i]?.value ?? 0; return value > 0.05 ? value : 0; };
    return {
      throttle: trigger(7) - trigger(6), steer: stickCurve(pad.axes[0] ?? 0), lookX: stickCurve(pad.axes[2] ?? 0), lookY: stickCurve(pad.axes[3] ?? 0),
      a: !!down[0], b: !!down[1], x: !!down[2], horn: !!down[10],
      pressed: { exit: went(3), lights: went(12), camera: went(11), gearDown: went(4), gearUp: went(5) }
    };
  }
  /** What is still held when driving starts again is not a new press. */
  dropPad() { this.padButtons = null; }

  rumble(strength: number) {
    const actuator: any = (this.pad as any)?.vibrationActuator;
    actuator?.playEffect?.("dual-rumble", { duration: Math.round(80 + 200 * strength), strongMagnitude: strength, weakMagnitude: strength * 0.6 })?.catch?.(() => {});
  }

  setVirtualInput(input: keyof InputState, pressed: boolean) {
    if (this.isPaused || !this.enabled) {
      this.keys[input] = false;
      return;
    }
    const blocked = input === "attack" || input === "aim"
      ? (this.actionCheckCallback ? this.actionCheckCallback() : this.uiCheckCallback?.())
      : (this.movementCheckCallback ? this.movementCheckCallback() : this.uiCheckCallback?.());
    this.keys[input] = pressed && !blocked;
  }

  onKeyDown(event: KeyboardEvent) {
    if (this.isPaused || !this.enabled || isTextInput(event.target) || isTextInput(document.activeElement)) return;

    const isMovementBlocked = this.movementCheckCallback ? this.movementCheckCallback() : this.uiCheckCallback?.();
    if (isMovementBlocked) return;
    if (event.code === vehicleComfort().turboKey) this.keys.turbo = true;

    switch (event.code) {
      case "KeyW":
        this.keys.forward = true;
        break;
      case "KeyS":
        this.keys.backward = true;
        break;
      case "KeyA":
        this.keys.left = true;
        break;
      case "KeyD":
        this.keys.right = true;
        break;
      case "Space":
        this.keys.jump = true;
        break;
      case "ShiftLeft":
        if (!this.keys.crouch) {
          const now = Date.now();
          if (now - this.lastShiftTime < 300) {
            this.doubleShiftTapped = true;
          }
          this.lastShiftTime = now;
        }
        this.keys.crouch = true;
        break;
    }
  }

  onKeyUp(event: KeyboardEvent) {
    if (event.code === vehicleComfort().turboKey) this.keys.turbo = false;
    switch (event.code) {
      case "KeyW":
        this.keys.forward = false;
        break;
      case "KeyS":
        this.keys.backward = false;
        break;
      case "KeyA":
        this.keys.left = false;
        break;
      case "KeyD":
        this.keys.right = false;
        break;
      case "Space":
        this.keys.jump = false;
        break;
      case "ShiftLeft":
        this.keys.crouch = false;
        break;
    }
  }
}
