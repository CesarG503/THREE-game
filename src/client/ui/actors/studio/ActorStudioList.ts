import * as THREE from "three";
import { ACTOR_LIMITS, ACTOR_OBJECT_TYPE, createDefaultActor } from "../../../../../server/shared/actorContract";
import { yawOf } from "../../../actors/ActorBody";
import { checkWalk, pickStandable } from "../../../actors/actorPath";
import { recordCreated, removeRecoverable } from "../../../editor/history/objectHistory";
import { createActorEditor } from "../actorEditing";
import { button, el, icon, rerender } from "../actorUi";

type Hooks = { selected(): string | null; select(uuid: string): void; focus(uuid: string): void; notify(text: string, action?: { label: string; run(): void }): void };
const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export class ActorStudioList {
  readonly root = el("section", { class: "vas-list" });
  private signature = "";
  private search = "";
  private editing: string | null = null;
  private elapsed = 0;
  private picking = false;
  private disposed = false;
  private editor: ReturnType<typeof createActorEditor>;

  constructor(private game: any, private hooks: Hooks) {
    this.editor = createActorEditor(game);
    this.refresh(true);
  }

  private actors(): any[] {
    return this.game.sceneManager.scene.children.filter((object: any) => object.userData?.mapObjectType === ACTOR_OBJECT_TYPE);
  }

  private name(object: any): string {
    return object.userData.logicProperties?.actor?.name || "Personaje";
  }

  refresh(force = false): void {
    if (this.disposed || this.editing) return;
    const actors = this.actors().sort((a, b) => this.name(a).localeCompare(this.name(b), "es"));
    const selected = this.hooks.selected();
    const preview = this.game.actorSystem.previewState;
    const signature = JSON.stringify([actors.map((object) => [object.userData.uuid, this.name(object)]), selected, preview.uuid, preview.status, this.search]);
    if (!force && signature === this.signature) return;
    this.signature = signature;
    const filtered = actors.filter((object) => normalize(this.name(object)).includes(normalize(this.search)));
    rerender(this.root, () => {
      const search = el("input", { class: "va-input", key: "actor-search", attrs: { type: "search", placeholder: "Buscar personajes", "aria-label": "Buscar personajes" }, on: { input: (event) => { this.search = event.target.value; this.refresh(); } } });
      search.value = this.search;
      const rows = filtered.map((object) => {
        const uuid = object.userData.uuid, chosen = uuid === selected;
        const main = el("button", { attrs: { type: "button" }, on: { click: () => this.hooks.select(uuid), dblclick: () => this.hooks.focus(uuid) } }, icon("user"), this.name(object));
        const badge = preview.uuid === uuid && preview.status !== "stopped" ? el("span", { class: "vas-badge" }, preview.status === "paused" ? "En pausa" : "En prueba") : null;
        return el("div", { class: `vas-row${chosen ? " on" : ""}` }, main, badge,
          chosen && button("Enfocar", () => this.hooks.focus(uuid), { icon: "crosshair", iconOnly: true }),
          chosen && button("Renombrar", () => this.rename(uuid), { icon: "edit", iconOnly: true }),
          chosen && button("Duplicar", () => this.duplicate(uuid), { icon: "copy", iconOnly: true }),
          chosen && button("Eliminar", () => this.remove(uuid), { icon: "trash", iconOnly: true }));
      });
      return [el("div", {}, el("span", {}, `${actors.length} ${actors.length === 1 ? "personaje" : "personajes"}`), button("Crear personaje", () => this.create(), { icon: "plus" })), search,
        ...rows, !rows.length && el("p", {}, actors.length ? "Ningún personaje con ese nombre" : "Todavía no hay personajes")];
    });
  }

  update(dt: number): void {
    this.elapsed += dt;
    if (this.elapsed >= 0.25) { this.elapsed %= 0.25; this.refresh(); }
  }

  create(): void {
    if (this.disposed) return;
    const overlay = this.game.actorPanel.overlay;
    this.picking = overlay.pick({
      hint: "Hacé clic en el suelo donde va a estar el nuevo personaje", standing: 1,
      onFloor: (point: THREE.Vector3) => {
        overlay.endPick();
        void this.place(point);
      },
      onEnd: () => { this.picking = false; },
    });
  }

  /** Free floor next to a character that can be reached from it, so a copy never lands on the other side of a wall. */
  private beside(object: any): THREE.Vector3 | null {
    const { world } = this.game, scale = object.userData.logicProperties?.actor?.scale || 1;
    if (!world?.castRay) return null;
    for (const distance of [1, 1.5, 2]) for (let i = 0; i < 8; i++) {
      const angle = yawOf(object) + Math.PI / 2 + i * Math.PI / 4;
      const from = object.position.clone().add(new THREE.Vector3(Math.sin(angle) * distance * scale, 0.6, Math.cos(angle) * distance * scale));
      const { point } = pickStandable(world, new THREE.Ray(from, new THREE.Vector3(0, -1, 0)), scale);
      if (point && Math.abs(point.y - object.position.y) < 0.6 && checkWalk(world, object.position, point, scale).ok) return point;
    }
    return null;
  }

  private async place(point: THREE.Vector3, original?: any): Promise<void> {
    const { MapObjectItem } = await import("../../../items/MapObjectItem");
    if (this.disposed) return;
    const names = new Set(this.actors().map((object) => normalize(this.name(object))));
    const base = original ? this.name(original).replace(/ \d+$/, "").slice(0, ACTOR_LIMITS.name - 4) : "Personaje";
    let name = base, index = 2;
    while (names.has(normalize(name))) name = `${base} ${index++}`;
    const item = new MapObjectItem("viper_actor", "Personaje", "viper_actor", "", 0x88aaff, { x: 0.8, y: 1.8, z: 0.8 });
    item.logicProperties = { actor: { ...(original ? structuredClone(original.userData.logicProperties.actor) : createDefaultActor()), name } };
    const scene = this.game.sceneManager.scene, before = new Set(scene.children);
    const viewer = this.game.sceneManager.camera.position;
    item.createObjectInWorld(scene, this.game.world, point, new THREE.Euler(0, original ? yawOf(original) : Math.atan2(viewer.x - point.x, viewer.z - point.z), 0));
    const object = scene.children.find((child: any) => !before.has(child) && child.userData?.mapObjectType === ACTOR_OBJECT_TYPE);
    if (!object) return;
    object.userData.customName = name;
    this.game.editableMapObjects ??= [];
    this.game.editableMapObjects.push(object);
    const hierarchy = this.game.editorHierarchy;
    hierarchy?.addNode({ id: object.userData.uuid, name, type: ACTOR_OBJECT_TYPE, parentId: null, order: hierarchy.getChildren(null).length, isGroup: false, customName: name });
    this.game.editorExplorer?.renderTree();
    this.game.constructionMenu?.refreshLogicList?.();
    this.game.broadcastObjectUpdate(object);
    recordCreated(this.game, object);
    this.hooks.select(object.userData.uuid);
    this.refresh();
  }

  duplicate(uuid: string): void {
    const object = this.actors().find((actor) => actor.userData.uuid === uuid);
    if (!object) return;
    this.hooks.select(uuid);
    const spot = this.beside(object);
    if (spot) { void this.place(spot, object); return; }
    this.game.editorExplorer.handleDuplicate();
    this.refresh();
  }

  remove(uuid: string): void {
    const object = this.actors().find((actor) => actor.userData.uuid === uuid);
    if (!object) return;
    const name = this.name(object);
    if (this.game.actorSystem.previewState.uuid === uuid) this.game.actorSystem.stopPreview();
    removeRecoverable(this.game, [object]);
    const history = this.game.editorHistory, command = history.head;
    this.hooks.notify(`Se eliminó «${name}»`, { label: "Deshacer", run: () => { if (command && history.head === command) history.undo(); } });
    this.refresh();
  }

  rename(uuid: string): void {
    if (this.editing || this.disposed) return;
    const object = this.actors().find((actor) => actor.userData.uuid === uuid);
    const rows = Array.from(this.root.querySelectorAll<HTMLElement>(".vas-row"));
    const row = rows.find((node) => node.classList.contains("on"));
    if (!object || !row || this.hooks.selected() !== uuid) return;
    this.editing = uuid;
    const input = el("input", { class: "va-input", attrs: { "aria-label": "Nombre del personaje" } });
    input.value = this.name(object);
    const finish = (save: boolean) => {
      if (this.editing !== uuid) return;
      this.editing = null;
      const name = input.value.trim();
      if (save && name && this.actors().includes(object)) this.editor.applyActorEdit(object, "Cambiar nombre", { ...object.userData.logicProperties.actor, name });
      this.refresh(true);
    };
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { event.stopPropagation(); finish(false); }
      else if (event.key === "Enter") { event.stopPropagation(); finish(true); }
    });
    input.addEventListener("blur", () => finish(true));
    row.replaceChildren(input);
    input.focus();
    input.select();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.editing = null;
    if (this.picking) this.game.actorPanel.overlay.endPick();
    this.root.replaceChildren();
    this.root.remove();
  }
}
