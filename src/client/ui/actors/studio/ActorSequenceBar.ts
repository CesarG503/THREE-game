import { ACTOR_LIMITS, findActorIssues, type ActorAction, type ActorDefinition } from "../../../../../server/shared/actorContract";
import { findEmote } from "../../../character/emotes/emoteConfig";
import { ACTION_INFO, describeAction } from "../actorDescribe";
import type { createActorEditor } from "../actorEditing";
import { objectPlaces } from "../actorPlaces";
import { addAction, removeAction, removePoint, reorderAction, reorderPoint } from "../actorRouteEdit";
import { el, ensureActorStyles, icon } from "../actorUi";

type Context = {
  game: any;
  editor: ReturnType<typeof createActorEditor>;
  current(): { object: any; definition: ActorDefinition; routineId: string; pointId: string | null; actionId: string | null } | null;
  select(pointId: string | null, actionId?: string | null): void;
  setRoutine(id: string): void;
  drawRoute(): void;
};
type Drag = { pointer: number; capture: HTMLElement; x: number; y: number; point: string; action: string | null; active: boolean; target: string; index: number; clientX: number };

const styles = `
.vsq-root{color:var(--viper-text, #eee);background:var(--va-card, #20242a);padding:2px 6px;position:relative}
.vsq-scroll{display:flex;gap:10px;overflow-x:auto;align-items:stretch;padding:4px}
.vsq-group{display:flex;gap:5px;align-items:stretch;border:1px solid var(--va-line-2, #555);border-radius:8px;padding:4px;flex:none;position:relative}
.vsq-group .vsq-scroll{overflow:visible;padding:0}
.vsq-root button,.vsq-root select{color:inherit;background:var(--va-card, #303640);border:1px solid var(--va-border, #666);border-radius:6px;padding:5px 8px;cursor:pointer}
.vsq-point,.vsq-action{display:flex;flex-direction:column;text-align:left;gap:1px;max-width:210px;touch-action:none;font-size:13px;line-height:1.25}.vsq-action{display:grid;grid-template-columns:auto auto 1fr;column-gap:6px;align-content:start}.vsq-action>span:nth-child(2){grid-column:1/-1;grid-row:2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.vsq-action>small{grid-column:2;grid-row:1}
.vsq-root small{opacity:.85;font-size:13px}.vsq-root .vsq-selected{outline:2px solid var(--va-accent, #7dbdff)}
.vsq-root .vsq-issue{border-color:#e9ad42}.vsq-root .vsq-active{box-shadow:0 0 0 2px #77d79c}
.vsq-menu{display:grid;grid-template-columns:1fr 1fr;gap:4px;position:fixed;z-index:2;border:1px solid var(--va-line-2,#555);border-radius:12px;background:var(--va-bg, #20242a);padding:5px;box-shadow:0 2px 10px #0008}
.vsq-menu button{text-align:left}.vsq-insert{box-shadow:inset 3px 0 #7dbdff}.vsq-end{box-shadow:inset -3px 0 #7dbdff}
`;

export class ActorSequenceBar {
  readonly root: HTMLElement;
  private signature = "";
  private menu: string | null = null;
  private drag: Drag | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private active = "";
  private disposed = false;

  constructor(private readonly ctx: Context) {
    ensureActorStyles();
    this.root = el("section", { class: "vsq-root", attrs: { "aria-label": "Secuencia de rutina" } });
    this.root.append(el("style", {}, styles));
    this.root.addEventListener("keydown", this.onKey);
    this.root.addEventListener("pointerdown", this.onDown);
    this.root.addEventListener("pointermove", this.onMove);
    this.root.addEventListener("pointerup", this.onUp);
    this.root.addEventListener("pointercancel", this.onCancel);
    this.refresh();
  }

  private get locked() { return this.ctx.game.actorSystem.previewState.status !== "stopped"; }
  private object(id: string) { return this.ctx.game.actorSystem.getObject(id); }
  private edit(label: string, before: ActorDefinition, next: ActorDefinition) {
    const current = this.ctx.current();
    if (!current || this.locked || before === next) return false;
    this.ctx.editor.applyActorEdit(current.object, label, next);
    this.signature = "";
    return true;
  }

