import { LiquidFX } from "./LiquidFX";
import { shotLiquid, type ShotLiquid } from "../../../server/shared/shotLiquid";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { dropScale, flightLife, flightSpeed, projectileColliders, radiusFor, sweepShot } from "./Ballistics";
import { BallisticRibbon, type FlashAnchor } from "./BallisticRibbon";
import { impactResources, preloadShotResource } from "./ShotVfx";
import { shotBlast } from "../../../server/shared/shotBlast";
import { applyBlast } from "./ProjectileBlast";
import { shotStyle } from "../../../server/shared/shotStyle";

const stationary = new THREE.Vector3();
const identity = new THREE.Quaternion();
const forward = new THREE.Vector3(0, 0, 1);
const noEffects: readonly string[] = [];
function effects(list: string): readonly string[] {
  if (!list || list === "Ninguno") return noEffects;
  return [...new Set(list.split(",", 3).map(name => name.trim()).filter(name => name && name !== "Ninguno"))];
}

export class Projectile {
  scene: THREE.Scene;
  world: any;
  damage: number;
  isDead: boolean;
  lifetime: number;
  type: string;
  rebote: boolean;
  maxBounces = 0;
  bounceCount = 0;
  liquid?: ShotLiquid;
  paintRole?:string;
  paintShot?:number;
  paintOrdinal=0;
  private contactedThisStep = false;
  hasImpactEffect: boolean;
  customTracerVFX: string;
  customTracerAttached: boolean;
  private customTracers: THREE.Object3D[] = [];
  private readonly impactNames: readonly string[];
  private readonly collisionNames: readonly string[];
  direction: THREE.Vector3;
  speed: number;
  hasTracer: boolean;
  hasTrajectoryLine: boolean;
  blasterSystem: any;
  lastPosition: THREE.Vector3;
  flashAnchor?: FlashAnchor;
  shotStyle = shotStyle();
  blast = shotBlast();
  impactCount = 0;
  onContact?: (point: THREE.Vector3) => void;
  private impactedThisStep = false;
  private readonly incoming = new THREE.Vector3();
  catchUp = 0;
  contactHandle: number | null = null;
  readonly contactPoint = new THREE.Vector3();
  private readonly sweep = new THREE.Vector3();
  private readonly shape: RAPIER.Ball;
  private pathDistance = 0;
  private stepSeconds = 0;
  private timeRatio = 1;
  private readonly acceleration: THREE.Vector3;
  private readonly currentPos = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  mesh: THREE.Object3D | null;
  rigidBody: any;
  collider: any;
  colliderHandle: number;
  particleSystem: any;
  tracerDestroyOnCollision: boolean;
  tracerStayForever: boolean;
  ownerColliderHandle: number | null;
  /** Set on remote projectiles: who fired it and the server-issued id used for kill attribution. */
  shooterPlayerId: string | null = null;
  networkProjectileId: string | null = null;
  alignToFlight = false;
  weaponId: string | null = null;
  weaponLabel: string | null = null;

