import * as THREE from 'three';
import type { VehicleCraft, VehicleHandling } from '../../../server/shared/vehicleContract';

/** Height of the water over a place, or null where there is none. */
export type WaterQuery = (x: number, y: number, z: number) => number | null;
export interface CraftInput {
  /** Someone at the controls, with fuel and not broken. */
  engine: boolean;
  /** +1 ahead (nose down in the air), −1 back. */
  throttle: number;
  /** +1 left. */
  steering: number;
  /** +1 up or more power, −1 down or less. */
  lift: number;
  brake: number;
}
export interface CraftState {
  /** 0–1. Rotor speed of a helicopter, throttle lever of a plane, push of a boat. */
  power: number;
  /** 0–1: how much of the hull is in the water. */
  wet: number;
  /** The propeller of a boat reaches the water. */
  driving: boolean;
  /** The wings are not holding it. */
  stalled: boolean;
  /** Down on its skids and left there: a bounce does not start the flight again. */
  landed: boolean;
}
export const newCraftState = (): CraftState => ({ power: 0, wet: 0, driving: false, stalled: false, landed: true });
/** The body being moved. Vectors are changed in place. */
export interface CraftBody {
  velocity: THREE.Vector3; angular: THREE.Vector3; rotation: THREE.Quaternion; position: THREE.Vector3; com: THREE.Vector3;
  up: THREE.Vector3; forward: THREE.Vector3; mass: number; grounded: boolean;
  chassis: THREE.Vector3; half: THREE.Vector3; scale: THREE.Vector3;
  /** Impulse at an arm from the centre of mass. */
  push(impulse: THREE.Vector3, arm: THREE.Vector3): void;
}
export interface CraftLimits { maxSpeed: number; reverseSpeed: number; acceleration: number; braking: number; gravity: number }

const RAD = Math.PI / 180, clamp = THREE.MathUtils.clamp;
const right = new THREE.Vector3(), flat = new THREE.Vector3(), side = new THREE.Vector3(), want = new THREE.Vector3(), axis = new THREE.Vector3(), point = new THREE.Vector3(), arm = new THREE.Vector3(), force = new THREE.Vector3(), spin = new THREE.Vector3();
/** Moves the turning speed around `around` towards `target`. */
const steer = (angular: THREE.Vector3, around: THREE.Vector3, target: number, rate: number, dt: number) => angular.addScaledVector(around, (target - angular.dot(around)) * Math.min(1, rate * dt));

/**
 * What holds and pushes a craft during one fixed step, as accelerations and impulses on the same body that wheels move.
 * Contacts, crashes, landing gear and sleep are not here: every family shares those.
 */
export function applyCraft(craft: VehicleCraft, b: CraftBody, s: CraftState, input: CraftInput, h: VehicleHandling, limits: CraftLimits, level: THREE.Vector3, water: WaterQuery, dt: number) {
  right.crossVectors(b.forward, b.up);
  if (craft.kind === 'rotor') rotor(craft, b, s, input, h, limits, level, dt);
  else if (craft.kind === 'hull') hull(craft, b, s, input, h, limits, level, water, dt);
  else wing(craft, b, s, input, h, limits, level, dt);
}

