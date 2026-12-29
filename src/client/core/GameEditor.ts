import { tintSpawn } from "../platform/spawnAppearance";
import { mapTransform, placedByArea, placeInEditor, RANDOM_AREA } from "../placement/RandomArea";
import { releaseGeometry } from "../map/releaseGeometry";
import { EditorToolStrip } from "../editor/EditorToolStrip";
import { authoredState, startRelativeSequence, stepRelativeSequence } from "../utils/RelativeMotion";
import { doorOf, inDoorway, syncDoorBody } from "../utils/Doors";
import { applySavedOpacity } from "../map/savedOpacity";
import { trackEngine } from "../platform/telemetry";
import { LiquidFX } from "../weapons/LiquidFX";
import { removeRoadPoints, syncRoadCheckpoints } from "../roads/RoadCheckpoints";
import { clearMapBorder } from "../utils/MapObjectBorder";
import { getControllerDamage } from '../utils/DamageController';
import { isTextInput } from "../input/InteractionCoordinator";
import { worldMotionFeed } from "../fx/WorldMotionTexture";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { animate } from "animejs";
import { MapObjectItem } from "../items/MapObjectItem";
import { recordCreated } from "../editor/history/objectHistory";
import { normalizeSolarVisualTimeline } from "../platform/solarVisualTimeline";
import { normalizeExperienceModesConfig } from "../types/experienceMode.types";
import { normalizeMapScreensConfig } from "../types/screenExperience.types";
import { createStandardCameraProfile } from "../camera/cameraPresets";
import {
	applyAnimatedObjectScale,
	getWaypointPosition,
	getWaypointRotation,
	getWaypointScale,
	interpolateWaypointRotation,
	interpolateWaypointScale,
	normalizeMovementWaypoint,
} from "../utils/MovementWaypointUtils";

export function setupEditorUI(this: any) {
	// The two panels where everything starts are named on screen, with their keys: nobody has to guess them.
	const quick = document.createElement("div");
	quick.id = "viper-editor-quick";
	quick.style.cssText = "position:fixed;right:18px;top:18px;z-index:990;display:flex;gap:8px;max-width:calc(100vw - 36px);flex-wrap:wrap;justify-content:flex-end";
	const action = (label: string, key: string, title: string, run: () => void) => {
		const node = document.createElement("button");
		node.type = "button";
		node.title = title;
		node.textContent = key ? `${label} · ${key}` : label;
		node.style.cssText = "border:1px solid #5ce1e6;border-radius:8px;background:#102631;color:#eff;padding:8px 12px;cursor:pointer;font:600 13px system-ui";
		node.onpointerdown = (event) => event.preventDefault(); // the keys keep going to the scene
		node.onclick = run;
		quick.appendChild(node);
		return node;
	};
	action("Actors Studio", "", "Abrir Actors Studio", () => this.actorStudio?.toggle());
	action("Catálogo", "E", "Objetos, personajes, ajustes y guardado", () => this.constructionMenu?.toggle());
	action("Escena", "H", "Lista de objetos y prefabricados", () => this.editorExplorer?.toggleVisibility());
	action("Prefabs", "", "Abrir biblioteca de prefabs", () => this.editorExplorer?.togglePrefabLibrary());
	const fly = action("Cámara libre", "", "Volar por el mapa mientras editas", () => this.editorView?.toggle());
	fly.id = "viper-free-camera"; fly.setAttribute("aria-pressed", "false");
	action("Guardar", "", "Guardar o cargar este mapa", () => { const menu = this.constructionMenu; if (!menu) return; if (!menu.isVisible) menu.toggle(); menu.switchTab("saveload"); });
	const observerButton = document.createElement("button");
	observerButton.id = "viper-observer-open";
	observerButton.type = "button";
	observerButton.textContent = "Observer";
	observerButton.setAttribute("aria-label", "Abrir VIPER Observer");
	observerButton.title = "Mirar el mapa volando o seguir a alguien";
	observerButton.style.cssText = "border:1px solid #365766;border-radius:8px;background:#102631;color:#b9d3da;padding:8px 12px;cursor:pointer;font:600 13px system-ui";
	observerButton.onclick = () => {
		if (!this.observerCamera?.openView()) this.showToast?.(this.actorStudio?.active ? "Cerrá primero Actors Studio" : "No tenés permiso para observar este mapa", "info");
	};
	quick.appendChild(observerButton);
	document.body.appendChild(quick);
	this.editorToolStrip = new EditorToolStrip(this);
	const aerialStatus = document.createElement("div");
	aerialStatus.id = "aerial-grid-status";
	aerialStatus.style.cssText = `
            position: absolute;
            top: 20px;
            left: 20px;
            color: #00FF00;
            font-family: sans-serif;
            font-size: 18px;
            font-weight: bold;
            display: none;
            text-shadow: 1px 1px 2px black;
            pointer-events: none;
        `;
	aerialStatus.textContent = "G: Suelo No Fijado";
	document.body.appendChild(aerialStatus);
}

export function saveMap(this: any) {
	const objects: any[] = [];
	this.sceneManager.scene.children.forEach((obj: any) => {
		if (obj.userData.isEditableMapObject && !obj.userData.isEditorGroupPivot) {
			const {position, rotation} = mapTransform(obj);
			const hierarchyNode = this.editorHierarchy?.getNode(obj.userData.uuid);
			objects.push({
				type: obj.userData.mapObjectType,
				color: obj.userData.color,
				originalScale: obj.userData.originalScale,
				...authoredState(obj),
				...(placedByArea(obj) ? {
					pos: { x: position.x, y: position.y, z: position.z },
					rot: { x: rotation.x, y: rotation.y, z: rotation.z },
				} : {}),
				texturePath: obj.userData.texturePath,
				textureAssetId: obj.userData.textureAssetId,
				textureSettings: obj.userData.textureSettings,
				uuid: obj.userData.uuid,
				invisible: obj.userData.invisible,
				rimGroupId: obj.userData.rimGroupId,
				opacity: obj.userData.opacity,
				authorId: obj.userData.authorId,
				customName: obj.userData.customName || "",
				parentId: hierarchyNode ? hierarchyNode.parentId : (obj.userData.parentId || null),
				order: hierarchyNode ? hierarchyNode.order : (obj.userData.order ?? 0),
			});
		}
	});

	return {
		gameVersion: "1.0",
		timestamp: Date.now(),
		objects: objects,
		hierarchy: this.editorHierarchy ? this.editorHierarchy.serialize() : [],
		gameConfig: (this.constructionMenu && this.constructionMenu.logicSystem)
			? this.constructionMenu.logicSystem.gameConfig
			: (this.gameConfig || null),
		environmentConfig: this.dayCycle?.linked
			? { ...this.environmentConfig, ...this.dayCycle.initialView() }
			: this.environmentConfig,
		playerConfig: this.playerConfigManager ? this.playerConfigManager.saveData() : null
	};
}

export type MapLoadProgressCallback = (progress: number | null, stage?: string) => void;

