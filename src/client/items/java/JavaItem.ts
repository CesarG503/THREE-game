import * as THREE from 'three';
import { Item } from '../Item';
import { bladeSettings, type BladeOptions } from '../SwordItem';
import { javaSwordKey } from '../../../../server/shared/sword';
import { itemPath } from '../../blocks/Resources';
import { describe, validKey, type Entry } from './Catalog';
import type { ItemContext } from '../../types';
import type { SpriteLibrary } from './Sprite';

export class JavaItem extends Item {
  readonly type = 'java_item';
  readonly entry: Entry;
  readonly blade?: BladeOptions;
  remaining: number;
  constructor(public readonly key: string) {
    if (!validKey(key)) throw Error('Identificador de ítem inválido');
    const entry = describe(key);
    super('minecraft:' + key, entry.name, itemPath(key));
    this.entry = entry;
    if (javaSwordKey(key)) this.blade = bladeSettings();
    this.remaining = entry.uses;
    this.maxStack = entry.uses || entry.slot ? 1 : 64;
  }
  clone() {
    const item = new JavaItem(this.key);
    item.count = this.count;
    item.remaining = this.remaining;
    item.iconPath = this.iconPath;
    return item;
  }
  use(context: ItemContext) {
    context.game?.javaGear?.use(this, !!context.isRightClick);
    return false;
  }
  getDisplayMesh(library?: SpriteLibrary) {
    const group = new THREE.Group();
    group.scale.setScalar(0.38);
    if (library) void library.show(group, this.key);
    return group;
  }
  static restore(data: any) {
    const item = new JavaItem(data.key);
    if (typeof data.uid === 'string' && data.uid) item.uid = data.uid;
    if (Number.isInteger(data.count)) item.count = Math.min(item.maxStack, Math.max(1, data.count));
    if (item.remaining && Number.isInteger(data.remaining))
      item.remaining = Math.max(1, Math.min(data.remaining, item.remaining));
    return item;
  }
}
