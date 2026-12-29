import type { PlatformPrefabDto } from "../../editor/prefabs/PrefabTypes";
import { createRng, type Rng } from "../SeededRandom";
import * as F from "./Furniture";
import { alamedaBuilding, loneLift } from "./Buildings";
import { cottage, miradorHouse } from "./Homes";
import { Kit } from "./Kit";
import { M } from "./Materials";
import * as N from "./Nature";
import { newYork } from "./newyork/City";

interface Entry { name: string; description: string; category: "ciudades" | "edificios" | "muebles" | "naturaleza"; tags: string[]; /** Changes with the seed. */ varies?: boolean; /** Thousands of pieces: drawn when somebody asks for them, and shown until then with a picture. */ large?: { pieces: number; size: string; image: string }; draw: (k: Kit, rng: Rng) => unknown }
const home = (name: string, description: string, draw: Entry["draw"], ...tags: string[]): Entry => ({ name, description, category: "edificios", tags, draw });
const thing = (name: string, description: string, draw: Entry["draw"], ...tags: string[]): Entry => ({ name, description, category: "muebles", tags, draw });
const plant = (name: string, description: string, draw: Entry["draw"], ...tags: string[]): Entry => ({ name, description, category: "naturaleza", tags, varies: draw.length > 1, draw });

const ENTRIES: Record<string, Entry> = {
	new_york: { name: "Nueva York", description: "Manhattan de la calle 14 al Central Park y de la Novena a la Tercera Avenida, a tamaño real: edificios, calles y árboles tomados de los registros de la ciudad, con el Empire State, el Chrysler, Times Square, Grand Central y Bryant Park. Muy grande: ponla en un mapa vacío.", category: "ciudades", tags: ["ciudad", "nueva york", "manhattan"], large: { pieces: 8800, size: "2110 × 3920 m", image: "/assets/textures/prefabs/ny-miniatura.jpg" }, draw: (k) => newYork(k) },
	new_york_midtown: { name: "Nueva York: Midtown", description: "La mitad del medio, de la calle 22 a la 51 y de la Octava a Lexington, para equipos modestos. Ponla en un mapa vacío.", category: "ciudades", tags: ["ciudad", "nueva york", "manhattan", "ligera"], large: { pieces: 5300, size: "1400 × 2360 m", image: "/assets/textures/prefabs/ny-miniatura.jpg" }, draw: (k) => newYork(k, true) },
	mirador_house: home("Casa Mirador", "Dos plantas amuebladas de 11 × 8 m: sala de doble altura con escalera, cocina con isla, estudio, dos dormitorios, dos baños, galería y balcón.", miradorHouse, "casa", "moderna"),
	cottage: home("Casita del cerezo", "Un ambiente de 7 × 5,6 m con techo de tejas a la vista, chimenea encendida, porche y jardín cercado.", cottage, "casa", "campo", "tejas"),
	alameda_building: home("Edificio Alameda", "Cuatro plantas y azotea de ladrillo, 16 × 12 m: vestíbulo con café y biblioteca, cuatro departamentos, oficina compartida, escaleras y ascensor que funciona. Pesado: úsalo de a uno.", (k, r) => alamedaBuilding(k, r), "edificio", "ascensor", "ladrillo"),
	alameda_empty: home("Edificio Alameda sin muebles", "El mismo edificio, con escaleras y ascensor, para amueblarlo a gusto. Más liviano.", (k, r) => alamedaBuilding(k, r, false), "edificio", "ascensor", "ladrillo"),
	lift_4: home("Ascensor de 4 paradas", "Hueco completo con cabina, puertas y botones. Cada piso mide 3,2 m. Se llama y se maneja con F.", loneLift, "ascensor"),
	door: thing("Puerta que funciona", "Se abre con F y se cierra sola. Los personajes también la usan. Para un hueco de 1,1 m.", (k) => k.door(-0.52, 0, 0, 0, 90), "puerta", "interactivo"),
	corner_sofa: thing("Sofá esquinero", "En L, con diván, cojines y manta.", (k) => F.cornerSofa(k), "sala"),
	sofa: thing("Sofá", "Dos cuerpos.", (k) => F.sofa(k), "sala"),
	armchair: thing("Sillón", "Un cuerpo, con cojín lumbar.", (k) => F.armchair(k), "sala"),
	coffee_table: thing("Mesa baja", "Redonda, con libros, taza y florero.", F.coffeeTable, "sala"),
	rug: thing("Alfombra", "Tejida, 2,6 × 1,9 m. No estorba al caminar.", (k) => F.rug(k), "sala"),
	tv_unit: thing("Mueble con televisor", "Aparador bajo de 2,1 m.", (k) => F.tvUnit(k), "sala"),
	bookcase: thing("Biblioteca", "Cinco estantes llenos de libros.", (k) => F.bookcase(k), "estanteria", "libros"),
	bookcase_low: thing("Biblioteca baja", "Tres estantes, 1,6 m de ancho.", (k) => F.bookcase(k, 1.6, 3, M.oak), "estanteria", "libros"),
	open_shelf: thing("Estantería abierta", "Metal y roble con plantas, canastos, tocadiscos y discos.", F.openShelf, "estanteria"),
	dining_4: thing("Comedor para 4", "Mesa de 1,5 m con sillas.", (k) => F.diningSet(k, 4), "comedor", "mesa"),
	dining_6: thing("Comedor para 6", "Mesa de 2,1 m con sillas.", (k) => F.diningSet(k, 6), "comedor", "mesa"),
	chair: thing("Silla", "Roble y lino.", (k) => F.chair(k), "comedor"),
	kitchen: thing("Cocina completa", "Heladera, horno, anafe, campana, pileta y alacenas. 3,4 m.", (k) => F.kitchen(k), "cocina"),
	island: thing("Isla con banquetas", "Mármol y tres banquetas.", (k) => F.island(k), "cocina"),
	bed_double: thing("Cama doble", "Con cabecera, manta y almohadas.", (k) => F.bed(k), "dormitorio"),
	bed_single: thing("Cama individual", "Una plaza.", (k) => F.bed(k, 1, M.rust), "dormitorio"),
	nightstand: thing("Mesa de luz", "Con velador.", F.nightstand, "dormitorio"),
	wardrobe: thing("Placard", "Tres puertas, 2,35 m de alto.", (k) => F.wardrobe(k), "dormitorio"),
	desk: thing("Escritorio con silla", "Pantalla, teclado, cajonera y libros.", (k) => F.desk(k), "estudio"),
	floor_lamp: thing("Lámpara de pie", "Latón y pantalla de tela. La luz se agrega aparte.", F.floorLamp, "luz"),
	ficus: thing("Ficus en maceta", "Planta de interior de 1,8 m.", F.ficus, "planta"),
	vanity: thing("Lavatorio con espejo", "Mueble de roble y mármol.", (k) => F.vanity(k), "baño"),
	shower: thing("Ducha", "Plato, mampara y duchador.", F.shower, "baño"),
	toilet: thing("Inodoro", "Con mochila.", F.toilet, "baño"),
	oak_tree: plant("Roble", "Copa ancha de 6 m.", N.oakTree, "arbol"), cherry_tree: plant("Cerezo en flor", "Rosado, con pétalos en el suelo.", N.cherryTree, "arbol"), maple_tree: plant("Arce de otoño", "Copa roja y naranja.", N.autumnMaple, "arbol"),
	birch_tree: plant("Abedules", "Grupo de tres troncos blancos.", N.birch, "arbol"), palm_tree: plant("Palmera", "Tronco curvo y hojas caídas.", N.palmTree, "arbol", "playa"), cypress: plant("Ciprés", "Columna para caminos y fachadas.", N.cypress, "arbol"), fir_tree: plant("Abeto", "Cinco pisos de ramas.", N.fir, "arbol"),
	bush: plant("Arbusto", "Para bordes y jardines.", (k, r) => N.bush(k, r), "jardin"), hedge: plant("Seto", "2 m de largo.", (k) => N.hedge(k), "jardin"), flower_bed: plant("Cantero con flores", "Piedra, 2 m de largo.", (k, r) => N.flowerBed(k, r), "jardin"),
};

