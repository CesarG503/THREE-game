import * as THREE from 'three';
import { normalizeMotorbikeSettings, type MotorbikeSettings } from './MotorbikeSettings';
import { vehicleUp } from './VehicleGravity';
import type { StuntBannerState } from '../ui/bridgeTypes';

export interface StuntTrick {
  name: string;
  icon: string;
  points: number;
  time: number;
}

export interface StuntLandingFeedback {
  status: 'perfect' | 'clean' | 'crash' | 'rough';
  bonusPoints?: number;
  points: number;
  lostPoints?: number;
  totalSessionScore?: number;
  stabilized?: boolean;
}

export class VehicleStuntTracker {
  // Airborne state
  private isAirborne = false;
  private airTime = 0;
  private airPoints = 0;
  private trickPoints = 0;
  private comboMultiplier = 1.0;
  private currentJumpScore = 0;
  private totalSessionScore = 0;

  // Angular tracking in local space
  private lastQuaternion = new THREE.Quaternion();
  private accumulatedPitch = 0;
  private accumulatedRoll = 0;
  private accumulatedYaw = 0;

  // Completed trick counters during current jump
  private completedFrontflips = 0;
  private completedBackflips = 0;
  private completedBarrelRolls = 0;
  private completedSpins = 0;
  private hasTriggeredBigAir = false;

  // Tricks list for current jump
  private tricksLog: StuntTrick[] = [];

  // Landing feedback state
  private landingFeedbackTimer = 0;
  private currentFeedback: StuntLandingFeedback | null = null;
  private landingDebounce = 0;
  private bannerVisible = false;
  private showStuntHUD = true;

  constructor(private game?: any) {}

  private hideBanner() {
    if (!this.bannerVisible) return;
    this.bannerVisible = false;
    this.game?.hud?.updateStuntBanner({ visible: false, score: 0 });
  }

  private displayBanner(state: StuntBannerState) {
    if (!this.showStuntHUD) return;
    this.bannerVisible = true;
    this.game?.hud?.updateStuntBanner(state);
  }

  public handleDismount(crashed = false) {
    // Only trigger crash if the rider was actively airborne when falling/dismounting.
    // If landing feedback is already playing, do not stomp it.
    if (this.isAirborne) {
      this.triggerCrash();
    }
  }

  public triggerCrash() {
    const lostPoints = this.currentJumpScore || Math.round((this.airPoints + this.trickPoints) * this.comboMultiplier);
    const hadStunt = this.isAirborne && (lostPoints > 0 || this.tricksLog.length > 0 || this.airTime >= 0.15);
    this.isAirborne = false;
    this.currentJumpScore = 0;

    if (!hadStunt && lostPoints <= 0) {
      if (this.landingFeedbackTimer <= 0) this.hideBanner();
      return;
    }

    this.showLandingFeedback({
      status: 'crash',
      lostPoints: lostPoints,
      points: 0,
      totalSessionScore: this.totalSessionScore
    });
  }

