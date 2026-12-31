import { equipInitialInventory } from "./items/InitialInventory"
import { disposeBlocks } from "./blocks/BlockWorld";
import { JavaGear } from "./items/java/JavaGear";
import { JavaItem } from "./items/java/JavaItem";
import { blockType } from "./blocks/Catalog";
import { RoomMaps } from "./platform/roomMaps";
import { PlaySession } from "./network/PlaySession";
import { editableHit } from "./placement/RandomArea";
import { RoomDaySync } from "./network/RoomDaySync";
import { ObjectEditRecorder } from "./editor/history/ObjectEditRecorder";
import { EditorView } from "./editor/scene/EditorView";
import { SceneFocus } from "./editor/scene/SceneFocus";
import { contextualPick } from "./editor/selection/contextualPick";
import { ActorStudio } from "./ui/actors/studio/ActorStudio";
import { mapActorRoutes, normalizeActor } from "../../server/shared/actorContract";
import { moveMovementRoutes } from "./utils/MovementRoutes";
import { PaintSystem } from "./paint/PaintSystem";
import { LiquidFX } from "./weapons/LiquidFX";
import { BallisticRibbon } from "./weapons/BallisticRibbon";
import { RimSystem } from "./fx/RimSystem";
import { ProceduralTerrain } from "./terrain/ProceduralTerrain";
import { configureWorldMotion } from "./fx/WorldMotionTexture";
import { InteractionCoordinator } from "./input/InteractionCoordinator";
import { enterRoadTest } from "./roads/RoadCircuitTest";
import { CheckpointSystem } from "./checkpoints/CheckpointSystem";
import { canOpenChat } from "./input/keyboardGuards";
import { FuelZoneSystem } from './fuel/FuelZoneSystem';
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { SceneManager } from "./core/SceneManager";
import { InputManager } from "./input/InputManager";
import { CameraController } from "./camera/CameraController";
import { ScopeController } from "./camera/ScopeController";
import { receiveGarage } from "./editor/spawnGarage";
import { VehicleSystem } from "./vehicles/VehicleSystem";
import { CharacterController } from "./character/CharacterController";
import { NetworkManager } from "./network/NetworkManager";
import { trackJoin } from "./platform/telemetry";
import { attachPlatformSession } from "./ui/platform/gameSession";
import { ChatManager } from "./network/ChatManager";
import { NPCRapier } from "./entities/NPCRapier";
import { ImpulsePlatform } from "./entities/ImpulsePlatform";
import { PlacementManager } from "./editor/PlacementManager";
import { InventoryManager } from "./items/InventoryManager";
import { ItemDropManager } from "./items/ItemDropManager";
import { Item } from "./items/Item";
import {SwordItem} from "./items/SwordItem";
import {BladeCombat} from "./combat/BladeCombat";
import {ImpactFrames} from "./combat/ImpactFrames";
import {RiftItem} from "./items/RiftItem";
import {RiftSystem} from "./magic/RiftSystem";
import { ImpulseItem } from "./items/ImpulseItem";
import { FarmingZoneItem } from "./items/FarmingZoneItem";
import { FarmingZone } from "./entities/FarmingZone";
import { FuegoItem } from "./items/FuegoItem";
import { TurretItem } from "./items/TurretItem";
import { TurretPad } from "./entities/TurretPad";
import { PelotaItem } from "./items/PelotaItem";
import { MapObjectItem } from "./items/MapObjectItem";
import { PlayerConfigManager } from "./managers/PlayerConfigManager";
import { EmoteCameraDirector } from "./camera/EmoteCameraDirector";
import { LogicCameraSystem } from "./managers/LogicCameraSystem";
import { FloatingTextManager } from "./ui/FloatingTextManager";
import { DeathManager } from "./managers/DeathManager";
import { createDefaultExperienceModes, normalizeExperienceModesConfig } from "./types/experienceMode.types";
import { createStandardCameraProfile } from "./camera/cameraPresets";
import { cameraConfigSnapshot } from "./camera/cameraState";
import { normalizeMapScreensConfig, type MapScreensConfig } from "./types/screenExperience.types";
import type { ScreenExperiencePlayer } from "./managers/screens/ScreenExperiencePlayer";
import { createVpIcon, type VpIconName } from "@viper/ui-engine/core";
import { applyVpConfigGroup, applyVpItemAccent, injectVpSystemStyles, syncVpRange } from "@viper/ui-components";
import { MotionHudLayer } from "./managers/screens/MotionHudLayer";
import { endRouteLoading, failRouteLoading, setRouteLoadingStage } from "./managers/screens/RouteLoadingPresentation";
import { Projectile } from "./weapons/Projectile";
import { BlasterSystem } from "./fx/BlasterSystem";
import { Router } from "./routing/Router";
import { GunItem } from "./items/GunItem";
import { JetpackItem } from "./items/JetpackItem";
import { setupGameInput } from "./core/GameInput";
import { EmoteWheel } from "./ui/EmoteWheel";
import { setEmoteResolver } from "./character/emotes/emoteNet";
import { findEmote } from "./character/emotes/emoteConfig";
import { ActorPanel } from "./ui/actors/ActorPanel";
import { animate, setupDebugRender, setupOrientationGizmo, updateDebugRender, renderOrientationGizmo } from "./core/GameLoop";
import { setupMultiplayerUI, updateConnectionStatus, handleRemoteShoot } from "./core/GameNetwork";
import { buildEnvironment, loadLevelFromFile, updateEnvironmentConfig, updateEnvironmentLighting } from "./core/GameEnvironment";
import { setupEditorUI } from "./editor/EditorOverlay";
import { saveMap, loadMap, useCurrentItem, _loadSingleMapObject, deleteObjectByUuid, broadcastObjectUpdate, setObjectBodyType, updateButtonInteraction, someoneIn, emitSignal, triggerButton, updateCollisionLogic, updateMovementLogic, triggerGravitySphere } from "./core/GameEditor";
import { regenerateObjectPhysics, updateObjectPhysics } from "./core/GamePhysics";
import { ActorSystem } from "./actors/ActorSystem";
import { ActorDialogue } from "./actors/ActorDialogue";
import { ActorShots } from "./actors/ActorShots";
import { ActorDirectorView } from "./ui/actors/ActorDirectorView";
import { RaceRuntime } from "./managers/RaceRuntime";
import { GameHUD } from "./ui/GameHUD";
import { ObjectInspector } from "./ui/ObjectInspector";
import { createItemFromNetworkData, serializeItemForNetwork } from "./items/ItemNetworkSerializer";
import { getMapData, loadPlatformMapForRoom, resolveSingleMapSpawn, type PlatformMap } from "./platform/mapRuntime";
import { DEFAULT_SKYBOX_TYPE } from "./platform/mapDefaults";
import { EditorHierarchyModel } from "./editor/hierarchy/EditorHierarchyModel";
import { EditorGroupManager } from "./editor/hierarchy/EditorGroupManager";
import { EditorExplorer } from "./editor/explorer/EditorExplorer";
import { EditorClipboard } from "./editor/clipboard/EditorClipboard";
import { EditorCommandHistory } from "./editor/history/EditorCommandHistory";
import { PrefabManager } from "./editor/prefabs/PrefabManager";
import { EditorSelectionManager } from "./editor/selection/EditorSelectionManager";
import { ObserverCamera } from "./observer/ObserverCamera";

export class Game {
	rifts: RiftSystem;
	blade: BladeCombat;
	impacts: ImpactFrames;
	paintSystem: PaintSystem;
	sceneManager: any;
	rimSystem: RimSystem;
	inputManager: any;
	clock: any;
	world: any;
	eventQueue: any;
	router: any;
	private platformSession: { dispose(): void } | null = null;
	gameMode: any;
	roomId: any;
	character: any;
	deathManager: DeathManager | null;
	gameConfig: any;
	vehicleSystem: VehicleSystem;
	fuelZoneSystem: FuelZoneSystem;
	checkpointSystem: CheckpointSystem;
	playerConfigManager: any;
	hud: any;
	readonly raceRuntime = new RaceRuntime(this);
	readonly actorSystem = new ActorSystem(this);
	actorPanel: ActorPanel | null = null;
	actorDialogue: ActorDialogue | null = null;
	actorShots: ActorShots | null = null;
	actorDirector: ActorDirectorView | null = null;
	actorStudio: ActorStudio | null = null;
	get actorView() { return this.actorStudio?.active ? this.actorStudio : this.observerCamera?.active ? this.observerCamera : this.editorView?.active ? this.editorView : this.actorDirector; }
	floatingTextManager: any;
	emoteWheel: EmoteWheel | null = null;
	/** The emote wheel or emote studio while one is open (InteractionCoordinator treats it as an overlay). */
	activeEmoteOverlay: { isOpen: boolean; hide(): void; onEscape?(): void } | null = null;
		cameraController: any;
		logicCameraSystem: any;
		emoteCameraDirector: EmoteCameraDirector | null = null;
	scopeController: any;
	networkManager: any;
	chatManager: any;
	placementManager: any;
	platforms: any;
	farmingZones: any;
	projectiles: any;
	fxBlasterSystem: any;
	constructionMenu: any;
	objectInspector: any;
	inventoryManager: any;
	javaGear: JavaGear;
	itemDropManager: any;
	pendingItemPickups: Map<string, any>;
	fuegoCount: number;
	farmingZoneCounts: { [groupId: string]: number };
	environmentConfig: any;
	roomDay: RoomDaySync;
	roomMaps: RoomMaps;
	playSession?: PlaySession;
	playMapPending=false;
	dayCycle?: import("./platform/dayCycle").DayCycle;
	proceduralTerrain: ProceduralTerrain;
	invisibleWallMeshes: any;
	invisibleWallBodies: any;
	groundGroup: any;
	groundBody: any;
	groundColliders: any;
	debugEnabled: boolean;
	debugMesh: any;
	gizmoScene: any;
	gizmoAxes: any;
	gizmoCamera: any;
	placementRotationIndex: number;
	isFKeyDown: boolean;
	fKeyHeldTime: number;
	farmingZone: any;
	isMovingFarmingZone: boolean;
	moveGhost: any;
	npc: any;
	_netAttackLatch: boolean;
	_isApplyingRemoteEdit: boolean;
	GunItemClass: any;
	PelotaItemClass: any;
	activePlatformMap: PlatformMap | null;
	activeScreenPlayer: ScreenExperiencePlayer | null;
	motionHud: MotionHudLayer | null = null;
	_routeMapLoadStarted: boolean;
	isDisposed: boolean;
	animationFrameId: number | null;
	editableMapObjects: any[];
	editorHierarchy!: EditorHierarchyModel;
	editorGroupManager!: EditorGroupManager;
	editorExplorer!: EditorExplorer;
	interaction!: InteractionCoordinator;
	inputEvents = new AbortController();
	editorClipboard!: EditorClipboard;
	editorHistory!: EditorCommandHistory;
	editorToolStrip?: { dispose(): void };
	prefabManager!: PrefabManager;
	editorSelection!: EditorSelectionManager;
	observerCamera: ObserverCamera | null = null;
	editorView: EditorView | null = null;
	inspectAt: ((x: number, y: number) => void) | null = null;

