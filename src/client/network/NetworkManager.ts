import type { DayControl, DaySignal, DayState } from "../../../server/shared/daySync";
import type { ShotLiquid } from "../../../server/shared/shotLiquid";
import type { ShotBlast } from "../../../server/shared/shotBlast";
import type { ShotStyle } from "../../../server/shared/shotStyle";
import * as THREE from "three";
import { RemotePlayer } from "./RemotePlayer";
import { randomPlayerNames } from "../data/playerNames";
import { parsePlayerKilledEvent, type PlayerKilledEvent } from "./deathEventSchema";
import { parseMatchUpdate, type MatchUpdate } from "./matchEventSchema";
import { getStoredAuth } from "../platform/auth";
import { trackEngine } from "../platform/telemetry";
import type { JoinRejection } from "../../../server/shared/platformContract";

export class NetworkManager {
    scene: any;
    world: any;
    roomId: any;
    socket: any;
    playerId: any;
    playerName: any;
    raceSession?: string;
    private circuitTestSessions = false;
    private pendingCircuitStarts = new Map<string, { roadId: string; testId: string }>();
    remotePlayers: Map<any, any>;
    onConnected: any;
    isConnected: boolean;
    serverUrl: any;
    updateRate: number;
    lastUpdateTime: number;
    onChatMessage: any;
    showPlayerNames: boolean;
    onEditorPlace: any;
    onEditorRemove: any;
    onEditorUpdate: any;
    collaborativeMode: boolean;
    editorSession = false;
    editingLobby = false;
    private spaceSerial = 0;
    switchingSpace = false;
    onEditorPatch?: (message:any)=>void;
    play?: import("../../../server/shared/playRoom").RoomRules;
    onRoomEvent?: (event:import("../../../server/shared/playRoom").RoomEvent)=>void;
    onRoomLost?: ()=>void;
    onGameConfigUpdate: any;
    onPlayerConfigUpdate: any;
    onSimulationControl: any;
    onDayWelcome?: (snapshot?: DayState) => void;
    onDayState?: (state: DayState) => void;
    onDaySignal?: (event: DaySignal) => void;
    onDayUnavailable?: () => void;
    onResumePosition?: (p: { x: number; y: number; z: number }) => void;
    supportsRoomDay = false;
    supportsFlow = false;
    flowVersion = 0;
    private joinSent = 0;
    private pulseSerial = 0;
    private syncSerial = 0;
    private syncSent = 0;
    private supportsMatchSync = false;
    private suspended = false;
    get awaitingMatch() { return this.suspended || this.syncSent > 0; }
    onRequestMapSync: any;
    onMapSyncData: any;
    onPlayerShoot: any;
    private lastClockProbe = 0;
    private serverOffset: number | null = null;
    onPlayerAction: any;
    onGroundItemsSync: any;
    particleSystem: any;
    reconnectEnabled: boolean;
    localRoleId: any;
    lastWeapon?:string|null;
    onFireSurface?: (v:import("../../../server/shared/vortex").Vortex)=>void;
    onFire?: (field:import("../../../server/shared/vortexFire").FireField)=>void;
    onBlade?: (event:import("../../../server/shared/sword").BladeCue|import("../../../server/shared/sword").BladeHit)=>void;
    riftSync=false;
    riftPhysics=false;
    onRiftFall?: (frame:import("../../../server/shared/rift").FallFrame)=>void;
    onRiftImpact?: (hit:import("../../../server/shared/rift").DebrisImpact)=>void;
    onRiftDebris?: (frame:import("../../../server/shared/rift").DebrisFrame)=>void;
    onRifts?: (state:import("../../../server/shared/rift").RiftSync)=>void;
    onPaint?: (message:import("../../../server/shared/PaintGrid").PaintMessage)=>void;
    private paintSequence=0;
    /** Server-verified kill events (already validated by parsePlayerKilledEvent). */
    onPlayerKilled: ((event: PlayerKilledEvent) => void) | null = null;
    onPlayerLeft?: (playerId: string) => void;
    onPlayerRespawned: ((playerId: string) => void) | null = null;
    /** The server refused this room (private, full or unavailable). There is no reconnection after it. */
    onJoinRejected: ((reason: JoinRejection) => void) | null = null;
    onMatchUpdate: ((update: MatchUpdate) => void) | null = null;
    /** Characters of the map (see ActorNet). */
    onActorMessage: ((message: any) => void) | null = null;
    /** Server-tracked dead players. Never derived from client-reported state. */
    readonly deadPlayerIds = new Set<string>();
    /** Recent verified kills in this room, newest last (for kill feeds). */
    readonly recentKills: PlayerKilledEvent[] = [];

