import * as THREE from "three";
import type { PrefabDataPayload } from "../../editor/prefabs/PrefabTypes";
import type { SerializedMapObjectData } from "../../editor/clipboard/EditorClipboard";
import { RampUtils } from "../../utils/RampUtils";
import { StairsUtils } from "../../utils/StairsUtils";

/** Creates the same simple mesh shapes used by map objects, without physics. */
export function primitiveObject3D(data: SerializedMapObjectData): THREE.Object3D {
	const scale = data.originalScale ?? { x: 1, y: 1, z: 1 };
	const x = Number(scale.x) || 1, y = Number(scale.y) || 1, z = Number(scale.z) || 1;
	const geometry = geometryFor(data.type, x, y, z, scale);
	const material = makeMaterial(data);
	let result: THREE.Object3D;
	if (data.type === "stairs") {
		result = new THREE.Group();
		const shared = new THREE.BoxGeometry(1, 1, 1);
		for (const step of StairsUtils.calculateSteps({ x, y, z })) { const mesh = new THREE.Mesh(shared, material); mesh.scale.set(step.size.x, step.size.y, step.size.z); mesh.position.set(step.position.x, step.position.y, step.position.z); mesh.castShadow = true; result.add(mesh); }
	} else {
		const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = true; result = mesh;
	}
	result.position.set(data.pos?.x ?? 0, data.pos?.y ?? 0, data.pos?.z ?? 0);
	result.rotation.set(data.rot?.x ?? 0, data.rot?.y ?? 0, data.rot?.z ?? 0, "XYZ");
	result.userData.generatedGeometry = data.type === "stairs" ? (result.children[0] as THREE.Mesh | undefined)?.geometry : geometry;
	result.userData.generatedMaterial = material;
	return result;
}

/** Builds a disposable visual copy of prefab data around its saved pivot. */
export function prefabObject3D(payload: PrefabDataPayload): { group: THREE.Group; dispose(): void } {
	const group = new THREE.Group();
	const geometries = new Set<THREE.BufferGeometry>();
	const materials = new Set<THREE.Material>();
	const materialCache = new Map<string, THREE.MeshStandardMaterial>();
	for (const data of payload.objects) {
		const materialKey = `${data.color}|${data.opacity ?? 1}`;
		let material = materialCache.get(materialKey);
		if (!material) { material = makeMaterial(data); materialCache.set(materialKey, material); materials.add(material); }
		const scale = data.originalScale ?? { x: 1, y: 1, z: 1 };
		const geometry = data.type === "stairs" ? new THREE.BoxGeometry(1, 1, 1) : geometryFor(data.type, scale.x || 1, scale.y || 1, scale.z || 1, scale);
		geometries.add(geometry);
		if (data.type === "stairs") {
			const steps = StairsUtils.calculateSteps(scale);
			for (const step of steps) { const mesh = new THREE.Mesh(geometry, material); mesh.scale.set(step.size.x, step.size.y, step.size.z); mesh.position.set(data.pos.x - payload.pivot.x + step.position.x, data.pos.y - payload.pivot.y + step.position.y, data.pos.z - payload.pivot.z + step.position.z); mesh.rotation.set(data.rot?.x ?? 0, data.rot?.y ?? 0, data.rot?.z ?? 0, "XYZ"); mesh.castShadow = true; group.add(mesh); }
		} else {
			const mesh = new THREE.Mesh(geometry, material); mesh.position.set(data.pos.x - payload.pivot.x, data.pos.y - payload.pivot.y, data.pos.z - payload.pivot.z); mesh.rotation.set(data.rot?.x ?? 0, data.rot?.y ?? 0, data.rot?.z ?? 0, "XYZ"); mesh.castShadow = true; group.add(mesh);
		}
	}
	return { group, dispose() { for (const geometry of geometries) geometry.dispose(); for (const material of materials) material.dispose(); geometries.clear(); materials.clear(); } };
}

function geometryFor(type: string, x: number, y: number, z: number, scale: any): THREE.BufferGeometry {
	switch (type) {
		case "sphere": return new THREE.SphereGeometry(Math.max(0.001, Number(scale.radius) || x / 2), 16, 12);
		case "cylinder": return new THREE.CylinderGeometry(Math.max(0.001, Number(scale.radius) || x / 2), Math.max(0.001, Number(scale.radius) || x / 2), y, 16);
		case "cone": return new THREE.ConeGeometry(Math.max(0.001, Number(scale.radius) || x / 2), y, 16);
		case "ramp": return RampUtils.createGeometry({ x, y, z });
		default: return new THREE.BoxGeometry(x, y, z);
	}
}
function makeMaterial(data: SerializedMapObjectData): THREE.MeshStandardMaterial { return new THREE.MeshStandardMaterial({ color: Number(data.color) || 0xffffff, transparent: (data.opacity ?? 1) < 1, opacity: data.opacity ?? 1, flatShading: true }); }