	animate: any;
	setupDebugRender: any;
	updateDebugRender: any;
	setupOrientationGizmo: any;
	renderOrientationGizmo: any;
	setupGameInput: any;
	setupMultiplayerUI: any;
	updateConnectionStatus: any;
	handleRemoteShoot: any;
	buildEnvironment: any;
	loadLevelFromFile: any;
	updateEnvironmentConfig: any;
	updateEnvironmentLighting: any;
	setupEditorUI: any;
	saveMap: any;
	cameraSavedSnapshot: string | null = null;
	loadMap: any;
	useCurrentItem: any;
	_loadSingleMapObject: any;
	deleteObjectByUuid: any;
	sceneFocus: SceneFocus;
	objectEdits: ObjectEditRecorder | null = null;
	broadcastObjectUpdate: any;
	setObjectBodyType: any;
	updateButtonInteraction: any;
	someoneIn: any;
	emitSignal: any;
	triggerButton: any;
	triggerGravitySphere: any;
	updateCollisionLogic: any;
	updateMovementLogic: any;
	regenerateObjectPhysics: any;
	updateObjectPhysics: any;

	constructor(router?: Router) {
		this.router = router || new Router();
		this.isDisposed = false;
		this.animationFrameId = null;
		this.activeScreenPlayer = null;
		this.bindModuleMethods();

		RAPIER.init().then(() => {
			if (this.isDisposed) return;
			console.log("Rapier Physics Initialized");
			this.initGame();
		});
	}

	bindModuleMethods() {
		this.animate = animate.bind(this);
		this.setupDebugRender = setupDebugRender.bind(this);
		this.updateDebugRender = updateDebugRender.bind(this);
		this.setupOrientationGizmo = setupOrientationGizmo.bind(this);
		this.renderOrientationGizmo = renderOrientationGizmo.bind(this);
		this.setupGameInput = setupGameInput.bind(this);
		this.setupMultiplayerUI = setupMultiplayerUI.bind(this);
		this.updateConnectionStatus = updateConnectionStatus.bind(this);
		this.handleRemoteShoot = handleRemoteShoot.bind(this);
		this.buildEnvironment = buildEnvironment.bind(this);
		this.loadLevelFromFile = loadLevelFromFile.bind(this);
		this.updateEnvironmentConfig = updateEnvironmentConfig.bind(this);
		this.updateEnvironmentLighting = updateEnvironmentLighting.bind(this);
		this.setupEditorUI = setupEditorUI.bind(this);
		this.roomMaps = new RoomMaps(this,saveMap.bind(this),loadMap.bind(this));
		this.saveMap = this.roomMaps.save.bind(this.roomMaps);
		this.loadMap = this.roomMaps.load.bind(this.roomMaps);
		this.useCurrentItem = useCurrentItem.bind(this);
		this._loadSingleMapObject = _loadSingleMapObject.bind(this);
		this.deleteObjectByUuid = deleteObjectByUuid.bind(this);
		this.broadcastObjectUpdate = broadcastObjectUpdate.bind(this);
		this.setObjectBodyType = setObjectBodyType.bind(this);
		this.updateButtonInteraction = updateButtonInteraction.bind(this);
		this.someoneIn = someoneIn.bind(this);
		this.emitSignal = emitSignal.bind(this);
		this.triggerButton = triggerButton.bind(this);
		this.triggerGravitySphere = triggerGravitySphere.bind(this);
		this.updateCollisionLogic = updateCollisionLogic.bind(this);
		this.updateMovementLogic = updateMovementLogic.bind(this);
		this.regenerateObjectPhysics = regenerateObjectPhysics.bind(this);
		this.updateObjectPhysics = updateObjectPhysics.bind(this);
	}