    constructor(scene: any, world: any, roomId: any, onConnected?: any) {
        this.scene = scene;
        this.world = world;
        this.roomId = roomId;
        this.socket = null;
        this.playerId = null;
        this.remotePlayers = new Map();
        this.onConnected = onConnected;
        this.isConnected = false;
        this.serverUrl = null;

        this.updateRate = 1000 / 20;
        this.lastUpdateTime = 0;

        this.onChatMessage = null;
        this.showPlayerNames = true;

        this.onEditorPlace = null;
        this.onEditorRemove = null;
        this.onEditorUpdate = null;
        this.collaborativeMode = false;

        this.onGameConfigUpdate = null;
        this.onPlayerConfigUpdate = null;
        this.onSimulationControl = null;

        this.onRequestMapSync = null;
        this.onMapSyncData = null;

        this.onPlayerShoot = null;
        this.onPlayerAction = null;
        this.onGroundItemsSync = null;
        this.reconnectEnabled = false;
        this.localRoleId = null;
    }

    connect(serverUrl: string) {
        this.serverUrl = serverUrl;
        this.reconnectEnabled = true;

        try {
            const socket = new WebSocket(serverUrl);
            this.socket = socket;

            socket.onopen = () => {
                if (this.socket !== socket) { socket.close(); return; }
                console.log(`[Network] Connected to server. Joining room: ${this.roomId}`);
                this.isConnected = true;
                if (this.roomId) {
                    let playerName = localStorage.getItem("playerName") || sessionStorage.getItem("tempPlayerName");
                    if (!playerName) {
                        const randomIndex = Math.floor(Math.random() * randomPlayerNames.length);
                        playerName = randomPlayerNames[randomIndex];
                        sessionStorage.setItem("tempPlayerName", playerName);
                    }
                    this.joinSent = Date.now();
                    const resumeToken = sessionStorage.getItem("match-resume:" + (this.play?"play:":"") + this.roomId);
                    this.socket.send(JSON.stringify({ type: "joinRoom", roomId: this.roomId, playerName, editor: this.editorSession, editingLobby:this.editingLobby, play:this.play, resumeToken, token:getStoredAuth()?.session.token }));
                }
            };

            socket.onmessage = (event: MessageEvent) => {
                if (this.socket !== socket) return;
                const message = JSON.parse(event.data);
                this.handleMessage(message);
            };

            socket.onclose = () => {
                if (this.socket !== socket) return;
                console.log("[Network] Disconnected from server");
                if (this.reconnectEnabled) trackEngine("network", this.isConnected ? "disconnected" : "connect_failed");
                this.isConnected = false;
                this.switchingSpace = false;
                this.supportsRoomDay = false;
                this.suspended = false;
                this.syncSent = 0;
                this.onRoomLost?.();
                this.onDayUnavailable?.();
                this.playerId = null;

                this.remotePlayers.forEach((player) => {
                    player.dispose();
                });
                this.remotePlayers.clear();
                this.deadPlayerIds.clear();
                this.recentKills.length = 0;

                setTimeout(() => {
                    if (this.socket === socket && this.reconnectEnabled && this.serverUrl) {
                        console.log("[Network] Attempting to reconnect...");
                        this.connect(this.serverUrl);
                    }
                }, 3000);
            };

            this.socket.onerror = (error: Event) => {
                console.error("[Network] WebSocket error:", error);
            };
        } catch (error) {
            this.onDayUnavailable?.();
            console.error("[Network] Failed to connect:", error);
        }
    }

