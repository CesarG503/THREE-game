/**
 * BuiltinModules.ts — Library of composable, reusable modules for Death Experience Studio.
 *
 * Each module is self-contained: it reads parameters, creates proxy objects,
 * adds animations to the Anime.js v4 timeline, creates DOM/3D elements as needed,
 * and cleans them up upon reset or disposal.
 *
 * Modules only see a `DeathStage` (see DeathStage.ts): positions are offsets
 * from `stage.anchor`, optional set pieces are skipped when missing, the track
 * duration wins over the `duration` param, and track keyframes are applied
 * through `applyTrackKeyframes`.
 */

import * as THREE from "three";
import type { DeathModule, ModuleContext } from "./ModuleRegistry";
import type { Keyframe } from "./DeathExperienceTypes";
import { stageVec, vec3Param } from "./DeathStage";
import { applyTrackKeyframes, el, numParam, resolveDuration } from "./ModuleHelpers";
import { sanitizeColor, sanitizeText } from "../../../utils/sanitize";

function cameraKeyframes(ctx: ModuleContext, keyframes: Keyframe[], offset: number): void {
  const { camera, cameraTarget } = ctx.scene;
  applyTrackKeyframes(ctx, { camera, target: cameraTarget }, keyframes, offset, () => {
    camera.updateProjectionMatrix();
    camera.lookAt(cameraTarget);
  }, ["camera", "target"]);
}

function rigKeyframes(ctx: ModuleContext, keyframes: Keyframe[], offset: number): void {
  const rig = ctx.scene.victimRig;
  applyTrackKeyframes(ctx, { victim: rig.root, pelvis: rig.pelvis }, keyframes, offset, undefined, ["victim"]);
}

function numberList(value: unknown, fallback: number[]): number[] {
  return Array.isArray(value) && value.length >= 2 && value.every((n) => typeof n === "number" && Number.isFinite(n))
    ? (value as number[])
    : fallback;
}

// ============================================================================
// CAMERA MODULES
// ============================================================================

export const CamGroundDollyModule: DeathModule = {
  id: "cam_ground_dolly",
  name: "Ground Dolly & Sniper Pan",
  category: "camera",
  description: "Cámara táctica que desciende a ras de suelo y luego panea hacia el francotirador.",
  defaultParams: {
    startPos: [0, 1.6, 3.8],
    startTarget: [0, 1.2, 0],
    dollyPos: [-0.4, 0.55, 2.1],
    dollyTarget: [0, 0.25, 0],
    sniperPos: [-1.2, 1.6, 2.4],
    sniperTarget: [8.5, 4.2, -16.5],
    fov: 54,
    dollyDuration: 1400,
    panDuration: 1700,
    panDelay: 1700,
  },
  paramSchema: [
    { name: "fov", label: "Field of View", type: "number", min: 30, max: 100, step: 1, default: 54 },
    { name: "dollyDuration", label: "Dolly Duration (ms)", type: "number", min: 400, max: 4000, step: 100, default: 1400 },
    { name: "panDuration", label: "Pan Duration (ms)", type: "number", min: 400, max: 4000, step: 100, default: 1700 },
    { name: "panDelay", label: "Pan Delay (ms)", type: "number", min: 0, max: 5000, step: 100, default: 1700 },
    { name: "startPos", label: "Inicio: cámara", type: "vec3", step: 0.1, default: [0, 1.6, 3.8], group: "Posiciones (relativas al punto de muerte)" },
    { name: "startTarget", label: "Inicio: mira a", type: "vec3", step: 0.1, default: [0, 1.2, 0], group: "Posiciones (relativas al punto de muerte)" },
    { name: "dollyPos", label: "Suelo: cámara", type: "vec3", step: 0.1, default: [-0.4, 0.55, 2.1], group: "Posiciones (relativas al punto de muerte)" },
    { name: "dollyTarget", label: "Suelo: mira a", type: "vec3", step: 0.1, default: [0, 0.25, 0], group: "Posiciones (relativas al punto de muerte)" },
    { name: "sniperPos", label: "Final: cámara", type: "vec3", step: 0.1, default: [-1.2, 1.6, 2.4], group: "Posiciones (relativas al punto de muerte)" },
    { name: "sniperTarget", label: "Final: mira a", type: "vec3", step: 0.1, default: [8.5, 4.2, -16.5], group: "Posiciones (relativas al punto de muerte)" },
  ],
  apply(ctx, params, keyframes, offset, duration) {
    const stage = ctx.scene;
    const fov = numParam(params, "fov", 54);
    let dollyDuration = numParam(params, "dollyDuration", 1400);
    let panDuration = numParam(params, "panDuration", 1700);
    let panDelay = numParam(params, "panDelay", 1700);

    // Stretch both moves when the track is resized in the timeline.
    const natural = panDelay + panDuration;
    if (duration > 0 && natural > 0 && Math.abs(duration - natural) > 1) {
      const k = duration / natural;
      dollyDuration *= k;
      panDuration *= k;
      panDelay *= k;
    }

    const start = stageVec(stage, vec3Param(params.startPos, [0, 1.6, 3.8]));
    const startTarget = stageVec(stage, vec3Param(params.startTarget, [0, 1.2, 0]));
    stage.camera.position.set(start.x, start.y, start.z);
    stage.cameraTarget.set(startTarget.x, startTarget.y, startTarget.z);
    stage.camera.lookAt(stage.cameraTarget);

    // 1. Dolly to ground
    const dollyPos = stageVec(stage, vec3Param(params.dollyPos, [-0.4, 0.55, 2.1]));
    const dollyTarget = stageVec(stage, vec3Param(params.dollyTarget, [0, 0.25, 0]));
    ctx.adapter.animateCamera(
      stage.camera,
      stage.cameraTarget,
      {
        position: dollyPos,
        target: dollyTarget,
        fov,
        duration: dollyDuration,
        ease: "outCubic",
      },
      ctx.timeline,
      offset + 100
    );

    // 2. Pan to sniper
    ctx.adapter.animateCamera(
      stage.camera,
      stage.cameraTarget,
      {
        position: stageVec(stage, vec3Param(params.sniperPos, [-1.2, 1.6, 2.4])),
        target: stageVec(stage, vec3Param(params.sniperTarget, [8.5, 4.2, -16.5])),
        fov: fov - 8,
        duration: panDuration,
        ease: "inOutQuad",
        // Continue from where the dolly ends instead of the pose at creation.
        from: { position: dollyPos, target: dollyTarget, fov },
      },
      ctx.timeline,
      offset + panDelay
    );

    cameraKeyframes(ctx, keyframes, offset);
  },
};

