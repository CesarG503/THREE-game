import type RAPIER from "@dimforge/rapier3d-compat";

/** What the creator says the ground is. Never guessed from its colour or texture: white paint is not ice. */
export const VEHICLE_SURFACES = {
	road: { name: "Asfalto", grip: 1, dust: null },
	dirt: { name: "Tierra", grip: 0.8, dust: "#a98359" },
	grass: { name: "Hierba", grip: 0.72, dust: "#8a9a5b" },
	sand: { name: "Arena", grip: 0.62, dust: "#dcc28c" },
	ice: { name: "Hielo", grip: 0.2, dust: "#e6f4fb" },
} as const;
export type VehicleSurfaceId = keyof typeof VEHICLE_SURFACES;
export const isVehicleSurface = (value: unknown): value is VehicleSurfaceId => typeof value === "string" && Object.hasOwn(VEHICLE_SURFACES, value);

/** Not a ground: a boat floats in it and everything else goes through. Its creator says so, like the others. */
export const WATER_SURFACE = { id: "water", name: "Agua navegable" } as const;

/** Finds the surface of a collider. The list is only the objects that declare one, and is read again once a second while someone drives. */
export class VehicleSurfaces {
	private bodies = new Map<number, VehicleSurfaceId>();
	private age = Infinity;
	constructor(private objects: () => readonly any[]) {}
	update(dt: number) {
		if ((this.age += dt) < 1) return;
		this.age = 0; this.bodies.clear();
		for (const object of this.objects()) {
			const surface = object.userData?.logicProperties?.vehicleSurface, body = object.userData?.rigidBody;
			if (isVehicleSurface(surface) && surface !== "road" && body?.isValid?.()) this.bodies.set(body.handle, surface);
		}
	}
	at(ground: RAPIER.Collider | null): VehicleSurfaceId { const body = this.bodies.size ? ground?.parent() : null; return (body && this.bodies.get(body.handle)) || "road"; }
	grip = (ground: RAPIER.Collider) => VEHICLE_SURFACES[this.at(ground)].grip;
}
