import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { circuits, requiredForLap, recoveryPoint } from "../checkpoints/CheckpointCircuit";
import { linkedPoints, reversedCircuit, roadGateFrame, roadGates } from "./RoadCheckpoints";
import type { RoadTrackObject } from "./RoadTrackObject";

type GridSlot = { roadId: string; slot: number; count: number; testId?: string; stop?: boolean };

export function firstActiveGate(road: RoadTrackObject) {
    const scene = road.parent as THREE.Scene;
    if (!scene) return;
    // Use the same order and enabled points as H → Jugadores, including
    // manually placed starts and circuits with the original first gate disabled.
    for (const group of circuits(scene).values()) {
        if (group.some(p => p.userData.logicProperties.roadId === road.userData.uuid)) {
            return group.find(requiredForLap) ?? group.find(recoveryPoint);
        }
    }
}

export function roadTestPose(road: RoadTrackObject, slot: number, count: number) {
    const settings = road.roadSettings;
    const length = road.geometry.userData.roadLength;
    if (!settings || settings.city || settings.points.length < 2 || !Number.isFinite(length) || length < 1) return;
    const point = firstActiveGate(road);
    if (!point) return;
    const { logicProperties, originalScale } = point.userData;
    const gate = roadGates(settings, length).find(g => g.slot === logicProperties.roadSlot);
    const closed = settings.closed && settings.points.length >= 3;
    const direction = reversedCircuit(settings) ? -1 : 1;
    const start = (gate?.u ?? 0) * length;
    const width = Math.min(settings.width, originalScale.x);
    const columns = Math.max(1, Math.floor(width / 2.1));
    const row = Math.floor(slot / columns);
    const inRow = Math.min(columns, count - row * columns);
    const spacing = Math.min(2.4, width / inRow);
    const offset = ((slot % columns) - (inRow - 1) / 2) * spacing;
    const setback = originalScale.z / 2 + 2;
    const distance = start - direction * (setback + 3.5 * row);
    const overhang = closed ? 0 : Math.max(0, setback + 3.5 * Math.floor((count - 1) / columns) - start);

    // Follow the actual deck around bends. Before the first ring of an open
    // road, continue its tangent so nobody has to spawn inside the sensor.
    const u = closed ? THREE.MathUtils.euclideanModulo(distance / length, 1) : Math.max(0, distance / length);
    const frame = roadGateFrame(road, u);
    const rotation = road.getWorldQuaternion(new THREE.Quaternion()).multiply(frame.rotation);
    // Turn about the deck normal, keeping the rider upright on banks and
    // mirroring the grid so left and right stay relative to travel.
    if (direction < 0) rotation.multiply(new THREE.Quaternion(0, 1, 0, 0));
    const position = road.localToWorld(frame.center.addScaledVector(frame.across, direction * offset));
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(rotation);
    if (!closed && distance < 0) position.addScaledVector(forward, distance);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation);
    return { id: logicProperties.circuitId, position, rotation, up, yaw: Math.atan2(forward.x, forward.z), overhang };
}

// A raised open road has no surface before its first gate. Give the entire
// grid the same temporary deck and remove it on stop, reload or road deletion.
function startDeck(game: any, road: RoadTrackObject, overhang: number) {
    if (!overhang) return;
    const frame = roadGateFrame(road, 0);
    const length = overhang + 2;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(frame.width, 0.16, length),
        new THREE.MeshStandardMaterial({ color: road.roadSettings.asphaltColor || "#303338", roughness: 0.85 }));
    deck.name = "Salida de prueba";
    deck.userData.ignoreRaycast = true;
    deck.quaternion.copy(road.getWorldQuaternion(new THREE.Quaternion())).multiply(frame.rotation);
    deck.position.set(0, -0.08, length / 2).applyQuaternion(deck.quaternion).add(road.localToWorld(frame.center));
    const body = game.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()
        .setTranslation(deck.position.x, deck.position.y, deck.position.z).setRotation(deck.quaternion));
    game.world.createCollider(RAPIER.ColliderDesc.cuboid(frame.width / 2, 0.08, length / 2).setFriction(1.3), body);
    game.sceneManager.scene.add(deck);
    const remove = () => {
        if (!deck.parent) return;
        road.removeEventListener("removed", remove);
        if (body.isValid()) game.world.removeRigidBody(body);
        deck.removeFromParent();
        deck.geometry.dispose();
        deck.material.dispose();
    };
    road.addEventListener("removed", remove);
    return remove;
}

