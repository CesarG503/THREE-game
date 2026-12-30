import type {
  HUDAnchor,
  HUDViewportConstraint,
  UIPosition,
  UIPositionObject,
} from "../types/index";

export interface HUDRectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface HUDLayerRectEntry {
  id: string;
  rect: HUDRectLike;
  zIndex: number;
}

export interface ViewportMetrics {
  width: number;
  height: number;
  edge: number;
  gap: number;
  scale: number;
}

export interface PixelPosition {
  left: string;
  top: string;
}

export function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(value, max));
}

export function getViewportMetrics(container?: HTMLElement | null): ViewportMetrics {
  const rect = container?.getBoundingClientRect?.();
  const width = Math.max(
    1,
    rect?.width || window.visualViewport?.width || window.innerWidth || 1,
  );
  const height = Math.max(
    1,
    rect?.height || window.visualViewport?.height || window.innerHeight || 1,
  );
  const edge = clamp(Math.round(Math.min(width, height) * 0.03), 8, 24);
  const gap = clamp(Math.round(Math.min(width, height) * 0.018), 6, 16);

  return {
    width,
    height,
    edge,
    gap,
    scale: clamp(Math.min(width / 900, height / 620), 0.55, 1),
  };
}

export function scaleHUDValue(
  value: number,
  container?: HTMLElement | null,
  min = 1,
  max = Number.POSITIVE_INFINITY,
): number {
  const scale = getViewportMetrics(container).scale;
  return clamp(Math.round((Number(value) || 0) * scale), min, max);
}

export function fitLength(
  value: number,
  container?: HTMLElement | null,
  axis: "x" | "y" = "x",
  min = 1,
): number {
  const metrics = getViewportMetrics(container);
  const available = Math.max(
    min,
    (axis === "x" ? metrics.width : metrics.height) - metrics.edge * 2,
  );
  return clamp(scaleHUDValue(value, container, min), min, available);
}

export function resetPositionStyles(el: HTMLElement): void {
  el.style.top = "auto";
  el.style.left = "auto";
  el.style.bottom = "auto";
  el.style.right = "auto";
  el.style.transform = "none";
}

export function applyPresetPosition(
  el: HTMLElement,
  pos: string,
  margin = "20px",
): void {
  resetPositionStyles(el);
  switch (pos) {
    case "top-left":
      el.style.top = margin;
      el.style.left = margin;
      break;
    case "top-center":
      el.style.top = margin;
      el.style.left = "50%";
      el.style.transform = "translateX(-50%)";
      break;
    case "top-right":
      el.style.top = margin;
      el.style.right = margin;
      break;
    case "middle-left":
      el.style.top = "50%";
      el.style.left = margin;
      el.style.transform = "translateY(-50%)";
      break;
    case "center":
      el.style.top = "50%";
      el.style.left = "50%";
      el.style.transform = "translate(-50%, -50%)";
      break;
    case "middle-right":
      el.style.top = "50%";
      el.style.right = margin;
      el.style.transform = "translateY(-50%)";
      break;
    case "bottom-left":
      el.style.bottom = margin;
      el.style.left = margin;
      break;
    case "bottom-center":
      el.style.bottom = margin;
      el.style.left = "50%";
      el.style.transform = "translateX(-50%)";
      break;
    case "bottom-right":
      el.style.bottom = margin;
      el.style.right = margin;
      break;
    default:
      el.style.top = margin;
      el.style.left = "50%";
      el.style.transform = "translateX(-50%)";
      break;
  }
}

export function applyResponsivePosition(
  el: HTMLElement | null | undefined,
  pos: UIPosition | undefined,
): void {
  if (!el || !pos) return;

  if (typeof pos === "string") {
    applyPresetPosition(el, pos);
    return;
  }

  resetPositionStyles(el);
  if (pos.top !== undefined) el.style.top = pos.top;
  if (pos.left !== undefined) el.style.left = pos.left;
  if (pos.bottom !== undefined) el.style.bottom = pos.bottom;
  if (pos.right !== undefined) el.style.right = pos.right;
  if (pos.transform) el.style.transform = pos.transform;
}

