import { DayCycle } from "../platform/dayCycle";
import { isSwordItem, SWORD_ID } from "../../../server/shared/sword";
import { updateBlocks } from "../blocks/BlockWorld";
import { byKind } from "../map/byKind";
import { LiquidFX } from "../weapons/LiquidFX";
import { BallisticRibbon } from "../weapons/BallisticRibbon";
import { ProjectileStep, targetBodies, scoreTarget } from "../weapons/ProjectileStep";
import { roadDebugBuffers } from "../roads/RoadColliderDebug";
import * as THREE from "three";
import { FuegoItem } from "../items/FuegoItem";
import { EmoteSender } from "../character/emotes/emoteNet";
import { normalizeGravityOrientation } from "../utils/GravityOrientation";
import { vehicleUp } from "../vehicles/VehicleGravity";
import { fadeCharacter } from "../camera/characterFade";

export function setupDebugRender(this: any) {
	this.debugMesh = new THREE.LineSegments(
		new THREE.BufferGeometry(),
		new THREE.LineBasicMaterial({ color: 0xffffff, vertexColors: true })
	);
	this.debugMesh.frustumCulled = false;
	this.debugMesh.userData.ignoreRaycast = true;
	this.debugMesh.raycast = () => {};
	this.debugMesh.visible = false;
	this.sceneManager.scene.add(this.debugMesh);
}

export function updateDebugRender(this: any) {
	const buffers = roadDebugBuffers(this.world, this.debugMesh, this.debugEnabled);
	if (!buffers) return;
	// Reuse GPU buffers for the remaining moving objects. Only grow capacity
	// when a new collider no longer fits, and never draw the unused tail.
	const { vertices, colors } = buffers;
	const count = vertices.length / 3;
	let geometry: THREE.BufferGeometry = this.debugMesh.geometry;
	if (!geometry.attributes.position || geometry.attributes.position.count < count) {
		geometry.dispose();
		geometry = this.debugMesh.geometry = new THREE.BufferGeometry();
		const capacity = THREE.MathUtils.ceilPowerOfTwo(Math.max(count, 16));
		geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage));
		geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage));
	}
	geometry.setDrawRange(0, count);
	if (count) {
		const { position, color } = geometry.attributes;
		position.array.set(vertices);
		color.array.set(colors);
		position.needsUpdate = color.needsUpdate = true;
	}
}

export function setupOrientationGizmo(this: any) {
	this.gizmoScene = new THREE.Scene();
	this.gizmoAxes = new THREE.AxesHelper(1);
	this.gizmoScene.add(this.gizmoAxes);

	const size = 2;
	this.gizmoCamera = new THREE.OrthographicCamera(-size, size, size, -size, 0.1, 100);
	this.gizmoCamera.position.set(0, 0, 10);
	this.gizmoCamera.lookAt(0, 0, 0);
}

export function renderOrientationGizmo(this: any) {
	if (!this.gizmoScene || !this.gizmoCamera || !this.sceneManager) return;
	if (this.sceneManager.hasDeathScreenScene?.() || this.blade?.vortex?.cinematic) return;
	if (this.gameMode !== "editor" || this.actorStudio?.active || this.observerCamera?.active || this.editorView?.active) return;

	const renderer = this.sceneManager.renderer;
	const { x: width, y: height } = renderer.getSize(new THREE.Vector2());

	const size = 150;
	const padding = 10;

	this.gizmoCamera.position.set(0, 0, 10);
	this.gizmoCamera.position.applyQuaternion(this.sceneManager.camera.quaternion);
	this.gizmoCamera.quaternion.copy(this.sceneManager.camera.quaternion);

	renderer.setScissorTest(true);
	renderer.setScissor(padding, padding, size, size);
	renderer.setViewport(padding, padding, size, size);

	renderer.clearDepth();
	renderer.render(this.gizmoScene, this.gizmoCamera);

	renderer.setScissorTest(false);
	renderer.setViewport(0, 0, width, height);
}

export function updateEditorVisualAidVisibility(game: any) {
	const logicSystem = game.constructionMenu?.logicSystem;
	// The editor world stays inspectable even while its panels are closed.
	// These helpers disappear only while the authored game is being simulated.
	const visible = game.gameMode === "editor" && logicSystem?.configRuntime?.isPlaying !== true;
	const scene = game.sceneManager?.scene;
	// The reach of a light is drawn only for the selected one: several together cover the whole scene.
	const selected = game.editorSelection?.getActiveObject?.() ?? null;
	const cached = game.editorVisualAidVisibilityCache;
	if (cached?.scene === scene && cached.visible === visible && cached.selected === selected && !game.editorVisualAidsDirty) return visible;
	scene?.traverse?.((object: any) => {
		if (object.userData?.isEditorVisualAid) object.visible = visible && (!object.userData.showWhenSelected || object.parent === selected);
		if (object.userData?.isEditableMapObject && object.userData?.invisible === true) object.visible = visible;
	});
	game.editorVisualAidVisibilityCache = { scene, visible, selected };
	game.editorVisualAidsDirty = false;
	return visible;
}

function getEditableMapObjects(game: any, types: string[]) {
	if (!game.editableMapObjects) {
		game.editableMapObjects = game.sceneManager.scene.children.filter((obj: any) => obj.userData?.isEditableMapObject);
	}
	const found = types.map((type) => byKind(game.editableMapObjects, type, game.animationFrameId));
	return found.length === 1 ? found[0] : found.flat();
}