export function loadMap(this: any, jsonData: any, onProgress?: MapLoadProgressCallback, replaceDay = false) {
	this.raceRuntime?.reset();
	if (!jsonData || !jsonData.objects) {
		console.error("Invalid map format");
		trackEngine("editor", "open_failed");
		return;
	}
	// Map reloads reuse the Three.js scene; refresh editor-aid visibility once
	// after the new authored objects have replaced the previous map.
	this.editorVisualAidsDirty = true;
	const reportProgress = (progress: number | null, stage?: string) => {
		if (!onProgress) return;
		try {
			onProgress(progress, stage);
		} catch (err) {
			console.warn("[loadMap] onProgress callback failed:", err);
		}
	};
	const totalObjects = Array.isArray(jsonData.objects) ? jsonData.objects.length : 0;
	const measurable = totalObjects > 0;
	reportProgress(measurable ? 0.05 : null, "Configuración del mapa");
	for (const p of this.projectiles ?? []) p.destroy();
	if (this.projectiles) this.projectiles.length = 0;
	LiquidFX.dispose(this.sceneManager.scene);
	// A peer's map can arrive after the room's active effects and debris.
	this.blade?.newRound(this._isApplyingRemoteEdit && this.networkManager?.isConnected);
	this.rifts?.mapLoading();
	this.paintSystem?.reset(this.networkManager?.isConnected);
	this.editorExplorer?.prefabPlacement?.cancel();
	this.sceneFocus?.clear();
	this.editableMapObjects = [];
	if (this.character?.ladders) this.character.ladders.length=0;
	this.rimSystem?.clearFocus();
	this.checkpointSystem?.clear();
	this.constructionMenu?.logicSystem?.checkpointEditor?.reset();

	if (jsonData.hasOwnProperty("playerConfig") && this.playerConfigManager) {
		this.playerConfigManager.loadData(jsonData.playerConfig || { roles: [], assignments: {} });
		if (this.constructionMenu && this.constructionMenu.playerConfigPanel) {
			if (this.constructionMenu.playerConfigPanel.container) {
				this.constructionMenu.playerConfigPanel.render();
			}
		}
	}

	const logic = this.constructionMenu?.logicSystem;
	if (logic?.configRuntime?.hasStarted) logic.stopConfig(true);
	this.dayCycle = undefined;
	if (jsonData.hasOwnProperty("gameConfig")) {
		const rawConfig = jsonData.gameConfig || { sequences: [], cameraProfiles: [createStandardCameraProfile()] };
		const normalized = normalizeExperienceModesConfig(rawConfig);
		rawConfig.experienceModes = normalized.modes;
		rawConfig.activeExperienceModeId = normalized.activeModeId;
		if (rawConfig && typeof rawConfig === "object" && "screens" in rawConfig) {
			const normalizedScreens = normalizeMapScreensConfig(rawConfig.screens);
			if (Object.keys(normalizedScreens).length > 0) {
				rawConfig.screens = normalizedScreens;
			} else {
				delete rawConfig.screens;
			}
		}
		this.gameConfig = rawConfig;

		if (this.constructionMenu && this.constructionMenu.logicSystem) {
			this.constructionMenu.logicSystem.gameConfig = rawConfig;
		}
		console.log("Global Game Config Loaded", this.gameConfig);

		if (this.deathManager) {
			this.deathManager.reset();
		}

		if (this.constructionMenu && this.constructionMenu.gameConfigPanel) {
			this.constructionMenu.gameConfigPanel.render();
		}
	}

	for (let i = this.sceneManager.scene.children.length - 1; i >= 0; i--) {
		const obj = this.sceneManager.scene.children[i];
		if (obj.userData.isEditableMapObject) {
			clearMapBorder(obj);
			if (obj.userData.isRoadTrack && typeof obj.dispose === "function") {
				obj.dispose();
			} else if (obj.userData.rigidBody) {
				try { this.world.removeRigidBody(obj.userData.rigidBody); } catch (e) { }
			}
			this.sceneManager.scene.remove(obj);
			releaseGeometry(obj);
		}
	}

	const dayDefaults = {
        celestial:undefined,
		dayNightProfiles: undefined, dayNightTimeline: undefined, activeTimelineProfileId: undefined,
		selectedEnvironmentStateId: undefined, dayCycleMode: "single", timeOfDay: undefined,
		isCycleSimulating: false, enableDayNightCycle: false, cycleSpeed: 0.05
	};
	if (jsonData.hasOwnProperty("environmentConfig")) {
		this.updateEnvironmentConfig({
			...dayDefaults,
			...jsonData.environmentConfig,
			cameraLayers: jsonData.environmentConfig?.cameraLayers,
			rim: jsonData.environmentConfig?.rim,
			proceduralTerrain: jsonData.environmentConfig?.proceduralTerrain,
			// The config is merged, so a map without a 3D landscape must clear the previous one.
			landscape3d: jsonData.environmentConfig?.landscape3d ?? null,
			solarVisualTimeline: normalizeSolarVisualTimeline(jsonData.environmentConfig || {})
		}, true);
		if (this.constructionMenu && typeof this.constructionMenu.refreshSettings === "function") {
			this.constructionMenu.refreshSettings();
		}
	} else {
		this.updateEnvironmentConfig({ ...dayDefaults, cameraLayers: [], rim: null, proceduralTerrain: null }, true);
		this.constructionMenu?.refreshSettings?.();
	}
	reportProgress(measurable ? 0.15 : null, "Entorno del mapa");

	if (this.editorGroupManager) {
		this.editorGroupManager.clearProxies();
	}

	if (this.editorHierarchy) {
		const objectUuids = jsonData.objects.map((o: any) => o.uuid);
		if (jsonData.hierarchy && Array.isArray(jsonData.hierarchy)) {
			this.editorHierarchy.deserialize(jsonData.hierarchy, objectUuids);
		} else {
			this.editorHierarchy.deserialize(null, objectUuids);
		}
	}
	reportProgress(measurable ? 0.2 : null, "Jerarquía del mapa");

	const loader = new MapObjectItem("loader", "Loading...", "wall", "", 0, { x: 1, y: 1, z: 1 });
	void loader;

	const progressStep = totalObjects <= 20 ? 1 : Math.max(1, Math.floor(totalObjects / 25));
	const usedObjectUuids = new Set<string>(this.sceneManager.scene.children
		.map((obj: any) => obj.userData?.uuid)
		.filter((uuid: any) => typeof uuid === "string" && uuid.length > 0));
	jsonData.objects.forEach((data: any, index: number) => {
		let lastObj: any;
		const childCountBeforeSpawn = this.sceneManager.scene.children.length;
		try {
			const tempItem = new MapObjectItem(
				"loaded_" + Math.random(),
				data.customName || data.type || "Loaded Obj",
				data.type,
				"",
				data.color,
				data.originalScale,
				data.texturePath || null,
				data.textureAssetId || null,
				data.textureSettings || null
			);

			if (data.logicProperties) {
				const cleanProps = data.type === "viper_actor" ? structuredClone(data.logicProperties) : { ...data.logicProperties };
				delete cleanProps._lastDamageTime;
				delete cleanProps._isInside;
				if (cleanProps.accumulatedDamage !== undefined) {
					cleanProps.accumulatedDamage = 0;
				}
				tempItem.logicProperties = cleanProps;
			}

			if (data.opacity !== undefined) {
				tempItem.opacity = data.opacity;
			}

			tempItem.spawnObjectFromData(this.sceneManager.scene, this.world, data.pos, data.rot);
			lastObj = this.sceneManager.scene.children[childCountBeforeSpawn];
			if (!lastObj) throw new Error("Object creation did not add an object to the scene");
		} catch (error) {
			for (const partialObject of this.sceneManager.scene.children.slice(childCountBeforeSpawn)) {
				if (partialObject.userData?.rigidBody) {
					try { this.world.removeRigidBody(partialObject.userData.rigidBody); } catch (_) {}
				}
				this.sceneManager.scene.remove(partialObject);
			}
			console.warn(`[loadMap] Failed to create map object type=${data?.type || "unknown"} uuid=${data?.uuid || "missing"}; skipping object`, error);
			trackEngine("editor", "load_incomplete");
			if (onProgress && measurable && ((index + 1) % progressStep === 0 || index + 1 === totalObjects)) {
				reportProgress(0.2 + 0.75 * ((index + 1) / totalObjects), `Cargando objetos (${index + 1}/${totalObjects})`);
			}
			return;
		}

		if (lastObj) {
			tintSpawn(this.playerConfigManager,lastObj);
			if (typeof data.rimGroupId === "string") {
				lastObj.userData.rimGroupId = data.rimGroupId;
				this.rimSystem?.track(lastObj);
			}
			if (data.authorId) {
				lastObj.userData.authorId = data.authorId;
			}
			if (data.customName) {
				lastObj.userData.customName = data.customName;
			}
			if (data.parentId) {
				lastObj.userData.parentId = data.parentId;
			}
			if (data.order !== undefined) {
				lastObj.userData.order = data.order;
			}
		}

		if (data.opacity !== undefined && lastObj) {
			lastObj.userData.opacity = data.opacity;
			applySavedOpacity(lastObj, data.opacity);
		}

		const savedUuid = typeof data.uuid === "string" && data.uuid.trim().length > 0 ? data.uuid : null;
		if (savedUuid && !usedObjectUuids.has(savedUuid)) {
			lastObj.userData.uuid = savedUuid;
		}
		if (!savedUuid || usedObjectUuids.has(savedUuid)) {
			if (savedUuid) console.warn(`[loadMap] Duplicate object uuid=${savedUuid} type=${data.type || "unknown"}; generated a new uuid`);
			lastObj.userData.uuid = THREE.MathUtils.generateUUID();
		}
		lastObj.userData.originalUUID = lastObj.userData.uuid;
		usedObjectUuids.add(lastObj.userData.uuid);
		if (data.type === "spawn_point" && this.gameMode === "play") lastObj.visible = lastObj.userData.logicProperties?.spawnMode !== "portal" && !!lastObj.userData.logicProperties?.showSpawn;
		if (data.type === RANDOM_AREA && this.gameMode === "play") lastObj.visible = !!lastObj.userData.logicProperties?.showArea;

		if (data.invisible) {
			lastObj.userData.invisible = true;
			lastObj.visible = false;
		}

		if (lastObj && lastObj.userData.isLadder && this.character) {
			this.character.ladders.push(lastObj);

			if (lastObj.bounds) {
				lastObj.updateMatrixWorld(true);
				if (lastObj.bounds.isEmpty()) {
					lastObj.bounds.setFromObject(lastObj);
					lastObj.userData.boundsInitialized = true;
				}
			}
		}

		if (onProgress && measurable && ((index + 1) % progressStep === 0 || index + 1 === totalObjects)) {
			reportProgress(0.2 + 0.75 * ((index + 1) / totalObjects), `Cargando objetos (${index + 1}/${totalObjects})`);
		}
	});
	this.editableMapObjects = this.sceneManager.scene.children.filter((obj: any) => obj.userData?.isEditableMapObject);
	// Wait until every saved sensor has its final UUID, regardless of object order.
	for (const road of this.editableMapObjects.filter((obj: any) => obj.userData.isRoadTrack)) {
		road.game = this;
		syncRoadCheckpoints(road);
	}

	if (this.editorGroupManager && this.gameMode === "editor") {
		const groups = this.editorHierarchy?.getAllNodes().filter((n: any) => n.isGroup) || [];
		groups.forEach((g: any) => {
			this.editorGroupManager.getOrCreatePivotProxy(g.id);
		});
		if (this.editorGroupManager.isCouplingMode()) {
			this.editorGroupManager.updateCouplingVisuals((id: string) => {
				return this.sceneManager.scene.children.find((c: any) => c.userData && c.userData.uuid === id) || null;
			});
		}
	}

	if (this.prefabManager) {
		this.prefabManager.restoreInstancesFromHierarchy();
	}

	if (this.editorExplorer) {
		this.editorExplorer.renderTree();
	}

	this.roomDay?.mapLoaded(replaceDay);
	this.checkpointSystem?.sync();

	// Roles load before gameConfig and map objects: resolve the role camera once everything exists
	// (camera profiles and, for fixed profiles, the placed logic camera).
	this.playerConfigManager?.refreshRoleCamera?.();

	this.sceneManager.mapZones?.mapLoaded?.();
	reportProgress(measurable ? 1 : null, "Mapa listo");
	console.log("Map Loaded:", jsonData.objects.length, "objects");
}

