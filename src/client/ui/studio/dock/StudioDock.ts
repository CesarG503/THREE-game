/**
 * Studio window system (Viper Motion). Dockview only arranges windows: every window's content is
 * built by the Studio's own builders (canvas, inspector, timeline…), which keep owning the composition,
 * selection and history. Layouts are personal preferences stored in localStorage, never in the map.
 */
import { createDockview, type DockviewApi, type IContentRenderer, type SerializedDockview, type AddPanelOptions } from "dockview-core";
import "./dockview.css";
import "./studioDockTheme.css";
import { STUDIO_WINDOWS, STUDIO_WORKSPACES, getStudioWindow, type StudioWindowId, type StudioWorkspaceId } from "./studioWindowCatalog";

export * from "./studioWindowCatalog";

export interface StudioDockHost {
	/** Builds (or rebuilds) the real Studio element for a window. */
	buildWindow(id: StudioWindowId): HTMLElement;
	/** A window changed size: e.g. the canvas refits the composition. */
	onWindowResized?(id: StudioWindowId): void;
	/** Opened, closed, moved or resized: used to refresh menus and the status bar. */
	onLayoutChanged?(): void;
	/** One or more windows were (re)built; the Studio refreshes their live content once per frame. */
	onWindowsMounted?(ids: StudioWindowId[]): void;
	/** Preferences could not be written (storage full or blocked). The Studio keeps working. */
	onPersistFailed?(): void;
}

const STORAGE_KEY = "viper_studio_dock_v1";
const STORAGE_VERSION = 1;
/** Preferences of the fixed layout used before windows existed. Read once, never written. */
const LEGACY_KEY = "viper_studio_layout_v1";

/** Picks the starting workspace that best matches the old fixed-layout preferences. */
export function migrateLegacyLayout(raw: string | null): StudioWorkspaceId {
	if (!raw) return "profesional";
	try {
		const old = JSON.parse(raw) as Record<string, unknown>;
		if (!old || typeof old !== "object") return "profesional";
		// The fixed layout stored only which side panels were collapsed.
		if (old.isLeftPanelCollapsed === true && old.isRightPanelCollapsed === true) return "enfoque";
		if (old.isRightPanelCollapsed === true) return "esencial";
		return "profesional";
	} catch {
		return "profesional";
	}
}

interface StoredDockState {
	version: number;
	active: string;
	/** Last arrangement per workspace (built-in or custom), so switching back restores it. */
	layouts: Record<string, SerializedDockview>;
	custom: Record<string, { name: string; base: StudioWorkspaceId }>;
}

