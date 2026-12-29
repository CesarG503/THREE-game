import { refreshSpawnColors } from "../platform/spawnAppearance";
import { ensureRaceHUDDefaults } from "../ui/modules/RaceHUD";
import { trackEngine } from "../platform/telemetry";
import { ensureVehicleHUDDefaults } from '../ui/modules/VehicleHUD';
import { DEFAULT_POLYGON_SKIN_URL, getSelectedSkin } from "../platform/skinPreferences";
import { getStoredAuth } from "../platform/auth";
import { normalizeGravityOrientation } from "../utils/GravityOrientation";
import { cycleAllowedCamera, findAnchorCamera, normalizeCameraProfiles, resolveRoleCamera, resolveVehicleCamera } from "../camera/cameraProfiles";
import { STANDARD_CAMERA_PROFILE_ID } from "../camera/cameraPresets";
import type { CameraResolution } from "../camera/cameraState";

const DEFAULT_VISUAL_RULE = {
    type: "none",
    color: "#ffffff",
    aura: "soft"
};

export function ensureStaminaHUDDefaults(hudSettings: any) {
    if (!hudSettings) return;
    ensureVehicleHUDDefaults(hudSettings);
    ensureRaceHUDDefaults(hudSettings);

    if (hudSettings.showStamina === undefined) {
        hudSettings.showStamina = true;
    }
    if (hudSettings.staminaStyle === undefined) {
        hudSettings.staminaStyle = 'bar';
    }
    if (!hudSettings.staminaPos) {
        hudSettings.staminaPos = {
            left: "33.69%",
            top: "94.77%"
        };
    }
    if (hudSettings.staminaShowText === undefined) {
        hudSettings.staminaShowText = false;
    }
    if (hudSettings.staminaOrientation === undefined) {
        hudSettings.staminaOrientation = "horizontal";
    }
    if (hudSettings.staminaWidth === undefined) {
        hudSettings.staminaWidth = 277;
    }
    if (hudSettings.staminaHeight === undefined) {
        hudSettings.staminaHeight = 5;
    }

    if (hudSettings.layerOrder && !hudSettings.layerOrder.includes('stamina')) {
        const idx = hudSettings.layerOrder.indexOf('inventory');
        if (idx !== -1) {
            hudSettings.layerOrder.splice(idx, 0, 'stamina');
        } else {
            hudSettings.layerOrder.push('stamina');
        }
    }

    if (!hudSettings.hudAnchors) {
        hudSettings.hudAnchors = {};
    }
    if (!hudSettings.hudAnchors.stamina) {
        hudSettings.hudAnchors.stamina = {
            parentId: "inventory",
            pos: {
                left: "5.912%",
                top: "63.000%"
            }
        };
    }
}

export class PlayerConfigManager {
    selectedCameraProfileId: string | null = null;
    /** Last resolution of the player's camera (what controls the view and why); read by the camera panel. */
    lastCameraResolution: CameraResolution | null = null;
    sequenceCameraProfileId: string | null = null;
    /** Temporary match-clock override; it never changes the saved role assignment. */
    timedCameraProfileId: string | null = null;
    private lastAppliedRoleId: string | null = null;
    private warnedMissingAnchors?: Set<string>;
    game: any;
    profiles: any[];
    currentProfileId: string;
    assignments: any;
    spawnRole?: string;

