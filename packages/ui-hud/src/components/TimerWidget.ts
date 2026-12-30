import { defineVisualComponent } from "@viper/ui-engine/core";

export type TimerVariant = "style1" | "style2" | "style3";

export interface TimerState {
  seconds: number;
  active: boolean;
}

export interface TimerProps extends Record<string, unknown> {
  variant: TimerVariant;
}

function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.ceil(safe % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (h > 0 ? `${pad(h)}:` : "") + `${pad(m)}:${pad(s)}`;
}

export const timerDefinition = defineVisualComponent<TimerState, TimerProps>({
  type: "timer",
  label: "Temporizador",
  category: "core",
  className: "vp-timer",
  hideMode: "display",
  defaultProps: { variant: "style1" },
  defaultLayout: { pos: "top-center" },
  initialState: { seconds: 0, active: false },
  previewState: { seconds: 125, active: true },
  propsSchema: [
    {
      key: "variant",
      label: "Estilo",
      type: "select",
      group: "style",
      options: [
        { value: "style1", label: "Neón Digital" },
        { value: "style2", label: "Minimalista" },
        { value: "style3", label: "Deportivo" },
      ],
    },
  ],
  render({ el, state, props }) {
    el.className = `vp-timer vp-timer--${props.variant}`;
    el.textContent = formatTime(state.seconds);
    el.style.display = state.active ? "flex" : "none";
  },
});
