import * as THREE from "three";
import type { Vec3, VehicleCamera, VehicleDefinition, VehicleSeatPlace } from "../../../server/shared/vehicleContract";
import type { RoomKind } from "./vehicleRoom";

/** From the seat to the eyes of a full-size person, for a pose the reference did not have. */
const EYES: Record<string, Vec3> = { sit: [0, 0.93, -0.04], ride: [0, 0.95, -0.16], stand: [0, 0.98, -0.2] };
/** How far a view is looked at: from a seat, up to the hands; from the body, past an engine bay or the wall of a tub. */
const NEAR = 0.35, AHEAD = 1.5, HOLLOW = 0.2;
type Rig = Pick<VehicleDefinition, "cameras" | "seats">;

/** The seat whose eyes a camera of the reference stands for, if it is not a view of the body. */
function seatOf(camera: VehicleCamera, seats: readonly VehicleSeatPlace[]) {
	const own = seats.find((s) => s.id === camera.seat); if (own) return own;
	return seats.find((s) => { const [x, y, z] = camera.position.map((v, i) => v - s.position[i]), k = s.body?.scale ?? 1; return Math.abs(x) < 0.2 && Math.abs(z) < 0.3 && y > 0.6 * k && y < 1.5 * k; });
}

/** Whether what is drawn right in front of the lens covers most of the view. Faces seen from behind are not drawn, so they do not count. */
export function covered(model: THREE.Object3D, camera: Pick<VehicleCamera, "position" | "pitch" | "yaw" | "fov">, near = NEAR): boolean {
	const ray = new THREE.Raycaster(); ray.far = near; ray.near = 0.05;
	const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(camera.pitch), THREE.MathUtils.degToRad(camera.yaw), 0, "YXZ")), open = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.6;
	let hits = 0;
	for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) { ray.set(new THREE.Vector3(...camera.position), new THREE.Vector3(x * open * 1.6, y * open, -1).normalize().applyQuaternion(turn)); if (ray.intersectObject(model, true).some((hit) => shown(hit.object))) hits++; }
	return hits >= 5;
}
/**
 * How much of the view, from 0 to 1, says that the lens is inside a shell: looking ahead and down it goes out through faces drawn only from the other side, and meets nothing
 * drawn. What one sees there is the road through the car, with its lamps floating.
 */
export function hollow(model: THREE.Object3D, camera: Pick<VehicleCamera, "position" | "pitch" | "yaw">, far: number): number {
	const ray = new THREE.Raycaster(); ray.far = far; ray.near = 0.01;
	const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(camera.pitch), THREE.MathUtils.degToRad(camera.yaw), 0, "YXZ")), sides = new Map<THREE.Material, THREE.Side>();
	model.traverse((node) => { const mesh = node as THREE.Mesh; if (mesh.isMesh) for (const m of [mesh.material].flat()) if (!sides.has(m)) { sides.set(m, m.side); m.side = THREE.DoubleSide; } });
	let through = 0, all = 0; const normal = new THREE.Vector3(), turned = new THREE.Matrix3();
	try {
		for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) for (const y of [-0.15, -0.35, -0.55]) {
			ray.set(new THREE.Vector3(...camera.position), new THREE.Vector3(x, y, -1).normalize().applyQuaternion(turn)); all++; let back = false, drawn = false;
			for (const hit of ray.intersectObject(model, true)) {
				const mesh = hit.object as THREE.Mesh, material = Array.isArray(mesh.material) ? mesh.material[hit.face?.materialIndex ?? 0] : mesh.material; if (!hit.face || !shown(mesh) || !material || material.transparent) continue;
				const side = sides.get(material), away = normal.copy(hit.face.normal).applyMatrix3(turned.getNormalMatrix(mesh.matrixWorld)).dot(ray.ray.direction) > 0;
				if (side === THREE.DoubleSide || (side === THREE.BackSide) === away) { drawn = true; break; }
				back = true;
			}
			if (back && !drawn) through++;
		}
	} finally { for (const [material, side] of sides) material.side = side; }
	return through / all;
}
const shown = (node: THREE.Object3D | null): boolean => !node || (node.visible && shown(node.parent));

/**
 * The cameras of the reference, brought to where the people of this model ended up: the eyes go with the seat, "Cabina" is said only of a
 * model with one, and a view from inside the body is raised over it or left out. Returns what the creator should know.
 */
export function settleCameras(definition: Rig, reference: Rig, model: THREE.Object3D, room: RoomKind | null, height: number): string[] {
	const notes: string[] = [], kept: VehicleCamera[] = []; let closed = false, inside = false, bare = false; const far = Math.max(AHEAD, height * 1.5);
	model.updateWorldMatrix(true, true);
	for (const camera of definition.cameras) {
		const from = camera.kind === "mount" ? reference.cameras.find((c) => c.id === camera.id) : undefined;
		if (!from) { kept.push(camera); continue; }
		const seated = seatOf(from, reference.seats);
		if (!seated) {
			// A view of the body: over it when the place of the reference falls inside this one.
			const reach = Math.abs(from.position[0]) < 0.3 ? AHEAD : NEAR;
			const bad = (c: VehicleCamera) => covered(model, c, reach) || hollow(model, c, far) >= HOLLOW;
			if (bad(camera)) {
				// Up first, and then toward the nose: right over an engine bay there may be a cabin.
				const [x, y, z] = camera.position, shell = hollow(model, camera, far) >= HOLLOW, ways = [[0, 0.15], [0, 0.3], ...(shell ? [[0.4, 0.15], [0.4, 0.3], [0.8, 0.15], [0.8, 0.3]] : []), [0, 0.5]], over = ways.map(([ahead, up]) => ({ ...camera, position: [x, Math.max(y, 0) + height * up, z - ahead] as Vec3 })).find((c) => !bad(c));
				if (!over) continue; camera.position = over.position;
			}
			kept.push(camera); continue;
		}
		const seat = definition.seats.find((s) => s.id === seated.id); if (!seat) continue;
		if (seat.hidden) { closed = true; continue; }
		const same = seat.pose === seated.pose, scale = (seat.body?.scale ?? 1) / (same ? seated.body?.scale ?? 1 : 1), eyes = same ? from.position.map((v, i) => v - seated.position[i]) : EYES[seat.pose] ?? EYES.sit;
		camera.position = seat.position.map((v, i) => Number((v + eyes[i] * scale).toFixed(4))) as Vec3;
		if (covered(model, camera)) { inside = true; continue; }
		if (hollow(model, camera, far) >= HOLLOW) { bare = true; continue; }
		if (room !== "cabina" && camera.name === "Cabina") camera.name = "Vista de quien maneja";
		kept.push(camera);
	}
	if (closed) notes.push("No tiene un interior a la vista: no le puse cámara de cabina. Si le armás uno, agregala en Cámaras.");
	else if (inside) notes.push("Desde el asiento la carrocería tapa la vista: no le puse esa cámara. Mové el asiento y agregala en Cámaras.");
	else if (bare) notes.push("Por dentro no está dibujado: desde el asiento se vería la calle a través de la carrocería. No le puse esa cámara; si le armás un interior, agregala en Cámaras.");
	definition.cameras = kept;
	return notes;
}
