import {
  HOTBAR_MIN_SLOT_SIZE,
  HUDLayoutSystem,
  applyResponsivePosition,
  applyViewportConstraint,
  computeHotbarGridLayout,
  deriveViewportConstraintOffsets,
  findUnderlyingAnchorParent,
  hasViewportConstraint,
  isLayerAbove,
  keepElementInsideContainer,
  positionFromContainerRect,
  positionFromRect,
  rectsTouchOrOverlap,
  resolveAnchoredPosition,
  sortAnchorIdsBottomUp,
  DEFAULT_THEME_ID,
  ThemeResolver,
  createVpIcon,
  systemThemes,
  applyThemeTokens,
  clearThemeTokens,
  injectBaseTokens,
  injectThemeStyles,
  type HUDInstanceConfig,
  type HUDLayerRectEntry,
  type HUDLayoutConfig,
  type HUDViewportConstraint,
  type PropField,
  type UIComponentDefinition,
  type UIComponentInstance,
  type UIThemePack,
} from "@viper/ui-engine/core";
import { UIPositionSelector } from "./UIPositionSelector";
import { createVpBadge, createVpButton, createVpField, createVpTabs, injectVpSystemStyles } from "../system/index";

export interface HUDConfigEditorOptions {
  themes?: UIThemePack[];
  resolver?: ThemeResolver;
  title?: string;
  includeCompatAliases?: boolean;
  onChange?: (config: HUDLayoutConfig) => void;
  onSave?: (config: HUDLayoutConfig) => void;
  onClose?: () => void;
  onOpenPackManager?: () => void;
}

interface PreviewRecord {
  definition: UIComponentDefinition<any, any>;
  instance: UIComponentInstance<any, any>;
}

function stripUndefined(obj: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!obj) return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function cloneConfig(config: HUDLayoutConfig): HUDLayoutConfig {
  return JSON.parse(JSON.stringify(config)) as HUDLayoutConfig;
}

/**
 * Generic, theme-aware HUD editor driven entirely by `ThemeResolver` and
 * each component's `propsSchema`. Uses the exact same `mount(..., mode: "preview")`
 * renderers as live gameplay — zero duplicated preview markup.
 */
export class HUDConfigEditor {
  readonly resolver: ThemeResolver;

  private readonly title: string;
  private readonly onChange?: (config: HUDLayoutConfig) => void;
  private readonly onSave?: (config: HUDLayoutConfig) => void;
  private readonly onClose?: () => void;
  private readonly onOpenPackManager?: () => void;
  private themeSelectEl: HTMLSelectElement | null = null;

  private overlay: HTMLDivElement | null = null;
  private previewArea: HTMLDivElement | null = null;
  private guideLayer: HTMLDivElement | null = null;
  private sidebar: HTMLDivElement | null = null;
  private propsPanel: HTMLDivElement | null = null;
  private layoutSystem: HUDLayoutSystem | null = null;
  private positionSelector = new UIPositionSelector();

  private tempConfig: HUDLayoutConfig = { instances: [] };
  private previews = new Map<string, PreviewRecord>();
  private appliedTokenKeys = new Set<string>();

  private selectedId: string | null = null;
  private activeTab: "props" | "layout" = "props";
  private lightBackdrop = false;
  private minimized = false;
  private resizeTimer: number | null = null;
  private draggedLayerIndex: number | null = null;
  private activeDropTargetId: string | null = null;

  private readonly onViewportResize: () => void;

  constructor(options: HUDConfigEditorOptions = {}) {
    this.resolver = options.resolver ?? new ThemeResolver();
    for (const theme of options.themes ?? []) {
      this.resolver.registerTheme(theme);
    }
    this.title = options.title ?? "Editor de HUD";
    this.onChange = options.onChange;
    this.onSave = options.onSave;
    this.onClose = options.onClose;
    this.onOpenPackManager = options.onOpenPackManager;
    injectBaseTokens({ includeCompatAliases: options.includeCompatAliases ?? true });
    injectVpSystemStyles();

    this.onViewportResize = () => {
      if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
      this.resizeTimer = window.setTimeout(() => {
        this.resizeTimer = null;
        this.renderPreview();
      }, 80);
    };
  }

  registerTheme(theme: UIThemePack): void {
    this.resolver.registerTheme(theme);
    this.refreshThemeDropdown();
  }

  selectTheme(themeId: string): boolean {
    if (!this.resolver.setActiveTheme(themeId)) return false;
    this.tempConfig.themeId = themeId;
    this.refreshThemeDropdown();
    this.renderPreview();
    this.renderSidebar();
    this.renderPanel();
    this.emitChange();
    return true;
  }

  private refreshThemeDropdown(): void {
    const select = this.themeSelectEl;
    if (!select) return;
    select.replaceChildren();
    for (const theme of this.resolver.listThemes()) {
      const opt = document.createElement("option");
      opt.value = theme.id;
      opt.textContent = theme.id === DEFAULT_THEME_ID ? "Vanilla Toon" : theme.label || theme.id;
      if (theme.id === this.tempConfig.themeId) opt.selected = true;
      select.appendChild(opt);
    }
  }

  open(initialConfig: HUDLayoutConfig): void {
    this.close(false);
    this.tempConfig = cloneConfig(initialConfig);
    this.tempConfig.layerOrder ??= this.tempConfig.instances.map((i) => i.id);
    this.tempConfig.hudAnchors ??= {};
    this.tempConfig.hudConstraints ??= {};
    this.tempConfig.themeId ??= this.resolver.getActiveThemeId() || DEFAULT_THEME_ID;

    if (this.resolver.getTheme(this.tempConfig.themeId)) {
      this.resolver.setActiveTheme(this.tempConfig.themeId);
    }

    this.selectedId = this.tempConfig.layerOrder[0] ?? this.tempConfig.instances[0]?.id ?? null;
    this.activeTab = "props";
    this.lightBackdrop = false;
    this.minimized = false;

    this.buildUI();
    window.addEventListener("resize", this.onViewportResize);
    window.visualViewport?.addEventListener("resize", this.onViewportResize);
  }

