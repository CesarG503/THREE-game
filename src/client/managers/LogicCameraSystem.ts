import * as THREE from "three";
import { CAMERA_SHOTS, dampTowards, frameSubjects, type CameraShot } from "../camera/CameraFraming";
import { isTextInput } from "../input/InteractionCoordinator";
import { CameraZoneStack } from "../camera/cameraZones";

/** Measured size of each framed character model (see subjectBox). */
const subjectSizes = new WeakMap<THREE.Object3D, THREE.Box3>();

type LogicCameraMode = "fixed" | "free_rotation" | "frame";

function safeRequestPointerLock(element: any) {
	if (!element || typeof element.requestPointerLock !== "function") return;
	try {
		const promise = element.requestPointerLock();
		if (promise && typeof promise.catch === "function") {
			promise.catch((err: any) => {
				if (err.name !== "NotAllowedError" && err.name !== "SecurityError") {
					console.warn("[LogicCameraSystem] requestPointerLock promise rejected:", err);
				}
			});
		}
	} catch (err) {
		console.warn("[LogicCameraSystem] requestPointerLock threw error:", err);
	}
}

type LogicCameraObject = THREE.Object3D & {
	userData: {
		uuid?: string;
		customName?: string;
		mapObjectType?: string;
		logicProperties?: any;
		[key: string]: any;
	};
};

export class LogicCameraSystem {
	game: any;
	activeCameraObject: LogicCameraObject | null;
	previousCameraMode: any;
	previousInputEnabled: boolean | null;
	activeGameplayCamera = false;
	isViewingLogicCamera: boolean;
	/** Smoothed framing state of a "frame" camera; null until its first frame. */
	private runtimeFrameState: { position: THREE.Vector3 | null; target: THREE.Vector3 | null } = { position: null, target: null };
	private cameraZones = new CameraZoneStack<any>();

	panelElement: HTMLDivElement | null;
	previewElement: HTMLDivElement | null;
	previewRenderer: THREE.WebGLRenderer | null;
	previewCamera: THREE.PerspectiveCamera | null;
	previewAnimationId: number | null;
	yaw: number;
	pitch: number;
	rotationSpeed: number;
	pointerMoveHandler: (event: MouseEvent) => void;
	keyDownHandler: (event: KeyboardEvent) => void;
	sidebarPreviews: Array<{
		cameraObject: LogicCameraObject;
		canvas: HTMLCanvasElement;
		ctx: CanvasRenderingContext2D | null;
		previewCamera: THREE.PerspectiveCamera;
		container: HTMLDivElement;
	}>;
	sidebarAnimationId: number | null;
	constructionMenuWasVisible: boolean;
	canvasClickHandler: ((event: MouseEvent) => void) | null;
	previewSharedRenderer: THREE.WebGLRenderer | null;
	originalHideHUD: boolean;
	originalDisableInteraction: boolean;
	currentPreviewFar: number;
	currentPreviewInterval: number;
	lastPreviewRenderTime: number;
	originalCameraFov: number;
	originalCameraFar: number;


	constructor(game: any) {
		this.game = game;
		this.activeCameraObject = null;
		this.previousCameraMode = null;
		this.previousInputEnabled = null;
		this.isViewingLogicCamera = false;
		this.panelElement = null;
		this.previewElement = null;
		this.previewRenderer = null;
		this.previewCamera = null;
		this.previewAnimationId = null;
		this.yaw = 0;
		this.pitch = 0;
		this.rotationSpeed = 0.0035;
		this.pointerMoveHandler = (event) => this.handlePointerMove(event);
		this.keyDownHandler = (event) => this.handleKeyDown(event);
		this.sidebarPreviews = [];
		this.sidebarAnimationId = null;
		this.constructionMenuWasVisible = false;
		this.canvasClickHandler = null;
		this.previewSharedRenderer = null;
		this.originalHideHUD = false;
		this.originalDisableInteraction = false;
		this.currentPreviewFar = 80;
		this.currentPreviewInterval = 0;
		this.lastPreviewRenderTime = 0;
		this.originalCameraFov = 75;
		this.originalCameraFar = 1000;
	}

