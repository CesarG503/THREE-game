import type { VehicleDefinition } from "../../../../server/shared/vehicleContract";
import type { StudioArea } from "./VehicleStudio";
export interface Destination { id: string; title: string; words: string; area: StudioArea; key?: string; fold?: string; select?: "seat" | "wheel" | "door" | "motion" | "node"; target?: string; when?: (d: VehicleDefinition) => boolean }
const editable = (d: VehicleDefinition) => d.look.kind !== "motorbike", seated = (d: VehicleDefinition) => d.seats.length > 0;
export const destinations: Destination[] = [
 { id: "inside-light", title: "Iluminar por dentro", words: "luz interior adentro cabina iluminar", area: "rig", target: "light-cabin", when: d => editable(d) && seated(d) && !d.lights?.some(l => l.signal === "cabin") },
 { id: "cabin-light", title: "Luz interior", words: "luz interior adentro cabina iluminar", area: "rig", target: "cabin-light", when: d => !!d.lights?.some(l => l.signal === "cabin") },
 { id: "headlights", title: "Poner faros", words: "luz luces adelante noche frente alumbrar delanteras", area: "rig", key: "light-ahead", when: d => editable(d) && !d.lights?.some(l => l.signal === "head") },
 { id: "add-light", title: "Añadir luz", words: "agregar lámpara iluminar", area: "rig", target: "add-light", when: editable },
 { id: "color", title: "Color y materiales", words: "pintar colores material pintura", area: "design", target: "color", when: editable },
 { id: "hide", title: "Ocultar una pieza", words: "esconder parte modelo", area: "design", select: "node", target: "hide", when: d => d.look.kind === "glb" },
 { id: "orientation", title: "Orientación y dar vuelta", words: "girar frente rotar", area: "design", key: "turn-back", when: d => d.look.kind === "glb" },
 { id: "size", title: "Tamaño del vehículo", words: "grande chico escala largo medidas", area: "design", target: "Largo" },
 { id: "wheels", title: "Ruedas", words: "rueda llantas", area: "rig", select: "wheel", target: "wheels", when: d => d.wheels.length > 0 || ["motorbike", "wheeled"].includes(d.controller) },
 { id: "doors", title: "Puertas", words: "puerta abrir bisagra", area: "rig", select: "door", target: "doors", when: d => !!d.doors?.length },
 { id: "seats", title: "Asientos", words: "asiento lugares pasajeros", area: "seats", target: "seats" },
 { id: "driver-pose", title: "Pose del conductor", words: "postura conductor muñeco sentar", area: "seats", select: "seat", target: "pose-sit", when: seated },
 { id: "person-size", title: "Tamaño del personaje", words: "muñeco persona conductor chico grande escala tamaño", area: "seats", select: "seat", fold: "posture", target: "Tamaño del personaje", when: seated },
 { id: "hidden-rider", title: "Viajar adentro sin verse", words: "ocultar esconder conductor pasajero invisible muñeco", area: "seats", select: "seat", target: "Viaja adentro, sin verse", when: seated },
 { id: "cameras", title: "Cámaras", words: "camara vista mirar", area: "cameras", target: "cameras" },
 { id: "cabin", title: "Cabina", words: "interior adentro conductor", area: "seats", select: "seat", key: "open-top", when: seated },
 { id: "hud", title: "Tablero en pantalla", words: "velocímetro indicadores instrumentos marcador hud", area: "cameras", target: "Tablero en pantalla" },
 { id: "hud-design", title: "Diseñar tablero", words: "velocímetro personalizar indicadores instrumentos pantalla", area: "cameras", target: "Diseñar" },
 { id: "sound", title: "Sonido y bocina", words: "motor audio claxon ruido", area: "cameras", key: "sound" },
 { id: "profile", title: "Perfil de manejo", words: "conducción manejar", area: "drive", target: "Perfil" },
 { id: "speed", title: "Velocidad", words: "velocidad máxima rápido", area: "drive", target: "Velocidad máxima" },
 { id: "turbo", title: "Turbo", words: "acelerar impulso", area: "drive", fold: "game-turbo" },
 { id: "gears", title: "Marchas y RPM", words: "caja de cambios velocidades revoluciones tacómetro automático manual embrague", area: "drive", fold: "game-gears", when: d => !d.craft },
 { id: "damage", title: "Daño", words: "golpes resistencia choques vida", area: "drive", fold: "game-damage" },
 { id: "fuel", title: "Combustible y energía", words: "gasolina consumo combustible energía", area: "drive", fold: "game-use" },
 { id: "motions", title: "Movimientos", words: "animación mover movimiento", area: "rig", fold: "add-motion", when: editable },
 { id: "poses", title: "Crear con poses", words: "movimientos pose animación", area: "rig", fold: "add-motion", key: "motion-poses", when: editable },
 { id: "wave", title: "Ondular", words: "ondas olas ondular serpiente", area: "rig", fold: "add-motion", key: "motion-wave", when: editable },
 { id: "body-life", title: "Vida del cuerpo", words: "respirar pasos cuerpo criatura", area: "rig", fold: "body-life", when: d => d.controller === "creature" && d.look.kind === "glb" },
 { id: "stride", title: "Paso medido", words: "medir caminar correr animación paso", area: "rig", select: "motion", fold: "motion-more", key: "motion-measure", when: d => !!d.motions?.some(m => m.play.kind === "clip" && (m.when === "walk" || m.when === "run" || m.stride != null)) },
 { id: "transfer", title: "Traer de otro vehículo", words: "copiar referencia importar rig", area: "rig", key: "transfer" },
 { id: "preferences", title: "Tus preferencias", words: "preferencia personal volumen controles", area: "cameras", fold: "comfort" },
 { id: "export", title: "Exportar", words: "descargar guardar glb viper", area: "design", target: "export" },
];
const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const ignored = new Set(["el", "la", "los", "las", "de", "del", "un", "una", "es", "en", "por", "y", "al", "que"]);
function near(a: string, b: string) {
 if (b.startsWith(a)) return true;
 if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
 if (a.length === b.length) { const diff = [...a].map((c, i) => c === b[i] ? -1 : i).filter(i => i >= 0); return diff.length <= 1 || (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]); }
 const [short, long] = a.length < b.length ? [a, b] : [b, a]; let i = 0, j = 0, errors = 0; while (i < short.length && j < long.length) { if (short[i] === long[j]) { i++; j++; } else { errors++; j++; } } return errors <= 1;
}
const termsOf = (query: string) => normalize(query).match(/[a-z0-9]+/g)?.filter(w => !ignored.has(w)) ?? [];
const says = (d: Destination, term: string) => (normalize(d.title + " " + d.words).match(/[a-z0-9]+/g) ?? []).some(w => near(term, w));
/** For a search with no answer: what exists for another kind of vehicle, and what comes closest in this one. */
export function findElsewhere(query: string, definition: VehicleDefinition): { other: Destination | null; close: Destination[] } {
 const terms = termsOf(query), here = destinations.filter(d => !d.when || d.when(definition)); if (!terms.length) return { other: null, close: [] };
 return { other: destinations.find(d => !here.includes(d) && terms.every(t => says(d, t))) ?? null, close: here.map(d => ({ d, n: terms.filter(t => says(d, t)).length })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 5).map(x => x.d) };
}
export function findDestinations(query: string, definition: VehicleDefinition): Destination[] {
 const terms = termsOf(query);
 return destinations.filter(d => (!d.when || d.when(definition)) && (!terms.length || terms.every(t => says(d, t)))).slice(0, 8);
}
