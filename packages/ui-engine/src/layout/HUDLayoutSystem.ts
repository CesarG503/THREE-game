import type { UIPosition, UIPositionObject } from "../types/index";
import { applyResponsivePosition } from "./HUDResponsiveUtils";

export interface HUDLayoutElementMeta {
  el: HTMLElement;
  config: UIPosition | undefined;
  onMove?: (pos: UIPositionObject) => void;
}

export class HUDLayoutSystem {
  readonly container: HTMLElement;
  readonly elements = new Map<string, HUDLayoutElementMeta>();
  readonly selection = new Set<string>();

  private activeDrag: { startX: number; startY: number } | null = null;
  private activeDragIds: string[] = [];
  private dragOffsets = new Map<string, { offsetX: number; offsetY: number }>();
  private isEditMode = false;

  private onSelectionChange: ((selectedIds: string[]) => void) | null = null;
  private onDragEnd: ((draggedIds: string[]) => void) | null = null;
  private onDragMove: ((draggedIds: string[]) => void) | null = null;
  private dragGroupResolver: ((selectedIds: string[]) => string[]) | null = null;

  private grid: HTMLDivElement | null = null;
  private gridTheme: "dark" | "light" = "dark";
  private refreshFrame: number | null = null;

  private isMarqueeSelecting = false;
  private marqueeStart = { x: 0, y: 0 };
  private marqueeBox: HTMLDivElement | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onMouseUp = this.onMouseUp.bind(this);
    this.onContainerMouseDown = this.onContainerMouseDown.bind(this);
    this.refreshLayout = this.refreshLayout.bind(this);
  }

  setSelectionCallback(cb: ((selectedIds: string[]) => void) | null): void {
    this.onSelectionChange = cb;
  }

  setDragEndCallback(cb: ((draggedIds: string[]) => void) | null): void {
    this.onDragEnd = cb;
  }

  setDragMoveCallback(cb: ((draggedIds: string[]) => void) | null): void {
    this.onDragMove = cb;
  }

  setDragGroupResolver(cb: ((selectedIds: string[]) => string[]) | null): void {
    this.dragGroupResolver = cb;
  }

  enableEditMode(showGrid = true): void {
    this.isEditMode = true;
    this.container.style.pointerEvents = "auto";

    this.container.addEventListener("mousedown", this.onContainerMouseDown);
    window.addEventListener("resize", this.refreshLayout);
    window.visualViewport?.addEventListener("resize", this.refreshLayout);

    if (showGrid) {
      if (!this.grid) {
        this.grid = document.createElement("div");
        this.grid.style.cssText = `
          position: absolute; top: 0; left: 0; width: 100%; height: 100%;
          pointer-events: none; opacity: 0.1; z-index: 0;
          background-image: linear-gradient(var(--vp-text, #fff) 1px, transparent 1px), linear-gradient(90deg, var(--vp-text, #fff) 1px, transparent 1px);
          background-size: 50px 50px;
        `;
        this.container.appendChild(this.grid);
      }
      this.grid.style.display = "block";
      this.setGridTheme(this.gridTheme);
    }
  }

  setGridTheme(theme: "dark" | "light" = "dark"): void {
    this.gridTheme = theme;
    if (!this.grid) return;

    if (theme === "light") {
      this.grid.style.opacity = "0.32";
      this.grid.style.backgroundImage =
        "linear-gradient(rgba(0,0,0,0.38) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,0.38) 1px, transparent 1px)";
    } else {
      this.grid.style.opacity = "0.1";
      this.grid.style.backgroundImage =
        "linear-gradient(var(--vp-text, #fff) 1px, transparent 1px), linear-gradient(90deg, var(--vp-text, #fff) 1px, transparent 1px)";
    }
  }

  disableEditMode(): void {
    this.isEditMode = false;
    this.container.style.pointerEvents = "none";
    this.container.removeEventListener("mousedown", this.onContainerMouseDown);
    window.removeEventListener("resize", this.refreshLayout);
    window.visualViewport?.removeEventListener("resize", this.refreshLayout);

    if (this.refreshFrame !== null) {
      cancelAnimationFrame(this.refreshFrame);
      this.refreshFrame = null;
    }

    if (this.grid) {
      this.grid.style.display = "none";
    }
    this.clearSelection();
  }

  select(id: string, add = false): void {
    if (!add) this.clearSelection(true);
    this.selection.add(id);
    this.updateVisualSelection();
    this.onSelectionChange?.(Array.from(this.selection));
  }

  deselect(id: string): void {
    this.selection.delete(id);
    this.updateVisualSelection();
    this.onSelectionChange?.(Array.from(this.selection));
  }

  clearSelection(silent = false): void {
    this.selection.clear();
    this.updateVisualSelection();
    if (!silent) this.onSelectionChange?.([]);
  }

  toggleSelection(id: string): void {
    if (this.selection.has(id)) this.deselect(id);
    else this.select(id, true);
  }

  updateVisualSelection(): void {
    const accent = "var(--vp-success, #00d38a)";
    this.elements.forEach((meta, id) => {
      if (this.selection.has(id)) {
        meta.el.style.outline = `2px solid ${accent}`;
        meta.el.style.boxShadow =
          "0 0 12px color-mix(in srgb, var(--vp-success, #00d38a) 45%, transparent)";
      } else {
        meta.el.style.outline = "none";
        meta.el.style.boxShadow = "none";
      }
    });
  }

  clearElements(): void {
    this.elements.clear();
    this.selection.clear();
    this.onSelectionChange?.([]);
  }

  registerElement(
    element: HTMLElement,
    id: string,
    initialPos?: UIPosition,
    onMoveCallback?: (pos: UIPositionObject) => void,
  ): void {
    element.style.position = "absolute";
    element.style.pointerEvents = "auto";
    this.applyPosition(element, initialPos);

    this.elements.set(id, {
      el: element,
      config: initialPos,
      onMove: onMoveCallback,
    });

    this.makeDraggable(element, id);
    this.scheduleRefresh();
  }

  applyPosition(el: HTMLElement, pos?: UIPosition): void {
    if (!pos) return;
    applyResponsivePosition(el, pos);
    this.scheduleRefresh();
  }

  scheduleRefresh(): void {
    if (this.refreshFrame !== null) cancelAnimationFrame(this.refreshFrame);
    this.refreshFrame = requestAnimationFrame(this.refreshLayout);
  }

  refreshLayout(): void {
    this.refreshFrame = null;
    // Editor preview preserves exact user placement; stacking uses layerOrder / z-index.
  }

  private makeDraggable(element: HTMLElement, id: string): void {
    element.style.cursor = "grab";
    element.style.userSelect = "none";

    element.onmousedown = (e: MouseEvent) => {
      if (!this.isEditMode) return;
      e.preventDefault();
      e.stopPropagation();

      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        this.toggleSelection(id);
      } else if (!this.selection.has(id)) {
        this.select(id, false);
      }

      this.activeDrag = {
        startX: e.clientX,
        startY: e.clientY,
      };

      this.dragOffsets = new Map();
      const containerRect = this.container.getBoundingClientRect();
      const selectedIds = Array.from(this.selection);
      const extraIds = this.dragGroupResolver
        ? this.dragGroupResolver(selectedIds)
        : [];
      this.activeDragIds = Array.from(new Set([...selectedIds, ...extraIds]));

      this.activeDragIds.forEach((selId) => {
        const meta = this.elements.get(selId);
        if (!meta) return;
        const elRect = meta.el.getBoundingClientRect();
        this.dragOffsets.set(selId, {
          offsetX: elRect.left - containerRect.left,
          offsetY: elRect.top - containerRect.top,
        });
      });

      element.style.cursor = "grabbing";
      document.addEventListener("mousemove", this.onMouseMove);
      document.addEventListener("mouseup", this.onMouseUp);
    };
  }

  private onContainerMouseDown(e: MouseEvent): void {
    if (!this.isEditMode) return;
    this.isMarqueeSelecting = true;
    this.marqueeStart = { x: e.clientX, y: e.clientY };

    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
      this.clearSelection();
    }

    const box = document.createElement("div");
    box.style.cssText = `
      position: fixed;
      border: 1px solid var(--vp-accent, #08d9ff);
      background: var(--vp-accent-muted, rgba(8, 217, 255, 0.12));
      pointer-events: none; z-index: 9999;
    `;
    document.body.appendChild(box);
    this.marqueeBox = box;

    document.addEventListener("mousemove", this.onMouseMove);
    document.addEventListener("mouseup", this.onMouseUp);
  }

  private onMouseMove(e: MouseEvent): void {
    if (this.activeDrag) {
      e.preventDefault();
      const dx = e.clientX - this.activeDrag.startX;
      const dy = e.clientY - this.activeDrag.startY;
      const containerRect = this.container.getBoundingClientRect();
      const widthDenom = Math.max(1, containerRect.width);
      const heightDenom = Math.max(1, containerRect.height);

      this.activeDragIds.forEach((selId) => {
        const meta = this.elements.get(selId);
        const startOff = this.dragOffsets.get(selId);
        if (!meta || !startOff) return;

        let newLeft = startOff.offsetX + dx;
        let newTop = startOff.offsetY + dy;

        const maxLeft = Math.max(0, containerRect.width - meta.el.offsetWidth);
        const maxTop = Math.max(0, containerRect.height - meta.el.offsetHeight);

        if (newLeft < 0) newLeft = 0;
        if (newTop < 0) newTop = 0;
        if (newLeft > maxLeft) newLeft = maxLeft;
        if (newTop > maxTop) newTop = maxTop;

        meta.el.style.left = `${newLeft}px`;
        meta.el.style.top = `${newTop}px`;
        meta.el.style.bottom = "auto";
        meta.el.style.right = "auto";
        meta.el.style.transform = "none";

        const nextPos: UIPositionObject = {
          left: `${((newLeft / widthDenom) * 100).toFixed(2)}%`,
          top: `${((newTop / heightDenom) * 100).toFixed(2)}%`,
        };
        meta.config = nextPos;
        meta.onMove?.(nextPos);
      });

      this.onDragMove?.(
        this.activeDragIds.length ? [...this.activeDragIds] : Array.from(this.selection),
      );
    } else if (this.isMarqueeSelecting && this.marqueeBox) {
      e.preventDefault();
      const left = Math.min(this.marqueeStart.x, e.clientX);
      const top = Math.min(this.marqueeStart.y, e.clientY);
      const width = Math.abs(e.clientX - this.marqueeStart.x);
      const height = Math.abs(e.clientY - this.marqueeStart.y);

      this.marqueeBox.style.left = `${left}px`;
      this.marqueeBox.style.top = `${top}px`;
      this.marqueeBox.style.width = `${width}px`;
      this.marqueeBox.style.height = `${height}px`;
    }
  }

  private onMouseUp(): void {
    const endedDragIds = this.activeDrag
      ? this.activeDragIds.length
        ? [...this.activeDragIds]
        : Array.from(this.selection)
      : null;

    if (this.activeDrag) {
      this.activeDrag = null;
      this.activeDragIds = [];
    }

    if (this.isMarqueeSelecting && this.marqueeBox) {
      const mbRect = this.marqueeBox.getBoundingClientRect();

      this.elements.forEach((meta, id) => {
        const elRect = meta.el.getBoundingClientRect();
        const intersects = !(
          mbRect.right < elRect.left ||
          mbRect.left > elRect.right ||
          mbRect.bottom < elRect.top ||
          mbRect.top > elRect.bottom
        );
        if (intersects) this.selection.add(id);
      });

      this.updateVisualSelection();
      this.onSelectionChange?.(Array.from(this.selection));

      this.marqueeBox.remove();
      this.marqueeBox = null;
      this.isMarqueeSelecting = false;
    }

    document.removeEventListener("mousemove", this.onMouseMove);
    document.removeEventListener("mouseup", this.onMouseUp);

    this.elements.forEach((meta) => {
      meta.el.style.cursor = "grab";
    });

    if (endedDragIds && this.onDragEnd) {
      this.onDragEnd(endedDragIds);
    }
  }
}