	getLogicCameras() {
		const cameras: LogicCameraObject[] = [];
		this.game?.sceneManager?.scene?.children?.forEach((obj: LogicCameraObject) => {
			if (obj.userData?.mapObjectType === "logic_camera") cameras.push(obj);
		});
		return cameras;
	}

	enterCameraZone(object: LogicCameraObject) {
		const zone = object?.userData?.logicProperties?.cameraZone;
		if (!zone || typeof zone.cameraId !== "string" || zone.restore !== "on-exit") return;
		this.cameraZones.enter(object.userData.uuid || object.uuid, { ...zone, name: object.userData.logicProperties?.name || object.userData.customName });
		this.game?.playerConfigManager?.refreshRoleCamera?.();
	}

	exitCameraZone(object: LogicCameraObject) {
		this.cameraZones.exit(object?.userData?.uuid || object?.uuid);
		this.game?.playerConfigManager?.refreshRoleCamera?.();
	}

	resolveCameraZone(sequenceActive = false) {
		return this.cameraZones.resolve(this.getLogicCameras(), sequenceActive);
	}

	getCameraName(cameraObject: LogicCameraObject, index = 0) {
		return cameraObject.userData.logicProperties?.name
			|| cameraObject.userData.customName
			|| `Camara ${index + 1}`;
	}

	getCamerasForPanel(panelObject: LogicCameraObject) {
		const props = panelObject.userData.logicProperties || {};
		const selectedIds = Array.isArray(props.cameraIds) ? props.cameraIds.filter(Boolean) : [];
		const cameras = this.getLogicCameras();
		if (selectedIds.length === 0) return cameras;

		const selected = cameras.filter((cameraObject) => selectedIds.includes(cameraObject.userData.uuid));
		return selected.length > 0 ? selected : cameras;
	}

