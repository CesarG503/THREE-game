import { blocks } from '../../blocks/BlockWorld';
import { Vector3 } from 'three';
import { itemPrefix } from '../../blocks/Resources';
import { armorSlots, validKey } from './Catalog';
import { readBlock, type HandBlock } from './HandBlock';
import { Hands, type Motion } from './Hands';
import { JavaItem } from './JavaItem';
import { Wear } from './Wear';

// Only visual state is shared. Never invoke an item's actions from a remote snapshot.
export class RemoteGear {
  private world;
  private art;
  private wear;
  private hands;
  private item?: JavaItem;
  constructor(player: any) {
    this.world = blocks(player.scene);
    this.art = this.world.sprites;
    this.wear = new Wear(player, this.art);
    this.hands = new Hands(player);
  }
  private read(id: string, previous?: JavaItem) {
    if (!validKey(id) || !this.art.resources.has(itemPrefix + id + '.png')) return;
    return previous?.key === id ? previous : new JavaItem(id);
  }
  update(
    dt: number,
    state: {
      hand?: string;
      block?: HandBlock;
      armor?: string[];
      motion?: Motion;
      progress?: number;
      point?: number[];
    },
  ) {
    let changed = this.art !== this.world.sprites;
    this.art = this.world.sprites;
    for (const slot of armorSlots) {
      const previous = this.wear.worn.get(slot);
      const id = state.armor?.[armorSlots.indexOf(slot)];
      const item = id ? this.read(id, previous) : undefined;
      if (item === previous) continue;
      if (item?.entry.slot === slot) this.wear.worn.set(slot, item);
      else if (previous) this.wear.worn.delete(slot);
      else continue;
      changed = true;
    }
    if (changed) this.wear.refresh(this.art);
    this.wear.update(false);
    this.item = state.hand ? this.read(state.hand, this.item) : undefined;
    const t = Math.min(1, Math.max(0, Number(state.progress) || 0));
    const point =
      Array.isArray(state.point) && state.point.length === 3 && state.point.every(Number.isFinite)
        ? new Vector3().fromArray(state.point)
        : undefined;
    this.hands.update(
      dt,
      this.item,
      this.art,
      state.motion,
      t,
      point,
      this.item ? undefined : readBlock(state.block),
      this.world.models,
    );
  }
  dispose() {
    this.hands.dispose();
    this.wear.clear();
  }
}
