import { seatField } from './vehicleDefinition';
import { VEHICLE_SEATS } from '../../../server/shared/vehicleContract';
import * as THREE from 'three';
import { getControllerDamage } from '../utils/DamageController';
import { normalizeMotorbikeSettings } from './MotorbikeSettings';
import { vehicleUp } from './VehicleGravity';
import type { MotorbikeVisual } from './MotorbikeModel';
import { impactDamage, normalizeImpact, type VehicleImpact } from '../../../server/shared/vehicleGameplay';

export function isMotorbikeBroken(props: any) {
  return props?.durabilityEnabled === true && props.durability <= 0;
}

/** Each vehicle has independent damage intervals; only its network owner applies damage. */
/** Days of repairs without a word fit in it: only for the first time somebody is heard. */
const MAX_REVISION_JUMP = 1e7;
/** While repairing it goes up once per frame, so between two words of the same person it cannot jump more than this. */
const REVISIONS_PER_SECOND = 500;

export class VehicleDurability {
  private elapsed = 0;
  private explosions = new WeakMap<MotorbikeVisual, number>();
  private lastHits = new WeakMap<MotorbikeVisual, WeakMap<THREE.Object3D, number>>();
  private revisions = new WeakMap<MotorbikeVisual, number>();
  /** Who the last count came from. Each person keeps their own: another one starts from what they say. */
  private speaker = new WeakMap<MotorbikeVisual, { id: string; at: number }>();
  private told = new WeakMap<THREE.Object3D, number>();
  private blows = new WeakMap<MotorbikeVisual, { at: Map<unknown, number>; last: number }>();
  constructor(private game: any, private onDamage?: (bike: MotorbikeVisual) => void) {}

  private authority(bike: MotorbikeVisual): string {
    const network = this.game.networkManager;
    const local = network?.playerId || 'local';
    if (!network?.isConnected) return local;
    const peers = [local, ...network.remotePlayers.keys()] as string[];
    const riders = [...network.remotePlayers.entries()]
      .filter(([, player]: any) => player.state?.motorbike?.uuid === bike.userData.uuid)
      .map(([id, player]: any) => ({ id, seat: player.state.motorbike.seat ?? 'driver' }));
    if (this.game.vehicleSystem?.mounted === bike) riders.push({ id: local, seat: this.game.vehicleSystem.seat });
    for (const seat of VEHICLE_SEATS) {
      const rider = riders.filter((r: any) => r.seat === seat).map((r: any) => r.id).sort()[0];
      if (rider) return rider;
      const id = bike.userData[seatField(seat)];
      if (peers.includes(id)) return id;
    }
    // Whoever shoved it is the one who sees where it goes and what it hits.
    if (peers.includes(bike.userData.vehicleMover)) return bike.userData.vehicleMover;
    // A parked bike also takes damage, with one client responsible for it.
    return peers.sort()[0];
  }

  /** Whether this client is the one who tells the others about it. */
  answers(bike: MotorbikeVisual) { return this.authority(bike) === (this.game.networkManager?.playerId || 'local'); }
  /** One more change, told by this client. */
  private mine(bike: MotorbikeVisual) { this.revisions.set(bike, (this.revisions.get(bike) ?? 0) + 1); this.speaker.delete(bike); }
  state(bike: MotorbikeVisual) {
    return { durability: bike.userData.logicProperties.durability, durabilityRevision: this.revisions.get(bike) ?? 0 };
  }

  /** `from` is whoever answers for the vehicle now; without it, only the count decides. */
  receive(bike: MotorbikeVisual, state: any, from?: string) {
    if (typeof state?.durability !== 'number' || !Number.isFinite(state.durability) || state.durability < 0 ||
        !Number.isSafeInteger(state.durabilityRevision) || state.durabilityRevision < 0 ||
        state.durabilityRevision > Number.MAX_SAFE_INTEGER / 2) return;
    const known = this.revisions.get(bike), last = this.speaker.get(bike), same = from === undefined || last?.id === from;
    // A made-up number would leave everybody deaf to the true ones that follow: it is not believed, and it ends with whoever said it.
    if (same && (state.durabilityRevision <= (known ?? -1) ||
        state.durabilityRevision > (known ?? 0) + (last && known !== undefined ? 1000 + REVISIONS_PER_SECOND * (this.elapsed - last.at) : MAX_REVISION_JUMP))) return;
    if (from !== undefined) this.speaker.set(bike, { id: from, at: this.elapsed });
    const props = normalizeMotorbikeSettings(bike.userData.logicProperties);
    if (props.durabilityEnabled && state.durability < props.durability) this.onDamage?.(bike);
    bike.userData.logicProperties.durability = Math.min(props.maxDurability, state.durability);
    this.revisions.set(bike, state.durabilityRevision);
  }

