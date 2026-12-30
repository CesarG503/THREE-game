import type * as T from 'three';
import type { RiftCast } from '../../../server/shared/rift';
import type { FutureTerrain } from '../terrain/ProceduralTerrain';
import { prepareChannel, type ChannelMaterials, type PreparedChannel } from './RiftChannel';
import type { PreparedGround, RiftGround } from './RiftGround';
import { constructionTypes, planBreaks, type Break } from './RiftStructures';

export function instanceId(g: any, o: T.Object3D) {
  return (
    g.editorHierarchy?.getNode(o.userData.uuid)?.metadata?.prefabInstanceId ?? o.userData.prefabInstanceId
  );
}
export function baseHeight(terrain: any, x: number, z: number) {
  if (!terrain.settings.enabled) return 0;
  const p = terrain.field.sample(x, z);
  return p.height + p.fracture;
}

// A packet may transfer debris ownership or limit rock count without moving
// the crater. Only compare inputs to the geometry and the support graph.
function signature(cuts: RiftCast[], procedural: boolean) {
  return JSON.stringify(
    cuts.map((c) => [
      c.id,
      c.x,
      // On flat maps height only affects structural support, never the
      // projected opening. The caster bobs vertically during absorption.
      c.vortex && !procedural ? undefined : c.y,
      c.z,
      c.dx,
      c.dz,
      c.width,
      c.depth,
      c.length,
      c.round,
      c.destruction,
      c.scree,
      c.rocks,
      c.vortexReach,
      c.vortexCore,
      c.crushed,
      c.breakProps,
      c.structuralGravity,
      c.keepRemnants,
    ]),
  );
}

function buildings(g: any) {
  const snapshot = new Map<T.Object3D, { matrix: T.Matrix4; geometry: unknown; props: string }>();
  const properties = (o: T.Object3D) => {
    const d = o.userData;
    const geometry = (o as T.Mesh).geometry;
    const position = geometry?.attributes.position;
    const body = d.rigidBody;
    const colliderState = body?.isValid()
      ? Array.from({ length: body.numColliders() }, (_, i) => Number(body.collider(i).isSensor())).join('')
      : '';
    return [
      d.uuid,
      instanceId(g, o),
      d.mapObjectType,
      position ? ('data' in position ? position.data : position).version : undefined,
      geometry?.index?.version,
      colliderState,
      d.isSensor,
      d.logicProperties?.indestructible,
      d.logicProperties?.isTraversable,
    ].join('|');
  };
  function inspect(collect: boolean) {
    let count = 0,
      valid = true;
    g.sceneManager.scene.traverse((o: T.Mesh) => {
      if (!valid || !o.userData.isEditableMapObject || !constructionTypes.has(o.userData.mapObjectType))
        return;
      count++;
      o.updateWorldMatrix(true, false);
      if (collect)
        snapshot.set(o, { matrix: o.matrixWorld.clone(), geometry: o.geometry, props: properties(o) });
      else {
        const at = snapshot.get(o);
        valid =
          !!at && at.geometry === o.geometry && at.matrix.equals(o.matrixWorld) && at.props === properties(o);
      }
    });
    return valid && count === snapshot.size;
  }
  inspect(true);
  return () => inspect(false);
}

// One pending impact per client. A miss only discards speculative work. The
// server's actual cut remains the only path that can change the world.
export class ImpactPreparation {
  readonly floors: PreparedGround = new Map();
  channel?: PreparedChannel;
  terrain?: FutureTerrain;
  private parts?: Break[];
  private unchanged?: () => boolean;
  private work: Generator<void>;
  private readonly key: string;
  private readonly field: unknown;
  complete = false;
  constructor(
    private g: any,
    ground: RiftGround,
    readonly cut: RiftCast[],
    readonly when: number,
    readonly planned = cut.at(-1),
    private materials?: ChannelMaterials,
  ) {
    this.key = signature(cut, g.proceduralTerrain.settings.enabled);
    this.field = g.proceduralTerrain.field;
    this.work = this.build(ground);
  }
  matches(cuts: RiftCast[]) {
    return (
      this.field === this.g.proceduralTerrain.field &&
      this.key === signature(cuts, this.g.proceduralTerrain.settings.enabled)
    );
  }
  step() {
    if (this.complete) return;
    const until = performance.now() + 2;
    do {
      if (this.work.next().done) {
        this.complete = true;
        return;
      }
    } while (performance.now() < until);
  }
  private *build(ground: RiftGround) {
    const g = this.g,
      t = g.proceduralTerrain;
    if (t.settings.enabled) this.terrain = t.upcoming(g.environmentConfig.proceduralTerrain, this.cut);
    else yield* ground.prepare(this.cut, this.floors);
    yield;
    const terrain = this.terrain ?? t;
    this.channel = yield* prepareChannel(g, this.cut, terrain, this.materials);
    yield;
    const manager = g.sceneManager;
    if (manager.renderer?.compile && manager.camera) {
      const materials = manager.renderer.compile(this.channel.root, manager.camera, manager.scene);
      yield;
      for (const material of materials) {
        const p = manager.renderer.properties.get(material).currentProgram;
        if (p?.program && p.isReady?.() !== false) p.getUniforms();
        yield;
      }
    }
    const { scene } = g.sceneManager;
    this.unchanged = buildings(g);
    yield;
    this.parts = yield* planBreaks(
      scene,
      this.cut,
      (x, z) => baseHeight(terrain, x, z),
      (o) => instanceId(g, o),
    );
    if (this.terrain) yield* t.prepareVolumes(this.terrain);
  }
  breaks(cuts: RiftCast[]) {
    if (!this.parts || cuts.some((cut, i) => cut.y !== this.cut[i]?.y) || !this.unchanged?.()) return;
    const byId = new Map(cuts.map((c) => [c.id, c]));
    for (const part of this.parts) {
      part.owner = byId.get(part.owner.id)!;
      if (part.remain) part.remain = part.remain.map((r) => byId.get(r.id)!);
    }
    return this.parts;
  }
  attachChannel() {
    const plan = this.channel;
    this.channel = undefined;
    return plan?.attach();
  }
  dispose() {
    this.work.return(undefined);
    this.channel?.dispose();
    this.channel = undefined;
    for (const { geo } of this.floors.values()) geo.dispose();
    this.floors.clear();
  }
}
