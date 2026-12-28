/**
 * What a vehicle is, for the client and the server.
 *
 * - A vehicle is the map object the motorcycle always was (`type: "motorbike"`), so seats, fuel, damage, spawns,
 *   recovery and old rooms keep working. `logicProperties.vehicle` adds its look and its rig.
 * - Without that field it is the historical motorcycle, untouched.
 * - Look and behaviour are separate: `look` never changes how it drives, `controller` and `handling` never change how it looks.
 * - Speed, acceleration, braking, fuel and damage stay in the fields the motorcycle already had.
 * - Lengths are metres in the vehicle's own space at its design `size`: the origin is the centre of that box, -Z is the front, +Y is up.
 */
export type Vec3 = [number, number, number];
export type VehicleController = "motorbike" | "wheeled";
export type VehicleSeatId = "driver" | "passenger" | "passenger2" | "passenger3";
export type PartShape = "box" | "cylinder" | "wedge" | "sphere" | "tube" | "panel" | "profile" | "lathe";
export type PartFinish = "paint" | "metal" | "rubber" | "glass" | "light" | "matte";

export const VEHICLE_SEATS: readonly VehicleSeatId[] = ["driver", "passenger", "passenger2", "passenger3"];
export const PART_SHAPES: readonly PartShape[] = ["box", "cylinder", "wedge", "sphere", "tube", "panel", "profile", "lathe"];
export const PART_FINISHES: readonly PartFinish[] = ["paint", "metal", "rubber", "glass", "light", "matte"];
export const VEHICLE_LIMITS = { parts: 160, wheels: 8, seats: 4, cameras: 6, points: 24, hiddenNodes: 200, tints: 64, bytes: 96 * 1024 } as const;

export interface VehiclePart {
	id: string;
	name?: string;
	shape: PartShape;
	position: Vec3;
	/** Degrees, XYZ order. */
	rotation: Vec3;
	size: Vec3;
	color: string;
	finish: PartFinish;
	/** Also drawn on the other side (x → -x). One part, two sides. */
	mirror?: boolean;
	/** What it moves with. Default: the body. */
	follows?: "body" | "steering";
	/** Outline of `profile` (x, y, extruded along z) and `lathe` (radius, y), from -0.5 to 0.5 of the size. */
	points?: [number, number][];
	/** Rounded edge of a box or profile, metres. */
	bevel?: number;
	/** Pieces edited and picked together. */
	group?: string;
}

export type VehicleLook =
	| { kind: "motorbike" }
	| { kind: "parts"; parts: VehiclePart[] }
	| {
		kind: "glb";
		/** An uploaded model (MODEL asset) or one of the game's own files. Exactly one. */
		assetId?: string;
		path?: string;
		/** Turns the model so that its front is -Z. Degrees. */
		rotation: Vec3;
		scale: number;
		offset: Vec3;
		/** Node references (see `nodeRef`), never bare names: names repeat. */
		hidden: string[];
		/** Material index in the file → colour. */
		tints: Record<string, string>;
	};

export interface VehicleWheel {
	id: string;
	/** Centre with the vehicle parked. */
	position: Vec3;
	radius: number;
	width: number;
	steer: boolean;
	drive: boolean;
	/** Only a handbrake wheel lets go in a drift. */
	handbrake: boolean;
	/** `none`: the look already has a wheel that cannot move, or `node` draws it. */
	style: "road" | "offroad" | "moto" | "none";
	color: string;
	/** Part of the GLB that is this wheel. */
	node?: string;
	/** Draws the arm and the spring that join it to the body, moving with it. */
	arm?: boolean;
}

export interface VehicleHandling {
	/** kg. */
	mass: number;
	/** Metres from the origin. Lower and further forward is calmer. */
	centerOfMass: Vec3;
	/** Metres the wheel can go up from its parked position, and hang below it. */
	bump: number;
	droop: number;
	/** Bounces per second of the body on its springs: 1.2 soft, 3 stiff. Does not depend on the mass. */
	springHz: number;
	/** Share of critical damping (1 never bounces back). */
	compression: number;
	rebound: number;
	/** 0–1: how much an axle fights roll. */
	antiRoll: number;
	/** Tyre grip: 1 is a road tyre, sideways and lengthways. */
	grip: number;
	/** Share of the grip left while sliding. */
	slideGrip: number;
	/** Share of the grip of the handbrake wheels while it is pulled. */
	driftGrip: number;
	/** Degrees at walking pace and at top speed. */
	steerAngle: number;
	steerAngleFast: number;
	/** How fast the wheels turn: 1 lazy, 12 immediate. */
	steerResponse: number;
	/** 0–1: help to keep the nose where it points and land on the wheels. Never holds it upright by force. */
	stability: number;
	/** 0–1: turning in the air. */
	airControl: number;
	/** m/s² lost with no throttle. */
	engineBrake: number;
}

