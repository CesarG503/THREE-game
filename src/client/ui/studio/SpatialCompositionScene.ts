import * as THREE from "three";
import "animejs/adapters/three";
import { commitChanges, getInstances } from "animejs/adapters/three";
import { createTimeline, type Timeline } from "animejs/timeline";
import { stagger } from "animejs/utils";
import { MOTION_CAMERA_TARGET, MOTION_LIGHTING_TARGET, computeStaggerDelays, resolveTrackStart, type MotionComposition, type MotionLayer, type MotionTrack, type SpatialMotionLayer } from "../../../../server/shared/viperMotionContract";
import { timedMotionValues, toAnimeEase, type MotionTimelineExtension, type MotionPreviewController } from "./MotionTimeline";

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
};

const numeric = (value: unknown): number[] | null => Array.isArray(value) && value.length >= 2 && value.every((item) => typeof item === "number" && Number.isFinite(item)) ? value : null;

/** One isolated WebGL scene for every spatial layer in a validated composition. */
export function createSpatialCompositionScene(host: HTMLElement, composition: MotionComposition): MotionTimelineExtension & { playLive(enterMs: number): void; playExit(exitHost?: HTMLElement): void; installTimeline(timeline: Timeline, ranges: PhaseRanges): void; captureFrame(): string | null; updateComposition(next: MotionComposition): boolean; pick(clientX: number, clientY: number): string | null; pointOnLayerPlane(layerId: string, clientX: number, clientY: number): { x: number; y: number } | null; projectLayerCenter(layerId: string): { x: number; y: number } | null; setSelected(layerId: string | null): void; resourceStats(): { renderersCreated: number; renderersDisposed: number; meshesCreated: number; meshesDisposed: number; geometriesCreated: number; geometriesDisposed: number; materialsCreated: number; materialsDisposed: number } } {
	const layers = composition.layers.filter((layer) => layer.spatial);
	if (!layers.length) throw new Error("No hay capas espaciales.");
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
		for (const entry of entries) commitChanges(entry.mesh);
		renderer.render(scene, camera);
	};
	const geometryFor = (config: SpatialMotionLayer): THREE.BufferGeometry => {
		resources.geometriesCreated++;
		const [a, b, c] = config.dimensions;
		switch (config.primitive) {
			case "sphere": return new THREE.SphereGeometry(a / 2, 24, 16);
			case "torus": return new THREE.TorusGeometry(Math.max(.1, a / 2), Math.max(.025, b / 2), 10, 32);
			case "cylinder": return new THREE.CylinderGeometry(a / 2, a / 2, b, 24);
			default: return new THREE.BoxGeometry(a, b, c);
		}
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
		return new THREE.MeshStandardMaterial({ ...palette, ...(options?.color ? { color: new THREE.Color(options.color) } : {}), ...(options?.emissive ? { emissive: new THREE.Color(options.emissive) } : {}), metalness: options?.metalness ?? palette.metalness, roughness: options?.roughness ?? palette.roughness, emissiveIntensity: options?.emissiveIntensity ?? 1, opacity, transparent: opacity < 1, depthWrite: opacity >= 1 });
	};
	const disposeMesh = (mesh: THREE.InstancedMesh) => {
		mesh.geometry.dispose(); resources.geometriesDisposed++;
		(mesh.material as THREE.Material).dispose(); resources.materialsDisposed++;
		mesh.dispose(); resources.meshesDisposed++;
	};
	const buildMesh = (config: SpatialMotionLayer, layerId: string) => {
		const mesh = new THREE.InstancedMesh(geometryFor(config), materialFor(config), config.instances.count);
		resources.meshesCreated++;
		mesh.name = `viper-spatial-${layerId}`;
		mesh.frustumCulled = false;
		const directions: THREE.Vector3[] = [];
		const dummy = new THREE.Object3D();
		for (let index = 0; index < config.instances.count; index++) {
			const t = config.instances.count === 1 ? .5 : index / config.instances.count;
			const angle = t * Math.PI * 2;
			const direction = config.instances.distribution === "line"
				? new THREE.Vector3((t - .5) * 2, 0, 0)
				: new THREE.Vector3(Math.cos(angle), config.instances.distribution === "helix" ? t - .5 : 0, Math.sin(angle));
			directions.push(direction);
			dummy.position.copy(direction).multiplyScalar(config.instances.radius);
			dummy.rotation.set(0, config.instances.distribution === "ring" ? -angle : 0, 0);
			dummy.updateMatrix();
			mesh.setMatrixAt(index, dummy.matrix);
		}
		mesh.instanceMatrix.needsUpdate = true;
		return { mesh, directions, targets: getInstances(mesh).filter((target): target is NonNullable<typeof target> => target !== null), offsets: Array.from({ length: config.instances.count }, () => ({ value: 0 })) };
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
		const entry = { layer, config, anchor, group, mesh, targets, radius: { value: config.instances.radius }, offsets, directions };
		entries.push(entry);
		entriesById.set(layer.id, entry);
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
			const nextLayers = next.layers.filter(layer => layer.spatial);
			if (nextLayers.length !== entries.length || nextLayers.some((layer, index) => layer.id !== entries[index]!.layer.id)) return false;
			for (const [index, layer] of nextLayers.entries()) {
				const entry = entries[index]!;
				const config = layer.spatial!;
				entry.anchor.position.set(((layer.x ?? 50) - 50) / 8, (50 - (layer.y ?? 50)) / 8, 0);
				const pivot = config.pivot ?? [0, 0, 0];
				entry.group.position.set(config.position[0] + pivot[0], config.position[1] + pivot[1], config.position[2] + pivot[2]);
				entry.group.rotation.set(...config.rotation.map(THREE.MathUtils.degToRad) as [number, number, number]);
				entry.group.scale.set(...config.scale);
				const rebuildInstances = config.instances.count !== entry.config.instances.count || config.instances.distribution !== entry.config.instances.distribution;
				if (rebuildInstances) {
					entry.group.remove(entry.mesh);
					disposeMesh(entry.mesh);
					const built = buildMesh(config, layer.id);
					entry.mesh = built.mesh;
					entry.targets = built.targets;
					entry.directions = built.directions;
					entry.offsets = built.offsets;
					entry.group.add(entry.mesh);
				} else if (config.primitive !== entry.config.primitive || config.dimensions.some((value, axis) => value !== entry.config.dimensions[axis])) {
					const previous = entry.mesh.geometry;
					entry.mesh.geometry = geometryFor(config);
					previous.dispose(); resources.geometriesDisposed++;
				}
				if (!rebuildInstances && (config.material !== entry.config.material || JSON.stringify(config.materialOptions) !== JSON.stringify(entry.config.materialOptions))) {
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
			liveTimeline = createTimeline({ autoplay: false, onUpdate: draw });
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
			liveTimeline = createTimeline({ autoplay: false, onUpdate: draw });
			const empty = { start: 0, end: 0 };
			// An early respawn cancels the entrance at its current pose; applying the authored
			// exit's first value here would snap the geometry to a state it never reached.
			if (!entranceInterrupted) addTracks(liveTimeline, { enter: empty, ambient: empty, exit: empty }, true, true);
			liveTimeline.seek(0);
			liveTimeline.play();
		},
		installTimeline(timeline: Timeline, ranges: PhaseRanges) { timelineInstalled = true; addTracks(timeline, ranges, true); draw(); },
		dispose() {
			if (disposed) return;
			disposed = true;
			liveTimeline?.cancel();
			observer.disconnect();
			for (const entry of entries) disposeMesh(entry.mesh);
			renderer.dispose(); resources.renderersDisposed++;
			scene.clear();
			renderer.domElement.remove();
		},
	};
}
export type SpatialCompositionScene = ReturnType<typeof createSpatialCompositionScene>;