function updateMapImpulsePads(game: any) {
	if (!game.sceneManager?.scene) return;

	const now = game.clock ? game.clock.getElapsedTime() : performance.now() / 1000;
	const pads = getEditableMapObjects(game, ["impulse_jump", "impulse_lateral", "impulse_neon"]);
	if (!pads.length) return;

	const mountedBike = game.vehicleSystem?.mounted;
	const character = game.character;

	pads.forEach((pad: any) => {
		if (!pad.userData.logicProperties) pad.userData.logicProperties = {};
		const props = pad.userData.logicProperties;
		if (!pad.userData.runtimeState) pad.userData.runtimeState = {};
		const state = pad.userData.runtimeState;
		const dims = pad.userData.originalScale || { x: 3, y: 0.10, z: 3 };
		const cooldown = Math.max(0, Number(props.cooldown ?? 0.25));

		// 1. Mounted vehicle driven by player
		if (mountedBike && mountedBike.parent) {
			const localPos = pad.worldToLocal(mountedBike.position.clone());
			const inZoneBike =
				Math.abs(localPos.x) < dims.x / 2 + 0.4 &&
				Math.abs(localPos.z) < dims.z / 2 + 0.8 &&
				localPos.y >= -dims.y / 2 - 0.25 &&
				localPos.y < dims.y / 2 + 1.4;

			if (inZoneBike) {
				const canTrigger = !state.wasInZoneBike && (!state.lastBikeImpulseTime || now - state.lastBikeImpulseTime >= cooldown);
				if (canTrigger) {
					const strength = Number(props.strength ?? (pad.userData.mapObjectType === "impulse_jump" ? 25 : 40));
					const bikeUp = vehicleUp(mountedBike);
					let direction: THREE.Vector3;

					if (pad.userData.mapObjectType === "impulse_jump") {
						const padUp = new THREE.Vector3(0, 1, 0).applyQuaternion(pad.quaternion);
						direction = padUp.dot(bikeUp) > 0.3 ? padUp.normalize() : bikeUp.clone();
					} else {
						const padForward = new THREE.Vector3(0, 0, -1).applyQuaternion(pad.quaternion);
						direction = padForward.clone().projectOnPlane(bikeUp);
						if (direction.lengthSq() < 0.001) {
							const padRight = new THREE.Vector3(1, 0, 0).applyQuaternion(pad.quaternion);
							direction = padRight.projectOnPlane(bikeUp);
							if (direction.lengthSq() < 0.001) {
								direction.set(0, 0, -1).projectOnPlane(bikeUp);
							}
						}
						direction.normalize();
					}

					game.vehicleSystem.applyImpulse(mountedBike, direction.multiplyScalar(strength));
					state.wasInZoneBike = true;
					state.lastBikeImpulseTime = now;
				}
			} else {
				state.wasInZoneBike = false;
			}
		}

		// 2. Coasting / unmounted bikes
		if (game.vehicleSystem?.coasting) {
			for (const [bike] of game.vehicleSystem.coasting) {
				if (bike === mountedBike || !bike.parent) continue;
				const localPos = pad.worldToLocal(bike.position.clone());
				const inZoneBike =
					Math.abs(localPos.x) < dims.x / 2 + 0.4 &&
					Math.abs(localPos.z) < dims.z / 2 + 0.8 &&
					localPos.y >= -dims.y / 2 - 0.25 &&
					localPos.y < dims.y / 2 + 1.4;

				if (!pad.userData.coastingState) pad.userData.coastingState = new WeakMap();
				const cMap = pad.userData.coastingState;
				const cState = cMap.get(bike) || { wasInZone: false, lastTime: 0 };

				if (inZoneBike) {
					if (!cState.wasInZone && now - cState.lastTime >= cooldown) {
						const strength = Number(props.strength ?? (pad.userData.mapObjectType === "impulse_jump" ? 25 : 40));
						const bikeUp = vehicleUp(bike);
						let direction: THREE.Vector3;
						if (pad.userData.mapObjectType === "impulse_jump") {
							const padUp = new THREE.Vector3(0, 1, 0).applyQuaternion(pad.quaternion);
							direction = padUp.dot(bikeUp) > 0.3 ? padUp.normalize() : bikeUp.clone();
						} else {
							const padForward = new THREE.Vector3(0, 0, -1).applyQuaternion(pad.quaternion);
							direction = padForward.clone().projectOnPlane(bikeUp);
							if (direction.lengthSq() < 0.001) direction.set(0, 0, -1).projectOnPlane(bikeUp);
							direction.normalize();
						}
						game.vehicleSystem.applyImpulse(bike, direction.multiplyScalar(strength));
						cState.wasInZone = true;
						cState.lastTime = now;
					}
				} else {
					cState.wasInZone = false;
				}
				cMap.set(bike, cState);
			}
		}

		// 3. Player character on foot (only if not mounted)
		if (!mountedBike && character && typeof character.getPosition === "function") {
			const charPos = character.getPosition();
			const localPos = pad.worldToLocal(charPos.clone());

			const inZone =
				Math.abs(localPos.x) < dims.x / 2 &&
				Math.abs(localPos.z) < dims.z / 2 &&
				localPos.y >= -dims.y / 2 - 0.15 &&
				localPos.y < dims.y / 2 + 0.75;

			if (!inZone) {
				state.wasInZone = false;
				return;
			}

			const canTrigger = !state.wasInZone && (!state.lastImpulseTime || now - state.lastImpulseTime >= cooldown);
			if (!canTrigger) return;

			const strength = Number(props.strength ?? (pad.userData.mapObjectType === "impulse_jump" ? 25 : 40));
			let direction: THREE.Vector3;

			const charUp = (typeof character.getGravityUpVector === "function") 
				? character.getGravityUpVector() 
				: new THREE.Vector3(0, 1, 0);

			if (pad.userData.mapObjectType === "impulse_jump") {
				direction = charUp.clone();
			} else {
				const padForward = new THREE.Vector3(0, 0, -1).applyQuaternion(pad.quaternion);
				direction = padForward.clone().projectOnPlane(charUp);
				if (direction.lengthSq() < 0.001) {
					const padRight = new THREE.Vector3(1, 0, 0).applyQuaternion(pad.quaternion);
					direction = padRight.projectOnPlane(charUp);
					if (direction.lengthSq() < 0.001) {
						direction.set(0, 0, -1).projectOnPlane(charUp);
					}
				}
				direction.normalize();
			}

			character.applyImpulse(direction.multiplyScalar(strength));
			state.wasInZone = true;
			state.lastImpulseTime = now;
		}
	});
}