export function useCurrentItem(this: any, isRightClickOrItem: any = false) {
	if (this.checkpointSystem?.recovery?.active) return;
	if (this.vehicleSystem?.isDriver) return;
	const profile = this.playerConfigManager?.getCurrentProfile?.();
	if (profile?.disableInteraction) return;

	const item = this.inventoryManager.getCurrentItem();
	if (!item) return;

	const isRightClick = typeof isRightClickOrItem === "boolean" ? isRightClickOrItem : false;

	let origin = new THREE.Vector3();
	let direction = new THREE.Vector3();

	if (this.character) {
		origin = this.character.getPosition();
		origin.y += 1.5;

		this.sceneManager.camera.getWorldDirection(direction);
	}

	if (item.type === "movement_controller" && this.placementManager) {
		const raycaster = new THREE.Raycaster();
		raycaster.setFromCamera(this.placementManager.getPointerNDC ? this.placementManager.getPointerNDC() : new THREE.Vector2(0, 0), this.sceneManager.camera);
		const intersects = raycaster.intersectObjects(this.sceneManager.scene.children, true);

		const findEditableTarget = (intersects: any[]) => {
			for (const h of intersects) {
				let curr = h.object;
				while (curr) {
					if (curr.userData && curr.userData.isEditableMapObject) {
						return curr;
					}
					curr = curr.parent;
				}
			}
			return null;
		};

		const targetObj = findEditableTarget(intersects);

		if (targetObj) {
			if (!targetObj.userData.logicProperties) targetObj.userData.logicProperties = {};

			const hasMovement = targetObj.userData.logicProperties.waypoints ||
				(Array.isArray(targetObj.userData.logicProperties.sequences) && targetObj.userData.logicProperties.sequences.length > 0);

			if (!hasMovement) {
				const moverDefaults = item.logicProperties || {};
				const defaultSeq = (Array.isArray(moverDefaults.sequences) && moverDefaults.sequences[0]) || moverDefaults;
				targetObj.userData.logicProperties.sequences = [{
					name: "Secuencia Principal",
					waypoints: [],
					speed: defaultSeq.speed || 2.0,
					loop: defaultSeq.loop !== false,
					active: defaultSeq.active !== false,
					triggerType: "none"
				}];

				alert("Controlador de movimiento aplicado a: " + (targetObj.userData.name || targetObj.userData.mapObjectType || "Objeto"));
				if (this.placementManager && this.placementManager.ghostLabelSprite) {
					this.placementManager.updateLabelSprite(this.placementManager.ghostLabelSprite, "Aplicado!", "#00FF00");
				}
			} else {
				alert("Este objeto ya tiene controlador de movimiento.");
				if (this.placementManager && this.placementManager.ghostLabelSprite) {
					this.placementManager.updateLabelSprite(this.placementManager.ghostLabelSprite, "Aplicado!", "#00FF00");
				}
			}

			return;
		}
	}

	if (item.type === "damage_controller" && this.placementManager) {
		const raycaster = new THREE.Raycaster();
		raycaster.setFromCamera(this.placementManager.getPointerNDC ? this.placementManager.getPointerNDC() : new THREE.Vector2(0, 0), this.sceneManager.camera);
		const intersects = raycaster.intersectObjects(this.sceneManager.scene.children, true);

		const findEditableTarget = (intersects: any[]) => {
			for (const h of intersects) {
				let curr = h.object;
				while (curr) {
					if (curr.userData && curr.userData.isEditableMapObject) {
						return curr;
					}
					curr = curr.parent;
				}
			}
			return null;
		};

		const targetObj = findEditableTarget(intersects);

		if (targetObj) {
			if (!targetObj.userData.logicProperties) targetObj.userData.logicProperties = {};
			const logicProps = targetObj.userData.logicProperties;

			if (!logicProps.enableDamage) {
				const dmgDefaults = item.logicProperties || {};
				logicProps.name = targetObj.userData.name || targetObj.userData.mapObjectType;
				logicProps.enableDamage = true;
				logicProps.damage = dmgDefaults.damage !== undefined ? dmgDefaults.damage : 10;
				logicProps.instantKill = !!dmgDefaults.instantKill;
				logicProps.percentDamage = dmgDefaults.percentDamage !== undefined ? dmgDefaults.percentDamage : 0;
				logicProps.maxDamage = dmgDefaults.maxDamage !== undefined ? dmgDefaults.maxDamage : 100;
				logicProps.enableDamageStopLimit = !!dmgDefaults.enableDamageStopLimit;
				logicProps.damageStopLimit = dmgDefaults.damageStopLimit !== undefined ? dmgDefaults.damageStopLimit : 100;
				logicProps.damageCooldown = dmgDefaults.damageCooldown !== undefined ? dmgDefaults.damageCooldown : 1.0;
				logicProps.accumulatedDamage = dmgDefaults.accumulatedDamage !== undefined ? dmgDefaults.accumulatedDamage : 0;
				logicProps.enableKnockback = !!dmgDefaults.enableKnockback;
				logicProps.knockbackForce = dmgDefaults.knockbackForce !== undefined ? dmgDefaults.knockbackForce : 15;
				logicProps.knockbackDirection = dmgDefaults.knockbackDirection || "automatic";

				alert("Controlador de Daño aplicado a: " + (targetObj.userData.name || targetObj.userData.mapObjectType || "Objeto"));
				if (this.placementManager && this.placementManager.ghostLabelSprite) {
					this.placementManager.updateLabelSprite(this.placementManager.ghostLabelSprite, "Aplicado!", "#00FF00");
				}
			} else {
				alert("Este objeto ya tiene controlador de daño.");
				if (this.placementManager && this.placementManager.ghostLabelSprite) {
					this.placementManager.updateLabelSprite(this.placementManager.ghostLabelSprite, "Aplicado!", "#00FF00");
				}
			}

			return;
		}
	}

	const context = {
		scene: this.sceneManager.scene,
		world: this.world,
		game: this,
		placementManager: this.placementManager,
		platforms: this.platforms,
		farmingZones: this.farmingZones,
		itemDropManager: this.itemDropManager,
		rotationIndex: this.placementRotationIndex,
		origin: origin,
		direction: direction,
		camera: this.sceneManager.camera,
		networkManager: this.networkManager,
		particleSystem: this.character ? this.character.particleSystem : null,
		character: this.character,
		registerProjectile: (proj: any) => {
			this.projectiles.push(proj);
		},
		isRightClick: isRightClick
	};

	let projectileRegistered = false;
	context.registerProjectile = (proj) => {
		projectileRegistered = true;
		this.projectiles.push(proj);
	};

	const consumed = item.use(context);

	const isOffensiveItem = item.type === "weapon" ||
		(this.GunItemClass && item instanceof this.GunItemClass) ||
		(this.PelotaItemClass && item instanceof this.PelotaItemClass) ||
		item.projectileType !== undefined;

	if (isOffensiveItem && (consumed || projectileRegistered)) {
		if (this.character && typeof this.character.cancelProtectionOnAttack === "function") {
			this.character.cancelProtectionOnAttack();
		}
	}

	// Shooting must never rebroadcast the last placed object as a new edit.
	if (isOffensiveItem) return;
	if (consumed) {
		const newObject = this.sceneManager.scene.children[this.sceneManager.scene.children.length - 1];
		if (newObject && newObject.userData?.isEditableMapObject) {
			tintSpawn(this.playerConfigManager,newObject);
			if (!this.editableMapObjects) this.editableMapObjects = [];
			if (!this.editableMapObjects.includes(newObject)) {
				this.editableMapObjects.push(newObject);
			}

			// Corrección 2: Registro jerárquico automático en la creación real de objetos
			if (this.editorHierarchy && newObject.userData.uuid) {
				this.editorHierarchy.addNode({
					id: newObject.userData.uuid,
					name: newObject.userData.customName || newObject.userData.mapObjectType || "Objeto",
					type: newObject.userData.mapObjectType || "object",
					parentId: newObject.userData.parentId || null,
					order: this.editorHierarchy.getChildren(newObject.userData.parentId || null).length,
					isGroup: false,
					customName: newObject.userData.customName,
				});
			}

			if (this.editorGroupManager?.isCouplingMode()) {
				this.editorGroupManager.updateCouplingVisuals((id: string) => {
					return this.sceneManager.scene.children.find((c: any) => c.userData && c.userData.uuid === id) || null;
				});
			}

			if (this.editorExplorer) {
				this.editorExplorer.renderTree();
			}
		}
	}

	if (consumed && this.constructionMenu) {
		this.constructionMenu.refreshLogicList();
	}

	if (consumed && this.gameMode === "editor" && !this._isApplyingRemoteEdit) {
		const placed = this.sceneManager.scene.children[this.sceneManager.scene.children.length - 1];
		if (placed?.userData?.isEditableMapObject && placed.userData.mapObjectType === item.type) recordCreated(this, placed);
	}

	if (consumed && this.character) {
		if (item.type === "ladder") {
			const newObject = this.sceneManager.scene.children[this.sceneManager.scene.children.length - 1];
			if (newObject && newObject.userData.isLadder && typeof newObject.updateMatrixWorld === "function") {
				this.character.ladders.push(newObject);
				console.log("Registered new ladder. Total:", this.character.ladders.length);

				if (newObject.bounds) {
					newObject.updateMatrixWorld(true);
					if (newObject.bounds.isEmpty()) {
						newObject.bounds.setFromObject(newObject);
						newObject.bounds.expandByScalar(0.5);
					}
				}
			}
		}
	}

	if (consumed && this.gameMode === "editor" && !this._isApplyingRemoteEdit
		&& this.networkManager && this.networkManager.collaborativeMode) {

		const children = this.sceneManager.scene.children;
		for (let i = children.length - 1; i >= 0; i--) {
			const obj = children[i];
			if (obj.userData && obj.userData.isEditableMapObject) {
				const data = {
					type: obj.userData.mapObjectType,
					color: obj.userData.color,
					originalScale: obj.userData.originalScale,
					pos: { x: obj.position.x, y: obj.position.y, z: obj.position.z },
					rot: { x: obj.rotation.x, y: obj.rotation.y, z: obj.rotation.z },
					texturePath: obj.userData.texturePath,
					textureAssetId: obj.userData.textureAssetId,
					textureSettings: obj.userData.textureSettings,
					logicProperties: obj.userData.logicProperties,
					uuid: obj.userData.uuid,
					invisible: obj.userData.invisible,
					rimGroupId: obj.userData.rimGroupId,
					opacity: obj.userData.opacity,
					authorId: this.networkManager.playerId || "local"
				};
				obj.userData.authorId = data.authorId;
				this.networkManager.sendEditorPlace(data);
				break;
			}
		}
	}
}

