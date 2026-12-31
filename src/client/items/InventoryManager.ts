import { createSlot, drawSlot, drawFuel, inventoryCount, inventoryDragType } from "../ui/modules/InventorySlots";
import type { ItemLike } from "../types";
import { ensureItemUid, getItemUid } from "./ItemInstance";
import { isTextInput } from "../input/InteractionCoordinator";
import { isHotbarBlocked as checkHotbarBlocked } from "../input/keyboardGuards";

export class InventoryManager {
  uiSlots: HTMLElement[] = [];
  capacity = 0;
  slots: Array<ItemLike | null> = [];
  currentSlotIndex = 0;
  onItemChange: ((item: ItemLike | null) => void) | null = null;
  private container: HTMLElement;
  private dropItem?: ((index: number) => void) | null;
  private parked = new Map<number,ItemLike>();

  constructor(containerId: string, public game?: any) {
    this.container = document.getElementById(containerId)!;
    this.setCapacity(9);
    this.setupEventListeners();
  }

  setCapacity(value: number) {
    const count = inventoryCount(value);
    if (count === this.capacity) return;
    // Temporarily hidden tools belong to the editor, never to another Play role.
    if (this.game?.gameMode === "editor") {
      for (let i = count; i < this.capacity; i++) {
        const item = this.slots[i];
        if (item) this.parked.set(i, item);
      }
    }
    this.slots.length = Math.min(count, this.capacity);
    while (this.slots.length < count) {
      const i = this.slots.length;
      this.slots.push(this.parked.get(i) ?? null);
      this.parked.delete(i);
    }
    this.capacity = count;
    const lostSelection = this.currentSlotIndex >= count;
    if (lostSelection) this.currentSlotIndex = 0;
    this.uiSlots = Array.from({length: count}, (_, i) => this.makeSlot(i));
    this.container.replaceChildren(...this.uiSlots);
    this.updateUI();
    if (lostSelection) this.onItemChange?.(this.getCurrentItem() ?? null);
  }

