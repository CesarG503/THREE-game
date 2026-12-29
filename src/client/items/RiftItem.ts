import * as T from 'three';
import { Item } from './Item';
import type { ItemContext } from '../types';
import { RIFT_ID, riftSettings, type RiftSettings } from '../../../server/shared/rift';

export class RiftItem extends Item {
  type = 'magic';
  rift: RiftSettings;
  equippedHand = 'right';
  constructor(settings?: Partial<RiftSettings>) {
    super(RIFT_ID, 'RIFT · Fractura', '/assets/rift.svg');
    this.maxStack = 1;
    this.rift = riftSettings(settings);
  }
  clone() {
    return new RiftItem(this.rift);
  }
  use({ game, isRightClick }: ItemContext) {
    if (isRightClick) game?.rifts?.cancel();
    else game?.rifts?.begin(this);
    return false;
  }
  getEquipMesh() {
    const grip = new T.Group();
    const wand = staff().clone();
    wand.rotation.x = -Math.PI / 2;
    grip.add(wand);
    return grip;
  }
  getDisplayMesh() {
    return staff().clone();
  }
}
let model: T.Group;
function staff() {
  if (model) return model;
  model = new T.Group();
  const metal = new T.MeshStandardMaterial({ color: 0xa8773f, roughness: 0.34, metalness: 0.65 });
  const crystal = new T.MeshBasicMaterial({ color: 0x88faff });
  const handle = new T.Mesh(
    new T.CylinderGeometry(0.037, 0.02, 1.52, 7),
    new T.MeshStandardMaterial({ color: 0x31233c }),
  );
  model.add(handle);
  for (const y of [-0.73, 0.57, 0.72]) {
    const ring = new T.Mesh(new T.CylinderGeometry(0.052, 0.046, 0.085, 8), metal);
    ring.position.y = y;
    model.add(ring);
  }
  const crown = new T.Mesh(new T.TorusGeometry(0.17, 0.022, 5, 7), metal);
  crown.position.y = 0.9;
  model.add(crown);
  const gem = new T.Mesh(new T.OctahedronGeometry(0.095), crystal);
  gem.scale.y = 1.7;
  gem.position.y = 0.9;
  model.add(gem);
  for (const sign of [-1, 1]) {
    const prong = new T.Mesh(new T.ConeGeometry(0.045, 0.35, 5), metal);
    prong.position.set(0.154 * sign, 0.96, 0);
    prong.rotation.z = 0.23 * sign;
    model.add(prong);
  }
  return model;
}
