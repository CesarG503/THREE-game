import * as THREE from 'three';
import { blocks, type BlockWorld } from '../../blocks/BlockWorld';
import { Projectile } from '../../weapons/Projectile';
import { JavaItem } from './JavaItem';
import { armorSlots, type Slot, totems, visualEffects } from './Catalog';
import { Hands, type Motion } from './Hands';
import { Wear } from './Wear';
import { aim, Mining, specialUse, toolTarget } from './Tools';
import { impactPhase, strokeDuration } from './ActionPose';
import { selectedBlock } from './HandBlock';

const placementDuration = 0.32;
type Action = {
  item: JavaItem;
  motion: Motion;
  time: number;
  duration: number;
  finish?: () => void;
  impact?: () => void;
  point?: THREE.Vector3;
};
export class JavaGear extends EventTarget {
  readonly world: BlockWorld;
  readonly wear: Wear;
  private hands: Hands;
  private mining: Mining;
  private action?: Action;
  private pressed?: { item: JavaItem; button: number; x: number; y: number; tap: boolean };
  private cooldown = 0;
  private effects = new Map<string, number>();
  private tick = 0;
  private idle = 0;
  private placement?: { item: object; age: number };
  private activeRole?: string;
  private vision = new THREE.AmbientLight(0xc7e6ff, 1.6);
  private get inv() {
    return this.game.inventoryManager;
  }
  constructor(private game: any) {
    super();
    this.world = blocks(game.sceneManager.scene);
    this.wear = new Wear(game.character, this.world.sprites);
    this.hands = new Hands(game.character, game);
    this.mining = new Mining(game);
    const signal = game.inputEvents.signal;
    this.world.events.addEventListener(
      'change',
      () => {
        this.wear.refresh(this.world.sprites);
        for (const item of this.inv.slots) if (item instanceof JavaItem) this.icon(item);
      },
      { signal },
    );
    window.addEventListener('mouseup', (e) => this.release(e), { signal });
    window.addEventListener('blur', () => this.cancel(), { signal });
  }
  icon(item: JavaItem) {
    const art = this.world.sprites;
    void art.icon(item.key).then((url) => {
      if (this.world.sprites === art && url !== item.iconPath) {
        item.iconPath = url;
        this.inv.updateUI();
      }
    });
  }
  private changed() {
    this.wear.refresh(this.world.sprites);
    this.dispatchEvent(new Event('armor'));
  }
  placedBlock(item: object) {
    if (item === this.inv.getCurrentItem()) this.placement = { item, age: 0 };
  }
  networkState() {
    const item = this.inv.getCurrentItem();
    const hand = item instanceof JavaItem ? item.key : undefined;
    const armor = this.wear.worn;
    const block = selectedBlock(item);
    if (!hand && !block && !armor.size) return null;
    const a = this.action?.item === item ? this.action : undefined;
    const place = block && this.placement?.item === item ? this.placement : undefined;
    return {
      hand,
      block,
      armor: armor.size ? armorSlots.map((slot) => armor.get(slot)?.key ?? '') : undefined,
      motion: place ? 'place' : a?.motion,
      point: a?.point?.toArray(),
      progress: place
        ? place.age / placementDuration
        : a
          ? Math.min(1, Math.round((100 * a.time) / a.duration) / 100)
          : undefined,
    };
  }
  equip(index: number) {
    const item = this.inv.slots[index];
    if (
      !(item instanceof JavaItem) ||
      !item.entry.slot ||
      this.game.character.isDead ||
      this.game.playerConfigManager?.getCurrentProfile()?.disableInteraction
    )
      return false;
    const slot = item.entry.slot;
    const old = this.wear.worn.get(slot);
    this.wear.worn.set(slot, item);
    this.inv.setItem(index, old ?? null);
    this.changed();
    return true;
  }
  unequip(slot: Slot) {
    const item = this.wear.worn.get(slot);
    if (!item || !this.inv.addItem(item)) return false;
    this.wear.worn.delete(slot);
    this.changed();
    return true;
  }
  reset() {
    this.cancel();
    this.effects.clear();
    this.vision.removeFromParent();
    this.wear.worn.clear();
    this.changed();
  }
  get speed() {
    return this.effects.has('freezing')
      ? 0.3
      : this.effects.has('slowness') || this.effects.has('turtle_master')
        ? 0.65
        : this.effects.has('swiftness')
          ? 1.4
          : 1;
  }
  get jump() {
    return this.effects.has('leaping') ? 1.45 : 1;
  }
  get slowFall() {
    return this.effects.has('slow_falling');
  }
  reduce(damage: number, weaponId?: string | null) {
    if (weaponId === 'minecraft:fire_charge' && this.effects.has('fire_resistance')) return 0;
    const reduced =
      damage * (1 - Math.min(20, this.wear.defense) * 0.04) * (this.effects.has('turtle_master') ? 0.5 : 1);
    const item = this.inv.getCurrentItem();
    if (item instanceof JavaItem && totems.has(item.key) && reduced >= this.game.character.currentHealth) {
      this.consume(item);
      this.effects.set('regeneration', 8);
      return Math.max(0, this.game.character.currentHealth - 1);
    }
    return reduced;
  }
  private consume(item: JavaItem, replacement?: string) {
    const index = this.inv.slots.indexOf(item);
    if (index < 0) return;
    const next = replacement ? new JavaItem(replacement) : null;
    if (item.count > 1) {
      item.count--;
      if (next) {
        const stack = this.inv.slots.find(
          (other: any) => other instanceof JavaItem && other.key === next.key && other.count < other.maxStack,
        );
        if (stack) stack.count++;
        else if (!this.inv.addItem(next)) {
          const c = this.game.character;
          const direction = this.game.sceneManager.camera.getWorldDirection(new THREE.Vector3());
          this.game.itemDropManager.dropItem(next, c.getPosition(), direction);
        }
      }
      this.inv.updateUI();
    } else this.inv.setItem(index, next);
  }
  swordUsed(item: unknown) {
    if (item instanceof JavaItem && item.blade && item === this.inv.getCurrentItem()) this.wearOut(item);
  }
  private wearOut(item: JavaItem) {
    if (item.remaining > 0 && --item.remaining === 0) this.consume(item);
    else this.inv.updateUI();
  }
  private heal(points: number) {
    const c = this.game.character;
    if (c.isDead) return;
    c.currentHealth = Math.min(c.maxHealth, c.currentHealth + points);
    c.emit('healthChanged', { current: c.currentHealth, max: c.maxHealth });
  }
  private effect(key: string) {
    if (key === 'healing') this.heal(12);
    else if (key === 'harming') this.game.character.takeDamage(8);
    else if (key !== 'water' && !visualEffects.has(key)) this.effects.set(key, 15);
  }
  private eat(item: JavaItem) {
    const { food, effect, id } = item.entry;
    if (food) this.heal(food * 2);
    if (effect) this.effect(effect);
    if (id === 'milk_bucket') this.effects.clear();
    if (id === 'honey_bottle') this.effects.delete('poison');
    if (id === 'golden_apple') this.effects.set('regeneration', 6);
    if (['poisonous_potato', 'pufferfish', 'spider_eye', 'rotten_flesh'].includes(id))
      this.effects.set('poison', 4);
    this.consume(
      item,
      id === 'milk_bucket'
        ? 'bucket'
        : effect || id === 'honey_bottle'
          ? 'glass_bottle'
          : /_(soup|stew)$/.test(id)
            ? 'bowl'
            : undefined,
    );
  }
  private launch(item: JavaItem, melee = false, charge = 1) {
    const g = this.game,
      c = g.character,
      entry = item.entry;
    const ray = aim(g);
    const eye = c
      .getPosition()
      .add(
        new THREE.Vector3(0, 1.42, 0).applyQuaternion(c.getGravityQuaternion?.() ?? new THREE.Quaternion()),
      );
    const hit = ray.intersectObjects(
      g.sceneManager.scene.children.filter((o: any) => o.visible && o.userData.mapObjectType),
      true,
    )[0];
    const direction = (hit?.point ?? ray.ray.at(32, new THREE.Vector3())).clone().sub(eye).normalize();
    const start = eye.clone().addScaledVector(direction, 0.42);
    const speed = melee ? 26 : item.key === 'bow' ? 15 + 28 * charge : 16;
    const damage =
      (melee
        ? entry.damage
        : item.key === 'bow'
          ? 4 + 10 * charge
          : item.key === 'trident'
            ? 10
            : entry.effect === 'harming' || item.key === 'fire_charge'
              ? 8
              : entry.effect
                ? 0
                : 1) * (this.effects.has('strength') ? 1.6 : this.effects.has('weakness') ? 0.5 : 1);
    const p = new Projectile(
      g.sceneManager.scene,
      g.world,
      start,
      direction,
      speed,
      damage,
      melee ? 0 : 1,
      'ball',
    );
    p.weaponId = item.id;
    p.weaponLabel = item.name;
    p.ownerColliderHandle = c.collider?.handle ?? null;
    p.particleSystem = c.particleSystem;
    if (melee) {
      p.lifetime = (entry.kind === 'spear' ? 4 : 2.55) / speed;
      p.mesh!.visible = false;
    } else {
      const mesh = p.mesh as THREE.Mesh;
      mesh.geometry.dispose();
      mesh.geometry = new THREE.BufferGeometry();
      const sprite = new THREE.Group();
      sprite.scale.setScalar(item.key === 'bow' ? 0.5 : 0.32);
      if (item.key === 'bow') {
        p.alignToFlight = true;
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction);
        sprite.rotation.set(0, -Math.PI / 2, -Math.PI / 4, 'YXZ');
      } else sprite.quaternion.copy(g.sceneManager.camera.quaternion);
      mesh.add(sprite);
      void this.world.sprites.show(sprite, item.key === 'bow' ? 'arrow' : item.key);
      if (entry.effect || item.key === 'ender_pearl' || item.key === 'wind_charge') {
        p.onContact = (point) => {
          if (c.isDead) return;
          if (item.key === 'ender_pearl') {
            const end = point.clone().addScaledVector(direction, -0.65);
            c.rigidBody.setTranslation(end, true);
            c.rigidBody.setNextKinematicTranslation(end);
          } else if (c.getPosition().distanceTo(point) < 4) {
            if (item.key === 'wind_charge') c.verticalVelocity = c.jumpForce * 1.25;
            else if (entry.effect) this.effect(entry.effect);
          }
        };
      }
    }
    c.cancelProtectionOnAttack?.();
    g.projectiles.push(p);
    if (!melee && g.networkManager?.isConnected)
      g.networkManager.sendPlayerShoot(
        start,
        direction,
        'ball',
        speed,
        damage,
        1,
        false,
        false,
        false,
        false,
        'Ninguno',
        'Ninguno',
        false,
        false,
        'Ninguno',
        { id: item.id, label: item.name },
      );
  }
  private cancel() {
    this.action = undefined;
    this.pressed = undefined;
    this.mining.clear();
  }
  private allowed() {
    const g = this.game;
    return (
      !g.character.isDead &&
      !g.checkpointSystem?.recovery?.active &&
      !g.vehicleSystem?.isDriver &&
      !g.interaction?.blocksScene &&
      !g.playerConfigManager?.getCurrentProfile?.()?.disableInteraction &&
      !g.observerCamera?.active &&
      !g.actorStudio?.active
    );
  }
  down(event: MouseEvent) {
    const item = this.inv.getCurrentItem();
    if (!(item instanceof JavaItem) || !this.allowed() || ![0, 2].includes(event.button)) return;
    if (item.blade) {
      this.game.useCurrentItem(event.button === 2);
      return;
    }
    const tap =
      event.button === 2 &&
      this.game.gameMode === 'editor' &&
      !this.game.cameraController.isFirstPerson &&
      !['bow', 'zoom'].includes(item.entry.action);
    this.pressed = { item, button: event.button, x: event.clientX, y: event.clientY, tap };
    if (!tap) this.game.useCurrentItem(event.button === 2);
  }
  private release(event: MouseEvent) {
    const press = this.pressed;
    if (!press || press.button !== event.button) return;
    this.pressed = undefined;
    if (this.inv.getCurrentItem() !== press.item || !this.allowed()) return this.cancel();
    if (press.tap && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 6)
      this.game.useCurrentItem(true);
    if (this.action?.motion === 'draw') this.finishDraw(this.action);
    if (this.action?.motion === 'look') this.action = undefined;
  }
  private finishDraw(action: Action) {
    const arrow = this.inv.slots.find(
      (i: any) => i instanceof JavaItem && ['arrow', 'spectral_arrow'].includes(i.key),
    );
    if (arrow || this.game.gameMode === 'editor') {
      this.launch(action.item, false, Math.min(1, action.time / action.duration));
      if (arrow) this.consume(arrow);
      this.wearOut(action.item);
    }
    this.action = undefined;
    this.cooldown = 0.25;
  }
  use(item: JavaItem, right: boolean) {
    if (!this.allowed() || this.inv.getCurrentItem() !== item) return;
    if (this.action && this.action.item !== item) {
      this.action = undefined;
      this.mining.clear();
    }
    const entry = item.entry;
    if (item.blade) {
      this.game.blade?.pressKey(right ? 'Mouse2' : 'Mouse0');
      return;
    }
    if (right && entry.slot) {
      this.equip(this.inv.currentSlotIndex);
      return;
    }
    if (this.action || this.cooldown > 0) return;
    const start = (motion: Motion, duration: number, finish?: () => void) => {
      this.action = { item, motion, time: 0, duration, finish };
    };
    if (right) {
      if (['axe', 'hoe', 'shovel', 'brush'].includes(entry.kind) || item.key === 'flint_and_steel') {
        const action: Action = (this.action = {
          item,
          motion: 'strike',
          duration: strokeDuration(entry.kind),
          time: 0,
          point: toolTarget(this.game)?.point,
        });
        action.impact = () => {
          action.point = toolTarget(this.game)?.point;
          if (specialUse(this.game, entry) === 'wear') this.wearOut(item);
        };
        return;
      }
      const result = specialUse(this.game, entry);
      if (result) {
        start('strike', 0.35);
        if (result === 'wear') this.wearOut(item);
        else this.consume(item, result === 'consume' ? undefined : result);
        return;
      }
    }
    if (entry.action === 'eat') {
      start('eat', item.key === 'dried_kelp' ? 0.55 : 1.25, () => this.eat(item));
      return;
    }
    if (entry.action === 'bow') {
      start('draw', 0.85);
      return;
    }
    if (entry.action === 'zoom') {
      start('look', 1.8);
      return;
    }
    if (entry.action === 'throw' && (right || item.key !== 'trident')) {
      start('thrust', 0.3, () => {
        this.launch(item);
        if (item.key === 'trident') this.wearOut(item);
        else this.consume(item);
      });
      return;
    }
    if (entry.action === 'fish') {
      const ray = aim(this.game);
      const hit = ray.intersectObjects(
        this.game.sceneManager.scene.children.filter((o: any) => o.userData.mapObjectType === 'java_block'),
        false,
      )[0];
      start('cast', 1.6, () => {
        this.wearOut(item);
        if (hit && hit.distance < 20 && hit.object.userData.logicProperties.blockId === 'minecraft:water')
          this.inv.addItem(new JavaItem(this.effects.has('luck') ? 'salmon' : 'cod'));
      });
      return;
    }
    if (!right && (entry.action === 'mine' || (entry.weapon && entry.damage > 1))) {
      const melee = ['spear', 'mace', 'trident'].includes(entry.kind);
      const action: Action = (this.action = {
        item,
        motion: entry.kind === 'spear' ? 'thrust' : 'strike',
        duration: strokeDuration(entry.kind),
        time: 0,
        point: toolTarget(this.game)?.point,
      });
      action.impact = () => {
        const hit = toolTarget(this.game);
        action.point = hit?.point;
        if (melee || !this.mining.hit(entry, hit)) this.launch(item, true);
        if (hit || melee) this.wearOut(item);
        this.idle = 0;
      };
      return;
    }
    start('lift', 0.55);
  }
  update(dt: number) {
    const g = this.game,
      c = g.character;
    if (!c) return;
    if (this.activeRole !== c.activeRoleId) {
      if (this.activeRole !== undefined && g.gameMode === 'play') this.reset();
      this.activeRole = c.activeRoleId;
    }
    const held = this.inv.getCurrentItem();
    const block = selectedBlock(held);
    if (this.placement && (this.placement.item !== held || (this.placement.age += dt) >= placementDuration))
      this.placement = undefined;
    const item = held instanceof JavaItem ? held : undefined;
    if (
      (this.action || this.pressed) &&
      (!this.allowed() ||
        (this.action && this.action.item !== item) ||
        (this.pressed && this.pressed.item !== item))
    )
      this.cancel();
    this.cooldown = Math.max(0, this.cooldown - dt);
    if ((this.idle += dt) > 1.25 && this.idle - dt <= 1.25) this.mining.clear();
    if (this.action) {
      const a = this.action;
      a.time += dt;
      if (a.impact && a.time >= a.duration * impactPhase) {
        const apply = a.impact;
        a.impact = undefined;
        apply();
      }
      if (a.time >= a.duration && !(this.pressed && ['draw', 'look'].includes(a.motion))) {
        if (a.motion === 'draw') this.finishDraw(a);
        else {
          this.action = undefined;
          a.finish?.();
        }
      }
    }
    if (item && !this.action && this.pressed?.button === 0 && item.entry.action === 'mine')
      this.use(item, false);
    if (c.isDead) this.effects.clear();
    for (const [key, left] of this.effects)
      if (left <= dt) this.effects.delete(key);
      else this.effects.set(key, left - dt);
    if (this.effects.has('night_vision') !== !!this.vision.parent) {
      if (this.vision.parent) this.vision.removeFromParent();
      else g.sceneManager.scene.add(this.vision);
    }
    if ((this.tick += dt) >= 1) {
      this.tick -= 1;
      if (this.effects.has('regeneration')) this.heal(2);
      if (this.effects.has('poison') && c.currentHealth > 1) c.takeDamage(Math.min(2, c.currentHealth - 1));
    }
    this.wear.update(g.cameraController.isFirstPerson);
    const a = this.action;
    this.hands.update(
      dt,
      item,
      this.world.sprites,
      this.placement ? 'place' : a?.motion,
      this.placement ? this.placement.age / placementDuration : a ? Math.min(1, a.time / a.duration) : 0,
      a?.point,
      block,
      this.world.models,
    );
  }
  dispose() {
    this.vision.removeFromParent();
    this.hands.dispose();
    this.mining.dispose();
    this.wear.clear();
  }
}