export function hasViewportConstraint(
  constraint?: HUDViewportConstraint | null,
): constraint is HUDViewportConstraint {
  if (!constraint) return false;
  return (
    (Boolean(constraint.horizontal) && constraint.horizontal !== "free") ||
    (Boolean(constraint.vertical) && constraint.vertical !== "free")
  );
}

export function resolveViewportConstraintPosition(
  container: HTMLElement | null | undefined,
  el: HTMLElement | null | undefined,
  constraint?: HUDViewportConstraint | null,
): Partial<PixelPosition> | null {
  if (!container || !el || !hasViewportConstraint(constraint)) return null;

  const containerRect = container.getBoundingClientRect();
  const elRect = el.getBoundingClientRect();
  const result: Partial<PixelPosition> = {};

  if (constraint.horizontal && constraint.horizontal !== "free") {
    const guideX =
      constraint.horizontal === "center"
        ? containerRect.width / 2
        : constraint.horizontal === "right"
          ? containerRect.width
          : 0;
    const elementOffset =
      constraint.horizontal === "center"
        ? elRect.width / 2
        : constraint.horizontal === "right"
          ? elRect.width
          : 0;
    result.left = `${Math.round(guideX + (Number(constraint.offsetX) || 0) - elementOffset)}px`;
  }

  if (constraint.vertical && constraint.vertical !== "free") {
    const guideY =
      constraint.vertical === "center"
        ? containerRect.height / 2
        : constraint.vertical === "bottom"
          ? containerRect.height
          : 0;
    const elementOffset =
      constraint.vertical === "center"
        ? elRect.height / 2
        : constraint.vertical === "bottom"
          ? elRect.height
          : 0;
    result.top = `${Math.round(guideY + (Number(constraint.offsetY) || 0) - elementOffset)}px`;
  }

  return result;
}

export function applyViewportConstraint(
  el: HTMLElement,
  container: HTMLElement,
  constraint?: HUDViewportConstraint | null,
): boolean {
  const resolved = resolveViewportConstraintPosition(container, el, constraint);
  if (!resolved) return false;

  if (resolved.left !== undefined) {
    el.style.left = resolved.left;
    el.style.right = "auto";
  }
  if (resolved.top !== undefined) {
    el.style.top = resolved.top;
    el.style.bottom = "auto";
  }
  if (resolved.left !== undefined || resolved.top !== undefined) {
    el.style.transform = "none";
  }
  return true;
}

export function deriveViewportConstraintOffsets(
  container: HTMLElement | null | undefined,
  el: HTMLElement | null | undefined,
  constraint?: HUDViewportConstraint | null,
): { offsetX: number; offsetY: number } {
  if (!container || !el || !constraint) return { offsetX: 0, offsetY: 0 };

  const containerRect = container.getBoundingClientRect();
  const elRect = el.getBoundingClientRect();
  const next = {
    offsetX: Number(constraint.offsetX) || 0,
    offsetY: Number(constraint.offsetY) || 0,
  };

  if (constraint.horizontal && constraint.horizontal !== "free") {
    const guideX =
      constraint.horizontal === "center"
        ? containerRect.width / 2
        : constraint.horizontal === "right"
          ? containerRect.width
          : 0;
    const elementX =
      constraint.horizontal === "center"
        ? elRect.left - containerRect.left + elRect.width / 2
        : constraint.horizontal === "right"
          ? elRect.right - containerRect.left
          : elRect.left - containerRect.left;
    next.offsetX = Math.round(elementX - guideX);
  }

  if (constraint.vertical && constraint.vertical !== "free") {
    const guideY =
      constraint.vertical === "center"
        ? containerRect.height / 2
        : constraint.vertical === "bottom"
          ? containerRect.height
          : 0;
    const elementY =
      constraint.vertical === "center"
        ? elRect.top - containerRect.top + elRect.height / 2
        : constraint.vertical === "bottom"
          ? elRect.bottom - containerRect.top
          : elRect.top - containerRect.top;
    next.offsetY = Math.round(elementY - guideY);
  }

  return next;
}

