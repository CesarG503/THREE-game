import * as THREE from "three";
import "animejs/adapters/three";
import { commitChanges, getInstances } from "animejs/adapters/three";
import { stagger } from "animejs/utils";
import type { Timeline } from "animejs/timeline";
import { resolveTrackStart, type MotionComposition, type MotionTrack, type SpatialMotionLayer } from "../../../../server/shared/viperMotionContract";
import { timedMotionValues, toAnimeEase, type MotionPreviewController, type MotionTimelineExtension } from "./MotionTimeline";

export const DEFAULT_SPATIAL_MOTION_LAYER: SpatialMotionLayer = {
	primitive: "box",
	dimensions: [0.52, 0.22, 0.34],
	position: [0, 0, 0],
	rotation: [0, 0, 0],
	scale: [1, 1, 1],
	instances: { count: 24, radius: 2.45, distribution: "ring", staggerMs: 28, seed: 17 },
	material: "titanium",
	lighting: "cool",
};

export interface SpatialMotionPrototypeOptions {
	/** Injectable renderer exists for deterministic disposal and lifecycle tests. */
	createRenderer?: (host: HTMLElement) => Pick<THREE.WebGLRenderer, "render" | "setSize" | "dispose">;
	config?: SpatialMotionLayer;
	layerId?: string;
	composition?: MotionComposition;
	tracks?: MotionTrack[];
	phases?: MotionPreviewController["phases"];
}

