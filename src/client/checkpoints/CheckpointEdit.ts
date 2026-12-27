import * as THREE from "three";
import { mapSurface } from "../map/MapZoneTexture";
import { CHECKPOINT_WALL, resizeCheckpoint, type Point } from "./CheckpointCircuit";

export type DimensionsPatch = Partial<Record<"x" | "y" | "z", number>>;

export function renameCheckpoint(game: any, point: Point, name: string) {
    const data = point.userData;
    data.logicProperties.name = data.customName = name || "Punto " + data.logicProperties.checkpointOrder;
    const node = game.editorHierarchy?.getNode(data.uuid);
    if (node) node.name = node.customName = data.customName;
}

// The original frame varies along the road. Keep edits relative to each frame
// so rebuilding or rotating the road does not discard the user's rotation.
export function commitCheckpointRotation(point: Point, before: THREE.Quaternion) {
    const props = point.userData.logicProperties;
    if (props.roadId) {
        const offset = new THREE.Quaternion();
        if (props.roadRotationOffset) offset.fromArray(props.roadRotationOffset);
        props.roadRotationOffset = offset.multiply(before.clone().invert()).multiply(point.quaternion).normalize().toArray();
    }
    point.updateMatrixWorld(true);
    point.userData.rigidBody?.setRotation(point.quaternion, true);
}

// Only patch edited axes. In particular, changing depth must not freeze the
// automatic width of a control on a road with variable width.
export function editCheckpointSize(game: any, point: Point, patch: DimensionsPatch, shape?: string, previousHeight?: number) {
    const data = point.userData;
    const props = data.logicProperties;
    const dims = data.originalScale;
    const oldHeight = previousHeight ?? dims.y;
    if (shape) {
        dims.shapeType = data.shapeType = props.shapeType = shape;
        if (shape === "wall" && !props.roadId) Object.assign(dims, CHECKPOINT_WALL);
    }
    Object.assign(dims, patch);
    rebuildCheckpoint(game, point, Object.keys(patch)[0] ?? "x");
    if (props.roadId) {
        if (patch.x != null || dims.shapeType === "sphere") props.roadWidth = dims.x;
        if (dims.y !== oldHeight) props.roadCenterOffset ??= oldHeight / 2;
    }
}

export function rebuildCheckpoint(game: any, point: Point, axis: string) {
    const data = point.userData;
    resizeCheckpoint(point, axis);
    game.regenerateObjectPhysics(point);
    if (data.texturePath) mapSurface(game.sceneManager.scene, point, data.texturePath, data.originalScale, data.textureSettings);
}
