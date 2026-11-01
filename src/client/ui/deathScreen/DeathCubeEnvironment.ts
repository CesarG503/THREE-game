import * as THREE from "three";
import type { DeathCubeEnvironmentConfig, DeathCubeLayer, DeathScreenBackgroundConfig } from "../../types/experienceMode.types";

type AnimatedFormation = { layer: DeathCubeLayer; group: THREE.Group; rotation: THREE.Euler; scale: THREE.Vector3 };
export interface DeathCubeRenderHost {
	setDeathScreenScene?: (config: DeathCubeEnvironmentConfig | null, reducedMotion?: boolean, inheritMapLighting?: boolean) => void;
}

/** Volumetric cube ambience rendered inside the game's existing WebGL context. */
export class DeathCubeEnvironment {
	readonly scene = new THREE.Scene();
	readonly camera = new THREE.PerspectiveCamera(48, 1, 0.1, 240);
	private readonly volumeRoot = new THREE.Group();
	private readonly animated: AnimatedFormation[] = [];
	private readonly materials = new Set<THREE.Material>();
	private readonly geometries = new Set<THREE.BufferGeometry>();
	private readonly textures = new Set<THREE.Texture>();
	private disposed = false;

	constructor(readonly config: DeathCubeEnvironmentConfig, reducedMotion = false, gameCamera?: THREE.PerspectiveCamera) {
		this.scene.name = "viper-death-cube-environment";
		this.scene.background = config.composition === "hybrid" ? null : new THREE.Color(config.backgroundColor || "#050812");
		this.volumeRoot.name = "viper-cube-volume-root";
		this.scene.add(this.volumeRoot);
		this.camera.position.fromArray(config.camera.position);
		this.camera.lookAt(...config.camera.target);
		this.camera.fov = THREE.MathUtils.clamp(config.camera.fov, 25, 90);
		this.camera.updateProjectionMatrix();
		if (config.composition === "hybrid" && gameCamera) {
			this.volumeRoot.position.copy(gameCamera.position);
			this.syncToGameCamera(gameCamera);
		}
		this.addLighting();
		for (const layer of config.layers || []) this.addLayer(layer, reducedMotion);
	}

	private addLighting() {
		const ambient = new THREE.AmbientLight(0xffffff, THREE.MathUtils.clamp(this.config.lighting.ambient, 0, 3));
		this.scene.add(ambient);
		const addPoint = (color: string, intensity: number, position: [number, number, number]) => {
			const light = new THREE.PointLight(color || "#ffffff", THREE.MathUtils.clamp(intensity, 0, 8), 90, 1.25);
			light.position.fromArray(position);
			this.scene.add(light);
		};
		addPoint(this.config.lighting.key, this.config.lighting.keyIntensity, [-6, 6, 5]);
		addPoint(this.config.lighting.rim, this.config.lighting.rimIntensity, [6, 3, -14]);
	}

	private material(layer: DeathCubeLayer) {
		const material = new THREE.MeshStandardMaterial({
			color: layer.color || "#354254",
			emissive: layer.emissive || "#000000",
			metalness: THREE.MathUtils.clamp(layer.metalness ?? 0.72, 0, 1),
			roughness: THREE.MathUtils.clamp(layer.roughness ?? 0.3, 0, 1),
			transparent: (layer.opacity ?? 1) < 1,
			opacity: THREE.MathUtils.clamp(layer.opacity ?? 1, 0.05, 1),
			depthTest: true,
			depthWrite: (layer.opacity ?? 1) >= 1,
		});
		this.materials.add(material);
		return material;
	}

