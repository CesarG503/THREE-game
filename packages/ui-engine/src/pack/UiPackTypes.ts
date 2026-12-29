import type {
  HUDAnchor,
  HUDViewportConstraint,
  PropField,
  UIComponentCategory,
  UIComponentDefinition,
  UIComponentSize,
  UIPosition,
} from "../types/index";

export const UI_PACK_SCHEMA_VERSION = 1 as const;

export interface UiPackTemplate {
  /** Optional display name shown in the HUD editor. */
  label?: string;
  category?: UIComponentCategory;
  /** Declarative HTML/SVG markup using `data-bind-*` attributes (no JS allowed). */
  html: string;
  /** Optional component-specific scoped CSS appended to the pack stylesheet. */
  css?: string;
  defaultProps?: Record<string, unknown>;
  defaultSize?: Partial<UIComponentSize>;
  defaultLayout?: {
    pos?: UIPosition;
    anchor?: HUDAnchor;
    constraint?: HUDViewportConstraint;
  };
  propsSchema?: PropField[];
  previewState?: unknown;
  interactive?: boolean;
  suppressible?: boolean;
  hideMode?: "display" | "visibility";
}

export interface UiPackDocument {
  schemaVersion: typeof UI_PACK_SCHEMA_VERSION;
  id: string;
  name: string;
  description?: string;
  version?: string;
  /** Base theme to inherit missing components/tokens from. Defaults to `"vanilla"`. */
  extends?: string;
  /** CSS custom properties using the canonical `--vp-*` prefix. */
  tokens?: Record<string, string>;
  /** Pack-wide CSS automatically scoped under `[data-ui-theme="<id>"]`. */
  styles?: string;
  /** Named asset map (e.g. `{ counterIcon: "asset_id_or_url" }`). */
  assets?: Record<string, string>;
  /** Default component prop overrides without needing a custom HTML template. */
  componentDefaults?: Record<string, Record<string, unknown>>;
  /** Declarative HTML/SVG templates keyed by semantic type (`"meter"`, `"counter"`, etc.). */
  templates?: Record<string, UiPackTemplate>;
  /** Optional default layout preset applied when selecting this pack. */
  layout?: {
    layerOrder?: string[];
    hudAnchors?: Record<string, HUDAnchor>;
    hudConstraints?: Record<string, HUDViewportConstraint>;
  };
}

export interface UiPackValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export interface UiPackCompileOptions {
  /** Optional resolver mapping asset IDs (e.g. MinIO/S3 IDs) to public URLs. */
  resolveAssetUrl?: (assetRef: string) => string;
  /** Optional base theme used to inherit previewState/propsSchema/defaults. */
  baseTheme?: {
    components: Record<string, UIComponentDefinition<any, any>>;
  };
}