type Of<K extends VehicleCraft['kind']> = Extract<VehicleCraft, { kind: K }>;
/** Thrust along the mast only: to go anywhere it has to lean, and to stop it has to lean the other way. */
function rotor(c: Of<'rotor'>, b: CraftBody, s: CraftState, i: CraftInput, h: VehicleHandling, l: CraftLimits, level: THREE.Vector3, dt: number) {
  s.power = clamp(s.power + (i.engine ? dt / 1.6 : -dt / 4), 0, 1);
  const pull = s.power * s.power, g = l.gravity, tilt = c.tilt * RAD, rising = b.velocity.dot(level);
  flat.copy(b.forward).projectOnPlane(level);
  if (flat.lengthSq() < 0.01) flat.copy(b.up).projectOnPlane(level).negate();
  side.crossVectors(flat.normalize(), level);
  const ahead = b.velocity.dot(flat), across = b.velocity.dot(side), drag = 0.5 * g * Math.tan(tilt) / l.maxSpeed;
  const wanted = i.engine ? i.throttle * (i.throttle < 0 ? l.reverseSpeed : l.maxSpeed) : 0, ease = l.maxSpeed * 0.35, hands = i.throttle ? 1 : h.stability;
  const turning = i.engine ? i.steering * c.turn * RAD : 0;
  // Leaning into the turn is what makes it follow its nose.
  const lean = (value: number) => clamp(value, -tilt, tilt);
  const leanAhead = lean(Math.atan(drag * wanted / g) + clamp((wanted - ahead) / ease, -1, 1) * tilt * hands);
  const leanSide = lean(-ahead * b.angular.dot(level) / g * 0.8 - clamp(across / ease, -1, 1) * tilt * Math.max(0.35, h.stability));
  const free = pull * (b.grounded ? 0.15 : 1);
  want.copy(level).addScaledVector(flat, Math.tan(leanAhead)).addScaledVector(side, Math.tan(leanSide)).normalize();
  axis.crossVectors(b.up, want);
  const stiff = c.response * 0.9;
  b.angular.addScaledVector(axis, stiff * stiff * free * dt);
  spin.copy(b.angular).addScaledVector(b.up, -b.angular.dot(b.up));
  b.angular.addScaledVector(spin, -Math.min(1, 1.8 * stiff * free * dt));
  steer(b.angular, b.up, turning, c.response * pull * (b.grounded ? 0.3 : 1), dt);
  const climb = i.engine ? i.lift * c.climb * (i.lift < 0 ? 0.8 : 1) : -c.climb, held = s.landed = i.lift <= 0 && rising > -3 && (b.grounded || s.landed);
  const lift = held ? g * 0.35 : clamp(g + (climb - rising) * 3.5, 0, g * 2.2) / Math.max(0.55, b.up.dot(level));
  b.velocity.addScaledVector(b.up, lift * pull * dt);
  // With the engine off the air still turns the blades: it falls, but not like a stone.
  if (rising < 0) b.velocity.addScaledVector(level, Math.min(g * 1.4, g * (rising / 9) ** 2) * (1 - pull) * Math.max(0, b.up.dot(level)) * dt);
  b.velocity.addScaledVector(flat, -ahead * drag * dt).addScaledVector(side, -across * drag * dt);
}

