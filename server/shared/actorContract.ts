/**
 * VIPER Actors & Places: the declarative data a creator edits, shared by the editor, the runtime and the server.
 *
 * - An actor is a normal map object (`type: "viper_actor"`) with its definition in `logicProperties.actor`.
 * - A place is a component on any map object, in `logicProperties.places`. Its points are local to that object.
 *
 * Only configuration lives here. Runtime state (current point, timers, reservations) is never saved.
 */
export const ACTOR_SCHEMA_VERSION = 1 as const;
export const ACTOR_OBJECT_TYPE = "viper_actor";
export const MAIN_ROUTINE_ID = "main";

export const ACTOR_LIMITS = {
	actorsPerMap: 24,
	placesPerObject: 8,
	placesPerMap: 64,
	routines: 6,
	points: 48,
	actionsPerPoint: 12,
	conversations: 8,
	nodes: 24,
	choices: 5,
	reactions: 8,
	name: 40,
	line: 240,
	choice: 80,
	signal: 80,
	scaleMin: 0.5,
	scaleMax: 2.5,
	speedMin: 0.5,
	speedMax: 8,
	waitMax: 120,
	emoteSecondsMax: 60,
	radiusMin: 1,
	radiusMax: 15,
	cooldownMin: 1,
	cooldownMax: 300,
	coordinate: 5000,
	placeOffset: 20,
	shotSecondsMin: 0.5,
	shotSecondsMax: 12,
	eyeOffset: 1,
} as const;

export interface ActorVec3 { x: number; y: number; z: number }

export interface ActorAppearance {
	/** "skin" = 64x64 skin on the block character, "glb" = a MODEL asset or the platform character. */
	kind: "skin" | "glb";
	/** CHARACTER_SKIN or MODEL asset of the platform. null = the default resource of that kind. */
	assetId: string | null;
}

/** Who or what a short shot looks at, or whose eyes it looks through. */
export type ActorShotView = "actor" | "player" | "actor_pov" | "player_pov" | "object" | "frame";
export interface ActorShotFrame { anchor: "world" | "actor" | "object"; pos: ActorVec3; look: ActorVec3; fov: number }
/**
 * A short camera moment. It is only ever played for the player who takes part in it, and always gives the camera back.
 * Inside a dialogue message it lasts as long as the message, so `seconds` only counts on a route.
 */
export interface ActorShot {
	frame?: ActorShotFrame;
	view: ActorShotView;
	seconds: number;
	/** How the camera goes in and out. */
	transition: "smooth" | "cut";
	/** The object to show, or the one the character looks at from its own eyes. "" = the other person. */
	objectId: string;
	/** Emote the character plays during the shot. */
	emoteId: string | null;
	/** Only for "actor_pov": moves the eyes from where they are worked out, in metres for a character of scale 1. */
	eye: { up: number; forward: number };
}

/** When the name and title show over the character. Missing = never, as in older maps. */
export type ActorNameplate = "near" | "always";

export type ActorGait = "still" | "walk" | "run";

export type ActorAction =
	| { id: string; type: "wait"; seconds: number }
	| { id: string; type: "look"; target: "player" | "point" | "object"; pos?: ActorVec3; objectId?: string }
	/** seconds = null plays the emote once (a looping emote then lasts one cycle). */
	| { id: string; type: "emote"; emoteId: string; seconds: number | null }
	| { id: string; type: "say"; text: string; seconds: number }
	/** Waits for a nearby player up to `waitSeconds`, then the routine goes on by itself. */
	| { id: string; type: "talk"; conversationId: string; waitSeconds: number }
	| { id: string; type: "signal"; signal: string }
	| { id: string; type: "shot"; shot: ActorShot }
	/** Another routine of the same character; when it ends the actor comes back to this point. */
	| { id: string; type: "routine"; routineId: string };

export interface ActorRoutePoint {
	id: string;
	/** "world": `pos` in map space. "place": stays linked to a place, never copied to coordinates. */
	kind: "world" | "place";
	pos?: ActorVec3;
	objectId?: string;
	placeId?: string;
	/** false = "al pasar" (say/signal only, the actor keeps walking). true = "al llegar". */
	stop: boolean;
	actions: ActorAction[];
}

