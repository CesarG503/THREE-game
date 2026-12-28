import type { EditorHierarchyModel } from "../hierarchy/EditorHierarchyModel";

/** What a click on a piece selects: the whole building first, then room, furniture and piece.
 * A click stays at the level the creator is working in, so missing a handle by a few pixels
 * does not swap the house for one of its windows. `deeper` (double click) goes one level in. */
export function contextualPick(model: EditorHierarchyModel, hitId: string, currentId: string | null, deeper = false): string {
	const chain: string[] = [], seen = new Set<string>();
	for (let node = model.getNode(hitId); node && !seen.has(node.id); node = node.parentId ? model.getNode(node.parentId) : undefined) { seen.add(node.id); chain.unshift(node.id); }
	if (!chain.length) return hitId;
	let level = 0;
	if (currentId) {
		const same = chain.indexOf(currentId);
		if (same >= 0) level = same;
		else {
			const around = new Set<string>();
			for (let node = model.getNode(currentId); node?.parentId && !around.has(node.parentId); node = model.getNode(node.parentId)) around.add(node.parentId);
			for (let i = chain.length - 2; i >= 0; i--) if (around.has(chain[i])) { level = i + 1; break; }
		}
	}
	if (deeper) {
		// An inserted prefab is a folder holding one folder: entering both at once is what the creator means.
		while (level < chain.length - 2 && model.getChildren(chain[level]).length === 1) level++;
		level++;
	}
	return chain[Math.min(chain.length - 1, level)];
}
