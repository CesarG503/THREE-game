import { BodyLife } from "./bodyLife";
import { leanContactFromPoints } from "./vehicleLeanContact";
import * as THREE from "three";
import { loadVehicleGltf } from "./vehicleGltf";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { nodeRef, VEHICLE_LIMITS, type MotionPose, type VehicleDefinition, type VehicleLook, type VehicleSignal, type VehicleWheel, type Vec3 } from "../../../server/shared/vehicleContract";
import { zoneResource } from "../map/MapVisualZones";
import { getAssetFileBlob } from "../platform/api";
import { createMotorbikeModel, type MotorbikeVisual } from "./MotorbikeModel";
import { buildParts, lampLevel, lampMaterials, partGroups, shareVehicleGeometry, wheelGeometry, type PartsMesh, type VehicleLamps } from "./vehicleParts";
import { beltThickness, TrackBelt } from "./trackBelt";
import { VehicleChainPath, VehicleMotions, type MotionInput } from "./vehicleMotions";
import { aplicar, disposeLinks, prepareGlow, type LinkBinding, type VehicleLinkState } from "./vehicleLinks";
import { joinVehicleMeshes } from "./vehicleMeshBatch";

export interface WheelPose { length: number; spin: number; steer: number }
export interface VehicleVisual extends MotorbikeVisual {
	setDefinition: (definition: VehicleDefinition | null) => void;
	/** Real state of the wheels. `turn` is the steering of the driver, -1 to 1. */
	poseWheels: (wheels: readonly WheelPose[] | null, turn: number) => void;
	/** Turns rotors and propellers. `power` 0–1. */
	spinRotors: (power: number, dt: number) => void;
	/** Headlights, brakes and boost. Costs nothing while nothing changes. */
	setLamps: (lamps: VehicleLamps) => void;
	setLinks: (state: VehicleLinkState) => void;
	animate?: (dt: number, state: MotionInput) => void;
	/** The way a long body came, to tell it to whoever arrives later. */
	chainTrail?: () => number[];
	motionProblems?: () => string[];
	/** Animations that came in the file. */
	clipNames?: () => string[];
	/** Plays one motion whatever the vehicle does, or stays in one pose. For whoever is making them. */
	previewMotion?: (id: string | null) => void;
	holdPose?: (pose: Record<string, MotionPose> | null) => void;
	anchorMatrix: (id: string, out: THREE.Matrix4) => boolean;
	/** How far the living body carries a point of the vehicle, at its design size. False when nothing does. */
	lifeMatrix?: (at: readonly number[], out: THREE.Matrix4) => boolean;
	/** 0 shut, 1 open. False when it has no such door. */
	openDoor: (id: string, amount: number) => boolean;
	wheelObjects: THREE.Object3D[];
	/** What the look is made of, without wheels: what picking and exporting read. */
	bodyGroup: THREE.Group;
	/** The model of the file, once loaded, in the vehicle's space. */
	model: THREE.Object3D | null;
	/** Called every time a file finishes loading, or fails. */
	onLoad?: (error?: string) => void;
	/** The pieces of the file as they came, for whoever edits it. */
	pieces?: ModelTreeNode[];
}

type GlbLook = Extract<VehicleLook, { kind: "glb" }>;
const sources = new Map<string, Promise<THREE.Group>>(), dead = new Set<string>();
/** One read of each file. The copies share its geometry and textures. */
export function loadVehicleFile(look: Pick<GlbLook, "assetId" | "path">): Promise<THREE.Group> {
	const key = fileKey(look);
	let source = sources.get(key);
	if (!source) {
		source = (async () => {
			const data = look.assetId ? await (await getAssetFileBlob(look.assetId)).arrayBuffer() : await fetch(look.path!).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); });
			return readVehicleFile(data);
		})();
		source.catch(() => sources.delete(key));
		keep(key, source);
	}
	return source;
}
/** One already read here does not have to come back from the server to be driven. */
export function rememberModel(look: Pick<GlbLook, "assetId" | "path">, source: THREE.Group) { keep(fileKey(look), Promise.resolve(source)); }
function keep(key: string, source: Promise<THREE.Group>) {
	sources.set(key, source); trim();
}
const fileKey = (look: Pick<GlbLook, "assetId" | "path">) => look.assetId ? `asset:${look.assetId}` : look.path!;
const users = new Map<string, number>();
/** The oldest go first, never one that is on the map: freed there, it would be sent to the card again in the next picture. */
function trim() {
	for (const [key, model] of sources) { if (sources.size <= 12) return; if (users.has(key)) continue; sources.delete(key); model.then(freeModel, () => {}); }
}
/** Keeps a file while a vehicle of the map shows it. Returns how to let go, which works once. */
export function holdModel(look: Pick<GlbLook, "assetId" | "path">): () => void {
	const key = fileKey(look); let held = true; users.set(key, (users.get(key) ?? 0) + 1);
	return () => { if (!held) return; held = false; const left = users.get(key)! - 1; if (left) users.set(key, left); else { users.delete(key); trim(); } };
}
/** Gives the graphics card its memory back. A copy that is still on the map uploads its pieces again by itself. */
export function freeModel(source: THREE.Object3D) {
	// Edges drawn as lines and clouds of points take as much as any mesh.
	source.traverse((node: any) => { if (!node.geometry || !node.material) return; node.geometry.dispose(); for (const m of Array.isArray(node.material) ? node.material : [node.material]) { for (const lit of glows.get(m) ?? []) if (lit !== m) lit.dispose(); for (const value of Object.values(m) as any[]) if (value?.isTexture) value.dispose(); m.dispose(); } });
}
/** The file must carry everything inside: an address to somewhere else is never followed. */
export function checkVehicleModel(data: ArrayBuffer) {
	const bad = () => new Error("El modelo está dañado o pide un archivo de fuera.");
	if (data.byteLength > 25 * 1024 * 1024 || data.byteLength < 12) throw bad();
	const view = new DataView(data); let json: any;
	try {
		if (view.getUint32(0, true) === 0x46546c67) {
			if (view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== data.byteLength || data.byteLength < 20) throw bad();
			const length = view.getUint32(12, true); if (view.getUint32(16, true) !== 0x4e4f534a || length > data.byteLength - 20) throw bad();
			json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, length)));
		} else json = JSON.parse(new TextDecoder().decode(data));
	} catch { throw bad(); }
	if (!json || typeof json !== "object" || Array.isArray(json)) throw bad();
	for (const list of [json.buffers, json.images]) if (Array.isArray(list)) for (const item of list) if (item?.uri !== undefined && (typeof item.uri !== "string" || !item.uri.startsWith("data:"))) throw bad();
}
export async function readVehicleFile(data: ArrayBuffer): Promise<THREE.Group> {
	checkVehicleModel(data);
	const { gltf } = await loadVehicleGltf(data).catch((cause: unknown) => { throw /^El modelo/.test((cause as Error)?.message ?? "") ? cause : new Error("El modelo está dañado y no se pudo leer.", { cause }); });
	gltf.scene.animations = gltf.animations; return gltf.scene;
}

