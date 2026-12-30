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
import { normalizeVehicleHud, type VehicleHud } from "./vehicleHud.js";
import { cleanGroups, GROUP_LIMIT, type PieceGroup } from "./vehicleGroups.js";
export type Vec3 = [number, number, number];
export type VehicleController = "motorbike" | "wheeled" | "helicopter" | "boat" | "plane" | "tracked" | "hover" | "creature";
/** What each family is called and where it moves. The first two are version 1 of the contract; flying and floating need version 2 tracks version 3 and what floats or walks version 4, so that a game that does not know them says so instead of driving them as a motorcycle. */
export const VEHICLE_FAMILIES: Record<VehicleController, { name: string; noun: string; medium: "land" | "air" | "water"; v: 1 | 2 | 3 | 4 }> = {
	motorbike: { name: "Moto", noun: "la moto", medium: "land", v: 1 }, wheeled: { name: "Con suspensión", noun: "el vehículo", medium: "land", v: 1 },
	helicopter: { name: "Helicóptero", noun: "el helicóptero", medium: "air", v: 2 }, boat: { name: "Lancha", noun: "la lancha", medium: "water", v: 2 }, plane: { name: "Avión", noun: "el avión", medium: "air", v: 2 }, tracked: { name: "Oruga", noun: "el vehículo", medium: "land", v: 3 },
	hover: { name: "Flotante", noun: "el vehículo", medium: "air", v: 4 }, creature: { name: "Criatura", noun: "la montura", medium: "land", v: 4 },
};
export const VEHICLE_CONTROLLERS = Object.keys(VEHICLE_FAMILIES) as VehicleController[];
/** Stands on the ground with springs: wheels or the rollers of a track. */
export const onSprings = (controller: VehicleController) => controller === "wheeled" || controller === "tracked";
export type VehicleSeatId = "driver" | "passenger" | "passenger2" | "passenger3";
export type PartShape = "box" | "cylinder" | "wedge" | "sphere" | "tube" | "panel" | "profile" | "lathe";
export type PartFinish = "paint" | "metal" | "rubber" | "glass" | "light" | "matte";

export const VEHICLE_SEATS: readonly VehicleSeatId[] = ["driver", "passenger", "passenger2", "passenger3"];
export const PART_SHAPES: readonly PartShape[] = ["box", "cylinder", "wedge", "sphere", "tube", "panel", "profile", "lathe"];
export const PART_FINISHES: readonly PartFinish[] = ["paint", "metal", "rubber", "glass", "light", "matte"];
export const VEHICLE_LIMITS = { parts: 240, wheels: 12, seats: 4, cameras: 6, points: 24, hiddenNodes: 200, tints: 64, names: 200, rotors: 4, doors: 4, lights: 6, links: 24, contacts: 6, joints: 32, segments: 24, motions: 12, keys: 24, bytes: 96 * 1024 } as const;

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
	/** What it moves with: the body (default), the steering, or the id of a rotor or a door. */
	follows?: string;
	/** Outline of `profile` (x, y, extruded along z) and `lathe` (radius, y), from -0.5 to 0.5 of the size. */
	points?: [number, number][];
	/** Rounded edge of a box or profile, metres. */
	bevel?: number;
	/** Pieces edited and picked together. */
	group?: string;
	/** A lamp that turns on and off. Without it, a `light` piece is always lit. */
	signal?: VehicleSignal;
}
/** head: with the lights key. tail: with them, and brighter while braking. brake: only braking. turbo: while the boost pushes. */
export type VehicleSignal = "head" | "tail" | "brake" | "turbo" | "high" | "reverse" | "left" | "right" | "cabin" | "nav" | "beacon";
export const VEHICLE_SIGNALS: readonly VehicleSignal[] = ["head", "tail", "brake", "turbo", "high", "reverse", "left", "right", "cabin", "nav", "beacon"];
/** A directed light in vehicle space, separate from the visible lamp. Angles are degrees. */
export interface VehicleLight {
	id: string;
	signal: VehicleSignal;
	position: Vec3;
	yaw: number;
	pitch: number;
	color: string;
	intensity: number;
	range: number;
	angle: number;
}
export const VEHICLE_LINK_SOURCES = ["steering", "throttle", "brake", "handbrake", "speed", "revs", "fuel", "turbo", "durability", "altitude", "heading", "power", "lights", "engine"] as const;
export type VehicleLinkSource = (typeof VEHICLE_LINK_SOURCES)[number];
export interface VehicleLink {
	id: string;
	name?: string;
	node?: string;
	source: VehicleLinkSource;
	motion: "turn" | "slide" | "glow";
	axis: "x" | "y" | "z";
	pivot: Vec3;
	from: number;
	to: number;
	min?: number;
	max?: number;
	/** What clicking it from the driver's seat does. Without it, it only shows. */
	use?: VehicleUse;
}
/** The same actions their keys already do, with the same permissions. */
export const VEHICLE_USES = ["lights", "high", "hazard", "engine", "horn", "parking", "door"] as const;
export type VehicleUse = (typeof VEHICLE_USES)[number];
/** Something that opens around a hinge. Its pieces name it in `follows`; in an imported model it is `node`. */
export interface VehicleDoor {
	id: string;
	name?: string;
	/** Where it is hinged, and around which axis. */
	hinge: Vec3;
	axis: "x" | "y" | "z";
	/** Degrees open. The sign is the side it opens to. */
	angle: number;
	node?: string;
	/** Opens while whoever sits here gets on or off. Without a seat it opens for anyone. */
	seat?: VehicleSeatId;
}

export type VehicleLook =
	| { kind: "motorbike" }
	| { kind: "parts"; parts: VehiclePart[]; /** How the pieces are kept together in the Studio. The vehicle looks and drives the same without them. */ groups?: PieceGroup[] }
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
		/** Node reference → the name its creator gave it. The reference never changes. */
		names?: Record<string, string>;
		/** Node reference → the lamp it is. */
		signals?: Record<string, VehicleSignal>;
		/** Node reference of the steering wheel or handlebar, which turns with the steering. */
		steering?: string;
	};

export type VehicleSuspension = Partial<Pick<VehicleHandling, "springHz" | "bump" | "droop" | "compression" | "rebound">>;
export interface VehicleWheel {
	suspension?: VehicleSuspension;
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
	/** The mass is felt in the engine, the brakes and the steering, against what a vehicle of this size weighs. Without it, as always, only in hits. */
	weight?: true;
}

