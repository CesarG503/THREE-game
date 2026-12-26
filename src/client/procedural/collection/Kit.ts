import * as THREE from "three";
import { ARCH, ArchitectureBuilder, type Part } from "../architecture/ArchitectureBuilder";
import { M, RAIL, type Finish } from "./Materials";

export interface Hole { at: number; width: number; bottom?: number; top?: number; fill?: Finish; sill?: Finish | null; panes?: number }
export interface Muro { along: "x" | "z"; at: number; from: number; to: number; base: number; height: number; thickness?: number; finish?: Finish; holes?: Hole[] }
export interface Extra { rx?: number; ry?: number; rz?: number; logic?: any; soft?: boolean; name?: string }

export interface MoveStop { x?: number; y?: number; z?: number; /** Degrees about the hinge. */ turn?: number; /** Seconds to stay. */ delay?: number; /** Signal sent on arrival. */ emit?: string }
export interface Move { name: string; on: string[]; speed: number; startDelay?: number; stops: MoveStop[] }

/** Builder of the collection: pieces rest on their base height, carry a finish, and whole sets can be placed and turned. */
export class Kit extends ArchitectureBuilder {
	private readonly frame = new THREE.Matrix4();
	private readonly turn = new THREE.Quaternion();

	override part(type: string, name: string, x: number, y: number, z: number, originalScale: Part["originalScale"], color: number, extra: Partial<Part> = {}): this {
		const p = new THREE.Vector3(x, y, z).applyMatrix4(this.frame);
		const own = new THREE.Quaternion().setFromEuler(new THREE.Euler(extra.rot?.x ?? 0, extra.rot?.y ?? 0, extra.rot?.z ?? 0));
		const e = new THREE.Euler().setFromQuaternion(own.premultiply(this.turn));
		return super.part(type, name, round(p.x), round(p.y), round(p.z), originalScale, color, { ...extra, rot: { x: exact(e.x), y: exact(e.y), z: exact(e.z) } });
	}

	/** Id of the last piece, to refer to it from the logic of another one. */
	get last(): string { return this.objects[this.objects.length - 1]!.uuid; }
	get count(): number { return this.objects.length; }

