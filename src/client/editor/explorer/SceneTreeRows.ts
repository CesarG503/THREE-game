import type { EditorHierarchyModel, HierarchyNode } from "../hierarchy/EditorHierarchyModel";

export interface SceneTreeRow { node: HierarchyNode; depth: number }

export function sceneTreeRows(model: EditorHierarchyModel, collapsed: ReadonlySet<string>, query: string, label: (node: HierarchyNode) => string = node => node.customName || node.name): SceneTreeRow[] {
	const matches = new Set<string>();
	if (query) {
		const nodes = model.getAllNodes();
		const pending = new Map<string, number>();
		const parents = new Map<string, string>();
		for (const node of nodes) {
			if (node.parentId && model.hasNode(node.parentId)) {
				parents.set(node.id, node.parentId);
				pending.set(node.parentId, (pending.get(node.parentId) || 0) + 1);
			}
			if ((node.customName || node.name).toLowerCase().includes(query)) matches.add(node.id);
		}
		const queue = nodes.filter(node => !pending.has(node.id));
		for (let i = 0; i < queue.length; i++) {
			const node = queue[i], parent = parents.get(node.id);
			if (!parent) continue;
			if (matches.has(node.id)) matches.add(parent);
			const count = pending.get(parent)! - 1;
			pending.set(parent, count);
			if (!count) queue.push(model.getNode(parent)!);
		}
	}
	const rows: SceneTreeRow[] = [];
	const stack = model.getChildren(null).reverse().map(node => ({ node, depth: 0 }));
	const visited = new Set<string>();
	while (stack.length) {
		const row = stack.pop()!, { node, depth } = row;
		if (visited.has(node.id)) continue;
		visited.add(node.id);
		if (query && !matches.has(node.id) && !label(node).toLowerCase().includes(query)) continue;
		rows.push(row);
		if (node.isGroup && (query || !collapsed.has(node.id))) {
			const children = model.getChildren(node.id);
			for (let i = children.length - 1; i >= 0; i--) stack.push({ node: children[i], depth: depth + 1 });
		}
	}
	return rows;
}