    switchEditorSpace(lobby:boolean,position?:{x:number;y:number;z:number}) {
        if (!this.editorSession || this.editingLobby===lobby) return;
        this.editingLobby=lobby;
        this.resetStagePeers();
        this.deadPlayerIds.clear();
        this.recentKills.length=0;
        this.syncSent=0;
        this.suspended=false;
        if (this.isConnected && this.socket?.readyState===WebSocket.OPEN) {
            this.switchingSpace=true;
            this.socket.send(JSON.stringify({type:"editorSpace",space:lobby?"lobby":"game",serial:++this.spaceSerial,position}));
        }
    }

    handleMessage(message: any) {
        if (this.editorSession) {
            if (message.type==="editorSpaceReady") {
                if(message.serial!==this.spaceSerial)return;
                this.switchingSpace=false;
                this.raceSession=message.raceSession;
                this.onDayWelcome?.(message.state);
                return;
            }
            // Edits sent before a switch still belong to the original canvas.
            if(message.space && message.type!=="playerConfigUpdate" &&
              (message.type==="broadcastMapSync" || message.type==="editorEnvironment" || message.space!==(this.editingLobby?"lobby":"game"))){
                this.onEditorPatch?.(message);
                return;
            }
            if(this.switchingSpace && !message.space && !["welcome","requestMapSync","mapSyncData"].includes(message.type))return;
        }
        if (this.play && ["editorPlace","editorRemove","editorUpdate","gameConfigUpdate","playerConfigUpdate","broadcastMapSync","mapSyncData"].includes(message.type)) return;
        if (this.play && ["spawnVehicles","playStage","stagePlan","playStatus","playDenied","portalCorrection"].includes(message.type)) {
            this.onRoomEvent?.(message);
            return;
        }
        const ownEcho = message.type === "bladeCue" && message.echo?.owner === this.playerId;
        if (this.awaitingMatch && !ownEcho && (["fireSurface", "vortexFire", "bladeCue", "bladeHit", "daySignal", "dayState", "playerUpdate", "playerShoot", "riftState", "riftDebris", "riftImpact", "riftFall"].includes(message.type) ||
            message.type === "playerAction" && message.actionType === "spawn-effect")) return;
        switch (message.type) {
            case "matchSynced": {
                if (message.id !== this.syncSerial || this.suspended) return;
                const now = Date.now();
                this.serverOffset = message.serverTime - now + Math.min(500, Math.max(0, now - this.syncSent) / 2);
                this.syncSent = 0;
                if (message.state) this.onDayState?.(message.state);
                if (message.rifts) this.onRifts?.(message.rifts);
                for (const p of message.players) {
                    if (p.id === this.playerId) {
                        if (message.state?.plan?.linked) this.onResumePosition?.(p.position);
                        continue;
                    }
                    this.updateRemotePlayer(p.id, p.position, p.rotation, p.state);
                    const remote = this.remotePlayers.get(p.id);
                    if (remote) {
                        remote.currentPosition.copy(remote.targetPosition);
                        remote.currentRotation = p.rotation;
                    }
                }
                break;
            }
            case "fireSurface":this.onFireSurface?.(message.vortex);break;
            case "vortexFire":this.onFire?.(message.field);break;
            case "bladeCue":case "bladeHit":this.onBlade?.(message);break;
            case "riftFall":this.onRiftFall?.(message);break;
            case "riftImpact":this.onRiftImpact?.(message);break;
            case "riftDebris":this.onRiftDebris?.(message);break;
            case "riftState":this.onRifts?.(message);break;
            case "paintErase": case "paintStart": case "paintTile": case "paintObjects": case "paintSpot":
                this.onPaint?.(message);
                break;
            case "shotClock": {
                const now = Date.now();
                const rtt = now - this.lastClockProbe;
                if (message.clockProbe === this.lastClockProbe && Number.isFinite(message.serverTime) && rtt >= 0 && rtt < 1000) {
                    const sample = message.serverTime - now + rtt * 0.5;
                    this.serverOffset = this.serverOffset == null || Math.abs(this.serverOffset - sample) > 1000 ? sample : this.serverOffset * 0.8 + sample * 0.2;
                }
                break;
            }
            case "joinRejected":
                this.reconnectEnabled = false;
                this.onJoinRejected?.(message.reason);
                break;
            case "welcome": {
                const now = Date.now();
                const rtt = now - this.joinSent;
                this.lastClockProbe = 0;
                this.serverOffset = Number.isFinite(message.serverTime)
                    ? message.serverTime - now + (rtt >= 0 && rtt < 1000 ? rtt / 2 : 0)
                    : null;
                this.pendingCircuitStarts.clear();
                this.riftSync=message.riftSync===true;
                this.riftPhysics=message.riftPhysics===true;
                this.circuitTestSessions = message.circuitTestSessions === true;
                this.playerId = message.playerId;
                this.playerName = message.playerName;
                this.raceSession = message.raceSession;
                this.syncSent = 0;
                this.suspended = false;
                if (message.resumeToken && typeof sessionStorage !== "undefined") sessionStorage.setItem("match-resume:" + (this.play?"play:":"") + this.roomId, message.resumeToken);
                this.supportsRoomDay = message.daySync === true;
                this.supportsMatchSync = message.matchSync === true;
                this.flowVersion = message.flowVersion ?? 0;
                this.supportsFlow = this.flowVersion >= 1;
                if (this.supportsRoomDay) {
                    if (message.resumePosition && message.dayState?.plan?.linked) this.onResumePosition?.(message.resumePosition);
                    this.onDayWelcome?.(message.dayState);
                    if (typeof document !== "undefined" && document.hidden) this.syncMatch(true);
                }
                else this.onDayUnavailable?.();
                console.log(`[Network] Assigned player ID: ${this.playerId}, Name: ${this.playerName}`);
                if (this.onConnected) {
                    this.onConnected(this.playerId);
                }
                break;
            }

            case "playerJoined":
                if (message.playerId !== this.playerId) {
                    this.addRemotePlayer(message.playerId, message.name, message.position, message.rotation);
                    console.log(`[Network] Player ${message.name || message.playerId} joined`);
                }
                break;

            case "playerLeft":
                this.pendingCircuitStarts.delete(message.playerId);
                this.deadPlayerIds.delete(message.playerId);
                this.removeRemotePlayer(message.playerId);
                this.onPlayerLeft?.(message.playerId);
                console.log(`[Network] Player ${message.playerId} left`);
                break;

            case "playerUpdate":
                if (message.playerId !== this.playerId) {
                    this.updateRemotePlayer(message.playerId, message.position, message.rotation, message.state);
                }
                break;

            case "gameState":
                message.players.forEach((playerData: any) => {
                    if (playerData.alive === false) this.deadPlayerIds.add(playerData.id);
                    else this.deadPlayerIds.delete(playerData.id);
                    if (playerData.id !== this.playerId) {
                        if (!this.remotePlayers.has(playerData.id)) {
                            this.addRemotePlayer(playerData.id, playerData.name, playerData.position, playerData.rotation);
                        }
                        this.updateRemotePlayer(playerData.id, playerData.position, playerData.rotation, playerData.state);
                    }
                });
                break;

            case "chat":
                if (this.onChatMessage) {
                    this.onChatMessage(message.playerId, message.playerName, message.message);
                }
                break;

            case "editorPlace":
                if (this.onEditorPlace && message.data) {
                    this.onEditorPlace(message.data);
                }
                break;

            case "editorRemove":
                if (this.onEditorRemove && message.uuid) {
                    this.onEditorRemove(message.uuid);
                }
                break;

            case "editorUpdate":
                if (this.onEditorUpdate && message.uuid && message.transform) {
                    this.onEditorUpdate(message.uuid, message.transform);
                }
                break;

            case "gameConfigUpdate":
                if (this.onGameConfigUpdate && message.configData) {
                    this.onGameConfigUpdate(message.configData);
                }
                break;

            case "playerConfigUpdate":
                if (this.onPlayerConfigUpdate && message.configData) {
                    this.onPlayerConfigUpdate(message.configData);
                }
                break;

            case "dayState":
                if (this.supportsRoomDay) this.onDayState?.(message);
                break;
            case "daySignal":
                if (this.supportsRoomDay) {
                    if (this.supportsMatchSync && message.serverTime && this.serverNow() - message.serverTime > 2000 && this.isConnected) this.syncMatch(false);
                    else this.onDaySignal?.(message);
                }
                break;

            case "simulationControl":
                if (this.onSimulationControl && message.action) {
                    this.onSimulationControl(message.action, message.state);
                }
                break;

            case "requestMapSync":
                if (this.onRequestMapSync) {
                    this.onRequestMapSync(message.targetId);
                }
                break;

            case "mapSyncData":
                if (this.onMapSyncData && message.mapData) {
                    this.onMapSyncData(message.mapData);
                }
                break;

            case "broadcastMapSync":
                if (this.onMapSyncData && message.mapData) {
                    console.log("[Network] Map sync data received via broadcast");
                    this.onMapSyncData(message.mapData);
                }
                break;

            case "playerShoot":
                if (this.onPlayerShoot && message.playerId !== this.playerId) {
                    this.onPlayerShoot(
                        message.playerId,
                        message.startPos,
                        message.direction,
                        message.projectileType,
                        message.speed,
                        message.damage,
                        message.drop,
                        message.rebote,
                        message.hasImpactEffect,
                        message.hasTracer,
                        message.hasTrajectoryLine,
                        message.customTracerVFX,
                        message.customImpactVFX,
                        message.tracerDestroyOnCollision,
                        message.tracerStayForever,
                        message.tracerCollisionVFX,
                        {
                            maxBounces: message.maxBounces,
                            liquid: message.liquid,
                            blast: message.blast,
                            shotStyle: message.shotStyle,
                            latency: this.serverOffset != null && Number.isFinite(message.firedAt)
                                ? Math.max(0, Math.min(120, Date.now() + this.serverOffset - message.firedAt)) / 1000 : 0,
                            projectileId: typeof message.projectileId === "string" ? message.projectileId : null,
                            weaponId: typeof message.weaponId === "string" ? message.weaponId : null,
                            weaponLabel: typeof message.weaponLabel === "string" ? message.weaponLabel : null,
                        }
                    );
                }
                break;

            case "playerKilled": {
                const event = parsePlayerKilledEvent(message);
                if (!event) {
                    console.warn("[Network] Dropped malformed playerKilled event");
                    break;
                }
                this.deadPlayerIds.add(event.victimId);
                this.recentKills.push(event);
                if (this.recentKills.length > 20) this.recentKills.shift();
                this.onPlayerKilled?.(event);
                break;
            }

            case "matchUpdate": {
                const update = parseMatchUpdate(message);
                if (!update) break;
                this.onMatchUpdate?.(update);
                break;
            }

            case "actor":
                this.onActorMessage?.(message);
                break;

            case "playerRespawned":
                if (typeof message.playerId === "string") {
                    this.deadPlayerIds.delete(message.playerId);
                    this.onPlayerRespawned?.(message.playerId);
                }
                break;

            case "playerAction":
                if (!this.circuitTestSessions && this.editorSession && message.playerId !== this.playerId) {
                    const { playerId, actionType, data } = message;
                    if (actionType === "editorCircuitSession") {
                        if (typeof data?.roadId !== "string" || !data.roadId || data.roadId.length > 128 ||
                            typeof data.testId !== "string" || !data.testId || data.testId.length > 64) return;
                        if (data.stop === true) {
                            this.pendingCircuitStarts.delete(playerId);
                            this.onPlayerAction?.(playerId, "editorCircuitTest", data);
                        } else {
                            this.pendingCircuitStarts.set(playerId, { roadId: data.roadId, testId: data.testId });
                        }
                        return;
                    }
                    if (actionType === "editorCircuitTest") {
                        const pending = this.pendingCircuitStarts.get(playerId);
                        this.pendingCircuitStarts.delete(playerId);
                        if (!data?.testId && pending && pending.roadId === data?.roadId) data.testId = pending.testId;
                    }
                }
                if (
                    this.onPlayerAction &&
                    (message.playerId !== this.playerId || message.actionType === "pickupItem" || message.actionType === "pickupDenied" ||
                        (message.actionType === "checkpointProgress" && message.data?.receipt === true))
                ) {
                    this.onPlayerAction(message.playerId, message.actionType, message.data);
                }
                break;

            case "groundItemsSync":
                if (this.onGroundItemsSync) {
                    this.onGroundItemsSync(message.items || []);
                }
                break;
        }
    }

