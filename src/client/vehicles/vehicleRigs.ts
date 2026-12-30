import { TRACK_RANGE, trackRollers, VEHICLE_CONTROLLERS, VEHICLE_LIMITS, VEHICLE_SEATS, handlingRange, normalizeVehicle, vehicleBlockers, type Vec3, type VehicleController, type VehicleDefinition, type VehicleDoor, type VehicleRotor, type VehicleSeatPlace, type VehicleSignal, type VehicleWheel } from "../../../server/shared/vehicleContract";
import { suggestRig, type ModelTreeNode } from "./VehicleModel";
import { usualMass, type VehicleLook } from "../../../server/shared/vehicleContract";

export type Certainty = "sure" | "check";
export interface ModelAnalysis {
 families: { controller: VehicleController; score: number; reason: string }[];
 wheels: (VehicleWheel & { certainty: Certainty })[];
 rotors: (VehicleRotor & { certainty: Certainty })[];
 chassis: { center: Vec3; size: Vec3; certainty: Certainty };
 seats: (VehicleSeatPlace & { certainty: Certainty })[];
 lamps: Record<string, VehicleSignal>;
 doors: VehicleDoor[];
 steering?: string;
 /** How long a real one is, when what it is could be told. */
 length?: number;
 /** Wheels drawn in one piece with the body: where the front and the rear ones rest. */
 fused?: { front: number; rear: number } | null;
}
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const measure = (n: ModelTreeNode) => ({ n, d: n.box.max.map((v, i) => v - n.box.min[i]) as Vec3, c: n.box.max.map((v, i) => (v + n.box.min[i]) / 2) as Vec3 });
const wheelName = /wheel|rueda|tire|tyre|llanta|neum[aá]tico|(?:^|[ _.-])(fl|fr|rl|rr)(?:$|[ _.-])/i;
const notWheel = /steer|volante|spare|repuesto|auxilio|head.?light|faro/i;
const rotorName = /rotor|blade|pala|aspa|propeller|h[eé]lice|\bprop\b/i;
const words = (name: string) => name.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
const FRONT = /head.?light|faro|\bhood\b|cap[oó]\b|bonnet|wind.?(?:shield|screen)|parabrisas|\bfront|delanter|steering|volante|grill/i, BACK = /tail|trunk|\brear|\bback|traser|exhaust|escape|spoiler|bumper.?(?:back|rear)|maletero/i;
export const UNKNOWN_FRONT = "Frente dudoso: si la flecha azul no sale por delante, usá Dar vuelta o Un cuarto en Orientación.";
/** Which way the names of the pieces say it looks. Null when they do not say: there is no other way to know. */
export function frontOf(tree: readonly ModelTreeNode[], size: Vec3): "front" | "back" | null {
 const middle = (match: RegExp) => { const at = tree.filter((n) => match.test(words(n.name))).map((n) => (n.box.min[2] + n.box.max[2]) / 2); return at.length ? at.reduce((a, b) => a + b, 0) / at.length : null; };
 const front = middle(FRONT), back = middle(BACK); const lean = (front ?? 0) - (back ?? 0); return (front === null && back === null) || Math.abs(lean) <= size[2] * 0.08 ? null : lean > 0 ? "back" : "front";
}
export const facesBack = (tree: readonly ModelTreeNode[], size: Vec3): boolean => frontOf(tree, size) === "back";
function spread({ min, max }: { min: Vec3; max: Vec3 }, size: Vec3): ModelAnalysis["seats"] {
 const wide = max[0] - min[0], long = max[2] - min[2], y = min[1] + (max[1] - min[1]) * 0.42, x = wide * 0.27, mid = (min[0] + max[0]) / 2, rows = long > size[2] * 0.38 ? [min[2] + long * 0.28, min[2] + long * 0.74] : [min[2] + long * 0.45];
 return rows.flatMap((z) => [-x, x].map((dx) => [mid + dx, y, z] as Vec3)).map((position, i) => ({ id: VEHICLE_SEATS[i], position, pose: "sit", certainty: "check" }));
}
/** `title` is the name of the file: often the only thing that says what it is. */
export function analyzeModel(tree: ModelTreeNode[], size: Vec3, title = "", separated: ReadonlySet<string> = new Set()): ModelAnalysis {
 const measured = tree.map(measure), byRef = new Map(measured.map((m) => [m.n.ref, m]));
 const names = words([title, ...tree.map((n) => n.name)].join(" "));
 const flies = /heli|plane|avi[oó]n|aircraft|airplane/.test(names);
 const proposed = suggestRig(tree, size).wheels;
 const named = measured.filter(({ n, d }) => wheelName.test(n.name) && !notWheel.test(n.name) && Math.max(d[1], d[2]) > size[2] * 0.06 && Math.max(d[1], d[2]) < size[2] * 0.5);
 const exact = measured.filter((m) => separated.has(m.n.ref)), path = (ref: string) => ref.slice(0, ref.indexOf(":")), contains = (a: string, b: string) => a === "" ? b !== "" : b.startsWith(`${a}/`);
 const candidates = [...exact, ...[...proposed.map((w) => byRef.get(w.node!)!).filter(Boolean), ...named].filter((m) => !exact.some((w) => { const a = path(m.n.ref), b = path(w.n.ref); return a === b || contains(a, b) || contains(b, a); }))];
 const unique: typeof measured = [];
 for (const m of candidates) {
  if (notWheel.test(m.n.name) || unique.some((k) => k.n.ref === m.n.ref || Math.hypot(...m.c.map((v, i) => v - k.c[i])) < Math.max(m.d[1], k.d[1]) * 0.3)) continue;
  unique.push(m);
 }
 const low = unique.length ? Math.min(...unique.map((m) => m.c[1])) : 0;
 const usable = unique.filter((m) => separated.has(m.n.ref) || !(unique.length > 2 && ((Math.abs(m.c[0]) < size[0] * 0.12 && (m.c[2] > size[2] * 0.28 || m.c[1] > low + size[1] * 0.2)) || m.c[1] > low + Math.max(size[1] * 0.25, m.d[1] * 0.65)))).filter((m, _, all) => {
  if (separated.has(m.n.ref) || all.length < 4) return true;
  // The bar between two front wheels, or a round thing on one side only, is not one more wheel.
  const pair = all.some((a) => a !== m && a.c[0] < -size[0] * 0.15 && Math.abs(a.c[2] - m.c[2]) < a.d[2] * 0.4 && all.some((b) => b !== m && b.c[0] > size[0] * 0.15 && Math.abs(b.c[2] - a.c[2]) < a.d[2] * 0.4)), biggest = Math.max(...all.map((x) => x.d[1]));
  if (Math.abs(m.c[0]) < size[0] * 0.12) return !pair;
  return m.d[1] > biggest * 0.6 || all.some((x) => x !== m && x.c[0] * m.c[0] < 0 && Math.abs(x.c[2] - m.c[2]) < size[2] * 0.05 && Math.abs(x.d[1] - m.d[1]) < m.d[1] * 0.3);
 }).slice(0, VEHICLE_LIMITS.wheels);
 const middle = usable.reduce((s, m) => s + m.c[2], 0) / (usable.length || 1);
 const wheels: ModelAnalysis["wheels"] = usable.map(({ n, c, d }, i) => ({ id: `rueda-${i + 1}`, position: c, radius: clamp(Math.max(d[1], d[2]) / 2, 0.08, 3), width: clamp(d[0], 0.03, 3), steer: c[2] < middle, drive: c[2] >= middle, handbrake: c[2] >= middle, style: "none", color: "#c9d1d9", node: n.ref, certainty: wheelName.test(n.name) ? "sure" : "check" }));
 // Discs and callipers inside the group make it look bigger than the tyre: the two of an axle are the same wheel.
 for (const w of wheels) {
  const path = w.node!.slice(0, w.node!.indexOf(":")), tyre = measured.find((m) => m.n.ref.startsWith(`${path}/`) && /tire|tyre|neum[aá]tico|rubber/i.test(m.n.name));
  if (tyre) { w.position = tyre.c; w.radius = clamp(Math.max(tyre.d[1], tyre.d[2]) / 2, 0.08, 3); w.width = clamp(tyre.d[0], 0.03, 3); }
 }
 for (const w of wheels) { const mate = wheels.find((x) => x !== w && Math.abs(x.position[2] - w.position[2]) < size[2] * 0.03 && x.position[0] * w.position[0] < 0); if (mate && Math.abs(mate.radius - w.radius) < Math.max(mate.radius, w.radius) * 0.15) { w.radius = mate.radius = Math.min(w.radius, mate.radius); w.width = mate.width = Math.min(w.width, mate.width); } }
 const used = new Set(wheels.map((w) => w.node));
 const rotors: ModelAnalysis["rotors"] = [];
 const widest = measured.reduce((max, m) => m.n.isMesh ? Math.max(max, m.d[0]) : max, 0);
 for (const { n, c, d } of measured) {
  if (used.has(n.ref) || (!n.isMesh && !rotorName.test(n.name))) continue;
  const named = rotorName.test(n.name), shape = d[1] < Math.max(d[0], d[2]) * 0.2 && c[1] > size[1] * 0.2 ? "y" : d[2] < Math.max(d[0], d[1]) * 0.2 && c[2] < -size[2] * 0.25 ? "z" : d[0] < Math.max(d[1], d[2]) * 0.2 && c[2] > size[2] * 0.25 ? "x" : null;
  if ((!named && (!flies || !shape || (shape === "y" && d[0] < widest))) || /wing|\bala\b|door|puerta/i.test(n.name)) continue;
  const axis = shape ?? (/tail|cola/i.test(n.name) ? "x" : /prop|h[eé]lice/i.test(n.name) ? "z" : "y");
  if (rotors.some((r) => Math.hypot(...r.position.map((v, i) => v - c[i])) < 0.05)) continue;
  rotors.push({ id: `rotor-${rotors.length + 1}`, axis, position: c, radius: clamp(Math.max(...d.filter((_, i) => i !== ({ x: 0, y: 1, z: 2 }[axis]))) / 2, 0.05, 15), speed: axis === "y" ? 6 : 10, node: n.ref, certainty: named && shape === axis ? "sure" : "check" }); used.add(n.ref);
  if (rotors.length === 4) break;
 }
 const meshes = measured.filter((m) => m.n.isMesh && !used.has(m.n.ref) && Math.max(...m.d) > Math.min(...size) * 0.1);
 const min: Vec3 = [0, 1, 2].map((i) => meshes.length ? Math.min(...meshes.map((m) => m.n.box.min[i])) : -size[i] * 0.4) as Vec3;
 const max: Vec3 = [0, 1, 2].map((i) => meshes.length ? Math.max(...meshes.map((m) => m.n.box.max[i])) : size[i] * 0.4) as Vec3;
 for (let i = 0; i < 3; i++) { min[i] = clamp(min[i], -size[i] / 2, size[i] / 2 - 0.1); max[i] = clamp(max[i], min[i] + 0.1, size[i] / 2); }
 if (wheels.length) min[1] = Math.min(max[1] - 0.1, Math.max(min[1], Math.max(...wheels.map((w) => w.position[1]))));
 const chassis: ModelAnalysis["chassis"] = { center: min.map((v, i) => (v + max[i]) / 2) as Vec3, size: min.map((v, i) => max[i] - v) as Vec3, certainty: meshes.length > 1 ? "sure" : "check" };
 const seatNodes = measured.filter(({ n }) => /seat|asiento|butaca|sill[ií]n|saddle/i.test(n.name) && !/back|respaldo/i.test(n.name)).sort((a, b) => a.c[2] - b.c[2] || a.c[0] - b.c[0]).slice(0, 4);
 // Two pieces in line are a motorcycle, unless each one is as wide as the vehicle: then they are the axles of a car.
 const centred = wheels.length === 2 && wheels.every((w) => Math.abs(w.position[0]) < size[0] * 0.2), pairs = centred && wheels.every((w) => w.width > size[0] * 0.5) && size[0] > size[2] * 0.3, bike = centred && !pairs;
 /* Several places drawn as one piece: they are told apart by its measures. */
 const bench = seatNodes.length && !bike && seatNodes.every((m) => Math.abs(m.c[0]) < size[0] * 0.06) ? seatNodes.reduce((a, b) => (b.d[0] > a.d[0] ? b : a)) : null;
 const seats: ModelAnalysis["seats"] = bench && bench.d[0] > size[0] * 0.4 ? spread(bench.n.box, size) : seatNodes.length ? seatNodes.map(({ c, n }, i) => ({ id: VEHICLE_SEATS[i], position: [c[0], clamp(n.box.max[1], -size[1] / 2, size[1] / 2), c[2]], pose: bike ? "ride" : "sit", certainty: "sure" })) : [{ id: "driver", position: [0, size[1] * 0.1, 0], pose: bike ? "ride" : "sit", certainty: "check" }];
 const lamps: Record<string, VehicleSignal> = {}, doors: VehicleDoor[] = [];
 for (const { n, c } of measured) {
  if (/head.?light|faro/i.test(n.name)) lamps[n.ref] = "head"; else if (/(?:brake|freno|stop).*(?:light|lamp|luz)|(?:light|lamp|luz).*(?:brake|freno|stop)/i.test(n.name)) lamps[n.ref] = "brake"; else if (/tail.?light|piloto/i.test(n.name)) lamps[n.ref] = "tail";
  if (/door|puerta/i.test(n.name) && !doors.some((door) => n.ref.startsWith(door.node!.split(":")[0] + "/")) && doors.length < 4) { const seat = seats.filter((s) => Math.sign(s.position[0]) === Math.sign(c[0])).sort((a, b) => Math.abs(a.position[2] - c[2]) - Math.abs(b.position[2] - c[2]))[0]; doors.push({ id: `puerta-${doors.length + 1}`, hinge: [c[0], c[1], n.box.min[2]], axis: "y", angle: c[0] < 0 ? -65 : 65, node: n.ref, ...(seat ? { seat: seat.id } : {}) }); }
 }
 const scores: Record<VehicleController, number> = { wheeled: 0.1, motorbike: 0, helicopter: 0, boat: 0, plane: 0, tracked: 0, hover: 0, creature: 0 };
 if (bike) scores.motorbike += 5; else if (wheels.length >= 3 || pairs) scores.wheeled += 5;
 // A roof, a cloth or a grille is as thin as a blade: without the name it only hints.
 const spins = (axis: "y" | "z", sure: number) => Math.max(0, ...rotors.filter((r) => r.axis === axis).map((r) => rotorName.test(tree.find((n) => n.ref === r.node)?.name ?? "") ? sure : 0.5));
 scores.helicopter += spins("y", 4); 
 // A propeller pushes a boat from behind and below; pulling from the front, or with wings, it is a plane. Anything else only hints.
 const blade = rotors.find((r) => r.axis === "z"), wings = size[0] > size[2] * 0.8;
 if (blade && !wheels.length && !wings && blade.position[2] > 0 && blade.position[1] < 0) scores.boat += spins("z", 3); else scores.plane += spins("z", wings || wheels.length ? 3 : 1);
 for (const [key, pattern] of [["boat", /boat|hull|casco|lancha|(?<!space |air |star )\bship\b|barco|velero|submarin|\byacht\b|\byate\b|canoe|canoa|kayak/], ["plane", /wing|\bala\b|plane|avi[oó]n|\bjet\b|(space|star) ?(ship|craft|fighter)|\bnave espacial\b/], ["helicopter", /heli/], ["motorbike", /moto|bike|bicycle|bicicleta|\bbici\b|scooter/], ["wheeled", /\bcar\b|\bauto\b|buggy|truck|cami[oó]n|\bvan\b|jeep|\bsuv\b|sedan|coche|taxi|\bbus\b|ambulanc|caravan|casa rodante|pickup|tractor|tricycle|trike|quad|\batv\b/], ["tracked", /\btanks?\b|\btanque|oruga|crawler|caterpillar|bulldozer|topadora|excavator|excavadora|\btracks?\b|\bpanzer/]] as const) if (pattern.test(names)) scores[key] += 5;
 // Animals and flying things: only without wheels to roll on, as a horse is also the name of a car.
 if (wheels.length < 3) { if (CREATURE.test(names)) scores.creature += 6; else if (BONES.test(names)) scores.creature += 3.5; if (HOVER.test(names)) scores.hover += 6; if (!wheels.length && size[1] < Math.min(size[0], size[2]) * 0.2) scores.hover += 1; }
 const reasons: Record<VehicleController, string> = { wheeled: pairs ? "Trae las ruedas de a pares, en ejes." : wheels.length >= 3 ? "Tiene ruedas separadas." : "Es una opción para revisar.", motorbike: "Parece tener ruedas en línea.", helicopter: "Parece tener rotor superior.", plane: "Parece tener alas o hélice.", boat: "Parece un casco.", tracked: "Por su nombre parece ir sobre orugas.", hover: "Parece flotar.", creature: "Parece una montura." };
 // The rollers inside a track look like wheels: when the name says tracks and nothing says car, the name wins.
 if (scores.tracked >= 5 && scores.wheeled <= 5.1) scores.tracked += 0.2;
 const families = VEHICLE_CONTROLLERS.map((controller) => ({ controller, score: scores[controller], reason: reasons[controller] })).sort((a, b) => b.score - a.score);
 const steering = measured.find(({ n }) => /steering\s*wheel|volante/i.test(words(n.name)))?.n.ref;
 const length = families[0].score >= 3 ? usualLength(names, families[0].controller) : undefined;
 return { families, wheels, rotors, chassis, seats, lamps, doors, ...(length ? { length } : {}), ...(steering ? { steering } : {}) };
}
const CREATURE = /\b(horse|caballo|pony|unicorn|unicornio|donkey|burro|camel|camello|cow|vaca|bull|toro|deer|ciervo|stag|elephant|elefante|rhino|rinoceronte|dragon|drag[oó]n|wolf|lobo|fox|zorro|dog|perro|cat|gato|bear|oso|lion|le[oó]n|tiger|tigre|dinosaur|dinosaurio|raptor|trex|ostrich|avestruz|chicken|gallina|bird|p[aá]jaro|crow|cuervo|raven|eagle|[aá]guila|owl|b[uú]ho|duck|pato|goose|ganso|penguin|ping[uü]ino|sheep|oveja|goat|cabra|pig|cerdo|boar|jabal[ií]|bison|bisonte|mammoth|mamut|gorilla|gorila|monkey|mono|rabbit|conejo|whale|ballena|dolphin|delf[ií]n|octopus|pulpo|scorpion|escorpi[oó]n|ant|hormiga|bee|abeja|tyrannosaur\w*|tiranosaurio|spider|ara[nñ]a|snake|serpiente|worm|gusano|lizard|lagarto|turtle|tortuga|crab|cangrejo|frog|rana|fish|pez|shark|tibur[oó]n|animal|creature|criatura|beast|bestia|leviathan|leviat[aá]n|kraken|wyvern|monster|monstruo|robot|mech)\b/;
const BONES = /\b(spine|neck|hips|thigh|shin|upper ?leg|lower ?leg|front ?leg|back ?leg)\b/;
const HOVER = /\b(carpet|alfombra|rug|hover ?\w*|broom|broomstick|escoba|ufo|ovni|saucer|platillo|surf ?board|skate ?board|patineta|tabla|clouds?|nubes?|balloon|globo|zeppelin|zepel[ií]n|blimp|air ?ship|dirigible|levitat\w*|flotante|floating)\b/;
/** Metres from end to end of what the names say, the most particular first. */
const BEASTS: readonly [RegExp, number][] = [[/dragon|drag[oó]n|dinosaur|trex|t.?rex|t[yi]ran+osaur/, 5], [/elephant|elefante|rhino|rinoceronte|whale|ballena/, 4.5], [/snake|serpiente|worm|gusano/, 5]];
/** Across the balloon, so that its basket holds a person. */
const FLOATERS: readonly [RegExp, number][] = [[/balloon|globo|zeppelin|zepel[ií]n|blimp|air ?ship|dirigible/, 9]];
const LENGTHS: readonly [RegExp, number][] = [[/\bbus\b|autob[uú]s|colectivo/, 10], [/bicycle|bicicleta|\bbici\b/, 1.8], [/ambulanc|caravan|casa rodante/, 5.8], [/pick ?up|camioneta/, 5], [/tricycle|triciclo|trike|\bquad\b|\batv\b/, 2.4], [/\btank(?!er)|tanque/, 6.5], [/bulldozer|topadora|excavator|excavadora|tractor/, 5], [/truck|cami[oó]n/, 7]];
const FAMILY_LENGTH: Partial<Record<VehicleController, number>> = { motorbike: 2.2, wheeled: 4.2, tracked: 5, helicopter: 9, plane: 8, boat: 5.5, creature: 2.4, hover: 2.4 };
export const usualLength = (names: string, controller: VehicleController) => (controller === "creature" ? BEASTS : controller === "hover" ? FLOATERS : land(controller) ? LENGTHS : []).find(([match]) => match.test(names))?.[1] ?? FAMILY_LENGTH[controller];
export type RigPart = "driving" | "wheels" | "seats" | "cameras" | "gameplay";
/** What floats and is taller than it is long carries people below. */
export const inBasket = (controller: VehicleController, size: Vec3) => controller === "hover" && size[1] > Math.max(size[0], size[2]) * 0.8 && size[1] > 4;
/** The part of a boat that floats, when it carries something tall. */
export function hullOf(controller: VehicleController, chassis: { center: Vec3; size: Vec3 }, size: Vec3): { center: Vec3; size: Vec3 } | null {
 if (controller !== "boat" || chassis.size[1] <= size[0] * 0.95) return null;
 const height = size[0] * 0.65, low = chassis.center[1] - chassis.size[1] / 2;
 return { center: [chassis.center[0], low + height / 2, chassis.center[2]], size: [chassis.size[0], height, chassis.size[2]] };
}
export interface RigSource { definition: VehicleDefinition; logic: Record<string, any> }
const land = (c: VehicleController) => c === "motorbike" || c === "wheeled" || c === "tracked";
export function rigTransferOptions(target: RigSource, reference: RigSource): Record<RigPart, { ok: boolean; note: string }> {
 const a = target.definition.controller, b = reference.definition.controller, compatible = a === b || (land(a) && land(b));
 return { driving: { ok: compatible, note: compatible ? "Se copia el manejo." : "Estos tipos de manejo son distintos." }, wheels: { ok: land(a) && land(b), note: land(a) && land(b) ? "Se copian las funciones de las ruedas." : "Las ruedas no corresponden a estos vehículos." }, seats: { ok: true, note: "Se copian los asientos." }, cameras: { ok: true, note: "Se copian las cámaras." }, gameplay: { ok: true, note: "Se copian las reglas de juego." } };
}
const driveKeys = /^(maxSpeed|reverseSpeed|acceleration|braking|turnSpeed|driftTurnMultiplier|maxLean|jumpForce|maxConsumableUse|.*(?:Acceleration|Braking|TurnSpeed|Speed|Lean))$/i;
const gameKeys = /^(turbo|impact|durability|crash|explosion|dismount)/i;
const runtime = /^(vehicleDriver|vehiclePassenger|vehicleMotion|currentDurability|consumableUse|.*spent)/i;
export function transferRig(target: RigSource, reference: RigSource, parts: readonly RigPart[]): RigSource & { notes: string[] } {
 const out = structuredClone(target), d = out.definition, r = reference.definition, ratio = d.size.map((v, i) => v / r.size[i]) as Vec3, notes: string[] = [], options = rigTransferOptions(target, reference);
 const scale = (v: Vec3): Vec3 => v.map((x, i) => x * ratio[i]) as Vec3;
 const copyLogic = (match: RegExp) => { for (const key of new Set([...Object.keys(out.logic), ...Object.keys(reference.logic)])) if (match.test(key) && !runtime.test(key)) { if (Object.hasOwn(reference.logic, key)) out.logic[key] = structuredClone(reference.logic[key]); else delete out.logic[key]; } };
 for (const part of new Set(parts)) {
  if (!options[part].ok) { notes.push(options[part].note); continue; }
  if (part === "driving") {
   const old = d.controller; d.controller = r.controller; d.v = r.v; d.profile = r.profile; d.handling = structuredClone(r.handling); d.handling.centerOfMass = scale(r.handling.centerOfMass);
   if (ratio.some((x) => Math.abs(x - 1) > 0.25)) { d.handling.mass = clamp(r.handling.mass * ratio[0] * ratio[1] * ratio[2], ...handlingRange("mass")); notes.push("Ajusté la masa al tamaño."); }
   const wr = d.wheels[0]?.radius, rr = r.wheels[0]?.radius; if (wr && rr) for (const key of ["bump", "droop"] as const) d.handling[key] = clamp(r.handling[key] * wr / rr, ...handlingRange(key));
   d.feel = structuredClone(r.feel); if (r.craft) { d.craft = structuredClone(r.craft); if (d.craft.kind === "hull") d.craft.propeller = scale(d.craft.propeller); } else delete d.craft; if (r.tracks) d.tracks = { ...structuredClone(r.tracks), width: d.tracks?.width ?? clamp(r.tracks.width * ratio[0], ...TRACK_RANGE.width), style: d.look.kind === "glb" ? "none" : r.tracks.style }; else delete d.tracks;
   copyLogic(driveKeys); if (old !== r.controller && land(old) && land(r.controller)) out.logic.jumpForce = r.controller === "motorbike" ? 8 : 0;
  } else if (part === "wheels") {
   if (!d.wheels.length && r.wheels.length) { d.wheels = r.wheels.map(({ node: _node, ...w }) => { const radius = clamp(w.radius * ratio[1], 0.08, 3), suspension = w.suspension && { ...w.suspension }; if (suspension) for (const key of ["bump", "droop"] as const) if (suspension[key] !== undefined) suspension[key] = clamp(suspension[key]! * (radius / w.radius), ...handlingRange(key)); return { ...structuredClone(w), ...(suspension ? { suspension } : {}), position: scale(w.position), radius, width: clamp(w.width * ratio[0], 0.03, 3), style: w.style === "none" ? "road" : w.style }; }); notes.push("Agregué ruedas de VIPER."); }
   else if (r.wheels.length) d.wheels = d.wheels.map((w) => { const nearest = r.wheels.reduce((a, b) => { const dist = (v: VehicleWheel) => Math.abs(w.position[2] / d.size[2] - v.position[2] / r.size[2]) + Math.abs(w.position[0] / d.size[0] - v.position[0] / r.size[0]); return dist(a) <= dist(b) ? a : b; }); const { arm, suspension: _suspension, ...rest } = w; const suspension = nearest.suspension && { ...nearest.suspension }; if (suspension) for (const key of ["bump", "droop"] as const) if (suspension[key] !== undefined) suspension[key] = clamp(suspension[key]! * (w.radius / nearest.radius), ...handlingRange(key)); return { ...rest, ...(suspension ? { suspension } : {}), steer: nearest.steer, drive: nearest.drive, handbrake: nearest.handbrake, ...((w.node ? arm : nearest.arm) ? { arm: true } : {}) }; }); // A wheel of the file keeps the file's look: the arm and the spring of the reference are not in it.
  } else if (part === "seats") {
   d.seats = r.seats.map((s) => { const position = scale(s.position).map((v, i) => clamp(v, -d.size[i] / 2, d.size[i] / 2)) as Vec3; return { ...structuredClone(s), position, ...(s.entry ? { entry: scale(s.entry) } : {}), ...(s.exit ? { exit: scale(s.exit) } : {}), pose: d.controller === "motorbike" ? "ride" : "sit" }; });
   if (r.controller === "motorbike" && !r.seats.length) for (const key of ["seatHeight", "seatOffsetZ", "passengerSeatHeight", "passengerSeatOffsetZ"]) { if (Object.hasOwn(reference.logic, key)) out.logic[key] = typeof reference.logic[key] === "number" ? reference.logic[key] * ratio[key.endsWith("Height") ? 1 : 2] : structuredClone(reference.logic[key]); else delete out.logic[key]; }
  } else if (part === "cameras") d.cameras = r.cameras.map((c) => ({ ...structuredClone(c), position: c.kind === "chase" ? c.position.map((v) => v * ratio[2]) as Vec3 : scale(c.position) }));
  else copyLogic(gameKeys);
 }
 const normalized = normalizeVehicle(d); out.definition = normalized;
 if (parts.includes("driving") && options.driving.ok) notes.push(...vehicleBlockers(normalized));
 return { ...out, notes };
}