export const CamOrbit360Module: DeathModule = {
  id: "cam_orbit_360",
  name: "Bullet-Time 360° Orbit",
  category: "camera",
  description: "Órbita cinemática alrededor del personaje congelado en tiempo bala.",
  defaultParams: {
    sweepAngle: 288,
    radius: 3.2,
    camHeight: 1.5,
    targetHeight: 1.35,
    duration: 3200,
    ease: "linear",
  },
  paramSchema: [
    { name: "sweepAngle", label: "Sweep Angle (°)", type: "number", min: 90, max: 720, step: 10, default: 288 },
    { name: "radius", label: "Orbit Radius (m)", type: "number", min: 1.5, max: 8.0, step: 0.1, default: 3.2 },
    { name: "camHeight", label: "Camera Height (m)", type: "number", min: 0.3, max: 6, step: 0.05, default: 1.5 },
    { name: "targetHeight", label: "Look Height (m)", type: "number", min: 0, max: 3, step: 0.05, default: 1.35 },
    { name: "duration", label: "Duration (ms)", type: "number", min: 1000, max: 6000, step: 100, default: 3200 },
    { name: "ease", label: "Easing", type: "easing", default: "linear" },
  ],
  apply(ctx, params, keyframes, offset, duration) {
    const stage = ctx.scene;
    const anchor = stage.anchor;
    const sweepRad = (numParam(params, "sweepAngle", 288) * Math.PI) / 180;
    const baseRadius = numParam(params, "radius", 3.2);
    const camHeight = numParam(params, "camHeight", 1.5);
    const targetHeight = numParam(params, "targetHeight", 1.35);
    const dur = resolveDuration(params, duration, 3200);

    const orbitProxy = { angle: 0, radius: baseRadius, camY: camHeight };

    ctx.timeline.add(
      orbitProxy,
      {
        angle: sweepRad,
        radius: [baseRadius, baseRadius * 0.85, baseRadius * 1.1],
        camY: [camHeight, camHeight * 0.9, camHeight * 1.4],
        duration: dur,
        ease: String(params.ease ?? "linear"),
        onUpdate: () => {
          stage.cameraTarget.set(anchor.x, anchor.y + targetHeight, anchor.z);
          placeCamera(
            stage,
            anchor.x + Math.sin(orbitProxy.angle) * orbitProxy.radius,
            anchor.y + orbitProxy.camY,
            anchor.z + Math.cos(orbitProxy.angle) * orbitProxy.radius
          );
          stage.camera.lookAt(stage.cameraTarget);
        },
      },
      offset
    );

    cameraKeyframes(ctx, keyframes, offset);
  },
};

export const CamCraneOverheadModule: DeathModule = {
  id: "cam_crane_overhead",
  name: "High-Angle Crane Pullout",
  category: "camera",
  description: "Ascenso vertical a plano cenital aéreo con posterior swoop horizontal.",
  defaultParams: {
    craneHeight: 7.2,
    craneDistance: 6.0,
    fov: 68,
    duration: 1650,
  },
  paramSchema: [
    { name: "craneHeight", label: "Crane Height (m)", type: "number", min: 3, max: 15, step: 0.5, default: 7.2 },
    { name: "craneDistance", label: "Crane Distance (m)", type: "number", min: 2, max: 12, step: 0.5, default: 6.0 },
    { name: "fov", label: "Field of View", type: "number", min: 45, max: 90, step: 1, default: 68 },
  ],
  apply(ctx, params, keyframes, offset, duration) {
    const stage = ctx.scene;
    const height = numParam(params, "craneHeight", 7.2);
    const dist = numParam(params, "craneDistance", 6.0);

    ctx.adapter.animateCamera(
      stage.camera,
      stage.cameraTarget,
      {
        position: stageVec(stage, [0, height, dist]),
        target: stageVec(stage, [0, 0.4, 1.8]),
        fov: numParam(params, "fov", 68),
        duration: resolveDuration(params, duration, 1650),
        ease: "outCubic",
      },
      ctx.timeline,
      offset
    );

    cameraKeyframes(ctx, keyframes, offset);
  },
};

export const CamGlitchDesyncModule: DeathModule = {
  id: "cam_glitch_desync",
  name: "Cyber Lens FOV Desynchronization",
  category: "camera",
  description: "Espasmo de FOV y roll angular que simula fallo en implantes oculares.",
  defaultParams: {
    fovJitter: [60, 84, 52, 65, 58],
    rollJitter: [0, -0.08, 0.06, -0.03, 0],
    duration: 1500,
  },
  paramSchema: [
    { name: "duration", label: "Glitch Duration (ms)", type: "number", min: 400, max: 3000, step: 50, default: 1500 },
  ],
  apply(ctx, params, keyframes, offset, duration) {
    const stage = ctx.scene;
    const anchor = stage.anchor;
    const dur = resolveDuration(params, duration, 1500);
    const fovJitter = numberList(params.fovJitter, [60, 84, 52, 65, 58]);
    const rollJitter = numberList(params.rollJitter, [0, -0.08, 0.06, -0.03, 0]);
    const baseFov = stage.camera.fov;

    const cameraGlitch = { fov: fovJitter[0]!, rotZ: rollJitter[0]!, camY: 1.6, camZ: 3.8 };

    ctx.timeline.add(
      cameraGlitch,
      {
        fov: fovJitter,
        rotZ: rollJitter,
        camY: 0.75,
        camZ: 2.3,
        duration: dur,
        ease: "outCubic",
        onUpdate: () => {
          stage.camera.fov = cameraGlitch.fov;
          stage.camera.updateProjectionMatrix();
          stage.camera.rotation.z = cameraGlitch.rotZ;
          stage.camera.position.y = anchor.y + cameraGlitch.camY;
          stage.camera.position.z = anchor.z + cameraGlitch.camZ;
        },
      },
      offset
    );

    cameraKeyframes(ctx, keyframes, offset);

    return () => {
      stage.camera.rotation.z = 0;
      stage.camera.fov = baseFov;
      stage.camera.updateProjectionMatrix();
    };
  },
};

const DEG = Math.PI / 180;
const CAMERA_WALL_MARGIN = 0.25;
const _desired = new THREE.Vector3();
const _probe = new THREE.Vector3();
/** Closer than this to the target, a wall-pressed camera rises instead of filling the screen with the body. */
const CAMERA_MIN_CLEAR = 1.6;
const CAMERA_LIFTS = [0, 1.2, 2.4];
/** Current rise per stage, eased so the camera never jumps when a wall comes and goes. */
const cameraLift = new WeakMap<object, number>();

/** Distance the camera can keep from the target towards `to` (the full distance when nothing is in the way). */
function clearDistance(stage: ModuleContext["scene"], to: THREE.Vector3): number {
  const full = to.distanceTo(stage.cameraTarget);
  const free = stage.clipCamera ? stage.clipCamera(stage.cameraTarget, to) : full;
  return free < full ? Math.max(0.3, free - CAMERA_WALL_MARGIN) : full;
}

