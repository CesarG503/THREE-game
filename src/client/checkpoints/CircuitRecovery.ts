import { byKind } from "../map/byKind";
import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import { circuits, recoveryPoint, type Point } from "./CheckpointCircuit";
import { recoverySettings, type RecoverySettings } from "./RecoverySettings";
import { RecoveryVisual } from "./RecoveryVisual";
import { isMotorbikeBroken } from "../vehicles/VehicleDurability";
import type { MotorbikeVisual } from "../vehicles/MotorbikeModel";
import type { RoadTrackObject } from "../roads/RoadTrackObject";
import { roadGateFrame } from "../roads/RoadCheckpoints";

const zero = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const lanes = new WeakMap<THREE.BufferGeometry, THREE.Vector3[]>();

/** Search in 3D so a bridge and its underpass are distinct, including at a crossing. */
export function trackDistance(road: RoadTrackObject, position: THREE.Vector3) {
    const geometry = road.geometry;
    if (!geometry.userData.roadLength || road.roadSettings.city) return;
    let samples = lanes.get(geometry);
    if (!samples) {
        const pos = geometry.getAttribute("position");
        samples = [];
        for (let i = 0; i < (geometry.userData.roadRings ?? pos.count / 4) * 4; i += 4) {
            samples.push(new THREE.Vector3().fromBufferAttribute(pos, i).lerp(new THREE.Vector3().fromBufferAttribute(pos, i + 1), 0.5));
        }
        lanes.set(geometry, samples);
    }
    const local = road.worldToLocal(position.clone());
    const dir = new THREE.Vector3(), diff = new THREE.Vector3();
    let best = Infinity, u = 0;
    for (let i = 1; i < samples.length; i++) {
        const a = samples[i - 1]!;
        dir.subVectors(samples[i]!, a);
        diff.subVectors(local, a);
        const t = THREE.MathUtils.clamp(diff.dot(dir) / (dir.lengthSq() || 1), 0, 1);
        const d = diff.addScaledVector(dir, -t).lengthSq();
        if (d < best) { best = d; u = (i - 1 + t) / (samples.length - 1); }
    }
    const frame = roadGateFrame(road, u);
    diff.subVectors(local, frame.center);
    const altitude = diff.dot(frame.up);
    const lateral = THREE.MathUtils.clamp(diff.dot(frame.across), -frame.width / 2, frame.width / 2);
    const outside = diff.addScaledVector(frame.up, -altitude).addScaledVector(frame.across, -lateral).length();
    return { outside, altitude, u };
}

type Rescue = {
    id: string;
    point: Point; cfg: RecoverySettings; elapsed: number; from: THREE.Vector3; to: THREE.Vector3;
    rotation: THREE.Quaternion; initial: THREE.Quaternion; sensor: boolean;
    bikeSensor?: boolean; carried?: MotorbikeVisual; beside?: MotorbikeVisual; visual?: RecoveryVisual;
};

export class CircuitRecovery {
    private flight?: Rescue;
    private last = new Map<string, string>();
    private current?: string;
    private outside = 0;
    private cooldown = 0;
    private noticeTime = 0;
    private previous?: THREE.Vector3;
    private previousCollider?: RAPIER.Collider;
    private zones = new Set<string>();
    private justLanded = false;
    private death?: { point: Point; session?: string; bike?: MotorbikeVisual };
    private handledBreak?: MotorbikeVisual;
    private landedBetweenFrames = false;
    get active() { return !!this.flight; }
    networkState() {
        const f = this.flight;
        return f ? { id: f.id, elapsed: f.elapsed, duration: f.cfg.duration,
            scale: f.cfg.helper ? f.cfg.scale : 0, rotation: f.rotation.toArray() } : null;
    }
    get suppressHits() { return this.active || this.justLanded; }

    constructor(private game: any) {}

    remember(point: Point) {
        if (recoveryPoint(point)) this.last.set(point.userData.logicProperties.circuitId, point.userData.uuid);
    }

