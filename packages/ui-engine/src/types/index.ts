export type UIPresetPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "middle-left"
  | "center"
  | "middle-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export interface UIPositionObject {
  top?: string;
  left?: string;
  bottom?: string;
  right?: string;
  transform?: string;
}

export type UIPosition = UIPresetPosition | UIPositionObject;

export interface HUDAnchor {
  parentId?: string | null;
  pos?: UIPositionObject;
}

export type HUDConstraintHorizontal = "free" | "left" | "center" | "right";
export type HUDConstraintVertical = "free" | "top" | "center" | "bottom";

export interface HUDViewportConstraint {
  horizontal?: HUDConstraintHorizontal;
  vertical?: HUDConstraintVertical;
  offsetX?: number;
  offsetY?: number;
}

export type PropFieldType =
  | "boolean"
  | "number"
  | "string"
  | "color"
  | "select"
  | "range";

export interface PropFieldOption {
  value: string;
  label: string;
}

export interface PropField {
  key: string;
  label: string;
  type: PropFieldType;
  min?: number;
  max?: number;
  step?: number;
  options?: PropFieldOption[];
  group?: "style" | "layout" | "behavior";
  visibleWhen?: (props: Record<string, unknown>) => boolean;
}

export type UIComponentCategory =
  | "core"
  | "vehicle"
  | "race"
  | "territory"
  | "world"
  | "controls";

export interface UIComponentInstance<
  TState = unknown,
  TProps extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly element: HTMLElement;
  update(state: TState): void;
  configure?(props: Partial<TProps>): void;
  setVisible?(visible: boolean): void;
  destroy(): void;
}

export interface MountContext<
  TProps extends Record<string, unknown> = Record<string, unknown>,
> {
  instanceId: string;
  props: TProps;
  container: HTMLElement;
  mode: "live" | "preview";
  emit?: (event: string, payload?: unknown) => void;
}

export interface UIComponentSize {
  width: number;
  height: number;
}

export interface UIComponentDefaultLayout {
  pos?: UIPosition;
  anchor?: HUDAnchor;
  constraint?: HUDViewportConstraint;
}

export interface UIComponentDefinition<
  TState = unknown,
  TProps extends Record<string, unknown> = Record<string, unknown>,
> {
  type: string;
  label: string;
  category: UIComponentCategory;
  defaultProps: TProps;
  defaultSize?: UIComponentSize;
  defaultLayout?: UIComponentDefaultLayout;
  previewState: TState;
  propsSchema?: PropField[];
  /** Defaults to true: element gets data-hud-suppressible="true". */
  suppressible?: boolean;
  /** Defaults to false: container receives pointer-events: auto when true. */
  interactive?: boolean;
  mount(ctx: MountContext<TProps>): UIComponentInstance<TState, TProps>;
}

export interface UIThemePack {
  id: string;
  label: string;
  /** Theme id to inherit missing components/tokens from. Defaults to "vanilla". */
  extends?: string;
  /** CSS custom properties (canonical prefix: --vp-*). */
  tokens?: Record<string, string>;
  /** CSS scoped under [data-ui-theme="<id>"]. */
  styles?: string;
  components: Record<string, UIComponentDefinition<any, any>>;
}

export interface HUDInstanceConfig {
  id: string;
  type: string;
  label?: string;
  visible?: boolean;
  pos?: UIPosition;
  size?: Partial<UIComponentSize>;
  props?: Record<string, unknown>;
}

export interface HUDLayoutConfig {
  themeId?: string;
  hidden?: boolean;
  layerOrder?: string[];
  hudAnchors?: Record<string, HUDAnchor>;
  hudConstraints?: Record<string, HUDViewportConstraint>;
  instances: HUDInstanceConfig[];
}

export interface ScreenPoint2D {
  x: number;
  y: number;
  visible: boolean;
}

export type WorldProjector<TWorldPos = { x: number; y: number; z: number }> = (
  worldPos: TWorldPos,
) => ScreenPoint2D;
