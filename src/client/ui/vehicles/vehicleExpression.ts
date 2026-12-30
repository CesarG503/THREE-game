import * as THREE from "three";
import { VEHICLE_LIMITS, type MotionPose, type MotionState, type MotionStyle, type SeatLife, type SeatPose, type SeatReaction, type Vec3, type VehicleController, type VehicleDefinition, type VehicleMotion, type VehicleSeatPlace } from "../../../../server/shared/vehicleContract";
import { riderFit, riderPoints, type RiderFitIssue } from "../../vehicles/riderFit";
import { lifeFor, livesOn, reactionsFor, type RideSignals } from "../../vehicles/riderLife";
import { roundVec } from "./vehicleDraft";
import type { Piece } from "./pieceRoles";

/** How somebody goes on a vehicle and how a vehicle moves its body. Plain changes to its data: nothing here knows about the screen. */
export const POSE_NAMES: Record<SeatPose, string> = { sit: "Sentado", ride: "A horcajadas", stand: "De pie", crouch: "Agachado", recline: "Recostado", hang: "Colgado" };
export const STATE_NAMES: Record<MotionState, string> = { always: "Siempre", parked: "Sin nadie", idle: "Quieto", walk: "Andando", run: "Corriendo", jump: "Saltando", fly: "Volando", glide: "Planeando", land: "Aterrizando" };
export const STYLE_NAMES: Record<MotionStyle, string> = { smooth: "Suave", cartoon: "Caricatura", elastic: "Elástico", heavy: "Pesado", stopmotion: "Stop-motion" };
export const LIMBS = ["handL", "handR", "footL", "footR"] as const;
export type Limb = (typeof LIMBS)[number];
export const LIMB_NAMES: Record<Limb, string> = { handL: "Mano izq.", handR: "Mano der.", footL: "Pie izq.", footR: "Pie der." };
const TWIN: Record<Limb, Limb> = { handL: "handR", handR: "handL", footL: "footR", footR: "footL" };

const seatOf = (d: VehicleDefinition, id: string) => d.seats.find((s) => s.id === id);
const cleanBody = (seat: VehicleSeatPlace) => { if (seat.body && !Object.keys(seat.body).length) delete seat.body; };
/** How high the hips go over what holds the body. */
function hipHeight(d: VehicleDefinition, seat: VehicleSeatPlace, pose: SeatPose): number {
	const scale = seat.body?.scale ?? 1; if (pose === "sit" || pose === "ride" || pose === "recline") return 0.1 * scale;
	const p = riderPoints(d, { ...seat, pose, body: { scale } }); return seat.position[1] - Math.min(p.footL[1], p.footR[1]) + 0.06 * scale;
}
/** Another posture on the same spot: whatever held the body before still holds it. Hands and feet go back to where the posture puts them. */
export function changePose(d: VehicleDefinition, id: string, pose: SeatPose): void {
	const seat = seatOf(d, id); if (!seat || seat.pose === pose) return;
	seat.position = roundVec([seat.position[0], THREE.MathUtils.clamp(seat.position[1] - hipHeight(d, seat, seat.pose) + hipHeight(d, seat, pose), -20, 20), seat.position[2]]);
	seat.pose = pose; const scale = seat.body?.scale; delete seat.body; if (scale) seat.body = { scale };
	// What only the new posture does starts as usual; the rest stays as it was chosen.
	if (seat.life) seat.life = { ...lifeFor(d.controller, pose, seat.id === "driver"), ...seat.life };
}
/** Puts a hand or a foot somewhere; the other side does the same if asked. */
export function placeLimb(d: VehicleDefinition, id: string, limb: Limb, at: Vec3, both: boolean): void {
	const seat = seatOf(d, id); if (!seat) return; const body = seat.body ??= {}, point = at.map((n) => THREE.MathUtils.clamp(n, -20, 20)) as Vec3; body[limb] = roundVec(point);
	if (!both || seat.yaw) return; body[TWIN[limb]] = roundVec([2 * seat.position[0] - point[0], point[1], point[2]]);
}
export function tuneBody(d: VehicleDefinition, id: string, key: "lean" | "head" | "scale", value: number): void {
	const seat = seatOf(d, id); if (!seat) return; const body = seat.body ??= {}; if (value === (key === "scale" ? 1 : 0)) delete body[key]; else body[key] = value; cleanBody(seat);
}
export const plainPosture = (d: VehicleDefinition, id: string) => { const seat = seatOf(d, id); if (seat) delete seat.body; };
const steers = (d: VehicleDefinition) => d.look.kind === "parts" ? d.look.parts.some((p) => p.follows === "steering") : d.look.kind === "glb" && !!d.look.steering;
/** Moving the hips takes along whatever was placed by hand, except for who holds a steering wheel: it stays where it is. */
export function moveSeat(d: VehicleDefinition, seat: VehicleSeatPlace, from: VehicleSeatPlace, to: Vec3): void {
	const by = to.map((n, i) => n - from.position[i]); seat.position = roundVec(to); if (seat.id === "driver" && steers(d)) return;
	for (const limb of LIMBS) { const at = from.body?.[limb]; if (at && seat.body) seat.body[limb] = roundVec(at.map((n, i) => THREE.MathUtils.clamp(n + by[i], -20, 20)) as Vec3); }
}

