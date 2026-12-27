/**
 * EditorCommandHistory.ts
 * VIPER IO — Sistema de comandos y pila de Undo/Redo para el editor.
 */

export interface EditorCommand {
	name: string;
	execute(): void | Promise<void>;
	undo(): void | Promise<void>;
}

export class CompositeCommand implements EditorCommand {
	name: string;
	private commands: EditorCommand[];

	constructor(name: string, commands: EditorCommand[] = []) {
		this.name = name;
		this.commands = commands;
	}

	add(command: EditorCommand) {
		this.commands.push(command);
	}

	execute() {
		for (const cmd of this.commands) {
			cmd.execute();
		}
	}

	undo() {
		// Deshacer en orden inverso
		for (let i = this.commands.length - 1; i >= 0; i--) {
			this.commands[i].undo();
		}
	}
}

export class EditorCommandHistory {
	private undoStack: EditorCommand[] = [];
	private redoStack: EditorCommand[] = [];
	private maxHistory: number;
	private keepers = 0;
	/** Around every undo and redo, and after every new step. */
	beforeTravel?: () => void;
	afterTravel?: () => void;
	afterStep?: () => void;

	constructor(maxHistory: number = 50) {
		this.maxHistory = maxHistory;
	}

	execute(command: EditorCommand) {
		command.execute();
		this.undoStack.push(command);
		this.trim();
		this.redoStack = []; // Limpiar redo en nueva acción
		this.afterStep?.();
	}

	private trim() { if (!this.keepers) while (this.undoStack.length > this.maxHistory) this.undoStack.shift(); }

	/** Forgets no step until the returned function is called: someone may want to go back to this point. */
	keepAll(): () => void {
		let held = true;
		this.keepers++;
		return () => { if (held) { held = false; this.keepers--; this.trim(); } };
	}

	get last(): EditorCommand | null {
		return this.undoStack[this.undoStack.length - 1] ?? null;
	}

	/** Completes a step that is already done instead of adding another. False if it is no longer the last one. */
	extend(last: EditorCommand | null, command: EditorCommand): boolean {
		if (!last || last !== this.last) return false;
		command.execute();
		this.undoStack[this.undoStack.length - 1] = new CompositeCommand(last.name, [last, command]);
		return true;
	}

	canUndo(): boolean {
		return this.undoStack.length > 0;
	}

	canRedo(): boolean {
		return this.redoStack.length > 0;
	}

	undo(): boolean {
		this.beforeTravel?.();
		const command = this.undoStack.pop();
		if (!command) return false;

		command.undo();
		this.redoStack.push(command);
		this.afterTravel?.();
		return true;
	}

	redo(): boolean {
		this.beforeTravel?.();
		const command = this.redoStack.pop();
		if (!command) return false;

		command.execute();
		this.undoStack.push(command);
		this.afterTravel?.();
		return true;
	}

	clear() {
		this.undoStack = [];
		this.redoStack = [];
	}
}

export class ReparentCommand implements EditorCommand {
	name = "Reparent Node";

	constructor(
		private hierarchy: any,
		private nodeId: string,
		private oldParentId: string | null,
		private oldOrder: number,
		private newParentId: string | null,
		private newOrder?: number,
		private onAfterExecute?: () => void
	) {}

	execute() {
		this.hierarchy.reparent(this.nodeId, this.newParentId, this.newOrder);
		if (this.onAfterExecute) this.onAfterExecute();
	}

	undo() {
		this.hierarchy.reparent(this.nodeId, this.oldParentId, this.oldOrder);
		if (this.onAfterExecute) this.onAfterExecute();
	}
}

export class MoveObjectCommand implements EditorCommand {
	name = "Move Object";

	constructor(
		private object: any,
		private oldPosition: { x: number; y: number; z: number },
		private newPosition: { x: number; y: number; z: number },
		private onAfterExecute?: () => void
	) {}

	execute() {
		if (this.object) {
			this.object.position.set(this.newPosition.x, this.newPosition.y, this.newPosition.z);
			this.object.updateMatrixWorld(true);
			if (this.object.userData?.rigidBody && typeof this.object.userData.rigidBody.setTranslation === "function") {
				this.object.userData.rigidBody.setTranslation({ ...this.newPosition });
			}
		}
		if (this.onAfterExecute) this.onAfterExecute();
	}

	undo() {
		if (this.object) {
			this.object.position.set(this.oldPosition.x, this.oldPosition.y, this.oldPosition.z);
			this.object.updateMatrixWorld(true);
			if (this.object.userData?.rigidBody && typeof this.object.userData.rigidBody.setTranslation === "function") {
				this.object.userData.rigidBody.setTranslation({ ...this.oldPosition });
			}
		}
		if (this.onAfterExecute) this.onAfterExecute();
	}
}

export interface DuplicateCommandPayload {
	hierarchyNodes: any[];
	objectsData: any[];
	rootNodeIds: string[];
}

export class DuplicateCommand implements EditorCommand {
	name = "Duplicate Structure";

