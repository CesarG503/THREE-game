import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { normalizeVehicle } from "../../../../server/shared/vehicleContract";
import { PrefabSerializer } from "../../editor/prefabs/PrefabSerializer";
import type { PrefabDataPayload } from "../../editor/prefabs/PrefabTypes";
import { normalizeMotorbikeSettings } from "../../vehicles/MotorbikeSettings";
import type { VehicleVisual } from "../../vehicles/VehicleModel";
import type { VehicleDocument } from "./vehicleDraft";

export const VEHICLE_CATEGORY = "vehiculos";
/** What a run leaves behind and must not travel with the vehicle. */
const TEMPORARY = ["vehicleDriver", "vehiclePassenger", "vehiclePassenger2", "vehiclePassenger3", "vehicleMotion", "currentDurability"];

export function vehicleProperties({ definition, logic }: VehicleDocument): Record<string, any> {
	const props: Record<string, any> = { ...structuredClone(logic) };
	for (const key of TEMPORARY) delete props[key];
	const settings: any = normalizeMotorbikeSettings({ ...props, vehicle: definition });
	settings.vehicle = structuredClone(definition); settings.consumableUse = settings.maxConsumableUse;
	return settings;
}
/** The prefab the rest of the editor already knows how to place, copy, save and share. */
export function vehiclePayload(document: VehicleDocument): PrefabDataPayload {
	const { name, size: [x, y, z] } = document.definition, id = "vehiculo";
	const objects = [{ uuid: id, type: "motorbike", color: 0xffffff, pos: { x: 0, y: y / 2, z: 0 }, rot: { x: 0, y: 0, z: 0 }, originalScale: { x, y, z }, logicProperties: vehicleProperties(document), customName: name, parentId: null, order: 0 }];
	return { format: "viper-prefab", schemaVersion: "1.0", name, category: VEHICLE_CATEGORY, pivot: { x: 0, y: 0, z: 0 }, hierarchy: [{ id, name, type: "motorbike", parentId: null, order: 0, isGroup: false, customName: name }], objects, dependencies: PrefabSerializer.extractDependencies(objects) };
}
export function documentFrom(object: { originalScale?: { x: number; y: number; z: number }; logicProperties?: any }, prefabId?: string): VehicleDocument {
	const { vehicle, ...logic } = structuredClone(object.logicProperties ?? {}), size = object.originalScale;
	const definition = normalizeVehicle(vehicle ?? { name: "Motocicleta VIPER", controller: "motorbike", profile: "custom", look: { kind: "motorbike" }, ...(size ? { size: [size.x, size.y, size.z] } : {}) });
	return { definition, logic, ...(prefabId ? { prefabId } : {}) };
}
export function readVehiclePackage(raw: unknown): VehicleDocument {
	const { valid, data, error } = PrefabSerializer.validateAndParse(raw);
	if (!valid || !data) throw new Error(error || "El archivo no es un vehículo de VIPER.");
	const object = data.objects.find((o) => o.type === "motorbike");
	if (!object) throw new Error("El archivo es un prefab, pero no tiene ningún vehículo.");
	return documentFrom(object);
}
/** Only what is seen: no guides, no rider, no colliders, no names of accounts or files. */
export async function vehicleGlb(visual: VehicleVisual, name: string): Promise<ArrayBuffer> {
	const root = new THREE.Group(), owned: THREE.BufferGeometry[] = [];
	root.name = name;
	visual.updateMatrixWorld(true);
	const inverse = visual.matrixWorld.clone().invert(), used = new Map<string, number>();
	visual.traverseVisible((node: any) => {
		if (!node.isMesh) return;
		for (let parent = node; parent && parent !== visual; parent = parent.parent) if (!parent.visible) return;
		const add = (matrix: THREE.Matrix4, color?: THREE.Color) => {
			const base = (node.parent?.name || node.name || "pieza").slice(0, 60), n = (used.get(base) ?? 0) + 1; used.set(base, n);
			const material = color ? Object.assign(node.material.clone(), { color: color.clone() }) : node.material, mesh = new THREE.Mesh(node.geometry.clone(), material);
			mesh.geometry.userData = {}; owned.push(mesh.geometry);
			mesh.name = n > 1 ? `${base}-${n}` : base; mesh.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, matrix)); root.add(mesh);
		};
		if (node.isInstancedMesh) for (let i = 0; i < node.count; i++) { const m = new THREE.Matrix4(), c = new THREE.Color(1, 1, 1); node.getMatrixAt(i, m); if (node.instanceColor) node.getColorAt(i, c); add(m.premultiply(node.matrixWorld), c); }
		else add(node.matrixWorld);
	});
	try { return await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true }) as ArrayBuffer; }
	finally { for (const geometry of owned) geometry.dispose(); }
}
export function download(data: BlobPart, name: string, type: string) {
	const url = URL.createObjectURL(new Blob([data], { type })), link = document.createElement("a");
	link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export const fileName = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "vehiculo";