// ---- what the body does on its own ----
export type LifeLevel = "still" | "calm" | "natural" | "big";
export const LIFE_NAMES: Record<LifeLevel, string> = { still: "Quieto", calm: "Tranquilo", natural: "Natural", big: "Exagerado" };
const LIFE_LEVELS = { calm: 0.5, natural: 1, big: 1.5 } as const;
export const reactionName = (r: SeatReaction, d: VehicleDefinition): string => ({ lean: ["motorbike", "creature", "hover"].includes(d.controller) ? "Se inclina en las curvas" : "Se va en las curvas", push: "Acelerar y frenar", bumps: "Baches y saltos", gait: "Acompaña el paso", balance: "Equilibrio", look: "Mira hacia donde dobla", breath: "Respira y se acomoda", work: "Mueve los hombros al doblar" })[r];
const levelLife = (d: VehicleDefinition, seat: VehicleSeatPlace, level: keyof typeof LIFE_LEVELS): SeatLife => Object.fromEntries(Object.entries(lifeFor(d.controller, seat.pose, seat.id === "driver")).map(([r, n]) => [r, Number(Math.min(1.5, (n as number) * LIFE_LEVELS[level]).toFixed(2))]));
/** The level it matches, or null when each one was chosen by hand. */
export function lifeLevel(d: VehicleDefinition, seat: VehicleSeatPlace): LifeLevel | null {
	const life = livesOn(seat); if (!life) return "still"; const used = reactionsFor(d.controller, seat.pose, seat.id === "driver");
	return (Object.keys(LIFE_LEVELS) as (keyof typeof LIFE_LEVELS)[]).find((level) => { const like = levelLife(d, seat, level); return used.every((r) => Math.abs((life[r] ?? 0) - like[r]!) < 0.006); }) ?? null;
}
export function setLifeLevel(d: VehicleDefinition, id: string, level: LifeLevel): void { const seat = seatOf(d, id); if (!seat) return; if (level === "still") switchLife(d, id, false); else seat.life = levelLife(d, seat, level); }
/** Off keeps the amounts for when it is turned on again. */
export function switchLife(d: VehicleDefinition, id: string, on: boolean): void { const seat = seatOf(d, id); if (!seat) return; if (!on) { if (seat.life) seat.life.off = true; } else if (seat.life) delete seat.life.off; else seat.life = levelLife(d, seat, "natural"); }
export function tuneLife(d: VehicleDefinition, id: string, reaction: SeatReaction, value: number): void { const seat = seatOf(d, id); if (seat) (seat.life ??= {})[reaction] = value; }
/** A short ride, told and not driven: it starts, turns to both sides, takes a jump and brakes. Returns what is happening, or null at the end. */
export function rideShow(t: number, out: RideSignals): string | null {
	const ramp = (from: number, to: number) => THREE.MathUtils.clamp((t - from) / (to - from), 0, 1), bell = (from: number, to: number) => THREE.MathUtils.smoothstep(t, from, from + 0.35) * (1 - THREE.MathUtils.smoothstep(t, to - 0.35, to)), hop = t - 6.5;
	out.speed = 10 * (ramp(0.6, 2.6) - ramp(8, 9.1)); out.steer = bell(2.8, 4.5) - bell(4.4, 6.1); out.turn = out.steer * 0.85; out.vertical = hop > 0 && hop < 0.58 ? 2.8 - 9.8 * hop : 0; out.tilt = out.nose = 0;
	out.motion = { speed: out.speed, maxSpeed: 10, grounded: !out.vertical, rising: out.vertical > 0.1, jumped: out.vertical > 0.1, ridden: true };
	return t > 10.6 ? null : t < 2.7 ? "Arranca" : t < 6.2 ? "Dobla" : t < 7.8 ? "Salta y cae" : t < 9.2 ? "Frena" : "Se queda quieto";
}

