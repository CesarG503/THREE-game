import {
  evaluateBindCondition,
  formatBoundStyleValue,
  readBindPath as readPath,
} from "./bindExpr";
import { defineVisualComponent } from "../primitives/defineVisualComponent";
import type { UIComponentDefinition, UIThemePack } from "../types/index";
import { isSafeUrl, sanitizeAndScopeCss, sanitizeTemplateHtml } from "./sanitize";
import type {
  UiPackCompileOptions,
  UiPackDocument,
  UiPackTemplate,
} from "./UiPackTypes";
import { validateUiPack } from "./validateUiPack";

export { evaluateBindCondition };

function buildBindingScope(
  state: unknown,
  props: Record<string, unknown>,
  assets: Record<string, string>,
): Record<string, unknown> {
  const stateObj =
    state && typeof state === "object" && !Array.isArray(state)
      ? (state as Record<string, unknown>)
      : {};
  const scope: Record<string, unknown> = {
    ...props,
    ...stateObj,
    props,
    state: stateObj,
    assets,
  };

  const current = Number(stateObj.current);
  const max = Number(stateObj.max);
  if (Number.isFinite(current) && Number.isFinite(max) && max > 0) {
    const ratio = Math.max(0, Math.min(1, current / max));
    scope.ratio ??= ratio;
    scope.pct ??= ratio * 100;
    scope.rounded ??= Math.round(current);
    scope.formatted ??= `${Math.round(current)} / ${max}`;
  }

  return scope;
}

const ALLOWED_STYLE_PROPERTIES = new Set([
  "width",
  "height",
  "color",
  "background",
  "background-color",
  "border-color",
  "opacity",
  "transform",
]);

function applyDeclarativeBindings(
  root: HTMLElement,
  scope: Record<string, unknown>,
  mode: "live" | "preview",
  prevPulseValues: Map<Element, unknown>,
): void {
  const nodes = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))];

  for (const node of nodes) {
    const textKey = node.getAttribute("data-bind-text");
    if (textKey) {
      const val = readPath(scope, textKey);
      node.textContent = val === undefined || val === null ? "" : String(val);
    }

    const srcKey = node.getAttribute("data-bind-src");
    if (srcKey && node instanceof HTMLImageElement) {
      const val = readPath(scope, srcKey);
      if (typeof val === "string" && isSafeUrl(val)) {
        if (node.getAttribute("src") !== val) node.src = val;
      }
    }

    const altKey = node.getAttribute("data-bind-alt");
    if (altKey) {
      const val = readPath(scope, altKey);
      node.setAttribute("alt", val === undefined || val === null ? "" : String(val));
    }

    const visKey = node.getAttribute("data-bind-visible");
    if (visKey) {
      const visible = evaluateBindCondition(scope, visKey);
      node.style.display = visible ? "" : "none";
    }

    const styleSpec = node.getAttribute("data-bind-style");
    if (styleSpec) {
      for (const pair of styleSpec.split(";")) {
        const parts = pair.split(":").map((part) => part.trim());
        const prop = parts[0] ?? "";
        const key = parts[1] ?? "";
        const unit = parts[2] ?? "";
        if (!prop || !key) continue;
        if (!prop.startsWith("--") && !ALLOWED_STYLE_PROPERTIES.has(prop)) continue;
        const formatted = formatBoundStyleValue(readPath(scope, key), unit);
        if (formatted) {
          node.style.setProperty(prop, formatted);
        }
      }
    }

    const classSpec = node.getAttribute("data-bind-class");
    if (classSpec) {
      for (const pair of classSpec.split(";")) {
        const idx = pair.indexOf(":");
        if (idx === -1) continue;
        const cls = pair.slice(0, idx).trim();
        const cond = pair.slice(idx + 1).trim();
        if (!cls || !cond) continue;
        node.classList.toggle(cls, evaluateBindCondition(scope, cond));
      }
    }

    const pulseKey = node.getAttribute("data-bind-pulse");
    if (pulseKey) {
      const val = readPath(scope, pulseKey);
      const prev = prevPulseValues.get(node);
      if (prev !== undefined && prev !== val && mode === "live") {
        node.classList.remove("is-pulse");
        void node.offsetWidth;
        node.classList.add("is-pulse");
      }
      prevPulseValues.set(node, val);
    }
  }
}