export interface VehicleSeatPlace {
	id: VehicleSeatId;
	/** Where the hips rest. */
	position: Vec3;
	pose: "ride" | "sit";
}

export interface VehicleCamera {
	id: string;
	name: string;
	/** `chase` follows from outside; `mount` is fixed to the vehicle. */
	kind: "chase" | "mount";
	/** chase: x and y of the target above the vehicle, z the distance behind. mount: the eye. */
	position: Vec3;
	/** Degrees, down is negative. */
	pitch: number;
	yaw: number;
	fov: number;
	seat?: VehicleSeatId;
}

export interface VehicleFeel {
	/** 0 calm, 1 lively. What the player turned off in their own settings always wins. */
	camera: number;
	impacts: number;
	dust: boolean;
	sound: "motorbike" | "buggy" | "electric" | "none";
	soundPitch: number;
}

export interface VehicleDefinition {
	v: 1;
	name: string;
	controller: VehicleController;
	profile: VehicleProfileId;
	size: Vec3;
	look: VehicleLook;
	/** Box that touches the world. Wheels are apart. */
	chassis: { center: Vec3; size: Vec3 };
	wheels: VehicleWheel[];
	handling: VehicleHandling;
	/** Empty on a motorcycle: its seats stay in the fields it always had. */
	seats: VehicleSeatPlace[];
	cameras: VehicleCamera[];
	feel: VehicleFeel;
}

/** `drive` are fields the motorcycle already had; `handling` the ones only wheeled vehicles use. */
export type VehicleProfileId = "arcade" | "race" | "offroad" | "drift" | "custom";
export interface VehicleProfile {
	id: Exclude<VehicleProfileId, "custom">;
	name: string;
	hint: string;
	drive: Record<VehicleController, Record<string, number>>;
	handling: Partial<VehicleHandling>;
}

export const DEFAULT_HANDLING: VehicleHandling = {
	mass: 650, centerOfMass: [0, -0.28, 0.05], bump: 0.2, droop: 0.2, springHz: 1.9, compression: 0.45, rebound: 0.6, antiRoll: 0.45,
	grip: 1.15, slideGrip: 0.8, driftGrip: 0.45, steerAngle: 34, steerAngleFast: 9, steerResponse: 7, stability: 0.5, airControl: 0.35, engineBrake: 3,
};