    addRemotePlayer(playerId: any, playerName: any, position: any, rotation: any) {
        if (this.remotePlayers.has(playerId)) return;

        const spawnPosition = new THREE.Vector3(
            position?.x || Math.random() * 10 - 5,
            position?.y || 0,
            position?.z || Math.random() * 10 - 5,
        );

        const remotePlayer = new RemotePlayer(this.scene, this.world, playerId, playerName, spawnPosition);
        remotePlayer.localRoleId = this.localRoleId;
        if (this.particleSystem) {
            remotePlayer.particleSystem = this.particleSystem;
        }
        if (rotation !== undefined) {
            remotePlayer.setRotation(rotation);
        }
        remotePlayer.setLabelVisibility(this.showPlayerNames);
        this.remotePlayers.set(playerId, remotePlayer);
    }

    resetStagePeers() {
        for (const id of this.remotePlayers.keys()) {
            this.removeRemotePlayer(id);
            this.onPlayerLeft?.(id);
        }
        this.pendingCircuitStarts.clear();
    }

    removeRemotePlayer(playerId: any) {
        const player = this.remotePlayers.get(playerId);
        if (player) {
            player.dispose();
            this.remotePlayers.delete(playerId);
        }
    }

    updateRemotePlayer(playerId: any, position: any, rotation: any, state: any) {
        let player = this.remotePlayers.get(playerId);

        if (!player) {
            this.addRemotePlayer(playerId, playerId.slice(-4), position, rotation);
            player = this.remotePlayers.get(playerId);
        }

        if (player) {
            player.localRoleId = this.localRoleId;
            player.setTargetPosition(position.x, position.y, position.z);
            player.setRotation(rotation);
            if (state) {
                player.setState(state);
            }
        }
    }

