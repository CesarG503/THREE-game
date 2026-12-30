import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import { ROLL_MS, DEFENSE_MS, RUN_MS, strike, type BladeCue } from "../../../../../server/shared/sword";
import type { EmotePose } from "../../emotes/EmotePose";
import { easeFactor } from "./AnimationSystem";

export type SwordMotion = { cue: BladeCue; age: number };
export type Contact = "wall" | "vault" | "climb" | "crawl";
export interface MotionInput {
  position: Vector3;
  rotation: number;
  orientation?: Quaternion;
  pitch: number;
  grounded: boolean;
  vertical: number;
  moving: boolean;
  running: boolean;
  crouch: boolean;
  attacking: boolean;
  contact?: Contact;
  sword: boolean;
  action?: SwordMotion;
  jump?: number;
}
const { smoothstep: smooth, clamp, lerp } = MathUtils;
const tau = Math.PI * 2;
type Angles = { x: number; y: number; z: number };
const angles = (): Angles => ({ x: 0, y: 0, z: 0 });
const joints = () => ({
  body: angles(),
  torso: angles(),
  head: angles(),
  armR: angles(),
  armL: angles(),
  legR: angles(),
  legL: angles(),
});
export type MotionFrame = EmotePose & {
  joints: ReturnType<typeof joints>;
  grip: Angles;
  carry: number;
  lift: number;
  shift: number;
  sword: boolean;
  bends: { kneeR: number; kneeL: number; elbowR: number; elbowL: number };
};
function set(a: Angles, x: number, y: number, z: number) {
  a.x = x;
  a.y = y;
  a.z = z;
}
function mix(a: Angles, w: number, x: number, y: number, z: number) {
  a.x += w * (x - a.x);
  a.y += w * (y - a.y);
  a.z += w * (z - a.z);
}

// All angles are in the block rig's frame (+Z forward, -X to the right).
// One instance per actor. Animation never moves the physics capsule.
export class ActionMotion {
  readonly frame: MotionFrame = {
    joints: joints(),
    grip: angles(),
    carry: 0,
    lift: 0,
    shift: 0,
    sword: false,
    bends: { kneeR: 0, kneeL: 0, elbowR: 0, elbowL: 0 },
  };
  private previous = new Vector3();
  private local = new Vector3();
  private inverse = new Quaternion();
  private euler = new Euler();
  private spin = new Quaternion();
  private axis = new Vector3();
  private initialized = false;
  private yaw = 0;
  private phase = 0;
  private time = 0;
  private speed = 0;
  private forward = 0;
  private lateral = 0;
  private move = 0;
  private run = 0;
  private lean = 0;
  private bank = 0;
  private crouch = 0;
  private crawl = 0;
  private climb = 0;
  private wall = 0;
  private vault = 0;
  private air = 0;
  private fall = 0;
  private landing = 0;
  private sword = 0;
  private punch = 0;
  private airTime = 0;
  private jump = 0;
  private jumpWeight = 0;
  private lead = 0;
  private tuck = 0;
  private reach = 0;
  private grounded = true;
  reset() {
    this.initialized = false;
  }