	initGame() {
		if (this.isDisposed) return;
		this.editableMapObjects = [];
		this.sceneManager = new SceneManager("game-container");
		this.editorHierarchy = new EditorHierarchyModel();
		this.editorHistory = new EditorCommandHistory();
		this.editorGroupManager = new EditorGroupManager(this.editorHierarchy, this.sceneManager.scene, this.editorHistory);
		this.editorSelection = new EditorSelectionManager(this.editorHierarchy, (id: string) => this.resolveObject3D(id));
		this.editorGroupManager.selectionManager = this.editorSelection;
		this.sceneFocus = new SceneFocus(this.editorHierarchy, () => this.sceneManager.scene.children, () => this.gameMode === "editor" && !this.actorStudio?.active);
		this.editorGroupManager.onGroupMoved = (groupId, objects, delta) => {
			for (const object of objects) {
				const logic = object.userData.logicProperties;
				// In place: the inspector and the logic panel keep the reference.
				if (logic?.sequences || logic?.waypoints) Object.assign(logic, moveMovementRoutes(logic, delta));
				// Route points are map positions: a character that lives in the house takes the route along.
				if (logic?.actor) {
					logic.actor = mapActorRoutes(normalizeActor(logic.actor), (p) => { const { x, y, z } = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(delta); return { x, y, z }; });
					this.actorSystem?.notifyEdited?.(object.userData.uuid);
					this.actorPanel?.actorChanged?.(object.userData.uuid);
				}
				this.broadcastObjectUpdate?.(object);
			}
			const inspector = this.objectInspector;
			if (inspector?.selectedObject?.userData.groupId === groupId) { inspector.syncTransformInputs?.(); inspector.transformGizmo?.update?.(); }
		};
		this.editorClipboard = new EditorClipboard();
		this.prefabManager = new PrefabManager(this.editorHierarchy);
		this.inputManager = new InputManager();
		this.inputManager.pointerTarget = this.sceneManager.renderer.domElement;
		this.clock = new THREE.Clock();

		const gravity = { x: 0.0, y: -20.0, z: 0.0 };
		this.world = new RAPIER.World(gravity);
		this.eventQueue = new RAPIER.EventQueue(true);

		this.gameMode = this.router.getMode();
		this.roomId = this.router.getRoomId();
		console.log(`[Game] Empezando en modo ${this.gameMode} - Sala: ${this.roomId}`);

		this.character = new CharacterController(
			this.sceneManager.scene,
			this.world,
			this.sceneManager.camera,
			null
		);
		this.character.game = this;
		this.rimSystem = new RimSystem(this);
		this.sceneManager.cameraShaders.drawGameplay = () => this.rimSystem.render(this.sceneManager.renderer, this.sceneManager.camera);
		this.sceneManager.cameraShaders.getCharacter = () => this.character?.getActiveModelGroup() ?? null;
		const defaultModes = createDefaultExperienceModes();
		this.gameConfig = {
			sequences: [],
			cameraProfiles: [createStandardCameraProfile()],
			experienceModes: defaultModes.modes,
			activeExperienceModeId: defaultModes.activeModeId,
		};
		this.deathManager = new DeathManager(this);
		if (this.gameMode === "editor") {
			this.character.canFly = true;
			console.log("Editor Mode Enabled: Flight Active");
		}

		this.playerConfigManager = new PlayerConfigManager(this);
		this.hud = new GameHUD();
		this.hud.game = this;

		this.floatingTextManager = new FloatingTextManager(this.sceneManager);
		this.emoteWheel = new EmoteWheel(this);
		// Remote players' custom emotes: look them up in this map's emotes until the clip itself arrives.
		setEmoteResolver((id) => findEmote(this, id));

			this.cameraController = new CameraController(
				this.sceneManager.camera,
				this.sceneManager.renderer.domElement
			);
			this.cameraController.character = this.character;
			this.cameraController.uiCheckCallback = () => this.isAnyEditorUIOpen();
			if (this.inputManager) {
				this.inputManager.movementCheckCallback = () => (this.interaction ? this.interaction.blocksMovement : this.isAnyEditorUIOpen());
				this.inputManager.actionCheckCallback = () => (this.interaction ? this.interaction.blocksGameplayActions : this.isAnyEditorUIOpen());
				this.inputManager.uiCheckCallback = () => (this.interaction ? this.interaction.blocksGameplayActions : this.isAnyEditorUIOpen());
			}
			this.logicCameraSystem = new LogicCameraSystem(this);
			this.emoteCameraDirector = new EmoteCameraDirector(this);
			this.scopeController = new ScopeController(this.sceneManager.camera, this);
		this.sceneManager.renderer.autoClear = false;
		this.setupOrientationGizmo();

		this.character.cameraController = this.cameraController;
		this.playerConfigManager.refreshRoleCamera();
		this.vehicleSystem = new VehicleSystem(this);
		this.fuelZoneSystem = new FuelZoneSystem(this);
		this.checkpointSystem = new CheckpointSystem(this);

		// In every mode: players talk to the characters too, not only the creator.
		this.actorShots = new ActorShots(this);
		this.actorDialogue = new ActorDialogue(this);
		this.networkManager = new NetworkManager(this.sceneManager.scene, this.world, this.roomId, (id: any) => {
			console.log("Player joined", id);
			this.updateConnectionStatus(true, id);
			this.checkpointSystem.sync();
		});
		this.rifts = new RiftSystem(this);
		this.impacts = new ImpactFrames(this);
		this.blade = new BladeCombat(this);
		this.networkManager.onFireSurface = v => {
			if (!document.hidden && this.rifts.hasCut(v.id+'-scar-2')) this.blade.vortex.fire.ignite(v,false);
		};
		this.networkManager.onFire = field => this.blade.vortex.fire.add(field);
		this.networkManager.onBlade = event => this.blade.receive(event);
		this.networkManager.onRifts = state=>this.rifts.receive(state);
		this.networkManager.onRiftFall = frame=>this.rifts.receiveFall(frame);
		this.networkManager.onRiftImpact = hit=>this.rifts.receiveImpact(hit);
		this.networkManager.onRiftDebris = frame=>this.rifts.receiveDebris(frame);
		this.paintSystem = new PaintSystem(this);
		this.networkManager.onPaint = message => this.paintSystem.receive(message);
		this.networkManager.particleSystem = this.character.particleSystem;
		this.networkManager.onPlayerLeft = id => {
			this.blade?.vortex.echo.remove(id);
			this.checkpointSystem.leave(id);
		};
		this.platformSession = attachPlatformSession(this);

		if (this.gameMode === "editor") {
			this.networkManager.editorSession = true;
			this.networkManager.collaborativeMode = true;
		}

		this.roomDay = new RoomDaySync(this);
		this.chatManager = new ChatManager(this.networkManager, () =>
			canOpenChat({
				isPaused: this.cameraController?.isPaused,
				isDead: this.character?.isDead,
				isEmoteWheelOpen: this.emoteWheel?.isOpen,
				isActiveEmoteOverlayOpen: this.activeEmoteOverlay?.isOpen,
				deathScreenVisible: document.getElementById("viper-death-screen")?.style.display === "flex",
			}),
		);

		this.placementManager = new PlacementManager(this.sceneManager.scene, this.sceneManager.camera, this.sceneManager.renderer.domElement);

		if (this.gameMode !== "editor") {
			// NPC removido temporalmente para manejarlo en lógica de partida
		}

		this.platforms = [];
		this.farmingZones = [];
		this.projectiles = [];
		this.fxBlasterSystem = new BlasterSystem(this.sceneManager.scene);
		this.pendingItemPickups = new Map();
		this._netAttackLatch = false;
		this.isFKeyDown = false;
		this.fKeyHeldTime = 0;
		this.isMovingFarmingZone = false;
		this.moveGhost = null;
		this.npc = null;
		this.activePlatformMap = null;
		configureWorldMotion(
			() => this.activePlatformMap?.id,
			() => normalizeMapScreensConfig(this.constructionMenu?.logicSystem?.gameConfig?.screens ?? this.gameConfig?.screens).hudMotion,
		);
		this._routeMapLoadStarted = false;

		this.networkManager.onPlayerKilled = (event) => {
			this.deathManager?.handleVerifiedKill?.(event);
		};

		this.networkManager.onMatchUpdate = (update) => {
			const entries = Object.entries<number>(update.scores).sort((a, b) => b[1] - a[1]);
			const scoreText = entries.map(([id, score]) => {
				const name = id === this.networkManager.playerId ? this.networkManager.playerName : this.networkManager.remotePlayers.get(id)?.name;
				return `${name || id.slice(-4)} ${score}`;
			}).join(" · ");
			if (update.winnerId || update.draw) {
				if (!this.roomDay?.linked) this.constructionMenu?.logicSystem?.stopConfig?.(true);
				const winnerName = update.winnerId === this.networkManager.playerId ? this.networkManager.playerName : this.networkManager.remotePlayers.get(update.winnerId)?.name;
				this.showToast(update.draw ? `Empate por tiempo${scoreText ? ` · ${scoreText}` : ""}` : `¡${winnerName || "Ganador"} gana!${scoreText ? ` · ${scoreText}` : ""}`, "success");
			} else if (scoreText) {
				this.showToast(`Marcador · ${scoreText}`, "info");
			}
		};

		this.networkManager.onChatMessage = (playerId: any, playerName: any, msg: any) => {
			this.chatManager.addChatMessage(playerId, playerName, msg);
		};

		this._isApplyingRemoteEdit = false;

		this.networkManager.onEditorPatch = message => {
			this._isApplyingRemoteEdit = true;
			try { this.roomMaps.receiveEdit(message); }
			finally { this._isApplyingRemoteEdit = false; }
		};

		this.networkManager.onEditorUpdate = (uuid: string, transform: any) => {
			if(transform.garage){receiveGarage(this,uuid,transform.garage);return;}
			if(typeof transform.mainSpawnName==="string"){
				this.roomMaps.renameSpawn(uuid,transform.mainSpawnName,true);
				return;
			}
			const map=this.saveMap();
			const old=(this.roomMaps.stage==="lobby"?map.lobby:map)?.objects.find(o=>o.uuid===uuid);
			if(old)this.networkManager.onEditorPlace({...old,...transform,uuid});
		};

		this.networkManager.onEditorPlace = (data: any) => {
			if (this.gameMode !== "editor") return;
			this._isApplyingRemoteEdit = true;
			try {
				const spawn=data.type==="spawn_point";
				this._loadSingleMapObject(data);
				this.constructionMenu?.refreshLogicList();
				if (spawn) this.roomMaps.refreshSpawnPanel();
			} finally { this._isApplyingRemoteEdit = false; }
		};

		this.networkManager.onEditorRemove = (uuid: any) => {
			if (this.gameMode !== "editor") return;
			this._isApplyingRemoteEdit = true;
			try {
				const spawn=this.sceneManager.scene.children.some(o=>o.userData.uuid===uuid && o.userData.mapObjectType==="spawn_point");
				this.deleteObjectByUuid(uuid);
				this.constructionMenu?.refreshLogicList();
				if (spawn) this.roomMaps.refreshSpawnPanel();
			} finally { this._isApplyingRemoteEdit = false; }
		};

		this.networkManager.onRequestMapSync = (targetId: any) => {
			if (this.gameMode !== "editor") return;
			console.log(`[Collab] Servidor pidió mi mapa para sincronizar al jugador ${targetId}. Generando...`);
			const mapJson = this.saveMap();
			this.networkManager.sendMapSyncData(targetId, JSON.stringify(mapJson));
		};

		this.networkManager.onMapSyncData = (mapData: any) => {
			console.log("[Network] Recibiendo estado de mapa completo...");
			try {
				const mapJson = typeof mapData === "string" ? JSON.parse(mapData) : mapData;
				this._isApplyingRemoteEdit = true;
				this.roomMaps.receiveMap(mapJson);
				console.log("[Network] Mapa sincronizado exitosamente.");
			} catch (e) {
				console.error("[Network] Error parseando mapa recibido:", e);
			} finally { this._isApplyingRemoteEdit = false; }
		};

		this.networkManager.onGameConfigUpdate = (configData: any) => {
			console.log("[Network] Actualización de configuración global recibida", configData);
			const normalized = normalizeExperienceModesConfig(configData);
			configData.experienceModes = normalized.modes;
			configData.activeExperienceModeId = normalized.activeModeId;
			if (configData && typeof configData === "object" && "screens" in configData) {
				const normalizedScreens = normalizeMapScreensConfig(configData.screens);
				if (Object.keys(normalizedScreens).length > 0) {
					configData.screens = normalizedScreens;
				} else {
					delete configData.screens;
				}
			}
			const hudChanged = JSON.stringify(this.gameConfig?.screens?.hudMotion ?? null) !== JSON.stringify(configData?.screens?.hudMotion ?? null);
			this.gameConfig = configData;

			if (this.constructionMenu && this.constructionMenu.logicSystem) {
				this.constructionMenu.logicSystem.gameConfig = configData;

				if (this.constructionMenu.gameConfigPanel) {
					this.constructionMenu.gameConfigPanel.render();
					this.roomMaps.onSpawnsChanged?.();
					if (this.constructionMenu.gameConfigPanel.contentServerSettings.style.display !== "none") {
						this.constructionMenu.gameConfigPanel.renderServerSettings();
					}
					if (this.constructionMenu.gameConfigPanel.contentModes && this.constructionMenu.gameConfigPanel.contentModes.style.display !== "none") {
						this.constructionMenu.gameConfigPanel.renderExperienceModes();
					}
				}
			}

			if (this.deathManager) {
				this.deathManager.reset();
			}
			if (hudChanged) this.refreshMotionHud();
			// Camera profiles may have changed (another creator edited them): re-resolve this player's camera,
			// unless this client is in the middle of a camera test (the test ends when the creator stops it).
			if (!this.constructionMenu?.gameConfigPanel?.isTestingCamera?.()) this.playerConfigManager?.refreshRoleCamera?.();
		};

		this.networkManager.onPlayerConfigUpdate = (configData: any) => {
			console.log("[Collab] Actualización de configuración de jugador recibida", configData);
			this.playerConfigManager.loadData(configData, { restoreLocalHud: false });
			this.roomMaps.refreshSpawnPanel();
			this.constructionMenu?.refreshLogicList();

			if (this.constructionMenu && this.constructionMenu.playerConfigPanel) {
				if (this.constructionMenu.playerConfigPanel.container) {
					this.constructionMenu.playerConfigPanel.render();
				}
			}

			this.playerConfigManager.applyConfiguration();
		};

		this.networkManager.onPlayerShoot = (playerId: any, startPos: any, direction: any, type: any, speed: any, damage: any, drop: any, rebote: any, hasImpactEffect: any, hasTracer: any, hasTrajectoryLine: any, customTracerVFX = "Ninguno", customImpactVFX = "Ninguno", tracerDestroyOnCollision = false, tracerStayForever = false, tracerCollisionVFX = "Ninguno", meta: any = null) => {
			this.handleRemoteShoot(startPos, direction, type, speed, damage, drop, rebote, hasImpactEffect, hasTracer, hasTrajectoryLine, customTracerVFX, customImpactVFX, tracerDestroyOnCollision, tracerStayForever, tracerCollisionVFX, playerId, meta);
		};

		this.networkManager.onGroundItemsSync = (items: any[]) => {
			if (!this.itemDropManager) return;
			console.log(`[Items] Sincronizando ${items.length} items del suelo.`);
			this.itemDropManager.syncGroundItems(items);
		};

		this.networkManager.onPlayerAction = (playerId: any, actionType: any, data: any) => {
            if (actionType === "editorCircuitTest") {
                enterRoadTest(this, data);
                return;
            }
            if (actionType === "checkpointProgress") {
                this.checkpointSystem.receive(playerId, data);
                return;
            }
            if (actionType === 'fuelZoneRequest' || actionType === 'fuelZoneSupply' || actionType === 'fuelZoneActivate') {
                this.fuelZoneSystem?.receiveAction(playerId, actionType, data);
                return;
            }
			if (actionType === "motorbikeExplosion") {
				this.vehicleSystem?.receiveExplosion(playerId, data);
				return;
			}
			if (actionType === "motorbikeDurability") {
				this.vehicleSystem?.receiveDurability(playerId, data);
				return;
			}
			if (actionType === "motorbikeSeat") {
				this.vehicleSystem?.receiveSeat(playerId, data);
				return;
			}
			if (actionType === "motorbikePark") {
				this.vehicleSystem?.receivePark(playerId, data);
				return;
			}
			if (actionType === "dropItem") {
				const newItem = createItemFromNetworkData(data.itemData);

				const pos = new THREE.Vector3(data.position.x, data.position.y, data.position.z);
				const dir = new THREE.Vector3(data.direction.x, data.direction.y, data.direction.z);
				const dropped = this.itemDropManager.dropItem(newItem, pos, dir, data.dropId, { torque: data.torque });
				if (dropped && data.state) {
					dropped.applyNetworkState(data.state, playerId);
				}
			} else if (actionType === "pickupItem") {
				const pickedBy = data.pickedBy || playerId;
				if (pickedBy === this.networkManager.playerId) {
					const pending = this.pendingItemPickups.get(data.dropId);
					this.pendingItemPickups.delete(data.dropId);
					const picked = pending?.item || createItemFromNetworkData(data.itemData);

					if (picked.id === "fuego") {
						const valueAdded = picked.value || 1;
						const gId = picked.groupId || "Grupo 1";

						this.fuegoCount += valueAdded;
						if (!this.farmingZoneCounts) this.farmingZoneCounts = {};
						if (this.farmingZoneCounts[gId] === undefined) this.farmingZoneCounts[gId] = 0;
						this.farmingZoneCounts[gId] += valueAdded;

						const counterEl = document.getElementById("fuego-count");
						if (counterEl) counterEl.textContent = this.fuegoCount.toString();

						if (this.hud && this.hud.updateFarmingCounters) {
							this.hud.updateFarmingCounters(this);
						}
					} else {
						const added = this.inventoryManager.addItem(picked);
						if (!added) {
							const charPos = this.character.getPosition();
							const camDir = new THREE.Vector3();
							this.sceneManager.camera.getWorldDirection(camDir);
							const droppedBack = this.itemDropManager.dropItem(picked, charPos, camDir);

							if (droppedBack && this.networkManager && this.networkManager.isConnected) {
								this.networkManager.sendPlayerAction("dropItem", {
									dropId: droppedBack.dropId,
									itemData: serializeItemForNetwork(picked),
									position: { x: charPos.x, y: charPos.y, z: charPos.z },
									direction: { x: camDir.x, y: camDir.y, z: camDir.z },
									torque: droppedBack.torque
								});
							}
						}
					}
				} else {
					this.itemDropManager.removeItemByDropId(data.dropId);
					this.pendingItemPickups.delete(data.dropId);
				}
			} else if (actionType === "pickupDenied") {
				this.pendingItemPickups.delete(data.dropId);
			} else if (actionType === "groundItemState") {
				if (this.itemDropManager && Array.isArray(data?.updates)) {
					this.itemDropManager.applyNetworkPhysicsStates(data.updates, playerId);
				}
			} else if (actionType === "spawn-effect") {
				if (this.character && this.character.particleSystem && data) {
					const pos = new THREE.Vector3(data.pos.x, data.pos.y, data.pos.z);
					if (data.effectType === "jump") {
						this.character.particleSystem.spawnJumpEffect(pos);
					} else if (data.effectType === "impact") {
						const normal = data.normal ? new THREE.Vector3(data.normal.x, data.normal.y, data.normal.z) : new THREE.Vector3(0, 1, 0);
						this.character.particleSystem.spawnImpactEffect(pos, normal);
					} else if (data.effectType === "explosion") {
						this.character.particleSystem.spawnExplosionEffect(pos);
					}
				}
			} else if (actionType === "air-jump") {
				if (this.character && this.character.particleSystem && data) {
					const pos = new THREE.Vector3(data.x, data.y, data.z);
					this.character.particleSystem.spawnJumpEffect(pos);
				}
				const remotePlayer = this.networkManager?.remotePlayers?.get(playerId);
				if (remotePlayer && remotePlayer.polygonModelSkin) {
					remotePlayer.polygonModelSkin.triggerAirJump?.();
				}
			}
		};

		document.addEventListener("chatFocus", () => {
			this.inputManager.enabled = false;
		});

		document.addEventListener("chatBlur", () => {
			this.inputManager.enabled = true;
		});

		this.setupSettingsPanel();
		this.playMapPending = (this.gameMode === "play" || this.gameMode === "editor") && !!this.roomId && !/^[A-Z0-9]{5}$/.test(this.roomId);
		this.setupMultiplayerUI();
		this.prepareInventoryContainer();
		this.inventoryManager = new InventoryManager("inventory-container", this);
		this.javaGear = new JavaGear(this);

		const profile = this.playerConfigManager.getCurrentProfile();
		if (profile) {
			if (profile.stats) this.character.setStats(profile.stats);
			if (profile.hudSettings) this.hud.createHUD(profile.hudSettings);
		}

		this.character.on("healthChanged", (data: any) => {
			this.hud.updateHealth(data.current, data.max);
			this.motionHud?.onHealthChanged(data.current, data.max);
		});
		this.character.on("staminaChanged", (data: any) => {
			this.hud.updateStamina(data.current, data.max);
		});
		this.character.on("jumpChanged", (data: any) => {
			this.hud.updateJump(data.current, data.max);
			if (data.type === "air-jump" && this.networkManager) {
				const pos = this.character.getPosition();
				this.networkManager.sendPlayerAction("spawn-effect", {
					effectType: "jump",
					pos: { x: pos.x, y: pos.y, z: pos.z }
				});
			}
		});

		this.itemDropManager = new ItemDropManager(this.sceneManager.scene, this.world);

		this.fuegoCount = 0;
		this.farmingZoneCounts = {};
		if (this.gameMode !== "editor") {
			// Farming Zone removida temporalmente
		}

		this.environmentConfig = {
			mapSizeX: 100,
			mapSizeZ: 100,
			invisibleWalls: false,
			fallDeath: true,
			fallDeathY: -20,
			skyType: DEFAULT_SKYBOX_TYPE,
			groundTexturePath: null,
			groundTextureAssetId: null,
			groundTextureSettings: { fitMode: "auto", tileSize: 5, repeatX: 1, repeatY: 1, offsetX: 0, offsetY: 0, rotation: 0, patternVariation: false }
		};
		this.invisibleWallMeshes = [];
		this.invisibleWallBodies = [];

		this.groundGroup = new THREE.Group();
		this.groundGroup.name = "map-terrain";
		this.groundGroup.position.y = -0.5;
		this.sceneManager.scene.add(this.groundGroup);

		const groundBodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0);
		this.groundBody = this.world.createRigidBody(groundBodyDesc);
		this.groundColliders = [];