/** `isNew`: the id was just created, so there is no earlier version to look for in the whole scene. */
export function _loadSingleMapObject(this: any, data: any, isNew = false) {
	if (!data || !data.type || data.type === "group_pivot") return;

	if (data.uuid && !isNew) {
		this.deleteObjectByUuid(data.uuid, true);
	}

	const tempItem = new MapObjectItem(
		"collab_" + Math.random(),
		data.customName || data.type || "Collab Obj",
		data.type,
		"",
		data.color,
		data.originalScale,
		data.texturePath || null,
		data.textureAssetId || null,
		data.textureSettings || null
	);
	if (data.logicProperties) {
		const cleanProps = data.type === "viper_actor" ? structuredClone(data.logicProperties) : { ...data.logicProperties };
		delete cleanProps._lastDamageTime;
		delete cleanProps._isInside;
		if (cleanProps.accumulatedDamage !== undefined) {
			cleanProps.accumulatedDamage = 0;
		}
		tempItem.logicProperties = cleanProps;
	}
	if (data.opacity !== undefined) tempItem.opacity = data.opacity;

	tempItem.spawnObjectFromData(this.sceneManager.scene, this.world, data.pos, data.rot);
	this.editorVisualAidsDirty = true;

	const lastObj = this.sceneManager.scene.children[this.sceneManager.scene.children.length - 1];

	if (lastObj) {
		tintSpawn(this.playerConfigManager,lastObj);
		if (!this.editableMapObjects) this.editableMapObjects = [];
		if (!this.editableMapObjects.includes(lastObj)) {
			this.editableMapObjects.push(lastObj);
		}
		if (typeof data.rimGroupId === "string") {
			lastObj.userData.rimGroupId = data.rimGroupId;
			this.rimSystem?.track(lastObj);
		}
		if (data.authorId) {
			lastObj.userData.authorId = data.authorId;
		}
	}

	if (data.opacity !== undefined && lastObj) {
		lastObj.userData.opacity = data.opacity;
		applySavedOpacity(lastObj, data.opacity);
	}
	if (data.uuid && lastObj) {
		lastObj.userData.uuid = data.uuid;
		if (data.invisible) {
			lastObj.userData.invisible = true;
			lastObj.visible = false;
		}
	}
	if (lastObj) {
		if (data.customName) lastObj.userData.customName = data.customName;
		if (data.parentId) lastObj.userData.parentId = data.parentId;
		if (data.order !== undefined) lastObj.userData.order = data.order;

		if (this.editorHierarchy && data.uuid) {
			const existing = this.editorHierarchy.getNode(data.uuid);
			if (!existing) {
				this.editorHierarchy.addNode({
					id: data.uuid,
					name: data.customName || data.type || "Collab Obj",
					type: data.type,
					parentId: data.parentId || null,
					order: data.order || 0,
					isGroup: false,
					customName: data.customName,
				});
			} else {
				if (data.parentId !== undefined && existing.parentId !== data.parentId) {
					try { this.editorHierarchy.reparent(data.uuid, data.parentId, data.order); } catch (_) {}
				}
			}
		}
		if (lastObj.userData.isRoadTrack) {
			lastObj.game = this;
			syncRoadCheckpoints(lastObj);
		}
		if (this.editorExplorer) {
			this.editorExplorer.renderTree();
		}
	}
}

export function deleteObjectByUuid(this: any, uuid: string, replacing = false) {
	if (!uuid) return;
	const scene = this.sceneManager?.scene;
	if (!scene) return;
	let obj = scene.children.find((c: any) => c.userData?.uuid === uuid);
	if (!obj) {
		scene.traverse((child: any) => {
			if (!obj && child.userData?.uuid === uuid) obj = child;
		});
	}
	if (!obj) return;
	clearMapBorder(obj);
	if (obj.userData.isRoadTrack && typeof obj.dispose === "function") {
		if (!replacing) removeRoadPoints(this, uuid);
		obj.dispose();
	} else if (obj.userData.rigidBody) {
		try { this.world.removeRigidBody(obj.userData.rigidBody); } catch (e) { }
	}
	obj.parent?.remove(obj);
	releaseGeometry(obj);
	if (this.editableMapObjects) {
		this.editableMapObjects = this.editableMapObjects.filter((o: any) => o.userData?.uuid !== uuid);
	}
	if (this.objectInspector && this.objectInspector.selectedObject === obj) {
		this.objectInspector.hide();
	}
	if (this.editorHierarchy) {
		this.editorHierarchy.removeNode(uuid, false);
	}
	if (this.editorGroupManager) {
		this.editorGroupManager.removeGroupProxy(uuid);
		if (this.editorGroupManager.isCouplingMode()) {
			this.editorGroupManager.updateCouplingVisuals((id: string) => {
				return this.sceneManager.scene.children.find((c: any) => c.userData && c.userData.uuid === id) || null;
			});
		}
	}
	if (this.editorExplorer) {
		this.editorExplorer.renderTree();
	}
	console.log(`[Collab] Removed object ${uuid}`);
}

export function broadcastObjectUpdate(this: any, obj: any) {
	tintSpawn(this.playerConfigManager,obj);
	if (!obj || !obj.userData || !obj.userData.isEditableMapObject || obj.userData.isEditorGroupPivot) return;
	this.objectEdits?.touched(obj);
	if (this.gameMode !== "editor" || !this.networkManager) return;

	const node = this.editorHierarchy?.getNode(obj.userData.uuid);
	const data = {
		type: obj.userData.mapObjectType,
		color: obj.userData.color,
		originalScale: obj.userData.originalScale,
		pos: { x: obj.position.x, y: obj.position.y, z: obj.position.z },
		rot: { x: obj.rotation.x, y: obj.rotation.y, z: obj.rotation.z },
		texturePath: obj.userData.texturePath,
		textureAssetId: obj.userData.textureAssetId,
		textureSettings: obj.userData.textureSettings,
		logicProperties: obj.userData.logicProperties,
		uuid: obj.userData.uuid,
		invisible: obj.userData.invisible,
		rimGroupId: obj.userData.rimGroupId,
		opacity: obj.userData.opacity,
		authorId: obj.userData.authorId || this.networkManager.playerId || "local",
		customName: obj.userData.customName || "",
		parentId: node ? node.parentId : obj.userData.parentId || null,
		order: node ? node.order : obj.userData.order || 0,
	};

	this.networkManager.sendEditorPlace(data);
}

export function setObjectBodyType(this: any, object: any, type: any) {
	if (!object || !object.userData.rigidBody) return;

	const currentType = object.userData.rigidBody.bodyType();
	if (type === "kinematic" && currentType === RAPIER.RigidBodyType.KinematicPositionBased) return;
	if (type === "fixed" && currentType === RAPIER.RigidBodyType.Fixed) return;

	if (type === "kinematic") {
		object.userData.rigidBody.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased);
		console.log("Output converted to Kinematic:", object.userData.mapObjectType);
	} else {
		object.userData.rigidBody.setBodyType(RAPIER.RigidBodyType.Fixed);
		console.log("Output converted to Fixed:", object.userData.mapObjectType);
	}
}

