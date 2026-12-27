import type { Finish } from "../Materials";

const PATH = "/assets/textures/prefabs/";
const image = (file: string, settings: Record<string, unknown>, color = 0xffffff): Finish => ({ color, extra: { texturePath: `${PATH}${file}.jpg`, textureSettings: settings } });

/** Drawings of 4 bays × 4 storeys with pale walls: the colour of each building tints them. */
export type Style = "ladrillo" | "caliza" | "cortina" | "vidrio" | "hormigon" | "vertical" | "gotico";
export const STYLES: readonly Style[] = ["ladrillo", "caliza", "cortina", "vidrio", "hormigon", "vertical", "gotico"];
/** `tile` is how many metres four storeys take. */
export const facade = (style: Style, color: number, tile = 14): Finish => image(`ny-${style}`, { tileSize: tile }, color);
/** The same drawing for a ramp stood on its end, whose faces are measured in metres from top to bottom. */
export const prismFacade = (style: Style, color: number, tile = 14): Finish => image(`ny-${style}`, { fitMode: "stretch", repeatX: 1 / tile, repeatY: 1 / tile, rotation: 180 }, color);
/** The same drawing around a cylinder: `around` and `up` are how many times it repeats. */
export const roundFacade = (style: Style, color: number, around: number, up: number): Finish => image(`ny-${style}`, { fitMode: "stretch", repeatX: around, repeatY: up }, color);
/** Flat roofs are plain: thousands of them are drawn, and a picture for each would double what the city takes to appear. */
export const roof = (color: number): Finish => ({ color });
/** A row of shops, 4.4 m high. `first` is the one it starts with, of eight. */
export const shops = (length: number, first = 0): Finish => image("ny-comercio", { fitMode: "stretch", repeatX: Math.max(0.25, Math.round((length / 17.6) * 8) / 8), repeatY: 1, offsetX: first / 8 });
/** One of the eight invented advertisements. */
export const advert = (i: number): Finish => image("ny-pantallas", { fitMode: "stretch", repeatX: 0.25, repeatY: 0.5, offsetX: (i % 4) * 0.25 - 0.375, offsetY: i % 8 > 3 ? -0.25 : 0.25 });
