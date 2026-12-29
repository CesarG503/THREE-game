import * as THREE from "three";
import { isTextInput } from "../../input/InteractionCoordinator";
/**
 * EditorExplorer.ts
 * VIPER IO — Panel de Explorer jerárquico del editor.
 *
 * Visualiza, selecciona y organiza grupos, subgrupos y objetos individuales:
 * - Creación diferenciada de grupos en la raíz y subgrupos explícitos.
 * - Drag-and-drop en el árbol: reparenting dentro de grupos, reordenamiento entre hermanos y desacople a la raíz.
 * - Indicadores visuales en tiempo real del destino (válido / inválido / reordenar).
 * - Sincronización bidireccional con escena 3D y ObjectInspector.
 * - Soporte para Undo/Redo atómico con ReparentCommand.
 */

import { EditorHierarchyModel, type HierarchyNode } from "../hierarchy/EditorHierarchyModel";
import { EditorGroupManager } from "../hierarchy/EditorGroupManager";
import { EditorClipboard } from "../clipboard/EditorClipboard";
import { EditorCommandHistory, ReparentCommand, DuplicateCommand, GroupNodesCommand, CompositeCommand } from "../history/EditorCommandHistory";
import { PrefabManager } from "../prefabs/PrefabManager";
import { PrefabSerializer } from "../prefabs/PrefabSerializer";
import { PrefabService } from "../prefabs/PrefabService";
import type { PlatformPrefabDto } from "../prefabs/PrefabTypes";
import { PROP_KINDS, propCatalogEntry } from "../../procedural/props/Props";
import { EDITOR_DESKTOP_TOOL_ACTIONS } from "./EditorActionCatalog";
import { createVpIcon, type VpIconName } from "@viper/ui-engine/core";
import {
	createVpActivityBar,
	createVpBadge,
	createVpButton,
	createVpTreeRow,
	injectVpSystemStyles,
	type VpActivityBarHandle,
} from "@viper/ui-components";

export interface EditorExplorerOptions {
	shortcutKey?: string; // Por defecto 'h'
	initialVisible?: boolean; // Por defecto false
}

export class EditorExplorer {
	private game: any;
	private events = new AbortController();
	private hierarchy: EditorHierarchyModel;
	private groupManager: EditorGroupManager;
	private clipboard: EditorClipboard;
	private history: EditorCommandHistory;
	private prefabManager: PrefabManager;

	public container!: HTMLElement;
	private currentTab: "scene" | "library" | "properties" = "scene";
	private activityBar!: HTMLElement;
	private activityBarHandle!: VpActivityBarHandle;
	private mainPanel!: HTMLElement;
	private headerTitleIcon!: HTMLElement;
	private headerTitleText!: HTMLElement;
	private headerEl!: HTMLElement;
	private btnCollapse!: HTMLButtonElement;
	private btnTabScene!: HTMLElement;
	private btnTabLibrary!: HTMLElement;
	private btnTabProperties!: HTMLElement;
	private sceneContentContainer!: HTMLElement;
	private libraryContainer!: HTMLElement;
	private propertiesContentContainer!: HTMLElement;
	private propertiesEmptyPlaceholder!: HTMLElement;

	private treeContainer!: HTMLElement;
	private searchInput!: HTMLInputElement;
	private btnToggleCoupling!: HTMLButtonElement;
	private btnTogglePivotEdit!: HTMLButtonElement;

	private librarySearchInput!: HTMLInputElement;
	private libraryCategorySelect!: HTMLSelectElement;
	/** Seed per generated prop kind ("Variar" rerolls one). */
	private proceduralSeeds = new Map<string, number>();
	private libraryListContainer!: HTMLElement;
	private cachedPrefabsList: PlatformPrefabDto[] = [];
	private isLoadingLibrary: boolean = false;

	public isVisible: boolean = false;
	private isCollapsed: boolean = false;
	private collapsedGroups: Set<string> = new Set();
	private _selectedNodeId: string | null = null;
	get selectedNodeId(): string | null {
		return this.game?.editorSelection?.getActiveId() ?? this._selectedNodeId;
	}
	set selectedNodeId(v: string | null) {
		this._selectedNodeId = v;
	}

	isNodeSelected(nodeId: string): boolean {
		if (this.game?.editorSelection) {
			return this.game.editorSelection.isSelected(nodeId);
		}
		return this.selectedNodeId === nodeId;
	}

	getVisibleNodeIds(): string[] {
		const visible: string[] = [];
		const traverse = (parentId: string | null) => {
			const children = this.hierarchy.getChildren(parentId);
			for (const child of children) {
				if (this.searchQuery) {
					const matchSelf = (child.customName || child.name).toLowerCase().includes(this.searchQuery);
					const matchDescendant = this.hierarchy.getDescendants(child.id).some((d) =>
						(d.customName || d.name).toLowerCase().includes(this.searchQuery)
					);
					if (!matchSelf && !matchDescendant) continue;
				}
				visible.push(child.id);
				if (child.isGroup && !this.collapsedGroups.has(child.id)) {
					traverse(child.id);
				}
			}
		};
		traverse(null);
		return visible;
	}

	updateSelectionVisuals() {
		const rows = this.treeContainer.querySelectorAll<HTMLElement>("[data-node-id]");
		const selection = this.game?.editorSelection;
		const activeId = selection ? selection.getActiveId() : this.selectedNodeId;

		rows.forEach((row) => {
			const nodeId = row.getAttribute("data-node-id");
			if (!nodeId) return;
			const isSelected = selection ? selection.isSelected(nodeId) : (this.selectedNodeId === nodeId);
			const isActive = (activeId === nodeId);
			const node = this.hierarchy.getNode(nodeId);
			const isPrefabRoot = !!node?.metadata?.isPrefabRoot;
			const isPrefabMember = !!node?.metadata?.prefabInstanceId;

			row.classList.toggle("selected", isSelected);
			row.classList.toggle("is-selected", isSelected);
			row.classList.toggle("active-selection", isActive);
			row.classList.toggle("is-active", isActive);
			row.classList.toggle("is-prefab-root", isPrefabRoot);
			row.classList.toggle("is-prefab-member", !isPrefabRoot && isPrefabMember);
		});

		if (this.currentTab === "properties") {
			this.updatePropertiesView(false);
		}
	}
	private searchQuery: string = "";
	private shortcutKey: string = "h";

	// Ancho configurable, límites y resizer
	public readonly minWidth: number = 260;
	public readonly maxWidth: number = 600;
	public currentWidth: number = 340;
	private isResizing: boolean = false;
	private resizerElement!: HTMLElement;
	private hideTimeoutId: any = null;

	// Estado de arrastre en el árbol (soporta arrastre múltiple)
	private draggedNodeIds: string[] = [];
	get draggedNodeId(): string | null {
		return this.draggedNodeIds.length > 0 ? this.draggedNodeIds[0] : null;
	}
	set draggedNodeId(id: string | null) {
		this.draggedNodeIds = id ? [id] : [];
	}
	private isSyncingSelection: boolean = false;

	constructor(
		game: any,
		hierarchy: EditorHierarchyModel,
		groupManager: EditorGroupManager,
		clipboard: EditorClipboard,
		history: EditorCommandHistory,
		prefabManager: PrefabManager,
		options: EditorExplorerOptions = {}
	) {
		this.game = game;
		this.hierarchy = hierarchy;
		this.groupManager = groupManager;
		this.clipboard = clipboard;
		this.history = history;
		this.prefabManager = prefabManager;
		if (options.shortcutKey) this.shortcutKey = options.shortcutKey.toLowerCase();

		// Restaurar ancho previo si existe en localStorage
		if (typeof localStorage !== "undefined") {
			try {
				const savedWidth = localStorage.getItem("viper_editor_explorer_width");
				if (savedWidth) {
					const parsed = parseInt(savedWidth, 10);
					if (!isNaN(parsed) && parsed >= this.minWidth && parsed <= this.maxWidth) {
						this.currentWidth = parsed;
					}
				}
			} catch {}
		}

		this.buildUI();
		this.setupKeyboardShortcuts();
		this.renderTree();
		if (options.initialVisible) {
			this.show();
		} else {
			this.hide(true);
		}
	}

