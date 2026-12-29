import * as THREE from "three";

/**
 * Moves the map positions stored in an object's movement (stops and where the current stretch began) by a rigid
 * `delta`, so a door or platform keeps its own route when its building is copied, inserted, moved or turned.
 * `relative` sequences are measured from the object itself and need nothing.
 */
export function moveMovementRoutes(properties: any, delta: THREE.Matrix4): any {
	if (!properties || (!Array.isArray(properties.waypoints) && !Array.isArray(properties.sequences))) return properties;
	const turn = new THREE.Quaternion().setFromRotationMatrix(delta);
	const turned = Math.abs(turn.w) < 1 - 1e-9;

	const point = (p: any) => {
		if (!p || typeof p !== "object") return p;
		if (![p.x, p.y, p.z].every(Number.isFinite)) return p;
		const { x, y, z } = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(delta);
		return { ...p, x, y, z };
	};
	const stop = (waypoint: any) => {
		if (!waypoint || waypoint.type === "wait_signal") return waypoint;
		const next = point(waypoint);
		if (!turned || (!waypoint.rotation && waypoint.rotY === undefined)) return next;
		const from = new THREE.Euler(waypoint.rotation?.x ?? 0, waypoint.rotation?.y ?? waypoint.rotY ?? 0, waypoint.rotation?.z ?? 0);
		const to = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(from).premultiply(turn));
		next.rotation = { x: to.x, y: to.y, z: to.z };
		next.rotY = to.y;
		return next;
	};

	return {
		...properties,
		...(Array.isArray(properties.waypoints) ? { waypoints: properties.waypoints.map(stop) } : {}),
		...(Array.isArray(properties.sequences) ? {
			sequences: properties.sequences.map((sequence: any) => (!sequence || sequence.relative ? sequence : {
				...sequence,
				...(Array.isArray(sequence.waypoints) ? { waypoints: sequence.waypoints.map(stop) } : {}),
				...(sequence.currentState?.segmentStart ? { currentState: { ...sequence.currentState, segmentStart: point(sequence.currentState.segmentStart) } } : {}),
			})),
		} : {}),
	};
}