	showCameraPanel(panelObject: LogicCameraObject) {
		const cameras = this.getCamerasForPanel(panelObject);
		this.closeCameraPanel();

		const panelProps = panelObject?.userData?.logicProperties || {};
		this.currentPreviewFar = Number(panelProps.previewFar ?? 80);
		this.currentPreviewInterval = Number(panelProps.previewInterval ?? 0);
		this.lastPreviewRenderTime = 0;

		if (cameras.length === 0) {
			const panel = document.createElement("div");
			panel.id = "logic-camera-panel-wrapper";
			panel.style.cssText = `
				position:absolute; left:50%; top:50%; transform:translate(-50%, -50%);
				width:320px; background:rgba(10,12,16,0.96); color:white;
				border:1px solid #3a4b5f; border-radius:8px; padding:20px;
				text-align:center; font-family:sans-serif; z-index:2600;
			`;
			const text = document.createElement("p");
			text.textContent = "No hay cámaras configuradas en el mapa.";
			panel.appendChild(text);

			const close = document.createElement("button");
			close.textContent = "Cerrar";
			close.style.cssText = "background:#ef4444; color:white; border:none; border-radius:4px; padding:6px 12px; cursor:pointer;";
			close.onclick = () => this.closeCameraPanel();
			panel.appendChild(close);

			document.body.appendChild(panel);
			this.panelElement = panel;
			return;
		}

		// Hide Object Inspector
		this.game?.objectInspector?.hide?.();

		// Hide User Inventory
		const inventory = document.getElementById("inventory-container");
		if (inventory) {
			inventory.style.display = "none";
		}

		// Disable current placement draft & ghost
		if (this.game?.constructionMenu) {
			this.game.constructionMenu.currentDraftItem = null;
		}
		if (this.game?.placementManager) {
			this.game.placementManager.placementGhost.visible = false;
			if (this.game.placementManager.aerialVisual) {
				this.game.placementManager.aerialVisual.visible = false;
			}
		}

		// Save construction menu state and hide it
		if (this.game?.constructionMenu?.isVisible) {
			this.constructionMenuWasVisible = true;
			this.game.constructionMenu.toggle();
		} else {
			this.constructionMenuWasVisible = false;
		}

		// Main wrapper for fullscreen UI overlay
		const wrapper = document.createElement("div");
		wrapper.id = "logic-camera-panel-wrapper";
		wrapper.style.cssText = `
			position:absolute; left:0; top:0; width:100%; height:100%;
			pointer-events:none; z-index:2500; font-family:sans-serif;
		`;

		// 1. Sidebar on the left (only if more than 1 camera)
		if (cameras.length > 1) {
			const sidebar = document.createElement("div");
			sidebar.style.cssText = `
				position:absolute; left:0; top:0; bottom:0; width:260px;
				background:rgba(13, 17, 23, 0.85); backdrop-filter:blur(12px);
				border-right:1px solid rgba(255, 255, 255, 0.1);
				display:flex; flex-direction:column; gap:12px; padding:20px 15px;
				box-sizing:border-box; overflow-y:auto; pointer-events:auto;
				box-shadow:5px 0 25px rgba(0, 0, 0, 0.5);
			`;

			const title = document.createElement("div");
			title.textContent = "CÁMARAS";
			title.style.cssText = `
				color: #8892b0; font-size: 11px; font-weight: bold; letter-spacing: 1.5px;
				border-bottom: 1px solid rgba(255, 255, 255, 0.08); padding-bottom: 8px; margin-bottom: 5px;
			`;
			sidebar.appendChild(title);

			cameras.forEach((cameraObject, index) => {
				const itemContainer = document.createElement("div");
				itemContainer.style.cssText = `
					background:rgba(30, 41, 59, 0.4); border:2px solid #2f3c4d;
					border-radius:6px; padding:6px; cursor:pointer;
					display:flex; flex-direction:column; gap:4px;
					transition:all 0.2s ease;
				`;

				itemContainer.onmouseover = () => {
					if (this.activeCameraObject?.userData.uuid !== cameraObject.userData.uuid) {
						itemContainer.style.borderColor = "#475569";
						itemContainer.style.background = "rgba(30, 41, 59, 0.6)";
					}
				};
				itemContainer.onmouseout = () => {
					if (this.activeCameraObject?.userData.uuid !== cameraObject.userData.uuid) {
						itemContainer.style.borderColor = "#2f3c4d";
						itemContainer.style.background = "rgba(30, 41, 59, 0.4)";
					}
				};

				const nameLabel = document.createElement("div");
				nameLabel.textContent = this.getCameraName(cameraObject, index);
				nameLabel.style.cssText = `
					color:#e2e8f0; font-size:11px; font-weight:600;
					white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
				`;
				itemContainer.appendChild(nameLabel);

				// Canvas element for 2D draw copy
				const previewWidth = 224;
				const previewHeight = 126;
				const canvas = document.createElement("canvas");
				canvas.width = previewWidth;
				canvas.height = previewHeight;
				canvas.style.borderRadius = "3px";
				canvas.style.width = "100%";
				canvas.style.height = "auto";
				itemContainer.appendChild(canvas);
				const ctx = canvas.getContext("2d");

				const previewCamera = new THREE.PerspectiveCamera(
					Number(cameraObject.userData.logicProperties?.fov ?? 60),
					previewWidth / previewHeight,
					0.1,
					Number(cameraObject.userData.logicProperties?.far ?? 80)
				);

				itemContainer.onclick = () => {
					this.selectCamera(cameraObject);
				};

				sidebar.appendChild(itemContainer);

				this.sidebarPreviews.push({
					cameraObject,
					canvas,
					ctx,
					previewCamera,
					container: itemContainer
				});
			});

			wrapper.appendChild(sidebar);
		}

		// 2. Bottom bar containing the exit button
		const bottomBar = document.createElement("div");
		bottomBar.style.cssText = `
			position:absolute; bottom:0; right:0;
			left: ${cameras.length > 1 ? "260px" : "0px"};
			height: 70px; background:rgba(13, 17, 23, 0.8); backdrop-filter:blur(10px);
			border-top:1px solid rgba(255, 255, 255, 0.1);
			display:flex; align-items:center; justify-content:center;
			pointer-events:auto; box-shadow:0 -5px 25px rgba(0, 0, 0, 0.5);
		`;

		const salirBtn = document.createElement("button");
		salirBtn.textContent = "SALIR";
		salirBtn.style.cssText = `
			background:linear-gradient(135deg, #ef4444, #b91c1c);
			color:white; border:none; border-radius:4px;
			padding:10px 45px; font-size:13px; font-weight:bold;
			letter-spacing:1.5px; cursor:pointer;
			transition:all 0.2s ease-in-out;
			box-shadow:0 4px 12px rgba(239, 68, 68, 0.3);
		`;
		salirBtn.onmouseover = () => {
			salirBtn.style.transform = "translateY(-1px)";
			salirBtn.style.boxShadow = "0 6px 16px rgba(239, 68, 68, 0.45)";
		};
		salirBtn.onmouseout = () => {
			salirBtn.style.transform = "translateY(0)";
			salirBtn.style.boxShadow = "0 4px 12px rgba(239, 68, 68, 0.3)";
		};
		salirBtn.onclick = () => this.closeCameraPanel();
		bottomBar.appendChild(salirBtn);

		wrapper.appendChild(bottomBar);

		document.body.appendChild(wrapper);
		this.panelElement = wrapper;

		// 3. Activate first camera
		this.selectCamera(cameras[0]);

		// Click on main canvas to request pointer lock again
		this.canvasClickHandler = () => {
			if (!this.isViewingLogicCamera || !this.activeCameraObject) return;
			const props = this.activeCameraObject.userData.logicProperties || {};
			if (props.mode === "free_rotation") {
				safeRequestPointerLock(this.game?.sceneManager?.renderer?.domElement);
			}
		};
		this.game?.sceneManager?.renderer?.domElement?.addEventListener("click", this.canvasClickHandler);

		// Render loop for previews
		if (this.sidebarPreviews.length > 0) {
			this.renderSidebarPreviews();
		}
	}