/** Whether the player or a character stands where a door closes. */
export function someoneIn(this: any, door: any): boolean {
	const feet = this.character?.getPosition?.();
	return (!!feet && inDoorway(door, feet)) || !!this.actorSystem?.positions().some((at: THREE.Vector3) => inDoorway(door, at));
}

export function updateButtonInteraction(this: any, dt: number) {
	const promptEl = document.getElementById("button-interaction-prompt") as HTMLElement | null;
	const progressCircle = document.getElementById("btn-progress-circle") as HTMLElement | null;

	if (!promptEl || !progressCircle) return;

	promptEl.style.display = "none";
    const fuelCaption = document.getElementById('fuel-interaction-caption');
    if (fuelCaption) fuelCaption.style.display = 'none';
	// Flying around, nobody is next to anything.
	if (["view", "studio", "observer"].includes(this.interaction?.state)) return;
    if (this.fuelZoneSystem?.interaction.renderPrompt(promptEl, progressCircle)) return;

	const charPos = this.character ? this.character.getPosition() : null;
	if (!charPos) return;

	let nearest = null;
	let minDistSq = 9.0;

	this.sceneManager.scene.children.forEach((obj: any) => {
		if (obj.userData.mapObjectType === "interaction_button" || obj.userData.mapObjectType === "gravity_sphere" || obj.userData.mapObjectType === "camera_panel" || obj.userData.mapObjectType === "motorbike" || doorOf(obj)) {
			const props = obj.userData.logicProperties;
			if (!props) return;
			if (obj.userData.mapObjectType === "motorbike" && (this.vehicleSystem?.mounted || (obj.userData.vehicleDriver && obj.userData.vehiclePassenger))) return;
			if (props && props.oneShot && props.triggered) return;

			const dSq = obj.position.distanceToSquared(charPos);
			if (dSq < minDistSq) {
				minDistSq = dSq;
				nearest = obj;
			}
		}
	});

	if (nearest) {
		promptEl.style.display = "flex";

		const btnPos = nearest.position.clone();
		if (nearest.userData.mapObjectType === "motorbike") {
			btnPos.add(new THREE.Vector3(0, Math.max(0.7, (nearest.userData.originalScale?.y || 1.25) * 0.65), 0).applyQuaternion(nearest.quaternion));
		} else btnPos.y += 0.5;
		btnPos.project(this.sceneManager.camera);

		const rect = this.sceneManager.renderer.domElement.getBoundingClientRect();
		const x = rect.left + (btnPos.x * 0.5 + 0.5) * rect.width;
		const y = rect.top + (-(btnPos.y * 0.5) + 0.5) * rect.height;

		if (btnPos.z < 1) {
			promptEl.style.left = `${x}px`;
			promptEl.style.top = `${y}px`;
		} else {
			promptEl.style.display = "none";
		}

		const props = nearest.userData.logicProperties;
		const holdTime = props.holdTime || 0;

		if (typeof props._currentHoldTime === "undefined") props._currentHoldTime = 0;

		const circumference = 163;

		if (progressCircle.style.display === "none") progressCircle.style.display = "";
		const bgCircle = document.getElementById("btn-bg-circle");
		if (bgCircle) {
			(bgCircle as HTMLElement).style.fill = "";
			(bgCircle as HTMLElement).style.stroke = "";
		}

		if (props.pulsationMode) {
			promptEl.classList.add("interaction-pulsation-mode");
		} else {
			promptEl.classList.remove("interaction-pulsation-mode");
		}

		if (this.isFKeyDown) {
			promptEl.classList.add("active");
		} else {
			promptEl.classList.remove("active");
		}

		if (props.pulsationMode) {
			// Visual handled by CSS
		} else {
			if (holdTime > 0) {
				if (this.isFKeyDown) {
					props._currentHoldTime += dt;

					const ratio = Math.min(props._currentHoldTime / holdTime, 1.0);
					const offset = circumference - (ratio * circumference);
					(progressCircle as unknown as SVGElement).style.strokeDashoffset = String(offset);

					if (props._currentHoldTime >= holdTime) {
						if (nearest.userData.mapObjectType === "motorbike") {
							this.vehicleSystem?.interact?.();
						} else if (nearest.userData.mapObjectType === "gravity_sphere") {
							this.triggerGravitySphere(nearest);
						} else if (nearest.userData.mapObjectType === "camera_panel") {
							this.logicCameraSystem?.showCameraPanel?.(nearest);
						} else {
							this.triggerButton(nearest);
						}
						props._currentHoldTime = 0;
						(progressCircle as unknown as SVGElement).style.strokeDashoffset = String(circumference);
						this.isFKeyDown = false;
					}
				} else {
					props._currentHoldTime = 0;
					(progressCircle as unknown as SVGElement).style.strokeDashoffset = String(circumference);
				}
			} else {
				(progressCircle as unknown as SVGElement).style.strokeDashoffset = String(circumference);
			}
		}
	}
}

export function emitSignal(this: any, signalId: string) {
	if (this.roomDay?.input(signalId)) return;
	if (!this.roomDay?.linked) placeInEditor(this,signalId);
	console.log("Emitting Signal:", signalId);
	let isRaceSignal = false;
	this.sceneManager?.scene?.traverse?.((object: any) => {
		if (object.userData?.uuid === signalId && object.userData?.logicProperties?.race) isRaceSignal = true;
	});
	if (!isRaceSignal) this.observerCamera?.onRaceEvent?.("trigger");

	if (signalId === "kill_player" || signalId === "trap_kill") {
		if (this.deathManager && this.character && !this.character.isDead) {
			this.deathManager.handleDeath({ cause: "logic", details: "Eliminado por señal lógica" });
		}
	} else if (signalId === "checkpoint" || signalId === "set_checkpoint") {
		if (this.deathManager && this.character) {
			this.deathManager.setCheckpoint(this.character.getPosition());
		}
	}

	// Death experience phases can wait for map signals.
	this.deathManager?.onLogicSignal?.(signalId);
	this.actorSystem?.onSignal(signalId);
	// The Viper Motion HUD presents signals; it never acts on them.
	this.motionHud?.onLogicSignal(signalId);
	worldMotionFeed.onLogicSignal(signalId);

	if (this.sceneManager && this.sceneManager.scene) {
		this.sceneManager.scene.traverse((obj: any) => {
			if (this.roomDay?.manages(obj.userData.uuid)) return;
			if (obj.userData.logicProperties && obj.userData.logicProperties.sequences) {
				obj.userData.logicProperties.sequences.forEach((seq: any) => {
					const signalMatches = (targetId: any, targetIds: any) => {
						if (targetIds && Array.isArray(targetIds)) {
							return targetIds.some((s) => {
								if (typeof s === "object") {
									return s.id === signalId || s.name === signalId;
								}
								return s === signalId;
							});
						}
						return targetId === signalId;
					};

					if (seq.triggerType === "signal") {
						const match = signalMatches(seq.triggerSignal, seq.triggerSignals);

						if (match && seq.relative) {
							startRelativeSequence(obj, seq);
							this.setObjectBodyType(obj, "kinematic");
						} else if (match) {
							seq.active = true;
							seq.currentState = { wpIndex: 0, moveAlpha: 0, waiting: false, waitTimer: 0, segmentStart: obj.position.clone() };
							console.log(`Sequence '${seq.name}' activated on`, obj.userData.name);

							this.setObjectBodyType(obj, "kinematic");
						}
					}

					if (seq.active && seq.currentState) {
						const currentIdx = seq.currentState.wpIndex;
						if (seq.waypoints && seq.waypoints.length > currentIdx) {
							const step = seq.waypoints[currentIdx];
							if (step.type === "wait_signal") {
								const match = signalMatches(step.signalId, step.signalIds);
								if (match) {
									seq.currentState.signalReceived = true;
									console.log(`Signal received for step ${currentIdx} in sequence '${seq.name}'`);
								}
							}
						}
					}
				});
			}

			if (obj.userData.logicProperties && obj.userData.logicProperties.targetUuid === signalId) {
				if (obj.userData.logicProperties.sequences && obj.userData.logicProperties.sequences.length > 0) {
					const seq = obj.userData.logicProperties.sequences[0];
					seq.active = !seq.active;
				} else if (obj.userData.logicProperties.active !== undefined) {
					obj.userData.logicProperties.active = !obj.userData.logicProperties.active;
				}
			}

			if (obj.userData.logicProperties && obj.userData.logicProperties.triggerButtonUuid === signalId) {
				if (obj.userData.logicProperties.sequences && obj.userData.logicProperties.sequences.length > 0) {
					const seq = obj.userData.logicProperties.sequences[0];
					seq.active = !seq.active;
				} else if (obj.userData.logicProperties.active !== undefined) {
					obj.userData.logicProperties.active = !obj.userData.logicProperties.active;
				}
			}
		});
	}
}

const completedSessions = new WeakSet<object>();

