import type { PrefabDataPayload } from "../../editor/prefabs/PrefabTypes";
import type { ActorPlace, ActorVec3 } from "../../../../server/shared/actorContract";

/**
 * Metres. Doorways are wider than a real 0.8–0.9 m door because the player's body is 0.8 m wide.
 * Treads under 0.32 m deep make it catch on the way up. */
export const ARCH = { exterior: 0.2, interior: 0.12, clearHeight: 2.6, doorWidth: 1.1, doorHeight: 2.1, sill: 0.9, slab: 0.15, stepGoing: 0.32 } as const;
export const FINISH = {
	facade: 0xe9e2d4, wall: 0xf4efe6, accent: 0x8a9a86, floor: 0xb98a5c, tile: 0xc9d3d6, carpet: 0x9aa5b1, base: 0x8d8f92, ceiling: 0xf7f5f0,
	roof: 0x8c4a3a, wood: 0x7a5236, door: 0x5b7f8c, glass: 0xa9d8ea, metal: 0xb8bec4, dark: 0x2b3440, fabric: 0x4f6d7a, linen: 0xf0ede6,
} as const;

export interface Opening { at: number; width: number; bottom?: number; top?: number; glass?: boolean }
export interface WallSpec {
	/** Direction the wall runs along. */
	along: "x" | "z"; from: number; to: number;
	/** Position of the wall's centre line on the other axis. */
	at: number; base: number; height: number; thickness: number; color?: number; openings?: Opening[];
}
export type Part = PrefabDataPayload["objects"][number];

/** Collects ordinary map objects in named groups: every piece stays editable on its own after inserting it. */
export class ArchitectureBuilder {
	protected readonly objects: Part[] = [];
	protected readonly groups: PrefabDataPayload["hierarchy"] = [];
	protected readonly root: string;
	protected group: string;

	constructor(id: string, private readonly name: string) {
		this.root = this.group = `arch_${id}`;
		this.addGroup(this.root, name, null);
	}

	/** Following pieces go in this group. */
	in(name: string): this { this.group = `${this.root}_g${this.groups.length}`; this.addGroup(this.group, name, this.root); return this; }

	box(name: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number, extra: Partial<Part> = {}): this {
		return this.part("wall", name, x, y, z, { x: sx, y: sy, z: sz }, color, extra);
	}

	part(type: string, name: string, x: number, y: number, z: number, originalScale: Part["originalScale"], color: number, extra: Partial<Part> = {}): this {
		this.objects.push({ type, color, originalScale, pos: { x, y, z }, rot: { x: 0, y: 0, z: 0 }, uuid: `${this.root}_${this.objects.length}`, parentId: this.group, order: this.objects.length, customName: name, ...extra });
		return this;
	}

	/** A wall made of the solid pieces around its openings, so each opening is a real hole to see and walk through. */
	wall(name: string, w: WallSpec): this {
		const color = w.color ?? FINISH.wall, top = w.base + w.height;
		const piece = (label: string, a: number, b: number, low: number, high: number, thickness = w.thickness, c = color, extra: Partial<Part> = {}) => {
			if (b - a < 0.01 || high - low < 0.01) return;
			const mid = (a + b) / 2, long = b - a;
			if (w.along === "x") this.box(label, mid, (low + high) / 2, w.at, long, high - low, thickness, c, extra);
			else this.box(label, w.at, (low + high) / 2, mid, thickness, high - low, long, c, extra);
		};
		let cursor = w.from;
		for (const o of [...(w.openings ?? [])].sort((a, b) => a.at - b.at)) {
			const a = o.at - o.width / 2, b = o.at + o.width / 2;
			const low = w.base + (o.bottom ?? 0), high = Math.min(top, w.base + (o.top ?? ARCH.doorHeight));
			if (a < cursor - 1e-6 || b > w.to + 1e-6) throw new Error(`Abertura fuera de "${name}"`);
			piece(name, cursor, a, w.base, top);
			piece(`${name} · antepecho`, a, b, w.base, low);
			piece(`${name} · dintel`, a, b, high, top);
			if (o.glass) {
				piece("Vidrio", a, b, low, high, 0.04, FINISH.glass, { opacity: 0.28 });
				piece("Alféizar", a, b, low, low + 0.05, w.thickness + 0.1, FINISH.wood);
			}
			cursor = b;
		}
		piece(name, cursor, w.to, w.base, top);
		return this;
	}