		this.updateEnvironmentConfig(this.environmentConfig);

		if (this.gameMode === "editor") {
			const wall = new MapObjectItem("wall", "Pared", "wall", "/assets/textures/impulso.png", 0xFFFFFF, { x: 5, y: 3, z: 0.5 });
			const pillar = new MapObjectItem("pillar", "Pilar", "pillar", "/assets/textures/salto.png", 0xFFFFFF, { x: 1, y: 4, z: 1 });
			const floor = new MapObjectItem("floor", "Suelo", "wall", "/assets/textures/impulso.png", 0xFFFFFF, { x: 5, y: 0.5, z: 5 });
			const ramp = new MapObjectItem("stairs", "Gradas", "stairs", "/assets/textures/impulso.png", 0xFFFFFF, { x: 4, y: 2, z: 4 });
			const tall = new MapObjectItem("tall", "Torre", "pillar", "/assets/textures/salto.png", 0xFFFFFF, { x: 2, y: 10, z: 2 });

			this.inventoryManager.addItem(wall);
			this.inventoryManager.addItem(pillar);
			this.inventoryManager.addItem(floor);
			this.inventoryManager.addItem(ramp);
			this.inventoryManager.addItem(new RiftItem());
			this.inventoryManager.addItem(tall);
			// Start with an empty hand: the first click selects what is there instead of building a wall nobody asked for.
			this.inventoryManager.selectSlot(Math.max(0, this.inventoryManager.slots.indexOf(null)));
			this.ensureEditorInventoryVisible();

			this.setupEditorUI();

			// @ts-ignore legacy UI module from public/js
			import("./ui/ConstructionMenu").then((module: any) => {
				if (this.isDisposed) return;
				this.constructionMenu = new module.ConstructionMenu(this.inventoryManager, this);
				this.roomDay.mapLoaded();
				this.ensureEditorInventoryVisible();
				void this.loadInitialPlatformMap();
			});

			this.objectInspector = new ObjectInspector(this);
			this.actorDirector = new ActorDirectorView(this);
			this.actorPanel = new ActorPanel(this);
			this.actorStudio = new ActorStudio(this);
			this.editorExplorer = new EditorExplorer(
				this,
				this.editorHierarchy,
				this.editorGroupManager,
				this.editorClipboard,
				this.editorHistory,
				this.prefabManager
			);

			this.editorGroupManager.attachCameraAndDom(
				this.sceneManager.camera,
				this.sceneManager.renderer.domElement
			);
			this.editorGroupManager.onHierarchyChanged = () => {
				if (this.editorExplorer) {
					this.editorExplorer.renderTree();
				}
			};

			this.editorSelection.addListener((selectedIds, activeId, source) => {
				if (this.editorExplorer) {
					this.editorExplorer.updateSelectionVisuals();
				}
				if (activeId) {
					const obj = this.resolveObject3D(activeId);
					if (obj && this.objectInspector) {
						this.objectInspector.show(obj);
					}
				} else {
					if (this.objectInspector) {
						this.objectInspector.detachAndClear();
					}
				}
				this.actorPanel?.select(activeId ? this.resolveObject3D(activeId) : null);
				if (this.editorGroupManager?.isCouplingMode?.()) {
					this.editorGroupManager.updateCouplingVisuals((id: string) => this.resolveObject3D(id));
				}
			});
		}

