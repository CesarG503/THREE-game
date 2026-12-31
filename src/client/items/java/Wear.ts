import * as THREE from 'three';
import { armorSlots, type Slot } from './Catalog';
import type { JavaItem } from './JavaItem';
import type { SpriteLibrary } from './Sprite';

export class Wear {
  readonly worn = new Map<Slot, JavaItem>();
  private revision = 0;
  private meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private model?: THREE.Object3D;
  constructor(
    private player: any,
    private art: SpriteLibrary,
  ) {}
  private activeModel() {
    const p = this.player;
    return (
      p.currentType === 'polygon'
        ? p.polygonModel
        : p.currentType === 'skin'
          ? p.polygonModelSkin
          : p.glbModel
    )?.model;
  }
  get defense() {
    let points = 0;
    for (const item of this.worn.values()) points += item.entry.defense;
    return points;
  }
  update(first: boolean) {
    if (this.model !== this.activeModel()) this.refresh(this.art);
    for (const part of this.meshes)
      part.visible = !first || part.name === 'Armadura · boots' || part.name === 'Armadura · leggings';
  }
  clear() {
    this.revision++;
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.userData.invisibleMaterial?.dispose();
      mesh.userData.originalMaterial?.dispose();
    }
    this.meshes = [];
  }
  refresh(art: SpriteLibrary) {
    this.art = art;
    this.clear();
    const revision = this.revision;
    this.model = this.activeModel();
    const skin = this.player.polygonModelSkin;
    if (!this.model || !skin || this.player.currentType === 'glb') return;
    const poly = this.player.currentType === 'polygon' ? this.player.polygonModel : null;
    const torso = poly?.polyRightArm?.parent;
    for (const slot of armorSlots) {
      const item = this.worn.get(slot);
      if (!item) continue;
      const material = item.entry.material === 'golden' ? 'gold' : item.entry.material;
      void art.armorMap(material, slot === 'leggings').then((map) => {
        if (!map || revision !== this.revision) return;
        const image = map.image as HTMLCanvasElement;
        const traditional = image.width === 2 * image.height;
        // Rappenem has separate left/right patches on a square equipment sheet.
        // Imported 64×32 sheets use the legacy mirrored limbs.
        const add = (
          parent: THREE.Mesh,
          w: number,
          h: number,
          d: number,
          u: number,
          v: number,
          offset = 0,
          pad = 0.6,
          side = 0,
        ) => {
          if (!parent) return;
          const geo = skin.createBoxGeometryWithUVs(w, h, d, u, v);
          if (traditional) {
            const uv = geo.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setY(i, 2 * uv.getY(i) - 1);
          } else if (slot === 'leggings' && side) {
            // The backs of the split legs aren't contiguous with the three exposed sides.
            const uv = geo.attributes.uv;
            const split = ['diamond', 'gold', 'leather', 'copper'].includes(material);
            const x = material === 'diamond' ? 40 : split ? 32 : material === 'netherite' ? 16 : 0;
            const y = material === 'diamond' ? 21 : split ? 37 : material === 'netherite' ? 36 : 20;
            for (const face of [0, 1, 4, 5]) {
              const start = x + (face === 0 ? 0 : face === 1 ? 8 : face === 5 && !split ? 12 : 4);
              for (let i = 0; i < 4; i++)
                uv.setXY(face * 4 + i, (start + (i % 2) * 4) / 64, 1 - (y + (i < 2 ? 0 : 8)) / 64);
            }
          }
          const mat = new THREE.MeshStandardMaterial({
            map,
            alphaTest: 0.2,
            roughness: material === 'leather' ? 0.9 : 0.43,
            metalness: material === 'leather' ? 0 : 0.18,
            side: THREE.DoubleSide,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.name = 'Armadura · ' + slot;
          mesh.castShadow = true;
          mesh.userData.ignorePlacementRaycast = mesh.userData.ignoreRaycast = true;
          mesh.raycast = () => {};
          mesh.position.set(side * pad * 0.5, offset, 0);
          mesh.scale.set(1 + (pad * 2) / w, 1 + (pad * 2) / h, 1 + (pad * 2) / d);
          if (side) mesh.scale.x = 1 + (pad - 0.015) / w;
          if (poly) {
            const px = w === 8 && h === 8 ? 0.053 : 0.062;
            mesh.scale.multiplyScalar(px);
            mesh.position.multiplyScalar(px);
          }
          if (this.player.cameraController?.isFirstPerson && ['helmet', 'chestplate'].includes(slot))
            mesh.visible = false;
          parent.add(mesh);
          this.meshes.push(mesh);
        };
        const body = torso ?? skin.body;
        if (slot === 'helmet') add(torso?.children[0] ?? skin.head, 8, 8, 8, 0, 0, 0, 0.82);
        if (slot === 'chestplate') add(body, 8, 12, 4, traditional ? 16 : 0, traditional ? 16 : 29, 0, 0.67);
        if (slot === 'leggings')
          add(
            body,
            8,
            traditional ? 12 : 3,
            4,
            traditional ? 16 : 0,
            traditional ? 16 : 25,
            traditional ? 0 : -4.5,
            0.42,
          );
        for (const right of [true, false]) {
          const arm = right
            ? (poly?.polyRightArm.children[0] ?? skin.rightArm)
            : (poly?.polyLeftArm.children[0] ?? skin.leftArm);
          const leg = right
            ? (poly?.polyRightLeg.children[0] ?? skin.rightLeg)
            : (poly?.polyLeftLeg.children[0] ?? skin.leftLeg);
          if (slot === 'chestplate')
            add(
              arm,
              4,
              traditional ? 12 : 4,
              4,
              traditional ? 40 : right ? 32 : 46,
              traditional ? 16 : right ? 16 : 24,
              traditional ? 0 : 4,
              0.72,
            );
          const side = leg?.parent?.position.x > 0 ? 1 : -1;
          if (slot === 'leggings')
            add(
              leg,
              4,
              traditional ? 12 : 8,
              4,
              traditional ? 0 : right ? 32 : 40,
              traditional ? 16 : right ? 33 : 17,
              traditional ? 0 : 2,
              0.44,
              side,
            );
          if (slot === 'boots')
            add(
              leg,
              4,
              traditional ? 12 : 5,
              4,
              traditional ? 0 : right ? 0 : 40,
              traditional ? 16 : right ? 52 : 49,
              traditional ? 0 : -3.5,
              0.66,
              side,
            );
        }
      });
    }
  }
}
