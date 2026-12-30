import { publishGarage } from "../spawnGarage";
import { authoredState } from "../../utils/RelativeMotion";
import { PrefabThumbnails } from "../prefabs/PrefabThumbnails";
import { structureExamples, structurePrefab } from "../../blocks/StructureLibrary";
import { PrefabLibrary } from "./PrefabLibrary";
import * as THREE from "three";
import { trackEngine } from "../../platform/telemetry";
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
import { EditorCommandHistory, ReparentCommand, DuplicateCommand, GroupNodesCommand, CompositeCommand, UngroupCommand, RenameNodeCommand, DecoupleCommand } from "../history/EditorCommandHistory";
import { PrefabManager } from "../prefabs/PrefabManager";
import { PrefabEditing } from "../prefabs/PrefabEditing";
import { PrefabPlacement } from "../prefabs/PrefabPlacement";
import { PrefabSerializer } from "../prefabs/PrefabSerializer";
import { PrefabService } from "../prefabs/PrefabService";
import type { PrefabDataPayload } from "../prefabs/PrefabTypes";
import type { SerializedMapObjectData } from "../clipboard/EditorClipboard";
import type { PlatformPrefabDto } from "../prefabs/PrefabTypes";
import { PROP_KINDS, propCatalogEntry } from "../../procedural/props/Props";
import { architectureCatalog, isArchitecture } from "../../procedural/architecture/Architecture";
import { collectionEntry, COLLECTION_PREFIX, variesWithSeed } from "../../procedural/collection/Collection";
import { sceneTreeRows, type SceneTreeRow } from "./SceneTreeRows";
import { openRowMenu, type RowMenuItem } from "./RowMenu";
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
	public prefabPlacement: PrefabPlacement;
	public prefabEditing: PrefabEditing;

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
	private focusStrip!: HTMLElement;
	private previousFocusChange?: () => void;
	private focusChange?: () => void;
	private searchInput!: HTMLInputElement;
	private clearSearchButton!: HTMLButtonElement;
	private btnDeleteSelection!: HTMLButtonElement;
	private btnToggleCoupling!: HTMLButtonElement;
	private btnTogglePivotEdit!: HTMLButtonElement;

	private prefabLibrary!: PrefabLibrary;
	/** Seed per generated prop kind ("Variar" rerolls one). */
	private proceduralSeeds = new Map<string, number>();
	private cachedPrefabsList: PlatformPrefabDto[] = [];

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
		return this.flatRows.map(row => row.node.id);
	}

	updateSelectionVisuals() {
		if (this.btnDeleteSelection) this.btnDeleteSelection.disabled = !(this.game?.editorSelection?.getCount?.() ?? (this.selectedNodeId ? 1 : 0));
		const nextActive = this.game?.editorSelection?.getActiveId() ?? this.selectedNodeId;
		if (nextActive && nextActive !== this.lastActiveId && !this.treeSelection) this.revealNode(nextActive);
		this.lastActiveId = nextActive;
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
	private flatRows: SceneTreeRow[] = [];
	private rowHeight = 42;
	private rowHeightMeasured = false;
	private windowFrame = 0;
	private treeResizeObserver: ResizeObserver | null = null;
	private treeSelection = false;
	private lastActiveId: string | null = null;
	private dragSource: HTMLElement | null = null;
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
		this.prefabEditing = new PrefabEditing(game);
		this.prefabPlacement = new PrefabPlacement(game, (distance) => this.calculateSpawnPlacement(distance), (message) => this.showToast(message));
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
		if (this.game.sceneFocus) {
			this.previousFocusChange = this.game.sceneFocus.onChange;
			this.focusChange = () => { this.previousFocusChange?.(); this.scheduleWindow(); };
			this.game.sceneFocus.onChange = this.focusChange;
		}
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
		const btnDeleteSelection = createToolBtn("Eliminar", "delete", "Elimina los objetos seleccionados del mapa (Supr)", () => this.handleDeleteSelection(), "var(--vp-red)");
		this.btnDeleteSelection = btnDeleteSelection;
		btnDeleteSelection.disabled = !(this.game?.editorSelection?.getCount?.() ?? (this.selectedNodeId ? 1 : 0));
		btnDeleteSelection.dataset.editorAction = "delete";

		// Botones Prefab
		const btnSavePrefab = createToolBtn("Prefab", "star", "Guarda el grupo seleccionado como un prefab persistente", () => this.handleSavePrefab(), "var(--vp-amber)", true);
		const btnExport = createToolBtn("Exp", "export", "Exporta el grupo seleccionado como JSON descargable", () => this.handleExportJson(), "var(--vp-green)");
		const btnImport = createToolBtn("Imp", "import", "Importa JSON, .schem o .nbt", () => this.handleImportFile(), "var(--vp-amber)");
		btnSavePrefab.dataset.editorAction = "save-prefab";
		btnExport.dataset.editorAction = "export";
		btnImport.dataset.editorAction = "import";
		const desktopActionIds = new Set(EDITOR_DESKTOP_TOOL_ACTIONS.map(({ id }) => id));
		const desktopButtons = [btnNewGroup, btnNewSubgroup, btnGroupSelection, btnUngroup, btnDecouple, this.btnToggleCoupling, this.btnTogglePivotEdit, btnDuplicate, btnDeleteSelection, btnSavePrefab, btnExport, btnImport];
		const renderedDesktopActionIds = new Set(desktopButtons.map((button) => button.dataset.editorAction));
		if (renderedDesktopActionIds.size !== desktopActionIds.size || [...desktopActionIds].some((id) => !renderedDesktopActionIds.has(id))) {
			throw new Error("Las herramientas del editor de escritorio no coinciden con el catálogo de acciones");
		}

		const more = createToolBtn("Más", "add", "Más acciones", () => {
			const items: RowMenuItem[] = [
				{ label: "Nuevo grupo", disabled: btnNewGroup.disabled, run: () => btnNewGroup.click() },
				{ label: "Nuevo subgrupo", disabled: btnNewSubgroup.disabled, run: () => btnNewSubgroup.click() },
				{ label: "Desagrupar", disabled: btnUngroup.disabled, run: () => btnUngroup.click() },
				{ label: "Sacar del grupo", disabled: btnDecouple.disabled, run: () => btnDecouple.click() },
				{ label: `Mostrar conexiones: ${this.groupManager.isCouplingMode() ? "sí" : "no"}`, disabled: this.btnToggleCoupling.disabled, run: () => this.btnToggleCoupling.click() },
				{ label: `Mover solo el centro: ${this.groupManager.isPivotEditMode() ? "sí" : "no"}`, disabled: this.btnTogglePivotEdit.disabled, run: () => this.btnTogglePivotEdit.click() },
				{ label: "Exportar a archivo", disabled: btnExport.disabled, run: () => btnExport.click() },
				{ label: "Importar de archivo", disabled: btnImport.disabled, run: () => btnImport.click() },
			];
			const rect = more.getBoundingClientRect();
			openRowMenu({ x: rect.left, y: rect.bottom, items, returnFocus: more });
		});
		toolbar.append(
			btnNewGroup,
			btnNewSubgroup,
			btnGroupSelection,
			btnUngroup,
			btnDecouple,
			this.btnToggleCoupling,
			this.btnTogglePivotEdit,
			btnDuplicate,
			btnDeleteSelection,
			btnSavePrefab,
			btnExport,
			btnImport,
			more,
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
			this.clearSearchButton.hidden = !this.searchInput.value;
			this.renderTree();
		};
		searchBox.append(searchIcon, this.searchInput);
		searchRow.appendChild(searchBox);
		this.sceneContentContainer.appendChild(searchRow);

		this.focusStrip = document.createElement("div");
		this.focusStrip.style.cssText = "padding:6px 12px;background:var(--vp-panel);color:var(--vp-text);font:12px var(--vp-font)";
		this.sceneContentContainer.appendChild(this.focusStrip);

		// ── Contenedor del árbol ────────────────────────────────────────────────
		this.treeContainer = document.createElement("div");
		this.treeContainer.className = "vp-exp-tree";
		this.treeContainer.setAttribute("role", "tree");
		this.treeContainer.addEventListener?.("scroll", () => this.scheduleWindow(), {
			passive: true,
			signal: this.events.signal,
		});
		if (typeof ResizeObserver !== "undefined") {
			this.treeResizeObserver = new ResizeObserver(() => {
				if (this.isVisible && !this.isCollapsed) this.scheduleWindow();
			});
			this.treeResizeObserver.observe(this.treeContainer);
		}
		this.sceneContentContainer.appendChild(this.treeContainer);
		this.mainPanel.appendChild(this.sceneContentContainer);

		// ── Contenedor de la pestaña Biblioteca ──────────────────────────────────
		this.libraryContainer = document.createElement("div");
		this.libraryContainer.className = "vp-exp-pane";
		this.libraryContainer.hidden = true;

		this.prefabLibrary = new PrefabLibrary(this.libraryContainer, {
			importFile: () => this.handleImportFile(),
			place: p => { void this.handleInsertPrefab(p); }, export: p => { void this.handleExportPrefabDtoJson(p); },
			delete: p => { void this.handleDeletePrefab(p); }, reroll: p => this.rerollProceduralPrefab(p),
			refresh: () => { void this.loadLibraryPrefabs(); }, sync: p => { void this.handleSyncPrefab(p); },
			load: p => PrefabService.getPrefab(p.id, p.version),
			canReroll: p => p.id.startsWith("procedural:") || variesWithSeed(p.id),
			isBuiltIn: p => p.id.startsWith("schem:") || p.id.startsWith("procedural:") || isArchitecture(p.id),
			isSceneDrop: (x, y) => document.elementFromPoint(x, y) === this.game.sceneManager.renderer.domElement,
			saveVersion: p => { void (async () => {
				if (!this.selectedNodeId) { alert("Selecciona un objeto o grupo para guardar una versión."); return; }
				if (!confirm(`¿Guardar «${this.hierarchy.getNode(this.selectedNodeId)?.customName || this.hierarchy.getNode(this.selectedNodeId)?.name || "la selección"}» como nueva versión de «${p.name}»?`)) return;
				await this.saveVersionOf(p, this.selectedNodeId);
			})(); },
		}, new PrefabThumbnails(() => this.game.sceneManager?.renderer, () => this.prefabPlacement.active || !!this.dragSource || this.game.interaction?.state?.endsWith("-drag")), p => this.proceduralSeeds.get(p.id.startsWith("procedural:") ? p.id.slice("procedural:".length) : p.id) ?? 1);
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

			if ((e.key === "Delete" || e.key === "Backspace") && !e.ctrlKey && !e.altKey && !e.metaKey) {
				e.preventDefault();
				e.stopPropagation();
				this.handleDeleteSelection();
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
			if ((e.ctrlKey || e.metaKey) && /^[zy]$/.test(e.key.toLowerCase())) {
				if (e.shiftKey || e.key.toLowerCase() === "y") {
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

	/** What a person calls it: its name, or what kind of thing it is. */
	private nodeLabel(node: any): string {
		const data = node.isGroup ? null : this.game.resolveObject3D?.(node.id)?.userData, name = data?.customName || node.customName;
		if (name) return name;
		const type = data?.mapObjectType, readable = type && this.game.constructionMenu?.logicSystem?.getHumanReadableName?.(type);
		return node.name && node.name !== "Objeto" && node.name !== type ? node.name : readable || type || node.name || "Objeto";
	}

	show() {
		if (this.game?.constructionMenu?.isVisible) this.game.constructionMenu.toggle();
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
		this.prefabPlacement.cancel();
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

	public togglePrefabLibrary() {
		if (this.isVisible && this.currentTab === "library") { this.hide(); return; }
		this.currentTab = "library";
		if (this.isVisible) this.switchTab("library"); else this.show();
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
			return this.loadLibraryPrefabs();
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
			case "delete": this.handleDeleteSelection(); break;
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
			case "import": this.handleImportFile(); break;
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

	private treeBatches = 0;
	/** Runs a change that touches many objects and leaves drawing the tree to the caller, once, at the end. */
	batchTree(run: () => void): void {
		this.treeBatches++;
		try { run(); } finally { this.treeBatches--; }
	}

	renderTree() {
		if (this.treeBatches) return;
		const scrollTop = this.treeContainer.scrollTop;
		this.flatRows = sceneTreeRows(this.hierarchy, this.collapsedGroups, this.searchQuery, node => this.nodeLabel(node));
		this.renderWindow();
		this.treeContainer.scrollTop = scrollTop;
	}

	public revealNode(id: string): void {
		let changed = false;
		for (const ancestor of this.hierarchy.getAncestors(id)) changed = this.collapsedGroups.delete(ancestor.id) || changed;
		if (changed) this.renderTree();
		const index = this.flatRows.findIndex(row => row.node.id === id);
		const height = this.treeContainer.clientHeight;
		if (index < 0 || !height) return;
		const paddingTop = this.getTreeMetrics().paddingTop;
		const top = paddingTop + index * this.rowHeight, bottom = top + this.rowHeight;
		if (top < this.treeContainer.scrollTop) this.treeContainer.scrollTop = top;
		else if (bottom > this.treeContainer.scrollTop + height) this.treeContainer.scrollTop = bottom - height;
		else return;
		this.renderWindow();
	}

	private getTreeMetrics(): { paddingTop: number; gap: number } {
		if (typeof getComputedStyle === "undefined" || !this.treeContainer) {
			return { paddingTop: 10, gap: 4 };
		}
		const cs = getComputedStyle(this.treeContainer);
		const paddingTop = parseFloat(cs.paddingTop);
		const gap = parseFloat(cs.rowGap || cs.gap);
		return {
			paddingTop: Number.isFinite(paddingTop) ? paddingTop : 10,
			gap: Number.isFinite(gap) ? gap : 4,
		};
	}

	private clearSearch(): void {
		this.searchInput.value = "";
		this.searchQuery = "";
		this.clearSearchButton.hidden = true;
		this.renderTree();
		this.searchInput.focus();
	}

	private scheduleWindow(): void {
		if (this.windowFrame) return;
		if (typeof requestAnimationFrame === "undefined") { this.renderWindow(); return; }
		this.windowFrame = requestAnimationFrame(() => {
			this.windowFrame = 0;
			const { scrollTop } = this.treeContainer;
			this.renderWindow();
			if (this.treeContainer.scrollTop !== scrollTop) this.treeContainer.scrollTop = scrollTop;
		});
	}

	private renderWindow(): void {
		const focus = this.game.sceneFocus;
		if (this.focusStrip) {
			this.focusStrip.hidden = !focus?.active;
			this.focusStrip.replaceChildren();
			if (focus?.active) {
				const text = document.createElement("span");
				const isolated = focus.isolation;
				const first = isolated?.length ? this.hierarchy.getNode(isolated[0]) : null;
				text.textContent = isolated ? `Aislado: ${first ? this.nodeLabel(first) : ""}${isolated.length > 1 ? ` (+${isolated.length - 1})` : ""}` : `${focus.hiddenCount} ${focus.hiddenCount === 1 ? "oculto" : "ocultos"}`;
				const show = document.createElement("button"); show.type = "button"; show.textContent = "Mostrar todo"; show.style.marginLeft = "8px"; show.onclick = () => focus.showAll();
				this.focusStrip.append(text, show);
			}
		}
		const container = this.treeContainer;
		const focused = document.activeElement as HTMLElement | null;
		const focusedRow = focused?.closest?.("[data-node-id]") as HTMLElement | null;
		const focusedId = focusedRow?.getAttribute("data-node-id");
		const focusedAction = focusedRow && focused !== focusedRow ? Array.from(focusedRow.querySelectorAll(".explorer-row-action")).indexOf(focused!) : -1;
		const { paddingTop, gap } = this.getTreeMetrics();
		// Hidden panels have no height: a screenful is enough until they are shown.
		const height = container.clientHeight || (typeof ResizeObserver !== "undefined" ? 800 : 0);
		const start = height ? Math.max(0, Math.floor((container.scrollTop - paddingTop) / this.rowHeight) - 10) : 0;
		const end = height ? Math.min(this.flatRows.length, Math.ceil((container.scrollTop + height - paddingTop) / this.rowHeight) + 10) : this.flatRows.length;
		if (typeof container.insertBefore !== "function") {
			container.replaceChildren();
			for (const row of this.flatRows) this.renderNodeItem(row.node, container, row.depth);
		} else {
		const active = typeof document !== "undefined" ? document.activeElement as HTMLElement | null : null;
		const editing = active && isTextInput(active) ? active.closest?.("[data-node-id]") as HTMLElement | null : null;
		const pinned = [this.dragSource, editing].filter((row, i, all): row is HTMLElement => !!row && all.indexOf(row) === i);
		const pinnedById = new Map(pinned.map(row => [row.getAttribute("data-node-id"), row]));
		const indices = new Set<number>();
		for (let i = start; i < end; i++) indices.add(i);
		for (let i = 0; i < this.flatRows.length; i++) if (pinnedById.has(this.flatRows[i].node.id)) indices.add(i);
		// Keep active inputs and drag sources attached to avoid cancelling interaction.
		for (const child of Array.from(container.children) as HTMLElement[]) if (!pinned.includes(child)) child.remove();
		let previous = 0;
		for (const index of Array.from(indices).sort((a, b) => a - b)) {
			const row = this.flatRows[index], existing = pinnedById.get(row.node.id);
			const nextPinned = pinned.find(element => {
				const position = this.flatRows.findIndex(entry => entry.node.id === element.getAttribute("data-node-id"));
				return position >= index;
			}) ?? null;
			if (index > previous) {
				const spacer = document.createElement("div");
				spacer.style.cssText = `height: ${Math.max(0, (index - previous) * this.rowHeight - gap)}px; flex: 0 0 auto;`;
				container.insertBefore(spacer, nextPinned);
			}
			if (!existing) {
				const holder = document.createElement("div");
				this.renderNodeItem(row.node, holder, row.depth);
				container.insertBefore(holder.firstElementChild!, nextPinned);
			}
			previous = index + 1;
		}
		if (previous < this.flatRows.length) {
			const spacer = document.createElement("div");
			spacer.style.cssText = `height: ${Math.max(0, (this.flatRows.length - previous) * this.rowHeight - gap)}px; flex: 0 0 auto;`;
			container.appendChild(spacer);
		}
		// Measure actual rendered row pitch once when visible so spacers stay accurate without mid-click rerenders.
		if (!this.rowHeightMeasured && this.isVisible) {
			const sampleRow = container.querySelector?.("[data-node-id]") as HTMLElement | null;
			const sampleHeight = sampleRow?.getBoundingClientRect?.().height ?? 0;
			if (sampleHeight >= 16) {
				this.rowHeightMeasured = true;
				const measuredPitch = Math.round(sampleHeight + gap);
				if (Math.abs(measuredPitch - this.rowHeight) >= 2) {
					this.rowHeight = measuredPitch;
					this.scheduleWindow();
				}
			}
		}
		}
		if (focusedId && focusedRow && !focusedRow.isConnected) {
			const replacement = Array.from(container.querySelectorAll<HTMLElement>("[data-node-id]")).find(row => row.getAttribute("data-node-id") === focusedId);
			const target = focusedAction < 0 ? replacement : replacement?.querySelectorAll<HTMLElement>(".explorer-row-action")[focusedAction];
			target?.focus({ preventScroll: true });
		}
		if (this.searchQuery && !this.flatRows.length) {
			const emptyMsg = document.createElement("div");
			emptyMsg.className = "vp-exp-empty";
			emptyMsg.textContent = `No hay nada llamado «${this.searchInput.value}». `;
			const clear = document.createElement("button");
			clear.type = "button";
			clear.textContent = "Limpiar";
			clear.onclick = () => this.clearSearch();
			emptyMsg.appendChild(clear);
			container.appendChild(emptyMsg);
			return;
		}
		if (!this.hierarchy.getChildren(null).length) {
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

			if (this.refuseLocked(draggedIds)) return;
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
			this.dragSource = itemRow;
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
					this.treeSelection = true;
					try { selection.selectSingle(node.id, "explorer"); } finally { this.treeSelection = false; }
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
			this.dragSource = null;
			this.renderTree();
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

			if (validIds.length === 0 || this.refuseLocked(targetParentId ? [...validIds, targetParentId] : validIds)) return;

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
		const siblings = this.hierarchy.getChildren(node.parentId);
		const siblingIndex = siblings.findIndex((s) => s.id === node.id);

		const btnUp = document.createElement("button");
		btnUp.type = "button";
		btnUp.className = "vp-exp-tree-btn explorer-row-action";
		btnUp.title = "Subir orden de hermano";
		btnUp.setAttribute("aria-label", "Subir orden de hermano");
		btnUp.draggable = false;
		btnUp.disabled = siblingIndex <= 0;
		btnUp.appendChild(createVpIcon("arrowUp", { size: 12 }));
		btnUp.onmousedown = (e) => e.stopPropagation();
		btnUp.onclick = (e) => {
			e.stopPropagation();
			this.moveInList(node, -1);
		};

		const btnDown = document.createElement("button");
		btnDown.type = "button";
		btnDown.className = "vp-exp-tree-btn explorer-row-action";
		btnDown.title = "Bajar orden de hermano";
		btnDown.setAttribute("aria-label", "Bajar orden de hermano");
		btnDown.draggable = false;
		btnDown.disabled = siblingIndex < 0 || siblingIndex >= siblings.length - 1;
		btnDown.appendChild(createVpIcon("arrowDown", { size: 12 }));
		btnDown.onmousedown = (e) => e.stopPropagation();
		btnDown.onclick = (e) => {
			e.stopPropagation();
			this.moveInList(node, 1);
		};

		rowHandle.actions.append(btnUp, btnDown);

		itemRow.onclick = (e: MouseEvent) => {
			this.treeSelection = true;
			try {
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
			} finally { this.treeSelection = false; }
		};

		parentElement.appendChild(itemRow);

	}

	/** Two houses called the same cannot be told apart in the tree: the copy is "Casa (2)". */
	private numberCopies(nodes: { id: string; name: string; customName?: string; isGroup: boolean }[], roots: string[]) {
		const taken = new Set(this.hierarchy.getAllNodes().filter((n) => n.isGroup).map((n) => n.customName || n.name));
		for (const node of nodes) {
			if (!node.isGroup || !roots.includes(node.id)) continue;
			const base = (node.customName || node.name).replace(/ \(\d+\)$/, "");
			let i = 2; while (taken.has(`${base} (${i})`)) i++;
			node.customName = node.name = `${base} (${i})`; taken.add(node.name);
		}
	}
	private moveInList(node: HierarchyNode, by: number): void {
		if (this.refuseLocked([node.id])) return;
		const siblings = this.hierarchy.getChildren(node.parentId);
		const fromIndex = siblings.findIndex((s) => s.id === node.id);
		if (fromIndex < 0) return;
		const toIndex = Math.max(0, Math.min(siblings.length - 1, fromIndex + by));
		if (toIndex === fromIndex) return;
		const place = (at: number) => {
			this.hierarchy.reorderChild(node.id, at);
			this.renderTree();
		};
		this.history.execute({
			name: "Cambiar de lugar en la lista",
			execute: () => place(toIndex),
			undo: () => place(fromIndex),
		});
	}

	/** The placed prefab a piece belongs to. */
	private prefabRootOf(node: HierarchyNode): HierarchyNode | null {
		for (let at: HierarchyNode | undefined | null = node; at; at = at.parentId ? this.hierarchy.getNode(at.parentId) : null) if (at.metadata?.isPrefabRoot) return at;
		return null;
	}

	private editPrefab(root: HierarchyNode): void {
		if (this.refuseLocked([root.id])) return;
		const own = this.cachedPrefabsList.find((p) => p.id === root.metadata?.prefabId && !p.id.startsWith("schem:") && !p.id.startsWith("procedural:") && !isArchitecture(p.id));
		const linked = (saved: { id: string; version: number; name: string }) => {
			for (const node of [root, ...this.hierarchy.getDescendants(root.id)]) if (node.metadata?.prefabInstanceId === root.metadata?.prefabInstanceId) node.metadata = { ...node.metadata, prefabId: saved.id, prefabVersion: saved.version, prefabName: saved.name };
			this.renderTree();
		};
		this.prefabEditing.start(root.id, this.nodeLabel(root), {
			saveNew: async (id) => { this.selectNode(id); const saved = await this.handleSavePrefab(); if (saved) linked(saved); return !!saved; },
			...(own ? { saveVersion: async (id: string) => { const saved = await this.saveVersionOf(own, id); if (saved) linked(saved); return !!saved; } } : {}),
		});
		this.game.editorView?.focus?.([root.id]);
	}

	private async saveVersionOf(prefab: PlatformPrefabDto, nodeId: string) {
		try {
			const data = this.prefabManager.createPrefabPayloadFromSelection(nodeId, prefab.name, (id) => this.fetchObjectData(id), { category: prefab.category });
			if (!data) throw new Error("No hay datos de la selección");
			const saved = await PrefabService.updatePrefab(prefab.id, { data, notes: "Versión guardada" });
			await this.loadLibraryPrefabs();
			this.showToast(`«${saved.name}» guardado: versión ${saved.version}`);
			return saved;
		} catch (error) { alert(`No se pudo guardar la versión: ${error instanceof Error ? error.message : error}`); return null; }
	}

	private renameNode(node: HierarchyNode): void {
		if (this.refuseLocked([node.id])) return;
		const name = prompt("Nombre:", this.nodeLabel(node))?.trim();
		if (!name || name === this.nodeLabel(node)) return;
		const object = this.resolveObject3D(node.id);
		const command = new RenameNodeCommand(node, name, object,
			(obj) => this.game.broadcastObjectUpdate?.(obj), () => this.renderTree(),
			() => this.hierarchy.getNode(node.id), () => this.resolveObject3D(node.id));
		this.history.execute(command);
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

	public handleDeleteSelection() {
		const selected: string[] = this.game?.editorSelection?.getSelectedIds?.() ?? [];
		this.deleteNodes(selected.length ? selected : this.selectedNodeId ? [this.selectedNodeId] : []);
	}

	/** True, with a message, when something in the list is locked. */
	public refuseLocked(ids: string[]): boolean {
		if (!ids.some((id) => id && this.game.sceneFocus?.isProtected(id))) return false;
		this.showToast("Está bloqueado. Desbloquéalo desde el árbol.");
		return true;
	}

	/** Pieces and whole groups, with everything inside, as one step that can be undone. */
	public deleteNodes(ids: string[]): boolean {
		const chosen = new Set(ids.filter((id) => this.hierarchy.hasNode(id)));
		const roots = [...chosen].filter((id) => !this.hierarchy.getAncestors(id).some((node) => chosen.has(node.id)));
		if (!roots.length) { this.showToast("Selecciona lo que quieres eliminar."); return false; }
		if (this.refuseLocked(roots)) return false;
		const nodes = roots.flatMap((id) => [this.hierarchy.getNode(id)!, ...this.hierarchy.getDescendants(id)]);
		const hierarchyNodes = nodes.map((node) => {
			const data = node.toJSON(), pivot = node.isGroup ? this.resolveObject3D(node.id)?.position : null;
			return structuredClone(pivot && data.pivot ? { ...data, pivot: { ...data.pivot, pos: { x: pivot.x, y: pivot.y, z: pivot.z } } } : data);
		});
		const objectsData = nodes.filter((node) => !node.isGroup).map((node) => this.fetchObjectData(node.id)).filter(Boolean).map((data) => structuredClone(data));
		const network = this.game.networkManager, instances = new Set(nodes.map((node) => node.metadata?.prefabInstanceId).filter(Boolean) as string[]);
		const build = new DuplicateCommand(this.game, this.hierarchy, this.groupManager, { hierarchyNodes, objectsData, rootNodeIds: roots });
		const after = () => { this.game.constructionMenu?.refreshLogicList?.(); if (this.groupManager.isCouplingMode()) this.groupManager.updateCouplingVisuals((id) => this.resolveObject3D(id)); this.renderTree(); };
		this.history.execute({
			name: "Eliminar",
			execute: () => {
				this.game.editorSelection?.clear?.("explorer");
				build.undo();
				const kept = new Set(this.hierarchy.getAllNodes().map((node) => node.metadata?.prefabInstanceId));
				for (const id of instances) if (!kept.has(id)) this.prefabManager.removeInstance(id);
				this.game.sceneFocus?.prune();
				after();
			},
			undo: () => {
				build.execute();
				this.prefabManager.restoreInstancesFromHierarchy();
				for (const data of objectsData) network?.sendEditorPlace?.(data);
				after();
				this.game.editorSelection?.selectSingle?.(roots[0], "explorer");
			},
		});
		const count = objectsData.length;
		this.showToast(count === 1 ? `Se eliminó «${hierarchyNodes[0].customName || hierarchyNodes[0].name}». Ctrl+Z lo recupera.` : `Se eliminaron ${count} piezas. Ctrl+Z las recupera.`, 3500);
		return true;
	}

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

		let lastGroupId:string|undefined;
		const cmd = new GroupNodesCommand(
			this.hierarchy,
			this.groupManager,
			targetNodes,
			name.trim(),
			parentId,
			(createdGroupId) => {
				this.renderTree();
				if (createdGroupId || lastGroupId) publishGarage(this.game,createdGroupId || lastGroupId!,targetNodes);
				lastGroupId=createdGroupId;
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

		if (this.refuseLocked([node.id])) return;
		const members = this.hierarchy.getChildren(node.id).map(child => child.id);
		const collapsed = this.collapsedGroups.has(node.id);
		this.history.execute(new UngroupCommand(this.hierarchy, this.groupManager, node.id, (restored) => {
			publishGarage(this.game,node.id,members);
			if (restored && collapsed) this.collapsedGroups.add(node.id);
			else if (!restored) this.collapsedGroups.delete(node.id);
			this.selectNode(restored ? node.id : null);
			this.renderTree();
		}));
	}

	private handleDecouple() {
		if (!this.selectedNodeId) return;
		const node = this.hierarchy.getNode(this.selectedNodeId);
		if (!node || !node.parentId) {
			alert("El elemento seleccionado ya se encuentra en la raíz.");
			return;
		}
		if (this.refuseLocked([node.id])) return;

		this.history.execute(new DecoupleCommand(this.hierarchy, this.groupManager, node.id,
			(id) => this.resolveObject3D(id), () => this.renderTree()));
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
					// The surface nearest to the creator's own height: indoors that is the floor, not the roof.
					const groundHit = hits.filter((h: any) => {
						let obj = h.object;
						while (obj) {
							if (obj.userData?.isEditableMapObject || obj.userData?.isTerrain || obj.userData?.mapObjectType === "wall" || obj.userData?.mapObjectType === "floor") {
								return true;
							}
							obj = obj.parent;
						}
						return false;
					}).sort((a: any, b: any) => Math.abs(a.point.y - charPos.y) - Math.abs(b.point.y - charPos.y))[0];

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

		// A copy never goes inside its own original.
		if (targetParent && this.clipboard.isCopiedRoot(targetParent)) targetParent = this.hierarchy.getNode(targetParent)?.parentId ?? null;
		const spawnPos = this.copyPlacement(4.5);
		const prepared = this.clipboard.preparePaste(spawnPos, targetParent);
		if (prepared) this.numberCopies(prepared.newHierarchyNodes, prepared.rootNodeIds);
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
		const spawnPos = this.copyPlacement(3.0);
		const prepared = this.clipboard.preparePaste(spawnPos, targetParent);
		if (prepared) this.numberCopies(prepared.newHierarchyNodes, prepared.rootNodeIds);
		if (!prepared) return;

		let firstInsertion = true;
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
				if (newSelectedId && firstInsertion) {
					if (this.hierarchy.getNode(newSelectedId)?.isGroup) this.collapsedGroups.add(newSelectedId);
					firstInsertion = false;
				}
				this.renderTree();
				if (newSelectedId) {
					if (this.game?.editorSelection) {
						this.game.editorSelection.selectSingle(newSelectedId, "explorer");
					} else {
						this.selectNode(newSelectedId);
					}
					this.revealNode(newSelectedId);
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
			return saved;
		} catch (err: any) {
			console.error("[Explorer] Error guardando prefab:", err); trackEngine("prefabs", "save_failed");
			alert(`Error guardando prefab: ${err.message}`);
		}
	}

	private async handleInsertPrefab(prefab: PlatformPrefabDto) {
		return this.preparePrefab(prefab, true);
	}

	public async insertPrefabAt(prefab: PlatformPrefabDto, position?: { x: number; y: number; z: number }) {
		return this.preparePrefab(prefab, false, position);
	}

	/** A sofa put in the selected room belongs to it; a second home put beside the selected one does not. */
	private isInsideGroup(groupId: string, at: { x: number; y: number; z: number }) {
		const inside = new Set(this.hierarchy.getDescendants(groupId).map((node) => node.id)), box = new THREE.Box3();
		for (const object of this.game.sceneManager.scene.children) if (inside.has(object.userData.uuid) && !object.userData.isEditorGroupPivot) box.expandByObject(object);
		// An empty group was made to be filled.
		return box.isEmpty() || box.expandByScalar(0.25).containsPoint(new THREE.Vector3(at.x, at.y, at.z));
	}

	private async preparePrefab(prefab: PlatformPrefabDto, preview: boolean, position?: { x: number; y: number; z: number }) {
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
				console.error("[Explorer] El prefab no contiene datos válidos de jerarquía u objetos:", fullPrefab); trackEngine("prefabs", "broken_reference");
				alert(`El prefab '${prefab.name}' no tiene datos válidos o está dañado.`);
				return;
			}

			const distance = this.insertDistance(prefabData);
			const spawnPos = position ?? this.calculateSpawnPlacement(distance);

			const targetParent = this.selectedNodeId && this.hierarchy.getNode(this.selectedNodeId)?.isGroup && this.isInsideGroup(this.selectedNodeId, spawnPos)
				? this.selectedNodeId
				: null;

			const objectsData: SerializedMapObjectData[] = [];
			const result = this.prefabManager.instantiatePrefab(
				prefabData,
				fullPrefab.id,
				fullPrefab.version,
				spawnPos,
				targetParent,
				(data) => { objectsData.push(data); }
			);
			if (!result.rootNodeId) return;

			// Preparation must not leave an instance or hierarchy behind before confirmation.
			const hierarchyNodes = this.hierarchy.getAllNodes().filter((n) => n.metadata?.prefabInstanceId === result.instanceId).map((n) => n.toJSON());
			// From the last to the first: taking a group out before its pieces would move all of them up, one by one.
			for (const node of [...hierarchyNodes].reverse()) this.hierarchy.removeNode(node.id, false);
			this.prefabManager.removeInstance(result.instanceId);
			const payload = { hierarchyNodes, objectsData, rootNodeIds: [result.rootNodeId] };
			const insert = (placed: typeof payload) => {
				let firstInsertion = true;
				this.history.execute(new DuplicateCommand(this.game, this.hierarchy, this.groupManager, placed, (rootId) => {
					if (rootId) this.prefabManager.restoreInstancesFromHierarchy();
					else this.prefabManager.removeInstance(result.instanceId);
					if (rootId && typeof this.game.networkManager?.sendEditorPlace === "function") for (const data of placed.objectsData) this.game.networkManager.sendEditorPlace(data);
					if (this.groupManager.isCouplingMode()) this.groupManager.updateCouplingVisuals((id) => this.resolveObject3D(id));
					if (rootId && firstInsertion) {
						this.prefabLibrary.recordPlacement(fullPrefab.id);
						if (this.hierarchy.getNode(rootId)?.isGroup) this.collapsedGroups.add(rootId);
						firstInsertion = false;
					}
					this.renderTree();
					if (!rootId) return;
					this.switchTab("scene");
					if (this.game?.editorSelection) this.game.editorSelection.selectSingle(rootId, "explorer");
					else this.selectNode(rootId);
					this.revealNode(rootId);
				}));
			};
			if (preview) this.prefabPlacement.start({ name: fullPrefab.name, payload, onConfirm: insert, onCancel: () => this.prefabManager.removeInstance(result.instanceId) }, distance);
			else insert(payload);
		} catch (err: any) {
			console.error("[Explorer] Error instanciando prefab:", err); trackEngine("prefabs", "import_failed");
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
		const examples = structureExamples();
		let saved: PlatformPrefabDto[] = [];
		try {
			saved = await PrefabService.listPrefabs();
		} catch (err) {
			console.error("[Explorer] Error cargando biblioteca de prefabs:", err);
		}
		this.cachedPrefabsList = [...saved, ...this.proceduralPrefabs(), ...await examples];
		this.renderLibrary();
	}

	/** Far enough ahead for the whole prefab to appear in front of the creator instead of around them. */
	private copyPlacement(distance: number): { x: number; y: number; z: number } {
		const occupied = this.game.sceneManager.scene.children.filter((o: any) => o.userData.isEditableMapObject && !o.userData.isEditorGroupPivot && Math.max(o.userData.originalScale?.x ?? 0, o.userData.originalScale?.z ?? 0) < 30).map((o: any) => o.position);
		return this.clipboard.besideOriginal(occupied) ?? this.calculateSpawnPlacement(distance);
	}

	private insertDistance(data: PrefabDataPayload): number {
		let reach = 0;
		for (const o of data.objects) reach = Math.max(reach, Math.hypot(o.pos.x - data.pivot.x, o.pos.z - data.pivot.z) + Math.max(Number(o.originalScale?.x) || 0, Number(o.originalScale?.z) || 0) / 2);
		return Math.min(40, Math.max(5, reach + 3));
	}

	/** Map props generated by code: always available, even offline; never stored on the server. */
	private proceduralPrefabs(): PlatformPrefabDto[] {
		return [...architectureCatalog((id) => this.proceduralSeeds.get(id) ?? 1), ...PROP_KINDS.map(({ id }) => propCatalogEntry(id, this.proceduralSeeds.get(id) ?? 1))];
	}

	private rerollProceduralPrefab(prefab: PlatformPrefabDto) {
		const kind = variesWithSeed(prefab.id) ? prefab.id : prefab.id.slice("procedural:".length), seed = Math.floor(Math.random() * 99999) + 1;
		this.proceduralSeeds.set(kind, seed);
		const next = kind === prefab.id ? collectionEntry(kind.slice(COLLECTION_PREFIX.length), seed) : propCatalogEntry(kind, seed);
		this.cachedPrefabsList = this.cachedPrefabsList.map((p) => (p.id === prefab.id ? next : p));
		this.renderLibrary();
	}

	private renderLibrary() {
		this.prefabLibrary?.setPrefabs(this.cachedPrefabsList);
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

	private handleImportFile() {
		const input = document.createElement("input");
		input.type = "file";
		input.accept = ".schem,.nbt,.json,application/json";
		input.onchange = async (e: any) => {
			const file = e.target.files?.[0];
			if (!file) return;

			try {
				if (/\.(schem|nbt)$/i.test(file.name)) {
					const label = file.name.replace(/\.(schem|nbt)$/i, "").trim().slice(0, 80) || "Construcción";
					const prefab = await structurePrefab(file, label, "local_prefab_" + THREE.MathUtils.generateUUID());
					const stored = PrefabService.storeImported(prefab);
					await this.switchTab("library");
					this.prefabLibrary.showMinecraft();
					this.showToast(stored ? label + " añadido a Minecraft" : "Sin espacio local. Disponible en esta sesión.");
					await this.handleInsertPrefab(prefab);
					return;
				}
				const text = await file.text();
				const validation = PrefabSerializer.validateAndParse(text);

				if (!validation.valid || !validation.data) {
					alert(`Archivo de prefab inválido o corrupto: ${validation.error}`);
					return;
				}

				await this.handleInsertPrefab({ id: `imported_${Date.now()}`, version: 1, name: validation.data.name, data: validation.data } as PlatformPrefabDto);
			} catch (err: any) {
				console.error("[Explorer] Error leyendo archivo de prefab:", err); trackEngine("prefabs", "import_failed");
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

		const node = this.hierarchy.getNode(uuid), { pos, rot, logicProperties } = authoredState(obj);

		return {
			uuid: obj.userData.uuid,
			type: obj.userData.mapObjectType || obj.userData.type || "wall",
			color: obj.userData.color,
			originalScale: obj.userData.originalScale,
			pos, rot,
			texturePath: obj.userData.texturePath,
			textureAssetId: obj.userData.textureAssetId,
			textureSettings: obj.userData.textureSettings,
			logicProperties: logicProperties ? JSON.parse(JSON.stringify(logicProperties)) : undefined,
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
		this.dragSource = null;
		this.game.interaction?.end("tree-drag");
	}

	dispose() {
		this.prefabEditing.dispose();
		this.prefabPlacement.cancel();
		if (this.game.sceneFocus && this.game.sceneFocus.onChange === this.focusChange) this.game.sceneFocus.onChange = this.previousFocusChange;
		this.treeResizeObserver?.disconnect();
		this.treeResizeObserver = null;
		if (this.windowFrame && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(this.windowFrame);
		this.cancelDrag();
		if (this.hideTimeoutId) {
			clearTimeout(this.hideTimeoutId);
			this.hideTimeoutId = null;
		}
		this.events.abort();
		this.container.remove();
	}
}