		if (this.inventoryManager && this.character) {
			this.inventoryManager.onItemChange = (item: any) => {
				console.log("Item Changed:", item ? item.name : "None");
				const wasArmed = this.character.isHoldingAimWeapon();
				this.character.setHeldItem(item);
				if (wasArmed !== this.character.isHoldingAimWeapon()) {
					this.inputManager.keys.attack = this.inputManager.keys.aim = false;
					if (this.gameMode === "editor" && !wasArmed) {
						if (this.editorExplorer?.isVisible) this.editorExplorer.hide();
						if (this.objectInspector?.isVisible) this.objectInspector.hide();
					}
					this.interaction?.sync();
				}
			};
		}

		if (this.gameMode === "editor" && this.inventoryManager) {
			this.inventoryManager.enableDragAndDrop((slotIndex: number) => {
				if (this.constructionMenu && this.constructionMenu.draggedItem) {
					const source = this.constructionMenu.draggedItem;

					let newItem: any;

					if (source instanceof RiftItem || source instanceof SwordItem || source instanceof JavaItem) {
						newItem = source.clone();
					} else if (source instanceof GunItem || source.type === "weapon") {
						if (source.clone) {
							newItem = source.clone();
						} else {
							newItem = new GunItem();
							newItem.damage = source.damage;
							newItem.cooldown = source.cooldown;
							newItem.equippedHand = source.equippedHand;
							newItem.recoil = source.recoil !== undefined ? source.recoil : 5.0;
							newItem.recoilMode = source.recoilMode !== undefined ? source.recoilMode : "hybrid";
							newItem.isAuto = source.isAuto !== undefined ? source.isAuto : false;
						}
					} else if (source instanceof ImpulseItem) {
						newItem = new ImpulseItem(source.id, source.name, source.iconPath, source.type, source.strength);
					} else if (source instanceof FarmingZoneItem) {
						newItem = new FarmingZoneItem();
					} else if (source instanceof JetpackItem || source.type === "consumable") {
						if (source.clone) {
							newItem = source.clone();
						} else {
							newItem = new JetpackItem(source);
						}
					} else {
						newItem = new MapObjectItem(
							source.id,
							source.name,
							source.type,
							"",
							source.color,
							source.scale,
							source.texturePath,
							source.textureAssetId,
							source.textureSettings
						);
						if (source.type === blockType) newItem.iconPath = source.iconPath;
						if (source.logicProperties) {
							newItem.logicProperties = { ...source.logicProperties };
						}
						if (source.opacity !== undefined) {
							newItem.opacity = source.opacity;
						}
					}

					this.inventoryManager.setItem(slotIndex, newItem);
					console.log("Equipped", newItem.name, "to slot", slotIndex + 1);
				}
			});
		}

		this.interaction = new InteractionCoordinator(this);
		if (this.gameMode === "editor") { this.observerCamera = new ObserverCamera(this); this.editorView = new EditorView(this); this.objectEdits = new ObjectEditRecorder(this); }
		this.editorGroupManager.interaction = this.interaction;
		this.cameraController.uiCheckCallback = () => this.interaction.blocksGameplayActions;
		this.inputManager.movementCheckCallback = () => this.interaction.blocksMovement;
		this.inputManager.actionCheckCallback = () => this.interaction.blocksGameplayActions;
		this.inputManager.uiCheckCallback = () => this.interaction.blocksGameplayActions;
		this.setupGameInput();

		if (this.gameMode !== "editor") {
			void this.loadInitialPlatformMap();
		}

		this.debugEnabled = false;
		this.setupDebugRender();

		this.GunItemClass = GunItem;
		this.PelotaItemClass = PelotaItem;

		this.animate = this.animate.bind(this);
		this.animationFrameId = requestAnimationFrame(this.animate);

		let rightMouseDownPos: { x: number; y: number } | null = null;
		let isRightDragActive = false;

		const selectEditableObjectFromPointer = (e: MouseEvent) => {
			const mouse = new THREE.Vector2();
			if (document.pointerLockElement || this.actorStudio?.flying || this.editorView?.flying) {
				mouse.x = 0;
				mouse.y = 0;
			} else {
				const rect = this.sceneManager.renderer.domElement.getBoundingClientRect();
				mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
				mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
			}

			const raycaster = new THREE.Raycaster();
			raycaster.setFromCamera(mouse, this.sceneManager.camera);

			const intersects = raycaster.intersectObjects(this.sceneManager.scene.children, true);

			return editableHit(intersects.filter((h: any) => {
				let obj = h.object;
				if (this.actorView?.isCutAway(obj)) return false;
				while (obj) {
					if (obj.userData?.ignoreRaycast) return false;
					if (obj.userData && obj.userData.isEditableMapObject) return this.actorStudio?.active || this.sceneFocus.canPick(obj);
					obj = obj.parent;
				}
				return false;
			}));
		};

		// A short right click opens the properties of what is under it.
		const inspect = (e: MouseEvent) => {
			const selectResult = selectEditableObjectFromPointer(e);
			if (selectResult) {
				const target = selectResult.target;
				const nodeId = target.userData?.groupId || target.userData?.uuid;
				if (this.editorExplorer) {
					if (!this.editorExplorer.isVisible) {
						this.editorExplorer.show();
					}
					this.editorExplorer.switchTab("properties");
				}
				if (this.editorSelection && nodeId) {
					this.editorSelection.selectSingle(nodeId, "scene-right-click");
				} else if (this.objectInspector) {
					this.objectInspector.show(target, selectResult.hitPart);
				}
				this.updateEditorInteractionMode();
			}
		};
		this.inspectAt = (clientX, clientY) => inspect({ clientX, clientY } as MouseEvent);

		document.addEventListener("mousedown", (e) => {
			if (this.observerCamera?.active) return;
			if (e.target !== this.sceneManager.renderer.domElement) return;
			if (this.interaction?.weaponEquipped || this.interaction?.blocksScene || this.interaction?.isHandled(e)) return;
			if (this.inventoryManager?.getCurrentItem()?.type === "java_item" && !this.constructionMenu?.logicSystem?.isEditingMap && !this.constructionMenu?.isPickingTarget) return;

			if (this.gameMode === "editor") {
				if (this.constructionMenu && this.constructionMenu.logicSystem && this.constructionMenu.logicSystem.isEditingMap) {
					const logicSys = this.constructionMenu.logicSystem;
					if (logicSys.isWaypointGizmoInteracting && logicSys.isWaypointGizmoInteracting()) return;
					if (e.button === 2) {
						if (logicSys.handleMapRightClick) logicSys.handleMapRightClick(e);
						return;
					}
					if (logicSys.toolbar.activeTool === "waypoint" && e.button === 0) {
						const pos = this.placementManager.getCurrentTarget();
						if (pos && logicSys.editingObject) {
							const wp = logicSys.addWaypointFromPlacement(pos, this.placementManager.placementGhost.rotation);
							console.log("Waypoint Added via Map Tool", wp);
						}
						return;
					}
				}

				if (e.button === 2 && this.constructionMenu && this.constructionMenu.isPickingTarget) {
					const mouse = new THREE.Vector2();
					if (document.pointerLockElement) {
						mouse.x = 0; mouse.y = 0;
					} else {
						const rect = this.sceneManager.renderer.domElement.getBoundingClientRect();
						mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
						mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
					}
					const raycaster = new THREE.Raycaster();
					raycaster.setFromCamera(mouse, this.sceneManager.camera);
					const intersects = raycaster.intersectObjects(this.sceneManager.scene.children, true);

					const hit = intersects.find((h: any) => h.object.userData && h.object.userData.isEditableMapObject);

					if (hit) {
						if (this.constructionMenu.pickingCallback) {
							this.constructionMenu.pickingCallback(hit.object);
							this.constructionMenu.isPickingTarget = false;
							this.constructionMenu.pickingCallback = null;
							this.constructionMenu.pickingController = null;
						} else if (this.constructionMenu.pickingController) {
							const controller = this.constructionMenu.pickingController;
							const target = hit.object;

							if (target === controller) {
								alert("No puedes vincular el controlador a sí mismo.");
								return;
							}

							controller.userData.logicProperties.targetUuid = target.userData.uuid;
							alert(`Objetivo vinculado: ${target.userData.mapObjectType || "Objeto"}`);
							this.constructionMenu.renderLogicProperties(controller);
							this.constructionMenu.isPickingTarget = false;
							this.setObjectBodyType(target, "kinematic");
						}
					}
					return;
				}

				// Clic derecho: iniciar seguimiento de desplazamiento para diferenciar arrastre vs tap corto
				if (e.button === 2) {
					rightMouseDownPos = { x: e.clientX, y: e.clientY };
					isRightDragActive = false;
					return;
				}

				// Clic izquierdo (e.button === 0):
				if (e.button === 0) {
					// Si el cursor está sobre el gizmo o el conector, su respectivo controlador maneja la interacción
					if (!this.actorStudio?.flying && (this.interaction?.isGizmoInteracting(e) || this.interaction?.isConnectorInteracting(e))) {
						return;
					}

					// Si hay un objeto equipado, la colocación se delega a GameInput sin cerrar el Inspector ni deseleccionar
					if (!this.actorStudio?.active && this.inventoryManager?.getCurrentItem?.()) {
						return;
					}

					// Sin objeto equipado: Selección contextual de objeto o deselección en el vacío
					const selectResult = selectEditableObjectFromPointer(e);
					if (selectResult) {
						const target = selectResult.target;
						let nodeId = target.userData?.groupId || target.userData?.uuid;
						const tree = this.editorGroupManager?.getHierarchy();
						// Alt picks the exact piece; the Actors Studio always does.
						if (nodeId && tree && !e.altKey && !this.actorStudio?.active) nodeId = contextualPick(tree, nodeId, this.editorSelection?.getSelectedIds().at(-1) ?? null, e.detail > 1);
						if (this.editorSelection && nodeId) {
							if (e.shiftKey) {
								this.editorSelection.toggle(nodeId, "scene");
							} else {
								this.editorSelection.selectSingle(nodeId, "scene");
							}
						} else if (this.objectInspector) {
							this.objectInspector.show(target, selectResult.hitPart);
						}
					} else {
						// Clic en el vacío sin objeto equipado: deseleccionar objeto actual si no es Shift
						if (!e.shiftKey) {
							if (this.editorSelection) {
								this.editorSelection.clear("scene");
							} else if (this.objectInspector) {
								this.objectInspector.detachAndClear();
							}
						}
					}
					this.updateEditorInteractionMode();
				}
			}
		}, { signal: this.inputEvents.signal });

