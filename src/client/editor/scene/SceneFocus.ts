import type * as THREE from "three";
import type { EditorHierarchyModel } from "../hierarchy/EditorHierarchyModel";

const REBUILD_MS = 500;

/** What the creator put aside to work: hidden, locked or outside the isolated part. It lives only in this
 * session: nothing here is saved, sent or seen by the game, and objects are hidden only while a frame is drawn. */
export class SceneFocus {
	private hidden = new Set<string>();
	private locked = new Set<string>();
	private isolated: string[] | null = null;
	private put: THREE.Object3D[] = [];
	private aside: THREE.Object3D[] = [];
	private seen = { state: -1, tree: -1, count: -1, at: 0 };
	private state = 0;
	onChange?: () => void;

	constructor(private model: EditorHierarchyModel, private objects: () => THREE.Object3D[], private editing: () => boolean) {}

	get isolation(): readonly string[] | null { return this.isolated; }
	get hiddenCount(): number { return this.hidden.size; }
	get active(): boolean { return this.hidden.size > 0 || !!this.isolated; }

	/** Itself, then its parents. Pieces not in the tree yet answer for themselves. */
	private *line(id: string): Generator<string> {
		const seen = new Set<string>();
		for (let at: string | null = id; at && !seen.has(at); at = this.model.getNode(at)?.parentId ?? null) { seen.add(at); yield at; }
	}
	private any(set: ReadonlySet<string>, id: string): boolean { if (set.size) for (const at of this.line(id)) if (set.has(at)) return true; return false; }

	/** Put aside by the creator, by a parent or by the isolation. */
	isHidden(id: string): boolean {
		if (this.any(this.hidden, id)) return true;
		if (!this.isolated) return false;
		for (const at of this.line(id)) if (this.isolated.includes(at)) return false;
		return !this.isolated.some((kept) => { for (const at of this.line(kept)) if (at === id) return true; return false; });
	}
	isHiddenItself(id: string): boolean { return this.hidden.has(id); }
	isLocked(id: string): boolean { return this.any(this.locked, id); }
	isLockedItself(id: string): boolean { return this.locked.has(id); }
	/** Changing a group changes what is inside, so one locked piece protects the group too. */
	isProtected(id: string): boolean {
		if (!this.locked.size) return false;
		if (this.isLocked(id)) return true;
		for (const kept of this.locked) for (const at of this.line(kept)) if (at === id) return true;
		return false;
	}

	setHidden(ids: string[], hide: boolean) {
		// Showing something inside a hidden room has to open the room, or nothing would happen.
		for (const id of ids) if (hide) this.hidden.add(id); else { for (const at of [...this.line(id)]) this.hidden.delete(at); for (const node of this.model.getDescendants(id)) this.hidden.delete(node.id); }
		this.changed();
	}
	setLocked(ids: string[], lock: boolean) {
		for (const id of ids) if (lock) this.locked.add(id); else for (const at of [...this.line(id)]) this.locked.delete(at);
		this.changed();
	}
	isolate(ids: string[] | null) { this.isolated = ids?.length ? [...ids] : null; this.changed(); }
	showAll() { this.hidden.clear(); this.isolated = null; this.changed(); }
	/** Forgets nodes that no longer exist. */
	prune() {
		const size = this.hidden.size + this.locked.size + (this.isolated?.length ?? 0);
		for (const set of [this.hidden, this.locked]) for (const id of set) if (!this.model.hasNode(id)) set.delete(id);
		if (this.isolated) { this.isolated = this.isolated.filter((id) => this.model.hasNode(id)); if (!this.isolated.length) this.isolated = null; }
		if (size !== this.hidden.size + this.locked.size + (this.isolated?.length ?? 0)) this.changed();
	}
	clear() { this.locked.clear(); this.showAll(); }
	private changed() { this.state++; this.onChange?.(); }

	/** A click goes through what is hidden or locked, to what is behind. */
	canPick(object: THREE.Object3D): boolean {
		if (!this.active && !this.locked.size) return true;
		const id = object.userData.groupId || object.userData.uuid;
		return !id || (!this.isHidden(id) && !this.isLocked(id));
	}

	private refresh(now: number) {
		const objects = this.objects(), { seen } = this;
		if (seen.state === this.state && seen.tree === this.model.version && seen.count === objects.length && now - seen.at < REBUILD_MS) return;
		this.seen = { state: this.state, tree: this.model.version, count: objects.length, at: now };
		this.aside = objects.filter((object) => object.userData.isEditableMapObject && object.userData.uuid && !object.userData.isEditorGroupPivot && this.isHidden(object.userData.uuid));
	}
	beforeRender(now = performance.now()) {
		if (!this.active || !this.editing() || this.put.length) return;
		this.refresh(now);
		for (const object of this.aside) if (object.visible) { object.visible = false; this.put.push(object); }
	}
	afterRender() { for (const object of this.put) object.visible = true; this.put.length = 0; }
}
