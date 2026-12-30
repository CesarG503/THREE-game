import {
  applyResponsivePosition,
  applyViewportConstraint,
  hasViewportConstraint,
  isLayerAbove,
  keepElementInsideContainer,
  resolveAnchoredPosition,
  sortAnchorIdsBottomUp,
} from "../layout/HUDResponsiveUtils";
import { DEFAULT_THEME_ID, ThemeResolver } from "../registry/ThemeResolver";
import {
  applyThemeTokens,
  clearThemeTokens,
  injectBaseTokens,
  injectThemeStyles,
} from "../tokens/core";
import type {
  HUDInstanceConfig,
  HUDLayoutConfig,
  UIComponentDefinition,
  UIComponentInstance,
  UIThemePack,
} from "../types/index";
import { releaseHud, resetHud, suppressHud } from "./hudSuppression";

export interface HUDStageOptions {
  id?: string;
  parent?: HTMLElement;
  zIndex?: number;
  mode?: "live" | "preview";
  themeId?: string;
  includeCompatAliases?: boolean;
  onEvent?: (instanceId: string, event: string, payload?: unknown) => void;
}

interface MountedRecord {
  config: HUDInstanceConfig;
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

/**
 * Headless runtime stage that mounts theme-resolved components, enforces
 * `layerOrder`, `hudConstraints`, `hudAnchors` and viewport clamping,
 * and allows swapping `UIThemePack`s at runtime without losing layout state.
 */
export class HUDStage {
  readonly container: HTMLDivElement;
  readonly resolver = new ThemeResolver();

  private readonly mode: "live" | "preview";
  private readonly onEvent?: (instanceId: string, event: string, payload?: unknown) => void;
  private readonly mounted = new Map<string, MountedRecord>();
  private readonly lastStates = new Map<string, unknown>();
  private appliedTokenKeys = new Set<string>();

  private layoutConfig: HUDLayoutConfig = { instances: [] };
  private resizeTimer: number | null = null;
  private layoutFrameId: number | null = null;
  private isDestroyed = false;

  private readonly onViewportChange: () => void;

  constructor(options: HUDStageOptions = {}) {
    injectBaseTokens({ includeCompatAliases: options.includeCompatAliases });

    this.mode = options.mode ?? "live";
    this.onEvent = options.onEvent;

    this.container = document.createElement("div");
    if (options.id) this.container.id = options.id;
    this.container.dataset.uiStage = this.mode;
    const initialTheme = options.themeId ?? DEFAULT_THEME_ID;
    this.container.dataset.uiTheme = initialTheme;
    this.container.dataset.uiThemes = initialTheme;
    this.container.style.cssText = `
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      pointer-events: none;
      z-index: ${options.zIndex ?? 1000};
    `;
    (options.parent ?? document.body).appendChild(this.container);

    this.onViewportChange = () => {
      if (this.isDestroyed) return;
      if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
      this.resizeTimer = window.setTimeout(() => {
        this.resizeTimer = null;
        if (!this.isDestroyed) this.render(this.layoutConfig);
      }, 80);
    };

    if (typeof window !== "undefined") {
      window.addEventListener("resize", this.onViewportChange);
      window.visualViewport?.addEventListener("resize", this.onViewportChange);
      window.visualViewport?.addEventListener("scroll", this.onViewportChange);
    }
  }

  registerTheme(theme: UIThemePack): void {
    this.resolver.registerTheme(theme);
    if (theme.id === this.resolver.getActiveThemeId()) {
      this.applyActiveThemeAppearance();
    }
  }

  setTheme(themeId: string): boolean {
    if (!this.resolver.setActiveTheme(themeId)) return false;
    this.layoutConfig = { ...this.layoutConfig, themeId };
    this.applyActiveThemeAppearance();
    if (this.layoutConfig.instances.length > 0) {
      this.render(this.layoutConfig);
    }
    return true;
  }

  getActiveThemeId(): string {
    return this.resolver.getActiveThemeId();
  }

  registerOverride<TState, TProps extends Record<string, unknown>>(
    type: string,
    definition: UIComponentDefinition<TState, TProps>,
  ): void {
    this.resolver.registerOverride(type, definition);
    if (this.layoutConfig.instances.length > 0) {
      this.render(this.layoutConfig);
    }
  }

  clearOverride(type: string): void {
    this.resolver.clearOverride(type);
    if (this.layoutConfig.instances.length > 0) {
      this.render(this.layoutConfig);
    }
  }

  suppress(reason: string): void {
    suppressHud(reason);
  }

