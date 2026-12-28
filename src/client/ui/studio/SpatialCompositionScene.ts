import * as THREE from "three";
import "animejs/adapters/three";
import { commitChanges, getInstances } from "animejs/adapters/three";
import { createTimeline, type Timeline } from "animejs/timeline";
import { stagger } from "animejs/utils";
import { MOTION_CAMERA_TARGET, MOTION_LIGHTING_TARGET, computeStaggerDelays, resolveMotionColorRefs, resolveTrackStart, seededRandom, type MotionComposition, type MotionLayer, type MotionTrack, type SpatialMotionLayer } from "../../../../server/shared/viperMotionContract";
import { timedMotionValues, toAnimeEase, type MotionTimelineExtension, type MotionPreviewController } from "./MotionTimeline";
import { pointsOnArcPath, spatialInstanceColors } from "./GeometryLab";
import { extrudedVectorGeometry, spatialExtrudeKey } from "./SpatialExtrude";

/** Dimensiones: box=[X,Y,Z]; sphere=diámetro; torus=[diámetro mayor, grosor]; cylinder=[diámetro, altura]; cone=[diámetro de base, altura]; polyhedra=[diámetro]; capsule=[diámetro, longitud recta]; plane=[ancho, alto]; ring=[radio exterior, radio interior]; torusKnot=[radio, grosor]. Ejes/dimensiones no usadas se conservan en el contrato por compatibilidad. */
export const geometryFor = (config: SpatialMotionLayer): THREE.BufferGeometry => {
	const [a, b, c] = config.dimensions;
	switch (config.primitive) {
		case "sphere": return new THREE.SphereGeometry(a / 2, 24, 16);
		case "torus": return new THREE.TorusGeometry(Math.max(.1, a / 2), Math.max(.025, b / 2), 10, 32);
		case "cylinder": return new THREE.CylinderGeometry(a / 2, a / 2, b, 24);
		case "cone": return new THREE.ConeGeometry(a / 2, b, 24);
		case "icosahedron": return new THREE.IcosahedronGeometry(a / 2, 0);
		case "octahedron": return new THREE.OctahedronGeometry(a / 2, 0);
		case "dodecahedron": return new THREE.DodecahedronGeometry(a / 2, 0);
		case "capsule": return new THREE.CapsuleGeometry(a / 2, b, 4, 12);
		case "plane": return new THREE.PlaneGeometry(a, b, 1, 1);
		case "ring": return new THREE.RingGeometry(Math.min(a, b), Math.max(a, b), 32);
		case "torusKnot": return new THREE.TorusKnotGeometry(a / 2, Math.max(.025, b / 2), 64, 8);
		default: return new THREE.BoxGeometry(a, b, c);
	}
};

type PhaseRanges = MotionPreviewController["phases"];
type SpatialEntry = {
	layer: MotionLayer;
	config: SpatialMotionLayer;
	anchor: THREE.Group;
	group: THREE.Group;
	mesh: THREE.InstancedMesh;
	targets: NonNullable<ReturnType<typeof getInstances>[number]>[];
	radius: { value: number };
	offsets: Array<{ value: number }>;
	directions: THREE.Vector3[];
	/** A GLB drawn in place of the primitive (the mesh stays as the invisible picking volume). */
	model?: { root?: THREE.Object3D; mixer?: THREE.AnimationMixer; abort: AbortController; key: string };
};

const MODEL_MAX_BYTES = 20 * 1024 * 1024;
/** Reads a MODEL asset with the viewer's own access; the composition never fetches arbitrary URLs. */
async function loadSpatialModel(assetId: string, signal: AbortSignal): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
	const [{ getAssetFileBlob }, { GLTFLoader }] = await Promise.all([import("../../platform/api"), import("three/addons/loaders/GLTFLoader.js")]);
	const blob = await getAssetFileBlob(assetId, signal);
	if (blob.size > MODEL_MAX_BYTES) throw new Error("El modelo supera 20 MB.");
	const bytes = await blob.arrayBuffer();
	if (new TextDecoder().decode(new Uint8Array(bytes, 0, 4)) !== "glTF") throw new Error("El recurso no es un modelo GLB.");
	const gltf = await new GLTFLoader().parseAsync(bytes, "");
	return { scene: gltf.scene, animations: gltf.animations };
}

function disposeObject(root: THREE.Object3D): void {
	root.traverse((node) => {
		const mesh = node as THREE.Mesh;
		mesh.geometry?.dispose();
		for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) {
			for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
			material.dispose();
		}
	});
}

const numeric = (value: unknown): number[] | null => Array.isArray(value) && value.length >= 2 && value.every((item) => typeof item === "number" && Number.isFinite(item)) ? value : null;