  close(notify = true): void {
    window.removeEventListener("resize", this.onViewportResize);
    window.visualViewport?.removeEventListener("resize", this.onViewportResize);
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }
    this.positionSelector.close();
    this.unmountPreviews();
    this.layoutSystem?.disableEditMode();
    this.layoutSystem = null;
    this.overlay?.remove();
    this.overlay = null;
    this.previewArea = null;
    this.guideLayer = null;
    this.sidebar = null;
    this.propsPanel = null;
    this.selectedId = null;
    this.activeDropTargetId = null;
    if (notify) this.onClose?.();
  }

  save(): void {
    this.syncAnchorsFromPreview({ reparentIds: [] });
    const output = cloneConfig(this.tempConfig);
    this.onSave?.(output);
    this.close(true);
  }

  private getOrderedIds(): string[] {
    const order = [...(this.tempConfig.layerOrder ?? [])];
    for (const inst of this.tempConfig.instances) {
      if (!order.includes(inst.id)) order.push(inst.id);
    }
    return order;
  }

  private getInstance(id: string | null): HUDInstanceConfig | undefined {
    if (!id) return undefined;
    return this.tempConfig.instances.find((inst) => inst.id === id);
  }

  private getInstanceLabel(id: string): string {
    const inst = this.getInstance(id);
    if (!inst) return id;
    return inst.label ?? this.resolver.resolveComponent(inst.type)?.label ?? id;
  }

  private getElementZIndex(id: string): number {
    const el = this.previews.get(id)?.instance.element;
    if (!el) return 0;
    return parseInt(el.style.zIndex || getComputedStyle(el).zIndex || "0", 10) || 0;
  }

  private isAboveParent(childId: string, parentId: string): boolean {
    if (!this.previews.has(childId) || !this.previews.has(parentId)) return false;
    return isLayerAbove(
      childId,
      parentId,
      this.getElementZIndex(childId),
      this.getElementZIndex(parentId),
      this.getOrderedIds(),
    );
  }

  private getPrimaryDraggedIds(fallbackIds: string[]): string[] {
    const selected = this.layoutSystem ? Array.from(this.layoutSystem.selection) : [];
    const present = selected.filter((id) => this.previews.has(id));
    if (present.length > 0) return present;
    return fallbackIds.filter((id) => this.previews.has(id));
  }

  private getLayerRectEntries(): HUDLayerRectEntry[] {
    const entries: HUDLayerRectEntry[] = [];
    for (const [id, rec] of this.previews) {
      entries.push({
        id,
        rect: rec.instance.element.getBoundingClientRect(),
        zIndex: this.getElementZIndex(id),
      });
    }
    return entries;
  }

  private findAnchorParentForElement(
    childId: string,
    entries = this.getLayerRectEntries(),
  ): string | null {
    const childEntry = entries.find((e) => e.id === childId);
    if (!childEntry) return null;
    const descendants = new Set(this.getAnchorDescendants([childId]));
    return findUnderlyingAnchorParent(childId, childEntry.rect, entries, {
      excludeIds: descendants,
      layerOrder: this.getOrderedIds(),
    });
  }

  private updateDropTargetHighlight(primaryIds: string[]): void {
    this.activeDropTargetId = null;
    if (primaryIds.length !== 1) return;
    const id = primaryIds[0];
    if (!id || hasViewportConstraint(this.tempConfig.hudConstraints?.[id])) return;
    this.activeDropTargetId = this.findAnchorParentForElement(id);
  }

  private buildUI(): void {
    const overlay = document.createElement("div");
    overlay.id = "vp-hud-editor-overlay";
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 2500;
      font-family: var(--vp-font, system-ui, sans-serif);
      color: var(--vp-text);
      overflow: hidden;
    `;
    this.overlay = overlay;

    const previewArea = document.createElement("div");
    previewArea.dataset.uiStage = "preview";
    previewArea.style.cssText = "position:absolute;inset:0;width:100%;height:100%;overflow:hidden;";
    overlay.appendChild(previewArea);
    this.previewArea = previewArea;

    const guideLayer = document.createElement("div");
    guideLayer.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:900;overflow:hidden;";
    previewArea.appendChild(guideLayer);
    this.guideLayer = guideLayer;

    const layout = new HUDLayoutSystem(previewArea);
    layout.enableEditMode(true);
    layout.setSelectionCallback((ids) => {
      if (ids.length === 1 && ids[0]) this.selectedId = ids[0];
      this.renderSidebar();
      this.renderPanel();
      this.updateGuides();
    });
    layout.setDragGroupResolver((ids) => this.getAnchorDescendants(ids));
    layout.setDragMoveCallback((ids) => {
      this.syncConstraintOffsetsFromPreview(ids);
      this.syncGlobalPositionsFromPreview();
      this.updateDropTargetHighlight(this.getPrimaryDraggedIds(ids));
      this.updateGuides();
      this.emitChange();
    });
    layout.setDragEndCallback((ids) => {
      const primaryIds = this.getPrimaryDraggedIds(ids);
      this.activeDropTargetId = null;
      this.keepPreviewInsideViewport();
      this.syncConstraintOffsetsFromPreview(ids);
      this.syncAnchorsFromPreview({ reparentIds: primaryIds, attachFreeOverlaps: true });
      this.applyPreviewConstraints();
      this.applyPreviewAnchors();
      this.updateGuides();
      this.renderSidebar();
      this.renderPanel();
      this.emitChange();
    });
    this.layoutSystem = layout;

    // Floating editor window (uses shared .vp-modal surface while keeping previewArea isolated)
    const win = document.createElement("div");
    win.className = "vp-modal vp-hud-window";
    win.style.cssText = `
      position: absolute; right: 14px; top: 14px;
      width: min(560px, calc(100vw - 28px));
      height: min(620px, calc(100dvh - 28px));
      max-height: calc(100dvh - 28px);
      z-index: 2600; user-select: none;
    `;
    this.makeWindowDraggable(win);

    // Header
    const header = document.createElement("div");
    header.className = "vp-modal-header vp-editor-drag";
    const titleEl = document.createElement("h3");
    titleEl.className = "vp-modal-title";
    titleEl.textContent = this.title;
    header.appendChild(titleEl);

    const themes = this.resolver.listThemes();
    if (themes.length > 0) {
      const themeSelect = document.createElement("select");
      themeSelect.className = "vp-select";
      themeSelect.title = "Tema activo";
      themeSelect.setAttribute("aria-label", "Tema activo");
      this.themeSelectEl = themeSelect;
      this.refreshThemeDropdown();
      themeSelect.onchange = (e) => {
        e.stopPropagation();
        this.selectTheme(themeSelect.value);
      };
      themeSelect.onmousedown = (e) => e.stopPropagation();
      header.appendChild(themeSelect);
    }

    if (this.onOpenPackManager) {
      const packBtn = createVpButton({
        label: "Packs",
        icon: "package",
        variant: "accent",
        size: "xs",
        title: "Subir o gestionar paquetes UI (.json / .zip)",
        onClick: (e) => {
          e.stopPropagation();
          this.onOpenPackManager?.();
        },
      });
      packBtn.onmousedown = (e) => e.stopPropagation();
      header.appendChild(packBtn);
    }

    const backdropBtn = createVpButton({
      variant: "icon",
      icon: "eye",
      size: "xs",
      title: "Alternar fondo claro",
      ariaLabel: "Alternar fondo claro",
      onClick: (e) => {
        e.stopPropagation();
        this.lightBackdrop = !this.lightBackdrop;
        this.applyBackdrop();
      },
    });
    backdropBtn.onmousedown = (e) => e.stopPropagation();

    const body = document.createElement("div");
    body.className = "vp-hud-body";
    const sidebar = document.createElement("div");
    sidebar.className = "vp-hud-layers";
    this.sidebar = sidebar;

    const propsPanel = document.createElement("div");
    propsPanel.className = "vp-hud-inspector";
    this.propsPanel = propsPanel;
    body.append(sidebar, propsPanel);

    const footer = document.createElement("div");
    footer.className = "vp-modal-footer";
    footer.style.cssText = "padding:12px 14px;";
    const saveBtn = createVpButton({
      label: "Guardar y Salir",
      icon: "check",
      variant: "success",
      size: "sm",
      onClick: () => this.save(),
    });
    saveBtn.style.flex = "1";
    footer.appendChild(saveBtn);

    const minBtn = createVpButton({
      variant: "icon",
      icon: "minimize",
      size: "xs",
      title: "Minimizar",
      ariaLabel: "Minimizar editor",
      onClick: (e) => {
        e.stopPropagation();
        this.minimized = !this.minimized;
        body.style.display = this.minimized ? "none" : "flex";
        footer.style.display = this.minimized ? "none" : "flex";
        win.style.height = this.minimized ? "auto" : "min(620px, calc(100dvh - 28px))";
        minBtn.replaceChildren(
          createVpIcon(this.minimized ? "maximize" : "minimize", { size: 14 }),
        );
      },
    });
    minBtn.onmousedown = (e) => e.stopPropagation();

    const closeBtn = createVpButton({
      variant: "icon",
      icon: "close",
      size: "xs",
      title: "Cerrar",
      ariaLabel: "Cerrar editor",
      onClick: (e) => {
        e.stopPropagation();
        this.close(true);
      },
    });
    closeBtn.onmousedown = (e) => e.stopPropagation();

    header.append(backdropBtn, minBtn, closeBtn);
    win.append(header, body, footer);
    overlay.appendChild(win);
    document.body.appendChild(overlay);

    this.applyBackdrop();
    this.renderPreview();
    this.renderSidebar();
    this.renderPanel();
  }

  private applyBackdrop(): void {
    if (!this.overlay) return;
    this.overlay.style.background = this.lightBackdrop
      ? "color-mix(in srgb, var(--vp-text) 92%, transparent)"
      : "color-mix(in srgb, var(--vp-ink) 55%, transparent)";
    this.layoutSystem?.setGridTheme(this.lightBackdrop ? "light" : "dark");
  }

  private applyActiveThemeAppearance(): void {
    if (!this.previewArea) return;
    const activeId = this.resolver.getActiveThemeId();
    const chainIds = this.resolver.getThemeChain(activeId).map((t) => t.id).reverse();
    this.previewArea.dataset.uiTheme = activeId;
    this.previewArea.dataset.uiThemes = chainIds.join(" ");

    for (const styleEntry of this.resolver.resolveStyles(activeId)) {
      injectThemeStyles(styleEntry.id, styleEntry.css);
    }

    clearThemeTokens(this.previewArea, this.appliedTokenKeys);
    const tokens = this.resolver.resolveTokens(activeId);
    applyThemeTokens(this.previewArea, tokens);
    this.appliedTokenKeys = new Set(Object.keys(tokens));
  }

  private unmountPreviews(): void {
    for (const rec of this.previews.values()) rec.instance.destroy();
    this.previews.clear();
  }

  private renderPreview(): void {
    const previewArea = this.previewArea;
    const layout = this.layoutSystem;
    if (!previewArea || !layout) return;

    this.applyActiveThemeAppearance();
    this.unmountPreviews();
    layout.clearElements();

    const orderedIds = this.getOrderedIds();
    for (let i = orderedIds.length - 1; i >= 0; i--) {
      const id = orderedIds[i];
      if (!id) continue;
      const inst = this.getInstance(id);
      if (!inst || inst.visible === false) continue;

      const def = this.resolver.resolveComponent(inst.type);
      if (!def) continue;

      const sizeProps = stripUndefined(
        inst.size ? { width: inst.size.width, height: inst.size.height } : undefined,
      );
      const mergedProps = {
        ...def.defaultProps,
        ...sizeProps,
        ...stripUndefined(inst.props),
      };

      const instance = def.mount({
        instanceId: inst.id,
        props: mergedProps,
        container: previewArea,
        mode: "preview",
        emit: (event, payload) => this.handlePreviewEvent(inst, event, payload),
      });

      const el = instance.element;
      el.dataset.hudId = inst.id;
      el.dataset.hudType = inst.type;
      el.style.zIndex = String(100 + orderedIds.length - i);
      applyResponsivePosition(el, inst.pos ?? def.defaultLayout?.pos);
      previewArea.appendChild(el);
      instance.update(def.previewState);
      instance.setVisible?.(true);
      el.style.visibility = "visible";

      this.previews.set(inst.id, { definition: def, instance });
      layout.registerElement(el, inst.id, inst.pos ?? def.defaultLayout?.pos, (pos) => {
        inst.pos = pos;
      });
    }

    this.applyPreviewConstraints();
    this.applyPreviewAnchors();
    if (this.selectedId && this.previews.has(this.selectedId)) {
      layout.select(this.selectedId, false);
    }
    this.updateGuides();
  }

  private renderSidebar(): void {
    const sidebar = this.sidebar;
    if (!sidebar) return;
    sidebar.replaceChildren();

    const ordered = this.getOrderedIds();
    this.tempConfig.layerOrder = ordered;

    ordered.forEach((id, index) => {
      const inst = this.getInstance(id);
      if (!inst) return;
      const def = this.resolver.resolveComponent(inst.type);
      const isSelected = this.selectedId === id;

      const row = document.createElement("div");
      row.draggable = true;
      const text = inst.label ?? def?.label ?? id;
      row.className = "vp-check-row vp-hud-layer";
      row.classList.toggle("is-selected", isSelected);

      const vis = document.createElement("input");
      vis.type = "checkbox";
      vis.className = "vp-check";
      vis.setAttribute("aria-label", "Mostrar " + text);
      vis.checked = inst.visible !== false;
      vis.onclick = (e) => e.stopPropagation();
      vis.onchange = () => {
        inst.visible = vis.checked;
        this.renderPreview();
        this.renderSidebar();
        this.emitChange();
      };

      const label = createVpButton({ label: text, variant: "ghost", size: "xs", title: text });
      label.setAttribute("aria-pressed", String(isSelected));
      row.append(vis, label);

      const anchorParentId = this.tempConfig.hudAnchors?.[id]?.parentId;
      const hasValidAnchor =
        Boolean(anchorParentId) &&
        !hasViewportConstraint(this.tempConfig.hudConstraints?.[id]) &&
        this.previews.has(id) &&
        this.isAboveParent(id, anchorParentId!);
      if (hasValidAnchor && anchorParentId) {
        const parentText = this.getInstanceLabel(anchorParentId);
        row.classList.add("is-anchored");
        row.title = `${text} (anclado a ${parentText})`;
        const badge = document.createElement("span");
        badge.className = "vp-hud-layer-parent";
        badge.textContent = `↳ ${parentText}`;
        row.appendChild(badge);
      }

      row.onclick = () => {
        this.selectedId = id;
        this.layoutSystem?.select(id, false);
        this.renderSidebar();
        this.renderPanel();
        this.updateGuides();
      };

      row.ondragstart = () => {
        this.draggedLayerIndex = index;
        row.style.opacity = "0.5";
      };
      row.ondragend = () => {
        this.draggedLayerIndex = null;
        row.style.opacity = "1";
      };
      row.ondragover = (e) => e.preventDefault();
      row.ondrop = (e) => {
        e.preventDefault();
        if (this.draggedLayerIndex === null || this.draggedLayerIndex === index) return;
        const nextOrder = [...ordered];
        const [moved] = nextOrder.splice(this.draggedLayerIndex, 1);
        if (!moved) return;
        nextOrder.splice(index, 0, moved);
        this.tempConfig.layerOrder = nextOrder;
        this.renderPreview();

        const entries = this.getLayerRectEntries();
        const movedEntry = entries.find((entry) => entry.id === moved);
        const reparentIds = [moved];
        if (movedEntry) {
          for (const entry of entries) {
            if (entry.id === moved) continue;
            if (rectsTouchOrOverlap(entry.rect, movedEntry.rect)) {
              reparentIds.push(entry.id);
            }
          }
        }
        this.syncAnchorsFromPreview({ reparentIds, attachFreeOverlaps: true });
        this.applyPreviewAnchors();
        this.renderSidebar();
        this.renderPanel();
        this.updateGuides();
        this.emitChange();
      };

      sidebar.appendChild(row);
    });
  }

  private renderPanel(): void {
    const panel = this.propsPanel;
    if (!panel) return;
    panel.replaceChildren();

    const inst = this.getInstance(this.selectedId);
    if (!inst) {
      panel.textContent = "Selecciona un elemento del HUD para editarlo.";
      return;
    }
    const def = this.resolver.resolveComponent(inst.type);
    if (!def) {
      panel.textContent = `Componente no encontrado: "${inst.type}".`;
      return;
    }

    const heading = document.createElement("div");
    heading.className = "vp-hud-heading";
    const title = document.createElement("strong");
    title.textContent = inst.label ?? def.label;
    heading.append(createVpIcon("widget"), title, createVpBadge({ text: inst.type, tone: "accent" }));
    const tabs = createVpTabs({
      items: [
        { id: "props", label: "Propiedades" },
        { id: "layout", label: "Posición y anclajes" },
      ],
      activeId: this.activeTab,
      onChange: (id) => {
        this.activeTab = id === "layout" ? "layout" : "props";
        this.renderPanel();
      },
    });
    panel.append(heading, tabs.element);

    if (this.activeTab === "layout") {
      this.renderLayoutTab(panel, inst);
      return;
    }

    const propsObj: Record<string, unknown> = {
      ...def.defaultProps,
      ...stripUndefined(
        inst.size ? { width: inst.size.width, height: inst.size.height } : undefined,
      ),
      ...stripUndefined(inst.props),
    };
    const schema = def.propsSchema ?? [];
    if (schema.length === 0) {
      const empty = document.createElement("p");
      empty.textContent = "Este componente no declara propiedades editables adicionales.";
      empty.className = "vp-empty";
      panel.appendChild(empty);
      return;
    }

    for (const field of schema) {
      if (field.visibleWhen && !field.visibleWhen(propsObj)) continue;
      panel.appendChild(this.buildFieldControl(inst, field, propsObj));
    }

    if (
      inst.type === "hotbar" &&
      !propsObj.freeLayout &&
      (propsObj.containerWidth !== undefined || propsObj.containerHeight !== undefined)
    ) {
      const resetBtn = createVpButton({
        label: "Ajustar tamaño automático",
        icon: "refresh",
        variant: "ghost",
        size: "sm",
        onClick: () => {
          const nextProps = { ...(inst.props ?? {}) };
          delete nextProps.containerWidth;
          delete nextProps.containerHeight;
          inst.props = nextProps;
          this.previews.get(inst.id)?.instance.configure?.({
            containerWidth: undefined,
            containerHeight: undefined,
          });
          this.applyPreviewConstraints();
          this.applyPreviewAnchors();
          this.renderPanel();
          this.updateGuides();
          this.emitChange();
        },
      });
      resetBtn.style.width = "100%";
      panel.appendChild(resetBtn);
    }
  }

  private handlePreviewEvent(inst: HUDInstanceConfig, event: string, payload?: unknown): void {
    if (event === "slotPositionChange" && payload && typeof payload === "object") {
      const data = payload as { index?: unknown; left?: unknown; top?: unknown };
      if (
        typeof data.index === "number" &&
        typeof data.left === "string" &&
        typeof data.top === "string"
      ) {
        const prevProps = inst.props ?? {};
        const prevPositions =
          prevProps.slotPositions && typeof prevProps.slotPositions === "object"
            ? { ...(prevProps.slotPositions as Record<number, { left: string; top: string }>) }
            : {};
        prevPositions[data.index] = { left: data.left, top: data.top };
        inst.props = { ...prevProps, slotPositions: prevPositions };
        const preview = this.previews.get(inst.id);
        preview?.instance.configure?.({ slotPositions: prevPositions });
        this.emitChange();
      }
    }
  }

  private captureFreeLayoutFromPreview(inst: HUDInstanceConfig): Record<string, unknown> {
    const previewEl = this.previews.get(inst.id)?.instance.element;
    const patch: Record<string, unknown> = { freeLayout: true };
    if (!previewEl) return patch;

    const currentW = Math.round(previewEl.offsetWidth);
    const currentH = Math.round(previewEl.offsetHeight);
    if (currentW > 0) patch.containerWidth = currentW;
    if (currentH > 0) patch.containerHeight = currentH;

    const positions: Record<number, { left: string; top: string }> = {};
    const slots = previewEl.querySelectorAll<HTMLElement>("[data-slot-index]");
    slots.forEach((slotEl) => {
      const idx = Number(slotEl.dataset.slotIndex);
      if (Number.isInteger(idx) && idx >= 0) {
        positions[idx] = {
          left: `${Math.round(slotEl.offsetLeft)}px`,
          top: `${Math.round(slotEl.offsetTop)}px`,
        };
      }
    });
    patch.slotPositions = positions;
    return patch;
  }

  private buildFieldControl(
    inst: HUDInstanceConfig,
    field: PropField,
    currentProps: Record<string, unknown>,
  ): HTMLElement {
    const commit = (value: unknown) => {
      const preview = this.previews.get(inst.id);

      // Seamless transition when toggling freeLayout on hotbar
      if (inst.type === "hotbar" && field.key === "freeLayout") {
        const isFree = Boolean(value);
        const patch: Record<string, unknown> = isFree
          ? this.captureFreeLayoutFromPreview(inst)
          : {
              freeLayout: false,
              slotPositions: {},
              containerWidth: undefined,
              containerHeight: undefined,
            };
        const nextProps: Record<string, unknown> = { ...(inst.props ?? {}), ...patch };
        if (!isFree) {
          delete nextProps.containerWidth;
          delete nextProps.containerHeight;
        }
        inst.props = nextProps;
        if (preview?.instance.configure) {
          preview.instance.configure(patch);
        } else {
          this.renderPreview();
        }
        this.applyPreviewConstraints();
        this.applyPreviewAnchors();
        this.updateGuides();
        this.emitChange();
        this.renderPanel();
        return;
      }

      if (value === undefined) {
        const nextProps: Record<string, unknown> = { ...(inst.props ?? {}) };
        delete nextProps[field.key];
        inst.props = nextProps;
      } else {
        inst.props = { ...(inst.props ?? {}), [field.key]: value };
      }

      if (field.key === "width" && typeof value === "number") {
        inst.size = { ...(inst.size ?? {}), width: value };
      } else if (field.key === "height" && typeof value === "number") {
        inst.size = { ...(inst.size ?? {}), height: value };
      }
      if (preview?.instance.configure) {
        preview.instance.configure({ [field.key]: value });
      } else {
        this.renderPreview();
      }
      this.applyPreviewConstraints();
      this.applyPreviewAnchors();
      this.updateGuides();
      this.emitChange();
      if (field.type === "select" || field.type === "boolean") this.renderPanel();
    };

    const val = currentProps[field.key];
    if (field.type === "boolean") {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.className = "vp-check";
      input.checked = Boolean(val);
      input.onchange = () => commit(input.checked);
      const row = document.createElement("label");
      row.className = "vp-check-row";
      row.append(field.label, input);
      return row;
    } else if (field.type === "select") {
      const select = document.createElement("select");
      select.className = "vp-select";
      for (const opt of field.options ?? []) {
        const o = document.createElement("option");
        o.value = opt.value;
        o.textContent = opt.label;
        if (String(val) === opt.value) o.selected = true;
        select.appendChild(o);
      }
      select.onchange = () => commit(select.value);
      return this.field(field.label, select);
    } else if (field.type === "color") {
      const input = document.createElement("input");
      input.type = "color";
      input.className = "vp-color";
      input.value = typeof val === "string" && /^#[0-9a-f]{6}$/i.test(val) ? val : (systemThemes.current?.tokens["--vp-accent"] ?? input.value);
      input.oninput = () => commit(input.value);
      return this.field(field.label, input);
    } else if (field.type === "range") {
      const min = field.min ?? 0;
      const max = field.max ?? 100;
      const step = field.step ?? 1;
      const wrap = document.createElement("div");
      wrap.className = "vp-hud-range-row";

      const decBtn = createVpButton({
        label: "−",
        variant: "ghost",
        size: "xs",
        title: `Reducir ${field.label.toLowerCase()}`,
        ariaLabel: `Reducir ${field.label}`,
      });
      const incBtn = createVpButton({
        label: "+",
        variant: "ghost",
        size: "xs",
        title: `Aumentar ${field.label.toLowerCase()}`,
        ariaLabel: `Aumentar ${field.label}`,
      });

      const input = document.createElement("input");
      input.type = "range";
      input.className = "vp-range";
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(val ?? min);

      const readout = document.createElement("output");
      readout.className = "vp-hud-range-value";

      const syncRange = () => {
        const span = max - min;
        const v = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : min;
        input.style.setProperty("--vp-range-pct", (span > 0 ? 100 * (v - min) / span : 0) + "%");
        input.title = String(v);
        readout.textContent = String(v);
        decBtn.disabled = v <= min;
        incBtn.disabled = v >= max;
      };
      syncRange();

      const applyNumeric = (next: number) => {
        const clamped = Math.max(min, Math.min(max, next));
        input.value = String(clamped);
        syncRange();
        commit(clamped);
      };

      input.oninput = () => {
        syncRange();
        const num = parseFloat(input.value);
        if (Number.isFinite(num)) commit(num);
      };
      decBtn.onclick = () => applyNumeric((parseFloat(input.value) || min) - step);
      incBtn.onclick = () => applyNumeric((parseFloat(input.value) || min) + step);

      wrap.append(decBtn, input, readout, incBtn);
      const row = this.field(field.label, wrap);
      input.id = "vp-hud-slider-" + this.propsPanel!.childElementCount;
      const lbl = row.querySelector("label");
      if (lbl) lbl.htmlFor = input.id;
      return row;
    } else if (field.type === "number") {
      const isOptionalSize = field.key === "containerWidth" || field.key === "containerHeight";
      const input = document.createElement("input");
      input.type = "number";
      input.className = "vp-input";
      if (field.min !== undefined) input.min = String(field.min);
      if (field.max !== undefined) input.max = String(field.max);
      if (field.step !== undefined) input.step = String(field.step);
      if (isOptionalSize) {
        input.placeholder = "Auto";
        input.value = typeof val === "number" && Number.isFinite(val) ? String(val) : "";
      } else {
        input.value = String(val ?? 0);
      }
      input.oninput = () => {
        if (isOptionalSize && input.value.trim() === "") {
          commit(undefined);
          return;
        }
        const num = parseFloat(input.value);
        if (Number.isFinite(num)) commit(num);
      };
      return this.field(field.label, input);
    } else {
      const input = document.createElement("input");
      input.type = "text";
      input.className = "vp-input";
      input.value = String(val ?? "");
      input.oninput = () => commit(input.value);
      return this.field(field.label, input);
    }
  }

  private field(label: string, control: HTMLElement): HTMLElement {
    control.id = "vp-hud-field-" + this.propsPanel!.childElementCount;
    return createVpField({ label, control, htmlFor: control.id });
  }

  private renderLayoutTab(panel: HTMLElement, inst: HUDInstanceConfig): void {
    const constraints = (this.tempConfig.hudConstraints ??= {});
    const current: HUDViewportConstraint = constraints[inst.id] ?? {
      horizontal: "free",
      vertical: "free",
      offsetX: 0,
      offsetY: 0,
    };

    const setConstraint = (patch: Partial<HUDViewportConstraint>) => {
      const next: HUDViewportConstraint = { ...(constraints[inst.id] ?? current), ...patch };
      constraints[inst.id] = next;
      const anchors = (this.tempConfig.hudAnchors ??= {});
      if (hasViewportConstraint(next)) {
        delete anchors[inst.id];
        const el = this.previews.get(inst.id)?.instance.element;
        if (el) delete el.dataset.hudParent;
      }
      this.applyPreviewConstraints([inst.id]);
      if (!hasViewportConstraint(next)) {
        this.syncAnchorsFromPreview({ reparentIds: [inst.id] });
      }
      this.applyPreviewAnchors();
      this.renderSidebar();
      this.updateGuides();
      this.emitChange();
    };

    const makeSelectRow = (
      labelText: string,
      value: string,
      options: Array<[string, string]>,
      onChange: (v: string) => void,
    ) => {
      const sel = document.createElement("select");
      sel.className = "vp-select";
      for (const [v, t] of options) {
        const opt = document.createElement("option");
        opt.value = v;
        opt.textContent = t;
        if (v === value) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.onchange = () => onChange(sel.value);
      return this.field(labelText, sel);
    };

    panel.appendChild(
      makeSelectRow(
        "Alineación horizontal",
        current.horizontal ?? "free",
        [["free", "Libre"], ["left", "Izquierda"], ["center", "Centro"], ["right", "Derecha"]],
        (v) => setConstraint({ horizontal: v as HUDViewportConstraint["horizontal"] }),
      ),
    );
    panel.appendChild(
      makeSelectRow(
        "Alineación vertical",
        current.vertical ?? "free",
        [["free", "Libre"], ["top", "Arriba"], ["center", "Centro"], ["bottom", "Abajo"]],
        (v) => setConstraint({ vertical: v as HUDViewportConstraint["vertical"] }),
      ),
    );

    // Anchor parent selector (only elements strictly below inst.id and not descendants)
    const anchors = (this.tempConfig.hudAnchors ??= {});
    const anchor = anchors[inst.id];
    const descendants = new Set(this.getAnchorDescendants([inst.id]));
    const candidates = this.getOrderedIds().filter(
      (id) =>
        id !== inst.id &&
        !descendants.has(id) &&
        this.previews.has(id) &&
        this.isAboveParent(inst.id, id),
    );
    const activeParentId =
      anchor?.parentId && candidates.includes(anchor.parentId) ? anchor.parentId : "";
    panel.appendChild(
      makeSelectRow(
        "Anclar a elemento",
        activeParentId,
        [
          ["", "Sin anclaje (libre)"],
          ...candidates.map((id): [string, string] => [id, this.getInstanceLabel(id)]),
        ],
        (parentId) => {
          if (!parentId) {
            delete anchors[inst.id];
          } else {
            const childEl = this.previews.get(inst.id)?.instance.element;
            const parentEl = this.previews.get(parentId)?.instance.element;
            const pos =
              childEl && parentEl
                ? positionFromRect(childEl.getBoundingClientRect(), parentEl.getBoundingClientRect())
                : { left: "0%", top: "0%" };
            anchors[inst.id] = { parentId, pos };
          }
          this.applyPreviewAnchors();
          this.renderSidebar();
          this.updateGuides();
          this.emitChange();
        },
      ),
    );

    const presetBtn = createVpButton({
      label: "Elegir zona rápida (3×3)", icon: "target", variant: "accent", size: "sm",
    });
    presetBtn.style.width = "100%";
    presetBtn.onclick = () => {
      this.positionSelector.open(
        typeof inst.pos === "string" ? inst.pos : undefined,
        (pos) => {
          inst.pos = pos;
          delete constraints[inst.id];
          delete anchors[inst.id];
          this.renderPreview();
          this.syncAnchorsFromPreview({ reparentIds: [inst.id] });
          this.applyPreviewAnchors();
          this.renderSidebar();
          this.renderPanel();
          this.updateGuides();
          this.emitChange();
        },
      );
    };
    panel.appendChild(presetBtn);
  }

  private getAnchorDescendants(parentIds: string[]): string[] {
    const anchors = this.tempConfig.hudAnchors ?? {};
    const constraints = this.tempConfig.hudConstraints ?? {};
    const out = new Set<string>();
    const visit = (pid: string) => {
      for (const [childId, anchor] of Object.entries(anchors)) {
        if (
          anchor?.parentId !== pid ||
          out.has(childId) ||
          parentIds.includes(childId) ||
          hasViewportConstraint(constraints[childId]) ||
          !this.isAboveParent(childId, pid)
        ) {
          continue;
        }
        out.add(childId);
        visit(childId);
      }
    };
    parentIds.forEach(visit);
    return Array.from(out);
  }

  private keepPreviewInsideViewport(): void {
    const area = this.previewArea;
    if (!area) return;
    const anchors = this.tempConfig.hudAnchors ?? {};
    const orderedIds = sortAnchorIdsBottomUp(
      Array.from(this.previews.keys()),
      anchors,
      (id) => this.getElementZIndex(id),
      this.getOrderedIds(),
    );
    for (const id of orderedIds) {
      const el = this.previews.get(id)?.instance.element;
      if (!el) continue;
      keepElementInsideContainer(el, area);
    }
  }

  private syncGlobalPositionsFromPreview(): void {
    const area = this.previewArea;
    if (!area) return;
    const areaRect = area.getBoundingClientRect();
    for (const [id, rec] of this.previews) {
      const inst = this.getInstance(id);
      if (inst) {
        inst.pos = positionFromContainerRect(rec.instance.element.getBoundingClientRect(), areaRect);
      }
    }
  }

  private syncConstraintOffsetsFromPreview(ids: string[]): void {
    const area = this.previewArea;
    const constraints = this.tempConfig.hudConstraints ?? {};
    if (!area) return;
    for (const id of ids) {
      const c = constraints[id];
      const el = this.previews.get(id)?.instance.element;
      if (!el || !hasViewportConstraint(c)) continue;
      const derived = deriveViewportConstraintOffsets(area, el, c);
      c.offsetX = derived.offsetX;
      c.offsetY = derived.offsetY;
    }
  }

  private syncAnchorsFromPreview(options?: {
    reparentIds?: string[];
    attachFreeOverlaps?: boolean;
  }): void {
    const area = this.previewArea;
    const anchors = (this.tempConfig.hudAnchors ??= {});
    const constraints = this.tempConfig.hudConstraints ?? {};
    if (!area) return;

    const areaRect = area.getBoundingClientRect();
    const renderedIds = Array.from(this.previews.keys());
    const renderedSet = new Set(renderedIds);
    const reparentSet = new Set(options?.reparentIds ?? []);
    const attachFreeOverlaps = Boolean(options?.attachFreeOverlaps);

    for (const id of Object.keys(anchors)) {
      if (!renderedSet.has(id)) continue;
      const anchor = anchors[id];
      if (!anchor?.parentId || !renderedSet.has(anchor.parentId)) {
        delete anchors[id];
      }
    }

    const entries = this.getLayerRectEntries();
    const entryById = new Map(entries.map((e) => [e.id, e]));
    const orderedIds = sortAnchorIdsBottomUp(
      renderedIds,
      anchors,
      (id) => this.getElementZIndex(id),
      this.getOrderedIds(),
    );

    for (const id of orderedIds) {
      const el = this.previews.get(id)?.instance.element;
      if (!el) continue;
      const childRect = entryById.get(id)?.rect ?? el.getBoundingClientRect();

      const inst = this.getInstance(id);
      if (inst) {
        inst.pos = positionFromContainerRect(childRect as DOMRect, areaRect);
      }

      if (hasViewportConstraint(constraints[id])) {
        delete anchors[id];
        delete el.dataset.hudParent;
        continue;
      }

      const existing = anchors[id];
      const existingValid =
        Boolean(existing?.parentId) &&
        renderedSet.has(existing!.parentId!) &&
        this.isAboveParent(id, existing!.parentId!);

      const shouldReparent =
        reparentSet.has(id) ||
        (Boolean(existing?.parentId) && !existingValid) ||
        (!existing?.parentId && attachFreeOverlaps);

      if (shouldReparent) {
        const parentId = this.findAnchorParentForElement(id, entries);
        if (parentId) {
          const parentRect = entryById.get(parentId)?.rect;
          if (parentRect) {
            anchors[id] = {
              parentId,
              pos: positionFromRect(childRect as DOMRect, parentRect as DOMRect),
            };
          }
        } else {
          delete anchors[id];
          delete el.dataset.hudParent;
        }
      } else if (existing?.parentId && existingValid) {
        const parentRect = entryById.get(existing.parentId)?.rect;
        if (parentRect) {
          existing.pos = positionFromRect(childRect as DOMRect, parentRect as DOMRect);
        }
      } else {
        delete el.dataset.hudParent;
      }
    }
  }

  private applyPreviewConstraints(ids?: string[]): void {
    const area = this.previewArea;
    const constraints = this.tempConfig.hudConstraints ?? {};
    if (!area) return;
    for (const id of ids ?? Object.keys(constraints)) {
      const c = constraints[id];
      const el = this.previews.get(id)?.instance.element;
      if (!el || !hasViewportConstraint(c)) continue;
      applyViewportConstraint(el, area, c);
    }
  }

  private applyPreviewAnchors(): void {
    const area = this.previewArea;
    const anchors = this.tempConfig.hudAnchors ?? {};
    const constraints = this.tempConfig.hudConstraints ?? {};
    if (!area) return;

    const renderedIds = Array.from(this.previews.keys());
    for (const id of renderedIds) {
      if (!anchors[id]?.parentId) {
        const el = this.previews.get(id)?.instance.element;
        if (el) delete el.dataset.hudParent;
      }
    }

    const sortedIds = sortAnchorIdsBottomUp(
      renderedIds.filter((id) => Boolean(anchors[id]?.parentId)),
      anchors,
      (id) => this.getElementZIndex(id),
      this.getOrderedIds(),
    );

    for (const id of sortedIds) {
      const anchor = anchors[id];
      const childEl = this.previews.get(id)?.instance.element;
      if (!childEl) continue;

      if (
        hasViewportConstraint(constraints[id]) ||
        !anchor?.parentId ||
        !anchor.pos ||
        !this.isAboveParent(id, anchor.parentId)
      ) {
        delete childEl.dataset.hudParent;
        continue;
      }

      const parentEl = this.previews.get(anchor.parentId)?.instance.element;
      if (!parentEl) {
        delete childEl.dataset.hudParent;
        continue;
      }

      const resolved = resolveAnchoredPosition(area, parentEl, anchor.pos);
      if (!resolved) {
        delete childEl.dataset.hudParent;
        continue;
      }

      childEl.dataset.hudParent = anchor.parentId;
      childEl.style.left = resolved.left;
      childEl.style.top = resolved.top;
      childEl.style.bottom = "auto";
      childEl.style.right = "auto";
      childEl.style.transform = "none";
    }
  }

  private updateGuides(): void {
    const layer = this.guideLayer;
    const area = this.previewArea;
    if (!layer || !area) return;
    layer.replaceChildren();
    if (!this.selectedId) return;

    const areaRect = area.getBoundingClientRect();
    const c = this.tempConfig.hudConstraints?.[this.selectedId];
    if (hasViewportConstraint(c)) {
      const addLine = (x1: number, y1: number, x2: number, y2: number) => {
        const line = document.createElement("div");
        const horiz = y1 === y2;
        line.style.cssText = `
          position: absolute;
          left: ${Math.min(x1, x2)}px; top: ${Math.min(y1, y2)}px;
          width: ${horiz ? Math.abs(x2 - x1) : 1}px;
          height: ${horiz ? 1 : Math.abs(y2 - y1)}px;
          background: var(--vp-accent); opacity: 0.55;
        `;
        layer.appendChild(line);
      };

      if (c.horizontal === "center") addLine(areaRect.width / 2, 0, areaRect.width / 2, areaRect.height);
      if (c.vertical === "center") addLine(0, areaRect.height / 2, areaRect.width, areaRect.height / 2);
    }

    if (this.activeDropTargetId) {
      const targetEl = this.previews.get(this.activeDropTargetId)?.instance.element;
      if (targetEl) {
        const tRect = targetEl.getBoundingClientRect();
        const box = document.createElement("div");
        box.className = "vp-hud-drop-target";
        box.style.left = `${tRect.left - areaRect.left - 3}px`;
        box.style.top = `${tRect.top - areaRect.top - 3}px`;
        box.style.width = `${tRect.width + 6}px`;
        box.style.height = `${tRect.height + 6}px`;
        const tag = document.createElement("span");
        tag.className = "vp-hud-drop-target-label";
        tag.textContent = `Sobre: ${this.getInstanceLabel(this.activeDropTargetId)}`;
        box.appendChild(tag);
        layer.appendChild(box);
      }
    }

    this.renderResizeHandles(layer, areaRect);
  }

  /**
   * Renders interactive edge/corner resize handles over the currently selected
   * HUD element when its `propsSchema` exposes `width` and/or `height`
   * (meters, territory bars, stunt banners, gauges, race widgets, etc.).
   */
  private renderResizeHandles(layer: HTMLDivElement, areaRect: DOMRect): void {
    const id = this.selectedId;
    if (!id) return;
    const inst = this.getInstance(id);
    const rec = this.previews.get(id);
    if (!inst || !rec) return;

    const schema = rec.definition.propsSchema ?? [];
    const widthField = schema.find(
      (f) => (f.key === "width" || f.key === "containerWidth") && f.type === "number",
    );
    const heightField = schema.find(
      (f) => (f.key === "height" || f.key === "containerHeight") && f.type === "number",
    );
    if (!widthField && !heightField) return;
    const widthKey = widthField?.key ?? "width";
    const heightKey = heightField?.key ?? "height";
    const isContainerKey = widthKey === "containerWidth" || heightKey === "containerHeight";

    const el = rec.instance.element;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;

    const left = rect.left - areaRect.left;
    const top = rect.top - areaRect.top;
    const right = left + rect.width;
    const bottom = top + rect.height;

    const handles: Array<{
      dir: "e" | "s" | "se";
      x: number;
      y: number;
      w: number;
      h: number;
      cursor: string;
      title: string;
    }> = [];

    if (widthField) {
      handles.push({
        dir: "e",
        x: right - 5,
        y: top + Math.max(0, rect.height / 2 - 12),
        w: 10,
        h: Math.min(24, Math.max(10, rect.height)),
        cursor: "ew-resize",
        title: "Arrastrar para cambiar ancho",
      });
    }
    if (heightField) {
      handles.push({
        dir: "s",
        x: left + Math.max(0, rect.width / 2 - 12),
        y: bottom - 5,
        w: Math.min(24, Math.max(10, rect.width)),
        h: 10,
        cursor: "ns-resize",
        title: "Arrastrar para cambiar alto",
      });
    }
    if (widthField && heightField) {
      handles.push({
        dir: "se",
        x: right - 6,
        y: bottom - 6,
        w: 12,
        h: 12,
        cursor: "nwse-resize",
        title: "Arrastrar para redimensionar",
      });
    }

    for (const h of handles) {
      const knob = document.createElement("div");
      knob.dataset.vpResize = h.dir;
      knob.title = h.title;
      knob.style.cssText = `
        position: absolute;
        left: ${h.x}px; top: ${h.y}px;
        width: ${h.w}px; height: ${h.h}px;
        background: var(--vp-amber);
        border: 2px solid var(--vp-ink);
        border-radius: 999px;
        box-shadow: 0 2px 0 var(--vp-ink);
        cursor: ${h.cursor};
        pointer-events: auto;
        box-sizing: border-box;
      `;
      knob.onmousedown = (e) => {
        e.preventDefault();
        e.stopPropagation();

        const startX = e.clientX;
        const startY = e.clientY;
        const currentProps = (inst.props ?? {}) as Record<string, unknown>;
        const baseSlotSize = Math.max(
          HOTBAR_MIN_SLOT_SIZE,
          Number(currentProps.slotSize ?? rec.definition.defaultProps?.slotSize ?? 50),
        );
        const hadContainerHeight = currentProps.containerHeight !== undefined;
        const startW = Number(
          currentProps[widthKey] ??
            (!isContainerKey ? inst.size?.width ?? rec.definition.defaultProps?.[widthKey] : undefined) ??
            rect.width,
        );
        const startH = Number(
          currentProps[heightKey] ??
            (!isContainerKey ? inst.size?.height ?? rec.definition.defaultProps?.[heightKey] : undefined) ??
            rect.height,
        );

        const posTransform = typeof el.style.transform === "string" ? el.style.transform : "";
        const centeredX = posTransform.includes("translateX(-50%)") || posTransform.includes("translate(-50%");
        const centeredY = posTransform.includes("translateY(-50%)") || /translate\([^)]*-50%\)/.test(posTransform);
        const scaleX = centeredX ? 2 : 1;
        const scaleY = centeredY ? 2 : 1;

        const minW = widthField?.min ?? 24;
        const maxW = widthField?.max ?? 1400;
        const minH = heightField?.min ?? 6;
        const maxH = heightField?.max ?? 800;

        const onMove = (moveEvent: MouseEvent) => {
          const patch: Record<string, number> = {};
          if (h.dir === "e" || h.dir === "se") {
            const nextW = Math.round(Math.max(minW, Math.min(maxW, startW + (moveEvent.clientX - startX) * scaleX)));
            patch[widthKey] = nextW;
          }
          if (h.dir === "s" || h.dir === "se") {
            const nextH = Math.round(Math.max(minH, Math.min(maxH, startH + (moveEvent.clientY - startY) * scaleY)));
            patch[heightKey] = nextH;
          }

          if (inst.type === "hotbar") {
            const count = Math.max(1, Math.trunc(Number(currentProps.slots ?? rec.definition.defaultProps?.slots ?? 9)));
            const pad = Math.max(0, Number(currentProps.padding ?? rec.definition.defaultProps?.padding ?? 10));
            const cs = typeof getComputedStyle !== "undefined" ? getComputedStyle(el) : null;
            const bx = cs ? (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0) : 0;
            const by = cs ? (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0) : 0;
            const free = Boolean(currentProps.freeLayout);
            const fixedSlotSize = Boolean(currentProps.fixedSlotSize);

            if (free) {
              const layout = computeHotbarGridLayout({
                count,
                requestedSlotSize: baseSlotSize,
                padding: pad,
                containerWidth: patch.containerWidth ?? startW,
                containerHeight: patch.containerHeight ?? startH,
                freeLayout: true,
                borderX: bx,
                borderY: by,
              });
              if (patch.containerWidth !== undefined && layout.width !== undefined) {
                patch.containerWidth = layout.width;
              }
              if (patch.containerHeight !== undefined && layout.height !== undefined) {
                patch.containerHeight = layout.height;
              }
            } else if (fixedSlotSize) {
              // Fixed slot size: wrap/align inside the box and stop at minimum readable bounds for that slot size.
              const useBoth = h.dir !== "e" || hadContainerHeight;
              const layout = computeHotbarGridLayout({
                count,
                requestedSlotSize: baseSlotSize,
                padding: pad,
                containerWidth: patch.containerWidth ?? (useBoth ? startW : undefined),
                containerHeight: useBoth ? patch.containerHeight ?? startH : undefined,
                freeLayout: false,
                borderX: bx,
                borderY: by,
                minSlotSize: baseSlotSize,
                scaleToFit: false,
              });
              if (layout.width !== undefined) patch.containerWidth = layout.width;
              if (useBoth && layout.height !== undefined) patch.containerHeight = layout.height;
            } else if (h.dir === "e" && !hadContainerHeight) {
              // Width-only drag with auto height: wrap smoothly without enlarging slots into a tower.
              const layout = computeHotbarGridLayout({
                count,
                requestedSlotSize: baseSlotSize,
                padding: pad,
                containerWidth: patch.containerWidth,
                freeLayout: false,
                borderX: bx,
                borderY: by,
                scaleToFit: false,
              });
              if (layout.width !== undefined) patch.containerWidth = layout.width;
              patch.slotSize = layout.slotSize;
            } else {
              // Default auto-fit: scale/wrap all slots inside the box and enforce readable minimums.
              const layout = computeHotbarGridLayout({
                count,
                requestedSlotSize: baseSlotSize,
                padding: pad,
                containerWidth: patch.containerWidth ?? startW,
                containerHeight: patch.containerHeight ?? startH,
                freeLayout: false,
                borderX: bx,
                borderY: by,
                scaleToFit: true,
              });
              if (layout.width !== undefined) patch.containerWidth = layout.width;
              if (layout.height !== undefined) patch.containerHeight = layout.height;
              patch.slotSize = layout.slotSize;
            }
          }

          inst.props = { ...(inst.props ?? {}), ...patch };
          if (!isContainerKey) {
            inst.size = {
              width: patch.width ?? inst.size?.width ?? startW,
              height: patch.height ?? inst.size?.height ?? startH,
            };
          }
          rec.instance.configure?.(patch);
          this.applyPreviewConstraints();
          this.applyPreviewAnchors();
          this.updateGuides();
        };

        const onUp = () => {
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          this.syncAnchorsFromPreview({ reparentIds: [id], attachFreeOverlaps: true });
          this.applyPreviewConstraints();
          this.applyPreviewAnchors();
          this.renderSidebar();
          this.renderPanel();
          this.updateGuides();
          this.emitChange();
        };

        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      };
      layer.appendChild(knob);
    }
  }

  private makeWindowDraggable(win: HTMLDivElement): void {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;

    const onMove = (e: MouseEvent) => {
      if (!dragging) return;
      win.style.left = `${Math.max(0, startLeft + e.clientX - startX)}px`;
      win.style.top = `${Math.max(0, startTop + e.clientY - startY)}px`;
      win.style.right = "auto";
    };
    const onUp = () => {
      dragging = false;
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };

    win.addEventListener("mousedown", (e) => {
      if (!(e.target as HTMLElement).closest(".vp-editor-drag")) return;
      const rect = win.getBoundingClientRect();
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      startLeft = rect.left;
      startTop = rect.top;
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });
  }

  private emitChange(): void {
    this.onChange?.(cloneConfig(this.tempConfig));
  }
}
