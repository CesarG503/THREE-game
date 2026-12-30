import { fadeStep } from "./characterFade";
import { isTextInput } from "../input/InteractionCoordinator";
import { canToggleCameraWithTab } from "../input/keyboardGuards";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import type { CameraMode, CameraModeEventDetail, CameraPauseEventDetail } from "../types";
import { blendCameraSettings, type CameraProfile, type CameraSettings } from "./cameraProfiles";
import { ScopeSettings } from "./scope/ScopeSettings";

/** How far a collision may tilt the view away from where the player is looking, in radians. */
const MAX_COLLISION_TILT = 0.45;

interface CameraBound { object: THREE.Object3D; center: THREE.Vector3 | null; radius: number; still: boolean }
/** How far beyond its arm the camera looks: the pivot rises over the character and trails behind it. */
const CAMERA_TRAIL = 5;
const BUILT = new Set(["wall", "floor", "ramp", "stairs", "cylinder", "sphere", "cone", "block", "cube"]);

export class CameraController {
  public cycleCameraCallback: (() => boolean) | null = null;
  private events = new AbortController();
  private lockPending = false;
  private lockInvalidated = false;
  camera: THREE.Camera;
  domElement: HTMLElement;
  mode: CameraMode;
  lastThirdPersonMode: CameraMode;
  currentCollisionDistance: number;
  recoveryFraming = 0;
  _character: any;
  collidableCache: THREE.Object3D[];
  lastCacheTime: number;
  private readonly cameraRaycaster = new THREE.Raycaster();
  private readonly cameraIntersectionBuffer: THREE.Intersection[] = [];
  private readonly cameraRayCandidates: THREE.Object3D[] = [];
  private readonly candidateClosest = new THREE.Vector3();
  private readonly meshRayChunks = new WeakMap<THREE.BufferGeometry, { elementCount: number; positionVersion: number; chunks: Array<{ start: number; count: number; box: THREE.Box3 }> }>();
  private readonly meshLocalRay = new THREE.Ray();
  private readonly meshInverse = new THREE.Matrix4();
  private readonly meshBoxHit = new THREE.Vector3();
  private cameraBoundsReady = false;
  private readonly cameraBounds: CameraBound[] = [];
  private cameraBoundsFrom: THREE.Object3D[] | null = null;
  /** The ones close enough to matter in this frame, and how far from the target that holds. */
  private readonly nearBounds: CameraBound[] = [];
  private nearReach = 0;
  freeFlyPosition: THREE.Vector3;
  freeFlySpeed: number;
  isFirstPerson: boolean;
  thirdPersonDistance: number;
  thirdPersonHeight: number;
  alwaysRotateThirdPerson: boolean;
  minDistance: number;
  maxDistance: number;
  // Clearance relative to the local surface, in metres.
  minCameraHeight: number;
  private readonly wallRay = new RAPIER.Ray({x:0,y:0,z:0}, {x:0,y:0,z:1});
  private readonly floorRay = new RAPIER.Ray({x:0,y:0,z:0}, {x:0,y:-1,z:0});
  private readonly floorStart = new THREE.Vector3();
  private readonly down = new THREE.Vector3(0,-1,0);
  firstPersonHeight: number;
  firstPersonForwardOffset: number;
  theta: number;
  phi: number;
  minPhi: number;
  maxPhi: number;
  isRightMouseDown: boolean;
  isRightNavigating = false;
  rightClickStartX: number | null = null;
  rightClickStartY: number | null = null;
  rightDragThreshold = 6;
  lastMouseX: number | null = null;
  lastMouseY: number | null = null;
  rotationSpeed: number;
  smoothing: number;
  target: THREE.Vector3;
  currentPosition: THREE.Vector3;
  currentLookAt: THREE.Vector3;
  horizontalOffset: number;
  verticalOffset: number;
  enableDynamicOffset: boolean;
  fpYaw: number;
  fpPitch: number;
  maxPitch: number;
  manualPitchDelta: number;
  fpInvertAxisX: boolean;
  fpInvertAxisY: boolean;
  tpInvertAxisX: boolean;
  tpInvertAxisY: boolean;
  isPaused: boolean;
  isUIOpen: boolean;
  uiCheckCallback: (() => boolean) | null = null;
  lastCharacterPos: THREE.Vector3 | null;
  dynamicOffset: number;
  smoothedStrafe: number;
  gravityUp: THREE.Vector3;
  gravityQuaternion: THREE.Quaternion;
  yawConstraint: { centerYaw: number; maxHalfAngle: number } | null = null;
  private vehicleSurfaceRotation: THREE.Quaternion | null = null;
  private vehicleViewTilt = new THREE.Quaternion();
  private vehicleTiltAxis = new THREE.Vector3(0, 0, 1);
  private vehicleTiltSpeed = 0;
  private vehicleTiltSign = 1;
  private readonly defaultProfile: { distance: number; height: number; horizontalOffset: number; fov: number | null; smoothing: number; minPhi: number; maxPhi: number };
  private profileBlend: { from: CameraSettings; to: CameraSettings; elapsed: number; duration: number } | null = null;
  /** Fixed world yaw from the active camera profile (radians); vehicles' own constraint wins while set. */
  profileYawLock: number | null = null;
  private profileBaseFov: number | null = null;
  private profileSpeedFov = 0;
  private profileRestoreMode: CameraMode | null = null;
  /** Nearest other subject for "pair" framing; set by the game (remote players) or the preview stage. */
  pairTargetProvider: ((from: THREE.Vector3) => THREE.Vector3 | null) | null = null;
  private profileFraming: "single" | "pair" = "single";
  pillarHeight=0;
  private rideBlend=0;
  vortexActive=false;
  vortexFloor?: number;
  private vortexLift=0;
  private vortexShoulder=0;
  private vortexBlend=0;
  private pairExtraDistance = 0;
  private pairMidpoint = new THREE.Vector3();
  /** Profile in control of the view (null = engine defaults). Read by the panel to say what is active. */
  activeProfileId: string | null = null;
  private profileBehavior: "modern" | "standard" = "modern";
  /** Smoothed follow point: `smoothing` is a lag time (0 = rigid), frame-rate independent and bounded. */
  private followPoint: THREE.Vector3 | null = null;
  /** Pitch/yaw eased together with distance/FOV during a smooth profile transition. */
  private orientBlend: { phi0: number; theta0: number; elapsed: number; duration: number; phiTo?: number } | null = null;
  /** Pitch the player had before a profile locked it (isometric, top-down...): given back when the lock ends. */
  private phiBeforeLock: number | null = null;
  private smoothedSpeed = 0;
  private lastSpeedPos: THREE.Vector3 | null = null;
  private orientationMode: "free" | "auto" | "locked" = "free";
  orientationSuppressed = false;
  private orientationReference: "target-heading" | "movement" | "world" = "target-heading";
  private recenterDelay = 1.5;
  private recenterSpeed = 3;
  private recenterDeadZone = THREE.MathUtils.degToRad(4);
  private recenterPitch = false;
  private anticipationSeconds = 0;
  private anticipationVelocity = new THREE.Vector3();
  private anticipationOffset = new THREE.Vector3();
  private maxAngularLag = THREE.MathUtils.degToRad(24);
  private previousHeading: number | null = null;
  private collisionResponse: "rise" | "pull-in" | "none" = "rise";
  private collisionMinDistance = 1.5;
  private collisionMaxRise = 1;
  private collisionRecoverSpeed = 6;
  private currentCollisionRise = 0;
  /** How much of the shoulder offset fits beside the character right now (1 = all of it). */
  private shoulderRoom = 1;
  private peek = 0;
  private lastTheta: number | null = null;
  private yawRate = 0;
  private lastHeight: number | null = null;
  private climbRate = 0;
  private stairRoom = 1;
  /** Distance the wheel asked for, while the camera is on its way there. */
  private zoomTarget: number | null = null;
  private armBlocked = false;
  /** Share of the arm's height given up to pass under a lintel. */
  private armCut = 0;
  /** Part of that offset worth keeping so the camera sees the character from a comfortable distance (eased). */
  private manualInputAge = 0;
  private manualLookActive = false;
  /** Current recentering speed on foot (rad/s): it builds up and dies down instead of starting at full speed. */
  private recenterRate = 0;
  private previousOrientationPosition: THREE.Vector3 | null = null;

  /** Seeds a newly attached preview from its real subject instead of easing from the sample scene. */
  seedFollowTarget(position: THREE.Vector3) {
    (this.followPoint ??= new THREE.Vector3()).copy(position);
    (this.lastCharacterPos ??= new THREE.Vector3()).copy(position);
    (this.previousOrientationPosition ??= new THREE.Vector3()).copy(position);
    this.dynamicOffset = 0;
    this.smoothedStrafe = 0;
    this.anticipationVelocity.set(0, 0, 0);
    this.anticipationOffset.set(0, 0, 0);
    this.previousHeading = null;
  }

  constructor(camera: THREE.Camera, domElement: HTMLElement) {
    this.camera = camera;
    this.domElement = domElement;

    // Camera modes
    this.mode = 'third-person-collision';
    this.lastThirdPersonMode = 'third-person-collision';
    this.isFirstPerson = false;
    this.currentCollisionDistance = 1.5;
    this._character = null;
    this.collidableCache = [];
    this.lastCacheTime = -Infinity;
    this.freeFlyPosition = new THREE.Vector3();
    this.freeFlySpeed = 20.0;

    // Third person settings
    this.thirdPersonDistance = 1.5;
    this.thirdPersonHeight = 2;
    this.alwaysRotateThirdPerson = true;
    this.minDistance = 1.5;
    this.maxDistance = 20;
    this.minCameraHeight = 0.5;

    // First person settings
    this.firstPersonHeight = 1.5;
    this.firstPersonForwardOffset = 0.3;

    this.theta = 0;
    this.phi = Math.PI / 4;
    this.minPhi = -Math.PI / 3;
    this.maxPhi = Math.PI / 2.2;

    // Mouse control
    this.isRightMouseDown = false;
    this.rotationSpeed = 0.004;
    this.smoothing = 0; // follow lag: 0 = rigid (engine default), 1 = 0.4 s

    // Target position (character position)
    this.target = new THREE.Vector3();
    this.currentPosition = new THREE.Vector3();
    this.currentLookAt = new THREE.Vector3();

    this.horizontalOffset = 0.4;
    this.verticalOffset = 0;
    this.enableDynamicOffset = false;

    // First person look direction
    this.fpYaw = 0;
    this.fpPitch = 0;
    this.maxPitch = Math.PI / 2 - 0.35;

    // Track manual pitch changes to cancel recoil recovery
    this.manualPitchDelta = 0;

    // Axis settings
    this.fpInvertAxisX = false;
    this.fpInvertAxisY = false;
    this.tpInvertAxisX = false;
    this.tpInvertAxisY = false;

    this.isPaused = false;
    this.isUIOpen = false;
    this.gravityUp = new THREE.Vector3(0, 1, 0);
    this.gravityQuaternion = new THREE.Quaternion();

    this.defaultProfile = {
      distance: this.thirdPersonDistance,
      height: this.thirdPersonHeight,
      horizontalOffset: this.horizontalOffset,
      fov: "fov" in camera && typeof camera.fov === "number" ? camera.fov : null,
      smoothing: this.smoothing,
      minPhi: this.minPhi,
      maxPhi: this.maxPhi,
    };

    this.setupEventListeners();
  }

  get character() {
    return this._character;
  }

  set character(value: any) {
    this._character = value;
    this.collidableCache = [];
    this.lastCacheTime = -Infinity;
  }