/** Something to look at, and the component that shows it. */
export interface RigNote { text: string; /** Solved with one press. */ fix?: "turn"; go?: { kind: "wheel" | "seat" | "chassis" | "rotor" | "door"; id: string } }
export interface RigReport { /** Found in the file. */ found: string[]; /** Guessed: worth a look. */ check: RigNote[]; /** Not in the file, and what was done about it. */ missing: RigNote[]; /** Can be driven, but it will not look right however it is adjusted here. */ clash: RigNote[]; /** Nice to have, never needed. */ optional: string[] }
export function reportSeatClearance(report: RigReport, headOutside?: boolean) {
 if (!headOutside) return;
 report.check = report.check.filter((note) => note.text !== "Es mucho más bajo que la referencia: quien maneja puede atravesar la carrocería.");
 report.check.push({ text: "Es bajo para una persona sentada: la cabeza asoma por el techo. Podés agrandarlo o dejarlo así.", go: { kind: "seat", id: "driver" } });
}
/** How far the shape of a model is from that of the vehicle whose rig it takes, once both are as long. */
function proportions(size: Vec3, of: Vec3): RigNote[] {
 const wide = size[0] / size[2] / (of[0] / of[2]), high = size[1] / size[2] / (of[1] / of[2]), notes: RigNote[] = [];
 if (wide > 1.7 || wide < 0.6) notes.push({ text: wide > 1 ? "Es mucho más ancho que la referencia: mirá asientos y chasis." : "Es mucho más angosto que la referencia: puede volcar con facilidad.", go: { kind: "chassis", id: "chassis" } });
 if (high > 1.8 || high < 0.55) notes.push({ text: high > 1 ? "Es mucho más alto que la referencia: mirá la altura de los asientos." : "Es mucho más bajo que la referencia: quien maneja puede atravesar la carrocería.", go: { kind: "seat", id: "driver" } });
 return notes;
}
/** Pieces that carry the two wheels of an axle. */
const axles = (analysis: ModelAnalysis, size: Vec3) => analysis.wheels.filter((w) => Math.abs(w.position[0]) < size[0] * 0.12 && w.width > size[0] * 0.5);
const SUPPORT = "apoyo-", count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Wheels nobody sees, for what drives on the ground and brings none that can turn. The look stays as it came. */
function unseenWheels(size: Vec3, plane: boolean, known?: { front: number; rear: number; radius?: number } | null): VehicleWheel[] {
 const radius = known?.radius ?? clamp(size[1] * 0.2, 0.15, 0.6), x = size[0] * 0.42, y = -size[1] / 2 + radius, z = size[2] * 0.32, front = known?.front ?? -z, rear = known?.rear ?? z;
 const at = (id: string, px: number, pz: number, front: boolean): VehicleWheel => ({ id: SUPPORT + id, position: [px, y, pz], radius, width: Math.max(0.08, radius * 0.5), steer: front, drive: !front && !plane, handbrake: !front, style: "none", color: "#c9d1d9" });
 return plane ? [at("nariz", 0, -z, true), at("izq", -x, z * 0.25, false), at("der", x, z * 0.25, false)] : [at("di", -x, front, true), at("dd", x, front, true), at("ti", -x, rear, false), at("td", x, rear, false)];
}
/**
 * The whole rig of a model that has just been read, driven like `reference`. What the file really has is used where it is;
 * nothing is drawn over it, and whatever had to be made up is told.
 */