export const VEHICLE_PROFILES: readonly VehicleProfile[] = [
	{ id: "arcade", name: "Arcade", hint: "Fácil, rápido de reacción y muy estable",
		drive: { motorbike: { maxSpeed: 22, acceleration: 9, braking: 18, turnSpeed: 95, driftTurnMultiplier: 1.8, maxLean: 18 }, wheeled: { maxSpeed: 26, acceleration: 10, braking: 18, reverseSpeed: 7 } },
		handling: { springHz: 1.9, compression: 0.45, rebound: 0.6, bump: 0.2, droop: 0.2, antiRoll: 0.5, grip: 1.2, slideGrip: 0.85, driftGrip: 0.5, steerAngle: 34, steerAngleFast: 10, steerResponse: 8, stability: 0.6, airControl: 0.4 } },
	{ id: "race", name: "Carreras", hint: "Más velocidad, dirección precisa y suspensión firme",
		drive: { motorbike: { maxSpeed: 38, acceleration: 14, braking: 26, turnSpeed: 80, driftTurnMultiplier: 1.4, maxLean: 28 }, wheeled: { maxSpeed: 40, acceleration: 14, braking: 26, reverseSpeed: 8 } },
		handling: { springHz: 2.9, compression: 0.55, rebound: 0.75, bump: 0.12, droop: 0.12, antiRoll: 0.8, grip: 1.55, slideGrip: 0.8, driftGrip: 0.5, steerAngle: 28, steerAngleFast: 6, steerResponse: 9, stability: 0.45, airControl: 0.2 } },
	{ id: "offroad", name: "Todoterreno", hint: "Suspensión larga y blanda para pasar por encima de todo",
		drive: { motorbike: { maxSpeed: 20, acceleration: 11, braking: 16, turnSpeed: 105, driftTurnMultiplier: 2, maxLean: 14 }, wheeled: { maxSpeed: 23, acceleration: 11, braking: 15, reverseSpeed: 7 } },
		handling: { springHz: 1.45, compression: 0.38, rebound: 0.55, bump: 0.3, droop: 0.3, antiRoll: 0.25, grip: 1.1, slideGrip: 0.9, driftGrip: 0.55, steerAngle: 36, steerAngleFast: 11, steerResponse: 6, stability: 0.55, airControl: 0.5 } },
	{ id: "drift", name: "Drift", hint: "Se suelta de atrás con Shift y se recupera con el volante",
		drive: { motorbike: { maxSpeed: 26, acceleration: 13, braking: 16, turnSpeed: 110, driftTurnMultiplier: 2.6, maxLean: 24 }, wheeled: { maxSpeed: 30, acceleration: 14, braking: 17, reverseSpeed: 7 } },
		handling: { springHz: 2.3, compression: 0.5, rebound: 0.65, bump: 0.15, droop: 0.15, antiRoll: 0.65, grip: 1.05, slideGrip: 0.7, driftGrip: 0.28, steerAngle: 42, steerAngleFast: 18, steerResponse: 10, stability: 0.3, airControl: 0.3 } },
];

const HANDLING_RANGE: Record<Exclude<keyof VehicleHandling, "centerOfMass">, [number, number]> = {
	mass: [80, 6000], bump: [0.03, 0.8], droop: [0.03, 0.8], springHz: [0.8, 5], compression: [0.1, 1.5], rebound: [0.1, 1.5], antiRoll: [0, 1], grip: [0.2, 3], slideGrip: [0.3, 1], driftGrip: [0.1, 1],
	steerAngle: [8, 60], steerAngleFast: [2, 60], steerResponse: [1, 20], stability: [0, 1], airControl: [0, 1], engineBrake: [0, 15],
};
export const handlingRange = (key: keyof typeof HANDLING_RANGE): readonly [number, number] => HANDLING_RANGE[key];