/** Six columns of water under the hull, an engine that only pushes while it is under water, and a keel. */
const FLOATS: readonly [number, number][] = [[-0.45, -0.85], [0.45, -0.85], [-0.85, 0], [0.85, 0], [-0.8, 0.85], [0.8, 0.85]];
function hull(c: Of<'hull'>, b: CraftBody, s: CraftState, i: CraftInput, h: VehicleHandling, l: CraftLimits, level: THREE.Vector3, water: WaterQuery, dt: number) {
  const g = l.gravity, share = b.mass / FLOATS.length, draft = c.draft * b.scale.y, deepest = b.half.y * 2 + draft;
  const damping = 1.1 * Math.sqrt(g / draft) * share;
  let wet = 0;
  for (const [x, z] of FLOATS) {
    point.set(b.chassis.x + x * b.half.x, b.chassis.y - b.half.y, b.chassis.z + z * b.half.z).applyQuaternion(b.rotation).add(b.position);
    const surface = water(point.x, point.y, point.z);
    if (surface === null || surface <= point.y) continue;
    const depth = Math.min(deepest, surface - point.y), full = Math.min(1, depth / draft);
    wet += full / FLOATS.length;
    arm.copy(point).sub(b.com);
    const sinking = -axis.copy(b.angular).cross(arm).add(b.velocity).dot(level);
    b.push(force.copy(level).multiplyScalar(clamp(share * g * depth / draft + damping * sinking * full, 0, share * g * 4) * dt), arm);
  }
  s.wet = wet;
  point.fromArray(c.propeller).multiply(b.scale).applyQuaternion(b.rotation).add(b.position);
  const over = water(point.x, point.y, point.z);
  s.driving = over !== null && over > point.y - 0.05;
  const ahead = b.velocity.dot(b.forward), across = b.velocity.dot(right), share01 = clamp(ahead / l.maxSpeed, 0, 1);
  s.power += ((i.engine ? Math.abs(i.throttle) : 0) - s.power) * Math.min(1, 4 * dt);
  if (i.engine && s.driving && i.throttle) {
    const stopping = i.throttle < 0 && ahead > 0.5, room = i.throttle > 0 ? clamp((l.maxSpeed - ahead) / (l.maxSpeed * 0.12), 0, 1) : stopping ? 1 : clamp(l.reverseSpeed + ahead, 0, 1);
    const push = i.throttle * (stopping ? l.braking : l.acceleration * (i.throttle < 0 ? 0.6 : 1)) * room * b.mass * dt, angle = i.steering * c.turn * RAD;
    b.push(force.copy(b.forward).multiplyScalar(Math.cos(angle)).addScaledVector(right, Math.sin(angle)).multiplyScalar(push), arm.copy(point).sub(b.com));
  }
  if (!wet) return;
  // The engine leg is also a rudder while there is water running past it.
  b.angular.addScaledVector(b.up, i.steering * c.turn * RAD * clamp(ahead, -4, 10) * 0.35 * wet * dt);
  steer(b.angular, b.up, 0, (1.8 + 1.2 * h.stability + 0.12 * Math.abs(ahead)) * wet, dt);
  b.velocity.addScaledVector(right, -clamp(across * (0.6 + 5 * c.keel), -g * 1.5, g * 1.5) * wet * dt);
  b.velocity.addScaledVector(b.forward, -ahead * (i.throttle > 0 && i.engine ? 0.05 : 0.45) * wet * dt);
  b.velocity.addScaledVector(level, c.trim * 0.4 * g * share01 * share01 * wet * dt);
  // Bow up with speed, into the turn, and never upside down for long.
  b.angular.addScaledVector(right, c.trim * 13 * share01 * wet * dt).addScaledVector(b.forward, -clamp(b.angular.dot(b.up) * ahead / g, -0.6, 0.6) * 30 * wet * dt);
  const calm = Math.min(1, (1.2 + 2.6 * h.stability) * wet * dt);
  spin.copy(b.angular).addScaledVector(b.up, -b.angular.dot(b.up));
  b.angular.addScaledVector(spin, -calm);
  if (b.up.dot(level) < 0.35) { axis.crossVectors(b.up, level); if (axis.lengthSq() < 0.02) axis.copy(b.forward); b.angular.addScaledVector(axis.normalize(), 26 * dt); }
}