function emptyState(): StoredDockState {
	return { version: STORAGE_VERSION, active: "profesional", layouts: {}, custom: {} };
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

/** Reads and validates stored preferences. Anything unexpected falls back to safe defaults. */
export function parseStoredDockState(raw: string | null): StoredDockState {
	if (!raw) return emptyState();
	try {
		const data = JSON.parse(raw) as unknown;
		if (!isRecord(data) || data.version !== STORAGE_VERSION) return emptyState();
		const state = emptyState();
		if (typeof data.active === "string" && data.active.length <= 64) state.active = data.active;
		if (isRecord(data.custom)) {
			for (const [id, value] of Object.entries(data.custom).slice(0, 30)) {
				if (!/^custom-[a-z0-9-]{1,40}$/.test(id) || !isRecord(value)) continue;
				const name = typeof value.name === "string" ? value.name.trim().slice(0, 40) : "";
				const base = STUDIO_WORKSPACES.some((w) => w.id === value.base) ? (value.base as StudioWorkspaceId) : "profesional";
				if (name) state.custom[id] = { name, base };
			}
		}
		if (isRecord(data.layouts)) {
			for (const [id, layout] of Object.entries(data.layouts).slice(0, 40)) {
				if (isRecord(layout) && isRecord(layout.grid) && isRecord(layout.panels)) state.layouts[id] = layout as unknown as SerializedDockview;
			}
		}
		if (!isWorkspaceKnown(state, state.active)) state.active = "profesional";
		return state;
	} catch {
		return emptyState();
	}
}

function isWorkspaceKnown(state: StoredDockState, id: string): boolean {
	return STUDIO_WORKSPACES.some((w) => w.id === id) || Boolean(state.custom[id]);
}

/** Keeps only panels whose window still exists, so a renamed or removed window never breaks a layout. */
function hasOnlyKnownPanels(layout: SerializedDockview): boolean {
	const panels = layout.panels;
	if (!panels || typeof panels !== "object") return false;
	return Object.values(panels).every((p) => {
		if (!p || typeof p !== "object") return false;
		const comp = (p as { contentComponent?: unknown }).contentComponent;
		return typeof comp === "string" && Boolean(getStudioWindow(comp));
	});
}

class StudioWindowRenderer implements IContentRenderer {
	readonly element: HTMLElement;
	private observer: ResizeObserver | null = null;
	constructor(private readonly dock: StudioDock, private readonly windowId: StudioWindowId) {
		this.element = document.createElement("div");
		this.element.className = "viper-dock-host";
		this.element.dataset.studioWindow = windowId;
		const def = getStudioWindow(windowId);
		this.element.setAttribute("role", "region");
		this.element.setAttribute("aria-label", def?.title ?? windowId);
	}
	init(): void {
		this.dock.mountWindow(this.windowId, this.element);
		if (typeof ResizeObserver !== "undefined") {
			this.observer = new ResizeObserver(() => this.dock.notifyResize(this.windowId));
			this.observer.observe(this.element);
		}
	}
	dispose(): void {
		this.observer?.disconnect();
		this.observer = null;
		this.dock.unmountWindow(this.windowId, this.element);
	}
}

export class StudioDock {
	readonly root: HTMLElement;
	readonly api: DockviewApi;
	private readonly hosts = new Map<StudioWindowId, HTMLElement>();
	private state: StoredDockState;
	private saveTimer: ReturnType<typeof setTimeout> | null = null;
	private resizeRaf = 0;
	private readonly pendingResize = new Set<StudioWindowId>();
	private readonly pendingMount = new Set<StudioWindowId>();
	private mountRaf = 0;
	private applying = false;
	private disposed = false;

	constructor(private readonly host: StudioDockHost, private readonly storage: Storage | null = safeLocalStorage()) {
		const raw = this.readStorage();
		this.state = parseStoredDockState(raw);
		if (!raw) this.state.active = migrateLegacyLayout(this.readLegacy());
		this.root = document.createElement("div");
		this.root.className = "viper-studio-dock dockview-theme-dark dockview-theme-viper";
		this.api = createDockview(this.root, {
			createComponent: (options) => new StudioWindowRenderer(this, (getStudioWindow(options.name)?.id ?? "canvas") as StudioWindowId),
			theme: { name: "viper", className: "dockview-theme-viper", colorScheme: "dark" },
			floatingGroupBounds: "boundedWithinViewport",
			noPanelsOverlay: "watermark",
		});
		this.api.onDidLayoutChange(() => {
			if (this.applying) return;
			this.scheduleSave();
			this.host.onLayoutChanged?.();
		});
		this.api.onDidRemovePanel(() => this.host.onLayoutChanged?.());
		this.api.onDidAddPanel(() => this.host.onLayoutChanged?.());
		this.restore();
	}

	// --- windows -----------------------------------------------------------------------------

	mountWindow(id: StudioWindowId, el: HTMLElement): void {
		this.hosts.set(id, el);
		this.fill(id);
		this.pendingMount.add(id);
		if (this.mountRaf) return;
		this.mountRaf = requestAnimationFrame(() => {
			this.mountRaf = 0;
			const ids = [...this.pendingMount];
			this.pendingMount.clear();
			if (!this.disposed) this.host.onWindowsMounted?.(ids);
		});
	}

	/** Called by each window's ResizeObserver; coalesced to one callback per frame. */
	notifyResize(id: StudioWindowId): void {
		this.pendingResize.add(id);
		if (this.resizeRaf) return;
		this.resizeRaf = requestAnimationFrame(() => {
			this.resizeRaf = 0;
			const ids = [...this.pendingResize];
			this.pendingResize.clear();
			if (!this.disposed) for (const w of ids) this.host.onWindowResized?.(w);
		});
	}

	unmountWindow(id: StudioWindowId, el: HTMLElement): void {
		if (this.hosts.get(id) === el) this.hosts.delete(id);
	}

	private fill(id: StudioWindowId): void {
		const el = this.hosts.get(id);
		if (!el) return;
		el.replaceChildren(this.host.buildWindow(id));
	}

	/** Rebuilds the content of every open window (after a full Studio render). Layout is untouched. */
	refreshAll(): void {
		for (const id of this.hosts.keys()) this.fill(id);
	}

	isOpen(id: StudioWindowId): boolean {
		return Boolean(this.api.getPanel(id));
	}

	openWindows(): StudioWindowId[] {
		return this.api.panels.map((p) => p.id as StudioWindowId).filter((id) => Boolean(getStudioWindow(id)));
	}

	/** Opens a window (or focuses it if it is already open) in a sensible place. */
	open(id: StudioWindowId): void {
		const existing = this.api.getPanel(id);
		if (existing) {
			existing.api.setActive();
			return;
		}
		const def = getStudioWindow(id);
		if (!def) return;
		const options: AddPanelOptions = { id, component: id, title: def.title, minimumWidth: def.minWidth, minimumHeight: def.minHeight } as AddPanelOptions;
		const canvas = this.api.getPanel("canvas");
		if (canvas && id !== "canvas") {
			const direction = id === "timeline" || id === "validation" ? "below" : id === "tools" ? "left" : "right";
			const sameSide = this.api.panels.find((p) => p.id !== "canvas" && p.id !== id && sideOf(p.id as StudioWindowId) === sideOf(id));
			if (sameSide) this.api.addPanel({ ...options, position: { referencePanel: sameSide.id, direction: "within" } } as AddPanelOptions);
			else this.api.addPanel({ ...options, position: { referencePanel: "canvas", direction } } as AddPanelOptions);
		} else if (id === "canvas" && this.api.panels.length) {
			this.api.addPanel({ ...options, position: { referencePanel: this.api.panels[0]!.id, direction: "right" } } as AddPanelOptions);
		} else {
			this.api.addPanel(options);
		}
	}

	close(id: StudioWindowId): void {
		const panel = this.api.getPanel(id);
		if (panel) this.api.removePanel(panel);
	}

	toggle(id: StudioWindowId): void {
		if (this.isOpen(id)) this.close(id);
		else this.open(id);
	}

	/** Maximizes a window's group; calling it again restores. */
	toggleMaximize(id: StudioWindowId): void {
		if (this.api.hasMaximizedGroup()) {
			this.api.exitMaximizedGroup();
			return;
		}
		const panel = this.api.getPanel(id);
		if (panel) this.api.maximizeGroup(panel);
	}

	float(id: StudioWindowId): void {
		const panel = this.api.getPanel(id);
		if (!panel) return;
		const w = Math.min(520, Math.max(320, this.root.clientWidth * 0.4));
		const h = Math.min(420, Math.max(220, this.root.clientHeight * 0.5));
		this.api.addFloatingGroup(panel, { position: { left: Math.max(16, (this.root.clientWidth - w) / 2), top: 48 }, width: w, height: h });
	}

	/**
	 * Brings every window back within reach: leaves maximize, re-docks floating windows whose
	 * title bar is outside the Studio and reopens the canvas if it was closed. Returns how many moved.
	 */
	recoverWindows(): number {
		if (this.api.hasMaximizedGroup()) this.api.exitMaximizedGroup();
		if (!this.isOpen("canvas")) this.open("canvas");
		const bounds = this.root.getBoundingClientRect();
		const canvasGroup = this.api.getPanel("canvas")?.group;
		let moved = 0;
		for (const panel of [...this.api.panels]) {
			if (panel.group.api.location.type !== "floating") continue;
			const r = panel.group.element.getBoundingClientRect();
			const reachable = r.width > 0 && r.top >= bounds.top - 1 && r.top + 24 <= bounds.bottom && r.left + 40 <= bounds.right && r.right - 40 >= bounds.left;
			if (reachable || !canvasGroup || panel.group === canvasGroup) continue;
			panel.api.moveTo({ group: canvasGroup, position: sideOf(panel.id as StudioWindowId) === "bottom" ? "bottom" : "right" });
			moved++;
		}
		this.api.layout(this.root.clientWidth, this.root.clientHeight, true);
		return moved;
	}

	// --- workspaces --------------------------------------------------------------------------

	get activeWorkspace(): string {
		return this.state.active;
	}

	listWorkspaces(): Array<{ id: string; name: string; description: string; custom: boolean; active: boolean }> {
		const builtIn = STUDIO_WORKSPACES.map((w) => ({ id: w.id, name: w.name, description: w.description, custom: false, active: w.id === this.state.active }));
		const custom = Object.entries(this.state.custom).map(([id, c]) => ({ id, name: c.name, description: `Personalizado (basado en ${STUDIO_WORKSPACES.find((w) => w.id === c.base)?.name ?? c.base})`, custom: true, active: id === this.state.active }));
		return [...builtIn, ...custom];
	}

	/** Switches workspace: saves the current arrangement, then restores the target's last one (or its default). */
	setWorkspace(id: string): boolean {
		if (!isWorkspaceKnown(this.state, id)) return false;
		this.captureActive();
		this.state.active = id;
		const saved = this.state.layouts[id];
		if (!saved || !this.loadLayout(saved)) this.applyPreset(this.baseOf(id));
		this.saveNow();
		return true;
	}

	/** Restores the active workspace to its designed default arrangement. */
	resetWorkspace(): void {
		delete this.state.layouts[this.state.active];
		this.applyPreset(this.baseOf(this.state.active));
		this.saveNow();
	}

	public recompose(): void {
		if (this.api.hasMaximizedGroup()) this.api.exitMaximizedGroup();
		this.resetWorkspace();
		this.api.layout(this.root.clientWidth, this.root.clientHeight, true);
	}

	/** Saves the current arrangement as a new named workspace and activates it. */
	saveAsWorkspace(name: string): string | null {
		const clean = name.trim().slice(0, 40);
		if (!clean) return null;
		if (Object.keys(this.state.custom).length >= 30) return null;
		const slug = clean.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "espacio";
		let id = `custom-${slug}`;
		for (let n = 2; this.state.custom[id]; n++) id = `custom-${slug}-${n}`;
		this.state.custom[id] = { name: clean, base: this.baseOf(this.state.active) };
		this.state.layouts[id] = this.api.toJSON();
		this.state.active = id;
		this.saveNow();
		return id;
	}

	duplicateWorkspace(id: string, name?: string): string | null {
		if (!isWorkspaceKnown(this.state, id)) return null;
		const label = name ?? `${this.listWorkspaces().find((w) => w.id === id)?.name ?? "Espacio"} (copia)`;
		if (id !== this.state.active) this.setWorkspace(id);
		return this.saveAsWorkspace(label);
	}

	renameWorkspace(id: string, name: string): boolean {
		const c = this.state.custom[id];
		const clean = name.trim().slice(0, 40);
		if (!c || !clean) return false;
		c.name = clean;
		this.saveNow();
		return true;
	}

	/** Only custom workspaces can be deleted. Built-in ones can only be reset. */
	deleteWorkspace(id: string): boolean {
		if (!this.state.custom[id]) return false;
		const wasActive = this.state.active === id;
		delete this.state.custom[id];
		delete this.state.layouts[id];
		if (wasActive) {
			this.state.active = "profesional";
			const saved = this.state.layouts.profesional;
			if (!saved || !this.loadLayout(saved)) this.applyPreset("profesional");
		}
		this.saveNow();
		return true;
	}

	private baseOf(id: string): StudioWorkspaceId {
		if (STUDIO_WORKSPACES.some((w) => w.id === id)) return id as StudioWorkspaceId;
		return this.state.custom[id]?.base ?? "profesional";
	}

	private captureActive(): void {
		if (this.api.panels.length) this.state.layouts[this.state.active] = this.api.toJSON();
	}

	/** Builds one of the designed arrangements from scratch. */
	applyPreset(preset: StudioWorkspaceId): void {
		this.applying = true;
		const sizes: Array<[StudioWindowId, { width?: number; height?: number }]> = [];
		try {
			this.api.clear();
			const add = (id: StudioWindowId, position?: AddPanelOptions["position"], size?: { width?: number; height?: number }, inactive = false) => {
				const def = getStudioWindow(id)!;
				this.api.addPanel({ id, component: id, title: def.title, minimumWidth: def.minWidth, minimumHeight: def.minHeight, inactive, ...(position ? { position } : {}) } as AddPanelOptions);
				if (size) sizes.push([id, size]);
			};
			const edge = (direction: "left" | "right" | "below" | "above") => ({ direction }) as AddPanelOptions["position"];
			const near = (referencePanel: StudioWindowId, direction: "left" | "right" | "below" | "above" | "within") => ({ referencePanel, direction }) as AddPanelOptions["position"];
			const W = Math.max(this.root.clientWidth, 1000);
			const H = Math.max(this.root.clientHeight, 560);
			const side = W < 1440 ? 290 : 340;
			add("canvas");
			switch (preset) {
				case "esencial":
					add("tools", edge("left"), { width: 300 });
					break;
				case "enfoque":
					break;
				case "motion":
					add("inspector", edge("right"), { width: side });
					add("tools", near("inspector", "within"), undefined, true);
					add("timeline", edge("below"), { height: Math.round(H * 0.42) });
					break;
				case "desarrollador":
					add("code", edge("right"), { width: Math.round(W * 0.36) });
					add("inspector", near("code", "within"), undefined, true);
					add("validation", near("canvas", "below"), { height: 150 });
					add("timeline", near("validation", "within"), undefined, true);
					break;
				case "direccion":
					add("tools", edge("left"), { width: 320 });
					add("inspector", edge("right"), { width: 300 });
					break;
				case "ia":
					add("code", edge("right"), { width: Math.round(W * 0.32) });
					add("validation", near("code", "below"), { height: 180 });
					add("inspector", near("code", "within"), undefined, true);
					break;
				case "profesional":
				default:
					add("tools", edge("left"), { width: 280 });
					add("inspector", edge("right"), { width: side });
					add("timeline", edge("below"), { height: Math.round(H * 0.3) });
					break;
			}
			for (const [id, size] of sizes) this.api.getPanel(id)?.group.api.setSize(size);
			this.api.getPanel("canvas")?.api.setActive();
		} finally {
			this.applying = false;
		}
		this.host.onLayoutChanged?.();
	}

	private loadLayout(layout: SerializedDockview): boolean {
		this.applying = true;
		try {
			if (!hasOnlyKnownPanels(layout)) return false;
			this.api.fromJSON(layout);
			if (!this.api.panels.length) return false;
			return true;
		} catch {
			return false;
		} finally {
			this.applying = false;
			this.host.onLayoutChanged?.();
		}
	}

	private restore(): void {
		const saved = this.state.layouts[this.state.active];
		if (!saved || !this.loadLayout(saved)) this.applyPreset(this.baseOf(this.state.active));
	}

	// --- persistence -------------------------------------------------------------------------

	private readLegacy(): string | null {
		try {
			return this.storage?.getItem(LEGACY_KEY) ?? null;
		} catch {
			return null;
		}
	}

	private readStorage(): string | null {
		try {
			return this.storage?.getItem(STORAGE_KEY) ?? null;
		} catch {
			return null;
		}
	}

	private scheduleSave(): void {
		if (this.saveTimer) clearTimeout(this.saveTimer);
		this.saveTimer = setTimeout(() => this.saveNow(), 500);
	}

	/** Writes preferences. Returns false if storage is unavailable or full (the Studio keeps working). */
	saveNow(): boolean {
		if (this.saveTimer) {
			clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		if (this.disposed) return false;
		// Never store an arrangement measured while the Studio is hidden (zero size).
		if (this.root.isConnected && this.root.clientWidth > 0 && this.api.panels.length) this.captureActive();
		try {
			this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.state));
			return true;
		} catch {
			this.host.onPersistFailed?.();
			return false;
		}
	}

	dispose(): void {
		this.saveNow();
		this.disposed = true;
		if (this.resizeRaf) cancelAnimationFrame(this.resizeRaf);
		if (this.mountRaf) cancelAnimationFrame(this.mountRaf);
		this.api.dispose();
		this.hosts.clear();
	}
}

function sideOf(id: StudioWindowId): "left" | "right" | "bottom" | "center" {
	if (id === "tools") return "left";
	if (id === "timeline" || id === "validation") return "bottom";
	if (id === "canvas") return "center";
	return "right";
}

function safeLocalStorage(): Storage | null {
	try {
		return typeof localStorage === "undefined" ? null : localStorage;
	} catch {
		return null;
	}
}