    passed(point: Point) {
        if (!recoveryPoint(point)) return;
        const props = point.userData.logicProperties;
        this.remember(point);
        if (props.recovery?.enabled) {
            this.current = props.circuitId;
            this.outside = 0;
        }
    }

    clear() {
        this.release();
        this.current = this.previous = this.previousCollider = undefined;
        this.outside = this.cooldown = this.noticeTime = 0;
        this.justLanded = false;
        this.death = this.handledBreak = undefined;
        this.landedBetweenFrames = false;
        this.last.clear();
        this.zones.clear();
    }

    private release() {
        const flight = this.flight;
        if (!flight) return;
        const character = this.game.character;
        if (character.collider?.isValid() && (!flight.carried || this.game.vehicleSystem?.mounted === flight.carried)) {
            character.collider.setSensor(flight.sensor);
        }
        const bikeBody = flight.carried?.userData.rigidBody;
        if (bikeBody?.isValid() && bikeBody.numColliders() && flight.bikeSensor !== undefined) {
            bikeBody.collider(0).setSensor(flight.bikeSensor);
        }
        if (this.game.cameraController) this.game.cameraController.recoveryFraming = 0;
        flight.visual?.dispose();
        this.flight = undefined;
    }

    private touches(zone: THREE.Object3D, collider: RAPIER.Collider, dt: number) {
        const body = zone.userData.rigidBody;
        if (!body?.isValid() || !body.numColliders()) return false;
        const shape = body.collider(0).shape;
        const p = collider.translation(), rot = collider.rotation();
        if (shape.intersectsShape(zone.position, zone.quaternion, collider.shape, p, rot)) return true;
        if (collider !== this.previousCollider || !this.previous) return false;
        const delta = new THREE.Vector3().copy(p).sub(this.previous);
        if (!delta.lengthSq() || delta.length() > Math.max(5, dt * 250)) return false;
        return !!collider.shape.castShape(this.previous, rot, delta, shape, zone.position, zone.quaternion, zero, 0, 1, true);
    }