  refresh() {
    if (this.disposed) return;
    const current = this.ctx.current();
    const refs = current?.definition.routines.flatMap(r => r.points.flatMap(p => [p.objectId, ...p.actions.map(a => a.type === "look" || a.type === "shot" ? (a.type === "shot" ? a.shot.objectId : a.objectId) : undefined)])) ?? [];
    const refData = refs.filter((id): id is string => !!id).map(id => { const o = this.object(id); return [id, o?.userData?.customName, o && objectPlaces(o)]; });
    const issues = current ? findActorIssues(current.definition, {
      hasObject: id => !!this.object(id),
      hasPlace: (id, place) => { const o = this.object(id); return !!o && objectPlaces(o).some(p => p.id === place); },
      hasEmote: id => !!findEmote(this.ctx.game, id),
    }) : [];
    const emotes = current?.definition.routines.flatMap(r => r.points.flatMap(p => p.actions.filter(a => a.type === "emote").map(a => a.type === "emote" ? findEmote(this.ctx.game, a.emoteId)?.name : null)));
    const signature = JSON.stringify([current?.definition, current?.routineId, current?.pointId, current?.actionId, refData, emotes, issues, this.menu, this.locked]);
    if (signature === this.signature) return;
    this.signature = signature;
    this.cancelDrag();
    const scrolled = this.root.querySelector<HTMLElement>(":scope > .vsq-scroll")?.scrollLeft ?? 0;
    this.root.querySelectorAll(":scope > :not(style)").forEach(node => node.remove());
    if (!current) return;
    const { definition, routineId } = current;
    const routine = definition.routines.find(r => r.id === routineId);
    if (!routine) return;
    if (definition.routines.length > 1) {
      const select = el("select", { attrs: { "aria-label": "Rutina" }, on: { change: (event: Event) => this.ctx.setRoutine((event.target as HTMLSelectElement).value) } });
      for (const item of definition.routines) select.append(el("option", { attrs: { value: item.id } }, item.name));
      select.value = routineId;
      this.root.append(select);
    }
    if (!routine.points.length) {
      this.root.append(el("div", {}, "Todavía no tiene recorrido", el("button", { disabled: this.locked, on: { click: () => { if (!this.locked) this.ctx.drawRoute(); } } }, "Dibujar ruta")));
      return;
    }
    const scroll = el("div", { class: "vsq-scroll", attrs: { role: "list", "aria-label": "Puntos del recorrido" } });
    for (const [index, point] of routine.points.entries()) {
      const path = `routines.${routineId}.points.${point.id}`;
      const pointIssues = issues.filter(i => i.path === path);
      const group = el("div", { class: "vsq-group", attrs: { role: "listitem", "data-point": point.id } });
      const place = point.kind === "place" && point.objectId ? this.object(point.objectId) : null;
      const name = point.kind === "place" ? objectPlaces(place).find(p => p.id === point.placeId)?.name ?? "Lugar que ya no existe" : `Punto ${index + 1}`;
      const pointButton = el("button", { class: `vsq-point${current.pointId === point.id && !current.actionId ? " vsq-selected" : ""}${pointIssues.length ? " vsq-issue" : ""}`, title: pointIssues.map(i => i.message).join("\n"), attrs: { "data-point-button": point.id, "aria-label": `${index + 1}. ${name}, ${point.stop ? "se detiene" : "pasa"}` }, on: { click: () => this.ctx.select(point.id, null) } }, el("b", {}, `${index + 1}. ${name}`), el("small", {}, point.stop ? "Se detiene" : "Pasa"));
      group.append(pointButton);
      const list = el("div", { class: "vsq-scroll", attrs: { role: "list", "aria-label": `Acciones de ${name}`, "data-actions": point.id } });
      for (const action of point.actions) {
        const warnings = issues.filter(i => i.path === `${path}.actions.${action.id}`);
        const sentence = describeAction(action, {
          emoteName: id => findEmote(this.ctx.game, id)?.name ?? null,
          conversationName: id => definition.conversations.find(c => c.id === id)?.name ?? null,
          routineName: id => definition.routines.find(r => r.id === id)?.name ?? null,
          objectName: id => this.object(id)?.userData?.customName ?? null,
        });
        const seconds = action.type === "shot" ? action.shot.seconds : action.type === "talk" ? action.waitSeconds : "seconds" in action ? action.seconds : null;
        const symbol = action.type === "shot" ? "camera" : action.type === "look" ? "eye" : action.type === "say" || action.type === "talk" ? "type" : "circle";
        const card = el("button", { class: `vsq-action${current.pointId === point.id && current.actionId === action.id ? " vsq-selected" : ""}${warnings.length ? " vsq-issue" : ""}`, title: warnings.map(i => i.message).join("\n"), attrs: { "data-action": action.id, "aria-label": `${ACTION_INFO[action.type].label}: ${sentence}` }, on: { click: () => this.ctx.select(point.id, action.id) } }, icon(symbol), el("span", {}, sentence), el("small", {}, seconds == null ? "Sin duración fija" : `${seconds} s`));
        list.append(el("div", { attrs: { role: "listitem" } }, card));
      }
      group.append(list);
      const add = el("button", { disabled: this.locked || point.actions.length >= ACTOR_LIMITS.actionsPerPoint, attrs: { "aria-label": `Agregar acción en ${name}`, "aria-expanded": String(this.menu === point.id) }, on: { click: () => { if (this.locked) return; this.menu = this.menu === point.id ? null : point.id; this.refresh(); } } }, "+");
      group.append(add);
      if (this.menu === point.id && !this.locked) {
        const menu = el("div", { class: "vsq-menu", attrs: { role: "group", "aria-label": "Agregar acción" } });
        for (const type of Object.keys(ACTION_INFO) as ActorAction["type"][]) {
          if (!point.stop && type !== "say" && type !== "signal") continue;
          menu.append(el("button", { on: { click: () => {
            const c = this.ctx.current();
            if (!c || this.locked) return;
            const next = addAction(c.definition, c.routineId, point.id, type);
            const created = next.routines.find(r => r.id === c.routineId)?.points.find(p => p.id === point.id)?.actions.at(-1);
            this.menu = null;
            if (this.edit("Agregar acción", c.definition, next) && created) this.ctx.select(point.id, created.id);
            this.refresh();
          } } }, ACTION_INFO[type].label));
        }
        this.root.append(menu);
      }
      scroll.append(group);
    }
    this.root.append(scroll);
    scroll.scrollLeft = scrolled;
    this.placeMenu();
    this.active = "";
    this.update();
  }

