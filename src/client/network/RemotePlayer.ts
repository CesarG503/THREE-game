import {SwordItem} from "../items/SwordItem";
import {RemoteGear} from "../items/java/RemoteGear";
import {SWORD_ID, javaSwordKey} from "../../../server/shared/sword";
import {RiftItem} from "../items/RiftItem";
import { RemoteRecovery } from "../checkpoints/RecoveryVisual";
import { RiderPose } from "../vehicles/RiderPose";
import type { VehicleSeat } from "../vehicles/VehicleSeats";
import { MAX_PASSENGER_YAW } from "../vehicles/MotorbikeSettings";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { GLBModel, selectPlayerModel } from "../character/models/glb/GLBModel";
import { PolygonModel } from "../character/models/polygon/PolygonModel";
import { PolygonModelSkin } from "../character/models/polygon/PolygonModelSkin";
import { GunItem } from "../items/GunItem";
import { WEAPONS_CONFIG } from "../items/WeaponSettings";
import { PelotaItem } from "../items/PelotaItem";
import { JetpackItem } from "../items/JetpackItem";
import type { GunConfig } from "../types";
import { getGravityQuaternion, normalizeGravityOrientation, type GravityOrientation } from "../utils/GravityOrientation";
import { EmoteReceiver } from "../character/emotes/emoteNet";

export class RemotePlayer {
    private javaGear?: RemoteGear;
    readonly recovery = new RemoteRecovery();
    private riderPose = new RiderPose();
    private wasRiding = false;
    private ridingSeat: VehicleSeat | null = null;
    private emoteReceiver = new EmoteReceiver();
    scene: any;
    world: any;
    playerId: any;
    playerName: any;

    glbModel: any;
    polygonModel: any;
    polygonModelSkin: any;
    currentType: any;

    state: any;
    equippedWeaponName: any;
    equippedHandName: any;
    currentWeaponInstance: any;

    currentPosition: any;
    targetPosition: any;
    interpolationSpeed: number;

    currentRotation: number;
    targetRotation: number;
    rotationOffset: number;

    label: any;
    labelVisible: boolean;

    collider: any;
    rigidBody: any;
    attackEndTime: number;
    weaponsCache: any;
    particleSystem: any;
    localRoleId: any;
    gravityOrientation: GravityOrientation;
    targetGravityOrientation: GravityOrientation;
    gravityTransitionActive: boolean;
    gravityTransitionElapsed: number;
    gravityTransitionDuration: number;
    gravityTransitionStart: THREE.Quaternion;
    currentGravityQuaternion: THREE.Quaternion;
    targetGravityQuaternion: THREE.Quaternion;

    constructor(scene: any, world: any, playerId: any, playerName: any, position: any = new THREE.Vector3(0, 0, 0)) {
        this.scene = scene;
        this.world = world;
        this.playerId = playerId;
        this.playerName = playerName || playerId.slice(-4);

        this.glbModel = new GLBModel(scene, false);
        this.polygonModel = new PolygonModel(scene, false);
        this.polygonModelSkin = new PolygonModelSkin(scene, false);
        // One emote player for the three rigs, like the local character: only the visible model steps it.
        this.glbModel.emotePlayer = this.polygonModelSkin.emotePlayer;
        this.polygonModel.emotePlayer = this.polygonModelSkin.emotePlayer;
        this.glbModel.avatarMotion = this.polygonModel.avatarMotion = this.polygonModelSkin.motion;
        this.currentType = "skin";

        this.state = {
            modelType: "skin",
            isMoving: false,
            isCrouching: false,
            isAttacking: false,
            isGrounded: true,
            verticalVelocity: 0,
            action: "Idle",
            equippedWeapon: null
        };

        this.equippedWeaponName = null;
        this.equippedHandName = null;
        this.currentWeaponInstance = null;

        this.currentPosition = position.clone();
        this.targetPosition = position.clone();
        this.interpolationSpeed = 10;

        this.currentRotation = 0;
        this.targetRotation = 0;
        this.rotationOffset = Math.PI;

        this.label = null;
        this.labelVisible = true;

        this.collider = null;
        this.rigidBody = null;
        this.attackEndTime = 0;
        this.weaponsCache = null;
        this.localRoleId = null;
        this.gravityOrientation = "down";
        this.targetGravityOrientation = "down";
        this.gravityTransitionActive = false;
        this.gravityTransitionElapsed = 0;
        this.gravityTransitionDuration = 0.65;
        this.gravityTransitionStart = new THREE.Quaternion();
        this.currentGravityQuaternion = new THREE.Quaternion();
        this.targetGravityQuaternion = new THREE.Quaternion();

        this.initPhysics();
        this.createLabel();
        this.setModelType(this.currentType);
    }