export type ActorRouteMode = "once" | "loop" | "pingpong";
export type ActorBusyPolicy = "wait" | "skip";

export interface ActorRoutine {
	id: string;
	name: string;
	mode: ActorRouteMode;
	/** What to do when a place on the route is taken. "wait" gives up after `busyWaitSeconds` and skips it. */
	busy: ActorBusyPolicy;
	busyWaitSeconds: number;
	points: ActorRoutePoint[];
}

export type ActorChoiceResult =
	| { type: "goto"; nodeId: string }
	| { type: "close" }
	| { type: "signal"; signal: string }
	| { type: "emote"; emoteId: string }
	| { type: "routine"; routineId: string };

export interface ActorChoice { id: string; label: string; result: ActorChoiceResult }
export interface ActorDialogueNode { id: string; text: string; choices: ActorChoice[]; shot?: ActorShot }
export interface ActorConversation {
	id: string;
	name: string;
	/** "dialogue" = name + message + answers. "menu" = compact contextual menu. "bubble" = over the character. */
	style: "dialogue" | "menu" | "bubble";
	startNodeId: string;
	nodes: ActorDialogueNode[];
}

export type ActorTrigger = "near" | "interact" | "signal" | "routine_end";
export type ActorReactionEffect =
	| { type: "look" }
	| { type: "emote"; emoteId: string }
	| { type: "say"; text: string }
	| { type: "talk"; conversationId: string }
	| { type: "routine"; routineId: string }
	| { type: "signal"; signal: string };

export interface ActorReaction {
	id: string;
	trigger: ActorTrigger;
	radius: number;
	signal?: string;
	cooldown: number;
	effect: ActorReactionEffect;
}

export interface ActorDefinition {
	schemaVersion: typeof ACTOR_SCHEMA_VERSION;
	name: string;
	/** Short line under the name, such as a job. */
	title?: string;
	nameplate?: ActorNameplate;
	appearance: ActorAppearance;
	scale: number;
	gait: ActorGait;
	speed: number;
	idleEmoteId: string | null;
	routines: ActorRoutine[];
	conversations: ActorConversation[];
	reactions: ActorReaction[];
}

export type ActorActivity = "work" | "guard" | "talk" | "rest";
export interface ActorPlace {
	id: string;
	name: string;
	activity: ActorActivity;
	/** Local to the owner object (rotated with it, never scaled). */
	approach: ActorVec3;
	use: ActorVec3;
	/** Facing at the use point, radians, relative to the owner object. */
	yaw: number;
	enabled: boolean;
}

const ID_RE = /^[\w-]{1,64}$/;
const EMOTE_RE = /^[a-z0-9_-]{1,40}$/;
const SIGNAL_RE = /^[\p{L}\p{N} _.:-]{1,80}$/u;

/** Engine signals that act on every player (death, respawn point). Talking to a character must not trigger them. */
const RESERVED_SIGNALS = new Set(["kill_player", "trap_kill", "checkpoint", "set_checkpoint"]);

type Rec = Record<string, any>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
	options.includes(v as T) ? (v as T) : fallback;

function num(v: unknown, min: number, max: number, fallback: number): number {
	return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

/** Plain text only: no control characters or angle brackets, so it can never become markup. */
function text(v: unknown, max: number, fallback = ""): string {
	if (typeof v !== "string") return fallback;
	const clean = v.replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, "").trim();
	return Array.from(clean).slice(0, max).join("").trim() || fallback;
}

function vec(v: unknown, limit: number): ActorVec3 {
	const r = isRec(v) ? v : {};
	return { x: num(r.x, -limit, limit, 0), y: num(r.y, -limit, limit, 0), z: num(r.z, -limit, limit, 0) };
}