export function rigFrom(analysis: ModelAnalysis, model: { name: string; size: Vec3; look: VehicleLook }, reference: RigSource): RigSource & { report: RigReport } {
 // The original motorcycle keeps its two seats in its settings: here they become places like any other.
 const { logic: own } = reference, two: VehicleSeatPlace[] = reference.definition.look.kind === "motorbike" && !reference.definition.seats.length ? [{ id: "driver", pose: "ride", position: [0, Number(own.seatHeight ?? 1.02) - reference.definition.size[1] / 2, Number(own.seatOffsetZ ?? 0.22)] }, { id: "passenger", pose: "ride", position: [0, Number(own.passengerSeatHeight ?? 1.08) - reference.definition.size[1] / 2, Number(own.passengerSeatOffsetZ ?? 0.72)] }] : reference.definition.seats;
 const r = { ...reference.definition, seats: two }, { controller } = r, { size } = model, ratio = size.map((v, i) => v / r.size[i]) as Vec3, scale = (v: Vec3) => v.map((n, i) => n * ratio[i]) as Vec3;
 const report: RigReport = { found: [], check: [], missing: [], clash: [], optional: [] }, bare = <T extends { certainty: Certainty }>({ certainty: _c, ...rest }: T) => rest, sure = (list: { certainty: Certainty }[]) => list.every((x) => x.certainty === "sure");
 const onWheels = land(controller) || controller === "plane", least = controller === "motorbike" ? 2 : 3;
 let wheels = onWheels ? analysis.wheels.map(bare) as VehicleWheel[] : [];
 if (controller === "tracked") {
  const side = (s: number) => wheels.filter((w) => w.position[0] * s > size[0] * 0.15).length;
  if (side(-1) >= 2 && side(1) >= 2) report.found.push(count(wheels.length, "rodillo separado, gira de verdad", "rodillos separados, giran de verdad"));
  else { wheels = trackRollers(size).map((w) => ({ ...w, style: "none" as const })); report.missing.push({ text: "Se apoya en rodillos que no se ven, puestos a los lados del modelo.", go: { kind: "wheel", id: wheels[0].id } }); }
  report.optional.push("Las orugas del modelo quedan quietas: gira y avanza de verdad, pero la banda no se ve correr.");
 } else if (onWheels) {
  const pairs = controller === "motorbike" ? [] : axles(analysis, size), text = count(wheels.length, "rueda separada, gira de verdad", "ruedas separadas, giran de verdad");
  if (pairs.length) report.check.push({ text: `${count(pairs.length, "eje trae", "ejes traen")} sus dos ruedas en una sola pieza: ruedan, pero no doblan por separado.`, go: { kind: "wheel", id: pairs[0].id } });
  else if (wheels.length && sure(analysis.wheels)) report.found.push(text); else if (wheels.length) report.check.push({ text, go: { kind: "wheel", id: wheels[0].id } });
  if (analysis.fused && !wheels.length) report.clash.push({ text: "Las ruedas van pegadas a la carrocería, en una sola pieza: se conduce, pero nunca se verán girar ni doblar. Para eso hay que separarlas en un programa 3D." });
  if (wheels.length < least) {
   if (controller === "motorbike") { if (wheels.length || !analysis.fused) report.missing.push({ text: wheels.length ? "Falta una rueda que gire. Se conduce igual." : "No encontré ruedas separadas: se conduce igual, pero no giran." }); else report.missing.push({ text: "Usa el apoyo de la moto en lugar de ruedas propias." }); }
   else { const zs = pairs.map((w) => w.position[2]).sort((a, b) => a - b), known = zs.length === 2 ? { front: zs[0], rear: zs[1], radius: pairs[0].radius } : analysis.fused; wheels = [...(wheels.length ? wheels.filter((w) => Math.abs(w.position[0]) < 0.05) : []), ...unseenWheels(size, controller === "plane", known)].slice(0, VEHICLE_LIMITS.wheels); report.missing.push({ text: known ? "Se apoya en ruedas que no se ven, puestas donde el modelo toca el suelo." : "Se apoya en unas ruedas que no se ven, puestas a ojo.", go: { kind: "wheel", id: wheels.find((w) => w.id.startsWith(SUPPORT))!.id } }); }
  }
 }
 const spins = controller === "helicopter" ? "yx" : controller === "plane" ? "z" : "";
 let rotors = analysis.rotors.filter((x) => spins.includes(x.axis)); const main = controller === "helicopter" ? "y" : "z";
 // One main rotor pushes; any other thin thing up there is a roof.
 const best = rotors.filter((x) => x.axis === main).sort((a, b) => Number(b.certainty === "sure") - Number(a.certainty === "sure") || b.radius - a.radius)[0]; rotors = [...(best ? [best] : []), ...rotors.filter((x) => x.axis === "x" && x.certainty === "sure").slice(0, 1)];
 let made: VehicleRotor[] = rotors.map((x) => ({ ...bare(x), speed: r.rotors?.find((y) => y.axis === x.axis)?.speed ?? x.speed }));
 const spin = controller === "plane" ? "Hélice separada" : "Rotor separado";
 if (best?.certainty === "sure") report.found.push(spin); else if (best) report.check.push({ text: `${spin}: confirmá que sea esa pieza.`, go: { kind: "rotor", id: best.id } });
 else if (spins) { made = [...(r.rotors ?? []).filter((x) => x.axis === main).slice(0, 1).map(({ node: _n, ...x }) => ({ ...x, position: controller === "plane" ? [0, 0, -size[2] / 2] as Vec3 : [0, size[1] / 2, 0] as Vec3, radius: clamp(x.radius * (controller === "plane" ? ratio[1] : ratio[2]), 0.05, 15) })), ...made]; report.missing.push({ text: controller === "plane" ? "No encontré la hélice: puse una que empuja, pero la del modelo no gira." : "No encontré el rotor: puse uno que levanta, pero el del modelo no gira.", ...(made[0] ? { go: { kind: "rotor" as const, id: made[0].id } } : {}) }); }
 const free = controller === "creature" || controller === "hover", pose = controller === "motorbike" ? "ride" as const : "sit" as const, real = sure(analysis.seats), lies = (i: number) => clamp(i, -size[1] / 2, size[1] / 2);
 const seats: VehicleSeatPlace[] = real || !r.seats.length ? analysis.seats.map((s) => ({ ...bare(s), pose })) : r.seats.map((s) => ({ id: s.id, pose: free ? s.pose : pose, position: scale(s.position).map((v, i) => (i === 1 ? lies(v) : v)) as Vec3, ...(s.yaw ? { yaw: s.yaw } : {}) }));
 // A narrow, low deck has room to stand rather than sit astride it.
 if (!real && controller === "hover" && size[0] < size[2] * 0.4 && size[1] < size[2] * 0.3) for (const seat of seats) seat.pose = "stand";
 // Under a balloon one stands in the basket, not on the cloth.
 if (inBasket(controller, size) && !real) seats.splice(0, seats.length, { id: "driver", pose: "stand", position: [0, Number((-size[1] / 2 + 0.78).toFixed(4)), 0] });
 if (real) report.found.push(count(seats.length, "asiento", "asientos")); else report.check.push({ text: count(seats.length, "asiento, ubicado a ojo", "asientos, ubicados a ojo"), go: { kind: "seat", id: "driver" } });
 const same = analysis.families[0]?.controller === controller, chassis = { center: analysis.chassis.center, size: analysis.chassis.size };
 // A sail or a tower is not hull: with a box that tall the boat would float on its side.
 const mast = hullOf(controller, chassis, size); if (mast) { chassis.center = mast.center; chassis.size = mast.size; report.check.push({ text: "El casco es la parte de abajo: lo que sobresale es vela, mástil o torre.", go: { kind: "chassis", id: "chassis" } }); }
 else if (analysis.chassis.certainty === "sure") report.found.push("Caja que choca"); else report.check.push({ text: "Caja que choca, tomada del tamaño entero", go: { kind: "chassis", id: "chassis" } });
 const lamps = Object.keys(analysis.lamps).length, ids = new Set(seats.map((s) => s.id)), doors = analysis.doors.map(({ seat, ...d }) => ({ ...d, ...(seat && ids.has(seat) ? { seat } : {}) }));
 if (lamps) report.found.push(count(lamps, "luz", "luces")); if (doors.length) report.found.push(count(doors.length, "puerta", "puertas"));
 const without = [!lamps && "luces", controller !== "motorbike" && !doors.length && "puertas"].filter(Boolean); if (without.length) report.optional.push(`No reconocí ${without.join(" ni ")}. Si están, marcá la pieza en Diseño.`);
 if (!same && analysis.families[0]?.score > 3) report.clash.push({ text: `Por sus piezas parece otra clase de vehículo. ${analysis.families[0].reason}` }); else report.check.push(...proportions(size, r.size));
 const look = model.look.kind === "glb" ? { ...model.look, ...(lamps ? { signals: analysis.lamps } : {}), ...(analysis.steering ? { steering: analysis.steering } : {}) } : model.look;
 const target: RigSource = { logic: structuredClone(reference.logic), definition: normalizeVehicle({ name: model.name, controller, profile: r.profile, size, look, wheels, seats, doors, rotors: made, chassis, craft: r.craft, feel: r.feel, handling: { ...r.handling, mass: usualMass(size) } }) };
 const parts: RigPart[] = analysis.wheels.length && land(controller) && land(r.controller) && wheels.some((w) => w.node) ? ["driving", "wheels", "cameras", "gameplay"] : ["driving", "cameras", "gameplay"], out = transferRig(target, reference, parts);
 if (mast) { const { center, size: hull } = mast; out.definition.handling.centerOfMass = [0, Number((center[1] - hull[1] * 0.45).toFixed(4)), out.definition.handling.centerOfMass[2]]; out.definition.handling.stability = 1; if (out.definition.craft?.kind === "hull") out.definition.craft.trim = Math.min(out.definition.craft.trim, 0.15); out.definition.handling.mass = usualMass([size[0], hull[1], size[2]]); }
 return { definition: out.definition, logic: out.logic, report };
}
/** Another body on the same rig: it is brought to the same length and everything that drives stays. Wheels are taken from it only where there was one. */
export function rebody(target: RigSource, analysis: ModelAnalysis, model: { size: Vec3; look: VehicleLook }): RigSource & { notes: string[]; report: RigReport } {
 const { definition: d, logic } = structuredClone(target), notes: string[] = [], old = d.size, report: RigReport = { found: [], check: [], missing: [], clash: [], optional: [] }; let matched = 0;
 // A body that already shows its wheels would show two of each.
 const fused = analysis.wheels.length ? null : analysis.fused;
 const free = [...analysis.wheels], wheels = d.wheels.map((w) => { const { node: _n, ...rest } = w, at = free.findIndex((x) => Math.hypot(x.position[0] - w.position[0], x.position[2] - w.position[2]) < Math.max(0.35, w.radius * 1.2)); if (at < 0) return fused ? { ...rest, style: "none" as const } : rest.style === "none" && w.node ? { ...rest, style: "road" as const } : rest; const [x] = free.splice(at, 1); matched++; return { ...rest, node: x.node, style: "none" as const, position: x.position, radius: x.radius, width: x.width }; });
 for (let i = 0; i < wheels.length; i++) { const suspension = wheels[i].suspension; if (suspension) for (const key of ["bump", "droop"] as const) if (suspension[key] !== undefined) suspension[key] = clamp(suspension[key]! * (wheels[i].radius / d.wheels[i].radius), ...handlingRange(key)); }
 const rotors = d.rotors?.map(({ node: _n, ...r }) => { const x = analysis.rotors.find((y) => y.axis === r.axis); return x ? { ...r, node: x.node, position: x.position, radius: x.radius } : r; });
 if (d.wheels.length) {
  if (matched === d.wheels.length) report.found.push("Usa las ruedas del modelo nuevo, en su lugar.");
  else if (matched) report.check.push({ text: `${matched} de ${d.wheels.length} ruedas son del modelo nuevo; las otras siguen siendo las de antes.`, go: { kind: "wheel", id: (wheels as VehicleWheel[]).find((w) => !w.node)!.id } });
  else if (fused) {
   report.clash.push({ text: "La carrocería nueva trae sus ruedas pegadas, en una sola pieza: oculté las de antes para no ver dos juegos, pero las del modelo no giran ni doblan." });
   const zs = wheels.map((w) => w.position[2]), off = Math.max(Math.abs(Math.min(...zs) - fused.front), Math.abs(Math.max(...zs) - fused.rear));
   if (off > model.size[2] * 0.05) report.check.push({ text: `El rig apoya a ${Math.round(off * 100)} cm de donde se ven las ruedas: acercalas o va a parecer que flota.`, go: { kind: "wheel", id: wheels[0].id } });
  } else if (analysis.wheels.length) report.check.push({ text: "Las ruedas del modelo nuevo están lejos de las del rig: quedan dibujadas las de antes.", go: { kind: "wheel", id: wheels[0].id } });
  else report.found.push("No trae ruedas separadas: quedan las de antes.");
 }
 report.check.push(...proportions(model.size, old));
 if (analysis.families[0]?.controller !== d.controller && analysis.families[0]?.score > 3) report.clash.push({ text: `Por sus piezas parece otra clase de vehículo. ${analysis.families[0].reason}` });
 if (d.links?.length) { delete d.links; notes.push("Los instrumentos y las palancas eran piezas del modelo anterior: volvé a asignarlos."); }
 for (const l of d.lights ?? []) l.position = l.position.map((v, i) => v * model.size[i] / old[i]) as Vec3;
 if (d.look.kind === "glb" ? false : d.doors?.length) notes.push("Las puertas eran piezas del vehículo anterior y se quitaron.");
 notes.push("Manejo, asientos, cámaras y ajustes de juego quedan iguales.");
 return { logic, notes, report, definition: normalizeVehicle({ ...d, size: model.size.map((v, i) => Math.max(v, i === 1 ? old[1] * 0.5 : v)), look: Object.keys(analysis.lamps).length && model.look.kind === "glb" ? { ...model.look, signals: analysis.lamps } : model.look, wheels, ...(rotors ? { rotors } : {}), doors: analysis.doors }) };
}