	renderSidebarPreviews() {
		if (!this.panelElement || this.sidebarPreviews.length === 0) return;

		const scene = this.game?.sceneManager?.scene;
		if (!scene) return;

		const now = performance.now();
		const interval = this.currentPreviewInterval ?? 0;
		let shouldRender = true;

		if (interval > 0) {
			const elapsed = (now - this.lastPreviewRenderTime) / 1000;
			if (elapsed < interval) {
				shouldRender = false;
			}
		}

		if (shouldRender) {
			this.lastPreviewRenderTime = now;

			if (!this.previewSharedRenderer) {
				this.previewSharedRenderer = new THREE.WebGLRenderer({ antialias: true });
				this.previewSharedRenderer.setPixelRatio(1);
			}
			this.previewSharedRenderer.setSize(224, 126);

			this.sidebarPreviews.forEach((item) => {
				const { cameraObject, ctx, previewCamera } = item;
				previewCamera.position.copy(cameraObject.getWorldPosition(new THREE.Vector3()));
				previewCamera.quaternion.copy(cameraObject.getWorldQuaternion(new THREE.Quaternion()));
				previewCamera.fov = Number(cameraObject.userData.logicProperties?.fov ?? 60);
				previewCamera.far = this.currentPreviewFar;
				previewCamera.updateProjectionMatrix();

				this.game.sceneManager.mapZones.render(previewCamera, previewCamera.far, () => this.previewSharedRenderer!.render(scene, previewCamera));
				ctx?.drawImage(this.previewSharedRenderer.domElement, 0, 0);
			});
		}

		this.sidebarAnimationId = requestAnimationFrame(() => this.renderSidebarPreviews());
	}

	selectCamera(cameraObject: LogicCameraObject) {
		if (this.activeCameraObject) {
			this.activeCameraObject.visible = true;
		}

		this.activateCamera(cameraObject);

		this.sidebarPreviews.forEach((item) => {
			const isActive = item.cameraObject.userData.uuid === cameraObject.userData.uuid;
			item.container.style.borderColor = isActive ? "#38bdf8" : "#2f3c4d";
			item.container.style.background = isActive ? "rgba(56, 189, 248, 0.15)" : "rgba(30, 41, 59, 0.4)";
			item.container.style.boxShadow = isActive ? "0 0 12px rgba(56, 189, 248, 0.3)" : "none";
		});
	}