const num = (value: unknown, fallback: number, min: number, max: number) => {
	const n = typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN;
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const vec = (value: unknown, fallback: Vec3, min: number, max: number): Vec3 => {
	const v = Array.isArray(value) ? value : [];
	return [num(v[0], fallback[0], min, max), num(v[1], fallback[1], min, max), num(v[2], fallback[2], min, max)];
};
const one = <T extends string>(value: unknown, options: readonly T[], fallback: T): T => options.includes(value as T) ? value as T : fallback;
const text = (value: unknown, max: number, fallback = "") => typeof value === "string" ? value.replace(/[\u0000-\u001f]/g, "").slice(0, max) : fallback;
const color = (value: unknown, fallback: string) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
const list = (value: unknown, max: number): any[] => Array.isArray(value) ? value.slice(0, max).filter((v) => v && typeof v === "object") : [];
/** Ids stay as they were; only a missing or repeated one is replaced. */
const ids = (prefix: string) => { const used = new Set<string>(); return (value: unknown) => { let id = text(value, 40) || prefix, n = 2; while (used.has(id)) id = `${prefix}-${n++}`; used.add(id); return id; }; };

/** Files of the game itself. Anything else has to be an uploaded asset: never an address from outside. */
export const isGameModel = (path: unknown): path is string => typeof path === "string" && /^\/assets\/[\w\- ./]+\.glb$/i.test(path) && !path.includes("..");
/** Place in the file's tree plus the name, "0/2/1:Wheel": still found if a name repeats, and noticed if the file changed. */
export const nodeRef = (path: readonly number[], name: string) => `${path.join("/")}:${name.slice(0, 60)}`;

function normalizeLook(raw: any): VehicleLook {
	if (raw?.kind === "parts") {
		const id = ids("pieza");
		return { kind: "parts", parts: list(raw.parts, VEHICLE_LIMITS.parts).map((p): VehiclePart => {
			const points = Array.isArray(p.points) ? p.points.slice(0, VEHICLE_LIMITS.points).filter(Array.isArray).map((q: any): [number, number] => [num(q[0], 0, -1, 1), num(q[1], 0, -1, 1)]) : [];
			return { id: id(p.id), ...(p.name ? { name: text(p.name, 40) } : {}), shape: one(p.shape, PART_SHAPES, "box"), position: vec(p.position, [0, 0, 0], -20, 20), rotation: vec(p.rotation, [0, 0, 0], -360, 360),
				size: vec(p.size, [0.3, 0.3, 0.3], 0.01, 20), color: color(p.color, "#43d9d0"), finish: one(p.finish, PART_FINISHES, "paint"), ...(p.mirror === true ? { mirror: true } : {}),
				...(p.follows === "steering" ? { follows: "steering" as const } : {}), ...(points.length > 2 ? { points } : {}), ...(p.bevel ? { bevel: num(p.bevel, 0, 0, 1) } : {}), ...(p.group ? { group: text(p.group, 40) } : {}) };
		}) };
	}
	if (raw?.kind === "glb") {
		const assetId = text(raw.assetId, 80), path = isGameModel(raw.path) ? raw.path : "";
		if (!assetId && !path) return { kind: "motorbike" };
		const tints: Record<string, string> = {};
		for (const [key, value] of Object.entries(raw.tints ?? {}).slice(0, VEHICLE_LIMITS.tints)) if (/^\d{1,3}$/.test(key) && color(value, "")) tints[key] = color(value, "");
		return { kind: "glb", ...(assetId ? { assetId } : { path }), rotation: vec(raw.rotation, [0, 0, 0], -360, 360), scale: num(raw.scale, 1, 0.0001, 1000), offset: vec(raw.offset, [0, 0, 0], -50, 50),
			hidden: (Array.isArray(raw.hidden) ? raw.hidden : []).slice(0, VEHICLE_LIMITS.hiddenNodes).filter((n: unknown) => typeof n === "string").map((n: string) => n.slice(0, 160)), tints };
	}
	return { kind: "motorbike" };
}

/** Always returns something that can be driven, whatever arrives from a file or another player. Never changes `raw`. */
export function normalizeVehicle(raw: any): VehicleDefinition {
	const controller = one(raw?.controller, ["motorbike", "wheeled"] as const, "motorbike"), wheeled = controller === "wheeled";
	const size = vec(raw?.size, wheeled ? [1.9, 1.5, 3] : [0.85, 1.25, 2.4], 0.2, 20), half = size.map((s) => s / 2) as Vec3;
	const wheelId = ids("rueda"), seen = new Set<VehicleSeatId>(), cameraId = ids("camara");
	let wheels = list(raw?.wheels, VEHICLE_LIMITS.wheels).map((w): VehicleWheel => ({ id: wheelId(w.id), position: vec(w.position, [0, -half[1] + 0.35, 0], -20, 20), radius: num(w.radius, 0.35, 0.08, 3), width: num(w.width, 0.22, 0.03, 3),
		steer: w.steer === true, drive: w.drive === true, handbrake: w.handbrake === true, style: one(w.style, ["road", "offroad", "moto", "none"] as const, "road"), color: color(w.color, "#c9d1d9"), ...(w.node ? { node: text(w.node, 160) } : {}), ...(w.arm === true ? { arm: true } : {}) }));
	// Three wheels are the least that can stand; without them there is nothing to drive.
	if (wheeled && wheels.length < 3) wheels = fourWheels(size);
	if (wheeled && !wheels.some((w) => w.drive)) wheels = wheels.map((w) => ({ ...w, drive: true }));
	const h = raw?.handling ?? {}, handling = { centerOfMass: vec(h.centerOfMass, DEFAULT_HANDLING.centerOfMass, -5, 5) } as VehicleHandling;
	for (const key of Object.keys(HANDLING_RANGE) as (keyof typeof HANDLING_RANGE)[]) handling[key] = num(h[key], DEFAULT_HANDLING[key], ...HANDLING_RANGE[key]);
	handling.steerAngleFast = Math.min(handling.steerAngleFast, handling.steerAngle);
	const seats = list(raw?.seats, VEHICLE_LIMITS.seats).flatMap((s): VehicleSeatPlace[] => {
		if (!VEHICLE_SEATS.includes(s.id) || seen.has(s.id)) return [];
		seen.add(s.id);
		return [{ id: s.id, position: vec(s.position, [0, 0, 0], -20, 20), pose: one(s.pose, ["ride", "sit"] as const, wheeled ? "sit" : "ride") }];
	});
	if ((wheeled || seats.length) && !seen.has("driver")) seats.unshift({ id: "driver", position: [0, -half[1] * 0.2, 0.1], pose: wheeled ? "sit" : "ride" });
	return {
		v: 1, name: text(raw?.name, 60).trim() || (wheeled ? "Buggy" : "Motocicleta"), controller, profile: one(raw?.profile, ["arcade", "race", "offroad", "drift", "custom"] as const, "custom"), size, look: normalizeLook(raw?.look),
		chassis: { center: vec(raw?.chassis?.center, [0, wheeled ? 0.05 : 0, 0], -20, 20), size: vec(raw?.chassis?.size, wheeled ? [size[0] * 0.75, size[1] * 0.5, size[2] * 0.9] : size, 0.1, 20) },
		wheels, handling, seats,
		cameras: list(raw?.cameras, VEHICLE_LIMITS.cameras).map((c): VehicleCamera => ({ id: cameraId(c.id), name: text(c.name, 40) || "Cámara", kind: one(c.kind, ["chase", "mount"] as const, "chase"), position: vec(c.position, [0, 1.2, 6], -30, 30), pitch: num(c.pitch, -8, -89, 89),
			yaw: num(c.yaw, 0, -180, 180), fov: num(c.fov, 70, 30, 110), ...(VEHICLE_SEATS.includes(c.seat) ? { seat: c.seat } : {}) })),
		feel: { camera: num(raw?.feel?.camera, 0.5, 0, 1), impacts: num(raw?.feel?.impacts, 0.5, 0, 1), dust: raw?.feel?.dust !== false, sound: one(raw?.feel?.sound, ["motorbike", "buggy", "electric", "none"] as const, wheeled ? "buggy" : "motorbike"), soundPitch: num(raw?.feel?.soundPitch, 1, 0.5, 2) },
	};
}

/** A first guess from the measures alone, to be corrected by hand. */
export function fourWheels(size: Vec3, radius = Math.min(size[1] * 0.27, size[2] * 0.16)): VehicleWheel[] {
	const width = radius * 0.62, x = size[0] / 2 - width / 2, z = size[2] / 2 - radius * 1.15, y = -size[1] / 2 + radius;
	return ([["del-izq", -x, -z], ["del-der", x, -z], ["tra-izq", -x, z], ["tra-der", x, z]] as const).map(([id, wx, wz], i) => ({ id, position: [wx, y, wz], radius, width, steer: i < 2, drive: i > 1, handbrake: i > 1, style: "road", color: "#c9d1d9" }));
}

/** What a map may not carry. Out-of-range numbers are corrected when read; this only stops what could freeze a player. */
export function vehicleErrors(objects: unknown): string[] {
	const errors: string[] = [];
	if (!Array.isArray(objects)) return errors;
	objects.forEach((object: any, i) => {
		const raw = object?.logicProperties?.vehicle;
		if (raw === undefined) return;
		const path = `objects[${i}].logicProperties.vehicle`;
		if (object.type !== "motorbike") return void errors.push(`${path}: solo se permite en vehículos.`);
		if (!raw || typeof raw !== "object" || Array.isArray(raw)) return void errors.push(`${path}: no es válido.`);
		if (raw.v !== 1) errors.push(`${path}: versión desconocida.`);
		if (JSON.stringify(raw).length > VEHICLE_LIMITS.bytes) errors.push(`${path}: es demasiado grande.`);
		for (const [name, value, max] of [["look.parts", raw.look?.parts, VEHICLE_LIMITS.parts], ["wheels", raw.wheels, VEHICLE_LIMITS.wheels], ["seats", raw.seats, VEHICLE_LIMITS.seats], ["cameras", raw.cameras, VEHICLE_LIMITS.cameras]] as const)
			if (value !== undefined && (!Array.isArray(value) || value.length > max)) errors.push(`${path}.${name}: hasta ${max}.`);
		if (raw.look?.path !== undefined && !isGameModel(raw.look.path)) errors.push(`${path}.look.path: el modelo tiene que ser un recurso del juego o uno subido.`);
	});
	return errors;
}