	constructor(
		private game: any,
		private hierarchy: any,
		private groupManager: any,
		private payload: DuplicateCommandPayload,
		private onAfterExecute?: (selectedNodeId?: string) => void
	) {}

	execute() {
		const createdUuids: string[] = [];
		try {
			// 1. Añadir nodos jerárquicos al modelo
			for (const nodeData of this.payload.hierarchyNodes) {
				this.hierarchy.addNode(nodeData);
				createdUuids.push(nodeData.id);
			}

			// 2. Instanciar objetos físicos reales mediante el flujo correspondiente de MapObjectItem
			this.batch(() => {
				for (const objData of this.payload.objectsData) {
					if (objData.type !== "group_pivot") this.game._loadSingleMapObject(objData, true);
				}
			});

			// 3. Crear proxies de pivote para los nuevos grupos
			for (const nodeData of this.payload.hierarchyNodes) {
				if (nodeData.isGroup && this.groupManager) {
					const proxy = this.groupManager.getOrCreatePivotProxy(nodeData.id);
					if (nodeData.pivot?.pos) {
						proxy.position.set(nodeData.pivot.pos.x, nodeData.pivot.pos.y, nodeData.pivot.pos.z);
					}
				}
			}

			if (this.onAfterExecute) {
				this.onAfterExecute(this.payload.rootNodeIds[0]);
			}
		} catch (err) {
			// Rollback atómico: limpiar cualquier objeto o nodo creado si la duplicación falla
			for (const id of createdUuids) {
				try { this.game.deleteObjectByUuid(id); } catch (_) {}
				try { this.hierarchy.removeNode(id, false); } catch (_) {}
				try { this.groupManager.removeGroupProxy(id); } catch (_) {}
			}
			throw err;
		}
	}

	private batch(run: () => void) {
		const explorer = this.game.editorExplorer;
		if (explorer?.batchTree) explorer.batchTree(run); else run();
	}

	undo() {
		this.batch(() => {
			for (const objData of this.payload.objectsData) {
				// Others in the same map must lose it too.
				if (this.game.gameMode === "editor") this.game.networkManager?.sendEditorRemove?.(objData.uuid);
				try { this.game.deleteObjectByUuid(objData.uuid); } catch (_) {}
			}
		});
		for (const nodeData of [...this.payload.hierarchyNodes].reverse()) {
			try { this.hierarchy.removeNode(nodeData.id, false); } catch (_) {}
			if (nodeData.isGroup && this.groupManager) {
				try { this.groupManager.removeGroupProxy(nodeData.id); } catch (_) {}
			}
		}
		if (this.onAfterExecute) {
			this.onAfterExecute(undefined);
		}
	}
}

export class GroupNodesCommand implements EditorCommand {
	name = "Group Nodes";
	private createdGroupId: string | null = null;
	private originalParents: Map<string, { parentId: string | null; order: number }> = new Map();

	constructor(
		private hierarchy: any,
		private groupManager: any,
		private nodeIds: string[],
		private groupName: string,
		private parentId: string | null = null,
		private onAfterExecute?: (groupId?: string) => void,
		private objectResolver?: (uuid: string) => any
	) {}

	execute() {
		if (!this.createdGroupId) {
			const group = this.hierarchy.createGroup(this.groupName, this.parentId);
			this.createdGroupId = group.id;
			for (const id of this.nodeIds) {
				const n = this.hierarchy.getNode(id);
				if (n) {
					this.originalParents.set(id, { parentId: n.parentId, order: n.order });
					this.hierarchy.reparent(id, this.createdGroupId);
				}
			}
		} else {
			this.hierarchy.addNode({
				id: this.createdGroupId,
				name: this.groupName,
				customName: this.groupName,
				parentId: this.parentId,
				order: 0,
				isGroup: true,
				childrenIds: []
			});
			for (const id of this.nodeIds) {
				this.hierarchy.reparent(id, this.createdGroupId);
			}
		}

		if (this.groupManager) {
			this.groupManager.getOrCreatePivotProxy(this.createdGroupId);
			const resolver = this.objectResolver || this.groupManager.lastResolver || ((id: string) => this.groupManager.selectionManager?.resolveObject(id) || null);
			this.groupManager.recenterGroupPivot(this.createdGroupId, resolver);
		}

		if (this.onAfterExecute && this.createdGroupId) {
			this.onAfterExecute(this.createdGroupId);
		}
	}

	undo() {
		if (!this.createdGroupId) return;

		for (const id of this.nodeIds) {
			const orig = this.originalParents.get(id);
			if (orig) {
				this.hierarchy.reparent(id, orig.parentId, orig.order);
			} else {
				this.hierarchy.reparent(id, null);
			}
		}

		this.hierarchy.removeNode(this.createdGroupId, false);
		if (this.groupManager) {
			this.groupManager.removeGroupProxy(this.createdGroupId);
		}

		if (this.onAfterExecute) {
			this.onAfterExecute(undefined);
		}
	}
}

export class UngroupCommand implements EditorCommand {
	name = "Ungroup";
	private group: any;
	private children: { id: string; order: number }[];
	private siblings: { id: string; order: number }[];
	private nodeOrder: string[];

