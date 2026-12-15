/**
 * GameDeathStage — the real game world as a DeathStage, so death-lab
 * modules (camera, character, effects, HUD) play at the actual death point.
 *
 * - anchor: where the player died (feet of the character model).
 * - camera: the game's main camera, taken over by DeathCameraTakeover.
 * - victimRig: the active character model. setPose tilts the model's first
 *   child to the ground and restores its original transform at pose 0.
 * - fx: only a floor shockwave ring, created on demand. Lights, fog and
 *   particles of the map are never touched.
 * - onFrame / overlay: real-time ticks and the emblem layer, when the scene
 *   manager provides render updaters and overlay passes.
 * - killerPosition: the verified shooter's live position (the remote player),
 *   supplied by DeathManager; null when nobody killed the player.
 */

/** The parts of SceneManager the stage hooks into (optional: tests pass none). */
export interface GameDeathStageHost {
	addRenderUpdater?(fn: (timeSeconds: number) => void): () => void;
	addOverlayPass?(pass: DeathOverlayPass): () => void;
}

import * as THREE from "three";
import type { CharacterRig, DeathStage, DeathStageFx } from "../../dev/death-lab/studio/DeathStage";
import { DeathOverlayPass } from "../../dev/death-lab/studio/DeathOverlayPass";

/** Half the thickness of a lying blocky body, so it rests on the floor instead of sinking in. */
const LYING_LIFT = 0.18;

/** A rig that can re-apply its last pose after the game's own animation ran. */
export interface HoldableCharacterRig extends CharacterRig {
	/** Re-applies the last pose set by a module; does nothing while standing (pose 0). */
	hold(): void;
}

/** Wraps a character model so modules can collapse it and stand it back up. */
export function createCharacterRig(model: THREE.Object3D | null | undefined): HoldableCharacterRig {
	const root = model ?? new THREE.Group();
	const body = root.children[0] ?? null;
	const rest = body ? { position: body.position.clone(), rotation: body.rotation.clone() } : null;
	// Modules that move the pelvis directly get a detached pivot: harmless on real models.
	const pelvis = new THREE.Group();
	let current = 0;
	// Feet height in the body's parent space: the model root sits on the ground.
	const feetY = 0;

	const rig: HoldableCharacterRig = {
		root,
		pelvis,
		materials: {},
		hold() {
			if (current > 0) rig.setPose(current);
		},
		setPose(progress: number) {
			if (!body || !rest) return;
			const p = Math.max(0, Math.min(1, progress));
			current = p;
			body.position.copy(rest.position);
			body.rotation.copy(rest.rotation);
			if (p <= 0) return;
			// Flinch back, then fall forward onto the ground.
			const fall = p < 0.35 ? (p / 0.35) * 0.25 : 0.25 + ((p - 0.35) / 0.65) * (Math.PI / 2 - 0.25);
			body.rotation.x = rest.rotation.x - fall;
			// The body pivots on its middle; turn it around the feet instead so it
			// ends lying on the ground, not floating at hip height.
			const h = rest.position.y - feetY;
			if (h > 0) {
				const lie = Math.min(1, fall / (Math.PI / 2));
				body.position.y = feetY + h * Math.cos(fall) + LYING_LIFT * lie;
				body.position.z = rest.position.z - h * Math.sin(fall);
			}
		},
	};
	return rig;
}

export class GameDeathStage implements DeathStage {
	readonly root: THREE.Scene;
	readonly camera: THREE.PerspectiveCamera;
	readonly cameraTarget: THREE.Vector3;
	readonly anchor: THREE.Vector3;
	readonly victimRig: HoldableCharacterRig;
	readonly fx: DeathStageFx;
	readonly overlay?: DeathOverlayPass;
	private readonly temps = new Set<THREE.Object3D>();
	private readonly visualRay = new THREE.Raycaster();
	private readonly frameFns = new Set<(dt: number) => void>();
	private removeUpdater: (() => void) | null = null;
	private removeOverlay: (() => void) | null = null;
	private readonly host?: GameDeathStageHost;
	private readonly shockwave: THREE.Mesh;

	/** Distance free of world geometry from `origin` along unit `dir`, up to `max` (null = no hit). */
	private readonly raycast?: (origin: THREE.Vector3, dir: THREE.Vector3, max: number) => number | null;
	private readonly killerSource?: () => THREE.Vector3 | null;