/**
 * Puts the camera at `x,y,z`, pulled in front of walls when the stage reports
 * collisions. When a wall would push it right against the character, it
 * cranes up over the obstacle (eased) so the shot stays readable.
 */
function placeCamera(stage: ModuleContext["scene"], x: number, y: number, z: number): void {
  _desired.set(x, y, z);
  if (stage.clipCamera) {
    let wanted = 0;
    let best = -1;
    for (const lift of CAMERA_LIFTS) {
      _probe.set(x, y + lift, z);
      const clear = clearDistance(stage, _probe);
      if (clear > best + 0.3) {
        best = clear;
        wanted = lift;
      }
      if (clear >= CAMERA_MIN_CLEAR) break;
    }
    const lift = cameraLift.get(stage) ?? 0;
    const eased = lift + (wanted - lift) * 0.08;
    cameraLift.set(stage, eased);
    _desired.y += eased;
    const keep = clearDistance(stage, _desired);
    if (keep < _desired.distanceTo(stage.cameraTarget)) {
      _desired.sub(stage.cameraTarget).setLength(keep).add(stage.cameraTarget);
    }
  }
  stage.camera.position.copy(_desired);
}
const INTERACTIVE_SELECTOR = "button, a, input, select, textarea, [role='button'], [data-action]";