    // Runs before character and bike simulation, including the fall-death checks.
    update(dt: number, testing: Set<string>) {
        const game = this.game, ch = game.character, vehicles = game.vehicleSystem;
        const editing = game.gameMode === "editor" && !game.constructionMenu?.logicSystem?.configRuntime?.isPlaying;
        this.justLanded = this.landedBetweenFrames;
        this.landedBetweenFrames = false;
        if (ch?.isDead) {
            this.release();
            this.previous = this.previousCollider = undefined;
            return false;
        }
        if (this.justLanded) return true;
        if (!ch?.rigidBody?.isValid() || game.deathManager?.isSpectator ||
            (editing && !testing.size) || vehicles?.isPassenger) {
            if (this.flight || this.current || this.previous) this.clear();
            return false;
        }
        const scene: THREE.Scene = game.sceneManager.scene;
        if (this.flight) {
            const props = this.flight.point.userData.logicProperties;
            if (this.flight.point.parent !== scene || !recoveryPoint(this.flight.point) || !props.recovery?.enabled || (editing && !testing.has(props.circuitId))) {
                this.clear();
                return false;
            }
            return this.advance(dt);
        }
        // Observe the result after damage, crash ejection and explosion have
        // all run. A fatal blast is handled exclusively by the death screen.
        const candidate = vehicles?.mounted ?? vehicles?.lastDriven ?? game.playSession?.assignedBike?.();
        if (!candidate || !isMotorbikeBroken(candidate.userData.logicProperties)) this.handledBreak = undefined;
        else if (candidate !== this.handledBreak && candidate.parent === scene) {
            this.handledBreak = candidate;
            const race = game.checkpointSystem?.raceReturn?.();
            if (race && recoverySettings(race.point.userData.logicProperties.recovery).onBreak &&
                (vehicles.isDriver || (!candidate.userData.vehicleDriver && !candidate.userData.vehiclePassenger))) {
                this.returnToRace(race.point, race.atStart, candidate);
                return true;
            }
        }
        if (!byKind(scene.children, "checkpoint_collision", game.animationFrameId).some(o => o.userData.logicProperties?.recovery?.enabled)) {
            if (this.current || this.previous) this.clear();
            return false;
        }
        const groups = circuits(scene);
        for (const [id, group] of groups) {
            const active = group.filter(p => recoveryPoint(p) && p.userData.logicProperties.recovery?.enabled);
            if (!active.length || (editing && !testing.has(id))) groups.delete(id);
            else groups.set(id, active);
        }
        if (!groups.size) {
            if (this.current || this.previous) this.clear();
            return false;
        }
        this.cooldown = Math.max(0, this.cooldown - dt);
        this.noticeTime -= dt;
        const bike = vehicles?.mounted;
        const collider: RAPIER.Collider = bike?.userData.rigidBody?.collider(0) ?? ch.collider;
        if (!collider?.isValid()) return false;
        const pos: THREE.Vector3 = bike?.position.clone() ?? ch.getPosition();
        const contacts = new Set<string>();
        let zoneMode: string | undefined;
        for (const zone of scene.children) {
            const p = zone.userData.logicProperties;
            if (zone.userData.mapObjectType !== "interactive_collision" || !p?.isTraversable ||
                !groups.has(p.recoveryCircuitId) || !this.touches(zone, collider, dt)) continue;
            const uuid = zone.userData.uuid;
            contacts.add(uuid);
            if (!this.zones.has(uuid) && !this.cooldown) {
                this.current = p.recoveryCircuitId;
                zoneMode = p.recoveryVehicle || "inherit";
            }
        }
        this.zones = contacts;
        this.previous = new THREE.Vector3().copy(collider.translation());
        this.previousCollider = collider;
        // Only arm distance-based recovery after actually reaching this road.
        if (!this.current || !groups.has(this.current)) {
            this.current = undefined;
            this.outside = 0;
            for (const [id, points] of groups) {
                const roadId = points[0]!.userData.logicProperties.roadId;
                const road = roadId && game.resolveObject3D(roadId);
                const d = road && trackDistance(road, pos);
                if (d && d.outside < 0.5 && Math.abs(d.altitude) < 3) { this.current = id; break; }
            }
        }
        if (!this.current) return false;
        const points = groups.get(this.current)!;
        const previous = points.find(p => p.userData.uuid === this.last.get(this.current!));
        if (!previous) this.last.delete(this.current);
        const point = previous ?? points[0]!;
        const props = point.userData.logicProperties;
        const cfg = recoverySettings(props.recovery);
        const road = props.roadId && game.resolveObject3D(props.roadId);
        const d = road && trackDistance(road, pos);
        const low = game.environmentConfig?.fallDeath && pos.y < game.environmentConfig.fallDeathY + 0.5;
        const fallen = d && (d.altitude < -cfg.drop || low || (bike && pos.y < -99));
        if (!zoneMode && !fallen) {
            if (!d || this.cooldown || d.outside <= Math.min(cfg.warning, cfg.distance || Infinity)) {
                if (this.outside) game.hud?.showRaceNotice?.();
                this.outside = 0;
                return false;
            }
            this.outside += dt;
            if (this.noticeTime <= 0) {
                game.hud?.showRaceNotice?.({ title: "Regresa a la pista", accent: "#ffc36c",
                    lines: [cfg.delay ? "Rescate en " + Math.ceil(Math.max(0, cfg.delay - this.outside)) + " s" : props.circuitName] }, 1200);
                this.noticeTime = 0.4;
            }
            if ((!cfg.delay || this.outside < cfg.delay) && (!cfg.distance || d.outside < cfg.distance)) return false;
        }
        if (zoneMode && zoneMode !== "inherit") cfg.vehicle = zoneMode as RecoverySettings["vehicle"];
        this.begin(point, cfg);
        return this.advance(dt);
    }