	private layerSeed(id: string) {
		let seed = 2166136261;
		for (let i = 0; i < id.length; i++) seed = Math.imul(seed ^ id.charCodeAt(i), 16777619);
		return () => { seed += 0x6d2b79f5; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
	}

	private getCubePositions(layer: DeathCubeLayer): Array<{ position: THREE.Vector3; size: number; rotation: THREE.Euler }> {
		const random = this.layerSeed(layer.id);
		const requested = Math.max(1, Math.min(600, Math.round((layer.count ?? 64) * this.config.density)));
		const spacing = THREE.MathUtils.clamp(layer.spacing ?? 1, 0.25, 4);
		const cubes: Array<{ position: THREE.Vector3; size: number; rotation: THREE.Euler }> = [];
		const add = (x: number, y: number, z: number, size = 0.7 + random() * 0.45) => {
			if (cubes.length < requested) cubes.push({
				position: new THREE.Vector3(x * spacing, y * spacing, z * spacing),
				size,
				rotation: new THREE.Euler((random() - 0.5) * 0.14, (random() - 0.5) * 0.14, (random() - 0.5) * 0.14),
			});
		};

		if (layer.layout === "single") {
			add(0, 0, 0, 1);
		} else if (layer.layout === "arena") {
			const tiers = Math.max(2, Math.ceil(Math.sqrt(requested / 6)));
			for (let z = -tiers; z <= 1 && cubes.length < requested; z++) {
				for (let y = -2; y <= 2 && cubes.length < requested; y++) {
					add(-5, y, z); add(5, y, z);
					if (z === -tiers || y === 2) for (let x = -5; x <= 5 && cubes.length < requested; x++) add(x, y, z);
				}
			}
			for (let x = -4; x <= 4 && cubes.length < requested; x += 2) add(x, -2.8, 1.2, 0.8);
		} else if (layer.layout === "corridor") {
			const depthSteps = Math.max(3, Math.ceil(requested / 12));
			for (let z = 0; z > -depthSteps && cubes.length < requested; z--) {
				for (let y = -2; y <= 2 && cubes.length < requested; y++) {
					add(-3, y, z * 1.7, 0.9); add(3, y, z * 1.7, 0.9);
					if (y === 2) for (let x = -2; x <= 2 && cubes.length < requested; x++) add(x, y, z * 1.7, 0.72);
				}
			}
		} else if (layer.layout === "orbit") {
			const radius = 3.1;
			for (let i = 0; i < requested; i++) {
				const ring = i % 3;
				const angle = (i / requested) * Math.PI * 6 + ring * 0.7;
				const r = radius + ring * 0.8 + (random() - 0.5) * 0.3;
				const x = Math.cos(angle) * r;
				const y = Math.sin(angle) * r;
				const z = ring === 0 ? (random() - 0.5) * 1.4 : ring === 1 ? x * 0.45 : y * 0.45;
				add(x, y, z, 0.55 + random() * 0.6);
			}
		} else {
			for (let i = 0; i < requested; i++) {
				const radius = 1.1 + random() * 5.8;
				const theta = random() * Math.PI * 2;
				const z = -random() * this.config.depth;
				const spreadAtDepth = 0.35 + Math.min(1, Math.abs(z) / this.config.depth) * 1.9;
				add(Math.cos(theta) * radius * spreadAtDepth, Math.sin(theta) * radius * spreadAtDepth, z, 0.45 + random() * 0.9);
			}
		}
		return cubes;
	}

	private addLayer(layer: DeathCubeLayer, reducedMotion: boolean) {
		if (layer.visible === false) return;
		const group = new THREE.Group();
		group.name = layer.name || "Formación de cubos";
		group.position.fromArray(layer.position);
		group.rotation.set(...layer.rotation);
		group.scale.fromArray(layer.scale);

		if (layer.layout === "image") {
			if (!layer.imageUrl) return;
			const geometry = new THREE.PlaneGeometry(5, 2.8);
			this.geometries.add(geometry);
			const material = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: Math.min(0.32, layer.opacity ?? 0.2), depthWrite: false, side: THREE.DoubleSide });
			this.materials.add(material);
			const plane = new THREE.Mesh(geometry, material);
			plane.position.z = 0;
			plane.renderOrder = -1;
			group.add(plane);
			new THREE.TextureLoader().load(layer.imageUrl, (texture) => {
				if (this.disposed) { texture.dispose(); return; }
				this.textures.add(texture);
				material.map = texture; material.needsUpdate = true;
			});
			this.volumeRoot.add(group);
			return;
		}