export const CamFreeLookModule: DeathModule = {
  id: "cam_free_look",
  name: "Free Look Around Body",
  category: "camera",
  description: "El jugador gira la cámara alrededor de su cuerpo arrastrando (ratón o dedo) y hace zoom con la rueda, dentro de los límites que definas.",
  defaultParams: {
    radius: 4,
    minRadius: 2,
    maxRadius: 8,
    startPitch: 20,
    minPitch: -5,
    maxPitch: 70,
    yawRange: 360,
    targetHeight: 1,
    sensitivity: 1,
    autoRotate: 0,
    smoothing: 0.18,
    showHint: true,
    duration: 6000,
  },
  paramSchema: [
    { name: "radius", label: "Start Distance (m)", type: "number", min: 1, max: 20, step: 0.1, default: 4, group: "Distance" },
    { name: "minRadius", label: "Min Zoom (m)", type: "number", min: 0.5, max: 20, step: 0.1, default: 2, group: "Distance" },
    { name: "maxRadius", label: "Max Zoom (m)", type: "number", min: 1, max: 40, step: 0.5, default: 8, group: "Distance" },
    { name: "startPitch", label: "Start Angle (°)", type: "number", min: -30, max: 89, step: 1, default: 20, group: "Angles" },
    { name: "minPitch", label: "Min Angle (°)", type: "number", min: -30, max: 89, step: 1, default: -5, group: "Angles" },
    { name: "maxPitch", label: "Max Angle (°)", type: "number", min: -30, max: 89, step: 1, default: 70, group: "Angles" },
    { name: "yawRange", label: "Turn Range (°, 360 = free)", type: "number", min: 0, max: 360, step: 5, default: 360, group: "Angles" },
    { name: "targetHeight", label: "Look Height (m)", type: "number", min: 0, max: 3, step: 0.05, default: 1, group: "Angles" },
    { name: "sensitivity", label: "Sensitivity", type: "number", min: 0.1, max: 4, step: 0.1, default: 1, group: "Feel" },
    { name: "autoRotate", label: "Auto Rotate (°/s)", type: "number", min: -90, max: 90, step: 1, default: 0, group: "Feel" },
    { name: "smoothing", label: "Smoothing (0-1)", type: "number", min: 0, max: 0.95, step: 0.01, default: 0.18, group: "Feel" },
    { name: "showHint", label: "Show Drag Hint", type: "boolean", default: true, group: "Feel" },
    { name: "duration", label: "Duration (ms)", type: "number", min: 500, max: 30000, step: 100, default: 6000 },
  ],
  apply(ctx, params, keyframes, offset, duration) {
    const stage = ctx.scene;
    const anchor = stage.anchor;
    const dur = resolveDuration(params, duration, 6000);
    const minR = Math.max(0.5, numParam(params, "minRadius", 2));
    const maxR = Math.max(minR, numParam(params, "maxRadius", 8));
    const minP = numParam(params, "minPitch", -5) * DEG;
    const maxP = Math.max(minP, numParam(params, "maxPitch", 70) * DEG);
    const yawRange = Math.max(0, Math.min(360, numParam(params, "yawRange", 360))) * DEG;
    const lookY = numParam(params, "targetHeight", 1);
    const sens = numParam(params, "sensitivity", 1);
    const autoRotate = numParam(params, "autoRotate", 0) * DEG; // rad per second
    const smoothing = Math.max(0, Math.min(0.95, numParam(params, "smoothing", 0.18)));
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

    const view = { yaw: 0, pitch: 0, radius: 0 };
    const goal = { yaw: 0, pitch: clamp(numParam(params, "startPitch", 20) * DEG, minP, maxP), radius: clamp(numParam(params, "radius", 4), minR, maxR) };
    let baseYaw = 0;
    let active = false;
    let dragging = false;
    let lastT = 0;

    const clampYaw = (yaw: number) => (yawRange >= 2 * Math.PI - 1e-6 ? yaw : clamp(yaw, baseYaw - yawRange / 2, baseYaw + yawRange / 2));

    const onDown = (e: PointerEvent) => {
      if (!active) return;
      const target = e.target as Element | null;
      if (target?.closest?.(INTERACTIVE_SELECTOR)) return; // keep buttons clickable
      dragging = true;
    };
    const onMove = (e: PointerEvent) => {
      if (!active || (!dragging && !document.pointerLockElement)) return;
      goal.yaw = clampYaw(goal.yaw - e.movementX * 0.006 * sens);
      goal.pitch = clamp(goal.pitch + e.movementY * 0.005 * sens, minP, maxP);
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      if (!active) return;
      goal.radius = clamp(goal.radius * (1 + Math.sign(e.deltaY) * 0.1), minR, maxR);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    window.addEventListener("wheel", onWheel, { capture: true, passive: true });

    let hint: HTMLElement | null = null;
    if (params.showHint !== false && ctx.container) {
      hint = el(
        "div",
        "position:absolute; left:50%; bottom:18%; transform:translateX(-50%); padding:6px 14px; border-radius:999px; background:rgba(2,6,23,0.6); color:#e2e8f0; font:600 12px system-ui, sans-serif; letter-spacing:0.04em; pointer-events:none; opacity:0;",
        "Arrastra para mirar · Rueda para acercar"
      );
      hint.className = "studio-hud-element";
      ctx.container.appendChild(hint);
      ctx.timeline.add(hint, { opacity: [0, 1, 1, 0], duration: Math.min(3000, dur), ease: "linear" }, offset + 200);
    }

    const proxy = { t: 0 };
    ctx.timeline.add(
      proxy,
      {
        t: 1,
        duration: dur,
        ease: "linear",
        onBegin: () => {
          // Continue from wherever the previous shot left the camera.
          const dx = stage.camera.position.x - anchor.x;
          const dz = stage.camera.position.z - anchor.z;
          baseYaw = Math.atan2(dx, dz);
          view.yaw = goal.yaw = baseYaw;
          view.pitch = goal.pitch;
          view.radius = goal.radius;
          lastT = 0;
          active = true;
        },
        onUpdate: () => {
          if (!active) return;
          const dtSec = Math.max(0, (proxy.t - lastT) * dur) / 1000;
          lastT = proxy.t;
          if (autoRotate && !dragging) goal.yaw = clampYaw(goal.yaw + autoRotate * dtSec);
          const k = 1 - smoothing;
          view.yaw += (goal.yaw - view.yaw) * k;
          view.pitch += (goal.pitch - view.pitch) * k;
          view.radius += (goal.radius - view.radius) * k;
          const flat = Math.cos(view.pitch) * view.radius;
          stage.cameraTarget.set(anchor.x, anchor.y + lookY, anchor.z);
          placeCamera(
            stage,
            anchor.x + Math.sin(view.yaw) * flat,
            anchor.y + lookY + Math.sin(view.pitch) * view.radius,
            anchor.z + Math.cos(view.yaw) * flat
          );
          stage.camera.lookAt(stage.cameraTarget);
        },
        onComplete: () => {
          active = false;
          dragging = false;
        },
      },
      offset
    );

    cameraKeyframes(ctx, keyframes, offset);

    return () => {
      active = false;
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      window.removeEventListener("wheel", onWheel, true);
      hint?.remove();
    };
  },
};

// ============================================================================
// CHARACTER MODULES
// ============================================================================

export const CharKinematicCollapseModule: DeathModule = {
  id: "char_kinematic_collapse",
  name: "Articulated Ragdoll Solver",
  category: "character",
  description: "Colapso articular físico realista (de pie a suelo sprawl) con interpolación cinemática.",
  defaultParams: {
    duration: 1350,
    ease: "outCubic",
  },
  paramSchema: [
    { name: "duration", label: "Collapse Duration (ms)", type: "number", min: 500, max: 3000, step: 50, default: 1350 },
    { name: "ease", label: "Easing", type: "easing", default: "outCubic" },
  ],
  apply(ctx, params, keyframes, offset, duration) {
    const rig = ctx.scene.victimRig;
    rig.setPose(0);
    const poseProxy = { progress: 0 };

    ctx.timeline.add(
      poseProxy,
      {
        progress: 1.0,
        duration: resolveDuration(params, duration, 1350),
        ease: String(params.ease ?? "outCubic"),
        onUpdate: () => rig.setPose(poseProxy.progress),
      },
      offset
    );

    rigKeyframes(ctx, keyframes, offset);
    return () => rig.setPose(0);
  },
};

export const CharComedicLaunchModule: DeathModule = {
  id: "char_comedic_launch",
  name: "Comedic Cartwheel Launch",
  category: "character",
  description: "Impulso cómico hacia atrás con rotación exagerada y voltereta física.",
  defaultParams: {
    launchHeight: 2.8,
    knockbackDist: 3.8,
    rotations: 2.2,
    duration: 900,
  },
  paramSchema: [
    { name: "launchHeight", label: "Apex Height (m)", type: "number", min: 1, max: 6, step: 0.2, default: 2.8 },
    { name: "knockbackDist", label: "Knockback Distance (m)", type: "number", min: 1, max: 8, step: 0.2, default: 3.8 },
    { name: "rotations", label: "Full Flips", type: "number", min: 0.5, max: 5, step: 0.5, default: 2.2 },
    { name: "duration", label: "Duration (ms)", type: "number", min: 400, max: 2000, step: 50, default: 900 },
  ],
  apply(ctx, params, keyframes, offset, duration) {
    const rig = ctx.scene.victimRig;
    const height = numParam(params, "launchHeight", 2.8);
    const dist = numParam(params, "knockbackDist", 3.8);
    const flips = numParam(params, "rotations", 2.2);
    const dur = resolveDuration(params, duration, 900);

    // Pelvis values are local to the rig root, which stands on the anchor.
    const comedicPhysics = { posY: 1.05, posZ: 0, rotX: 0, rotZ: 0, poseP: 0 };

    ctx.timeline.add(
      comedicPhysics,
      {
        posY: [
          { value: height, duration: dur * 0.38, ease: "outQuad" },
          { value: 0.15, duration: dur * 0.62, ease: "inQuad" },
        ],
        posZ: [
          { value: dist * 0.42, duration: dur * 0.44, ease: "linear" },
          { value: dist, duration: dur * 0.56, ease: "outQuad" },
        ],
        rotX: -Math.PI * flips,
        rotZ: 0.75,
        poseP: 0.85,
        duration: dur,
        ease: "linear",
        onUpdate: () => {
          rig.pelvis.position.y = comedicPhysics.posY;
          rig.pelvis.position.z = comedicPhysics.posZ;
          rig.pelvis.rotation.x = comedicPhysics.rotX;
          rig.pelvis.rotation.z = comedicPhysics.rotZ;
          rig.setPose(comedicPhysics.poseP);
        },
      },
      offset
    );

    rigKeyframes(ctx, keyframes, offset);
    return () => rig.setPose(0); // standing pose also resets the pelvis
  },
};

export const CharBulletFreezeModule: DeathModule = {
  id: "char_bullet_freeze",
  name: "Bullet-Time Impact Freeze",
  category: "character",
  description: "Congela al personaje en el instante exacto del impacto para efecto bullet-time.",
  defaultParams: {
    freezePose: 0.28,
  },
  paramSchema: [
    { name: "freezePose", label: "Impact Pose Progress (0-1)", type: "number", min: 0, max: 1, step: 0.05, default: 0.28 },
  ],
  apply(ctx, params, keyframes, offset, _duration) {
    const rig = ctx.scene.victimRig;
    rig.setPose(numParam(params, "freezePose", 0.28));
    rigKeyframes(ctx, keyframes, offset);
    return () => rig.setPose(0);
  },
};

// ============================================================================
// EFFECT MODULES
// ============================================================================

export const FxShockwaveModule: DeathModule = {
  id: "fx_shockwave",
  name: "3D Floor Shockwave Ring",
  category: "effect",
  description: "Anillo expansivo en el suelo 3D con atenuación de opacidad y escala.",
  defaultParams: {
    color: 0x10b981,
    maxScale: 14.0,
    duration: 1250,
  },
  paramSchema: [
    { name: "color", label: "Color", type: "color", default: 0x10b981 },
    { name: "maxScale", label: "Max Radius Scale", type: "number", min: 2, max: 30, step: 1, default: 14.0 },
    { name: "duration", label: "Duration (ms)", type: "number", min: 300, max: 3000, step: 50, default: 1250 },
  ],
  apply(ctx, params, keyframes, offset, duration) {
    const ring = ctx.scene.fx.shockwave;
    if (!ring) return;
    const maxScale = numParam(params, "maxScale", 14.0);
    const shockMat = ring.material as THREE.MeshBasicMaterial;
    shockMat.color?.setHex(numParam(params, "color", 0x10b981));
    shockMat.opacity = 0;
    const p = stageVec(ctx.scene, [0, 0.04, 0]);
    ring.position.set(p.x, p.y, p.z);
    ring.scale.set(0.1, 0.1, 1);

    const shockProxy = { scale: 0.1, opacity: 1.0 };
    ctx.timeline.add(
      shockProxy,
      {
        scale: maxScale,
        opacity: [1.0, 0.0],
        duration: resolveDuration(params, duration, 1250),
        ease: "outExpo",
        onUpdate: () => {
          ring.scale.set(shockProxy.scale, shockProxy.scale, 1);
          shockMat.opacity = shockProxy.opacity;
        },
      },
      offset
    );

    applyTrackKeyframes(ctx, { ring, material: shockMat }, keyframes, offset, undefined, ["ring"]);

    return () => {
      ring.scale.set(1, 1, 1);
      shockMat.opacity = 0;
    };
  },
};

export const FxWeaponDropModule: DeathModule = {
  id: "fx_weapon_drop",
  name: "Dropped Weapon Ballistics",
  category: "effect",
  description: "Lanzamiento y rebote inercial del arma en el suelo tras el impacto.",
  defaultParams: {
    skidDistance: 1.25,
    bounceHeight: 1.35,
    duration: 650,
  },
  paramSchema: [
    { name: "skidDistance", label: "Skid Distance (m)", type: "number", min: 0.5, max: 4.0, step: 0.1, default: 1.25 },
    { name: "bounceHeight", label: "Bounce Apex (m)", type: "number", min: 0.5, max: 2.5, step: 0.1, default: 1.35 },
    { name: "duration", label: "Duration (ms)", type: "number", min: 300, max: 1500, step: 50, default: 650 },
  ],
  apply(ctx, params, keyframes, offset, duration) {
    const weapon = ctx.scene.fx.droppedWeapon;
    if (!weapon) return;
    const a = ctx.scene.anchor;
    const skid = numParam(params, "skidDistance", 1.25);
    const bounce = numParam(params, "bounceHeight", 1.35);
    const dur = resolveDuration(params, duration, 650);

    weapon.visible = false;
    weapon.position.set(a.x + 0.35, a.y + 1.1, a.z - 0.2);
    weapon.rotation.set(0, 0, 0);

    const weaponPhysics = { x: 0.35, y: 1.1, z: -0.2, rotX: 0, rotZ: 0 };

    ctx.timeline.add(
      weaponPhysics,
      {
        x: skid,
        y: [
          { value: bounce, duration: dur * 0.38, ease: "outQuad" },
          { value: 0.08, duration: dur * 0.62, ease: "inQuad" },
        ],
        z: 0.45,
        rotX: 3.6,
        rotZ: 1.5,
        duration: dur,
        ease: "linear",
        onBegin: () => {
          weapon.visible = true;
        },
        onUpdate: () => {
          weapon.position.set(a.x + weaponPhysics.x, a.y + weaponPhysics.y, a.z + weaponPhysics.z);
          weapon.rotation.set(weaponPhysics.rotX, 0.4, weaponPhysics.rotZ);
        },
      },
      offset
    );

    applyTrackKeyframes(ctx, { weapon }, keyframes, offset, undefined, ["weapon"]);

    return () => {
      weapon.visible = false;
    };
  },
};

export const FxVoxelBurstModule: DeathModule = {
  id: "fx_voxel_burst",
  name: "3D Voxel Scatter Burst",
  category: "effect",
  description: "Dispersión radial de cubos de colores tridimensionales con física de gravedad.",
  defaultParams: {
    voxelCount: 16,
    burstRadius: 3.0,
    duration: 800,
  },
  paramSchema: [
    { name: "voxelCount", label: "Voxel Count", type: "number", min: 4, max: 32, step: 2, default: 16 },
    { name: "burstRadius", label: "Burst Radius (m)", type: "number", min: 1, max: 6, step: 0.5, default: 3.0 },
    { name: "duration", label: "Duration (ms)", type: "number", min: 400, max: 2000, step: 50, default: 800 },
  ],
  apply(ctx, params, keyframes, offset, duration) {
    const count = Math.max(0, Math.min(64, Math.round(numParam(params, "voxelCount", 16))));
    const radius = numParam(params, "burstRadius", 3.0);
    const dur = resolveDuration(params, duration, 800);

    // The group sits on the anchor, so voxel positions stay local.
    const voxelGroup = new THREE.Group();
    voxelGroup.position.copy(ctx.scene.anchor);
    const despawn = ctx.scene.spawnTemp(voxelGroup);

    const colors = [0xfacc15, 0xf43f5e, 0x38bdf8, 0xa855f7, 0x10b981, 0xfb923c];
    const cubeGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const materials: THREE.Material[] = [];

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: colors[i % colors.length],
        roughness: 0.3,
        metalness: 0.2,
      });
      materials.push(mat);
      const mesh = new THREE.Mesh(cubeGeo, mat);
      mesh.position.set(0, 1.1, 0);
      mesh.visible = false;
      voxelGroup.add(mesh);

      const angle = (i / count) * Math.PI * 2;
      const dist = radius * (0.6 + Math.random() * 0.4);
      const targetX = Math.cos(angle) * dist;
      const targetZ = Math.sin(angle) * dist;

      const scatterProxy = { x: 0, y: 1.1, z: 0, rotX: 0, rotY: 0, rotZ: 0 };
      ctx.timeline.add(
        scatterProxy,
        {
          x: targetX,
          y: [
            { value: 2.2 + Math.random() * 1.5, duration: dur * 0.4, ease: "outQuad" },
            { value: 0.1, duration: dur * 0.6, ease: "inQuad" },
          ],
          z: targetZ,
          rotX: Math.random() * Math.PI * 4,
          rotY: Math.random() * Math.PI * 4,
          rotZ: Math.random() * Math.PI * 4,
          duration: dur,
          ease: "linear",
          onBegin: () => {
            mesh.visible = true;
          },
          onUpdate: () => {
            mesh.position.set(scatterProxy.x, scatterProxy.y, scatterProxy.z);
            mesh.rotation.set(scatterProxy.rotX, scatterProxy.rotY, scatterProxy.rotZ);
          },
        },
        offset + i * 8
      );
    }

    applyTrackKeyframes(ctx, { group: voxelGroup }, keyframes, offset, undefined, ["group"]);

    return () => {
      despawn();
      cubeGeo.dispose();
      materials.forEach((m) => m.dispose());
    };
  },
};