  getThirdPersonSettings() {
    return {
      distance: this.thirdPersonDistance,
      height: this.thirdPersonHeight,
      shoulder: this.horizontalOffset,
      fov: "fov" in this.camera && typeof this.camera.fov === "number" ? this.camera.fov : 75,
      smoothing: this.smoothing,
    };
  }

  applyProfile(profile: CameraProfile | null, options: { immediate?: boolean } = {}) {
    this.zoomTarget = null;
    const prevBehavior = this.profileBehavior;
    this.profileBehavior = profile?.behavior === "standard" ? "standard" : "modern";
    if (this.profileBehavior !== prevBehavior) {
      this.currentCollisionRise = 0;
      this.shoulderRoom = 1;
      this.peek = 0;
      this.armCut = 0;
      this.stairRoom = 1;
    }
    const settings = profile ?? this.defaultProfile;
    const target: CameraSettings = { distance: settings.distance, height: settings.height, shoulder: profile ? profile.shoulder : this.defaultProfile.horizontalOffset,
      fov: settings.fov ?? this.getThirdPersonSettings().fov, smoothing: settings.smoothing };
    ScopeSettings.defaultFov = target.fov;
    const duration = profile?.transitionSeconds ?? 0.6;
    if (options.immediate || profile?.transition === "cut" || duration === 0) {
      this.profileBlend = null;
      this.applyCameraSettings(target);
      // A cut must begin at its requested camera arm. Carrying the controller's
      // constructor default (1.5 m) into the first frame creates a misleading
      // close-up before collision recovery eases toward the profile distance.
      // The next update still raycasts and pulls in immediately if the map blocks it.
      this.currentCollisionDistance = target.distance;
      this.currentCollisionRise = 0;
    } else {
      this.profileBlend = { from: this.getThirdPersonSettings(), to: target, elapsed: 0, duration };
    }
    this.activeProfileId = profile?.id ?? null;
    this.orientationMode = profile?.orientationMode ?? "free";
    // A locked role camera owns yaw; stale aim constraints must not prevent it
    // from converging to the character heading after a live profile edit.
    if (this.orientationMode === "locked") this.yawConstraint = null;
    this.orientationReference = profile?.orientationReference ?? "target-heading";
    this.recenterDelay = profile?.recenterDelaySeconds ?? 1.5;
    this.recenterSpeed = profile?.recenterSpeed ?? 3;
    this.recenterDeadZone = THREE.MathUtils.degToRad(profile?.recenterDeadZoneDeg ?? 4);
    this.recenterPitch = profile?.recenterPitch ?? false;
    this.anticipationSeconds = profile?.anticipationSeconds ?? 0;
    this.anticipationVelocity.set(0, 0, 0);
    this.anticipationOffset.set(0, 0, 0);
    this.maxAngularLag = THREE.MathUtils.degToRad(profile?.maxAngularLagDeg ?? 24);
    this.previousHeading = null;
    // Pre-contract profiles use the safe third-person default, rise.
    this.collisionResponse = profile?.collisionResponse ?? "rise";
    this.collisionMinDistance = profile?.collisionMinDistance ?? 1.5;
    this.collisionMaxRise = profile ? (profile.collisionMaxRise ?? 3) : 1;
    this.collisionRecoverSpeed = profile?.collisionRecoverSpeed ?? 6;
    this.manualInputAge = 0;
    this.recenterRate = 0;
    this.manualLookActive = false;
    const topDown = profile?.style === "top-down";
    this.minPhi = profile?.pitchMin ?? (topDown ? 1.2 : this.defaultProfile.minPhi);
    this.maxPhi = profile?.pitchMax ?? (topDown ? 1.2 : this.defaultProfile.maxPhi);
    // Leaving a pitch-locked view gives the player back the pitch they had; entering one remembers it.
    const locks = this.minPhi !== this.defaultProfile.minPhi || this.maxPhi !== this.defaultProfile.maxPhi;
    let phiTo: number | undefined;
    if (locks) this.phiBeforeLock ??= this.phi;
    else if (this.phiBeforeLock !== null) { phiTo = this.phiBeforeLock; this.phiBeforeLock = null; }
    // A smooth transition eases pitch and yaw too; a cut (or immediate) snaps them.
    this.orientBlend = this.profileBlend ? { phi0: this.phi, theta0: this.theta, elapsed: 0, duration, phiTo } : null;
    if (!this.orientBlend) this.phi = Math.max(this.minPhi, Math.min(this.maxPhi, phiTo ?? this.phi));
    const yawLock = profile?.yawLock ?? (topDown ? 0 : null);
    this.profileYawLock = typeof yawLock === "number" ? THREE.MathUtils.degToRad(yawLock) : null;
    this.profileBaseFov = target.fov;
    this.profileSpeedFov = profile?.speedFov ?? 0;
    this.profileFraming = profile?.framing === "pair" ? "pair" : "single";
    // First person and top-down force a mode; the mode in use before is restored when the profile stops forcing it.
    // Fixed-angle views (top-down, isometric, side) skip wall collision: shrinking the arm would break their framing.
    const forced: CameraMode | null = profile?.style === "first-person" ? "first-person" : topDown || this.profileYawLock !== null ? "third-person-free" : null;
    if (forced) {
      this.profileRestoreMode ??= this.mode;
      if (this.mode !== forced) this.setCameraMode(forced, false);
    } else if (this.profileRestoreMode) {
      const restore = this.profileRestoreMode;
      this.profileRestoreMode = null;
      if (this.mode !== restore) this.setCameraMode(restore, false);
    }
    if (!this.orientBlend) this.enforceYawConstraint();
  }

  /** Advances a smooth transition's pitch/yaw toward the new profile's limits and yaw lock. */
  private updateOrientBlend(dt: number): boolean {
    const blend = this.orientBlend;
    if (!blend || this.isFirstPerson || this.mode === "free-fly") { this.orientBlend = null; return false; }
    blend.elapsed += Math.min(dt, 0.1);
    const t = Math.min(1, blend.elapsed / blend.duration);
    const k = t * t * (3 - 2 * t);
    const phiTarget = Math.max(this.minPhi, Math.min(this.maxPhi, blend.phiTo ?? blend.phi0));
    this.phi = blend.phi0 + (phiTarget - blend.phi0) * k;
    if (this.profileYawLock !== null && !this.yawConstraint) {
      const d = Math.atan2(Math.sin(this.profileYawLock - blend.theta0), Math.cos(this.profileYawLock - blend.theta0));
      this.theta = blend.theta0 + d * k;
    }
    if (t >= 1) this.orientBlend = null;
    return true;
  }

  private get framedPitch() {
    if(this.rideBlend>.001) return THREE.MathUtils.lerp(this.phi,Math.max(.82,this.phi),this.rideBlend);
    if(!this.vortexBlend || this.vortexActive && this.vortexFloor===undefined)return this.phi;
    const pitch=THREE.MathUtils.lerp(this.phi,.04,.78*this.vortexBlend);
    return THREE.MathUtils.clamp(pitch,this.minPhi,this.maxPhi);
  }

  /** Pair framing: follow the midpoint and pull back with the separation (bounded by the profile's max distance). */
  private framePair(characterPosition: THREE.Vector3, dt: number): THREE.Vector3 {
    let extra = 0;
    let subject = characterPosition;
    if (this.profileFraming === "pair") {
      const other = this.pairTargetProvider?.(characterPosition);
      const gap = other ? other.distanceTo(characterPosition) : Infinity;
      if (other && Number.isFinite(gap) && gap < 30) {
        subject = this.pairMidpoint.copy(characterPosition).add(other).multiplyScalar(0.5);
        extra = Math.min(Math.max(0, 20 - this.thirdPersonDistance), gap * 0.6);
      }
    }
    const blend=1-Math.exp(-4*Math.min(dt,.1));
    this.rideBlend+=((this.pillarHeight>0?1:0)-this.rideBlend)*(1-Math.exp(-7*Math.min(dt,.1)));
    if(this.rideBlend>.001){
      extra=Math.max(extra,Math.max(0,13+this.pillarHeight*.53-this.thirdPersonDistance)*this.rideBlend);
      subject=this.pairMidpoint.copy(subject);
      subject.y-=Math.min(3.5,this.pillarHeight*.18)*this.rideBlend;
    }
    this.vortexBlend+=((this.vortexActive?1:0)-this.vortexBlend)*blend;
    const lift=this.vortexFloor===undefined ? 0 : THREE.MathUtils.clamp(this.vortexFloor-subject.y,0,10);
    const shoulder=this.vortexActive && this.vortexFloor===undefined ? 3.45 : 0;
    this.vortexShoulder+=(shoulder-this.vortexShoulder)*blend;
    this.vortexLift+=(lift-this.vortexLift)*blend;
    if(this.vortexBlend>.001){
      extra=Math.max(extra,Math.max(0,10.5-this.thirdPersonDistance)*this.vortexBlend);
      subject=this.pairMidpoint.copy(subject);
      subject.y+=(1.32+this.vortexLift)*this.vortexBlend;
    }
    this.pairExtraDistance += (extra - this.pairExtraDistance) * (1 - Math.exp(-4 * Math.min(dt, 0.1)));
    return subject;
  }

  /** Speed-driven FOV for chase profiles; feeds the scope's base FOV so aiming still returns to it. */
  private updateSpeedFov(characterPosition: THREE.Vector3, dt: number) {
    if (!this.profileSpeedFov || this.profileBaseFov === null || !(dt > 0)) { this.lastSpeedPos = null; this.smoothedSpeed = 0; return; }
    const speed = this.lastSpeedPos ? characterPosition.distanceTo(this.lastSpeedPos) / dt : 0;
    (this.lastSpeedPos ??= new THREE.Vector3()).copy(characterPosition);
    this.smoothedSpeed += ((Number.isFinite(speed) ? Math.min(speed, 60) : 0) - this.smoothedSpeed) * Math.min(1, 4 * dt);
    // Keep the speed cue progressing above 150 km/h (41.7 m/s), rather
    // than reaching its maximum already at 108 km/h.
    ScopeSettings.defaultFov = Math.min(120, this.profileBaseFov + this.profileSpeedFov * Math.min(1, this.smoothedSpeed / 60));
  }

  private applyCameraSettings(settings: CameraSettings) {
    this.thirdPersonDistance = settings.distance;
    this.thirdPersonHeight = settings.height;
    this.horizontalOffset = settings.shoulder;
    this.smoothing = settings.smoothing;
    if ("fov" in this.camera && typeof this.camera.fov === "number") {
      this.camera.fov = settings.fov;
      if (this.camera instanceof THREE.PerspectiveCamera) this.camera.updateProjectionMatrix();
    }
  }

  private get lookSpeed() { return this.rotationSpeed * (this._character?.game?.rifts?.turnScale ?? 1); }

  handleTouchLook(deltaX: number, deltaY: number) {
    if (this.isPaused || this.isUIOpen || this.uiCheckCallback?.() || (!deltaX && !deltaY)) return;
    if (this.isFirstPerson) {
      const oldPitch = this.fpPitch;
      this.fpYaw -= deltaX * this.lookSpeed * (this.fpInvertAxisX ? -1 : 1);
      this.fpPitch -= deltaY * this.lookSpeed * (this.fpInvertAxisY ? -1 : 1);
      this.fpPitch = Math.max(-this.maxPitch, Math.min(this.maxPitch, this.fpPitch));
      this.manualPitchDelta += this.fpPitch - oldPitch;
    } else {
      const oldPhi = this.phi;
      if (this.orientationMode !== "locked") this.theta -= deltaX * this.lookSpeed * (this.tpInvertAxisX ? -1 : 1);
      this.phi += deltaY * this.lookSpeed * (this.tpInvertAxisY ? -1 : 1);
      const minP = this.mode === "free-fly" ? (-Math.PI / 2 + 0.01) : this.minPhi;
      const maxP = this.mode === "free-fly" ? (Math.PI / 2 - 0.01) : this.maxPhi;
      this.phi = Math.max(minP, Math.min(maxP, this.phi));
      this.manualPitchDelta -= this.phi - oldPhi;
    }
    if (deltaX || deltaY) { this.manualInputAge = 0; this.recenterRate = 0; this.manualLookActive = true; }
    this.enforceYawConstraint();
  }