/** ride: astride. The rest are what they say. What a pose does not reach is corrected with `body`. */
export const SEAT_POSES = ["ride", "sit", "stand", "crouch", "recline", "hang"] as const;
export type SeatPose = (typeof SEAT_POSES)[number];
/** Corrections to the pose of whoever sits here. Each one is on its own; without any, the pose as always. Sides are the rider's own. */
export interface SeatBody {
	/** Size of the rider while on it: 1 is their own. */
	scale?: number;
	/** Degrees the torso leans: forward is positive. */
	lean?: number;
	/** Degrees the head looks down (positive) or up. */
	head?: number;
	/** Where each hand and foot rests, in the vehicle's space. */
	handL?: Vec3;
	handR?: Vec3;
	footL?: Vec3;
	footR?: Vec3;
	/** The hands go around with the steering, about this point. */
	grip?: Vec3;
}
/** What the body does on its own with what the vehicle does: leans in curves, gives way when it speeds up or brakes, absorbs bumps, goes with the steps of a creature, keeps its balance, looks where it turns, breathes, and works with the controls. */
export const SEAT_REACTIONS = ["lean", "push", "bumps", "gait", "balance", "look", "breath", "work"] as const;
export type SeatReaction = (typeof SEAT_REACTIONS)[number];
/** How much of each: 1 is normal, up to 1.5. One that is missing does nothing. Only seen: it never moves the vehicle. */
export type SeatLife = Partial<Record<SeatReaction, number>> & { /** All of it stopped, without losing the amounts. */ off?: true };
export interface VehicleSeatPlace {
	id: VehicleSeatId;
	/** Where the hips rest. */
	position: Vec3;
	pose: SeatPose;
	body?: SeatBody;
	/** An explicit choice for a passenger travelling inside an opaque body. */
	hidden?: true;
	/** Apart from `body`, which is where things are: changing the posture or going back to the plain one keeps it. Without it, still as always. */
	life?: SeatLife;
	/** It moves with this piece: the id of a door, a rotor, a link, a joint or a segment, or "node:" and a node reference. Without it, with the body. */
	anchor?: string;
	/** Degrees it is turned, for passengers. Default: looks ahead. */
	yaw?: number;
	/** Where they step out, before looking for any free place around. */
	exit?: Vec3;
	/** Where one has to stand to get on. Without it, anywhere next to the vehicle. */
	entry?: Vec3;
}

/** Something that spins with the engine: a main rotor (y), a tail rotor (x) or a propeller (z). */
export interface VehicleRotor {
	id: string;
	axis: "x" | "y" | "z";
	position: Vec3;
	radius: number;
	/** Turns per second at full speed. Only what is seen. */
	speed: number;
	/** Turns the other way. */
	reverse?: true;
	/** Part of the GLB that spins. In a vehicle made of pieces, they name the rotor in `follows`. */
	node?: string;
}

/** What only aircraft and boats use. Top speed, acceleration and fuel stay in the fields every vehicle has. */
export type VehicleCraft =
	| { kind: "rotor"; /** m/s going up. */ climb: number; /** Degrees it leans to move. */ tilt: number; /** Degrees per second. */ turn: number; /** 1 lazy, 10 immediate. */ response: number }
	| { kind: "hull"; /** Metres of hull under the water at rest. */ draft: number; /** Degrees the engine turns. */ turn: number; /** 0–1: how much the hull refuses to slide sideways. */ keel: number; /** 0–1: how much it lifts the bow with speed. */ trim: number; /** Where the engine pushes. Out of the water it does nothing. */ propeller: Vec3 }
	| { kind: "wing"; /** m/s under which the wings stop holding it. */ stall: number; /** Degrees per second of each control. */ pitch: number; roll: number; yaw: number }
	| { kind: "hover"; /** Metres it floats over what is below. */ height: number; /** m/s going up. 0 never leaves the ground: it only floats over it. */ climb: number; /** Degrees it leans to move. */ tilt: number; /** Degrees per second. */ turn: number; /** 1 lazy, 10 immediate. */ response: number; /** m/s² lost when coasting; absent keeps the old brake. */ coast?: number }
	| { kind: "legs"; /** Degrees per second. */ turn: number; /** 1 lazy, 10 immediate. */ response: number; /** Metres of step it climbs without jumping. */ step: number; /** m/s it leaves the ground with. 0 does not jump. */ jump: number; coast?: number };

/** Part of a look that is posed by hand: a leg, a wing, a jaw. Its pieces name it in `follows`; in an imported model it is `node`, which may be a bone. */
export interface VehicleJoint {
	id: string;
	name?: string;
	node?: string;
	/** What it turns around. */
	pivot: Vec3;
	/** Where it touches or holds: a hoof, a claw. It is what one takes to pose it. Without it, its far end. */
	tip?: Vec3;
	/** Joint it hangs from. */
	parent?: string;
}
/** A body in a row behind the front: each segment goes where the front went, so there is nothing to simulate or to send. Pieces name the segment in `follows`; in an imported model it is `node`. */
export interface VehicleChain {
	/** From front to back. `at` is where it joins the one before, metres behind the origin (+z), parked in a line. */
	segments: { id: string; name?: string; node?: string; at: number }[];
	/** Metres and turns: how much it sways sideways while moving. Only seen. */
	sway: number;
	wave: number;
}
/** When a motion plays. `parked` is with nobody on it; `always`, under any other. */
export const MOTION_STATES = ["always", "parked", "idle", "walk", "run", "jump", "fly", "glide", "land"] as const;
export type MotionState = (typeof MOTION_STATES)[number];
export const MOTION_STYLES = ["smooth", "cartoon", "elastic", "heavy", "stopmotion"] as const;
export type MotionStyle = (typeof MOTION_STYLES)[number];
/** Degrees and metres from how the joint is at rest. */
export interface MotionPose { r?: Vec3; p?: Vec3 }
export interface MotionKey { t: number; joints: Record<string, MotionPose> }
/** Only what is seen: it never moves the vehicle, and without any it drives the same. */
export interface VehicleMotion {
	id: string;
	name?: string;
	when: MotionState;
	/** 0.1 to 5 times. */
	speed: number;
	/** It goes faster with the vehicle: feet that do not slide. */
	pace?: true;
	/** Natural gait speed in metres per second. */
	stride?: number;
	/** Plays once and stays at the end. */
	once?: true;
	play:
		| { kind: "clip"; /** Name of the animation in the file, and its place if the name repeats. */ clip: string; index?: number }
		| { kind: "poses"; /** Seconds. */ duration: number; style: MotionStyle; keys: MotionKey[] }
		/** Ripples the pieces of a joint, or everything, like cloth. Metres high and metres long. */
		| { kind: "wave"; joint?: string; height: number; length: number };
}

