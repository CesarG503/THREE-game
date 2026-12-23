import { normalizeActor, type ActorDefinition } from "../../../../server/shared/actorContract";

type ActorObject = { userData: { uuid: string; logicProperties?: Record<string, any> } };
type ActorEditorGame = {
  sceneManager: { scene: { traverse(callback: (object: ActorObject) => void): void } };
  actorSystem: { notifyEdited(uuid: string): void };
  broadcastObjectUpdate(object: ActorObject): void;
  editorHistory: { execute(command: { name: string; execute(): void; undo(): void }): void };
};

const copy = (definition: unknown): ActorDefinition => normalizeActor(definition);

export function createActorEditor(game: ActorEditorGame) {
  const find = (uuid: string): ActorObject | null => {
    let result: ActorObject | null = null;
    game.sceneManager.scene.traverse((object) => { if (object.userData?.uuid === uuid) result = object; });
    return result;
  };
  const write = (uuid: string, value: ActorDefinition) => {
    const object = find(uuid);
    if (!object) return;
    object.userData.logicProperties ??= {};
    object.userData.logicProperties.actor = copy(value);
    game.actorSystem.notifyEdited(uuid);
    game.broadcastObjectUpdate(object);
  };
  const commit = (uuid: string, label: string, before: ActorDefinition, after: ActorDefinition) => {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    game.editorHistory.execute({ name: label, execute: () => write(uuid, after), undo: () => write(uuid, before) });
  };
  function applyActorEdit(object: ActorObject, label: string, nextDefinition: ActorDefinition) {
    const before = copy(object.userData.logicProperties?.actor);
    commit(object.userData.uuid, label, before, copy(nextDefinition));
  }
  function beginActorEdit(object: ActorObject, label: string) {
    const uuid = object.userData.uuid;
    const before = copy(object.userData.logicProperties?.actor);
    let after = before;
    let closed = false;
    return {
      preview(nextDefinition: ActorDefinition) {
        if (closed) return;
        after = copy(nextDefinition);
        write(uuid, after);
      },
      commit() {
        if (closed) return;
        closed = true;
        commit(uuid, label, before, after);
      },
      cancel() {
        if (closed) return;
        closed = true;
        write(uuid, before);
      },
    };
  }
  return { applyActorEdit, beginActorEdit };
}