  public update(
    bike: THREE.Object3D | null,
    grounded: boolean,
    crashed: boolean,
    toppled: boolean,
    dt: number,
    isRidden: boolean
  ) {
    if (this.landingDebounce > 0) {
      this.landingDebounce -= dt;
    }

    // 1. Process landing feedback countdown if active (always ticks down, even if unmounted / dismounted)
    if (this.landingFeedbackTimer > 0) {
      this.landingFeedbackTimer -= dt;
      if (this.landingFeedbackTimer <= 0) {
        this.hideBanner();
        this.currentFeedback = null;
      } else if (this.currentFeedback?.status === 'crash' && this.bannerVisible) {
        this.renderLanding(this.currentFeedback);
      }
    }

    // 2. If no bike, dismounted or dead
    if (!bike || !bike.parent || !isRidden) {
      if (this.isAirborne) {
        this.triggerCrash();
      }
      return;
    }

    const props: MotorbikeSettings = normalizeMotorbikeSettings(bike.userData.logicProperties);

    this.showStuntHUD = props.showStuntHUD;
    if (!this.showStuntHUD) this.hideBanner();

    // If disabled via vehicle configuration, hide HUD and skip
    if (props.scoreSystemEnabled === false) {
      this.hideBanner();
      this.isAirborne = false;
      return;
    }

    // If disabled via player role HUD settings, hide HUD and skip
    const profile = this.game?.playerConfigManager?.getCurrentProfile?.();
    const hudSettings = profile?.hudSettings || this.game?.hud?.settings;
    if (hudSettings && hudSettings.showVehicleStunts === false) {
      this.hideBanner();
      this.isAirborne = false;
      return;
    }

    const isRecovering = Boolean(bike.userData.vehicleRecovering);
    const isToppled = toppled || bike.userData.vehicleToppled === true;

    // Check crash or toppled while airborne
    if ((crashed || isToppled || isRecovering) && this.isAirborne) {
      if (props.autoStabilize && !isToppled) {
        // Auto-stabilizer on ground touch is active and righting the bike!
        // This is a saved/stabilized landing, NOT a crash!
        this.handleLanding(bike, false, false, props, true);
        return;
      } else {
        this.handleLanding(bike, true, true, props, false);
        return;
      }
    }

    // STATE TRANSITION: JUST LEFT THE GROUND -> AIRBORNE
    // Only launch airborne if not currently recovering/stabilizing and after landing debounce
    if (!this.isAirborne && !grounded && !isRecovering && this.landingDebounce <= 0) {
      this.startAirborne(bike);
    }

    // ACTIVE AIRBORNE LOOP
    if (this.isAirborne) {
      if (!grounded && !isRecovering) {
        this.stepAirborne(bike, dt, props);
      } else {
        // LANDING TRIGGER
        const wasSavedByStabilizer = props.autoStabilize && (crashed || isRecovering);
        this.handleLanding(bike, crashed && !props.autoStabilize, isToppled, props, wasSavedByStabilizer);
      }
    }
  }

  private startAirborne(bike: THREE.Object3D) {
    this.hideBanner();
    this.currentFeedback = null;
    this.landingDebounce = 0;
    this.isAirborne = true;
    this.airTime = 0;
    this.airPoints = 0;
    this.trickPoints = 0;
    this.comboMultiplier = 1.0;
    this.currentJumpScore = 0;
    this.landingFeedbackTimer = 0;

    this.lastQuaternion.copy(bike.quaternion);
    this.accumulatedPitch = 0;
    this.accumulatedRoll = 0;
    this.accumulatedYaw = 0;

    this.completedFrontflips = 0;
    this.completedBackflips = 0;
    this.completedBarrelRolls = 0;
    this.completedSpins = 0;
    this.hasTriggeredBigAir = false;

    this.tricksLog = [];

  }

