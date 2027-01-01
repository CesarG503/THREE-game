import * as THREE from 'three';
import { blockType, defaults, dimensions, permeable, shortId } from '../../blocks/Catalog';
import { tintFor } from '../../blocks/BlockWorld';
import { removeRecoverable, snapshotMapObject } from '../../editor/history/objectHistory';
import type { Entry } from './Catalog';

export function aim(game: any) {
  const camera = game.sceneManager.camera;
  camera.updateWorldMatrix(true, false);
  const pointer =
    game.gameMode === 'editor' && !game.cameraController.isFirstPerson
      ? game.placementManager?.getPointerNDC()
      : null;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(pointer ?? new THREE.Vector2(), camera);
  return ray;
}
export function toolTarget(game: any) {
  const ray = aim(game),
    editor = game.gameMode === 'editor';
  ray.far = editor ? 40 : game.sceneManager.camera.position.distanceTo(game.character.getPosition()) + 5;
  const scene = game.sceneManager.scene;
  const candidates = scene.children.filter(
    (o: any) => o.visible && o.userData.mapObjectType && !o.userData.ignoreRaycast,
  );
  const hit = ray
    .intersectObjects(candidates, true)
    .find((h) => h.object.visible && !h.object.userData.ignoreRaycast);
  if (!hit) return;
  if (!editor && hit.point.distanceTo(game.character.getPosition()) > 5.5) return;
  return hit;
}
function hitBlock(game: any) {
  const hit = toolTarget(game);
  if (hit?.object.userData.mapObjectType === blockType && hit.object.userData.uuid) return hit;
}
function remove(game: any, object: THREE.Object3D) {
  if (game.gameMode === 'editor' && game.editorHistory) removeRecoverable(game, [object]);
  else game.deleteObjectByUuid(object.userData.uuid);
}
function transform(
  game: any,
  hit: THREE.Intersection,
  id: string,
  adjacent = false,
  state?: Record<string, string>,
) {
  const original = snapshotMapObject(hit.object);
  const pos = new THREE.Vector3().copy(original.pos);
  if (adjacent) {
    const normal = hit.face?.normal.clone().transformDirection(hit.object.matrixWorld).round();
    if (!normal || normal.lengthSq() !== 1) return false;
    pos.add(normal);
    const size = dimensions(id);
    pos.y += (size.y - 1) * normal.y * 0.5;
    if (
      game.sceneManager.scene.children.some(
        (o: any) =>
          o.userData.mapObjectType === blockType &&
          Math.abs(o.position.x - pos.x) < 0.95 &&
          Math.abs(o.position.z - pos.z) < 0.95 &&
          Math.abs(o.position.y - pos.y) < (size.y + o.scale.y) / 2 - 0.01,
      )
    )
      return false;
    const player = game.character.getPosition();
    if (
      !permeable(id) &&
      Math.abs(pos.x - player.x) < 0.8 &&
      Math.abs(pos.z - player.z) < 0.8 &&
      Math.abs(pos.y - player.y - 0.85) < 0.9 + size.y * 0.5
    )
      return false;
  }
  const blockId = 'minecraft:' + id;
  const next = {
    ...original,
    pos: { x: pos.x, y: pos.y, z: pos.z },
    originalScale: dimensions(id),
    uuid: adjacent ? THREE.MathUtils.generateUUID() : original.uuid,
    logicProperties: {
      ...(adjacent ? {} : original.logicProperties),
      blockId,
      blockState: state ?? defaults(id),
      blockTint: tintFor(id),
      isTraversable: permeable(id),
    },
  };
  if (adjacent) {
    next.parentId = null;
    next.customName = '';
    next.opacity = 1;
    next.rot = { x: 0, y: 0, z: 0 };
  }
  function apply(snapshot: typeof original) {
    game._loadSingleMapObject(structuredClone(snapshot));
    const obj = game.sceneManager.scene.children.find((o: any) => o.userData.uuid === snapshot.uuid);
    if (obj && game.gameMode === 'editor') game.broadcastObjectUpdate(obj);
  }
  if (game.gameMode === 'editor' && game.editorHistory)
    game.editorHistory.execute({
      name: 'Usar herramienta',
      execute: () => apply(next),
      undo: () => {
        if (!adjacent) return apply(original);
        game.networkManager?.sendEditorRemove?.(next.uuid);
        game.deleteObjectByUuid(next.uuid);
      },
    });
  else apply(next);
  return true;
}
const seeds: Record<string, string> = {
  wheat_seeds: 'wheat',
  beetroot_seeds: 'beetroots',
  pumpkin_seeds: 'pumpkin_stem',
  torchflower_seeds: 'torchflower',
  pitcher_pod: 'pitcher_plant',
  carrot: 'carrots',
  potato: 'potatoes',
};
const filled: Record<string, string> = {
  water_bucket: 'water',
  lava_bucket: 'lava',
  powder_snow_bucket: 'powder_snow',
};
export function specialUse(game: any, item: Entry) {
  const key = item.id;
  if (
    !['axe', 'hoe', 'shovel'].includes(item.kind) &&
    !seeds[key] &&
    !filled[key] &&
    !['bucket', 'flint_and_steel', 'bone_meal', 'brush'].includes(key) &&
    item.action !== 'place'
  )
    return;
  const hit = hitBlock(game);
  if (!hit) return;
  const id = shortId(hit.object.userData.logicProperties.blockId);
  const state = hit.object.userData.logicProperties.blockState;
  if (
    item.kind === 'hoe' &&
    ['grass_block', 'dirt', 'dirt_path', 'coarse_dirt'].includes(id) &&
    transform(game, hit, 'farmland')
  )
    return 'wear';
  if (
    item.kind === 'shovel' &&
    ['grass_block', 'dirt', 'coarse_dirt'].includes(id) &&
    transform(game, hit, 'dirt_path')
  )
    return 'wear';
  if (
    item.kind === 'axe' &&
    !id.startsWith('stripped_') &&
    /_(log|wood|hyphae|stem)$/.test(id) &&
    !id.includes('pumpkin') &&
    !id.includes('melon') &&
    transform(game, hit, 'stripped_' + id, false, state)
  )
    return 'wear';
  if (
    key === 'brush' &&
    ['suspicious_sand', 'suspicious_gravel'].includes(id) &&
    transform(game, hit, id.slice(11))
  )
    return 'wear';
  if (key === 'flint_and_steel' && transform(game, hit, 'fire', true)) return 'wear';
  if (key === 'bucket' && ['water', 'lava', 'powder_snow'].includes(id)) {
    remove(game, hit.object);
    return id + '_bucket';
  }
  if (filled[key] && transform(game, hit, filled[key]!, true)) return 'bucket';
  if (
    seeds[key] &&
    id === 'farmland' &&
    hit.face?.normal.y === 1 &&
    transform(game, hit, seeds[key]!, true, { age: '0' })
  )
    return 'consume';
  if (key === 'bone_meal' && ['wheat', 'carrots', 'potatoes', 'beetroots'].includes(id)) {
    const age = id === 'beetroots' ? '3' : '7';
    if (state?.age !== age && transform(game, hit, id, false, { age })) return 'consume';
  }
  if (item.action === 'place' && transform(game, hit, key, true)) return 'consume';
}
export class Mining {
  private target?: THREE.Object3D;
  private progress = 0;
  private indicator = new THREE.Box3Helper(new THREE.Box3(), 0xffcc55);
  constructor(private game: any) {
    this.indicator.raycast = () => {};
    this.indicator.userData.ignoreRaycast = true;
  }
  clear() {
    this.target = undefined;
    this.progress = 0;
    this.indicator.removeFromParent();
  }
  hit(entry: Entry, hit: THREE.Intersection | undefined) {
    if (!hit) {
      this.clear();
      return false;
    }
    const object = hit.object;
    const normal =
      hit.face?.normal.clone().transformDirection(object.matrixWorld) ?? new THREE.Vector3(0, 1, 0);
    this.game.character.particleSystem?.spawnImpactEffect?.(hit.point, normal, 0.3);
    if (object.userData.mapObjectType !== blockType || !object.userData.uuid) {
      this.clear();
      return false;
    }
    const id = shortId(object.userData.logicProperties.blockId);
    if (['water', 'lava', 'bedrock', 'barrier'].includes(id)) return false;
    if (this.target !== object) {
      this.clear();
      this.target = object;
    }
    const preferred = /(leaves|wool|vine|web|grass$|flower)/.test(id)
      ? 'shears'
      : /(planks|_log|_wood|fence|bookshelf|chest|_door|_stem|bamboo)/.test(id)
        ? 'axe'
        : /(dirt|sand$|grass_block|snow|gravel|clay|mud|farmland)/.test(id)
          ? 'shovel'
          : /(hay_block|moss|sculk|wart|sponge)/.test(id)
            ? 'hoe'
            : 'pickaxe';
    const effort = id.includes('obsidian') ? 20 : preferred === 'pickaxe' ? 7 : preferred === 'axe' ? 5 : 3;
    const amount = entry.id === preferred ? 6 : entry.kind === preferred ? entry.speed : 1;
    this.progress += amount / effort;
    if (this.progress >= 0.999) {
      this.clear();
      remove(this.game, object);
    } else {
      this.indicator.box.setFromObject(object).expandByScalar(0.008);
      (this.indicator.material as THREE.LineBasicMaterial).color.setHSL(
        (1 - this.progress) * 0.15,
        0.95,
        0.6,
      );
      if (!this.indicator.parent) this.game.sceneManager.scene.add(this.indicator);
    }
    return true;
  }
  dispose() {
    this.clear();
    this.indicator.dispose();
  }
}