	constructor(private hierarchy: any, private groupManager: any, private groupId: string,
		private onAfterExecute?: (restored: boolean) => void) {
		const node = hierarchy.getNode(groupId);
		this.group = structuredClone(node.toJSON());
		this.children = hierarchy.getChildren(groupId).map((n: any) => ({ id: n.id, order: n.order }));
		this.siblings = hierarchy.getChildren(node.parentId).map((n: any) => ({ id: n.id, order: n.order }));
		this.nodeOrder = hierarchy.getAllNodes().map((n: any) => n.id);
	}

	execute() {
		this.hierarchy.ungroup(this.groupId);
		this.groupManager.removeGroupProxy(this.groupId);
		this.onAfterExecute?.(false);
	}

	undo() {
		this.hierarchy.addNode(structuredClone(this.group));
		for (const child of this.children) this.hierarchy.reparent(child.id, this.groupId);
		for (const entry of [...this.children, ...this.siblings]) {
			const node = this.hierarchy.getNode(entry.id);
			if (node) node.order = entry.order;
		}
		// Serialization follows insertion order, so restore the group's original slot.
		const nodes: Map<string, any> = this.hierarchy.nodes;
		const current = new Map(nodes);
		nodes.clear();
		for (const id of this.nodeOrder) if (current.has(id)) { nodes.set(id, current.get(id)); current.delete(id); }
		for (const [id, node] of current) nodes.set(id, node);
		this.groupManager.getOrCreatePivotProxy(this.groupId);
		this.onAfterExecute?.(true);
	}
}

export class RenameNodeCommand implements EditorCommand {
	name = "Rename Node";
	private oldName: string;
	private oldCustomName: string | undefined;
	private oldObjectName: any;
	private hadObjectName: boolean;
	readonly changed: boolean;

	constructor(private node: any, private newName: string, private object: any,
		private broadcast?: (object: any) => void, private onAfterExecute?: () => void,
		private resolveNode?: () => any, private resolveObject?: () => any) {
		this.oldName = node.name;
		this.oldCustomName = node.customName;
		this.hadObjectName = !!object && Object.prototype.hasOwnProperty.call(object.userData, "customName");
		this.oldObjectName = object?.userData.customName;
		this.changed = newName !== (node.customName || node.name);
	}

	execute() {
		const node = this.resolveNode?.() ?? this.node;
		const object = this.resolveObject ? this.resolveObject() : this.object;
		node.name = this.oldName;
		node.customName = this.newName;
		if (object) { object.userData.customName = this.newName; this.broadcast?.(object); }
		this.onAfterExecute?.();
	}

	undo() {
		const node = this.resolveNode?.() ?? this.node;
		const object = this.resolveObject ? this.resolveObject() : this.object;
		node.name = this.oldName;
		node.customName = this.oldCustomName;
		if (object) {
			if (this.hadObjectName) object.userData.customName = this.oldObjectName;
			else delete object.userData.customName;
			this.broadcast?.(object);
		}
		this.onAfterExecute?.();
	}
}

export class DecoupleCommand implements EditorCommand {
	name = "Decouple";
	private parentId: string;
	private orders: { id: string; order: number }[];
	private pivot: any;
	private proxyPosition: any;
	private proxyRotation: any;

	constructor(private hierarchy: any, private groupManager: any, private nodeId: string,
		private resolver: (id: string) => any, private onAfterExecute?: () => void) {
		const node = hierarchy.getNode(nodeId);
		this.parentId = node.parentId;
		this.orders = [...hierarchy.getChildren(this.parentId), ...hierarchy.getChildren(null)]
			.map((n: any) => ({ id: n.id, order: n.order }));
		const parent = hierarchy.getNode(this.parentId);
		this.pivot = parent.pivot ? structuredClone(parent.pivot) : undefined;
		const proxy = groupManager.getOrCreatePivotProxy(this.parentId);
		this.proxyPosition = proxy.position.clone();
		this.proxyRotation = proxy.quaternion.clone();
	}

	execute() {
		this.hierarchy.reparent(this.nodeId, null);
		this.groupManager.recenterGroupPivot(this.parentId, this.resolver);
		this.finish();
	}

	undo() {
		this.hierarchy.reparent(this.nodeId, this.parentId);
		for (const entry of this.orders) {
			const node = this.hierarchy.getNode(entry.id);
			if (node) node.order = entry.order;
		}
		this.hierarchy.getNode(this.parentId).pivot = this.pivot ? structuredClone(this.pivot) : undefined;
		const proxy = this.groupManager.getOrCreatePivotProxy(this.parentId);
		proxy.position.copy(this.proxyPosition);
		proxy.quaternion.copy(this.proxyRotation);
		proxy.updateMatrixWorld(true);
		this.finish();
	}

	private finish() {
		if (this.groupManager.isCouplingMode()) this.groupManager.updateCouplingVisuals(this.resolver);
		this.onAfterExecute?.();
	}
}