function completeFromLocalTrigger(game: any, object: THREE.Object3D) {
	if (completedSessions.has(game) || game.gameMode !== "play" ||
		!game.character?.rigidBody || game.character.isDead ||
		document.documentElement?.dataset.routeLoading === "true") return;

	const data = game.activePlatformMap?.currentVersion?.data;
	const { uuid, mapObjectType } = object.userData;
	if (typeof uuid !== "string" || !uuid.trim() ||
		(mapObjectType !== "interaction_button" && mapObjectType !== "interactive_collision")) return;
	if (!Array.isArray(data?.objects) || !data.objects.some((entry: any) => entry?.uuid === uuid && entry.type === mapObjectType)) return;
	if (!Array.isArray(data.gameConfig?.sequences) ||
		!data.gameConfig.sequences.some((block: any) => block?.type === "end_game" && block.triggerObjectId === uuid)) return;

	completedSessions.add(game);
	game.showToast?.("¡Experiencia completada!", "success");
}

export function triggerButton(this: any, buttonObj: any) {
	console.log("Button Triggered!", buttonObj.userData.uuid);

	if (buttonObj.children) {
		const btnMesh = buttonObj.children.find((c: any) => c.userData.isButtonMesh);
		if (btnMesh) {
			const originalY = 0.05;
			btnMesh.position.y = 0.02;
			setTimeout(() => {
				btnMesh.position.y = originalY;
			}, 200);
		}
	}

	const props = buttonObj.userData.logicProperties;
	if (props.oneShot) props.triggered = true;

	this.actorSystem?.shareTrigger(buttonObj.userData.uuid);
	this.emitSignal(buttonObj.userData.uuid);
	completeFromLocalTrigger(this, buttonObj);
}

export function updateCollisionLogic(this: any, dt: number) {
	this.checkpointSystem?.update(dt);
	if (!this.character || this.checkpointSystem?.recovery?.suppressHits) return;
	const charPos = this.character.getPosition();
	const charBox = new THREE.Box3().setFromCenterAndSize(
		charPos.clone().add(new THREE.Vector3(0, 0.82, 0)),
		new THREE.Vector3(0.8, 1.85, 0.8)
	);

	this.sceneManager.scene.children.forEach((obj: any) => {
		if (obj.userData.mapObjectType === "interactive_collision") {
			const props = obj.userData.logicProperties;

			if (obj.userData.rigidBody) {
				const isSensor = (props.isTraversable === true);
				const n = obj.userData.rigidBody.numColliders();
				for (let i = 0; i < n; i++) {
					const col = obj.userData.rigidBody.collider(i);
					if (col.isSensor() !== isSensor) {
						col.setSensor(isSensor);
						console.log(`[Physics] Updated collider ${i} for ${obj.userData.uuid} to sensor: ${isSensor}`);
					}
				}
			}

			const objBox = new THREE.Box3().setFromObject(obj);
			const intersects = charBox.intersectsBox(objBox);

			if (props._isInside === undefined) props._isInside = false;

			if (intersects && !props._isInside) {
				props._isInside = true;

				// Checkpoint registration
				if (props.isCheckpoint || props.action === "checkpoint") {
					if (this.deathManager) {
						const cpPos = obj.position.clone();
						cpPos.y += 0.5;
						this.deathManager.setCheckpoint(cpPos);
					}
				}

				// Trap / logic death
				if (props.killPlayer || props.isTrap || props.action === "kill_player") {
					if (this.deathManager && this.character && !this.character.isDead) {
						this.deathManager.handleDeath({
							cause: "logic",
							details: props.trapMessage || "Eliminado por trampa",
						});
					}
				}

				if (props.triggerOnEnter || props.triggerOnTouch || this.roomDay?.listens(obj.userData.uuid)) {
					this.raceRuntime?.enterZone(obj);
					console.log("Interactive Collision Triggered:", obj.userData.uuid);
					this.actorSystem?.shareTrigger(obj.userData.uuid);
					this.emitSignal(obj.userData.uuid);
					completeFromLocalTrigger(this, obj);
				}
			} else if (!intersects && props._isInside) {
				props._isInside = false;
				if (this.roomDay?.listens(obj.userData.uuid + ":exit")) this.emitSignal(obj.userData.uuid + ":exit");
			}

			// Camera zones track the local player's overlap independently of signal/checkpoint state.
			// This also handles changing from editor to gameplay while already standing inside a zone.
			if (props.cameraZone) {
				if (intersects && this.gameMode !== "editor" && !obj.userData._cameraZoneInside) {
					obj.userData._cameraZoneInside = true;
					this.logicCameraSystem?.enterCameraZone?.(obj);
				} else if ((!intersects || this.gameMode === "editor") && obj.userData._cameraZoneInside) {
					obj.userData._cameraZoneInside = false;
					this.logicCameraSystem?.exitCameraZone?.(obj);
				}
			}

			if (intersects && (props.killPlayer || props.isTrap || props.action === "kill_player")) {
				if (this.deathManager && this.character && !this.character.isDead) {
					this.deathManager.handleDeath({
						cause: "logic",
						details: props.trapMessage || "Eliminado por trampa",
					});
				}
			}
		}

		// Damage Controller logic for ANY object that has enableDamage
		if (obj.userData && obj.userData.logicProperties && obj.userData.logicProperties.enableDamage === true) {
			const props = obj.userData.logicProperties;
			const objBox = new THREE.Box3().setFromObject(obj);
			const intersects = charBox.intersectsBox(objBox);

			if (intersects && this.character && !this.character.isDead) {
				const now = this.clock ? this.clock.getElapsedTime() : performance.now() / 1000;
				if (props._lastDamageTime === undefined) props._lastDamageTime = 0;

				if (props._lastDamageTime === 0 || now - props._lastDamageTime >= (props.damageCooldown ?? 1.0)) {
					// Check if we hit the stop limit
					const enableStop = !!props.enableDamageStopLimit;
					const damageStopLimit = Number(props.damageStopLimit ?? 100);
					const accumulatedDamage = Number(props.accumulatedDamage ?? 0);

					if (!enableStop || accumulatedDamage < damageStopLimit) {
						const finalDamage = getControllerDamage(props, this.character.maxHealth);

						if (finalDamage > 0) {
							// Apply damage to player
							this.character.takeDamage(finalDamage);
							props._lastDamageTime = now;

							// Spawn floating text
							if (this.floatingTextManager) {
								const hitPosVec = this.character.getPosition().clone().add(new THREE.Vector3(0, 1.5, 0));
								this.floatingTextManager.spawnText(`-${finalDamage}`, hitPosVec, "#FF3333", 2.0);
							}

							// Add to internal accumulator
							props.accumulatedDamage = accumulatedDamage + finalDamage;
							console.log(`[DamageController] Object ${obj.userData.uuid} dealt ${finalDamage} damage. Accumulated: ${props.accumulatedDamage}`);
						}

						// Apply knockback
						if (props.enableKnockback) {
							let knockbackDir = new THREE.Vector3(0, 1, 0); // Default upward
							const kbType = props.knockbackDirection || "automatic";

							if (kbType === "automatic") {
								const charCenter = this.character.getPosition().clone().add(new THREE.Vector3(0, 0.9, 0));
								const localPos = obj.worldToLocal(charCenter.clone());
								const dims = obj.userData.originalScale || { x: 1, y: 1, z: 1 };
								
								// Calculate ratios along local axes to find closest face
								const rx = localPos.x / (dims.x / 2 || 0.5);
								const ry = localPos.y / (dims.y / 2 || 0.5);
								const rz = localPos.z / (dims.z / 2 || 0.5);

								const absX = Math.abs(rx);
								const absY = Math.abs(ry);
								const absZ = Math.abs(rz);

								const localNormal = new THREE.Vector3();
								if (absY >= absX && absY >= absZ) {
									localNormal.set(0, ry > 0 ? 1 : -1, 0);
								} else if (absX >= absY && absX >= absZ) {
									localNormal.set(rx > 0 ? 1 : -1, 0, 0);
								} else {
									localNormal.set(0, 0, rz > 0 ? 1 : -1);
								}
								knockbackDir.copy(localNormal).applyQuaternion(obj.quaternion).normalize();
							} else if (kbType === "upward") {
								const charUp = (typeof this.character.getGravityUpVector === "function") 
									? this.character.getGravityUpVector() 
									: new THREE.Vector3(0, 1, 0);
								knockbackDir.copy(charUp);
							} else if (kbType === "away") {
								const center = new THREE.Vector3();
								objBox.getCenter(center);
								knockbackDir.copy(this.character.getPosition()).sub(center).normalize();
								if (knockbackDir.lengthSq() < 0.001) {
									knockbackDir.set(0, 1, 0);
								}
							} else if (kbType === "backward") {
								const cameraDir = new THREE.Vector3();
								if (this.cameraController && this.cameraController.camera) {
									this.cameraController.camera.getWorldDirection(cameraDir);
								} else {
									cameraDir.set(0, 0, -1);
								}
								knockbackDir.copy(cameraDir).multiplyScalar(-1).normalize();
							}

							const force = knockbackDir.clone().multiplyScalar(props.knockbackForce ?? 15);
							this.character.applyImpulse(force);
							console.log(`[DamageController] Applied knockback force:`, force);
						}
					}
				}
			}
		}
	});
}

