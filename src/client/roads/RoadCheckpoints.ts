import { syncRaceFlow } from "./RoadRaceFlow";
import { roadRingAt } from "./RoadJumps";
import { loopLayout } from "./RoadLoops";
import * as THREE from "three";
import { rebuildCheckpoint } from "../checkpoints/CheckpointEdit";
import { CHECKPOINT, CHECKPOINT_WALL, circuitSettings, reverseAfterStart, setCheckpointOrder, type Point } from "../checkpoints/CheckpointCircuit";
import type { MapBorder } from "../utils/MapObjectBorder";
import type { RoadTrackObject } from "./RoadTrackObject";
import type { RoadTrackSettings } from "./RoadTrackData";

type SavedGate = {
    color: number;
    opacity: number;
    border?: MapBorder;
    texturePath?: string;
    textureAssetId?: string;
    textureSettings?: import("../utils/TextureMapping").MapTextureSettings;
    invisible?: boolean;
    rimGroupId?: string;
    height: number;
    depth: number;
    logic: Point["userData"]["logicProperties"];
};

export interface RoadCheckpointSettings {
    enabled: boolean;
    lapsToWin?: number;
    options?: Partial<Pick<import("../checkpoints/CheckpointCircuit").CircuitSettings,
        "ordered" | "showStandings" | "showProgress" | "lapSignal" | "circuitName">>;
    autoFlow?: boolean;
    victory?: "first" | "team" | "all";
    flowProfile?: string;
    reversed?: boolean;
    count: number;
    margin: number;
    manual: { id: string; u: number }[];
    inactive?: Record<string, SavedGate>;
}

// Keep removed slots available to undo without retaining meshes or physics.
const retired = new WeakMap<RoadTrackObject, Record<string, SavedGate>>();
export const maxRoadGates = 128;
type Gate = { slot: string; u: number; manual: boolean };
const wrap = (u: number) => ((u % 1) + 1) % 1;

export function reversedCircuit(settings: RoadTrackSettings) {
    return settings.closed && settings.points.length >= 3 && settings.checkpoints?.reversed === true;
}

export function roadStartU(settings: RoadTrackSettings, length: number) {
    if (!settings.closed || settings.points.length < 3 || !settings.hasFinishLine) return 0;
    const baseLength = length - (settings.loops ?? []).reduce((s, loop) => s + 2 * Math.PI * loop.radius, 0);
    return loopLayout(settings, baseLength).travelU(wrap(settings.finishLineDistanceNorm || 0));
}

// Preserve the existing finish UUID and number the shared start/finish gate first.
export function roadGates(settings: RoadTrackSettings, length: number): Gate[] {
    const cfg = settings.checkpoints;
    if (!cfg?.enabled || settings.city || !Number.isFinite(length) || length < 1) return [];
    const closed = settings.closed && settings.points.length >= 3;
    const finish = roadStartU(settings, length);
    const count = Math.min(maxRoadGates, Math.floor(length / 1.5) + (closed ? 0 : 1), Math.floor(cfg.count));
    const gates: Gate[] = [];
    const base = length - (settings.loops ?? []).reduce((n, l) => n + 2 * Math.PI * l.radius, 0);
    const { travelU } = loopLayout(settings, base);
    // A gate over a void can be missed entirely during flight. Keep its slot
    // and original saved location, only moving the live gate to the approach.
    const gaps = settings.jumps?.map(j => ({ a: travelU(j.start), b: travelU(j.end) })) ?? [];
    const add = (slot: string, u: number, manual: boolean) => {
        if (!Number.isFinite(u) || u < 0 || u > 1 || gates.length >= maxRoadGates) return;
        const gap = gaps.find(g => u >= g.a - 0.25 / length && u <= g.b + 0.25 / length);
        if (gap) u = gap.a - 1 / length;
        if (gates.some(other => {
            const d = Math.abs(other.u - u);
            return other.slot === slot || (closed ? Math.min(d, 1 - d) : d) * length < 1;
        })) return;
        gates.push({ slot, u, manual });
    };
    if (count > 0) add(closed || count === 1 ? "finish" : "auto-1", finish, false);
    // Manual controls have priority everywhere except the starting stripe.
    for (const item of cfg.manual || []) add("manual-" + item.id, item.u, true);
    for (let i = closed ? 1 : 2; i <= (closed ? count - 1 : count); i++) {
        const u = closed ? wrap(finish + i / count) : (i - 1) / (count - 1);
        add(i === count ? "finish" : "auto-" + i, u, false);
    }
    const distance = (g: Gate) => closed ? wrap(g.u - finish) : g.u;
    gates.sort((a, b) => distance(a) - distance(b));
    // Keep slots, manual locations and the first gate fixed, even across u=0.
    return reversedCircuit(settings) ? reverseAfterStart(gates) : gates;
}