function updateMapGravityPads(game: any) {
	// The motorcycle detects pads using its own collider and rotates both occupants.
	if (game.vehicleSystem?.mounted) return;
	if (!game.character || !game.sceneManager?.scene) return;

	const charPos = game.character.getPosition();
	const now = game.clock ? game.clock.getElapsedTime() : performance.now() / 1000;
	const pads = getEditableMapObjects(game, ["gravity_pad"]);

	pads.forEach((pad: any) => {
		if (!pad.userData.logicProperties) pad.userData.logicProperties = {};
		if (!pad.userData.runtimeState) pad.userData.runtimeState = {};

		const props = pad.userData.logicProperties;
		const state = pad.userData.runtimeState;
		const dims = pad.userData.originalScale || { x: 3, y: 0.2, z: 3 };
		const localPos = pad.worldToLocal(charPos.clone());

		const inZone =
			Math.abs(localPos.x) < dims.x / 2 &&
			Math.abs(localPos.z) < dims.z / 2 &&
			localPos.y >= -dims.y / 2 - 0.15 &&
			localPos.y < dims.y / 2 + 0.85;

		if (!inZone) {
			state.wasInZone = false;
			return;
		}

		const cooldown = Math.max(0, Number(props.cooldown ?? 0.35));
		const canTrigger = !state.wasInZone && (!state.lastGravityTime || now - state.lastGravityTime >= cooldown);
		if (!canTrigger) return;

		const orientation = normalizeGravityOrientation(props.gravityOrientation);
		const duration = Math.max(0, Number(props.transitionDuration ?? 0.8));
		const padUp = new THREE.Vector3(0, 1, 0).applyQuaternion(pad.quaternion).normalize();
		const surfaceSide = localPos.y >= 0 ? 1 : -1;
		const contactNormal = padUp.clone().multiplyScalar(surfaceSide);
		const contactPoint = pad.position.clone().addScaledVector(contactNormal, dims.y / 2);

		if (typeof game.character.setGravityOrientation === "function") {
			game.character.setGravityOrientation(orientation, { duration, contactNormal, contactPoint });
		}

		state.wasInZone = true;
		state.lastGravityTime = now;
	});
}

function updateMapFarmingZones(game: any, dt: number) {
	if (!game.itemDropManager || !game.sceneManager?.scene) return;

	const zones = getEditableMapObjects(game, ["farming_zone"]);
	zones.forEach((zone: any) => {
		if (!zone.userData.logicProperties) zone.userData.logicProperties = {};
		const props = zone.userData.logicProperties;
		if (!zone.userData.runtimeState) zone.userData.runtimeState = {};
		const state = zone.userData.runtimeState;
		const dims = zone.userData.originalScale || { x: 3, y: 0.2, z: 3 };
		const interval = Math.max(0.1, Number(props.spawnInterval ?? 1.0));
		const itemsPerSpawn = Math.max(0, Math.floor(Number(props.itemsPerSpawn ?? 1)));
		const itemValue = Math.floor(Number(props.itemValue ?? 1));
		const itemTexture = props.itemTexture ?? "/assets/textures/fuego.png";
		const groupId = props.groupId ?? "Grupo 1";

		state.accumulatedTime = (state.accumulatedTime || 0) + dt;
		if (state.accumulatedTime < interval) return;

		state.accumulatedTime %= interval;

		for (let i = 0; i < itemsPerSpawn; i++) {
			const item = new FuegoItem(groupId, itemTexture);
			item.value = itemValue;

			const localOffset = new THREE.Vector3(
				(Math.random() - 0.5) * dims.x * 0.8,
				dims.y / 2,
				(Math.random() - 0.5) * dims.z * 0.8
			);
			localOffset.applyQuaternion(zone.quaternion);
			const spawnPos = zone.position.clone().add(localOffset);

			const zoneUp = new THREE.Vector3(0, 1, 0).applyQuaternion(zone.quaternion).normalize();
			game.itemDropManager.dropItem(item, spawnPos, zoneUp);
		}
	});

	if (game.hud && game.hud.updateFarmingCounters) {
		game.hud.updateFarmingCounters(game);
	}
}

