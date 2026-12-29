import { defineVisualComponent } from "@viper/ui-engine/core";

export interface HotbarSlot {
  uid?: string;
  label?: string;
  iconUrl?: string;
  count?: number;
}

export interface HotbarState {
  slots: Array<HotbarSlot | null>;
  activeIndex: number;
}

export interface HotbarProps extends Record<string, unknown> {
  slots: number;
  slotSize: number;
  padding: number;
  containerWidth?: number;
  containerHeight?: number;
  freeLayout: boolean;
  slotAlignment: string;
  slotPositions: Record<number, { left: string; top: string }>;
}

const ALIGN_MAP: Record<string, [string, string]> = {
  "top-left": ["start", "start"],
  "top-center": ["center", "start"],
  "top-right": ["end", "start"],
  "center-left": ["start", "center"],
  "center-right": ["end", "center"],
  "bottom-left": ["start", "end"],
  "bottom-center": ["center", "end"],
  "bottom-right": ["end", "end"],
};

const dragState = new WeakMap<HTMLElement, { from: number | null }>();

export const hotbarDefinition = defineVisualComponent<HotbarState, HotbarProps>({
  type: "hotbar",
  label: "Inventario / Barra rápida",
  category: "core",
  className: "vp-hotbar",
  interactive: true,
  hideMode: "display",
  defaultProps: {
    slots: 9,
    slotSize: 50,
    padding: 10,
    freeLayout: false,
    slotAlignment: "top-center",
    slotPositions: {},
  },
  defaultLayout: {
    pos: { bottom: "20px", left: "50%", transform: "translateX(-50%)" },
    constraint: { horizontal: "center", vertical: "free", offsetX: 0, offsetY: 0 },
  },
  previewState: {
    activeIndex: 0,
    slots: [
      { label: "Pistola" },
      { label: "Jetpack" },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ],
  },
  propsSchema: [
    { key: "slots", label: "Ranuras", type: "range", min: 1, max: 10, step: 1, group: "layout" },
    { key: "slotSize", label: "Tamaño ranura", type: "number", min: 28, max: 100, group: "layout" },
    { key: "padding", label: "Espaciado", type: "number", min: 2, max: 32, group: "layout" },
    { key: "freeLayout", label: "Diseño libre", type: "boolean", group: "layout" },
  ],
  setup({ el }) {
    dragState.set(el, { from: null });
  },
  render({ el, state, props, mode, emit }) {
    const count = Math.max(1, props.slots);
    el.className = props.freeLayout ? "vp-hotbar vp-hotbar--free" : "vp-hotbar";
    el.style.setProperty("--vp-hotbar-cols", String(count));
    el.style.setProperty("--vp-slot-size", `${props.slotSize}px`);
    el.style.setProperty("--vp-hotbar-pad", `${props.padding}px`);

    if (props.containerWidth) el.style.width = `${props.containerWidth}px`;
    else el.style.width = "";
    if (props.containerHeight) el.style.height = `${props.containerHeight}px`;
    else el.style.height = "";

    if (!props.freeLayout) {
      const [justify, alignContent] = ALIGN_MAP[props.slotAlignment] ?? ["center", "center"];
      el.style.justifyContent = justify;
      el.style.alignContent = alignContent;
    }

    const drag = dragState.get(el) ?? { from: null };
    const slotNodes = Array.from({ length: count }, (_, i) => {
      const slot = document.createElement("div");
      slot.className = i === state.activeIndex ? "vp-hotbar-slot is-active" : "vp-hotbar-slot";
      slot.dataset.slotIndex = String(i);

      if (props.freeLayout) {
        const pos = props.slotPositions[i];
        slot.style.position = "absolute";
        slot.style.left = pos?.left ?? `${props.padding + i * (props.slotSize + props.padding)}px`;
        slot.style.top = pos?.top ?? `${props.padding}px`;
      }

      const num = document.createElement("span");
      num.className = "vp-hotbar-slot-num";
      num.textContent = String(i + 1);
      slot.appendChild(num);

      const item = state.slots[i];
      if (item?.iconUrl) {
        const img = document.createElement("img");
        img.className = "vp-hotbar-slot-icon";
        img.src = item.iconUrl;
        img.alt = item.label ?? "";
        slot.appendChild(img);
      } else if (item?.label) {
        const label = document.createElement("span");
        label.className = "vp-hotbar-slot-label";
        label.textContent = item.label;
        slot.appendChild(label);
      }

      if (typeof item?.count === "number" && item.count > 1) {
        const qty = document.createElement("span");
        qty.className = "vp-hotbar-slot-count";
        qty.textContent = String(item.count);
        slot.appendChild(qty);
      }

      if (mode === "live") {
        slot.draggable = true;
        slot.onclick = () => emit?.("selectSlot", i);
        slot.ondragstart = (event) => {
          drag.from = i;
          if (item?.uid) event.dataTransfer?.setData("application/x-viper-inventory-item", item.uid);
        };
        slot.ondragend = () => { drag.from = null; };
        slot.ondragover = (e) => {
          e.preventDefault();
          if (e.dataTransfer) {
            e.dataTransfer.dropEffect = drag.from !== null ? "move" : "copy";
          }
          slot.classList.add("is-drag-over");
        };
        slot.ondragleave = () => slot.classList.remove("is-drag-over");
        slot.ondrop = (e) => {
          e.preventDefault();
          slot.classList.remove("is-drag-over");
          if (drag.from !== null) {
            if (drag.from !== i) emit?.("dropSlot", { from: drag.from, to: i });
          } else {
            emit?.("dropExternal", { to: i });
          }
          drag.from = null;
        };
      }

      return slot;
    });

    el.replaceChildren(...slotNodes);
  },
});
