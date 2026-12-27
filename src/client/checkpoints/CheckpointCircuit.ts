import { lapId, finishId, winId, teamWinId, teamAllId, startId, forRole } from "../../../server/shared/circuitRace";
export { lapId, finishId, winId } from "../../../server/shared/circuitRace";
import * as THREE from "three";
import { updateMapBorder } from "../utils/MapObjectBorder";

export const CHECKPOINT = "checkpoint_collision";
export const CHECKPOINT_WALL = { x: 5, y: 3, z: 0.5, shapeType: "wall" } as const;

export interface CircuitSettings {
    recovery?: import("./RecoverySettings").RecoverySettings;
    circuitId: string;
    circuitName: string;
    ordered: boolean;
    reversed?: boolean;
    lapsToWin: number;
    lapSignal: string;
    showProgress: boolean;
    showStandings: boolean;
}

export interface CheckpointSettings extends CircuitSettings {
    name: string;
    radius?: number;
    shapeType?: string;
    roadId?: string;
    roadSlot?: string;
    roadWidth?: number;
    roadCenterOffset?: number;
    roadRotationOffset?: [number, number, number, number];
    startFinish?: boolean;
    checkpointOrder: number;
    checkpointEnabled: boolean;
    requiredForLap: boolean;
    recoveryPoint: boolean;
    detection: "touch" | "center";
    pointSignal: string;
    isCheckpoint: boolean;
    isTraversable: true;
}

export type Point = THREE.Mesh & {
    userData: { uuid: string; logicProperties: CheckpointSettings };
};

// Missing flags on existing maps retain the original dual-purpose behavior.
export function requiredForLap(point: Point) {
    const props = point.userData.logicProperties;
    return props.checkpointEnabled && props.requiredForLap !== false;
}

export function recoveryPoint(point: Point) {
    const props = point.userData.logicProperties;
    return props.checkpointEnabled && props.recoveryPoint !== false;
}

/** Reverse the traversal around the start without moving any sensors. */
export function reverseAfterStart<T>(points: T[]): T[] {
    return points.length ? [points[0]!, ...points.slice(1).reverse()] : [];
}

export function setCheckpointOrder(game: any, point: Point, order: number) {
    const data = point.userData;
    const props = data.logicProperties;
    if (props.checkpointOrder === order) return;
    if (props.name === "Punto " + props.checkpointOrder) {
        props.name = data.customName = "Punto " + order;
        const node = game.editorHierarchy?.getNode(data.uuid);
        if (node) node.name = node.customName = props.name;
    }
    props.checkpointOrder = order;
}

export function circuits(scene: THREE.Scene): Map<string, Point[]> {
    const groups = new Map<string, Point[]>();
    for (const obj of scene.children) {
        if (obj.userData.mapObjectType !== CHECKPOINT) continue;
        const id = obj.userData.logicProperties?.circuitId;
        if (!id) continue;
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id)!.push(obj as Point);
    }
    for (const points of groups.values()) {
        points.sort((a, b) => a.userData.logicProperties.checkpointOrder - b.userData.logicProperties.checkpointOrder
            || a.userData.uuid.localeCompare(b.userData.uuid));
    }
    return groups;
}

export function selectedCheckpoints(game: any, point: Point) {
    const selected: Point[] = game.editorSelection?.getSelectedObjects?.() ?? [];
    return selected.includes(point) && selected.every(p => p.userData.mapObjectType === CHECKPOINT &&
        p.userData.logicProperties.circuitId === point.userData.logicProperties.circuitId) ? selected : [point];
}

export function circuitSettings(p: Partial<CircuitSettings>): CircuitSettings {
    return {
        recovery: p.recovery ? { ...p.recovery } : undefined,
        circuitId: p.circuitId || THREE.MathUtils.generateUUID(),
        circuitName: p.circuitName?.trim() || "Circuito 1",
        ordered: p.ordered !== false,
        reversed: p.reversed === true,
        lapsToWin: normalizeLapGoal(p.lapsToWin),
        lapSignal: p.lapSignal || "",
        showProgress: p.showProgress !== false,
        showStandings: p.showStandings === true
    };
}

// New inventory placements join the named circuit. Restores keep their saved IDs and order.
export function checkpointSettings(scene: THREE.Scene, draft: Partial<CheckpointSettings> = {}): CheckpointSettings {
    const settings = circuitSettings(draft);
    const groups = circuits(scene);
    const existing = draft.circuitId ? groups.get(draft.circuitId)
        : [...groups.values()].find(points => points[0]!.userData.logicProperties.circuitName === settings.circuitName);
    const order = draft.checkpointOrder || (existing?.at(-1)?.userData.logicProperties.checkpointOrder || 0) + 1;
    return {
        checkpointEnabled: true, detection: "touch", pointSignal: "", isCheckpoint: false,
        ...draft,
        requiredForLap: draft.requiredForLap !== false,
        recoveryPoint: draft.recoveryPoint !== false,
        ...(!draft.circuitId && existing ? circuitSettings(existing[0]!.userData.logicProperties) : settings),
        checkpointOrder: order,
        name: draft.name?.trim() || `Punto ${order}`,
        isTraversable: true
    };
}

export function normalizeLapGoal(value: unknown) {
    return Math.min(9999, Math.max(0, Math.trunc(Number(value) || 0)));
}

export function lapTime(ms?: number) {
    if (!ms) return "—";
    return Math.floor(ms / 60000).toString().padStart(2, "0") + ":" +
        Math.floor(ms % 60000 / 1000).toString().padStart(2, "0") + "." + (ms % 1000).toString().padStart(3, "0");
}

export function checkpointSignals(scene: THREE.Scene, profiles: {id:string;name:string}[] = []) {
    const signals: { id: string; name: string; start?: boolean }[] = [];
    for (const [id, points] of circuits(scene)) {
        const { circuitName, lapsToWin } = points[0]!.userData.logicProperties;
        if (points.some(requiredForLap)) {
            signals.push({ id: startId(id), name: circuitName, start: true });
            signals.push({ id: lapId(id), name: circuitName + " · Vuelta completa" });
            if (lapsToWin) {
                signals.push({ id: finishId(id), name: circuitName + " · Llegada a meta · " + lapsToWin + " vuelta(s)" });
                signals.push({ id: winId(id), name: circuitName + " · Victoria individual" });
                signals.push({ id: teamWinId(id), name: circuitName + " · Primer rol en meta" });
                signals.push({ id: teamAllId(id), name: circuitName + " · Primer rol completo" });
                for (const role of profiles) {
                    signals.push({ id: forRole(teamWinId(id), role.id), name: circuitName + " · Gana " + role.name + " con el primer piloto" });
                    signals.push({ id: forRole(teamAllId(id), role.id), name: circuitName + " · Todo el rol " + role.name + " en meta" });
                }
            }
        }
        for (const point of points) {
            signals.push({ id: point.userData.uuid, name: circuitName + " · " + point.userData.logicProperties.name });
        }
    }
    return signals;
}

export function resizeCheckpoint(point: Point, axis: string) {
    const data = point.userData;
    const dims = data.originalScale;
    if (dims.shapeType === "sphere") {
        dims.radius = dims[axis] / 2;
        dims.x = dims.y = dims.z = dims.radius * 2;
        data.radius = data.logicProperties.radius = dims.radius;
    }
    point.geometry.dispose();
    point.geometry = dims.shapeType === "sphere" ? new THREE.SphereGeometry(dims.radius, 24, 16)
        : new THREE.BoxGeometry(dims.x, dims.y, dims.z);
    updateMapBorder(point);
}
