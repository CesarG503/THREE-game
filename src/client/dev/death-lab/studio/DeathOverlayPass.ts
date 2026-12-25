/**
 * DeathOverlayPass — a small 3D scene drawn after the world (depth cleared),
 * so death-experience emblems (trophy, skull, medal…) always read clearly over
 * the 3D world while the DOM HUD (texts, buttons) stays on top of them.
 *
 * The camera never moves: modules place objects in screen terms with
 * `screenPoint(xPct, yPct, depth)`. Lights are built in so emblems look the
 * same in every map and in the death lab.
 */

import * as THREE from "three";

export class DeathOverlayPass {
	readonly scene = new THREE.Scene();
	readonly camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 100);

	constructor() {
		this.camera.position.set(0, 0, 0);
		this.camera.lookAt(0, 0, -1);
		this.scene.add(new THREE.AmbientLight(0xffffff, 0.9));
		const key = new THREE.DirectionalLight(0xffffff, 2.2);
		key.position.set(2, 3, 2);
		const rim = new THREE.DirectionalLight(0x8b5cf6, 1.4);
		rim.position.set(-3, 1, -1);
		const fill = new THREE.DirectionalLight(0x08d9ff, 0.8);
		fill.position.set(0, -2, 3);
		this.scene.add(key, rim, fill);
	}

	/** True when something besides the built-in lights is on the layer. */
	get hasContent(): boolean {
		return this.scene.children.some((c) => !(c as THREE.Light).isLight);
	}

	/** Keeps the layer's aspect equal to the main view. */
	syncAspect(aspect: number): void {
		if (!Number.isFinite(aspect) || aspect <= 0 || Math.abs(this.camera.aspect - aspect) < 1e-4) return;
		this.camera.aspect = aspect;
		this.camera.updateProjectionMatrix();
	}

	/**
	 * Camera-space point for a screen position: x/y in percent of the view
	 * (0,0 = top-left), `depth` in units in front of the camera.
	 */
	screenPoint(xPct: number, yPct: number, depth = 6, out = new THREE.Vector3()): THREE.Vector3 {
		const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * depth;
		const halfW = halfH * this.camera.aspect;
		return out.set(((xPct / 100) * 2 - 1) * halfW, (1 - (yPct / 100) * 2) * halfH, -depth);
	}

	/** World units per screen-height percent at `depth` (to size objects in screen terms). */
	unitsPerPercent(depth = 6): number {
		return (Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * depth * 2) / 100;
	}

	render(renderer: THREE.WebGLRenderer, aspect: number): void {
		if (!this.hasContent) return;
		this.syncAspect(aspect);
		const autoClear = renderer.autoClear;
		renderer.autoClear = false; // keep the world's colour underneath
		renderer.clearDepth();
		renderer.render(this.scene, this.camera);
		renderer.autoClear = autoClear;
	}

	dispose(): void {
		// Content belongs to the modules that added it (they free it); only the lights are ours.
		this.scene.clear();
	}
}
