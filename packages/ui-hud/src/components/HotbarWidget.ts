import {
  HOTBAR_MAX_SLOT_SIZE,
  HOTBAR_MIN_SLOT_SIZE,
  computeFreeSlotDefaultPos,
  computeHotbarGridLayout,
  defineVisualComponent,
  type HotbarGridLayout,
} from "@viper/ui-engine/core";

export {
  HOTBAR_MAX_SLOT_SIZE,
  HOTBAR_MIN_SLOT_SIZE,
  computeFreeSlotDefaultPos,
  computeHotbarGridLayout,
  type HotbarGridLayout,
};

export interface HotbarSlot {
  uid?: string;
  label?: string;
  iconUrl?: string;
  count?: number;
  durability?: { left:number; total:number };
}

export interface HotbarState {
  slots: Array<HotbarSlot | null>;
  activeIndex: number;
}

export interface HotbarProps extends Record<string, unknown> {
  slots: number;
  slotSize: number;
  fixedSlotSize: boolean;
  padding: number;
  containerWidth?: number;
  containerHeight?: number;
  freeLayout: boolean;
  slotAlignment: string;
  slotPositions: Record<number, { left: string; top: string }>;
}

function readBorderTotals(el: HTMLElement): { x: number; y: number } {
  if (typeof getComputedStyle === "undefined") return { x: 0, y: 0 };
  const cs = getComputedStyle(el);
  const x = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
  const y = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
  return { x, y };
}

function clampPx(value: string | undefined, max: number, fallback: number): number {
  const parsed = typeof value === "string" ? parseFloat(value) : Number.NaN;
  const num = Number.isFinite(parsed) ? parsed : fallback;
  return Math.max(0, Math.min(Math.round(num), Math.max(0, Math.round(max))));
}