    // Take the reference before DeathManager dismounts the rider. Never keep
    // the lift's temporary sensors or camera framing while the player is dead.
    onDeath() {
        const vehicles = this.game.vehicleSystem;
        const race = this.game.checkpointSystem?.raceReturn();
        if (!race) return this.clear();
        const bike = vehicles?.isPassenger ? undefined :
            vehicles?.mounted ?? vehicles?.lastDriven ?? this.game.playSession?.assignedBike?.();
        this.death = { point: race.point, session: race.state.session, bike };
        if (bike && isMotorbikeBroken(bike.userData.logicProperties)) this.handledBreak = bike;
        this.release();
    }

    takeRespawn(forceStart: boolean) {
        const death = this.death;
        this.death = undefined;
        if (!death || forceStart) return;
        const race = this.game.checkpointSystem.raceReturn();
        if (race?.point !== death.point || death.session !== race.state.session) return;
        const cfg = recoverySettings(death.point.userData.logicProperties.recovery);
        const broken = isMotorbikeBroken(death.bike?.userData.logicProperties);
        if (broken) this.handledBreak = death.bike;
        if (broken ? !cfg.onBoth : !cfg.onDeath) return;
        const landing = this.raceLanding(death.point, race.atStart);
        return {
            position: landing.to.clone().addScaledVector(landing.normal, 0.22),
            finish: () => {
                this.returnToRace(death.point, race.atStart, death.bike, landing);
                this.landedBetweenFrames = true;
            }
        };
    }