const ref = (v: unknown): string => (typeof v === "string" && ID_RE.test(v) ? v : "");
const emote = (v: unknown): string => (typeof v === "string" && EMOTE_RE.test(v) ? v : "");
const signal = (v: unknown): string =>
	typeof v === "string" && SIGNAL_RE.test(v.trim()) && !RESERVED_SIGNALS.has(v.trim()) ? v.trim() : "";

/** Keeps valid ids and gives a stable new one to missing or repeated ids. */
function withIds(items: unknown[], prefix: string, max: number): Rec[] {
	const seen = new Set<string>();
	return items.filter(isRec).slice(0, max).map((item, index) => {
		let id = ref(item.id) || `${prefix}${index + 1}`;
		for (let n = 2; seen.has(id); n++) id = `${prefix}${index + 1}_${n}`;
		seen.add(id);
		return { ...item, id };
	});
}

export function createDefaultActor(name = "Personaje"): ActorDefinition {
	return {
		schemaVersion: ACTOR_SCHEMA_VERSION,
		name,
		nameplate: "near",
		appearance: { kind: "skin", assetId: null },
		scale: 1,
		gait: "still",
		speed: 1.8,
		idleEmoteId: null,
		routines: [{ id: MAIN_ROUTINE_ID, name: "Rutina principal", mode: "loop", busy: "wait", busyWaitSeconds: 10, points: [] }],
		conversations: [],
		reactions: [],
	};
}

export function createDefaultShot(): ActorShot {
	return { view: "actor", seconds: 3, transition: "smooth", objectId: "", emoteId: null, eye: { up: 0, forward: 0 } };
}

function validFrame(value: unknown): value is ActorShotFrame {
	if (!isRec(value) || !["world", "actor", "object"].includes(value.anchor as string) || !isRec(value.pos) || !isRec(value.look)) return false;
	const pos = value.pos, look = value.look;
	const validPoint = (point: Rec) => [point.x, point.y, point.z].every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= ACTOR_LIMITS.coordinate);
	return validPoint(pos) && validPoint(look) && typeof value.fov === "number" && Number.isFinite(value.fov) && value.fov >= 15 && value.fov <= 100 && (pos.x !== look.x || pos.y !== look.y || pos.z !== look.z);
}

function normalizeShot(raw: unknown): ActorShot {
	const r = isRec(raw) ? raw : {}, eye = isRec(r.eye) ? r.eye : {}, limit = ACTOR_LIMITS.eyeOffset;
	return {
		view: oneOf(r.view, ["actor", "player", "actor_pov", "player_pov", "object", "frame"] as const, "actor"),
		...(validFrame(r.frame) ? { frame: { anchor: r.frame.anchor, pos: { ...r.frame.pos }, look: { ...r.frame.look }, fov: r.frame.fov } } : {}),
		seconds: num(r.seconds, ACTOR_LIMITS.shotSecondsMin, ACTOR_LIMITS.shotSecondsMax, 3),
		transition: oneOf(r.transition, ["smooth", "cut"] as const, "smooth"),
		objectId: ref(r.objectId),
		emoteId: emote(r.emoteId) || null,
		eye: { up: num(eye.up, -limit, limit, 0), forward: num(eye.forward, -limit, limit, 0) },
	};
}

function normalizeAction(raw: Rec): ActorAction | null {
	const id = raw.id as string;
	switch (raw.type) {
		case "wait": return { id, type: "wait", seconds: num(raw.seconds, 0.1, ACTOR_LIMITS.waitMax, 2) };
		case "look": {
			const target = oneOf(raw.target, ["player", "point", "object"] as const, "player");
			if (target === "point") return { id, type: "look", target, pos: vec(raw.pos, ACTOR_LIMITS.coordinate) };
			if (target === "object") return { id, type: "look", target, objectId: ref(raw.objectId) };
			return { id, type: "look", target };
		}
		case "emote": return { id, type: "emote", emoteId: emote(raw.emoteId), seconds: raw.seconds == null ? null : num(raw.seconds, 0.2, ACTOR_LIMITS.emoteSecondsMax, 3) };
		case "say": return { id, type: "say", text: text(raw.text, ACTOR_LIMITS.line), seconds: num(raw.seconds, 1, 20, 4) };
		case "talk": return { id, type: "talk", conversationId: ref(raw.conversationId), waitSeconds: num(raw.waitSeconds, 1, ACTOR_LIMITS.waitMax, 8) };
		case "signal": return { id, type: "signal", signal: signal(raw.signal) };
		case "shot": return { id, type: "shot", shot: normalizeShot(raw.shot) };
		case "routine": return { id, type: "routine", routineId: ref(raw.routineId) };
		default: return null;
	}
}