/** Places a copy of the file as the look says: front to -Z, metres, moved to its place. */
export function placeModel(source: THREE.Object3D, look: GlbLook): THREE.Object3D {
	const model = clone(source);
	// The lamps of whoever drew it lit the whole map, not the vehicle: they stay in the file and out of the world.
	model.traverse((node: any) => { if (node.isLight) { if (node.children.some((x: any) => !node.target || x !== node.target)) node.layers.mask = 0; else node.visible = false; } });
	model.position.set(...look.offset);
	model.rotation.set(...(look.rotation.map(THREE.MathUtils.degToRad) as Vec3));
	model.scale.setScalar(look.scale);
	model.updateMatrixWorld(true);
	return model;
}
export function findNode(model: THREE.Object3D, ref: string): THREE.Object3D | null {
	const at = ref.indexOf(":"), path = ref.slice(0, at);
	let node: THREE.Object3D | undefined = model;
	if (path) for (const i of path.split("/")) node = node?.children[Number(i)];
	return node && node.name.slice(0, 60) === ref.slice(at + 1) ? node : null;
}
/** Materials in the order the file uses them: the index is what `tints` names. */
export function modelMaterials(model: THREE.Object3D): THREE.Material[] {
	const found = new Set<THREE.Material>();
	model.traverse((node: any) => { if (node.isMesh) for (const m of Array.isArray(node.material) ? node.material : [node.material]) found.add(m); });
	return [...found];
}

const discMaterial = new THREE.MeshBasicMaterial({ color: "#dfe9f0", transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
const rowMatrix = new THREE.Matrix4();
const wheelMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true });
const shadows = (object: THREE.Object3D) => object.traverse((node: any) => { if (node.isMesh) node.castShadow = node.receiveShadow = true; });
const armMaterial = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.4, flatShading: true }), ARM = new THREE.Color("#2b3138"), SPRING = new THREE.Color("#e6552f");
const from = new THREE.Vector3(), to = new THREE.Vector3(), way = new THREE.Vector3(), turnTo = new THREE.Quaternion(), linkMatrix = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
function link(mesh: THREE.InstancedMesh, index: number, a: THREE.Vector3, b: THREE.Vector3, thick: number) {
	const length = way.copy(b).sub(a).length();
	turnTo.setFromUnitVectors(UP, way.divideScalar(length || 1));
	mesh.setMatrixAt(index, linkMatrix.compose(a.add(b).multiplyScalar(0.5), turnTo, way.set(thick, length, thick)));
}
const MOTO_STEER = 0.35, WHEEL_TURNS = 2.6;

