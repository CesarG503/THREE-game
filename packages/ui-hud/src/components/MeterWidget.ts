import { defineVisualComponent } from "@viper/ui-engine/core";

export type MeterVariant = "bar" | "hearts" | "circle" | "simple";

export interface MeterState {
  current: number;
  max: number;
  label?: string;
}

export interface MeterProps extends Record<string, unknown> {
  variant: MeterVariant;
  orientation: "horizontal" | "vertical";
  width: number;
  height: number;
  showText: boolean;
  colorStart: string;
  colorEnd: string;
  textMode: "ratio" | "round" | "floor";
  heartCount: number;
}

const TEMPLATES: Record<MeterVariant, string> = {
  bar: `<div class="vp-meter-track"><div class="vp-meter-fill"></div><div class="vp-meter-text" data-ref="text"></div></div>`,
  circle: `
    <svg class="vp-meter-circle" viewBox="0 0 100 100" aria-hidden="true">
      <circle class="vp-meter-circle-bg" cx="50" cy="50" r="40" />
      <circle class="vp-meter-circle-fill" cx="50" cy="50" r="40" />
    </svg>
  `,
  hearts: `<span class="vp-meter-hearts" data-ref="text"></span>`,
  simple: `<span class="vp-meter-simple" data-ref="text"></span>`,
};

export const meterDefinition = defineVisualComponent<MeterState, MeterProps>({
  type: "meter",
  label: "Medidor (Barra / Círculo / Corazones)",
  category: "core",
  className: "vp-meter",
  hideMode: "display",
  defaultProps: {
    variant: "bar",
    orientation: "horizontal",
    width: 260,
    height: 20,
    showText: true,
    colorStart: "var(--vp-danger, #ff5c72)",
    colorEnd: "#ff9b70",
    textMode: "ratio",
    heartCount: 5,
  },
  defaultSize: { width: 260, height: 20 },
  previewState: { current: 74, max: 100 },
  propsSchema: [
    {
      key: "variant",
      label: "Estilo",
      type: "select",
      group: "style",
      options: [
        { value: "bar", label: "Barra" },
        { value: "circle", label: "Círculo" },
        { value: "hearts", label: "Corazones" },
        { value: "simple", label: "Número" },
      ],
    },
    {
      key: "orientation",
      label: "Orientación",
      type: "select",
      group: "layout",
      options: [
        { value: "horizontal", label: "Horizontal" },
        { value: "vertical", label: "Vertical" },
      ],
      visibleWhen: (p) => p.variant === "bar",
    },
    { key: "width", label: "Ancho", type: "number", min: 2, max: 900, group: "layout" },
    { key: "height", label: "Alto", type: "number", min: 2, max: 400, group: "layout" },
    { key: "showText", label: "Mostrar texto", type: "boolean", group: "style" },
    { key: "colorStart", label: "Color inicial", type: "color", group: "style" },
    { key: "colorEnd", label: "Color final", type: "color", group: "style" },
  ],
  render({ el, state, props }) {
    if (el.dataset.variant !== props.variant) {
      el.dataset.variant = props.variant;
      el.innerHTML = TEMPLATES[props.variant];
    }

    el.className =
      props.orientation === "vertical" ? "vp-meter vp-meter--vertical" : "vp-meter";

    const max = state.max > 0 ? state.max : 1;
    const current = Number.isFinite(state.current) ? state.current : 0;
    const ratio = Math.max(0, Math.min(1, current / max));

    el.style.setProperty("--vp-meter-w", `${props.width}px`);
    el.style.setProperty("--vp-meter-h", `${props.height}px`);
    el.style.setProperty("--vp-color-start", props.colorStart);
    el.style.setProperty("--vp-color-end", props.colorEnd);
    el.style.setProperty("--vp-ratio", String(ratio));
    el.style.setProperty("--vp-pct", String(ratio * 100));

    const text = el.querySelector<HTMLElement>('[data-ref="text"]');
    if (!text) return;

    if (props.variant === "bar") {
      text.style.display = props.showText ? "flex" : "none";
      text.textContent =
        props.textMode === "ratio"
          ? `${current > 0 ? Math.max(1, Math.round(current)) : 0} / ${max}`
          : props.textMode === "floor"
            ? String(Math.floor(current))
            : String(Math.round(current));
    } else if (props.variant === "hearts") {
      const total = Math.max(1, props.heartCount);
      const filled = Math.ceil(ratio * total);
      text.textContent = "❤".repeat(filled) + "♡".repeat(Math.max(0, total - filled));
    } else if (props.variant === "simple") {
      text.textContent = String(Math.round(current));
    }
  },
});