export function requestRoadTest(game: any, road: RoadTrackObject, shared: boolean) {
    if (game.gameMode !== "editor" || !firstActiveGate(road)) return false;
    const roadId = road.userData.uuid;
    const net = game.networkManager;
    const together = shared && net?.isConnected;
    const count = together ? net.remotePlayers.size + 1 : 1;
    const testId = together ? THREE.MathUtils.generateUUID() : undefined;
    if (!enterRoadTest(game, { roadId, slot: 0, count, testId })) return false;
    if (together) {
        // The ordered updates deliver an unsaved road and individual gate edits
        // before the play command. The sender has already closed the panel.
        game.broadcastObjectUpdate(road);
        for (const point of linkedPoints(game.sceneManager.scene, roadId)) game.broadcastObjectUpdate(point);
        net.sendPlayerAction("editorCircuitTest", { roadId, testId });
    }
    return true;
}

export function enterRoadTest(game: any, data: GridSlot) {
    if (game.gameMode !== "editor" || typeof data?.roadId !== "string") return false;
    if (data.stop) return game.checkpointSystem.stopSharedTest(data.roadId, data.testId);
    if (!Number.isSafeInteger(data.slot) || !Number.isSafeInteger(data.count) || data.slot < 0 || data.slot >= data.count) return false;
    const road = game.resolveObject3D(data.roadId);
    const ch = game.character;
    if (!road?.roadSettings || !ch?.rigidBody?.isValid()) return false;
    const pose = roadTestPose(road, data.slot, data.count);
    if (!pose) return false;

    const menu = game.constructionMenu;
    game.roadTrackEditor?.close();
    if (menu?.isVisible) menu.toggle();
    game.editorSelection?.clear();
    if (game.objectInspector?.isVisible) game.objectInspector.hide();
    if (game.editorExplorer?.isVisible) game.editorExplorer.hide();
    game.inputManager?.resetMovement?.();
    game.interaction?.sync();

    const system = game.checkpointSystem;
    system.prepareTestTeleport(pose.id);
    const vehicles = game.vehicleSystem;
    const camera = game.cameraController;
    const bike = vehicles?.mounted;
    const wasFlying = ch.isFlying;
    // A passenger follows the driver's replicated vehicle without taking ownership.
    if (!vehicles?.isPassenger) {
        vehicles?.prepareRecovery(!!vehicles.isDriver);
        ch.isFlying = ch.isClimbing = ch.isUsingJetpack = ch.isSuperman = false;
        ch.verticalVelocity = 0;
        ch.momentum?.set(0, 0, 0);
        ch.setGravityOrientation?.("down", { instant: true });
        camera.theta = camera.fpYaw = pose.yaw;
        camera.fpPitch = 0;
        camera.phi = 0.25;
        if (bike) {
            const pos = pose.position.addScaledVector(pose.up, bike.userData.originalScale.y / 2 + 0.18);
            if (!vehicles.moveRecoveryBike(bike, pos, pose.rotation, 0)) return false;
        } else {
            const pos = pose.position.addScaledVector(pose.up, 0.22);
            ch.rigidBody.setTranslation(pos, true);
            ch.rigidBody.setNextKinematicTranslation(pos);
            ch.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
            ch.currentRotation = pose.yaw + Math.PI;
            ch.updateModelVisuals?.();
        }
    }
    const removeDeck = startDeck(game, road, pose.overhang);
    const remove = () => {
        removeDeck?.();
        if (wasFlying && !vehicles?.mounted && !ch.isDead) {
            ch.isFlying = true;
            ch.verticalVelocity = 0;
        }
    };
    game.world.propagateModifiedBodyPositionsToColliders();
    system.toggleTest(pose.id, true, { roadId: data.roadId, slot: data.slot, count: data.count, testId: data.testId, remove });
    return true;
}