const ALIGN_MAP: Record<string, [string, string]> = {
  "top-left": ["start", "start"],
  "top-center": ["center", "start"],
  "top-right": ["end", "start"],
  "center-left": ["start", "center"],
  "center": ["center", "center"],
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
    fixedSlotSize: false,
    padding: 10,
    freeLayout: false,
    slotAlignment: "center",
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
    { key: "slots", label: "Ranuras", type: "range", min: 1, max: 20, step: 1, group: "layout" },
    { key: "fixedSlotSize", label: "Tamaño fijo de ranura", type: "boolean", group: "layout" },
    { key: "slotSize", label: "Tamaño ranura", type: "number", min: HOTBAR_MIN_SLOT_SIZE, max: HOTBAR_MAX_SLOT_SIZE, step: 1, group: "layout" },
    { key: "padding", label: "Espaciado", type: "number", min: 0, max: 32, step: 1, group: "layout", visibleWhen: (p) => !p.freeLayout },
    { key: "containerWidth", label: "Ancho fondo", type: "number", min: 54, max: 1400, step: 1, group: "layout" },
    { key: "containerHeight", label: "Alto fondo", type: "number", min: 54, max: 800, step: 1, group: "layout" },
    {
      key: "slotAlignment",
      label: "Alineación ranuras",
      type: "select",
      group: "layout",
      visibleWhen: (p) => !p.freeLayout,
      options: [
        { value: "top-left", label: "Arriba izquierda" },
        { value: "top-center", label: "Arriba centro" },
        { value: "top-right", label: "Arriba derecha" },
        { value: "center-left", label: "Centro izquierda" },
        { value: "center", label: "Centro" },
        { value: "center-right", label: "Centro derecha" },
        { value: "bottom-left", label: "Abajo izquierda" },
        { value: "bottom-center", label: "Abajo centro" },
        { value: "bottom-right", label: "Abajo derecha" },
      ],
    },
    { key: "freeLayout", label: "Diseño libre (mover ranuras)", type: "boolean", group: "layout" },
  ],
  setup({ el }) {
    dragState.set(el, { from: null });
  },
  render({ el, state, props, mode, emit }) {
    const count = Math.max(1, Math.trunc(Number(props.slots) || 1));
    const parsedPad = Number(props.padding);
    const padding =
      props.padding !== undefined && Number.isFinite(parsedPad)
        ? Math.max(0, parsedPad)
        : 10;
    const requestedSlotSize = Math.max(HOTBAR_MIN_SLOT_SIZE, Number.isFinite(props.slotSize) ? props.slotSize : 50);
    const borders = readBorderTotals(el);
    const viewportMaxWidth =
      typeof window !== "undefined" && window.innerWidth > 0 ? Math.max(120, window.innerWidth - 24) : undefined;

    const fixedSlotSize = Boolean(props.fixedSlotSize);
    const hasBothDims =
      typeof props.containerWidth === "number" &&
      Number.isFinite(props.containerWidth) &&
      props.containerWidth > 0 &&
      typeof props.containerHeight === "number" &&
      Number.isFinite(props.containerHeight) &&
      props.containerHeight > 0;
    const layout = computeHotbarGridLayout({
      count,
      requestedSlotSize,
      padding,
      containerWidth: props.containerWidth,
      containerHeight: props.containerHeight,
      freeLayout: Boolean(props.freeLayout),
      borderX: borders.x,
      borderY: borders.y,
      minSlotSize: fixedSlotSize ? requestedSlotSize : HOTBAR_MIN_SLOT_SIZE,
      scaleToFit: !fixedSlotSize && hasBothDims,
      viewportMaxWidth,
    });

    el.className = props.freeLayout ? "vp-hotbar vp-hotbar--free" : "vp-hotbar";
    el.style.setProperty("--vp-hotbar-cols", String(layout.cols));
    el.style.setProperty("--vp-slot-size", `${layout.slotSize}px`);
    el.style.setProperty("--vp-hotbar-pad", `${padding}px`);

    let freeWidth = layout.width;
    let freeHeight = layout.height;

    if (props.freeLayout) {
      // Prevent collapsing to 0x0 if freeLayout is enabled without saved dimensions.
      if (!freeWidth) {
        freeWidth = Math.min(
          viewportMaxWidth ?? 1400,
          count * (layout.slotSize + padding) + padding + borders.x,
        );
      }
      if (!freeHeight) {
        freeHeight = layout.slotSize + padding * 2 + borders.y;
      }
      el.style.width = `${freeWidth}px`;
      el.style.height = `${freeHeight}px`;
      el.style.padding = `${padding}px`;
      el.style.gap = "";
      el.style.justifyContent = "";
      el.style.alignContent = "";
    } else {
      el.style.width = layout.width ? `${layout.width}px` : "";
      el.style.height = layout.height ? `${layout.height}px` : "";
      el.style.padding = `${padding}px`;
      el.style.gap = `${padding}px`;
      const [justify, alignContent] = ALIGN_MAP[props.slotAlignment] ?? ["center", "center"];
      el.style.justifyContent = justify;
      el.style.alignContent = alignContent;
    }

    const drag = dragState.get(el) ?? { from: null };
    const slotPositions = props.slotPositions ?? {};
    const innerMaxLeft = props.freeLayout && freeWidth ? Math.max(0, freeWidth - borders.x - layout.slotSize) : 0;
    const innerMaxTop = props.freeLayout && freeHeight ? Math.max(0, freeHeight - borders.y - layout.slotSize) : 0;

    const slotNodes = Array.from({ length: count }, (_, i) => {
      const slot = document.createElement("div");
      slot.className = i === state.activeIndex ? "vp-hotbar-slot is-active" : "vp-hotbar-slot";
      slot.dataset.slotIndex = String(i);

      if (props.freeLayout) {
        const saved = slotPositions[i];
        const fallback = computeFreeSlotDefaultPos(i, {
          slotSize: layout.slotSize,
          padding,
          containerWidth: freeWidth,
          containerHeight: freeHeight,
          borderX: borders.x,
          borderY: borders.y,
        });
        const leftPx = saved ? clampPx(saved.left, innerMaxLeft, parseFloat(fallback.left) || 0) : parseFloat(fallback.left) || 0;
        const topPx = saved ? clampPx(saved.top, innerMaxTop, parseFloat(fallback.top) || 0) : parseFloat(fallback.top) || 0;
        slot.style.position = "absolute";
        slot.style.left = `${leftPx}px`;
        slot.style.top = `${topPx}px`;
        slot.style.width = `${layout.slotSize}px`;
        slot.style.height = `${layout.slotSize}px`;

        if (mode === "preview") {
          slot.title = `Arrastrar ranura ${i + 1}`;
          slot.onmousedown = (event) => {
            event.preventDefault();
            event.stopPropagation();

            const slotRect = slot.getBoundingClientRect();
            const containerRect = el.getBoundingClientRect();
            const currentBorders = readBorderTotals(el);
            const borderLeft = typeof getComputedStyle !== "undefined" ? parseFloat(getComputedStyle(el).borderLeftWidth) || 0 : 0;
            const borderTop = typeof getComputedStyle !== "undefined" ? parseFloat(getComputedStyle(el).borderTopWidth) || 0 : 0;
            const offsetX = event.clientX - slotRect.left;
            const offsetY = event.clientY - slotRect.top;
            const maxX = Math.max(0, containerRect.width - currentBorders.x - slot.offsetWidth);
            const maxY = Math.max(0, containerRect.height - currentBorders.y - slot.offsetHeight);

            const onMove = (ev: MouseEvent) => {
              ev.preventDefault();
              const rawX = ev.clientX - containerRect.left - borderLeft - offsetX;
              const rawY = ev.clientY - containerRect.top - borderTop - offsetY;
              const nextLeft = Math.round(Math.max(0, Math.min(rawX, maxX)));
              const nextTop = Math.round(Math.max(0, Math.min(rawY, maxY)));
              slot.style.left = `${nextLeft}px`;
              slot.style.top = `${nextTop}px`;
            };

            const onUp = () => {
              document.removeEventListener("mousemove", onMove);
              document.removeEventListener("mouseup", onUp);
              emit?.("slotPositionChange", {
                index: i,
                left: slot.style.left,
                top: slot.style.top,
              });
            };

            document.addEventListener("mousemove", onMove);
            document.addEventListener("mouseup", onUp);
          };
        }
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

      if (item?.durability) {
        const {left,total}=item.durability;
        slot.title = `${item.label} · ${left} de ${total} usos`;
        const bar = document.createElement("meter");
        bar.className="vp-hotbar-durability";
        bar.max=total;
        bar.low=total*.2;
        bar.high=total*.5;
        bar.optimum=total;
        bar.value=left;
        bar.setAttribute("aria-label",slot.title);
        slot.appendChild(bar);
      }
      if (mode === "live") {
        slot.draggable = true;
        slot.onclick = () => emit?.("selectSlot", i);
        slot.oncontextmenu = (event) => {
          event.preventDefault();
          emit?.("useSlot", i);
        };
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