  receiveAction(playerId: string, state: any, bikes: MotorbikeVisual[]) {
    const bike = bikes.find(b => b.userData.uuid === state?.uuid);
    // With no name it is the room telling whoever has just arrived.
    if (!bike || (playerId !== '' && playerId !== this.authority(bike))) return;
    const before = bike.userData.logicProperties?.durability, impact = state.blow === true ? normalizeImpact(bike.userData.logicProperties?.impact) : null;
    this.receive(bike, state, playerId);
    if (impact) this.shake(bike, impact, before - bike.userData.logicProperties.durability);
  }

  repairForRecovery(bike: MotorbikeVisual) {
    const props = normalizeMotorbikeSettings(bike.userData.logicProperties);
    if (!props.durabilityEnabled || props.durability >= props.maxDurability) return;
    bike.userData.logicProperties.durability = props.maxDurability;
    this.mine(bike);
  }

  /** Each player answers for their own health, the one who drives and the ones who ride along. */
  private shake(bike: MotorbikeVisual, impact: VehicleImpact, lost: number) {
    const character = this.game.character;
    if (!(lost > 0) || !impact.riders || this.game.vehicleSystem?.mounted !== bike || !character || character.isDead) return;
    character.takeDamage(Math.round(character.maxHealth * lost / Math.max(1, bike.userData.logicProperties.maxDurability ?? 100) * impact.riders / 100));
  }
  /** Leaning on the same wall is one blow, however long it lasts. */
  impact(bike: MotorbikeVisual, impact: VehicleImpact, hit: { into: number; other: any }): number {
    const props = bike.userData.logicProperties;
    if (props?.durabilityEnabled !== true || isMotorbikeBroken(props)) return 0;
    const amount = Math.round(impactDamage(impact, hit.into, props.maxDurability ?? 100) * 10) / 10;
    if (amount <= 0) return 0;
    let blows = this.blows.get(bike); if (!blows) this.blows.set(bike, blows = { at: new Map(), last: -Infinity });
    const id = hit.other?.isObject3D ? hit.other : hit.other?.handle ?? 'world', last = blows.at.get(id);
    if (last !== undefined && this.elapsed - last < impact.cooldown) { blows.at.set(id, this.elapsed); return 0; }
    // A wall made of twenty blocks is still one wall.
    if (this.elapsed - blows.last < Math.min(0.15, impact.cooldown)) return 0;
    if (blows.at.size > 24) blows.at.clear();
    blows.at.set(id, this.elapsed); blows.last = this.elapsed;
    const before = props.durability ?? props.maxDurability;
    if (!this.damage(bike, amount, true)) return 0;
    this.shake(bike, impact, before - bike.userData.logicProperties.durability);
    return amount;
  }

  damage(bike: MotorbikeVisual, amount: number, blow = false): boolean {
    if (!Number.isFinite(amount) || amount <= 0 || !bike.userData.logicProperties?.durabilityEnabled ||
        this.authority(bike) !== (this.game.networkManager?.playerId || 'local')) return false;
    const props = normalizeMotorbikeSettings(bike.userData.logicProperties);
    if (isMotorbikeBroken(props)) return false;
    Object.assign(bike.userData.logicProperties, props, { durability: Math.max(0, props.durability - amount) });
    this.mine(bike);
    this.onDamage?.(bike);
    this.game.floatingTextManager?.spawnText(`-${amount}`, bike.position.clone().addScaledVector(vehicleUp(bike), 1), '#FF9933', 2);
    if (this.game.networkManager?.isConnected) {
      this.game.networkManager.sendPlayerAction('motorbikeDurability', { uuid: bike.userData.uuid, ...this.state(bike), ...(blow ? { blow: true } : undefined) });
    }
    if (isMotorbikeBroken(bike.userData.logicProperties) && props.explosionDamageEnabled) {
      const explosion = {
        uuid: bike.userData.uuid,
        revision: this.revisions.get(bike)!,
        position: { x: bike.position.x, y: bike.position.y, z: bike.position.z },
        damage: props.explosionDamage,
        radius: props.explosionRadius,
      };
      // Publish before applying local damage: the blast can kill and unseat the driver.
      if (this.game.networkManager?.isConnected) this.game.networkManager.sendPlayerAction('motorbikeExplosion', explosion);
      this.applyExplosion(bike, explosion);
    }
    return true;
  }

  receiveExplosion(playerId: string, state: any, bikes: MotorbikeVisual[]) {
    const bike = bikes.find(candidate => candidate.userData.uuid === state?.uuid);
    if (!bike || playerId !== this.authority(bike) || !bike.userData.logicProperties?.durabilityEnabled ||
        !bike.userData.logicProperties.explosionDamageEnabled) return;
    if (!Number.isSafeInteger(state.revision) || state.revision <= 0 ||
        state.revision < (this.revisions.get(bike) ?? 0) ||
        typeof state.damage !== 'number' || !Number.isFinite(state.damage) || state.damage < 0 || state.damage > 100000 ||
        typeof state.radius !== 'number' || !Number.isFinite(state.radius) || state.radius < 0 || state.radius > 100 ||
        ![state.position?.x, state.position?.y, state.position?.z].every(value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e6)) return;
    this.applyExplosion(bike, state);
  }