	closeCameraPanel() {
		// Stop preview render loop
		if (this.sidebarAnimationId !== null) {
			cancelAnimationFrame(this.sidebarAnimationId);
			this.sidebarAnimationId = null;
		}

		this.sidebarPreviews = [];

		// Clean up click handler
		if (this.canvasClickHandler) {
			this.game?.sceneManager?.renderer?.domElement?.removeEventListener("click", this.canvasClickHandler);
			this.canvasClickHandler = null;
		}

		// Deactivate current camera view
		this.deactivateCamera();

		// Remove UI elements
		this.panelElement?.remove();
		this.panelElement = null;

		// Restore construction menu
		if (this.constructionMenuWasVisible && this.game?.constructionMenu) {
			this.game.constructionMenu.toggle();
		}
		this.constructionMenuWasVisible = false;

		// Restore editor inventory if in editor mode
		if (this.game?.gameMode === "editor" && this.game?.ensureEditorInventoryVisible) {
			this.game.ensureEditorInventoryVisible();
		}
	}

	activateCamera(cameraObject: LogicCameraObject, options: { gameplay?: boolean } = {}) {
		if (!cameraObject) return;
		const gameplay = options.gameplay === true;
		if (this.activeCameraObject && this.activeCameraObject !== cameraObject) this.activeCameraObject.visible = true;

		if (!this.isViewingLogicCamera) {
			this.previousCameraMode = this.game?.cameraController?.mode || null;

			// Save original camera properties
			const sceneCamera = this.game?.sceneManager?.camera;
			if (sceneCamera) {
				this.originalCameraFov = sceneCamera.fov;
				this.originalCameraFar = sceneCamera.far;
			}

			// Gameplay cameras keep player HUD and interaction settings untouched.
			const profileId = this.game?.character?.activeRoleId;
			const profile = profileId
				? this.game.playerConfigManager.getProfile(profileId)
				: this.game?.playerConfigManager?.getCurrentProfile?.();

			if (profile && !gameplay) {
				this.originalHideHUD = !!profile.hideHUD;
				this.originalDisableInteraction = !!profile.disableInteraction;

				profile.hideHUD = true;
				profile.disableInteraction = true;

				this.game.playerConfigManager.applyToCharacter(this.game.character, profile);
			}
		}

		this.activeCameraObject = cameraObject;
		this.activeGameplayCamera = gameplay;
		this.runtimeFrameState.position = null;
		this.runtimeFrameState.target = null;
		this.isViewingLogicCamera = true;
		if (!gameplay) this.game?.cameraController?.setUIOpen?.(true);

		if (this.previousInputEnabled === null && this.game?.inputManager) {
			this.previousInputEnabled = this.game.inputManager.enabled;
		}
		if (this.game?.inputManager && !gameplay) {
			this.game.inputManager.reset?.();
			this.game.inputManager.enabled = false;
		}

		// Hide the logic camera object representation from its own view so it doesn't render blocking meshes
		cameraObject.visible = false;

		const euler = cameraObject.rotation;
		this.yaw = euler.y;
		this.pitch = euler.x;
		this.applyCameraTransform();

		const props = cameraObject.userData.logicProperties || {};
		if ((props.mode as LogicCameraMode) === "free_rotation") {
			safeRequestPointerLock(this.game?.sceneManager?.renderer?.domElement);
		} else {
			document.exitPointerLock?.();
		}

		document.addEventListener("mousemove", this.pointerMoveHandler);
		document.addEventListener("keydown", this.keyDownHandler);
	}

