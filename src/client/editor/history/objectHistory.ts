import { authoredState } from "../../utils/RelativeMotion";
import { objectPlaces } from "../../ui/actors/actorPlaces";

/** Everything needed to put a map object back as it was. */
export function snapshotMapObject(object: any, authorId?: string) {
	// A door that happens to be open is recorded closed, as it is saved.
	const { userData } = object, { pos, rot, logicProperties } = authoredState(object);
	return {
		type: userData.mapObjectType,
		color: userData.color,
		originalScale: userData.originalScale,
		pos,
		rot,
		texturePath: userData.texturePath,
		textureAssetId: userData.textureAssetId,
		textureSettings: userData.textureSettings,
		logicProperties,
		uuid: userData.uuid,
		invisible: userData.invisible,
		opacity: userData.opacity,
		authorId: userData.authorId || authorId || "local",
		customName: userData.customName || "",
		parentId: userData.parentId || null,
		order: userData.order || 0,
	};
}
type Snapshot = ReturnType<typeof snapshotMapObject>;

/** Characters and the objects they use: losing one by accident loses a whole routine. */
export function isRecoverable(object: any): boolean {
	return !!object?.userData?.uuid && (object.userData.mapObjectType === "viper_actor" || objectPlaces(object).length > 0);
}

const find = (game: any, uuid: string) => game.sceneManager.scene.children.find((child: any) => child.userData?.uuid === uuid) ?? null;

function remove(game: any, uuids: string[]) {
	for (const uuid of uuids) {
		game.editorSelection?.deselect?.(uuid, "scene");
		game.networkManager?.sendEditorRemove?.(uuid);
		game.deleteObjectByUuid(uuid);
	}
	game.constructionMenu?.refreshLogicList?.();
}
function restore(game: any, snapshots: Snapshot[]) {
	for (const snapshot of snapshots) {
		game._loadSingleMapObject(structuredClone(snapshot));
		const object = find(game, snapshot.uuid);
		if (!object) continue;
		if (snapshot.customName) object.userData.customName = snapshot.customName;
		game.broadcastObjectUpdate(object);
	}
	game.constructionMenu?.refreshLogicList?.();
}

/** Roads keep a history of their own, and moving the centre of a group is recorded as the move of the group. */
const hasSteps = (object: any): boolean => !!object?.userData?.uuid && !object.userData.isRoadTrack && !object.userData.isEditorGroupPivot;

/** Call once the object is in the map. */
export function recordCreated(game: any, object: any) {
	if (!hasSteps(object)) return;
	const { uuid } = object.userData;
	let snapshot: Snapshot | null = null;
	game.editorHistory?.execute({
		name: "Agregar al mapa",
		execute: () => { if (snapshot) restore(game, [snapshot]); },
		undo: () => { const current = find(game, uuid); if (current) snapshot = structuredClone(snapshotMapObject(current)); remove(game, [uuid]); },
	});
}
/** Removes them as one step that can be undone. */
export function removeRecoverable(game: any, objects: any[]) {
	const snapshots = objects.map((object) => structuredClone(snapshotMapObject(object)));
	game.editorHistory.execute({
		name: "Eliminar del mapa",
		execute: () => remove(game, snapshots.map(({ uuid }) => uuid)),
		undo: () => restore(game, snapshots),
	});
}

export type Pose = { position: any; quaternion: any };
export const poseOf = (object: any): Pose => ({ position: object.position.clone(), quaternion: object.quaternion.clone() });

/** Call when a drag of one object ends: the whole drag is a single step. */
export function recordMoved(game: any, object: any, before: Pose) {
	if (!hasSteps(object)) return;
	const { uuid } = object.userData, after = poseOf(object);
	if (before.position.distanceTo(after.position) < 1e-4 && before.quaternion.angleTo(after.quaternion) < 1e-4) return;
	const place = (pose: Pose) => {
		const target = find(game, uuid);
		if (!target) return;
		target.position.copy(pose.position);
		target.quaternion.copy(pose.quaternion);
		target.userData.rigidBody?.setTranslation(target.position, true);
		target.userData.rigidBody?.setRotation(target.quaternion, true);
		target.updateMatrixWorld(true);
		const gizmo = game.objectInspector?.transformGizmo;
		if (gizmo?.target === target) gizmo.attach(target);
		game.objectInspector?.syncTransformInputs?.();
		game.broadcastObjectUpdate(target);
	};
	game.editorHistory?.execute({ name: "Mover", execute: () => place(after), undo: () => place(before) });
}