function normalizePoint(raw: Rec): ActorRoutePoint {
	const stop = raw.stop !== false;
	const actions = withIds(list(raw.actions), "a", ACTOR_LIMITS.actionsPerPoint)
		.map(normalizeAction)
		.filter((a): a is ActorAction => a !== null && (stop || a.type === "say" || a.type === "signal"));
	return raw.kind === "place"
		? { id: raw.id, kind: "place", objectId: ref(raw.objectId), placeId: ref(raw.placeId), stop, actions }
		: { id: raw.id, kind: "world", pos: vec(raw.pos, ACTOR_LIMITS.coordinate), stop, actions };
}

function normalizeResult(raw: unknown): ActorChoiceResult {
	const r = isRec(raw) ? raw : {};
	switch (r.type) {
		case "goto": return { type: "goto", nodeId: ref(r.nodeId) };
		case "signal": return { type: "signal", signal: signal(r.signal) };
		case "emote": return { type: "emote", emoteId: emote(r.emoteId) };
		case "routine": return { type: "routine", routineId: ref(r.routineId) };
		default: return { type: "close" };
	}
}

function normalizeConversation(raw: Rec): ActorConversation {
	const nodes = withIds(list(raw.nodes), "n", ACTOR_LIMITS.nodes).map((node): ActorDialogueNode => ({
		id: node.id,
		text: text(node.text, ACTOR_LIMITS.line),
		choices: withIds(list(node.choices), "r", ACTOR_LIMITS.choices).map((choice) => ({
			id: choice.id,
			label: text(choice.label, ACTOR_LIMITS.choice, "Continuar"),
			result: normalizeResult(choice.result),
		})),
		...(isRec(node.shot) ? { shot: normalizeShot(node.shot) } : {}),
	}));
	if (!nodes.length) nodes.push({ id: "n1", text: "Hola.", choices: [] });
	const start = ref(raw.startNodeId);
	return {
		id: raw.id,
		name: text(raw.name, ACTOR_LIMITS.name, "Conversación"),
		style: oneOf(raw.style, ["dialogue", "menu", "bubble"] as const, "dialogue"),
		startNodeId: nodes.some((n) => n.id === start) ? start : nodes[0]!.id,
		nodes,
	};
}

function normalizeReaction(raw: Rec): ActorReaction | null {
	const e = isRec(raw.effect) ? raw.effect : {};
	let effect: ActorReactionEffect;
	switch (e.type) {
		case "look": effect = { type: "look" }; break;
		case "emote": effect = { type: "emote", emoteId: emote(e.emoteId) }; break;
		case "say": effect = { type: "say", text: text(e.text, ACTOR_LIMITS.line) }; break;
		case "talk": effect = { type: "talk", conversationId: ref(e.conversationId) }; break;
		case "routine": effect = { type: "routine", routineId: ref(e.routineId) }; break;
		case "signal": effect = { type: "signal", signal: signal(e.signal) }; break;
		default: return null;
	}
	const trigger = oneOf(raw.trigger, ["near", "interact", "signal", "routine_end"] as const, "interact");
	return {
		id: raw.id,
		trigger,
		radius: num(raw.radius, ACTOR_LIMITS.radiusMin, ACTOR_LIMITS.radiusMax, 3),
		...(trigger === "signal" ? { signal: signal(raw.signal) } : {}),
		cooldown: num(raw.cooldown, ACTOR_LIMITS.cooldownMin, ACTOR_LIMITS.cooldownMax, 8),
		effect,
	};
}