// RoadMeshBuilder samples the curve by arc length. Each ring has two surface
// vertices followed by the corresponding lower vertices of the road deck.
export function roadGateFrame(road: RoadTrackObject, u: number) {
    const positions = road.geometry.getAttribute("position");
    const last = (road.geometry.userData.roadRings ?? positions.count / 4) - 1;
    const t = roadRingAt(u,last,road.geometry.userData.jumpStations);
    const i = Math.min(last - 1, Math.floor(t));
    const vertex = (ring: number, side: number) => new THREE.Vector3().fromBufferAttribute(positions, ring * 4 + side);
    const sample = (side: number) => vertex(i, side).lerp(vertex(i + 1, side), t - i);
    const left = sample(0), right = sample(1);
    const center = left.clone().lerp(right, 0.5);
    const across = right.clone().sub(left).normalize();
    const up = left.clone().sub(sample(2));
    if (up.lengthSq() < 1e-10) up.crossVectors(across, vertex(i + 1, 0).sub(vertex(i, 0)));
    const depth = new THREE.Vector3().crossVectors(across, up).normalize();
    up.crossVectors(depth, across).normalize();
    const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, depth));
    return { center, across, up, rotation, width: left.distanceTo(right) };
}

export function linkedPoints(scene: THREE.Scene, roadId: string): Point[] {
    return scene.children.filter(p => p.userData.mapObjectType === CHECKPOINT &&
        p.userData.logicProperties?.roadId === roadId) as Point[];
}

export function removeRoadPoints(game: any, roadId: string) {
    syncRaceFlow(game, roadId);
    for (const point of linkedPoints(game.sceneManager.scene, roadId)) game.deleteObjectByUuid(point.userData.uuid);
}

/** Keep ordinary, individually editable checkpoint objects, keyed by slot rather
 * than array index so inserting a manual control never changes an existing signal. */