  setupEventListeners() {
    window.addEventListener("blur", () => {
      this.isRightMouseDown = false;
      this.isRightNavigating = false;
      this.rightClickStartX = null;
      this.rightClickStartY = null;
      this.lastMouseX = null;
      this.lastMouseY = null;
      this.unlock();
    }, { signal: this.events.signal });
    document.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTextInput(e.target) || e.repeat) return;
      if (
        e.code === "Tab" &&
        canToggleCameraWithTab({
          isPaused: this.isPaused,
          isUIOpen: this.isUIOpen,
          isDead: this._character?.isDead,
          deathScreenVisible: document.getElementById("viper-death-screen")?.style.display === "flex",
        })
      ) {
        e.preventDefault();
        if (!this.cycleCameraCallback?.()) this.toggleCameraMode();
      }
      if (e.code === "Escape") {
        e.preventDefault();
        this.togglePause();
      }
    }, { signal: this.events.signal });

    this.domElement.addEventListener("mousedown", (e: MouseEvent) => {
      if (e.button === 2 && !this.isPaused) {
        const aiming = !!this.character?.isHoldingAimWeapon?.();
        if (aiming && (this.isUIOpen || this.uiCheckCallback?.())) return;
        this.isRightMouseDown = true;
        this.isRightNavigating = aiming;
        if (aiming) this.safeRequestPointerLock();
        this.rightClickStartX = e.clientX;
        this.rightClickStartY = e.clientY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    }, { signal: this.events.signal });

    document.addEventListener("mouseup", (e: MouseEvent) => {
      if (e.button === 2) {
        const wasNavigating = this.isRightNavigating;
        this.isRightMouseDown = false;
        this.isRightNavigating = false;
        this.rightClickStartX = null;
        this.rightClickStartY = null;
        this.lastMouseX = null;
        this.lastMouseY = null;
        const isUIActive = this.isUIOpen || !!this.uiCheckCallback?.();
        if (wasNavigating && !this.isFirstPerson && !this.alwaysRotateThirdPerson && !isUIActive) {
          this.unlock();
        }
      }
    }, { signal: this.events.signal });

    document.addEventListener("mousemove", (e: MouseEvent) => {
      if (this.events.signal.aborted || this.isPaused) return;

      const isUIActive = this.isUIOpen || !!this.uiCheckCallback?.();
      if (isUIActive && !this.isRightMouseDown) return;
      if (isTextInput(document.activeElement)) return;

      if (this.isRightMouseDown && !this.isRightNavigating) {
        if (this.rightClickStartX !== null && this.rightClickStartY !== null && e.clientX !== undefined && e.clientY !== undefined) {
          const dist = Math.hypot(e.clientX - this.rightClickStartX, e.clientY - this.rightClickStartY);
          if (dist > (this.rightDragThreshold ?? 6)) {
            this.isRightNavigating = true;
            if (!this.alwaysRotateThirdPerson && !isUIActive) {
              this.safeRequestPointerLock();
            }
          }
        }
      }

      const isLocked = document.pointerLockElement === this.domElement;
      const canRotate = this.isRightNavigating || (!isUIActive && isLocked && (
        this.isFirstPerson ||
        this.alwaysRotateThirdPerson ||
        this.mode === 'free-fly'
      ));

      if (canRotate) {
        let movementX = e.movementX;
        let movementY = e.movementY;

        if (
          movementX === undefined ||
          movementY === undefined ||
          (movementX === 0 && movementY === 0 && this.lastMouseX !== null && this.lastMouseY !== null && (e.clientX !== this.lastMouseX || e.clientY !== this.lastMouseY))
        ) {
          if (this.lastMouseX !== null && this.lastMouseY !== null && e.clientX !== undefined && e.clientY !== undefined) {
            movementX = e.clientX - this.lastMouseX;
            movementY = e.clientY - this.lastMouseY;
          }
        }
        if (e.clientX !== undefined && e.clientY !== undefined) {
          this.lastMouseX = e.clientX;
          this.lastMouseY = e.clientY;
        }

        if (!movementX && !movementY) return;

        if (this.isFirstPerson) {
          const oldPitch = this.fpPitch;
          this.fpYaw -= movementX * this.lookSpeed * (this.fpInvertAxisX ? -1 : 1);
          this.fpPitch -= movementY * this.lookSpeed * (this.fpInvertAxisY ? -1 : 1);
          this.fpPitch = Math.max(-this.maxPitch, Math.min(this.maxPitch, this.fpPitch));
          this.manualPitchDelta += this.fpPitch - oldPitch;
          this.enforceYawConstraint();
        } else {
          const oldPhi = this.phi;
          if (this.orientationMode !== "locked") this.theta -= movementX * this.lookSpeed * (this.tpInvertAxisX ? -1 : 1);
          this.phi += movementY * this.lookSpeed * (this.tpInvertAxisY ? -1 : 1);

          const minP = this.mode === 'free-fly' ? (-Math.PI / 2 + 0.01) : this.minPhi;
          const maxP = this.mode === 'free-fly' ? (Math.PI / 2 - 0.01) : this.maxPhi;
          this.phi = Math.max(minP, Math.min(maxP, this.phi));

          this.manualPitchDelta -= this.phi - oldPhi;
          this.enforceYawConstraint();
        }
        if (movementX || movementY) { this.manualInputAge = 0; this.recenterRate = 0; this.manualLookActive = true; }
      }
    }, { signal: this.events.signal });

    this.domElement.addEventListener("wheel", (e: WheelEvent) => {
      if (!this.isFirstPerson && !this.isPaused && !this.isUIOpen && !this.uiCheckCallback?.() && e.shiftKey) {
        e.preventDefault();

        let delta = Math.abs(e.deltaY) > 0 ? e.deltaY : e.deltaX;

        if (e.deltaMode === 1) {
          delta *= 40;
        }

        if (this.profileBehavior === "standard") {
          const normalizedDelta = Math.sign(delta) * Math.max(Math.abs(delta), 32);
          this.thirdPersonDistance += normalizedDelta * 0.0125;
          this.thirdPersonDistance = Math.max(this.minDistance, Math.min(this.maxDistance, this.thirdPersonDistance));
          this.zoomTarget = null;
          return;
        }

        // In proportion to the gesture: a wheel notch is about an eighth of the distance, a touchpad moves it bit by bit.
        delta = Math.max(-150, Math.min(150, delta));
        // Against a wall there is nowhere to move back to: do not save up a distance that would show later, all at once.
        if (delta > 0 && this.armBlocked) return;
        const from = this.zoomTarget ?? this.thirdPersonDistance;
        this.zoomTarget = Math.max(this.minDistance, Math.min(this.maxDistance, from * Math.exp(delta * 0.0013)));
      }
    }, { passive: false, signal: this.events.signal });

    this.domElement.addEventListener("contextmenu", (e: MouseEvent) => {
      e.preventDefault();
    }, { signal: this.events.signal });

    this.domElement.addEventListener("click", () => {
      if (!this.isPaused && !this.isUIOpen && (!this.uiCheckCallback || !this.uiCheckCallback())) {
        this.lock();
      }
    }, { signal: this.events.signal });

    document.addEventListener("pointerlockerror", () => { this.lockPending = false; }, { signal: this.events.signal });
    document.addEventListener("pointerlockchange", () => {
      const isLocked = document.pointerLockElement === this.domElement;
      this.lockPending = false;
      const isUIActive = this.isUIOpen || !!this.uiCheckCallback?.();
      if (isLocked && (this.lockInvalidated || this.isPaused || isUIActive)) document.exitPointerLock();
      if (!isLocked && !isUIActive) {
        this.isRightMouseDown = false;
        this.lastMouseX = null;
        this.lastMouseY = null;
      }
    }, { signal: this.events.signal });
  }

  safeRequestPointerLock() {
    if (this.events.signal.aborted || this.isPaused || this.isUIOpen || (this.uiCheckCallback && this.uiCheckCallback())) return;
    if (!this.domElement || typeof this.domElement.requestPointerLock !== "function") return;
    if (this.lockPending || document.pointerLockElement === this.domElement) return;
    this.lockPending = true;
    this.lockInvalidated = false;
    try {
      const promise = this.domElement.requestPointerLock();
      if (promise && typeof promise.catch === "function") {
        promise.then(() => {
          if (this.events.signal.aborted || this.lockInvalidated || this.isUIOpen || this.uiCheckCallback?.()) this.unlock();
        }).catch((err) => {
          this.lockPending = false;
          if (err.name !== "NotAllowedError" && err.name !== "SecurityError") {
            console.warn("[CameraController] requestPointerLock promise rejected:", err);
          }
        });
      }
    } catch (err) {
      this.lockPending = false;
      console.warn("[CameraController] requestPointerLock threw error:", err);
    }
  }

  lock() {
    if (this.events.signal.aborted || this.isPaused || this.isUIOpen || (this.uiCheckCallback && this.uiCheckCallback())) return;
    if (this.isFirstPerson || this.alwaysRotateThirdPerson) {
      this.safeRequestPointerLock();
    }
  }

  unlock() {
    if (this.lockPending) this.lockInvalidated = true;
    document.exitPointerLock();
  }

  togglePause() {
    this.isPaused = !this.isPaused;

    if (this.isPaused) {
      document.exitPointerLock();
    }

    const detail: CameraPauseEventDetail = {
      isPaused: this.isPaused,
      isFirstPerson: this.isFirstPerson,
      fpInvertAxisX: this.fpInvertAxisX,
      fpInvertAxisY: this.fpInvertAxisY,
      tpInvertAxisX: this.tpInvertAxisX,
      tpInvertAxisY: this.tpInvertAxisY
    };

    const event = new CustomEvent("gamePauseChanged", {
      detail
    });
    document.dispatchEvent(event);
  }

  setFpInvertAxisX(value: boolean) {
    this.fpInvertAxisX = value;
  }

  setFpInvertAxisY(value: boolean) {
    this.fpInvertAxisY = value;
  }

  setTpInvertAxisX(value: boolean) {
    this.tpInvertAxisX = value;
  }

  setTpInvertAxisY(value: boolean) {
    this.tpInvertAxisY = value;
  }

  setAlwaysRotateThirdPerson(value: boolean) {
    this.alwaysRotateThirdPerson = value;
    if (!value && !this.isFirstPerson && document.pointerLockElement === this.domElement) {
      document.exitPointerLock();
    }
  }

  setHorizontalOffset(value: number) {
    this.horizontalOffset = value;
  }

  setUIOpen(isOpen: boolean) {
    if (isOpen && this.lockPending) this.lockInvalidated = true;
    if (!isOpen && this.uiCheckCallback && this.uiCheckCallback()) {
      return;
    }
    if (this.isUIOpen === isOpen) return;
    this.isUIOpen = isOpen;

    if (!isOpen) {
      this.isRightMouseDown = false;
      this.lastMouseX = null;
      this.lastMouseY = null;
    }
    if (isOpen && typeof document !== "undefined" && document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  dispose() {
    this.events.abort();
    this.isRightMouseDown = false;
    this.lastMouseX = null;
    this.lastMouseY = null;
    this.unlock();
  }

  setSmoothing(value: number) {
    this.smoothing = value;
  }

  resume() {
    this.isPaused = false;
    if (this.isFirstPerson || this.alwaysRotateThirdPerson || this.mode === 'free-fly') {
      if (!this.isUIOpen && (!this.uiCheckCallback || !this.uiCheckCallback())) {
        this.safeRequestPointerLock();
      }
    }
  }

  setCameraMode(mode: CameraMode, requestLock: boolean = true) {
    if (this.isFirstPerson && mode !== 'first-person') {
      // What the third-person view remembered is from before looking through the eyes: start from the real place.
      this.followPoint = null;
      this.currentCollisionDistance = NaN;
      this.currentCollisionRise = 0;
      this.shoulderRoom = 1;
      this.peek = 0;
      this.armCut = 0;
      this.lastTheta = null;
      this.yawRate = 0;
      this.lastHeight = null;
      this.climbRate = 0;
      this.stairRoom = 1;
      this.lastCacheTime = -Infinity;
    }
    this.mode = mode;
    this.isFirstPerson = (mode === 'first-person');
    if (mode !== 'first-person') {
      this.lastThirdPersonMode = mode;
    }

    if (mode === 'free-fly') {
      this.freeFlyPosition.copy(this.camera.position);
      if (requestLock && !this.isPaused && !this.isUIOpen && (!this.uiCheckCallback || !this.uiCheckCallback())) {
        this.safeRequestPointerLock();
      }
    } else if (this.isFirstPerson) {
      if (requestLock && !this.isPaused && !this.isUIOpen && (!this.uiCheckCallback || !this.uiCheckCallback())) {
        this.safeRequestPointerLock();
      }
      this.fpYaw = this.theta;
      this.fpPitch = -this.phi;
      this.fpPitch = Math.max(-this.maxPitch, Math.min(this.maxPitch, this.fpPitch));
    } else {
      if (!this.alwaysRotateThirdPerson && requestLock) {
        document.exitPointerLock();
      }
      this.theta = this.fpYaw;
      this.phi = -this.fpPitch;
      this.phi = Math.max(this.minPhi, Math.min(this.maxPhi, this.phi));
    }

    const detail: CameraModeEventDetail = {
      isFirstPerson: this.isFirstPerson,
      cameraMode: this.mode
    };

    const event = new CustomEvent("cameraModeChanged", {
      detail
    });
    document.dispatchEvent(event);
  }

  toggleCameraMode() {
    if (this.isFirstPerson) {
      this.setCameraMode(this.lastThirdPersonMode);
    } else {
      this.setCameraMode('first-person');
    }
  }

  setYawConstraint(centerYaw: number | null, maxHalfAngle: number = (85 * Math.PI) / 180) {
    if (centerYaw === null || !Number.isFinite(centerYaw)) {
      this.yawConstraint = null;
    } else {
      this.yawConstraint = { centerYaw, maxHalfAngle };
      this.enforceYawConstraint();
    }
  }

  rotateYaw(deltaYaw: number) {
    if (!Number.isFinite(deltaYaw) || Math.abs(deltaYaw) < 0.00001) return;
    if (this.orientationMode === "locked") return;
    this.theta += deltaYaw;
    this.fpYaw += deltaYaw;
    this.manualInputAge = 0;
    if (this.yawConstraint) {
      this.yawConstraint.centerYaw += deltaYaw;
      this.enforceYawConstraint();
    }
  }

  enforceYawConstraint() {
    if (!this.yawConstraint) {
      if (this.profileYawLock === null || this.mode === "free-fly") return;
      if (this.isFirstPerson) this.fpYaw = this.profileYawLock; else this.theta = this.profileYawLock;
      return;
    }
    const { centerYaw, maxHalfAngle } = this.yawConstraint;
    const currentAim = this.isFirstPerson ? this.fpYaw : this.theta;
    const targetBodyRot = currentAim + Math.PI;
    let diff = Math.atan2(Math.sin(targetBodyRot - centerYaw), Math.cos(targetBodyRot - centerYaw));
    if (Math.abs(diff) > maxHalfAngle) {
      diff = Math.sign(diff) * maxHalfAngle;
      const clampedAim = centerYaw + diff - Math.PI;
      if (this.isFirstPerson) {
        this.fpYaw = clampedAim;
      } else {
        this.theta = clampedAim;
      }
    }
  }

  setGravityUpVector(up: THREE.Vector3) {
    if (!up || up.lengthSq() < 0.0001) return;
    this.gravityUp.copy(up).normalize();
    this.camera.up.copy(this.gravityUp);

    // Reconstruct gravityQuaternion from up for backwards compatibility
    let forward = new THREE.Vector3(0, 0, 1).projectOnPlane(this.gravityUp);
    if (forward.lengthSq() < 0.0001) {
      forward = new THREE.Vector3(1, 0, 0).projectOnPlane(this.gravityUp);
    }
    forward.normalize();
    const right = forward.clone().cross(this.gravityUp).normalize();
    const matrix = new THREE.Matrix4();
    matrix.makeBasis(right.clone().multiplyScalar(-1), this.gravityUp, forward);
    this.gravityQuaternion.setFromRotationMatrix(matrix);
  }

  setGravityQuaternion(q: THREE.Quaternion) {
    this.gravityQuaternion.copy(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q).normalize();
    this.gravityUp.copy(up);
    this.camera.up.copy(up);
  }

  /** Visual follow only. Riding a ceiling must not change world gravity, mouse
   * settings, or the existing camera behavior on floors and side walls. */
  setVehicleSurfaceRotation(rotation: THREE.Quaternion | null, surfaceSupported = false) {
    this.vehicleSurfaceRotation = surfaceSupported && rotation ? rotation.clone() : null;
  }

  private updateVehicleView(dt: number) {
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0;
    const desired = new THREE.Quaternion();
    if (this.vehicleSurfaceRotation) {
      const riderUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.vehicleSurfaceRotation);
      const alignment = THREE.MathUtils.clamp(this.gravityUp.dot(riderUp), -1, 1);
      const weight = THREE.MathUtils.smoothstep(-alignment, 0.05, 0.65);
      if (weight > 0) {
        const axis = this.gravityUp.clone().cross(riderUp);
        // Retain the approach direction at exactly 180°, where the cross
        // product vanishes; this avoids an arbitrary flip at the ceiling.
        if (axis.lengthSq() > 0.0001) {
          axis.normalize();
          this.vehicleTiltSign = axis.dot(this.vehicleTiltAxis) < 0 ? -1 : 1;
          // Near inversion the up-vector cross product is ill-conditioned:
          // tiny normal changes must not spin the camera's whole reference.
          if (alignment > -0.98) this.vehicleTiltAxis.lerp(axis.multiplyScalar(this.vehicleTiltSign), 1 - Math.exp(-8 * step)).normalize();
        } else if (Math.abs(this.vehicleTiltAxis.dot(this.gravityUp)) > 0.99) {
          this.vehicleTiltAxis.set(0, 0, -1).applyQuaternion(this.vehicleSurfaceRotation).normalize();
        }
        desired.setFromAxisAngle(this.vehicleTiltAxis, this.vehicleTiltSign * Math.acos(alignment) * weight);
      }
    }
    // Ease angular speed as well as orientation. This bounds both a sudden
    // contact change and the return to the horizon after leaving a ceiling.
    const angle = this.vehicleViewTilt.angleTo(desired);
    const targetSpeed = Math.min(4, angle * 7);
    this.vehicleTiltSpeed += THREE.MathUtils.clamp(targetSpeed - this.vehicleTiltSpeed, -16 * step, 16 * step);
    this.vehicleViewTilt.rotateTowards(desired, Math.min(angle, this.vehicleTiltSpeed * step));
    if (this.vehicleViewTilt.angleTo(new THREE.Quaternion()) < 0.00001) this.vehicleViewTilt.identity();
    this.camera.up.copy(this.gravityUp).applyQuaternion(this.vehicleViewTilt);
  }

  getGravityBasis(yaw: number) {
    const viewFrame = this.gravityQuaternion.clone().premultiply(this.vehicleViewTilt);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(viewFrame).normalize();
    const baseForward = new THREE.Vector3(0, 0, 1).applyQuaternion(viewFrame).normalize();
    const baseRight = new THREE.Vector3(-1, 0, 0).applyQuaternion(viewFrame).normalize();

    const forward = baseForward.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(baseRight, -Math.sin(yaw)).normalize();
    const right = baseRight.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(baseForward, Math.sin(yaw)).normalize();

    return { up, forward, right };
  }

  /** Object the camera follows that is not the character (the mounted vehicle): never a camera obstacle. */
  private collisionIgnoreRoot: THREE.Object3D | null = null;

  setCollisionIgnoreRoot(root: THREE.Object3D | null) {
    this.collisionIgnoreRoot = root;
    this.collidableCache = [];
    this.lastCacheTime = -Infinity;
  }

  isCollisionExcluded(object: THREE.Object3D): boolean {
    if (object.userData.riftDecoration) return true;
    if (this.collisionIgnoreRoot) {
      let isIgnored = object === this.collisionIgnoreRoot;
      if (!isIgnored) object.traverseAncestors((ancestor) => { if (ancestor === this.collisionIgnoreRoot) isIgnored = true; });
      if (isIgnored) return true;
    }
    if (this.character) {
      // Helper to traverse and check matching root model
      const isCharPart = (model: THREE.Object3D | null) => {
        if (!model) return false;
        let isPart = false;
        object.traverseAncestors((ancestor) => {
          if (ancestor === model) isPart = true;
        });
        return isPart || object === model;
      };

      if (
        isCharPart(this.character.glbModel?.model) ||
        isCharPart(this.character.polygonModel?.model) ||
        isCharPart(this.character.polygonModelSkin?.model)
      ) {
        return true;
      }
    }

    let parent: THREE.Object3D | null = object;
    while (parent) {
      if (parent.name && (
        parent.name.toLowerCase().includes("player") ||
        parent.name.toLowerCase().includes("character") ||
        parent.name.toLowerCase().includes("remote") ||
        parent.name.toLowerCase().includes("npc") ||
        parent.name.toLowerCase().includes("gizmo") ||
        parent.name.toLowerCase().includes("helper") ||
        parent.name.toLowerCase().includes("ghost") ||
        parent.name.toLowerCase().includes("aerial") ||
        parent.name.toLowerCase().includes("sky") ||
        parent.name.toLowerCase().includes("water") ||
        parent.name.toLowerCase().includes("cloud")
        || parent.name.toLowerCase().includes("solaratmosphere")
        || parent.name.toLowerCase().includes("sunmoonvisual")
      )) {
        return true;
      }

      if (parent.userData) {
        // Gameplay collision and camera obstruction are separate policies.
        // A hidden map object stays out of the camera ray unless its creator
        // explicitly opts it in; the physics body is untouched.
        const cameraOcclusion = parent.userData.cameraOcclusion ?? parent.userData.logicProperties?.cameraOcclusion;
        if (cameraOcclusion === true) return false;
        if (cameraOcclusion === false || parent.userData.invisible === true) return true;
        if (parent === object && parent.userData.mapObjectType === "road_track") {
          const road = parent.userData.roadSettings ?? parent.userData.logicProperties;
          const flat = road && !road.autoBridges?.length && !road.city &&
            Math.abs(Number(road.banking) || 0) < 0.01 &&
            Math.abs(Number(road.worldRotation?.x) || 0) < 0.001 &&
            Math.abs(Number(road.worldRotation?.z) || 0) < 0.001 &&
            (!Array.isArray(road.heightPoints) || road.heightPoints.every((point: any) => Math.abs(Number(point?.height) || 0) < 0.01));
          if (flat) return true;
        }
        if (parent.userData.isSensor || parent.userData.isTrigger || parent.userData.isPlayer || parent.userData.isActor || parent.userData.mapObjectType === "viper_actor" || parent.userData.ignoreRaycast || parent.userData.logicProperties?.isTraversable === true) {
          return true;
        }

        const type = parent.userData.mapObjectType;
        if (type === "checkpoint_collision" || parent.userData.logicProperties?.isTraversable === true) return true;
        if (type && [
          "spawn_point",
          "interaction_button",
          "gravity_sphere",
          "impulse_jump",
          "impulse_lateral",
          "impulse_neon",
          "gravity_pad",
          "farming_zone",
          "fuel_zone",
          "target",
          "logic_light",
          "movement_controller",
          "damage_controller",
          "logic_camera",
          "camera_panel",
          "logic_node",
          "marker",
          "waypoint",
          "projectile"
        ].includes(type)) {
          return true;
        }
      }
      parent = parent.parent;
    }
    return false;
  }

  update(
    characterPosition: THREE.Vector3 | null,
    characterRotation: number,
    dt: number,
    gravityUpOrQuaternion?: THREE.Vector3 | THREE.Quaternion | null,
    scene?: THREE.Scene,
    input?: any
  ) {
    if (this.profileBlend) {
      const blend = this.profileBlend;
      blend.elapsed += Math.min(dt, 0.1);
      this.applyCameraSettings(blendCameraSettings(blend.from, blend.to, blend.elapsed / blend.duration));
      if (blend.elapsed >= blend.duration) this.profileBlend = null;
    }
    if (!characterPosition) return;
    void characterRotation;

    if (gravityUpOrQuaternion) {
      if (gravityUpOrQuaternion instanceof THREE.Quaternion) {
        this.setGravityQuaternion(gravityUpOrQuaternion);
      } else {
        this.setGravityUpVector(gravityUpOrQuaternion);
      }
    } else {
      this.camera.up.copy(this.gravityUp);
    }

    if (this.mode !== 'free-fly') this.updateVehicleView(dt);

    this.target.copy(characterPosition);
    this.updateSpeedFov(characterPosition, dt);
    const blending = this.updateOrientBlend(dt);
    const step = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.1);
    if (!blending && !this.orientationSuppressed && !this.yawConstraint && !this.isFirstPerson && this.mode !== "free-fly" && this.activeProfileId !== null && this.orientationMode !== "free") {
      let reference = this.orientationReference === "world" ? 0 : characterRotation;
      if (this.orientationReference === "movement") {
        if (this.previousOrientationPosition && step > 0) {
          const dx = characterPosition.x - this.previousOrientationPosition.x;
          const dz = characterPosition.z - this.previousOrientationPosition.z;
          // Ignore sub-centimeter physics jitter so movement-reference chase doesn't flicker.
          if (dx * dx + dz * dz > 1e-4) reference = Math.atan2(-dx, -dz);
        }
        (this.previousOrientationPosition ??= new THREE.Vector3()).copy(characterPosition);
      }
      // theta is the camera's viewing yaw (the direction from the camera to
      // its target). The subject heading points out of the subject's front,
      // so the camera must use the opposite yaw to sit behind it.
      if (this.orientationReference !== "world") reference += Math.PI;
      if (this.orientationMode === "locked") {
        let targetHeading = reference;
        if (this.previousHeading !== null && step > 0) {
          const turn = Math.atan2(Math.sin(reference - this.previousHeading), Math.cos(reference - this.previousHeading));
          targetHeading += THREE.MathUtils.clamp(turn / step * 0.12, -THREE.MathUtils.degToRad(6), THREE.MathUtils.degToRad(6));
        }
        const d = Math.atan2(Math.sin(targetHeading - this.theta), Math.cos(targetHeading - this.theta));
        this.theta += THREE.MathUtils.clamp(d, -12 * step, 12 * step);
        const headingLag = Math.atan2(Math.sin(reference - this.theta), Math.cos(reference - this.theta));
        if (Math.abs(headingLag) > this.maxAngularLag) this.theta = reference - Math.sign(headingLag) * this.maxAngularLag;
        this.previousHeading = reference;
      } else if (this.orientationReference === "movement") {
        // On foot the heading flips with every key. The camera drifts behind a character that walks away, turns
        // slowly with one that strafes and stays put for one that walks towards it. It never jumps.
        this.manualInputAge += step;
        const d = Math.atan2(Math.sin(reference - this.theta), Math.cos(reference - this.theta)), away = Math.abs(d);
        const share = 1 - 0.75 * THREE.MathUtils.smoothstep(away, Math.PI / 4, Math.PI / 2) - 0.25 * THREE.MathUtils.smoothstep(away, Math.PI / 2, 2.4);
        const pending = Math.max(0, away - this.recenterDeadZone);
        const wanted = this.manualInputAge >= this.recenterDelay ? Math.sign(d) * Math.min(this.recenterSpeed * share, pending * 4) : 0;
        this.recenterRate += (wanted - this.recenterRate) * (1 - Math.exp(-6 * step));
        this.theta += this.recenterRate * step;
      } else {
        this.manualInputAge += step;
        if (this.manualInputAge >= this.recenterDelay) {
          const d = Math.atan2(Math.sin(reference - this.theta), Math.cos(reference - this.theta));
          if (Math.abs(d) > this.recenterDeadZone) this.theta += Math.sign(d) * Math.min(Math.abs(d) - this.recenterDeadZone, this.recenterSpeed * step);
          const headingLag = Math.atan2(Math.sin(reference - this.theta), Math.cos(reference - this.theta));
          if (this.manualLookActive) {
            // Ease smoothly back after a manual look instead of snapping in a single frame.
            if (Math.abs(headingLag) <= this.maxAngularLag) this.manualLookActive = false;
          } else if (Math.abs(headingLag) > this.maxAngularLag) {
            this.theta = reference - Math.sign(headingLag) * this.maxAngularLag;
          }
        }
      }
      if (this.recenterPitch && (this.orientationMode === "locked" || this.manualInputAge >= this.recenterDelay)) {
        const pitchTarget = Math.max(this.minPhi, Math.min(this.maxPhi, 0));
        this.phi += THREE.MathUtils.clamp(pitchTarget - this.phi, -this.recenterSpeed * step, this.recenterSpeed * step);
      }
    }
    if (step > 0) (this.previousOrientationPosition ??= new THREE.Vector3()).copy(characterPosition);
    if (!blending) this.enforceYawConstraint();
    // A profile's pitch limits hold every frame (recoil or scripts must not escape an isometric/side view).
    if (!blending && this.mode !== "free-fly" && !this.isFirstPerson && (this.minPhi !== this.defaultProfile.minPhi || this.maxPhi !== this.defaultProfile.maxPhi)) {
      this.phi = Math.max(this.minPhi, Math.min(this.maxPhi, this.phi));
    }

    if (this.mode === 'free-fly') {
      this.updateFreeFly(dt, input);
    } else if (this.isFirstPerson) {
      this.updateFirstPerson(characterPosition);
    } else if (this.profileBehavior === "standard") {
      const subject = this.smoothing > 0 ? this.follow(this.framePair(characterPosition, dt), dt) : this.framePair(characterPosition, dt);
      this.updateThirdPersonStandard(subject, dt, scene);
    } else {
      this.updateThirdPerson(this.follow(this.framePair(characterPosition, dt), dt), dt, scene);
    }
  }

  /**
   * Frame-rate independent follow lag. The lag never exceeds a bound (a fast vehicle is never left behind)
   * and a jump larger than a teleport threshold is a cut, not a slow glide.
   */
  private follow(subject: THREE.Vector3, dt: number): THREE.Vector3 {
    const lag = Math.max(0, Math.min(1, Number.isFinite(this.smoothing) ? this.smoothing : 0)) * 0.4;
    if (!this.followPoint || lag === 0) { (this.followPoint ??= new THREE.Vector3()).copy(subject); return this.followPoint; }
    const gap = this.followPoint.distanceTo(subject);
    if (gap > 8) { this.followPoint.copy(subject); return this.followPoint; } // teleport / respawn: cut
    this.followPoint.lerp(subject, 1 - Math.exp(-Math.max(0, Math.min(dt, 0.1)) / lag));
    // Fast jumps must not leave the subject above or below the viewport while
    // horizontal smoothing still gives the chase camera its usual weight.
    const verticalLag = this.followPoint.clone().sub(subject).dot(this.gravityUp);
    const maxVerticalLag = 0.35;
    if (Math.abs(verticalLag) > maxVerticalLag) {
      this.followPoint.addScaledVector(this.gravityUp, THREE.MathUtils.clamp(verticalLag, -maxVerticalLag, maxVerticalLag) - verticalLag);
    }
    // Short arms stay close, more so with little smoothing: a character that turns back must not run into the lens.
    const maxLag = Math.min(0.8 + 0.15 * this.thirdPersonDistance, (0.12 + 0.4 * this.smoothing) * this.thirdPersonDistance);
    const off = this.followPoint.distanceTo(subject);
    if (off > maxLag) this.followPoint.sub(subject).multiplyScalar(maxLag / off).add(subject);
    return this.followPoint;
  }

  updateFreeFly(dt: number, input?: any) {
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.theta);
    const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -this.phi);
    const rotation = new THREE.Quaternion().multiplyQuaternions(qYaw, qPitch);
    this.camera.quaternion.copy(rotation);

    if (input && input.keys) {
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(rotation).normalize();
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation).normalize();
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation).normalize();

      const speed = this.freeFlySpeed || 20.0;

      if (input.keys.forward) {
        this.freeFlyPosition.addScaledVector(forward, speed * dt);
      }
      if (input.keys.backward) {
        this.freeFlyPosition.addScaledVector(forward, -speed * dt);
      }
      if (input.keys.right) {
        this.freeFlyPosition.addScaledVector(right, speed * dt);
      }
      if (input.keys.left) {
        this.freeFlyPosition.addScaledVector(right, -speed * dt);
      }
      if (input.keys.jump) {
        this.freeFlyPosition.addScaledVector(up, speed * dt);
      }
      if (input.keys.crouch) {
        this.freeFlyPosition.addScaledVector(up, -speed * dt);
      }
    }

    this.camera.position.copy(this.freeFlyPosition);
    this.currentPosition.copy(this.freeFlyPosition);
  }

  updateFirstPerson(characterPosition: THREE.Vector3) {
    const { up, forward } = this.getGravityBasis(this.fpYaw);
    const headPosition = characterPosition.clone().addScaledVector(up, this.firstPersonHeight);

    this.camera.position.copy(headPosition);

    this.camera.position.addScaledVector(forward, this.firstPersonForwardOffset);

    const lookDirection = forward.clone().multiplyScalar(Math.cos(this.fpPitch)).addScaledVector(up, Math.sin(this.fpPitch));

    const lookAt = headPosition.clone().add(lookDirection);
    this.camera.lookAt(lookAt);
  }

  /** Built pieces with no engine, route or loose body: they only move while someone edits them. */
  private isStill(object: THREE.Object3D) {
    let root = object;
    while (root.parent && root.parent.parent) root = root.parent;
    const data = root.userData, logic = data.logicProperties;
    return data.isEditableMapObject === true && !logic?.waypoints && !logic?.sequences?.length && !logic?.enableRotation &&
      BUILT.has(data.mapObjectType) && (!data.rigidBody || (data.rigidBody.isValid?.() !== false && data.rigidBody.isFixed?.() === true));
  }

  private prepareCameraObstacleBounds(reach = Infinity) {
    const same = this.cameraBoundsFrom === this.collidableCache && reach !== Infinity;
    this.nearBounds.length = 0; this.nearReach = reach;
    if (same) {
      for (const bound of this.cameraBounds) {
        // In a big map nearly everything is far and still: placing it again every frame was most of the cost.
        if (bound.still && bound.center && bound.center.distanceToSquared(this.target) > (reach + bound.radius) ** 2) continue;
        if (bound.center) {
          const mesh = bound.object as THREE.Mesh, sphere = mesh.geometry.boundingSphere;
          mesh.updateWorldMatrix(true, false);
          if (sphere) { bound.center.copy(sphere.center).applyMatrix4(mesh.matrixWorld); bound.radius = sphere.radius * mesh.matrixWorld.getMaxScaleOnAxis() + 0.25; }
        }
        this.nearBounds.push(bound);
      }
      return;
    }
    this.cameraBoundsFrom = this.collidableCache;
    this.cameraBounds.length = 0;
    for (const object of this.collidableCache) {
      const mesh = object as THREE.Mesh;
      const geometry = mesh.geometry;
      if (!geometry || (mesh as any).isSkinnedMesh || (mesh as any).isInstancedMesh || geometry.morphAttributes?.position?.length) {
        this.cameraBounds.push({ object, center: null, radius: Infinity, still: false });
        continue;
      }
      mesh.updateWorldMatrix(true, false);
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const sphere = geometry.boundingSphere;
      if (!sphere) { this.cameraBounds.push({ object, center: null, radius: Infinity, still: false }); continue; }
      this.cameraBounds.push({ object, center: sphere.center.clone().applyMatrix4(mesh.matrixWorld), radius: sphere.radius * mesh.matrixWorld.getMaxScaleOnAxis() + 0.25, still: this.isStill(object) });
    }
    this.nearBounds.push(...this.cameraBounds); this.nearReach = Infinity;
  }

  private getMeshRayChunks(geometry: THREE.BufferGeometry) {
    const index = geometry.index;
    const position = geometry.getAttribute("position");
    const elementCount = index?.count ?? position?.count ?? 0;
    if (!position || elementCount < 960) return null;
    const positionVersion = "version" in position ? position.version : position.data.version;
    const cached = this.meshRayChunks.get(geometry);
    if (cached && cached.elementCount === elementCount && cached.positionVersion === positionVersion) return cached.chunks;
    const chunks: Array<{ start: number; count: number; box: THREE.Box3 }> = [];
    const vertex = new THREE.Vector3();
    for (let start = 0; start < elementCount; start += 192) {
      const count = Math.min(192, elementCount - start);
      const box = new THREE.Box3().makeEmpty();
      for (let i = start; i < start + count; i++) {
        vertex.fromBufferAttribute(position, index ? index.getX(i) : i);
        box.expandByPoint(vertex);
      }
      chunks.push({ start, count, box });
    }
    this.meshRayChunks.set(geometry, { elementCount, positionVersion, chunks });
    return chunks;
  }

  private raycastMeshChunks(mesh: THREE.Mesh, target: THREE.Intersection[]) {
    const geometry = mesh.geometry;
    const chunks = this.getMeshRayChunks(geometry);
    if (!chunks) { this.cameraRaycaster.intersectObject(mesh, false, target); return; }
    const originalStart = geometry.drawRange.start;
    const originalCount = geometry.drawRange.count;
    const originalEnd = originalStart + originalCount;
    this.meshInverse.copy(mesh.matrixWorld).invert();
    this.meshLocalRay.copy(this.cameraRaycaster.ray).applyMatrix4(this.meshInverse);
    try {
      for (const chunk of chunks) {
        const start = Math.max(chunk.start, originalStart);
        const end = Math.min(chunk.start + chunk.count, originalEnd);
        if (end <= start || !this.meshLocalRay.intersectBox(chunk.box, this.meshBoxHit)) continue;
        // Local intersection may lie beyond the short camera arm.
        if (!chunk.box.containsPoint(this.meshLocalRay.origin) &&
          this.meshBoxHit.clone().applyMatrix4(mesh.matrixWorld).distanceTo(this.cameraRaycaster.ray.origin) > this.cameraRaycaster.far + 0.5) continue;
        geometry.setDrawRange(start, end - start);
        this.cameraRaycaster.intersectObject(mesh, false, target);
      }
    } finally {
      geometry.setDrawRange(originalStart, originalCount);
    }
  }

  private raycastCameraObstacles(origin: THREE.Vector3, direction: THREE.Vector3, distance: number, near = 0.05) {
    this.cameraRaycaster.set(origin, direction);
    this.cameraRaycaster.near = near;
    this.cameraRaycaster.far = distance;
    this.cameraIntersectionBuffer.length = 0;
    this.cameraRayCandidates.length = 0;
    if (!this.cameraBoundsReady) this.prepareCameraObstacleBounds();
    // A ray that leaves the area looked at in this frame needs all of them.
    if (origin.distanceTo(this.target) + distance > this.nearReach) this.prepareCameraObstacleBounds();
    for (const bound of this.nearBounds) {
      if (!bound.center) { this.cameraRayCandidates.push(bound.object); continue; }
      this.cameraRaycaster.ray.closestPointToPoint(bound.center, this.candidateClosest);
      if (this.candidateClosest.distanceToSquared(bound.center) <= bound.radius * bound.radius &&
          this.candidateClosest.distanceToSquared(origin) <= (distance + bound.radius) ** 2) {
        this.cameraRayCandidates.push(bound.object);
      }
    }
    for (const object of this.cameraRayCandidates) {
      if (object.userData.riftWalls) {
        // The trench already has an accelerated triangle index in Rapier.
        const wall: RAPIER.Collider | undefined = object.userData.riftWalls();
        if (!wall?.isValid()) continue;
        this.wallRay.origin = origin;
        this.wallRay.dir = direction;
        const t = wall.castRay(this.wallRay, distance, false);
        if (t >= near && t <= distance) {
          this.cameraIntersectionBuffer.push({ object, distance: t, point: this.cameraRaycaster.ray.at(t, new THREE.Vector3()) });
        }
      } else if (object instanceof THREE.Mesh && !(object as any).isSkinnedMesh && !(object as any).isInstancedMesh && !object.geometry.morphAttributes?.position?.length) this.raycastMeshChunks(object, this.cameraIntersectionBuffer);
      else this.cameraRaycaster.intersectObject(object, false, this.cameraIntersectionBuffer);
    }
    this.cameraIntersectionBuffer.sort((a, b) => a.distance - b.distance);
    return this.cameraIntersectionBuffer;
  }

  private floorRevision?: number;
  private refreshCollidables(scene: THREE.Scene, reach: number) {
    const now = performance.now();
    if (!this.collidableCache || now - this.lastCacheTime > 500 || this.floorRevision !== scene.userData.floorRevision) {
      this.floorRevision = scene.userData.floorRevision;
      this.collidableCache = [];
      scene.traverse((child) => {
        if (child instanceof THREE.Mesh && !this.isCollisionExcluded(child)) this.collidableCache.push(child);
      });
      this.lastCacheTime = now;
    }
    this.prepareCameraObstacleBounds(reach);
    this.cameraBoundsReady = true;
  }

  /**
   * How solid the player's own character should be drawn, 0 to 1. They fade as the camera comes up against their head,
   * and when looking straight down through their eyes, where the chest would cover the floor.
   */
  fadeSubject(dt: number): number {
    if (this.profileBehavior === "standard") return (this.subjectOpacity = 1);
    if (this.mode === 'free-fly') return (this.subjectOpacity = 1);
    if (this.isFirstPerson) return (this.subjectOpacity = this.character?.isHoldingAimWeapon?.() ? 1 : 1 - THREE.MathUtils.smoothstep(-this.fpPitch, 0.8, 1.2));
    const head = this.target.clone().addScaledVector(this.gravityUp, 1.45);
    return (this.subjectOpacity = fadeStep(this.subjectOpacity, this.camera.position.distanceTo(head), 1.15, 1.35, dt));
  }
  subjectOpacity = 1;

  /**
   * Arm length for a frame in which something came between the camera and the character. A camera left behind a door
   * or a tree is still in open air: it travels towards the character through that air, for as long as nothing is in
   * its way, instead of cutting metres in one frame. It never goes through a wall to do so.
   */
  private slideIn(pivot: THREE.Vector3, armDir: THREE.Vector3, desired: number, dt: number): number {
    const excess = this.currentCollisionDistance - desired;
    if (excess < 0.35) return desired;
    const next = desired + excess * Math.exp(-dt / 0.08);
    const path = pivot.clone().addScaledVector(armDir, next).addScaledVector(this.gravityUp, this.currentCollisionRise).sub(this.currentPosition), length = path.length();
    if (length < 1e-4) return next;
    if (length > excess + 2) return desired; // the character was moved elsewhere
    return this.freeTowards(this.currentPosition, path.divideScalar(length), length) >= length - 1e-3 ? next : desired;
  }

  /** Metres that can be moved from a point before touching an obstacle, up to `length`. */
  private freeTowards(origin: THREE.Vector3, direction: THREE.Vector3, length: number): number {
    const hit = this.raycastCameraObstacles(origin, direction, length + 0.25)[0]?.distance ?? Infinity;
    return Math.max(0, Math.min(length, hit - 0.25));
  }

  /**
   * How much of the shoulder offset to keep. All of it with room behind; less when an open door or a thin partition
   * would hide the character, or when giving it up is what lets the camera stay back instead of on their neck.
   */
  private sightRoom(pivot: THREE.Vector3, side: THREE.Vector3, back: THREE.Vector3): number {
    const length = back.length();
    if (length < 0.01) return 1;
    const direction = back.clone().divideScalar(length);
    const width = side.length(), margin = width > 0.01 ? side.clone().multiplyScalar(0.18 / width) : new THREE.Vector3();
    let best = 1, most = -1;
    for (const share of [1, 0.75, 0.5, 0.25, 0]) {
      const shoulder = pivot.clone().addScaledVector(side, share);
      const free = Math.min(this.freeTowards(shoulder, direction, length), this.freeTowards(shoulder.clone().add(margin), direction, length));
      const seat = shoulder.addScaledVector(direction, free).sub(pivot), reach = seat.length();
      const seen = reach < 0.05 || !this.raycastCameraObstacles(pivot, seat.divideScalar(reach), reach)[0];
      if (seen && free >= length * 0.85) return share;
      if (seen && free > most + 0.25) { best = share; most = free; }
    }
    return best;
  }

  /** The camera arm with part of its height given up and its length kept. */
  private loweredArm(back: THREE.Vector3, up: THREE.Vector3, lift: number, cut: number): THREE.Vector3 {
    const height = lift * (1 - cut), flat = back.length();
    return back.clone().multiplyScalar(flat > 0.01 ? Math.sqrt(flat * flat + lift * lift - height * height) / flat : 1).addScaledVector(up, height);
  }
  /**
   * A camera that looks from above meets the lintel once the character is through the door. Ducking under it keeps the
   * distance; the way ahead is checked too, so it starts before the door. Zero when lowering would not help.
   */
  private lintelCut(shoulder: THREE.Vector3, back: THREE.Vector3, up: THREE.Vector3, lift: number): number {
    const speed = this.anticipationVelocity.length(), origins = [shoulder.clone().addScaledVector(up, 0.2)];
    if (speed > 0.5) {
      const heading = this.anticipationVelocity.clone().divideScalar(speed), reach = this.freeTowards(origins[0]!, heading, speed * 0.2);
      for (const part of [0.33, 0.66, 1]) origins.push(origins[0]!.clone().addScaledVector(heading, reach * part));
    }
    const length = Math.hypot(back.length(), lift) + 0.06;
    const clear = (cut: number) => {
      const arm = this.loweredArm(back, up, lift, cut).normalize();
      return origins.every((origin) => this.freeTowards(origin, arm, length) >= length - 0.01);
    };
    return [0, 0.25, 0.5, 0.75, 1].find(clear) ?? 0;
  }

  private clearFloor(position: THREE.Vector3, eye: THREE.Vector3, up: THREE.Vector3, scene?: THREE.Scene) {
    if (up.y < .99 || this.mode === 'third-person-free' || position.y > eye.y + this.minCameraHeight) return;
    // Start at eye level, not at the top of the map. A bridge or the roof
    // above a cave must not drag the camera up when the player is underneath.
    const start = this.floorStart.set(position.x, eye.y, position.z);
    const reach = start.y - position.y + this.minCameraHeight;
    const world: RAPIER.World | undefined = this.character?.world;
    if (world?.castRayAndGetNormal) {
      this.floorRay.origin = start;
      const hit = world.castRayAndGetNormal(this.floorRay, reach, false,
        RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined, this.character?.collider, this.character?.rigidBody);
      if (hit && hit.normal.y > .15) position.y = Math.max(position.y, start.y - hit.timeOfImpact + this.minCameraHeight);
    } else if (scene) {
      if (!this.cameraBoundsReady) this.refreshCollidables(scene, Infinity);
      const hit = this.raycastCameraObstacles(start, this.down, reach, 0)[0];
      if (hit) position.y = Math.max(position.y, hit.point.y + this.minCameraHeight);
    }
  }

  /** Original main-branch third-person camera: direct framing, single-ray pull-in collision, and immediate lookAt. */
  private updateThirdPersonStandard(characterPosition: THREE.Vector3, dt: number, scene?: THREE.Scene) {
    if (!this.lastCharacterPos) {
      this.lastCharacterPos = characterPosition.clone();
      this.dynamicOffset = 0;
      this.smoothedStrafe = 0;
    }

    const deltaPos = characterPosition.clone().sub(this.lastCharacterPos);
    this.lastCharacterPos.copy(characterPosition);

    const { up, forward, right } = this.getGravityBasis(this.theta);
    const safeDt = Math.max(0.001, Math.min(0.1, Number.isFinite(dt) && dt > 0 ? dt : 0.016));
    const rawStrafeVelocity = deltaPos.dot(right) / safeDt;

    this.smoothedStrafe += (rawStrafeVelocity - this.smoothedStrafe) * 15.0 * safeDt;

    let offsetTarget = 0;
    if (this.enableDynamicOffset) {
      if (this.smoothedStrafe > 0.3) {
        offsetTarget = Math.min(0.5, (this.smoothedStrafe - 0.3) * 0.1);
      } else if (this.smoothedStrafe < -0.3) {
        offsetTarget = Math.max(-0.2, (this.smoothedStrafe + 0.3) * 0.1);
      }
    }

    this.dynamicOffset += (offsetTarget - this.dynamicOffset) * 6.0 * safeDt;

    const targetCameraPos = new THREE.Vector3();

    const rescue = this.recoveryFraming || 0;
    const distance = Math.max(this.thirdPersonDistance + this.pairExtraDistance, rescue * 6.5);
    const zoomFactor = Math.max(0, Math.min(1, (distance - 1.5) / (8.0 - 1.5)));

    const closeHeight = 1.6;
    const closeOffset = 0.7;
    const closeLookAtHeight = 1.6;

    const farHeight = this.thirdPersonHeight;
    const farOffset = this.horizontalOffset;
    const farLookAtHeight = 1.2;

    const currentHeight = closeHeight + (farHeight - closeHeight) * zoomFactor;
    const aspect = this.camera instanceof THREE.PerspectiveCamera ? this.camera.aspect : 1;
    const lateralFraming = THREE.MathUtils.smoothstep(aspect || 1, 0.55, 0.9);
    const currentOffset = (this.vortexShoulder + closeOffset + (farOffset - closeOffset) * zoomFactor + this.dynamicOffset * (1 - zoomFactor)) * lateralFraming * (1 - Math.min(1, rescue));
    const currentLookAtY = closeLookAtHeight + (farLookAtHeight - closeLookAtHeight) * zoomFactor + rescue * 0.85;

    const horizontalDist = distance * Math.cos(this.framedPitch);
    const verticalDist = distance * Math.sin(this.framedPitch) + rescue * 1.35;
    const lateralOffset = right.clone().multiplyScalar(currentOffset);

    targetCameraPos
      .copy(characterPosition)
      .addScaledVector(forward, -horizontalDist)
      .addScaledVector(up, currentHeight + verticalDist)
      .add(lateralOffset);

    const targetLookAt = characterPosition.clone().addScaledVector(up, currentLookAtY).add(lateralOffset);

    this.clearFloor(targetCameraPos, targetLookAt, up, scene);
    const arm = new THREE.Vector3().subVectors(targetCameraPos, targetLookAt);
    const idealDist = arm.length();
    const armDir = idealDist > 1e-6 ? arm.clone().divideScalar(idealDist) : forward.clone().negate();

    let desiredDistance = idealDist;

    if (this.mode === 'third-person-collision' && scene) {
      this.refreshCollidables(scene, idealDist + CAMERA_TRAIL);
      if (this.collidableCache.length > 0 && idealDist > 0.05) {
        const intersects = this.raycastCameraObstacles(targetLookAt, armDir, idealDist, 0.05);
        const hit = intersects.find(h => !this.isCollisionExcluded(h.object));
        if (hit) {
          desiredDistance = Math.max(0.1, hit.distance - 0.25);
          if (hit.object.userData.riftWalls) this.currentCollisionDistance = desiredDistance;
        }
      }
      this.cameraBoundsReady = false;
    }

    if (this.currentCollisionDistance === undefined || isNaN(this.currentCollisionDistance)) {
      this.currentCollisionDistance = desiredDistance;
    }

    if (desiredDistance < this.currentCollisionDistance) {
      this.currentCollisionDistance += (desiredDistance - this.currentCollisionDistance) * (1 - Math.exp(-50 * safeDt));
    } else {
      this.currentCollisionDistance += (desiredDistance - this.currentCollisionDistance) * (1 - Math.exp(-8 * safeDt));
    }

    this.currentPosition.copy(targetLookAt).addScaledVector(armDir, this.currentCollisionDistance);

    this.clearFloor(this.currentPosition, targetLookAt, up, scene);

    this.camera.position.copy(this.currentPosition);

    const lookAtAlpha = this.smoothing <= 0 ? 1 : (1 - Math.exp(-safeDt / (Math.min(1, this.smoothing) * 0.4)));
    this.currentLookAt.lerp(targetLookAt, THREE.MathUtils.lerp(lookAtAlpha, 1, Math.min(1, rescue)));
    this.camera.lookAt(this.currentLookAt);
  }

  updateThirdPerson(characterPosition: THREE.Vector3, dt: number, scene?: THREE.Scene) {
    if (!this.lastCharacterPos) {
      this.lastCharacterPos = characterPosition.clone();
      this.dynamicOffset = 0;
      this.smoothedStrafe = 0;
    }

    const deltaPos = characterPosition.clone().sub(this.lastCharacterPos);
    this.lastCharacterPos.copy(characterPosition);

    const { up, forward, right } = this.getGravityBasis(this.theta);
    const safeDt = Math.max(0.001, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
    if (this.zoomTarget !== null) {
      this.thirdPersonDistance += (this.zoomTarget - this.thirdPersonDistance) * (1 - Math.exp(-safeDt / 0.08));
      if (Math.abs(this.zoomTarget - this.thirdPersonDistance) < 0.005) { this.thirdPersonDistance = this.zoomTarget; this.zoomTarget = null; }
    }
    // Predict along the target's smoothed ground-plane velocity. Ignoring vertical
    // motion keeps jumps readable without pulling the aim toward noisy animation.
    deltaPos.addScaledVector(up, -deltaPos.dot(up)).multiplyScalar(1 / safeDt);
    const velocityAlpha = 1 - Math.exp(-safeDt / 0.12);
    this.anticipationVelocity.lerp(deltaPos, velocityAlpha);
    const height = characterPosition.dot(up);
    // Stairs: the edge of the floor above comes at the arm from the top, so climbing speed counts as well.
    this.climbRate += (THREE.MathUtils.clamp(this.lastHeight === null ? 0 : (height - this.lastHeight) / safeDt, -9, 9) - this.climbRate) * (1 - Math.exp(-safeDt / 0.05));
    this.lastHeight = height;
    const targetSpeed = this.anticipationVelocity.length();
    if (targetSpeed > 0.05 && this.anticipationSeconds > 0) {
      // A long look-ahead rotates the camera away from the rider at racing
      // speeds, especially over abrupt jumps. Bound it relative to the arm.
      const maxLookAhead = Math.min(2, this.thirdPersonDistance * 0.35);
      this.anticipationOffset.copy(this.anticipationVelocity).multiplyScalar(Math.min(maxLookAhead, targetSpeed * this.anticipationSeconds) / targetSpeed);
    } else {
      this.anticipationOffset.set(0, 0, 0);
    }
    const rightVector = right;
    const rawStrafeVelocity = deltaPos.dot(rightVector);

    this.smoothedStrafe += (rawStrafeVelocity - this.smoothedStrafe) * 15.0 * safeDt;

    let offsetTarget = 0;
    if (this.enableDynamicOffset) {
      if (this.smoothedStrafe > 0.3) {
        offsetTarget = Math.min(0.5, (this.smoothedStrafe - 0.3) * 0.1);
      } else if (this.smoothedStrafe < -0.3) {
        offsetTarget = Math.max(-0.2, (this.smoothedStrafe + 0.3) * 0.1);
      }
    }

    this.dynamicOffset += (offsetTarget - this.dynamicOffset) * 6.0 * safeDt;

    const targetCameraPos = new THREE.Vector3();

    // Pull back to fit the rider, tether and helper while preserving the user's zoom.
    const rescue = this.recoveryFraming || 0;
    const distance = Math.max(this.thirdPersonDistance, rescue * 6.5);
    const zoomFactor = Math.max(0, Math.min(1, (distance - 1.5) / (8.0 - 1.5)));

    const closeHeight = 1.6;
    const closeOffset = 0.7;
    const closeLookAtHeight = 1.6;

    const farHeight = this.thirdPersonHeight;
    const farOffset = this.horizontalOffset;
    const farLookAtHeight = 1.2;

    const currentHeight = closeHeight + (farHeight - closeHeight) * zoomFactor;
    // Third-person shoulder framing can push the character out of a narrow
    // portrait view. Fade the lateral offset by aspect ratio while preserving
    // the configured desktop framing on landscape screens.
    const lateralFraming = THREE.MathUtils.smoothstep(this.camera instanceof THREE.PerspectiveCamera ? this.camera.aspect : 1, 0.55, 0.9);
    const currentOffset = (this.vortexShoulder + closeOffset + (farOffset - closeOffset) * zoomFactor + this.dynamicOffset * (1 - zoomFactor)) * lateralFraming * (1 - Math.min(1, rescue));
    let currentLookAtY = closeLookAtHeight + (farLookAtHeight - closeLookAtHeight) * zoomFactor + rescue * 0.85;

    // With a wall closing the shoulder at short range the crosshair would sit on their head: look over it instead.
    const closed = Math.abs(currentOffset) > 0.01 ? (1 - this.shoulderRoom) * (1 - THREE.MathUtils.smoothstep(distance, 2, 3.5)) : 0;
    let peek = 0;
    if (closed > 0.01 && scene && this.mode === 'third-person-collision' && this.collisionResponse !== "none") {
      const above = this.target.clone().addScaledVector(up, currentLookAtY);
      peek = Math.max(0, Math.min(0.3 * closed, this.freeTowards(above, up, 0.3 * closed + 0.2) - 0.2));
    }
    // Slowly, and not while crossing a doorway at a run: there it would only bob under the frame.
    if (this.anticipationVelocity.length() > 2.5) peek = 0;
    peek = this.peek += THREE.MathUtils.clamp(peek - this.peek, -1.2 * safeDt, 0.8 * safeDt);
    currentLookAtY += peek;
    const armLength = distance + this.pairExtraDistance;
    let horizontalDist = armLength * Math.cos(this.framedPitch);
    const verticalDist = armLength * Math.sin(this.framedPitch) + rescue * 1.35;
    const collides = this.mode === 'third-person-collision' && !!scene && this.collisionResponse !== "none";
    if (collides) this.refreshCollidables(scene!, armLength + CAMERA_TRAIL);
    const pivot = characterPosition.clone().addScaledVector(up, currentLookAtY);
    if (collides && this.profileFraming === "single") {
      // The smoothed follow point trails behind the character: it must not stay on the other side of a wall.
      const real = this.target.clone().addScaledVector(up, currentLookAtY), trail = pivot.clone().sub(real), lag = trail.length();
      if (lag > 0.02) {
        const free = this.freeTowards(real, trail.divideScalar(lag), lag);
        if (free < lag) {
          pivot.copy(real).addScaledVector(trail, free);
          characterPosition.copy(pivot).addScaledVector(up, -currentLookAtY);
        }
      }
    }
    let lift = currentHeight + peek + verticalDist - currentLookAtY;
    if (collides) {
      // The point the camera looks at has to be in the same room as the character: beside a wall the shoulder
      // offset shrinks with the free space (at once) and opens again gradually.
      const wanted = Math.abs(currentOffset);
      const outward = right.clone().multiplyScalar(Math.sign(currentOffset));
      if (lift > 0.05) {
        const cut = this.lintelCut(pivot.clone().addScaledVector(outward, wanted * this.shoulderRoom), forward.clone().multiplyScalar(-horizontalDist), up, lift);
        // Ducks quickly and comes back up slowly.
        this.armCut += THREE.MathUtils.clamp(cut - this.armCut, -3 * safeDt, 7 * safeDt);
        if (this.armCut > 0) {
          // Same arm length, lower: the character keeps its size on screen.
          const lowered = this.loweredArm(forward.clone().multiplyScalar(-horizontalDist), up, lift, this.armCut);
          lift *= 1 - this.armCut;
          horizontalDist = -lowered.dot(forward);
        }
      }
      let room = wanted > 0.01 ? this.freeTowards(pivot, outward, wanted) / wanted : 1;
      const beside = room;
      if (wanted > 0.01 && Math.abs(this.climbRate) > 0.5) {
        // On stairs a railing or a partition can be beside the character a step from now: close the shoulder before.
        for (const soon of [0.06, 0.12, 0.18, 0.24, 0.3, 0.36]) {
          const next = pivot.clone().addScaledVector(up, this.climbRate * soon).addScaledVector(this.anticipationVelocity, soon);
          room = Math.min(room, this.freeTowards(next, outward, wanted) / wanted);
        }
      }
      // A railing is thin: what was seen a moment ago still counts, or the shoulder would flutter over it.
      room = this.stairRoom = Math.min(room, this.stairRoom + 1.5 * safeDt);
      let target = room;
      if (wanted > 0.01) {
        // Start closing before reaching a door frame, not in the frame that touches it.
        const speed = this.anticipationVelocity.length();
        if (speed > 0.5) {
          const heading = this.anticipationVelocity.clone().divideScalar(speed), reach = this.freeTowards(pivot, heading, speed * 0.2);
          target = [room, 0.75, 0.5, 0.25, 0].find((part) => part <= room && this.freeTowards(pivot.clone().addScaledVector(outward, wanted * part + 0.25), heading, reach) >= reach - 0.01) ?? 0;
        }
        const back = forward.clone().multiplyScalar(-horizontalDist).addScaledVector(up, lift);
        const share = this.sightRoom(pivot, right.clone().multiplyScalar(currentOffset * room), back);
        target = Math.min(target, room * share);
      }
      // It never opens past what keeps the camera clear: while the arm still crosses a doorway, that would press it
      // against the frame and throw the camera onto the character's neck.
      this.shoulderRoom = Math.min(beside, this.shoulderRoom + THREE.MathUtils.clamp(target - this.shoulderRoom, -7 * safeDt, 3 * safeDt));
    } else this.shoulderRoom = 1;
    const lateralOffset = right.clone().multiplyScalar(currentOffset * this.shoulderRoom);
    const ahead = this.anticipationOffset.length();
    if (collides && ahead > 0.01) this.anticipationOffset.multiplyScalar(this.freeTowards(pivot.clone().add(lateralOffset), this.anticipationOffset.clone().divideScalar(ahead), ahead) / ahead);

    targetCameraPos
      .copy(characterPosition)
      .addScaledVector(forward, -horizontalDist)
      .addScaledVector(up, currentLookAtY + lift)
      .add(lateralOffset);

    const targetLookAt = characterPosition.clone().addScaledVector(up, currentLookAtY).add(lateralOffset).add(this.anticipationOffset);

    // Calculate camera arm direction and ideal distance from targetLookAt
    this.clearFloor(targetCameraPos, targetLookAt, up, scene);
    const arm = new THREE.Vector3().subVectors(targetCameraPos, targetLookAt);
    const idealDist = arm.length();
    const armDir = arm.clone().normalize();

    let desiredDistance = idealDist;
    let desiredRise = 0;

    if (collides && this.collidableCache.length > 0) {
      // A center ray plus four short offsets approximate the camera's collision sphere.
      const offsets = [new THREE.Vector3(), right.clone().multiplyScalar(0.18), right.clone().multiplyScalar(-0.18), up.clone().multiplyScalar(0.18), up.clone().multiplyScalar(-0.18)];
      const nearestHit = (direction: THREE.Vector3, length: number, near: number) => {
        let nearest = Infinity;
        for (const offset of offsets) nearest = Math.min(nearest, this.raycastCameraObstacles(targetLookAt.clone().add(offset), direction, length, near)[0]?.distance ?? Infinity);
        return nearest;
      };
      const hit = nearestHit(armDir, idealDist, 0.05);
      if (hit < Infinity) {
        // Always on the character's side of the wall, even closer than the profile's minimum.
        desiredDistance = Math.max(0.05, hit - 0.3);
        if (desiredDistance < this.collisionMinDistance) {
          // Too close behind the character: climb along the wall while there is free air, never through a ceiling.
          const base = targetLookAt.clone().addScaledVector(armDir, desiredDistance);
          const maxRise = this.collisionResponse === "rise" ? this.collisionMaxRise : Math.min(this.collisionMaxRise, 0.35);
          for (let rise = 0.1; rise <= maxRise + 1e-6; rise += 0.1) {
            const direction = base.clone().addScaledVector(up, rise).sub(targetLookAt);
            const length = direction.length();
            if (nearestHit(direction.divideScalar(length), length + 0.22, 0.03) < Infinity) break;
            desiredRise = rise;
            if (length >= this.collisionMinDistance) break;
          }
        }
      }
    }
    this.armBlocked = desiredDistance < idealDist - 0.3;
    // Walls the arm is about to sweep into, by turning or by walking: come closer before touching them.
    const turned = this.lastTheta === null ? 0 : Math.atan2(Math.sin(this.theta - this.lastTheta), Math.cos(this.theta - this.lastTheta));
    this.lastTheta = this.theta;
    this.yawRate += (THREE.MathUtils.clamp(turned / safeDt, -5, 5) - this.yawRate) * (1 - Math.exp(-safeDt / 0.05));
    let soon = desiredDistance;
    if (collides && this.collidableCache.length > 0 && (Math.abs(this.yawRate) > 0.3 || targetSpeed > 0.5 || Math.abs(this.climbRate) > 0.5)) {
      for (const ahead of [0.07, 0.14, 0.22]) {
        const origin = targetLookAt.clone();
        if (targetSpeed > 0.5) {
          const heading = this.anticipationVelocity.clone().divideScalar(targetSpeed);
          origin.addScaledVector(heading, this.freeTowards(targetLookAt, heading, targetSpeed * ahead));
        }
        if (Math.abs(this.climbRate) > 0.5) {
          const heading = up.clone().multiplyScalar(Math.sign(this.climbRate));
          origin.addScaledVector(heading, this.freeTowards(origin, heading, Math.abs(this.climbRate) * ahead));
        }
        const swept = armDir.clone().applyAxisAngle(up, this.yawRate * ahead);
        const hit = Math.min(...(Math.abs(this.climbRate) > 0.5 ? [0, 0.18, -0.18] : [0]).map((offset) => this.raycastCameraObstacles(origin.clone().addScaledVector(up, offset), swept, idealDist, 0.05)[0]?.distance ?? Infinity));
        soon = Math.min(soon, Math.max(Math.min(1, desiredDistance), hit - 0.3));
      }
    }
    this.cameraBoundsReady = false;

    if (this.currentCollisionDistance === undefined || isNaN(this.currentCollisionDistance)) {
      this.currentCollisionDistance = desiredDistance;
    }

    // Pulling in is immediate to prevent a one-frame wall clip; release moves at the configured m/s. Climbing is
    // always gradual: every height on the way up was checked as free.
    if (this.collisionResponse === "none" || this.mode !== "third-person-collision") this.currentCollisionDistance = desiredDistance;
    else if (desiredDistance < this.currentCollisionDistance) this.currentCollisionDistance = this.slideIn(targetLookAt, armDir, desiredDistance, safeDt);
    else if (soon < this.currentCollisionDistance) this.currentCollisionDistance += (soon - this.currentCollisionDistance) * (1 - Math.exp(-safeDt / 0.07));
    else this.currentCollisionDistance = Math.min(soon, this.currentCollisionDistance + this.collisionRecoverSpeed * safeDt);
    const riseStep = this.collisionRecoverSpeed * safeDt;
    this.currentCollisionRise += THREE.MathUtils.clamp(desiredRise - this.currentCollisionRise, -riseStep, riseStep);
    // Lowering under a ceiling cannot wait.
    if (this.currentCollisionRise > desiredRise && this.currentCollisionRise > 0.05 && collides && this.freeTowards(targetLookAt.clone().addScaledVector(armDir, this.currentCollisionDistance), up, this.currentCollisionRise) < this.currentCollisionRise - 1e-3) this.currentCollisionRise = desiredRise;

    // Set position based on interpolated collision distance
    this.currentPosition.copy(targetLookAt).addScaledVector(armDir, this.currentCollisionDistance).addScaledVector(up, this.currentCollisionRise);

    this.clearFloor(this.currentPosition, targetLookAt, up, scene);

    this.camera.position.copy(this.currentPosition);

    if (rescue > 0) {
      this.currentLookAt.lerp(targetLookAt, THREE.MathUtils.lerp(this.smoothing, 1, Math.min(1, rescue)));
    } else {
      // Position and aim come from the same (smoothed) follow point, so the view never swings against itself.
      this.currentLookAt.copy(targetLookAt);
      if (collides) {
        // Pressed against a wall the camera sits almost on top of them: looking at the character would mean looking at
        // the floor. The view keeps the direction it had and tilts only so far.
        const sight = targetLookAt.clone().sub(this.currentPosition), intended = armDir.clone().negate(), tilt = intended.angleTo(sight);
        if (sight.lengthSq() > 1e-6 && tilt > MAX_COLLISION_TILT) this.currentLookAt.copy(this.currentPosition).add(intended.applyAxisAngle(intended.clone().cross(sight).normalize(), MAX_COLLISION_TILT));
      }
    }
    this.camera.lookAt(this.currentLookAt);
  }

  getForwardDirection() {
    return this.getGravityBasis(this.isFirstPerson ? this.fpYaw : this.theta).forward;
  }

  consumeManualPitchDelta() {
    const delta = this.manualPitchDelta;
    this.manualPitchDelta = 0;
    return delta;
  }

  getRightDirection() {
    return this.getGravityBasis(this.isFirstPerson ? this.fpYaw : this.theta).right;
  }
}