export const FxGlitchGhostsModule: DeathModule = {
  id: "fx_glitch_ghosts",
  name: "Chromatic Wireframe Glitch Clones",
  category: "effect",
  description: "Clones tridimensionales volumétricos en wireframe RGB desplazados lateralmente.",
  defaultParams: {
    maxOffset: 0.48,
    duration: 900,
  },
  paramSchema: [
    { name: "maxOffset", label: "Max Offset (m)", type: "number", min: 0.1, max: 1.5, step: 0.05, default: 0.48 },
    { name: "duration", label: "Duration (ms)", type: "number", min: 300, max: 2000, step: 50, default: 900 },
  ],
  apply(ctx, params, keyframes, offset, duration) {
    const ghostR = ctx.scene.fx.glitchGhostR;
    const ghostC = ctx.scene.fx.glitchGhostC;
    if (!ghostR || !ghostC) return;
    const rMat = (ghostR.children[0] as THREE.Mesh | undefined)?.material as THREE.MeshBasicMaterial | undefined;
    const cMat = (ghostC.children[0] as THREE.Mesh | undefined)?.material as THREE.MeshBasicMaterial | undefined;
    if (!rMat || !cMat) return;

    const a = ctx.scene.anchor;
    const maxOff = numParam(params, "maxOffset", 0.48);
    ghostR.position.copy(a);
    ghostC.position.copy(a);
    ghostR.visible = true;
    ghostC.visible = true;

    const ghostProxy = { offsetX: 0, opacity: 0 };
    ctx.timeline.add(
      ghostProxy,
      {
        offsetX: [0, maxOff, -maxOff * 0.5, maxOff * 0.7, 0],
        opacity: [0, 0.85, 0.2, 0.7, 0],
        duration: resolveDuration(params, duration, 900),
        ease: "steps(6)",
        onUpdate: () => {
          ghostR.position.x = a.x + ghostProxy.offsetX;
          ghostC.position.x = a.x - ghostProxy.offsetX;
          rMat.opacity = ghostProxy.opacity;
          cMat.opacity = ghostProxy.opacity;
        },
      },
      offset
    );

    applyTrackKeyframes(ctx, { ghostR, ghostC }, keyframes, offset, undefined, ["ghostR", "ghostC"]);

    return () => {
      ghostR.visible = false;
      ghostC.visible = false;
    };
  },
};

