import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {
  FALL_MS,
  RIFT_FRAME_MS,
  crushImpact,
  fallEnergy,
  type RiftCast,
  type FallFrame,
  type FallReport,
  type DebrisImpact,
} from '../../../server/shared/rift';
import type { RiftRemnants } from './RiftFracture';
import { constructionTypes, type Break } from './RiftStructures';

type Unit = {
  root: T.Group;
  key: string;
  slot: number;
  parts: Break[];
  start: T.Vector3;
  shape: number[];
  body?: R.RigidBody;
  release: (() => void)[];
  done: boolean;
  last: number;
  target?: FallFrame;
  from: T.Vector3;
  rotation: T.Quaternion;
  incoming: number;
  age: number;
};
const identity = (p: Break) => (p.prefab ? 'p:' + p.prefab : 'o:' + (p.object.userData.uuid ?? p.object.uuid));
const round = (n: number) => Math.round(n * 1000) / 1000;
const membership = 0x2000;
const volume = (s: T.Vector3) => s.x * s.y * s.z;
type Events = {
  impact: (event: DebrisImpact) => void;
  crush: (ids: string[]) => void;
  shatter: (parts: Break[]) => void;
};

// The elected peer runs a compound Rapier body for each falling prefab.
// Replicas borrow the same meshes and follow snapshots without deciding hits.
export class PrefabFall {
  private units = new Map<string, Unit>();
  private targets = new Map<number, string>();
  private readonly remotePosition = new T.Vector3();
  private readonly remoteRotation = new T.Quaternion();
  private budget = 512;
  private nextSlot = 0;
  private driver: string;
  private net: any;
  private connected: boolean;
  private clock: number;
  private simulating() {
    return !this.connected || this.driver === this.net.playerId;
  }
  has(key: string) {
    return this.units.has(key);
  }
  snapshot() {
    return [...this.units.values()].flatMap((u) => (!u.done && u.target ? [u.target] : []));
  }
  get active() {
    return [...this.units.values()].some((u) => !u.done);
  }
  constructor(
    private g: any,
    private cut: RiftCast,
    parts: Break[],
    private remnants?: RiftRemnants,
    private events?: Events,
    now = cut.time + 510,
    frames?: FallFrame[],
  ) {
    this.driver = frames?.[0]?.driver ?? cut.debrisDriver ?? cut.owner;
    this.net = g.networkManager;
    this.connected = !!(this.net?.isConnected && this.net.riftSync);
    this.clock = now;
    this.append(parts, frames);
  }
  append(parts: Break[], frames?: FallFrame[]) {
    const grouped = new Map<string, Break[]>();
    const excess: Break[] = [];
    for (const p of parts) {
      const key = identity(p);
      if (this.units.has(key)) continue;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(p);
    }
    for (const key of [...grouped.keys()].sort()) {
      const frame = frames?.find((f) => f.key === key);
      if (frames && !frame) continue;
      const members = grouped.get(key)!;
      if (this.units.size >= this.cut.fallBodies || !this.budget) {
        excess.push(...members);
        continue;
      }
      const bounds = new T.Box3();
      const release: (() => void)[] = [];
      const root = new T.Group();
      root.name = 'RIFT · caída de prefab';
      root.userData.ignorePlacementRaycast = true;
      const parts: Break[] = [];
      for (const member of members) {
        const remains = member.detached
          ? this.remnants?.separated(member)
          : this.remnants?.takeForFall(member.object);
        const b = remains ? new T.Box3().setFromObject(remains.group) : member.bounds.clone();
        if (b.isEmpty()) b.copy(member.bounds);
        bounds.union(b);
        parts.push({ ...member, source: b });
        if (remains) {
          root.add(remains.group);
          release.push(remains.dispose);
          this.budget = Math.max(0, this.budget - remains.group.children.length);
          continue;
        }
        const borrow = (node: T.Object3D) => {
          const m = node as T.Mesh;
          if (
            !this.budget ||
            !m.isMesh ||
            m.userData.ignorePlacementRaycast ||
            (m as T.InstancedMesh).isInstancedMesh
          )
            return;
          const copy = new T.Mesh(m.geometry, m.material);
          copy.castShadow = m.castShadow;
          copy.receiveShadow = true;
          copy.matrixAutoUpdate = false;
          copy.matrix.copy(m.matrixWorld);
          copy.raycast = () => {};
          copy.userData.ignorePlacementRaycast = true;
          root.add(copy);
          this.budget--;
        };
        const obj = member.object;
        obj.updateWorldMatrix(true, true);
        if ((obj as T.Mesh).isMesh) borrow(obj);
        else for (const child of obj.children) child.traverseVisible(borrow);
      }
      const start = bounds.getCenter(new T.Vector3()),
        half = bounds.getSize(new T.Vector3()).multiplyScalar(0.5).clampScalar(0.025, 80);
      if (frame) start.fromArray(frame.shape);
      for (const node of root.children) {
        if (node.matrixAutoUpdate) node.position.sub(start);
        else node.matrix.premultiply(new T.Matrix4().makeTranslation(-start.x, -start.y, -start.z));
      }
      root.position.copy(start);
      this.g.sceneManager.scene.add(root);
      const v = parts.reduce(
        (sum, p) => sum + (p.solid === false ? 0 : volume(p.source!.getSize(new T.Vector3()))),
        0,
      );
      const shape =
        frame?.shape ?? [...start.toArray(), ...half.toArray(), Math.min(v, volume(half) * 8)].map(round);
      const slot = frame?.slot ?? this.nextSlot;
      this.nextSlot = Math.max(this.nextSlot, slot + 1);
      const u: Unit = {
        root,
        parts,
        start,
        slot,
        shape,
        key,
        done: false,
        last: -Infinity,
        release,
        from: start.clone(),
        rotation: new T.Quaternion(),
        incoming: 0,
        age: this.clock,
      };
      this.units.set(key, u);
      if (frame) this.receive(frame, true);
      else if (this.simulating()) {
        this.createBody(u);
        this.publish(u, false);
      }
    }
    if (excess.length) this.events?.shatter(excess);
  }
  private createBody(u: Unit) {
    const world = this.g.world as R.World;
    const p = u.root.position;
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setRotation(u.root.quaternion)
        .setCcdEnabled(true)
        .setAngularDamping(0.38)
        .setLinearDamping(0.035),
    );
    u.body = body;
    // Preserve the spaces between columns and avoid one solid building-sized box.
    const boxes = u.parts.filter((p) => p.solid !== false).map((p) => p.source!.clone());
    if (!boxes.length) {
      this.finish(u, false);
      return;
    }
    if (boxes.length > 32) {
      boxes.sort((a, b) => a.min.y - b.min.y || a.min.x - b.min.x || a.min.z - b.min.z);
      const merged: T.Box3[] = [];
      for (let i = 0; i < boxes.length; i++) {
        const j = Math.floor((i * 32) / boxes.length);
        (merged[j] ??= new T.Box3()).union(boxes[i]);
      }
      boxes.splice(0, boxes.length, ...merged);
    }
    const v = boxes.reduce((sum, b) => sum + volume(b.getSize(new T.Vector3()).clampScalar(0.05, 160)), 0);
    const density = Math.min(60000, u.shape[6] * this.cut.fallDensity) / Math.max(0.00001, v);
    for (const b of boxes) {
      const half = b.getSize(new T.Vector3()).multiplyScalar(0.5).clampScalar(0.025, 80),
        d = b.getCenter(new T.Vector3()).sub(u.start);
      const filter = 0xffff & ~membership & ~0x4000 & (this.cut.fallPlayers ? 0xffff : ~2);
      world.createCollider(
        R.ColliderDesc.cuboid(half.x, half.y, half.z)
          .setTranslation(d.x, d.y, d.z)
          .setDensity(density)
          .setFriction(0.68)
          .setCollisionGroups((membership << 16) | filter),
        body,
      );
    }
    if (u.target) body.setLinvel(new T.Vector3().fromArray(u.target.pose, 7), true);
    if (!this.targets.size)
      this.g.sceneManager.scene.traverse((obj: T.Object3D) => {
        const data = obj.userData,
          rb = data.rigidBody;
        if (
          data.isEditableMapObject &&
          constructionTypes.has(data.mapObjectType) &&
          rb?.isValid() &&
          data.uuid &&
          !data.logicProperties?.indestructible
        )
          this.targets.set(rb.handle, data.uuid);
      });
  }
  private contacts(u: Unit) {
    const body = u.body!,
      world = this.g.world as R.World;
    const hits: NonNullable<FallReport['contacts']> = [];
    const unique = new Set<string>();
    let landed = false;
    for (let i = 0; i < body.numColliders(); i++) {
      const col = body.collider(i);
      const others: R.Collider[] = [];
      world.contactPairsWith(col, (o) => {
        if (!o.isSensor()) others.push(o);
      });
      for (const other of others) {
        let point: number[] | undefined;
        world.contactPair(col, other, (m) => {
          if (!m.numSolverContacts() || Math.abs(m.normal().y) < 0.28) return;
          const { x, y, z } = m.solverContactPoint(0);
          if (y <= u.root.position.y + 0.22) point = [x, y, z].map(round);
        });
        if (!point) continue;
        const player = this.playerId(other);
        landed = true;
        if (player && (!this.cut.fallPlayers || (player === this.cut.owner && !this.cut.impactSelf))) continue;
        const parent = other.parent();
        const object = (parent && this.targets.get(parent.handle)) ?? this.remnants?.ownerOf(other.handle);
        if (!player && !object) continue;
        const key = player ? 'p' + player : 'o' + object;
        if (unique.has(key) || hits.length >= 48) continue;
        unique.add(key);
        hits.push(player ? { player, point } : { object: object!, point });
      }
    }
    return landed ? hits : undefined;
  }
  private playerId(other: R.Collider) {
    if (this.g.character?.collider?.handle === other.handle) return this.net?.playerId ?? 'self';
    for (const [id, player] of this.net?.remotePlayers ?? [])
      if (player.collider?.handle === other.handle) return id as string;
    return undefined;
  }
  private publish(u: Unit, done: boolean, contacts?: FallReport['contacts']) {
    if (!u.body || u.done) return;
    const v = u.body.linvel();
    const msg: FallReport = {
      id: this.cut.id,
      key: u.key,
      slot: u.slot,
      done,
      shape: u.shape,
      pose: [...u.root.position.toArray(), ...u.root.quaternion.toArray(), v.x, v.y, v.z].map(round),
      contacts,
    };
    u.last = this.clock;
    if (this.connected) {
      this.net.sendPlayerAction('riftFall', msg);
    } else if (done) {
      const f: FallFrame = { ...msg, type: 'riftFall', stamp: this.clock, driver: this.driver };
      const ids: string[] = [];
      for (const hit of contacts ?? []) {
        if (hit.player) {
          const event = crushImpact(this.cut, f, hit.player);
          if (event) this.events?.impact(event);
        } else if (hit.object && this.cut.chainBreak && fallEnergy(this.cut, f) >= this.cut.fallStrength)
          ids.push(hit.object);
      }
      if (ids.length) this.events?.crush(ids);
    }
  }
  private finish(u: Unit, shatter: boolean) {
    if (u.done) return;
    u.done = true;
    if (u.body?.isValid()) this.g.world.removeRigidBody(u.body);
    u.body = undefined;
    u.root.removeFromParent();
    u.root.clear();
    for (const fn of u.release.splice(0)) fn();
    if (shatter) {
      const transform = new T.Matrix4()
        .compose(u.root.position, u.root.quaternion, new T.Vector3(1, 1, 1))
        .multiply(new T.Matrix4().makeTranslation(-u.start.x, -u.start.y, -u.start.z));
      for (const p of u.parts) {
        p.source!.applyMatrix4(transform);
        p.fallSpeed = Math.min(
          18,
          Math.max(u.incoming, Math.sqrt(19.62 * Math.max(0, u.start.y - u.root.position.y))),
        );
      }
      this.events?.shatter(u.parts);
    }
  }
  receive(frame: FallFrame, initial = false) {
    this.driver = frame.driver;
    const u = this.units.get(frame.key);
    if (!u || u.done || (!initial && u.target && u.target.stamp > frame.stamp)) return;
    u.slot = frame.slot;
    u.from.copy(u.root.position);
    u.rotation.copy(u.root.quaternion);
    u.target = frame;
    if (initial || frame.done || this.simulating()) {
      u.root.position.fromArray(frame.pose);
      u.root.quaternion.fromArray(frame.pose, 3).normalize();
    }
    if (frame.done) this.finish(u, !initial);
    else if (this.simulating() && !u.body) this.createBody(u);
    else if (!this.simulating() && u.body) {
      if (u.body.isValid()) this.g.world.removeRigidBody(u.body);
      u.body = undefined;
    }
  }
  transfer(driver: string) {
    this.driver = driver;
    if (this.simulating())
      for (const u of this.units.values())
        if (!u.done && !u.body && !u.target) {
          this.createBody(u);
          this.publish(u, false);
        }
  }
  update(now: number) {
    this.clock = now;
    for (const u of this.units.values()) {
      if (u.done) continue;
      if (now >= this.cut.time + FALL_MS - 100) {
        this.finish(u, false);
        continue;
      }
      if (!u.body) {
        const f = u.target;
        if (f) {
          const t = T.MathUtils.clamp((now - f.stamp) / RIFT_FRAME_MS, 0, 1);
          u.root.position.lerpVectors(u.from, this.remotePosition.fromArray(f.pose), t);
          u.root.quaternion.slerpQuaternions(u.rotation, this.remoteRotation.fromArray(f.pose, 3).normalize(), t);
        }
        continue;
      }
      const body = u.body;
      if (!body.isValid()) {
        this.finish(u, false);
        continue;
      }
      u.root.position.copy(body.translation());
      u.root.quaternion.copy(body.rotation());
      const hits = this.contacts(u);
      if (hits || body.isSleeping() || now - u.age > 4250 || u.start.y - u.root.position.y > 148) {
        this.publish(u, true, hits);
        this.finish(u, true);
      } else if (now - u.last >= RIFT_FRAME_MS) this.publish(u, false);
      if (u.body) u.incoming = Math.max(0, -body.linvel().y);
    }
  }
  dispose() {
    for (const u of this.units.values()) this.finish(u, false);
    this.units.clear();
    this.targets.clear();
  }
}