function compileTemplate(
  type: string,
  template: UiPackTemplate,
  resolvedAssets: Record<string, string>,
  baseDef?: NonNullable<UiPackCompileOptions["baseTheme"]>["components"][string],
  propOverrides?: Record<string, unknown>,
): UIComponentDefinition<unknown, Record<string, unknown>> {
  const safeHtml = sanitizeTemplateHtml(template.html);
  const pulseMemory = new WeakMap<HTMLElement, Map<Element, unknown>>();

  return defineVisualComponent<unknown, Record<string, unknown>>({
    type,
    label: template.label ?? baseDef?.label ?? type,
    category: template.category ?? baseDef?.category ?? "core",
    className: "vp-pack-widget",
    template: safeHtml,
    defaultProps: {
      ...(baseDef?.defaultProps ?? {}),
      ...(template.defaultProps ?? {}),
      ...(propOverrides ?? {}),
    },
    defaultSize:
      template.defaultSize?.width && template.defaultSize?.height
        ? { width: template.defaultSize.width, height: template.defaultSize.height }
        : baseDef?.defaultSize,
    defaultLayout: template.defaultLayout ?? baseDef?.defaultLayout,
    previewState: template.previewState ?? baseDef?.previewState ?? {},
    propsSchema: template.propsSchema ?? baseDef?.propsSchema,
    interactive: template.interactive ?? baseDef?.interactive,
    suppressible: template.suppressible ?? baseDef?.suppressible,
    hideMode: template.hideMode ?? "display",
    setup({ el }) {
      pulseMemory.set(el, new Map());
    },
    render({ el, state, props, mode }) {
      const prev = pulseMemory.get(el) ?? new Map<Element, unknown>();
      pulseMemory.set(el, prev);
      const scope = buildBindingScope(state, props, resolvedAssets);
      applyDeclarativeBindings(el, scope, mode, prev);
    },
  });
}

/**
 * Compiles a validated, data-only `UiPackDocument` (JSON + HTML + CSS) into a
 * runnable `UIThemePack` compatible with `ThemeResolver`, `HUDStage` and `HUDConfigEditor`.
 * Executes zero creator JavaScript.
 */
export function compileUiPackToTheme(
  pack: UiPackDocument,
  options: UiPackCompileOptions = {},
): UIThemePack {
  const validation = validateUiPack(pack);
  if (!validation.ok) {
    throw new Error(`[UiPack] Invalid pack "${pack?.id}": ${validation.errors.join(" ")}`);
  }

  const resolveAsset = options.resolveAssetUrl ?? ((ref: string) => ref);
  const resolvedAssets: Record<string, string> = {};
  for (const [name, ref] of Object.entries(pack.assets ?? {})) {
    const resolved = resolveAsset(ref);
    if (isSafeUrl(resolved)) resolvedAssets[name] = resolved;
  }

  const cssChunks: string[] = [];
  if (pack.styles) cssChunks.push(sanitizeAndScopeCss(pack.styles, pack.id));

  const components: Record<string, UIComponentDefinition<any, any>> = {};
  for (const [type, tpl] of Object.entries(pack.templates ?? {})) {
    if (tpl.css) cssChunks.push(sanitizeAndScopeCss(tpl.css, pack.id));
    components[type] = compileTemplate(
      type,
      tpl,
      resolvedAssets,
      options.baseTheme?.components[type],
      pack.componentDefaults?.[type],
    );
  }

  // Apply componentDefaults even for components inherited from base theme
  for (const [type, overrides] of Object.entries(pack.componentDefaults ?? {})) {
    if (components[type]) continue;
    const base = options.baseTheme?.components[type];
    if (!base) continue;
    components[type] = {
      ...base,
      defaultProps: { ...base.defaultProps, ...overrides },
    };
  }

  return {
    id: pack.id,
    label: pack.name,
    extends: pack.extends ?? "vanilla",
    tokens: pack.tokens ? { ...pack.tokens } : undefined,
    styles: cssChunks.filter(Boolean).join("\n\n") || undefined,
    components,
  };
}