export const FxPowerDrainModule: DeathModule = {
  id: "fx_power_drain",
  name: "Suit Armor Power Drain",
  category: "effect",
  description: "Drenaje de energía luminosa en armadura y visor, tornando de esmeralda a carbón inerte.",
  defaultParams: {
    duration: 2000,
  },
  paramSchema: [
    { name: "duration", label: "Drain Duration (ms)", type: "number", min: 500, max: 4000, step: 100, default: 2000 },
  ],
  apply(ctx, params, _keyframes, offset, duration) {
    const { armor, visor } = ctx.scene.victimRig.materials;
    if (!armor && !visor) return;
    // Drain from whatever colors the rig has, and put exactly those back.
    const armorBase = armor?.color.clone();
    const visorBase = visor?.color.clone();

    const powerProxy = {
      armorR: armorBase?.r ?? 0,
      armorG: armorBase?.g ?? 0,
      armorB: armorBase?.b ?? 0,
      visorR: visorBase?.r ?? 0,
      visorG: visorBase?.g ?? 0,
      visorB: visorBase?.b ?? 0,
    };

    ctx.timeline.add(
      powerProxy,
      {
        armorR: 0.08,
        armorG: 0.12,
        armorB: 0.18,
        visorR: 0.07,
        visorG: 0.09,
        visorB: 0.13,
        duration: resolveDuration(params, duration, 2000),
        ease: "outQuad",
        onUpdate: () => {
          armor?.color.setRGB(powerProxy.armorR, powerProxy.armorG, powerProxy.armorB);
          visor?.color.setRGB(powerProxy.visorR, powerProxy.visorG, powerProxy.visorB);
        },
      },
      offset
    );

    return () => {
      if (armor && armorBase) armor.color.copy(armorBase);
      if (visor && visorBase) visor.color.copy(visorBase);
    };
  },
};

// ============================================================================
// HUD MODULES
// ============================================================================
// Player-facing text (killer name, weapon, editor strings) always goes through
// textContent; colors from params go through sanitizeColor before reaching CSS.

function hudRoot(ctx: ModuleContext, style: string, children: Node[]): HTMLElement {
  const root = el("div", style, undefined, children);
  root.className = "studio-hud-element";
  ctx.container.appendChild(root);
  return root;
}

function hudKeyframes(ctx: ModuleContext, root: HTMLElement, keyframes: Keyframe[], offset: number): void {
  applyTrackKeyframes(ctx, { hud: root }, keyframes, offset);
}

export const HudTacticalRibbonModule: DeathModule = {
  id: "hud_tactical_ribbon",
  name: "Tactical Combat Ribbons",
  category: "hud",
  description: "Cintas de información táctica militar con estado KIA y registro de telemetría.",
  defaultParams: {
    accentColor: "#ef4444",
  },
  paramSchema: [
    { name: "accentColor", label: "Accent Color", type: "string", default: "#ef4444" },
  ],
  apply(ctx, params, keyframes, offset, _duration) {
    const col = sanitizeColor(params.accentColor, "#ef4444");
    const killerName = sanitizeText(ctx.scenario.killerName, 24, "DESCONOCIDO").toUpperCase();
    const weapon = sanitizeText(ctx.scenario.weaponName || ctx.scenario.weapon, 32, "Rifle Balístico");
    const dist = Math.round((Number(ctx.scenario.distanceMeters) || 30) * 10) / 10;

    const root = hudRoot(
      ctx,
      `position: absolute; inset: 32px 48px; pointer-events: none; display: flex; flex-direction: column;
       justify-content: space-between; font-family: monospace; color: #f1f5f9; opacity: 0;`,
      [
        el("div", "display:flex; justify-content:space-between; font-size:11px; letter-spacing:0.18em; color:#94a3b8;", undefined, [
          el("div", "", undefined, [
            el("span", `color:${col}; font-weight:bold;`, "[● REC]"),
            document.createTextNode(" PROTOCOLO TÁCTICO"),
          ]),
          el("div", "", undefined, [
            document.createTextNode("ESTADO: "),
            el("span", `color:${col}; font-weight:bold;`, "CAÍDO"),
          ]),
        ]),
        el("div", `border-left:2px solid ${col}; padding-left:14px;`, undefined, [
          el("div", `font-size:10px; color:${col}; letter-spacing:0.2em; font-weight:bold;`, "DISPARO LETAL"),
          el("div", "font-size:26px; font-weight:bold; color:#fff;", killerName),
          el("div", "font-size:12px; color:#94a3b8;", `${weapon} · ${dist}m`),
        ]),
      ]
    );

    ctx.timeline.add(root, { opacity: [0, 1], translateY: [20, 0], duration: 500, ease: "outCubic" }, offset);
    hudKeyframes(ctx, root, keyframes, offset);
    return () => root.remove();
  },
};