/** Under this, a sleeve brushes a panel; over it, somebody goes through it. */
const SKIN = 0.03;
const bad = (issues: RiderFitIssue[]) => issues.reduce((sum, i) => sum + Math.max(0, i.depth - SKIN), 0);
export const clipping = (d: VehicleDefinition, seat: VehicleSeatPlace, glb?: THREE.Object3D): RiderFitIssue[] => riderFit(d, seat, glb).filter((i) => i.depth > (i.surface === "floor" && ON_TOP.has(seat.pose) ? PRESSED : SKIN));
/** Astride or on foot the legs press against what carries them: that is how it is held, not a mistake. */
const ON_TOP: ReadonlySet<string> = new Set(["ride", "stand", "crouch"]), PRESSED = 0.2;
const SURFACES: Record<RiderFitIssue["surface"], string> = { roof: "el techo", door: "un costado", floor: "el piso", dashboard: "el tablero" };
/** What goes through what, in one line. */
export function clippingText(issues: readonly RiderFitIssue[]): string | null {
	const worst = [...issues].sort((a, b) => b.depth - a.depth)[0]; if (!worst) return null;
	const part = worst.body === "head" ? "La cabeza" : worst.body.startsWith("hand") || worst.body.startsWith("elbow") ? "Un brazo" : "Una pierna";
	return `${part} atraviesa ${SURFACES[worst.surface]} (${Math.round(worst.depth * 100)} cm).`;
}
/** The least change that keeps a body inside: first the hips, then its size. Null when nothing tried is better than what there is. */
export function fitSeat(d: VehicleDefinition, id: string, glb?: THREE.Object3D): { seat: VehicleSeatPlace; left: RiderFitIssue[] } | null {
	const now = seatOf(d, id); if (!now) return null; const start = now.body?.scale ?? 1; let best: VehicleSeatPlace | null = null, least = bad(riderFit(d, now, glb));
	if (least < 1e-4) return { seat: now, left: [] };
	for (const k of [1, 0.94, 0.88, 0.82, 0.76, 0.7]) {
		if (start * k < 0.5) break;
		for (const dy of [0, -0.06, -0.12, 0.06]) for (const dz of [0, 0.08, -0.08]) for (const dx of Math.abs(now.position[0]) > 0.05 ? [0, -Math.sign(now.position[0]) * 0.06] : [0]) {
			const seat = structuredClone(now), scale = Number((start * k).toFixed(3)); moveSeat(d, seat, now, [now.position[0] + dx, now.position[1] + dy, now.position[2] + dz]); seat.body = { ...seat.body, scale }; if (scale === 1) delete seat.body.scale; cleanBody(seat);
			const amount = bad(riderFit(d, seat, glb)); if (amount < least - 1e-3) { least = amount; best = seat; if (least < 1e-4) return { seat: best, left: [] }; }
		}
	}
	return best && { seat: best, left: clipping(d, best, glb) };
}