  /** Above its "+", outside the bar, which cuts whatever goes over its edge. */
  private placeMenu() {
    const menu = this.root.querySelector<HTMLElement>(".vsq-menu"), from = this.root.querySelector<HTMLElement>('[aria-expanded="true"]');
    if (!menu || !from) return;
    const rect = from.getBoundingClientRect(), bar = this.root.getBoundingClientRect();
    menu.style.left = `${Math.max(bar.left + 8, Math.min(rect.left, bar.right - menu.offsetWidth - 8))}px`;
    menu.style.bottom = `${window.innerHeight - bar.top + 60}px`;
  }

  update() {
    if (this.disposed) return;
    const c = this.ctx.current();
    const at = this.ctx.game.actorSystem.previewAt();
    const state = this.ctx.game.actorSystem.previewState;
    const key = c && at && state.uuid === c.object.userData?.uuid && at.routineId === c.routineId ? `${at.pointId}:${at.actionId}` : "";
    if (key === this.active) return;
    this.active = key;
    this.root.querySelectorAll(".vsq-active").forEach(n => n.classList.remove("vsq-active"));
    if (!key || !at?.pointId) return;
    const group = Array.from(this.root.querySelectorAll<HTMLElement>(".vsq-group")).find(n => n.dataset.point === at.pointId);
    const target = at.actionId ? Array.from(group?.querySelectorAll<HTMLElement>("[data-action]") ?? []).find(n => n.dataset.action === at.actionId) : group?.querySelector<HTMLElement>("[data-point-button]");
    target?.classList.add("vsq-active");
    target?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  private move(pointId: string, actionId: string | null, targetId: string, index: number) {
    const c = this.ctx.current();
    if (!c || this.locked) return;
    const route = c.definition.routines.find(r => r.id === c.routineId);
    const source = route?.points.find(p => p.id === pointId);
    const target = route?.points.find(p => p.id === targetId);
    if (!route || !source || !target) return;
    let next = c.definition;
    let selected = actionId;
    if (!actionId) next = reorderPoint(next, c.routineId, pointId, index);
    else if (pointId === targetId) next = reorderAction(next, c.routineId, pointId, actionId, index);
    else {
      const action = source.actions.find(a => a.id === actionId);
      if (!action || target.actions.length >= ACTOR_LIMITS.actionsPerPoint || (!target.stop && action.type !== "say" && action.type !== "signal")) return;
      next = removeAction(next, c.routineId, pointId, actionId);
      next = addAction(next, c.routineId, targetId, action.type);
      const actions = next.routines.find(r => r.id === c.routineId)!.points.find(p => p.id === targetId)!.actions;
      const generated = actions[actions.length - 1]!;
      const copy = structuredClone(action);
      if (target.actions.some(a => a.id === copy.id)) copy.id = generated.id;
      selected = copy.id;
      actions[actions.length - 1] = copy;
      next = reorderAction(next, c.routineId, targetId, copy.id, index);
    }
    if (this.edit(actionId ? "Reordenar acciones" : "Reordenar puntos", c.definition, next)) this.ctx.select(actionId ? targetId : pointId, selected);
    this.refresh();
  }

  private onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") { this.cancelDrag(); this.menu = null; this.signature = ""; this.refresh(); return; }
    const target = event.target as HTMLElement;
    if (!target.matches(".vsq-point, .vsq-action") || this.locked) return;
    const c = this.ctx.current();
    const group = target.closest<HTMLElement>("[data-point]");
    if (!c || !group?.dataset.point) return;
    const point = group.dataset.point, action = target.dataset.action ?? null;
    const route = c.definition.routines.find(r => r.id === c.routineId);
    if (!route) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      const next = action ? removeAction(c.definition, c.routineId, point, action) : removePoint(c.definition, c.routineId, point);
      if (this.edit(action ? "Quitar acción" : "Borrar punto", c.definition, next)) this.ctx.select(action ? point : null, null);
      this.refresh();
    } else if (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      const items = action ? route.points.find(p => p.id === point)?.actions ?? [] : route.points;
      const index = items.findIndex(item => item.id === (action ?? point));
      this.move(point, action, point, index + (event.key === "ArrowLeft" ? -1 : 1));
      const selector = action ? "[data-action]" : "[data-point-button]";
      const focused = Array.from(this.root.querySelectorAll<HTMLElement>(selector)).find(item => action ? item.dataset.action === action && item.closest<HTMLElement>("[data-point]")?.dataset.point === point : item.dataset.pointButton === point);
      focused?.focus();
    }
  };

  private onDown = (event: PointerEvent) => {
    const target = event.target as HTMLElement;
    const card = target.closest<HTMLElement>(".vsq-point, .vsq-action");
    const group = card?.closest<HTMLElement>("[data-point]");
    if (this.locked || event.button !== 0 || !card || !group?.dataset.point) return;
    this.drag = { pointer: event.pointerId, capture: card, x: event.clientX, y: event.clientY, clientX: event.clientX, point: group.dataset.point, action: card.dataset.action ?? null, active: false, target: group.dataset.point, index: 0 };
    card.setPointerCapture(event.pointerId);
  };
  private onMove = (event: PointerEvent) => {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    if (this.locked) { this.cancelDrag(); return; }
    drag.clientX = event.clientX;
    if (!drag.active && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
    drag.active = true;
    event.preventDefault();
    const scroll = this.root.querySelector<HTMLElement>(".vsq-scroll");
    const groups = Array.from(this.root.querySelectorAll<HTMLElement>(".vsq-group"));
    if (!scroll || !groups.length) return;
    const group = groups.find(g => event.clientX < g.getBoundingClientRect().right) ?? groups[groups.length - 1]!;
    drag.target = group.dataset.point!;
    const items = drag.action ? Array.from(group.querySelectorAll<HTMLElement>("[data-action]")) : groups;
    let insertion = items.findIndex(item => event.clientX < item.getBoundingClientRect().left + item.getBoundingClientRect().width / 2);
    if (insertion < 0) insertion = items.length;
    const sourceIndex = items.findIndex(item => drag.action ? item.dataset.action === drag.action && drag.point === drag.target : item.dataset.point === drag.point);
    drag.index = insertion - (sourceIndex >= 0 && sourceIndex < insertion ? 1 : 0);
    this.root.querySelectorAll(".vsq-insert, .vsq-end").forEach(n => n.classList.remove("vsq-insert", "vsq-end"));
    (items[insertion] ?? items[items.length - 1] ?? group).classList.add(insertion < items.length ? "vsq-insert" : "vsq-end");
    if (!this.timer) this.timer = setInterval(() => {
      if (!this.drag || this.locked) { this.cancelDrag(); return; }
      const rect = scroll.getBoundingClientRect();
      if (this.drag.clientX < rect.left + 40) scroll.scrollLeft -= 12;
      else if (this.drag.clientX > rect.right - 40) scroll.scrollLeft += 12;
    }, 30);
  };
  private onUp = (event: PointerEvent) => {
    const drag = this.drag;
    if (!drag || drag.pointer !== event.pointerId) return;
    this.cancelDrag();
    if (drag.active) { event.preventDefault(); this.move(drag.point, drag.action, drag.target, drag.index); }
  };
  private onCancel = () => this.cancelDrag();
  private cancelDrag() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.drag && this.drag.capture.hasPointerCapture?.(this.drag.pointer)) this.drag.capture.releasePointerCapture(this.drag.pointer);
    this.drag = null;
    this.root.querySelectorAll(".vsq-insert, .vsq-end").forEach(n => n.classList.remove("vsq-insert", "vsq-end"));
  }
  dispose() {
    if (this.disposed) return;
    this.cancelDrag();
    this.disposed = true;
    this.root.removeEventListener("keydown", this.onKey);
    this.root.removeEventListener("pointerdown", this.onDown);
    this.root.removeEventListener("pointermove", this.onMove);
    this.root.removeEventListener("pointerup", this.onUp);
    this.root.removeEventListener("pointercancel", this.onCancel);
    this.root.remove();
    this.root.replaceChildren();
  }
}