	constructor(opts: {
		scene: THREE.Scene;
		camera: THREE.PerspectiveCamera;
		anchor: THREE.Vector3;
		model?: THREE.Object3D | null;
		raycast?: (origin: THREE.Vector3, dir: THREE.Vector3, max: number) => number | null;
		host?: GameDeathStageHost;
		killerPosition?: () => THREE.Vector3 | null;
	}) {
		this.raycast = opts.raycast;
		this.killerSource = opts.killerPosition;
		this.host = opts.host;
		if (opts.host?.addOverlayPass) {
			this.overlay = new DeathOverlayPass();
			this.removeOverlay = opts.host.addOverlayPass(this.overlay);
		}
		this.root = opts.scene;
		this.camera = opts.camera;
		this.anchor = opts.anchor.clone();
		this.cameraTarget = this.anchor.clone().add(new THREE.Vector3(0, 1, 0));
		this.victimRig = createCharacterRig(opts.model);

		this.shockwave = new THREE.Mesh(
			new THREE.RingGeometry(0.8, 1.05, 48),
			new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false }),
		);
		this.shockwave.rotation.x = -Math.PI / 2;
		this.shockwave.position.copy(this.anchor).add(new THREE.Vector3(0, 0.04, 0));
		this.spawnTemp(this.shockwave);
		this.fx = { shockwave: this.shockwave };
	}

	killerPosition(): THREE.Vector3 | null {
		return this.killerSource?.() ?? null;
	}

	clipCamera(from: THREE.Vector3, to: THREE.Vector3): number {
		const dir = to.clone().sub(from);
		const full = dir.length();
		if (full < 1e-4) return full;
		dir.divideScalar(full);
		let free = full;
		if (this.raycast) {
			const hit = this.raycast(from, dir, full);
			if (hit !== null) free = Math.min(free, Math.max(0, hit));
		}
		const visual = this.visualClearance(from, dir, free);
		if (visual !== null) free = Math.min(free, visual);
		return free;
	}

	/** Distance to the first visible map mesh (decor without colliders) along `dir`, or null. */
	visualClearance(from: THREE.Vector3, dir: THREE.Vector3, max: number): number | null {
		const targets: THREE.Object3D[] = [];
		for (const child of this.root.children) {
			if (child.visible && child.userData?.isMapObject && !this.temps.has(child)) targets.push(child);
		}
		if (targets.length === 0) return null;
		this.visualRay.set(from, dir);
		this.visualRay.far = max;
		const hits = this.visualRay.intersectObjects(targets, true);
		for (const h of hits) {
			if ((h.object as THREE.Mesh).isMesh && h.object.visible) return Math.max(0, h.distance);
		}
		return null;
	}

	spawnTemp(obj: THREE.Object3D): () => void {
		this.root.add(obj);
		this.temps.add(obj);
		return () => {
			this.root.remove(obj);
			this.temps.delete(obj);
		};
	}

	onFrame(fn: (dtSeconds: number) => void): () => void {
		if (!this.host?.addRenderUpdater) return () => {};
		this.frameFns.add(fn);
		if (!this.removeUpdater) {
			let last = -1;
			this.removeUpdater = this.host.addRenderUpdater((time) => {
				// Real seconds between rendered frames, capped so a stalled tab doesn't jump.
				const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, time - last));
				last = time;
				for (const f of [...this.frameFns]) f(dt);
			});
		}
		return () => {
			this.frameFns.delete(fn);
		};
	}

	/** Removes anything still on stage and stands the character back up. */
	dispose(): void {
		for (const obj of this.temps) this.root.remove(obj);
		this.temps.clear();
		this.frameFns.clear();
		this.removeUpdater?.();
		this.removeUpdater = null;
		this.removeOverlay?.();
		this.removeOverlay = null;
		this.overlay?.dispose();
		this.shockwave.geometry.dispose();
		(this.shockwave.material as THREE.Material).dispose();
		this.victimRig.setPose(0);
	}
}

/**
 * Saves the camera when the experience takes it and gives it back afterwards.
 * While active, GameLoop skips the gameplay camera controller (same pattern
 * as LogicCameraSystem.activateCamera / deactivateCamera).
 */
export class DeathCameraTakeover {
	private saved: { position: THREE.Vector3; quaternion: THREE.Quaternion; fov: number } | null = null;

	constructor(private readonly camera: THREE.PerspectiveCamera) {}

	get active(): boolean {
		return this.saved !== null;
	}

	activate(): void {
		if (this.saved) return;
		this.saved = { position: this.camera.position.clone(), quaternion: this.camera.quaternion.clone(), fov: this.camera.fov };
	}

	release(): void {
		if (!this.saved) return;
		this.camera.position.copy(this.saved.position);
		this.camera.quaternion.copy(this.saved.quaternion);
		this.camera.fov = this.saved.fov;
		this.camera.updateProjectionMatrix();
		this.saved = null;
	}
}