/** Tolerant: always returns a playable definition. Broken references are kept (empty or dangling) and reported by `findActorIssues`. */
export function normalizeActor(raw: unknown): ActorDefinition {
	const r = isRec(raw) ? raw : {};
	const base = createDefaultActor();
	const look = isRec(r.appearance) ? r.appearance : {};
	const routines = withIds(list(r.routines), "ruta", ACTOR_LIMITS.routines).map((routine): ActorRoutine => ({
		id: routine.id,
		name: text(routine.name, ACTOR_LIMITS.name, "Rutina"),
		mode: oneOf(routine.mode, ["once", "loop", "pingpong"] as const, "loop"),
		busy: oneOf(routine.busy, ["wait", "skip"] as const, "wait"),
		busyWaitSeconds: num(routine.busyWaitSeconds, 1, ACTOR_LIMITS.waitMax, 10),
		points: withIds(list(routine.points), "p", ACTOR_LIMITS.points).map(normalizePoint),
	}));
	if (!routines.some((x) => x.id === MAIN_ROUTINE_ID)) {
		if (routines.length) routines[0]!.id = MAIN_ROUTINE_ID;
		else routines.push(base.routines[0]!);
	}
	return {
		schemaVersion: ACTOR_SCHEMA_VERSION,
		name: text(r.name, ACTOR_LIMITS.name, base.name),
		...(text(r.title, ACTOR_LIMITS.name) ? { title: text(r.title, ACTOR_LIMITS.name) } : {}),
		...(r.nameplate === "near" || r.nameplate === "always" ? { nameplate: r.nameplate as ActorNameplate } : {}),
		appearance: { kind: oneOf(look.kind, ["skin", "glb"] as const, "skin"), assetId: ref(look.assetId) || null },
		scale: num(r.scale, ACTOR_LIMITS.scaleMin, ACTOR_LIMITS.scaleMax, 1),
		gait: oneOf(r.gait, ["still", "walk", "run"] as const, "still"),
		speed: num(r.speed, ACTOR_LIMITS.speedMin, ACTOR_LIMITS.speedMax, base.speed),
		idleEmoteId: emote(r.idleEmoteId) || null,
		routines,
		conversations: withIds(list(r.conversations), "c", ACTOR_LIMITS.conversations).map(normalizeConversation),
		reactions: withIds(list(r.reactions), "re", ACTOR_LIMITS.reactions).map(normalizeReaction).filter((x): x is ActorReaction => x !== null),
	};
}

export function normalizePlaces(raw: unknown): ActorPlace[] {
	return withIds(list(raw), "lugar", ACTOR_LIMITS.placesPerObject).map((p) => ({
		id: p.id,
		name: text(p.name, ACTOR_LIMITS.name, "Lugar"),
		activity: oneOf(p.activity, ["work", "guard", "talk", "rest"] as const, "work"),
		approach: vec(p.approach, ACTOR_LIMITS.placeOffset),
		use: vec(p.use, ACTOR_LIMITS.placeOffset),
		yaw: num(p.yaw, -Math.PI * 2, Math.PI * 2, 0),
		enabled: p.enabled !== false,
	}));
}

/** World points do not move with ids, so a pasted or instanced actor must carry its route along. */
export function offsetActorRoutes(actor: ActorDefinition, delta: ActorVec3): ActorDefinition {
	return mapActorRoutes(actor, (p) => ({ x: p.x + delta.x, y: p.y + delta.y, z: p.z + delta.z }));
}

