import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  MAX_RIFT_BODIES,
  RIFT_IMPACT_MS,
  MAX_ROCKS,
  throwsRocks,
  rockCast,
  debrisCast,
  riftPoint,
  riftWidth,
  FALL_MS,
  RIFT_FRAME_MS,
  debrisEnd,
  type RiftCast,
  type DebrisFrame,
  type DebrisContact,
  type DebrisImpact,
  debrisImpact,
  RIFT_ID,
} from '../../../server/shared/rift';
import { groundBounds } from './RiftBasin';
import { terrainSurfaceSampler } from '../terrain/TerrainVolume';
import { shardTemplate } from './RiftFracture';
import type { Break } from './RiftStructures';

const clamp = T.MathUtils.clamp;
const playerGroup = 2;
const rubbleGroup = 0x4000;
type Shard = {
  body: RAPIER.RigidBody;
  incoming: T.Vector3;
  contacts: Set<string>;
  scale: T.Vector3;
  from: T.Vector3;
  to: T.Vector3;
  oldRotation: T.Quaternion;
  rotation: T.Quaternion;
};

function unpack(c: RiftCast, pose: number[], i: number, position: T.Vector3, rotation: T.Quaternion) {
  position.set(c.x + pose[i] / 100, c.y + pose[i + 1] / 100, c.z + pose[i + 2] / 100);
  rotation.fromArray(pose, i + 3).normalize();
}