export const HudSniperReticleModule: DeathModule = {
  id: "hud_sniper_reticle",
  name: "Optical Killer Tracking Bracket",
  category: "hud",
  description: "Caja de rastreo óptico en pantalla que enmarca la posición del agresor.",
  defaultParams: {
    color: "#ef4444",
    x: 62,
    y: 28,
    label: "RIVAL",
  },
  paramSchema: [
    { name: "color", label: "Reticle Color", type: "string", default: "#ef4444" },
    { name: "x", label: "Posición X (%)", type: "number", default: 62, min: 5, max: 95, step: 1 },
    { name: "y", label: "Posición Y (%)", type: "number", default: 28, min: 5, max: 95, step: 1 },
    { name: "label", label: "Etiqueta", type: "string", default: "RIVAL" },
  ],
  apply(ctx, params, keyframes, offset, _duration) {
    const col = sanitizeColor(params.color, "#ef4444");
    const label = sanitizeText(params.label, 16, "RIVAL");
    const killerName = sanitizeText(ctx.scenario.killerName, 24, "").toUpperCase();
    const px = Math.min(95, Math.max(5, Number(params.x) || 62));
    const py = Math.min(95, Math.max(5, Number(params.y) || 28));
    const dist = Math.round((Number(ctx.scenario.distanceMeters) || 48) * 10) / 10;

    const root = hudRoot(
      ctx,
      `position: absolute; top: ${py}%; left: ${px}%; translate: -50% -50%; opacity: 0;
       display: flex; flex-direction: column; align-items: center; gap: 4px; pointer-events: none; font-family: monospace;`,
      [
        el("div", `border:1px solid ${col}; width:50px; height:50px; position:relative; display:flex; align-items:center; justify-content:center;`, undefined, [
          el("div", `position:absolute; width:6px; height:6px; background:${col}; border-radius:50%;`),
          el("div", `position:absolute; top:-2px; left:-2px; width:8px; height:8px; border-top:2px solid ${col}; border-left:2px solid ${col};`),
          el("div", `position:absolute; bottom:-2px; right:-2px; width:8px; height:8px; border-bottom:2px solid ${col}; border-right:2px solid ${col};`),
        ]),
        el(
          "div",
          `background:rgba(15, 23, 42, 0.9); border:1px solid ${col}; padding:2px 8px; font-size:10px; color:#fca5a5; font-weight:bold; white-space:nowrap;`,
          killerName ? `${label}: ${killerName} [${dist}m]` : `${label} [${dist}m]`
        ),
      ]
    );

    ctx.timeline.add(root, { opacity: [0, 1], scale: [1.3, 1], duration: 400, ease: "outBack" }, offset);
    hudKeyframes(ctx, root, keyframes, offset);
    return () => root.remove();
  },
};

export const HudStampedRankModule: DeathModule = {
  id: "hud_stamped_rank",
  name: "Elastic Stamped Placement Rank",
  category: "hud",
  description: "Texto estampado con impacto elástico (un puesto, una palabra…). Tamaño, posición y colores editables.",
  defaultParams: {
    rankText: "#2 / 100",
    subtitle: "¡CASI LO LOGRAS!",
    color: "#fef08a",
    shadowColor: "#b45309",
    subtitleColor: "#f472b6",
    size: 96,
    top: 15,
  },
  paramSchema: [
    { name: "rankText", label: "Rank Display", type: "string", default: "#2 / 100" },
    { name: "subtitle", label: "Subtitle", type: "string", default: "¡CASI LO LOGRAS!" },
    { name: "color", label: "Color", type: "color", default: "#fef08a" },
    { name: "shadowColor", label: "Sombra", type: "color", default: "#b45309" },
    { name: "subtitleColor", label: "Color del subtítulo", type: "color", default: "#f472b6" },
    { name: "size", label: "Tamaño (px)", type: "number", default: 96, min: 32, max: 160, step: 2 },
    { name: "top", label: "Altura (%)", type: "number", default: 15, min: 5, max: 85, step: 1 },
  ],
  apply(ctx, params, keyframes, offset, _duration) {
    const rank = sanitizeText(params.rankText, 24, "#2 / 100");
    const sub = sanitizeText(params.subtitle, 48, "¡CASI LO LOGRAS!");
    const color = sanitizeColor(params.color, "#fef08a");
    const shadow = sanitizeColor(params.shadowColor, "#b45309");
    const subColor = sanitizeColor(params.subtitleColor, "#f472b6");
    const size = Math.min(160, Math.max(32, Number(params.size) || 96));
    const top = Math.min(85, Math.max(5, Number(params.top) || 15));

    // Font capped by viewport width so long words fit on phones. The outer box only
    // centers; the inner one gets the stamp animation (its transform is anime's alone).
    const stamp = el("div", `display:flex; flex-direction:column; align-items:center; opacity:0;`, undefined, [
      el("div", `font-size:min(18px, 4vw); color:${subColor}; letter-spacing:0.25em;`, sub),
      el("div", `font-size:min(${size}px, ${Math.round(size / 6)}vw); line-height:0.95; font-weight:900; color:${color}; text-shadow:5px 6px 0px ${shadow}, 10px 14px 0px #000;`, rank),
    ]);
    const root = hudRoot(
      ctx,
      `position: absolute; top: ${top}%; left: 50%; transform: translate(-50%, -50%);
       pointer-events: none; font-family: Impact, sans-serif; white-space: nowrap;`,
      [stamp]
    );

    ctx.timeline.add(stamp, { opacity: [0, 1], scale: [3.2, 1], rotate: [14, 0], duration: 950, ease: "outElastic(1, 0.45)" }, offset);
    hudKeyframes(ctx, root, keyframes, offset);
    return () => root.remove();
  },
};