/** The same routes with every map position passed through `move`. */
export function mapActorRoutes(actor: ActorDefinition, move: (p: ActorVec3) => ActorVec3): ActorDefinition {
	const moveShot = (shot: ActorShot): ActorShot => shot.frame?.anchor === "world" ? { ...shot, frame: { ...shot.frame, pos: move(shot.frame.pos), look: move(shot.frame.look) } } : shot;
	return {
		...actor,
		conversations: actor.conversations.map((conversation) => ({ ...conversation, nodes: conversation.nodes.map((node) => node.shot ? { ...node, shot: moveShot(node.shot) } : node) })),
		routines: actor.routines.map((routine) => ({
			...routine,
			points: routine.points.map((point) => ({
				...point,
				...(point.pos ? { pos: move(point.pos) } : {}),
				actions: point.actions.map((a) => (a.type === "look" && a.pos ? { ...a, pos: move(a.pos) } : a.type === "shot" ? { ...a, shot: moveShot(a.shot) } : a)),
			})),
		})),
	};
}

export interface ActorIssue { path: string; message: string }

/** What a creator must fix. `hasPlace` and `hasObject` look the references up in the current map. */
export function findActorIssues(
	actor: ActorDefinition,
	lookup: { hasPlace(objectId: string, placeId: string): boolean; hasObject(objectId: string): boolean; hasEmote?(id: string): boolean },
): ActorIssue[] {
	const issues: ActorIssue[] = [];
	const add = (path: string, message: string) => { issues.push({ path, message }); };
	const conversations = new Set(actor.conversations.map((c) => c.id));
	const routines = new Set(actor.routines.map((r) => r.id));
	const checkEmote = (path: string, id: string) => {
		if (!id) add(path, "Elegí un emote.");
		else if (lookup.hasEmote && !lookup.hasEmote(id)) add(path, "Ese emote ya no existe en el mapa.");
	};
	const checkTalk = (path: string, id: string) => { if (!conversations.has(id)) add(path, "Falta la conversación que tiene que abrir."); };
	const checkRoutine = (path: string, id: string) => { if (!routines.has(id)) add(path, "Falta la rutina que tiene que seguir."); };
	const checkShot = (path: string, shot: ActorShot) => {
		if (shot.emoteId) checkEmote(path, shot.emoteId);
		if (shot.view === "frame" && !validFrame(shot.frame)) add(path, "Elegí el encuadre desde la cámara del Studio.");
		if (shot.view === "frame" && shot.frame?.anchor === "object" && !shot.objectId) add(path, "Elegí el objeto al que sigue el encuadre.");
		else if (shot.view === "frame" && shot.frame?.anchor === "object" && !lookup.hasObject(shot.objectId)) add(path, "El objeto al que sigue el encuadre ya no existe.");
		if (shot.view === "object" && !shot.objectId) add(path, "Elegí qué objeto muestra la cámara.");
		else if (shot.objectId && (shot.view === "object" || shot.view === "actor_pov") && !lookup.hasObject(shot.objectId)) add(path, "El objeto que muestra la cámara ya no existe.");
	};
	const checkSignal = (path: string, value: string | undefined) => { if (!value) add(path, "Elegí una señal."); };

	if (actor.idleEmoteId) checkEmote("idleEmoteId", actor.idleEmoteId);
	for (const routine of actor.routines) {
		routine.points.forEach((point, i) => {
			const path = `routines.${routine.id}.points.${point.id}`;
			if (point.kind === "place" && !lookup.hasPlace(point.objectId ?? "", point.placeId ?? "")) {
				add(path, `El punto ${i + 1} usa un lugar que ya no existe. Elegí otro lugar o borrá el punto.`);
			}
			for (const action of point.actions) {
				const at = `${path}.actions.${action.id}`;
				if (action.type === "emote") checkEmote(at, action.emoteId);
				else if (action.type === "talk") checkTalk(at, action.conversationId);
				else if (action.type === "signal") checkSignal(at, action.signal);
				else if (action.type === "shot") checkShot(at, action.shot);
				else if (action.type === "routine") checkRoutine(at, action.routineId);
				else if (action.type === "say" && !action.text) add(at, "Escribí la frase.");
				else if (action.type === "look" && action.target === "object" && !lookup.hasObject(action.objectId ?? "")) add(at, "El objeto que tiene que mirar ya no existe.");
			}
		});
	}
	for (const conversation of actor.conversations) {
		const nodes = new Set(conversation.nodes.map((n) => n.id));
		for (const node of conversation.nodes) {
			const path = `conversations.${conversation.id}.nodes.${node.id}`;
			if (!node.text) add(path, "Escribí el mensaje.");
			if (node.shot) checkShot(path, node.shot);
			for (const choice of node.choices) {
				const at = `${path}.choices.${choice.id}`;
				if (choice.result.type === "goto" && !nodes.has(choice.result.nodeId)) add(at, `«${choice.label}» lleva a un mensaje que no existe.`);
				else if (choice.result.type === "routine") checkRoutine(at, choice.result.routineId);
				else if (choice.result.type === "signal") checkSignal(at, choice.result.signal);
				else if (choice.result.type === "emote") checkEmote(at, choice.result.emoteId);
			}
		}
	}
	for (const reaction of actor.reactions) {
		const path = `reactions.${reaction.id}`;
		if (reaction.trigger === "signal") checkSignal(path, reaction.signal);
		if (reaction.effect.type === "talk") checkTalk(path, reaction.effect.conversationId);
		else if (reaction.effect.type === "routine") checkRoutine(path, reaction.effect.routineId);
		else if (reaction.effect.type === "emote") checkEmote(path, reaction.effect.emoteId);
		else if (reaction.effect.type === "signal") checkSignal(path, reaction.effect.signal);
	}
	return issues;
}

