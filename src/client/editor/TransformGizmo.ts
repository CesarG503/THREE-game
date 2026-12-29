import * as THREE from "three";
import { CHECKPOINT, selectedCheckpoints, type Point } from "../checkpoints/CheckpointCircuit";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";

import { ACTOR_LIMITS, normalizeActor } from "../../../server/shared/actorContract";
import { createActorEditor } from "../ui/actors/actorEditing";
import { poseOf, recordMoved } from "./history/objectHistory";
import { createCurveDeformer, curveDimensions, normalizeCurvature, supportsCurvature, type CurveAxis } from "../utils/CurvatureUtils";

// TransformControls passes normalized coordinates to Raycaster.setFromCamera.
// The installed Three typings only declare the DOM event overload.
declare module "three/examples/jsm/controls/TransformControls.js" {
	interface TransformControls {
		pointerHover(pointer: THREE.Vector2): void;
	}
}

export type TransformMode = "translate" | "scale" | "rotate" | "curvature";
type Axis = "x" | "y" | "z";

const TRANSFORM_MODES: TransformMode[] = ["translate", "scale", "rotate", "curvature"];
const GIZMO_LAYER = 31;
const MIN_DIMENSION = 0.1;

function cloneDimensions(source: any) {
	if (source?.userData?.customDimensions) {
		const d = source.userData.customDimensions;
		return {
			x: Number(d.x) || 1,
			y: Number(d.y) || 1,
			z: Number(d.z) || 1,
		};
	}
	const dims = source?.userData?.originalScale || { x: 1, y: 1, z: 1 };
	return {
		x: Number(dims.x) || 1,
		y: Number(dims.y) || 1,
		z: Number(dims.z) || 1,
	};
}

function clampDimension(value: number) {
	if (!Number.isFinite(value)) return MIN_DIMENSION;
	return Math.max(MIN_DIMENSION, Math.abs(value));
}