export function animate(this: any) {
	this.blade?.restorePose();
	if (this.isDisposed) return;
	this.animationFrameId = requestAnimationFrame(this.animate);

	// Death experiences can slow or freeze the LOCAL simulation. Network
	// interpolation and the camera always use real time (rawDt).
	const rawDt = this.clock.getDelta();
	if (this.networkManager?.awaitingMatch || this.playSession?.blocked) return;
	if (rawDt > 2 && this.networkManager?.isConnected && this.networkManager.supportsRoomDay) {
		this.networkManager.syncMatch(false);
		return;
	}
	if (!this.constructionMenu) this.roomDay?.advanceLocal(rawDt);
	const timeScale = typeof this.deathManager?.worldTimeScale === "number" ? Math.max(0, Math.min(1, this.deathManager.worldTimeScale)) : 1;
	const dt = rawDt * timeScale;

	// Linked playback advances on the same tick as the match's sequence timer.
	const env = this.environmentConfig;
	if (!this.roomDay?.update() && !this.dayCycle?.linked && (env?.enableDayNightCycle || env?.isCycleSimulating)) {
		const emit = (signal: string) => this.emitSignal?.(signal);
		if (!this.dayCycle) {
			this.dayCycle = new DayCycle(env, env.timeOfDay ?? 12, false);
			this.dayCycle.start(emit);
		}
		this.dayCycle.advance(dt, emit);
	}
	if (!this.dayCycle?.linked) this.updateEnvironmentLighting?.();
	const menu = this.constructionMenu;
	if (this.dayCycle && menu?.isVisible && menu.contentSettings?.style.display === "flex") {
		menu.refreshDayClock?.();
	}

	// 2. Follow player with shadow frustum
	let playerPos = null;
	if (this.character && typeof this.character.getPosition === "function") {
		playerPos = this.character.getPosition();
	} else if (this.sceneManager?.camera) {
		playerPos = this.sceneManager.camera.position;
	}
	if (playerPos && this.sceneManager && typeof this.sceneManager.updateShadowFollow === "function") {
		this.sceneManager.updateShadowFollow(this.actorStudio?.active ? this.actorStudio.center : this.observerCamera?.active ? this.observerCamera.center : this.editorView?.active ? this.editorView.center : playerPos);
	}

	if (this.scopeController && this.character) {
		this.scopeController.update(
			dt,
			this.inputManager ? this.inputManager.keys.aim : false,
			this.inventoryManager ? this.inventoryManager.getCurrentItem() : null
		);
	}

	// Stream terrain before stepping physics so the player's sector is collidable.
	this.proceduralTerrain?.update(this.sceneManager.camera.position, playerPos || this.sceneManager.camera.position, dt, false, this.sceneManager.camera);

	// Step Physics (skipped while frozen; shorter step in slow motion)
	this._isPhysicsStepping = true;
	const collisionPairs: Array<{ handle1: number; handle2: number }> = [];
	const ribbons = BallisticRibbon.forScene(this.sceneManager.scene);
	ribbons.beginFrame(dt);
	const baseTimestep = this.world.timestep;
	const projectiles: ProjectileStep = this.projectileStep ??= new ProjectileStep();
	try {
		projectiles.prepare(this.projectiles ?? [], dt, baseTimestep * timeScale);
		if (timeScale > 0) {
			if (timeScale < 1) this.world.timestep = baseTimestep * timeScale;
			this.playSession?.constrainPortals();
			this.world.step(this.eventQueue, projectiles.shots.size ? projectiles : undefined);
			this.eventQueue.drainCollisionEvents((handle1: any, handle2: any, started: any) => {
				if (started) collisionPairs.push({ handle1, handle2 });
			});
		}
	} catch (err) {
		if (!(this as any)._rapierStepWarned) {
			(this as any)._rapierStepWarned = true;
			console.warn("Rapier world.step error:", err);
		}
	} finally {
		this._isPhysicsStepping = false;
		if (timeScale < 1) this.world.timestep = baseTimestep;
		projectiles.finish(collisionPairs);
	}

	// Handle Projectile Collisions AFTER drainCollisionEvents so Rapier WASM never suffers recursive borrow aliasing
	for (const { handle1, handle2 } of collisionPairs) {
		const proj = projectiles.shots.get(handle1) ?? projectiles.shots.get(handle2);
		if (!proj || proj.isDead || !proj.rigidBody?.isValid()) continue;
		const otherHandle = proj.colliderHandle === handle1 ? handle2 : handle1;
		if (proj.ownerColliderHandle === otherHandle) continue;
		const other = this.world.getCollider(otherHandle);
		if (!other || other.isSensor()) continue;
		const body = other.parent();
		const target = targetBodies.get(body);
		const contact = proj.contact(other, this, !!target);
		if (!contact || proj.isDead) continue;
		this.vehicleSystem?.handleProjectileCollision?.(body, proj);
		const hitPos = contact.point;
		if (!hitPos || proj.isDead) continue;
		if (target) {
			const point = new THREE.Vector3().copy(hitPos);
			const score = scoreTarget(target, point, proj.damage);
			this.floatingTextManager?.spawnText(`-${score.damage}`, point, score.color, 1.5);
			if (!contact.bounce) proj.destroy(hitPos);
			continue;
		}
		if (contact.bounce) continue;
		// Blast damage replaces direct player damage on an explosive round.
		if (proj.blast.enabled) {
			proj.destroy(hitPos);
			continue;
		}

		let hitPlayer = false;

		// 1. Check if hit local player
		if (this.character && this.character.collider && this.character.collider.handle === otherHandle) {
			hitPlayer = true;
			const playerPos = this.character.getPosition();
			const hitY = hitPos.y - playerPos.y;

			let damageMult = 1.0;
			let color = "#FF2222";
			if (hitY < 0.7) {
				damageMult = 0.2;
				color = "#FFCC00";
			} else if (hitY < 1.4) {
				damageMult = 0.8;
				color = "#FF8800";
			}

			const finalDamage = Math.round(proj.damage * damageMult);
			const headshot = damageMult >= 1.0;
			// Report the hit before applying it, so the server has it before any death report.
			if (proj.networkProjectileId && this.networkManager?.sendPlayerHit) {
				this.networkManager.sendPlayerHit(proj.networkProjectileId, finalDamage, headshot);
			}
			this.character.takeDamage(finalDamage, {
				shooterPlayerId: proj.shooterPlayerId ?? null,
				projectileId: proj.networkProjectileId ?? null,
				weaponId: proj.weaponId ?? null,
				weaponLabel: proj.weaponLabel ?? null,
				headshot,
			});

			const hitPosVec = new THREE.Vector3(hitPos.x, hitPos.y, hitPos.z);

			if (this.floatingTextManager) {
				this.floatingTextManager.spawnText(`-${finalDamage}`, hitPosVec, color, 1.5);
			}
		}

		// 2. Check if hit remote player
		if (!hitPlayer && this.networkManager && this.networkManager.remotePlayers) {
			this.networkManager.remotePlayers.forEach((rp: any) => {
				if (rp.collider && rp.collider.handle === otherHandle) {
					hitPlayer = true;
					const playerPos = rp.currentPosition;
					const hitY = hitPos.y - playerPos.y;

					let damageMult = 1.0;
					let color = "#FF2222";
					if (hitY < 0.7) {
						damageMult = 0.2;
						color = "#FFCC00";
					} else if (hitY < 1.4) {
						damageMult = 0.8;
						color = "#FF8800";
					}

					const finalDamage = Math.round(proj.damage * damageMult);

					const hitPosVec = new THREE.Vector3(hitPos.x, hitPos.y, hitPos.z);

					if (this.floatingTextManager) {
						this.floatingTextManager.spawnText(`-${finalDamage}`, hitPosVec, color, 1.5);
					}
				}
			});
		}

		proj.destroy(hitPos);
	}

	// Character Update
	const remotePlayers = this.networkManager ? this.networkManager.remotePlayers : null;

	if (this.gravityQteActive && this.gravityInitialPos) {
		// 1. Freeze character position and velocities
		if (this.character.rigidBody) {
			this.character.rigidBody.setTranslation(this.gravityInitialPos, true);
			this.character.rigidBody.setNextKinematicTranslation(this.gravityInitialPos);
			this.character.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
			this.character.rigidBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
		}
		this.character.verticalVelocity = 0;

		// 2. Rotate character to face camera looking direction
		if (this.cameraController) {
			const targetBodyRot = this.character.getAimYaw() + Math.PI;
			this.character.currentRotation = targetBodyRot;
		}
	}

	const recovering = this.checkpointSystem?.recovery?.update(rawDt, this.checkpointSystem.testing);
    if (this.blade?.vortex?.frozen && (!this.character.isDead || this.blade.vortex.echo.returning) && !recovering) {
      // Only the participants stop. Physics debris, VFX and the room clock keep running.
      this.character.verticalVelocity=0;
      this.character.momentum.set(0,0,0);
      this.character.rigidBody?.setNextKinematicTranslation(this.character.getPosition());
    } else if (!this.vehicleSystem?.update(dt, recovering) && !recovering) {
		// Hit stop only arrests local combat motion. Keep remote interpolation,
		// shared Rapier bodies, controls, scene shaders and UI on their clocks.
		if (!this.impacts?.stopped) this.character.update(dt, this.inputManager, remotePlayers);
	}
	this.deathManager?.holdDeathPose?.();

	// Update 3D Gravity Helper Group
	if (this.gravityQteActive && this.gravityHelperGroup && this.character) {
		const feetPos = this.character.getPosition();
		const upVector = this.character.getGravityUpVector ? this.character.getGravityUpVector() : new THREE.Vector3(0, 1, 0);

		// Place at hip height (1.0 unit above feet)
		this.gravityHelperGroup.group.position.copy(feetPos).addScaledVector(upVector, 1.0);

		const currentMode = this.gravitySelectorMode || "dynamic";
		const gravityQuat = this.character.getGravityQuaternion ? this.character.getGravityQuaternion() : new THREE.Quaternion();
		const yawQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.character.currentRotation);

		if (currentMode === "dynamic") {
			// Both ring and keycaps rotate with character
			this.gravityHelperGroup.group.quaternion.copy(gravityQuat).multiply(yawQuat);
			const keys = ["w", "a", "s", "d"];
			keys.forEach(k => {
				const keycap = this.gravityHelperGroup.keycaps[k];
				if (keycap) {
					keycap.position.set(
						k === "w" ? 0 : (k === "a" ? -1.2 : (k === "s" ? 0 : 1.2)),
						0.01,
						k === "w" ? -1.2 : (k === "a" ? 0 : (k === "s" ? 1.2 : 0))
					);
					keycap.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
				}
			});
		} else if (currentMode === "ring_static") {
			// Ring is static, keycaps rotate with character
			this.gravityHelperGroup.group.quaternion.copy(gravityQuat);

			const sectors = [
				{ name: "w", dir: new THREE.Vector3(0, 0, -1.2) },
				{ name: "a", dir: new THREE.Vector3(-1.2, 0, 0) },
				{ name: "s", dir: new THREE.Vector3(0, 0, 1.2) },
				{ name: "d", dir: new THREE.Vector3(1.2, 0, 0) }
			];

			sectors.forEach(s => {
				const keycap = this.gravityHelperGroup.keycaps[s.name];
				if (keycap) {
					keycap.position.copy(s.dir).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.character.currentRotation);
					keycap.position.y = 0.01; // Offset slightly to prevent Z-fighting flickering
					const localRot = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, this.character.currentRotation, "YXZ"));
					keycap.quaternion.copy(localRot);
				}
			});
		} else if (currentMode === "static") {
			// Both ring and keycaps are static
			this.gravityHelperGroup.group.quaternion.copy(gravityQuat);

			const sectors = [
				{ name: "w", dir: new THREE.Vector3(0, 0, -1.2) },
				{ name: "a", dir: new THREE.Vector3(-1.2, 0, 0) },
				{ name: "s", dir: new THREE.Vector3(0, 0, 1.2) },
				{ name: "d", dir: new THREE.Vector3(1.2, 0, 0) }
			];
			sectors.forEach(s => {
				const keycap = this.gravityHelperGroup.keycaps[s.name];
				if (keycap) {
					keycap.position.copy(s.dir);
					keycap.position.y = 0.01; // Offset slightly to prevent Z-fighting flickering
					keycap.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
				}
			});
		}

		// Billboard the Space keycap to face the camera
		if (this.gravityHelperGroup.keycaps["space"] && this.sceneManager?.camera) {
			const cameraQuat = this.sceneManager.camera.quaternion;
			this.gravityHelperGroup.keycaps["space"].quaternion.copy(this.gravityHelperGroup.group.quaternion).invert().multiply(cameraQuat);
		}
	}

	if (this.inventoryManager) {
		this.inventoryManager.updateFuelBars();
	}

	// Finish vehicle interpolation and anchor both riders before sampling the camera target.
	// Otherwise a passenger sees the new bike/driver from the previous frame's seat position.
	const isSpectator = Boolean(this.deathManager?.isSpectator);
	const spectatorTarget = isSpectator ? this.deathManager.getSpectatorTarget?.() : null;
	const spectatorCameraPosition = this.sceneManager?.camera?.position
		|| spectatorTarget?.currentPosition
		|| this.character?.getPosition?.();
	const spectatorQuality = isSpectator
		? (this.deathManager.getSpectatorQuality?.() || "balanced")
		: undefined;
	this.networkManager?.update(rawDt, isSpectator
		? {
			cameraPosition: spectatorCameraPosition,
			quality: spectatorQuality,
			targetPlayerId: this.deathManager?.spectatorTargetId || null,
		}
		: undefined);
	this.vehicleSystem?.syncRemote(rawDt);
	remotePlayers?.forEach(player => player.updateRecovery?.(rawDt));

		// Camera Update
		if (this.actorView?.update(rawDt)) {
			// Drawing a route from above: the player's camera waits exactly as it was.
			this.emoteCameraDirector?.release();
		} else if (this.logicCameraSystem?.isViewingLogicCamera && !(this.logicCameraSystem.activeGameplayCamera && (this.deathManager?.isDeathCameraActive || isSpectator))) {
			this.emoteCameraDirector?.release();
			this.logicCameraSystem.update(rawDt);
		} else if (this.deathManager?.isDeathCameraActive) {
			// The death experience timeline drives the camera at the death point.
			this.emoteCameraDirector?.release();
		} else if (!isSpectator && this.emoteCameraDirector?.update()) {
			// The local player's cinematic emote frames the shot (see EmoteCameraDirector).
		} else {
			const isFirstPersonSpec = isSpectator && this.deathManager.currentSpectatorPerspective === "first_person";

			const trackedPosition = isSpectator && spectatorTarget
				? spectatorTarget.currentPosition
				: this.character.getPosition();

			const trackedRotation = isSpectator && spectatorTarget
				? spectatorTarget.currentRotation
				: this.character.getRotation();

			const trackedGravity = isSpectator && spectatorTarget
				? spectatorTarget.currentGravityQuaternion
				: (this.character.getGravityQuaternion ? this.character.getGravityQuaternion() : (this.character.getGravityUpVector ? this.character.getGravityUpVector() : null));

			if (isSpectator && spectatorTarget && this.cameraController) {
				if (isFirstPersonSpec) {
					this.cameraController.isFirstPerson = true;
					this.cameraController.fpYaw = spectatorTarget.currentRotation;
					if (spectatorTarget.state?.headPitch !== undefined) {
						this.cameraController.fpPitch = spectatorTarget.state.headPitch;
					}
				} else if (this.cameraController.mode !== "free-fly") {
					this.cameraController.isFirstPerson = false;
				}
			}

			this.cameraController.pillarHeight = isSpectator ? 0 : this.blade?.arts?.rideHeight ?? 0;
			this.cameraController.vortexActive = !isSpectator && !!this.blade?.vortex.framing;
            this.cameraController.vortexFloor = this.cameraController.vortexActive ? this.blade?.vortex.framingFloor : undefined;
			this.cameraController.pairTargetProvider ??= (from: any) => {
				let best: any = null, bestDistance = Infinity;
				this.networkManager?.remotePlayers?.forEach((rp: any) => {
					const position = rp.currentPosition;
					if (!position || rp.isDead) return;
					const distance = position.distanceTo(from);
					if (distance < bestDistance) { bestDistance = distance; best = position; }
				});
				return best;
			};
			this.cameraController.update(
				trackedPosition,
				trackedRotation,
				rawDt,
				trackedGravity,
				this.sceneManager.scene,
				this.inputManager
			);
		}
		if (!this.actorDirector?.active) this.actorShots?.update(rawDt);

	// Fall Death Logic
	if (!recovering && !this.vehicleSystem?.passengerRecovery && this.environmentConfig && this.environmentConfig.fallDeath && this.character.getPosition().y < this.environmentConfig.fallDeathY) {
		if (!this.character.isDead) {
			if (this.deathManager) {
				const handled = this.deathManager.handleDeath({ cause: "fall", position: this.character.getPosition() });
				if (!handled) {
					// Fall death rejected by active mode or environment
					// Teleport player back to a guaranteed safe position above the fall death threshold
					const fallDeathThreshold = (typeof this.environmentConfig.fallDeathY === "number" && !isNaN(this.environmentConfig.fallDeathY))
						? this.environmentConfig.fallDeathY
						: -20;
					const safeY = Math.max(fallDeathThreshold + 15, 5);
					let spawnPos = this.character.currentCheckpoint || this.character.startPosition;
					if (spawnPos && typeof spawnPos.clone === "function") {
						spawnPos = spawnPos.clone();
					} else if (spawnPos && typeof spawnPos.x === "number") {
						spawnPos = { x: spawnPos.x, y: spawnPos.y, z: spawnPos.z };
					} else {
						spawnPos = new THREE.Vector3(0, safeY, 0);
					}
					if (typeof spawnPos.y !== "number" || isNaN(spawnPos.y) || spawnPos.y <= fallDeathThreshold) {
						spawnPos.y = safeY;
					}
					if (typeof this.character.respawnAt === "function") {
						this.character.respawnAt(spawnPos);
					}
				}
			} else {
				console.log("Player fell off the map! Instant respawn.");
				this.character.currentHealth = 0;
				this.character.emit("healthChanged", { current: 0, max: this.character.maxHealth });
				this.character.respawn();
			}
		}
	}

	// Network Update
	if (this.networkManager) {
		if (this.character) {
			if (!this._netAttackLatch && this.inputManager && this.inputManager.keys.attack) {
				this._netAttackLatch = true;
			}

			const isRunning = this.blade?.running || !!this.character?.isRunning;
			const isMoving = this.inputManager ? (this.inputManager.keys.forward || this.inputManager.keys.backward || this.inputManager.keys.left || this.inputManager.keys.right) : false;
			const isCrouching = this.inputManager ? ((this.inputManager.keys.crouch || this.character?.lowStance) && !isRunning) : false;
			const isAttacking = this.inputManager ? this.inputManager.keys.attack : false;
			// Flight and noclip can bypass the last grounded Rapier sweep.
			const isGrounded = this.character ? this.character.grounded && !this.character.isFlying && !this.character.noClip : true;

			const sendAttacking = isAttacking || this._netAttackLatch;

			const currentItem = this.inventoryManager ? this.inventoryManager.getCurrentItem() : null;
			const equippedWeapon = isSwordItem(currentItem) ? SWORD_ID : (currentItem && (currentItem.type === "weapon" || currentItem.type === "magic" || currentItem.id === "jetpack" || currentItem.id.startsWith("jetpack"))) ? currentItem.id : null;
			const equippedHand = (currentItem && currentItem.equippedHand) ? currentItem.equippedHand : "right";

			const playerState = {
				motorbike: this.vehicleSystem?.getNetworkState() || null,
				recovery: this.checkpointSystem?.recovery?.networkState() ?? null,
				modelType: this.character.currentType || "skin",
				glbVariant: this.character.glbModel?.isMario ? "mario" : null,
				skinUrl: this.character.polygonModelSkin ? this.character.polygonModelSkin.skinUrl : null,
				skinAssetId: this.character.activeSkinAssetId || null,
				roleId: this.character.activeRoleId || null,
				roleVisual: this.character.roleVisual || null,
				isMoving: !recovering && (isMoving || this.blade?.running),
				isCrouching: isCrouching,
				isRunning: isRunning,
				isAttacking: !recovering && sendAttacking,
				isGrounded: isGrounded,
				verticalVelocity: this.character.verticalVelocity || 0,
				action: this.character.currentAction ? this.character.currentAction.getClip().name : "Idle",
				equippedWeapon: equippedWeapon,
				javaGear: this.javaGear?.networkState() ?? null,
				riftAim: equippedWeapon === "magic_rift" || equippedWeapon === "magic_astral_blade" ? this.rifts?.networkAim() : undefined,
				equippedHand: equippedHand,
				jumpAnimationType: this.character.polygonModelSkin ? this.character.polygonModelSkin.jumpAnimationType : "none",
				animationStyle: this.character.polygonModelSkin ? this.character.polygonModelSkin.animationStyle : "classic",
				proceduralSword: this.character.polygonModelSkin?.motion?.autoSword !== false,
				motionContact: this.character.polygonModelSkin?.motion?.contact ?? null,
				motionJump: this.character.polygonModelSkin?.motion?.jump ?? 0,
				limbBending: this.character.polygonModelSkin ? this.character.polygonModelSkin.limbBending : "none",
				playerCollision: this.character.playerCollision || "push",
				headPitch: this.character.headPitch || 0,
				headYaw: this.character.headYaw || 0,
				isSuperman: this.character.isSuperman !== undefined ? this.character.isSuperman : (this.character.polygonModelSkin ? this.character.polygonModelSkin.isSuperman : false),
				noPitchTilt: this.character.noPitchTilt !== undefined ? this.character.noPitchTilt : false,
				isUsingJetpack: this.character.isUsingJetpack !== undefined ? this.character.isUsingJetpack : false,
				gravityOrientation: this.character.getGravityOrientation ? this.character.getGravityOrientation() : "down",
				gravityTransitionDuration: this.character.gravityTransitionDuration ?? 0.65,
				emote: (this._emoteSender ??= new EmoteSender()).state(this.character.polygonModelSkin?.emotePlayer)
			};

			this.networkManager.localRoleId = playerState.roleId;

			const updateSent = this.networkManager.sendPlayerUpdate(
				this.character.getPosition(),
				this.character.getRotation(),
				playerState
			);

			if (updateSent === true) {
				this._netAttackLatch = false;
			}
		}

	}

	if (this.npc) this.npc.update(dt);

	if (this.platforms) {
		this.platforms.forEach((p: any) => p.update(this.character, this.vehicleSystem));
	}

	if (this.farmingZones) {
		this.farmingZones.forEach((zone: any) => zone.update(dt));
	}

	if (!recovering) {
		updateMapImpulsePads(this);
		updateMapGravityPads(this);
	}
	this.fuelZoneSystem?.update(dt);
	updateMapFarmingZones(this, dt);

	if (this.projectiles) {
		for (let i = this.projectiles.length - 1; i >= 0; i--) {
			const proj = this.projectiles[i];
			proj.update(dt);

			if (proj.isDead) this.projectiles.splice(i, 1);
		}
	}
	this.rifts?.update();
	this.javaGear?.update(dt);
	this.blade?.update();
	this.paintSystem?.update(dt);
	LiquidFX.update(this.sceneManager.scene,dt);
	updateBlocks(this.sceneManager.scene);
	ribbons.finishFrame(this);

	if (this.floatingTextManager) {
		this.floatingTextManager.update(dt);
	}

	if (this.fxBlasterSystem) {
		this.fxBlasterSystem.Update(dt);
	}

	this.updateMovementLogic(dt);
	this.raceRuntime?.update(dt);
	this.actorSystem?.update(dt);
	this.actorPanel?.update(dt);
	this.actorDialogue?.update(dt);
	this.updateCollisionLogic(rawDt);
	if (!recovering) this.updateButtonInteraction(dt);

	if (!recovering && !this.blade?.vortex?.frozen && this.inputManager && this.inputManager.keys.attack && this.inventoryManager) {
		const currentItem = this.inventoryManager.getCurrentItem();
		if (currentItem instanceof this.PelotaItemClass) {
			this.useCurrentItem(false);
		} else if (currentItem instanceof this.GunItemClass && currentItem.repeatsWhileHeld) {
			this.useCurrentItem(false);
		}
	}

	if (this.inventoryManager && this.character && this.cameraController) {
		const currentItem = this.inventoryManager.getCurrentItem();
		if (currentItem instanceof this.GunItemClass) {
			const manualPitchDelta = this.cameraController.consumeManualPitchDelta();
			const diffs = currentItem.updateAnim(dt, manualPitchDelta);

			if (diffs && diffs.pitchDiff !== undefined) {
				if (diffs.pitchDiff !== 0) {
					if (this.cameraController.isFirstPerson) {
						this.cameraController.fpPitch += diffs.pitchDiff;
						this.cameraController.fpPitch = Math.max(-this.cameraController.maxPitch, Math.min(this.cameraController.maxPitch, this.cameraController.fpPitch));
					} else {
						this.cameraController.phi -= diffs.pitchDiff;
						this.cameraController.phi = Math.max(this.cameraController.minPhi, Math.min(this.cameraController.maxPhi, this.cameraController.phi));
					}
				}
				if (diffs.yawDiff !== 0) {
					if (this.cameraController.isFirstPerson) {
						this.cameraController.fpYaw += diffs.yawDiff;
					} else {
						this.cameraController.theta += diffs.yawDiff;
					}
				}
			} else {
				const pitchDiff = typeof diffs === "number" ? diffs : 0;
				if (pitchDiff !== 0) {
					if (this.cameraController.isFirstPerson) {
						this.cameraController.fpPitch += pitchDiff;
						this.cameraController.fpPitch = Math.max(-this.cameraController.maxPitch, Math.min(this.cameraController.maxPitch, this.cameraController.fpPitch));
					} else {
						this.cameraController.phi -= pitchDiff;
						this.cameraController.phi = Math.max(this.cameraController.minPhi, Math.min(this.cameraController.maxPhi, this.cameraController.phi));
					}
				}
			}
		}
	}

	if (this.itemDropManager) {
		this.itemDropManager.update(dt, this.clock.getElapsedTime());

		if (this.character) {
			const charPos = this.character.getPosition();
			if (this.networkManager && this.networkManager.isConnected) {
				const itemPhysicsUpdates = this.itemDropManager.collectPhysicsStateUpdates(charPos, Date.now());
				if (itemPhysicsUpdates.length > 0) {
					this.networkManager.sendPlayerAction("groundItemState", { updates: itemPhysicsUpdates });
				}
			}

			const collectedFuego = this.itemDropManager.checkAutoPickupDetailed(charPos, 1.5, "fuego");

			if (collectedFuego.length > 0) {
				collectedFuego.forEach((pickup: any) => {
					const item = pickup.item;

					if (this.networkManager && this.networkManager.isConnected) {
						this.pendingItemPickups.set(pickup.dropId, { item });
						this.networkManager.sendPlayerAction("pickupItem", { dropId: pickup.dropId });
						return;
					}

					const valueAdded = item.value || 1;
					const gId = item.groupId || "Grupo 1";

					this.fuegoCount += valueAdded;

					if (!this.farmingZoneCounts) this.farmingZoneCounts = {};
					if (this.farmingZoneCounts[gId] === undefined) {
						this.farmingZoneCounts[gId] = 0;
					}
					this.farmingZoneCounts[gId] += valueAdded;
				});

				const counterEl = document.getElementById("fuego-count");
				if (counterEl) counterEl.textContent = this.fuegoCount.toString();

				if (this.hud && this.hud.updateFarmingCounters) {
					this.hud.updateFarmingCounters(this);
				}

				console.log("Recogido fuego! Total:", this.fuegoCount);
			}

			const nearest = this.itemDropManager.getNearestItem(charPos, 3.0);
			const promptEl = document.getElementById("interaction-prompt");
			const promptTextEl = document.getElementById("prompt-text") as HTMLElement | null;

			if (nearest && promptEl && promptTextEl) {
				promptTextEl.textContent = `Recoger ${nearest.item.name}`;
				promptEl.style.display = "flex";

				const itemPos = nearest.rigidBody.translation();
				const vec = new THREE.Vector3(itemPos.x, itemPos.y + 0.5, itemPos.z);
				vec.project(this.sceneManager.camera);

				const rect = this.sceneManager.renderer.domElement.getBoundingClientRect();
				const x = rect.left + (vec.x * 0.5 + 0.5) * rect.width;
				const y = rect.top + (-(vec.y * 0.5) + 0.5) * rect.height;

				if (vec.z < 1) {
					promptEl.style.left = `${x}px`;
					promptEl.style.top = `${y}px`;
				} else {
					promptEl.style.display = "none";
				}
			} else if (promptEl) {
				promptEl.style.display = "none";
			}
		}
	}

	if (this.farmingZone) {
		this.farmingZone.update(dt);

		if (this.character && !this.isMovingFarmingZone) {
			const charPos = this.character.getPosition();
			const zonePos = this.farmingZone.position;

			const dx = charPos.x - zonePos.x;
			const dz = charPos.z - zonePos.z;
			const distSq = dx * dx + dz * dz;

			const promptContainer = document.getElementById("move-prompt-container");
			const progressBar = document.getElementById("move-progress-bar");

			if (distSq < 16.0) {
				if (promptContainer) promptContainer.style.display = "flex";

				if (this.isFKeyDown) {
					this.fKeyHeldTime += dt;
					const progress = Math.min(this.fKeyHeldTime / 5.0, 1.0);
					if (progressBar) progressBar.style.width = `${progress * 100}%`;

					if (this.fKeyHeldTime >= 5.0) {
						this.isMovingFarmingZone = true;
						this.fKeyHeldTime = 0;
						if (promptContainer) promptContainer.style.display = "none";
						console.log("Farming Zone Move Mode Activated");
					}
				} else {
					this.fKeyHeldTime = 0;
					if (progressBar) progressBar.style.width = "0%";
				}
			} else {
				if (promptContainer) promptContainer.style.display = "none";
				this.fKeyHeldTime = 0;
			}
		} else if (this.isMovingFarmingZone) {
			const raycaster = new THREE.Raycaster();
			raycaster.setFromCamera(new THREE.Vector2(0, 0), this.sceneManager.camera);
			const intersects = raycaster.intersectObjects(this.sceneManager.scene.children, true);
			const hit = intersects.find((h: any) => h.distance < 20 && h.object.type === "Mesh" && h.object !== this.moveGhost);

			if (hit) {
				this.moveGhost.visible = true;
				this.moveGhost.position.copy(hit.point);
				this.moveGhost.position.y += 0.1;
			} else {
				this.moveGhost.visible = false;
			}
		}
	}

	if (this.gameMode === "editor" && this.constructionMenu) {
		if (this.constructionMenu.logicSystem) {
			this.constructionMenu.logicSystem.update(dt);
		}

		if (this.constructionMenu.logicSystem && this.constructionMenu.logicSystem.isEditingMap) {
			const logicSystem = this.constructionMenu.logicSystem;
			if (logicSystem.toolbar.activeTool === "waypoint") {
				if (this.placementManager && this.character) {
					this.placementManager.updateLogicGhost(
						logicSystem.editingObject,
						this.character.getPosition(),
						this.placementRotationIndex || 0
					);
				}
			} else if (!logicSystem.toolbar.activeTool && this.placementManager && this.inventoryManager) {
				const currentItem = this.inventoryManager.getCurrentItem();
				const charPos = this.character ? this.character.getPosition() : null;
				this.placementManager.update(currentItem, this.placementRotationIndex || 0, charPos, this.character.getGravityQuaternion?.());
			} else {
				if (this.placementManager) this.placementManager.placementGhost.visible = false;
			}
		} else if (!this.constructionMenu.isVisible && this.placementManager && this.inventoryManager) {
			// The hand starts empty, so an item in it is one the creator chose: show where the click will put it.
			if (this.interaction?.canBuild) {
				this.ghostWait = (this.ghostWait ?? 0) - rawDt;
				if (this.ghostWait <= 0) {
					this.ghostWait = 1 / 30;
					this.placementManager.update(this.inventoryManager.getCurrentItem(), this.placementRotationIndex || 0, this.character?.getPosition() ?? null, this.character?.getGravityQuaternion?.());
				}
			} else this.placementManager.placementGhost.visible = false;
		}
	} else if (this.placementManager) {
		this.placementManager.placementGhost.visible = false;
	}

	this.updateDebugRender();
	// Keep editor-only light ranges, camera frusta, and trigger outlines out of
	// gameplay even when the editor's play-test uses the /editor/:map route.
	updateEditorVisualAidVisibility(this);
	this.objectInspector?.updateGizmo?.();
	this.constructionMenu?.terrainPanel?.worldEditor?.update();
	// Camera gallery preview: drawn into a corner and copied out before the main frame overwrites it.
	this.cameraPreviewStage?.render(rawDt);
	// Resizing the picture is a visible hitch: not while something is being dragged.
	if (!this.interaction?.state?.endsWith("-drag")) this.sceneManager.updateAdaptiveRenderScale(rawDt);
	this.sceneManager.renderer.clear();
	if (this.dayCycle?.linked) this.updateEnvironmentLighting?.();
	const cameraPreviewCoversWorld = Boolean(
		this.cameraPreviewStage?.active &&
		(this.cameraPreviewStage.usingRuntimeMapScene || this.cameraPreviewStage.usingRuntimeMapCamera) &&
		this.constructionMenu?.isVisible,
	);
	// What a borrowed camera hides (a roof, the owner of the eyes) is only hidden while this frame is drawn.
	const crowding = !this.actorView?.active && !this.actorShots?.active && !this.emoteCameraDirector?.active && !this.logicCameraSystem?.isViewingLogicCamera && !this.deathManager?.isDeathCameraActive
		? this.character?.getActiveModelGroup?.() : null;
	const unfade = fadeCharacter(crowding, crowding && this.cameraController ? this.cameraController.fadeSubject(rawDt) : 1);
	const unfadeActors = crowding && !this.constructionMenu?.isVisible ? this.actorSystem?.fadeAgainst?.(this.sceneManager.camera.position, rawDt) : null;
	this.actorView?.beforeRender();
	this.actorShots?.beforeRender();
	this.sceneFocus?.beforeRender();
	try { this.blade?.vortex?.beforeRender(); this.rifts?.beforeRender(); this.sceneManager.update(cameraPreviewCoversWorld); }
	finally { this.rifts?.afterRender(); this.blade?.vortex?.afterRender(); this.sceneFocus?.afterRender(); this.actorShots?.afterRender(); this.actorView?.afterRender(); unfadeActors?.(); unfade(); }
	this.observerCamera?.render(rawDt);
	this.playSession?.renderPortals();
	this.roomMaps?.renderPortals();
	this.renderOrientationGizmo();
}
