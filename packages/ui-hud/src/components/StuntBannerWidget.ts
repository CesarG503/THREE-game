import { createVpIcon, defineVisualComponent, isVpIconName } from "@viper/ui-engine/core";

const stuntIcon = (name: string) => createVpIcon(name, { size: "1.3em" });

export interface StuntBannerState {
  visible: boolean;
  airTime?: number;
  combo?: number;
  score: number;
  status?: "air" | "perfect" | "clean" | "rough" | "crash";
  badgeText?: string;
  stabilized?: boolean;
  tricks?: Array<{ icon: string; name: string; points: number }>;
  totalScore?: number;
}

export interface StuntBannerProps extends Record<string, unknown> {
  width: number;
  height: number;
  showDetails: boolean;
  showTotal: boolean;
}

export const stuntBannerDefinition = defineVisualComponent<StuntBannerState, StuntBannerProps>({
  type: "banner.stunt",
  label: "Moto · Medidor de Puntajes",
  category: "vehicle",
  hideMode: "display",
  className: "vp-stunt",
  template: `
    <div class="vp-stunt-banner">
      <div class="vp-stunt-row" data-ref="topRow">
        <span class="vp-stunt-chip" data-ref="air"><span data-ref="airText"></span></span>
        <span class="vp-stunt-chip vp-stunt-chip--combo" data-ref="combo"><span data-ref="comboText"></span></span>
      </div>
      <div class="vp-stunt-score" data-ref="score"></div>
      <div class="vp-stunt-chip vp-stunt-landing" data-ref="badge"><span data-ref="badgeText"></span></div>
      <div class="vp-stunt-row" data-ref="tricks"></div>
      <div class="vp-stunt-total" data-ref="total"><span data-ref="totalText"></span></div>
    </div>
  `,
  defaultProps: { width: 280, height: 110, showDetails: true, showTotal: false },
  defaultSize: { width: 280, height: 110 },
  defaultLayout: { pos: { left: "50%", top: "15%", transform: "translateX(-50%)" } },
  initialState: { visible: false, score: 0 },
  previewState: {
    visible: true,
    airTime: 1.8,
    combo: 1.5,
    score: 450,
    status: "perfect",
    badgeText: "+150 Aterrizaje perfecto",
    totalScore: 1789,
  },
  propsSchema: [
    { key: "width", label: "Ancho", type: "number", min: 140, max: 600, group: "layout" },
    { key: "height", label: "Alto", type: "number", min: 60, max: 300, group: "layout" },
    { key: "showDetails", label: "Mostrar detalles", type: "boolean", group: "style" },
    { key: "showTotal", label: "Mostrar total acumulado", type: "boolean", group: "style" },
  ],
  setup({ ref }) {
    ref("air")?.prepend(stuntIcon("clock"));
    ref("combo")?.prepend(stuntIcon("fire"));
    ref("total")?.prepend(stuntIcon("trophy"));
  },
  render({ el, state, props, mode, ref, pulse }) {
    el.style.width = `${props.width}px`;
    el.style.height = `${props.height}px`;
    const visible = mode === "preview" || state.visible;
    el.style.display = visible ? "" : "none";
    if (!visible) return;

    const status = state.status ?? "air";
    if (status !== el.dataset.status) {
      el.dataset.status = status;
      if (mode === "live" && status !== "air") pulse("vp-stunt-pop");
    }
    const air = props.showDetails && !!state.airTime;
    const combo = props.showDetails && (state.combo ?? 0) > 1;
    ref("topRow")!.hidden = !air && !combo;
    ref("air")!.hidden = !air;
    ref("combo")!.hidden = !combo;
    if (air) ref("airText")!.textContent = `${state.airTime!.toFixed(1)}s AIRE`;
    if (combo) ref("comboText")!.textContent = `×${state.combo!.toFixed(1)} COMBO`;
    ref("score")!.textContent = state.score > 0 ? `+${state.score.toLocaleString()} PTS` : "0 PTS";

    const badge = ref("badge")!;
    badge.hidden = !state.badgeText;
    if (state.badgeText) {
      const icon = state.stabilized ? "shield" : {
        perfect: "star", clean: "checkCircle", rough: "warning", crash: "error", air: "bolt",
      }[status];
      if (badge.dataset.icon !== icon) {
        badge.querySelector("iconify-icon")?.remove();
        badge.prepend(stuntIcon(icon));
        badge.dataset.icon = icon;
      }
      ref("badgeText")!.textContent = state.badgeText;
    }

    const tricks = ref("tricks")!;
    const recent = state.tricks?.slice(-3) ?? [];
    tricks.hidden = !recent.length;
    const key = JSON.stringify(recent);
    if (tricks.dataset.key !== key) {
      tricks.dataset.key = key;
      tricks.replaceChildren();
      for (const trick of recent) {
        const chip = document.createElement("span");
        chip.className = "vp-stunt-chip";
        chip.append(stuntIcon(isVpIconName(trick.icon) ? trick.icon : "bolt"), `${trick.name} +${trick.points}`);
        tricks.appendChild(chip);
      }
      if (recent.length && mode === "live") pulse("vp-stunt-pop");
    }

    const total = ref("total")!;
    total.hidden = !props.showTotal || state.totalScore === undefined;
    if (!total.hidden) ref("totalText")!.textContent = `Total acumulado: ${state.totalScore!.toLocaleString()}`;
  },
});