export class TransformGizmo {
	game: any;
	inspector: any;
	controls: TransformControls;
	helper: THREE.Object3D;
	proxy: THREE.Object3D;
	target: THREE.Object3D | null;
	modeIndex: number;
	private sessionMode: TransformMode = "translate";
	private chosenSpace: "local" | "world" = "local";
	private modeIndicatorTimer: any = null;
	dragState: any;
	wasInputEnabled: boolean | null;
	tmpBox: THREE.Box3;
	tmpSphere: THREE.Sphere;
	tmpSize: THREE.Vector3;
	curvatureActive = false;
	curvatureOriginEditing = false;
	section: THREE.LineLoop;
	curveArc: THREE.Line;
	originMarkers = new THREE.Group();
	originPath = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x48ddff, depthTest: false, transparent: true, opacity: 0.45 }));
	private originPointer: number | null = null;
	private originDragSurface: THREE.Mesh | null = null;

	constructor(game: any, inspector: any) {
		this.game = game;
		this.inspector = inspector;
		this.target = null;
		this.modeIndex = 0;
		this.dragState = null;
		this.wasInputEnabled = null;
		this.tmpBox = new THREE.Box3();
		this.tmpSphere = new THREE.Sphere();
		this.tmpSize = new THREE.Vector3();

		this.proxy = new THREE.Object3D();
		this.proxy.name = "TransformGizmoProxy";
		this.proxy.visible = false;
		this.proxy.userData.ignoreRaycast = true;
		game.sceneManager.scene.add(this.proxy);

		this.section = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x48ddff, depthTest: false, transparent: true, opacity: 0.9 }));
		this.section.name = "CurvatureOriginSection";
		this.section.visible = false;
		this.applyGizmoLayer(this.section);
		game.sceneManager.scene.add(this.section);

		this.curveArc = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffbd45, depthTest: false }));
		this.curveArc.visible = false;
		this.applyGizmoLayer(this.curveArc);
		game.sceneManager.scene.add(this.curveArc);

		this.controls = new TransformControls(game.sceneManager.camera, game.sceneManager.renderer.domElement);
		this.controls.setMode("translate");
		this.controls.setSpace("local");
		this.controls.setColors(0xff4d4d, 0x4dff6d, 0x4d8dff, 0xffd84d);

		this.helper = this.controls.getHelper();
		this.helper.visible = false;
		this.applyGizmoLayer(this.helper);

		game.sceneManager.camera.layers.enable(GIZMO_LAYER);
		this.controls.getRaycaster().layers.set(GIZMO_LAYER);
		game.sceneManager.scene.add(this.helper);

		game.sceneManager.scene.add(this.originMarkers, this.originPath);
		this.originMarkers.visible = this.originPath.visible = false;
		this.applyGizmoLayer(this.originPath);
		const canvas = game.sceneManager.renderer.domElement;
		canvas.addEventListener("pointerdown", this.handleOriginPointerDown, true);
		canvas.addEventListener("pointermove", this.handleOriginPointerMove, true);
		canvas.addEventListener("pointerup", this.handleOriginPointerUp, true);
		canvas.addEventListener("pointercancel", this.handleOriginPointerUp, true);
		canvas.addEventListener("lostpointercapture", this.handleOriginPointerUp, true);
		canvas.addEventListener("pointercancel", this.finishInteraction);
		canvas.addEventListener("lostpointercapture", this.finishInteraction);
		window.addEventListener("blur", this.finishInteraction);
		this.controls.addEventListener("mouseDown", this.handleMouseDown);
		this.controls.addEventListener("mouseUp", this.handleMouseUp);
		this.controls.addEventListener("objectChange", this.handleObjectChange);
	}

	public getSupportedModes(targetObj?: THREE.Object3D): TransformMode[] {
		const target = targetObj || this.target;
		if (!target) return ["translate"];
		if (target.userData.mapObjectType === CHECKPOINT && selectedCheckpoints(this.game, target as Point).length > 1) {
			return ["scale", "rotate"];
		}
		if (target.userData?.isEditorGroupPivot || target.userData?.isGroup) {
			return ["translate", "rotate"];
		}
		const canCurv = target === this.target ? this.canCurve() : (supportsCurvature(target.userData?.mapObjectType) && target.userData?.originalScale?.curvature?.enabled);
		if (canCurv) {
			return ["translate", "scale", "rotate", "curvature"];
		}
		return ["translate", "scale", "rotate"];
	}

	attach(object: THREE.Object3D) {
		if (this.dragState) this.finishInteraction();
		this.curvatureActive = false;
		this.curvatureOriginEditing = false;
		this.section.visible = false;
		this.target = object;

		// Preservar modo de sesión si el nuevo objetivo lo admite
		const supported = this.getSupportedModes();
		if (!supported.includes(this.sessionMode)) {
			this.sessionMode = supported[0]!;
		}
		this.modeIndex = supported.indexOf(this.sessionMode);
		this.syncProxyFromTarget(true);
		this.controls.attach(this.proxy);
		this.setMode(this.sessionMode);
		this.helper.visible = true;
		this.game.interaction?.sync?.();
		this.showModeIndicator(this.sessionMode);
	}

	detach() {
		this.finishOriginDrag();
		if (this.dragState && this.target) this.handleMouseUp();
		this.curvatureActive = false;
		this.curvatureOriginEditing = false;
		this.section.visible = false;
		this.curveArc.visible = false;
		this.originMarkers.visible = this.originPath.visible = false;
		this.target = null;
		this.dragState = null;
		this.controls.detach();
		this.helper.visible = false;
		this.proxy.visible = false;
		this.restoreInput();
	}

	isInteracting(): boolean {
		return !!(
			this.dragState ||
			this.controls?.dragging ||
			this.originPointer !== null
		);
	}

	isPointerOverGizmo(mouse?: THREE.Vector2): boolean {
		if (!this.target || !this.controls || !this.helper.visible) return false;
		if (this.controls.dragging || this.dragState || this.originPointer !== null) return true;
		if (mouse && typeof this.controls.pointerHover === "function") {
			// Three.js TransformControls.pointerHover acepta Vector2 en runtime, aunque @types/three lo tipa como PointerEvent | null
			this.controls.pointerHover(mouse as unknown as PointerEvent);
			return this.controls.axis !== null;
		}
		return this.controls.axis !== null;
	}

	cycleMode(): TransformMode {
		if (!this.target || this.dragState) return this.getMode();
		const modes = this.getSupportedModes();
		const currentIndex = modes.indexOf(this.sessionMode);
		const nextIndex = (currentIndex + 1) % modes.length;
		this.sessionMode = modes[nextIndex];
		this.modeIndex = nextIndex;
		this.setMode(this.sessionMode);
		this.syncProxyFromTarget(true);
		this.showModeIndicator(this.sessionMode);
		return this.sessionMode;
	}

	getMode(): TransformMode {
		return this.sessionMode;
	}

	update() {
		if (!this.target || this.dragState) return;
		this.syncProxyFromTarget(false);
		this.updateSize();
	}

	dispose() {
		this.allowFreeTurn(true);
		const canvas = this.game.sceneManager.renderer.domElement;
		canvas.removeEventListener("pointercancel", this.finishInteraction);
		canvas.removeEventListener("lostpointercapture", this.finishInteraction);
		window.removeEventListener("blur", this.finishInteraction);
		this.detach();
		this.controls.removeEventListener("mouseDown", this.handleMouseDown);
		this.controls.removeEventListener("mouseUp", this.handleMouseUp);
		this.controls.removeEventListener("objectChange", this.handleObjectChange);
		canvas.removeEventListener("pointerdown", this.handleOriginPointerDown, true);
		canvas.removeEventListener("pointermove", this.handleOriginPointerMove, true);
		canvas.removeEventListener("pointerup", this.handleOriginPointerUp, true);
		canvas.removeEventListener("pointercancel", this.handleOriginPointerUp, true);
		canvas.removeEventListener("lostpointercapture", this.handleOriginPointerUp, true);
		this.originMarkers.removeFromParent();
		for (const child of this.originMarkers.children as THREE.Mesh[]) { child.geometry.dispose(); (child.material as THREE.Material).dispose(); }
		this.originPath.removeFromParent();
		this.originPath.geometry.dispose();
		(this.originPath.material as THREE.Material).dispose();
		this.controls.disconnect();
		this.game.sceneManager.scene.remove(this.helper);
		this.game.sceneManager.scene.remove(this.proxy);
		this.section.removeFromParent();
		this.section.geometry.dispose();
		this.curveArc.removeFromParent();
		this.curveArc.geometry.dispose();
		(this.curveArc.material as THREE.Material).dispose();
		(this.section.material as THREE.Material).dispose();
		this.helper.traverse((child: any) => {
			child.geometry?.dispose?.();
			if (Array.isArray(child.material)) {
				child.material.forEach((material: any) => material.dispose?.());
			} else {
				child.material?.dispose?.();
			}
		});
		if (this.modeIndicatorTimer) clearTimeout(this.modeIndicatorTimer);
		document.getElementById("viper-gizmo-mode-badge")?.remove();
	}

	private canCurve() {
		return this.target && supportsCurvature(this.target.userData.mapObjectType) && this.target.userData.originalScale?.curvature?.enabled;
	}

	get space(): "local" | "world" { return this.chosenSpace; }
	setSpace(space: "local" | "world") {
		this.chosenSpace = space;
		if (!this.dragState) this.setMode(this.sessionMode);
	}

	setMode(mode: TransformMode) {
		const supported = this.getSupportedModes();
		if (!supported.includes(mode)) {
			mode = supported[0]!;
		}
		if (this.dragState || (mode === "curvature" && !this.canCurve())) return;
		this.sessionMode = mode;
		this.curvatureActive = mode === "curvature";
		this.modeIndex = supported.indexOf(mode);
		this.controls.setMode(mode === "curvature" ? "translate" : mode);
		this.controls.setSpace(mode === "translate" || mode === "rotate" ? this.chosenSpace : "local");
		this.controls.setColors(...(this.curvatureActive ? (this.curvatureOriginEditing ? [0x48ddff, 0x48ddff, 0x48ddff, 0xffffff] : [0xffbd45, 0xffbd45, 0xffbd45, 0xffffff]) : [0xff4d4d, 0x4dff6d, 0x4d8dff, 0xffd84d]) as [number, number, number, number]);
		this.syncProxyFromTarget(true);
		this.inspector.syncCurvatureInputs?.();
	}

	setCurvatureOriginEditing(editing: boolean) {
		if (this.dragState || !this.canCurve()) return;
		this.curvatureOriginEditing = editing;
		this.setMode("curvature");
	}

	/** The two free-turn handles cover more screen than the upright ring, and grabbing one tips a whole house over. */
	private freeTurn: [THREE.Object3D, THREE.Object3D][] = [];
	private allowFreeTurn(allow: boolean) {
		if (allow) { for (const [parent, handle] of this.freeTurn) parent.add(handle); this.freeTurn = []; return; }
		if (this.freeTurn.length) return;
		const parts = (this.controls as any)._gizmo;
		for (const parent of [parts?.gizmo?.rotate, parts?.picker?.rotate]) for (const handle of [...(parent?.children ?? [])]) if (handle.name === "E" || handle.name === "XYZE") { this.freeTurn.push([parent, handle]); parent.remove(handle); }
	}

	private updateModeVisuals() {
		this.allowFreeTurn(!(this.target?.userData.isEditorGroupPivot || this.target?.userData.isGroup));
		const curve = normalizeCurvature(this.target?.userData.originalScale?.curvature);
		const axis = this.curvatureOriginEditing ? curve.axis : curve.direction;
		const actorRotate = this.sessionMode === "rotate" && this.target?.userData.mapObjectType === "viper_actor";
		this.controls.showX = !actorRotate && (!this.curvatureActive || axis === "x");
		this.controls.showY = !this.curvatureActive || axis === "y";
		this.controls.showZ = !actorRotate && (!this.curvatureActive || axis === "z");
	}

	private pointerRay(event: PointerEvent) {
		const rect = this.game.sceneManager.renderer.domElement.getBoundingClientRect();
		const ray = new THREE.Raycaster();
		ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), this.game.sceneManager.camera);
		return ray;
	}

	private handleOriginPointerDown = (event: PointerEvent) => {
		if (event.button !== 0 || !this.curvatureActive || !this.curvatureOriginEditing || !this.target || this.dragState) return;
		const mesh = this.target as THREE.Mesh;
		if (!mesh.geometry?.getAttribute("curveSourcePosition")) return;
		const ray = this.pointerRay(event);
		this.originMarkers.updateMatrixWorld(true);
		ray.layers.set(GIZMO_LAYER);
		const marker = ray.intersectObjects(this.originMarkers.children)[0];
		ray.layers.set(0);
		mesh.updateWorldMatrix(true, false);
		const hit = ray.intersectObject(mesh, false)[0];
		if (!marker && !hit && !this.controls.axis) return;
		event.preventDefault(); event.stopImmediatePropagation();
		if (marker) {
			this.inspector.updateCurvature?.({ activeLayer: marker.object.userData.curveLayer }, false);
			this.syncProxyFromTarget(true);
		}
		this.originDragSurface = new THREE.Mesh(mesh.geometry.clone(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
		this.originDragSurface.matrixAutoUpdate = false;
		this.originDragSurface.matrix.copy(mesh.matrixWorld);
		this.originDragSurface.matrixWorld.copy(mesh.matrixWorld);
		this.handleMouseDown();
		this.originPointer = event.pointerId;
		this.controls.enabled = false;
		this.controls.dispatchEvent({ type: "dragging-changed", value: true });
		this.game.sceneManager.renderer.domElement.setPointerCapture(event.pointerId);
		if (!marker && hit) this.moveOriginToPointer(event);
	};

	private moveOriginToPointer(event: PointerEvent) {
		if (!this.originDragSurface || !this.target || !this.dragState) return;
		const ray = this.pointerRay(event);
		const hit = ray.intersectObject(this.originDragSurface, false)[0];
		const curve = this.dragState.curvatureStart;
		const dims = curveDimensions(this.target.userData.mapObjectType, this.target.userData.originalScale);
		let origin: number;
		if (hit?.face) {
			const geometry = this.originDragSurface.geometry;
			const positions = geometry.getAttribute("position"), source = geometry.getAttribute("curveSourcePosition");
			const indices = [hit.face.a, hit.face.b, hit.face.c];
			const vertices = indices.map(i => new THREE.Vector3().fromBufferAttribute(positions, i));
			const local = this.originDragSurface.worldToLocal(hit.point.clone());
			const weights = THREE.Triangle.getBarycoord(local, vertices[0], vertices[1], vertices[2], new THREE.Vector3());
			if (!weights) return;
			const material = new THREE.Vector3();
			indices.forEach((i, j) => material.addScaledVector(new THREE.Vector3().fromBufferAttribute(source, i), weights.getComponent(j)));
			origin = material[curve.axis] / dims[curve.axis] + 0.5;
		} else {
			const deformer = createCurveDeformer(dims, curve);
			let best = Infinity;
			origin = curve.origin;
			const rect = this.game.sceneManager.renderer.domElement.getBoundingClientRect();
			for (let i = 0; i <= 192; i++) {
				const p = new THREE.Vector3(); p[curve.axis] = (i / 192 - 0.5) * dims[curve.axis];
				this.target.localToWorld(deformer.transform(p)).project(this.game.sceneManager.camera);
				const distance = ((p.x + 1) * rect.width / 2 + rect.left - event.clientX) ** 2 + ((1 - p.y) * rect.height / 2 + rect.top - event.clientY) ** 2;
				const score = distance + Math.abs(i / 192 - this.target.userData.originalScale.curvature.origin) * 0.01;
				if (score < best) { best = score; origin = i / 192; }
			}
		}
		this.inspector.updateCurvature?.({ activeLayer: curve.activeLayer, origin: THREE.MathUtils.clamp(origin, 0, 1) }, false);
		this.syncProxyFromTarget(true);
	}

	private handleOriginPointerMove = (event: PointerEvent) => {
		if (event.pointerId !== this.originPointer) return;
		event.preventDefault(); event.stopImmediatePropagation();
		this.moveOriginToPointer(event);
	};

	private handleOriginPointerUp = (event: PointerEvent) => {
		if (event.pointerId !== this.originPointer) return;
		event.preventDefault(); event.stopImmediatePropagation();
		this.finishOriginDrag();
	};

	private finishOriginDrag() {
		if (this.originPointer === null) return;
		const pointer = this.originPointer;
		this.originPointer = null;
		const canvas = this.game.sceneManager.renderer.domElement;
		if (canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
		this.originDragSurface?.geometry.dispose();
		(this.originDragSurface?.material as THREE.Material)?.dispose();
		this.originDragSurface = null;
		this.controls.enabled = true;
		this.controls.dispatchEvent({ type: "dragging-changed", value: false });
		this.handleMouseUp();
	}

	private handleMouseDown = () => {
		if (!this.target || this.dragState) return;
		if (this.game.editorExplorer?.refuseLocked?.([this.target.userData.groupId || this.target.userData.uuid])) { this.controls.dragging = false; return; }
		if (this.game.interaction && !this.game.interaction.begin("gizmo-drag", this.finishInteraction)) {
			this.controls.dragging = false;
			return;
		}

		this.target.updateWorldMatrix(true, true);
		this.target.userData.isGizmoDragging = true;

		this.dragState = {
			mode: this.getMode(),
			moveCurveOrigin: this.curvatureOriginEditing,
			curveHandleScale: this.curvatureActive ? this.getCurveHandleFrame().scale : 1,
			curvatureStart: normalizeCurvature(this.target.userData.originalScale?.curvature),
			dimensionsStart: cloneDimensions(this.target),
			proxyPositionStart: this.proxy.position.clone(),
			proxyQuaternionStart: this.proxy.quaternion.clone(),
			proxyScaleStart: this.proxy.scale.clone(),
			targetWorldPositionStart: this.target.getWorldPosition(new THREE.Vector3()),
			targetQuaternionStart: this.target.quaternion.clone(),
			poseStart: poseOf(this.target),
			positionStart: this.target.position.clone(),
			actorStart: this.target.userData.mapObjectType === "viper_actor" ? normalizeActor(this.target.userData.logicProperties?.actor) : null,
			actorSession: this.getMode() === "scale" && this.target.userData.mapObjectType === "viper_actor" ? createActorEditor(this.game).beginActorEdit(this.target, "Cambiar tamaño") : null,
		};

		if (this.target.userData.isEditorGroupPivot && this.game.editorGroupManager) {
			this.game.editorGroupManager.beginGroupTransform(
				this.target.userData.groupId,
				(id: string) => this.resolveObject3D(id)
			);
		}

		// NO desactivamos inputManager.enabled para permitir movimiento WASD y salto.
		// InteractionCoordinator maneja el bloqueo exclusivo de acciones de ataque y construcción.

		document.exitPointerLock?.();
		this.game.cameraController?.setUIOpen?.(true);
	};

	private handleMouseUp = () => {
		if (!this.target || !this.dragState) {
			this.restoreInput();
			return;
		}

		this.target.userData.isGizmoDragging = false;

		if (this.dragState.mode === "scale") {
			if (this.dragState.actorSession) this.dragState.actorSession.commit();
			else this.inspector.applyGizmoDimensions?.(this.getPreviewDimensions(), this.dragState.dimensionsStart);
		} else if (this.dragState.mode === "rotate" && this.target.userData.mapObjectType === CHECKPOINT) {
			this.inspector.applyCheckpointGizmoRotation(this.dragState.targetQuaternionStart);
		} else {
			this.inspector.applyGizmoTransform?.(this.target, this.dragState.mode);
			this.inspector.syncTransformInputs?.();
			this.inspector.refreshPhysicsAndVisuals?.();
		}

		if (this.target.userData.isEditorGroupPivot) {
			if (this.game.editorGroupManager) {
				this.game.editorGroupManager.endGroupTransform(this.target.userData.groupId);
			}

			if (this.game.broadcastObjectUpdate && this.game.editorHierarchy) {
				const descendants = this.game.editorHierarchy.getDescendants(this.target.userData.groupId);
				descendants.forEach((d: any) => {
					if (!d.isGroup) {
						const obj = this.resolveObject3D(d.id);
						if (obj) this.game.broadcastObjectUpdate(obj);
					}
				});
			}
			if (this.game.editorExplorer) {
				this.game.editorExplorer.renderTree();
			}
		}

		if (this.game.editorGroupManager?.isCouplingMode()) {
			this.game.editorGroupManager.updateCouplingVisuals((id: string) => this.resolveObject3D(id));
		}

		const poseStart = this.dragState.mode === "translate" || this.dragState.mode === "rotate" ? this.dragState.poseStart : null;
		this.dragState = null;
		this.proxy.scale.set(1, 1, 1);
		this.syncProxyFromTarget(true);
		this.restoreInput();
		this.game.interaction?.end("gizmo-drag");
		this.game.updateEditorInteractionMode?.();
		// Only once the drag is closed: recording places the object, which attaches the gizmo again.
		if (poseStart) recordMoved(this.game, this.target, poseStart);
	};

	cancelInteraction(): boolean {
		if (!this.dragState || !this.target) return false;
		if (this.dragState.mode === "curvature" || this.target.userData.isEditorGroupPivot) { this.finishInteraction(); return true; }
		const state = this.dragState;
		state.actorSession?.cancel();
		this.target.position.copy(state.positionStart);
		this.target.quaternion.copy(state.targetQuaternionStart);
		this.target.updateMatrixWorld(true);
		this.target.userData.rigidBody?.setTranslation(this.target.position, true);
		this.target.userData.rigidBody?.setRotation(this.target.quaternion, true);
		if (state.mode === "scale" && !state.actorSession) this.inspector.previewGizmoDimensions?.(state.dimensionsStart);
		this.inspector.applyGizmoTransform?.(this.target, state.mode);
		this.inspector.syncTransformInputs?.();
		this.inspector.refreshPhysicsAndVisuals?.();
		this.target.userData.isGizmoDragging = false;
		this.dragState = null;
		this.controls.dragging = false;
		this.controls.axis = null;
		this.proxy.scale.set(1, 1, 1);
		this.syncProxyFromTarget(true);
		this.restoreInput();
		this.game.interaction?.end("gizmo-drag");
		this.game.updateEditorInteractionMode?.();
		return true;
	}

	// Finalize the current transform on interrupted drags; never lose physics/history synchronization.
	finishInteraction = () => {
		this.finishOriginDrag();
		if (this.dragState) this.handleMouseUp();
		this.controls.dragging = false;
		this.controls.axis = null;
	};

	private handleObjectChange = () => {
		if (!this.target || !this.dragState) return;

		const mode = this.dragState.mode;
		if (mode === "curvature") {
			const localDelta = this.proxy.position.clone().sub(this.dragState.proxyPositionStart)
				.applyQuaternion(this.dragState.proxyQuaternionStart.clone().invert());
			const start = this.dragState.curvatureStart;
			const dims = curveDimensions(this.target.userData.mapObjectType, this.target.userData.originalScale);
			if (this.dragState.moveCurveOrigin) {
				const origin = start.origin + localDelta[start.axis] / (dims[start.axis] * this.dragState.curveHandleScale);
				this.inspector.updateCurvature?.({ activeLayer: start.activeLayer, origin: THREE.MathUtils.clamp(origin, 0, 1) }, false);
			} else {
				this.inspector.updateCurvature?.({ activeLayer: start.activeLayer, angle: start.angle + localDelta[start.direction] / (Math.max(0.5, dims[start.axis] / 2) * this.dragState.curveHandleScale) * 360 }, false);
			}
			this.syncProxyFromTarget(true);

		} else if (mode === "translate") {
			const delta = this.proxy.position.clone().sub(this.dragState.proxyPositionStart);
			const nextWorld = this.dragState.targetWorldPositionStart.clone().add(delta);
			this.applyWorldPositionToTarget(nextWorld);

			if (this.target.userData?.rigidBody) {
				this.target.userData.rigidBody.setTranslation(this.target.position, true);
				this.target.userData.rigidBody.setRotation(this.target.quaternion, true);
			}

			if (this.target.userData.isEditorGroupPivot && this.game.editorGroupManager) {
				this.game.editorGroupManager.updateGroupTransform(
					this.target.userData.groupId,
					nextWorld,
					this.target.quaternion,
					(id: string) => this.resolveObject3D(id),
					(obj: THREE.Object3D) => {
						if (obj.userData?.rigidBody) {
							obj.userData.rigidBody.setTranslation(obj.position, true);
							obj.userData.rigidBody.setRotation(obj.quaternion, true);
						}
					}
				);
			} else if (this.game.editorGroupManager?.isCouplingMode()) {
				this.game.editorGroupManager.updateCouplingVisuals((id: string) => this.resolveObject3D(id));
			}

			this.inspector.applyGizmoTransform?.(this.target, mode);
			this.inspector.syncTransformInputs?.();
		} else if (mode === "rotate") {
			let nextQuat: THREE.Quaternion;
			if (this.target.parent && this.target.parent.name !== "TransformGizmoProxy" && this.target.parent.constructor.name !== "Scene") {
				const parentWorldQuat = this.target.parent.getWorldQuaternion(new THREE.Quaternion());
				const localQuat = parentWorldQuat.clone().invert().multiply(this.proxy.quaternion);
				this.target.quaternion.copy(localQuat);
				nextQuat = localQuat;
			} else {
				const deltaQuat = this.proxy.quaternion.clone().multiply(this.dragState.proxyQuaternionStart.clone().invert());
				nextQuat = deltaQuat.multiply(this.dragState.targetQuaternionStart);
				this.target.quaternion.copy(nextQuat);
			}

			if (this.target.userData.mapObjectType === "viper_actor") {
				const yaw = new THREE.Euler().setFromQuaternion(this.target.quaternion, "YXZ").y;
				nextQuat = this.target.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0, "YXZ"));
			}

			if (this.target.userData?.rigidBody) {
				this.target.userData.rigidBody.setTranslation(this.target.position, true);
				this.target.userData.rigidBody.setRotation(this.target.quaternion, true);
			}

			if (this.target.userData.isEditorGroupPivot && this.game.editorGroupManager) {
				this.game.editorGroupManager.updateGroupTransform(
					this.target.userData.groupId,
					this.target.position,
					nextQuat,
					(id: string) => this.resolveObject3D(id),
					(obj: THREE.Object3D) => {
						if (obj.userData?.rigidBody) {
							obj.userData.rigidBody.setTranslation(obj.position, true);
							obj.userData.rigidBody.setRotation(obj.quaternion, true);
						}
					}
				);
			} else if (this.game.editorGroupManager?.isCouplingMode()) {
				this.game.editorGroupManager.updateCouplingVisuals((id: string) => this.resolveObject3D(id));
			}

			this.inspector.applyGizmoTransform?.(this.target, mode);
			this.inspector.syncTransformInputs?.();
		} else if (mode === "scale") {
			if (this.dragState.actorSession) {
				const start = this.dragState.proxyScaleStart, now = this.proxy.scale;
				const factors = [now.x / start.x, now.y / start.y, now.z / start.z];
				const factor = factors.reduce((a, b) => Math.abs(b - 1) > Math.abs(a - 1) ? b : a, 1);
				const scale = THREE.MathUtils.clamp(this.dragState.actorStart.scale * Math.abs(factor), ACTOR_LIMITS.scaleMin, ACTOR_LIMITS.scaleMax);
				this.dragState.actorSession.preview({ ...this.dragState.actorStart, scale });
			} else this.inspector.previewGizmoDimensions?.(this.getPreviewDimensions());
		}

		this.updateSize();
	};

	private resolveObject3D(uuid: string): THREE.Object3D | null {
		if (typeof this.game?.resolveObject3D === "function") {
			return this.game.resolveObject3D(uuid);
		}
		if (this.game?.editableMapObjects) {
			const found = this.game.editableMapObjects.find(
				(obj: any) => obj.userData && obj.userData.uuid === uuid
			);
			if (found) return found;
		}
		if (!this.game?.sceneManager?.scene) return null;
		const direct = this.game.sceneManager.scene.children.find(
			(c: any) => c.userData && c.userData.uuid === uuid
		);
		if (direct) return direct;
		let foundTraverse: THREE.Object3D | null = null;
		this.game.sceneManager.scene.traverse((child: any) => {
			if (!foundTraverse && child.userData && child.userData.uuid === uuid) {
				foundTraverse = child;
			}
		});
		return foundTraverse;
	}

	private shownMode: TransformMode | null = null;
	public showModeIndicator(mode: TransformMode) {
		// Choosing another piece is not changing the tool.
		if (typeof document === "undefined" || mode === this.shownMode) return;
		this.shownMode = mode;
		let el = document.getElementById("viper-gizmo-mode-badge");
		if (!el) {
			el = document.createElement("div");
			el.id = "viper-gizmo-mode-badge";
			el.style.cssText = `
				position: fixed;
				bottom: 24px;
				left: 50%;
				transform: translateX(-50%);
				background: rgba(15, 23, 42, 0.88);
				backdrop-filter: blur(8px);
				border: 1px solid rgba(56, 189, 248, 0.5);
				border-radius: 9999px;
				padding: 6px 16px;
				color: #38bdf8;
				font-size: 12px;
				font-weight: 600;
				font-family: system-ui, -apple-system, sans-serif;
				pointer-events: none;
				z-index: 9999;
				box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
				transition: opacity 0.3s ease;
			`;
			document.body.appendChild(el);
		}

		const labels: Record<TransformMode, string> = {
			translate: "Traslación (R)",
			rotate: "Rotación (R)",
			scale: "Escala (R)",
			curvature: "Curvatura (R)"
		};

		el.textContent = `Modo: ${labels[mode] || mode}`;
		el.style.opacity = "1";

		if (this.modeIndicatorTimer) clearTimeout(this.modeIndicatorTimer);
		this.modeIndicatorTimer = setTimeout(() => {
			if (el) el.style.opacity = "0";
		}, 1800);
	}

	private previewDimensionsFromProxy() {
		const dimensions = this.dragState.dimensionsStart;
		const scaleStart = this.dragState.proxyScaleStart;
		const scaleNow = this.proxy.scale;

		const next: Record<Axis, number> = { x: dimensions.x, y: dimensions.y, z: dimensions.z };
		(["x", "y", "z"] as Axis[]).forEach((axis) => {
			const start = Math.abs(scaleStart[axis]) > 0.0001 ? scaleStart[axis] : 1;
			next[axis] = clampDimension(dimensions[axis] * (scaleNow[axis] / start));
		});

		if (this.target?.userData.mapObjectType === CHECKPOINT && this.target.userData.shapeType === "sphere") {
			const diameter = [next.x, next.y, next.z].reduce((a, b) =>
				Math.abs(a - dimensions.x) > Math.abs(b - dimensions.x) ? a : b);
			return { x: diameter, y: diameter, z: diameter };
		}
		return next;
	}

	private getPreviewDimensions() {
		if (!this.target || !this.dragState) return cloneDimensions(this.target);
		return this.previewDimensionsFromProxy();
	}

	private syncProxyFromTarget(force: boolean) {
		if (!this.target || (!force && this.dragState)) return;

		const frame = this.curvatureActive ? this.getCurveHandleFrame() : null;
		this.proxy.position.copy(frame ? frame.position : this.getHandlePosition());
		this.updateSection();
		this.updateModeVisuals();
		this.proxy.quaternion.copy(frame ? frame.quaternion : this.target.getWorldQuaternion(new THREE.Quaternion()));
		this.proxy.scale.set(1, 1, 1);
		this.proxy.visible = true;
		this.proxy.updateMatrixWorld(true);
		this.updateSize();
	}

	// Geometry, markers and drag axes all use the same complete deformation.
	private getCurveHandleFrame() {
		const target = this.target!;
		const dims = curveDimensions(target.userData.mapObjectType, target.userData.originalScale);
		const curve = normalizeCurvature(target.userData.originalScale.curvature);
		const anchor = new THREE.Vector3();
		anchor[curve.axis] = (curve.origin - 0.5) * dims[curve.axis];
		const axis = this.curvatureOriginEditing ? curve.axis : curve.direction;
		const unit = new THREE.Vector3();
		unit[axis] = 1;
		const epsilon = 0.0001;
		const deformer = createCurveDeformer(dims, curve);
		const transform = (point: THREE.Vector3) => target.localToWorld(deformer.transform(point));
		const position = transform(anchor.clone());
		const tangent = transform(anchor.clone().addScaledVector(unit, epsilon))
			.sub(transform(anchor.clone().addScaledVector(unit, -epsilon))).multiplyScalar(1 / (2 * epsilon));
		const scale = Math.max(0.0001, tangent.length());
		if (tangent.lengthSq() < 1e-12) tangent.copy(unit).applyQuaternion(target.getWorldQuaternion(new THREE.Quaternion()));
		const quaternion = new THREE.Quaternion().setFromUnitVectors(unit, tangent.normalize());
		return { position, quaternion, scale };
	}

	private updateSection() {
		this.section.visible = this.curvatureActive && !!this.target;
		this.curveArc.visible = this.originMarkers.visible = this.section.visible;
		this.originPath.visible = this.section.visible && this.curvatureOriginEditing;
		if (!this.section.visible || !this.target) return;
		const dims = curveDimensions(this.target.userData.mapObjectType, this.target.userData.originalScale);
		const curve = normalizeCurvature(this.target.userData.originalScale.curvature);
		const deformer = createCurveDeformer(dims, curve);
		const transform = (point: THREE.Vector3) => this.target!.localToWorld(deformer.transform(point));
		const axes = (["x", "y", "z"] as CurveAxis[]).filter(axis => axis !== curve.axis);
		const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
		const points: THREE.Vector3[] = [];
		for (let edge = 0; edge < 4; edge++) for (let step = 0; step < 16; step++) {
			const [u, v] = corners[edge], [u2, v2] = corners[(edge + 1) % 4];
			const point = new THREE.Vector3();
			point[curve.axis] = (curve.origin - 0.5) * dims[curve.axis];
			point[axes[0]] = THREE.MathUtils.lerp(u, u2, step / 16) * dims[axes[0]] / 2;
			point[axes[1]] = THREE.MathUtils.lerp(v, v2, step / 16) * dims[axes[1]] / 2;
			points.push(transform(point));
		}
		while (this.originMarkers.children.length > curve.layers.length) {
			const marker = this.originMarkers.children.at(-1) as THREE.Mesh;
			marker.removeFromParent(); marker.geometry.dispose(); (marker.material as THREE.Material).dispose();
		}
		curve.layers.forEach((layer, index) => {
			let marker = this.originMarkers.children[index] as THREE.Mesh;
			if (!marker) {
				marker = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ depthTest: false }));
				marker.userData.curveLayer = index;
				this.applyGizmoLayer(marker); this.originMarkers.add(marker);
			}
			const anchor = new THREE.Vector3(); anchor[layer.axis] = (layer.origin - 0.5) * dims[layer.axis];
			marker.position.copy(transform(anchor));
			const camera = this.game.sceneManager.camera;
			const radius = camera.isOrthographicCamera ? (camera.top - camera.bottom) / camera.zoom * 0.006 : marker.position.distanceTo(camera.getWorldPosition(new THREE.Vector3())) * 0.006;
			marker.scale.setScalar(Math.max(0.03, radius));
			(marker.material as THREE.MeshBasicMaterial).color.setHex(index === curve.activeLayer ? 0x48ddff : 0x7196aa);
		});
		const path = Array.from({ length: 97 }, (_, i) => {
			const point = new THREE.Vector3(); point[curve.axis] = (i / 96 - 0.5) * dims[curve.axis];
			return transform(point);
		});
		this.originPath.geometry.setFromPoints(path); this.originPath.geometry.computeBoundingSphere();
		this.section.geometry.setFromPoints(points);
		this.section.geometry.computeBoundingSphere();
		const radius = Math.max(0.35, Math.min(1.5, dims[curve.axis] * 0.15));
		const arc = Array.from({ length: 49 }, (_, i) => {
			const angle = -Math.PI * 0.8 + i / 48 * Math.PI * 1.6;
			const point = new THREE.Vector3();
			point[curve.axis] = (curve.origin - 0.5) * dims[curve.axis] + Math.sin(angle) * radius;
			point[curve.direction] = (1 - Math.cos(angle)) * radius;
			return transform(point);
		});
		this.curveArc.geometry.setFromPoints(arc);
		this.curveArc.geometry.computeBoundingSphere();
	}

	private getHandlePosition() {
		if (!this.target) return new THREE.Vector3();

		this.target.updateWorldMatrix(true, true);

		if (this.target.userData?.isFuelBarRoot || this.target.userData?.isFuelIndicator || (this.target as any).isSprite) {
			return this.target.getWorldPosition(new THREE.Vector3());
		}

		this.tmpBox.setFromObject(this.target);
		this.tmpBox.getBoundingSphere(this.tmpSphere);
		this.tmpBox.getSize(this.tmpSize);

		const handlePosition = this.tmpSphere.center.clone();
		const largest = Math.max(this.tmpSize.x, this.tmpSize.y, this.tmpSize.z);
		const thinSurface = this.tmpSize.y <= Math.max(0.75, largest * 0.08);

		if (largest >= 12 || thinSurface) {
			const lift = THREE.MathUtils.clamp(largest * 0.015, 0.35, 3);
			handlePosition.y = this.tmpBox.max.y + lift;
		}

		return handlePosition;
	}

	private applyWorldPositionToTarget(worldPosition: THREE.Vector3) {
		if (!this.target) return;

		if (this.target.parent) {
			this.target.parent.updateWorldMatrix(true, false);
			const localPosition = worldPosition.clone();
			this.target.parent.worldToLocal(localPosition);
			this.target.position.copy(localPosition);
		} else {
			this.target.position.copy(worldPosition);
		}
	}

	private updateSize() {
		const size = this.getMode() === "rotate" ? 1.35 : 1.15;
		this.controls.setSize(size);
	}

	private restoreInput() {
		if (this.wasInputEnabled !== null && this.game.inputManager) {
			this.game.inputManager.enabled = this.wasInputEnabled;
			this.wasInputEnabled = null;
		}
	}

	private applyGizmoLayer(root: THREE.Object3D) {
		root.traverse((child: any) => {
			child.layers.set(GIZMO_LAYER);
			child.userData.ignoreRaycast = true;
			child.frustumCulled = false;
			child.renderOrder = 1000;
		});
	}
}