  release(reason: string): void {
    releaseHud(reason);
  }

  resetSuppression(reason: string): void {
    resetHud(reason);
  }

  render(config: HUDLayoutConfig): void {
    if (this.isDestroyed) return;
    this.layoutConfig = config;

    if (config.themeId && this.resolver.getTheme(config.themeId)) {
      this.resolver.setActiveTheme(config.themeId);
    }
    this.applyActiveThemeAppearance();
    this.unmountAll();

    if (config.hidden) return;

    const byId = new Map<string, HUDInstanceConfig>();
    for (const inst of config.instances) {
      if (inst.visible !== false) byId.set(inst.id, inst);
    }

    const orderedIds = this.getResolvedLayerOrder(Array.from(byId.keys()));

    // Reverse DOM insertion so the last entry in layerOrder sits at the bottom.
    for (let i = orderedIds.length - 1; i >= 0; i--) {
      const id = orderedIds[i];
      if (!id) continue;
      const instConfig = byId.get(id);
      if (!instConfig) continue;

      const definition = this.resolver.resolveComponent(instConfig.type);
      if (!definition) continue;

      const sizeProps = stripUndefined(
        instConfig.size
          ? { width: instConfig.size.width, height: instConfig.size.height }
          : undefined,
      );
      const mergedProps = {
        ...definition.defaultProps,
        ...sizeProps,
        ...stripUndefined(instConfig.props),
      };

      const instance = definition.mount({
        instanceId: instConfig.id,
        props: mergedProps,
        container: this.container,
        mode: this.mode,
        emit: (event, payload) => this.onEvent?.(instConfig.id, event, payload),
      });

      const el = instance.element;
      el.dataset.hudId = instConfig.id;
      el.dataset.hudType = instConfig.type;
      if (definition.suppressible !== false) {
        el.dataset.hudSuppressible = "true";
      }
      el.style.position = "absolute";
      el.style.pointerEvents = definition.interactive ? "auto" : "none";

      applyResponsivePosition(el, instConfig.pos ?? definition.defaultLayout?.pos);
      this.container.appendChild(el);
      this.mounted.set(instConfig.id, {
        config: instConfig,
        definition,
        instance,
      });

      if (this.mode === "preview") {
        instance.update(definition.previewState);
      } else if (this.lastStates.has(instConfig.id)) {
        instance.update(this.lastStates.get(instConfig.id));
      }
    }

    this.applyLayoutPass();
    this.scheduleLayoutStabilization();
  }

  updateInstance<TState = unknown>(id: string, state: TState): void {
    this.lastStates.set(id, state);
    const record = this.mounted.get(id);
    if (record) record.instance.update(state);
  }

  configureInstance<TProps extends Record<string, unknown>>(
    id: string,
    props: Partial<TProps>,
  ): void {
    const record = this.mounted.get(id);
    if (record?.instance.configure) {
      record.instance.configure(props);
      this.applyLayoutPass();
    }
  }

  setInstanceVisible(id: string, visible: boolean): void {
    const record = this.mounted.get(id);
    if (!record) return;
    if (record.instance.setVisible) {
      record.instance.setVisible(visible);
    } else {
      record.instance.element.style.visibility = visible ? "visible" : "hidden";
    }
  }

  getElement(id: string): HTMLElement | null {
    return this.mounted.get(id)?.instance.element ?? null;
  }

  getMountedIds(): string[] {
    return Array.from(this.mounted.keys());
  }

  getLayoutConfig(): HUDLayoutConfig {
    return this.layoutConfig;
  }

  applyLayoutPass(): void {
    this.applyLayerOrder();
    this.applyConstraints();
    this.applyAnchors();
    this.keepInsideViewport();
    this.applyConstraints();
    this.applyAnchors();
    this.keepInsideViewport();
  }

  private applyActiveThemeAppearance(): void {
    const activeId = this.resolver.getActiveThemeId();
    const chainIds = this.resolver.getThemeChain(activeId).map((t) => t.id).reverse();
    this.container.dataset.uiTheme = activeId;
    this.container.dataset.uiThemes = chainIds.join(" ");

    for (const styleEntry of this.resolver.resolveStyles(activeId)) {
      injectThemeStyles(styleEntry.id, styleEntry.css);
    }

    clearThemeTokens(this.container, this.appliedTokenKeys);
    const tokens = this.resolver.resolveTokens(activeId);
    applyThemeTokens(this.container, tokens);
    this.appliedTokenKeys = new Set(Object.keys(tokens));
  }