/** Degrees of wing against the air where it lets go. */
const STALL_ANGLE = 15 * RAD, INCIDENCE = 3 * RAD;
/** Lift grows with the square of the speed and with the angle of the wing, until the wing lets go. There is no way to hang in the air. */
function wing(c: Of<'wing'>, b: CraftBody, s: CraftState, i: CraftInput, h: VehicleHandling, l: CraftLimits, level: THREE.Vector3, dt: number) {
  const g = l.gravity;
  s.power = clamp(s.power + (i.engine ? (i.lift > 0 ? 0.7 : i.lift < 0 ? -0.9 : 0) : -1) * dt, 0, 1);
  const ahead = b.velocity.dot(b.forward), rise = b.velocity.dot(b.up), across = b.velocity.dot(right), speed = b.velocity.length();
  const q = Math.max(0, ahead) ** 2 / (c.stall * c.stall), angle = Math.atan2(-rise, Math.max(ahead, 1)) + INCIDENCE, bite = angle / STALL_ANGLE;
  const hold = Math.abs(bite) <= 1 ? bite : Math.sign(bite) * Math.max(0.35, 1 - (Math.abs(bite) - 1) * 0.9), lift = clamp(g * q * hold, -2.5 * g, 4.5 * g);
  s.stalled = !b.grounded && (q < 0.95 || Math.abs(bite) > 1);
  // Never enough engine to hang from the propeller.
  b.velocity.addScaledVector(b.forward, s.power * Math.min(l.acceleration, g * 0.75) * dt);
  if (speed > 0.5) {
    want.copy(b.velocity).divideScalar(speed);
    b.velocity.addScaledVector(axis.crossVectors(right, want).normalize(), lift * dt);
    b.velocity.addScaledVector(want, -Math.min(speed, (Math.min(l.acceleration, g * 0.75) * (speed / l.maxSpeed) ** 2 + 0.05 * Math.abs(lift) + (s.stalled ? 1.5 : 0) + (i.engine && i.lift < 0 && !b.grounded ? l.braking * 0.25 * clamp((ahead / c.stall - 1.3) / 0.5, 0, 1) : 0)) * dt));
    b.velocity.addScaledVector(right, -across * Math.min(6, 0.8 * q) * Math.min(1, dt));
  }
  const reach = clamp(q, 0, 1), assist = h.stability;
  if (reach < 0.02) return;
  const bank = Math.asin(clamp(right.dot(level), -1, 1)), upright = b.up.dot(level) > 0;
  let pitch = -i.throttle * c.pitch * RAD, roll = i.steering * c.roll * RAD;
  // With the stick free it flies level; without speed for that it glides down instead of hanging until it falls.
  const spare = clamp((ahead / c.stall - 1.15) / 0.4, 0, 1);
  if (!i.throttle && !b.grounded) pitch = clamp((-(1 - spare) * 5 - b.velocity.dot(level)) * 0.07, -0.6, 0.6) * assist * (upright ? 1 : -1);
  if (!i.steering) roll = -(upright ? bank : Math.sign(bank || 1) * (Math.PI - Math.abs(bank))) * 2.2 * assist;
  // Help that keeps the wing from letting go, for those who want it.
  if (pitch > 0) pitch *= 1 - assist * clamp((bite - 0.55) / 0.3, 0, 1);
  // An easy plane climbs and turns, but does not end up on its back by holding a key.
  if (upright && !b.grounded) {
    const tame = clamp((assist - 0.4) / 0.4, 0, 1), nose = Math.asin(clamp(b.forward.dot(level), -1, 1));
    if (pitch > 0) pitch = THREE.MathUtils.lerp(pitch, Math.min(pitch, ((spare * 24 - 4) * RAD - nose) * 2.5), tame);
    else if (nose < 0) pitch *= 1 - tame * clamp((-nose - 25 * RAD) / (15 * RAD), 0, 1);
    if (roll * bank > 0) roll *= 1 - tame * clamp((Math.abs(bank) - 45 * RAD) / (15 * RAD), 0, 1);
  }
  const rate = 6 * reach;
  steer(b.angular, right, pitch, rate, dt);
  if (!b.grounded) steer(b.angular, b.forward, -roll, rate, dt);
  // A banked plane turns by itself, and the fin keeps the nose where it is going.
  if (!b.grounded) {
    const turn = upright ? clamp(g * Math.tan(clamp(bank, -1.25, 1.25)) / Math.max(ahead, c.stall * 0.6), -c.yaw * RAD * 3, c.yaw * RAD * 3) : 0;
    b.angular.addScaledVector(level, (turn - b.angular.dot(level)) * Math.min(1, 3 * reach * dt));
    b.angular.addScaledVector(b.up, -across / Math.max(speed, 1) * Math.min(q, 5) * 2 * dt);
    if (s.stalled) b.angular.addScaledVector(right, -(1.4 + 1.6 * (1 - reach)) * Math.max(0, b.forward.dot(level) + 0.45) * dt);
  }
}