		document.addEventListener("mousemove", (e) => {
			if (rightMouseDownPos && !isRightDragActive) {
				const dist = Math.hypot(e.clientX - rightMouseDownPos.x, e.clientY - rightMouseDownPos.y);
				if (dist > (this.interaction?.rightClickDragThreshold ?? 6)) {
					isRightDragActive = true;
					this.interaction?.begin("camera-orbit", () => {
						isRightDragActive = false;
						rightMouseDownPos = null;
					});
				}
			}
		}, { signal: this.inputEvents.signal });

		document.addEventListener("mouseup", (e) => {
			if (this.observerCamera?.active) { rightMouseDownPos = null; isRightDragActive = false; return; }
			if (e.button === 2) {
				if (rightMouseDownPos) {
					if (isRightDragActive) {
						// Arrastre terminado (> 6px): finalizar gesto de navegación y suprimir selección
						this.interaction?.end("camera-orbit");
						isRightDragActive = false;
						rightMouseDownPos = null;
					} else {
						// Tap corto (<= 6px): inspeccionar y seleccionar objeto bajo el cursor
						rightMouseDownPos = null;
						if (this.gameMode === "editor" && !this.interaction?.weaponEquipped) inspect(e);
					}
				}
			}
		}, { signal: this.inputEvents.signal });
		window.addEventListener("blur", () => {
			rightMouseDownPos = null;
			isRightDragActive = false;
		}, { signal: this.inputEvents.signal });