  private applyExplosion(bike: MotorbikeVisual, state: { revision: number; position: { x: number; y: number; z: number }; damage: number; radius: number }) {
    if (state.revision <= (this.explosions.get(bike) ?? 0)) return;
    this.explosions.set(bike, state.revision);
    const origin = new THREE.Vector3(state.position.x, state.position.y, state.position.z);
    const character = this.game.character;
    character?.particleSystem?.spawnExplosionEffect?.(origin);
    // Every client owns its own player's health; remote avatars must not take damage twice.
    if (!character || character.isDead || state.damage <= 0 || state.radius <= 0) return;
    if (character.getPosition().distanceToSquared(origin) <= state.radius * state.radius) {
      character.takeDamage(state.damage);
    }
  }

  private touches(bike: MotorbikeVisual, source: THREE.Object3D) {
    const body = source.userData.rigidBody;
    const collider = bike.userData.rigidBody.collider(0);
    if (body?.isValid()) {
      for (let i = 0; i < body.numColliders(); i++) {
        const other = body.collider(i);
        // Keep the road's trimesh and acceleration structure in Rapier. Passing
        // other.shape to Shape.contactShape would rebuild both for every bike.
        if (other.contactShape(collider.shape, bike.position, bike.quaternion, 0.06)) return true;
      }
      return false;
    }
    const bounds = new THREE.Box3().setFromObject(source);
    const dims = bike.userData.originalScale;
    const bikeBounds = new THREE.Box3(new THREE.Vector3(-dims.x / 2, -dims.y / 2, -dims.z / 2), new THREE.Vector3(dims.x / 2, dims.y / 2, dims.z / 2));
    bikeBounds.applyMatrix4(new THREE.Matrix4().compose(bike.position, bike.quaternion, new THREE.Vector3(1, 1, 1))).expandByScalar(0.06);
    return bikeBounds.intersectsBox(bounds);
  }

  update(bikes: MotorbikeVisual[], dt: number) {
    this.elapsed += dt;
    const sources = !bikes.length ? [] : this.game.sceneManager.scene.children.filter((obj: THREE.Object3D) => obj.userData.logicProperties?.enableDamage === true);
    for (const bike of bikes) {
      if (!bike.userData.logicProperties?.durabilityEnabled || !bike.userData.rigidBody?.isValid()) continue;
      const props = normalizeMotorbikeSettings(bike.userData.logicProperties);
      Object.assign(bike.userData.logicProperties, props);
      if (isMotorbikeBroken(props) || this.authority(bike) !== (this.game.networkManager?.playerId || 'local')) continue;
      const impact = normalizeImpact(bike.userData.logicProperties.impact);
      if (impact?.repair && props.durability < props.maxDurability && this.elapsed - (this.blows.get(bike)?.last ?? -Infinity) > 5) {
        bike.userData.logicProperties.durability = Math.min(props.maxDurability, props.durability + props.maxDurability * impact.repair / 100 * dt);
        this.mine(bike);
        // Whoever drives already tells it with every movement; a parked one is told once a second, and when it is done.
        if (!bike.userData.vehicleDriver && this.game.networkManager?.isConnected && (this.elapsed - (this.told.get(bike) ?? -Infinity) >= 1 || bike.userData.logicProperties.durability >= props.maxDurability)) {
          this.told.set(bike, this.elapsed); this.game.networkManager.sendPlayerAction('motorbikeDurability', { uuid: bike.userData.uuid, ...this.state(bike) });
        }
      }
      let hits = this.lastHits.get(bike);
      if (!hits) { hits = new WeakMap(); this.lastHits.set(bike, hits); }
      for (const source of sources) {
        if (source === bike || !this.touches(bike, source)) continue;
        const damageProps = source.userData.logicProperties;
        const last = hits.get(source);
        const cooldown = Number(damageProps.damageCooldown ?? 1);
        if (last !== undefined && this.elapsed - last + 1e-8 < (Number.isFinite(cooldown) ? Math.max(0, cooldown) : 1)) continue;
        const accumulated = Number(damageProps.accumulatedDamage ?? 0);
        if (damageProps.enableDamageStopLimit && accumulated >= Number(damageProps.damageStopLimit ?? 100)) continue;
        const damage = getControllerDamage(damageProps, props.maxDurability);
        if (damage <= 0) continue;
        hits.set(source, this.elapsed);
        this.damage(bike, damage);
        damageProps.accumulatedDamage = accumulated + damage;
        if (isMotorbikeBroken(bike.userData.logicProperties)) break;
      }
    }
  }
}
