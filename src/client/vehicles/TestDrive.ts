import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import type { VehicleCamera, VehicleDefinition } from "../../../server/shared/vehicleContract";
import { CameraController } from "../camera/CameraController";
import { ScopeSettings } from "../camera/scope/ScopeSettings";
import { CharacterController } from "../character/CharacterController";
import { MapObjectItem } from "../items/MapObjectItem";
import { spotsFor, TRACK_SPOTS, TestTrack } from "./TestTrack";
import { cameraProfile } from "./VehicleFeedback";
import type { DashData } from "./VehicleDash";
import { vehicleFloor } from "./vehicleDefinition";
import { VehicleSystem } from "./VehicleSystem";
import { vehicleComfort } from "./vehicleComfort";
import { freshVehicle } from "./vehicleTemplates";
import type { VehicleVisual } from "./VehicleModel";

export interface DriveDocument { definition: VehicleDefinition; logic: Record<string, any> }
export interface DriveReadout { dash: DashData | null; kmh: number; camera: string; compression: number[]; contact: boolean[]; slip: number; seat: string }
const PLAIN_CAMERA: VehicleCamera = { id: "seguimiento", name: "Seguimiento", kind: "chase", position: [0, 1.1, 4.6], pitch: -10, yaw: 0, fov: 70 };
const KEYS: Record<string, string> = { KeyW: "forward", ArrowUp: "forward", KeyS: "backward", ArrowDown: "backward", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", ShiftLeft: "crouch", ShiftRight: "crouch", Space: "jump" };

/** Off the graphics card. What vehicles share stays, and anything else still in use would simply upload again. */
function free(root: THREE.Object3D) {
	root.traverse((node: any) => {
		if (node.userData.sharedMaterial) return;
		node.geometry?.dispose?.();
		for (const material of Array.isArray(node.material) ? node.material : node.material ? [node.material] : []) { for (const value of Object.values(material) as any[]) if (value?.isTexture) value.dispose(); material.dispose(); }
	});
}

/**
 * Drives the vehicle being designed with the same system, physics, rider and camera as a map, in a world of its own.
 * No network, no saving and no rewards: when it closes nothing of what happened here exists.
 */
export class TestDrive {
	private world: RAPIER.World;
	private events = new RAPIER.EventQueue(true);
	private track: TestTrack;
	private game: any;
	private vehicle: VehicleVisual | null = null;
	/** Parked where the crashes are tried. */
	private rival: VehicleVisual | null = null;
	private keys: Record<string, boolean> = { forward: false, backward: false, left: false, right: false, crouch: false, jump: false, turbo: false };
	private shifts = new Set<string>();
	private spot = TRACK_SPOTS[0];
	private step = 0;
	private savedFov = ScopeSettings.defaultFov;
	private document!: DriveDocument;
	private messages: string | null = null;
	private dash: DashData | null = null;

	constructor(private scene: THREE.Scene, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer, player: any) {
		this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
		this.track = new TestTrack(scene, this.world);
		const character: any = new CharacterController(scene, this.world, camera, null);
		const controller = new CameraController(camera, document.createElement("div"));
		// The studio reads the keyboard and the mouse itself.
		controller.dispose();
		controller.character = character; character.cameraController = controller;
		const url = player?.polygonModelSkin?.skinUrl;
		if (url) character.polygonModelSkin?.loadSkin?.(url);
		const input = player?.game?.inputManager;
		this.game = {
			world: this.world, scene, sceneManager: { scene, camera, renderer }, character, cameraController: controller, networkManager: null, animationFrameId: 0, playerConfigManager: null, inventoryManager: null,
			environmentConfig: { fallDeath: true, fallDeathY: -15 }, inputManager: { enabled: true, keys: this.keys, pollPad: () => { const pad = input?.pollPad?.(true) ?? null; return pad && { ...pad, pressed: { ...pad.pressed, exit: false } }; }, dropPad: () => input?.dropPad?.(), rumble: (strength: number) => input?.rumble?.(strength) }, showToast: (text: string) => { this.messages = text; },
			hud: { updateVehicle: (data: DashData | null) => { this.dash = data; }, updateStunts: () => {} },
		};
		character.game = this.game;
		this.game.vehicleSystem = new VehicleSystem(this.game); this.game.vehicleSystem.pointerFree = true;
	}
	get system(): VehicleSystem { return this.game.vehicleSystem; }
	get object() { return this.vehicle; }
	get driving() { return !!this.vehicle && (this.system as any).mounted === this.vehicle; }
	get spotId() { return this.spot.id; }

	start(document: DriveDocument, spot = this.spot.id) {
		const places = spotsFor(document.definition.controller); this.spot = places.find((s) => s.id === spot) ?? places[0];
		this.document = document;
		this.remove(); this.track.reset(); this.release();
		const [x, y, z] = document.definition.size, item: any = new MapObjectItem("prueba", document.definition.name, "motorbike", "", 0xffffff, { x, y, z });
		item.logicProperties = this.properties(document);
		const floor = vehicleFloor(document.definition);
		const [px, py, pz] = this.spot.position;
		item.spawnObjectFromData(this.scene, this.world, { x: px, y: py - floor + 0.02, z: pz }, { x: 0, y: this.spot.yaw * Math.PI / 180, z: 0 });
		this.vehicle = this.scene.children.at(-1) as VehicleVisual;
		this.vehicle.userData.uuid = "prueba";
		if (this.spot.id === "choques") {
			const other = freshVehicle("auto"), [w, h, l] = other.definition.size, parked: any = new MapObjectItem("rival", other.name, "motorbike", "", 0xffffff, { x: w, y: h, z: l }); parked.logicProperties = this.properties({ definition: other.definition, logic: other.logic });
			parked.spawnObjectFromData(this.scene, this.world, { x: px, y: py - vehicleFloor(other.definition) + 0.02, z: pz - 42 }, { x: 0, y: Math.PI / 2, z: 0 });
			this.rival = this.scene.children.at(-1) as VehicleVisual; this.rival.userData.uuid = "rival";
		}
		if (this.spot.speed) this.system.wheeled.launch(this.vehicle, new THREE.Vector3(0, 0, -this.spot.speed).applyQuaternion(this.vehicle.quaternion), 0.6);
		// Rapier only finds new bodies after a step.
		this.world.step(this.events);
		this.game.animationFrameId = ++this.step;
		const controller: CameraController = this.game.cameraController;
		controller.theta = this.spot.yaw * Math.PI / 180 + Math.PI;
		this.system.mountAtSpawn(this.vehicle);
		// A vehicle without cameras uses the one of its map; here there is no map to ask.
		controller.applyProfile(this.system.feedback.profile ?? cameraProfile(PLAIN_CAMERA, document.definition.feel), { immediate: true });
		controller.phi = -PLAIN_CAMERA.pitch * Math.PI / 180;
		controller.seedFollowTarget(this.game.character.getPosition());
	}
	restart() { this.start(this.document); }
	/** Real values straight into the running vehicle: its speed and its place stay. */
	tune(document: DriveDocument) {
		this.document = document;
		if (!this.vehicle) return;
		const props = this.vehicle.userData.logicProperties, fuel = props.consumableUse, durability = props.durability;
		for (const key of ["turbo", "impact", "gearbox"]) if (!(key in document.logic)) delete props[key];
		Object.assign(props, this.properties(document)); props.consumableUse = Math.min(fuel, props.maxConsumableUse ?? fuel); props.durability = Math.min(durability, props.maxDurability ?? durability);
		this.vehicle.setDefinition?.(document.definition);
	}
	/** What only a new body can take: the shape that collides and the kind of physics. */
	needsRestart(document: DriveDocument) {
		const a = this.document?.definition, b = document.definition;
		return !!a && (a.controller !== b.controller || a.look.kind !== b.look.kind || JSON.stringify([a.size, a.chassis]) !== JSON.stringify([b.size, b.chassis]));
	}
	private properties({ definition, logic }: DriveDocument) {
		return { ...structuredClone(logic), vehicle: definition, consumableUse: logic.maxConsumableUse ?? 60, durability: logic.maxDurability ?? 100, dismountPenaltyEnabled: false };
	}
	private remove() {
		for (const thing of [this.rival, this.vehicle]) this.take(thing); this.rival = this.vehicle = null;
	}
	private take(vehicle: VehicleVisual | null) {
		if (!vehicle) return;
		this.system.forgetSpawnBike(vehicle);
		const body = vehicle.userData.rigidBody;
		vehicle.removeFromParent(); free(vehicle);
		if (body?.isValid?.()) this.world.removeRigidBody(body);
	}

	/** True when the key drives. */
	key(code: string, down: boolean): boolean {
		if (code === "ShiftLeft" || code === "ShiftRight") { if (down) this.shifts.add(code); else this.shifts.delete(code); this.keys.crouch = this.shifts.size > 0; return true; }
		if (this.system.signalKey(code, down, this.shifts.size > 0)) return true;
		const comfort = vehicleComfort(), name = code === comfort.turboKey ? "turbo" : KEYS[code];
		if (name) { this.keys[name] = down; return true; }
		return false;
	}
	release() { for (const key of Object.keys(this.keys)) this.keys[key] = false; this.shifts.clear(); this.system.releaseSignalKeys(); }
	look(dx: number, dy: number) { this.game.cameraController.handleTouchLook(dx, dy); this.system.feedback.glance(dx * 1.6, dy * 1.6); }
	/** A control of the cabin under the pointer, from -1 to 1. */
	control(x: number, y: number) { return this.system.controlAt(x, y); }
	press(x: number, y: number) { return this.system.pressControl(x, y); }
	letGo() { this.system.releaseControl(); }
	nextCamera() { return this.system.feedback.cycleCamera(); }
	pickCamera(id: string) { this.system.feedback.pick(id); }
	/** Whole again, where it is. */
	repair() { if (this.vehicle) this.system.repair(this.vehicle as any); }
	switchSeat() { this.system.switchSeat(); }
	/** What anybody does first in the dark. */
	lightUp() { if (!this.system.body.wanted) this.system.body.toggle(this.vehicle); }

	update(dt: number) {
		this.game.animationFrameId = ++this.step;
		// The same order as the game: one step of the world, then the vehicles, then the camera.
		this.world.step(this.events);
		this.system.update(dt);
		this.track.update();
		const character = this.game.character, controller: CameraController = this.game.cameraController, camera = controller.camera as THREE.PerspectiveCamera;
		if (!this.driving && !character.isDead && this.vehicle) this.system.mountAtSpawn(this.vehicle);
		controller.update(character.getPosition(), character.getRotation(), dt, character.getGravityQuaternion?.() ?? null, this.scene, this.game.inputManager);
		// In a map the scope settles the lens every frame; here nobody else does.
		const fov = camera.fov + (ScopeSettings.defaultFov - camera.fov) * (1 - Math.exp(-6 * dt));
		if (this.system.feedback.camera?.kind !== "mount" && Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
		this.system.feedback.afterCamera(dt);
	}
	get readout(): DriveReadout {
		const system = this.system as any, wheels = this.vehicle ? system.wheeled.wheels(this.vehicle) ?? [] : [], h = this.document.definition.handling;
		return { dash: this.dash, kmh: Math.abs(system.speed) * 3.6, camera: this.system.feedback.camera?.name ?? "Seguimiento", seat: system.seat ?? "driver",
			compression: wheels.map((w: any, i: number) => { const suspension = this.document.definition.wheels[i]?.suspension, bump = suspension?.bump ?? h.bump, droop = suspension?.droop ?? h.droop; return THREE.MathUtils.clamp((w.length + droop) / (bump + droop), 0, 1); }), contact: wheels.map((w: any) => w.contact), slip: wheels.reduce((m: number, w: any) => Math.max(m, w.contact ? w.slip : 0), 0) };
	}
	get message() { const text = this.messages; this.messages = null; return text; }

	dispose() {
		this.release();
		this.system.dispose(); this.remove(); this.track.dispose();
		const character = this.game.character;
		for (const part of [character.glbModel, character.polygonModel, character.polygonModelSkin]) if (part?.model) { part.model.removeFromParent(); free(part.model); }
		character.particleSystem?.dispose?.();
		free(this.scene);
		this.world.free(); this.events.free();
		ScopeSettings.defaultFov = this.savedFov;
	}
}