		document.addEventListener("contextmenu", (e) => e.preventDefault(), { signal: this.inputEvents.signal });

	}

	prepareInventoryContainer() {
		let inventoryContainer = document.getElementById("inventory-container");
		if (!inventoryContainer) {
			inventoryContainer = document.createElement("div");
			inventoryContainer.id = "inventory-container";
			document.body.appendChild(inventoryContainer);
		}

		if (this.hud?.isEngineMode?.()) {
			inventoryContainer.style.display = "none";
			inventoryContainer.style.visibility = "hidden";
			inventoryContainer.style.pointerEvents = "none";
		} else {
			inventoryContainer.style.visibility = "visible";
			inventoryContainer.style.opacity = "1";
			inventoryContainer.style.pointerEvents = "auto";
		}
	}

	showInventoryContainer(inventoryContainer = document.getElementById("inventory-container")) {
		if (!inventoryContainer) return;

		// The legacy `#inventory-container` DOM stays hidden so `@viper/ui-engine`'s
		// `hotbar` widget is the sole visible inventory bar.
		if (this.hud?.isEngineMode?.()) {
			inventoryContainer.style.display = "none";
			inventoryContainer.style.visibility = "hidden";
			inventoryContainer.style.pointerEvents = "none";
			return;
		}

		inventoryContainer.style.visibility = "visible";
		inventoryContainer.style.opacity = "1";
		inventoryContainer.style.pointerEvents = "auto";

		const computedDisplay = getComputedStyle(inventoryContainer).display;
		if (computedDisplay === "none" || inventoryContainer.style.display === "none") {
			inventoryContainer.style.display = "flex";
		}
	}

	resolveObject3D(id: string): THREE.Object3D | null {
		if (!id) return null;
		const node = this.editorHierarchy?.getNode(id);
		if (node && node.isGroup && this.editorGroupManager) {
			return this.editorGroupManager.getOrCreatePivotProxy(id);
		}
		if (this.editableMapObjects) {
			const found = this.editableMapObjects.find((o: any) => o.userData?.uuid === id);
			if (found) return found;
		}
		if (this.sceneManager?.scene) {
			let found: THREE.Object3D | null = null;
			this.sceneManager.scene.traverse((child: any) => {
				if (!found && child.userData?.uuid === id) {
					found = child;
				}
			});
			if (found) return found;
		}
		return null;
	}

	isAnyEditorUIOpen(): boolean {
		if (this.gameMode !== "editor") {
			return !!(this.constructionMenu?.isVisible || this.cameraController?.isPaused);
		}
		const explorerOpen = !!this.editorExplorer?.isVisible;
		const menuOpen = !!(this.constructionMenu?.isVisible && this.constructionMenu.container?.style.display !== "none");
		const inspectorOpen = !!this.objectInspector?.isVisible;
		const couplingActive = !!this.editorGroupManager?.isCouplingMode?.();
		const paused = !!this.cameraController?.isPaused;
		return explorerOpen || menuOpen || inspectorOpen || couplingActive || paused || !!this.constructionMenu?.logicSystem?.isEditingMap;
	}

	updateEditorInteractionMode(): void {
		if (this.interaction) { this.interaction.sync(); return; }
		const active = this.isAnyEditorUIOpen();
		this.cameraController?.setUIOpen(active);
		if (active) this.inputManager?.reset();
	}

	ensureEditorInventoryVisible() {
		if (this.gameMode !== "editor") return;

		const profile = this.playerConfigManager?.getCurrentProfile?.();
		if (profile?.hudSettings) {
			profile.hudSettings.showInventory = true;
			this.hud.createHUD(profile.hudSettings);
		}

		this.showInventoryContainer();
		this.inventoryManager?.updateUI?.();
	}

	showToast(message: string, type: "info" | "warning" | "success" = "info") {
		let toast = document.getElementById("viper-editor-toast") as HTMLDivElement | null;
		if (!toast) {
			toast = document.createElement("div");
			toast.id = "viper-editor-toast";
			toast.style.cssText = `
				position: fixed;
				bottom: 112px;
				left: 50%;
				transform: translateX(-50%) translateY(0);
				padding: 8px 16px;
				border-radius: 8px;
				backdrop-filter: blur(8px);
				-webkit-backdrop-filter: blur(8px);
				font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
				font-size: 13px;
				font-weight: 600;
				z-index: 10000;
				pointer-events: none;
				transition: opacity 0.25s ease, transform 0.25s ease;
				opacity: 0;
			`;
			document.body.appendChild(toast);
		}
		if (type === "warning") {
			toast.style.background = "rgba(245, 158, 11, 0.9)";
			toast.style.color = "#ffffff";
			toast.style.border = "1px solid #fbbf24";
			toast.style.boxShadow = "0 4px 16px rgba(245, 158, 11, 0.4)";
		} else if (type === "success") {
			toast.style.background = "rgba(16, 185, 129, 0.9)";
			toast.style.color = "#ffffff";
			toast.style.border = "1px solid #34d399";
			toast.style.boxShadow = "0 4px 16px rgba(16, 185, 129, 0.4)";
		} else {
			toast.style.background = "rgba(15, 23, 42, 0.9)";
			toast.style.color = "#e2e8f0";
			toast.style.border = "1px solid rgba(255, 255, 255, 0.15)";
			toast.style.boxShadow = "0 4px 16px rgba(0, 0, 0, 0.4)";
		}
		toast.textContent = message;
		toast.style.opacity = "1";
		toast.style.transform = "translateX(-50%) translateY(0)";

		if ((this as any)._toastTimeout) {
			clearTimeout((this as any)._toastTimeout);
		}
		(this as any)._toastTimeout = setTimeout(() => {
			if (toast) {
				toast.style.opacity = "0";
				toast.style.transform = "translateX(-50%) translateY(8px)";
			}
		}, 2600);
	}

	dispose() {
		this.editorToolStrip?.dispose();
		this.raceRuntime.reset();
		this.actorStudio?.dispose();
		this.actorPanel?.dispose();
		this.actorDialogue?.dispose();
		this.actorShots?.dispose();
		this.actorDirector?.dispose();
		this.actorSystem.dispose();
		if (this.isDisposed) return;
		this.isDisposed = true;
		this.playSession?.dispose();
		this.roomMaps?.dispose();
		this.rimSystem?.dispose();
		this.interaction?.dispose();
		this.observerCamera?.dispose();
		this.observerCamera = null;
		this.editorView?.dispose();
		this.objectEdits?.dispose();
		this.objectEdits = null;
		this.editorView = null;
		this.inputEvents.abort();
		this.javaGear?.dispose();
		this.inputManager?.dispose();
		this.cameraController?.dispose();
		this.objectInspector?.transformGizmo?.dispose();

		if (this.animationFrameId !== null) {
			cancelAnimationFrame(this.animationFrameId);
			this.animationFrameId = null;
		}

		if (this.networkManager) {
			this.networkManager.disconnect();
			this.networkManager.remotePlayers?.forEach((player: any) => player.dispose?.());
			this.networkManager.remotePlayers?.clear?.();
		}

		if (this.scopeController?.destroy) {
			this.scopeController.destroy();
		}

		this.projectiles?.forEach((projectile: any) => projectile.destroy?.());
		this.itemDropManager?.droppedItems?.forEach((item: any) => item.dispose?.());
		if (this.sceneManager?.scene) {
			this.paintSystem?.dispose();
			LiquidFX.dispose(this.sceneManager.scene);
			disposeBlocks(this.sceneManager.scene);
			BallisticRibbon.dispose(this.sceneManager.scene);
		}
		this.fxBlasterSystem?.Destroy?.();
		this.blade?.dispose();
		this.impacts?.dispose();
		this.rifts?.dispose();
		this.proceduralTerrain?.dispose();
		this.constructionMenu?.terrainPanel?.dispose();
		this.vehicleSystem?.dispose();
		this.fuelZoneSystem?.dispose();
		this.constructionMenu?.logicSystem?.checkpointEditor?.clear();
		this.checkpointSystem?.clear();
		this.platformSession?.dispose();
		this.platformSession = null;
		this.emoteWheel?.dispose();
		this.emoteWheel = null;
		this.character?.dispose?.();
		this.deathManager?.destroy?.();
		this.deathManager = null;
		if (this.activeScreenPlayer) {
			this.activeScreenPlayer.dispose();
			this.activeScreenPlayer = null;
		}
		this.motionHud?.dispose();
		this.motionHud = null;
			this.hud?.destroy?.();
			this.objectInspector?.destroy?.();
			this.editorExplorer?.dispose?.();
			this.editorGroupManager?.dispose?.();
			this.constructionMenu?.logicSystem?.dispose?.();
			this.logicCameraSystem?.closeCameraPanel?.();
			this.logicCameraSystem?.closeCameraPreview?.();

		if (document.pointerLockElement) {
			document.exitPointerLock?.();
		}

		[
			"chat-container",
			"construction-menu",
			"object-inspector",
			"editor-explorer",
			"logic-toolbar",
			"logic-sequence-editor",
			"game-hud-layer",
			"aerial-grid-status",
			"viper-editor-quick",
			"placement-logic-toolbar",
			"game-timer-display",
			"viper-editor-tool-selector",
			"viper-editor-toast",
			"viper-observer-view",
		].forEach((id) => document.getElementById(id)?.remove());

		document.querySelectorAll("[id^='fz-counter-']").forEach((element) => element.remove());
		const inventoryContainer = document.getElementById("inventory-container");
		if (inventoryContainer) {
			inventoryContainer.style.display = "none";
		}

		if (this.sceneManager?.dispose) {
			this.sceneManager.dispose();
		} else {
			document.getElementById("game-container")?.replaceChildren();
		}

		this.world = null;
		this.eventQueue = null;
		console.log(`[Game] Experiencia cerrada: ${this.gameMode} / ${this.roomId}`);
	}

	getScreensConfig(): MapScreensConfig {
		const raw = this.constructionMenu?.logicSystem?.gameConfig?.screens ?? this.gameConfig?.screens;
		return normalizeMapScreensConfig(raw);
	}

	async loadInitialPlatformMap() {
		if (this.isDisposed || !this.roomId || this._routeMapLoadStarted) return;
		this._routeMapLoadStarted = true;
		const platformRoute = !/^[A-Z0-9]{5}$/.test(this.roomId);
		if (!platformRoute) { endRouteLoading(); return; }
		let loadingPlayer: ScreenExperiencePlayer | null = null;
		let transitionPlayer: ScreenExperiencePlayer | null = null;
		let join: ReturnType<typeof trackJoin> = null;
		try {
			setRouteLoadingStage("Descargando mapa…");
			const startedAt = performance.now();
			const map = await loadPlatformMapForRoom(this.roomId);
			if (this.isDisposed) return;
			const data = getMapData(map);
			if (!map || !data) { failRouteLoading(); return; }
			this.activePlatformMap = map;
			if (this.gameMode === "play") join = trackJoin(map, startedAt);
			const screens = normalizeMapScreensConfig((data as any)?.gameConfig?.screens);
			const { ScreenExperiencePlayer: PlayerClass, resolveScreenPreset } = await import("./managers/screens/ScreenExperiencePlayer");
			if (this.isDisposed) return;
			setRouteLoadingStage("Preparando presentación…");
			// A deleted or private preset degrades to "no screen"; it never stops the map from loading.
			const resolveOptional = (presetId: string | null | undefined) =>
				presetId
					? resolveScreenPreset(presetId, { mapId: map.id }).catch((err: unknown) => {
							console.warn(`[Screens] Preset ${presetId} unavailable, continuing without it:`, err);
							return null;
						})
					: Promise.resolve(null);
			const [loadingPreset, transitionPreset] = await Promise.all([
				resolveOptional(screens.loadingPresetId),
				resolveOptional(screens.transitionInPresetId),
			]);
			if (this.isDisposed) return;
			const context = { mapId: map.id, mapName: map.name, toMapName: map.name, mode: this.gameMode, roomId: this.roomId };
			if (loadingPreset) {
				loadingPlayer = new PlayerClass(loadingPreset, { role: "loading", context });
				this.activeScreenPlayer = loadingPlayer;
				loadingPlayer.start();
				document.documentElement.dataset.routeCovered = "true";
			}
			// Let the existing presentation paint before synchronous map construction. No invented progress.
			await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
			if (this.isDisposed) return;
			setRouteLoadingStage("Construyendo mapa…");
			const progress = loadingPlayer ? (progress: number | null, stage?: string) => loadingPlayer?.setProgress({ progress, stage }) : undefined;
			if (this.gameMode === "play" && ((data as any).gameConfig?.serverSettings || (data as any).lobby ||
				(data as any).objects?.some((o:any)=>o.type==="spawn_point"))) {
				this.playSession = new PlaySession(this,data,String(map.currentVersion?.id ?? (data as any).timestamp ?? ""));
				this.playSession.load(progress);
			} else {
				this.loadMap(data,progress);
				if (this.character?.rigidBody) {
					const spawn = resolveSingleMapSpawn((data as { objects?: unknown }).objects);
					if (spawn) {
						const start = this.character.startPosition;
						start.set(spawn.x, spawn.y, spawn.z);
						this.character.respawnAt(start);
					}
				}
				equipInitialInventory(this);
			}
			// What the server holds for cameras: the camera panel compares against it to show unsaved changes.
			this.cameraSavedSnapshot = cameraConfigSnapshot((data as any)?.gameConfig, (data as any)?.playerConfig?.profiles);
			this.constructionMenu?.refreshLogicList?.();
			// Keep the cover until the world has painted as it will be played: the skybox atlas loads
			// asynchronously and the camera takes a few frames to reach the player. Read-only, bounded wait.
			await this.waitForWorldSettled(1500);
			if (this.isDisposed) return;
			if (loadingPlayer) await loadingPlayer.finish({ autoDispose: false });
			if (this.isDisposed) return;
			if (transitionPreset) {
				transitionPlayer = new PlayerClass(transitionPreset, { role: "transition_in", context, game: this });
				transitionPlayer.start({ previous: loadingPlayer ?? undefined });
				this.activeScreenPlayer = transitionPlayer;
				loadingPlayer = null; // ownership transferred to the incoming screen until its crossfade ends
			}
			endRouteLoading();
			join?.done();
			this.refreshMotionHud();
			window.dispatchEvent(new CustomEvent("platformMapLoaded", { detail: map }));
			console.log(`[Maps] Loaded saved map: ${map.name} (${map.slug})`);
			if (transitionPlayer) await transitionPlayer.play();
			else if (loadingPlayer) { void loadingPlayer.detachForMotionExit(); loadingPlayer.dispose(); }
		} catch (err) {
			console.warn("[Screens] Map presentation failed:", err);
			if (!this.isDisposed) failRouteLoading();
			join?.failed();
		} finally {
			this.playMapPending=false;
			loadingPlayer?.dispose();
			transitionPlayer?.dispose();
			if (this.activeScreenPlayer === loadingPlayer || this.activeScreenPlayer === transitionPlayer) this.activeScreenPlayer = null;
			this.interaction?.sync();
		}
	}

	/**
	 * (Re)mounts the map's Viper Motion HUD (`gameConfig.screens.hudMotion`) while playing, or in the editor while
	 * the round simulation runs. The classic HUD
	 * stays as the fallback: an invalid or missing composition only means no Motion layer.
	 */
	refreshMotionHud() {
		this.motionHud?.dispose();
		this.motionHud = null;
		if (this.isDisposed) return;
		// Editor: only while the round simulation runs (▶), so building the map is never covered by the HUD.
		if (this.gameMode === "editor" && !this.constructionMenu?.logicSystem?.configRuntime?.hasStarted) return;
		const raw = this.constructionMenu?.logicSystem?.gameConfig?.screens ?? this.gameConfig?.screens;
		const composition = normalizeMapScreensConfig(raw).hudMotion;
		if (!composition) return;
		try {
			const reducedMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
			this.motionHud = new MotionHudLayer(composition, {
				mapName: this.activePlatformMap?.name ?? "",
				mode: String(this.gameMode ?? ""),
				playerName: localStorage.getItem("playerName") ?? "",
			}, { reducedMotion });
			if (this.character) this.motionHud.onHealthChanged(this.character.currentHealth, this.character.maxHealth);
		} catch (error) {
			console.warn("[MotionHud] Composition not shown, keeping the classic HUD:", error);
			this.motionHud = null;
		}
	}

	/** Resolves once the map's sky is in place and a few frames have rendered, or after `maxMs`. */
	private waitForWorldSettled(maxMs: number): Promise<void> {
		const started = performance.now();
		let frames = 0;
		return new Promise<void>((resolve) => {
			const tick = () => {
				if (this.isDisposed) return resolve();
				frames++;
				const sm: any = this.sceneManager;
				const sky = String(sm?.activeVisualSkyType ?? "");
				const skyReady = !sky.startsWith("skybox:") || Boolean(sm?.scene?.background?.isCubeTexture);
				if ((skyReady && frames >= 4) || performance.now() - started > maxMs) return resolve();
				requestAnimationFrame(tick);
			};
			requestAnimationFrame(tick);
		});
	}

	setupSettingsPanel() {
		const settingsPanel = document.getElementById("settings-panel") as HTMLElement | null;
		const overlay = document.getElementById("overlay") as HTMLElement | null;
		const resumeBtn = document.getElementById("resume-btn") as HTMLButtonElement | null;
		const closeBtn = document.getElementById("settings-close-btn") as HTMLButtonElement | null;

		if (!settingsPanel || !overlay || !resumeBtn) return;

		injectVpSystemStyles();

		// Reuse shared .vp-config-group / applyVpConfigGroup / applyVpItemAccent primitives.
		settingsPanel.querySelectorAll<HTMLElement>("[data-vp-group-icon]").forEach((group) => {
			const heading = group.querySelector<HTMLElement>(".vp-config-group-head");
			const icon = group.dataset.vpGroupIcon as VpIconName | undefined;
			const accent = group.dataset.accent;
			if (!heading || !icon || !accent || heading.querySelector(".vp-config-group-icon")) return;
			applyVpConfigGroup(group, heading, icon, `var(--vp-${accent})`);
		});

		// Mount offline Solar icons once for the modal header, row chips, close button, tabs, and primary action.
		settingsPanel.querySelectorAll<HTMLElement>("[data-vp-icon]").forEach((host) => {
			if (host.childElementCount > 0) return;
			const name = host.dataset.vpIcon as VpIconName | undefined;
			if (!name) return;
			host.appendChild(createVpIcon(name, { size: 18 }));
		});
		if (closeBtn && closeBtn.childElementCount === 0) {
			closeBtn.appendChild(createVpIcon("close", { size: 16 }));
		}
		if (!resumeBtn.querySelector(".vp-icon")) {
			resumeBtn.prepend(createVpIcon("play", { size: 15 }));
		}

		const tabs = Array.from(settingsPanel.querySelectorAll<HTMLButtonElement>("[role='tab'][data-tab]"));
		const contents = Array.from(settingsPanel.querySelectorAll<HTMLElement>(".vp-settings-pane"));

		const activateTab = (tab: HTMLButtonElement) => {
			const targetId = tab.dataset.tab || "";
			tabs.forEach((t) => {
				const active = t === tab;
				t.classList.toggle("is-active", active);
				t.setAttribute("aria-selected", String(active));
				t.tabIndex = active ? 0 : -1;
			});
			contents.forEach((c) => {
				const active = c.id === targetId;
				c.classList.toggle("is-active", active);
				c.hidden = !active;
			});
		};

		tabs.forEach((tab, idx) => {
			if (tab.dataset.accent) {
				applyVpItemAccent(tab, `var(--vp-${tab.dataset.accent})`);
			}
			const iconName = tab.dataset.vpTabIcon as VpIconName | undefined;
			if (iconName && !tab.querySelector(".vp-icon")) {
				tab.prepend(createVpIcon(iconName, { size: 14 }));
			}
			tab.addEventListener("click", () => activateTab(tab));
			tab.addEventListener("keydown", (event) => {
				if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
				event.preventDefault();
				const next = tabs[(idx + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
				if (next) {
					activateTab(next);
					next.focus();
				}
			});
		});

		const syncAllRanges = () => {
			settingsPanel.querySelectorAll<HTMLInputElement>("input.vp-range").forEach(syncVpRange);
		};

		const fpInvertX = document.getElementById("fp-invert-x") as HTMLInputElement | null;
		const fpInvertY = document.getElementById("fp-invert-y") as HTMLInputElement | null;
		const tpInvertX = document.getElementById("tp-invert-x") as HTMLInputElement | null;
		const tpInvertY = document.getElementById("tp-invert-y") as HTMLInputElement | null;
		const tpDynamicOffset = document.getElementById("tp-dynamic-offset") as HTMLInputElement | null;
		const tpTrackingCheckbox = document.getElementById("tp-tracking") as HTMLInputElement | null;
		const cameraModeText = document.getElementById("camera-mode-text") as HTMLElement | null;
		const camHorizontalOffset = document.getElementById("cam-horizontal-offset") as HTMLInputElement | null;
		const camHorizontalOffsetVal = document.getElementById("cam-horizontal-offset-val") as HTMLElement | null;

		let previousFocus: HTMLElement | null = null;
		const setOpen = (open: boolean) => {
			settingsPanel.classList.toggle("is-open", open);
			overlay.classList.toggle("is-open", open);
			settingsPanel.style.display = open ? "" : "none";
			overlay.style.display = open ? "" : "none";
		};
		setOpen(false);

		document.addEventListener("gamePauseChanged", (e: any) => {
			if (e.detail.isPaused) {
				previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
				setOpen(true);

				if (fpInvertX) fpInvertX.checked = e.detail.fpInvertAxisX;
				if (fpInvertY) fpInvertY.checked = e.detail.fpInvertAxisY;
				if (tpInvertX) tpInvertX.checked = e.detail.tpInvertAxisX;
				if (tpInvertY) tpInvertY.checked = e.detail.tpInvertAxisY;

				if (tpDynamicOffset) tpDynamicOffset.checked = this.cameraController.enableDynamicOffset;
				if (tpTrackingCheckbox) tpTrackingCheckbox.checked = this.cameraController.alwaysRotateThirdPerson;

				if (camHorizontalOffset) {
					camHorizontalOffset.value = String(this.cameraController.horizontalOffset);
					if (camHorizontalOffsetVal) camHorizontalOffsetVal.textContent = Number(this.cameraController.horizontalOffset).toFixed(2);
				}

				if (cameraModeText) cameraModeText.textContent = e.detail.isFirstPerson ? "Primera persona" : "Tercera persona";
				syncAllRanges();
				queueMicrotask(() => (closeBtn ?? resumeBtn).focus());
			} else {
				setOpen(false);
				if (previousFocus && previousFocus.isConnected) {
					previousFocus.focus();
				}
				previousFocus = null;
			}
		});

		resumeBtn.addEventListener("click", () => {
			this.cameraController.togglePause();
		});
		closeBtn?.addEventListener("click", () => {
			this.cameraController.togglePause();
		});

		overlay.addEventListener("click", () => {
			this.cameraController.togglePause();
		});

		if (fpInvertX) fpInvertX.addEventListener("change", (e: any) => this.cameraController.setFpInvertAxisX(e.target.checked));
		if (fpInvertY) fpInvertY.addEventListener("change", (e: any) => this.cameraController.setFpInvertAxisY(e.target.checked));
		if (tpInvertX) tpInvertX.addEventListener("change", (e: any) => this.cameraController.setTpInvertAxisX(e.target.checked));
		if (tpInvertY) tpInvertY.addEventListener("change", (e: any) => this.cameraController.setTpInvertAxisY(e.target.checked));

		if (tpDynamicOffset) {
			tpDynamicOffset.addEventListener("change", (e: any) => {
				this.cameraController.enableDynamicOffset = e.target.checked;
			});
		}

		if (tpTrackingCheckbox) {
			tpTrackingCheckbox.addEventListener("change", (e: any) => {
				this.cameraController.setAlwaysRotateThirdPerson(e.target.checked);
			});
		}

		const renderDistance = document.getElementById("graphics-render-distance") as HTMLInputElement | null;
		const renderDistanceVal = document.getElementById("graphics-render-distance-val") as HTMLElement | null;
		if (renderDistance && renderDistanceVal) {
			renderDistance.value = String(this.sceneManager.mapDistance);
			renderDistanceVal.textContent = renderDistance.value;

			renderDistance.addEventListener("input", (e: any) => {
				const val = parseInt(e.target.value, 10);
				this.sceneManager.setRenderDistance(val);
				renderDistanceVal.textContent = String(val);
				syncVpRange(renderDistance);
			});
		}

		const shadowLimit = document.getElementById("graphics-shadows") as HTMLSelectElement | null, effects = document.getElementById("graphics-effects") as HTMLInputElement | null;
		if (shadowLimit && effects) {
			shadowLimit.value = this.sceneManager.graphics.shadows; effects.checked = this.sceneManager.graphics.effects;
			const apply = () => this.sceneManager.setPlayerGraphics({ shadows: shadowLimit.value as any, effects: effects.checked }, this.environmentConfig);
			shadowLimit.addEventListener("change", apply); effects.addEventListener("change", apply);
		}

		const camSmoothing = document.getElementById("cam-smoothing") as HTMLInputElement | null;
		const camSmoothingVal = document.getElementById("cam-smoothing-val") as HTMLElement | null;
		if (camSmoothing && camSmoothingVal) {
			camSmoothing.addEventListener("input", (e: any) => {
				const val = parseFloat(e.target.value);
				this.cameraController.setSmoothing(val);
				camSmoothingVal.textContent = val.toFixed(2);
				syncVpRange(camSmoothing);
			});
			camSmoothing.value = String(this.cameraController.smoothing);
			camSmoothingVal.textContent = this.cameraController.smoothing.toFixed(2);
		}

		if (camHorizontalOffset && camHorizontalOffsetVal) {
			camHorizontalOffset.addEventListener("input", (e: any) => {
				const val = parseFloat(e.target.value);
				this.cameraController.setHorizontalOffset(val);
				camHorizontalOffsetVal.textContent = val.toFixed(2);
				syncVpRange(camHorizontalOffset);
			});
		}

		const debugCheckbox = document.getElementById("debug-collisions") as HTMLInputElement | null;
		if (debugCheckbox) {
			debugCheckbox.addEventListener("change", (e: any) => {
				this.debugEnabled = e.target.checked;
				if (this.debugMesh) this.debugMesh.visible = e.target.checked;
			});
		}

		const chDynamic = document.getElementById("ch-dynamic") as HTMLInputElement | null;
		const chType = document.getElementById("ch-type") as HTMLSelectElement | null;
		const chSize = document.getElementById("ch-size") as HTMLInputElement | null;
		const chSizeVal = document.getElementById("ch-size-val") as HTMLElement | null;
		const crosshair = document.getElementById("crosshair") as HTMLElement | null;

		if (chDynamic && crosshair) {
			chDynamic.addEventListener("change", (e: any) => {
				if (e.target.checked) {
					crosshair.classList.add("crosshair-dynamic");
				} else {
					crosshair.classList.remove("crosshair-dynamic");
				}
			});
		}

		if (chType && crosshair) {
			chType.addEventListener("change", (e: any) => {
				const type = e.target.value;
				crosshair.style.backgroundImage = "";
				crosshair.classList.remove("crosshair-dot", "crosshair-plus");

				if (type === "image") {
					crosshair.style.backgroundImage = "url('/assets/ui/pointer.png')";
				} else if (type === "dot") {
					crosshair.classList.add("crosshair-dot");
				} else if (type === "plus") {
					crosshair.classList.add("crosshair-plus");
				}
			});
		}

		if (chSize && chSizeVal && crosshair) {
			chSize.addEventListener("input", (e: any) => {
				const size = e.target.value;
				crosshair.style.width = size + "px";
				crosshair.style.height = size + "px";
				chSizeVal.textContent = size + "px";
				syncVpRange(chSize);
			});
		}

		syncAllRanges();

		const charModelType = document.getElementById("char-model-type") as HTMLSelectElement | null;

		if (charModelType && this.character) {
			const status = document.getElementById("char-model-status");
			charModelType.value = this.character.selectedModel;
			let request = 0;
			charModelType.addEventListener("change", async () => {
				const version = ++request;
				const type = charModelType.value;
				if (status) status.textContent = type === "mario" ? "Preparando a Mario…" : "";
				try {
					await this.character.setModelType(type);
					if (request === version && status && type === "mario") {
						status.textContent = "Mario obj · MatiasH290 · CC BY 4.0 · Animación procedural";
					}
				} catch (error) {
					if (request !== version) return;
					charModelType.value = this.character.selectedModel;
					if (status) status.textContent = "No se pudo cargar el modelo. Puedes volver a intentarlo.";
					console.warn(error);
				}
			});
		}
	}
}
