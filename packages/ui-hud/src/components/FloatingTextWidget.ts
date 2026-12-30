import { defineVisualComponent } from "@viper/ui-engine/core";

export interface FloatingTextEvent {
  text: string | number;
  screenX: number;
  screenY: number;
  color?: string;
  duration?: number;
}

export interface FloatingTextProps extends Record<string, unknown> {
  fontSize: number;
  defaultColor: string;
}

/**
 * Pure CSS screen-space floating text widget (cleans up on `animationend`, zero timers).
 */
export const floatingTextDefinition = defineVisualComponent<
  FloatingTextEvent | null,
  FloatingTextProps
>({
  type: "overlay.floatingText",
  label: "Texto Flotante",
  category: "world",
  className: "vp-floating-root",
  defaultProps: { fontSize: 32, defaultColor: "var(--vp-danger, #ff415d)" },
  previewState: null,
  render({ el, state, props }) {
    if (!state) return;
    const node = document.createElement("div");
    node.className = "vp-floating-item";
    node.textContent = String(state.text);
    node.style.left = `${state.screenX}px`;
    node.style.top = `${state.screenY}px`;
    node.style.color = state.color ?? props.defaultColor;
    node.style.fontSize = `${props.fontSize}px`;
    if (state.duration) node.style.animationDuration = `${state.duration}s`;
    node.addEventListener("animationend", () => node.remove(), { once: true });
    el.appendChild(node);
  },
});