/** The map object of a vehicle. Without a definition it is exactly the motorcycle that always was. */
export function createVehicleModel(size: { x: number; y: number; z: number }, initial: VehicleDefinition | null, scene?: THREE.Scene): VehicleVisual {
	if (!initial) { const bike = createMotorbikeModel(size, scene) as VehicleVisual; bike.anchorMatrix = () => false; bike.motionProblems = () => []; return bike; }
	const lifeAt = new THREE.Vector3(); let leaning: ((lean: number) => number) | null = null;
	const root = new THREE.Group() as VehicleVisual, fitted = new THREE.Group(), body = new THREE.Group(), wheels = new THREE.Group();
	root.add(fitted); fitted.add(body, wheels);
	root.bodyGroup = body; root.wheelObjects = []; root.model = null;
	let definition = initial, dimensions = { ...size }, angle = 0, bike: MotorbikeVisual | null = null, steering: { pivot: THREE.Group; column: boolean } | null = null, generation = 0;
	let doors: THREE.Group[] = [], lamps: { mesh: THREE.Mesh; signal: VehicleSignal; levels: readonly (THREE.Material | THREE.Material[])[] }[] = [], lit: VehicleLamps = { on: false, braking: false, turbo: false };
	let rotors: { pivot: THREE.Group; disc: THREE.Mesh }[] = [];
	let joints = new Map<string, THREE.Object3D>(), segments = new Map<string, THREE.Object3D>(), motions: VehicleMotions | null = null, chain: VehicleChainPath | null = null;
	let ownGeometries: THREE.BufferGeometry[] = [], releaseBatch = () => {}, letGo = () => {};
	let batchSource: THREE.Object3D | null = null;
	let life: BodyLife | null = null;
	const buildLife = () => { life?.dispose(); life = definition.life && root.model && definition.look.kind === "glb" ? new BodyLife(definition.life, root, fitted, root.model) : null; };
	// A living body is bent piece by piece.
	const batch = () => { if (scene && !definition.life && batchSource && root.model) releaseBatch = joinVehicleMeshes(batchSource, root.model, definition, loadedClips, nodeAnchors); };
	let glbRig: { node: THREE.Object3D; parent: THREE.Object3D; index: number; pivot?: THREE.Object3D; rig: unknown }[] = [], loadedClips: readonly THREE.AnimationClip[] = [];
	let anchors = new Map<string, { node: THREE.Object3D; rest: THREE.Matrix4 }>(), nodeAnchors = new Map<string, THREE.Object3D>();
	let links: LinkBinding[] = [], linkState: VehicleLinkState = { values: {} }, linkPivots: { pivot: THREE.Group; original: THREE.Object3D; visible: boolean }[] = [], copies = new WeakMap<THREE.Object3D, THREE.Object3D>();
	let spins: THREE.Group[] = [], arms: THREE.InstancedMesh | null = null, armOf: number[] = [], belts: TrackBelt[] = [], rows: { mesh: THREE.InstancedMesh; of: number[] }[] = [];
	const marker = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x4d91aa, wireframe: true }));
	const bikeSize = () => ({ x: definition.size[0], y: definition.size[1], z: definition.size[2] });
	const captureAnchors = () => {
		anchors.clear(); root.updateWorldMatrix(true, true); const inverse = root.matrixWorld.clone().invert();
		const add = (id: string, node: THREE.Object3D) => anchors.set(id, { node, rest: inverse.clone().multiply(node.matrixWorld).invert() });
		root.traverse(node => { const rig = node.userData.rig; if (rig && ["door", "rotor", "link", "joint", "segment"].includes(rig[0])) add(rig[1], node); });
		for (const [ref, original] of nodeAnchors) add(`node:${ref}`, copies.get(original) ?? original);
	};
	const resetGlbRig = () => {
		motions?.dispose(); motions = null; chain = null; root.animate = undefined;
		for (const item of glbRig.reverse()) { if (item.node.parent !== item.parent) item.parent.attach(item.node); const children = item.parent.children, at = children.indexOf(item.node); if (at !== item.index) { children.splice(at, 1); children.splice(item.index, 0, item.node); } if (item.rig === undefined) delete item.node.userData.rig; else item.node.userData.rig = item.rig; item.pivot?.removeFromParent(); }
		glbRig = []; joints.clear(); segments.clear();
	};

	const buildWheels = () => {
		if (definition.look.kind === "glb") { disposeLinks(links); links = []; for (const item of linkPivots) { item.pivot.removeFromParent(); item.original.visible = item.visible; } linkPivots = []; copies = new WeakMap(); }
		else if (definition.look.kind === "parts") { disposeLinks(links, true); for (const binding of links) { binding.glow = undefined; binding.glowMeshes = undefined; binding.last = undefined; } }
		for (const belt of belts) belt.dispose(); for (const row of rows) row.mesh.dispose(); belts = []; rows = []; wheels.clear(); spins = []; root.wheelObjects = []; arms = null;
		definition.rotors?.forEach((rotor, i) => {
			// The part of the file that spins is taken from the body, as wheels do.
			const node = rotor.node && root.model ? findNode(root.model, rotor.node) : null, pivot = rotors[i]?.pivot;
			if (!node || !pivot) return;
			const hold = new THREE.Group(); hold.name = "rotor-node"; pivot.children.filter((c) => c.name === hold.name).forEach((c) => c.removeFromParent());
			pivot.add(hold); borrow(node, hold);
		});
		definition.doors?.forEach((door, i) => {
			const node = door.node && root.model ? findNode(root.model, door.node) : null; if (!node || !doors[i]) return;
			const hold = new THREE.Group(); doors[i].clear(); doors[i].add(hold); borrow(node, hold);
		});
		if (definition.look.kind === "glb" && root.model && definition.look.steering) {
			const node = findNode(root.model, definition.look.steering);
			if (node) {
				if (steering) steering.pivot.removeFromParent();
				const pivot = new THREE.Group(), hold = new THREE.Group(), box = new THREE.Box3(), column = definition.controller !== "motorbike";
				if (column) { node.updateWorldMatrix(true, true); box.setFromObject(node).applyMatrix4(body.matrixWorld.clone().invert()).getCenter(pivot.position); } else pivot.position.set(0, 0, definition.wheels.find((w) => w.steer)?.position[2] ?? -definition.size[2] * 0.35);
				pivot.userData.rig = ["steering", "steering", pivot.position.toArray()]; pivot.add(hold); body.add(pivot); borrow(node, hold); steering = { pivot, column };
			}
		}
		if (definition.look.kind === "motorbike") { wireLamps(); return; }
		const shared = new Map<THREE.BufferGeometry, number[]>();
		for (const wheel of definition.wheels) {
			const pivot = new THREE.Group(), spin = new THREE.Group();
			pivot.position.set(...wheel.position); pivot.add(spin); wheels.add(pivot);
			root.wheelObjects.push(pivot); spins.push(spin);
			const node = wheel.node && root.model ? findNode(root.model, wheel.node) : null;
			if (node) { pivot.updateWorldMatrix(true, true); borrow(node, spin); continue; }
			if (wheel.style === "none" || wheel.node) continue;
			const { style, width, color } = wheel, radius = definition.tracks?.style === "link" ? wheel.radius - beltThickness(wheel.radius) * 1.05 : wheel.radius;
			const roller = !!definition.tracks, geometry = shareVehicleGeometry(`${roller ? "roller" : "wheel"} ${style} ${radius} ${width} ${color}`, () => wheelGeometry(style, radius, width, color, roller));
			if (definition.wheels.length > 4) { shared.set(geometry, [...(shared.get(geometry) ?? []), spins.length - 1]); continue; }
			const mesh = new THREE.Mesh(geometry, wheelMaterial);
			mesh.castShadow = mesh.receiveShadow = true; mesh.userData.sharedMaterial = true; spin.add(mesh);
		}
		// Many equal wheels are one drawing.
		for (const [geometry, of] of shared) { const mesh = new THREE.InstancedMesh(geometry, wheelMaterial, of.length); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.userData.sharedMaterial = true; mesh.userData.wheelsOf = of; rows.push({ mesh, of }); wheels.add(mesh); }
		poseRows();
		if (definition.tracks?.style === "link") for (const side of [-1, 1]) { const rollers = definition.wheels.map((wheel, index) => ({ wheel, index })).filter(({ wheel }) => wheel.position[0] * side > 0); if (rollers.length > 1) { const belt = new TrackBelt(rollers, definition.tracks); belt.mesh.userData.track = side < 0 ? "izquierda" : "derecha"; belts.push(belt); wheels.add(belt.mesh); } }
		if (definition.look.kind === "glb" && root.model) buildGlbLinks();
		wireLamps();
		const glowingPivots = new Set(links.filter(binding => binding.link.motion === "glow").map(binding => binding.pivot));
		for (const binding of links) if (binding.link.motion === "glow" && !binding.glow) prepareGlow(binding, lamps, glowingPivots);
		aplicar(links, linkState);
		armOf = definition.wheels.flatMap((w, i) => (w.arm ? [i] : []));
		if (!armOf.length) return;
		// Two bars per wheel, all in one draw: the arm that swings and the spring that closes.
		arms = new THREE.InstancedMesh(shareVehicleGeometry("arm", () => new THREE.CylinderGeometry(0.5, 0.5, 1, 8)), armMaterial, armOf.length * 2);
		arms.castShadow = true; arms.frustumCulled = false; arms.userData.sharedMaterial = true;
		armOf.forEach((_, i) => { arms!.setColorAt(i * 2, ARM); arms!.setColorAt(i * 2 + 1, SPRING); });
		wheels.add(arms);
		poseArms();
	};
	const poseRows = () => {
		for (const { mesh, of } of rows) {
			of.forEach((index, i) => { const pivot = root.wheelObjects[index]; pivot.updateMatrix(); spins[index].updateMatrix(); mesh.setMatrixAt(i, rowMatrix.multiplyMatrices(pivot.matrix, spins[index].matrix)); });
			mesh.instanceMatrix.needsUpdate = true; mesh.boundingSphere = null;
		}
	};
	const poseArms = () => {
		if (!arms) return;
		armOf.forEach((index, i) => {
			const wheel = definition.wheels[index], hub = root.wheelObjects[index].position, side = Math.sign(wheel.position[0]) || 1;
			const inner = side * Math.max(0.05, Math.abs(wheel.position[0]) - wheel.width / 2 - 0.42), outer = hub.x - side * wheel.width * 0.4;
			link(arms!, i * 2, from.set(inner, wheel.position[1] + wheel.radius * 0.1, hub.z), to.set(outer, hub.y, hub.z), 0.07);
			link(arms!, i * 2 + 1, from.set(inner + side * 0.04, wheel.position[1] + wheel.radius * 0.85, hub.z), to.set(hub.x - side * (wheel.width * 0.5 + 0.08), hub.y + 0.03, hub.z), 0.1);
		});
		arms.instanceMatrix.needsUpdate = true;
	};
	/** Moves a part of the file under the wheel without moving it on screen. Both live in the vehicle's space. */
	const borrow = (node: THREE.Object3D, spin: THREE.Group) => {
		const pivot = spin.parent!.position, matrix = new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z).multiply(matrixIn(node, body));
		const copy = clone(node);
		mapCopies(node, copy);
		copy.matrixAutoUpdate = false; copy.matrix.copy(matrix); copy.visible = true;
		node.visible = false;
		spin.add(copy);
	};
	const mapCopies = (source: THREE.Object3D, copy: THREE.Object3D) => {
		copies.set(source, copy);
		for (let i = 0; i < source.children.length && i < copy.children.length; i++) mapCopies(source.children[i], copy.children[i]);
	};
	const buildGlbLinks = () => {
		const model = root.model!, errors: string[] = [], seen = new Set<THREE.Object3D>();
		const entries = (definition.links ?? []).map(link => ({ link, source: link.node ? findNode(model, link.node) : null })).sort((a, b) => (a.link.node?.split(":")[0].split("/").length ?? Infinity) - (b.link.node?.split(":")[0].split("/").length ?? Infinity));
		for (const { link, source } of entries) {
			if (!source || seen.has(source)) { errors.push(`${link.id}: nodo ausente o repetido`); continue; }
			seen.add(source);
			const node = copies.get(source) ?? source, parent = node.parent;
			if (!parent || !node.visible) { errors.push(`${link.id}: nodo oculto o sin padre`); continue; }
			body.updateWorldMatrix(true, true); node.updateWorldMatrix(true, true);
			const point = body.localToWorld(new THREE.Vector3(...link.pivot)), anchor = new THREE.Group(), pivot = new THREE.Group();
			anchor.position.copy(parent.worldToLocal(point)); anchor.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(body.getWorldQuaternion(new THREE.Quaternion())));
			pivot.userData.rig = ["link", link.id, link.pivot]; parent.add(anchor); anchor.add(pivot); pivot.updateWorldMatrix(true, false);
			const copy = clone(node); copy.matrixAutoUpdate = false; copy.matrix.copy(pivot.matrixWorld.clone().invert().multiply(node.matrixWorld)); pivot.add(copy);
			mapCopies(source, copy); linkPivots.push({ pivot: anchor, original: node, visible: node.visible }); node.visible = false;
			links.push({ link, pivot, base: pivot.position.clone() });
		}
		if (errors.length) root.userData.vehicleLinkErrors = errors; else delete root.userData.vehicleLinkErrors;
	};
	const buildGlbMotions = (model: THREE.Object3D, clips: readonly THREE.AnimationClip[]) => {
		const owned = new Set<THREE.Object3D>(), refs = [...definition.wheels, ...(definition.doors ?? []), ...(definition.rotors ?? []), ...(definition.links ?? []), ...(definition.joints ?? []), ...(definition.chain?.segments ?? [])];
		for (const item of refs) { const node = item.node && nodeAnchors.get(item.node); node?.traverse(child => owned.add(child)); }
		const claimed = new Set<string>([...definition.wheels, ...(definition.doors ?? []), ...(definition.rotors ?? []), ...(definition.links ?? [])].flatMap(item => item.node ? [item.node] : []));
		const pivotFor = (ref: string | undefined, point: readonly number[], parent?: THREE.Object3D) => {
			if (!ref || claimed.has(ref)) return null; claimed.add(ref);
			const original = nodeAnchors.get(ref), node = original && (copies.get(original) ?? original); if (!node?.parent) return null;
			const originalParent = node.parent, index = originalParent.children.indexOf(node), rig = node.userData.rig;
			if ((node as THREE.Bone).isBone) { if (parent && parent !== originalParent) parent.attach(node); glbRig.push({ node, parent: originalParent, index, rig }); return node; }
			const container = parent ?? node.parent, pivot = new THREE.Group(); body.updateWorldMatrix(true, true); container.updateWorldMatrix(true, false);
			pivot.position.copy(container.worldToLocal(body.localToWorld(new THREE.Vector3(...point as [number, number, number])))); pivot.quaternion.copy(container.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(body.getWorldQuaternion(new THREE.Quaternion())));
			container.add(pivot); pivot.updateWorldMatrix(true, false); pivot.attach(node); glbRig.push({ node, parent: originalParent, index, pivot, rig }); return pivot;
		};
		for (const joint of definition.joints ?? []) { const pivot = pivotFor(joint.node, joint.pivot, joint.parent ? joints.get(joint.parent) : undefined); if (pivot) { pivot.userData.rig = ["joint", joint.id, joint.pivot]; joints.set(joint.id, pivot); } }
		for (const segment of definition.chain?.segments ?? []) { const pivot = pivotFor(segment.node, [0, 0, segment.at]); if (pivot) { pivot.userData.rig = ["segment", segment.id, [0, 0, segment.at]]; segments.set(segment.id, pivot); } }
		motionOwned = owned; buildMotions();
		if (definition.chain?.segments.length) chain = new VehicleChainPath(definition.chain, root, segments, undefined, body);
		wireAnimate();
	};
	let motionOwned: ReadonlySet<THREE.Object3D> = new Set();
	const buildMotions = () => {
		motions?.dispose(); const model = root.model ?? undefined;
		motions = definition.motions?.length && (definition.look.kind === "parts" || model) ? new VehicleMotions(definition.motions, joints, model, model ? loadedClips : [], model ?? body, motionOwned) : null;
		root.userData.visualRestOnly = !definition.life && !(definition.motions ?? []).some(m => ["parked", "idle", "always"].includes(m.when));
	};
	const wireAnimate = () => { root.animate = motions || chain || life ? (dt, state) => { motions?.animate(dt, state); life?.animate(dt, state); if (chain && root.userData.vehicleTrail) { chain.follow(root.userData.vehicleTrail); delete root.userData.vehicleTrail; } chain?.update(dt, state.speed); } : undefined; root.chainTrail = chain ? () => chain?.trail() ?? [] : undefined; };
	/** Pieces that bend are cut finer: a change there needs the body made again. */
	const waves = (d: VehicleDefinition) => (d.motions ?? []).flatMap(m => m.play.kind === "wave" ? [m.play.joint ?? "*"] : []).sort();
	/** Finds again what lights up: pieces may have moved to a door or a steering wheel. */
	const wireLamps = () => {
		lamps = [];
		body.traverse((node: any) => { if (node.isMesh && node.userData.signal) lamps.push({ mesh: node, signal: node.userData.signal, levels: lampMaterials }); });
		const look = definition.look;
		if (look.kind === "glb" && root.model) for (const [ref, signal] of Object.entries(look.signals ?? {})) { const original = findNode(root.model, ref); (original && (copies.get(original) ?? original))?.traverse((node: any) => { if (node.isMesh && node.visible) { node.userData.signal = signal; lamps.push({ mesh: node, signal, levels: glowing(node.material) }); } }); }
		for (const lamp of lamps) lamp.mesh.material = lamp.levels[lampLevel(lamp.signal, lit)];
	};
	const buildRotors = () => {
		links = definition.look.kind === "parts" ? (definition.links ?? []).map((link) => { const pivot = new THREE.Group(); pivot.position.set(...link.pivot); pivot.userData.rig = ["link", link.id, link.pivot]; body.add(pivot); return { link, pivot, base: pivot.position.clone() }; }) : [];
		doors = (definition.doors ?? []).map((door) => { const pivot = new THREE.Group(); pivot.position.set(...door.hinge); pivot.userData.rig = ["door", door.id, door.hinge]; body.add(pivot); return pivot; });
		rotors = (definition.rotors ?? []).map((rotor) => {
			const pivot = new THREE.Group(), disc = new THREE.Mesh(shareVehicleGeometry(`disc ${rotor.axis}`, () => { const g = new THREE.CircleGeometry(1, 28); if (rotor.axis === "y") g.rotateX(-Math.PI / 2); else if (rotor.axis === "x") g.rotateY(Math.PI / 2); return g; }), discMaterial);
			pivot.userData.rig = ["rotor", rotor.id, rotor.position]; pivot.position.set(...rotor.position); disc.position.copy(pivot.position); disc.scale.setScalar(rotor.radius); disc.visible = false; disc.userData.sharedMaterial = disc.userData.ignoreRaycast = true; disc.raycast = () => {};
			body.add(pivot, disc);
			return { pivot, disc };
		});
	};
	const buildBody = () => {
		const current = ++generation, look = definition.look;
		releaseBatch(); releaseBatch = () => {}; batchSource = null; letGo(); letGo = () => {};
		disposeLinks(links); links = []; linkPivots = [];
		life?.dispose(); life = null; motions?.dispose(); glbRig = []; loadedClips = []; ownGeometries.forEach(g => g.dispose()); ownGeometries = []; body.clear(); marker.removeFromParent(); bike = null; steering = null; root.model = null; joints = new Map(); segments = new Map(); anchors.clear(); nodeAnchors.clear(); motions = null; chain = null; root.animate = undefined; buildRotors();
		root.userData.visualChain = !!definition.chain?.segments.length;
		root.userData.visualRestOnly = !definition.life && !(definition.motions ?? []).some(m => ["parked", "idle", "always"].includes(m.when)); root.userData.visualMotionSleep = 0.25;
		if (look.kind === "parts") {
			for (const joint of definition.joints ?? []) { const pivot = new THREE.Group(), parent = joint.parent && joints.get(joint.parent), origin = parent ? (definition.joints ?? []).find(j => j.id === joint.parent)!.pivot : [0, 0, 0]; pivot.position.set(joint.pivot[0] - origin[0], joint.pivot[1] - origin[1], joint.pivot[2] - origin[2]); pivot.userData.rig = ["joint", joint.id, joint.pivot]; (parent || body).add(pivot); joints.set(joint.id, pivot); }
			for (const segment of definition.chain?.segments ?? []) { const pivot = new THREE.Group(); pivot.position.z = segment.at; pivot.userData.rig = ["segment", segment.id, [0, 0, segment.at]]; body.add(pivot); segments.set(segment.id, pivot); }
			motionOwned = new Set(); buildMotions();
			if (definition.chain?.segments.length) chain = new VehicleChainPath(definition.chain, root, segments, undefined, body);
			wireAnimate();
		}
		delete root.userData.vehicleError;
		if (look.kind === "motorbike") { bike = createMotorbikeModel(bikeSize(), scene); body.add(bike); return; }
		if (look.kind === "parts") {
			let meshes: PartsMesh[] | null = null;
			const waveTargets = new Set((definition.motions ?? []).flatMap(m => m.play.kind === "wave" ? [m.play.joint ?? "*"] : [])), key = JSON.stringify(look.parts), groups = partGroups(look.parts), used = new Set<THREE.BufferGeometry>();
			const moving: PartsMesh[] = [];
			groups.forEach((group, i) => {
				const make = () => { meshes ??= buildParts(look.parts, waveTargets); const g = meshes[i].geometry; used.add(g); g.userData = { ...meshes[i].userData, material: meshes[i].material }; return g; };
				const follows = group.slice(0, group.lastIndexOf(":")), waving = waveTargets.has("*") || waveTargets.has(follows), geometry = waving ? make() : shareVehicleGeometry(`${group} ${key}`, make); if (waving) ownGeometries.push(geometry);
				const mesh = new THREE.Mesh(geometry, geometry.userData.material) as unknown as PartsMesh;
				mesh.userData = { ranges: geometry.userData.ranges, follows: geometry.userData.follows, sharedMaterial: true, ...(geometry.userData.signal ? { signal: geometry.userData.signal } : {}) } as PartsMesh["userData"];
				mesh.castShadow = !group.endsWith(":glass"); mesh.receiveShadow = true;
				const at = definition.rotors?.findIndex((r) => r.id === mesh.userData.follows) ?? -1;
				const door = definition.doors?.findIndex((r) => r.id === mesh.userData.follows) ?? -1;
				const linked = definition.links?.findIndex((r) => r.id === mesh.userData.follows) ?? -1;
				if (mesh.userData.follows === "steering") moving.push(mesh);
				else if (door >= 0) { mesh.position.set(...definition.doors![door].hinge).negate(); doors[door].add(mesh); }
				else if (at >= 0) { mesh.position.set(...definition.rotors![at].position).negate(); rotors[at].pivot.add(mesh); }
				else if (linked >= 0) { mesh.position.set(...definition.links![linked].pivot).negate(); links[linked].pivot.add(mesh); }
				else if (joints.has(mesh.userData.follows)) { const joint = definition.joints!.find(j => j.id === mesh.userData.follows)!; mesh.position.set(...joint.pivot).negate(); joints.get(joint.id)!.add(mesh); }
				else if (segments.has(mesh.userData.follows)) { const segment = definition.chain!.segments.find(s => s.id === mesh.userData.follows)!; mesh.position.z = -segment.at; segments.get(segment.id)!.add(mesh); }
				else body.add(mesh);
			});
			if (meshes) for (const item of meshes as PartsMesh[]) if (!used.has(item.geometry)) item.geometry.dispose();
			if (!moving.length) return;
			// A motorcycle turns its whole front around the front wheel; anything else turns a steering wheel on its own axis.
			const column = definition.controller !== "motorbike", pivot = new THREE.Group(), front = definition.wheels.find((w) => w.steer);
			if (column) { const box = new THREE.Box3(); for (const m of moving) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox!); } box.getCenter(pivot.position); }
			else pivot.position.set(0, 0, front?.position[2] ?? -definition.size[2] * 0.35);
			for (const mesh of moving) { mesh.position.copy(pivot.position).negate(); pivot.add(mesh); }
			pivot.userData.rig = ["steering", "steering", pivot.position.toArray()]; body.add(pivot); steering = { pivot, column };
			return;
		}
		root.add(marker); marker.material.color.setHex(0x4d91aa);
		zoneResource(scene, root, "model", (signal) => {
			if (scene) { const release = letGo = holdModel(look); signal.addEventListener("abort", release, { once: true }); }
			void loadVehicleFile(look).then((source) => {
				if (signal.aborted || generation !== current) return;
				const now = definition.look as GlbLook, model = placeModel(source, now);
				signal.addEventListener("abort", dress(model, now), { once: true }); shadows(model); model.traverse((node: any) => {
					if (node.isMesh && !Array.isArray(node.material)) node.userData.sharedMaterial = true;
					// Its bounds are those of the pose it was first measured in: a mount would vanish under its rider.
					if (node.isSkinnedMesh || node.morphTargetInfluences) node.frustumCulled = false;
				});
				const indexNodes = (node: THREE.Object3D, path: number[]) => { nodeAnchors.set(nodeRef(path, node.name), node); node.children.forEach((child, i) => indexNodes(child, [...path, i])); }; indexNodes(model, []);
				body.add(model); root.model = model; marker.removeFromParent();
				// Read before anything hangs from a pivot: a piece is found by its place in the file, and rigging moves it.
				root.pieces = root.onLoad ? readModelTree(model) : undefined;
				buildWheels();
				loadedClips = source.animations; buildGlbMotions(model, loadedClips);
				captureAnchors(); buildLife(); wireAnimate(); batchSource = source; batch();
				root.onLoad?.();
				signal.addEventListener("abort", () => { if (generation !== current) return; releaseBatch(); releaseBatch = () => {}; batchSource = null; life?.dispose(); life = null; motions?.dispose(); motions = null; chain = null; root.animate = undefined; anchors.clear(); model.removeFromParent();
					// Each copy of an animated body has bones of its own, and the card a picture of them.
					model.traverse((node: any) => { if (node.isSkinnedMesh) node.skeleton.dispose(); }); root.model = null; wheels.clear(); root.add(marker); }, { once: true });
			}).catch(() => {
				if (signal.aborted || generation !== current) return;
				marker.material.color.setHex(0xef4444);
				root.userData.vehicleError = "No se pudo cargar el modelo del vehículo.";
				root.onLoad?.(root.userData.vehicleError);
			});
		});
	};
	const dress = (model: THREE.Object3D, look: GlbLook) => {
		for (const ref of look.hidden) { const node = findNode(model, ref); if (node) node.visible = false; }
		if (!Object.keys(look.tints).length) return () => {};
		const own = new Map<THREE.Material, THREE.Material>();
		modelMaterials(model).forEach((material: any, i) => { if (look.tints[i] && material.color) { const copy = material.clone(); copy.color.set(look.tints[i]); own.set(material, copy); } });
		model.traverse((node: any) => { if (node.isMesh) node.material = Array.isArray(node.material) ? node.material.map((m: THREE.Material) => own.get(m) ?? m) : own.get(node.material) ?? node.material; });
		return () => own.forEach((copy) => copy.dispose());
	};

	root.resizeMotorbike = (next) => {
		dimensions = { ...next };
		leaning = null; fitted.scale.set(next.x / definition.size[0], next.y / definition.size[1], next.z / definition.size[2]);
		marker.scale.set(next.x, next.y, next.z);
	};
	root.setDefinition = (next) => {
		if (!next) return;
		const before = definition;
		releaseBatch(); releaseBatch = () => {};
		definition = next;
		const body = before.controller !== next.controller || JSON.stringify([before.look, before.rotors, before.doors, before.links, before.joints, waves(before), before.chain]) !== JSON.stringify([next.look, next.rotors, next.doors, next.links, next.joints, waves(next), next.chain]);
		if (body) buildBody(); else if (JSON.stringify([before.motions, before.life]) !== JSON.stringify([next.motions, next.life])) { buildMotions(); if (before.life || next.life) buildLife(); wireAnimate(); }
		if (body || before.wheels !== next.wheels || JSON.stringify(before.tracks) !== JSON.stringify(next.tracks)) {
			// Parts borrowed by the wheels go back to the body first.
			if (!body && root.model) { resetGlbRig(); root.model.traverse((node) => { node.visible = true; }); dress(root.model, next.look as GlbLook); }
			buildWheels();
			if (!body && root.model) buildGlbMotions(root.model, loadedClips);
			captureAnchors();
		}
		bike?.resizeMotorbike(bikeSize());
		root.resizeMotorbike(dimensions); batch();
	};
	root.poseWheels = (states, turn) => {
		if (steering) {
			if (steering.column) steering.pivot.quaternion.setFromAxisAngle(COLUMN, turn * WHEEL_TURNS);
			else steering.pivot.rotation.y = turn * MOTO_STEER;
		}
		for (let i = 0; i < spins.length; i++) {
			const wheel = definition.wheels[i], state = states?.[i], pivot = root.wheelObjects[i];
			pivot.position.y = wheel.position[1] + (state ? state.length * definition.size[1] / dimensions.y : 0);
			pivot.rotation.y = state ? state.steer : wheel.steer ? turn * MOTO_STEER : 0;
			spins[i].rotation.x = state ? -state.spin : angle;
		}
		poseRows();
		if (states) { poseArms(); for (const belt of belts) belt.pose(states, definition.size[1] / dimensions.y); }
	};
	root.spinRotors = (power, dt) => {
		definition.rotors?.forEach((rotor, i) => {
			const { pivot, disc } = rotors[i];
			pivot.rotation[rotor.axis] = (pivot.rotation[rotor.axis] + (rotor.reverse ? -power : power) * rotor.speed * Math.PI * 2 * dt) % (Math.PI * 2);
			// Past a certain speed the eye sees a disc and not blades.
			disc.visible = power > 0.45;
		});
	};
	root.setLamps = (next) => {
		if (!lamps.some(lamp => lampLevel(lamp.signal, next) !== lampLevel(lamp.signal, lit))) return;
		for (const lamp of lamps) {
			const level = lampLevel(lamp.signal, next);
			if (level !== lampLevel(lamp.signal, lit)) lamp.mesh.material = lamp.levels[level];
		}
		lit = { ...next };
	};
	root.motionProblems = () => motions?.problems() ?? [];
	root.clipNames = () => loadedClips.map((clip) => clip.name);
	root.previewMotion = (id) => motions?.preview(id);
	root.holdPose = (pose) => motions?.hold(pose);
	root.anchorMatrix = (id, out) => { const entry = anchors.get(id); if (!entry) return false; root.updateWorldMatrix(true, true); out.copy(root.matrixWorld).invert().multiply(entry.node.matrixWorld).multiply(entry.rest); return true; };
	root.lifeMatrix = (at, out) => { if (!life) return false; const p = life.move(lifeAt.fromArray(at)); out.makeTranslation((p.x - at[0]) * fitted.scale.x, (p.y - at[1]) * fitted.scale.y, (p.z - at[2]) * fitted.scale.z); return true; };
	root.setLinks = (state) => { linkState = { values: { ...state.values }, ...(state.ranges ? { ranges: Object.fromEntries(Object.entries(state.ranges).map(([key, range]) => [key, range && [...range]])) } : {}) }; aplicar(links, linkState); };
	root.addEventListener("removed", () => { generation++; letGo(); releaseBatch(); releaseBatch = () => {}; batchSource = null; disposeLinks(links); life?.dispose(); life = null; motions?.dispose(); ownGeometries.forEach(g => g.dispose()); ownGeometries = []; });
	root.openDoor = (id, amount) => {
		const i = definition.doors?.findIndex((d) => d.id === id) ?? -1; if (i < 0 || !doors[i]) return false;
		const { axis, angle } = definition.doors![i]; doors[i].rotation[axis] = angle * Math.PI / 180 * amount; return true;
	};
	/** A bike rolls over the shoulder of its tyres, whatever their width: without this the low side goes into the ground. */
	const tyreContact = () => {
		const points = new Map<string, { x: number; y: number }>(), v = new THREE.Vector3(), { x: wide, y: tall } = fitted.scale;
		spins.forEach((spin, i) => spin.traverse((node) => {
			const at = (node as THREE.Mesh).isMesh ? (node as THREE.Mesh).geometry.getAttribute("position") : null; if (!at) return;
			const matrix = matrixIn(node, spin), [px, py] = definition.wheels[i].position;
			for (let k = 0; k < at.count; k++) { v.fromBufferAttribute(at, k).applyMatrix4(matrix); const x = Math.round((px + v.x) * wide * 1000) / 1000, y = Math.round((py - Math.hypot(v.y, v.z)) * tall * 1000) / 1000; points.set(`${x},${y}`, { x, y }); }
		}));
		return leanContactFromPoints([...points.values()]);
	};
	root.animateMotorbike = (distance, turn, lean) => {
		if (bike) return bike.animateMotorbike(distance, turn, lean);
		fitted.rotation.z = lean; fitted.position.y = lean ? (leaning ??= tyreContact())(lean) : 0;
		angle = (angle - distance / Math.max(0.1, definition.wheels[0]?.radius ?? 0.3)) % (Math.PI * 2);
		root.poseWheels(null, turn);
	};
	buildBody(); buildWheels(); root.resizeMotorbike(size); captureAnchors();
	return root;
}
const glows = new WeakMap<THREE.Material, THREE.Material[]>();
/** The material of an imported lamp, off and with two strengths of light. One set for each material, whoever uses it. */
function glowing(material: THREE.Material | THREE.Material[]): (THREE.Material | THREE.Material[])[] {
	if (Array.isArray(material)) { const all = material.map((m) => glowing(m) as THREE.Material[]); return [0, 1, 2].map((level) => all.map((set) => set[level])); }
	let set = glows.get(material);
	if (!set) { const lit = (level: number) => { const copy: any = material.clone(); if (copy.emissive) { copy.emissive.copy(copy.color ?? WHITE).lerp(WHITE, 0.25); copy.emissiveIntensity = level; copy.emissiveMap ??= copy.map ?? null; } return copy as THREE.Material; }; set = [material, lit(0.45), lit(1.6)]; glows.set(material, set); glows.set(set[1], set); glows.set(set[2], set); }
	return set;
}
const WHITE = new THREE.Color("#ffffff");
const COLUMN = new THREE.Vector3(0, 0.45, 1).normalize();
function matrixIn(node: THREE.Object3D, ancestor: THREE.Object3D): THREE.Matrix4 {
	const matrix = new THREE.Matrix4();
	for (let n: THREE.Object3D | null = node; n && n !== ancestor; n = n.parent) { if (n.matrixAutoUpdate) n.updateMatrix(); matrix.premultiply(n.matrix); }
	return matrix;
}

