import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { isSupportedVehicle, normalizeVehicle, type VehicleDefinition } from "../../../../server/shared/vehicleContract";
import { PrefabSerializer } from "../../editor/prefabs/PrefabSerializer";
import type { PrefabDataPayload } from "../../editor/prefabs/PrefabTypes";
import { normalizeMotorbikeSettings } from "../../vehicles/MotorbikeSettings";
import { splitFinishes } from "../../vehicles/vehicleParts";
import type { VehicleVisual } from "../../vehicles/VehicleModel";
import type { VehicleDocument } from "./vehicleDraft";

export const VEHICLE_CATEGORY = "vehiculos";
/** What a run leaves behind and must not travel with the vehicle. */
const TEMPORARY = ["vehicleDriver", "vehiclePassenger", "vehiclePassenger2", "vehiclePassenger3", "vehicleMotion", "currentDurability"];

const PLAIN_NAME = "Motocicleta VIPER";
const plain = (size: readonly number[]) => normalizeVehicle({ name: PLAIN_NAME, controller: "motorbike", profile: "custom", look: { kind: "motorbike" }, size });
/** What an object without a definition opens as, whatever its name. */
const isPlainMotorbike = (d: VehicleDefinition) => d.look.kind === "motorbike" && d.profile === "custom" && JSON.stringify({ ...d, name: "" }) === JSON.stringify({ ...plain(d.size), name: "" });

export function vehicleProperties({ definition, logic, extra }: VehicleDocument): Record<string, any> {
	const props: Record<string, any> = { ...structuredClone(logic) };
	for (const key of TEMPORARY) delete props[key];
	const settings: any = normalizeMotorbikeSettings(props);
	// The motorcycle of always, untouched in what the Studio adds, is saved as it was: older versions keep reading it.
	if (isPlainMotorbike(definition)) delete settings.vehicle; else settings.vehicle = { ...structuredClone(extra), ...structuredClone(definition) };
	return settings;
}
/** The prefab the rest of the editor already knows how to place, copy, save and share. */
export function vehiclePayload(document: VehicleDocument): PrefabDataPayload {
	const { name, size: [x, y, z] } = document.definition, id = "vehiculo", settings = vehicleProperties(document);
	// Fuel spent in a run is filled again; the amount somebody chose for the start is theirs.
	if (TEMPORARY.some((key) => key in document.logic)) settings.consumableUse = settings.maxConsumableUse;
	const objects = [{ uuid: id, type: "motorbike", color: 0xffffff, pos: { x: 0, y: y / 2, z: 0 }, rot: { x: 0, y: 0, z: 0 }, originalScale: { x, y, z }, logicProperties: settings, customName: name, parentId: null, order: 0 }];
	return { format: "viper-prefab", schemaVersion: "1.0", name, category: VEHICLE_CATEGORY, pivot: { x: 0, y: 0, z: 0 }, hierarchy: [{ id, name, type: "motorbike", parentId: null, order: 0, isGroup: false, customName: name }], objects, dependencies: PrefabSerializer.extractDependencies(objects) };
}
/** Opens what is in the map or in a file. What this version does not know is refused, never opened as something else. */
export function documentFrom(object: { originalScale?: { x: number; y: number; z: number }; logicProperties?: any; customName?: string }, prefabId?: string): VehicleDocument {
	const { vehicle, ...logic } = structuredClone(object.logicProperties ?? {}), size = object.originalScale;
	if (vehicle && !isSupportedVehicle(vehicle)) throw new Error("Ese vehículo es de una versión más nueva de VIPER. No lo cambié.");
	const definition = vehicle ? normalizeVehicle(vehicle) : { ...plain(size ? [size.x, size.y, size.z] : [0.85, 1.25, 2.4]), name: object.customName?.slice(0, 60).trim() || PLAIN_NAME };
	// Fields written by a later minor change stay where they were.
	const extra = Object.fromEntries(Object.entries(vehicle ?? {}).filter(([key]) => !(key in definition) && key !== "rotors" && key !== "craft"));
	return { definition, logic, ...(Object.keys(extra).length ? { extra } : {}), ...(prefabId ? { prefabId } : {}) };
}
export function readVehiclePackage(raw: unknown): VehicleDocument {
	let json: any = raw;
	if (typeof raw === "string") try { json = JSON.parse(raw); } catch { throw new Error("No se puede leer este archivo: está incompleto o no es un vehículo de VIPER."); }
	if (json?.format !== "viper-prefab" && json?.format !== "viper-prefab-package") throw new Error("Este archivo no es un vehículo de VIPER.");
	const { valid, data, error } = PrefabSerializer.validateAndParse(json);
	if (!valid || !data) throw new Error(error || "El archivo no es un vehículo de VIPER.");
	const object = data.objects.find((o) => o.type === "motorbike");
	if (!object) throw new Error("El archivo es un prefab, pero no tiene ningún vehículo.");
	return documentFrom(object);
}
const MAX_MODEL = 25 * 1024 * 1024;
const sha256 = async (data: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", data as BufferSource))].map((n) => n.toString(16).padStart(2, "0")).join("");
/**
 * The same package with the imported model inside, so that it opens from another account or another installation.
 * Older versions read the vehicle and ignore the model.
 */
export async function withModel(packageJson: string, data: ArrayBuffer): Promise<string> {
	const bytes = new Uint8Array(data); if (bytes.length > MAX_MODEL) throw new Error("El modelo supera los 25 MB y no entra en el paquete.");
	let text = ""; for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return JSON.stringify({ ...JSON.parse(packageJson), vehicleModel: { type: "model/gltf-binary", bytes: bytes.length, sha256: await sha256(bytes), data: btoa(text) } });
}
/** The model a package brings, checked against what the package says about it. Null when it brings none. */
export async function packedModel(raw: string): Promise<ArrayBuffer | null> {
	let model: any; try { model = JSON.parse(raw)?.vehicleModel; } catch { return null; }
	if (model === undefined || model === null) return null;
	const damaged = () => new Error("El modelo que trae el paquete está dañado. No lo abrí.");
	if (typeof model !== "object" || model.type !== "model/gltf-binary" || typeof model.data !== "string" || !Number.isInteger(model.bytes) || model.bytes > MAX_MODEL || model.data.length > Math.ceil(MAX_MODEL / 3) * 4) throw damaged();
	let bytes: Uint8Array; try { const text = atob(model.data); bytes = Uint8Array.from(text, (c) => c.charCodeAt(0)); } catch { throw damaged(); }
	if (bytes.length !== model.bytes || String.fromCharCode(...bytes.subarray(0, 4)) !== "glTF" || await sha256(bytes) !== model.sha256) throw damaged();
	return bytes.buffer as ArrayBuffer;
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
		const whole = [{ geometry: node.geometry.clone() as THREE.BufferGeometry, material: node.material }], pieces = splitFinishes(node.geometry) ?? whole;
		const add = (matrix: THREE.Matrix4, color?: THREE.Color) => { for (const piece of pieces) {
			const base = (node.parent?.name || node.name || "pieza").slice(0, 60), n = (used.get(base) ?? 0) + 1; used.set(base, n);
			const material = color ? Object.assign((piece.material as THREE.Material).clone(), { color: color.clone() }) : piece.material, mesh = new THREE.Mesh(piece.geometry, material);
			mesh.geometry.userData = {}; owned.push(mesh.geometry);
			mesh.name = n > 1 ? `${base}-${n}` : base; mesh.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, matrix)); root.add(mesh);
		} };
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