	deactivateCamera() {
		if (!this.isViewingLogicCamera) return;
		const wasGameplayCamera = this.activeGameplayCamera;

		document.removeEventListener("mousemove", this.pointerMoveHandler);
		document.removeEventListener("keydown", this.keyDownHandler);
		document.exitPointerLock?.();

		if (this.activeCameraObject) {
			this.activeCameraObject.visible = true;
		}

		this.isViewingLogicCamera = false;
		this.activeCameraObject = null;

		// Restore HUD / Interaction block options on the active profile
		const profileId = this.game?.character?.activeRoleId;
		const profile = profileId
			? this.game.playerConfigManager.getProfile(profileId)
			: null;

		if (profile && !wasGameplayCamera) {
			profile.hideHUD = this.originalHideHUD;
			profile.disableInteraction = this.originalDisableInteraction;

			this.game.playerConfigManager.applyToCharacter(this.game.character, profile);
		}

		// Restore main camera fov and far properties
		const sceneCamera = this.game?.sceneManager?.camera;
		if (sceneCamera && !wasGameplayCamera) {
			sceneCamera.fov = this.originalCameraFov;
			sceneCamera.far = this.originalCameraFar;
			sceneCamera.updateProjectionMatrix();
		}

		if (!wasGameplayCamera && this.game?.inputManager && this.previousInputEnabled !== null) {
			this.game.inputManager.enabled = this.previousInputEnabled;
			this.previousInputEnabled = null;
		}
		if (!wasGameplayCamera) this.game?.cameraController?.setUIOpen?.(false);
		this.activeGameplayCamera = false;
		if (this.previousCameraMode && this.game?.cameraController?.setCameraMode) {
			this.game.cameraController.setCameraMode(this.previousCameraMode, false);
		}
		// A temporary view (camera panel, "Probar") ended: re-resolve the player's CURRENT camera
		// (role, vehicle, sequence, or a fixed gameplay camera) instead of trusting a pre-view snapshot.
		if (!wasGameplayCamera) this.game?.playerConfigManager?.refreshRoleCamera?.();
	}

	update(dt = 1 / 60) {
		if (!this.isViewingLogicCamera || !this.activeCameraObject) return;
		this.applyCameraTransform(dt);
	}

	/** Character models a framing camera follows: the local player, or every player in the match. */
	private frameSubjectModels(scope: string): THREE.Object3D[] {
		const models: THREE.Object3D[] = [];
		const local = this.game?.character?.getActiveModelGroup?.();
		if (local) models.push(local);
		if (scope === "players") {
			this.game?.networkManager?.remotePlayers?.forEach?.((player: any) => {
				const type = player?.currentType;
				const model = type === "glb" ? player.glbModel?.model : type === "polygon" ? player.polygonModel?.model : player.polygonModelSkin?.model;
				if (model?.visible !== false && model) models.push(model);
			});
		}
		return models;
	}