	private buildUI() {
		injectVpSystemStyles();

		// Contenedor lateral acoplado (dock) unificado con el sistema Vanilla (.vp-panel)
		this.container = document.createElement("div");
		this.container.id = "editor-hierarchy-explorer";
		this.container.className = "vp-panel";
		this.container.style.width = `${this.currentWidth}px`;
		this.container.style.minWidth = `${this.minWidth}px`;
		this.container.style.maxWidth = `min(${this.maxWidth}px, 60vw)`;

		// ── Barra de Actividad vertical reutilizable (@viper/ui-components) ────
		this.activityBarHandle = createVpActivityBar({
			id: "editor-explorer-activity-bar",
			ariaLabel: "Secciones del explorador",
			activeId: this.currentTab,
			items: [
				{ id: "scene", label: "Escena (Jerarquía y objetos)", icon: "layers", accent: "var(--vp-cyan)" },
				{ id: "library", label: "Biblioteca (Prefabs)", icon: "package", accent: "var(--vp-amber)" },
				{ id: "properties", label: "Propiedades (Inspector del objeto)", icon: "sliders", accent: "var(--vp-purple)" },
			],
			onChange: (id) => this.switchTab(id as "scene" | "library" | "properties"),
		});
		this.activityBar = this.activityBarHandle.element;
		this.btnTabScene = this.activityBarHandle.getButton("scene")!;
		this.btnTabLibrary = this.activityBarHandle.getButton("library")!;
		this.btnTabProperties = this.activityBarHandle.getButton("properties")!;
		this.container.appendChild(this.activityBar);

		// ── Panel Principal a la derecha de la barra de actividad ───────────────
		this.mainPanel = document.createElement("div");
		this.mainPanel.id = "editor-explorer-main";
		this.container.appendChild(this.mainPanel);

		// ── Encabezado ──────────────────────────────────────────────────────────
		const header = document.createElement("div");
		header.className = "vp-exp-header";
		header.style.setProperty("--vp-item-accent", "var(--vp-cyan)");
		this.headerEl = header;

		const titleBox = document.createElement("div");
		titleBox.className = "vp-exp-title-box";

		this.headerTitleIcon = document.createElement("span");
		this.headerTitleIcon.className = "vp-config-group-icon vp-exp-title-icon";
		this.headerTitleIcon.appendChild(createVpIcon("layers", { size: 16 }));

		this.headerTitleText = document.createElement("span");
		this.headerTitleText.className = "vp-exp-title-text";
		this.headerTitleText.textContent = "Jerarquía / Escena";

		const headerBadge = document.createElement("span");
		headerBadge.className = "vp-exp-shortcut";
		headerBadge.textContent = this.shortcutKey.toUpperCase();
		headerBadge.title = `Atajo: tecla '${this.shortcutKey.toUpperCase()}'`;

		titleBox.append(this.headerTitleIcon, this.headerTitleText, headerBadge);

		const headerControls = document.createElement("div");
		headerControls.className = "vp-exp-header-controls";

		this.btnCollapse = createVpButton({
			icon: "arrowUp",
			variant: "secondary",
			size: "xs",
			className: "vp-btn--icon",
			ariaLabel: "Minimizar o maximizar",
			title: "Minimizar / Maximizar",
			onClick: () => this.toggleCollapse(),
		});

		const btnClose = createVpButton({
			icon: "close",
			variant: "secondary",
			size: "xs",
			className: "vp-btn--icon",
			ariaLabel: "Ocultar explorador",
			title: `Ocultar (Atajo: tecla '${this.shortcutKey.toUpperCase()}')`,
			onClick: () => this.hide(),
		});

		headerControls.append(this.btnCollapse, btnClose);
		header.append(titleBox, headerControls);
		this.mainPanel.appendChild(header);

		// ── Tirador de Resize lateral (Borde derecho) ───────────────────────────
		this.resizerElement = document.createElement("div");
		this.resizerElement.id = "editor-explorer-resizer";
		this.resizerElement.className = "vp-resizer-v";
		this.resizerElement.title = `Arrastra para ajustar el ancho (${this.minWidth}px - ${this.maxWidth}px)`;
		this.container.appendChild(this.resizerElement);
		this.setupResizer();

		// ── Contenedor de la pestaña Escena ──────────────────────────────────────
		this.sceneContentContainer = document.createElement("div");
		this.sceneContentContainer.className = "vp-exp-pane";

		// ── Barra de herramientas ───────────────────────────────────────────────
		const toolbar = document.createElement("div");
		toolbar.className = "vp-exp-toolbar";

		const createToolBtn = (
			label: string,
			icon: VpIconName,
			title: string,
			onClick: () => void,
			accent?: string,
			solid = false,
		) => createVpButton({
			label,
			icon,
			variant: "secondary",
			accent,
			className: solid ? "vp-exp-btn-solid" : accent ? "vp-exp-btn-accent" : undefined,
			size: "xs",
			title,
			onClick,
		});

		// Botón Grupo (Agrupa elementos seleccionados o crea grupo en raíz)
		const btnNewGroup = createToolBtn("Grupo", "folder", "Agrupa los elementos seleccionados en un nuevo grupo (Ctrl+G), o crea un grupo vacío si no hay selección", () => {
			this.handleCreateGroup();
		}, "var(--vp-cyan)");
		btnNewGroup.dataset.editorAction = "create-group";

		// Botón Crear Subgrupo Explícito (Acción diferenciada)
		const btnNewSubgroup = createToolBtn("Subgrupo", "add", "Crea un subgrupo explícito dentro del grupo seleccionado", () => {
			this.handleCreateSubgroup();
		}, "var(--vp-cyan)");
		btnNewSubgroup.dataset.editorAction = "create-subgroup";

		// Botón Agrupar Selección (Agrupa el elemento seleccionado dentro de un nuevo grupo)
		const btnGroupSelection = createToolBtn("Agrupar", "layers", "Agrupa los elementos seleccionados dentro de un nuevo grupo (Ctrl+G)", () => {
			this.handleGroupSelection();
		}, "var(--vp-indigo)");
		btnGroupSelection.dataset.editorAction = "group";

		// Botón Desagrupar
		const btnUngroup = createToolBtn("Desagrupar", "remove", "Desagrupa el grupo seleccionado devolviendo sus hijos al nivel superior (Ctrl+Shift+G)", () => {
			this.handleUngroup();
		}, "var(--vp-magenta)");
		btnUngroup.dataset.editorAction = "ungroup";

		// Botón Desacoplar
		const btnDecouple = createToolBtn("Desacoplar", "moveHorizontal", "Desacopla el elemento seleccionado de su grupo actual (sube a la raíz)", () => {
			this.handleDecouple();
		}, "var(--vp-red)");
		btnDecouple.dataset.editorAction = "decouple";

		// Botón Modo Acoples (Visualizar líneas y recuadros conectores 3D)
		this.btnToggleCoupling = createToolBtn(
			"Acoples: OFF",
			"bolt",
			"Modo Acoples 3D: Muestra los recuadros superiores de acople.\n• Arrastrar recuadro: Mover objeto en 3D (conserva su grupo)\n• Shift + Arrastrar: Vincular / Acoplar a otro grupo\n• Clic derecho: Desacoplar a la raíz\n(Atajo: tecla 'C')",
			() => {
				this.toggleCouplingMode();
			},
			"var(--vp-cyan)",
		);
		this.btnToggleCoupling.setAttribute("aria-pressed", "false");
		this.btnToggleCoupling.dataset.editorAction = "coupling";

		// Botón Modo Editar Pivote (Reubicar pivote sin mover objetos)
		this.btnTogglePivotEdit = createToolBtn("Pivote: OFF", "target", "Modo para reubicar el pivote de un grupo sin mover sus objetos", () => {
			this.togglePivotEditMode();
		}, "var(--vp-purple)");
		this.btnTogglePivotEdit.setAttribute("aria-pressed", "false");
		this.btnTogglePivotEdit.dataset.editorAction = "pivot";

		// Botón Duplicar (Portapapeles gestionado por atajos universales Ctrl+C / Ctrl+V)
		const btnDuplicate = createToolBtn("Duplicar", "copy", "Duplica el elemento o grupo actual con nuevos UUIDs (Ctrl+D)", () => this.handleDuplicate(), "var(--vp-indigo)");
		btnDuplicate.dataset.editorAction = "duplicate";

		// Botones Prefab
		const btnSavePrefab = createToolBtn("Prefab", "star", "Guarda el grupo seleccionado como un prefab persistente", () => this.handleSavePrefab(), "var(--vp-amber)", true);
		const btnExport = createToolBtn("Exp", "export", "Exporta el grupo seleccionado como JSON descargable", () => this.handleExportJson(), "var(--vp-green)");
		const btnImport = createToolBtn("Imp", "import", "Importa un archivo JSON de prefab", () => this.handleImportJson(), "var(--vp-amber)");
		btnSavePrefab.dataset.editorAction = "save-prefab";
		btnExport.dataset.editorAction = "export";
		btnImport.dataset.editorAction = "import";
		const desktopActionIds = new Set(EDITOR_DESKTOP_TOOL_ACTIONS.map(({ id }) => id));
		const desktopButtons = [btnNewGroup, btnNewSubgroup, btnGroupSelection, btnUngroup, btnDecouple, this.btnToggleCoupling, this.btnTogglePivotEdit, btnDuplicate, btnSavePrefab, btnExport, btnImport];
		const renderedDesktopActionIds = new Set(desktopButtons.map((button) => button.dataset.editorAction));
		if (renderedDesktopActionIds.size !== desktopActionIds.size || [...desktopActionIds].some((id) => !renderedDesktopActionIds.has(id))) {
			throw new Error("Las herramientas del editor de escritorio no coinciden con el catálogo de acciones");
		}

		toolbar.append(
			btnNewGroup,
			btnNewSubgroup,
			btnGroupSelection,
			btnUngroup,
			btnDecouple,
			this.btnToggleCoupling,
			this.btnTogglePivotEdit,
			btnDuplicate,
			btnSavePrefab,
			btnExport,
			btnImport,
		);
		this.sceneContentContainer.appendChild(toolbar);

		// ── Buscador ───────────────────────────────────────────────────────────
		const searchRow = document.createElement("div");
		searchRow.className = "vp-exp-search-row";
		const searchBox = document.createElement("div");
		searchBox.className = "vp-exp-search-box";
		const searchIcon = document.createElement("span");
		searchIcon.className = "vp-exp-search-icon";
		searchIcon.setAttribute("aria-hidden", "true");
		searchIcon.appendChild(createVpIcon("search", { size: 14 }));

		this.searchInput = document.createElement("input");
		this.searchInput.type = "text";
		this.searchInput.className = "vp-input vp-exp-search-input";
		this.searchInput.placeholder = "Buscar objeto o grupo…";
		this.searchInput.setAttribute("aria-label", "Buscar objeto o grupo");
		this.searchInput.oninput = (e) => {
			this.searchQuery = (e.target as HTMLInputElement).value.toLowerCase();
			this.renderTree();
		};
		searchBox.append(searchIcon, this.searchInput);
		searchRow.appendChild(searchBox);
		this.sceneContentContainer.appendChild(searchRow);

		// ── Contenedor del árbol ────────────────────────────────────────────────
		this.treeContainer = document.createElement("div");
		this.treeContainer.className = "vp-exp-tree";
		this.treeContainer.setAttribute("role", "tree");
		this.sceneContentContainer.appendChild(this.treeContainer);
		this.mainPanel.appendChild(this.sceneContentContainer);

		// ── Contenedor de la pestaña Biblioteca ──────────────────────────────────
		this.libraryContainer = document.createElement("div");
		this.libraryContainer.className = "vp-exp-pane";
		this.libraryContainer.hidden = true;

		const libSearchRow = document.createElement("div");
		libSearchRow.className = "vp-exp-search-row";

		const searchInputAndRefresh = document.createElement("div");
		searchInputAndRefresh.className = "vp-exp-search-line";

		const libSearchBox = document.createElement("div");
		libSearchBox.className = "vp-exp-search-box";
		const libSearchIcon = document.createElement("span");
		libSearchIcon.className = "vp-exp-search-icon";
		libSearchIcon.setAttribute("aria-hidden", "true");
		libSearchIcon.appendChild(createVpIcon("search", { size: 14 }));

		this.librarySearchInput = document.createElement("input");
		this.librarySearchInput.type = "text";
		this.librarySearchInput.className = "vp-input vp-exp-search-input";
		this.librarySearchInput.placeholder = "Buscar prefab o etiqueta…";
		this.librarySearchInput.setAttribute("aria-label", "Buscar prefab o etiqueta");
		this.librarySearchInput.oninput = () => this.renderLibrary();
		libSearchBox.append(libSearchIcon, this.librarySearchInput);

		const btnRefreshLib = createVpButton({
			icon: "refresh",
			variant: "secondary",
			size: "sm",
			className: "vp-btn--icon",
			ariaLabel: "Recargar biblioteca",
			title: "Recargar biblioteca",
			onClick: () => this.loadLibraryPrefabs(),
		});

		searchInputAndRefresh.append(libSearchBox, btnRefreshLib);

		const filterRow = document.createElement("div");
		filterRow.className = "vp-exp-search-line";

		const filterLabel = document.createElement("span");
		filterLabel.className = "vp-exp-filter-label";
		filterLabel.textContent = "Categoría:";

		this.libraryCategorySelect = document.createElement("select");
		this.libraryCategorySelect.className = "vp-select vp-exp-select";
		this.libraryCategorySelect.setAttribute("aria-label", "Filtrar por categoría");
		[
			["all", "Todas las categorías"],
			["general", "General"],
			["defensas", "Defensas"],
			["edificios", "Edificios"],
			["vehiculos", "Vehículos"],
			["decoracion", "Decoración"],
			["procedural", "Generados por código"],
		].forEach(([value, label]) => {
			const opt = document.createElement("option");
			opt.value = value;
			opt.textContent = label;
			this.libraryCategorySelect.appendChild(opt);
		});
		this.libraryCategorySelect.onchange = () => this.renderLibrary();

		filterRow.append(filterLabel, this.libraryCategorySelect);

		libSearchRow.append(searchInputAndRefresh, filterRow);
		this.libraryContainer.appendChild(libSearchRow);

		this.libraryListContainer = document.createElement("div");
		this.libraryListContainer.className = "vp-exp-library-list";
		this.libraryContainer.appendChild(this.libraryListContainer);
		this.mainPanel.appendChild(this.libraryContainer);

		// ── Contenedor de la pestaña Propiedades (Inspector) ────────────────────
		this.propertiesContentContainer = document.createElement("div");
		this.propertiesContentContainer.className = "vp-exp-pane vp-exp-properties";
		this.propertiesContentContainer.hidden = true;

		this.propertiesEmptyPlaceholder = document.createElement("div");
		this.propertiesEmptyPlaceholder.className = "vp-exp-empty";
		const emptyIcon = document.createElement("div");
		emptyIcon.className = "vp-config-group-icon vp-exp-empty-icon";
		emptyIcon.appendChild(createVpIcon("sliders", { size: 22 }));
		const emptyTitle = document.createElement("div");
		emptyTitle.className = "vp-exp-empty-title";
		emptyTitle.textContent = "Propiedades del Objeto";
		const emptyHint = document.createElement("div");
		emptyHint.className = "vp-exp-empty-hint";
		emptyHint.textContent = "Selecciona un objeto o grupo en la escena o en la lista de jerarquía para ver y modificar sus propiedades.";
		this.propertiesEmptyPlaceholder.append(emptyIcon, emptyTitle, emptyHint);
		this.propertiesContentContainer.appendChild(this.propertiesEmptyPlaceholder);
		this.mainPanel.appendChild(this.propertiesContentContainer);
		if (this.game?.objectInspector?.container) {
			this.ensureInspectorDocked();
		}

		document.body.appendChild(this.container);
	}