export interface ModelTreeNode { ref: string; name: string; depth: number; triangles: number; box: { min: Vec3; max: Vec3 }; isMesh: boolean; scale: Vec3; parent?: string }
/** The pieces of a placed model, measured in the vehicle's space. */
export function readModelTree(root: THREE.Object3D): ModelTreeNode[] {
	root.updateWorldMatrix(true, true);
	const toLocal = root.parent ? root.parent.matrixWorld.clone().invert() : new THREE.Matrix4(), result: ModelTreeNode[] = [];
	const visit = (node: THREE.Object3D, path: number[], parent?: string): THREE.Box3 => {
		const ref = nodeRef(path, node.name), mesh = node as THREE.Mesh, box = new THREE.Box3(), at = result.length;
		const entry = { ref, name: node.name, depth: path.length, triangles: 0, isMesh: !!mesh.isMesh, scale: node.scale.toArray() as Vec3, ...(parent ? { parent } : {}) } as ModelTreeNode;
		result.push(entry);
		if (mesh.isMesh) {
			if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
			const placed = toLocal.clone().multiply(mesh.matrixWorld), position = mesh.geometry.getAttribute("position");
			// The box of a box grows when a piece is turned: a tilted or steered wheel is measured by its points.
			if (!position || [0, 4, 8].every((c) => { const axis = placed.elements.slice(c, c + 3).map(Math.abs), most = Math.max(...axis); return axis.filter((v) => v > most * 1e-4).length <= 1; })) box.copy(mesh.geometry.boundingBox!).applyMatrix4(placed);
			else { const point = new THREE.Vector3(), index = mesh.geometry.index; for (let i = 0; i < (index?.count ?? position.count); i++) box.expandByPoint(point.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(placed)); }
			entry.triangles = (mesh.geometry.index?.count ?? mesh.geometry.getAttribute("position")?.count ?? 0) / 3;
		}
		node.children.forEach((child, i) => box.union(visit(child, [...path, i], ref)));
		result[at].box = box.isEmpty() ? { min: [0, 0, 0], max: [0, 0, 0] } : { min: box.min.toArray() as Vec3, max: box.max.toArray() as Vec3 };
		return box;
	};
	visit(root, []);
	return result;
}