  private makeSlot(index: number) {
    const slot = createSlot(index);
    slot.setAttribute("role","button");
    slot.tabIndex = 0;
    slot.onclick = () => this.selectSlot(index);
    slot.oncontextmenu = event => {
      if (this.game?.javaGear?.equip(index)) event.preventDefault();
    };
    slot.onkeydown = event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      this.selectSlot(index);
    };
    if (this.game?.gameMode === "editor") {
      slot.ondragstart = event => {
        const item = this.slots[index];
        if (!item || !event.dataTransfer) return event.preventDefault();
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData(inventoryDragType, item.uid);
      };
      slot.ondragover = event => {
        if (!this.dropItem || event.dataTransfer?.types.includes(inventoryDragType)) return;
        event.preventDefault();
        slot.style.borderColor = "yellow";
      };
      slot.ondragleave = () => slot.style.borderColor = "";
      slot.ondrop = event => {
        event.preventDefault();
        slot.style.borderColor = "";
        if (!event.dataTransfer?.types.includes(inventoryDragType)) this.dropItem?.(index);
      };
    }
    return slot;
  }

  private isHotbarBlocked(): boolean {
    return checkHotbarBlocked({
      isPaused: this.game?.cameraController?.isPaused,
      isChatOpen: this.game?.chatManager?.isChatOpen,
      isEmoteWheelOpen: this.game?.emoteWheel?.isOpen,
      isActiveEmoteOverlayOpen: this.game?.activeEmoteOverlay?.isOpen,
      blocksMovement: this.game?.interaction?.blocksMovement,
    });
  }

  setupEventListeners() {
    const options = { signal: this.game?.inputEvents?.signal };
    document.addEventListener("keydown", (e: KeyboardEvent) => {
      if (this.game?.playerConfigManager?.getCurrentProfile?.()?.disableInteraction) return;
      if (isTextInput(e.target) || isTextInput(document.activeElement)) return;
      if (this.isHotbarBlocked()) return;
      const key = e.key === "0" ? 10 : parseInt(e.key, 10);
      if (key >= 1 && key <= this.capacity) this.selectSlot(key - 1);
    }, options);

    document.addEventListener("wheel", (e: WheelEvent) => {
      const canvas = this.game?.sceneManager?.renderer?.domElement;
      const interaction = this.game?.interaction;
      if (!canvas || e.target !== canvas || e.defaultPrevented || e.ctrlKey) return;
      if (interaction?.blocksGameplayActions || interaction?.isHandled(e)) return;
      if (this.game?.constructionMenu?.isVisible || this.game?.playerConfigManager?.getCurrentProfile?.()?.disableInteraction) return;
      if (isTextInput(e.target) || isTextInput(document.activeElement) || e.shiftKey) return;
      if (this.isHotbarBlocked()) return;
      if (e.deltaY) this.selectSlot((this.currentSlotIndex + this.capacity + Math.sign(e.deltaY)) % this.capacity);
    }, options);
  }

  enableDragAndDrop(onDropCallback: ((index: number) => void) | null) {
    this.dropItem = onDropCallback;
  }

  setItem(index: number, item: ItemLike | null) {
    if (index >= 0 && index < this.slots.length) {
      ensureItemUid(item);
      const uid = getItemUid(item);
      if (uid) {
        for (let i = 0; i < this.slots.length; i++) {
          if (i !== index && this.slots[i]?.uid === uid) {
            this.slots[i] = null;
          }
        }
      }

      this.slots[index] = item;
      if (item?.type === "java_item") this.game?.javaGear?.icon(item);
      this.updateUI();

      if (index === this.currentSlotIndex && this.onItemChange) {
        this.onItemChange(item);
      }
    }
  }

  addItem(item: ItemLike) {
    ensureItemUid(item);

    if (this.slots.some((slot) => slot?.uid === item.uid)) {
      console.warn("Item duplicado ignorado en inventario:", item.name, item.uid);
      return false;
    }

    for (let i = 0; i < this.slots.length; i++) {
      if (this.slots[i] === null) {
        this.slots[i] = item;
        if (item.type === "java_item") this.game?.javaGear?.icon(item);
        this.updateUI();

        if (i === this.currentSlotIndex && this.onItemChange) {
          this.onItemChange(item);
        }

        return true;
      }
    }

    console.log("Inventario lleno");
    return false;
  }

  removeItem(index: number) {
    if (index >= 0 && index < this.slots.length) {
      const item = this.slots[index];
      this.slots[index] = null;
      this.updateUI();
      if (item?.type === "java_item" && index === this.currentSlotIndex) this.onItemChange?.(null);
      return item;
    }
    return null;
  }

  getCurrentItem() {
    return this.slots[this.currentSlotIndex];
  }

  removeCurrentItem() {
    return this.removeItem(this.currentSlotIndex);
  }

  selectSlot(index: number) {
    const profile = this.game?.playerConfigManager?.getCurrentProfile?.();
    if (profile?.disableInteraction) return;

    if (index < 0) index = this.capacity - 1;
    if (index >= this.capacity) index = 0;

    this.currentSlotIndex = index;
    this.updateUI();
    this.onItemChange?.(this.getCurrentItem() ?? null);
  }

  handleDrop(index: number) { this.dropItem?.(index); }

  updateUI() {
    this.game?.hud?.syncInventory?.(this.slots, this.currentSlotIndex);
    this.uiSlots.forEach((slot, index) => {
      const item = this.slots[index];
      slot.setAttribute("aria-label", "Ranura " + (index + 1) + ": " + (item?.name ?? "vacía"));
      slot.draggable = this.game?.gameMode === "editor" && !!item;
      drawSlot(slot, item, index === this.currentSlotIndex);
    });
    this.updateFuelBars();
  }

  updateFuelBars() {
    this.uiSlots.forEach((slot, index) => drawFuel(slot, this.slots[index]));
  }
}
