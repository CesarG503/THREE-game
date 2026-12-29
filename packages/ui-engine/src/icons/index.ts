import "iconify-icon";
import { addCollection, buildIcon, getIcon, iconToHTML } from "iconify-icon";
import {
  DEFAULT_VP_SOLAR_STYLE,
  VP_SOLAR_ALIASES,
  VP_SOLAR_COLLECTION,
  VP_SOLAR_STYLES,
  type VpIconName,
  type VpIconStyle,
} from "./solarSubset";

export {
  DEFAULT_VP_SOLAR_STYLE,
  VP_SOLAR_ALIASES,
  VP_SOLAR_COLLECTION,
  VP_SOLAR_STYLES,
  type VpIconName,
  type VpIconStyle,
};

let registered = false;
let activeIconStyle: VpIconStyle = DEFAULT_VP_SOLAR_STYLE;

/**
 * Registers the curated offline `@iconify-json/solar` collection (`bold`, `bold-duotone`, `linear`)
 * with `iconify-icon` once so all system icons render instantly without external network calls.
 */
export function registerSolarIconCollection(): void {
  if (registered) return;
  registered = true;
  if (typeof addCollection === "function") {
    addCollection(VP_SOLAR_COLLECTION as unknown as Parameters<typeof addCollection>[0]);
  }
}

export function isVpIconName(value: string): value is VpIconName {
  return Object.prototype.hasOwnProperty.call(VP_SOLAR_ALIASES, value);
}

/** Returns the current global Solar icon style used when no per-icon override is provided. */
export function getVpIconStyle(): VpIconStyle {
  return activeIconStyle;
}

/**
 * Changes the global Solar icon style (`"bold"`, `"bold-duotone"`, or `"linear"`)
 * and live-updates every mounted `<iconify-icon data-vp-icon-alias="...">` element
 * that does not have an explicit per-icon style override.
 */
export function setVpIconStyle(style: VpIconStyle): void {
  if (!VP_SOLAR_STYLES.includes(style)) return;
  activeIconStyle = style;
  if (typeof document === "undefined") return;

  document.querySelectorAll("canvas[data-vp-icons]").forEach(canvas => {
    canvas.dispatchEvent(new Event("vp-icons-change"));
  });
  document
    .querySelectorAll<HTMLElement>("iconify-icon[data-vp-icon-alias]")
    .forEach((el) => {
      if (el.dataset.vpIconStylePinned === "true") return;
      const alias = el.dataset.vpIconAlias;
      if (!alias || !isVpIconName(alias)) return;
      el.setAttribute("icon", resolveVpIconName(alias, style));
    });
}

/**
 * Resolves a semantic alias (e.g. `"package"`) to its full Solar Iconify name
 * (`"solar:box-bold"`, `"solar:box-bold-duotone"`, or `"solar:box-linear"`),
 * or passes through an explicit `prefix:name` string.
 */
export function resolveVpIconName(
  name: VpIconName | string,
  style: VpIconStyle = activeIconStyle,
): string {
  if (isVpIconName(name)) {
    return `solar:${VP_SOLAR_ALIASES[name]}-${style}`;
  }
  return name;
}

export interface VpIconOptions {
  size?: number | string;
  color?: string;
  style?: VpIconStyle;
  className?: string;
  title?: string;
}

/**
 * Creates an `<iconify-icon>` element backed by the offline Solar collection.
 * Accepts semantic aliases (`"close"`, `"package"`, `"eye"`, `"play"`, ...)
 * with selectable styles (`"bold"`, `"bold-duotone"`, `"linear"`), or any explicit
 * Iconify identifier (`"solar:star-bold-duotone"`).
 */
export function createVpIcon(
  name: VpIconName | string,
  options: VpIconOptions = {},
): HTMLElement {
  registerSolarIconCollection();

  const el = document.createElement("iconify-icon");
  const isAlias = isVpIconName(name);
  if (isAlias) {
    el.dataset.vpIconAlias = name;
    if (options.style) el.dataset.vpIconStylePinned = "true";
  }

  el.setAttribute("icon", resolveVpIconName(name, options.style ?? activeIconStyle));
  el.setAttribute("aria-hidden", "true");
  el.className = options.className ? `vp-icon ${options.className}` : "vp-icon";

  const size = options.size ?? 16;
  const sizeCss = typeof size === "number" ? `${size}px` : size;
  el.style.width = sizeCss;
  el.style.height = sizeCss;
  el.style.fontSize = sizeCss;
  if (options.color) el.style.color = options.color;
  if (options.title) el.title = options.title;

  return el;
}

const canvasIcons = new Map<string, HTMLImageElement>();
const pendingCanvases = new WeakMap<HTMLImageElement, Set<HTMLCanvasElement>>();

/** Center an offline Solar icon in canvas coordinates. Redraw on vp-icons-change. */
export function drawVpCanvasIcon(
  ctx: CanvasRenderingContext2D, name: VpIconName, x: number, y: number, size: number,
  tone: "light" | "dark" = "light",
) {
  const id = resolveVpIconName(name);
  const key = id + ":" + tone;
  let image = canvasIcons.get(key);
  if (!image) {
    registerSolarIconCollection();
    const icon = getIcon(id);
    if (!icon) return;
    const { body, attributes } = buildIcon(icon, { width: 64, height: 64 });
    const svg = iconToHTML(body, { ...attributes, color: tone === "dark" ? "black" : "white" });
    image = new Image();
    const waiting = new Set<HTMLCanvasElement>();
    pendingCanvases.set(image, waiting);
    image.onload = () => {
      for (const canvas of waiting) canvas.dispatchEvent(new Event("vp-icons-change"));
      waiting.clear();
    };
    image.onerror = () => waiting.clear();
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    canvasIcons.set(key, image);
  }
  if (!ctx.canvas.hasAttribute("data-vp-icons")) ctx.canvas.setAttribute("data-vp-icons", "");
  if (!image.complete) pendingCanvases.get(image)?.add(ctx.canvas);
  else if (image.naturalWidth) ctx.drawImage(image, x - size / 2, y - size / 2, size, size);
}