  private stepAirborne(bike: THREE.Object3D, dt: number, props: MotorbikeSettings) {
    this.airTime += dt;
    this.airPoints = Math.floor(this.airTime * props.airTimePointsPerSecond);

    // Compute relative delta rotation in vehicle's local axes
    // qRel = lastQuat^-1 * currentQuat
    const qRel = this.lastQuaternion.clone().invert().multiply(bike.quaternion);
    this.lastQuaternion.copy(bike.quaternion);

    const euler = new THREE.Euler().setFromQuaternion(qRel, 'YXZ');
    let dPitch = euler.x; // Pitch around local X (Right axis)
    let dYaw = euler.y;   // Yaw around local Y (Up axis)
    let dRoll = euler.z;  // Roll around local Z (Forward axis)

    // Normalize deltas to [-PI, PI] to handle any frame hitches cleanly
    while (dPitch > Math.PI) dPitch -= 2 * Math.PI;
    while (dPitch < -Math.PI) dPitch -= 2 * Math.PI;
    while (dYaw > Math.PI) dYaw -= 2 * Math.PI;
    while (dYaw < -Math.PI) dYaw += 2 * Math.PI;
    while (dRoll > Math.PI) dRoll -= 2 * Math.PI;
    while (dRoll < -Math.PI) dRoll += 2 * Math.PI;

    this.accumulatedPitch += dPitch;
    this.accumulatedYaw += dYaw;
    this.accumulatedRoll += dRoll;

    // Trick threshold: ~330 degrees (5.76 radians) so almost full rotations register comfortably
    const ROTATION_THRESHOLD = Math.PI * 1.83;

    // 1. FRONTFLIP: Nose pitch down (negative pitch delta in 3D right-handed system)
    if (this.accumulatedPitch <= -ROTATION_THRESHOLD) {
      this.accumulatedPitch += 2 * Math.PI;
      this.completedFrontflips++;
      const title = this.completedFrontflips === 1 ? 'Frontflip' : this.completedFrontflips === 2 ? 'Double Frontflip' : `${this.completedFrontflips}x Frontflip`;
      this.registerTrick({
        name: title,
        icon: 'refresh',
        points: props.frontflipPoints,
        time: this.airTime
      });
    }

    // 2. BACKFLIP: Nose pitch up (positive pitch delta)
    if (this.accumulatedPitch >= ROTATION_THRESHOLD) {
      this.accumulatedPitch -= 2 * Math.PI;
      this.completedBackflips++;
      const title = this.completedBackflips === 1 ? 'Backflip' : this.completedBackflips === 2 ? 'Double Backflip' : `${this.completedBackflips}x Backflip`;
      this.registerTrick({
        name: title,
        icon: 'refresh',
        points: props.backflipPoints,
        time: this.airTime
      });
    }

    // 3. BARREL ROLL: Lateral roll around Z axis
    if (Math.abs(this.accumulatedRoll) >= ROTATION_THRESHOLD) {
      const isPositive = this.accumulatedRoll > 0;
      this.accumulatedRoll += isPositive ? -2 * Math.PI : 2 * Math.PI;
      this.completedBarrelRolls++;
      const title = this.completedBarrelRolls === 1 ? 'Barrel Roll' : this.completedBarrelRolls === 2 ? 'Double Barrel Roll' : `${this.completedBarrelRolls}x Barrel Roll`;
      this.registerTrick({
        name: title,
        icon: 'restart',
        points: props.barrelRollPoints,
        time: this.airTime
      });
    }

    // 4. SPIN 360: Horizontal turn around Y axis
    if (Math.abs(this.accumulatedYaw) >= ROTATION_THRESHOLD) {
      const isPositive = this.accumulatedYaw > 0;
      this.accumulatedYaw += isPositive ? -2 * Math.PI : 2 * Math.PI;
      this.completedSpins++;
      const deg = this.completedSpins * 360;
      this.registerTrick({
        name: `Giro ${deg}°`,
        icon: 'refresh',
        points: props.spin360Points,
        time: this.airTime
      });
    }

    // 5. BIG AIR BONUS: Air time exceeding 2.5s
    if (this.airTime >= 2.5 && !this.hasTriggeredBigAir) {
      this.hasTriggeredBigAir = true;
      this.registerTrick({
        name: '¡Gran Salto! (Big Air)',
        icon: 'bolt',
        points: 100,
        time: this.airTime
      });
    }

    // Compute combo multiplier if enabled
    const totalTricks = this.completedFrontflips + this.completedBackflips + this.completedBarrelRolls + this.completedSpins + (this.hasTriggeredBigAir ? 1 : 0);
    if (props.comboMultiplierEnabled && totalTricks > 1) {
      this.comboMultiplier = 1.0 + (totalTricks - 1) * props.comboMultiplierStep;
    } else {
      this.comboMultiplier = 1.0;
    }

    // Calculate current running total for jump
    this.currentJumpScore = Math.round((this.airPoints + this.trickPoints) * this.comboMultiplier);

    // Update Live HUD
    const shouldShowHUD = props.showStuntHUD && (this.airTime >= props.minAirTimeToScore || this.tricksLog.length > 0);
    if (shouldShowHUD) {
      this.displayBanner({
        visible: true, status: 'air', score: this.currentJumpScore,
        airTime: this.airTime, combo: this.comboMultiplier, totalScore: this.totalSessionScore,
        tricks: this.tricksLog.slice(-3).filter(t => this.airTime - t.time < 1.1),
      });
    }
  }

  private registerTrick(trick: StuntTrick) {
    this.trickPoints += trick.points;
    this.tricksLog.push(trick);
  }