/** Bounded 3D preview. It owns its scene and renderer and only consumes validated composition data. */
export function attachSpatialMotionPrototype(
	host: HTMLElement,
	timeline: Timeline,
	options: SpatialMotionPrototypeOptions = {},
): MotionTimelineExtension {
	const config = structuredClone(options.config ?? DEFAULT_SPATIAL_MOTION_LAYER);
	const tracks = (options.tracks ?? []).filter((track) => targetsLayer(track, options.layerId));
	const phases = options.phases ?? { enter: { start: 0, end: 0 }, ambient: { start: 0, end: 0 }, exit: { start: 0, end: 0 } };
	const labels = options.composition?.labels;
	const renderer = options.createRenderer?.(host) ?? new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
	const isWebGLRenderer = renderer instanceof THREE.WebGLRenderer;
	const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
	if (isWebGLRenderer) renderer.setPixelRatio(pixelRatio);
	const scene = new THREE.Scene();
	scene.background = null;
	const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
	camera.position.set(0, 5.6, 9.5);
	camera.lookAt(0, 0, 0);
	const ambient = new THREE.AmbientLight(0x8ba8c8, 1.1);
	const key = new THREE.DirectionalLight(0x8de9ff, 2.8);
	key.position.set(4, 7, 4);
	const fill = new THREE.PointLight(0xff8b54, 14, 16);
	fill.position.set(-3, 1.5, -1);
	scene.add(ambient, key, fill);
	const assembly = new THREE.Group();
	scene.add(assembly);

	let mesh: THREE.InstancedMesh;
	let geometry: THREE.BufferGeometry;
	let material: THREE.MeshStandardMaterial;
	let instanceTargets: ReturnType<typeof getInstances> = [];
	let layoutDirections: THREE.Vector3[] = [];
	const instanceOffsets = Array.from({ length: 64 }, () => 0);
	let animatedRadius = config.instances.radius;
	let current = config;
	let disposed = false;
	let resizeObserver: ResizeObserver;

	const makeGeometry = (value: SpatialMotionLayer): THREE.BufferGeometry => {
		const [a, b, c] = value.dimensions;
		switch (value.primitive) {
			case "sphere": return new THREE.SphereGeometry(a / 2, 24, 16);
			case "torus": return new THREE.TorusGeometry(Math.max(0.1, a / 2), Math.max(0.025, b / 2), 10, 32);
			case "cylinder": return new THREE.CylinderGeometry(a / 2, a / 2, b, 24);
			default: return new THREE.BoxGeometry(a, b, c);
		}
	};
	const makeMaterial = (value: SpatialMotionLayer): THREE.MeshStandardMaterial => {
		const palette = {
			titanium: { color: 0x9cc9d6, emissive: 0x183d4a, metalness: 0.72, roughness: 0.28 },
			ceramic: { color: 0xe6e4dc, emissive: 0x18222a, metalness: 0.12, roughness: 0.3 },
			cyan: { color: 0x36dff2, emissive: 0x0b6178, metalness: 0.55, roughness: 0.22 },
			amber: { color: 0xffa35c, emissive: 0x71350e, metalness: 0.45, roughness: 0.26 },
		}[value.material];
		const custom = value.materialOptions;
		const opacity = custom?.opacity ?? 1;
		return new THREE.MeshStandardMaterial({ ...palette, ...(custom?.color ? { color: new THREE.Color(custom.color) } : {}), ...(custom?.emissive ? { emissive: new THREE.Color(custom.emissive) } : {}), metalness: custom?.metalness ?? palette.metalness, roughness: custom?.roughness ?? palette.roughness, emissiveIntensity: custom?.emissiveIntensity ?? 1, opacity, transparent: opacity < 1, depthWrite: opacity >= 1 });
	};
	const setLighting = (value: SpatialMotionLayer) => {
		const palette = {
			studio: { ambient: 0x9eb5c9, key: 0xe0efff, fill: 0xffbd8a },
			cool: { ambient: 0x82a6cc, key: 0x71e9ff, fill: 0x417aff },
			warm: { ambient: 0xc9a184, key: 0xffd4a3, fill: 0xff754c },
		}[options.composition?.spatialScene?.lighting ?? value.lighting];
		ambient.color.setHex(palette.ambient);
		key.color.setHex(palette.key);
		fill.color.setHex(palette.fill);
	};
	const distributionPosition = (value: SpatialMotionLayer, index: number): THREE.Vector3 => {
		const count = Math.max(1, value.instances.count);
		const t = count === 1 ? 0.5 : index / count;
		const angle = t * Math.PI * 2;
		if (value.instances.distribution === "line") return new THREE.Vector3((t - 0.5) * value.instances.radius * 2, 0, 0);
		const y = value.instances.distribution === "helix" ? (t - 0.5) * Math.min(8, value.instances.radius) : 0;
		return new THREE.Vector3(Math.cos(angle) * value.instances.radius, y, Math.sin(angle) * value.instances.radius);
	};
	const addInstanceMesh = () => {
		geometry = makeGeometry(current);
		material = makeMaterial(current);
		// Reserve only the validated per-layer ceiling so count edits do not replace timeline targets.
		mesh = new THREE.InstancedMesh(geometry, material, 64);
		mesh.name = "viper-spatial-instanced-mesh";
		mesh.count = 64;
		const dummy = new THREE.Object3D();
		layoutDirections = [];
		const fullCapacityConfig = { ...current, instances: { ...current.instances, count: 64 } };
		for (let index = 0; index < 64; index++) {
			const unitConfig = { ...fullCapacityConfig, instances: { ...fullCapacityConfig.instances, radius: 1 } };
			const direction = distributionPosition(unitConfig, index);
			layoutDirections.push(direction);
			const position = direction.clone().multiplyScalar(animatedRadius);
			dummy.position.copy(position);
			dummy.rotation.set(0, current.instances.distribution === "ring" ? -Math.atan2(position.z, position.x) : 0, 0);
			dummy.scale.set(1, 1, 1);
			dummy.updateMatrix();
			mesh.setMatrixAt(index, dummy.matrix);
		}
		setInstanceColors();
		mesh.instanceMatrix.needsUpdate = true;
		if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
		assembly.add(mesh);
		instanceTargets = getInstances(mesh).filter((target): target is NonNullable<typeof target> => target !== null);
		mesh.count = current.instances.count;
	};
	const setInstanceColors = () => {
		const tint = new THREE.Color();
		for (let index = 0; index < 64; index++) {
			const hue = current.material === "amber" ? 0.08 + (index % 4) * 0.012 : 0.51 + (index % 4) * 0.02;
			mesh.setColorAt(index, current.materialOptions?.color ? tint.setRGB(1, 1, 1) : tint.setHSL(hue, current.material === "ceramic" ? 0.12 : 0.38, 0.68));
		}
		if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
	};
	const draw = () => {
		if (disposed) return;
		commitChanges(mesh);
		renderer.render(scene, camera);
	};
	const applyConfig = (value: SpatialMotionLayer) => {
		if (disposed) return;
		const previous = current;
		current = structuredClone(value);
		assembly.position.set(...value.position);
		assembly.rotation.set(...value.rotation.map((deg) => THREE.MathUtils.degToRad(deg)) as [number, number, number]);
		assembly.scale.set(...value.scale);
		setLighting(value);
		if (value.primitive !== previous.primitive || value.dimensions.some((n, i) => n !== previous.dimensions[i])) {
			const replacement = makeGeometry(value);
			mesh.geometry.dispose();
			mesh.geometry = replacement;
			geometry = replacement;
		}
		if (value.material !== previous.material || JSON.stringify(value.materialOptions) !== JSON.stringify(previous.materialOptions)) {
			const replacement = makeMaterial(value);
			if (Array.isArray(mesh.material)) mesh.material.forEach((entry) => entry.dispose());
			else mesh.material.dispose();
			mesh.material = replacement;
			material = replacement;
			setInstanceColors();
		}
		const fullCapacityConfig = { ...current, instances: { ...current.instances, count: 64 } };
		const unitConfig = { ...fullCapacityConfig, instances: { ...fullCapacityConfig.instances, radius: 1 } };
		mesh.count = 64;
		for (let index = 0; index < 64; index++) {
			layoutDirections[index]!.copy(distributionPosition(unitConfig, index));
			instanceOffsets[index] = 0;
			const position = layoutDirections[index]!.clone().multiplyScalar(value.instances.radius);
			instanceTargets[index]!.x = position.x;
			instanceTargets[index]!.y = position.y;
			instanceTargets[index]!.z = position.z;
		}
		mesh.count = value.instances.count;
		animatedRadius = value.instances.radius;
		options.config = structuredClone(value);
		draw();
	};
	assembly.position.set(...current.position);
	assembly.rotation.set(...current.rotation.map((deg) => THREE.MathUtils.degToRad(deg)) as [number, number, number]);
	assembly.scale.set(...current.scale);
	setLighting(current);
	addInstanceMesh();

	const installTrackAnimations = () => {
		if (!options.layerId || !tracks.length) return;
		for (const track of tracks) {
			const speed = options.composition?.speed ?? 1;
			const timed = (key: string, values: number[]) => timedMotionValues(values, track.keyframeTimes?.[key], speed, track.segmentEases?.[key]);
			const groupProperties: Record<string, ReturnType<typeof timedMotionValues>> = {};
			const instanceProperties: Record<string, ReturnType<typeof timedMotionValues>> = {};
			const offsetValues: number[] | undefined = numericValues(track.properties.spatialInstanceOffset);
			const radiusValues: number[] | undefined = numericValues(track.properties.spatialRadius);
			for (const [name, property] of Object.entries(track.properties)) {
				const values = numericValues(property);
				if (!values) continue;
				const groupKey = ({ spatialX: "x", spatialY: "y", spatialZ: "z", spatialRotationX: "rotateX", spatialRotationY: "rotateY", spatialRotationZ: "rotateZ", spatialScale: "scale" } as Record<string, string>)[name];
				const instanceKey = ({ spatialInstanceRotation: "rotateY", spatialInstanceScale: "scale" } as Record<string, string>)[name];
				if (groupKey) groupProperties[groupKey] = timed(name, values);
				if (instanceKey) instanceProperties[instanceKey] = timed(name, values);
			}
			const phase = track.phase ?? "enter";
			const offset = phases[phase].start + resolveTrackStart(track, labels) / speed;
			const common = { duration: track.duration / speed, ease: toAnimeEase(track.ease), ...(track.loop !== undefined ? { loop: track.loop, alternate: track.alternate } : {}) };
			if (Object.keys(groupProperties).length) timeline.add(assembly, { ...groupProperties, ...common }, offset);
			const delay = stagger(track.stagger?.each ?? current.instances.staggerMs, {
				from: track.stagger?.from === "last" || track.stagger?.from === "random" || typeof track.stagger?.from === "number" ? track.stagger.from : "center",
				reversed: track.stagger?.reversed,
				seed: track.stagger?.seed ?? current.instances.seed,
			});
			if (Object.keys(instanceProperties).length) timeline.add(instanceTargets, { ...instanceProperties, delay, ...common }, offset);
			if (radiusValues) {
				const radiusState = { value: animatedRadius };
				timeline.add(radiusState, {
					value: timed("spatialRadius", radiusValues), ...common,
					onUpdate: () => {
						animatedRadius = radiusState.value;
						for (let index = 0; index < 64; index++) applyInstanceLayout(index);
					},
				}, offset);
			}
			if (offsetValues) {
				const offsets = instanceTargets.map(() => ({ value: 0 }));
				timeline.add(offsets, {
					value: timed("spatialInstanceOffset", offsetValues), delay, ...common,
					onUpdate: () => offsets.forEach((entry, index) => {
						instanceOffsets[index] = entry.value;
						applyInstanceLayout(index);
					}),
				}, offset);
			}
		}
	};
	const applyInstanceLayout = (index: number) => {
		const direction = layoutDirections[index];
		const target = instanceTargets[index];
		if (!direction || !target) return;
		const radialLength = Math.hypot(direction.x, direction.z) || 1;
		const offset = instanceOffsets[index] ?? 0;
		target.x = direction.x * animatedRadius + direction.x / radialLength * offset;
		target.y = direction.y * animatedRadius;
		target.z = direction.z * animatedRadius + direction.z / radialLength * offset;
	};
	installTrackAnimations();
	const resize = () => {
		if (disposed) return;
		const width = Math.max(1, host.clientWidth || 640), height = Math.max(1, host.clientHeight || 360);
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		renderer.setSize(width, height, false);
		draw();
	};
	const updateCamera = (nextAzimuth: number, nextElevation: number) => {
		if (disposed || !Number.isFinite(nextAzimuth) || !Number.isFinite(nextElevation)) return;
		const azimuth = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(nextAzimuth, -180, 180));
		const elevation = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(nextElevation, -60, 60));
		const radius = 11;
		camera.position.set(radius * Math.sin(azimuth) * Math.cos(elevation), radius * Math.sin(elevation), radius * Math.cos(azimuth) * Math.cos(elevation));
		camera.lookAt(0, 0, 0);
		draw();
	};
	resizeObserver = new ResizeObserver(resize);
	resizeObserver.observe(host);
	if (isWebGLRenderer) {
		renderer.domElement.setAttribute("aria-label", "Vista previa 3D aislada de Viper Motion");
		renderer.domElement.style.cssText = "display:block;width:100%;height:100%;";
		host.replaceChildren(renderer.domElement);
	}
	resize();
	return {
		onUpdate: draw,
		updateConfig: applyConfig,
		updateCamera,
		dispose() {
			if (disposed) return;
			disposed = true;
			resizeObserver.disconnect();
			geometry.dispose();
			if (Array.isArray(mesh.material)) mesh.material.forEach((entry) => entry.dispose());
			else material.dispose();
			mesh.dispose();
			renderer.dispose();
			assembly.clear();
			scene.clear();
			host.replaceChildren();
		},
	};
}

function numericValues(value: unknown): number[] | null {
	return Array.isArray(value) && value.length >= 2 && value.every((n) => typeof n === "number" && Number.isFinite(n)) ? value : null;
}

function targetsLayer(track: MotionTrack, layerId?: string): boolean {
	if (!layerId) return false;
	if (track.target === layerId || track.targets?.includes(layerId)) return true;
	return false;
}