    constructor(game: any) {
        this.game = game;
        this.profiles = [
            {
                id: "admin_tester",
                name: "ADMIN tester",
                maxHealth: 1000,
                speed: 20,
                runSpeed: 30,
                crouchSpeed: 10,
                independentSpeeds: false,
                staminaMax: 5.0,
                runRequireFullStamina: true,
                jumpForce: 10,
                respawns: -1,
                color: "#ff0000",
                canFly: true,
                maxMultiJumps: 1,
                jumpAnimationType: "none",
                fallAnimationType: "none",
                animationStyle: "classic",
                limbBending: "none",
                playerCollision: "push",
                gravityOrientation: "down",
                gravityTransitionDuration: 0.65,
                flashOnDamage: true,
                damageFlashIntensity: 0.8,
                respawnDelay: 3.0,
                explodeOnDeath: true,
                bodyPartsDuration: 30.0,
                skinMode: "player",
                skinUrl: DEFAULT_POLYGON_SKIN_URL,
                skinAssetId: null,
                cameraMode: "third-person-collision",
                cameraProfileId: STANDARD_CAMERA_PROFILE_ID,
                roleVisual: createRoleVisual(),
                statModes: {},
                hudSettings: {
                    showHealth: true,
                    healthStyle: "bar",
                    healthPos: {
                        left: "33.63%",
                        top: "96.99%"
                    },
                    healthShowText: false,
                    healthOrientation: "horizontal",
                    healthWidth: 515,
                    healthHeight: 5,
                    showJump: true,
                    jumpStyle: "bar",
                    jumpPos: {
                        left: "33.69%",
                        top: "95.88%"
                    },
                    jumpShowText: false,
                    jumpOrientation: "horizontal",
                    jumpWidth: 277,
                    jumpHeight: 5,
                    showStamina: true,
                    staminaStyle: "bar",
                    staminaPos: {
                        left: "33.69%",
                        top: "94.77%"
                    },
                    staminaShowText: false,
                    staminaOrientation: "horizontal",
                    staminaWidth: 277,
                    staminaHeight: 5,
                    showInventory: true,
                    inventorySlots: 9,
                    inventoryPos: {
                        left: "31.50%",
                        top: "88.17%"
                    },
                    inventorySlotSize: 50,
                    inventoryPadding: 10,
                    inventoryFreeLayout: false,
                    inventorySlotPositions: [],
                    inventorySlotAlignment: "top-center",
                    layerOrder: [
                        "health",
                        "jump",
                        "stamina",
                        "inventory"
                    ],
                    inventoryContainerWidth: 592,
                    inventoryContainerHeight: 94,
                    hudAnchors: {
                        jump: {
                            parentId: "inventory",
                            pos: {
                                left: "5.912%",
                                top: "73.620%"
                            }
                        },
                        stamina: {
                            parentId: "inventory",
                            pos: {
                                left: "5.912%",
                                top: "63.000%"
                            }
                        },
                        health: {
                            parentId: "inventory",
                            pos: {
                                left: "5.743%",
                                top: "84.259%"
                            }
                        }
                    },
                    hudConstraints: {
                        inventory: {
                            horizontal: "center",
                            vertical: "free",
                            offsetX: 0,
                            offsetY: 0
                        }
                    }
                }
            },
            {
                id: "default",
                name: "Jugador Estándar",
                maxHealth: 100,
                speed: 10,
                runSpeed: 15,
                crouchSpeed: 5,
                independentSpeeds: false,
                staminaMax: 5.0,
                runRequireFullStamina: true,
                jumpForce: 10,
                respawns: -1,
                color: "#ffffff",
                canFly: false,
                maxMultiJumps: 1,
                jumpAnimationType: "none",
                fallAnimationType: "none",
                animationStyle: "classic",
                limbBending: "none",
                playerCollision: "push",
                gravityOrientation: "down",
                gravityTransitionDuration: 0.65,
                skinMode: "player",
                skinUrl: DEFAULT_POLYGON_SKIN_URL,
                skinAssetId: null,
                cameraMode: "third-person-collision",
                cameraProfileId: STANDARD_CAMERA_PROFILE_ID,
                roleVisual: createRoleVisual(),
                statModes: {},
                hudSettings: {
                    showHealth: true,
                    healthStyle: "bar",
                    healthPos: {
                        left: "33.63%",
                        top: "96.99%"
                    },
                    healthShowText: false,
                    healthOrientation: "horizontal",
                    healthWidth: 515,
                    healthHeight: 5,
                    showJump: true,
                    jumpStyle: "bar",
                    jumpPos: {
                        left: "33.69%",
                        top: "95.88%"
                    },
                    jumpShowText: false,
                    jumpOrientation: "horizontal",
                    jumpWidth: 277,
                    jumpHeight: 5,
                    showStamina: true,
                    staminaStyle: "bar",
                    staminaPos: {
                        left: "33.69%",
                        top: "94.77%"
                    },
                    staminaShowText: false,
                    staminaOrientation: "horizontal",
                    staminaWidth: 277,
                    staminaHeight: 5,
                    showInventory: true,
                    inventorySlots: 9,
                    inventoryPos: {
                        left: "31.50%",
                        top: "88.17%"
                    },
                    inventorySlotSize: 50,
                    inventoryPadding: 10,
                    inventoryFreeLayout: false,
                    inventorySlotPositions: [],
                    inventorySlotAlignment: "top-center",
                    layerOrder: [
                        "health",
                        "jump",
                        "stamina",
                        "inventory"
                    ],
                    inventoryContainerWidth: 592,
                    inventoryContainerHeight: 94,
                    hudAnchors: {
                        jump: {
                            parentId: "inventory",
                            pos: {
                                left: "5.912%",
                                top: "73.620%"
                            }
                        },
                        stamina: {
                            parentId: "inventory",
                            pos: {
                                left: "5.912%",
                                top: "63.000%"
                            }
                        },
                        health: {
                            parentId: "inventory",
                            pos: {
                                left: "5.743%",
                                top: "84.259%"
                            }
                        }
                    },
                    hudConstraints: {
                        inventory: {
                            horizontal: "center",
                            vertical: "free",
                            offsetX: 0,
                            offsetY: 0
                        }
                    }
                }
            }
        ];
        this.currentProfileId = "admin_tester";
        this.assignments = {
            mode: "all",
            defaultProfileId: "admin_tester",
            teamProfiles: {},
            playerProfiles: {}
        };

        if (this.game && this.game.character) {
            this.applyConfiguration();
        }
    }