export function scalePixelPosition(
  pos: UIPositionObject,
  scale: number,
): UIPositionObject {
  const scaleValue = (value?: string): string | undefined => {
    if (typeof value !== "string" || !value.endsWith("px")) return value;
    return `${Math.round((parseFloat(value) || 0) * scale)}px`;
  };

  return {
    left: scaleValue(pos.left),
    top: scaleValue(pos.top),
  };
}

export function lengthToPixels(
  value: string | number | undefined,
  total: number,
  fallback = 0,
): number {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return fallback;

  const trimmed = value.trim();
  if (!trimmed) return fallback;

  const amount = parseFloat(trimmed);
  if (!Number.isFinite(amount)) return fallback;
  if (trimmed.endsWith("%")) return (amount / 100) * total;
  return amount;
}

export function positionFromRect(
  childRect: DOMRect,
  parentRect: DOMRect,
): PixelPosition {
  const parentWidth = Math.max(1, parentRect.width);
  const parentHeight = Math.max(1, parentRect.height);

  return {
    left: `${(((childRect.left - parentRect.left) / parentWidth) * 100).toFixed(3)}%`,
    top: `${(((childRect.top - parentRect.top) / parentHeight) * 100).toFixed(3)}%`,
  };
}

export function positionFromContainerRect(
  childRect: DOMRect,
  containerRect: DOMRect,
): PixelPosition {
  const width = Math.max(1, containerRect.width);
  const height = Math.max(1, containerRect.height);

  return {
    left: `${(((childRect.left - containerRect.left) / width) * 100).toFixed(2)}%`,
    top: `${(((childRect.top - containerRect.top) / height) * 100).toFixed(2)}%`,
  };
}

export function resolveAnchoredPosition(
  container: HTMLElement | null | undefined,
  parent: HTMLElement | null | undefined,
  pos: UIPositionObject | undefined,
): PixelPosition | null {
  if (!container || !parent || !pos) return null;

  const containerRect = container.getBoundingClientRect();
  const parentRect = parent.getBoundingClientRect();
  const left =
    parentRect.left - containerRect.left + lengthToPixels(pos.left, parentRect.width, 0);
  const top =
    parentRect.top - containerRect.top + lengthToPixels(pos.top, parentRect.height, 0);

  return {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
  };
}

export function rectsTouchOrOverlap(
  a?: HUDRectLike | null,
  b?: HUDRectLike | null,
): boolean {
  if (!a || !b) return false;
  return (
    a.right >= b.left &&
    a.left <= b.right &&
    a.bottom >= b.top &&
    a.top <= b.bottom
  );
}

/**
 * Returns true when `childId` is strictly above `parentId` in stacking order
 * (higher z-index, or earlier index in `layerOrder` when z-indices tie).
 */
export function isLayerAbove(
  childId: string,
  parentId: string,
  childZ: number,
  parentZ: number,
  layerOrder?: string[],
): boolean {
  if (childId === parentId) return false;
  if (childZ !== parentZ) return childZ > parentZ;
  if (!layerOrder) return false;
  const childIndex = layerOrder.indexOf(childId);
  const parentIndex = layerOrder.indexOf(parentId);
  return childIndex !== -1 && parentIndex !== -1 && childIndex < parentIndex;
}

/**
 * Finds the highest underlying layer entry that touches or overlaps `childId`.
 * Returns `null` when nothing sits underneath `childId` (it moves freely).
 */
