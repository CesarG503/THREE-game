import {
  createVpIcon,
  type VpIconName,
  type VpIconStyle,
  createElement,
} from "@viper/ui-engine/core";
import { injectVpSystemStyles } from "./vpSystemCss";

/**
 * Normalizes any item color representation (numeric `0xRRGGBB` or CSS color string)
 * into a safe CSS color suitable for `--vp-item-accent`.
 */
export function resolveVpAccentColor(
  color: unknown,
  fallback = "var(--vp-accent, #33d6ff)",
): string {
  if (typeof color === "number" && Number.isFinite(color)) {
    const clamped = Math.max(0, Math.min(0xffffff, Math.round(color)));
    return `#${clamped.toString(16).padStart(6, "0")}`;
  }
  if (typeof color === "string") {
    const trimmed = color.trim();
    if (/^#[0-9a-f]{3,8}$/i.test(trimmed)) return trimmed;
    if (/^0x[0-9a-f]{6}$/i.test(trimmed)) return `#${trimmed.slice(2)}`;
    if (/^[0-9a-f]{6}$/i.test(trimmed)) return `#${trimmed}`;
    if (/^(rgb|hsl|var\()/i.test(trimmed)) return trimmed;
  }
  return fallback;
}

/**
 * Applies `--vp-item-accent` to any element (button, card, row, preview, badge, etc.)
 * and returns the normalized CSS color string.
 */
export function applyVpItemAccent(
  el: HTMLElement,
  color: unknown,
  fallback?: string,
): string {
  const resolved = resolveVpAccentColor(color, fallback);
  el.style.setProperty("--vp-item-accent", resolved);
  return resolved;
}

export interface VpItemCardOptions {
  label: string;
  subtitle?: string;
  /** Item color (`0xRRGGBB` or CSS color string) driving `--vp-item-accent`. */
  color?: unknown;
  /** Raster preview URL (optional, mutually complemented with `icon`). */
  imageSrc?: string;
  imageAlt?: string;
  /** Solar alias or explicit Iconify ID rendered inside `.vp-item-card-icon`. */
  icon?: VpIconName | string;
  iconStyle?: VpIconStyle;
  iconSize?: number;
  selected?: boolean;
  showSwatch?: boolean;
  draggable?: boolean;
  title?: string;
  className?: string;
  onClick?: (event: MouseEvent) => void;
}

/**
 * Reusable item-color-tinted card/button primitive (`.vp-item-card`).
 * Suitable for Object Libraries, Logic Libraries, Prefab Pickers, Emote Galleries,
 * Asset Pickers, and Skin Grids across Platform and Studio.
 */
export function createVpItemCard(options: VpItemCardOptions): HTMLDivElement {
  injectVpSystemStyles();

  const classes = ["vp-item-card"];
  if (options.selected) classes.push("is-selected");
  if (options.className) classes.push(options.className);

  const card = createElement("div", classes.join(" "));
  const accentColor = applyVpItemAccent(card, options.color);
  card.setAttribute("role", "button");
  card.tabIndex = 0;
  card.title = options.title ?? `${options.label} (${accentColor})`;
  if (options.draggable) card.draggable = true;

  if (options.showSwatch !== false) {
    const swatch = createElement("span", "vp-item-card-swatch");
    swatch.setAttribute("aria-hidden", "true");
    card.appendChild(swatch);
  }

  if (options.imageSrc) {
    const img = createElement("img", "vp-item-card-img");
    img.src = options.imageSrc;
    img.alt = options.imageAlt ?? options.label;
    img.draggable = false;
    card.appendChild(img);
  } else if (options.icon) {
    const iconWrap = createElement("div", "vp-item-card-icon");
    iconWrap.appendChild(
      createVpIcon(options.icon, {
        size: options.iconSize ?? 28,
        style: options.iconStyle,
      }),
    );
    card.appendChild(iconWrap);
  }

  card.appendChild(createElement("span", "vp-item-card-label", options.label));
  if (options.subtitle) {
    card.appendChild(createElement("span", "vp-item-card-sub", options.subtitle));
  }

  if (options.onClick) {
    card.addEventListener("click", options.onClick);
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        card.click();
      }
    });
  }

  return card;
}