export function syncRoadCheckpoints(road: RoadTrackObject) {
    const game = road.game;
    const scene = game?.sceneManager?.scene;
    const settings = road.roadSettings;
    const cfg = settings.checkpoints;
    if (!scene || road.parent !== scene) return;
    if (!cfg && !retired.has(road)) return;
    const id = road.userData.uuid;
    const existing = linkedPoints(scene, id);
    const bySlot = new Map(existing.map(p => [p.userData.logicProperties.roadSlot, p]));
    const gates = roadGates(settings, road.geometry.userData.roadLength);
    // On deactivation archive the current circuit only. Older removed slots
    // can carry obsolete race settings from a previous distribution.
    const cache = !gates.length && existing.length ? {} as Record<string, SavedGate> : retired.get(road) ?? { ...cfg?.inactive };
    retired.set(road, cache);
    const template = existing[0]?.userData;
    const previous = Object.values(cache)[0];
    const circuit = circuitSettings({ ...(template?.logicProperties || previous?.logic || { circuitName: settings.name }),
        ...cfg?.options,
        ...(cfg?.lapsToWin == null ? {} : { lapsToWin: cfg.lapsToWin }),
        circuitId: "road:" + id, reversed: reversedCircuit(settings) });
    const margin = THREE.MathUtils.clamp(Number(cfg?.margin) || 0, 0, 10);
    let changed = false;
    road.updateMatrixWorld(true);
    for (const [index, gate] of gates.entries()) {
        const point = bySlot.get(gate.slot);
        const saved = cache[gate.slot];
        delete cache[gate.slot];
        bySlot.delete(gate.slot);
        const frame = roadGateFrame(road, gate.u);
        const logic = point?.userData.logicProperties ?? saved?.logic;
        const shapeType = logic?.shapeType ?? "wall";
        const size = {
            shapeType, x: logic?.roadWidth ?? frame.width + 2 * margin,
            y: point?.userData.originalScale.y ?? saved?.height ?? CHECKPOINT_WALL.y,
            z: point?.userData.originalScale.z ?? saved?.depth ?? CHECKPOINT_WALL.z,
            ...(shapeType === "sphere" ? { radius: logic?.radius } : {})
        };
        const pos = frame.center.addScaledVector(frame.up, logic?.roadCenterOffset ?? size.y / 2).applyMatrix4(road.matrixWorld);
        const rotation = road.quaternion.clone().multiply(frame.rotation);
        if (logic?.roadRotationOffset) rotation.multiply(new THREE.Quaternion().fromArray(logic.roadRotationOffset));
        const order = index + 1;
        const startFinish = !!(gate.slot === "finish" && settings.closed && settings.points.length >= 3);
        if (!point) {
            const rot = new THREE.Euler().setFromQuaternion(rotation);
            const name = saved && saved.logic.name !== "Punto " + saved.logic.checkpointOrder ? saved.logic.name : "Punto " + order;
            const uuid = id + ":" + gate.slot;
            if (scene.children.some((obj: THREE.Object3D) => obj.userData.uuid === uuid)) continue;
            game._loadSingleMapObject({
                type: CHECKPOINT, uuid, customName: name, pos, rot: { x: rot.x, y: rot.y, z: rot.z },
                originalScale: size, color: saved?.color ?? template?.color ?? previous?.color ?? 0x10b981,
                opacity: saved?.opacity ?? template?.opacity ?? previous?.opacity ?? 0.22,
                texturePath: saved?.texturePath, textureAssetId: saved?.textureAssetId,
                invisible: saved?.invisible, rimGroupId: saved?.rimGroupId,
                textureSettings: saved?.textureSettings ?? { border: structuredClone(saved?.border ?? template?.textureSettings?.border ?? previous?.border) },
                logicProperties: { detection: template?.logicProperties.detection || "touch", ...saved?.logic,
                    ...circuit, name, startFinish, checkpointOrder: order, roadId: id, roadSlot: gate.slot }
            });
            changed = true;
            continue;
        }
        const data = point.userData;
        const props = data.logicProperties;
        props.startFinish = startFinish;
        if (cfg?.options) {
            for (const k of ["ordered","showStandings","showProgress","lapSignal","circuitName"] as const) {
                if (cfg.options[k] != null && props[k] !== circuit[k]) {
                    Object.assign(props, { [k]:circuit[k] });
                    changed = true;
                }
            }
        }
        if (props.lapsToWin !== circuit.lapsToWin) {
            props.lapsToWin = circuit.lapsToWin;
            changed = true;
        }
        if (props.checkpointOrder !== order || props.reversed !== circuit.reversed) {
            setCheckpointOrder(game, point, order);
            props.reversed = circuit.reversed;
            changed = true;
        }
        point.position.copy(pos);
        point.quaternion.copy(rotation);
        point.updateMatrixWorld(true);
        if (data.originalScale.shapeType !== shapeType || Math.abs(data.originalScale.x - size.x) > 0.0001) {
            Object.assign(data.originalScale, size);
            data.shapeType = props.shapeType = shapeType;
            rebuildCheckpoint(game, point, "x");
        } else {
            data.rigidBody?.setTranslation(pos, true);
            data.rigidBody?.setRotation(rotation, true);
        }
    }
    for (const [slot, point] of bySlot) {
        const data = point.userData;
        if (slot) cache[slot] = {
            color: data.color, opacity: data.opacity, border: structuredClone(data.textureSettings?.border),
            texturePath: data.texturePath, textureAssetId: data.textureAssetId,
            textureSettings: structuredClone(data.textureSettings), invisible: data.invisible, rimGroupId: data.rimGroupId,
            height: data.originalScale.y, depth: data.originalScale.z, logic: structuredClone(data.logicProperties)
        };
        game.deleteObjectByUuid(data.uuid);
        changed = true;
    }
    if (cfg) {
        if (!gates.length) cfg.inactive = structuredClone(cache);
        else delete cfg.inactive;
    }
    if (gates.length) game.world?.propagateModifiedBodyPositionsToColliders?.();
    if (changed) {
        game.constructionMenu?.refreshLogicList?.();
        game.editorExplorer?.renderTree();
        game.checkpointSystem?.refresh();
    }
}