// ---- pieces that move ----
const free = (list: readonly { id: string }[], prefix: string) => { let n = 1; while (list.some((x) => x.id === `${prefix}-${n}`)) n++; return `${prefix}-${n}`; };
/** Where a piece hangs from: the end nearest to the middle of the vehicle along its longest side. A leg turns at the hip, a wing at the body. */
export function hangsFrom(min: Vec3, max: Vec3, center: Vec3): Vec3 {
	const size = max.map((n, i) => n - min[i]), long = size.indexOf(Math.max(...size)), at = min.map((n, i) => (n + max[i]) / 2) as Vec3;
	at[long] = Math.abs(max[long] - center[long]) < Math.abs(min[long] - center[long]) ? max[long] : min[long]; return roundVec(at);
}
/** Makes pieces turn on their own, together. What was drawn on both sides becomes one for each side. */
export function articulate(d: VehicleDefinition, pieces: readonly (Piece & { name?: string })[], at?: Vec3): string | null {
	if (!pieces.length) return null; const { look } = d, list = d.joints ?? [];
	const both = look.kind === "parts" && pieces.every((p) => p.mirror); if (list.length + (both ? 2 : 1) > VEHICLE_LIMITS.joints) return null;
	if (look.kind === "parts" && both && look.parts.length + pieces.length > VEHICLE_LIMITS.parts) return null;
	const pick = (from: readonly { min: Vec3; max: Vec3 }[]) => { const min = [0, 1, 2].map((i) => Math.min(...from.map((p) => p.min[i]))) as Vec3, max = [0, 1, 2].map((i) => Math.max(...from.map((p) => p.max[i]))) as Vec3; return hangsFrom(min, max, d.chassis.center); };
	const pivot = at ? roundVec(at) : pick(pieces), base = (pieces[0].name || "Pieza").slice(0, 32), id = free([...list, ...(d.links ?? []), ...(d.doors ?? []), ...(d.rotors ?? [])], "parte");
	d.joints = [...list, { id, name: both ? `${base} ${pivot[0] < 0 ? "izq." : "der."}` : base, pivot, ...(look.kind === "glb" ? { node: pieces[0].id } : {}) }];
	if (look.kind !== "parts") return id;
	const chosen = new Set(pieces.map((p) => p.id)), own = look.parts.filter((p) => chosen.has(p.id));
	for (const part of own) part.follows = id;
	if (both) {
		const other = free(d.joints, "parte"); d.joints.push({ id: other, name: `${base} ${pivot[0] < 0 ? "der." : "izq."}`, pivot: [-pivot[0], pivot[1], pivot[2]] });
		for (const part of own) { delete part.mirror; look.parts.push({ ...structuredClone(part), id: free(look.parts, "pieza"), position: [-part.position[0], part.position[1], part.position[2]], rotation: [part.rotation[0], -part.rotation[1], -part.rotation[2]], follows: other }); }
	}
	return id;
}
/** Four legs with one name say nothing: which side, and front or back, when there is more than one. */
export function jointName(d: VehicleDefinition, id: string): string {
	const list = d.joints ?? [], j = list.find((x) => x.id === id), name = j?.name || "Pieza"; if (!j) return name; const same = list.filter((x) => (x.name || "Pieza") === name); if (same.length < 2) return name;
	const mid = same.reduce((sum, x) => sum + x.pivot[2], 0) / same.length, deep = Math.max(...same.map((x) => Math.abs(x.pivot[2] - mid))) > 0.1, side = Math.abs(j.pivot[0]) < 0.02 ? "" : j.pivot[0] < 0 ? " izq." : " der.";
	return `${name}${deep ? j.pivot[2] < mid ? " del." : " tras." : ""}${side}`;
}
export function dropJoint(d: VehicleDefinition, id: string): void {
	// Without its knee a leg is whole again: what hung from it goes back to what held it.
	const up = d.joints?.find((j) => j.id === id)?.parent; d.joints = d.joints?.filter((j) => j.id !== id); for (const j of d.joints ?? []) if (j.parent === id) { if (up) j.parent = up; else delete j.parent; } if (!d.joints?.length) delete d.joints;
	if (d.look.kind === "parts") for (const p of d.look.parts) if (p.follows === id) { if (up) p.follows = up; else delete p.follows; }
	for (const s of d.seats) if (s.anchor === id) delete s.anchor;
	for (const m of d.motions ?? []) { if (m.play.kind === "poses") for (const key of m.play.keys) delete key.joints[id]; else if (m.play.kind === "wave" && m.play.joint === id) delete m.play.joint; }
}
/** Three pieces or more, one behind another: the first leads and each of the rest goes where that one went. */
export function followInLine(d: VehicleDefinition, pieces: readonly Piece[]): boolean {
	if (pieces.length < 3 || pieces.length - 1 > VEHICLE_LIMITS.segments) return false;
	const line = [...pieces].sort((a, b) => a.min[2] + a.max[2] - b.min[2] - b.max[2]), taken = [...(d.joints ?? []), ...(d.links ?? []), ...(d.doors ?? []), ...(d.rotors ?? [])], segments: NonNullable<VehicleDefinition["chain"]>["segments"] = [];
	for (const piece of line.slice(1)) { const id = free([...taken, ...segments], "tramo"); segments.push({ id, at: Number(piece.min[2].toFixed(3)), ...(d.look.kind === "glb" ? { node: piece.id } : {}) }); if (d.look.kind === "parts") { const part = d.look.parts.find((p) => p.id === piece.id); if (part) part.follows = id; } }
	d.chain = { segments, sway: 0.12, wave: 1 }; return true;
}
export function dropChain(d: VehicleDefinition): void {
	const ids = new Set(d.chain?.segments.map((s) => s.id)); delete d.chain; if (d.look.kind === "parts") for (const p of d.look.parts) if (p.follows && ids.has(p.follows)) delete p.follows; for (const s of d.seats) if (s.anchor && ids.has(s.anchor)) delete s.anchor;
}

