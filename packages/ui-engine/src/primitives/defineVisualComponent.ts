import type {
  MountContext,
  UIComponentCategory,
  UIComponentDefaultLayout,
  UIComponentDefinition,
  UIComponentInstance,
  UIComponentSize,
  PropField,
} from "../types/index";

export interface VisualRenderContext<
  TState,
  TProps extends Record<string, unknown>,
> {
  el: HTMLElement;
  state: TState;
  props: TProps;
  mode: "live" | "preview";
  emit?: (event: string, payload?: unknown) => void;
  /** Queries a child element once mounted; returns null if absent. */
  ref<T extends Element = HTMLElement>(name: string): T | null;
  /** Re-triggers a CSS animation class cleanly without setTimeout. */
  pulse(className?: string): void;
}

export interface VisualComponentSpec<
  TState,
  TProps extends Record<string, unknown> = Record<string, unknown>,
> {
  type: string;
  label: string;
  category: UIComponentCategory;
  tag?: keyof HTMLElementTagNameMap;
  className?: string;
  template?: string;
  defaultProps: TProps;
  defaultSize?: UIComponentSize;
  defaultLayout?: UIComponentDefaultLayout;
  /** Sample data rendered in editor preview mode (never shown in live mode unless `initialState` matches it). */
  previewState: TState;
  /** Optional initial state rendered on mount in `live` mode. If omitted, live render waits for the first `update()`. */
  initialState?: TState;
  propsSchema?: PropField[];
  suppressible?: boolean;
  interactive?: boolean;
  /** Visibility mode for `setVisible()`. Defaults to `"visibility"`. */
  hideMode?: "display" | "visibility";
  /** Optional one-time setup after element creation (listeners, SVG setup, etc.). */
  setup?(ctx: {
    el: HTMLElement;
    props: TProps;
    mode: "live" | "preview";
    emit?: (event: string, payload?: unknown) => void;
    ref<T extends Element = HTMLElement>(name: string): T | null;
  }): (() => void) | void;
  /** Declarative render: maps current `state` and `props` onto `el`. */
  render(ctx: VisualRenderContext<TState, TProps>): void;
}

/**
 * Helper to author visual HUD/UI components with minimal boilerplate.
 * Keeps components focused on HTML template + CSS classes + `state -> DOM`
 * while handling props merging, re-renders on `configure()`, visibility,
 * CSS animation pulsing, and `destroy()` cleanup automatically.
 */
export function defineVisualComponent<
  TState,
  TProps extends Record<string, unknown> = Record<string, unknown>,
>(spec: VisualComponentSpec<TState, TProps>): UIComponentDefinition<TState, TProps> {
  const mount = (
    mountCtx: MountContext<TProps>,
  ): UIComponentInstance<TState, TProps> => {
    const el = document.createElement(spec.tag ?? "div");
    if (spec.className) el.className = spec.className;
    if (spec.template) el.innerHTML = spec.template;

    let props: TProps = { ...spec.defaultProps, ...mountCtx.props };
    let hasState = mountCtx.mode === "preview" || spec.initialState !== undefined;
    let state: TState =
      mountCtx.mode === "preview"
        ? spec.previewState
        : (spec.initialState as TState);
    const refCache = new Map<string, Element | null>();

    const ref = <T extends Element = HTMLElement>(name: string): T | null => {
      if (!refCache.has(name)) {
        refCache.set(name, el.querySelector(`[data-ref="${name}"]`));
      }
      return (refCache.get(name) as T | null) ?? null;
    };

    const pulse = (className = "is-pulse") => {
      el.classList.remove(className);
      // Force reflow so the same CSS @keyframes animation can replay cleanly.
      void el.offsetWidth;
      el.classList.add(className);
    };

    const cleanup = spec.setup?.({
      el,
      props,
      mode: mountCtx.mode,
      emit: mountCtx.emit,
      ref,
    });

    const invokeRender = () => {
      if (!hasState) return;
      spec.render({
        el,
        state,
        props,
        mode: mountCtx.mode,
        emit: mountCtx.emit,
        ref,
        pulse,
      });
    };

    if (hasState) invokeRender();

    return {
      element: el,
      update(nextState) {
        hasState = true;
        state = nextState;
        invokeRender();
      },
      configure(patch) {
        props = { ...props, ...patch };
        refCache.clear();
        invokeRender();
      },
      setVisible(visible) {
        if (spec.hideMode === "display") {
          el.style.display = visible ? "" : "none";
        } else {
          el.style.visibility = visible ? "visible" : "hidden";
        }
      },
      destroy() {
        if (typeof cleanup === "function") cleanup();
        refCache.clear();
        el.remove();
      },
    };
  };

  return {
    type: spec.type,
    label: spec.label,
    category: spec.category,
    defaultProps: spec.defaultProps,
    defaultSize: spec.defaultSize,
    defaultLayout: spec.defaultLayout,
    previewState: spec.previewState,
    propsSchema: spec.propsSchema,
    suppressible: spec.suppressible,
    interactive: spec.interactive,
    mount,
  };
}