	/** An open door leaf resting beside its opening: it never blocks the way. `along` is the direction it points to. */
	doorLeaf(x: number, base: number, z: number, along: "x" | "z", color: number = FINISH.door): this {
		const h = ARCH.doorHeight - 0.04, w = ARCH.doorWidth - 0.04, y = base + h / 2 + 0.02;
		return along === "z" ? this.box("Hoja de puerta", x, y, z, 0.05, h, w, color) : this.box("Hoja de puerta", x, y, z, w, h, 0.05, color);
	}

	/** Two slopes meeting on a ridge that runs along z. */
	gableRoof(width: number, length: number, base: number, rise: number, z = 0, color: number = FINISH.roof): this {
		const half = width / 2;
		this.part("ramp", "Agua izquierda", -half / 2, base + rise / 2, z, { x: length, y: rise, z: half }, color, { rot: { x: 0, y: Math.PI, z: 0 } });
		return this.part("ramp", "Agua derecha", half / 2, base + rise / 2, z, { x: length, y: rise, z: half }, color);
	}

	lamp(x: number, y: number, z: number, distance = 6, intensity = 4): this {
		return this.part("logic_light", "Luz", x, y, z, { x: 0.3, y: 0.3, z: 0.3 }, 0xffe2b0, { logicProperties: { logicKind: "logic_light", lightType: "point", color: "#ffe2b0", intensity, distance, decay: 1, angle: 45, penumbra: 0.5, castShadow: false } });
	}

	/** Turns everything drawn so far half a turn: homes are drawn with the entrance on +z and greet a creator looking that way. */
	turnAround(): this {
		for (const o of this.objects) { o.pos = { x: -o.pos.x, y: o.pos.y, z: -o.pos.z }; o.rot = { ...o.rot, y: o.rot.y ? 0 : Math.PI }; }
		return this;
	}

	build(description: string, category = "edificios"): PrefabDataPayload {
		return {
			format: "viper-prefab", schemaVersion: "1.0", name: this.name, description, category, pivot: { x: 0, y: 0, z: 0 },
			hierarchy: [...this.groups, ...this.objects.map((o) => ({ id: o.uuid, name: o.customName ?? o.type, type: o.type, parentId: o.parentId ?? null, order: o.order ?? 0, isGroup: false }))],
			objects: this.objects,
		};
	}

	protected addGroup(id: string, name: string, parentId: string | null, pos = { x: 0, y: 0, z: 0 }): void {
		this.groups.push({ id, name, type: "group", parentId, order: this.groups.length, isGroup: true, pivot: { pos, rot: { x: 0, y: 0, z: 0 } } });
	}
}

/** Place on an object: where to stand on its +z side (or at `yaw`), measured from the object's centre.
 * The approach stays close: rooms are small, and further back is the island, a wall or a railing.
 * With a `seat`, its middle, the character sits down looking the way it came, or to `yaw`.
 * `aside` steps to one side, for pieces with a table or their own chair right in front. */
export function placeAt(id: string, name: string, activity: ActorPlace["activity"], floorOffset: number, distance: number, side: { x: number; z: number } = { x: 0, z: 1 }, aside = 0, seat?: ActorVec3 & { yaw?: number }): { places: ActorPlace[] } {
	const point = (d: number, a: number) => ({ x: side.x * d + side.z * a, y: floorOffset, z: side.z * d - side.x * a });
	return { places: [{ id, name, activity, approach: aside ? point(distance, aside + Math.sign(aside) * 0.1) : point(distance + 0.1, 0), use: point(distance, aside), yaw: seat ? seat.yaw ?? Math.atan2(side.x, side.z) : Math.atan2(-side.x, -side.z), enabled: true, ...(seat ? { seat: { x: seat.x, y: seat.y, z: seat.z } } : {}) }] };
}
