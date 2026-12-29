import {
  HUDLayoutSystem,
  applyResponsivePosition,
  applyViewportConstraint,
  deriveViewportConstraintOffsets,
  hasViewportConstraint,
  positionFromContainerRect,
  positionFromRect,
  resolveAnchoredPosition,
  DEFAULT_THEME_ID,
  ThemeResolver,
  createVpIcon,
  systemThemes,
  applyThemeTokens,
  clearThemeTokens,
  injectBaseTokens,
  injectThemeStyles,
  type HUDInstanceConfig,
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
    if (notify) this.onClose?.();
  }

  save(): void {
    this.syncAnchorsFromPreview();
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
      this.syncAnchorsFromPreview();
      this.updateGuides();
      this.emitChange();
    });
    layout.setDragEndCallback((ids) => {
      this.syncConstraintOffsetsFromPreview(ids);
      this.syncAnchorsFromPreview();
      this.applyPreviewConstraints();
      this.applyPreviewAnchors();
      this.updateGuides();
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
        this.emitChange();
      };

      const label = createVpButton({ label: text, variant: "ghost", size: "xs", title: text });
      label.setAttribute("aria-pressed", String(isSelected));
      row.append(vis, label);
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
        this.renderSidebar();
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
  }

  private buildFieldControl(
    inst: HUDInstanceConfig,
    field: PropField,
    currentProps: Record<string, unknown>,
  ): HTMLElement {
    const commit = (value: unknown) => {
      inst.props = { ...(inst.props ?? {}), [field.key]: value };
      if (field.key === "width" && typeof value === "number") {
        inst.size = { ...(inst.size ?? {}), width: value };
      } else if (field.key === "height" && typeof value === "number") {
        inst.size = { ...(inst.size ?? {}), height: value };
      }
      const preview = this.previews.get(inst.id);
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
    } else if (field.type === "number" || field.type === "range") {
      const input = document.createElement("input");
      input.type = field.type;
      input.className = field.type === "number" ? "vp-input" : "vp-range";
      if (field.min !== undefined) input.min = String(field.min);
      if (field.max !== undefined) input.max = String(field.max);
      if (field.step !== undefined) input.step = String(field.step);
      input.value = String(val ?? 0);
      const syncRange = () => {
        if (input.type !== "range") return;
        const min = field.min ?? 0;
        const span = (field.max ?? 100) - min;
        input.style.setProperty("--vp-range-pct", (span > 0 ? 100 * (input.valueAsNumber - min) / span : 0) + "%");
        input.title = input.value;
      };
      syncRange();
      input.oninput = () => {
        syncRange();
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
      constraints[inst.id] = { ...(constraints[inst.id] ?? current), ...patch };
      this.applyPreviewConstraints([inst.id]);
      this.applyPreviewAnchors();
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

    // Anchor parent selector
    const anchors = (this.tempConfig.hudAnchors ??= {});
    const anchor = anchors[inst.id];
    const candidates = this.getOrderedIds().filter((id) => id !== inst.id);
    panel.appendChild(
      makeSelectRow(
        "Anclar a elemento",
        anchor?.parentId ?? "",
        [["", "Sin anclaje"], ...candidates.map((id): [string, string] => [id, id])],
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
          this.renderPreview();
          this.renderPanel();
          this.emitChange();
        },
      );
    };
    panel.appendChild(presetBtn);
  }

  private getAnchorDescendants(parentIds: string[]): string[] {
    const anchors = this.tempConfig.hudAnchors ?? {};
    const out = new Set<string>();
    const visit = (pid: string) => {
      for (const [childId, anchor] of Object.entries(anchors)) {
        if (anchor?.parentId === pid && !out.has(childId)) {
          out.add(childId);
          visit(childId);
        }
      }
    };
    parentIds.forEach(visit);
    return Array.from(out);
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

  private syncAnchorsFromPreview(): void {
    const area = this.previewArea;
    const anchors = this.tempConfig.hudAnchors ?? {};
    if (!area) return;
    const areaRect = area.getBoundingClientRect();
    for (const [id, rec] of this.previews) {
      const inst = this.getInstance(id);
      if (inst) {
        inst.pos = positionFromContainerRect(rec.instance.element.getBoundingClientRect(), areaRect);
      }
      const anchor = anchors[id];
      if (!anchor?.parentId) continue;
      const parentEl = this.previews.get(anchor.parentId)?.instance.element;
      if (!parentEl) continue;
      anchor.pos = positionFromRect(
        rec.instance.element.getBoundingClientRect(),
        parentEl.getBoundingClientRect(),
      );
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
    if (!area) return;
    for (const [id, anchor] of Object.entries(anchors)) {
      if (!anchor?.parentId || !anchor.pos) continue;
      if (hasViewportConstraint(this.tempConfig.hudConstraints?.[id])) continue;
      const childEl = this.previews.get(id)?.instance.element;
      const parentEl = this.previews.get(anchor.parentId)?.instance.element;
      if (!childEl || !parentEl) continue;
      const resolved = resolveAnchoredPosition(area, parentEl, anchor.pos);
      if (!resolved) continue;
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
    const widthField = schema.find((f) => f.key === "width" && f.type === "number");
    const heightField = schema.find((f) => f.key === "height" && f.type === "number");
    if (!widthField && !heightField) return;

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
        const startW = Number(
          currentProps.width ?? inst.size?.width ?? rec.definition.defaultProps?.width ?? rect.width,
        );
        const startH = Number(
          currentProps.height ?? inst.size?.height ?? rec.definition.defaultProps?.height ?? rect.height,
        );

        const posTransform = typeof el.style.transform === "string" ? el.style.transform : "";
        const centeredX = posTransform.includes("translateX(-50%)") || posTransform.includes("translate(-50%");
        const centeredY = posTransform.includes("translateY(-50%)") || /translate\([^)]*-50%\)/.test(posTransform);
        const scaleX = centeredX ? 2 : 1;
        const scaleY = centeredY ? 2 : 1;

        const minW = widthField?.min ?? 24;
        const maxW = widthField?.max ?? 1200;
        const minH = heightField?.min ?? 6;
        const maxH = heightField?.max ?? 600;

        const onMove = (moveEvent: MouseEvent) => {
          const patch: Record<string, number> = {};
          if (h.dir === "e" || h.dir === "se") {
            const nextW = Math.round(Math.max(minW, Math.min(maxW, startW + (moveEvent.clientX - startX) * scaleX)));
            patch.width = nextW;
          }
          if (h.dir === "s" || h.dir === "se") {
            const nextH = Math.round(Math.max(minH, Math.min(maxH, startH + (moveEvent.clientY - startY) * scaleY)));
            patch.height = nextH;
          }

          inst.props = { ...(inst.props ?? {}), ...patch };
          inst.size = {
            width: patch.width ?? inst.size?.width ?? startW,
            height: patch.height ?? inst.size?.height ?? startH,
          };
          rec.instance.configure?.(patch);
          this.applyPreviewConstraints();
          this.applyPreviewAnchors();
          this.updateGuides();
        };

        const onUp = () => {
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          this.renderPanel();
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