export function updateMovementLogic(this: any, dt: number) {
	if (!this.sceneManager || !this.sceneManager.scene) return;

	const applyTransform = (obj: any, position: any, rotation: any, scale: any) => {
		if (!obj.userData.rigidBody) return;

		obj.userData.rigidBody.setNextKinematicTranslation(position);
		obj.position.set(position.x, position.y, position.z);

		const euler = new THREE.Euler(rotation.x, rotation.y, rotation.z, obj.rotation.order || "XYZ");
		const q = new THREE.Quaternion().setFromEuler(euler);
		obj.quaternion.copy(q);
		obj.userData.rigidBody.setNextKinematicRotation(q);

		applyAnimatedObjectScale(obj, scale);
	};

	const applyWaypoint = (obj: any, waypoint: any) => {
		normalizeMovementWaypoint(waypoint, obj);
		const pos = getWaypointPosition(waypoint, obj);
		const rot = getWaypointRotation(waypoint, obj);
		const scale = getWaypointScale(waypoint, obj);
		applyTransform(obj, pos, rot, scale);
	};

	this.sceneManager.scene.children.forEach((obj: any) => {
		if (!obj.userData.logicProperties || placedByArea(obj)) return;

		if (obj.userData.logicProperties.waypoints && !obj.userData.logicProperties.sequences) {
			obj.userData.logicProperties.sequences = [{
				name: "Secuencia Principal",
				waypoints: obj.userData.logicProperties.waypoints,
				loop: obj.userData.logicProperties.loop,
				active: obj.userData.logicProperties.active,
				speed: obj.userData.logicProperties.speed,
				triggerType: "none"
			}];
			delete obj.userData.logicProperties.waypoints;
			delete obj.userData.logicProperties.loop;
			delete obj.userData.logicProperties.active;
			delete obj.userData.logicProperties.speed;
		}

		const sequences = obj.userData.logicProperties.sequences;

		if (sequences && sequences.length > 0) {
			if (this.constructionMenu && this.constructionMenu.logicSystem && this.constructionMenu.logicSystem.editingObject === obj) {
				if (!obj.userData.logicProperties.isPreviewing) return;
			}

			sequences.forEach((seq: any, routeIndex: number) => {
				const sample = this.roomDay?.motion(obj.userData.uuid, routeIndex);
				if (!seq.active && !sample) return;
				if (!seq.waypoints || seq.waypoints.length === 0) return;
				if (seq.relative) {
					this.setObjectBodyType(obj, "kinematic");
					const busy = !!doorOf(obj) && this.someoneIn(obj);
					// Somebody stepped in while it was closing: it opens again.
					if (busy && seq.currentState?.stop === seq.waypoints.length - 1 && !seq.currentState.arrived) startRelativeSequence(obj, seq);
					stepRelativeSequence(obj, seq, dt, (id) => this.emitSignal(id), busy);
					syncDoorBody(obj.userData.rigidBody, obj.userData.logicProperties);
					// At rest it is a wall or a floor like any other.
					if (!sequences.some((other: any) => other.active)) this.setObjectBodyType(obj, "fixed");
					return;
				}
				seq.waypoints.forEach((wp: any) => normalizeMovementWaypoint(wp, obj));

				if (!seq.currentState) {
					seq.currentState = { wpIndex: 0, moveAlpha: 0, waiting: false, waitTimer: 0, segmentStart: obj.position.clone() };
				}
				const state = seq.currentState;

				this.setObjectBodyType(obj, "kinematic");
				if (!obj.userData.rigidBody) return;

				const waypoints = seq.waypoints;
				if (sample) {
					const wp = waypoints[sample.index];
					if (!wp) return;
					const next = waypoints[(sample.index + 1) % waypoints.length];
					const from = wp.x != null ? wp : waypoints.slice(0, sample.index).reverse().find((w: any) => w.x != null);
					if (!from) return;
					if (!sample.alpha || next.x == null) applyWaypoint(obj, from);
					else {
						const a = sample.alpha;
						applyTransform(obj, {
							x: THREE.MathUtils.lerp(from.x, next.x, a),
							y: THREE.MathUtils.lerp(from.y, next.y, a),
							z: THREE.MathUtils.lerp(from.z, next.z, a)
						}, interpolateWaypointRotation(from, next, a, obj), interpolateWaypointScale(from, next, a, obj));
					}
					return;
				}
				const idx = state.wpIndex;
				const nextIdx = (idx + 1) % waypoints.length;

				if (!seq.loop && nextIdx === 0 && idx === waypoints.length - 1) {
					return;
				}

				if (idx >= waypoints.length || !waypoints[idx]) {
					state.wpIndex = 0;
					return;
				}

				const p1 = waypoints[idx];
				const p2 = waypoints[nextIdx];

				if (p1.delay > 0 && !state.waitingCompleted) {
					if (!state.waiting) {
						state.waiting = true;
						state.waitTimer = 0;
					}
					state.waitTimer += dt;
					if (state.waitTimer < p1.delay) {
						applyWaypoint(obj, p1);
						return;
					} else {
						state.waiting = false;
						state.waitingCompleted = true;
					}
				}

				if (p1.type === "wait_signal" && !state.signalReceived) {
					if (p1.x !== undefined) {
						applyWaypoint(obj, p1);
					}
					return;
				}

				const speed = seq.speed || 2.0;

				const startPos = new THREE.Vector3();
				if (p1.x !== undefined) {
					startPos.set(p1.x, p1.y, p1.z);
				} else {
					if (state.segmentStart) {
						startPos.copy(state.segmentStart);
					} else {
						startPos.copy(obj.position);
					}
				}

				const endPos = new THREE.Vector3();
				if (p2.x !== undefined) {
					endPos.set(p2.x, p2.y, p2.z);
				} else {
					endPos.copy(startPos);
				}

				if (p2.teleport) {
					state.wpIndex = nextIdx;
					state.moveAlpha = 0;
					state.waitingCompleted = false;
					state.signalReceived = false;
					state.segmentStart = null;
					if (p2.x !== undefined) {
						applyWaypoint(obj, p2);
					}
					state.segmentStart = obj.position.clone();
					return;
				}

				const dist = startPos.distanceTo(endPos);

				if (dist < 0.05) {
					state.wpIndex = nextIdx;
					state.moveAlpha = 0;
					state.waitingCompleted = false;
					state.signalReceived = false;
					if (p2.x !== undefined) applyWaypoint(obj, p2);
					if (p2.x !== undefined) state.segmentStart = new THREE.Vector3(p2.x, p2.y, p2.z);
					else state.segmentStart = startPos.clone();
					return;
				}

				const duration = dist / speed;
				state.moveAlpha += dt / duration;

				if (state.moveAlpha >= 1.0) {
					state.moveAlpha = 0;
					state.wpIndex = nextIdx;
					state.waitingCompleted = false;
					state.signalReceived = false;

					if (p2.x !== undefined) state.segmentStart = new THREE.Vector3(p2.x, p2.y, p2.z);
					else state.segmentStart = endPos.clone();

					if (p2.x !== undefined) {
						applyWaypoint(obj, p2);
					}
				} else {
					const a = state.moveAlpha;
					const x = THREE.MathUtils.lerp(startPos.x, endPos.x, a);
					const y = THREE.MathUtils.lerp(startPos.y, endPos.y, a);
					const z = THREE.MathUtils.lerp(startPos.z, endPos.z, a);
					const rotation = interpolateWaypointRotation(p1, p2, a, obj);
					const scale = interpolateWaypointScale(p1, p2, a, obj);
					applyTransform(obj, { x, y, z }, rotation, scale);
				}
			});
		}
	});
}

function createKeycapTexture(char: string, isHovered = false): THREE.Texture {
	const canvas = document.createElement("canvas");
	canvas.width = 128;
	canvas.height = 128;
	const ctx = canvas.getContext("2d")!;

	ctx.clearRect(0, 0, 128, 128);

	// Keycap shape
	ctx.fillStyle = isHovered ? "#4a148c" : "#1e1e1e";
	ctx.beginPath();
	if (typeof ctx.roundRect === "function") {
		ctx.roundRect(8, 8, 112, 112, 16);
	} else {
		ctx.rect(8, 8, 112, 112);
	}
	ctx.fill();

	// Border
	ctx.strokeStyle = isHovered ? "#e040fb" : "#555555";
	ctx.lineWidth = 6;
	ctx.stroke();

	// Inner bevel
	ctx.fillStyle = isHovered ? "#6a1b9a" : "#2d2d2d";
	ctx.beginPath();
	if (typeof ctx.roundRect === "function") {
		ctx.roundRect(16, 16, 96, 96, 12);
	} else {
		ctx.rect(16, 16, 96, 96);
	}
	ctx.fill();

	// Text
	ctx.fillStyle = isHovered ? "#ffffff" : "#cccccc";
	ctx.font = char === "SPACE" ? "bold 24px sans-serif" : "bold 56px sans-serif";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
	ctx.shadowBlur = 4;
	ctx.shadowOffsetY = 3;
	ctx.fillText(char, 64, 64);

	const texture = new THREE.CanvasTexture(canvas);
	return texture;
}