  // Camera-directed walk. Never infer speed from a teleport, render delta
  // or the previous death pose. Both feet settle by the last frame.
  walk(progress: number, distance: number, sword: boolean): MotionFrame {
    this.reset();
    const pose = this.frame,
      j = pose.joints,
      bends = pose.bends;
    const steps = Math.max(1, Math.round(distance / 0.54));
    const phase = Math.PI * steps * progress;
    const weight = smooth(distance, 0.08, 0.55) * smooth(progress, 0, 0.08) * (1 - smooth(progress, 0.9, 1));
    const stride = Math.sin(phase) * weight;
    const swing = Math.cos(phase) * weight;
    const hip = 0.14 * stride;
    pose.sword = sword;
    pose.carry = 0;
    pose.shift = 0.044 * swing;
    pose.lift = -0.025 + 0.027 * (swing * swing - stride * stride);
    set(j.body, 0, hip, 0);
    set(j.torso, 0.06 + 0.04 * weight, -1.6 * hip, 0.038 * swing);
    set(j.head, -0.12 + 0.12 * smooth(progress, 0, 0.38), 0.6 * hip, -0.025 * swing);
    set(j.armR, -0.1 + (sword ? 0.24 : 0.45) * stride, 0.06, sword ? -0.28 : -0.14);
    set(j.armL, -0.09 - 0.46 * stride, -0.03, 0.14);
    bends.elbowR = sword ? 0.42 : 0.22;
    bends.elbowL = 0.24 + 0.12 * stride;
    set(pose.grip, 0.38, -0.6, -0.11);
    for (const side of [1, -1]) {
      const lift = Math.max(0, side * swing);
      const reach = side * stride * Math.min(0.29, (0.5 * distance) / steps);
      const h = 0.636 + pose.lift - 0.105 * lift * lift;
      const knee = 2 * Math.acos(clamp(Math.hypot(reach, h) / 0.675, 0, 1));
      if (side > 0) bends.kneeR = knee;
      else bends.kneeL = knee;
      set(side > 0 ? j.legR : j.legL, -Math.atan2(reach, h) - 0.5 * knee, 0, -0.035 * side - pose.shift);
    }
    return pose;
  }

  sample(dt: number, s: MotionInput): MotionFrame {
    const p = this.frame,
      j = p.joints,
      b = p.bends;
    const fresh = !this.initialized || dt > 0.25 || this.previous.distanceToSquared(s.position) > 36;
    dt = clamp(dt, 0, 0.1);
    const yaw = s.rotation + Math.PI;
    const d = this.local.copy(s.position).sub(this.previous);
    if (s.orientation) d.applyQuaternion(this.inverse.copy(s.orientation).invert());
    const angle = s.orientation ? 0 : yaw;
    const dx = d.x * Math.cos(angle) - d.z * Math.sin(angle),
      dz = d.x * Math.sin(angle) + d.z * Math.cos(angle);
    this.previous.copy(s.position);
    const turn = fresh || !dt ? 0 : Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) / dt;
    this.yaw = yaw;
    const dist = fresh ? 0 : Math.hypot(dx, dz);
    const speed = dt ? Math.min(40, dist / dt) : 0;
    if (fresh) {
      this.initialized = true;
      this.grounded = s.grounded;
      this.jump = this.lead = this.jumpWeight = this.tuck = this.reach = 0;
      this.airTime =
        this.phase =
        this.landing =
        this.bank =
        this.lean =
        this.air =
        this.fall =
        this.move =
        this.speed =
          0;
      this.forward =
        this.lateral =
        this.crouch =
        this.crawl =
        this.climb =
        this.wall =
        this.vault =
        this.run =
        this.punch =
          0;
      this.sword = +s.sword;
    }
    this.time = (this.time + dt) % 3600;
    const damp = (v: number, target: number, k = 12) => v + (target - v) * easeFactor(k, dt);
    const moving = speed > 0.12;
    this.speed = damp(this.speed, speed, 12);
    this.move = damp(this.move, smooth(this.speed, 0.14, 2.8), 16);
    this.run = damp(this.run, +(s.running && !s.crouch), 9);
    if (moving) {
      this.forward = damp(this.forward, dz / dist, 18);
      this.lateral = damp(this.lateral, dx / dist, 18);
    }
    this.lean = damp(this.lean, clamp((speed - this.speed) * 0.052, -0.32, 0.33), 14);
    this.bank = damp(this.bank, clamp(turn * 0.055, -0.34, 0.34) * this.move, 11);
    this.sword = damp(this.sword, +s.sword, 16);
    this.crouch = damp(this.crouch, +(s.crouch && s.grounded));
    this.crawl = damp(this.crawl, +(s.contact === "crawl" && s.grounded), 10);
    this.climb = damp(this.climb, +(s.contact === "climb"));
    this.wall = damp(this.wall, +(s.contact === "wall" && s.grounded));
    this.vault = damp(this.vault, +(s.contact === "vault"), 17);
    this.punch = damp(this.punch, +(!s.sword && s.attacking), 18);
    // A landing can last only one local frame, or be missed between two
    // snapshots. Blend the lead and shape even if the air layer stays high.
    if (s.jump && s.jump !== this.jump) {
      this.jump = s.jump;
      this.airTime = 0;
      this.landing = Math.max(this.landing, this.fall * 0.85);
    }
    this.jumpWeight = damp(this.jumpWeight, +(!!s.jump && !s.grounded), 22);
    this.lead = damp(this.lead, this.jump % 2 ? 1 : -1, 20);
    this.tuck = damp(this.tuck, +(this.jump % 3 === 2), 20);
    this.reach = damp(this.reach, +(this.jump % 3 === 0), 20);
    if (s.grounded) {
      if (!this.grounded && this.airTime > 0.085) this.landing = clamp(this.airTime * 1.8, 0.38, 1);
      this.airTime = 0;
    } else this.airTime += dt;
    this.grounded = s.grounded;
    this.air = damp(
      this.air,
      +(!s.grounded && s.contact !== "climb" && (s.vertical > 0 || this.airTime > 0.058)),
      16,
    );
    this.fall = damp(this.fall, smooth(-s.vertical, 0, 8), 11);
    this.landing *= Math.exp(-dt * 9);