    getProfiles() {
        return this.profiles;
    }

    getProfile(id: string) {
        return this.profiles.find(p => p.id === id);
    }

    addProfile(name: string, primaryColor?: string) {
        const generateUUID = () => (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16); });
        const newProfile = {
            id: generateUUID(),
            name: name || "Nuevo Perfil",
            maxHealth: 100,
            speed: 10,
            runSpeed: 15,
            crouchSpeed: 5,
            independentSpeeds: false,
            staminaMax: 5.0,
            runRequireFullStamina: true,
            jumpForce: 10,
            respawns: -1,
            color: primaryColor ?? "#" + Math.floor(Math.random() * 16777215).toString(16).padStart(6,"0"),
            canFly: false,
            maxMultiJumps: 1,
            jumpAnimationType: "none",
            fallAnimationType: "none",
            animationStyle: "classic",
            limbBending: "none",
            playerCollision: "push",
            gravityOrientation: "down",
            gravityTransitionDuration: 0.65,
            skinMode: "player",
            skinUrl: DEFAULT_POLYGON_SKIN_URL,
            skinAssetId: null,
            cameraMode: "third-person-collision",
            cameraProfileId: this.hasStandardCameraProfile() ? STANDARD_CAMERA_PROFILE_ID : undefined,
            roleVisual: createRoleVisual(undefined, {
                ...DEFAULT_VISUAL_RULE,
                color: "#" + Math.floor(Math.random() * 16777215).toString(16).padStart(6, "0")
            }),
            statModes: {},
            hudSettings: {
                showHealth: true,
                healthStyle: "bar",
                healthPos: {
                    left: "33.63%",
                    top: "96.99%"
                },
                healthShowText: false,
                healthOrientation: "horizontal",
                healthWidth: 515,
                healthHeight: 5,
                showJump: true,
                jumpStyle: "bar",
                jumpPos: {
                    left: "33.69%",
                    top: "95.88%"
                },
                jumpShowText: false,
                jumpOrientation: "horizontal",
                jumpWidth: 277,
                jumpHeight: 5,
                showStamina: true,
                staminaStyle: "bar",
                staminaPos: {
                    left: "33.69%",
                    top: "94.77%"
                },
                staminaShowText: false,
                staminaOrientation: "horizontal",
                staminaWidth: 277,
                staminaHeight: 5,
                showInventory: true,
                inventorySlots: 9,
                inventoryPos: {
                    left: "31.50%",
                    top: "88.17%"
                },
                inventorySlotSize: 50,
                inventoryPadding: 10,
                inventoryFreeLayout: false,
                inventorySlotPositions: [],
                inventorySlotAlignment: "top-center",
                layerOrder: [
                    "health",
                    "jump",
                    "stamina",
                    "inventory"
                ],
                inventoryContainerWidth: 592,
                inventoryContainerHeight: 94,
                hudAnchors: {
                    jump: {
                        parentId: "inventory",
                        pos: {
                            left: "5.912%",
                            top: "73.620%"
                        }
                    },
                    stamina: {
                        parentId: "inventory",
                        pos: {
                            left: "5.912%",
                            top: "63.000%"
                        }
                    },
                    health: {
                        parentId: "inventory",
                        pos: {
                            left: "5.743%",
                            top: "84.259%"
                        }
                    }
                },
                hudConstraints: {
                    inventory: {
                        horizontal: "center",
                        vertical: "free",
                        offsetX: 0,
                        offsetY: 0
                    }
                }
            }
        };
        this.profiles.push(newProfile);
        this.broadcastUpdate();
        return newProfile;
    }

    removeProfile(id: string) {
        if (id === "default" || id === "admin_tester") return false;
        const idx = this.profiles.findIndex(p => p.id === id);
        if (idx !== -1) {
            this.profiles.splice(idx, 1);
            refreshSpawnColors(this);
            if (this.assignments.defaultProfileId === id) {
                this.assignments.defaultProfileId = "admin_tester";
            }
            this.broadcastUpdate();
            return true;
        }
        return false;
    }

    updateProfile(id: string, data: any) {
        const profile = this.getProfile(id);
        if (profile) {
            Object.assign(profile, data);
            if ("teamColor" in data || "color" in data) refreshSpawnColors(this);

            // Only apply configuration if the modified profile is the currently active one
            const currentActiveProfile = this.getCurrentProfile();
            if (currentActiveProfile && currentActiveProfile.id === id && Object.keys(data).some(key => key !== "initialInventory")) {
                this.applyConfiguration();
            }

            this.broadcastUpdate();
        }
    }

    setTeamProfile(teamId: string, profileId: string) {
        this.assignments.teamProfiles = {...this.assignments.teamProfiles,[teamId]:profileId};
        refreshSpawnColors(this);
        console.log(`Team ${teamId} assigned to profile ${profileId}`);
        this.applyConfiguration(); // the local player's role (and camera) may have changed too
        this.broadcastUpdate();
    }

    setDefaultProfile(profileId: string) {
        this.assignments.defaultProfileId = profileId;
        console.log(`Default profile assigned to ${profileId}`);
        this.applyConfiguration();
        this.broadcastUpdate();
    }

    setPlayerTeam(playerId: string, team: string) {
        const teams = this.assignments.playerTeams ??= {};
        if (team) teams[playerId] = team;
        else delete teams[playerId];
        this.broadcastUpdate();
    }

    setPlayerProfile(playerId: string, profileId: string) {
        if (!this.assignments.playerProfiles) this.assignments.playerProfiles = {};
        this.assignments.playerProfiles[playerId] = profileId;
        console.log(`Player ${playerId} assigned to profile ${profileId}`);
        // Other clients re-apply when the update arrives; the local player has to re-apply here.
        if (playerId === this.game?.networkManager?.playerId) this.applyConfiguration();
        this.broadcastUpdate();
    }

    getAssignments() {
        return this.assignments;
    }

    getCurrentProfile() {
        let defaultId = (this.game && this.game.gameMode === "editor") ? "admin_tester" : "default";
        let profileToApply = this.getProfile(defaultId);

        if (this.assignments.mode === "all") {
            const p = this.getProfile(this.assignments.defaultProfileId);
            if (p) profileToApply = p;
        } else if (this.assignments.mode === "random") {
            profileToApply = this.profiles[Math.floor(Math.random() * this.profiles.length)];
        }

        if (this.assignments.playerProfiles && this.game && this.game.networkManager && this.game.networkManager.playerId) {
            const myId = this.game.networkManager.playerId;
            const explicitProfileId = this.assignments.playerProfiles[myId];
            if (explicitProfileId) {
                const explicitP = this.getProfile(explicitProfileId);
                if (explicitP) profileToApply = explicitP;
            }
        }

        // If in editor, force admin_tester for the local player unless they explicitly set a test profile
        if (this.game && this.game.gameMode === "editor") {
            const myId = this.game.networkManager?.playerId || "local";
            if (!this.assignments.playerProfiles?.[myId]) {
                const adminP = this.getProfile("admin_tester");
                if (adminP) profileToApply = adminP;
            }
        }

        return (this.spawnRole && this.getProfile(this.spawnRole)) || profileToApply;
    }

    applyConfiguration() {
        if (!this.game.character) return;

        const profileToApply = this.getCurrentProfile();

        if (profileToApply) {
            this.applyToCharacter(this.game.character, profileToApply);
        }
    }

    applyToCharacter(character: any, profile: any) {
        if (!character) return;
        if (this.lastAppliedRoleId !== profile?.id) this.selectedCameraProfileId = null;
        this.lastAppliedRoleId = profile?.id ?? null;

        console.log("Applying Profile:", profile.name);

        if (character.setStats) {
            character.setStats({
                speed: profile.speed,
                runSpeed: profile.runSpeed !== undefined ? profile.runSpeed : (profile.speed || 10) * 1.5,
                crouchSpeed: profile.crouchSpeed !== undefined ? profile.crouchSpeed : (profile.speed || 10) * 0.5,
                independentSpeeds: !!profile.independentSpeeds,
                staminaMax: profile.staminaMax !== undefined ? profile.staminaMax : 5.0,
                runRequireFullStamina: !!profile.runRequireFullStamina,
                jumpForce: profile.jumpForce,
                maxHealth: profile.maxHealth,
                respawns: profile.respawns,
                canFly: profile.canFly,
                maxMultiJumps: profile.maxMultiJumps,
                jumpAnimationType: profile.jumpAnimationType,
                fallAnimationType: profile.fallAnimationType,
                playerCollision: profile.playerCollision,
                gravityOrientation: normalizeGravityOrientation(profile.gravityOrientation),
                gravityTransitionDuration: profile.gravityTransitionDuration,
                flashOnDamage: profile.flashOnDamage,
                respawnDelay: profile.respawnDelay,
                explodeOnDeath: profile.explodeOnDeath,
                bodyPartsDuration: profile.bodyPartsDuration,
                damageFlashIntensity: profile.damageFlashIntensity
            });
        } else {
            character.speed = profile.speed;
            character.jumpForce = profile.jumpForce;
        }

        if (this.game.hud && profile.hudSettings) {
            this.game.hud.createHUD(profile.hudSettings);

            if (character.currentHealth !== undefined) {
                this.game.hud.updateHealth(character.currentHealth, character.maxHealth);
            }
            if (character.maxMultiJumps !== undefined) {
                const jumpsLeft = character.maxMultiJumps - (character.jumpCount || 0);
                this.game.hud.updateJump(jumpsLeft, character.maxMultiJumps);
            }
            if (character.staminaMax !== undefined) {
                this.game.hud.updateStamina(character.stamina, character.staminaMax);
            }
        }

        const selectedSkin = getSelectedSkin(getStoredAuth());
        const useRoleSkin = profile.skinMode === "role";
        const skinUrl = useRoleSkin ? (profile.skinUrl || DEFAULT_POLYGON_SKIN_URL) : selectedSkin.url;
        character.activeSkinAssetId = useRoleSkin ? (profile.skinAssetId || null) : (selectedSkin.assetId || null);
        character.activeRoleId = profile.id;
        character.activeRoleName = profile.name;
        if (character.polygonModelSkin && character.polygonModelSkin.setSkinUrl) {
            character.polygonModelSkin.setSkinUrl(skinUrl);
        }

        if (character.polygonModelSkin) {
            if (character.polygonModelSkin.setAnimationStyle) {
                character.polygonModelSkin.setAnimationStyle(profile.animationStyle || "classic");
                if (character.polygonModelSkin.motion) character.polygonModelSkin.motion.autoSword = profile.proceduralSword !== false;
            }
            if (character.polygonModelSkin.setLimbBending) {
                character.polygonModelSkin.setLimbBending(profile.limbBending || "none");
            }
        }

        character.roleVisual = normalizeRoleVisual(profile.roleVisual);
        if (character.polygonModelSkin && character.polygonModelSkin.setRoleVisual) {
            character.polygonModelSkin.setRoleVisual(character.roleVisual.sameRole);
        }

        if (this.game.cameraController && profile.cameraMode) {
            this.game.cameraController.setCameraMode(profile.cameraMode, false);
        }
        this.refreshRoleCamera(profile);
    }

    /** Re-resolves the camera profile of the CURRENT role (also after gameConfig loads). */
    refreshRoleCamera(profile: any = this.getCurrentProfile()) {
        if (!this.game.cameraController) return;
        this.resolveRoleCamera(profile);
        // The camera panel listens to keep "Activa" and the test bar in step with what really controls the view.
        if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("viper:camera-resolved", { detail: this.lastCameraResolution }));
    }

    private resolveRoleCamera(profile: any) {
        const done = (source: CameraResolution["source"], profileId: string | null, reason: string | null = null, cameraName?: string) => { this.lastCameraResolution = { source, profileId, reason, cameraName }; this.game.cameraController.orientationSuppressed = source === "sequence" || source === "map-camera"; };
        this.game.cameraController.cycleCameraCallback ??= () => this.cycleCamera();
        const gameConfig = this.game.constructionMenu?.logicSystem?.gameConfig ?? this.game.logicSystem?.gameConfig ?? this.game.gameConfig ?? {};
        const profiles = normalizeCameraProfiles(gameConfig.cameraProfiles);
        const timedCamera = profiles.find((candidate) => candidate.id === this.timedCameraProfileId);
        const sequenceCamera = profiles.find((candidate) => candidate.id === this.sequenceCameraProfileId);
        const vehicleCamera = this.game.vehicleSystem?.mounted ? resolveVehicleCamera(profiles, profile) : null;
        if (timedCamera) {
            if (timedCamera.style === "fixed") {
                const anchor = findAnchorCamera(this.game.logicCameraSystem?.getLogicCameras?.() ?? [], timedCamera.anchorCameraId);
                if (anchor) { this.game.logicCameraSystem?.activateCamera(anchor, { gameplay: true }); done("sequence", timedCamera.id); return; }
                if (this.game.logicCameraSystem?.isViewingLogicCamera && this.game.logicCameraSystem?.activeGameplayCamera) this.game.logicCameraSystem.deactivateCamera();
                this.game.cameraController.applyProfile(null);
                done("engine", null, "la cámara fija de la fase temporal no existe");
                return;
            }
            if (this.game.logicCameraSystem?.isViewingLogicCamera && this.game.logicCameraSystem?.activeGameplayCamera) this.game.logicCameraSystem.deactivateCamera();
            this.game.cameraController.applyProfile(timedCamera);
            done("sequence", timedCamera.id);
            return;
        }
        if (vehicleCamera) {
            if (this.game.logicCameraSystem?.isViewingLogicCamera && this.game.logicCameraSystem?.activeGameplayCamera) this.game.logicCameraSystem.deactivateCamera();
            this.game.cameraController.applyProfile(vehicleCamera);
            done("vehicle", vehicleCamera.id);
            return;
        }
        if (sequenceCamera) {
            const camera = resolveRoleCamera({ profiles, roleProfile: { cameraProfileId: sequenceCamera.id } });
            if (camera.profile?.style === "fixed") {
                const anchor = findAnchorCamera(this.game.logicCameraSystem?.getLogicCameras?.() ?? [], camera.profile.anchorCameraId);
                if (anchor) { this.game.logicCameraSystem?.activateCamera(anchor, { gameplay: true }); done("sequence", sequenceCamera.id); return; }
                if (this.game.logicCameraSystem?.isViewingLogicCamera && this.game.logicCameraSystem?.activeGameplayCamera) this.game.logicCameraSystem.deactivateCamera();
                this.game.cameraController.applyProfile(null);
                done("engine", null, "la cámara del mapa de la secuencia no existe");
                return;
            }
            if (this.game.logicCameraSystem?.isViewingLogicCamera && this.game.logicCameraSystem?.activeGameplayCamera) this.game.logicCameraSystem.deactivateCamera();
            this.game.cameraController.applyProfile(sequenceCamera);
            done("sequence", sequenceCamera.id);
            return;
        }
        const zone = this.game.logicCameraSystem?.resolveCameraZone?.(false);
        if (zone?.camera) {
            this.game.logicCameraSystem.activateCamera(zone.camera, { gameplay: true });
            const zoneName = zone.zone?.name || zone.zone?.cameraId || "zona";
            done("map-camera", zone.camera.userData?.uuid ?? zone.zone.cameraId, `zona: ${zoneName}`, zoneName);
            return;
        }
        const effectiveProfile = profiles.length === 0 && profile?.cameraProfileId === STANDARD_CAMERA_PROFILE_ID
            ? { ...profile, cameraProfileId: "" }
            : profile;
        const camera = resolveRoleCamera({ profiles, roleProfile: effectiveProfile, selectedId: this.selectedCameraProfileId });
        const source = camera.profile && camera.profile.id !== profile?.cameraProfileId ? "selected" : "role";
        if (camera.profile?.style === "fixed") {
            const objects = this.game.logicCameraSystem?.getLogicCameras?.() ?? [];
            const anchor = findAnchorCamera(objects, camera.profile.anchorCameraId);
            if (anchor) {
                this.game.logicCameraSystem?.activateCamera(anchor, { gameplay: true });
                done("map-camera", camera.profile.id, zone?.reason || null);
                return;
            }
            // Missing map camera: warn once and fall back to the engine camera, never to stale third-person values.
            this.warnedMissingAnchors ??= new Set<string>();
            if (!this.warnedMissingAnchors.has(camera.profile.id)) { this.warnedMissingAnchors.add(camera.profile.id); console.warn(`[camera] La cámara del mapa del perfil "${camera.profile.name}" no existe; se usa la del motor.`); trackEngine("camera", "invalid_state"); }
            if (this.game.logicCameraSystem?.isViewingLogicCamera && this.game.logicCameraSystem?.activeGameplayCamera) this.game.logicCameraSystem.deactivateCamera();
            this.game.cameraController.applyProfile(null);
            done("engine", null, "la cámara del mapa de este perfil no existe");
            return;
        }
        if (this.game.logicCameraSystem?.isViewingLogicCamera && this.game.logicCameraSystem?.activeGameplayCamera) this.game.logicCameraSystem.deactivateCamera();
        this.game.cameraController.applyProfile(camera.profile);
        done(camera.profile ? source : "engine", camera.profile?.id ?? null, camera.reason || zone?.reason || null);
    }

    setSequenceCamera(id: string | null) {
        this.sequenceCameraProfileId = id;
        this.refreshRoleCamera();
    }

    setTimedCameraProfile(id: string | null) {
        this.timedCameraProfileId = id;
        this.refreshRoleCamera();
    }

    cycleCamera() {
        const gameConfig = this.game.constructionMenu?.logicSystem?.gameConfig ?? this.game.logicSystem?.gameConfig ?? this.game.gameConfig ?? {};
        const profile = this.getCurrentProfile();
        const next = cycleAllowedCamera(gameConfig.cameraProfiles, profile, this.selectedCameraProfileId ?? profile?.cameraProfileId);
        if (!next) return false;
        this.selectedCameraProfileId = next;
        this.refreshRoleCamera(profile);
        return true;
    }

    private hasStandardCameraProfile(): boolean {
        const gameConfig = this.game?.constructionMenu?.logicSystem?.gameConfig ?? this.game?.logicSystem?.gameConfig ?? this.game?.gameConfig ?? {};
        return normalizeCameraProfiles(gameConfig.cameraProfiles).some((profile) => profile.id === STANDARD_CAMERA_PROFILE_ID);
    }

    saveData() {
        return {
            profiles: this.profiles,
            assignments: this.assignments
        };
    }

    loadData(data: any) {
        if (!data) return;
        if (data.profiles) {
            this.profiles = data.profiles.map((profile: any) => {
                const merged = {
                    skinMode: "player",
                    skinUrl: DEFAULT_POLYGON_SKIN_URL,
                    skinAssetId: null,
                    roleVisual: createRoleVisual(),
                    gravityOrientation: "down",
                    gravityTransitionDuration: 0.65,
                    cameraMode: "third-person-collision",
                    animationStyle: "classic",
                    limbBending: "none",
                    ...profile
                };

                // Ensure stamina HUD settings defaults are initialized
                if (!merged.hudSettings) {
                    merged.hudSettings = {};
                }
                ensureStaminaHUDDefaults(merged.hudSettings);

                if (merged.runSpeed === undefined) {
                    merged.runSpeed = (merged.speed || 10) * 1.5;
                }
                if (merged.crouchSpeed === undefined) {
                    merged.crouchSpeed = (merged.speed || 10) * 0.5;
                }
                if (merged.independentSpeeds === undefined) {
                    merged.independentSpeeds = false;
                }
                if (merged.staminaMax === undefined) {
                    merged.staminaMax = 5.0;
                }
                if (merged.runRequireFullStamina === undefined) {
                    merged.runRequireFullStamina = true;
                }
                if (merged.flashOnDamage === undefined) {
                    merged.flashOnDamage = true;
                }
                if (merged.damageFlashIntensity === undefined) {
                    merged.damageFlashIntensity = 0.8;
                }
                if (merged.respawnDelay === undefined) {
                    merged.respawnDelay = 3.0;
                }
                if (merged.explodeOnDeath === undefined) {
                    merged.explodeOnDeath = true;
                }
                if (merged.bodyPartsDuration === undefined) {
                    merged.bodyPartsDuration = 30.0;
                }
                return merged;
            });
        }
        if (data.assignments) {
            this.assignments = data.assignments;
            if (!this.assignments.defaultProfileId) {
                this.assignments.defaultProfileId = "admin_tester";
            }
        } else {
            this.assignments = {
                mode: "all",
                defaultProfileId: "admin_tester",
                teamProfiles: {},
                playerProfiles: {}
            };
        }
        if (this.game && this.game.character) {
            this.applyConfiguration();
        }
        refreshSpawnColors(this);
        console.log("Player Config Loaded", this.profiles);
    }

    broadcastUpdate() {
        if (this.game && this.game.networkManager) {
            this.game.networkManager.sendPlayerConfigUpdate(this.saveData());
        }
    }
}

function normalizeRoleVisual(value: any) {
    const visual = value && typeof value === "object" ? value : {};
    if (visual.sameRole || visual.otherRole) {
        return {
            sameRole: normalizeVisualRule(visual.sameRole),
            otherRole: normalizeVisualRule(visual.otherRole)
        };
    }
    const legacy = normalizeVisualRule(visual);
    return {
        sameRole: { ...legacy },
        otherRole: { ...legacy }
    };
}

function normalizeVisualRule(value: any) {
    const visual = value && typeof value === "object" ? value : {};
    return {
        type: ["none", "color", "aura", "color_aura", "outline"].includes(visual.type) ? visual.type : "none",
        color: typeof visual.color === "string" ? visual.color : "#ffffff",
        aura: ["soft", "pulse", "ring"].includes(visual.aura) ? visual.aura : "soft"
    };
}

function createRoleVisual(sameRole?: any, otherRole?: any) {
    return {
        sameRole: normalizeVisualRule(sameRole || DEFAULT_VISUAL_RULE),
        otherRole: normalizeVisualRule(otherRole || DEFAULT_VISUAL_RULE)
    };
}