/** Deterministic per-instance transforms, shared by the preview and geometry tests. */
export function spatialInstanceTransforms(instances: SpatialMotionLayer["instances"]): Array<{ position: [number, number, number]; rotation: [number, number, number]; scale: number }> {
	const { count, radius, distribution, seed } = instances;
	const random = seededRandom(seed);
	const goldenAngle = Math.PI * (3 - Math.sqrt(5));
	const columns = instances.columns ?? Math.ceil(Math.sqrt(count));
	const spacing = instances.spacing ?? 1;
	const variation = instances.variation ?? {};
	const pathPositions = distribution === "path" && instances.path ? pointsOnArcPath(instances.path, count) : null;
	return Array.from({ length: count }, (_, index) => {
		const t = count === 1 ? .5 : index / count;
		const angle = t * Math.PI * 2;
		let position: [number, number, number];
		switch (distribution) {
			case "path": position = pathPositions?.[index] ?? [0, 0, 0]; break;
			case "line": position = [(t - .5) * 2 * radius, 0, 0]; break;
			case "helix": position = [Math.cos(angle) * radius, (t - .5) * radius, Math.sin(angle) * radius]; break;
			case "grid": {
				const rows = Math.ceil(count / columns);
				position = [(index % columns - (columns - 1) / 2) * spacing, (Math.floor(index / columns) - (rows - 1) / 2) * spacing, 0]; break;
			}
			case "spiral": { const r = count <= 1 ? 0 : radius * Math.sqrt(index / (count - 1)); const a = index * goldenAngle; position = [Math.cos(a) * r, 0, Math.sin(a) * r]; break; }
			case "sphere": { const y = 1 - 2 * (index + .5) / count; const r = Math.sqrt(1 - y * y); const a = index * goldenAngle; position = [Math.cos(a) * r * radius, y * radius, Math.sin(a) * r * radius]; break; }
			case "scatter": { const y = random() * 2 - 1; const a = random() * Math.PI * 2; const distance = radius * Math.cbrt(random()); const horizontal = Math.sqrt(1 - y * y); position = [Math.cos(a) * horizontal * distance, y * distance, Math.sin(a) * horizontal * distance]; break; }
			case "ring": case "helix": default: position = [Math.cos(angle) * radius, 0, Math.sin(angle) * radius]; break;
		}
		const jitter = (amount: number) => (random() * 2 - 1) * amount;
		position = [position[0] + jitter(variation.offset ?? 0), position[1] + jitter(variation.offset ?? 0), position[2] + jitter(variation.offset ?? 0)];
		const rotation = (variation.rotation ?? 0) * Math.PI / 180;
		// Ring instances face outward, as before Geometry Lab (GÉNESIS and older compositions keep their look).
		let baseYaw = distribution === "ring" ? -angle : 0;
		if (distribution === "path" && pathPositions && count > 1 && !(variation.rotation ?? 0)) {
			const previous = pathPositions[Math.max(0, index - 1)]!, next = pathPositions[Math.min(count - 1, index + 1)]!;
			baseYaw = Math.atan2(next[2] - previous[2], next[0] - previous[0]);
		}
		return { position, rotation: [jitter(rotation), baseYaw + jitter(rotation), jitter(rotation)] as [number, number, number], scale: Math.max(.01, 1 + jitter(variation.scale ?? 0)) };
	});
}

