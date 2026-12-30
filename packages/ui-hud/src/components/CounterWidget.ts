import { defineVisualComponent } from "@viper/ui-engine/core";

export interface CounterState {
  label?: string;
  iconUrl: string;
  count: number;
}

export interface CounterProps extends Record<string, unknown> {
  color: string;
  showLabel: boolean;
}

const lastCounts = new WeakMap<HTMLElement, number>();

export const counterDefinition = defineVisualComponent<CounterState, CounterProps>({
  type: "counter",
  label: "Contador de Recurso",
  category: "core",
  className: "vp-counter",
  hideMode: "display",
  template: `
    <img class="vp-counter-icon" data-ref="icon" alt="" />
    <span data-ref="label"></span>
    <span data-ref="value"></span>
  `,
  defaultProps: { color: "#ff4500", showLabel: false },
  defaultLayout: { pos: "top-center" },
  previewState: { label: "Fuego", iconUrl: "/assets/textures/fuego.png", count: 42 },
  propsSchema: [
    { key: "color", label: "Color", type: "color", group: "style" },
    { key: "showLabel", label: "Mostrar etiqueta", type: "boolean", group: "style" },
  ],
  render({ el, state, props, mode, ref, pulse }) {
    el.style.setProperty("--vp-counter-color", props.color);

    const icon = ref<HTMLImageElement>("icon");
    if (icon && state.iconUrl && icon.src !== state.iconUrl) icon.src = state.iconUrl;

    const label = ref("label");
    if (label) {
      label.textContent = state.label ? `${state.label}:` : "";
      label.style.display = props.showLabel ? "" : "none";
    }

    const value = ref("value");
    if (value) value.textContent = String(state.count);

    const prev = lastCounts.get(el);
    if (prev !== undefined && prev !== state.count && mode === "live") {
      pulse();
    }
    lastCounts.set(el, state.count);
  },
});
