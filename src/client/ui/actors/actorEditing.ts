import { normalizeActor, normalizePlaces, type ActorDefinition, type ActorPlace } from "../../../../server/shared/actorContract";
import type { EditorCommandHistory } from "../../editor/history/EditorCommandHistory";

type EditedObject = { userData: Record<string, any> };
type EditorGame = {
  sceneManager: { scene: { traverse(callback: (object: any) => void): void } };
  actorSystem: { notifyEdited(uuid: string): void };
  actorPanel?: { actorChanged(uuid: string): void } | null;
  broadcastObjectUpdate(object: any): void;
  editorHistory: Pick<EditorCommandHistory, "execute"> & Partial<Pick<EditorCommandHistory, "last" | "extend">>;
};
export interface EditSession<T> { preview(next: T): void; commit(): void; cancel(): void }

/** Undoable edits of one `logicProperties` entry. Undo finds the object by uuid, because it may have been recreated. */
function createEditor<T>(game: EditorGame, key: "actor" | "places", normalize: (raw: unknown) => T) {
  const find = (uuid: string): EditedObject | null => {
    let result: EditedObject | null = null;
    game.sceneManager.scene.traverse((object) => { if (object.userData?.uuid === uuid) result = object; });
    return result;
  };
  const read = (object: EditedObject): T => normalize(object.userData.logicProperties?.[key]);
  const write = (uuid: string, value: T) => {
    const object = find(uuid);
    if (!object) return;
    object.userData.logicProperties ??= {};
    object.userData.logicProperties[key] = normalize(value);
    if (key === "actor") object.userData.customName = (value as ActorDefinition).name; // the lists show the same name
    game.actorSystem.notifyEdited(uuid);
    game.broadcastObjectUpdate(object);
    game.actorPanel?.actorChanged(uuid);
  };
  const record = (uuid: string, label: string, before: T, after: T) => {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    game.editorHistory.execute({ name: label, execute: () => write(uuid, after), undo: () => write(uuid, before) });
    // Once more now that the history has it, so "Deshacer" lights up.
    game.actorPanel?.actorChanged(uuid);
  };
  return {
    apply(object: EditedObject, label: string, next: T) { record(object.userData.uuid, label, read(object), normalize(next)); },
    /** What is worked out after an edit belongs to it: undo takes both back. */
    extendLast(object: EditedObject): (next: T) => void {
      const { uuid } = object.userData, { last } = game.editorHistory;
      return (next) => {
        const current = find(uuid);
        if (!current || !last) return;
        const before = read(current), after = normalize(next);
        if (JSON.stringify(before) !== JSON.stringify(after)) game.editorHistory.extend?.(last, { name: last.name, execute: () => write(uuid, after), undo: () => write(uuid, before) });
      };
    },
    /** A drag: every step shows live and only the end is recorded. */
    begin(object: EditedObject, label: string): EditSession<T> {
      const { uuid } = object.userData, before = read(object);
      let after = before, closed = false;
      const close = (how: () => void) => { if (closed) return; closed = true; how(); };
      return {
        preview(next) { if (closed) return; after = normalize(next); write(uuid, after); },
        commit() { close(() => record(uuid, label, before, after)); },
        cancel() { close(() => write(uuid, before)); },
      };
    },
  };
}

export function createActorEditor(game: EditorGame) {
  const actor = createEditor<ActorDefinition>(game, "actor", normalizeActor);
  const places = createEditor<ActorPlace[]>(game, "places", normalizePlaces);
  return { applyActorEdit: actor.apply, beginActorEdit: actor.begin, extendActorEdit: actor.extendLast, applyPlaceEdit: places.apply, beginPlaceEdit: places.begin };
}
