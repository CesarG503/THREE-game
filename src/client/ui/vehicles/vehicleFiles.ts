import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { placeModel, readModelTree } from "../../vehicles/VehicleModel";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { exportWithOriginalImages } from "../../vehicles/vehicleGltf";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import { isSupportedVehicle, normalizeVehicle, VEHICLE_SIGNALS, type Vec3, type VehicleDefinition } from "../../../../server/shared/vehicleContract";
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
	const extra = Object.fromEntries(Object.entries(vehicle ?? {}).filter(([key]) => !(key in definition) && key !== "rotors" && key !== "craft" && key !== "doors"));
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
	if (object.logicProperties != null && (typeof object.logicProperties !== "object" || Array.isArray(object.logicProperties))) throw new Error("Los datos del vehículo están dañados. No lo abrí.");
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
/** Shape, place and colour of what a file draws, whatever its order and names: tells whether somebody changed it since it left VIPER. */
export function modelMark(root: THREE.Object3D): string {
	root.updateMatrixWorld(true); const list: string[] = [], inverse = root.matrixWorld.clone().invert(), at = new THREE.Matrix4(), p = new THREE.Vector3();
	root.traverseVisible((node: any) => {
		if (!node.isMesh) return;
		const position = node.geometry.getAttribute("position"), color = node.geometry.getAttribute("color"), index = node.geometry.index, m = Array.isArray(node.material) ? node.material[0] : node.material; at.multiplyMatrices(inverse, node.matrixWorld);
		let a = 0, b = 0, c = 0; const n = index?.count ?? position.count;
		// Whole centimetres added up: the last decimals change when a file is written and read.
		for (let i = 0; i < n; i++) { const v = index ? index.getX(i) : i; p.fromBufferAttribute(position, v).applyMatrix4(at); if (color) c += color.getX(v) + color.getY(v) * 3 + color.getZ(v) * 7; a += p.x + p.y * 3 + p.z * 7; b += p.x * p.y + p.y * p.z * 3 + p.z * p.z; }
		list.push(`${n}:${(a / n).toFixed(2)}:${(b / n).toFixed(2)}:${(c / n).toFixed(2)}:${m.color?.getHexString() ?? ""}:${m.map ? 1 : 0}`);
	});
	let hash = 5381; for (const c of list.map((x) => x.replace(/-0\.00/g, "0.00")).sort().join("|")) hash = (hash * 33 ^ c.charCodeAt(0)) >>> 0; return `${list.length}-${hash.toString(36)}`;
}
const RIG = "viperVehicle", oldNodeName = (kind: string, id: string) => `viper_${kind}_${id.replace(/[^\w-]/g, (c) => `_${c.charCodeAt(0).toString(16)}`)}`;
// Fixed-width UTF-16 also distinguishes underscores from escaped characters.
const nodeName = (kind: string, id: string) => `viper_${kind}_v2_${Array.from({ length: id.length }, (_, i) => id.charCodeAt(i).toString(16).padStart(4, "0")).join("")}`;
/** What the file says about how it drives. Null when it was not made here or cannot be trusted. */
export function readGlbRig(source: THREE.Object3D): { document: VehicleDocument; untouched: boolean } | null {
	let raw: any = null; source.traverse((o) => { raw ??= o.userData?.[RIG] ?? null; });
	if (typeof raw !== "string" || raw.length > 400000) return null;
	try {
		const { definition, logic, mark } = JSON.parse(raw); if (!definition || !isSupportedVehicle(definition) || !logic || typeof logic !== "object" || Array.isArray(logic)) return null;
		if (definition.look?.kind === "glb") { delete definition.look.assetId; definition.look.path = ""; }
		return { document: documentFrom({ logicProperties: { ...logic, vehicle: definition } }), untouched: typeof mark === "string" && mark === modelMark(source) };
	} catch { return null; }
}
/** The same rig over the pieces of the file, found by the names they left with. */
export function rigOnFile({ definition: d, logic }: VehicleDocument, look: Extract<VehicleDefinition["look"], { kind: "glb" }>, tree: readonly { ref: string; name: string }[]): VehicleDocument & { lost: string[] } {
	const find = (kind: string, id: string) => {
		const peers = kind === "wheel" ? d.wheels : kind === "rotor" ? d.rotors ?? [] : kind === "door" ? d.doors ?? [] : [];
		const legacy = oldNodeName(kind, id), ambiguous = peers.filter((p) => oldNodeName(kind, p.id) === legacy).length > 1;
		for (const name of [nodeName(kind, id), ...(!ambiguous ? [legacy] : [])]) {
			const matches = tree.filter((n) => n.name === name || new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\.?\\d{3}|_\\d+)$`).test(n.name));
			if (matches.length) return matches.length === 1 ? matches[0].ref : undefined;
		}
		return undefined;
	}, lost: string[] = [], signals: Record<string, any> = {};
	// A signal can be on several pieces, some of them inside a door or a lever.
	for (const s of VEHICLE_SIGNALS) { const name = nodeName("lamp", s), own = new RegExp(`^${name}(?:\\.?\\d{3}|_\\d+)?$`), all = tree.filter((n) => own.test(n.name)); if (all.length) for (const n of all) signals[n.ref] = s; else { const ref = find("lamp", s); if (ref) signals[ref] = s; } }
	const next: any = structuredClone(d), steering = find("steering", "steering");
	next.look = { ...look, ...(Object.keys(signals).length ? { signals } : {}), ...(steering ? { steering } : {}) };
	for (const w of next.wheels) { const node = find("wheel", w.id); if (node) { w.node = node; w.style = "none"; } else { const unseen = d.look.kind === "glb" && !w.node && w.style === "none"; delete w.node; w.style = "none"; if (!unseen) lost.push("Una rueda ya no está en el archivo."); } delete w.arm; }
	// The belt of the file is a still picture of the one that moves.
	const still = ["izquierda", "derecha"].flatMap((side) => find("track", side) ?? []); if (next.tracks) { if (still.length === 2) next.look.hidden = [...new Set([...(next.look.hidden ?? []), ...still])]; else if (d.look.kind !== "glb") next.tracks.style = "none"; }
	for (const r of next.rotors ?? []) { const node = find("rotor", r.id); if (node) r.node = node; else { const own = d.look.kind !== "glb" || !!r.node; delete r.node; if (own) lost.push("Un rotor ya no está en el archivo."); } }
	for (const link of next.links ?? []) { const node = find("link", link.id); if (node) link.node = node; else { delete link.node; lost.push("Un instrumento o una palanca ya no está en el archivo."); } }
	for (const door of next.doors ?? []) { const node = find("door", door.id); if (node) door.node = node; else { delete door.node; lost.push("Una puerta ya no está en el archivo."); } }
	return { definition: normalizeVehicle(next), logic, lost: [...new Set(lost)] };
}
/** Only what is seen: no guides, no rider, no colliders, no names of accounts or files. With `document`, its rig travels inside and comes back when it is imported. */
export async function vehicleGlb(visual: VehicleVisual, name: string, document?: VehicleDocument): Promise<ArrayBuffer> {
	const root = new THREE.Group(), owned: { dispose(): void }[] = [], groups = new Map<string, THREE.Group>();
	root.name = name;
	/** Moving things keep their own piece, turned around where they turn. */
	const home = (node: THREE.Object3D): THREE.Group => {
		const d = document?.definition; if (!d) return root;
		let key = "", at: readonly number[] = [0, 0, 0]; const chain: { key: string; at?: readonly number[] }[] = [];
		for (let n: THREE.Object3D | null = node; n && n !== visual; n = n.parent) { const i = visual.wheelObjects.indexOf(n); if (i >= 0 && d.wheels[i]) { key = nodeName("wheel", d.wheels[i].id); at = d.wheels[i].position; chain.push({ key, at }); break; } const tag = n.userData.rig as [string, string, number[]] | undefined; if (tag) { chain.push({ key: nodeName(tag[0], tag[1]), at: tag[2] }); if (!key) { key = chain.at(-1)!.key; at = tag[2]; } } if (n.userData.signal && !chain.length) chain.push({ key: nodeName("lamp", n.userData.signal) }); }
		if (!chain.length) return root;
		// A lamp in a door or a needle in a steering wheel goes with it: those keep the place they hang from.
		if (chain.length > 1 && (!chain[0].at || document!.definition.links?.some((l) => nodeName("link", l.id) === chain[0].key))) {
			let into: THREE.Group = root, path = "", from: readonly number[] = [0, 0, 0];
			for (const step of chain.reverse()) {
				path += `/${step.key}`; let group = groups.get(path) ?? (into === root ? groups.get(step.key) : undefined); const place = step.at ?? from;
				if (!group) { group = new THREE.Group(); group.name = step.key; group.position.fromArray(place.map((v, i) => v - from[i])); into.add(group); group.updateWorldMatrix(true, false); groups.set(path, group); if (into === root) groups.set(step.key, group); }
				into = group; from = place;
			}
			return into;
		}
		if (!key) key = chain[0].key;
		let group = groups.get(key); if (!group) { group = new THREE.Group(); group.name = key; group.position.fromArray(at as number[]); group.updateMatrixWorld(true); groups.set(key, group); root.add(group); } return group;
	};
	visual.updateMatrixWorld(true);
	const inverse = visual.matrixWorld.clone().invert(), used = new Map<string, number>();
	const model = document?.definition.look.kind === "glb" ? visual.model : null;
	let clips = model?.animations ?? [];
	if (model) {
		const copy = cloneSkeleton(model), matrix = inverse.clone().multiply(model.matrixWorld);
		copy.matrixAutoUpdate = false; copy.matrix.copy(matrix); matrix.decompose(copy.position, copy.quaternion, copy.scale);
		copy.traverse((node: any) => { const tag = node.userData.rig as [string, string] | undefined; if (tag && !node.isBone) node.name = nodeName(tag[0], tag[1]); node.userData = {}; });
		root.add(copy);
		const visible = new Set<THREE.Object3D>(); root.traverseVisible((node) => visible.add(node));
		copy.traverseVisible((node: any) => { if (node.isSkinnedMesh && node.skeleton.bones.some((bone: THREE.Bone) => !visible.has(bone))) throw new Error("Un hueso necesario está oculto o fuera del modelo. No exporté el vehículo."); });
		const originals: THREE.Object3D[] = [], copies: THREE.Object3D[] = [], lost: string[] = []; model.traverse((n) => originals.push(n)); copy.traverse((n) => copies.push(n));
		clips = clips.map((clip) => { const next = clip.clone(); next.tracks = next.tracks.filter((track) => {
			const binding = THREE.PropertyBinding.parseTrackName(track.name); let target: any = THREE.PropertyBinding.findNode(model, binding.nodeName);
			if (binding.objectName === "bones") target = target?.skeleton?.getBoneByName(binding.objectIndex);
			const matched = copies[originals.indexOf(target)];
			if (!matched || !visible.has(matched) || !["position", "quaternion", "scale", "morphTargetInfluences"].includes(binding.propertyName)) { lost.push(`${clip.name}: ${track.name}`); return false; }
			track.name = matched.uuid + "." + binding.propertyName + (binding.propertyIndex !== undefined ? `[${binding.propertyIndex}]` : ""); return true;
		}); return next; }).filter((clip) => clip.tracks.length);
		if (lost.length) alert(`No encontré destino para estas pistas: ${lost.join(", ")}.`);
	}
	visual.traverseVisible((node: any) => {
		if (!node.isMesh) return;
		for (let parent = node; parent && parent !== visual; parent = parent.parent) if (parent === model) return;
		if (node.isSkinnedMesh || node.morphTargetInfluences) throw new Error("No se puede conservar el esqueleto o los morphs de una pieza separada. No exporté el vehículo.");
		for (let parent = node; parent && parent !== visual; parent = parent.parent) if (!parent.visible) return;
		const pieces = splitFinishes(node.geometry) ?? [{ geometry: node.geometry.clone() as THREE.BufferGeometry, material: node.material }];
		const add = (matrix: THREE.Matrix4, color?: THREE.Color, from: THREE.Object3D = node) => { for (const piece of pieces) {
			const base = (node.parent?.name || node.name || "pieza").slice(0, 60), n = (used.get(base) ?? 0) + 1; used.set(base, n);
			const material = color ? Object.assign((piece.material as THREE.Material).clone(), { color: color.clone() }) : piece.material, mesh = new THREE.Mesh(piece.geometry, material); if (color) owned.push(material as THREE.Material);
			mesh.geometry.userData = {}; owned.push(mesh.geometry);
			mesh.name = n > 1 ? `${base}-${n}` : base; const into = home(from); mesh.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, matrix).premultiply(into.matrixWorld.clone().invert())); into.add(mesh);
		} };
		// A belt is one piece in the file, not a hundred plates.
		if (node.userData.track) {
			const m = new THREE.Matrix4(), c = new THREE.Color(), plates = Array.from({ length: node.count }, (_, i) => { node.getMatrixAt(i, m); return (node.geometry as THREE.BufferGeometry).clone().applyMatrix4(m); }), geometry = mergeGeometries(plates); for (const plate of plates) plate.dispose(); for (const piece of pieces) piece.geometry.dispose();
			node.getColorAt(0, c); const material = Object.assign((node.material as THREE.Material).clone(), { color: c }), mesh = new THREE.Mesh(geometry, material); mesh.name = nodeName("track", node.userData.track); mesh.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, node.matrixWorld)); owned.push(geometry, material); root.add(mesh); return;
		}
		if (node.isInstancedMesh) for (let i = 0; i < node.count; i++) { const m = new THREE.Matrix4(), c = new THREE.Color(1, 1, 1); node.getMatrixAt(i, m); if (node.instanceColor) node.getColorAt(i, c); add(m.premultiply(node.matrixWorld), c, node.userData.wheelsOf ? visual.wheelObjects[node.userData.wheelsOf[i]] : node); }
		else add(node.matrixWorld);
	});
	if (document) {
		const { vehicle, ...logic } = vehicleProperties(document), definition: any = structuredClone(vehicle ?? document.definition); if (definition.look.kind === "glb") { delete definition.look.assetId; delete definition.look.path; definition.look.path = ""; }
		root.userData[RIG] = JSON.stringify({ definition, logic, mark: modelMark(root) });
	}
	try { return model ? await exportWithOriginalImages(root, clips, undefined, undefined, true) : await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true, animations: clips }) as ArrayBuffer; }
	finally { for (const thing of new Set(owned)) thing.dispose(); }
}
export function download(data: BlobPart, name: string, type: string) {
	const blob = new Blob([data], { type }); if (type === "model/gltf-binary" && blob.size > MAX_MODEL) alert(`El archivo pesa ${(blob.size / 1048576).toFixed(2)} MB y supera el límite de importación de 25 MB.`);
	const url = URL.createObjectURL(blob), link = document.createElement("a");
	link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export const fileName = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "vehiculo";

type GlbLook = Extract<VehicleDefinition["look"], { kind: "glb" }>;
const TURNS: Vec3[] = [[0, 0, 0], [0, 90, 0], [0, -90, 0], [0, 180, 0], [-90, 0, 0], [90, 0, 0]];
/**
 * How a model that left VIPER has to be placed so that its rig fits again: other programs turn it, change its unit or move
 * its origin. The pieces with a name say where they were; without them, only the measures do. Null when nothing fits.
 */
export function placeOnRig(source: THREE.Object3D, document: VehicleDocument): GlbLook | null {
	const { definition: d } = document, middle = (list: Vec3[]) => [0, 1, 2].map((i) => list.reduce((sum, v) => sum + v[i], 0) / list.length) as Vec3, spread = (list: Vec3[], m: Vec3) => Math.sqrt(list.reduce((sum, v) => sum + v.reduce((s, n, i) => s + (n - m[i]) ** 2, 0), 0) / list.length);
	let best: GlbLook | null = null, least = Math.max(...d.size) * 0.09;
	for (const rotation of TURNS) {
		const bare: GlbLook = { kind: "glb", path: "", rotation, scale: 1, offset: [0, 0, 0], hidden: [], tints: {} }, tree = readModelTree(placeModel(source, bare)), found = rigOnFile(document, bare, tree).definition, boxOf = new Map(tree.map((n) => [n.ref, n.box]));
		const pairs = ([[d.wheels, found.wheels], [d.rotors ?? [], found.rotors ?? []]] as { id: string; position: Vec3; node?: string }[][][]).flatMap(([was, now]) => now.flatMap((x) => { const box = x.node && boxOf.get(x.node), old = was.find((y) => y.id === x.id); return box && old ? [{ now: box.min.map((v, i) => (v + box.max[i]) / 2) as Vec3, was: old.position }] : []; }));
		const { min, max } = tree[0].box, size = max.map((v, i) => v - min[i]) as Vec3, tries: [number, Vec3][] = [[1, [0, 0, 0]]];
		if (pairs.length > 1) { const a = middle(pairs.map((p) => p.now)), b = middle(pairs.map((p) => p.was)), wide = spread(pairs.map((p) => p.now), a); if (wide > 1e-6) { const k = spread(pairs.map((p) => p.was), b) / wide; tries.push([k, b.map((v, i) => v - a[i] * k) as Vec3]); } }
		const k = Math.max(...d.size) / Math.max(1e-6, ...size); tries.push([k, min.map((v, i) => -(v + max[i]) / 2 * k) as Vec3]);
		for (const [scale, offset] of tries) {
			// The blades of a rotor reach beyond the measures of the vehicle: with pieces to go by, the box only breaks ties.
			// The middle one, so that a wheel somebody moved does not drag the rest with it.
			const off = pairs.map((p) => Math.hypot(...p.now.map((v, i) => v * scale + offset[i] - p.was[i]))).sort((x, y) => x - y), error = (off[Math.floor(off.length / 2)] ?? 0) + size.reduce((sum, v, i) => sum + Math.abs(v * scale - d.size[i]), 0) / (off.length > 1 ? 60 : 6);
			if (error < least - 0.005) { least = error; best = { ...bare, scale: Number(scale.toFixed(6)), offset: offset.map((v) => Number(v.toFixed(4)) + 0) as Vec3 }; }
		}
	}
	return best;
}
/** Wheels that somebody moved in another program: the rig goes to where they are now. Says how many. */
export function followPieces(d: VehicleDefinition, tree: readonly { ref: string; box: { min: Vec3; max: Vec3 } }[]): number {
	let moved = 0;
	for (const w of d.wheels) { const box = w.node && tree.find((n) => n.ref === w.node)?.box; if (!box) continue; const at = box.min.map((v, i) => Number(((v + box.max[i]) / 2).toFixed(3))) as Vec3; if (Math.hypot(...at.map((v, i) => v - w.position[i])) > 0.04) { w.position = at; moved++; } }
	return moved;
}
