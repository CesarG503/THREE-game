import { snapshotMapObject } from "./objectHistory";

/** Changes made without a pause (a slider, a colour being picked) are one step. */
const PAUSE_MS = 400;
/** Selecting a whole city must stay immediate; its pieces are edited one by one anyway. */
const MOST = 1500;

type Snapshot = ReturnType<typeof snapshotMapObject>;

/**
 * Undo for whatever the panels change in an object: colour, size, material, behaviour, position. Every panel already
 * announces its changes with `broadcastObjectUpdate`; this keeps how the selected objects were and turns each run of
 * announcements into one step. Whoever records a step of their own (moving a group, a character's route) keeps it.
 */
export class ObjectEditRecorder {
	private known = new Map<string, string>();
	private dirty = new Set<string>();
	private timer: ReturnType<typeof setTimeout> | undefined;
	private applying = false;
	private stop: () => void;

	constructor(private game: any) {
		this.stop = game.editorSelection.addListener(() => this.watch());
		game.editorHistory.beforeTravel = () => this.flush();
		game.editorHistory.afterTravel = () => this.refresh();
		// Someone recorded what they did: it is not to be recorded again when they announce it.
		game.editorHistory.afterStep = () => { if (!this.applying) this.refresh(); };
	}

	/** A panel is about to change these along with the selected one: keeps how they are, so one undo brings all back. */
	expect(objects: any[]): void { for (const object of objects) if (!this.known.has(object.userData.uuid)) this.known.set(object.userData.uuid, this.read(object)); }

	/** An object has just announced a change. */
	touched(object: any): void {
		const id = object.userData?.uuid;
		if (this.applying || !id || object.userData.isRoadTrack) return;
		if (!this.known.has(id)) { this.known.set(id, this.read(object)); return; }
		this.dirty.add(id);
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.flush(), PAUSE_MS);
	}

	/** Closes the step being made. */
	flush(): void {
		clearTimeout(this.timer);
		if (!this.dirty.size || this.applying) return;
		if (this.game.interaction?.state?.endsWith?.("-drag")) { this.timer = setTimeout(() => this.flush(), PAUSE_MS); return; }
		const ids = [...this.dirty];
		this.dirty.clear();
		const objects = this.objects(ids), before: Snapshot[] = [], after: Snapshot[] = [];
		for (const id of ids) {
			const object = objects.get(id), was = this.known.get(id);
			if (!object || !was) continue;
			const now = this.read(object);
			this.known.set(id, now);
			if (now !== was) { before.push(JSON.parse(was)); after.push(JSON.parse(now)); }
		}
		if (!before.length) return;
		let first = true;
		this.applying = true;
		this.game.editorHistory.execute({
			name: before.length === 1 ? "Cambiar propiedades" : `Cambiar ${before.length} objetos`,
			execute: () => { if (first) first = false; else this.apply(after); },
			undo: () => this.apply(before),
		});
		this.applying = false;
	}

	private apply(states: Snapshot[]) {
		const { game } = this, selection = game.editorSelection, selected = selection.getSelectedIds(), active = selection.getActiveId();
		this.applying = true;
		const run = () => {
			for (const state of states) {
				if (!this.objects([state.uuid]).has(state.uuid)) continue;
				game._loadSingleMapObject(structuredClone(state));
				const object = this.objects([state.uuid]).get(state.uuid);
				if (object) game.broadcastObjectUpdate(object);
			}
		};
		try {
			if (game.editorExplorer?.batchTree) game.editorExplorer.batchTree(run); else run();
			// The object is a new one: whoever was looking at the old one looks again.
			if (selected.length) { selection.clear("history"); selection.setSelection(selected, active, "history"); }
		} finally { this.applying = false; }
	}

	/** Runs of the history change objects too: what is known must follow. */
	private refresh() { clearTimeout(this.timer); this.dirty.clear(); this.known.clear(); this.watch(); }

	private watch() {
		if (this.applying) return;
		this.flush();
		const objects = this.game.editorSelection.getSelectedObjects().filter((object: any) => object?.userData?.uuid && !object.userData.isEditorGroupPivot && !object.userData.isRoadTrack);
		this.known.clear();
		for (const object of objects.slice(0, MOST)) this.known.set(object.userData.uuid, this.read(object));
	}

	private read(object: any): string {
		const node = this.game.editorHierarchy?.getNode(object.userData.uuid);
		return JSON.stringify({ ...snapshotMapObject(object), ...(node ? { parentId: node.parentId, order: node.order, customName: node.customName || object.userData.customName || "" } : {}) });
	}

	private objects(ids: string[]): Map<string, any> {
		const wanted = new Set(ids), found = new Map<string, any>();
		for (const child of this.game.sceneManager.scene.children) if (wanted.has(child.userData?.uuid) && !child.userData.isEditorGroupPivot) found.set(child.userData.uuid, child);
		return found;
	}

	dispose(): void { clearTimeout(this.timer); this.stop(); this.known.clear(); this.dirty.clear(); }
}