/**
 * Where a body rests on the ground, along its length: two short patches with nothing in between are wheels drawn in one
 * piece with it. `skip` are the pieces already known to be wheels.
 */
export function wheelsInBody(root: THREE.Object3D, size: Vec3, skip: ReadonlySet<string>): { front: number; rear: number } | null {
	root.updateWorldMatrix(true, true);
	const BINS = 48, touched = new Uint8Array(BINS), toLocal = root.parent ? root.parent.matrixWorld.clone().invert() : new THREE.Matrix4(), low = -size[1] / 2 + size[1] * 0.06, at = new THREE.Matrix4(), points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
	const bin = (z: number) => Math.min(BINS - 1, Math.max(0, Math.floor((z / size[2] + 0.5) * BINS)));
	const visit = (node: THREE.Object3D, path: number[]) => {
		if (skip.has(nodeRef(path, node.name))) return;
		const mesh = node as THREE.Mesh, position = mesh.isMesh ? mesh.geometry.getAttribute("position") : null;
		if (position) {
			at.multiplyMatrices(toLocal, node.matrixWorld); const { index } = mesh.geometry, count = index?.count ?? position.count;
			for (let i = 0; i + 2 < count; i += 3) {
				for (let k = 0; k < 3; k++) points[k].fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(at);
				for (let k = 0; k < 3; k++) { const a = points[k], b = points[(k + 1) % 3]; if (a.y > low || b.y > low) continue; const from = bin(Math.min(a.z, b.z)), to = bin(Math.max(a.z, b.z)); for (let j = from; j <= to; j++) touched[j] = 1; }
			}
		}
		node.children.forEach((child, i) => visit(child, [...path, i]));
	};
	visit(root, []);
	const patches: [number, number][] = [];
	for (let i = 0; i < BINS; i++) if (touched[i]) { const last = patches[patches.length - 1]; if (last && i - last[1] <= 2) last[1] = i; else patches.push([i, i]); }
	const first = patches[0], last = patches[patches.length - 1], middle = ([a, b]: [number, number]) => ((a + b + 1) / 2 / BINS - 0.5) * size[2];
	if (patches.length < 2 || patches.some(([a, b]) => b - a > BINS * 0.35) || last[0] - first[1] < BINS * 0.25 || middle(first) > 0 || middle(last) < 0) return null;
	return { front: middle(first), rear: middle(last) };
}