// Only one peer runs the dynamic bodies. Other players collide with interpolated
// kinematic copies. Static dimensions and tints travel only on creation/resync.
class RubbleBatch {
  private mesh: T.InstancedMesh;
  private chunks: Shard[] = [];
  private dummy = new T.Object3D();
  private lastSend = -Infinity;
  private lastPose?: number[];
  private stamp = -Infinity;
  private interpolation = RIFT_FRAME_MS;
  private shapes: number[] = [];
  private lastDraw = -Infinity;
  private resting = false;
  settled = false;
  get ground() {
    return this.cut.id.endsWith('/rocks');
  }
  constructor(
    private world: RAPIER.World,
    scene: T.Scene,
    readonly cut: RiftCast,
    readonly driver: string,
    readonly dynamic: boolean,
    count: number,
  ) {
    this.mesh = new T.InstancedMesh(
      shardTemplate(false),
      new T.MeshStandardMaterial({ roughness: 0.87, flatShading: true }),
      count,
    );
    this.mesh.name = this.ground ? 'Fractura · rocas expulsadas' : 'RIFT · fragmentos físicos';
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.userData.ignorePlacementRaycast = true;
    this.mesh.raycast = () => {};
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
  }
  get count() {
    return this.chunks.length;
  }
  private add(p: T.Vector3, q: T.Quaternion, scale: T.Vector3, color: number) {
    const c = this.cut;
    const desc = this.dynamic
      ? RAPIER.RigidBodyDesc.dynamic()
      : RAPIER.RigidBodyDesc.kinematicPositionBased();
    desc.setTranslation(p.x, p.y, p.z).setRotation(q);
    if (this.dynamic)
      desc.setCcdEnabled(true).setLinearDamping(0.2).setAngularDamping(0.62).setCanSleep(true);
    const body = this.world.createRigidBody(desc);
    // Ground and authored structures use Rapier's default group. The avatars
    // use bit 2. Replicas do not impart impulses to another driver's debris.
    const filter = this.dynamic
      ? c.debrisPlayers
        ? 0xffff
        : 0xffff ^ playerGroup
      : c.debrisPlayers
        ? playerGroup
        : 0;
    const collider = RAPIER.ColliderDesc.cuboid(scale.x * 0.5, scale.y * 0.5, scale.z * 0.5)
      .setMass(c.debrisMass)
      .setFriction(c.debrisFriction * 0.01)
      .setRestitution(c.debrisBounce * 0.01)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
      .setCollisionGroups((rubbleGroup << 16) | filter);
    this.world.createCollider(collider, body);
    this.mesh.setColorAt(this.count, new T.Color(color));
    this.chunks.push({
      incoming: new T.Vector3(),
      contacts: new Set(),
      body,
      scale,
      from: p.clone(),
      to: p,
      oldRotation: q.clone(),
      rotation: q,
    });
    this.shapes.push(Math.round(scale.x * 100), Math.round(scale.y * 100), Math.round(scale.z * 100), color);
    return body;
  }
  // The outer layer erupts from the lip. Its share comes out of the same
  // per-room budget, leaving the other fragments to fall back into the pit.
  // No mesh reads or raycasts per rock while it flies. Rapier owns contact.
  eject(count: number, g: any) {
    const c = this.cut;
    const strength = c.rockForce * 0.01;
    const shape = c.rocks;
    const outer = Math.round((count * shape.outerShare) / 100);
    const dimension = (n: number) => Math.max(10, Math.min(165, Math.round(n * 100))) / 100;
    for (let i = 0; i < count; i++) {
      const phase = 2.399963 * i + c.x * 0.43 + c.z * 0.76;
      const side = i % 2 ? 1 : -1;
      const rim = i < outer;
      const u = (i * 0.618034 + 0.39) % 1;
      const d = c.length * (0.09 + 0.82 * u);
      const edge = riftWidth(c, d, side);
      const outward = !rim && i % 3 !== 1;
      const across = side * (rim ? edge + 0.24 + 0.22 * shape.scatter * u : edge * (outward ? 0.77 : 0.24));
      const point = riftPoint(c, d, across);
      const terrain = g.proceduralTerrain;
      const floor = terrain?.settings.enabled ? terrain.field.sample(point.x, point.z).height : 0;
      // Stratification avoids a batch with no large stones. Quantize before
      // creating the collider so the remote proxy has identical dimensions.
      const mix = ((i * 0.754877666 + 0.947) % 1) ** 1.35;
      const size = (shape.small + (shape.large - shape.small) * mix) * (rim ? shape.outerSize * 0.01 : 1);
      const scale = new T.Vector3(
        dimension(size),
        dimension(size * shape.thickness * 0.01 * (0.91 + 0.21 * Math.sin(phase))),
        dimension(size * shape.breadth * 0.01 * (0.95 + 0.24 * Math.cos(phase))),
      );
      const pos = new T.Vector3(point.x, floor + 0.12 + scale.length() * 0.5, point.z);
      const q = new T.Quaternion().setFromEuler(
        new T.Euler(0.38 * Math.sin(phase), phase, 0.48 * Math.cos(phase)),
      );
      const b = this.add(pos, q, scale, [0x64473a, 0x997255, 0x544139, 0x786357][i % 4]!);
      const reach = rim
        ? shape.scatter * (0.5 + 0.29 * Math.sin(phase))
        : outward
          ? 3.8 + 1.9 * Math.sin(phase)
          : -0.9;
      const speed = side * strength * reach;
      const lateral = strength * (rim && c.round ? reach * (u - 0.5) * 1.8 : 2.8 * Math.cos(phase));
      b.setLinvel(
        {
          x: c.dx * lateral - c.dz * speed,
          y: strength * (7.6 + 2.4 * Math.cos(phase * 1.42)),
          z: c.dz * lateral + c.dx * speed,
        },
        true,
      );
      b.setAngvel(
        { x: strength * 5 * Math.sin(phase), y: side * strength * 4, z: strength * 5 * Math.cos(phase) },
        true,
      );
    }
  }
  // All peers, including the driver, use the quantized solver pose. A new
  // map's broad phase is not ready on the first frame, so do not re-raycast.
  settle(g: any) {
    const solids: { part: Shard; volume: number }[] = [];
    const inMap = groundBounds(g);
    const positions = this.mesh.geometry.getAttribute('position');
    const vertex = new T.Vector3();
    const terrain = g.proceduralTerrain;
    const sample = terrain?.settings.enabled ? terrainSurfaceSampler(terrain.field, terrain.bounds) : null;
    const o = this.dummy;
    for (const [i, part] of this.chunks.entries()) {
      const { body, scale } = part;
      if (!this.settled && this.dynamic) {
        if (this.lastPose) unpack(this.cut, this.lastPose, i * 7, part.to, part.rotation);
        else if (body.isValid()) {
          part.to.copy(body.translation());
          part.rotation.copy(body.rotation());
        }
      }
      o.position.copy(part.to);
      o.quaternion.copy(part.rotation);
      o.scale.copy(scale);
      if (scale.x > 0) {
        const { x, z } = part.to;
        if (!inMap(x, z)) o.scale.setScalar(0);
        else {
          // Project the rotated shard onto the actual surface. Cache case triangles
          // and ignore the opposite bank across a vertical cliff.
          const floor = sample ? sample(x, z).height : (g.rifts?.surfaceY(x, z) ?? 0);
          let lift = 0;
          const radius = scale.length() * 0.5;
          for (let j = 0; j < positions.count; j++) {
            vertex.fromBufferAttribute(positions, j).multiply(scale).applyQuaternion(o.quaternion);
            const px = x + vertex.x,
              pz = z + vertex.z;
            if (!inMap(px, pz)) continue;
            const delta = sample ? sample(px, pz).height - floor : 0;
            if (Math.abs(delta) <= radius) lift = Math.max(lift, delta - vertex.y);
          }
          o.position.y = floor + lift * (1 - this.cut.rocks.embed * 0.01);
        }
      }
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
      if (!body.isValid()) continue;
      if (!o.scale.x || !this.cut.debrisPlayers || !this.cut.rocks.solids) {
        this.world.removeRigidBody(body);
        continue;
      }
      // Use integer dimensions for identical ordering on the driver and replicas.
      const volume = Math.round(scale.x * 100) * Math.round(scale.y * 100) * Math.round(scale.z * 100);
      solids.push({ part, volume });
      body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, false);
      body.setTranslation(o.position, false);
      body.setRotation(o.quaternion, false);
      body.setNextKinematicTranslation(o.position);
      body.setNextKinematicRotation(o.quaternion);
    }
    solids.sort((a, b) => b.volume - a.volume);
    for (const [rank, { part }] of solids.entries()) {
      const { body, scale } = part;
      if (rank >= this.cut.rocks.solids) {
        this.world.removeRigidBody(body);
        continue;
      }
      if (this.settled) continue;
      // Only the few permanent obstacles need precise hulls. Empty corners of
      // the flight proxy shouldn't catch a player after the stone has landed.
      const points = new Float32Array(positions.count * 3);
      for (let j = 0; j < positions.count; j++)
        vertex
          .fromBufferAttribute(positions, j)
          .multiply(scale)
          .toArray(points, 3 * j);
      const hull = RAPIER.ColliderDesc.convexHull(points);
      const collider = body.collider(0);
      if (hull) collider.setShape(hull.shape);
      collider.setCollisionGroups((rubbleGroup << 16) | playerGroup);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
    this.mesh.frustumCulled = true;
    this.settled = true;
  }
  seed(parts: Break[], count: number) {
    const c = this.cut;
    parts.sort(
      (a, b) =>
        a.bounds.min.x - b.bounds.min.x || a.bounds.min.z - b.bounds.min.z || a.bounds.min.y - b.bounds.min.y,
    );
    const color = new T.Color();
    for (let i = 0; i < count; i++) {
      const part = parts[Math.floor((i * parts.length) / count)];
      const { object, collapse } = part,
        bounds = part.source ?? part.bounds;
      const size = bounds.getSize(new T.Vector3());
      const p = bounds.getCenter(new T.Vector3());
      const angle = i * 2.39996 + c.x;
      const side = i % 2 ? 1 : -1;
      // Stratified samples inside the bounds avoid an explosive pile of coincident bodies.
      const per = Math.ceil(count / parts.length);
      const cell = i % per;
      const j = (cell + 0.5) / per - 0.5;
      const k = (((cell * 3) % per) + 0.5) / per - 0.5;
      if (size.x >= size.z) {
        p.x += j * size.x * 0.84;
        p.z += 0.18 * Math.sin(angle) * size.z;
      } else {
        p.z += j * size.z * 0.84;
        p.x += 0.18 * Math.sin(angle) * size.x;
      }
      p.y += k * size.y * 0.78;
      const along = (p.x - c.x) * c.dx + (p.z - c.z) * c.dz;
      const across = (p.z - c.z) * c.dx - (p.x - c.x) * c.dz;
      p.x +=
        c.dx * (clamp(along, -8, c.length + 14) - along) -
        c.dz * (clamp(across, -c.width / 2 - 12, c.width / 2 + 12) - across);
      p.z +=
        c.dz * (clamp(along, -8, c.length + 14) - along) +
        c.dx * (clamp(across, -c.width / 2 - 12, c.width / 2 + 12) - across);
      p.y = clamp(p.y, c.y - 90, c.y + 90);
      const scale = size
        .multiplyScalar(c.debrisSize * 0.01 * (0.31 + 0.055 * Math.sin(angle)))
        .clampScalar(0.14, 1.45);
      scale.set(
        Math.round(100 * scale.x) / 100,
        Math.round(100 * scale.y) / 100,
        Math.round(100 * scale.z) / 100,
      );
      const mat = (object as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>).material;
      color.set(mat?.color ?? 0x907764).multiplyScalar(0.74 + 0.2 * Math.cos(angle));
      const body = this.add(p, new T.Quaternion(), scale, color.getHex());
      const blast = c.debrisForce * 0.01;
      const kick = (collapse ? 1.1 : 5.1 + Math.sin(angle) * 2.4) * side * blast;
      const forward = (1.4 + Math.cos(angle * 2) * 2) * blast;
      body.setLinvel(
        {
          x: -c.dz * kick + c.dx * forward,
          y: (collapse ? -0.8 : 7 + Math.cos(angle) * 4) * blast - (part.fallSpeed ?? 0) * 0.52,
          z: c.dx * kick + c.dz * forward,
        },
        true,
      );
      body.setAngvel(
        { x: Math.sin(angle) * 5 * blast, y: side * 3 * blast, z: Math.cos(angle) * 4 * blast },
        true,
      );
    }
  }
  accept(frame: DebrisFrame, initial: boolean) {
    if (frame.stamp < this.stamp) return;
    if (!initial && frame.pose.length !== this.count * 7) return;
    this.interpolation = clamp(frame.stamp - this.stamp, 60, 150);
    this.stamp = frame.stamp;
    this.lastDraw = -Infinity;
    for (let i = 0; i < frame.pose.length / 7; i++) {
      if (initial) {
        const shape = frame.shape!;
        const p = new T.Vector3(),
          q = new T.Quaternion();
        unpack(this.cut, frame.pose, i * 7, p, q);
        const s = new T.Vector3().fromArray(shape, i * 4).multiplyScalar(0.01);
        const body = this.add(p, q, s, shape[i * 4 + 3]);
        if (this.dynamic && frame.velocity?.length === (frame.pose.length / 7) * 3)
          body.setLinvel(new T.Vector3().fromArray(frame.velocity, i * 3).multiplyScalar(0.01), true);
      } else {
        const part = this.chunks[i];
        part.from.copy(part.to);
        part.oldRotation.copy(part.rotation);
        unpack(this.cut, frame.pose, i * 7, part.to, part.rotation);
      }
      // All zeroes retire a single piece that has fallen out of the world.
      const piece = this.chunks[i];
      if (
        !frame.pose[i * 7 + 3] &&
        !frame.pose[i * 7 + 4] &&
        !frame.pose[i * 7 + 5] &&
        !frame.pose[i * 7 + 6]
      ) {
        if (piece.body.isValid()) piece.body.setEnabled(false);
        piece.scale.setScalar(0);
      }
    }
  }
  // Solver contacts only. A glancing broad-phase overlap or a sleeping shard
  // beneath a player's feet cannot generate repeated damage.
  contacts(players: Map<number, string>, report: (contact: DebrisContact) => void) {
    const c = this.cut;
    if (!this.dynamic || !c.debrisPlayers || (!c.impactDamage && !c.impactPush)) return;
    for (let i = 0; i < this.count; i++) {
      const { body, scale, incoming, contacts } = this.chunks[i];
      if (!scale.x || !body.isValid()) continue;
      if (body.isSleeping()) {
        incoming.setScalar(0);
        continue;
      }
      if (players.size && incoming.lengthSq() > c.impactSpeed * c.impactSpeed) {
        const collider = body.collider(0);
        const candidates: RAPIER.Collider[] = [];
        this.world.contactPairsWith(collider, (other) => {
          if (players.has(other.handle)) candidates.push(other);
        });
        for (const other of candidates) {
          const victim = players.get(other.handle)!;
          if (contacts.has(victim) || (victim === c.owner && !c.impactSelf)) continue;
          let touching = false;
          this.world.contactPair(collider, other, (m) => {
            if (m.numSolverContacts() > 0) touching = true;
          });
          if (!touching) continue;
          contacts.add(victim);
          report({
            id: c.id,
            shard: i,
            victim,
            velocity: incoming.toArray().map((v) => Math.round(v * 100)),
          });
        }
      }
      incoming.copy(body.linvel());
    }
  }
  step(now: number, send?: (frame: Partial<DebrisFrame>) => void) {
    if (!this.dynamic && this.lastDraw > this.stamp + this.interpolation) return true;
    if (this.dynamic && this.resting && this.chunks.every((p) => p.body.isValid() && p.body.isSleeping()))
      return true;
    const t = clamp((now - this.stamp) / this.interpolation, 0, 1);
    const publish = this.dynamic && send && now - this.lastSend >= (this.ground ? 150 : RIFT_FRAME_MS);
    const pose = publish ? ([] as number[]) : null;
    const c = this.cut;
    let moving = false;
    const o = this.dummy;
    for (let i = 0; i < this.chunks.length; i++) {
      const piece = this.chunks[i],
        body = piece.body;
      if (!body.isValid()) return false;
      if (this.dynamic) {
        const p = body.translation(),
          q = body.rotation();
        o.position.copy(p);
        o.quaternion.copy(q);
        if (!body.isSleeping()) moving = true;
        if (
          !Number.isFinite(p.x + p.y + p.z + q.w) ||
          Math.abs(p.y - c.y) > 155 ||
          Math.hypot(p.x - c.x, p.z - c.z) > c.length + 80
        ) {
          body.setEnabled(false);
          piece.scale.setScalar(0);
        }
        if (piece.scale.x === 0) {
          o.position.set(0, 0, 0);
          o.quaternion.identity();
          if (pose) pose.push(0, 0, 0, 0, 0, 0, 0);
        } else if (pose)
          pose.push(
            Math.round((o.position.x - c.x) * 100),
            Math.round((o.position.y - c.y) * 100),
            Math.round((o.position.z - c.z) * 100),
            Math.round(1000 * o.quaternion.x),
            Math.round(1000 * o.quaternion.y),
            Math.round(1000 * o.quaternion.z),
            Math.round(1000 * o.quaternion.w),
          );
      } else {
        o.position.lerpVectors(piece.from, piece.to, t);
        o.quaternion.slerpQuaternions(piece.oldRotation, piece.rotation, t);
        if (this.lastDraw <= this.stamp + this.interpolation) {
          moving = true;
          if (piece.scale.x > 0) {
            body.setNextKinematicTranslation(o.position);
            body.setNextKinematicRotation(o.quaternion);
          }
        }
      }
      o.scale.copy(piece.scale);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    // Render the last settled pose once. No repeated network frames for sleeping bodies.
    if (moving || this.lastDraw === -Infinity || this.dynamic) this.mesh.instanceMatrix.needsUpdate = true;
    this.lastDraw = now;
    this.resting = !moving && (!send || !!pose);
    if (pose && send) {
      this.lastSend = now;
      if (!this.lastPose || pose.some((x, i) => x !== this.lastPose![i])) {
        send({ id: c.id, pose, ...(!this.lastPose ? { shape: this.shapes } : {}) });
        this.lastPose = pose;
      }
    }
    return true;
  }
  dispose() {
    for (const { body } of this.chunks) if (body.isValid()) this.world.removeRigidBody(body);
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as T.Material).dispose();
    this.mesh.dispose();
  }
}