	/**
	 * Camera Director "frame" mode: the placed camera keeps its angle (from where it stands toward the subjects)
	 * and moves along it to frame them with the chosen shot. Smoothing avoids jumps; the first frame snaps.
	 */
	/**
	 * A subject's box at its current place. Its size is measured the first time the model is framed and kept:
	 * re-measuring live geometry while the camera moves gave runaway sizes on some character models, which the
	 * framing then fed back into the camera. An implausible measure falls back to a standing human's size.
	 */
	subjectBox(model: THREE.Object3D): THREE.Box3 {
		const at = model.getWorldPosition(new THREE.Vector3());
		let local = subjectSizes.get(model);
		if (!local) {
			local = new THREE.Box3().setFromObject(model);
			const size = local.getSize(new THREE.Vector3());
			if (local.isEmpty() || size.y > 12 || size.x > 12 || size.z > 12) local = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.3), new THREE.Vector3(0.4, 1.9, 0.3));
			else local.translate(at.clone().negate());
			subjectSizes.set(model, local);
		}
		return local.clone().translate(at);
	}

	/** Where a "frame" camera should stand now (no smoothing); null without subjects. */
	computeFraming(source: LogicCameraObject, fov: number, aspect: number) {
		const props = source.userData.logicProperties || {};
		const boxes = this.frameSubjectModels(props.frameScope === "players" ? "players" : "self").map((model) => this.subjectBox(model));
		const origin = source.getWorldPosition(new THREE.Vector3());
		const center = boxes.reduce((acc, box) => box.isEmpty() ? acc : acc.union(box), new THREE.Box3()).getCenter(new THREE.Vector3());
		const shot: CameraShot = CAMERA_SHOTS.includes(props.shot) ? props.shot : "full";
		return frameSubjects(boxes, { shot, fov, aspect, direction: center.sub(origin), margin: Number(props.frameMargin ?? 0.12), minDistance: 1 });
	}

	private applyFraming(sceneCamera: THREE.PerspectiveCamera, source: LogicCameraObject, props: any, dt: number, state: { position: THREE.Vector3 | null; target: THREE.Vector3 | null }) {
		const framing = this.computeFraming(source, sceneCamera.fov, sceneCamera.aspect || 16 / 9);
		if (!framing) { sceneCamera.position.copy(source.getWorldPosition(new THREE.Vector3())); return; }
		const sharpness = Math.max(0, Math.min(20, Number(props.smoothing ?? 6)));
		if (!state.position || !state.target) {
			state.position = framing.position.clone();
			state.target = framing.target.clone();
		} else {
			dampTowards(state.position, framing.position, sharpness, dt);
			dampTowards(state.target, framing.target, sharpness, dt);
		}
		sceneCamera.position.copy(state.position);
		sceneCamera.lookAt(state.target);
	}

	applyCameraTransform(dt = 1 / 60) {
		const sceneCamera = this.game?.sceneManager?.camera;
		const source = this.activeCameraObject;
		if (!sceneCamera || !source) return;
		this.applyCameraPose(sceneCamera, source, this.runtimeFrameState, dt, this.yaw, this.pitch);
	}

	/** Apply the exact map-camera transform to an isolated Camera Studio camera. */
	applyPreviewCameraTransform(
		sceneCamera: THREE.PerspectiveCamera,
		source: LogicCameraObject,
		state: { position: THREE.Vector3 | null; target: THREE.Vector3 | null },
		dt = 1 / 60,
	) {
		this.applyCameraPose(sceneCamera, source, state, dt, source.rotation.y, source.rotation.x);
	}

	private applyCameraPose(
		sceneCamera: THREE.PerspectiveCamera,
		source: LogicCameraObject,
		frameState: { position: THREE.Vector3 | null; target: THREE.Vector3 | null },
		dt: number,
		yaw: number,
		pitch: number,
	) {

		const props = source.userData.logicProperties || {};
		if (props.mode === "frame") {
			sceneCamera.fov = Number(props.fov ?? 60);
			sceneCamera.far = 1000;
			sceneCamera.updateProjectionMatrix();
			this.applyFraming(sceneCamera, source, props, dt, frameState);
			return;
		}
		const offset = Number(props.eyeHeightOffset ?? 0);
		const position = source.getWorldPosition(new THREE.Vector3());
		if (offset) position.y += offset;
		sceneCamera.position.copy(position);

		sceneCamera.fov = Number(props.fov ?? 60);
		sceneCamera.far = 1000; // Keep the main rendering camera distance large so the world is fully rendered
		sceneCamera.updateProjectionMatrix();

		if (props.mode === "free_rotation") {
			const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ"));
			sceneCamera.quaternion.copy(quat);
		} else {
			sceneCamera.quaternion.copy(source.getWorldQuaternion(new THREE.Quaternion()));
		}
	}

	handlePointerMove(event: MouseEvent) {
		if (!this.isViewingLogicCamera || !this.activeCameraObject) return;
		const props = this.activeCameraObject.userData.logicProperties || {};
		if (props.mode !== "free_rotation") return;

		const isLocked = document.pointerLockElement === this.game?.sceneManager?.renderer?.domElement;
		if (!isLocked) return;

		this.yaw -= event.movementX * this.rotationSpeed;
		this.pitch -= event.movementY * this.rotationSpeed;
		const limit = Math.PI / 2 - 0.05;
		this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
	}

	handleKeyDown(event: KeyboardEvent) {
		if (isTextInput(event.target) || isTextInput(document.activeElement)) return;
		const key = event.key.toLowerCase();

		if (key === "escape") {
			if (this.activeGameplayCamera) return;
			event.preventDefault();
			this.closeCameraPanel();
			return;
		}

		if (this.sidebarPreviews.length <= 1) return;

		const currentIndex = this.sidebarPreviews.findIndex(
			(item) => item.cameraObject.userData.uuid === this.activeCameraObject?.userData.uuid
		);
		if (currentIndex === -1) return;

		let prev = false;
		let next = false;

		if (key === "a" || key === "w" || key === "arrowup" || key === "arrowleft" || (key === " " && event.shiftKey)) {
			prev = true;
		} else if (key === "d" || key === "s" || key === "arrowdown" || key === "arrowright" || (key === " " && !event.shiftKey)) {
			next = true;
		}

		if (prev) {
			event.preventDefault();
			const prevIndex = (currentIndex - 1 + this.sidebarPreviews.length) % this.sidebarPreviews.length;
			this.selectCamera(this.sidebarPreviews[prevIndex].cameraObject);
		} else if (next) {
			event.preventDefault();
			const nextIndex = (currentIndex + 1) % this.sidebarPreviews.length;
			this.selectCamera(this.sidebarPreviews[nextIndex].cameraObject);
		}
	}

	showCameraPreview(cameraObject: LogicCameraObject) {
		const scene = this.game?.sceneManager?.scene;
		if (!scene || !cameraObject) return;
		this.closeCameraPreview();

		const wrapper = document.createElement("div");
		wrapper.id = "logic-camera-preview";
		wrapper.style.cssText = `
			position:absolute; right:20px; bottom:20px; width:260px; height:170px;
			background:#111; border:1px solid #4c5664; border-radius:6px; z-index:2300;
			overflow:hidden; box-shadow:0 10px 36px rgba(0,0,0,0.5);
		`;

		const title = document.createElement("div");
		title.textContent = "Camera Preview";
		title.style.cssText = "height:22px; display:flex; align-items:center; justify-content:center; color:#c9d2dc; font-size:11px; background:#2a3038;";
		wrapper.appendChild(title);

		const canvas = document.createElement("canvas");
		canvas.width = 260;
		canvas.height = 148;
		wrapper.appendChild(canvas);
		const ctx = canvas.getContext("2d");

		const previewCamera = new THREE.PerspectiveCamera(
			Number(cameraObject.userData.logicProperties?.fov ?? 60),
			260 / 148,
			0.1,
			Number(cameraObject.userData.logicProperties?.far ?? 80)
		);

		const renderPreview = () => {
			if (!this.previewElement) return;
			if (!this.previewSharedRenderer) {
				this.previewSharedRenderer = new THREE.WebGLRenderer({ antialias: true });
				this.previewSharedRenderer.setPixelRatio(1);
			}
			this.previewSharedRenderer.setSize(260, 148);

			previewCamera.fov = Number(cameraObject.userData.logicProperties?.fov ?? 60);
			const framing = cameraObject.userData.logicProperties?.mode === "frame" ? this.computeFraming(cameraObject, previewCamera.fov, 260 / 148) : null;
			if (framing) {
				previewCamera.position.copy(framing.position);
				previewCamera.lookAt(framing.target);
			} else {
				previewCamera.position.copy(cameraObject.getWorldPosition(new THREE.Vector3()));
				previewCamera.quaternion.copy(cameraObject.getWorldQuaternion(new THREE.Quaternion()));
			}
			previewCamera.far = Number(cameraObject.userData.logicProperties?.far ?? 80);
			previewCamera.updateProjectionMatrix();

			this.game.sceneManager.mapZones.render(previewCamera, previewCamera.far, () => this.previewSharedRenderer!.render(scene, previewCamera));
			ctx?.drawImage(this.previewSharedRenderer.domElement, 0, 0);

			this.previewAnimationId = requestAnimationFrame(renderPreview);
		};

		document.body.appendChild(wrapper);
		this.previewElement = wrapper;
		this.previewCamera = previewCamera;
		renderPreview();
	}

	closeCameraPreview() {
		if (this.previewAnimationId !== null) {
			cancelAnimationFrame(this.previewAnimationId);
			this.previewAnimationId = null;
		}
		this.previewCamera = null;
		this.previewElement?.remove();
		this.previewElement = null;
	}
}