/** Two belts, one on each side. Its wheels are the rollers they turn around: each side pushes on its own, and the difference turns the vehicle. */
export interface VehicleTracks {
	/** Metres. */
	width: number;
	/** Degrees per second at full speed and standing still. */
	turn: number;
	pivot: number;
	color: string;
	/** `none`: the look already has them, and they do not move. */
	style: "link" | "none";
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

export const VEHICLE_SOUNDS = ["motorbike", "buggy", "electric", "none", "car", "helicopter", "boat", "plane", "heavy", "magic", "creature"] as const;
export type VehicleSound = (typeof VEHICLE_SOUNDS)[number];
export interface VehicleFeel {
	/** 0 calm, 1 lively. What the player turned off in their own settings always wins. */
	camera: number;
	impacts: number;
	dust: boolean;
	sound: VehicleSound;
	soundPitch: number;
	/** Without it, the horn of its family. Helicopters and planes have none. */
	horn?: "none";
}
/** What one has to do besides getting on, driving and getting off. Each is on its own, and without any it is as always. */
export interface VehicleOperation {
	/** Started and stopped with its key. */
	engine?: "manual";
	parkingBrake?: true;
	/** The door of the seat is opened first, then one gets on. */
	doors?: "manual";
	/** Nobody gets off while it moves. */
	exitStopped?: true;
}

/** Moments of a vehicle that the logic of a map can be told about. */
export const VEHICLE_EVENTS = ["mount", "dismount", "seat", "engineOn", "engineOff", "turbo", "lightsOn", "doorOpen", "damaged", "repaired", "destroyed", "empty", "recovered"] as const;
export type VehicleEvent = (typeof VEHICLE_EVENTS)[number];
export interface VehicleLife { /** 0 to 1. */ amount: number; /** 1 is what its size asks for. */ pace: number }
export interface VehicleDefinition {
	v: 1 | 2 | 3 | 4;
	name: string;
	controller: VehicleController;
	profile: VehicleProfileId;
	size: Vec3;
	look: VehicleLook;
	/** Box that touches the world. Wheels are apart. */
	chassis: { center: Vec3; size: Vec3 };
	/** Extra boxes (wings, tail) that only touch walls and ground: no mass, inertia or air. Without it, as always, only the chassis. */
	contacts?: { center: Vec3; size: Vec3 }[];
	wheels: VehicleWheel[];
	handling: VehicleHandling;
	/** Empty on a motorcycle: its seats stay in the fields it always had. */
	seats: VehicleSeatPlace[];
	cameras: VehicleCamera[];
	feel: VehicleFeel;
	hud?: VehicleHud;
	/** Only in what does not roll. */
	craft?: VehicleCraft;
	rotors?: VehicleRotor[];
	doors?: VehicleDoor[];
	lights?: VehicleLight[];
	links?: VehicleLink[];
	joints?: VehicleJoint[];
	chain?: VehicleChain;
	motions?: VehicleMotion[];
	/** Breath, steps and weight for a creature whose file moves nothing. Absent, it stays as rigid as its file. */
	life?: VehicleLife;
	operation?: VehicleOperation;
	/** Signal to send to the map at each moment. */
	events?: Partial<Record<VehicleEvent, string>>;
	/** Only in tracked vehicles. */
	tracks?: VehicleTracks;
}

/** `drive` are fields the motorcycle already had; `handling` the ones only wheeled vehicles use. */
export type VehicleProfileId = "arcade" | "race" | "offroad" | "drift" | "heavy" | "bike-sport" | "bike-urban" | "bike-heavy" | "bike-field" | "bike-future" | "car-sport" | "car-street" | "car-truck" | "hover-board" | "hover-platform" | "hover-ship" | "custom";
export interface VehicleProfile {
	id: Exclude<VehicleProfileId, "custom">;
	name: string;
	hint: string;
	drive: Record<"motorbike" | "wheeled", Record<string, number>>;
	handling: Partial<VehicleHandling>;
}
/** The same for one family: what a profile writes, and where. */
export interface FamilyProfile { id: Exclude<VehicleProfileId, "custom">; name: string; hint: string; drive: Record<string, number>; handling: Partial<VehicleHandling>; craft?: Partial<VehicleCraft>; tracks?: Partial<VehicleTracks> }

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

const CRAFT_PROFILES: Record<"helicopter" | "boat" | "plane" | "hover" | "creature", readonly FamilyProfile[]> = {
	helicopter: [
		{ id: "arcade", name: "Fácil", hint: "Se queda quieto en el aire al soltar los controles", drive: { maxSpeed: 26, acceleration: 9, braking: 9, reverseSpeed: 10 }, handling: { stability: 0.9 }, craft: { climb: 7, tilt: 18, turn: 75, response: 5 } },
		{ id: "race", name: "Ágil", hint: "Más rápido e inclinado; frena si lo pedís", drive: { maxSpeed: 42, acceleration: 14, braking: 10, reverseSpeed: 14 }, handling: { stability: 0.45 }, craft: { climb: 11, tilt: 30, turn: 110, response: 7 } },
		{ id: "heavy", name: "Carga", hint: "Pesado y tranquilo, tarda en arrancar y en parar", drive: { maxSpeed: 20, acceleration: 5, braking: 5, reverseSpeed: 6 }, handling: { stability: 0.8 }, craft: { climb: 4.5, tilt: 12, turn: 45, response: 2.5 } },
	],
	boat: [
		{ id: "arcade", name: "Fácil", hint: "Dobla sin irse de costado y frena pronto", drive: { maxSpeed: 20, acceleration: 7, braking: 8, reverseSpeed: 5 }, handling: { stability: 0.7 }, craft: { turn: 28, keel: 0.75, trim: 0.45 } },
		{ id: "race", name: "Lancha rápida", hint: "Levanta la proa, salta las olas de otros y derrapa un poco", drive: { maxSpeed: 32, acceleration: 11, braking: 8, reverseSpeed: 6 }, handling: { stability: 0.45 }, craft: { turn: 24, keel: 0.5, trim: 0.8 } },
		{ id: "heavy", name: "Paseo", hint: "Lenta y muy estable, para llevar gente", drive: { maxSpeed: 12, acceleration: 3.5, braking: 4, reverseSpeed: 3 }, handling: { stability: 0.95 }, craft: { turn: 32, keel: 0.9, trim: 0.15 } },
	],
	plane: [
		{ id: "arcade", name: "Fácil", hint: "Se endereza solo y despega en pocos metros", drive: { maxSpeed: 42, acceleration: 11, braking: 14, reverseSpeed: 0 }, handling: { stability: 0.85 }, craft: { stall: 14, pitch: 55, roll: 95, yaw: 30 } },
		{ id: "race", name: "Acrobático", hint: "Rápido y obediente, sin ayuda para enderezarse", drive: { maxSpeed: 58, acceleration: 15, braking: 14, reverseSpeed: 0 }, handling: { stability: 0.25 }, craft: { stall: 17, pitch: 85, roll: 170, yaw: 40 } },
		{ id: "heavy", name: "Planeador", hint: "Lento y suave: necesita más pista y avisa antes de caer", drive: { maxSpeed: 32, acceleration: 7, braking: 10, reverseSpeed: 0 }, handling: { stability: 0.9 }, craft: { stall: 11, pitch: 38, roll: 60, yaw: 24 } },
	],
	hover: [
		{ id: "arcade", name: "Alfombra", hint: "Flota, sube cuando querés y planea un poco al soltar", drive: { maxSpeed: 20, acceleration: 9, braking: 10, reverseSpeed: 7 }, handling: { stability: 0.9 }, craft: { height: 0.6, climb: 6, tilt: 12, turn: 95, response: 5, coast: 4 } },
		{ id: "race", name: "Veloz", hint: "Rápido y muy inclinado, sigue de largo si no frenás", drive: { maxSpeed: 38, acceleration: 15, braking: 13, reverseSpeed: 9 }, handling: { stability: 0.5 }, craft: { height: 0.5, climb: 10, tilt: 26, turn: 130, response: 7 } },
		{ id: "heavy", name: "Al ras", hint: "Se desliza sobre el suelo sin despegar", drive: { maxSpeed: 16, acceleration: 7, braking: 8, reverseSpeed: 6 }, handling: { stability: 0.95 }, craft: { height: 0.35, climb: 0, tilt: 8, turn: 110, response: 6 } },
		{ id: "hover-board", name: "Tabla", hint: "Ágil y pegada al suelo", drive: { maxSpeed: 24, acceleration: 13, braking: 12, reverseSpeed: 6 }, handling: { stability: 0.95 }, craft: { height: 0.35, climb: 0, tilt: 8, turn: 150, response: 8, coast: 5 } },
		{ id: "hover-platform", name: "Plataforma", hint: "Lenta y suave, sigue de largo", drive: { maxSpeed: 15, acceleration: 5, braking: 8, reverseSpeed: 4 }, handling: { stability: 0.95 }, craft: { height: 0.7, climb: 4, tilt: 8, turn: 65, response: 3, coast: 1 } },
		{ id: "hover-ship", name: "Nave", hint: "Rápida y muy inclinada", drive: { maxSpeed: 38, acceleration: 15, braking: 13, reverseSpeed: 9 }, handling: { stability: 0.5 }, craft: { height: 0.5, climb: 10, tilt: 26, turn: 130, response: 7, coast: 3 } },
	],
	creature: [
		{ id: "arcade", name: "Montura", hint: "Trota, dobla en poco lugar y salta cercos", drive: { maxSpeed: 13, acceleration: 7, braking: 14, reverseSpeed: 2.5 }, handling: { stability: 0.9 }, craft: { turn: 130, response: 6, step: 0.45, jump: 6.5, coast: 3 } },
		{ id: "race", name: "Galope", hint: "Muy rápida; a toda carrera dobla más abierto", drive: { maxSpeed: 21, acceleration: 10, braking: 15, reverseSpeed: 2.5 }, handling: { stability: 0.8 }, craft: { turn: 110, response: 7, step: 0.45, jump: 7.5, coast: 4 } },
		{ id: "heavy", name: "Gigante", hint: "Lenta y pesada, pasa por encima de casi todo", drive: { maxSpeed: 7, acceleration: 3.5, braking: 8, reverseSpeed: 1.5 }, handling: { stability: 1 }, craft: { turn: 60, response: 3, step: 0.9, jump: 0, coast: 3 } },
	],
};
const TRACK_PROFILES: readonly FamilyProfile[] = [
	{ id: "arcade", name: "Fácil", hint: "Gira en el lugar y sube casi cualquier cosa", drive: { maxSpeed: 12, acceleration: 6, braking: 14, reverseSpeed: 7 }, handling: { springHz: 2.2, compression: 0.7, rebound: 0.8, bump: 0.14, droop: 0.1, antiRoll: 0.4, grip: 1.3, slideGrip: 0.9, steerResponse: 5, stability: 0.6, airControl: 0.1, engineBrake: 6 }, tracks: { turn: 45, pivot: 75 } },
	{ id: "race", name: "Ligero", hint: "Rápido de reacción, se cruza un poco al girar", drive: { maxSpeed: 19, acceleration: 9, braking: 16, reverseSpeed: 9 }, handling: { springHz: 2, compression: 0.55, rebound: 0.7, bump: 0.18, droop: 0.14, antiRoll: 0.35, grip: 1.05, slideGrip: 0.8, steerResponse: 8, stability: 0.5, airControl: 0.2, engineBrake: 5 }, tracks: { turn: 60, pivot: 110 } },
	{ id: "heavy", name: "Pesado", hint: "Lento, firme y difícil de mover", drive: { maxSpeed: 7, acceleration: 3, braking: 10, reverseSpeed: 4 }, handling: { springHz: 2.4, compression: 0.85, rebound: 0.95, bump: 0.12, droop: 0.08, antiRoll: 0.5, grip: 1.5, slideGrip: 0.95, steerResponse: 2.5, stability: 0.7, airControl: 0, engineBrake: 8 }, tracks: { turn: 28, pivot: 42 } },
];
const LAND = Object.fromEntries((["motorbike", "wheeled"] as const).map((c) => [c, VEHICLE_PROFILES.map((p): FamilyProfile => ({ id: p.id, name: p.name, hint: p.hint, drive: p.drive[c], handling: c === "wheeled" ? p.handling : {} }))])) as Record<"motorbike" | "wheeled", FamilyProfile[]>;
LAND.motorbike.push(
	{ id: "bike-sport", name: "Deportiva", hint: "Rápida y precisa en curvas", drive: { maxSpeed: 38, acceleration: 14, braking: 26, turnSpeed: 80, driftTurnMultiplier: 1.4, maxLean: 28 }, handling: {} },
	{ id: "bike-urban", name: "Urbana", hint: "Liviana y fácil de girar", drive: { maxSpeed: 22, acceleration: 9, braking: 18, turnSpeed: 110, driftTurnMultiplier: 1.8, maxLean: 18 }, handling: {} },
	{ id: "bike-heavy", name: "Pesada", hint: "Suave y lenta para doblar", drive: { maxSpeed: 26, acceleration: 6, braking: 15, turnSpeed: 60, driftTurnMultiplier: 1.3, maxLean: 12 }, handling: {} },
	{ id: "bike-field", name: "Campo", hint: "Sale fuerte y gira firme fuera del camino", drive: { maxSpeed: 16, acceleration: 14, braking: 12, turnSpeed: 75, driftTurnMultiplier: 2, maxLean: 10 }, handling: {} },
	{ id: "bike-future", name: "Futurista", hint: "Sale fuerte y gira con agilidad", drive: { maxSpeed: 32, acceleration: 18, braking: 23, turnSpeed: 125, driftTurnMultiplier: 2.3, maxLean: 25 }, handling: {} },
);
LAND.wheeled.push(
	{ id: "car-sport", name: "Deportivo", hint: "Veloz y firme en curvas", drive: { maxSpeed: 40, acceleration: 14, braking: 26, reverseSpeed: 8 }, handling: VEHICLE_PROFILES[1]!.handling },
	{ id: "car-street", name: "Calle", hint: "Equilibrado y fácil de llevar", drive: { maxSpeed: 26, acceleration: 10, braking: 18, reverseSpeed: 7 }, handling: VEHICLE_PROFILES[0]!.handling },
	{ id: "car-truck", name: "Camión pesado", hint: "Lento para arrancar y girar", drive: { maxSpeed: 18, acceleration: 5, braking: 12, reverseSpeed: 5 }, handling: { ...VEHICLE_PROFILES[0]!.handling, steerAngle: 24, steerAngleFast: 6, steerResponse: 4 } },
);
export const familyProfiles = (controller: VehicleController): readonly FamilyProfile[] => controller === "motorbike" || controller === "wheeled" ? LAND[controller] : controller === "tracked" ? TRACK_PROFILES : CRAFT_PROFILES[controller];

const HANDLING_RANGE: Record<Exclude<keyof VehicleHandling, "centerOfMass" | "weight">, [number, number]> = {
	mass: [80, 6000], bump: [0.03, 0.8], droop: [0.03, 0.8], springHz: [0.8, 5], compression: [0.1, 1.5], rebound: [0.1, 1.5], antiRoll: [0, 1], grip: [0.2, 3], slideGrip: [0.3, 1], driftGrip: [0.1, 1],
	steerAngle: [8, 60], steerAngleFast: [2, 60], steerResponse: [1, 20], stability: [0, 1], airControl: [0, 1], engineBrake: [0, 15],
};
const CRAFT_RANGE = {
	rotor: { climb: [1, 25], tilt: [5, 45], turn: [15, 220], response: [1, 10] }, hull: { draft: [0.05, 2], turn: [5, 50], keel: [0, 1], trim: [0, 1] }, wing: { stall: [6, 40], pitch: [15, 180], roll: [20, 300], yaw: [5, 90] },
	hover: { height: [0.1, 6], climb: [0, 25], tilt: [0, 45], turn: [15, 220], response: [1, 10] }, legs: { turn: [20, 300], response: [1, 10], step: [0.05, 2], jump: [0, 14] },
} as const;
const CRAFT_DEFAULT = { rotor: { climb: 7, tilt: 18, turn: 75, response: 5 }, hull: { draft: 0.35, turn: 28, keel: 0.7, trim: 0.45 }, wing: { stall: 14, pitch: 55, roll: 95, yaw: 30 }, hover: { height: 0.6, climb: 6, tilt: 12, turn: 95, response: 5 }, legs: { turn: 130, response: 6, step: 0.45, jump: 6.5 } } as const;
export const craftRange = (kind: VehicleCraft["kind"], key: string): readonly [number, number] => (CRAFT_RANGE[kind] as any)[key];
export const TRACK_RANGE = { width: [0.1, 2], turn: [8, 120], pivot: [0, 180] } as const;
export const CRAFT_KIND = { helicopter: "rotor", boat: "hull", plane: "wing", hover: "hover", creature: "legs" } as const;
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
const ids = (prefix: string, reserved: readonly string[] = []) => { const used = new Set<string>(["__proto__", ...reserved]); return (value: unknown) => { let id = text(value, 40) || prefix, n = 2; while (used.has(id)) id = `${prefix}-${n++}`; used.add(id); return id; }; };

/** Files of the game itself. Anything else has to be an uploaded asset: never an address from outside. */
export const isGameModel = (path: unknown): path is string => typeof path === "string" && /^\/assets\/[\w\- ./]+\.glb$/i.test(path) && !path.includes("..");
/** Place in the file's tree plus the name, "0/2/1:Wheel": still found if a name repeats, and noticed if the file changed. */
export const nodeRef = (path: readonly number[], name: string) => `${path.join("/")}:${name.slice(0, 60)}`;

/** Whether this game knows how to move it. What it does not know is shown where it is and never driven: it is not turned into something else. */
export function isSupportedVehicle(raw: any): boolean {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
	const { v = 1, controller = "motorbike" } = raw;
	// Exact: a family written by a later version may mean something else.
	return VEHICLE_CONTROLLERS.includes(controller) && VEHICLE_FAMILIES[controller as VehicleController].v === v;
}

function normalizeLook(raw: any, moving: ReadonlySet<string>): VehicleLook {
	if (raw?.kind === "parts") {
		const id = ids("pieza");
		const parts = list(raw.parts, VEHICLE_LIMITS.parts).map((p): VehiclePart => {
			const points = Array.isArray(p.points) ? p.points.slice(0, VEHICLE_LIMITS.points).filter(Array.isArray).map((q: any): [number, number] => [num(q[0], 0, -1, 1), num(q[1], 0, -1, 1)]) : [];
			return { id: id(p.id), ...(p.name ? { name: text(p.name, 40) } : {}), shape: one(p.shape, PART_SHAPES, "box"), position: vec(p.position, [0, 0, 0], -60, 60), rotation: vec(p.rotation, [0, 0, 0], -360, 360),
				size: vec(p.size, [0.3, 0.3, 0.3], 0.01, 20), color: color(p.color, "#43d9d0"), finish: one(p.finish, PART_FINISHES, "paint"), ...(p.mirror === true ? { mirror: true } : {}),
				...(p.follows === "steering" || moving.has(p.follows) ? { follows: p.follows as string } : {}), ...(points.length > 2 ? { points } : {}), ...(p.bevel ? { bevel: num(p.bevel, 0, 0, 1) } : {}), ...(p.group ? { group: text(p.group, 40) } : {}), ...(VEHICLE_SIGNALS.includes(p.signal) ? { signal: p.signal as VehicleSignal } : {}) };
		}), groups = cleanGroups(raw.groups, parts);
		return { kind: "parts", parts, ...(groups.length ? { groups } : {}) };
	}
	if (raw?.kind === "glb") {
		const assetId = text(raw.assetId, 80), path = isGameModel(raw.path) ? raw.path : "";
		if (!assetId && !path) return { kind: "motorbike" };
		const tints: Record<string, string> = {};
		for (const [key, value] of Object.entries(raw.tints ?? {}).slice(0, VEHICLE_LIMITS.tints)) if (/^\d{1,3}$/.test(key) && color(value, "")) tints[key] = color(value, "");
		const names: Record<string, string> = {};
		for (const [key, value] of Object.entries(raw.names ?? {}).slice(0, VEHICLE_LIMITS.names)) if (key.length <= 160 && text(value, 60).trim()) names[key] = text(value, 60).trim();
		const signals: Record<string, VehicleSignal> = {};
		for (const [key, value] of Object.entries(raw.signals ?? {}).slice(0, VEHICLE_LIMITS.names)) if (key.length <= 160 && VEHICLE_SIGNALS.includes(value as VehicleSignal)) signals[key] = value as VehicleSignal;
		return { kind: "glb", ...(assetId ? { assetId } : { path }), rotation: vec(raw.rotation, [0, 0, 0], -360, 360), scale: num(raw.scale, 1, 0.000001, 1000), offset: vec(raw.offset, [0, 0, 0], -50, 50),
			hidden: (Array.isArray(raw.hidden) ? raw.hidden : []).slice(0, VEHICLE_LIMITS.hiddenNodes).filter((n: unknown) => typeof n === "string").map((n: string) => n.slice(0, 160)), tints, ...(Object.keys(names).length ? { names } : {}), ...(Object.keys(signals).length ? { signals } : {}), ...(typeof raw.steering === "string" && raw.steering ? { steering: raw.steering.slice(0, 160) } : {}) };
	}
	return { kind: "motorbike" };
}

const anchorOf = (value: unknown) => text(value, 165);
function seatBody(raw: any): { body?: SeatBody } {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
	const body: SeatBody = {}, real = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
	if (real(raw.scale)) body.scale = num(raw.scale, 1, 0.3, 2);
	if (real(raw.lean)) body.lean = num(raw.lean, 0, -90, 90);
	if (real(raw.head)) body.head = num(raw.head, 0, -70, 70);
	for (const key of ["handL", "handR", "footL", "footR", "grip"] as const) if (Array.isArray(raw[key]) && raw[key].length === 3 && raw[key].every(real)) body[key] = vec(raw[key], [0, 0, 0], -20, 20);
	return Object.keys(body).length ? { body } : {};
}
function seatLife(raw: any): { life?: SeatLife } {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
	const life: SeatLife = {};
	for (const key of SEAT_REACTIONS) if (typeof raw[key] === "number" && Number.isFinite(raw[key])) life[key] = num(raw[key], 0, 0, 1.5);
	return Object.keys(life).length ? { life: { ...life, ...(raw.off === true ? { off: true as const } : {}) } } : {};
}
function motionPlay(raw: any, joints: readonly VehicleJoint[]): VehicleMotion["play"] | null {
	if (raw?.kind === "clip") { const clip = text(raw.clip, 120); return clip ? { kind: "clip", clip, ...(Number.isInteger(raw.index) && raw.index >= 0 && raw.index < 1000 ? { index: raw.index } : {}) } : null; }
	if (raw?.kind === "wave") return { kind: "wave", ...(joints.some((j) => j.id === raw.joint) ? { joint: raw.joint as string } : {}), height: num(raw.height, 0.08, 0, 2), length: num(raw.length, 1, 0.1, 20) };
	if (raw?.kind !== "poses") return null;
	const duration = num(raw.duration, 1, 0.1, 30);
	const keys = list(raw.keys, VEHICLE_LIMITS.keys).map((k): MotionKey => {
		const out: Record<string, MotionPose> = {};
		for (const { id } of joints) { const p = Object.prototype.hasOwnProperty.call(k.joints ?? {}, id) ? k.joints[id] : null; if (p && typeof p === "object") out[id] = { ...(Array.isArray(p.r) ? { r: vec(p.r, [0, 0, 0], -720, 720) } : {}), ...(Array.isArray(p.p) ? { p: vec(p.p, [0, 0, 0], -10, 10) } : {}) }; }
		return { t: num(k.t, 0, 0, duration), joints: out };
	}).sort((a, b) => a.t - b.t);
	return keys.length ? { kind: "poses", duration, style: one(raw.style, MOTION_STYLES, "smooth"), keys } : null;
}

/** Always returns something that can be driven, whatever arrives from a file or another player. Never changes `raw`. */
export function normalizeVehicle(raw: any): VehicleDefinition {
	const controller = one(raw?.controller, VEHICLE_CONTROLLERS, "motorbike"), wheeled = controller !== "motorbike", kind = (CRAFT_KIND as Record<string, VehicleCraft["kind"] | undefined>)[controller];
	const size = vec(raw?.size, wheeled ? [1.9, 1.5, 3] : [0.85, 1.25, 2.4], 0.2, 20), half = size.map((s) => s / 2) as Vec3;
	const wheelId = ids("rueda"), seen = new Set<VehicleSeatId>(), cameraId = ids("camara");
	let wheels = list(raw?.wheels, VEHICLE_LIMITS.wheels).map((w): VehicleWheel => ({ id: wheelId(w.id), position: vec(w.position, [0, -half[1] + 0.35, 0], -20, 20), radius: num(w.radius, 0.35, 0.08, 3), width: num(w.width, 0.22, 0.03, 3),
		steer: w.steer === true, drive: w.drive === true, handbrake: w.handbrake === true, style: one(w.style, ["road", "offroad", "moto", "none"] as const, "road"), color: color(w.color, "#c9d1d9"), ...(w.node ? { node: text(w.node, 160) } : {}), ...(w.arm === true ? { arm: true } : {}), ...(w.suspension && typeof w.suspension === "object" && !Array.isArray(w.suspension) ? { suspension: Object.fromEntries((["springHz", "bump", "droop", "compression", "rebound"] as const).filter((key) => typeof w.suspension[key] === "number" && Number.isFinite(w.suspension[key])).map((key) => [key, num(w.suspension[key], DEFAULT_HANDLING[key], ...HANDLING_RANGE[key])])) } : {}) }));
	// A definition that says nothing about wheels gets four. One that names fewer than it needs keeps them: `vehicleBlockers` says what is missing.
	if (controller === "wheeled" && !Array.isArray(raw?.wheels)) wheels = fourWheels(size);
	if (controller === "tracked" && !Array.isArray(raw?.wheels)) wheels = trackRollers(size);
	if (controller === "tracked") wheels = wheels.map((w) => ({ ...w, drive: true, steer: false, handbrake: true }));
	if (controller === "wheeled" && !wheels.some((w) => w.drive)) wheels = wheels.map((w) => ({ ...w, drive: true }));
	const h = raw?.handling ?? {}, handling = { centerOfMass: vec(h.centerOfMass, DEFAULT_HANDLING.centerOfMass, -5, 5) } as VehicleHandling;
	for (const key of Object.keys(HANDLING_RANGE) as (keyof typeof HANDLING_RANGE)[]) handling[key] = num(h[key], DEFAULT_HANDLING[key], ...HANDLING_RANGE[key]);
	if (h.weight === true) handling.weight = true;
	handling.steerAngleFast = Math.min(handling.steerAngleFast, handling.steerAngle);
	const seats = list(raw?.seats, VEHICLE_LIMITS.seats).flatMap((s): VehicleSeatPlace[] => {
		if (!VEHICLE_SEATS.includes(s.id) || seen.has(s.id)) return [];
		seen.add(s.id);
		return [{ id: s.id, position: vec(s.position, [0, 0, 0], -20, 20), pose: one(s.pose, SEAT_POSES, wheeled ? "sit" : "ride"), ...seatBody(s.body), ...seatLife(s.life), ...(s.hidden === true ? { hidden: true as const } : {}), ...(anchorOf(s.anchor) ? { anchor: anchorOf(s.anchor) } : {}), ...(s.yaw && s.id !== "driver" ? { yaw: num(s.yaw, 0, -180, 180) } : {}), ...(Array.isArray(s.exit) ? { exit: vec(s.exit, [0, 0, 0], -20, 20) } : {}), ...(Array.isArray(s.entry) ? { entry: vec(s.entry, [0, 0, 0], -20, 20) } : {}) }];
	});
	if ((wheeled || seats.length) && !seen.has("driver")) seats.unshift({ id: "driver", position: [0, -half[1] * 0.2, 0.1], pose: wheeled ? "sit" : "ride" });
	const rotorId = ids("rotor"), rotors = list(raw?.rotors, VEHICLE_LIMITS.rotors).map((r): VehicleRotor => ({ id: rotorId(r.id), axis: one(r.axis, ["x", "y", "z"] as const, "y"), position: vec(r.position, [0, half[1], 0], -20, 20), radius: num(r.radius, 1, 0.05, 15), speed: num(r.speed, 5, 0, 12), ...(r.reverse === true ? { reverse: true as const } : {}), ...(r.node ? { node: text(r.node, 160) } : {}) }));
	const doorId = ids("puerta"), doors = list(raw?.doors, VEHICLE_LIMITS.doors).map((d): VehicleDoor => ({ id: doorId(d.id), ...(d.name ? { name: text(d.name, 40) } : {}), hinge: vec(d.hinge, [0, 0, 0], -20, 20), axis: one(d.axis, ["x", "y", "z"] as const, "y"), angle: num(d.angle, 65, -170, 170), ...(d.node ? { node: text(d.node, 160) } : {}), ...(VEHICLE_SEATS.includes(d.seat) ? { seat: d.seat } : {}) }));
	const lightId = ids("luz"), lights = list(raw?.lights, VEHICLE_LIMITS.lights).map((l): VehicleLight => ({ id: lightId(l.id), signal: one(l.signal, VEHICLE_SIGNALS, "head"), position: vec(l.position, [0, 0, 0], -20, 20), yaw: num(l.yaw, 0, -180, 180), pitch: num(l.pitch, 0, -90, 90), color: color(l.color, "#fff2d6"), intensity: num(l.intensity, 60, 0, 200), range: num(l.range, 46, 1, 80), angle: num(l.angle, 30, 5, 80) }));
	const linkId = ids("vinculo", ["steering", ...rotors.map(r => r.id), ...doors.map(d => d.id)]), links = list(raw?.links, VEHICLE_LIMITS.links).map((l): VehicleLink => {
		const use = VEHICLE_USES.includes(l.use) ? { use: l.use as VehicleUse } : {}, motion = one(l.motion, ["turn", "slide", "glow"] as const, "turn"), limit = motion === "turn" ? 3600 : motion === "slide" ? 20 : 10, low = motion === "glow" ? 0 : -limit;
		return { id: linkId(l.id), ...(l.name ? { name: text(l.name, 40) } : {}), ...(l.node ? { node: text(l.node, 160) } : {}), source: one(l.source, VEHICLE_LINK_SOURCES, "steering"), motion, axis: one(l.axis, ["x", "y", "z"] as const, "y"), pivot: vec(l.pivot, [0, 0, 0], -20, 20), from: num(l.from, 0, low, limit), to: num(l.to, motion === "turn" ? 90 : 1, low, limit), ...(typeof l.min === "number" && Number.isFinite(l.min) ? { min: num(l.min, 0, -1e6, 1e6) } : {}), ...(typeof l.max === "number" && Number.isFinite(l.max) ? { max: num(l.max, 1, -1e6, 1e6) } : {}), ...use };
	});
	const taken = ["steering", ...rotors.map((x) => x.id), ...doors.map((x) => x.id), ...links.map((x) => x.id)], jointId = ids("parte", taken);
	const joints = list(raw?.joints, VEHICLE_LIMITS.joints).map((j): VehicleJoint => ({ id: jointId(j.id), ...(j.name ? { name: text(j.name, 40) } : {}), ...(j.node ? { node: text(j.node, 160) } : {}), pivot: vec(j.pivot, [0, 0, 0], -20, 20), ...(Array.isArray(j.tip) ? { tip: vec(j.tip, [0, 0, 0], -20, 20) } : {}), ...(j.parent ? { parent: text(j.parent, 40) } : {}) }));
	// A joint hangs from an earlier one or from nothing: there is no way to write a circle.
	joints.forEach((j, i) => { if (j.parent && !joints.slice(0, i).some((x) => x.id === j.parent)) delete j.parent; });
	const segmentId = ids("tramo", [...taken, ...joints.map((x) => x.id)]), segments = list(raw?.chain?.segments, VEHICLE_LIMITS.segments).map((x) => ({ id: segmentId(x.id), ...(x.name ? { name: text(x.name, 40) } : {}), ...(x.node ? { node: text(x.node, 160) } : {}), at: num(x.at, 0, -20, 60) })).sort((a, b) => a.at - b.at);
	const motionId = ids("movimiento"), motions = list(raw?.motions, VEHICLE_LIMITS.motions).flatMap((m): VehicleMotion[] => { const play = motionPlay(m.play, joints); return play ? [{ id: motionId(m.id), ...(m.name ? { name: text(m.name, 40) } : {}), when: one(m.when, MOTION_STATES, "always"), speed: num(m.speed, 1, 0.1, 5), ...(m.pace === true ? { pace: true as const } : {}), ...(typeof m.stride === "number" && Number.isFinite(m.stride) ? { stride: num(m.stride, 1, 0.1, 50) } : {}), ...(m.once === true ? { once: true as const } : {}), play }] : []; });
	const moving = new Set([...taken, ...joints.map((x) => x.id), ...segments.map((x) => x.id)]);
	for (const seat of seats) if (seat.anchor && !seat.anchor.startsWith("node:") && !moving.has(seat.anchor)) delete seat.anchor;
	let craft: VehicleCraft | undefined;
	if (kind) {
		const from = raw?.craft?.kind === kind ? raw.craft : {};
		craft = { kind, ...Object.fromEntries(Object.entries(CRAFT_RANGE[kind]).map(([key, [min, max]]) => [key, num(from[key], (CRAFT_DEFAULT[kind] as any)[key], min, max)])), ...(kind === "hull" ? { propeller: vec(from.propeller, [0, -half[1] * 0.9, half[2]], -20, 20) } : {}), ...((kind === "hover" || kind === "legs") && typeof from.coast === "number" && Number.isFinite(from.coast) ? { coast: num(from.coast, 0, 0, 30) } : {}) } as VehicleCraft;
	}
	const t = raw?.tracks ?? {}, tracks: VehicleTracks | undefined = controller === "tracked" ? { width: num(t.width, wheels[0]?.width ?? 0.4, ...TRACK_RANGE.width), turn: num(t.turn, 45, ...TRACK_RANGE.turn), pivot: num(t.pivot, 75, ...TRACK_RANGE.pivot), color: color(t.color, "#30353a"), style: one(t.style, ["link", "none"] as const, raw?.look?.kind === "glb" ? "none" : "link") } : undefined;
	const o = raw?.operation && typeof raw.operation === "object" ? raw.operation : {};
	const operation: VehicleOperation = { ...(o.engine === "manual" ? { engine: "manual" as const } : {}), ...(o.parkingBrake === true ? { parkingBrake: true as const } : {}), ...(o.doors === "manual" ? { doors: "manual" as const } : {}), ...(o.exitStopped === true ? { exitStopped: true as const } : {}) };
	const events = Object.fromEntries(VEHICLE_EVENTS.map((event) => [event, text(raw?.events?.[event], 60).trim()]).filter(([, signal]) => signal)) as NonNullable<VehicleDefinition["events"]>;
	const hud = normalizeVehicleHud(raw?.hud);
	return {
		v: VEHICLE_FAMILIES[controller].v, name: text(raw?.name, 60).trim() || (controller === "wheeled" ? "Buggy" : controller === "motorbike" ? "Motocicleta" : VEHICLE_FAMILIES[controller].name), controller, profile: one(raw?.profile, [...familyProfiles(controller).map((p) => p.id), "custom"] as VehicleProfileId[], "custom"), size, look: normalizeLook(raw?.look, moving),
		chassis: { center: vec(raw?.chassis?.center, [0, wheeled ? 0.05 : 0, 0], -20, 20), size: vec(raw?.chassis?.size, wheeled ? [size[0] * 0.75, size[1] * 0.5, size[2] * 0.9] : size, 0.1, 20) },
		wheels, handling, seats, ...(hud ? { hud } : {}),
		cameras: list(raw?.cameras, VEHICLE_LIMITS.cameras).map((c): VehicleCamera => ({ id: cameraId(c.id), name: text(c.name, 40) || "Cámara", kind: one(c.kind, ["chase", "mount"] as const, "chase"), position: vec(c.position, [0, 1.2, 6], -30, 30), pitch: num(c.pitch, -8, -89, 89),
			yaw: num(c.yaw, 0, -180, 180), fov: num(c.fov, 70, 30, 110), ...(VEHICLE_SEATS.includes(c.seat) ? { seat: c.seat } : {}) })),
		feel: { camera: num(raw?.feel?.camera, 0.5, 0, 1), impacts: num(raw?.feel?.impacts, 0.5, 0, 1), dust: raw?.feel?.dust !== false, sound: one(raw?.feel?.sound, VEHICLE_SOUNDS, controller === "wheeled" ? "buggy" : controller === "tracked" ? "heavy" : controller === "hover" ? "magic" : controller), soundPitch: num(raw?.feel?.soundPitch, 1, 0.5, 2), ...(raw?.feel?.horn === "none" ? { horn: "none" as const } : {}) },
		...(Array.isArray(raw?.contacts) && raw.contacts.length ? { contacts: list(raw.contacts, VEHICLE_LIMITS.contacts).map((b) => ({ center: vec(b.center, [0, 0, 0], -20, 20), size: vec(b.size, [0.1, 0.1, 0.1], 0.05, 20) })) } : {}),
		...(controller === "creature" && raw?.life && typeof raw.life === "object" && !Array.isArray(raw.life) ? { life: { amount: num(raw.life.amount, 0.6, 0, 1), pace: num(raw.life.pace, 1, 0.5, 2) } } : {}), ...(craft ? { craft } : {}), ...(rotors.length ? { rotors } : {}), ...(doors.length ? { doors } : {}), ...(Array.isArray(raw?.lights) ? { lights } : {}), ...(Array.isArray(raw?.links) ? { links } : {}), ...(joints.length ? { joints } : {}), ...(segments.length ? { chain: { segments, sway: num(raw.chain.sway, 0, 0, 5), wave: num(raw.chain.wave, 1, 0.1, 10) } } : {}), ...(motions.length ? { motions } : {}), ...(Object.keys(operation).length ? { operation } : {}), ...(Object.keys(events).length ? { events } : {}), ...(tracks ? { tracks } : {}),
	};
}

/** kg a vehicle of these measures usually weighs. The reference `weight` compares with. */
export const usualMass = ([x, y, z]: Vec3) => Math.min(6000, Math.max(80, x * y * z * 65));
/** How much the engine, the brakes and the steering give with this mass. 1 is the usual one, and always 1 without `weight`. */
export const massFactor = ({ handling, size }: Pick<VehicleDefinition, "handling" | "size">) => handling.weight ? Math.min(1.6, Math.max(0.4, Math.sqrt(usualMass(size) / handling.mass))) : 1;

/** Why it cannot be driven yet. Empty when it can. */
export function vehicleBlockers({ controller, wheels, rotors, look }: VehicleDefinition): string[] {
	const out: string[] = [], needsWheels = onSprings(controller) || controller === "plane";
	if ((VEHICLE_FAMILIES[controller].medium !== "land" || controller === "tracked" || controller === "creature") && look.kind === "motorbike") out.push("La moto original solo se conduce como moto.");
	if (needsWheels && wheels.length < 3) out.push(`Necesita al menos tres ruedas para sostenerse y tiene ${wheels.length}.`);
	else if (needsWheels) {
		// Three wheels in a line hold nothing.
		const spread = (i: 0 | 2) => Math.max(...wheels.map((w) => w.position[i])) - Math.min(...wheels.map((w) => w.position[i]));
		if (spread(0) < 0.15 || spread(2) < 0.15) out.push("Las ruedas están todas en línea: separalas a lo ancho y a lo largo.");
	}
	if (controller === "tracked" && [-1, 1].some((side) => wheels.filter((w) => w.position[0] * side > 0).length < 2)) out.push("Cada oruga necesita al menos dos rodillos de su lado.");
	if (controller === "helicopter" && !rotors?.some((r) => r.axis === "y")) out.push("Le falta el rotor principal.");
	if (controller === "plane" && !rotors?.some((r) => r.axis === "z")) out.push("Le falta la hélice.");
	return out;
}

/** Five rollers on each side, inside the measures. */
export function trackRollers(size: Vec3, radius = Math.min(size[1] * 0.2, size[2] * 0.085), width = size[0] * 0.2): VehicleWheel[] {
	const x = size[0] / 2 - width / 2, y = -size[1] / 2 + radius, z = size[2] / 2 - radius * 1.1;
	return ([[-1, "izq"], [1, "der"]] as const).flatMap(([side, name]) => [-1, -0.5, 0, 0.5, 1].map((at, i): VehicleWheel => ({ id: `rodillo-${name}-${i + 1}`, position: [side * x, y, at * z], radius, width, steer: false, drive: true, handbrake: true, style: "road", color: "#6d777d" })));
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
		if (!isSupportedVehicle(raw) || raw.v === undefined) errors.push(`${path}: versión desconocida.`);
		if (JSON.stringify(raw).length > VEHICLE_LIMITS.bytes) errors.push(`${path}: es demasiado grande.`);
		for (const [name, value, max] of [["look.parts", raw.look?.parts, VEHICLE_LIMITS.parts], ["look.groups", raw.look?.groups, GROUP_LIMIT], ["wheels", raw.wheels, VEHICLE_LIMITS.wheels], ["seats", raw.seats, VEHICLE_LIMITS.seats], ["cameras", raw.cameras, VEHICLE_LIMITS.cameras], ["rotors", raw.rotors, VEHICLE_LIMITS.rotors], ["doors", raw.doors, VEHICLE_LIMITS.doors], ["lights", raw.lights, VEHICLE_LIMITS.lights], ["links", raw.links, VEHICLE_LIMITS.links], ["joints", raw.joints, VEHICLE_LIMITS.joints], ["chain.segments", raw.chain?.segments, VEHICLE_LIMITS.segments], ["motions", raw.motions, VEHICLE_LIMITS.motions]] as const)
			if (value !== undefined && (!Array.isArray(value) || value.length > max)) errors.push(`${path}.${name}: hasta ${max}.`);
		if (raw.look?.path !== undefined && !isGameModel(raw.look.path)) errors.push(`${path}.look.path: el modelo tiene que ser un recurso del juego o uno subido.`);
	});
	return errors;
}
