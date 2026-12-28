import type * as THREE from "three";
import { readDefinition } from "./vehicleDefinition";
import { createVehicleModel, loadVehicleFile, type VehicleVisual } from "./VehicleModel";

type Piece = { type: string; originalScale?: { x: number; y: number; z: number }; logicProperties?: any };
/** A vehicle ready to be drawn once, for a picture. Null when its file cannot be read: the picture shows a box instead. */
export async function vehicleForPicture(piece: Piece): Promise<VehicleVisual | null> {
	const definition = readDefinition(piece.logicProperties), size = piece.originalScale ?? { x: 1, y: 1, z: 1 };
	try {
		if (definition?.look.kind === "glb") await loadVehicleFile(definition.look);
		const visual = createVehicleModel(size, definition), until = performance.now() + 5000;
		// The game's own motorcycle loads by itself and leaves a mark when it is done.
		const ready = () => { if (definition?.look.kind === "parts") return true; if (definition?.look.kind === "glb") return !!visual.model; let done = false; visual.traverse((node: THREE.Object3D) => { done ||= node.userData.motorbikeLoaded === true; }); return done; };
		while (!ready()) { if (performance.now() > until) return null; await new Promise((resolve) => setTimeout(resolve, 40)); }
		return visual;
	} catch { return null; }
}