  constructor(
    scene: THREE.Scene,
    world: any,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    speed: number,
    damage: number,
    bulletDrop = 1.0,
    type = "ball",
    rebote = false,
    hasImpactEffect = false,
    customTracerVFX = "Ninguno",
    customImpactVFX = "Ninguno",
    tracerCollisionVFX = "Ninguno"
  ) {
    this.scene = scene;
    this.world = world;
    this.damage = damage;
    this.isDead = false;
    this.lifetime = flightLife;
    this.type = type;
    if (type === "liquid") this.liquid = shotLiquid();
    this.rebote = rebote;
    this.hasImpactEffect = hasImpactEffect;
    this.customTracerVFX = customTracerVFX;
    this.customTracerAttached = false;
    this.impactNames = effects(customImpactVFX);
    const collisions = effects(tracerCollisionVFX);
    this.collisionNames = this.impactNames.length && collisions.length
      ? collisions.filter(name => !this.impactNames.includes(name)) : collisions;
    const resources = this.collisionNames.length ? this.impactNames.concat(this.collisionNames) : this.impactNames;
    for (const name of resources) {
      const resource = impactResources.get(name);
      if (resource) preloadShotResource(resource);
    }

    this.direction = direction ? direction.clone() : new THREE.Vector3(0, 0, 1);
    this.speed = speed;

    this.hasTracer = false;
    this.hasTrajectoryLine = false;
    this.blasterSystem = null;
    this.particleSystem = null;
    this.tracerDestroyOnCollision = false;
    this.tracerStayForever = false;
    this.ownerColliderHandle = null;
    this.lastPosition = origin.clone();

    if (this.type === "ball") {
      const geo = new THREE.SphereGeometry(0.1, 8, 8);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffff00 });
      this.mesh = new THREE.Mesh(geo, mat);
      this.mesh.userData.ignoreRaycast = true;
      this.mesh.position.copy(origin);
      this.scene.add(this.mesh);
    }

    this.acceleration = new THREE.Vector3().copy(world.gravity).multiplyScalar(dropScale(bulletDrop));

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(origin.x, origin.y, origin.z)
      .setCcdEnabled(true)
      .setGravityScale(0);

    this.rigidBody = this.world.createRigidBody(bodyDesc);

    const actualSpeed = flightSpeed(type, speed);
    const velocity = direction.clone().normalize().multiplyScalar(actualSpeed);
    this.rigidBody.setLinvel({ x: velocity.x, y: velocity.y, z: velocity.z }, true);

    const radius = radiusFor(type);
    this.shape = new RAPIER.Ball(radius);
    const bounciness = this.rebote ? 0.5 : 0.0;

    const colliderDesc = RAPIER.ColliderDesc.ball(radius)
      .setRestitution(bounciness)
      .setDensity(5.0)
      .setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);

    this.collider = this.world.createCollider(colliderDesc, this.rigidBody);
    this.colliderHandle = this.collider.handle;
    projectileColliders.add(this.collider);
  }

  // Rapier steps once per render frame. Feed its CCD solver the average
  // velocity for the elapsed interval, then restore units and any rebound.
  // Never skip the initial stretch of a late remote shot through a wall.
  prepareStep(dt: number, physicsDt: number) {
    if (this.isDead || dt <= 0 || physicsDt <= 0) return;
    const elapsed = Math.min(0.08, dt);
    const extra = Math.min(this.catchUp, elapsed * 0.5);
    this.catchUp -= extra;
    this.stepSeconds = Math.min(elapsed + extra, this.lifetime);
    this.timeRatio = this.stepSeconds / physicsDt;
    this.impactedThisStep = false;
    this.contactedThisStep = false;
    this.incoming.copy(this.rigidBody.linvel());
    this.velocity.copy(this.incoming).addScaledVector(this.acceleration, this.stepSeconds * 0.5);
    // Contacts may be delivered one solver step after CCD has clamped the
    // body. Capture the first touch before friction slides it along the wall.
    this.contactHandle = null;
    this.sweep.copy(this.velocity).multiplyScalar(this.stepSeconds);
    if (!this.rebote) {
      const owner = this.ownerColliderHandle == null ? undefined : this.world.getCollider(this.ownerColliderHandle);
      const hit = sweepShot(this.world, this.lastPosition, this.sweep, this.shape, owner);
      if (hit) {
        this.contactHandle = hit.collider.handle;
        this.contactPoint.copy(this.lastPosition).addScaledVector(this.sweep, hit.time_of_impact);
        this.velocity.multiplyScalar(hit.time_of_impact);
      }
    }
    this.rigidBody.setLinvel(this.velocity.multiplyScalar(this.timeRatio), true);
  }

  // N rebounds allow N changes of direction. The next contact is terminal.
  // Count physical contacts separately from the optional damage / VFX budget.
  contact(other: RAPIER.Collider, game: any, scoring = false) {
    if (this.isDead || this.contactedThisStep) return null;
    this.contactedThisStep = true;
    const bounce = this.rebote && (!this.maxBounces || this.bounceCount < this.maxBounces);
    if (bounce) this.bounceCount++;
    const active = this.hasImpactRemaining;
    if (!active && bounce && !scoring && !this.liquid) return { bounce, point: null };
    const point = this.positionAtContact(other);
    if (this.liquid) {
      const center = this.contactPoint.copy(point);
      const fx = LiquidFX.forScene(this.scene);
      fx.splash(other, center, this.incoming, this.liquid, active, game?.paintSystem, this);
      // Split at the wall so the incoming jet never cuts across a corner.
      if (bounce) this.traceTo(center);
    }
    if (active) this.impact(point, game, other.handle);
    return { bounce, point };
  }

  positionAtContact(other: RAPIER.Collider) {
    if (this.contactHandle === other.handle) return this.contactPoint;
    if (!this.rebote) return this.rigidBody.translation();
    // By the time Rapier reports a bounce the body may already be several
    // metres away. Reconstruct that contact on the struck collider only.
    const hit = other.castShape(stationary, this.shape, this.lastPosition, identity, this.sweep, 0, 1, true);
    if (hit) return this.contactPoint.copy(this.lastPosition).addScaledVector(this.sweep, hit.time_of_impact);
    return other.projectPoint(this.lastPosition, false)?.point ?? this.rigidBody.translation();
  }

  finishStep() {
    if (this.isDead || !this.stepSeconds) return;
    this.velocity.copy(this.rigidBody.linvel()).divideScalar(this.timeRatio)
      .addScaledVector(this.acceleration, this.stepSeconds * 0.5);
    this.rigidBody.setLinvel(this.velocity, true);
  }

  private traceTo(end: THREE.Vector3, terminal = false) {
    const distance = this.lastPosition.distanceTo(end);
    if (distance <= 0.0001) return;
    if (this.liquid) LiquidFX.forScene(this.scene).trace(this.lastPosition,end,this.liquid,this.stepSeconds);
    BallisticRibbon.forScene(this.scene).trace(this.lastPosition, end, this.pathDistance, this.stepSeconds,
      this.shotStyle, this.type === "bullet", this.hasTrajectoryLine, this.hasTracer, terminal, this.flashAnchor);
    this.flashAnchor = undefined;
    this.pathDistance += distance;
    this.lastPosition.copy(end);
  }

  update(dt: number) {
    if (this.isDead || dt <= 0) return;

    if (this.rigidBody) {
      const currentPos = this.currentPos.copy(this.rigidBody.translation());
      this.traceTo(currentPos);
      this.lifetime -= this.stepSeconds || dt;
      this.stepSeconds = 0;
      if (this.lifetime <= 0) {
        this.destroy();
        return;
      }

      if (this.particleSystem && this.customTracerVFX !== "Ninguno" && !this.customTracerAttached) {
        this.customTracerAttached = true;
        if (!this.mesh) {
          this.mesh = new THREE.Group();
          this.mesh.userData.ignoreRaycast = true;
          this.scene.add(this.mesh);
        }
        for (const name of effects(this.customTracerVFX)) {
          const wrapper = this.particleSystem.spawnLoadedEffect(name, null, this.mesh, null, false);
          if (wrapper) {
            wrapper.scale.setScalar(this.shotStyle.tracerScale);
            this.customTracers.push(wrapper);
          }
        }
      }

      if (this.mesh) {
        this.mesh.position.copy(currentPos);
        if (this.customTracerAttached || this.alignToFlight) {
          this.velocity.copy(this.rigidBody.linvel());
          if (this.velocity.lengthSq() > 0) this.mesh.quaternion.setFromUnitVectors(forward, this.velocity.normalize());
        }
      }
    }
  }

  private impactEffects(names: readonly string[], point: THREE.Vector3, scale: number) {
    const system = this.particleSystem;
    for (const name of names) {
      const resource = impactResources.get(name);
      if (resource) {
        BallisticRibbon.forScene(this.scene).impact(resource, point, this.incoming, scale);
        continue;
      }
      const wrapper = system?.spawnLoadedEffect(name, point, null, null, true, 3000, true);
      wrapper?.scale.setScalar(scale);
    }
  }

  get hasImpactRemaining() {
    const limit = this.rebote && this.blast.enabled ? this.blast.impacts : 1;
    return this.impactCount < limit;
  }

  // Consume the impact before notifying damage listeners. A callback may
  // synchronously destroy the projectile or report this same collision again.
  impact(hitPos: { x: number; y: number; z: number }, game?: any, contact?: number) {
    if (this.isDead || this.impactedThisStep || !this.hasImpactRemaining) return false;
    this.impactedThisStep = true;
    this.impactCount++;
    const point = new THREE.Vector3().copy(hitPos);
    this.onContact?.(point);
    this.playImpact(point);
    if (game && this.blast.enabled) applyBlast(game, this, point, this.impactCount, contact);
    return true;
  }

  private playImpact(vPos: THREE.Vector3) {
    const scale = this.shotStyle.impactScale;
    if (this.blast.enabled && !this.impactNames.length) {
      if (this.particleSystem?.spawnExplosionEffect) this.particleSystem.spawnExplosionEffect(vPos, scale);
      else BallisticRibbon.forScene(this.scene).impact("burst", vPos, this.incoming, scale);
    } else if (this.impactNames.length) {
      this.impactEffects(this.impactNames, vPos, scale);
    } else if (this.hasImpactEffect) {
      if (this.particleSystem) {
        this.particleSystem.spawnImpactEffect(vPos, new THREE.Vector3(0, 1, 0), scale);
        if (this.type === "explosive") {
          this.particleSystem.spawnExplosionEffect(vPos, scale);
        }
      } else if (this.blasterSystem) {
        for (let i = 0; i < 5; i++) {
          const spark = this.blasterSystem.CreateParticle();
          spark.Start.copy(vPos);
          spark.End.copy(vPos).add(
            new THREE.Vector3((Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2)
          );
          spark.Velocity = new THREE.Vector3((Math.random() - 0.5) * 5, Math.random() * 5, (Math.random() - 0.5) * 5);
          spark.Colours = [new THREE.Color(0xffaa00), new THREE.Color(0x555555)];
          spark.Length = 0.1 * scale;
          spark.Life = 0.2 + Math.random() * 0.2;
          spark.TotalLife = spark.Life;
        }
      }
    }

    if (this.collisionNames.length) this.impactEffects(this.collisionNames, vPos, this.shotStyle.collisionScale);
  }

  destroy(hitPos: { x: number; y: number; z: number } | null = null) {
    if (this.isDead) return;
    this.isDead = true;

    if (hitPos) {
      this.currentPos.copy(hitPos);
      // Direct destruction with a contact is also supported outside GameLoop.
      if (!this.impactedThisStep && this.hasImpactRemaining) {
        this.impactCount++;
        this.playImpact(this.currentPos);
      }
      this.traceTo(this.currentPos, true);
      this.mesh?.position.copy(this.currentPos);
    }

    const system = this.particleSystem;
    for (const wrapper of this.customTracers) {
      this.scene.attach(wrapper);
      if (this.tracerStayForever) continue;
      system.stopLoadedEffectEmission(wrapper);
      setTimeout(() => system.destroyLoadedEffect(wrapper), this.tracerDestroyOnCollision && hitPos ? 500 : 2000);
    }
    this.customTracers.length = 0;

    if (this.mesh) {
      this.scene.remove(this.mesh);
      if (this.mesh instanceof THREE.Mesh) {
        if (this.mesh.geometry) this.mesh.geometry.dispose();
        if (Array.isArray(this.mesh.material)) {
          this.mesh.material.forEach((material) => material.dispose());
        } else if (this.mesh.material) {
          this.mesh.material.dispose();
        }
      }
    }

    if (this.rigidBody?.isValid()) {
      this.world.removeRigidBody(this.rigidBody);
    }
  }
}