	/** Draws `make` in its own named group, moved to a point and turned `yaw` degrees. */
	set(name: string, x: number, y: number, z: number, yaw: number, make: (k: this) => unknown): this {
		const frame = this.frame.clone(), turn = this.turn.clone(), group = this.group;
		const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(yaw));
		this.frame.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)));
		this.turn.multiply(q);
		const origin = new THREE.Vector3().setFromMatrixPosition(this.frame);
		this.group = `${this.root}_g${this.groups.length}`;
		this.addGroup(this.group, name, group, { x: round(origin.x), y: round(origin.y), z: round(origin.z) });
		make(this);
		this.frame.copy(frame); this.turn.copy(turn); this.group = group;
		return this;
	}

	/** Button to press with F, with its face towards +z and its centre at height `y`. */
	button(name: string, x: number, y: number, z: number, color: number): this { return this.part("interaction_button", name, x, y, z, { x: 1, y: 1, z: 1 }, color, { rot: { x: Math.PI / 2, y: 0, z: 0 }, logicProperties: { holdTime: 0, oneShot: false } }); }

	/** Adds logic to a piece already drawn. */
	describe(uuid: string, logic: Record<string, unknown>): this { const piece = this.objects.find((o) => o.uuid === uuid)!; piece.logicProperties = { ...piece.logicProperties, ...logic }; return this; }

	/** Gives a piece movements started by signals. Offsets are in the directions of the set being drawn. */
	moves(uuid: string, moves: Move[], hinge?: { x: number; z: number }): this {
		const piece = this.objects.find((o) => o.uuid === uuid)!, r = piece.rot, own = new THREE.Quaternion().setFromEuler(new THREE.Euler(r.x, r.y, r.z)).invert().multiply(this.turn);
		const stop = ({ x = 0, y = 0, z = 0, ...rest }: MoveStop) => { const v = new THREE.Vector3(x, y, z).applyQuaternion(own); return { type: "move", x: round(v.x), y: round(v.y), z: round(v.z), ...rest }; };
		if (hinge) { const v = new THREE.Vector3(hinge.x, 0, hinge.z).applyQuaternion(own); piece.logicProperties = { ...piece.logicProperties, hinge: { x: round(v.x), z: round(v.z) } }; }
		piece.logicProperties = { ...piece.logicProperties, sequences: moves.map((m) => ({ name: m.name, relative: true, active: false, loop: false, speed: m.speed, startDelay: m.startDelay ?? 0, triggerType: "signal", triggerSignals: m.on, waypoints: m.stops.map(stop) })) };
		return this;
	}

	/** Box standing on height `y`. */
	block(name: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, f: Finish, o: Extra = {}): this { return this.solid("wall", name, x, y + sy / 2, z, { x: sx, y: sy, z: sz }, f, o); }
	/** Upright cylinder standing on height `y`. */
	tube(name: string, x: number, y: number, z: number, radius: number, height: number, f: Finish, o: Extra = {}): this { return this.solid("cylinder", name, x, y + height / 2, z, { x: radius * 2, y: height, z: radius * 2, radius }, f, o); }
	cone(name: string, x: number, y: number, z: number, radius: number, height: number, f: Finish, o: Extra = {}): this { return this.solid("cone", name, x, y + height / 2, z, { x: radius * 2, y: height, z: radius * 2, radius }, f, o); }
	/** Ball around its centre. */
	ball(name: string, x: number, y: number, z: number, radius: number, f: Finish, o: Extra = {}): this { return this.solid("sphere", name, x, y, z, { x: radius * 2, y: radius * 2, z: radius * 2, radius }, f, o); }
	steps(name: string, x: number, y: number, z: number, width: number, rise: number, run: number, f: Finish, yaw = 0): this { return this.solid("stairs", name, x, y + rise / 2, z, { x: width, y: rise, z: run }, f, { ry: yaw }); }

	/** Solid triangle standing on `y`: `run` long and `rise` high at its start, descending along `yaw` (0 = +x). */
	wedge(name: string, x: number, y: number, z: number, run: number, rise: number, thickness: number, f: Finish, yaw = 0): this { return this.solid("ramp", name, x, y + rise / 2, z, { x: thickness, y: rise, z: run }, f, { ry: yaw }); }

	private solid(type: string, name: string, x: number, y: number, z: number, size: Part["originalScale"], f: Finish, o: Extra): this {
		const logic = o.soft ? { ...o.logic, isTraversable: true } : o.logic;
		return this.part(type, name, x, y, z, size, f.color, { ...f.extra, ...(logic ? { logicProperties: logic } : {}), rot: { x: rad(o.rx), y: rad(o.ry), z: rad(o.rz) } });
	}

	/** Wall built from the solid pieces around its holes. A hole may be filled with a window in one piece. */
	muro(name: string, w: Muro): this {
		const t = w.thickness ?? ARCH.exterior, f = w.finish ?? M.interior, top = w.base + w.height;
		const piece = (label: string, a: number, b: number, low: number, high: number, depth: number, finish: Finish) => {
			if (b - a < 0.01 || high - low < 0.01) return;
			if (w.along === "x") this.block(label, (a + b) / 2, low, w.at, b - a, high - low, depth, finish);
			else if (finish === f || !finish.extra?.opacity) this.block(label, w.at, low, (a + b) / 2, depth, high - low, b - a, finish);
			else this.block(label, w.at, low, (a + b) / 2, b - a, high - low, depth, finish, { ry: 90 });
		};
		let cursor = w.from;
		for (const h of [...(w.holes ?? [])].sort((a, b) => a.at - b.at)) {
			const a = h.at - h.width / 2, b = h.at + h.width / 2, low = w.base + (h.bottom ?? 0), high = Math.min(top, w.base + (h.top ?? ARCH.doorHeight));
			if (a < cursor - 1e-6 || b > w.to + 1e-6) throw new Error(`Abertura fuera de "${name}"`);
			piece(name, cursor, a, w.base, top, t, f);
			piece(`${name} · antepecho`, a, b, w.base, low, t, f);
			piece(`${name} · dintel`, a, b, high, top, t, f);
			const panes = h.panes ?? 1, tall = (high - low) / panes;
			if (h.fill) for (let i = 0; i < panes; i++) piece("Ventana", a, b, low + i * tall, low + (i + 1) * tall, 0.06, h.fill);
			if (h.fill && h.sill !== null) piece("Alféizar", a - 0.05, b + 0.05, low - 0.05, low, t + 0.12, h.sill ?? M.concrete);
			cursor = b;
		}
		piece(name, cursor, w.to, w.base, top, t, f);
		return this;
	}

	/** One metre high railing in a single piece. */
	rail(x: number, y: number, z: number, length: number, along: "x" | "z", f: Finish = RAIL.metal): this { return this.block("Baranda", x, y, z, length, 1, 0.05, f, { ry: along === "z" ? 90 : 0 }); }

	/** Door that works: hinged at (x, z), closed along `yaw` degrees (0 = +x) and open `turn` degrees further. F opens it, and it closes by itself. */
	door(x: number, y: number, z: number, yaw: number, turn: number, f: Finish = M.walnut, height: number = ARCH.doorHeight, name = "Puerta"): this {
		return this.set(name, x, y, z, yaw, (k) => {
			k.block("Hoja de la puerta", 0.52, 0.02, 0, 1.04, height - 0.04, 0.05, f, { logic: { door: { characters: true }, holdTime: 0 } });
			const leaf = k.last, open = [{ name: "Abrir", on: [leaf], speed: 2.4, stops: [{ turn, delay: 3 }, {}] }];
			k.moves(leaf, open, { x: -0.52, z: 0 });
			for (const side of [-1, 1]) { k.ball("Pomo", 0.95, 1.02, side * 0.05, 0.04, M.brass, { soft: true }); k.moves(k.last, open, { x: -0.95, z: -side * 0.05 }); }
		});
	}

	/** Open door leaf hinged at (x, z) and pointing along `yaw` degrees (0 = +x). */
	leaf(x: number, y: number, z: number, yaw: number, f: Finish = M.walnut): this {
		return this.set("Puerta abierta", x, y, z, yaw, (k) => { k.block("Hoja", 0.52, 0.02, 0, 1.04, 2.05, 0.05, f); k.ball("Pomo", 0.95, 1.02, 0.05, 0.04, M.brass); });
	}
}

const round = (n: number): number => Math.round(n * 1e4) / 1e4 || 0;
/** Angles keep more digits: a floor tilted by a rounded half turn makes the character controller stick. */
const exact = (n: number): number => Math.round(n * 1e12) / 1e12 || 0;
const rad = (deg = 0): number => THREE.MathUtils.degToRad(deg);
