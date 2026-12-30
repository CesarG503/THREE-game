export const HOTBAR_MIN_SLOT_SIZE = 28;
export const HOTBAR_MAX_SLOT_SIZE = 140;

export interface HotbarGridLayout {
  cols: number;
  rows: number;
  slotSize: number;
  width?: number;
  height?: number;
}

/**
 * Computes an adaptive grid (columns, rows, slotSize) that keeps all slots
 * readable (`>= minSlotSize`) inside the container without overflowing or
 * collapsing into a giant single-column tower when height is unconstrained.
 */
export function computeHotbarGridLayout(options: {
  count: number;
  requestedSlotSize: number;
  padding: number;
  containerWidth?: number;
  containerHeight?: number;
  freeLayout: boolean;
  borderX?: number;
  borderY?: number;
  minSlotSize?: number;
  maxSlotSize?: number;
  scaleToFit?: boolean;
  viewportMaxWidth?: number;
}): HotbarGridLayout {
  const count = Math.max(1, Math.trunc(options.count || 1));
  const padding = Math.max(0, Number.isFinite(options.padding) ? options.padding : 10);
  const minSize = Math.max(HOTBAR_MIN_SLOT_SIZE, options.minSlotSize ?? HOTBAR_MIN_SLOT_SIZE);
  const maxSize = Math.max(minSize, options.maxSlotSize ?? HOTBAR_MAX_SLOT_SIZE);
  const requested = Math.min(
    maxSize,
    Math.max(minSize, Number.isFinite(options.requestedSlotSize) ? options.requestedSlotSize : 50),
  );
  const borderX = Math.max(0, options.borderX ?? 0);
  const borderY = Math.max(0, options.borderY ?? 0);
  const frameX = padding * 2 + borderX;
  const frameY = padding * 2 + borderY;

  const hasW =
    typeof options.containerWidth === "number" &&
    Number.isFinite(options.containerWidth) &&
    options.containerWidth > 0;
  const hasH =
    typeof options.containerHeight === "number" &&
    Number.isFinite(options.containerHeight) &&
    options.containerHeight > 0;

  if (options.freeLayout) {
    const minFreeW = Math.round(requested + borderX);
    const minFreeH = Math.round(requested + borderY);
    return {
      cols: count,
      rows: 1,
      slotSize: Math.round(requested),
      width: hasW ? Math.max(minFreeW, Math.round(options.containerWidth!)) : undefined,
      height: hasH ? Math.max(minFreeH, Math.round(options.containerHeight!)) : undefined,
    };
  }

  // Auto mode (no explicit container dimensions): single row, clamped only to viewport.
  if (!hasW && !hasH) {
    const rowWidth = count * requested + Math.max(0, count - 1) * padding + frameX;
    if (options.viewportMaxWidth && options.viewportMaxWidth > 0 && rowWidth > options.viewportMaxWidth) {
      return computeHotbarGridLayout({
        ...options,
        containerWidth: options.viewportMaxWidth,
        scaleToFit: false,
      });
    }
    return {
      cols: count,
      rows: 1,
      slotSize: Math.round(requested),
    };
  }

  const targetW = hasW ? Math.round(options.containerWidth!) : undefined;
  const targetH = hasH ? Math.round(options.containerHeight!) : undefined;
  const innerW = targetW !== undefined ? targetW - frameX : undefined;
  const innerH = targetH !== undefined ? targetH - frameY : undefined;

  // Height unconstrained (width-only resize / viewport clamp): pick the MOST columns
  // that still fit `requested` (or shrink gracefully down to `minSize` at 1 column).
  // Never pick `cols = 1` with huge slots just because height is unbounded.
  if (hasW && !hasH && innerW !== undefined) {
    let cols = 1;
    let slotSize = minSize;
    for (let c = count; c >= 1; c--) {
      const fitW = Math.floor((innerW - (c - 1) * padding) / c);
      if (fitW >= requested) {
        cols = c;
        slotSize = Math.round(requested);
        break;
      }
      if (c === 1) {
        cols = 1;
        slotSize = Math.min(requested, Math.max(minSize, fitW));
      }
    }
    const minWForCols = Math.ceil(cols * slotSize + Math.max(0, cols - 1) * padding + frameX);
    return {
      cols,
      rows: Math.ceil(count / cols),
      slotSize: Math.round(slotSize),
      width: Math.max(targetW!, minWForCols),
    };
  }

  // Width unconstrained (height-only): pick the FEWEST columns that fit `requested`
  // inside `targetH` (keeping a horizontal bar shape).
  if (!hasW && hasH && innerH !== undefined) {
    let bestCols = count;
    let bestSize = minSize;
    for (let c = count; c >= 1; c--) {
      const rows = Math.ceil(count / c);
      const fitH = Math.floor((innerH - (rows - 1) * padding) / rows);
      if (fitH >= minSize) {
        bestCols = c;
        bestSize = options.scaleToFit
          ? Math.min(maxSize, fitH)
          : Math.min(requested, fitH);
        break;
      }
    }
    const bestRows = Math.ceil(count / bestCols);
    const minHForRows = Math.ceil(bestRows * bestSize + Math.max(0, bestRows - 1) * padding + frameY);
    return {
      cols: bestCols,
      rows: bestRows,
      slotSize: Math.round(bestSize),
      height: Math.max(targetH!, minHForRows),
    };
  }

  // Both width and height specified: evaluate every possible column count.
  let bestCols = count;
  let bestRows = 1;
  let bestFit = -1;

  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const fitW = (innerW! - (cols - 1) * padding) / cols;
    const fitH = (innerH! - (rows - 1) * padding) / rows;
    const fit = Math.floor(Math.min(fitW, fitH));
    // Prefer largest fitted slot size; on ties prefer more columns (fewer rows).
    if (fit > bestFit || (fit === bestFit && cols > bestCols)) {
      bestFit = fit;
      bestCols = cols;
      bestRows = rows;
    }
  }

  // If the requested box is too small to hold all slots at `minSize`, expand cleanly
  // to the smallest readable grid closest to the user's dragged dimensions.
  if (bestFit < minSize) {
    let fallbackCols = 1;
    let fallbackRows = count;
    let fallbackW = minSize + frameX;
    let fallbackH = count * minSize + Math.max(0, count - 1) * padding + frameY;
    let bestOverflow = Number.POSITIVE_INFINITY;
    let bestArea = Number.POSITIVE_INFINITY;

    for (let cols = 1; cols <= count; cols++) {
      const rows = Math.ceil(count / cols);
      const reqW = Math.ceil(cols * minSize + Math.max(0, cols - 1) * padding + frameX);
      const reqH = Math.ceil(rows * minSize + Math.max(0, rows - 1) * padding + frameY);
      const overflow = Math.max(0, reqW - targetW!) + Math.max(0, reqH - targetH!);
      const area = reqW * reqH;
      if (overflow < bestOverflow || (overflow === bestOverflow && area < bestArea)) {
        bestOverflow = overflow;
        bestArea = area;
        fallbackCols = cols;
        fallbackRows = rows;
        fallbackW = reqW;
        fallbackH = reqH;
      }
    }

    return {
      cols: fallbackCols,
      rows: fallbackRows,
      slotSize: minSize,
      width: Math.max(targetW!, fallbackW),
      height: Math.max(targetH!, fallbackH),
    };
  }

  const rawSize = options.scaleToFit ? bestFit : Math.min(requested, bestFit);
  const slotSize = Math.min(maxSize, Math.max(minSize, Math.round(rawSize)));

  return {
    cols: bestCols,
    rows: bestRows,
    slotSize,
    width: targetW,
    height: targetH,
  };
}