    private raceLanding(point: Point, atStart: boolean) {
        const grid = atStart && this.game.checkpointSystem.testGrid(point.userData.logicProperties.circuitId);
        if (grid) return { to: grid.position, rotation: grid.rotation, normal: grid.up };
        const landing = this.landing(point, false);
        if (atStart) {
            // Before the first gate, stay at the assigned grid slot. Placing a
            // rider on the start sensor would suppress their first crossing.
            const start = this.game.character.startPosition;
            if (start && !this.game.checkpointSystem.testing.size) {
                landing.to.copy(start);
                landing.normal.copy(up);
            } else {
                landing.to.addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(landing.rotation), 2.5);
            }
        }
        return landing;
    }

    private returnToRace(point: Point, atStart: boolean, bike?: MotorbikeVisual, landing = this.raceLanding(point, atStart)) {
        const game = this.game, ch = game.character, vehicles = game.vehicleSystem;
        const cfg = recoverySettings(point.userData.logicProperties.recovery);
        const { to, normal, rotation } = landing;
        const carry = !!bike && vehicles?.mounted === bike && vehicles.isDriver && cfg.raceVehicle === "ride";
        vehicles?.prepareRecovery(!!carry);
        ch.setGravityOrientation?.("down", { instant: true });
        ch.verticalVelocity = 0;
        ch.momentum?.set(0, 0, 0);
        ch.isFlying = ch.isClimbing = ch.isUsingJetpack = ch.isSuperman = ch.isRunning = false;
        if (game.cameraController) {
            const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(rotation);
            game.cameraController.theta = game.cameraController.fpYaw = Math.atan2(forward.x, forward.z);
        }
        const feet = to.clone().addScaledVector(normal, 0.22);
        ch.rigidBody.setTranslation(feet, true);
        ch.rigidBody.setNextKinematicTranslation(feet);
        if (bike && bike.parent === game.sceneManager.scene && cfg.raceVehicle !== "player" &&
            (carry || (!bike.userData.vehicleDriver && !bike.userData.vehiclePassenger))) {
            const pos = to.clone().addScaledVector(normal, bike.userData.originalScale.y / 2 + 0.18);
            if (cfg.raceVehicle === "beside") {
                const offset = Math.min(Math.max(1.1, point.userData.originalScale.x / 2 - 0.9), cfg.offset);
                pos.add(new THREE.Vector3(offset, 0, 0).applyQuaternion(rotation));
            }
            if (vehicles.moveRecoveryBike(bike, pos, rotation, 0, !carry, true)) {
                this.handledBreak = undefined;
                if (!carry && cfg.raceVehicle === "ride") vehicles.mountAtSpawn(bike);
            }
        }
        game.world?.propagateModifiedBodyPositionsToColliders?.();
        this.outside = this.noticeTime = 0;
        this.cooldown = cfg.cooldown;
        this.previous = this.previousCollider = undefined;
        this.justLanded = true;
        if (!atStart) this.passed(point);
        game.hud?.showRaceNotice?.({ title: "De vuelta en la pista", lines: [atStart ? "Salida" : point.userData.logicProperties.name] }, 1500);
    }

    private landing(point: Point, beforeStart: boolean) {
        const game = this.game;
        let landingRotation = point.quaternion.clone();
        const normal = up.clone().applyQuaternion(landingRotation);
        const to = point.position.clone().addScaledVector(normal, -point.userData.originalScale.y / 2);
        // A checkpoint on the vertical or inverted deck still counts. Restart at
        // its approach so the rider has room to accelerate and cannot skip a gate.
        const { roadId, reversed } = point.userData.logicProperties;
        const road = roadId && game.resolveObject3D(roadId);
        if (road?.geometry?.userData.loopSpans?.length || road?.geometry?.userData.bankSpans?.length) {
            const distance = trackDistance(road, to);
            const length = road.geometry.userData.roadLength;
            const span = distance && road.geometry.userData.loopSpans?.find((s: import("../roads/RoadLoops").LoopSpan) =>
                distance.u * length >= s.start - 1 && distance.u * length <= s.end + 1);
            const bank = distance && normal.y < 0.8 && road.geometry.userData.bankSpans?.find(
                (s: { start: number; end: number }) => distance.u * length >= s.start && distance.u * length <= s.end);
            if (span || bank) {
                const restart = reversed
                    ? (span ? span.end + span.loop.exit : bank.end)
                    : (span ? span.start - span.loop.entry : bank.start);
                const frame = roadGateFrame(road, THREE.MathUtils.clamp(restart / length, 0, 1));
                to.copy(road.localToWorld(frame.center));
                landingRotation = road.quaternion.clone().multiply(frame.rotation);
                normal.copy(up).applyQuaternion(landingRotation);
            }
        }
        if (reversed) landingRotation.multiply(new THREE.Quaternion(0, 1, 0, 0));
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(landingRotation);
        // Arrive before the stripe when the player has not yet started a lap.
        if (beforeStart)
            to.addScaledVector(forward, -2);
        const rotation = roadId ? landingRotation
            : new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(-forward.x, -forward.z));
        return { to, normal, rotation };
    }

    private begin(point: Point, cfg: RecoverySettings) {
        const game = this.game, ch = game.character, vehicles = game.vehicleSystem;
        const bike = vehicles?.mounted;
        const previous = bike ?? vehicles?.lastDriven;
        const props = previous?.userData.logicProperties;
        const broken = isMotorbikeBroken(props);
        const damaged = cfg.repair && props?.durabilityEnabled && props.durability < props.maxDurability;
        const carried = cfg.vehicle === "carry" && bike && !broken && !damaged ? bike : undefined;
        const beside = !carried && cfg.vehicle !== "player" && (cfg.repair || (bike && !broken)) ? previous : undefined;
        vehicles?.prepareRecovery?.(!!carried);
        const from = carried ? carried.position.clone() : ch.getPosition();
        const { to, normal, rotation } = this.landing(point, point.userData.logicProperties.startFinish && !this.last.has(point.userData.logicProperties.circuitId));
        to.addScaledVector(normal, carried ? carried.userData.originalScale.y / 2 + 0.18 : 0.22);
        this.flight = { id: THREE.MathUtils.generateUUID(), point, cfg, elapsed: 0, from, to, rotation, carried, beside,
            initial: carried?.quaternion.clone() ?? rotation, sensor: ch.collider.isSensor(),
            visual: cfg.helper && typeof document !== "undefined" ? new RecoveryVisual(game.sceneManager.scene, cfg.scale) : undefined };
        if (carried) {
            const collider = carried.userData.rigidBody.collider(0);
            this.flight.bikeSensor = collider.isSensor();
            collider.setSensor(true);
        }
        ch.collider.setSensor(true);
        ch.isFlying = ch.isClimbing = ch.isUsingJetpack = ch.isSuperman = ch.isRunning = false;
        ch.setGravityOrientation?.("down", { instant: true });
        ch.verticalVelocity = 0;
        ch.momentum?.set(0, 0, 0);
        this.outside = this.noticeTime = 0;
        this.previous = undefined;
        game.hud?.showRaceNotice?.({ title: "Regresa a la pista", lines: ["Volviendo a " + point.userData.logicProperties.name], accent: "#ffc36c" }, cfg.duration * 1000);
    }

    private advance(dt: number) {
        const f = this.flight!, game = this.game, ch = game.character;
        f.elapsed += dt;
        const t = Math.min(1, f.elapsed / f.cfg.duration);
        const ease = THREE.MathUtils.smoothstep;
        if (game.cameraController) {
            const framing = f.cfg.helper ? Math.min(2, 0.6 + f.cfg.scale * 0.4) : 0.75;
            game.cameraController.recoveryFraming = framing * ease(t, 0, 0.14) * (1 - ease(t, 0.88, 1));
        }
        const travel = ease(t, 0.23, 0.82);
        const pos = f.from.clone().lerp(f.to, travel);
        const peak = Math.max(f.from.y, f.to.y) + f.cfg.lift;
        pos.y = f.from.y + (peak - f.from.y) * ease(t, 0.12, 0.48) - (peak - f.to.y) * ease(t, 0.52, 0.92);
        const rot = f.initial.clone().slerp(f.rotation, ease(t, 0.12, 0.8));
        if (f.carried && !game.vehicleSystem.moveRecoveryBike(f.carried, pos, rot, dt)) {
            game.vehicleSystem.dismount(true);
            const bikeBody = f.carried.userData.rigidBody;
            if (bikeBody?.isValid() && bikeBody.numColliders()) bikeBody.collider(0).setSensor(f.bikeSensor ?? false);
            f.carried = undefined;
            f.sensor = ch.collider.isSensor();
            ch.collider.setSensor(true);
        }
        if (!f.carried) {
            ch.rigidBody.setTranslation(pos, true);
            ch.rigidBody.setNextKinematicTranslation(pos);
            ch.currentRotation = (ch.getAimYaw?.() ?? 0) + Math.PI;
            ch.updateModelVisuals?.();
        }
        f.visual?.update(t, dt, pos.clone().addScaledVector(up, f.carried ? 1.4 : 1.8), f.rotation);
        game.world?.propagateModifiedBodyPositionsToColliders?.();
        if (t >= 0.76 && f.beside) {
            const bike = f.beside;
            if (bike.parent && !bike.userData.vehicleDriver && !bike.userData.vehiclePassenger) {
                const width = f.point.userData.originalScale.x;
                const offset = Math.min(Math.max(1.1, width / 2 - 0.9), f.cfg.offset);
                const side = new THREE.Vector3(offset, bike.userData.originalScale.y / 2 - 0.05, 0).applyQuaternion(f.rotation);
                const landing = f.to.clone().add(side);
                landing.y += 2.5 * (1 - ease(t, 0.76, 1));
                game.vehicleSystem.moveRecoveryBike(bike, landing, f.rotation, dt, true, f.cfg.repair, t === 1);
            } else f.beside = undefined;
        }
        if (t === 1) {
            this.release();
            this.justLanded = true;
            this.cooldown = f.cfg.cooldown;
            game.hud?.showRaceNotice?.({ title: "De vuelta en la pista", lines: [f.point.userData.logicProperties.name] }, 1500);
        }
        return true;
    }
}