/**
 * Save boundary. Structure and budgets are errors; dangling references are allowed so a creator never loses
 * a draft because a place was deleted (the editor shows them through `findActorIssues`).
 */
export function validateMapActors(objects: unknown): string[] {
	if (objects === undefined) return [];
	if (!Array.isArray(objects)) return ["objects: usa una lista."];
	const errors: string[] = [];
	let actors = 0;
	let places = 0;
	objects.forEach((object: any, i) => {
		const props = object?.logicProperties;
		const isActor = object?.type === ACTOR_OBJECT_TYPE;
		if (props?.actor !== undefined && !isActor) errors.push(`objects[${i}].logicProperties.actor: solo se permite en personajes.`);
		if (isActor) {
			actors++;
			const path = `objects[${i}].logicProperties.actor`;
			const actor = props?.actor;
			if (!isRec(actor)) { errors.push(`${path}: usa un objeto.`); return; }
			if (actor.schemaVersion !== ACTOR_SCHEMA_VERSION) errors.push(`${path}.schemaVersion: usa ${ACTOR_SCHEMA_VERSION}.`);
			// Normalizing is idempotent, so any difference is a value out of contract.
			const difference = firstDifference(actor, normalizeActor(actor), path);
			if (difference) errors.push(`${difference}: valor fuera del contrato de personajes.`);
		}
		if (props?.places !== undefined) {
			const path = `objects[${i}].logicProperties.places`;
			if (!Array.isArray(props.places)) { errors.push(`${path}: usa una lista.`); return; }
			places += props.places.length;
			const difference = firstDifference(props.places, normalizePlaces(props.places), path);
			if (difference) errors.push(`${difference}: valor fuera del contrato de lugares.`);
		}
	});
	if (actors > ACTOR_LIMITS.actorsPerMap) errors.push(`Máximo ${ACTOR_LIMITS.actorsPerMap} personajes por mapa.`);
	if (places > ACTOR_LIMITS.placesPerMap) errors.push(`Máximo ${ACTOR_LIMITS.placesPerMap} lugares por mapa.`);
	return errors;
}

function firstDifference(a: unknown, b: unknown, path: string): string | null {
	if (a === b) return null;
	if (Array.isArray(a) && Array.isArray(b)) {
		if (a.length !== b.length) return path;
		for (let i = 0; i < a.length; i++) {
			const found = firstDifference(a[i], b[i], `${path}[${i}]`);
			if (found) return found;
		}
		return null;
	}
	if (isRec(a) && isRec(b)) {
		for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
			if (a[key] === undefined && b[key] === undefined) continue;
			const found = firstDifference(a[key], b[key], `${path}.${key}`);
			if (found) return found;
		}
		return null;
	}
	return path;
}