function createGravityHelper3D() {
	const helperGroup = new THREE.Group();
	helperGroup.name = "gravityHelper3D";

	const innerRadius = 1.0;
	const outerRadius = 1.4;

	const sectors = [
		{ name: "w", color: 0xff3333, thetaStart: Math.PI / 4, thetaLength: Math.PI / 2, dir: new THREE.Vector3(0, 0, -1.2), key: "W" },
		{ name: "a", color: 0x33ff33, thetaStart: 3 * Math.PI / 4, thetaLength: Math.PI / 2, dir: new THREE.Vector3(-1.2, 0, 0), key: "A" },
		{ name: "s", color: 0x3333ff, thetaStart: 5 * Math.PI / 4, thetaLength: Math.PI / 2, dir: new THREE.Vector3(0, 0, 1.2), key: "S" },
		{ name: "d", color: 0xffff33, thetaStart: -Math.PI / 4, thetaLength: Math.PI / 2, dir: new THREE.Vector3(1.2, 0, 0), key: "D" }
	];

	const materials: Record<string, THREE.MeshBasicMaterial> = {};
	const keycaps: Record<string, THREE.Mesh> = {};

	sectors.forEach(s => {
		// Sector Mesh
		const geom = new THREE.RingGeometry(innerRadius, outerRadius, 32, 1, s.thetaStart, s.thetaLength);
		const mat = new THREE.MeshBasicMaterial({
			color: s.color,
			transparent: true,
			opacity: 0.4,
			side: THREE.DoubleSide
		});
		materials[s.name] = mat;

		const mesh = new THREE.Mesh(geom, mat);
		mesh.rotation.x = -Math.PI / 2;
		helperGroup.add(mesh);

		// Keycap
		const tex = createKeycapTexture(s.key, false);
		const keycapGeo = new THREE.PlaneGeometry(0.35, 0.35);
		const keycapMat = new THREE.MeshBasicMaterial({
			map: tex,
			transparent: true,
			opacity: 0.9,
			side: THREE.DoubleSide
		});
		const keycap = new THREE.Mesh(keycapGeo, keycapMat);
		keycap.position.copy(s.dir);
		keycap.position.y = 0.01;
		keycap.rotation.x = -Math.PI / 2;
		helperGroup.add(keycap);
		keycaps[s.name] = keycap;
	});

	// Space Keycap (floating 1.0 unit above ring/hip height)
	const spaceTex = createKeycapTexture("SPACE", false);
	const spaceGeo = new THREE.PlaneGeometry(0.6, 0.3);
	const spaceMat = new THREE.MeshBasicMaterial({
		map: spaceTex,
		transparent: true,
		opacity: 0.9,
		side: THREE.DoubleSide
	});
	const spaceKeycap = new THREE.Mesh(spaceGeo, spaceMat);
	spaceKeycap.position.set(0, 1.0, 0);
	helperGroup.add(spaceKeycap);
	keycaps["space"] = spaceKeycap;

	return {
		group: helperGroup,
		materials,
		keycaps
	};
}

function disposeGravityHelper(helper: any, scene: THREE.Scene) {
	if (!helper) return;
	scene.remove(helper.group);
	helper.group.traverse((child: any) => {
		if (child.geometry) child.geometry.dispose();
		if (child.material) {
			if (Array.isArray(child.material)) {
				child.material.forEach((m: any) => {
					if (m.map) m.map.dispose();
					m.dispose();
				});
			} else {
				if (child.material.map) child.material.map.dispose();
				child.material.dispose();
			}
		}
	});
}

function getClosestGravityOrientation(dir: THREE.Vector3): string {
	const orientations = ["down", "up", "left", "right", "front", "back"];
	const targetDirs: Record<string, THREE.Vector3> = {
		down: new THREE.Vector3(0, -1, 0),
		up: new THREE.Vector3(0, 1, 0),
		left: new THREE.Vector3(-1, 0, 0),
		right: new THREE.Vector3(1, 0, 0),
		front: new THREE.Vector3(0, 0, -1),
		back: new THREE.Vector3(0, 0, 1)
	};

	let maxDot = -Infinity;
	let closest = "down";

	const normDir = dir.clone().normalize();
	for (const orient of orientations) {
		const dot = normDir.dot(targetDirs[orient]);
		if (dot > maxDot) {
			maxDot = dot;
			closest = orient;
		}
	}
	return closest;
}

export function triggerGravitySphere(this: any, sphereObj: any) {
	if (document.getElementById("gravity-qte-overlay")) return;

	const props = sphereObj.userData.logicProperties;
	if (props.oneShot && props.triggered) return;

	animate(sphereObj.scale, {
		x: [1.3, 1.0],
		y: [1.3, 1.0],
		z: [1.3, 1.0],
		duration: 350,
		easing: 'easeOutBack'
	});

	if (this.inputManager) {
		this.inputManager.enabled = false;
		this.inputManager.reset();
	}

	this.gravityQteActive = true;
	this.gravityInitialPos = this.character.getPosition().clone();
	this.gravitySelectorMode = props.selectorMode || "dynamic";
	this.gravityHelperGroup = createGravityHelper3D();
	this.sceneManager.scene.add(this.gravityHelperGroup.group);

	const overlay = document.createElement("div");
	overlay.id = "gravity-qte-overlay";
	overlay.style.cssText = `
		position: fixed; top: 0; left: 0; width: 100%; height: 100%;
		background: transparent; backdrop-filter: none;
		pointer-events: none; z-index: 99999;
	`;
	document.body.appendChild(overlay);

	const closeOverlay = (onCompleteCallback: () => void = () => { }) => {
		document.removeEventListener("keydown", keydownHandler);
		document.removeEventListener("mousedown", mousedownHandler);
		overlay.remove();

		if (this.gravityHelperGroup) {
			disposeGravityHelper(this.gravityHelperGroup, this.sceneManager.scene);
			this.gravityHelperGroup = null;
		}

		this.gravityQteActive = false;

		if (this.inputManager) {
			this.inputManager.enabled = true;
			this.inputManager.reset();
		}
		onCompleteCallback();
	};

	const handleKeySelection = (key: string) => {
		let keyName = "";
		if (key === "w") keyName = "w";
		else if (key === "a") keyName = "a";
		else if (key === "s") keyName = "s";
		else if (key === "d") keyName = "d";
		else if (key === " ") keyName = "space";

		if (keyName && this.gravityHelperGroup) {
			// Change 3D keycap to active style
			const keycap = this.gravityHelperGroup.keycaps[keyName];
			if (keycap) {
				if (keycap.material.map) {
					keycap.material.map.dispose();
				}
				const label = keyName === "space" ? "SPACE" : keyName.toUpperCase();
				keycap.material.map = createKeycapTexture(label, true);
				keycap.material.needsUpdate = true;

				// Scale active keycap for visual feedback
				animate(keycap.scale, {
					x: 1.4,
					y: 1.4,
					z: 1.4,
					duration: 250,
					easing: 'easeOutBack'
				});
			}
		}

		let orientation: string | null = null;
		const currentMode = this.gravitySelectorMode || "dynamic";

		if (currentMode === "static") {
			if (key === "w") orientation = "front";
			else if (key === "s") orientation = "back";
			else if (key === "a") orientation = "left";
			else if (key === "d") orientation = "right";
			else if (key === " ") orientation = "up";
		} else {
			if (this.cameraController) {
				const basis = this.cameraController.getGravityBasis(this.cameraController.isFirstPerson ? this.cameraController.fpYaw : this.cameraController.theta);
				const targetVector = new THREE.Vector3();

				if (key === "w") {
					targetVector.copy(basis.forward);
				} else if (key === "s") {
					targetVector.copy(basis.forward).multiplyScalar(-1);
				} else if (key === "a") {
					targetVector.copy(basis.right).multiplyScalar(-1);
				} else if (key === "d") {
					targetVector.copy(basis.right);
				} else if (key === " ") {
					targetVector.copy(basis.up);
				}

				orientation = getClosestGravityOrientation(targetVector);
			} else {
				if (key === "w") orientation = "front";
				else if (key === "s") orientation = "back";
				else if (key === "a") orientation = "left";
				else if (key === "d") orientation = "right";
				else if (key === " ") orientation = "up";
			}
		}

		if (orientation && this.character) {
			const currentOrient = this.character.getGravityOrientation();
			if (currentOrient === orientation) {
				orientation = "down";
			}

			const finalOrientation = orientation;
			setTimeout(() => {
				closeOverlay(() => {
					this.character.setGravityOrientation(finalOrientation, { duration: 0.65 });
					if (props.oneShot) {
						props.triggered = true;
					}
					this.emitSignal(sphereObj.userData.uuid);
				});
			}, 250);
		}
	};

	const keydownHandler = (e: KeyboardEvent) => {
		if (isTextInput(e.target) || isTextInput(document.activeElement)) return;
		const k = e.key.toLowerCase();
		if (k === "escape") {
			e.preventDefault();
			closeOverlay();
			return;
		}

		if (["w", "a", "s", "d", " "].includes(k)) {
			e.preventDefault();
			handleKeySelection(k);
		}
	};

	const mousedownHandler = (e: MouseEvent) => {
		if (e.button === 0) { // Left click
			closeOverlay();
		}
	};

	document.addEventListener("keydown", keydownHandler);
	document.addEventListener("mousedown", mousedownHandler);
}