  private getResolvedLayerOrder(presentIds: string[]): string[] {
    const order = [...(this.layoutConfig.layerOrder ?? [])];
    for (const id of presentIds) {
      if (!order.includes(id)) order.push(id);
    }
    return order;
  }

  private getElementZIndex(id: string): number {
    const el = this.getElement(id);
    if (!el) return 0;
    return parseInt(el.style.zIndex || getComputedStyle(el).zIndex || "0", 10) || 0;
  }

  private isAboveParent(childId: string, parentId: string): boolean {
    const child = this.getElement(childId);
    const parent = this.getElement(parentId);
    if (!child || !parent) return false;
    return isLayerAbove(
      childId,
      parentId,
      this.getElementZIndex(childId),
      this.getElementZIndex(parentId),
      this.getResolvedLayerOrder(this.getMountedIds()),
    );
  }

  private applyConstraints(): void {
    const constraints = this.layoutConfig.hudConstraints;
    if (!constraints) return;

    for (const [id, constraint] of Object.entries(constraints)) {
      if (!hasViewportConstraint(constraint)) continue;
      const el = this.getElement(id);
      if (!el) continue;
      applyViewportConstraint(el, this.container, constraint);
      el.dataset.hudConstraint = "viewport";
    }
  }

  private applyAnchors(): void {
    const anchors = this.layoutConfig.hudAnchors;
    const mountedIds = this.getMountedIds();
    const order = this.getResolvedLayerOrder(mountedIds);

    for (const id of mountedIds) {
      if (!anchors?.[id]?.parentId) {
        const el = this.getElement(id);
        if (el) delete el.dataset.hudParent;
      }
    }

    if (!anchors) return;

    const sortedIds = sortAnchorIdsBottomUp(
      mountedIds.filter((id) => Boolean(anchors[id]?.parentId)),
      anchors,
      (id) => this.getElementZIndex(id),
      order,
    );

    for (const id of sortedIds) {
      const anchor = anchors[id];
      const el = this.getElement(id);
      if (!el) continue;

      if (
        hasViewportConstraint(this.layoutConfig.hudConstraints?.[id]) ||
        !anchor?.parentId ||
        !anchor.pos ||
        !this.isAboveParent(id, anchor.parentId)
      ) {
        delete el.dataset.hudParent;
        continue;
      }

      const parentEl = this.getElement(anchor.parentId);
      if (!parentEl) {
        delete el.dataset.hudParent;
        continue;
      }

      const resolved = resolveAnchoredPosition(this.container, parentEl, anchor.pos);
      if (!resolved) {
        delete el.dataset.hudParent;
        continue;
      }

      el.dataset.hudParent = anchor.parentId;
      el.style.left = resolved.left;
      el.style.top = resolved.top;
      el.style.bottom = "auto";
      el.style.right = "auto";
      el.style.transform = "none";
    }
  }

  private keepInsideViewport(): void {
    for (const id of this.getMountedIds()) {
      const el = this.getElement(id);
      if (el) keepElementInsideContainer(el, this.container);
    }
  }

  private applyLayerOrder(): void {
    const order = this.getResolvedLayerOrder(this.getMountedIds());
    const topBase = 100;
    order.forEach((id, index) => {
      const el = this.getElement(id);
      if (el) el.style.zIndex = `${topBase + order.length - index}`;
    });
  }

  private scheduleLayoutStabilization(): void {
    if (this.layoutFrameId !== null) {
      cancelAnimationFrame(this.layoutFrameId);
      this.layoutFrameId = null;
    }

    this.layoutFrameId = requestAnimationFrame(() => {
      this.layoutFrameId = null;
      if (this.isDestroyed) return;
      this.applyLayerOrder();
      this.applyConstraints();
      this.applyAnchors();
      this.keepInsideViewport();
    });
  }

  private unmountAll(): void {
    for (const record of this.mounted.values()) {
      record.instance.destroy();
    }
    this.mounted.clear();
  }

  destroy(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;

    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }
    if (this.layoutFrameId !== null) {
      cancelAnimationFrame(this.layoutFrameId);
      this.layoutFrameId = null;
    }

    if (typeof window !== "undefined") {
      window.removeEventListener("resize", this.onViewportChange);
      window.visualViewport?.removeEventListener("resize", this.onViewportChange);
      window.visualViewport?.removeEventListener("scroll", this.onViewportChange);
    }

    this.unmountAll();
    this.lastStates.clear();
    this.container.remove();
  }
}