/** One isolated WebGL scene for every spatial layer in a validated composition. */
export function createSpatialCompositionScene(host: HTMLElement, composition: MotionComposition): MotionTimelineExtension & { playLive(enterMs: number): void; playExit(exitHost?: HTMLElement): void; installTimeline(timeline: Timeline, ranges: PhaseRanges): void; captureFrame(): string | null; updateComposition(next: MotionComposition): boolean; pick(clientX: number, clientY: number): string | null; pointOnLayerPlane(layerId: string, clientX: number, clientY: number): { x: number; y: number } | null; projectLayerCenter(layerId: string): { x: number; y: number } | null; setSelected(layerId: string | null): void; resourceStats(): { renderersCreated: number; renderersDisposed: number; meshesCreated: number; meshesDisposed: number; geometriesCreated: number; geometriesDisposed: number; materialsCreated: number; materialsDisposed: number } } {
	// Three.js cannot read CSS variables: colour references to parameters become their literal value here.
	composition = resolveMotionColorRefs(composition);
	const layers = composition.layers.filter((layer) => layer.spatial);
	if (!layers.length) throw new Error("No hay capas espaciales.");
	const layerById = new Map(composition.layers.map((layer) => [layer.id, layer]));
	const extrudeKeyOf = (config: SpatialMotionLayer, byId: ReadonlyMap<string, MotionComposition["layers"][number]>) => spatialExtrudeKey(config.extrude, config.extrude ? byId.get(config.extrude.vectorLayerId) : undefined);
	/** The primitive, or the extruded vector layer when the layer asks for one and it can be built within budget. */
	const shapeGeometry = (config: SpatialMotionLayer): THREE.BufferGeometry => {
		const source = config.extrude ? layerById.get(config.extrude.vectorLayerId) : undefined;
		return (source && config.extrude && extrudedVectorGeometry(source, config.extrude)) || geometryFor(config);
	};
	const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
	renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
	renderer.domElement.setAttribute("aria-label", "Escena espacial de Viper Motion");
	renderer.domElement.style.cssText = "display:block;width:100%;height:100%;pointer-events:none";
	host.appendChild(renderer.domElement);
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
	const cameraTarget = new THREE.Vector3();
	let projectionFov = camera.fov;
	const lastCameraDirection = new THREE.Vector3(0, 0, 1);
	camera.position.set(0, 3.5, 14);
	camera.lookAt(0, 0, 0);
	const ambient = new THREE.AmbientLight(0x9eb5c9, 1.15);
	const key = new THREE.DirectionalLight(0xe0efff, 2.8);
	key.position.set(4, 7, 5);
	const fill = new THREE.PointLight(0xffbd8a, 14, 18);
	fill.position.set(-4, 1, -2);
	const lightingIntensity = { ambient: { value: ambient.intensity }, key: { value: key.intensity }, fill: { value: fill.intensity } };
	const lightingColor = { ambient: { value: "#9eb5c9" }, key: { value: "#e0efff" }, fill: { value: "#ffbd8a" } };
	scene.add(ambient, key, fill);
	const entries: SpatialEntry[] = [];
	const entriesById = new Map<string, SpatialEntry>();
	const resources = { renderersCreated: 1, renderersDisposed: 0, meshesCreated: 0, meshesDisposed: 0, geometriesCreated: 0, geometriesDisposed: 0, materialsCreated: 0, materialsDisposed: 0 };
	let selectedId: string | null = null;
	const applySelection = () => {
		for (const entry of entries) (entry.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = (entry.config.materialOptions?.emissiveIntensity ?? 1) + (entry.layer.id === selectedId ? 1 : 0);
	};
	const raycaster = new THREE.Raycaster();
	const rayAt = (clientX: number, clientY: number) => {
		const rect = host.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0 || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
		raycaster.setFromCamera(new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2), camera);
		return true;
	};
	let disposed = false;
	let liveTimeline: Timeline | null = null;
	// The clock that owns layer `life` (preview or live entrance); exit playback keeps the last picture.
	let lifeClock: Timeline | null = null;
	let liveEnterMs = 0;
	let timelineInstalled = false;
	let currentHost = host;
	const draw = () => {
		if (disposed) return;
		ambient.intensity = lightingIntensity.ambient.value;
		key.intensity = lightingIntensity.key.value;
		fill.intensity = lightingIntensity.fill.value;
		ambient.color.setStyle(lightingColor.ambient.value);
		key.color.setStyle(lightingColor.key.value);
		fill.color.setStyle(lightingColor.fill.value);
		const viewDirection = camera.position.clone().sub(cameraTarget);
		if (viewDirection.length() >= 0.1) lastCameraDirection.copy(viewDirection).normalize();
		else camera.position.copy(cameraTarget).addScaledVector(lastCameraDirection, 0.1);
		camera.lookAt(cameraTarget);
		if (camera.fov !== projectionFov) { camera.updateProjectionMatrix(); projectionFov = camera.fov; }
		if (lifeClock) {
			const time = lifeClock.currentTime, speed = composition.speed ?? 1;
			for (const entry of entries) {
				const life = entry.layer.life;
				if (life) entry.anchor.visible = time >= (life.start ?? 0) / speed && (life.end === undefined || time < life.end / speed);
				// The model's clip is a function of the composition clock: scrubbing, seeking and slow frames agree.
				if (entry.model?.mixer) entry.model.mixer.setTime(Math.max(0, time - (life?.start ?? 0) / speed) / 1000 * speed);
			}
		}
		for (const entry of entries) commitChanges(entry.mesh);
		renderer.render(scene, camera);
	};
	const materialFor = (config: SpatialMotionLayer): THREE.MeshStandardMaterial => {
		resources.materialsCreated++;
		const palette = {
			titanium: { color: 0x9cc9d6, emissive: 0x183d4a, metalness: .72, roughness: .28 },
			ceramic: { color: 0xe6e4dc, emissive: 0x18222a, metalness: .12, roughness: .3 },
			cyan: { color: 0x36dff2, emissive: 0x0b6178, metalness: .55, roughness: .22 },
			amber: { color: 0xffa35c, emissive: 0x71350e, metalness: .45, roughness: .26 },
		}[config.material];
		const options = config.materialOptions;
		const opacity = options?.opacity ?? 1;
		return new THREE.MeshStandardMaterial({ ...palette, ...(config.primitive === "ring" || config.primitive === "plane" ? { side: THREE.DoubleSide } : {}), ...(options?.color ? { color: new THREE.Color(options.color) } : {}), ...(options?.emissive ? { emissive: new THREE.Color(options.emissive) } : {}), metalness: options?.metalness ?? palette.metalness, roughness: options?.roughness ?? palette.roughness, emissiveIntensity: options?.emissiveIntensity ?? 1, opacity, transparent: opacity < 1, depthWrite: opacity >= 1 });
	};
	const disposeMesh = (mesh: THREE.InstancedMesh) => {
		mesh.geometry.dispose(); resources.geometriesDisposed++;
		(mesh.material as THREE.Material).dispose(); resources.materialsDisposed++;
		mesh.dispose(); resources.meshesDisposed++;
	};
	const buildMesh = (config: SpatialMotionLayer, layerId: string) => {
		resources.geometriesCreated++;
		const mesh = new THREE.InstancedMesh(shapeGeometry(config), materialFor(config), config.instances.count);
		resources.meshesCreated++;
		mesh.name = `viper-spatial-${layerId}`;
		mesh.frustumCulled = false;
		const directions: THREE.Vector3[] = [];
		const dummy = new THREE.Object3D();
		const transforms = spatialInstanceTransforms(config.instances);
		for (let index = 0; index < config.instances.count; index++) {
			const transform = transforms[index]!;
			const divisor = config.instances.radius || 1;
			const direction = new THREE.Vector3(...transform.position).divideScalar(divisor);
			directions.push(direction);
			// Grids lay out by spacing, so a radius of 0 must not collapse them: place from the transform itself.
			dummy.position.set(...transform.position);
			dummy.rotation.set(...transform.rotation);
			dummy.scale.setScalar(transform.scale);
			dummy.updateMatrix();
			mesh.setMatrixAt(index, dummy.matrix);
		}
		if (config.instances.palette && !config.model) {
			const colors = spatialInstanceColors(config.instances.count, config.instances.palette, config.instances.seed);
			colors.forEach((color, index) => mesh.setColorAt(index, new THREE.Color(color)));
			if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
		}
		mesh.instanceMatrix.needsUpdate = true;
		return { mesh, directions, targets: getInstances(mesh).filter((target): target is NonNullable<typeof target> => target !== null), offsets: Array.from({ length: config.instances.count }, () => ({ value: 0 })) };
	};
	const attachModel = (entry: SpatialEntry, config: SpatialMotionLayer) => {
		const spec = config.model!;
		const model: NonNullable<SpatialEntry["model"]> = { abort: new AbortController(), key: JSON.stringify(spec) };
		entry.model = model;
		entry.mesh.visible = false;
		void loadSpatialModel(spec.assetId, model.abort.signal).then(({ scene: root, animations }) => {
			if (disposed || model.abort.signal.aborted) { disposeObject(root); return; }
			// Normalized to the requested height, centred on the layer like a primitive.
			const box = new THREE.Box3().setFromObject(root);
			const size = box.getSize(new THREE.Vector3());
			const fit = (spec.height ?? 2) / Math.max(1e-3, size.y);
			root.scale.setScalar(fit);
			const center = box.getCenter(new THREE.Vector3());
			root.position.set(-center.x * fit, -center.y * fit, -center.z * fit);
			root.traverse((node) => { node.frustumCulled = false; });
			entry.group.add(root);
			model.root = root;
			const clip = spec.animation ? animations.find((candidate) => candidate.name === spec.animation) : undefined;
			if (clip) { model.mixer = new THREE.AnimationMixer(root); model.mixer.clipAction(clip).play(); }
			else if (spec.animation) console.warn(`[Motion] El modelo de ${entry.layer.id} no tiene la animación «${spec.animation}».`);
			draw();
		}).catch((error) => { if (!model.abort.signal.aborted) { console.warn(`[Motion] Modelo ${entry.layer.id}:`, error.message); entry.mesh.visible = true; draw(); } });
	};
	const detachModel = (entry: SpatialEntry) => {
		if (!entry.model) return;
		entry.model.abort.abort();
		entry.model.mixer?.stopAllAction();
		if (entry.model.root) { entry.group.remove(entry.model.root); disposeObject(entry.model.root); }
		entry.model = undefined;
		entry.mesh.visible = true;
	};
	for (const layer of layers) {
		const config = layer.spatial!;
		const anchor = new THREE.Group();
		anchor.position.set(((layer.x ?? 50) - 50) / 8, (50 - (layer.y ?? 50)) / 8, 0);
		const group = new THREE.Group();
		const pivot = config.pivot ?? [0, 0, 0];
		group.position.set(config.position[0] + pivot[0], config.position[1] + pivot[1], config.position[2] + pivot[2]);
		group.rotation.set(...config.rotation.map(THREE.MathUtils.degToRad) as [number, number, number]);
		group.scale.set(...config.scale);
		anchor.add(group);
		scene.add(anchor);
		const { mesh, directions, targets, offsets } = buildMesh(config, layer.id);
		group.add(mesh);
		mesh.position.set(...(config.pivot ?? [0, 0, 0]).map(value => -value) as [number, number, number]);
		const entry: SpatialEntry = { layer, config, anchor, group, mesh, targets, radius: { value: config.instances.radius }, offsets, directions };
		entries.push(entry);
		entriesById.set(layer.id, entry);
		if (config.model) attachModel(entry, config);
	}
	for (const entry of entries) {
		const parent = entry.config.parent ? entriesById.get(entry.config.parent) : null;
		if (!parent) continue;
		scene.remove(entry.anchor);
		parent.group.add(entry.anchor);
	}
	const applyScene = (next: MotionComposition) => {
		const view = next.spatialScene?.camera;
		camera.fov = view?.fov ?? 42;
		camera.position.set(...(view?.position ?? [0, 3.5, 14]));
		cameraTarget.set(...(view?.target ?? [0, 0, 0]));
		camera.lookAt(cameraTarget);
		camera.updateProjectionMatrix();
		projectionFov = camera.fov;
		const lighting = next.spatialScene?.lighting ?? next.layers.find(layer => layer.spatial)?.spatial?.lighting ?? "studio";
		const lights = { studio: [0x9eb5c9, 0xe0efff, 0xffbd8a], cool: [0x82a6cc, 0x71e9ff, 0x417aff], warm: [0xc9a184, 0xffd4a3, 0xff754c] }[lighting];
		const rig = next.spatialScene?.lightingRig;
		lightingColor.ambient.value = rig?.ambientColor ?? `#${lights[0]!.toString(16).padStart(6, "0")}`;
		lightingColor.key.value = rig?.keyColor ?? `#${lights[1]!.toString(16).padStart(6, "0")}`;
		lightingColor.fill.value = rig?.fillColor ?? `#${lights[2]!.toString(16).padStart(6, "0")}`;
		lightingIntensity.ambient.value = ambient.intensity = rig?.ambientIntensity ?? 1.15;
		lightingIntensity.key.value = key.intensity = rig?.keyIntensity ?? 2.8;
		lightingIntensity.fill.value = fill.intensity = rig?.fillIntensity ?? 14;
		key.position.set(...(rig?.keyPosition ?? [4, 7, 5]));
		fill.position.set(...(rig?.fillPosition ?? [-4, 1, -2]));
	};
	applyScene(composition);
	const resize = () => {
		if (disposed) return;
		const width = Math.max(1, currentHost.clientWidth), height = Math.max(1, currentHost.clientHeight);
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		renderer.setSize(width, height, false);
		draw();
	};
	const observer = new ResizeObserver(resize);
	observer.observe(host);
	resize();
	const updateLayout = (entry: SpatialEntry) => {
		entry.targets.forEach((target, index) => {
			const direction = entry.directions[index]!;
			const offset = entry.offsets[index]!.value;
			const horizontal = Math.hypot(direction.x, direction.z) || 1;
			target.x = direction.x * entry.radius.value + direction.x / horizontal * offset;
			target.y = direction.y * entry.radius.value;
			target.z = direction.z * entry.radius.value + direction.z / horizontal * offset;
		});
	};
	const addTracks = (timeline: Timeline, ranges: PhaseRanges, includeExit: boolean, exitOnly = false) => {
		for (const entry of entries) for (const track of composition.timeline) {
			if (track.target !== entry.layer.id && !track.targets?.includes(entry.layer.id) && !(track.group && entry.layer.group === track.group)) continue;
			const phase = track.phase ?? "enter";
			if (phase === "exit" && !includeExit) continue;
			if (exitOnly && phase !== "exit") continue;
			const orderedTargets = track.targets?.length
				? track.targets
				: track.group
					? composition.layers.filter(layer => layer.group === track.group).map(layer => layer.id)
					: [track.target!];
			const targetIndex = Math.max(0, orderedTargets.indexOf(entry.layer.id));
			const targetDelays = orderedTargets.length > 1 ? computeStaggerDelays(track.stagger, orderedTargets.length) : [track.stagger?.start ?? 0];
			const start = ranges[phase].start + (resolveTrackStart(track, composition.labels) + targetDelays[targetIndex]!) / (composition.speed ?? 1);
			const props = track.properties;
			const speed = composition.speed ?? 1;
			const timed = (key: string, values: number[]) => timedMotionValues(values, track.keyframeTimes?.[key], speed, track.segmentEases?.[key]);
			const common = { duration: track.duration / (composition.speed ?? 1), ease: toAnimeEase(track.ease),
				...(!includeExit && phase === "ambient" ? { loop: true, alternate: track.alternate ?? true } : track.loop ? { loop: track.loop, alternate: track.alternate ?? false } : {}) };
			const pivot = entry.config.pivot ?? [0, 0, 0];
			const positionAxes: Array<[string, "x" | "y" | "z", 0 | 1 | 2]> = [["spatialX", "x", 0], ["spatialY", "y", 1], ["spatialZ", "z", 2]];
			const position = Object.fromEntries(positionAxes.flatMap(([from, to, axis]) => {
				const values = numeric(props[from]);
				return values ? [[to, (timed(from, values) as number[]).map(value => value + pivot[axis])]] : [];
			}));
			if (Object.keys(position).length) timeline.add(entry.group.position, { ...position, ...common }, start);
			const rotation = Object.fromEntries([["spatialRotationX", "x"], ["spatialRotationY", "y"], ["spatialRotationZ", "z"]].flatMap(([from, to]) => numeric(props[from]) ? [[to, timed(from, numeric(props[from])!.map(THREE.MathUtils.degToRad))]] : []));
			if (Object.keys(rotation).length) timeline.add(entry.group.rotation, { ...rotation, ...common }, start);
			const scale = numeric(props.spatialScale);
			if (scale) { const values = timed("spatialScale", scale); timeline.add(entry.group.scale, { x: values, y: values, z: values, ...common }, start); }
			const radius = numeric(props.spatialRadius);
			if (radius) timeline.add(entry.radius, { value: timed("spatialRadius", radius), ...common, onUpdate: () => updateLayout(entry) }, start);
			const color = Array.isArray(props.spatialMaterialColor) && props.spatialMaterialColor.every(value => typeof value === "string") ? props.spatialMaterialColor as string[] : null;
			if (color) timeline.add(entry.mesh, { color: timedMotionValues(color, track.keyframeTimes?.spatialMaterialColor, speed, track.segmentEases?.spatialMaterialColor), ...common }, start);
			const material = entry.mesh.material as THREE.MeshStandardMaterial;
			for (const [property, target] of [["spatialMetalness", "metalness"], ["spatialRoughness", "roughness"], ["spatialEmissiveIntensity", "emissiveIntensity"]] as const) {
				const values = numeric(props[property]);
				if (values) timeline.add(material, { [target]: timed(property, values), ...common }, start);
			}
			const opacity = numeric(props.spatialMaterialOpacity);
			if (opacity) timeline.add(material, {
				opacity: timed("spatialMaterialOpacity", opacity), ...common,
				onUpdate: () => {
					const transparent = material.opacity < 0.999;
					if (material.transparent !== transparent) { material.transparent = transparent; material.depthWrite = !transparent; material.needsUpdate = true; }
				},
			}, start);
			const from = track.stagger?.from;
			const delay = stagger(track.stagger?.each ?? entry.config.instances.staggerMs, { from: from === "last" || from === "random" || typeof from === "number" ? from : "center", seed: track.stagger?.seed ?? entry.config.instances.seed });
			const rotationEach = numeric(props.spatialInstanceRotation), scaleEach = numeric(props.spatialInstanceScale), offsetEach = numeric(props.spatialInstanceOffset);
			if (rotationEach) timeline.add(entry.targets, { rotateY: timed("spatialInstanceRotation", rotationEach), delay, ...common }, start);
			if (scaleEach) timeline.add(entry.targets, { scale: timed("spatialInstanceScale", scaleEach), delay, ...common }, start);
			if (offsetEach) timeline.add(entry.offsets, { value: timed("spatialInstanceOffset", offsetEach), delay, ...common, onUpdate: () => updateLayout(entry) }, start);
		}
		for (const track of composition.timeline) {
			if (track.target !== MOTION_CAMERA_TARGET || !composition.spatialScene?.camera) continue;
			const phase = track.phase ?? "enter";
			if (phase === "exit" && !includeExit || exitOnly && phase !== "exit") continue;
			const speed = composition.speed ?? 1;
			const start = ranges[phase].start + resolveTrackStart(track, composition.labels) / speed;
			const props = track.properties;
			const timed = (key: string, values: number[]) => timedMotionValues(values, track.keyframeTimes?.[key], speed, track.segmentEases?.[key]);
			const common = { duration: track.duration / speed, ease: toAnimeEase(track.ease), ...(!includeExit && phase === "ambient" ? { loop: true, alternate: track.alternate ?? true } : track.loop ? { loop: track.loop, alternate: track.alternate ?? false } : {}) };
			const position = Object.fromEntries([["cameraPositionX", "x"], ["cameraPositionY", "y"], ["cameraPositionZ", "z"]].flatMap(([from, to]) => numeric(props[from]) ? [[to, timed(from, numeric(props[from])!)]] : []));
			if (Object.keys(position).length) timeline.add(camera.position, { ...position, ...common }, start);
			const target = Object.fromEntries([["cameraTargetX", "x"], ["cameraTargetY", "y"], ["cameraTargetZ", "z"]].flatMap(([from, to]) => numeric(props[from]) ? [[to, timed(from, numeric(props[from])!)]] : []));
			if (Object.keys(target).length) timeline.add(cameraTarget, { ...target, ...common }, start);
			const fov = numeric(props.cameraFov);
			if (fov) timeline.add(camera, { fov: timed("cameraFov", fov), ...common }, start);
		}
		for (const track of composition.timeline) {
			if (track.target !== MOTION_LIGHTING_TARGET) continue;
			const phase = track.phase ?? "enter";
			if (phase === "exit" && !includeExit || exitOnly && phase !== "exit") continue;
			const speed = composition.speed ?? 1;
			const start = ranges[phase].start + resolveTrackStart(track, composition.labels) / speed;
			const props = track.properties;
			const timed = (property: string, values: number[]) => timedMotionValues(values, track.keyframeTimes?.[property], speed, track.segmentEases?.[property]);
			const common = { duration: track.duration / speed, ease: toAnimeEase(track.ease), ...(!includeExit && phase === "ambient" ? { loop: true, alternate: track.alternate ?? true } : track.loop ? { loop: track.loop, alternate: track.alternate ?? false } : {}) };
			for (const [property, target] of [["sceneAmbientIntensity", lightingIntensity.ambient], ["sceneKeyIntensity", lightingIntensity.key], ["sceneFillIntensity", lightingIntensity.fill]] as const) {
				const values = numeric(props[property]);
				if (values) timeline.add(target, { value: timed(property, values), ...common }, start);
			}
			for (const [property, target] of [["sceneKeyColor", lightingColor.key], ["sceneFillColor", lightingColor.fill], ["sceneAmbientColor", lightingColor.ambient]] as const) {
				const values = Array.isArray(props[property]) && props[property]!.every(value => typeof value === "string") ? props[property] as string[] : null;
				if (values) timeline.add(target, { value: timedMotionValues(values, track.keyframeTimes?.[property], speed, track.segmentEases?.[property]), ...common }, start);
			}
			for (const [property, light] of [["key", key], ["fill", fill]] as const) {
				const position = Object.fromEntries((["X", "Y", "Z"] as const).flatMap((axis, index) => {
					const name = `scene${property === "key" ? "Key" : "Fill"}Position${axis}`;
					const values = numeric(props[name]);
					return values ? [[(["x", "y", "z"] as const)[index], timed(name, values)]] : [];
				}));
				if (Object.keys(position).length) timeline.add(light.position, { ...position, ...common }, start);
			}
		}
	};
	return {
		resourceStats() { return { ...resources }; },
		projectLayerCenter(layerId) {
			const entry = entries.find(candidate => candidate.layer.id === layerId);
			if (disposed || !entry) return null;
			const projected = entry.group.getWorldPosition(new THREE.Vector3()).project(camera);
			return { x: (projected.x + 1) * 50, y: (1 - projected.y) * 50 };
		},
		setSelected(layerId) {
			if (disposed || selectedId === layerId) return;
			selectedId = layerId;
			applySelection();
			draw();
		},
		pick(clientX, clientY) {
			if (disposed || !rayAt(clientX, clientY)) return null;
			const hit = raycaster.intersectObjects(entries.map(entry => entry.mesh), false)[0];
			return entries.find(entry => entry.mesh === hit?.object)?.layer.id ?? null;
		},
		pointOnLayerPlane(layerId, clientX, clientY) {
			const entry = entries.find(candidate => candidate.layer.id === layerId);
			if (disposed || !entry || !rayAt(clientX, clientY)) return null;
			const frame = entry.anchor.parent ?? scene;
			frame.updateWorldMatrix(true, false);
			entry.group.updateWorldMatrix(true, false);
			const origin = entry.group.getWorldPosition(new THREE.Vector3());
			const normal = new THREE.Vector3(0, 0, 1).applyMatrix3(new THREE.Matrix3().getNormalMatrix(frame.matrixWorld)).normalize();
			const point = raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin), new THREE.Vector3());
			if (!point) return null;
			const local = frame.worldToLocal(point);
			return { x: local.x, y: local.y };
		},
		updateComposition(next) {
			if (disposed || liveTimeline || timelineInstalled) return false;
			next = resolveMotionColorRefs(next);
			const nextLayers = next.layers.filter(layer => layer.spatial);
			if (nextLayers.length !== entries.length || nextLayers.some((layer, index) => layer.id !== entries[index]!.layer.id)) return false;
			// A different model (or none) is a new scene: the caller rebuilds it rather than patching a loaded GLB.
			if (nextLayers.some((layer, index) => JSON.stringify(layer.spatial!.model ?? null) !== (entries[index]!.model?.key ?? "null"))) return false;
			// Same for an extrusion whose settings or source drawing changed: the scene is rebuilt with the new solid.
			const nextById = new Map(next.layers.map((layer) => [layer.id, layer]));
			if (nextLayers.some((layer, index) => extrudeKeyOf(layer.spatial!, nextById) !== extrudeKeyOf(entries[index]!.config, layerById))) return false;
			for (const [index, layer] of nextLayers.entries()) {
				const entry = entries[index]!;
				const config = layer.spatial!;
				entry.anchor.position.set(((layer.x ?? 50) - 50) / 8, (50 - (layer.y ?? 50)) / 8, 0);
				const pivot = config.pivot ?? [0, 0, 0];
				entry.group.position.set(config.position[0] + pivot[0], config.position[1] + pivot[1], config.position[2] + pivot[2]);
				entry.group.rotation.set(...config.rotation.map(THREE.MathUtils.degToRad) as [number, number, number]);
				entry.group.scale.set(...config.scale);
				const rebuildInstances = JSON.stringify(config.instances) !== JSON.stringify(entry.config.instances);
				if (rebuildInstances) {
					entry.group.remove(entry.mesh);
					disposeMesh(entry.mesh);
					const built = buildMesh(config, layer.id);
					entry.mesh = built.mesh;
					entry.targets = built.targets;
					entry.directions = built.directions;
					entry.offsets = built.offsets;
					entry.group.add(entry.mesh);
					entry.mesh.visible = !entry.model;
				} else if (config.primitive !== entry.config.primitive || config.dimensions.some((value, axis) => value !== entry.config.dimensions[axis])) {
					const previous = entry.mesh.geometry;
					resources.geometriesCreated++;
					entry.mesh.geometry = shapeGeometry(config);
					previous.dispose(); resources.geometriesDisposed++;
				}
				if (!rebuildInstances && (config.material !== entry.config.material || config.primitive !== entry.config.primitive || JSON.stringify(config.materialOptions) !== JSON.stringify(entry.config.materialOptions))) {
					const previous = entry.mesh.material as THREE.Material;
					entry.mesh.material = materialFor(config);
					previous.dispose(); resources.materialsDisposed++;
				}
				entry.layer = layer;
				entry.config = config;
				entry.radius.value = config.instances.radius;
				entry.mesh.position.set(...(config.pivot ?? [0, 0, 0]).map(value => -value) as [number, number, number]);
				updateLayout(entry);
			}
			for (const entry of entries) {
				const parent = entry.config.parent ? entriesById.get(entry.config.parent) : null;
				if (parent && entry.anchor.parent !== parent.group) parent.group.add(entry.anchor);
				else if (!parent && entry.anchor.parent !== scene) scene.add(entry.anchor);
			}
			applyScene(next);
			applySelection();
			draw();
			return true;
		},
		onUpdate: draw,
		captureFrame() {
			if (disposed) return null;
			try { draw(); return renderer.domElement.toDataURL("image/png"); }
			catch { return null; }
		},
		playLive(enterMs) {
			if (disposed) return;
			liveTimeline?.cancel();
			liveEnterMs = enterMs;
			// onUpdate fires before a timeline renders its children: drawing there shows the previous frame, and the
			// final frame is never drawn when a long main-thread stall jumps the clock past the end (GÉNESIS II in a real load).
			liveTimeline = createTimeline({ autoplay: false, onRender: draw, onComplete: draw });
			lifeClock = liveTimeline;
			// Keep the clock running until the last spatial layer leaves, even when its tracks end earlier.
			const lifeEnd = Math.max(0, ...entries.map((entry) => { const life = entry.layer.life; return life ? Math.max(life.start ?? 0, life.end ?? 0) / (composition.speed ?? 1) : 0; }));
			if (lifeEnd > 0) liveTimeline.add({ duration: lifeEnd + 1 }, 0);
			// Animated models keep moving for the whole composition, not only while spatial tracks run.
			if (entries.some((entry) => entry.config.model?.animation)) liveTimeline.add({ duration: enterMs + composition.durationMs }, 0);
			addTracks(liveTimeline, { enter: { start: 0, end: enterMs }, ambient: { start: enterMs, end: enterMs + composition.durationMs }, exit: { start: enterMs + composition.durationMs, end: enterMs + composition.durationMs } }, false);
			liveTimeline.seek(0);
			liveTimeline.play();
		},
		playExit(exitHost) {
			if (disposed) return;
			const entranceInterrupted = Boolean(liveTimeline && liveTimeline.currentTime < liveEnterMs);
			liveTimeline?.cancel();
			liveTimeline = null;
			if (exitHost && exitHost !== currentHost) {
				observer.unobserve(currentHost);
				currentHost = exitHost;
				currentHost.replaceChildren(renderer.domElement);
				observer.observe(currentHost);
				resize();
			}
			lifeClock = null;
			liveTimeline = createTimeline({ autoplay: false, onRender: draw, onComplete: draw });
			const empty = { start: 0, end: 0 };
			// An early respawn cancels the entrance at its current pose; applying the authored
			// exit's first value here would snap the geometry to a state it never reached.
			if (!entranceInterrupted) addTracks(liveTimeline, { enter: empty, ambient: empty, exit: empty }, true, true);
			liveTimeline.seek(0);
			liveTimeline.play();
		},
		installTimeline(timeline: Timeline, ranges: PhaseRanges) { timelineInstalled = true; lifeClock = timeline; addTracks(timeline, ranges, true); draw(); },
		dispose() {
			if (disposed) return;
			disposed = true;
			liveTimeline?.cancel();
			observer.disconnect();
			for (const entry of entries) { detachModel(entry); disposeMesh(entry.mesh); }
			renderer.dispose(); resources.renderersDisposed++;
			scene.clear();
			renderer.domElement.remove();
		},
	};
}
export type SpatialCompositionScene = ReturnType<typeof createSpatialCompositionScene>;