	private setupResizer() {
		if (!this.resizerElement || typeof window === "undefined") return;

		this.resizerElement.addEventListener("pointerdown", (e: PointerEvent) => {
			e.preventDefault();
			e.stopPropagation();
			this.isResizing = true;
			this.resizerElement.classList?.add?.("active");
			this.container.classList?.add?.("resizing");
			if (document.body) {
				document.body.style.cursor = "col-resize";
				document.body.style.userSelect = "none";
			}

			const onPointerMove = (moveEvent: PointerEvent) => {
				if (!this.isResizing) return;
				const maxW = Math.min(this.maxWidth, window.innerWidth * 0.6);
				const newWidth = Math.round(Math.max(this.minWidth, Math.min(maxW, moveEvent.clientX)));
				this.setWidth(newWidth);
			};

			const onPointerUp = () => {
				this.isResizing = false;
				this.resizerElement.classList?.remove?.("active");
				this.container.classList?.remove?.("resizing");
				if (document.body) {
					document.body.style.cursor = "";
					document.body.style.userSelect = "";
				}
				window.removeEventListener("pointermove", onPointerMove);
				window.removeEventListener("pointerup", onPointerUp);
				if (typeof localStorage !== "undefined") {
					try {
						localStorage.setItem("viper_editor_explorer_width", String(this.currentWidth));
					} catch {}
				}
			};

			window.addEventListener("pointermove", onPointerMove);
			window.addEventListener("pointerup", onPointerUp);
		}, { signal: this.events.signal });
	}

	public setWidth(width: number) {
		const maxW = typeof window !== "undefined" ? Math.min(this.maxWidth, window.innerWidth * 0.6) : this.maxWidth;
		const clamped = Math.round(Math.max(this.minWidth, Math.min(maxW, width)));
		this.currentWidth = clamped;
		this.container.style.width = `${clamped}px`;
	}

	private setupKeyboardShortcuts() {
		window.addEventListener("keydown", (e: KeyboardEvent) => {
			// Ignorar si el foco está en un campo de texto
			if (e.defaultPrevented || e.repeat || this.game.gameMode !== "editor" || isTextInput(document.activeElement)) return;

			// Alternar visibilidad con atajo configurable (por defecto 'H')
			if (e.key.toLowerCase() === this.shortcutKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
				e.preventDefault();
				this.toggleVisibility();
				return;
			}

			if (this.game.interaction?.blocksScene) return;

			// Alternar modo de acoples con tecla 'C' cuando el editor esté activo
			if (e.key.toLowerCase() === "c" && !e.ctrlKey && !e.altKey && !e.metaKey) {
				if (this.game.gameMode === "editor") {
					e.preventDefault();
					this.toggleCouplingMode();
					return;
				}
			}

			// Deshacer / Rehacer
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
				if (e.shiftKey) {
					if (this.history.canRedo()) {
						e.preventDefault();
						this.history.redo();
						this.renderTree();
					}
				} else {
					if (this.history.canUndo()) {
						e.preventDefault();
						this.history.undo();
						this.renderTree();
					}
				}
			}

			// Copiar con Ctrl+C
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && !e.shiftKey && !e.altKey) {
				e.preventDefault();
				this.handleCopy();
				return;
			}

			// Pegar con Ctrl+V
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v" && !e.shiftKey && !e.altKey) {
				e.preventDefault();
				this.handlePaste();
				return;
			}