    initPhysics() {
        let bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
            .setTranslation(this.currentPosition.x, this.currentPosition.y, this.currentPosition.z);
        this.rigidBody = this.world.createRigidBody(bodyDesc);

        let colliderDesc = RAPIER.ColliderDesc.capsule(0.5, 0.4).setTranslation(0, 0.9, 0);
        this.collider = this.world.createCollider(colliderDesc, this.rigidBody);

        this.applyCollisionProfile();
    }

    applyCollisionProfile() {
        if (!this.collider) return;

        let membership = 0x0002;
        let filter = 0xfffd;

        const isSensor = this.recovery.active || this.wasRiding;

        let groups = (membership << 16) | filter;
        this.collider.setCollisionGroups(groups);
        this.collider.setSensor(isSensor);
    }

    private requestedModel = "";
    setModelType(type: string) {
        this.requestedModel = type;
        selectPlayerModel(this, type)?.catch(error => console.warn("No se pudo cargar el personaje", error));
    }

    getPlayerColor() {
        const colors = [0x4488ff, 0xff4444, 0x44ff44, 0xffff44, 0xff44ff, 0x44ffff, 0xff8844, 0x8844ff];
        const hash = this.playerId.split("").reduce((acc: any, char: any) => acc + char.charCodeAt(0), 0);
        return colors[hash % colors.length];
    }