export const COLLECTION_IDS = Object.keys(ENTRIES);
export const COLLECTION_PREFIX = "architecture:set_";
/** Whether a library entry can be redrawn with another seed. */
export const variesWithSeed = (id: string): boolean => id.startsWith(COLLECTION_PREFIX) && !!ENTRIES[id.slice(COLLECTION_PREFIX.length)]?.varies;

/** One set of the collection as a library entry. Homes greet the creator with their front, like the earlier ones. */
export function collectionEntry(id: string, seed: number = 1): PlatformPrefabDto {
	const e = ENTRIES[id]!, date = "2026-01-01T00:00:00.000Z";
	const draw = () => { const k = new Kit(`set_${id}`, e.name), rng = createRng(`${id}:${seed}`); k.set(e.name, 0, 0, 0, 180, () => e.draw(k, rng)); return k.build(e.description, e.category); };
	const entry: PlatformPrefabDto = { id: `${COLLECTION_PREFIX}${id}`, slug: `architecture-set-${id}`, name: e.name, description: e.description, category: e.category, tags: e.tags, isPublished: false, createdAt: date, updatedAt: date, version: 1, versionCount: 1, objectCount: e.large?.pieces ?? 0, ...(e.large ? { preview: e.large } : {}), storageStatus: "local" };
	if (e.large) { let data: PlatformPrefabDto["data"]; return Object.defineProperty(entry, "data", { get: () => (data ??= draw()) }); }
	const data = draw();
	return { ...entry, objectCount: data.objects.length, data };
}
export const collectionCatalog = (seedOf: (id: string) => number = () => 1): PlatformPrefabDto[] => COLLECTION_IDS.map((id) => collectionEntry(id, seedOf(`${COLLECTION_PREFIX}${id}`)));
