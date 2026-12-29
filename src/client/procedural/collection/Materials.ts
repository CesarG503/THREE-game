import type { Part } from "../architecture/ArchitectureBuilder";

/** A finish: colour multiplied over a neutral texture, so a few images give every wood, plaster or fabric of the collection. */
export interface Finish { color: number; extra?: Partial<Part> }

const PATH = "/assets/textures/prefabs/";
/** Repeats every `tile` metres. `turn` rotates the drawing in degrees. */
const tiled = (color: number, file: string, tile: number, turn = 0): Finish => ({ color, extra: { texturePath: `${PATH}${file}.jpg`, textureSettings: { tileSize: tile, globalRotation: turn } } });
/** One picture per face. */
const picture = (color: number, file: string, settings: Record<string, number> = {}): Finish => ({ color, extra: { texturePath: `${PATH}${file}`, textureSettings: { fitMode: "stretch", ...settings } } });
/** Cut-out picture: just under full opacity turns blending on, so its transparent areas are real holes to see through. */
const cutout = (file: string, settings: Record<string, number> = {}, color = 0xffffff): Finish => { const f = picture(color, `${file}.png`, settings); return { color, extra: { ...f.extra, opacity: 0.99 } }; };
const plain = (color: number): Finish => ({ color });

/** Same drawing turned a quarter: grain or boards run the other way. */
export const turned = (f: Finish): Finish => ({ ...f, extra: { ...f.extra, textureSettings: { ...f.extra?.textureSettings, globalRotation: 90 } } });
export const tone = (f: Finish, color: number): Finish => ({ ...f, color });

export const M = {
	plaster: tiled(0xfffcf5, "revoque", 3), interior: tiled(0xfbf4e8, "revoque", 3), sand: tiled(0xe3d3b8, "revoque", 3), sage: tiled(0x9fae98, "revoque", 3), clay: tiled(0xc98a6a, "revoque", 3), ceiling: plain(0xf8f6f1),
	concrete: tiled(0xc9c8c4, "hormigon", 2.4), brick: tiled(0xffffff, "ladrillo", 1.5), stone: tiled(0xd9cfc0, "piedra", 2.2), marble: tiled(0xffffff, "marmol", 2), tile: tiled(0xe9eeee, "azulejo", 1.2), tileGreen: tiled(0x9fbfae, "azulejo", 0.8),
	parquet: tiled(0xe8c598, "parquet", 1.8), parquetDark: tiled(0xa97a52, "parquet", 1.8), deck: tiled(0xd6b08a, "parquet", 1.5), cladding: tiled(0xe0b183, "parquet", 1.6), roofTile: tiled(0xd8734f, "tejas", 1.7, 90), roofSlate: tiled(0x6d7680, "tejas", 1.7, 90), lawn: tiled(0xb9d49a, "cesped", 2.5),
	oak: tiled(0xd3a873, "madera", 1.1), walnut: tiled(0x9a6a48, "madera", 1.1), birch: tiled(0xecd9b8, "madera", 1.1), painted: tiled(0xf7f3ea, "revoque", 2),
	steel: tiled(0xc3c8cd, "metal", 1), brass: tiled(0xd9ae62, "metal", 0.8), graphite: plain(0x34383e), black: plain(0x1d2024), porcelain: plain(0xfaf9f6), soil: plain(0x4a3527), screen: plain(0x10151c), bulb: plain(0xfff3d6),
	linen: tiled(0xf3eee4, "tejido", 0.6), wool: tiled(0xd8cbb8, "tejido", 0.5), teal: tiled(0x4f7f86, "tejido", 0.5), mustard: tiled(0xdca544, "tejido", 0.5), rust: tiled(0xc06a4a, "tejido", 0.5), olive: tiled(0x7d8b62, "tejido", 0.5), navy: tiled(0x3e4f6b, "tejido", 0.5),
	rug: picture(0xffffff, "alfombra.jpg"), books: picture(0xffffff, "libros.jpg"),
	bark: picture(0x8d6b50, "corteza.jpg", { repeatX: 2, repeatY: 2 }), birchBark: picture(0xffffff, "abedul.jpg", { repeatX: 1, repeatY: 2 }),
	window: cutout("ventana-grafito"), windowWhite: cutout("ventana-blanca"), windowWall: cutout("ventanal-grafito"), windowFixed: cutout("ventana-fija"), clear: { color: 0xc4e2ec, extra: { opacity: 0.22 } } as Finish,
	palm: cutout("palma"), tuft: cutout("mata"), flowers: cutout("flores"),
};

/** One of the four pictures of the wall-art sheet. */
export const art = (index: number): Finish => picture(0xffffff, "cuadros.jpg", { repeatX: 0.5, repeatY: 0.5, offsetX: index % 2 ? 0.25 : -0.25, offsetY: index > 1 ? -0.25 : 0.25 });
/** One shelf of the book sheet. */
export const bookRow = (row: number): Finish => picture(0xffffff, "libros.jpg", { repeatY: 0.25, offsetY: 0.375 - (row % 4) * 0.25 });
export const leaves = (color: number, repeat = 4): Finish => picture(color, "hojas.jpg", { repeatX: repeat, repeatY: repeat / 2 });
const strip = (file: string, color = 0xffffff): Finish => ({ color, extra: { texturePath: `${PATH}${file}.png`, textureSettings: { tileSize: 1 }, opacity: 0.99 } });
/** One metre high strips that repeat along their length. */
export const RAIL = { metal: strip("baranda-metal"), wood: strip("baranda-madera", 0xe0bd92), fence: strip("cerca"), slats: strip("listones", 0xe0b183) };
/** Lift sign with the floor: 0 is the ground floor and "roof" the terrace. */
export const floorSign = (floor: number | "roof"): Finish => { const i = floor === "roof" ? 7 : floor; return picture(0xffffff, "pisos.jpg", { repeatX: 0.25, repeatY: 0.5, offsetX: ((i % 4) + 0.5) / 4 - 0.5, offsetY: i > 3 ? -0.25 : 0.25 }); };