    createLabel() {
        const canvas = document.createElement("canvas");
        canvas.width = 128;
        canvas.height = 32;
        const ctx = canvas.getContext("2d");

        if (!ctx) return;

        ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
        ctx.roundRect(0, 0, 128, 32, 6);
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 16px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${this.playerName}`, 64, 16);

        const texture = new THREE.CanvasTexture(canvas);
        const material = new THREE.SpriteMaterial({ map: texture });
        this.label = new THREE.Sprite(material);
        this.label.scale.set(1, 0.25, 1);
        this.label.position.y = 2.2;
        this.label.visible = this.labelVisible;

        this.scene.add(this.label);
    }

    setLabelVisibility(visible: boolean) {
        this.labelVisible = visible;
        if (this.label) {
            this.label.visible = visible;
        }
    }

    setTargetPosition(x: number, y: number, z: number) {
        this.targetPosition.set(x, y, z);
    }

    setRotation(rotation: number) {
        this.targetRotation = rotation;
    }

    setState(state: any) {
        if (!state) return;

        if (state.isAttacking) {
            this.attackEndTime = Date.now() + 300;
        }

        if (typeof state === "object" && "recovery" in state) {
            const before = this.recovery.active;
            this.recovery.receive(this.scene, state.recovery);
            if (before !== this.recovery.active) this.applyCollisionProfile();
        }

        let oldPlayerCollision = this.state.playerCollision;

        // Preserve equipment/appearance if a peer sends a partial state update.
        state = { ...this.state, ...state };
        this.state = state;

        if (state.gravityOrientation !== undefined) {
            const gravityDuration = Number(state.gravityTransitionDuration ?? 0.65);
            this.setGravityOrientation(state.gravityOrientation, Number.isFinite(gravityDuration) ? gravityDuration : 0.65);
        }

        const selection = state.modelType === "glb" && state.glbVariant === "mario" ? "mario" : state.modelType;
        if (selection && selection !== this.requestedModel) {
            this.setModelType(selection);
        }

        if (state.skinUrl && this.polygonModelSkin && this.polygonModelSkin.setSkinUrl) {
            this.polygonModelSkin.setSkinUrl(state.skinUrl);
        }

        if (this.polygonModelSkin && this.polygonModelSkin.setRoleVisual) {
            const sameRole = Boolean(this.localRoleId && state.roleId && this.localRoleId === state.roleId);
            this.polygonModelSkin.setRoleVisual(selectRoleVisualForViewer(state.roleVisual, sameRole));
        }

        if (!this.wasRiding) {
            this.emoteReceiver.receive(state.emote, this.polygonModelSkin.emotePlayer);
        }

        if (state.playerCollision !== oldPlayerCollision) {
            this.applyCollisionProfile();
        }

        if (state.jumpAnimationType !== undefined) {
            this.polygonModelSkin.setJumpAnimationType(state.jumpAnimationType);
        }

        this.polygonModelSkin.motion.autoSword = state.proceduralSword !== false;
        this.polygonModelSkin.motion.contact = state.motionContact || undefined;
        this.polygonModelSkin.motion.jump = Number.isInteger(state.motionJump) && state.motionJump >= 1 && state.motionJump <= 6 ? state.motionJump : 0;
        if (state.animationStyle !== undefined) {
            this.polygonModelSkin.setAnimationStyle(state.animationStyle);
        }

        if (state.limbBending !== undefined) {
            this.polygonModelSkin.setLimbBending(state.limbBending);
        }

        const javaBlade = state.equippedWeapon===SWORD_ID && javaSwordKey(state.javaGear?.hand);
        const weaponChanged = state.equippedWeapon !== this.equippedWeaponName || javaBlade !== !!this.currentWeaponInstance?.javaBlade;
        if (weaponChanged || state.equippedHand !== this.equippedHandName) {
            this.equippedWeaponName = state.equippedWeapon;
            this.equippedHandName = state.equippedHand;

            if (!this.weaponsCache) {
                this.weaponsCache = {};
            }

            if (weaponChanged) {
                if (state.equippedWeapon && state.equippedWeapon.startsWith("gun_")) {
                    if (!this.weaponsCache[state.equippedWeapon]) {
                        const weaponConfig =
                            WEAPONS_CONFIG.find(c => c.id === state.equippedWeapon) ||
                            ({ id: state.equippedWeapon, name: state.equippedWeapon } as GunConfig);
                        this.weaponsCache[state.equippedWeapon] = new GunItem(weaponConfig);
                    }
                    this.currentWeaponInstance = this.weaponsCache[state.equippedWeapon];
                    this.currentWeaponInstance.equippedHand = state.equippedHand || "right";
                    this.glbModel.setHeldItem(this.currentWeaponInstance);
                    this.polygonModel.setHeldItem(this.currentWeaponInstance);
                    this.polygonModelSkin.setHeldItem(this.currentWeaponInstance);
                } else if(state.equippedWeapon==="magic_rift" || state.equippedWeapon===SWORD_ID){
                    // RemoteGear supplies the actual sprite. The pose only needs the combat identity.
                    this.currentWeaponInstance=javaBlade ? {id:SWORD_ID, type:'magic',javaBlade:true} :
                        (this.weaponsCache[state.equippedWeapon]??=(state.equippedWeapon===SWORD_ID?new SwordItem():new RiftItem()));
                    this.glbModel.setHeldItem(this.currentWeaponInstance);
                    this.polygonModel.setHeldItem(this.currentWeaponInstance);
                    this.polygonModelSkin.setHeldItem(this.currentWeaponInstance);
                } else if (state.equippedWeapon === "pelota") {
                    if (!this.weaponsCache["pelota"]) {
                        this.weaponsCache["pelota"] = new PelotaItem();
                    }
                    this.currentWeaponInstance = this.weaponsCache["pelota"];
                    this.currentWeaponInstance.equippedHand = state.equippedHand || "right";
                    this.glbModel.setHeldItem(this.currentWeaponInstance);
                    this.polygonModel.setHeldItem(this.currentWeaponInstance);
                    this.polygonModelSkin.setHeldItem(this.currentWeaponInstance);
                } else if (state.equippedWeapon === "jetpack" || (state.equippedWeapon && state.equippedWeapon.startsWith("jetpack"))) {
                    if (!this.weaponsCache[state.equippedWeapon]) {
                        this.weaponsCache[state.equippedWeapon] = new JetpackItem({ id: state.equippedWeapon });
                    }
                    this.currentWeaponInstance = this.weaponsCache[state.equippedWeapon];
                    this.glbModel.setHeldItem(this.currentWeaponInstance);
                    this.polygonModel.setHeldItem(this.currentWeaponInstance);
                    this.polygonModelSkin.setHeldItem(this.currentWeaponInstance);
                } else {
                    this.currentWeaponInstance = null;
                    this.glbModel.setHeldItem(null);
                    this.polygonModel.setHeldItem(null);
                    this.polygonModelSkin.setHeldItem(null);
                }
            } else if (this.currentWeaponInstance) {
                this.currentWeaponInstance.equippedHand = state.equippedHand || "right";
                this.glbModel.setHeldItem(this.currentWeaponInstance);
                this.polygonModel.setHeldItem(this.currentWeaponInstance);
                this.polygonModelSkin.setHeldItem(this.currentWeaponInstance);
            }
        }
    }

    setGravityOrientation(orientation: any, duration = 0.65) {
        const nextOrientation = normalizeGravityOrientation(orientation);
        if (nextOrientation === this.targetGravityOrientation) return;

        this.targetGravityOrientation = nextOrientation;
        this.targetGravityQuaternion.copy(getGravityQuaternion(nextOrientation));
        this.gravityTransitionStart.copy(this.currentGravityQuaternion);
        this.gravityTransitionElapsed = 0;
        this.gravityTransitionDuration = Math.max(0.01, duration);
        this.gravityTransitionActive = true;
    }

    updateGravityTransition(dt: number) {
        if (!this.gravityTransitionActive) return;

        this.gravityTransitionElapsed += dt;
        const t = THREE.MathUtils.clamp(this.gravityTransitionElapsed / this.gravityTransitionDuration, 0, 1);
        const eased = t * t * (3 - 2 * t);
        this.currentGravityQuaternion.copy(this.gravityTransitionStart).slerp(this.targetGravityQuaternion, eased);

        if (t >= 1) {
            this.currentGravityQuaternion.copy(this.targetGravityQuaternion);
            this.gravityOrientation = this.targetGravityOrientation;
            this.gravityTransitionActive = false;
        }
    }

    getGravityUpVector() {
        return new THREE.Vector3(0, 1, 0).applyQuaternion(this.currentGravityQuaternion).normalize();
    }

    applyModelTransform(modelController: any, yawOffset: number) {
        if (!modelController?.model) return;
        const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.currentRotation + yawOffset);
        modelController.model.position.copy(this.currentPosition);
        modelController.model.quaternion.copy(this.currentGravityQuaternion).multiply(yaw);
    }

    update(dt: number, skipDetailedAnimation = false) {
        if (this.polygonModelSkin.motion.cinematicWalk) skipDetailedAnimation = false;
        const ride = this.state.motorbike;
        const isRiding = Boolean(ride && [ride.speed, ride.steering, ride.lean, ride.riderLean].every(Number.isFinite));

        if (this.wasRiding && !isRiding) {
            this.riderPose.reset(this);
            this.wasRiding = false;
            this.ridingSeat = null;
            this.applyCollisionProfile();
        }

        if (isRiding) {
            if (!this.wasRiding) this.emoteReceiver.reset(this.polygonModelSkin.emotePlayer);
            if (this.collider) this.collider.setSensor(true);
            this.wasRiding = true;
            // Early return: while riding, vehicleSystem.syncRemote handles position, rotation, seat anchoring, lean and poses.
            // Do NOT apply on-foot interpolation, standing transforms or walk/run anims while riding!
            return;
        }

        this.updateGravityTransition(dt);
        // Frame-rate independent and never past the target: with `speed * dt` a slow frame (dt > 0.1 s) gave a factor
        // over 1, and the position overshot further every frame until it ran off to huge values.
        this.currentPosition.lerp(this.targetPosition, 1 - Math.exp(-this.interpolationSpeed * Math.max(0, dt)));
        const up = this.getGravityUpVector();

        if (this.label) {
            this.label.position.x = this.currentPosition.x;
            this.label.position.y = this.currentPosition.y;
            this.label.position.z = this.currentPosition.z;
            this.label.position.addScaledVector(up, 2.2);
        }

        if (this.rigidBody) {
            this.rigidBody.setNextKinematicTranslation({
                x: this.currentPosition.x,
                y: this.currentPosition.y,
                z: this.currentPosition.z
            });
            this.rigidBody.setNextKinematicRotation(this.currentGravityQuaternion);
        }

        let diff = this.targetRotation - this.currentRotation;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.currentRotation += diff * 0.15;

        this.applyModelTransform(this.glbModel, 0);
        this.applyModelTransform(this.polygonModel, Math.PI);
        this.applyModelTransform(this.polygonModelSkin, Math.PI);

        if (this.polygonModelSkin.setHeadRotation) {
            this.polygonModelSkin.setHeadRotation(this.state.headPitch || 0, this.state.headYaw || 0);
        }

        const isLocallyMoving = (this.currentPosition.distanceTo(this.targetPosition) > 0.05);
        const hasInput = (this.state.isMoving || isLocallyMoving);

        const effectivelyAttacking = this.state.isAttacking || (Date.now() < this.attackEndTime);

        const isUsingJetpack = this.state.equippedWeapon && (this.state.equippedWeapon === "jetpack" || this.state.equippedWeapon.startsWith("jetpack"));
        const isSuperman = this.state.isSuperman !== undefined ? !!this.state.isSuperman : !!(isUsingJetpack && this.state.isCrouching && !this.state.isGrounded);
        const noPitchTilt = this.state.noPitchTilt !== undefined ? !!this.state.noPitchTilt : !!(isUsingJetpack && 
                               this.currentWeaponInstance && 
                               this.currentWeaponInstance.pointerFollowEnabled && 
                               !this.currentWeaponInstance.shiftFlightEnabled);
        const visualCrouch = !!(this.state.isCrouching && !isSuperman);
        const isRunning = !!this.state.isRunning;

        if (!skipDetailedAnimation) this.polygonModelSkin.update(
            dt,
            hasInput,
            visualCrouch,
            (effectivelyAttacking || !!this.state.riftAim),
            (this.state.isGrounded !== undefined ? this.state.isGrounded : true),
            this.state.verticalVelocity || 0,
            isSuperman,
            noPitchTilt,
            isRunning
        );
        if (!skipDetailedAnimation) {
            this.glbModel.update(dt, hasInput);
            this.polygonModel.update(dt, hasInput);
        }
        if (this.state.javaGear && !skipDetailedAnimation) {
            (this.javaGear ??= new RemoteGear(this)).update(dt, this.state.javaGear);
        } else if (!this.state.javaGear && this.javaGear) {
            this.javaGear.dispose();
            this.javaGear = undefined;
        }
        if (this.currentWeaponInstance && typeof this.currentWeaponInstance.updateAnim === "function") {
            this.currentWeaponInstance.updateAnim(dt, 0);
        }

        const effectivelyUsingJetpack = (this.state.isUsingJetpack !== undefined ? !!this.state.isUsingJetpack : isUsingJetpack);

        if (effectivelyUsingJetpack && this.particleSystem && this.polygonModelSkin && this.polygonModelSkin.backItemMesh) {
            const jetpackMesh = this.polygonModelSkin.backItemMesh;
            const leftNozzleWorld = new THREE.Vector3();
            const rightNozzleWorld = new THREE.Vector3();
            const leftOffset = new THREE.Vector3(-0.15, 0.1, 0.5);
            const rightOffset = new THREE.Vector3(0.15, 0.1, 0.5);

            jetpackMesh.updateMatrixWorld(true);
            jetpackMesh.localToWorld(leftNozzleWorld.copy(leftOffset));
            jetpackMesh.localToWorld(rightNozzleWorld.copy(rightOffset));

            const normal = new THREE.Vector3(0, -1, 0);
            const particleVFX = (this.currentWeaponInstance && this.currentWeaponInstance.particleVFX) || "Humo y Fuego";
            this.particleSystem.spawnJetpackEffect(leftNozzleWorld, normal, particleVFX);
            this.particleSystem.spawnJetpackEffect(rightNozzleWorld, normal, particleVFX);
        }
    }

    /** Anchor both avatars to the same rendered bike after network interpolation. */
    syncVehicleSeat(position: THREE.Vector3, yaw: number, seat: VehicleSeat, lean: number, dt = 0.016, vehicleRotation?: THREE.Quaternion) {
        const ride = this.state.motorbike;
        if (!ride) return;
        if (this.ridingSeat !== seat) {
            this.riderPose.reset(this);
            this.ridingSeat = seat;
        }
        this.currentPosition.copy(position);
        this.currentRotation = yaw;
        this.rigidBody?.setTranslation(position, true);
        this.rigidBody?.setNextKinematicTranslation(position);
        this.collider?.setSensor(true);
        this.applyModelTransform(this.glbModel, 0);
        this.applyModelTransform(this.polygonModel, Math.PI);
        this.applyModelTransform(this.polygonModelSkin, Math.PI);
        if (vehicleRotation) {
            const upright = this.currentGravityQuaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
            const tilt = vehicleRotation.clone().multiply(upright.invert());
            for (const model of [this.glbModel.model, this.polygonModel.model, this.polygonModelSkin.model]) model?.quaternion.premultiply(tilt);
        }
        const effectiveLean = (seat === 'passenger') ? (-lean * 0.4) : lean;
        this.glbModel.model?.rotateZ(effectiveLean);
        this.polygonModel.model?.rotateZ(-effectiveLean);
        this.polygonModelSkin.model?.rotateZ(-effectiveLean);

        let aimDiff = 0;
        if (seat === 'passenger') {
            if (this.state.headYaw !== undefined && Number.isFinite(this.state.headYaw)) {
                aimDiff = this.state.headYaw;
            } else if (Number.isFinite(this.targetRotation)) {
                aimDiff = Math.atan2(Math.sin(this.targetRotation - yaw), Math.cos(this.targetRotation - yaw));
            }
            aimDiff = THREE.MathUtils.clamp(aimDiff, -MAX_PASSENGER_YAW, MAX_PASSENGER_YAW);
            if (this.polygonModelSkin.setHeadRotation) {
                this.polygonModelSkin.setHeadRotation(this.state.headPitch || 0, aimDiff);
            }
        } else {
            if (this.polygonModelSkin.setHeadRotation) {
                this.polygonModelSkin.setHeadRotation(0, 0);
            }
            if (this.polygonModelSkin.heldItemMesh) {
                this.polygonModelSkin.heldItemMesh.visible = false;
            }
        }
        // RiderPose completes short punches itself; the walking attack latch would add extra swings.
        const isAttacking = Boolean(this.state?.isAttacking);
        if (seat === 'passenger') {
            this.riderPose.updatePassengerAnimations(this, dt, this.state.headPitch || 0, aimDiff);
            this.currentWeaponInstance?.updateAnim?.(dt, 0);
        }
        this.riderPose.apply(this, dt, ride.speed, ride.steering, ride.riderLean, seat === 'passenger', yaw, aimDiff, isAttacking);
        if (this.label) this.label.position.copy(position).addScaledVector(this.getGravityUpVector(), 2.2);
    }

    updateRecovery(dt: number) {
        if (!this.recovery.active) return;
        const bike = this.recoveryBike;
        this.recovery.update(dt, bike?.position ?? this.currentPosition, !!bike);
        this.recoveryBike = undefined;
        if (!this.recovery.active) this.applyCollisionProfile();
    }
    recoveryBike?: THREE.Object3D;

    dispose() {
        this.javaGear?.dispose();
        this.recovery.clear();
        this.riderPose.reset(this);
        const removeMesh = (modelObj: any) => {
            if (modelObj && modelObj.model) {
                this.scene.remove(modelObj.model);
                modelObj.model.traverse((object: any) => {
                    if (object.geometry) object.geometry.dispose();
                    if (object.material) {
                        if (Array.isArray(object.material)) {
                            object.material.forEach((m: any) => m.dispose());
                        } else {
                            object.material.dispose();
                        }
                    }
                });
            }
        };

        this.glbModel.dispose();
        removeMesh(this.polygonModel);
        removeMesh(this.polygonModelSkin);

        if (this.label) {
            this.scene.remove(this.label);
            if (this.label.material.map) this.label.material.map.dispose();
            this.label.material.dispose();
        }
        if (this.rigidBody) {
            this.world.removeRigidBody(this.rigidBody);
        }
    }

    getCollider() {
        return this.collider;
    }
}

function selectRoleVisualForViewer(roleVisual: any, sameRole: boolean) {
    if (!roleVisual || typeof roleVisual !== "object") {
        return { type: "none" };
    }
    if (roleVisual.sameRole || roleVisual.otherRole) {
        return sameRole ? (roleVisual.sameRole || { type: "none" }) : (roleVisual.otherRole || { type: "none" });
    }
    return roleVisual;
}
