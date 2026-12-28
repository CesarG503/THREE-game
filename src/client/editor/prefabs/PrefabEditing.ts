import type { EditorCommand } from "../history/EditorCommandHistory";

export interface PrefabEditingActions {
	/** Stores the group as a new prefab. False if the creator changed their mind. */
	saveNew(rootId: string): Promise<boolean>;
	/** Stores it as the next version of its prefab; absent when it is not one of the creator's own. */
	saveVersion?: (rootId: string) => Promise<boolean>;
}

/**
 * Editing one placed prefab apart from the rest of the map. The tools are the editor's own: this only isolates the group,
 * remembers where the history was, and offers what to do with the result. Other copies are never touched.
 */
export class PrefabEditing {
	private bar: HTMLElement | null = null;
	private rootId: string | null = null;
	private mark: EditorCommand | null = null;
	private release: (() => void) | null = null;
	private timer: ReturnType<typeof setInterval> | undefined;

	constructor(private game: any) {}

	get active(): string | null { return this.rootId; }

	start(rootId: string, name: string, actions: PrefabEditingActions): boolean {
		if (this.rootId) this.finish();
		const { game } = this;
		game.objectEdits?.flush();
		if (game.sceneFocus?.isLocked(rootId)) return false;
		this.rootId = rootId;
		this.mark = game.editorHistory.last;
		this.release = game.editorHistory.keepAll();
		game.sceneFocus?.isolate([rootId]);
		const bar = this.bar = document.createElement("div");
		bar.id = "viper-prefab-editing"; bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", `Editando ${name}`);
		bar.style.cssText = "position:fixed;z-index:9000;top:64px;left:50%;transform:translateX(-50%);display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap;max-width:min(760px,92vw);padding:8px 10px;background:#20242e;color:#fff;border:1px solid #46506a;border-radius:10px;font:13px system-ui,sans-serif";
		const label = document.createElement("span"); label.style.cssText = "padding:0 6px"; label.textContent = `Editando «${name}» · solo esta copia`; bar.append(label);
		// One notice at a time: this bar takes the place of the free camera's and says how to move.
		const how = document.createElement("small"); how.textContent = "Clic derecho + WASD para volar · rueda acerca"; how.style.cssText = "display:block;color:#b9c5ce;font-size:11px"; label.append(how);
		document.body.classList.add("viper-prefab-editing");
		const button = (text: string, hint: string, run: () => unknown, main = false) => {
			const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.title = hint;
			b.style.cssText = `padding:7px 10px;border:0;border-radius:6px;cursor:pointer;color:${main ? "#04222c" : "#fff"};background:${main ? "#38d6ff" : "#394251"}`;
			b.onclick = () => { void run(); }; bar.append(b);
		};
		const save = (store: (id: string) => Promise<boolean>) => async () => { game.objectEdits?.flush(); const id = this.rootId; if (id && await store(id) && this.rootId === id) this.finish(); };
		button("Listo", "Los cambios quedan en esta copia", () => this.finish(), true);
		button("Guardar como nuevo", "Suma otro prefab a tu biblioteca", save(actions.saveNew));
		if (actions.saveVersion) button("Guardar nueva versión", "Actualiza tu prefab. Las copias ya puestas no cambian", save(actions.saveVersion));
		button("Cancelar", "Vuelve a como estaba antes de editar", () => this.cancel());
		document.body.append(bar);
		// The group may be deleted, here or by someone else.
		this.timer = setInterval(() => {
			if (!game.editorHierarchy.getNode(rootId)) { this.finish(); return; }
			// Between the tool strip and the orientation box.
			const left = (document.getElementById("viper-editor-tool-strip")?.getBoundingClientRect().right ?? 0) + 8, right = window.innerWidth - 140;
			bar.style.left = `${(left + right) / 2}px`; bar.style.maxWidth = `${Math.max(260, right - left)}px`; bar.style.width = "max-content";
			bar.style.display = game.actorStudio?.active || game.vehicleStudio?.active || game.observerCamera?.active || game.editorExplorer?.prefabPlacement?.active ? "none" : "flex";
		}, 200);
		return true;
	}

	/** Keeps the changes in this copy. */
	finish(): void {
		if (!this.rootId) return;
		this.game.objectEdits?.flush();
		const ids = this.game.sceneFocus?.isolation;
		if (ids?.length === 1 && ids[0] === this.rootId) this.game.sceneFocus.isolate(null);
		this.close();
	}

	/** Takes back every step since the start. They can still be redone. */
	cancel(): void {
		if (!this.rootId) return;
		const history = this.game.editorHistory;
		this.game.objectEdits?.flush();
		while (history.last !== this.mark && history.undo());
		this.game.editorExplorer?.renderTree();
		this.finish();
	}

	private close() {
		clearInterval(this.timer);
		this.bar?.remove(); this.bar = null; document.body.classList.remove("viper-prefab-editing");
		this.release?.(); this.release = null;
		this.rootId = null; this.mark = null;
	}

	dispose(): void { this.close(); }
}
