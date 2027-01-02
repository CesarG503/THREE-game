import * as THREE from 'three';
import { blockType, type State } from '../../blocks/Catalog';
import { tintFor } from '../../blocks/BlockWorld';
import { Batch } from '../../blocks/Geometry';
import { atlasShader } from '../../blocks/Atlas';
import type { Models, Shape } from '../../blocks/Models';
import { inFront } from './Grip';

export type HandBlock = { id: string; state?: State; tint?: string };

export function selectedBlock(item: any): HandBlock | undefined {
  if (item?.type !== blockType) return;
  const props = item.logicProperties;
  return { id: props?.blockId || 'minecraft:stone', state: props?.blockState, tint: props?.blockTint };
}

// Remote snapshots can describe a model, never a path to load or an object to spawn.
export function readBlock(input?: HandBlock): HandBlock | undefined {
  if (
    !input ||
    typeof input.id !== 'string' ||
    input.id.length > 255 ||
    !/^(?:[a-z0-9_.-]+:)?[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/.test(input.id)
  )
    return;
  const props = Object.entries(input.state ?? {});
  if (
    props.length > 48 ||
    props.some(
      ([k, v]) => !/^[a-z0-9_]{1,64}$/.test(k) || typeof v !== 'string' || !/^[a-z0-9_.:-]{1,80}$/.test(v),
    )
  )
    return;
  return {
    id: input.id,
    state: Object.fromEntries(props),
    tint: typeof input.tint === 'string' && /^#[a-f0-9]{6}$/i.test(input.tint) ? input.tint : undefined,
  };
}

// A miniature shares the pack's tiles, never the placement ghost, physics or chunk records.
export class BlockMiniature {
  private parts: { geo: THREE.BufferGeometry; view: THREE.Material; avatar: THREE.Material }[] = [];
  private revision = 0;
  private key = '';
  private models?: Models;
  readonly hand = new THREE.Group();
  readonly view = new THREE.Group();

  select(models: Models, block: HandBlock) {
    const key = JSON.stringify([block.id, block.state, block.tint]);
    if (this.models === models && this.key === key) return false;
    this.clear();
    this.models = models;
    this.key = key;
    const revision = this.revision;
    void models
      .get(block.id, block.state ?? {})
      .then((shape) => {
        if (revision === this.revision) this.build(shape, block);
      })
      .catch((error) => {
        if (revision === this.revision) console.warn('Bloque en mano', block.id, error);
      });
    return true;
  }

  private build(shape: Shape, block: HandBlock) {
    const batches = new Map<THREE.MeshLambertMaterial, Batch>();
    const tint = new THREE.Color(block.tint || tintFor(block.id));
    const bounds = new THREE.Box3();
    const identity = new THREE.Matrix4();
    for (const face of shape.faces) {
      const source = face.tile.page.materials[face.blend ? 1 : 0]!;
      if (!batches.has(source)) batches.set(source, new Batch());
      batches.get(source)!.add(face, identity, tint);
      for (const p of face.points) bounds.expandByPoint(p);
    }
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const fit = 1 / Math.max(size.x, size.y, size.z, 0.52);
    for (const [source, batch] of batches) {
      const geo = batch.build();
      geo.translate(-center.x, -center.y, -center.z).scale(fit, fit, fit);
      // Only the camera copy needs baked directional shade and near-depth protection.
      const mat = new THREE.MeshBasicMaterial({
        map: source.map,
        vertexColors: true,
        alphaTest: source.alphaTest,
        transparent: true,
        fog: false,
        toneMapped: false,
      });
      inFront(mat);
      const foreground = mat.onBeforeCompile;
      mat.onBeforeCompile = (shader, renderer) => {
        foreground(shader, renderer);
        shader.vertexShader = shader.vertexShader.replace(
          '#include <color_vertex>',
          `
          #include <color_vertex>
          vColor.rgb *= 0.76 + 0.24 * normal.y - 0.16 * normal.x;
        `,
        );
      };
      // Character fading temporarily changes opacity and depthWrite. Share
      // the atlas texture but never pass the world's material to that layer.
      const surface = source.clone();
      surface.onBeforeCompile = atlasShader;
      const avatar = new THREE.Mesh(geo, surface);
      const view = new THREE.Mesh(geo, mat);
      for (const mesh of [avatar, view]) {
        mesh.name = 'Bloque en mano · ' + block.id;
        mesh.userData.ignorePlacementRaycast = mesh.userData.ignoreRaycast = true;
        mesh.raycast = () => {};
      }
      view.renderOrder = source.transparent ? 10001 : 10000;
      view.frustumCulled = false;
      this.hand.add(avatar);
      this.view.add(view);
      this.parts.push({ geo, view: mat, avatar: surface });
    }
    // Rest the lower face on the palm, including slabs and thin decorations.
    this.view.position.y = this.hand.position.y = size.y * fit * 0.5 + 0.09;
  }

  clear() {
    this.revision++;
    this.key = '';
    this.models = undefined;
    this.hand.removeFromParent().clear();
    this.view.removeFromParent().clear();
    for (const { geo, view, avatar } of this.parts) {
      geo.dispose();
      view.dispose();
      avatar.dispose();
    }
    this.parts.length = 0;
  }
}
