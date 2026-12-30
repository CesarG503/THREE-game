import * as THREE from 'three';
import { blocks, tintFor } from './BlockWorld';
import { blockType } from './Catalog';
import { Batch } from './Geometry';
import type { Models } from './Models';

// Only one preview exists per editor. Its geometry is kept until the item or pack changes.
export class BlockGhost {
  private source?: object;
  private models?: Models;
  private meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  hide() {
    for (const mesh of this.meshes) mesh.visible = false;
  }
  private reset() {
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.meshes = [];
  }
  show(scene: THREE.Scene, group: THREE.Group, box: THREE.Mesh, item: any, valid: boolean) {
    if (item.type !== blockType) return;
    const models = blocks(scene).models;
    if (this.source !== item || this.models !== models) {
      this.reset();
      this.source = item;
      this.models = models;
      const { blockId, blockState, blockTint } = item.logicProperties;
      models
        .get(blockId, blockState)
        .then((shape) => {
          if (this.source !== item || this.models !== models) return;
          const batches = new Map<THREE.Texture, Batch>();
          const tint = new THREE.Color(blockTint || tintFor(blockId)),
            identity = new THREE.Matrix4();
          for (const face of shape.faces) {
            const texture = face.tile.page.texture;
            if (!batches.has(texture)) batches.set(texture, new Batch());
            batches.get(texture)!.add(face, identity, tint);
          }
          for (const [map, batch] of batches) {
            const material = new THREE.MeshBasicMaterial({
              map,
              vertexColors: true,
              transparent: true,
              opacity: 0.72,
              alphaTest: 0.05,
              depthWrite: false,
            });
            const mesh = new THREE.Mesh(batch.build(), material);
            mesh.visible = false;
            mesh.raycast = () => {};
            this.meshes.push(mesh);
            group.add(mesh);
          }
        })
        .catch(() => {
          /* Show the regular placement box for unsupported models. */
        });
    }
    if (!this.meshes.length) return;
    box.visible = false;
    for (const mesh of this.meshes) {
      mesh.visible = true;
      mesh.material.color.setHex(valid ? 0xbeffce : 0xff4646);
    }
  }
}