// ---- motions ----
/** Only what can happen to this kind of vehicle. */
export function statesOf(controller: VehicleController, climbs = true): MotionState[] {
	const ground: MotionState[] = ["idle", "walk", "run"], air: MotionState[] = ["fly", "glide", "land"];
	if (controller === "helicopter" || controller === "plane") return ["always", "idle", "run", ...air, "parked"];
	if (controller === "hover") return climbs ? ["always", ...ground, ...air, "parked"] : ["always", ...ground, "parked"];
	return controller === "boat" ? ["always", ...ground, "parked"] : ["always", ...ground, "jump", "land", "parked"];
}
const CLIP_STATE: [RegExp, MotionState][] = [[/jump|leap|saltar/i, "jump"], [/gallop|run|sprint|correr|galope/i, "run"], [/walk|trot|crawl|slither|swim|andar|caminar|move/i, "walk"], [/land/i, "land"], [/glide|hover|soar/i, "glide"], [/fly|flap|flight|volar/i, "fly"], [/idle|stand|breath|rest|survey|quieto/i, "idle"]];
/** Programs put the name of the skeleton in front. */
const bare = (name: string) => name.replace(/.*\|/, "");
/** What an animation of a file is for, by its name. Null when the name does not say. */
export const clipState = (name: string): MotionState | null => CLIP_STATE.find(([rule]) => rule.test(bare(name)))?.[1] ?? null;
/** One motion for each thing the file already knows how to do, the plainest name first. */
export function motionsFromClips(names: readonly string[], states: readonly MotionState[]): VehicleMotion[] {
	const seen = new Map<string, number>(), clips = names.map((clip) => { const index = seen.get(clip) ?? 0; seen.set(clip, index + 1); return { clip, index }; }).sort((a, b) => bare(a.clip).length - bare(b.clip).length), out: VehicleMotion[] = [];
	for (const { clip, index } of clips) { const when = clipState(clip); if (!when || !states.includes(when) || out.some((m) => m.when === when) || out.length >= VEHICLE_LIMITS.motions) continue; out.push({ id: `movimiento-${out.length + 1}`, when, speed: 1, ...(when === "walk" || when === "run" ? { pace: true as const } : {}), ...(when === "jump" || when === "land" ? { once: true as const } : {}), play: { kind: "clip", clip, ...(index ? { index } : {}) } }); }
	// A file with a single animation, whatever its name, is seen moving.
	if (!out.length && clips.length === 1) out.push({ id: "movimiento-1", when: "always", speed: 1, play: { kind: "clip", clip: clips[0].clip } });
	return out;
}
export function addMotion(d: VehicleDefinition, play: VehicleMotion["play"]): string | null {
	const list = d.motions ?? []; if (list.length >= VEHICLE_LIMITS.motions) return null;
	const states = statesOf(d.controller).filter((s) => !list.some((m) => m.when === s)), wanted: MotionState = play.kind === "wave" ? "always" : play.kind === "clip" ? clipState(play.clip) ?? "idle" : "walk", when = states.includes(wanted) ? wanted : states[0] ?? "always", id = free(list, "movimiento");
	d.motions = [...list, { id, when, speed: 1, ...(when === "walk" || when === "run" ? { pace: true as const } : {}), play }]; return id;
}
export const newPoses = (): VehicleMotion["play"] => ({ kind: "poses", duration: 1, style: "smooth", keys: [{ t: 0, joints: {} }, { t: 0.5, joints: {} }] });
export const newWave = (d: VehicleDefinition): VehicleMotion["play"] => ({ kind: "wave", height: Number(THREE.MathUtils.clamp(d.size[2] * 0.03, 0.03, 0.2).toFixed(2)), length: Number(Math.max(0.4, d.size[2] * 0.6).toFixed(2)) });
type Poses = Extract<VehicleMotion["play"], { kind: "poses" }>;
/** Until somebody moves one on the line, the poses share the time evenly: whoever makes them thinks in poses, not in seconds. */
const shared = (play: Poses) => play.keys.every((k, i) => Math.abs(k.t - play.duration * i / play.keys.length) < 0.004);
export function spread(play: Poses): void { play.keys.forEach((key, i) => { key.t = Number((play.duration * i / play.keys.length).toFixed(3)); }); }
/** The same poses at the same pace, in more or less time. */
export function stretch(play: Poses, duration: number): void { const k = duration / play.duration; play.duration = duration; for (const key of play.keys) key.t = Number(Math.min(duration, key.t * k).toFixed(3)); }
export function addPose(play: Poses, after: number): number { if (play.keys.length >= VEHICLE_LIMITS.keys) return after; const even = shared(play), from = play.keys[after]?.t ?? 0, to = play.keys[after + 1]?.t ?? play.duration; play.keys.splice(after + 1, 0, { t: Number(((from + to) / 2).toFixed(3)), joints: structuredClone(play.keys[after]?.joints ?? {}) }); if (even) spread(play); return after + 1; }
export function dropPose(play: Poses, at: number): number { if (play.keys.length < 2) return at; const even = shared(play); play.keys.splice(at, 1); if (even) spread(play); return Math.min(at, play.keys.length - 1); }
export function setJoint(play: Poses, at: number, joint: string, pose: MotionPose): void {
	const joints = play.keys[at]?.joints; if (!joints) return; const r = pose.r?.map((n) => Number(THREE.MathUtils.clamp(n, -720, 720).toFixed(1))) as Vec3 | undefined, p = pose.p && roundVec(pose.p);
	if (!r?.some(Boolean) && !p?.some(Boolean)) delete joints[joint]; else joints[joint] = { ...(r?.some(Boolean) ? { r } : {}), ...(p?.some(Boolean) ? { p } : {}) };
}
/** The joint that is the same on the other side. */
export const jointAcross = (d: VehicleDefinition, id: string) => { const a = d.joints?.find((j) => j.id === id); return a && Math.abs(a.pivot[0]) > 0.02 ? d.joints!.find((j) => j !== a && Math.hypot(j.pivot[0] + a.pivot[0], j.pivot[1] - a.pivot[1], j.pivot[2] - a.pivot[2]) < 0.12) : undefined; };
/** The other side does the same, as in a mirror. With `later`, half a turn after, like legs that take turns. */
export function reflectJoint(d: VehicleDefinition, play: Poses, joint: string, later: boolean): boolean {
	const twin = jointAcross(d, joint); if (!twin) return false; const n = play.keys.length, by = later ? Math.floor(n / 2) : 0;
	const poses = play.keys.map((key) => key.joints[joint]); play.keys.forEach((_, i) => { const from = poses[(i + by) % n]; setJoint(play, i, twin.id, from ? { ...(from.r ? { r: [from.r[0], -from.r[1], -from.r[2]] } : {}), ...(from.p ? { p: [-from.p[0], from.p[1], from.p[2]] } : {}) } : {}); }); return true;
}
/** Turning a joint with the gizmo: the new angles over how it rests. `before` and `now` are how it stands in the world. */
export function jointTurn(old: Vec3 | undefined, before: THREE.Quaternion, now: THREE.Quaternion): Vec3 {
	const rad = (old ?? [0, 0, 0]).map(THREE.MathUtils.degToRad) as Vec3, rest = before.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rad)).invert());
	const e = new THREE.Euler().setFromQuaternion(rest.invert().multiply(now)); return [e.x, e.y, e.z].map(THREE.MathUtils.radToDeg) as Vec3;
}