    // Keep the exact same gait phase across walk/run transitions. Distance
    // drives cadence, with a limit for fast custom roles and network snaps.
    const run = this.run,
      step = this.move,
      crouch = this.crouch,
      low = this.crawl;
    const gait = step * (1 - this.air) * (1 - this.climb);
    const cadence = Math.min(1.95 + run * 0.85, this.speed / (1.8 + run * 1.2));
    this.phase =
      (this.phase +
        dt * tau * (cadence * (1 - 0.35 * low) * (1 - this.air) + this.climb * 1.35 * +s.moving)) %
      tau;
    const wave = Math.sin(this.phase),
      stride = Math.cos(this.phase);
    const breath = Math.sin(2.8 * this.time),
      sway = Math.sin(1.75 * this.time + 0.45);
    const forward = this.forward,
      lateral = this.lateral;
    const brace = this.sword,
      air = this.air,
      vault = this.vault,
      wall = this.wall;
    const bend = 0.025 + 0.044 * brace + 0.19 * crouch + 0.15 * this.landing;
    const hips =
      clamp(lateral * (0.39 + 0.28 * Math.abs(forward)) * gait, -0.62, 0.62) +
      0.115 * wave * gait +
      0.13 * brace * (1 - step) +
      0.025 * sway;
    const bob = (0.018 + run * 0.048) * gait * (1 - 2 * wave * wave);
    p.sword = s.sword;
    p.carry = low;
    p.lift = -bend + bob + 0.007 * breath + 0.035 * air;
    p.shift = (0.034 * stride * gait + 0.012 * sway) * (1 - low);
    set(j.body, 0, hips * (1 - low), 0);
    set(
      j.torso,
      0.035 +
        0.07 * brace +
        0.22 * crouch +
        0.19 * this.landing +
        0.13 * run * gait +
        0.014 * breath +
        (this.lean * forward + 0.085 * forward * gait) +
        0.15 * air +
        0.18 * vault,
      -0.74 * hips - 0.19 * wave * gait - 0.18 * brace,
      -this.bank - 0.11 * lateral * gait - this.lean * lateral + 0.025 * sway,
    );
    set(j.armR, 0.48 * wave * gait - 0.08, 0, -0.115 - 0.035 * breath);
    set(j.armL, -0.48 * wave * gait - 0.08, 0, 0.115 + 0.035 * breath);
    b.elbowR = b.elbowL = 0.14 + gait * (0.22 + 0.65 * run);
    // Plan the two ankle targets in the pelvis frame. For equal segment
    // lengths the half-angle of the knee follows from the hip-tip distance.
    const sin = Math.sin(j.body.y),
      cos = Math.cos(j.body.y);
    for (const sign of [1, -1]) {
      const phase = wave * sign,
        lift = Math.max(0, stride * sign);
      const reach = phase * (0.275 + 0.105 * run) * gait * (1 - 0.52 * crouch);
      // Keep a minimum stance width in strafes instead of crossing the shins.
      const side = (lateral * cos - forward * sin) * reach - p.shift;
      const x = sign * Math.min(0.042, sign * side - (0.027 + 0.056 * brace));
      const z = (forward * cos + lateral * sin) * reach + sign * 0.075 * brace;
      const y = Math.max(0.16, 0.599 + p.lift - lift * lift * gait * (0.125 + run * 0.11));
      const knee = 2 * Math.acos(clamp(Math.hypot(x, y, z) / 0.675, 0.29, 1));
      const leg = sign === 1 ? j.legR : j.legL;
      set(leg, -Math.atan2(z, y) - knee * 0.5, 0, Math.atan2(x, y));
      const lead = sign === 1;
      mix(leg, air, lead ? -1.19 + 0.54 * this.fall : -0.25 - 0.32 * this.fall, 0, -sign * 0.18);
      mix(leg, vault, lead ? -1.84 : -0.6, sign * 0.24, -sign * 0.42);
      mix(leg, this.climb, -0.62 - 0.64 * phase, 0, -sign * 0.18);
      mix(leg, low, 1.24 - 0.19 * phase, sign * 0.18, -sign * 0.33);
      const amount = lerp(
        lerp(lerp(knee, lead ? 1.12 : 1.4, air), 1.31 + 0.58 * phase, this.climb),
        0.36 + 0.24 * phase,
        low,
      );
      if (lead) b.kneeR = amount;
      else b.kneeL = amount;
    }
    mix(j.armR, air, -0.77 + 0.62 * this.fall, 0.1, -0.56 - 0.65 * this.fall);
    mix(j.armL, air, 0.2 - 0.56 * this.fall, 0, 0.7 + 0.5 * this.fall);
    mix(j.armR, this.climb, -2.15 + 0.67 * wave, 0, -0.25);
    mix(j.armL, this.climb, -2.15 - 0.67 * wave, 0, 0.25);
    mix(j.armR, low, -0.18 + 0.38 * wave, 0, -0.37);
    mix(j.armL, low, -0.18 - 0.38 * wave, 0, 0.37);
    mix(j.torso, low, 1.28 + 0.037 * stride, 0.14 * wave, 0.1 * stride);
    p.lift = lerp(p.lift, -0.34 + 0.016 * stride, low);
    mix(j.armL, vault, 0.3, -0.23, 0.56);
    mix(j.armR, wall * (1 - brace), -1.06, 0.18, -0.36);
    j.torso.x -= 0.17 * wall;
    mix(j.armR, this.punch, -1.34 + 0.51 * Math.sin(this.time * 18), 0.23, -0.1);
    const ready = brace * (1 - this.climb);
    mix(
      j.armR,
      ready,
      -0.44 + 0.087 * wave * gait + 0.02 * breath + 0.48 * run * gait + 0.33 * low,
      0.18,
      -0.31 - 0.19 * run * gait,
    );
    mix(j.armL, ready * (1 - Math.max(low, wall, air, vault)), -0.22 - 0.56 * wave * gait, -0.2, 0.25);
    b.elbowR = lerp(b.elbowR, 0.7 + 0.04 * breath - 0.31 * run * gait, ready);
    b.elbowL = lerp(b.elbowL, 0.51 + 0.48 * run * gait, ready);
    set(p.grip, 0.25 + 0.06 * breath, -0.66 - 0.39 * run * gait, 0.09 * stride * gait);
    mix(p.grip, low, -1.23, -0.71, 0);
    mix(j.armL, wall, -0.42, -0.11, 0.28);
    b.elbowL = lerp(b.elbowL, 1.22, wall);
    if (this.jumpWeight > 0.001) this.movingJump();
    if (s.sword && s.action) this.combat(s.action, s.rotation);
    // Counter-rotate the neck after torso twists so strafing and backing
    // away leave the gaze on the reticle, even during an upper-body attack.
    const pitch = clamp(s.pitch || 0, -1.05, 1.05);
    this.euler.set(j.torso.x, j.torso.y, j.torso.z);
    this.inverse.setFromEuler(this.euler).invert();
    this.inverse.multiply(this.spin.setFromAxisAngle(Y, -j.body.y));
    this.euler.set(-pitch, 0, 0.18 * j.torso.z, "XYZ");
    this.euler.setFromQuaternion(this.inverse.multiply(this.spin.setFromEuler(this.euler)), "XYZ");
    set(
      j.head,
      clamp(this.euler.x, -1.18, 1.08),
      clamp(this.euler.y, -1.25, 1.25),
      clamp(this.euler.z, -0.52, 0.52),
    );
    if (s.action?.cue.roll && s.action.age < ROLL_MS) {
      const t = s.action.age / ROLL_MS;
      mix(j.head, smooth(t, 0.08, 0.22) * (1 - smooth(t, 0.8, 1)), 0.44, 0, 0);
    }
    return p;
  }

  // Three silhouettes, mirrored on alternate launches. Drive the recovery
  // from actual descent so changing gravity or jump force keeps the timing.
  private movingJump() {
    const p = this.frame,
      j = p.joints,
      b = p.bends;
    const weight = this.jumpWeight * this.air * (1 - this.climb) * (1 - this.vault) * (1 - this.crawl);
    const lead = this.lead,
      tuck = this.tuck,
      reach = this.reach;
    const side = this.lateral,
      ahead = this.forward;
    const extend = this.fall,
      drive = 1 - extend;
    const spring = smooth(this.airTime, 0, 0.17);
    const twist = (0.21 + 0.13 * reach - 0.1 * tuck) * lead * (1 - 0.6 * extend);
    j.body.y += weight * (twist + 0.34 * side);
    j.torso.y -= weight * (twist * 1.55 + 0.2 * side);
    j.torso.x += weight * (0.19 * (ahead - 1) + 0.27 * tuck - 0.11 * reach) * drive;
    j.torso.z -= weight * (0.25 * side + 0.08 * lead * drive);
    p.shift += weight * 0.055 * side;
    p.lift += weight * (0.04 * reach - 0.055 * tuck) * spring;

    for (const sign of [1, -1]) {
      const front = 0.5 + 0.5 * lead * sign;
      const leg = sign > 0 ? j.legR : j.legL;
      const rise = lerp(0.05 - 0.25 * reach + 0.87 * tuck, 1.22 + 0.29 * tuck + 0.22 * reach, front);
      const knee = lerp(1.55 + 0.33 * tuck, 0.98 - 0.46 * reach + 0.7 * tuck, front);
      const drop = -0.37 - 0.33 * (1 - front);
      // Separate the feet in the travel direction without crossing the shins.
      const spread = 0.12 + 0.18 * tuck + Math.max(0, -sign * side) * (0.45 + 0.27 * reach);
      mix(
        leg,
        weight,
        lerp(-rise * spring - 0.27 * (1 - spring) + 0.25 * (1 - ahead), drop, extend),
        -0.2 * side - sign * 0.15 * tuck,
        -sign * spread * (1 - 0.54 * extend),
      );
      const bend = lerp(knee, 0.42 + 0.42 * (1 - front), extend);
      if (sign > 0) b.kneeR = lerp(b.kneeR, bend, weight);
      else b.kneeL = lerp(b.kneeL, bend, weight);

      // Counter-swing the free arm. The blade keeps its own grip and attack
      // layer, so a mid-air cut or guard remains readable.
      const arm = sign > 0 ? j.armR : j.armL;
      const free = sign > 0 ? 1 - this.sword : 1;
      const swing = lerp(-1.14 - 0.65 * reach + 0.48 * tuck, 0.62 - 0.45 * tuck, front);
      const balance = 0.44 + 0.56 * Math.abs(side) + 0.16 * reach;
      mix(arm, weight * free, lerp(swing, -0.27, extend), -0.13 * side, -sign * lerp(balance, 1.09, extend));
      const elbow = lerp(1.1 - 0.44 * front + 0.31 * tuck, 0.34, extend);
      if (sign > 0) b.elbowR = lerp(b.elbowR, elbow, weight * free);
      else b.elbowL = lerp(b.elbowL, elbow, weight * free);
    }
    const blade = this.sword * weight;
    mix(j.armR, blade, -0.43 + 0.43 * lead * drive, 0.1, -0.57 - 0.19 * reach);
    p.grip.y -= blade * (0.26 + 0.36 * reach);
  }

  private combat({ cue, age }: SwordMotion, rotation: number) {
    const p = this.frame,
      j = p.joints,
      b = p.bends;
    const ms = Math.max(age, 0),
      move = cue.move;
    if (move === "dash") {
      const run = smooth(ms, 0, 130) * (1 - smooth(ms, RUN_MS - 230, RUN_MS));
      j.torso.x += 0.135 * run;
      if (!cue.roll || ms >= ROLL_MS) return;
      const t = ms / ROLL_MS;
      const squat = smooth(t, 0, 0.15) * (1 - smooth(t, 0.15, 0.33));
      const fold = smooth(t, 0.11, 0.34) * (1 - smooth(t, 0.68, 1));
      const turn = smooth(t, 0.17, 0.86) * tau;
      const recover = smooth(t, 0.7, 0.86) * (1 - smooth(t, 0.86, 1));
      // Axis follows the actual dash in character space, not the look axis.
      this.axis
        .set(cue.dz, 0, -cue.dx)
        .applyAxisAngle(Y, -rotation - Math.PI)
        .normalize();
      this.spin.setFromAxisAngle(this.axis, turn);
      this.euler.set(0, j.body.y * (1 - fold), 0);
      this.spin.multiply(this.inverse.setFromEuler(this.euler));
      this.euler.setFromQuaternion(this.spin);
      set(j.body, this.euler.x, this.euler.y, this.euler.z);
      p.lift = lerp(p.lift, -0.16, squat + recover);
      p.lift = lerp(p.lift, -0.21 + 0.17 * Math.sin(turn * 0.5), fold);
      const tuck = Math.max(fold, squat * 0.51, recover * 0.46);
      mix(j.legR, tuck, -1.74, 0.13, -0.23);
      mix(j.legL, tuck, -1.4, -0.14, 0.22);
      b.kneeR = lerp(b.kneeR, 1.94, tuck);
      b.kneeL = lerp(b.kneeL, 1.8, tuck);
      mix(j.torso, tuck, 0.64, 0.08, 0);
      mix(j.armR, tuck, -0.98, 0.28, -0.42);
      mix(j.armL, tuck, -1.11, -0.34, 0.31);
      b.elbowL = lerp(b.elbowL, 1.23, tuck);
      p.carry = Math.max(p.carry, smooth(t, 0.06, 0.25) * (1 - smooth(t, 0.72, 1)));
      return;
    }
    if (cue.art && cue.art.kind !== "flying") {
      const wave = cue.art.kind === "wave";
      const end = cue.art.kind === "wave" ? cue.art.o.jump : cue.art.o.aim + cue.art.o.travel;
      const raise = smooth(ms, 0, 175) * (1 - smooth(ms, end - 145, end + 20));
      const hit = smooth(ms, end - 135, end) * (1 - smooth(ms, end + 40, end + 295));
      mix(j.armR, raise, -2.82, .42, -.52);
      mix(j.armL, raise, -1.23, -.48, .91);
      mix(j.armR, hit, -.98, -.55, .38);
      mix(j.armL, hit, -.61, -.1, .49);
      mix(j.torso, raise, -.16, .64, -.16);
      mix(j.torso, hit, wave ? .8 : .32, -.52, .12);
      mix(j.legR, raise, -1.04, .22, -.3);
      mix(j.legL, raise, .23, -.18, .17);
      b.kneeR = lerp(b.kneeR, 1.54, raise);
      b.kneeL = lerp(b.kneeL, .93, raise);
      if (wave) {
        p.lift -= .16 * hit;
        b.kneeL += .55 * hit;
        b.kneeR += .55 * hit;
      }
      mix(p.grip, raise, .33, .11, .38);
      mix(p.grip, hit, 1.32, -.39, -.25);
      return;
    }
    if(move==="vortex" || move==="descent"){
      const weight=smooth(ms,0,310);
      mix(j.armR,weight,-2.7,.1,-.36);
      mix(j.armL,weight,-1.95,-.49,.79);
      mix(j.torso,weight,-.23,.15,.06);
      mix(j.legL,weight,-.66,.18,.1);
      mix(j.legR,weight,.18,-.08,-.28);
      b.kneeL=lerp(b.kneeL,.83,weight);b.kneeR=lerp(b.kneeR,.43,weight);
      mix(p.grip,weight,.2,.06,.37);return
    }
    if (move === "guard" || move === "barrage") {
      const block =
        move === "guard"
          ? smooth(ms, 0, 150) * (1 - smooth(ms, DEFENSE_MS - 180, DEFENSE_MS))
          : 1 - smooth(ms, 0, 176);
      const cast = move === "barrage" ? smooth(ms, 0, 174) * (1 - smooth(ms, 1030, 1410)) : 0;
      const pulse = cast * Math.sin((ms * Math.PI) / 60);
      mix(j.armR, block, -1.04, 0.66, -0.52);
      mix(j.armL, block, -1.06, -0.81, 0.31);
      b.elbowR = lerp(b.elbowR, 0.68, block);
      b.elbowL = lerp(b.elbowL, 0.65, block);
      mix(p.grip, block, 0.62, 0.03, 0.65);
      mix(j.armR, cast, -1.18 + 0.073 * pulse, 0.09, -0.29);
      mix(j.armL, cast, -0.46, 0.18, 0.91);
      b.elbowR = lerp(b.elbowR, 0.41, cast);
      mix(p.grip, cast, 0.96, -0.32, 0.33);
      j.torso.y += 0.4 * block - 0.19 * cast;
      j.torso.x += 0.13 * block - 0.08 * cast + 0.038 * pulse;
      p.lift -= 0.036 * block;
      b.kneeL += 0.18 * block;
      b.kneeR += 0.15 * block;
      return;
    }
    const windup = strike(move, cue.step).windup;
    const strong = move === "heavy" || move === "rain";
    const side = cue.step === 2 ? -1 : 1;
    const swing = smooth(ms, windup - 77, windup + 104);
    const weight = smooth(ms, 0, Math.min(windup * 0.5, 115)) * (1 - smooth(ms, windup + 98, windup + 292));
    const turn = side * (1 - 2 * swing);
    const power = Math.sin(Math.PI * swing);
    const raise = strong ? 1 - swing : 0;
    const load = weight * (1 - swing);
    mix(j.armR, weight, -0.72 - 0.68 * power - 1.64 * raise, 0.17 + turn * 1.15, -0.29 - 0.52 * turn);
    mix(j.armL, weight, -0.3 - 0.75 * raise, -0.46 * power, 0.37 + 0.61 * power);
    mix(p.grip, weight, 0.18 + power * 1.18 + 0.59 * raise, turn - 0.35, 0.45 * side * power);
    b.elbowR = lerp(b.elbowR, 0.48 - 0.37 * power, weight);
    j.body.y += 0.15 * turn * weight;
    j.torso.y += 0.48 * turn * weight;
    j.torso.x += 0.19 * load + 0.11 * power;
    p.lift -= (strong ? 0.1 : 0.054) * load;
    b.kneeR += 0.22 * load;
    b.kneeL += 0.18 * load;
  }
}
const Y = new Vector3(0, 1, 0);