export function findUnderlyingAnchorParent(
  childId: string,
  childRect: HUDRectLike,
  entries: HUDLayerRectEntry[],
  options?: {
    excludeIds?: ReadonlySet<string>;
    layerOrder?: string[];
  },
): string | null {
  const childEntry = entries.find((entry) => entry.id === childId);
  if (!childEntry) return null;

  const order = options?.layerOrder;
  const excludeIds = options?.excludeIds;

  let best: HUDLayerRectEntry | null = null;
  let bestOrderIndex = Number.POSITIVE_INFINITY;

  for (const candidate of entries) {
    if (candidate.id === childId || excludeIds?.has(candidate.id)) continue;
    if (!isLayerAbove(childId, candidate.id, childEntry.zIndex, candidate.zIndex, order)) {
      continue;
    }
    if (!rectsTouchOrOverlap(childRect, candidate.rect)) continue;

    const candOrderIndex = order ? order.indexOf(candidate.id) : -1;
    const normalizedOrder = candOrderIndex === -1 ? Number.POSITIVE_INFINITY : candOrderIndex;
    if (
      !best ||
      candidate.zIndex > best.zIndex ||
      (candidate.zIndex === best.zIndex && normalizedOrder < bestOrderIndex)
    ) {
      best = candidate;
      bestOrderIndex = normalizedOrder;
    }
  }

  return best?.id ?? null;
}

/**
 * Sorts IDs bottom-to-top (lowest z-index first; later `layerOrder` entry first
 * on ties) and enforces parent-before-child order so multi-level anchor chains
 * resolve in a single pass.
 */
export function sortAnchorIdsBottomUp(
  ids: string[],
  anchors: Record<string, HUDAnchor> | undefined,
  getZIndex: (id: string) => number,
  layerOrder?: string[],
): string[] {
  const sorted = [...ids].sort((a, b) => {
    const zDiff = getZIndex(a) - getZIndex(b);
    if (zDiff !== 0) return zDiff;
    if (layerOrder) {
      const idxA = layerOrder.indexOf(a);
      const idxB = layerOrder.indexOf(b);
      if (idxA !== -1 && idxB !== -1 && idxA !== idxB) return idxB - idxA;
    }
    return 0;
  });

  if (!anchors) return sorted;

  const idSet = new Set(sorted);
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const out: string[] = [];

  const visit = (id: string) => {
    if (visited.has(id) || visiting.has(id)) return;
    visiting.add(id);
    const parentId = anchors[id]?.parentId;
    if (parentId && idSet.has(parentId)) {
      visit(parentId);
    }
    visiting.delete(id);
    visited.add(id);
    out.push(id);
  };

  for (const id of sorted) visit(id);
  return out;
}

export function keepElementInsideContainer(
  el: HTMLElement | null | undefined,
  container: HTMLElement | null | undefined,
  padding = 0,
): boolean {
  if (!el || !container) return false;

  const containerRect = container.getBoundingClientRect();
  const elRect = el.getBoundingClientRect();
  const availableWidth = Math.max(1, containerRect.width - padding * 2);
  const availableHeight = Math.max(1, containerRect.height - padding * 2);
  const currentLeft = elRect.left - containerRect.left;
  const currentTop = elRect.top - containerRect.top;
  const maxLeft = Math.max(padding, containerRect.width - elRect.width - padding);
  const maxTop = Math.max(padding, containerRect.height - elRect.height - padding);
  const nextLeft =
    elRect.width > availableWidth ? padding : clamp(currentLeft, padding, maxLeft);
  const nextTop =
    elRect.height > availableHeight ? padding : clamp(currentTop, padding, maxTop);

  const moved =
    Math.round(nextLeft) !== Math.round(currentLeft) ||
    Math.round(nextTop) !== Math.round(currentTop);

  if (moved) {
    el.style.left = `${Math.round(nextLeft)}px`;
    el.style.top = `${Math.round(nextTop)}px`;
    el.style.bottom = "auto";
    el.style.right = "auto";
    el.style.transform = "none";
  }

  return moved;
}