export class RiftPhysics {
  private batches = new Map<string, RubbleBatch>();
  private victims = new Map<number, string>();
  private applied = new Map<string, { seen: number; last: number }>();
  // Keep just the candidate pieces until the first authoritative frame arrives.
  private pending = new Map<string, { until: number; parts: Break[] }>();
  constructor(private g: any) {}
  get count() {
    let n = 0;
    for (const b of this.batches.values()) if (!b.ground) n += b.count;
    return n;
  }
  launchRocks(c: RiftCast) {
    if (!throwsRocks(c)) return false;
    const cut = rockCast(c);
    if (this.batches.has(cut.id)) return false;
    const net = this.g.networkManager;
    const driver = cut.debrisDriver ?? cut.owner;
    if (net?.isConnected && net.riftSync && (!net.riftPhysics || driver !== net.playerId)) return false;
    let free = MAX_ROCKS;
    for (const b of this.batches.values()) if (b.ground && !b.settled) free -= b.count;
    const count = Math.min(free, cut.rockCount);
    if (count <= 0) return false;
    const batch = new RubbleBatch(this.g.world, this.g.sceneManager.scene, cut, driver, true, count);
    batch.eject(count, this.g);
    this.batches.set(cut.id, batch);
    return true;
  }
  private groundDirty = false;
  terrainChanged() {
    this.groundDirty = true;
  }
  launch(c: RiftCast, parts: Break[]) {
    const net = this.g.networkManager;
    const count = Math.min(MAX_RIFT_BODIES - this.count, c.debrisCount, parts.length * 6);
    if (!c.debrisPhysics || count < 1 || this.batches.has(c.id)) return false;
    if (net?.isConnected && net.riftSync) {
      if (!net.riftPhysics) return false;
      if ((c.debrisDriver ?? c.owner) !== net.playerId) {
        this.pending.set(c.id, { until: c.time + 1900, parts: parts.slice(0, 24) });
        return true;
      }
    }
    const b = new RubbleBatch(
      this.g.world,
      this.g.sceneManager.scene,
      c,
      c.debrisDriver ?? c.owner,
      true,
      count,
    );
    b.seed(parts, count);
    this.batches.set(c.id, b);
    return true;
  }
  receive(frame: DebrisFrame, cuts: RiftCast[], now: number) {
    const cut = debrisCast(cuts, frame.id);
    const rocks = frame.id.endsWith('/rocks');
    if (!cut || !cut.debrisPhysics || (!rocks && now >= debrisEnd(cut))) return;
    if (!frame.pose.length) {
      if (rocks) {
        const owner = cuts.find((c) => c.id + '/rocks' === frame.id)!;
        owner.debrisDriver = frame.driver;
        if (
          now >= cut.time + RIFT_IMPACT_MS &&
          now < cut.time + 1900 &&
          frame.driver === this.g.networkManager.playerId
        )
          this.launchRocks(owner);
        return;
      }
      cut.debrisDriver = frame.driver;
      const saved = this.pending.get(cut.id);
      if (saved && now < saved.until && frame.driver === this.g.networkManager.playerId) {
        this.pending.delete(cut.id);
        this.launch(cut, saved.parts);
      }
      return;
    }
    this.pending.delete(cut.id);
    const prior = this.batches.get(cut.id);
    if (prior && prior.driver === frame.driver) {
      if (!prior.dynamic) prior.accept(frame, false);
      return;
    }
    const count = frame.pose.length / 7;
    if (
      !frame.shape ||
      (rocks ? count > cut.rockCount : count + this.count - (prior?.count ?? 0) > MAX_RIFT_BODIES)
    )
      return;
    prior?.dispose();
    const b = new RubbleBatch(
      this.g.world,
      this.g.sceneManager.scene,
      cut,
      frame.driver,
      now < debrisEnd(cut) && frame.driver === this.g.networkManager.playerId,
      count,
    );
    b.accept(frame, true);
    this.batches.set(cut.id, b);
  }
  impact(hit: DebrisImpact, c: RiftCast, now: number) {
    if (
      !c ||
      c.id !== hit.id ||
      hit.shard < 0 ||
      hit.shard >= (hit.fall ? c.fallBodies : c.debrisCount) ||
      now - hit.stamp > 1000 ||
      (hit.fall
        ? hit.stamp >= c.time + FALL_MS || !c.fallPhysics || !c.fallPlayers
        : hit.stamp >= debrisEnd(c) || !c.debrisPlayers || !c.debrisPhysics)
    )
      return;
    const ch = this.g.character;
    if (
      !ch ||
      ch.isDead ||
      ch.noClip ||
      this.g.vehicleSystem?.mounted ||
      this.g.playSession?.inLobby ||
      this.g.networkManager?.switchingSpace ||
      this.g.checkpointSystem?.recovery?.active
    )
      return;
    const self = c.owner === (this.g.networkManager?.playerId ?? 'self');
    if (self && !c.impactSelf) return;
    const token = hit.fall ? 'fall:' + c.id : c.id;
    const entry = this.applied.get(token) ?? { seen: 0, last: -Infinity };
    if (entry.seen & (1 << hit.shard)) return;
    entry.seen |= 1 << hit.shard;
    this.applied.set(token, entry);
    if (!hit.fall && hit.stamp - entry.last < c.impactInterval) return;
    entry.last = hit.stamp;
    if (ch.isRespawnProtectionActive?.() && ch.respawnProtectionConfig?.type === 'invulnerability') return;
    const impulse = new T.Vector3().copy(hit.impulse);
    if (impulse.lengthSq()) ch.applyImpulse(impulse);
    // The room already registered this hit. Never send it back as playerHit.
    if (hit.damage)
      ch.takeDamage(hit.damage, {
        shooterPlayerId: self ? null : c.owner,
        projectileId: self ? null : c.projectileId,
        weaponId: RIFT_ID,
        weaponLabel: hit.fall ? 'RIFT · derrumbe' : 'RIFT · escombros',
        headshot: false,
      });
  }
  prune(cuts: RiftCast[], now: number) {
    for (const id of this.applied.keys())
      if (
        !cuts.some((c) =>
          id === 'fall:' + c.id ? now < c.time + FALL_MS : c.id === id && now < debrisEnd(c),
        )
      )
        this.applied.delete(id);
    for (const [id, b] of this.batches)
      if (
        b.ground
          ? !cuts.some((c) => c.id + '/rocks' === id)
          : now >= debrisEnd(b.cut) || !cuts.some((c) => c.id === id)
      ) {
        b.dispose();
        this.batches.delete(id);
      }
  }
  update(now: number) {
    for (const [id, p] of this.pending) if (now >= p.until) this.pending.delete(id);
    if (!this.batches.size) return;
    const changed = this.groundDirty;
    this.groundDirty = false;
    if (!changed) {
      let active = false;
      for (const b of this.batches.values())
        if (!b.settled) {
          active = true;
          break;
        }
      if (!active) return;
    }
    const net = this.g.networkManager;
    this.victims.clear();
    const add = (id: string, avatar: any) => {
      const col = avatar?.collider;
      if (col?.isValid() && !avatar.isDead && !avatar.noClip && !col.isSensor())
        this.victims.set(col.handle, id);
    };
    add(net?.playerId ?? 'self', this.g.character);
    if (net?.isConnected) for (const [id, remote] of net.remotePlayers ?? []) add(id, remote);
    for (const [id, b] of this.batches) {
      if (b.ground && now >= debrisEnd(b.cut)) {
        if (!b.settled || changed) b.settle(this.g);
        continue;
      }
      const send =
        net?.isConnected && net.riftPhysics && net.socket?.bufferedAmount < 65536
          ? (frame: Partial<DebrisFrame>) => net.sendPlayerAction('riftDebris', frame)
          : undefined;
      if (now < debrisEnd(b.cut) && b.dynamic)
        b.contacts(this.victims, (contact) => {
          if (net?.isConnected) {
            if (send) net.sendPlayerAction('riftContact', contact);
          } else {
            const hit = debrisImpact(b.cut, contact, now);
            if (hit) this.impact(hit, b.cut, now);
          }
        });
      if (now >= debrisEnd(b.cut) || !b.step(now, send)) {
        b.dispose();
        this.batches.delete(id);
      }
    }
  }
  clear() {
    this.pending.clear();
    this.applied.clear();
    for (const b of this.batches.values()) b.dispose();
    this.batches.clear();
  }
}