    sendPlayerUpdate(position: any, rotation: any, state: any) {
        if (!this.isConnected || !this.socket || this.socket.readyState !== WebSocket.OPEN) return false;

        const now = Date.now();
        if (now - this.lastUpdateTime < this.updateRate) return false;
        this.lastUpdateTime = now;
        this.lastWeapon = state.equippedWeapon;
        const probe = now - this.lastClockProbe >= 5000;
        if (probe) this.lastClockProbe = now;

        const message = {
            type: "playerUpdate",
            ...(probe ? { clockProbe: now } : {}),
            position: {
                x: position.x,
                y: position.y,
                z: position.z,
            },
            rotation: rotation,
            state: state,
        };

        this.socket.send(JSON.stringify(message));
        return true;
    }

    update(dt: number, spectatorOptions?: { cameraPosition?: { x: number; y: number; z: number }; quality?: "full" | "balanced" | "low"; targetPlayerId?: string | null }) {
        this.remotePlayers.forEach((player) => {
            let skipDetailedAnimation = false;
            const isObservedTarget = Boolean(spectatorOptions?.targetPlayerId && player.playerId === spectatorOptions.targetPlayerId);
            if (!isObservedTarget && spectatorOptions?.cameraPosition && spectatorOptions.quality !== "full") {
                const dx = player.currentPosition.x - spectatorOptions.cameraPosition.x;
                const dy = player.currentPosition.y - spectatorOptions.cameraPosition.y;
                const dz = player.currentPosition.z - spectatorOptions.cameraPosition.z;
                const distanceSq = dx * dx + dy * dy + dz * dz;
                const animationRange = spectatorOptions.quality === "low" ? 28 : 55;
                skipDetailedAnimation = distanceSq > animationRange * animationRange;
            }
            player.update(dt, skipDetailedAnimation);
        });
    }

