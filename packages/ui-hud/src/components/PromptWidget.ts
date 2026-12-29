import { defineVisualComponent } from "@viper/ui-engine/core";

export type PromptVariant = "pill" | "circle" | "progress";

export interface PromptState {
  visible: boolean;
  screenX?: number;
  screenY?: number;
  key?: string;
  label?: string;
  /** 0..1 progress for circle or horizontal bar prompts. */
  progress?: number;
}

export interface PromptProps extends Record<string, unknown> {
  variant: PromptVariant;
  accentColor: string;
}

const TEMPLATES: Record<PromptVariant, string> = {
  pill: `<span class="vp-prompt-key" data-ref="key"></span><span data-ref="label"></span>`,
  circle: `
    <div class="vp-prompt-ring">
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle class="vp-prompt-ring-bg" cx="30" cy="30" r="26" />
        <circle class="vp-prompt-ring-fill" cx="30" cy="30" r="26" />
      </svg>
      <span class="vp-prompt-ring-key" data-ref="key"></span>
    </div>
    <div class="vp-prompt-caption" data-ref="label"></div>
  `,
  progress: `
    <div class="vp-prompt-caption" data-ref="label"></div>
    <div class="vp-prompt-bar-track"><div class="vp-prompt-bar-fill"></div></div>
  `,
};

export const promptDefinition = defineVisualComponent<PromptState, PromptProps>({
  type: "prompt.world",
  label: "Prompt de Interacción",
  category: "world",
  className: "vp-prompt",
  hideMode: "display",
  defaultProps: { variant: "pill", accentColor: "var(--vp-accent, #33d6ff)" },
  defaultLayout: { pos: "center" },
  initialState: { visible: false },
  previewState: { visible: true, key: "F", label: "Interactuar", progress: 0.6 },
  propsSchema: [
    {
      key: "variant",
      label: "Estilo",
      type: "select",
      group: "style",
      options: [
        { value: "pill", label: "Etiqueta" },
        { value: "circle", label: "Círculo de progreso" },
        { value: "progress", label: "Barra de carga" },
      ],
    },
    { key: "accentColor", label: "Acento", type: "color", group: "style" },
  ],
  render({ el, state, props }) {
    if (el.dataset.variant !== props.variant) {
      el.dataset.variant = props.variant;
      el.className = `vp-prompt vp-prompt--${props.variant}`;
      el.innerHTML = TEMPLATES[props.variant];
    }

    el.style.display = state.visible ? "flex" : "none";
    if (!state.visible) return;

    const progress = Math.max(0, Math.min(1, state.progress ?? 0));
    el.style.setProperty("--vp-prompt-accent", props.accentColor);
    el.style.setProperty("--vp-progress", String(progress));

    if (state.screenX !== undefined) el.style.left = `${state.screenX}px`;
    if (state.screenY !== undefined) el.style.top = `${state.screenY}px`;

    const key = el.querySelector('[data-ref="key"]');
    if (key && state.key !== undefined) key.textContent = state.key;

    const label = el.querySelector('[data-ref="label"]');
    if (label && state.label !== undefined) label.textContent = state.label;
  },
});
