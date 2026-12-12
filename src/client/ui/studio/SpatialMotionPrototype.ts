import * as THREE from "three";
import "animejs/adapters/three";
import { commitChanges, getInstances } from "animejs/adapters/three";
import { stagger } from "animejs/utils";
import type { Timeline } from "animejs/timeline";
import type { MotionTimelineExtension } from "./MotionTimeline";

export interface SpatialMotionPrototypeOptions {
	/** Injectable only for deterministic renderer tests; production creates an isolated WebGLRenderer. */
	createRenderer?: (host: HTMLElement) => Pick<THREE.WebGLRenderer, "render" | "setSize" | "dispose">;
}

/**
 * Small, isolated Spatial Motion experiment. It owns a separate Three.js scene and renderer, and adds
 * its 3D animation to the caller's existing composition timeline. It never touches the game scene.
 */
export function attachSpatialMotionPrototype(
	host: HTMLElement,
	timeline: Timeline,
	options: SpatialMotionPrototypeOptions = {},
): MotionTimelineExtension {
	const renderer = options.createRenderer?.(host) ?? new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
	const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
	if (renderer instanceof THREE.WebGLRenderer) renderer.setPixelRatio(pixelRatio);
	const scene = new THREE.Scene();
	scene.background = null;
	const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
	camera.position.set(0, 5.6, 9.5);
	camera.lookAt(0, 0, 0);

	scene.add(new THREE.AmbientLight(0x8ba8c8, 1.35));
	const key = new THREE.DirectionalLight(0x8de9ff, 3.5);
	key.position.set(4, 7, 4);
	scene.add(key);
	const fill = new THREE.PointLight(0xff8b54, 22, 14);
	fill.position.set(-3, 1.5, -1);
	scene.add(fill);

	const assembly = new THREE.Group();
	scene.add(assembly);
	const coreGeometry = new THREE.TorusGeometry(1.55, 0.055, 10, 96);
	const coreMaterial = new THREE.MeshStandardMaterial({ color: 0x36dff2, emissive: 0x0b6178, metalness: 0.58, roughness: 0.3 });
	const coreRing = new THREE.Mesh(coreGeometry, coreMaterial);
	coreRing.rotation.x = Math.PI / 2;
	assembly.add(coreRing);

	const segmentGeometry = new THREE.BoxGeometry(0.52, 0.22, 0.34);
	const segmentMaterial = new THREE.MeshStandardMaterial({ color: 0x9cc9d6, emissive: 0x183d4a, metalness: 0.58, roughness: 0.32 });
	const segments = new THREE.InstancedMesh(segmentGeometry, segmentMaterial, 24);
	const dummy = new THREE.Object3D();
	for (let index = 0; index < segments.count; index++) {
		const angle = (index / segments.count) * Math.PI * 2;
		dummy.position.set(Math.cos(angle) * 2.45, 0, Math.sin(angle) * 2.45);
		dummy.rotation.set(0, -angle, 0);
		dummy.updateMatrix();
		segments.setMatrixAt(index, dummy.matrix);
		segments.setColorAt(index, new THREE.Color().setHSL(0.51 + (index % 3) * 0.035, 0.42, 0.62));
	}
	segments.instanceMatrix.needsUpdate = true;
	if (segments.instanceColor) segments.instanceColor.needsUpdate = true;
	assembly.add(segments);

	const adapters = getInstances(segments).filter((instance): instance is NonNullable<typeof instance> => instance !== null);
	try { timeline.add(assembly, { rotateY: [0, 360], duration: 5200, ease: "inOutSine" }, 0); }
	catch (error) { throw new Error("Anime.js Three adapter rejected the Object3D target.", { cause: error }); }
	try { timeline.add(adapters, {
		rotateY: [0, 180],
		scale: [0.35, 1],
		duration: 1300,
		ease: "outCubic",
		delay: stagger(28, { from: "center", grid: [6, 4], seed: 17 }),
	}, 0); }
	catch (error) { throw new Error("Anime.js Three adapter rejected the InstancedMesh target.", { cause: error }); }
	try { timeline.add(coreRing, { scale: [0.72, 1], rotateY: [0, 180], duration: 1800, ease: "outExpo" }, 0); }
	catch (error) { throw new Error("Anime.js Three adapter rejected the core mesh target.", { cause: error }); }

	const draw = () => { commitChanges(segments); renderer.render(scene, camera); };
	const resize = () => {
		if (disposed) return;
		const width = Math.max(1, host.clientWidth || 640), height = Math.max(1, host.clientHeight || 360);
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		renderer.setSize(width, height, false);
		draw();
	};
	let disposed = false;
	const resizeObserver = new ResizeObserver(resize);
	resizeObserver.observe(host);
	if (renderer instanceof THREE.WebGLRenderer) {
		renderer.setPixelRatio(pixelRatio);
		renderer.domElement.setAttribute("aria-label", "Vista previa 3D de Spatial Motion");
		renderer.domElement.style.cssText = "display:block;width:100%;height:100%;";
		host.replaceChildren(renderer.domElement);
	}
	resize();

	return {
		onUpdate: draw,
		dispose() {
			if (disposed) return;
			disposed = true;
			resizeObserver.disconnect();
			segmentGeometry.dispose();
			segmentMaterial.dispose();
			coreGeometry.dispose();
			coreMaterial.dispose();
			renderer.dispose();
			assembly.clear();
			scene.clear();
			host.replaceChildren();
		},
	};
}
