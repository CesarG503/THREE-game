import { offersInteraction } from "../input/interactionPrompt";
import { isTextInput } from "../input/InteractionCoordinator";
import * as THREE from "three";
import {isSwordItem} from "../../../server/shared/sword";
import { GunItem } from "../items/GunItem";
import { serializeItemForNetwork } from "../items/ItemNetworkSerializer";
import type { Game } from "../Game";

export function setupGameInput(this: Game) {
	this.placementRotationIndex = 0;
	this.inputManager.shiftActionActive = () => !!this.blade?.hasKey('ShiftLeft');
	const { signal } = this.inputEvents;
    const skillInput = (e: KeyboardEvent | MouseEvent | WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTextInput(document.activeElement as HTMLElement|null)
        || this.cameraController?.isUIOpen || this.cameraController?.isPaused || this.interaction?.blocksScene
        || !isSwordItem(this.inventoryManager?.getCurrentItem())) return;
      if(e instanceof MouseEvent && !(e instanceof WheelEvent) && (e.button===0||e.button===2))return;
      const key=e instanceof KeyboardEvent?e.code:e instanceof WheelEvent?(e.deltaY>0?'WheelDown':'WheelUp'):'Mouse'+e.button;
      if(!this.blade?.hasKey(key))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(!(e instanceof KeyboardEvent && e.repeat))this.blade.pressKey(key)
    };
    const capture={signal,capture:true,passive:false};
    window.addEventListener('keydown',skillInput,capture);
    window.addEventListener('mousedown',skillInput,capture);
    window.addEventListener('wheel',skillInput,capture);
	window.addEventListener("blur", () => {
		this.fuelZoneSystem?.interaction.release();
		this.rimSystem?.releaseFocus();
	}, { signal });
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) this.rimSystem?.releaseFocus();
		this.networkManager?.syncMatch?.(document.hidden);
		this.clock?.getDelta();
	}, { signal });
	window.addEventListener("pageshow", event => {
		if (event.persisted) this.networkManager?.syncMatch?.(false);
	}, { signal });
	// A menu or text field can take keyboard focus while X is held.
	window.addEventListener("keyup", e => {
		if (e.key.toLowerCase() === "x" || e.code === "KeyX") this.rimSystem?.releaseFocus();
	}, { capture: true, signal });

	document.addEventListener("keydown", (e: KeyboardEvent) => {
		const activeElement = document.activeElement as HTMLElement | null;
		if (isTextInput(activeElement)) {
			if (e.key === "Escape") {
				activeElement.blur();
				if (this.objectInspector && this.objectInspector.isVisible) {
					this.objectInspector.hide();
				}
			} else {
				return;
			}
		}

		const profile = this.playerConfigManager?.getCurrentProfile?.();
		if (profile?.disableInteraction) {
			if (e.key.toLowerCase() !== "escape") {
				return;
			}
		}

		const key = e.key.toLowerCase();
		if (this.checkpointSystem?.recovery?.active && key !== "escape") return;
		if (this.interaction?.blocksScene) return;

		if (key === "x" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey &&
			this.inputManager?.enabled && !this.cameraController?.isPaused && !this.cameraController?.isUIOpen &&
			!this.cameraController?.uiCheckCallback?.() && this.rimSystem?.pressFocus()) {
			e.preventDefault();
			return;
		}

		if (key === "r" && !e.shiftKey && this.vehicleSystem?.mounted && this.inputManager?.enabled && !this.cameraController?.isUIOpen && !this.cameraController?.isPaused) {
			e.preventDefault();
			if (!e.repeat) this.vehicleSystem.switchSeat();
			return;
		}

		// B: emote wheel (dances and gestures). The wheel handles its own keys while it is open.
		if (key === "b" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && this.emoteWheel && !this.emoteWheel.isOpen) {
			const blocked = this.character?.isDead || !this.inputManager?.enabled || this.vehicleSystem?.mounted || this.cameraController?.isUIOpen || this.cameraController?.isPaused || this.cameraController?.uiCheckCallback?.();
			if (!blocked) {
				e.preventDefault();
				this.emoteWheel.open();
				return;
			}
		}

		if ((key === "e" || key === "escape") && this.gameMode === "editor" && this.constructionMenu) {
			if (key === "escape") {
				if (this.constructionMenu.isVisible) {
					this.constructionMenu.toggle();
				}
			} else {
				this.constructionMenu.toggle();
			}

			if (key === "e" || (key === "escape" && this.constructionMenu.isVisible)) return;
		}

		if (key === "escape") {
			if (this.editorSelection && this.editorSelection.getCount() > 0) {
				this.editorSelection.clear("escape");
			}
			if (this.objectInspector && this.objectInspector.isVisible) {
				this.objectInspector.hide();
			}
		}

		// Atajos de portapapeles y jerarquía en modo editor (Ctrl+C, Ctrl+V, Ctrl+D, Ctrl+G)
		if ((e.ctrlKey || e.metaKey) && this.gameMode === "editor") {
			if (key === "c" && !e.shiftKey && !e.altKey) {
				if (this.editorExplorer?.handleCopy) {
					e.preventDefault();
					this.editorExplorer.handleCopy();
					return;
				}
			}
			if (key === "v" && !e.shiftKey && !e.altKey) {
				if (this.editorExplorer?.handlePaste) {
					e.preventDefault();
					this.editorExplorer.handlePaste();
					return;
				}
			}
			if (key === "d" && !e.shiftKey && !e.altKey) {
				if (this.editorExplorer?.handleDuplicate) {
					e.preventDefault();
					this.editorExplorer.handleDuplicate();
					return;
				}
			}
			if (key === "g" && !e.shiftKey && !e.altKey) {
				if (this.editorExplorer?.handleGroupSelection) {
					e.preventDefault();
					this.editorExplorer.handleGroupSelection();
					return;
				}
			}
		}

		const activeObj =
			this.editorSelection?.getActiveObject?.() ||
			this.objectInspector?.transformGizmo?.target ||
			this.objectInspector?.selectedObject;

		const hasActiveTransformTarget = !!activeObj;

		if (key === "r" && hasActiveTransformTarget) {
			e.preventDefault();
			if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
			if (this.objectInspector?.transformGizmo) {
				if (!this.objectInspector.transformGizmo.target && activeObj) {
					this.objectInspector.transformGizmo.attach(activeObj);
				}
				const mode = this.objectInspector.transformGizmo.cycleMode();
				console.log("Transform Gizmo Mode:", mode);
			} else if (this.objectInspector?.cycleTransformMode) {
				const mode = this.objectInspector.cycleTransformMode();
				console.log("Transform Gizmo Mode:", mode);
			}
			return;
		}

		if (key === "r" && this.constructionMenu?.logicSystem?.isEditingMap && this.constructionMenu.logicSystem.hasSelectedWaypoint?.()) {
			e.preventDefault();
			const mode = this.constructionMenu.logicSystem.cycleWaypointGizmoMode();
			console.log("Waypoint Gizmo Mode:", mode);
			return;
		}

		if (key === "r" && this.inventoryManager?.getCurrentItem?.()) {
			const currentItem = this.inventoryManager.getCurrentItem();
			if (currentItem instanceof GunItem) {
				currentItem.reload();
				return;
			}
			e.preventDefault();
			if (!e.repeat) {
				this.placementRotationIndex = (this.placementRotationIndex + 1) % 4;
				console.log("Placement Rotation:", this.placementRotationIndex);
			}
			return;
		}

		// With the character panel open the game keys rest, but the creator still tries F on the actor.
		if (key === "f" && !e.repeat && this.gameMode === "editor" && this.actorPanel?.isOpen && this.actorDialogue?.press()) { e.preventDefault(); return; }
		// Something selected rests the game keys while walking, except the one the screen is asking for.
		const offered = key === "f" && this.interaction?.state === "editor" && offersInteraction();
		if ((this.interaction?.blocksGameplay && !offered) || (this.inputManager && !this.inputManager.enabled)) return;

		if (key === "r") {
			this.placementRotationIndex = (this.placementRotationIndex + 1) % 4;
			console.log("Placement Rotation:", this.placementRotationIndex);
		}

		if (key === "q") {
			const item = this.inventoryManager.removeCurrentItem();
			if (item) {
				const charPos = this.character.getPosition();

				const camDir = new THREE.Vector3();
				this.sceneManager.camera.getWorldDirection(camDir);

				const dropped = this.itemDropManager.dropItem(item, charPos, camDir);
				if (!dropped) {
					this.inventoryManager.addItem(item);
					return;
				}

				if (this.networkManager && this.networkManager.isConnected) {
					this.networkManager.sendPlayerAction("dropItem", {
						dropId: dropped.dropId,
						slot: this.inventoryManager.currentSlotIndex,
						itemData: serializeItemForNetwork(item),
						position: { x: charPos.x, y: charPos.y, z: charPos.z },
						direction: { x: camDir.x, y: camDir.y, z: camDir.z },
						torque: dropped.torque
					});
				}
			}
		}

		if (key === "f") {
			if (e.repeat) return;
            if (this.fuelZoneSystem?.interaction.press()) { e.preventDefault(); return; }
			const vehicleHoldTime = this.vehicleSystem?.nearestMountHoldTime?.();
			if (this.vehicleSystem?.mounted || vehicleHoldTime === 0) {
				if (this.vehicleSystem?.interact()) return;
			} else if (vehicleHoldTime && vehicleHoldTime > 0) {
				this.isFKeyDown = true;
				return;
			}
			if (this.actorDialogue?.press()) { e.preventDefault(); return; }
			const charPos = this.character.getPosition();

			let openedCameraPanel = false;
			this.sceneManager.scene.children.forEach((obj: THREE.Object3D) => {
				if (!openedCameraPanel && obj.userData.mapObjectType === "camera_panel") {
					const dSq = obj.position.distanceToSquared(charPos);
					if (dSq < 9.0) {
						this.logicCameraSystem?.showCameraPanel?.(obj);
						openedCameraPanel = true;
					}
				}
			});

			if (openedCameraPanel) return;

			// The nearest one, which is the one showing the prompt.
			let pressed: THREE.Object3D | null = null, reach = 9.0;
			this.sceneManager.scene.children.forEach((obj: THREE.Object3D) => {
				const kind = obj.userData.mapObjectType, props = obj.userData.logicProperties;
				if ((kind !== "interaction_button" && kind !== "gravity_sphere" && !props?.door) || !props || !(props.pulsationMode || props.holdTime === 0) || (props.oneShot && props.triggered)) return;
				const dSq = obj.position.distanceToSquared(charPos);
				if (dSq < reach) { reach = dSq; pressed = obj; }
			});
			const target = pressed as THREE.Object3D | null;
			if (target) {
				if (target.userData.mapObjectType === "gravity_sphere") this.triggerGravitySphere(target); else this.triggerButton(target);
				return;
			}

			const pickupResult = this.itemDropManager.tryPickupNearest(charPos);
			if (pickupResult) {
				const picked = pickupResult.item;

				if (this.networkManager && this.networkManager.isConnected) {
					this.pendingItemPickups.set(pickupResult.dropId, { item: picked });
					this.networkManager.sendPlayerAction("pickupItem", { dropId: pickupResult.dropId });
					return;
				}

				if (picked.id === "fuego") {
					const valueAdded = picked.value || 1;
					const gId = picked.groupId || "Grupo 1";

					this.fuegoCount += valueAdded;

					if (!this.farmingZoneCounts) this.farmingZoneCounts = {};
					if (this.farmingZoneCounts[gId] === undefined) {
						this.farmingZoneCounts[gId] = 0;
					}
					this.farmingZoneCounts[gId] += valueAdded;

					const counterEl = document.getElementById("fuego-count");
					if (counterEl) counterEl.textContent = this.fuegoCount.toString();

					if (this.hud && this.hud.updateFarmingCounters) {
						this.hud.updateFarmingCounters(this);
					}

					console.log(`Manual pickup item del grupo ${gId}! Total:`, this.farmingZoneCounts[gId]);
				} else {
					const added = this.inventoryManager.addItem(picked);
					if (!added) {
						console.log("Inventario lleno, soltando de nuevo...");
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
			}
		}

		if (key === "f") {
			this.isFKeyDown = true;
		}

		if (key === "g" && this.placementManager && this.placementManager.aerialGridActive) {
			const isFixed = this.placementManager.toggleAerialGridFixed();
			const statusEl = document.getElementById("aerial-grid-status");
			if (statusEl) {
				statusEl.textContent = isFixed ? "G: Suelo Fijado" : "G: Suelo No Fijado";
				statusEl.style.color = isFixed ? "var(--vp-danger)" : "var(--vp-green)";
			}
		}

		if (key === "r") {
			const currentItem = this.inventoryManager ? this.inventoryManager.getCurrentItem() : null;
			if (currentItem && currentItem instanceof GunItem) {
				currentItem.reload();
			}
		}
	}, { signal: this.inputEvents.signal });

	document.addEventListener("keyup", (e: KeyboardEvent) => {
		if (e.key.toLowerCase() === "f") {
			this.fuelZoneSystem?.interaction.release();
			this.isFKeyDown = false;
			this.fKeyHeldTime = 0;
			const progressBar = document.getElementById("move-progress-bar");
			if (progressBar) progressBar.style.width = "0%";
		}
	}, { signal: this.inputEvents.signal });

	document.addEventListener("mousedown", (e: MouseEvent) => {
		const profile = this.playerConfigManager?.getCurrentProfile?.();
		if (profile?.disableInteraction) return;

		if (this.inputManager && !this.inputManager.enabled) return;
		if (e.target !== this.sceneManager.renderer.domElement) return;

		if (this.inventoryManager?.getCurrentItem()?.type === "java_item" && !this.constructionMenu?.logicSystem?.isEditingMap && !this.constructionMenu?.isPickingTarget) {
			if (this.gameMode === "editor" ? !this.interaction?.canBuild : this.interaction?.blocksGameplayActions) return;
			this.interaction?.markHandled(e);
			this.placementManager?.setPointerFromEvent(e);
			this.javaGear.down(e);
			return;
		}

		// Weapon input is independent of placement, picking and waypoint tools.
		// InputManager handles held fire and aim. Only the trigger fires here.
		if (this.interaction?.weaponEquipped) {
			this.interaction.markHandled(e);
			if ((e.button === 0 || e.button===2 && this.inventoryManager.getCurrentItem()?.type==="magic") && !this.interaction.blocksGameplayActions) this.useCurrentItem(e.button===2);
			return;
		}

		if (this.gameMode === "editor") {
			if (!this.interaction?.canBuild) return;
			if (this.interaction?.isGizmoInteracting(e) || this.interaction?.isConnectorInteracting(e)) return;
			if (e.button === 2) return;
		} else {
			if (this.interaction?.blocksGameplay) return;
			if (this.isAnyEditorUIOpen()) return;
		}

		const logicSystem = this.constructionMenu?.logicSystem;
		if (logicSystem?.isEditingMap) {
			if (e.button === 2) return;
			if (logicSystem.toolbar?.activeTool === "waypoint") return;
		}

		this.interaction?.markHandled(e);
		if (e.button === 0) {
			if (this.isMovingFarmingZone && this.moveGhost.visible) {
				this.farmingZone.setPosition(this.moveGhost.position);
				this.isMovingFarmingZone = false;
				this.moveGhost.visible = false;
				console.log("Farming Zone Moved");
			} else {
				if (this.placementManager) {
					this.placementManager.setPointerFromEvent(e);
					const currentItem = this.inventoryManager?.getCurrentItem?.();
					const charPos = this.character ? this.character.getPosition() : null;
					this.placementManager.update(currentItem, this.placementRotationIndex || 0, charPos, this.character?.getGravityQuaternion?.());
				}
				this.useCurrentItem(false);
			}
		} else if (e.button === 2) {
			this.useCurrentItem(true);
		}
	}, { signal: this.inputEvents.signal });
}