const WHEEL_NAME = /wheel|rueda|tire|tyre|llanta|neum[aá]tico/i;
/** What the file brings that is worth knowing. */
export function modelWarnings(tree: ModelTreeNode[]): string[] {
	const warnings: string[] = [], names = tree.map((n) => n.name).filter(Boolean), triangles = tree.reduce((sum, n) => sum + n.triangles, 0);
	if (!triangles) warnings.push("El modelo no tiene nada que dibujar.");
	if (tree.some((n) => n.scale.some((v) => v < 0))) warnings.push("Alguna pieza está en espejo (escala negativa): si se ve del revés, aplicá las transformaciones en tu programa 3D.");
	if (tree.some((n) => { const s = n.scale.map(Math.abs); return Math.max(...s) > Math.min(...s) * 1.01; })) warnings.push("Alguna pieza está estirada (escala distinta por eje): si es una rueda, girará deformada.");
	if (new Set(names).size < names.length) warnings.push("Hay piezas con el mismo nombre. No pasa nada: aquí cada una se reconoce por su sitio.");
	if (triangles > 150000) warnings.push(`El modelo tiene ${Math.round(triangles / 1000)} mil triángulos: pesa mucho para un vehículo. Lo ideal son menos de 20 mil.`);
	return warnings;
}
/** First guess for a model from names, shape and place. Always to be checked by the person. */
export function suggestRig(tree: ModelTreeNode[], size: Vec3): { wheels: VehicleWheel[]; warnings: string[] } {
	const warnings = modelWarnings(tree), triangles = tree.reduce((sum, n) => sum + n.triangles, 0);
	const measured = tree.map((n) => ({ n, d: n.box.max.map((v, i) => v - n.box.min[i]) as Vec3, c: n.box.max.map((v, i) => (v + n.box.min[i]) / 2) as Vec3 }));
	const round = measured.filter(({ n, d, c }) => {
		const tall = Math.max(d[1], d[2]), circular = Math.min(d[1], d[2]) > tall * 0.8 && d[0] < tall * 0.85, low = c[1] < 0, small = tall < size[2] * 0.45 && tall > size[2] * 0.06;
		return circular && small && (WHEEL_NAME.test(n.name) || (low && n.isMesh));
	}).sort((a, b) => a.n.depth - b.n.depth);
	// Names win when there are enough: discs, headlights and mudguards are round too.
	const named = round.filter(({ n }) => WHEEL_NAME.test(n.name)), candidates = named.length > 1 ? named : round;
	// A tyre, its rim and its bolts share a centre: the outermost piece is the wheel.
	const kept: typeof candidates = [];
	for (const one of candidates) {
		const same = kept.findIndex((k) => Math.hypot(k.c[0] - one.c[0], k.c[1] - one.c[1], k.c[2] - one.c[2]) < Math.max(k.d[1], one.d[1]) * 0.35);
		if (same < 0) kept.push(one);
	}
	const middle = kept.reduce((sum, k) => sum + k.c[2], 0) / (kept.length || 1);
	const wheels = kept.slice(0, VEHICLE_LIMITS.wheels).map(({ n, d, c }, i): VehicleWheel => ({ id: `rueda-${i + 1}`, position: c, radius: Math.max(d[1], d[2]) / 2, width: Math.max(0.03, d[0]), steer: c[2] < middle, drive: c[2] >= middle, handbrake: c[2] >= middle, style: "none", color: "#c9d1d9", node: n.ref }));
	if (triangles && wheels.length < 2) warnings.push("No encontré ruedas separadas. Si van pegadas a la carrocería no se pueden girar solas: elegí vos la pieza, tapá las originales con ruedas de VIPER o dejalas quietas.");
	return { wheels, warnings };
}
