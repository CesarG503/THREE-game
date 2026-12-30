import {
  fitLength,
  type MountContext,
  type UIComponentDefinition,
  type UIComponentInstance,
} from "@viper/ui-engine/core";
import { FluidMeter } from "./FluidMeter";

export interface TerritoryRow {
  id: string;
  name: string;
  color: string;
  area: number;
}

export interface TerritoryScoreState {
  totalArea: number;
  rows: TerritoryRow[];
  ownId: string;
}

export interface TerritoryScoreProps extends Record<string, unknown> {
  width: number;
  height: number;
  ownOnly: boolean;
  showMeters: boolean;
  hiddenIds: string[];
}

const percentFormat = new Intl.NumberFormat("es", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const areaFormat = new Intl.NumberFormat("es", { maximumFractionDigits: 2 });

function addEl(parent: HTMLElement, tag: string, className: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  parent.appendChild(node);
  return node;
}

function mountTerritoryScore(
  ctx: MountContext<TerritoryScoreProps>,
): UIComponentInstance<TerritoryScoreState, TerritoryScoreProps> {
  const box = document.createElement("aside");
  box.style.visibility = "hidden";
  const inner = addEl(box, "div", "vp-territory");
  const props: TerritoryScoreProps = { ...ctx.props };
  const meters = new WeakMap<HTMLElement, FluidMeter>();
  let lastState: TerritoryScoreState = { totalArea: 0, rows: [], ownId: "" };

  const applySize = () => {
    inner.style.width = `${fitLength(props.width, ctx.container, "x", 130)}px`;
    inner.style.height = `${fitLength(props.height, ctx.container, "y", 56)}px`;
  };
  applySize();

  const disposeMeters = () => {
    inner.querySelectorAll<HTMLElement>(".vp-territory-glass").forEach((glass) => {
      meters.get(glass)?.dispose();
    });
  };

  const paint = (state: TerritoryScoreState) => {
    lastState = state;
    const teams = state.rows.filter((r) =>
      props.ownOnly ? r.id === state.ownId : !props.hiddenIds.includes(r.id),
    );
    const visible = state.totalArea > 0 && teams.length > 0;
    box.style.visibility = visible ? "visible" : "hidden";
    box.setAttribute("aria-hidden", String(!visible));
    if (!visible) return;

    const key = JSON.stringify([teams.map((t) => t.id), props.ownOnly, props.showMeters]);
    if (inner.dataset.teams !== key) {
      inner.dataset.teams = key;
      disposeMeters();
      inner.replaceChildren();
      const board = addEl(inner, "div", "vp-territory-board");
      const compact = teams.length > 2;
      const caption = addEl(board, "div", "vp-territory-caption");
      caption.textContent = props.ownOnly ? "MI EQUIPO" : "TERRITORIO";
      if (compact) caption.hidden = true;
      let line: HTMLElement | null = null;
      teams.forEach((_team, i) => {
        if (!i || compact || !line) {
          line = addEl(
            board,
            "div",
            "vp-territory-line" + (compact ? " compact" : teams.length === 1 ? " solo" : ""),
          );
          const glass = addEl(line, "div", "vp-territory-glass");
          const canvas = addEl(glass, "canvas", "vp-territory-fluid") as HTMLCanvasElement;
          canvas.setAttribute("aria-hidden", "true");
          meters.set(glass, new FluidMeter(canvas));
        }
        const side = i === 1 && !compact ? " right" : "";
        const label = addEl(line, "div", "vp-territory-team" + side);
        addEl(label, "span", "");
        addEl(label, "strong", "");
        if (props.showMeters) addEl(label, "small", "");
        else label.classList.add("percent-only");
      });
    }

    const labels = inner.querySelectorAll<HTMLElement>(".vp-territory-team");
    const glasses = inner.querySelectorAll<HTMLElement>(".vp-territory-glass");
    teams.forEach((r, i) => {
      const pct = Math.min(100, Math.max(0, (100 * r.area) / state.totalArea));
      const stacked = teams.length > 2;
      const glass = glasses[stacked ? i : 0];
      const label = labels[i];
      if (!glass || !label) return;
      meters.get(glass)?.set(stacked ? 0 : i, r.color, pct / 100);
      label.style.setProperty("--ink", r.color);
      if (label.children[0]) label.children[0].textContent = r.name;
      if (label.children[1]) {
        label.children[1].textContent =
          pct > 0 && pct < 0.1 ? "<0,1 %" : `${percentFormat.format(pct)} %`;
      }
      if (props.showMeters && label.children[2]) {
        label.children[2].textContent = `${areaFormat.format(r.area)} m²`;
      }
    });
  };

  return {
    element: box,
    update: paint,
    configure(patch) {
      Object.assign(props, patch);
      applySize();
      paint(lastState);
    },
    setVisible(visible) {
      box.style.visibility = visible ? "visible" : "hidden";
      box.setAttribute("aria-hidden", String(!visible));
    },
    destroy() {
      disposeMeters();
      box.remove();
    },
  };
}

export const territoryScoreDefinition: UIComponentDefinition<
  TerritoryScoreState,
  TerritoryScoreProps
> = {
  type: "territory.score",
  label: "Pintura · Territorio",
  category: "territory",
  defaultProps: { width: 504, height: 96, ownOnly: false, showMeters: true, hiddenIds: [] },
  defaultSize: { width: 504, height: 96 },
  defaultLayout: { pos: { left: "50%", top: "3%", transform: "translateX(-50%)" } },
  previewState: {
    totalArea: 100,
    ownId: "cyan",
    rows: [
      { id: "cyan", name: "Equipo A", color: "#08d9ff", area: 42 },
      { id: "pink", name: "Equipo B", color: "#ec4899", area: 51 },
    ],
  },
  propsSchema: [
    { key: "width", label: "Ancho", type: "number", min: 130, max: 900, group: "layout" },
    { key: "height", label: "Alto", type: "number", min: 56, max: 300, group: "layout" },
    { key: "ownOnly", label: "Solo mi equipo", type: "boolean", group: "behavior" },
    { key: "showMeters", label: "Mostrar superficie en m²", type: "boolean", group: "style" },
  ],
  mount: mountTerritoryScore,
};