		const positions = this.getCubePositions(layer);
		const geometry = new THREE.BoxGeometry(1, 1, 1);
		this.geometries.add(geometry);
		const material = this.material(layer);
		const instances = new THREE.InstancedMesh(geometry, material, positions.length);
		instances.name = `cube-formation:${layer.layout}`;
		instances.frustumCulled = false;
		instances.castShadow = true;
		instances.receiveShadow = true;
		const primary = new THREE.Color(layer.color || "#354254");
		const secondary = new THREE.Color(layer.secondaryColor || layer.emissive || "#16d9ff");
		const object = new THREE.Object3D();
		const baseSize = this.config.cubeSize;
		positions.forEach((cube, index) => {
			object.position.copy(cube.position);
			object.rotation.copy(cube.rotation);
			object.scale.setScalar(baseSize * cube.size);
			object.updateMatrix();
			instances.setMatrixAt(index, object.matrix);
			instances.setColorAt(index, index % 5 === 0 ? secondary : primary);
		});
		instances.instanceMatrix.needsUpdate = true;
		if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
		group.add(instances);
		this.volumeRoot.add(group);
		if (!reducedMotion && layer.animation && layer.animation !== "none") {
			this.animated.push({ layer, group, rotation: group.rotation.clone(), scale: group.scale.clone() });
		}
	}

	update(time: number) {
		for (const { layer, group, rotation, scale } of this.animated) {
			const speed = layer.animationSpeed ?? 1;
			if (layer.animation === "float") group.position.y = layer.position[1] + Math.sin(time * speed + layer.position[0]) * 0.2;
			if (layer.animation === "rotate" || layer.animation === "orbit") group.rotation.y = rotation.y + time * speed * (layer.animation === "orbit" ? 0.18 : 0.06);
			if (layer.animation === "pulse") { const pulse = 1 + Math.sin(time * speed * 2) * 0.045; group.scale.set(scale.x * pulse, scale.y * pulse, scale.z * pulse); }
		}
	}

	/** Hybrid scenes inherit the gameplay view while the cube volume stays world-anchored. */
	syncToGameCamera(gameCamera: THREE.PerspectiveCamera) {
		if (this.config.composition !== "hybrid") return;
		this.camera.position.copy(gameCamera.position);
		this.camera.quaternion.copy(gameCamera.quaternion);
		this.camera.fov = THREE.MathUtils.clamp(this.config.camera.fov, 25, 90);
		this.camera.aspect = gameCamera.aspect;
		this.camera.updateProjectionMatrix();
	}

	dispose() {
		this.disposed = true;
		for (const texture of this.textures) texture.dispose();
		for (const material of this.materials) material.dispose();
		for (const geometry of this.geometries) geometry.dispose();
		this.scene.clear();
	}
}

export function createDefaultCubeEnvironment(background: DeathScreenBackgroundConfig): DeathCubeEnvironmentConfig {
	const primary = background.cubePrimaryColor || "#16d9ff";
	const secondary = background.cubeSecondaryColor || "#a34dff";
	const intensity = THREE.MathUtils.clamp(background.cubeIntensity ?? 0.65, 0.15, 1);
	return {
		composition: "standalone",
		backgroundColor: background.color || "#050812",
		camera: { position: [0, 1.1, 9], target: [0, 0, -8], fov: 50 },
		lighting: { ambient: 0.45, key: primary, keyIntensity: 2.8, rim: secondary, rimIntensity: 3.8 },
		density: intensity * 1.45,
		cubeSize: 0.38 * THREE.MathUtils.clamp(background.cubeScale ?? 1, 0.5, 2),
		depth: 52,
		layers: [{ id: "viper-cube-volume", name: "Volumen ambiental VIPER", layout: "cluster", position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], count: Math.round(80 + intensity * 140), spacing: 1, color: primary, secondaryColor: secondary, emissive: "#07131c", metalness: 0.62, roughness: 0.28, animation: "orbit", animationSpeed: background.cubeSpeed ?? 0.55 }],
	};
}