  private handleLanding(
    bike: THREE.Object3D,
    crashed: boolean,
    toppled: boolean,
    props: MotorbikeSettings,
    stabilized = false
  ) {
    const minTimeMet = this.airTime >= props.minAirTimeToScore;
    const hasTricks = this.tricksLog.length > 0;

    // Evaluate orientation relative to gravity up normal
    const gravUp = vehicleUp(bike);
    const bikeUp = new THREE.Vector3(0, 1, 0).applyQuaternion(bike.quaternion);
    const uprightDot = bikeUp.dot(gravUp);

    // If autoStabilize is enabled, or if it was saved by stabilizer, it is NOT a crash!
    const bikeToppled = bike.userData.vehicleToppled === true || (toppled && !props.autoStabilize);
    const isCrash = !props.autoStabilize && !stabilized && (crashed || toppled || bikeToppled || uprightDot < 0.38);
    const isSaved = props.autoStabilize && (stabilized || crashed || uprightDot < 0.55 || Boolean(bike.userData.vehicleRecovering));
    const isPerfect = !isCrash && !isSaved && uprightDot >= 0.88;
    const isClean = !isCrash && !isSaved && uprightDot >= 0.55 && !crashed;

    // If it was just a tiny bump with no tricks, and didn't crash, silently reset
    if (!minTimeMet && !hasTricks && !isCrash && !isSaved) {
      this.isAirborne = false;
      this.landingDebounce = 0.2;
      this.hideBanner();
      return;
    }

    if (isCrash) {
      const lostPoints = this.currentJumpScore || Math.round((this.airPoints + this.trickPoints) * this.comboMultiplier);
      this.currentJumpScore = 0;
      this.showLandingFeedback({
        status: 'crash',
        lostPoints: lostPoints,
        points: 0,
        totalSessionScore: this.totalSessionScore
      });
    } else {
      let finalPoints = this.currentJumpScore || Math.round((this.airPoints + this.trickPoints) * this.comboMultiplier);
      let bonusPoints = 0;

      if (isPerfect && (this.airTime >= 0.4 || hasTricks)) {
        bonusPoints = props.perfectLandingBonus;
        finalPoints += bonusPoints;
      }

      this.totalSessionScore += finalPoints;

      let status: 'perfect' | 'clean' | 'rough' = 'clean';
      if (isPerfect) status = 'perfect';
      else if (isSaved || !isClean) status = 'rough';

      this.showLandingFeedback({
        status: status,
        stabilized: isSaved,
        bonusPoints: bonusPoints,
        points: finalPoints,
        totalSessionScore: this.totalSessionScore
      });
    }

    this.isAirborne = false;
    this.landingDebounce = 0.28;
  }

  private showLandingFeedback(feedback: StuntLandingFeedback) {
    this.currentFeedback = feedback;
    this.landingFeedbackTimer = feedback.status === 'crash' ? 1.8 : 1.2;
    this.renderLanding(feedback);
  }

  private renderLanding(feedback: StuntLandingFeedback) {
    const bonus = feedback.bonusPoints ? `+${feedback.bonusPoints} ` : '';
    const labels = {
      perfect: `${bonus}Aterrizaje perfecto`,
      clean: 'Aterrizaje limpio',
      rough: feedback.stabilized ? 'Estabilizado' : 'Aterrizaje forzoso',
      crash: 'Acrobacia fallida',
    };
    // Hold lost points for 300 ms, then drain them over 400 ms.
    const remaining = Math.max(0, Math.min(1, (this.landingFeedbackTimer - 1.1) / 0.4));
    this.displayBanner({
      visible: true, status: feedback.status, badgeText: labels[feedback.status],
      stabilized: feedback.stabilized,
      score: feedback.status === 'crash'
        ? Math.round((feedback.lostPoints ?? 0) * remaining ** 2)
        : feedback.points,
      airTime: this.airTime, combo: this.comboMultiplier, totalScore: feedback.totalSessionScore,
    });
  }

  public resetSession() {
    this.hideBanner();
    this.currentFeedback = null;
    this.isAirborne = false;
    this.landingDebounce = 0;
    this.totalSessionScore = 0;
    this.currentJumpScore = 0;
    this.landingFeedbackTimer = 0;
  }

  public getTotalSessionScore(): number {
    return this.totalSessionScore;
  }

  public dispose() {
    this.hideBanner();
    this.currentFeedback = null;
  }
}