			// Duplicar con Ctrl+D
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && !e.shiftKey && !e.altKey) {
				e.preventDefault();
				this.handleDuplicate();
				return;
			}

			// Agrupar con Ctrl+G
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "g" && !e.shiftKey) {
				e.preventDefault();
				this.handleGroupSelection();
				return;
			}

			// Desagrupar con Ctrl+Shift+G
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "g" && e.shiftKey) {
				e.preventDefault();
				this.handleUngroup();
				return;
			}
		}, { signal: this.events.signal });
	}

	show() {
		if (this.hideTimeoutId) {
			clearTimeout(this.hideTimeoutId);
			this.hideTimeoutId = null;
		}
		this.isVisible = true;
		this.container.style.display = "flex";
		this.ensureInspectorDocked();
		this.switchTab(this.currentTab);

		if (typeof requestAnimationFrame !== "undefined") {
			requestAnimationFrame(() => {
				this.container.classList?.add?.("open");
			});
		} else {
			this.container.classList?.add?.("open");
		}

		this.renderTree();
		if (this.game?.updateEditorInteractionMode) {
			this.game.updateEditorInteractionMode();
		} else {
			if (typeof document !== "undefined" && document.pointerLockElement) {
				document.exitPointerLock();
			}
			if (this.game?.cameraController) {
				this.game.cameraController.setUIOpen(true);
			}
		}
	}

	hide(immediate: boolean = false) {
		this.cancelDrag();
		this.isVisible = false;

		if (this.hideTimeoutId) {
			clearTimeout(this.hideTimeoutId);
			this.hideTimeoutId = null;
		}

		this.container.classList?.remove?.("open");

		if (immediate || typeof setTimeout === "undefined") {
			this.container.style.display = "none";
		} else {
			this.hideTimeoutId = setTimeout(() => {
				if (!this.isVisible) {
					this.container.style.display = "none";
				}
				this.hideTimeoutId = null;
			}, 300);
		}

		if (this.game?.updateEditorInteractionMode) {
			this.game.updateEditorInteractionMode();
		} else if (this.game?.cameraController) {
			this.game.cameraController.setUIOpen(false);
		}
	}

	toggleVisibility() {
		if (this.isVisible) this.hide();
		else this.show();
	}

	public switchTab(tab: "scene" | "library" | "properties") {
		this.currentTab = tab;
		this.activityBarHandle?.setActive(tab);

		if (this.sceneContentContainer) this.sceneContentContainer.hidden = this.isCollapsed || tab !== "scene";
		if (this.libraryContainer) this.libraryContainer.hidden = this.isCollapsed || tab !== "library";
		if (this.propertiesContentContainer) this.propertiesContentContainer.hidden = this.isCollapsed || tab !== "properties";

		const setHeader = (icon: VpIconName, title: string, accent: string) => {
			if (this.headerEl) this.headerEl.style.setProperty("--vp-item-accent", accent);
			if (this.headerTitleIcon) {
				this.headerTitleIcon.replaceChildren(createVpIcon(icon, { size: 17 }));
			}
			if (this.headerTitleText) this.headerTitleText.textContent = title;
		};

		if (tab === "scene") {
			setHeader("layers", "Jerarquía / Escena", "var(--vp-cyan)");
			this.renderTree();
		} else if (tab === "library") {
			setHeader("package", "Biblioteca de Prefabs", "var(--vp-amber)");
			this.loadLibraryPrefabs();
		} else if (tab === "properties") {
			setHeader("sliders", "Propiedades / Inspector", "var(--vp-purple)");
			this.updatePropertiesView();
		}
	}

	private ensureInspectorDocked() {
		if (!this.game?.objectInspector?.container || !this.propertiesContentContainer) return;
		const c = this.game.objectInspector.container;
		if (c.parentElement === this.propertiesContentContainer) return;

		c.style.position = "static";
		c.style.top = "auto";
		c.style.right = "auto";
		c.style.width = "100%";
		c.style.maxHeight = "none";
		c.style.height = "auto";
		c.style.border = "none";
		c.style.borderRadius = "0";
		c.style.boxShadow = "none";
		c.style.background = "transparent";
		c.style.padding = "10px 14px";
		c.style.boxSizing = "border-box";
		if (c.firstElementChild) {
			(c.firstElementChild as HTMLElement).style.display = "none";
		}
		if (c.parentElement && typeof c.parentElement.removeChild === "function") {
			c.parentElement.removeChild(c);
		}
		this.propertiesContentContainer.appendChild(c);
	}

	public updatePropertiesView(syncInspector: boolean = true) {
		if (!this.propertiesContentContainer) return;

		this.ensureInspectorDocked();

		// Si no hay nodo seleccionado
		if (!this.selectedNodeId) {
			if (this.propertiesEmptyPlaceholder) this.propertiesEmptyPlaceholder.style.display = "flex";
			if (this.game?.objectInspector?.container) {
				this.game.objectInspector.container.style.display = "none";
			}
			return;
		}

		if (this.propertiesEmptyPlaceholder) this.propertiesEmptyPlaceholder.style.display = "none";

		if (this.game?.objectInspector && this.game.objectInspector.container) {
			const inspectorContainer = this.game.objectInspector.container;

			if (syncInspector) {
				const node = this.hierarchy.getNode(this.selectedNodeId);
				if (node) {
					if (node.isGroup) {
						const proxy = this.groupManager.getOrCreatePivotProxy(node.id);
						if (this.game.objectInspector.selectedObject !== proxy) {
							this.game.objectInspector.show(proxy);
						}
					} else {
						const obj = this.resolveObject3D(node.id);
						if (obj && this.game.objectInspector.selectedObject !== obj) {
							this.game.objectInspector.show(obj);
						}
					}
				}
			}
			inspectorContainer.style.display = "flex";
		}
	}

	private toggleCollapse() {
		this.isCollapsed = !this.isCollapsed;
		this.container.classList?.toggle?.("is-collapsed", this.isCollapsed);
		if (this.btnCollapse) {
			this.btnCollapse.replaceChildren(createVpIcon(this.isCollapsed ? "arrowDown" : "arrowUp", { size: 13 }));
		}
		if (this.isCollapsed) {
			if (this.sceneContentContainer) this.sceneContentContainer.hidden = true;
			if (this.libraryContainer) this.libraryContainer.hidden = true;
			if (this.propertiesContentContainer) this.propertiesContentContainer.hidden = true;
		} else {
			this.switchTab(this.currentTab);
		}
	}

	private setToggleBtnState(btn: HTMLButtonElement | undefined, label: string, icon: VpIconName, active: boolean) {
		if (!btn) return;
		btn.classList.toggle("is-active", active);
		btn.setAttribute("aria-pressed", String(active));
		const text = document.createElement("span");
		text.textContent = label;
		btn.replaceChildren(createVpIcon(icon, { size: 13 }), text);
	}

	public toggleCouplingMode() {
		const active = !this.groupManager.isCouplingMode();
		this.groupManager.setCouplingMode(active, (id) => this.resolveObject3D(id));
		this.setToggleBtnState(this.btnToggleCoupling, `Acoples: ${active ? "ON" : "OFF"}`, "bolt", active);
		this.game.updateEditorInteractionMode?.();
	}

	/** Runs editor operations from the compact touch toolbar without hiding desktop tools. */
	public performMobileAction(action: string) {
		switch (action) {
			case "undo":
				if (this.history.undo()) this.renderTree();
				break;
			case "redo":
				if (this.history.redo()) this.renderTree();
				break;
			case "duplicate": this.handleDuplicate(); break;
			case "group": this.handleGroupSelection(); break;
			case "create-group": this.handleCreateGroup(); break;
			case "create-subgroup": this.handleCreateSubgroup(); break;
			case "ungroup": this.handleUngroup(); break;
			case "decouple": this.handleDecouple(); break;
			case "coupling": this.toggleCouplingMode(); break;
			case "pivot": this.togglePivotEditMode(); break;
			case "copy": this.handleCopy(); break;
			case "paste": this.handlePaste(); break;
			case "save-prefab": void this.handleSavePrefab(); break;
			case "export": this.handleExportJson(); break;
			case "import": this.handleImportJson(); break;
		}
	}

	private togglePivotEditMode() {
		const active = !this.groupManager.isPivotEditMode();
		this.groupManager.setPivotEditMode(active);
		this.setToggleBtnState(this.btnTogglePivotEdit, `Pivote: ${active ? "ON" : "OFF"}`, "target", active);
	}

	selectNode(nodeId: string | null, syncInspector: boolean = true) {
		if (this.isSyncingSelection) return;
		if (this.selectedNodeId === nodeId && !syncInspector) return;

		this.isSyncingSelection = true;
		try {
			this._selectedNodeId = nodeId;

			if (this.game?.editorSelection) {
				if (nodeId) {
					if (!this.game.editorSelection.isSelected(nodeId)) {
						this.game.editorSelection.selectSingle(nodeId, "explorer");
					}
				} else {
					if (this.game.editorSelection.getCount() > 0) {
						this.game.editorSelection.clear("explorer");
					}
				}
			}

			this.updateSelectionVisuals();

			if (!syncInspector) return;

			if (!nodeId) {
				if (this.game?.objectInspector && this.game.objectInspector.isVisible) {
					this.game.objectInspector.detachAndClear?.();
				}
				return;
			}

			const node = this.hierarchy.getNode(nodeId);
			if (!node) return;

			if (node.isGroup) {
				// Seleccionar proxy de pivote central de grupo
				const proxy = this.groupManager.getOrCreatePivotProxy(node.id);
				if (this.game?.objectInspector && this.game.objectInspector.selectedObject !== proxy) {
					this.game.objectInspector.show(proxy);
				}
			} else {
				// Seleccionar objeto físico individual
				const obj = this.resolveObject3D(node.id);
				if (obj && this.game?.objectInspector && this.game.objectInspector.selectedObject !== obj) {
					this.game.objectInspector.show(obj);
				}
			}
		} finally {
			this.isSyncingSelection = false;
		}
	}

	renderTree() {
		this.treeContainer.innerHTML = "";
		const rootNodes = this.hierarchy.getChildren(null);

		if (rootNodes.length === 0) {
			const emptyMsg = document.createElement("div");
			emptyMsg.className = "vp-exp-empty";
			const emptyIcon = document.createElement("div");
			emptyIcon.className = "vp-config-group-icon vp-exp-empty-icon";
			emptyIcon.appendChild(createVpIcon("layers", { size: 22 }));
			const emptyText = document.createElement("div");
			emptyText.className = "vp-exp-empty-hint";
			emptyText.textContent = "No hay objetos en la escena";
			emptyMsg.append(emptyIcon, emptyText);
			this.treeContainer.appendChild(emptyMsg);
			return;
		}

		rootNodes.forEach((node) => {
			this.renderNodeItem(node, this.treeContainer, 0);
		});

		// Zona dedicada para soltar y desacoplar hacia la raíz
		const decoupleZone = document.createElement("div");
		decoupleZone.className = "vp-dropzone vp-exp-decouple";
		const decoupleText = document.createElement("span");
		decoupleText.textContent = "Soltar aquí para desacoplar a la raíz";
		decoupleZone.append(createVpIcon("import", { size: 14 }), decoupleText);

		decoupleZone.ondragover = (e) => {
			if (this.draggedNodeIds.length === 0 && !e.dataTransfer?.types.includes("text/plain")) return;
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
			decoupleZone.classList.add("is-dragover");
		};

		decoupleZone.ondragleave = () => {
			decoupleZone.classList.remove("is-dragover");
		};

		decoupleZone.ondrop = (e) => {
			e.preventDefault();
			let draggedIds = [...this.draggedNodeIds];
			if (draggedIds.length === 0) {
				const json = e.dataTransfer?.getData("application/json");
				if (json) {
					try { draggedIds = JSON.parse(json); } catch (_) {}
				}
				if (draggedIds.length === 0) {
					const plain = e.dataTransfer?.getData("text/plain");
					if (plain) draggedIds = [plain];
				}
			}

			if (draggedIds.length === 0) return;

			const affectedOldParents = new Set<string>();
			const commands: ReparentCommand[] = [];
			const validIds: string[] = [];

			for (const id of draggedIds) {
				const n = this.hierarchy.getNode(id);
				if (!n || !n.parentId) continue;

				const oldParentId = n.parentId;
				const oldOrder = n.order;
				affectedOldParents.add(oldParentId);
				validIds.push(id);

				this.hierarchy.reparent(id, null);

				commands.push(
					new ReparentCommand(this.hierarchy, id, oldParentId, oldOrder, null, undefined, () => this.renderTree())
				);
			}

			if (validIds.length === 0) return;

			for (const oldPId of affectedOldParents) {
				this.groupManager.recenterGroupPivot(oldPId, (id) => this.resolveObject3D(id));
			}
			this.groupManager.updateCouplingVisuals((id) => this.resolveObject3D(id));

			if (commands.length === 1) {
				this.history.execute(commands[0]);
			} else if (commands.length > 1) {
				const composite = new CompositeCommand("Decouple Multiple Nodes", commands);
				this.history.execute(composite);
			}

			this.renderTree();

			if (this.game?.editorSelection) {
				this.game.editorSelection.clear("explorer");
				for (const id of validIds) {
					this.game.editorSelection.toggle(id, "explorer");
				}
			} else {
				this.selectNode(validIds[0]);
			}
		};

		this.treeContainer.appendChild(decoupleZone);
	}

	private renderNodeItem(node: HierarchyNode, parentElement: HTMLElement, depth: number) {
		// Filtro de búsqueda
		if (this.searchQuery) {
			const matchSelf = (node.customName || node.name).toLowerCase().includes(this.searchQuery);
			const matchDescendant = this.hierarchy.getDescendants(node.id).some((d) =>
				(d.customName || d.name).toLowerCase().includes(this.searchQuery)
			);
			if (!matchSelf && !matchDescendant) return;
		}

		const isPrefabMember = !!node.metadata?.prefabInstanceId;
		const isPrefabRoot = !!node.metadata?.isPrefabRoot;
		const isSelected = this.isNodeSelected(node.id);
		const isActive = this.selectedNodeId === node.id;
		const isCollapsed = this.collapsedGroups.has(node.id);
		const nodeAccent = isPrefabRoot || isPrefabMember
			? "var(--vp-amber)"
			: node.isGroup
				? "var(--vp-cyan)"
				: this.getNodeAccent(node.type);

		const rowHandle = createVpTreeRow({
			nodeId: node.id,
			label: node.customName || node.name,
			icon: node.isGroup ? (isPrefabMember ? "package" : "folder") : this.getNodeIcon(node.type),
			depth,
			isGroup: node.isGroup,
			isCollapsed,
			isSelected,
			isActive,
			accent: nodeAccent,
			badgeText: isPrefabRoot ? `v${node.metadata?.prefabVersion || 1}` : undefined,
			badgeTitle: isPrefabRoot ? `Instancia de prefab: ${node.metadata?.prefabName || ""}` : undefined,
			draggable: true,
			onToggle: () => {
				if (isCollapsed) this.collapsedGroups.delete(node.id);
				else this.collapsedGroups.add(node.id);
				this.renderTree();
			},
		});
		const itemRow = rowHandle.element;
		itemRow.setAttribute("role", "treeitem");
		itemRow.setAttribute("aria-selected", String(isSelected));
		itemRow.classList.toggle("selected", isSelected);
		itemRow.classList.toggle("active-selection", isActive);
		itemRow.classList.toggle("is-prefab-root", isPrefabRoot);
		itemRow.classList.toggle("is-prefab-member", !isPrefabRoot && isPrefabMember);

		// ── Drag & Drop de Explorer ─────────────────────────────────────────────

		itemRow.ondragstart = (e) => {
			if (isTextInput(document.activeElement)) {
				(document.activeElement as HTMLElement)?.blur?.();
			}
			if (this.game.interaction) {
				this.game.interaction.begin("tree-drag", () => this.cancelDrag());
			}

			// Si el nodo arrastrado está dentro de la multiselección, arrastramos todos los nodos seleccionados
			const selection = this.game?.editorSelection;
			if (selection && selection.isSelected(node.id)) {
				this.draggedNodeIds = selection.getEffectiveTransformNodeIds();
			} else {
				this.draggedNodeIds = [node.id];
				if (selection) {
					selection.selectSingle(node.id, "explorer");
				} else {
					this.selectNode(node.id, false);
				}
			}

			e.dataTransfer?.setData("application/json", JSON.stringify(this.draggedNodeIds));
			e.dataTransfer?.setData("text/plain", this.draggedNodeIds[0] || node.id);
			if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";

			// Atenuar visualmente todas las filas que se arrastran
			for (const draggedId of this.draggedNodeIds) {
				const row = this.treeContainer.querySelector<HTMLElement>(`[data-node-id="${draggedId}"]`);
				if (row) row.classList.add("is-dragging");
			}
		};

		itemRow.ondragend = () => {
			this.game.interaction?.end("tree-drag");
			for (const draggedId of this.draggedNodeIds) {
				const row = this.treeContainer.querySelector<HTMLElement>(`[data-node-id="${draggedId}"]`);
				if (row) {
					row.classList.remove("is-dragging");
					this.resetRowDropStyles(row);
				}
			}
			this.draggedNodeIds = [];
			this.updateSelectionVisuals();
		};

		itemRow.ondragover = (e) => {
			let draggedIds = this.draggedNodeIds;
			if (draggedIds.length === 0 && e.dataTransfer?.types.includes("text/plain")) {
				draggedIds = this.draggedNodeId ? [this.draggedNodeId] : [];
			}
			if (draggedIds.length === 0 || draggedIds.includes(node.id)) return;
			e.preventDefault();

			const rect = itemRow.getBoundingClientRect();
			const relY = e.clientY - rect.top;
			const height = rect.height;

			let dropPosition: "before" | "after" | "inside" = "inside";
			if (relY < height * 0.25) {
				dropPosition = "before";
			} else if (relY > height * 0.75) {
				dropPosition = "after";
			} else {
				dropPosition = node.isGroup ? "inside" : (relY < height * 0.5 ? "before" : "after");
			}

			// Validar que todos los nodos arrastrados puedan reparentarse hacia targetParentId
			const targetParentId = dropPosition === "inside" ? node.id : node.parentId;
			const allAllowed = draggedIds.every((id) => this.hierarchy.canReparent(id, targetParentId).allowed);

			this.resetRowDropStyles(itemRow);
			if (!allAllowed) {
				if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
				itemRow.classList.add("is-drop-invalid");
			} else {
				if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
				if (dropPosition === "before") {
					itemRow.classList.add("is-drop-before");
				} else if (dropPosition === "after") {
					itemRow.classList.add("is-drop-after");
				} else {
					itemRow.classList.add("is-drop-inside");
				}
			}
		};

		itemRow.ondragleave = () => {
			this.resetRowDropStyles(itemRow);
		};

		itemRow.ondrop = (e) => {
			e.preventDefault();
			e.stopPropagation();
			this.resetRowDropStyles(itemRow);

			let draggedIds = [...this.draggedNodeIds];
			if (draggedIds.length === 0) {
				const json = e.dataTransfer?.getData("application/json");
				if (json) {
					try { draggedIds = JSON.parse(json); } catch (_) {}
				}
				if (draggedIds.length === 0) {
					const plain = e.dataTransfer?.getData("text/plain");
					if (plain) draggedIds = [plain];
				}
			}

			if (draggedIds.length === 0) return;

			draggedIds = draggedIds.filter((id) => id !== node.id);
			if (draggedIds.length === 0) return;

			const rect = itemRow.getBoundingClientRect();
			const relY = e.clientY - rect.top;
			const height = rect.height;

			let dropPosition: "before" | "after" | "inside" = "inside";
			if (relY < height * 0.25) {
				dropPosition = "before";
			} else if (relY > height * 0.75) {
				dropPosition = "after";
			} else {
				dropPosition = node.isGroup ? "inside" : (relY < height * 0.5 ? "before" : "after");
			}

			let targetParentId: string | null = null;
			let baseTargetOrder: number | undefined = undefined;

			if (dropPosition === "inside") {
				targetParentId = node.id;
				baseTargetOrder = undefined;
			} else if (dropPosition === "before") {
				targetParentId = node.parentId;
				baseTargetOrder = node.order;
			} else {
				targetParentId = node.parentId;
				baseTargetOrder = node.order + 1;
			}

			// Validar cada nodo arrastrado
			const validIds: string[] = [];
			for (const id of draggedIds) {
				const validation = this.hierarchy.canReparent(id, targetParentId);
				if (validation.allowed) {
					validIds.push(id);
				} else {
					console.warn(`[Explorer DragDrop] Operación no permitida para ${id}: ${validation.reason}`);
				}
			}

			if (validIds.length === 0) return;

			const affectedOldParents = new Set<string>();
			const commands: ReparentCommand[] = [];

			// Ejecutar reparenting para cada nodo
			validIds.forEach((id, index) => {
				const n = this.hierarchy.getNode(id);
				if (!n) return;
				const oldParentId = n.parentId;
				const oldOrder = n.order;
				if (oldParentId) affectedOldParents.add(oldParentId);

				const targetOrder = baseTargetOrder !== undefined ? baseTargetOrder + index : undefined;

				this.hierarchy.reparent(id, targetParentId, targetOrder);

				commands.push(
					new ReparentCommand(this.hierarchy, id, oldParentId, oldOrder, targetParentId, targetOrder, () => {
						this.renderTree();
					})
				);

				const movedObj = this.resolveObject3D(id);
				if (movedObj && this.game.broadcastObjectUpdate) {
					this.game.broadcastObjectUpdate(movedObj);
				}
			});

			// Recalcular pivotes de grupos de origen afectados
			for (const oldPId of affectedOldParents) {
				if (oldPId !== targetParentId) {
					this.groupManager.recenterGroupPivot(oldPId, (id) => this.resolveObject3D(id));
				}
			}

			// Recalcular pivote de grupo de destino si aplica
			if (targetParentId) {
				this.groupManager.recenterGroupPivot(targetParentId, (id) => this.resolveObject3D(id));
			}

			// Actualizar visuales de acople 3D
			this.groupManager.updateCouplingVisuals((id) => this.resolveObject3D(id));

			// Registrar en historial Undo/Redo
			if (commands.length === 1) {
				this.history.execute(commands[0]);
			} else if (commands.length > 1) {
				const composite = new CompositeCommand("Reparent Multiple Nodes", commands);
				this.history.execute(composite);
			}

			this.renderTree();

			// Conservar seleccionados todos los nodos arrastrados
			if (this.game?.editorSelection) {
				this.game.editorSelection.clear("explorer");
				for (const id of validIds) {
					this.game.editorSelection.toggle(id, "explorer");
				}
			} else {
				this.selectNode(validIds[0]);
			}
		};

		// Botones de orden rápido
		const btnUp = document.createElement("button");
		btnUp.type = "button";
		btnUp.className = "vp-exp-tree-btn";
		btnUp.title = "Subir orden de hermano";
		btnUp.setAttribute("aria-label", "Subir orden de hermano");
		btnUp.appendChild(createVpIcon("arrowUp", { size: 12 }));
		btnUp.onclick = (e) => {
			e.stopPropagation();
			this.hierarchy.reorderChild(node.id, Math.max(0, node.order - 1));
			this.renderTree();
		};

		const btnDown = document.createElement("button");
		btnDown.type = "button";
		btnDown.className = "vp-exp-tree-btn";
		btnDown.title = "Bajar orden de hermano";
		btnDown.setAttribute("aria-label", "Bajar orden de hermano");
		btnDown.appendChild(createVpIcon("arrowDown", { size: 12 }));
		btnDown.onclick = (e) => {
			e.stopPropagation();
			this.hierarchy.reorderChild(node.id, node.order + 1);
			this.renderTree();
		};

		rowHandle.actions.append(btnUp, btnDown);

		itemRow.onclick = (e: MouseEvent) => {
			if (this.game?.editorSelection) {
				if (e.shiftKey) {
					this.game.editorSelection.selectRange(node.id, this.getVisibleNodeIds(), "explorer");
				} else if (e.ctrlKey || e.metaKey) {
					this.game.editorSelection.toggle(node.id, "explorer");
				} else {
					this.game.editorSelection.selectSingle(node.id, "explorer");
				}
			} else {
				this.selectNode(node.id);
			}
		};

		parentElement.appendChild(itemRow);

		// Si es grupo y no está colapsado, renderizar hijos recursivamente
		if (node.isGroup && !this.collapsedGroups.has(node.id)) {
			const children = this.hierarchy.getChildren(node.id);
			children.forEach((child) => {
				this.renderNodeItem(child, parentElement, depth + 1);
			});
		}
	}

	private resetRowDropStyles(itemRow: HTMLElement) {
		itemRow.classList.remove("is-drop-before", "is-drop-after", "is-drop-inside", "is-drop-invalid");
	}

	private getNodeIcon(type: string): VpIconName {
		switch (type) {
			case "wall": return "shield";
			case "stairs": return "ascent";
			case "ramp": return "moveVertical";
			case "motorbike": return "bolt";
			case "interaction_button": return "target";
			case "light": return "sun";
			case "tube": return "sparkles";
			case "spiked_floor": return "warning";
			case "grass": return "mapPin";
			case "road_track": return "map";
			case "farming_zone":
			case "fuel_zone": return "fire";
			default: return "package";
		}
	}

	private getNodeAccent(type: string): string {
		switch (type) {
			case "wall": return "var(--vp-indigo)";
			case "stairs":
			case "ramp": return "var(--vp-cyan)";
			case "motorbike": return "var(--vp-amber)";
			case "interaction_button": return "var(--vp-magenta)";
			case "light":
			case "tube": return "var(--vp-amber)";
			case "spiked_floor": return "var(--vp-danger)";
			case "grass": return "var(--vp-green)";
			case "road_track": return "var(--vp-purple)";
			case "farming_zone":
			case "fuel_zone": return "var(--vp-warning)";
			default: return "var(--vp-accent)";
		}
	}

	// ── Acciones de toolbar y operaciones ──────────────────────────────────────

	/**
	 * Agrupa la selección activa en un nuevo grupo contenedor,
	 * o crea un grupo nuevo vacío en la raíz si no hay nada seleccionado.
	 */
	public handleCreateGroup() {
		const selection = this.game?.editorSelection;
		const count = selection ? selection.getCount() : (this.selectedNodeId ? 1 : 0);
		if (count > 0) {
			this.handleGroupSelection();
			return;
		}

		const name = prompt("Nombre del nuevo grupo:", "Nuevo Grupo");
		if (!name || !name.trim()) return;

		const newGroup = this.hierarchy.createGroup(name.trim(), null);
		this.groupManager.getOrCreatePivotProxy(newGroup.id);
		this.renderTree();
		this.selectNode(newGroup.id);
		this.showToast(`Grupo '${name.trim()}' creado`, 2200, "folder");
	}

	/**
	 * Corrección 1: Crear subgrupo explícito dentro del grupo seleccionado.
	 */
	public handleCreateSubgroup() {
		if (!this.selectedNodeId) {
			alert("Selecciona un grupo padre para crear un subgrupo dentro de él.");
			return;
		}

		const selectedNode = this.hierarchy.getNode(this.selectedNodeId);
		if (!selectedNode || !selectedNode.isGroup) {
			alert("El elemento seleccionado no es un grupo. Selecciona un grupo para añadirle un subgrupo.");
			return;
		}

		const name = prompt(`Nombre del subgrupo dentro de '${selectedNode.customName || selectedNode.name}':`, "Nuevo Subgrupo");
		if (!name || !name.trim()) return;

		const subGroup = this.hierarchy.createGroup(name.trim(), selectedNode.id);
		this.collapsedGroups.delete(selectedNode.id); // Asegurar que el padre esté desplegado
		this.groupManager.getOrCreatePivotProxy(subGroup.id);
		this.renderTree();
		this.selectNode(subGroup.id);
		this.showToast(`Subgrupo '${name.trim()}' creado`, 2200, "folder");
	}

	/**
	 * Agrupa todos los elementos seleccionados bajo un nuevo grupo de una sola vez.
	 */
	public handleGroupSelection() {
		const selection = this.game?.editorSelection;
		let targetNodes = selection && selection.getCount() > 0
			? selection.getEffectiveTransformNodeIds()
			: (this.selectedNodeId ? [this.selectedNodeId] : []);

		if (targetNodes.length === 0 && selection && selection.getCount() > 0) {
			targetNodes = selection.getSelectedIds();
		}

		if (targetNodes.length === 0) {
			alert("Selecciona al menos un objeto o grupo para agrupar.");
			return;
		}

		const name = prompt(`Nombre del grupo para los ${targetNodes.length} elementos seleccionados:`, "Nuevo Grupo");
		if (!name || !name.trim()) return;

		const firstNode = this.hierarchy.getNode(targetNodes[0]);
		const commonParent = firstNode?.parentId ?? null;
		const allSameParent = targetNodes.every((id) => this.hierarchy.getNode(id)?.parentId === commonParent);
		const parentId = allSameParent ? commonParent : null;

		const cmd = new GroupNodesCommand(
			this.hierarchy,
			this.groupManager,
			targetNodes,
			name.trim(),
			parentId,
			(createdGroupId) => {
				this.renderTree();
				if (createdGroupId) {
					if (selection) {
						selection.selectSingle(createdGroupId, "explorer");
					} else {
						this.selectNode(createdGroupId);
					}
				}
			},
			(uuid: string) => this.resolveObject3D(uuid)
		);

		if (this.history) {
			this.history.execute(cmd);
		} else {
			cmd.execute();
		}

		this.showToast(`${targetNodes.length} ${targetNodes.length === 1 ? "elemento agrupado" : "elementos agrupados"} en '${name.trim()}'`, 2200, "folder");
	}

	private handleUngroup() {
		if (!this.selectedNodeId) return;
		const node = this.hierarchy.getNode(this.selectedNodeId);
		if (!node || !node.isGroup) {
			alert("Selecciona un grupo para desagrupar.");
			return;
		}

		this.hierarchy.ungroup(node.id);
		this.groupManager.removeGroupProxy(node.id);
		this.selectNode(null);
		this.renderTree();
	}

	private handleDecouple() {
		if (!this.selectedNodeId) return;
		const node = this.hierarchy.getNode(this.selectedNodeId);
		if (!node || !node.parentId) {
			alert("El elemento seleccionado ya se encuentra en la raíz.");
			return;
		}

		const oldParentId = node.parentId;
		const oldOrder = node.order;

		this.hierarchy.reparent(node.id, null);
		if (oldParentId) {
			this.groupManager.recenterGroupPivot(oldParentId, (id) => this.resolveObject3D(id));
		}
		if (this.groupManager.isCouplingMode()) {
			this.groupManager.updateCouplingVisuals((id) => this.resolveObject3D(id));
		}

		this.history.execute(
			new ReparentCommand(this.hierarchy, node.id, oldParentId, oldOrder, null, undefined, () => this.renderTree())
		);

		this.renderTree();
	}

	public handleCopy() {
		const selection = this.game?.editorSelection;
		let targetNodes: string[] = [];
		if (selection && selection.getCount() > 0) {
			targetNodes = selection.getEffectiveTransformNodeIds();
			if (targetNodes.length === 0) targetNodes = selection.getSelectedIds();
		} else if (this.selectedNodeId) {
			targetNodes = [this.selectedNodeId];
		} else if (this.game?.objectInspector?.selectedObject) {
			const obj = this.game.objectInspector.selectedObject;
			const id = obj.userData?.groupId || obj.userData?.uuid;
			if (id) targetNodes = [id];
		}
		if (targetNodes.length === 0) return;

		const copied = this.clipboard.copy(
			targetNodes,
			this.hierarchy,
			(id) => this.fetchObjectData(id)
		);
		if (copied) {
			console.log(`[Explorer] ${targetNodes.length} nodos copiados al portapapeles.`);
			this.showToast(`📋 ${targetNodes.length} ${targetNodes.length === 1 ? "elemento copiado" : "elementos copiados"} (Ctrl+V para pegar)`);
		}
	}

	/**
	 * Calcula una posición espacial unificada frente al personaje o cámara para colocar
	 * estructuras pegadas, duplicadas, insertadas o importadas sin alterar sus disposiciones relativas.
	 */
	public calculateSpawnPlacement(offsetDistance: number = 4.5): { x: number; y: number; z: number } {
		const char = this.game.character;
		let charPos: THREE.Vector3 | null = null;

		if (char && typeof char.getPosition === "function") {
			charPos = char.getPosition();
		} else if (char?.body?.translation) {
			const t = char.body.translation();
			charPos = new THREE.Vector3(t.x, t.y, t.z);
		}

		const camera = this.game.sceneManager?.camera || this.game.cameraController?.camera || this.game.camera;
		const lookDir = new THREE.Vector3(0, 0, 1);

		if (camera && typeof camera.getWorldDirection === "function") {
			camera.getWorldDirection(lookDir);
			lookDir.y = 0;
			if (lookDir.lengthSq() > 0.001) {
				lookDir.normalize();
			} else {
				lookDir.set(0, 0, 1);
			}
		}

		if (charPos) {
			const targetX = charPos.x + lookDir.x * offsetDistance;
			const targetZ = charPos.z + lookDir.z * offsetDistance;
			let targetY = charPos.y;

			if (this.game.sceneManager?.scene) {
				try {
					const rayOrigin = new THREE.Vector3(targetX, charPos.y + 10, targetZ);
					const rayDir = new THREE.Vector3(0, -1, 0);
					const raycaster = new THREE.Raycaster(rayOrigin, rayDir, 0.1, 40);
					if (camera) {
						raycaster.camera = camera;
					} else {
						raycaster.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000);
					}

					const rawTargets = this.game.editableMapObjects && this.game.editableMapObjects.length > 0
						? this.game.editableMapObjects
						: this.game.sceneManager.scene.children;

					const collidables = rawTargets.filter((c: any) => !c.isSprite && c.type !== "Sprite");

					const hits = raycaster.intersectObjects(collidables, true);
					const groundHit = hits.find((h: any) => {
						let obj = h.object;
						while (obj) {
							if (obj.userData?.isEditableMapObject || obj.userData?.isTerrain || obj.userData?.mapObjectType === "wall" || obj.userData?.mapObjectType === "floor") {
								return true;
							}
							obj = obj.parent;
						}
						return false;
					});

					if (groundHit) {
						targetY = groundHit.point.y + 0.05;
					}
				} catch (rayErr) {
					console.warn("[Explorer] Raycast en calculateSpawnPlacement no pudo completarse (usando altura estimada):", rayErr);
				}
			}

			return { x: targetX, y: targetY, z: targetZ };
		}

		return { x: 5, y: 0, z: 5 };
	}

	public handlePaste() {
		if (!this.clipboard.hasContent()) return;

		let targetParent: string | null = null;
		if (this.selectedNodeId && this.hierarchy.getNode(this.selectedNodeId)?.isGroup) {
			targetParent = this.selectedNodeId;
		} else if (this.game?.editorSelection?.getActiveId()) {
			const activeId = this.game.editorSelection.getActiveId()!;
			const node = this.hierarchy.getNode(activeId);
			if (node?.isGroup) {
				targetParent = activeId;
			} else if (node?.parentId) {
				targetParent = node.parentId;
			}
		}

		const spawnPos = this.calculateSpawnPlacement(4.5);
		const prepared = this.clipboard.preparePaste(spawnPos, targetParent);
		if (!prepared) return;

		const cmd = new DuplicateCommand(
			this.game,
			this.hierarchy,
			this.groupManager,
			{
				hierarchyNodes: prepared.newHierarchyNodes,
				objectsData: prepared.newObjectsData,
				rootNodeIds: prepared.rootNodeIds,
			},
			(newSelectedId) => {
				this.renderTree();
				if (newSelectedId) {
					if (this.game?.editorSelection) {
						this.game.editorSelection.selectSingle(newSelectedId, "explorer");
					} else {
						this.selectNode(newSelectedId);
					}
				}
			}
		);

		this.history.execute(cmd);
		this.showToast(`📋 ${prepared.rootNodeIds.length} ${prepared.rootNodeIds.length === 1 ? "elemento pegado" : "elementos pegados"}`);
	}

	public handleDuplicate() {
		const selection = this.game?.editorSelection;
		let targetNodes: string[] = [];
		if (selection && selection.getCount() > 0) {
			targetNodes = selection.getEffectiveTransformNodeIds();
			if (targetNodes.length === 0) targetNodes = selection.getSelectedIds();
		} else if (this.selectedNodeId) {
			targetNodes = [this.selectedNodeId];
		} else if (this.game?.objectInspector?.selectedObject) {
			const obj = this.game.objectInspector.selectedObject;
			const id = obj.userData?.groupId || obj.userData?.uuid;
			if (id) targetNodes = [id];
		}
		if (targetNodes.length === 0) return;

		const firstNode = this.hierarchy.getNode(targetNodes[0]);
		if (!firstNode) return;

		// Copiar la selección actual
		const copied = this.clipboard.copy(
			targetNodes,
			this.hierarchy,
			(id) => this.fetchObjectData(id)
		);
		if (!copied) return;

		// El duplicado debe crearse como hermano del original (targetParent = firstNode.parentId)
		const targetParent = firstNode.parentId;
		const spawnPos = this.calculateSpawnPlacement(3.0);
		const prepared = this.clipboard.preparePaste(spawnPos, targetParent);
		if (!prepared) return;

		const cmd = new DuplicateCommand(
			this.game,
			this.hierarchy,
			this.groupManager,
			{
				hierarchyNodes: prepared.newHierarchyNodes,
				objectsData: prepared.newObjectsData,
				rootNodeIds: prepared.rootNodeIds,
			},
			(newSelectedId) => {
				this.renderTree();
				if (newSelectedId) {
					if (this.game?.editorSelection) {
						this.game.editorSelection.selectSingle(newSelectedId, "explorer");
					} else {
						this.selectNode(newSelectedId);
					}
				}
			}
		);

		this.history.execute(cmd);
		this.showToast(`📋 ${prepared.rootNodeIds.length} ${prepared.rootNodeIds.length === 1 ? "elemento duplicado" : "elementos duplicados"}`);
	}

	private async handleSavePrefab() {
		if (!this.selectedNodeId) {
			alert("Selecciona un grupo u objeto para guardarlo como prefab.");
			return;
		}

		const node = this.hierarchy.getNode(this.selectedNodeId);
		if (!node) return;

		const name = prompt("Nombre del prefab:", node.customName || node.name);
		if (!name || !name.trim()) return;

		const category = prompt("Categoría del prefab (ej: defensas, edificios, vehiculos):", "general") || "general";

		const payload = this.prefabManager.createPrefabPayloadFromSelection(
			this.selectedNodeId,
			name.trim(),
			(id) => this.fetchObjectData(id),
			{ category }
		);

		if (!payload) {
			alert("No se pudo generar los datos del prefab a partir de la selección.");
			return;
		}

		try {
			const saved = await PrefabService.createPrefab(name.trim(), payload, { category });
			alert(`Prefab '${saved.name}' v${saved.version} guardado exitosamente.`);
			await this.loadLibraryPrefabs();
		} catch (err: any) {
			console.error("[Explorer] Error guardando prefab:", err);
			alert(`Error guardando prefab: ${err.message}`);
		}
	}

	private async handleInsertPrefab(prefab: PlatformPrefabDto) {
		try {
			let fullPrefab = prefab;
			if (!fullPrefab.data || !fullPrefab.data.hierarchy || !fullPrefab.data.objects) {
				try {
					fullPrefab = await PrefabService.getPrefab(prefab.id, prefab.version);
				} catch (err: any) {
					console.error("[Explorer] Error cargando datos completos del prefab:", err);
					alert(`No se pudo cargar los datos del prefab '${prefab.name}': ${err.message}`);
					return;
				}
			}

			let prefabData = fullPrefab.data || fullPrefab.currentVersion?.data || (fullPrefab as any).versions?.[0]?.data;
			if (typeof prefabData === "string") {
				try { prefabData = JSON.parse(prefabData); } catch (_) {}
			}
			if (prefabData?.format === "viper-prefab-package" && prefabData.prefab) {
				prefabData = prefabData.prefab;
			}

			if (!prefabData || !Array.isArray(prefabData.hierarchy) || !Array.isArray(prefabData.objects)) {
				console.error("[Explorer] El prefab no contiene datos válidos de jerarquía u objetos:", fullPrefab);
				alert(`El prefab '${prefab.name}' no tiene datos válidos o está dañado.`);
				return;
			}

			const spawnPos = this.calculateSpawnPlacement(5.0);

			const targetParent = this.selectedNodeId && this.hierarchy.getNode(this.selectedNodeId)?.isGroup
				? this.selectedNodeId
				: null;

			const result = this.prefabManager.instantiatePrefab(
				prefabData,
				fullPrefab.id,
				fullPrefab.version,
				spawnPos,
				targetParent,
				(data) => {
					this.game._loadSingleMapObject(data);
					if (this.game.networkManager && typeof this.game.networkManager.sendEditorPlace === "function") {
						this.game.networkManager.sendEditorPlace(data);
					}
				},
				(groupId, pos) => {
					const proxy = this.groupManager.getOrCreatePivotProxy(groupId);
					if (pos) {
						proxy.position.set(pos.x, pos.y, pos.z);
					}
				}
			);

			if (this.groupManager.isCouplingMode()) {
				this.groupManager.updateCouplingVisuals((id) => this.resolveObject3D(id));
			}

			this.renderTree();
			this.switchTab("scene");

			if (result && result.rootNodeId) {
				if (this.game?.editorSelection) {
					this.game.editorSelection.selectSingle(result.rootNodeId, "explorer");
				} else {
					this.selectNode(result.rootNodeId);
				}
			}
		} catch (err: any) {
			console.error("[Explorer] Error instanciando prefab:", err);
			alert(`Error al instanciar el prefab: ${err.message}`);
		}
	}

	private async handleExportPrefabDtoJson(prefab: PlatformPrefabDto) {
		try {
			let fullPrefab = prefab;
			if (!fullPrefab.data || !fullPrefab.data.hierarchy || !fullPrefab.data.objects) {
				try {
					fullPrefab = await PrefabService.getPrefab(prefab.id, prefab.version);
				} catch (err: any) {
					console.error("[Explorer] Error cargando datos completos del prefab para exportar:", err);
					alert(`No se pudo cargar el prefab '${prefab.name}': ${err.message}`);
					return;
				}
			}

			let prefabData = fullPrefab.data || fullPrefab.currentVersion?.data || (fullPrefab as any).versions?.[0]?.data;
			if (typeof prefabData === "string") {
				try { prefabData = JSON.parse(prefabData); } catch (_) {}
			}
			if (prefabData?.format === "viper-prefab-package" && prefabData.prefab) {
				prefabData = prefabData.prefab;
			}

			if (!prefabData) {
				alert(`No hay datos disponibles para exportar el prefab '${prefab.name}'.`);
				return;
			}

			const json = PrefabSerializer.exportToPackageJson(prefabData, fullPrefab.ownerId || "VIPER IO User");
			const blob = new Blob([json], { type: "application/json" });
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = `${fullPrefab.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.prefab.json`;
			a.click();
			URL.revokeObjectURL(url);
		} catch (err: any) {
			console.error("[Explorer] Error exportando prefab:", err);
			alert(`Error al exportar prefab: ${err.message}`);
		}
	}

	private async handleDeletePrefab(prefab: PlatformPrefabDto) {
		const confirmed = confirm(`¿Estás seguro de que deseas eliminar el prefab '${prefab.name}' (v${prefab.version})?`);
		if (!confirmed) return;

		try {
			await PrefabService.deletePrefab(prefab.id);
			await this.loadLibraryPrefabs();
		} catch (err: any) {
			alert(`Error al eliminar prefab: ${err.message}`);
		}
	}

	private async handleSyncPrefab(prefab: PlatformPrefabDto) {
		try {
			const synced = await PrefabService.syncPrefabToServer(prefab.id);
			alert(`Prefab '${synced.name || prefab.name}' sincronizado con éxito al servidor.`);
			await this.loadLibraryPrefabs();
		} catch (err: any) {
			alert(`Error sincronizando prefab: ${err.message}`);
		}
	}

	public async loadLibraryPrefabs() {
		this.isLoadingLibrary = true;
		this.renderLibrary();
		try {
			this.cachedPrefabsList = [...(await PrefabService.listPrefabs()), ...this.proceduralPrefabs()];
		} catch (err) {
			console.error("[Explorer] Error cargando biblioteca de prefabs:", err);
			this.cachedPrefabsList = this.proceduralPrefabs();
		} finally {
			this.isLoadingLibrary = false;
			this.renderLibrary();
		}
	}

	/** Map props generated by code: always available, even offline; never stored on the server. */
	private proceduralPrefabs(): PlatformPrefabDto[] {
		return PROP_KINDS.map(({ id }) => propCatalogEntry(id, this.proceduralSeeds.get(id) ?? 1));
	}

	private rerollProceduralPrefab(prefab: PlatformPrefabDto) {
		const kind = prefab.id.slice("procedural:".length);
		this.proceduralSeeds.set(kind, Math.floor(Math.random() * 99999) + 1);
		const next = propCatalogEntry(kind, this.proceduralSeeds.get(kind));
		this.cachedPrefabsList = this.cachedPrefabsList.map((p) => (p.id === prefab.id ? next : p));
		this.renderLibrary();
	}

	private renderLibrary() {
		if (!this.libraryListContainer) return;
		this.libraryListContainer.replaceChildren();

		if (this.isLoadingLibrary) {
			const loading = document.createElement("div");
			loading.className = "vp-exp-empty";
			const hint = document.createElement("div");
			hint.className = "vp-exp-empty-hint";
			hint.textContent = "Cargando biblioteca de prefabs…";
			loading.append(createVpIcon("refresh", { size: 18 }), hint);
			this.libraryListContainer.appendChild(loading);
			return;
		}

		const searchQuery = (this.librarySearchInput?.value || "").toLowerCase().trim();
		const selectedCategory = this.libraryCategorySelect?.value || "all";

		const filtered = this.cachedPrefabsList.filter((p) => {
			if (selectedCategory !== "all" && p.category && p.category.toLowerCase() !== selectedCategory.toLowerCase()) {
				return false;
			}
			if (searchQuery) {
				const matchesName = p.name.toLowerCase().includes(searchQuery);
				const matchesDesc = p.description?.toLowerCase().includes(searchQuery);
				const matchesCat = p.category?.toLowerCase().includes(searchQuery);
				const matchesTags = p.tags?.some((t) => t.toLowerCase().includes(searchQuery));
				return matchesName || matchesDesc || matchesCat || matchesTags;
			}
			return true;
		});

		if (filtered.length === 0) {
			const empty = document.createElement("div");
			empty.className = "vp-exp-empty";
			const emptyIcon = document.createElement("div");
			emptyIcon.className = "vp-config-group-icon vp-exp-empty-icon";
			emptyIcon.appendChild(createVpIcon("package", { size: 22 }));
			const emptyTitle = document.createElement("div");
			emptyTitle.className = "vp-exp-empty-title";
			emptyTitle.textContent = "No hay prefabs disponibles";
			const emptyHint = document.createElement("div");
			emptyHint.className = "vp-exp-empty-hint";
			emptyHint.textContent = "Guarda un grupo como prefab usando el botón Prefab en la pestaña Escena.";
			empty.append(emptyIcon, emptyTitle, emptyHint);
			this.libraryListContainer.appendChild(empty);
			return;
		}

		filtered.forEach((prefab) => {
			const card = document.createElement("div");
			card.className = "vp-card vp-exp-prefab-card";

			// Header del card: Nombre, categoría y versión
			const cardHeader = document.createElement("div");
			cardHeader.className = "vp-exp-prefab-head";

			const titleRow = document.createElement("div");
			titleRow.className = "vp-exp-prefab-title";
			const prefabIcon = document.createElement("span");
			prefabIcon.className = "vp-exp-prefab-icon";
			prefabIcon.setAttribute("aria-hidden", "true");
			prefabIcon.appendChild(createVpIcon(prefab.id.startsWith("procedural:") ? "shuffle" : "package", { size: 15 }));
			const prefabName = document.createElement("span");
			prefabName.className = "vp-exp-prefab-name";
			prefabName.textContent = prefab.name;
			const versionBadge = createVpBadge({ text: `v${prefab.version}`, tone: "muted", size: "compact" });
			titleRow.append(prefabIcon, prefabName, versionBadge);

			const categoryBadge = createVpBadge({ text: prefab.category || "general", tone: "neutral", size: "compact" });

			cardHeader.append(titleRow, categoryBadge);
			card.appendChild(cardHeader);

			// Detalles: descripción, conteo de objetos y almacenamiento
			if (prefab.description) {
				const desc = document.createElement("div");
				desc.className = "vp-exp-prefab-desc";
				desc.textContent = prefab.description;
				card.appendChild(desc);
			}

			const metaInfo = document.createElement("div");
			metaInfo.className = "vp-exp-prefab-meta";

			const objectCount = prefab.data?.objects?.length ?? (prefab as any).objectCount ?? 0;
			const groupCount = prefab.data?.hierarchy?.filter((n: any) => n.isGroup).length ?? 0;
			const objCountSpan = document.createElement("span");
			objCountSpan.className = "vp-exp-prefab-count";
			const countText = document.createElement("span");
			countText.textContent = `${objectCount} objeto${objectCount === 1 ? "" : "s"}${groupCount > 0 ? ` (${groupCount} grupo${groupCount === 1 ? "" : "s"})` : ""}`;
			objCountSpan.append(createVpIcon("layers", { size: 12 }), countText);
			metaInfo.appendChild(objCountSpan);

			const isProcedural = prefab.id.startsWith("procedural:");
			const status = prefab.storageStatus || "server";
			let badgeText = String(status);
			let badgeTone: "accent" | "success" | "warning" | "danger" | "muted" = "danger";
			let badgeIcon: VpIconName = "warning";
			if (isProcedural) {
				badgeText = `Semilla ${this.proceduralSeeds.get(prefab.id.slice("procedural:".length)) ?? 1}`;
				badgeTone = "accent";
				badgeIcon = "shuffle";
			} else if (status === "server") {
				badgeText = "Servidor";
				badgeTone = "success";
				badgeIcon = "cloudUpload";
			} else if (status === "local") {
				badgeText = "Local";
				badgeTone = "accent";
				badgeIcon = "save";
			} else if (status === "pending_sync") {
				badgeText = "Pendiente";
				badgeTone = "warning";
				badgeIcon = "clock";
			} else if (status === "auth_error") {
				badgeText = "Sin login";
				badgeTone = "warning";
				badgeIcon = "lock";
			}
			const storageBadge = createVpBadge({ text: badgeText, tone: badgeTone, size: "compact" });
			storageBadge.prepend(createVpIcon(badgeIcon, { size: 11 }));
			metaInfo.appendChild(storageBadge);
			card.appendChild(metaInfo);

			// Fila de acciones
			const actionsRow = document.createElement("div");
			actionsRow.className = "vp-exp-prefab-actions";

			const btnInsert = createVpButton({
				label: "Insertar",
				icon: "add",
				variant: "success",
				size: "xs",
				title: "Insertar una instancia independiente en la escena",
				onClick: (e) => {
					e.stopPropagation();
					this.handleInsertPrefab(prefab);
				},
			});
			const btnExport = createVpButton({
				label: "JSON",
				icon: "export",
				variant: "secondary",
				className: "vp-exp-btn-json",
				size: "xs",
				title: "Exportar como archivo JSON descargable",
				onClick: (e) => {
					e.stopPropagation();
					this.handleExportPrefabDtoJson(prefab);
				},
			});
			actionsRow.append(btnInsert, btnExport);

			if (isProcedural) {
				const btnReroll = createVpButton({
					label: "Variar",
					icon: "shuffle",
					variant: "primary",
					size: "xs",
					title: "Generar otra variante con una semilla nueva",
					onClick: (e) => {
						e.stopPropagation();
						this.rerollProceduralPrefab(prefab);
					},
				});
				actionsRow.appendChild(btnReroll);
			} else {
				if (status !== "server") {
					const btnSync = createVpButton({
						label: "Sync",
						icon: "refresh",
						variant: "secondary",
						accent: "var(--vp-amber)",
						className: "vp-exp-btn-solid",
						size: "xs",
						title: "Sincronizar este prefab al servidor",
						onClick: (e) => {
							e.stopPropagation();
							this.handleSyncPrefab(prefab);
						},
					});
					actionsRow.appendChild(btnSync);
				}

				const btnDelete = createVpButton({
					icon: "delete",
					variant: "danger",
					size: "xs",
					ariaLabel: `Eliminar prefab ${prefab.name}`,
					title: "Eliminar este prefab",
					className: "vp-btn--icon",
					onClick: (e) => {
						e.stopPropagation();
						this.handleDeletePrefab(prefab);
					},
				});
				actionsRow.appendChild(btnDelete);
			}

			card.appendChild(actionsRow);
			this.libraryListContainer.appendChild(card);
		});
	}

	private handleExportJson() {
		if (!this.selectedNodeId) {
			alert("Selecciona un grupo u objeto para exportar.");
			return;
		}

		const node = this.hierarchy.getNode(this.selectedNodeId);
		if (!node) return;

		const payload = this.prefabManager.createPrefabPayloadFromSelection(
			this.selectedNodeId,
			node.customName || node.name,
			(id) => this.fetchObjectData(id)
		);

		if (!payload) {
			alert("No se pudo empaquetar el objeto seleccionado para exportación.");
			return;
		}

		const json = PrefabSerializer.exportToPackageJson(payload, "VIPER IO User");
		const blob = new Blob([json], { type: "application/json" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `${payload.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.prefab.json`;
		a.click();
		URL.revokeObjectURL(url);
	}

	private handleImportJson() {
		const input = document.createElement("input");
		input.type = "file";
		input.accept = ".json,application/json";
		input.onchange = async (e: any) => {
			const file = e.target.files?.[0];
			if (!file) return;

			try {
				const text = await file.text();
				const validation = PrefabSerializer.validateAndParse(text);

				if (!validation.valid || !validation.data) {
					alert(`Archivo de prefab inválido o corrupto: ${validation.error}`);
					return;
				}

				const spawnPos = this.calculateSpawnPlacement(5.0);

				const targetParent = this.selectedNodeId && this.hierarchy.getNode(this.selectedNodeId)?.isGroup
					? this.selectedNodeId
					: null;

				const result = this.prefabManager.instantiatePrefab(
					validation.data,
					`imported_${Date.now()}`,
					1,
					spawnPos,
					targetParent,
					(data) => {
						this.game._loadSingleMapObject(data);
						if (this.game.networkManager && typeof this.game.networkManager.sendEditorPlace === "function") {
							this.game.networkManager.sendEditorPlace(data);
						}
					},
					(groupId, pos) => {
						const proxy = this.groupManager.getOrCreatePivotProxy(groupId);
						if (pos) {
							proxy.position.set(pos.x, pos.y, pos.z);
						}
					}
				);

				if (this.groupManager.isCouplingMode()) {
					this.groupManager.updateCouplingVisuals((id) => this.resolveObject3D(id));
				}

				this.renderTree();
				this.switchTab("scene");

				if (result && result.rootNodeId) {
					if (this.game?.editorSelection) {
						this.game.editorSelection.selectSingle(result.rootNodeId, "explorer");
					} else {
						this.selectNode(result.rootNodeId);
					}
				}

				alert(`Prefab '${validation.data.name}' importado con éxito.`);
			} catch (err: any) {
				console.error("[Explorer] Error leyendo archivo de prefab:", err);
				alert(`Error al leer archivo: ${err.message}`);
			}
		};
		input.click();
	}

	// ── Feedback y Ayudantes de resolución de objetos ───────────────────────────

	private showToast(message: string, durationMs: number = 2200, icon: VpIconName = "info") {
		if (typeof document === "undefined" || !document.body) return;
		let toast = document.getElementById("viper-editor-toast");
		if (!toast) {
			toast = document.createElement("div");
			toast.id = "viper-editor-toast";
			document.body.appendChild(toast);
		}
		const text = document.createElement("span");
		text.textContent = message;
		toast.replaceChildren(createVpIcon(icon, { size: 15 }), text);
		toast.style.opacity = "1";
		if ((this as any)._toastTimeout) clearTimeout((this as any)._toastTimeout);
		(this as any)._toastTimeout = setTimeout(() => {
			if (toast) toast.style.opacity = "0";
		}, durationMs);
	}

	private resolveObject3D(uuid: string): any {
		if (this.game?.resolveObject3D) {
			return this.game.resolveObject3D(uuid);
		}
		const node = this.hierarchy.getNode(uuid);
		if (node?.isGroup && this.groupManager) {
			return this.groupManager.getOrCreatePivotProxy(uuid);
		}
		if (this.game?.editableMapObjects) {
			const found = this.game.editableMapObjects.find(
				(obj: any) => obj.userData && obj.userData.uuid === uuid
			);
			if (found) return found;
		}
		if (this.game?.sceneManager?.scene) {
			const direct = this.game.sceneManager.scene.children.find(
				(child: any) => child.userData && child.userData.uuid === uuid
			);
			if (direct) return direct;
			let foundTraverse: any = null;
			this.game.sceneManager.scene.traverse((child: any) => {
				if (!foundTraverse && child.userData && child.userData.uuid === uuid) {
					foundTraverse = child;
				}
			});
			return foundTraverse;
		}
		return null;
	}

	private fetchObjectData(uuid: string): any {
		const obj = this.resolveObject3D(uuid);
		if (!obj) return null;

		const node = this.hierarchy.getNode(uuid);

		return {
			uuid: obj.userData.uuid,
			type: obj.userData.mapObjectType || obj.userData.type || "wall",
			color: obj.userData.color,
			originalScale: obj.userData.originalScale,
			pos: { x: obj.position.x, y: obj.position.y, z: obj.position.z },
			rot: { x: obj.rotation.x, y: obj.rotation.y, z: obj.rotation.z },
			texturePath: obj.userData.texturePath,
			textureAssetId: obj.userData.textureAssetId,
			textureSettings: obj.userData.textureSettings,
			logicProperties: obj.userData.logicProperties ? JSON.parse(JSON.stringify(obj.userData.logicProperties)) : undefined,
			customName: obj.userData.customName || node?.customName || node?.name,
			invisible: obj.userData.invisible,
			rimGroupId: obj.userData.rimGroupId,
			opacity: obj.userData.opacity,
			bodyType: obj.userData.bodyType,
			collisionType: obj.userData.collisionType,
			authorId: obj.userData.authorId,
			parentId: node ? node.parentId : (obj.userData.parentId || null),
			order: node ? node.order : (obj.userData.order ?? 0),
		};
	}

	public cancelDrag() {
		this.draggedNodeIds = [];
		this.game.interaction?.end("tree-drag");
	}

	dispose() {
		this.cancelDrag();
		if (this.hideTimeoutId) {
			clearTimeout(this.hideTimeoutId);
			this.hideTimeoutId = null;
		}
		this.events.abort();
		this.container.remove();
	}
}