export const HudCyberTerminalModule: DeathModule = {
  id: "hud_cyber_terminal",
  name: "Cyber Monospace Terminal & EKG",
  category: "hud",
  description: "Terminal monocromo monospace, líneas de escaneo CRT y bio-monitor EKG flatline.",
  defaultParams: {
    terminalHeader: "// KERNEL PANIC: FATAL EXCEPTION",
  },
  paramSchema: [
    { name: "terminalHeader", label: "Header String", type: "string", default: "// KERNEL PANIC: FATAL EXCEPTION" },
  ],
  apply(ctx, params, keyframes, offset, _duration) {
    const hdr = sanitizeText(params.terminalHeader, 64, "// KERNEL PANIC: FATAL EXCEPTION");

    const svgNs = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNs, "svg");
    svg.setAttribute("width", "240");
    svg.setAttribute("height", "20");
    svg.setAttribute("viewBox", "0 0 240 20");
    const path = document.createElementNS(svgNs, "path");
    path.setAttribute("d", "M 0 10 L 60 10 L 70 2 L 80 18 L 90 10 L 240 10");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "#ff0055");
    path.setAttribute("stroke-width", "2");
    svg.appendChild(path);

    const root = hudRoot(
      ctx,
      `position: absolute; inset: 24px 36px; pointer-events: none; display: flex; flex-direction: column;
       justify-content: space-between; font-family: 'Courier New', monospace; color: #00f0ff; opacity: 0;`,
      [
        el("div", "border-left:3px solid #ff0055; padding-left:12px;", undefined, [
          el("div", "font-size:11px; color:#ff0055; font-weight:bold;", hdr),
          el("div", "font-size:22px; font-weight:900; color:#fff; text-shadow:2px 0 0 #ff0055, -2px 0 0 #00f0ff;", "SISTEMA CAÍDO · 0 LPM"),
        ]),
        el("div", "align-self:center; display:flex; align-items:center; gap:8px;", undefined, [svg]),
      ]
    );

    ctx.timeline.add(root, { opacity: [0, 1], translateY: [-16, 0], duration: 450, ease: "outCubic" }, offset);
    hudKeyframes(ctx, root, keyframes, offset);
    return () => root.remove();
  },
};

export const HudVisorFrameModule: DeathModule = {
  id: "hud_visor_frame",
  name: "Curved Helmet OS Visor Reticle",
  category: "hud",
  description: "Borde de visor curvo con brackets en las esquinas y telemetría de soporte vital.",
  defaultParams: {
    color: "#10b981",
  },
  paramSchema: [
    { name: "color", label: "Visor Frame Color", type: "string", default: "#10b981" },
  ],
  apply(ctx, params, keyframes, offset, _duration) {
    const col = sanitizeColor(params.color, "#10b981");
    const corner = (pos: string, sides: [string, string], radius: string) =>
      el("div", `position:absolute; ${pos} width:24px; height:24px; border-${sides[0]}:3px solid ${col}; border-${sides[1]}:3px solid ${col}; border-${radius}-radius:8px;`);

    const root = hudRoot(
      ctx,
      `position: absolute; inset: 20px; border: 1px solid rgba(16, 185, 129, 0.25); border-radius: 32px; pointer-events: none;
       box-shadow: inset 0 0 40px rgba(16, 185, 129, 0.12); opacity: 0;`,
      [
        corner("top:-2px; left:-2px;", ["top", "left"], "top-left"),
        corner("top:-2px; right:-2px;", ["top", "right"], "top-right"),
        corner("bottom:-2px; left:-2px;", ["bottom", "left"], "bottom-left"),
        corner("bottom:-2px; right:-2px;", ["bottom", "right"], "bottom-right"),
      ]
    );

    ctx.timeline.add(root, { opacity: [0, 1], scale: [0.98, 1], duration: 600, ease: "outCubic" }, offset);
    hudKeyframes(ctx, root, keyframes, offset);
    return () => root.remove();
  },
};

export const HudActionButtonsModule: DeathModule = {
  id: "hud_action_buttons",
  name: "Respawn & Spectator Prompts",
  category: "hud",
  description: "Botones interactivos de acción táctica: Reaparecer [Space] y Modo Espectador [E].",
  defaultParams: {
    respawnText: "REAPARECER (05s)",
  },
  paramSchema: [
    { name: "respawnText", label: "Button Label", type: "string", default: "REAPARECER (05s)" },
  ],
  apply(ctx, params, keyframes, offset, _duration) {
    const txt = sanitizeText(params.respawnText, 32, "REAPARECER (05s)");

    const root = hudRoot(
      ctx,
      `position: absolute; bottom: 32px; right: 48px; display: flex; gap: 12px; pointer-events: auto; font-family: sans-serif; opacity: 0;`,
      [
        el("div", "background:#10b981; color:#030712; font-size:12px; font-weight:800; padding:10px 20px; border-radius:6px; cursor:pointer;", `[SPACE] ${txt}`),
        el("div", "background:rgba(15,23,42,0.85); border:1px solid #475569; color:#fff; font-size:12px; font-weight:800; padding:10px 16px; border-radius:6px; cursor:pointer;", "[E] ESPECTADOR"),
      ]
    );

    ctx.timeline.add(root, { opacity: [0, 1], translateY: [20, 0], duration: 500, ease: "outCubic" }, offset);
    hudKeyframes(ctx, root, keyframes, offset);
    return () => root.remove();
  },
};

// ============================================================================
// AUDIO MODULES
// ============================================================================

export const AudioTacticalPulseModule: DeathModule = {
  id: "audio_tactical_pulse",
  name: "Tactical Sub Heartbeat",
  category: "audio",
  description: "Pulso sub-grave de frecuencia cardíaca decreciente.",
  defaultParams: {},
  paramSchema: [],
  apply(ctx) {
    ctx.audio.playTactical?.();
  },
};

export const AudioPopCelebrationModule: DeathModule = {
  id: "audio_pop_celebration",
  name: "Pop Arcade Fanfare",
  category: "audio",
  description: "Acorde pop festivo de sintetizador.",
  defaultParams: {},
  paramSchema: [],
  apply(ctx) {
    ctx.audio.playBattleRoyale?.();
  },
};

export const AudioCyberGlitchModule: DeathModule = {
  id: "audio_cyber_glitch",
  name: "Cyber Glitch Synth",
  category: "audio",
  description: "Falla sintetizada con distorsión y oscilación cuadrada.",
  defaultParams: {},
  paramSchema: [],
  apply(ctx) {
    ctx.audio.playCyberpunk?.();
  },
};

// ============================================================================
// REGISTRATION HELPER
// ============================================================================

export const ALL_BUILTIN_MODULES: DeathModule[] = [
  // Camera
  CamGroundDollyModule,
  CamOrbit360Module,
  CamCraneOverheadModule,
  CamGlitchDesyncModule,
  CamFreeLookModule,
  // Character
  CharKinematicCollapseModule,
  CharComedicLaunchModule,
  CharBulletFreezeModule,
  // Effects
  FxShockwaveModule,
  FxWeaponDropModule,
  FxVoxelBurstModule,
  FxGlitchGhostsModule,
  FxPowerDrainModule,
  // HUD
  HudTacticalRibbonModule,
  HudSniperReticleModule,
  HudStampedRankModule,
  HudCyberTerminalModule,
  HudVisorFrameModule,
  HudActionButtonsModule,
  // Audio
  AudioTacticalPulseModule,
  AudioPopCelebrationModule,
  AudioCyberGlitchModule,
];