    getPlayerCount() {
        return this.remotePlayers.size + (this.isConnected ? 1 : 0);
    }

    disconnect() {
        this.supportsRoomDay = false;
        this.reconnectEnabled = false;
        if (this.socket) {
            this.socket.close();
            this.socket = null;
        }
        this.isConnected = false;
        this.serverUrl = null;
        this.playerId = null;
        this.remotePlayers.forEach((player) => player.dispose());
        this.remotePlayers.clear();
    }

    sendChatMessage(text: string) {
        if (!this.isConnected || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;

        const message = {
            type: "chat",
            text: text,
        };
        this.socket.send(JSON.stringify(message));
    }

    sendEditorEnvironment(patch:Record<string,unknown>) {
        if (!this.editorSession || !this.isConnected || this.socket?.readyState!==WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({type:"editorEnvironment",patch}));
    }

    sendEditorPlace(objectData: any,mainBase=false) {
        if (!this.isConnected || !this.collaborativeMode) return;
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({ type: "editorPlace", data: objectData, mainBase }));
    }

    sendEditorRemove(uuid: any) {
        if (!this.isConnected || !this.collaborativeMode) return;
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({ type: "editorRemove", uuid }));
    }

    sendEditorUpdate(uuid: any, transform: any) {
        if (!this.isConnected || !this.collaborativeMode) return;
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({ type: "editorUpdate", uuid, transform }));
    }

    sendGameConfigUpdate(configData: any) {
        if (!this.isConnected || !this.collaborativeMode) return;
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({
            type: "gameConfigUpdate",
            configData: configData
        }));
    }

    sendPlayerConfigUpdate(configData: any) {
        if (!this.isConnected || !this.collaborativeMode) return;
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({
            type: "playerConfigUpdate",
            configData: configData
        }));
    }

    syncMatch(hidden: boolean) {
        if (!this.supportsMatchSync || !this.supportsRoomDay || !this.isConnected || this.socket?.readyState !== WebSocket.OPEN) return;
        this.suspended = hidden;
        this.syncSent = hidden ? 0 : Date.now();
        this.socket.send(JSON.stringify({ type: "matchSync", id: ++this.syncSerial, hidden }));
    }

    sendMatchPoint(run: number, point: { x: number; y: number; z: number }) {
        if (!this.supportsRoomDay || this.awaitingMatch || this.socket?.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({ type: "matchPoint", run, point }));
    }

    sendMatchPulse(run: number, signal: string) {
        if (!this.supportsRoomDay || this.awaitingMatch || this.socket?.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({ type: "matchPulse", run, signal, serial: ++this.pulseSerial }));
    }

    serverNow() {
        return Date.now() + (this.serverOffset ?? 0);
    }

    sendDayControl(message: DayControl) {
        if (!this.supportsRoomDay || !this.isConnected || this.socket?.readyState !== WebSocket.OPEN) return false;
        this.socket.send(JSON.stringify(message));
        return true;
    }

    sendSimulationControl(action: any, state: any = null) {
        if (!this.isConnected || !this.collaborativeMode) return;
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({
            type: "simulationControl",
            action: action,
            state: state
        }));
    }

    sendMapSyncData(targetId: any, mapData: any) {
        if (!this.isConnected || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({
            type: "mapSyncData",
            targetId: targetId,
            mapData: mapData
        }));
    }

    broadcastMapSync(mapData: any) {
        if (!this.isConnected || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({
            type: "broadcastMapSync",
            mapData: mapData
        }));
    }

    sendPlayerShoot(startPos: any, direction: any, type: any, speed: any, damage: any, drop: any, rebote: any, hasImpactEffect: any, hasTracer: any = false, hasTrajectoryLine: any = false, customTracerVFX: any = "Ninguno", customImpactVFX: any = "Ninguno", tracerDestroyOnCollision: any = false, tracerStayForever: any = false, tracerCollisionVFX: any = "Ninguno", weapon: { id?: string | null; label?: string | null; shotStyle?: ShotStyle; maxBounces?: number; paintRole?:string; liquid?: ShotLiquid; blast?: ShotBlast } | null = null) {
        if (!this.isConnected || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        const paintShot= type==="liquid" ? ++this.paintSequence : undefined;
        this.socket.send(JSON.stringify({
            type: "playerShoot",paintShot,paintRole:weapon?.paintRole,
            ...(this.serverOffset != null ? { firedAt: Math.round(Date.now() + this.serverOffset) } : {}),
            ...(rebote && weapon?.maxBounces ? { maxBounces: weapon.maxBounces } : {}),
            ...(type === "liquid" ? { liquid: weapon?.liquid } : {}),
            ...(weapon?.blast?.enabled ? { blast: weapon.blast } : {}),
            ...(weapon?.shotStyle ? { shotStyle: weapon.shotStyle } : {}),
            startPos: { x: startPos.x, y: startPos.y, z: startPos.z },
            direction: { x: direction.x, y: direction.y, z: direction.z },
            projectileType: type,
            speed: speed,
            damage: damage,
            drop: drop,
            rebote: rebote,
            hasImpactEffect: hasImpactEffect,
            hasTracer: hasTracer,
            hasTrajectoryLine: hasTrajectoryLine,
            customTracerVFX: customTracerVFX,
            customImpactVFX: customImpactVFX,
            tracerDestroyOnCollision: tracerDestroyOnCollision,
            tracerStayForever: tracerStayForever,
            tracerCollisionVFX: tracerCollisionVFX,
            ...(weapon?.id ? { weaponId: String(weapon.id) } : {}),
            ...(weapon?.label ? { weaponLabel: String(weapon.label) } : {})
        }));
        return paintShot;
    }

    sendPaintContact(data: import("../../../server/types").PaintContact) {
        if(this.isConnected && this.socket?.readyState===WebSocket.OPEN) this.socket.send(JSON.stringify(data));
    }

    /** Reports that a remote, server-issued projectile hit the local character. */
    sendPlayerHit(projectileId: string, damage: number, headshot: boolean, blastImpact?: number) {
        if (!projectileId || !this.isConnected || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({ type: "playerHit", projectileId, damage, headshot, blastImpact }));
    }

    /** Reports the local death. The server answers with a verified playerKilled event. Returns false when offline. */
    sendPlayerDied(cause: string, projectileId?: string | null, echo?: {echoDelay:number;echoStride:number}): boolean {
        if (!this.isConnected || !this.playerId || !this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
        this.socket.send(JSON.stringify({ type: "playerDied", cause, ...echo, ...(projectileId ? { projectileId } : {}) }));
        return true;
    }

    sendPlayerRespawn() {
        if (!this.isConnected || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({ type: "playerRespawn" }));
    }

    /** Server-tracked life state of a player in this room. */
    isPlayerDead(playerId: string): boolean {
        return this.deadPlayerIds.has(playerId);
    }

    sendActor(op: Record<string, unknown>) {
        if (!this.isConnected || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        this.socket.send(JSON.stringify({ type: "actor", ...op }));
    }

    sendPlayerAction(actionType: any, data: any) {
        if (!this.isConnected || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
        // Older room servers forward only roadId/slot/count for editorCircuitTest
        // and interpret stop as another start. Send the session first on the
        // same ordered socket. Only the server's grid command can teleport.
        if (actionType === "editorCircuitTest" && !this.circuitTestSessions) {
            this.socket.send(JSON.stringify({ type: "playerAction", actionType: "editorCircuitSession", data }));
            if (data.stop) return;
        }
        this.socket.send(JSON.stringify({
            type: "playerAction",
            actionType: actionType,
            data: data
        }));
    }

    setShowPlayerNames(show: boolean) {
        this.showPlayerNames = show;
        this.remotePlayers.forEach((player) => {
            player.setLabelVisibility(show);
        });
    }
}