/**
 * Default position for a slot in free-layout mode, wrapping neatly into rows
 * inside the container width so newly added slots stay visible.
 */
export function computeFreeSlotDefaultPos(
  index: number,
  options: {
    slotSize: number;
    padding: number;
    containerWidth?: number;
    containerHeight?: number;
    borderX?: number;
    borderY?: number;
  },
): { left: string; top: string } {
  const size = Math.max(HOTBAR_MIN_SLOT_SIZE, options.slotSize);
  const pad = Math.max(0, options.padding);
  const borderX = Math.max(0, options.borderX ?? 0);
  const borderY = Math.max(0, options.borderY ?? 0);
  const innerW = options.containerWidth ? Math.max(size, options.containerWidth - borderX) : 0;
  const cols =
    innerW > 0 ? Math.max(1, Math.floor((innerW - pad) / (size + pad))) : Math.max(1, index + 1);
  const col = index % cols;
  const row = Math.floor(index / cols);
  let left = pad + col * (size + pad);
  let top = pad + row * (size + pad);
  if (options.containerWidth) {
    left = Math.max(0, Math.min(left, Math.max(0, options.containerWidth - borderX - size)));
  }
  if (options.containerHeight) {
    top = Math.max(0, Math.min(top, Math.max(0, options.containerHeight - borderY - size)));
  }
  return { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` };
}
