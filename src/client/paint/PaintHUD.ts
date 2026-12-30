import "./PaintHUD.css";
import { FluidMeter } from "./FluidMeter";
const meters = new WeakMap<HTMLElement, FluidMeter>();
import { fitLength } from "../ui/modules/HUDResponsiveUtils";
import { teamColor } from "../../../server/shared/PaintGrid";

export const paintItem = {
  id: "paintScore",
  label: "Pintura · Territorio",
  width: 504,
  height: 96,
  pos: { left: "50%", top: "3%", transform: "translateX(-50%)" },
};
export type PaintRow = { id: string; name: string; color: string; area: number };
export function paintDefaults(s: any) {
  s.showPaintScore ??= true;
  s.paintScoreOwn ??= false;
  s.paintScoreMeters ??= true;
  s.paintScoreWidth ??= paintItem.width;
  s.paintScoreHeight ??= paintItem.height;
  s.paintScorePos ??= { ...paintItem.pos };
  if (!s.layerOrder.includes("paintScore")) s.layerOrder.push("paintScore");
}

function element(parent: HTMLElement, tag: string, style: string) {
  const node = document.createElement(tag);
  node.className = style;
  parent.append(node);
  return node;
}
export function makePaintWidget(s: any, parent: HTMLElement, preview?: { profiles: any[]; own: string }) {
  const box = document.createElement("aside");
  box.dataset.hudId = paintItem.id;
  box.dataset.hudSuppressible = "true";
  box.style.cssText = "position:absolute;pointer-events:none;visibility:hidden";
  const inner = element(box, "div", "territory");
  inner.style.cssText = `width:${fitLength(s.paintScoreWidth, parent, "x", 130)}px;height:${fitLength(s.paintScoreHeight, parent, "y", 56)}px`;
  if (preview) {
    const rows = preview.profiles.map((p) => ({ id: p.id, name: p.name, color: teamColor(p), area: 0 }));
    const active = visibleTeams(rows, s, preview.own);
    active.forEach((r, i) => (r.area = active.length > 2 ? 87 / active.length : i ? 51 : 42));
    drawPaintWidget(box, s, rows, 100, preview.own);
  }
  return box;
}
function visibleTeams(rows: PaintRow[], s: any, own: string) {
  return rows.filter((r) => (s.paintScoreOwn ? r.id === own : !s.paintScoreHidden?.includes(r.id)));
}
const percentFormat = new Intl.NumberFormat("es", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const areaFormat = new Intl.NumberFormat("es", { maximumFractionDigits: 2 });
export function drawPaintWidget(box: HTMLElement, s: any, rows: PaintRow[], area: number, own: string) {
  const teams = visibleTeams(rows, s, own);
  const visible = area > 0 && teams.length > 0;
  box.style.visibility = visible ? "visible" : "hidden";
  box.setAttribute("aria-hidden", String(!visible));
  if (!area || !teams.length) return;
  const inner = box.firstElementChild as HTMLElement;
  const key = JSON.stringify([teams.map((t) => t.id), s.paintScoreOwn, s.paintScoreMeters]);
  // Keep the same DOM and wave phase when the lead changes.
  if (inner.dataset.teams !== key) {
    inner.dataset.teams = key;
    inner.querySelectorAll<HTMLElement>(".territory-glass").forEach((glass) => meters.get(glass)?.dispose());
    inner.replaceChildren();
    const board = element(inner, "div", "territory-board");
    const compact = teams.length > 2;
    const caption = element(board, "div", "territory-caption");
    caption.textContent = s.paintScoreOwn ? "MI EQUIPO" : "TERRITORIO";
    if (compact) caption.hidden = true;
    let line: HTMLElement, glass: HTMLElement;
    teams.forEach((team, i) => {
      if (!i || compact) {
        line = element(board, "div", "territory-line" + (compact ? " compact" : teams.length === 1 ? " solo" : ""));
        glass = element(line, "div", "territory-glass");
        const canvas = element(glass, "canvas", "territory-fluid") as HTMLCanvasElement;
        canvas.setAttribute("aria-hidden", "true");
        meters.set(glass, new FluidMeter(canvas));
      }
      const side = i === 1 && !compact ? " right" : "";
      const label = element(line, "div", "territory-team territory-fill" + side);
      label.dataset.role = team.id;
      element(label, "span", "");
      element(label, "strong", "");
      if (s.paintScoreMeters) element(label, "small", "");
      else label.classList.add("percent-only");
    });
  }
  const labels = inner.querySelectorAll<HTMLElement>(".territory-team");
  const glasses = inner.querySelectorAll<HTMLElement>(".territory-glass");
  teams.forEach((r, i) => {
    const pct = Math.min(100, Math.max(0, (100 * r.area) / area));
    const label = labels[i];
    const stacked = teams.length > 2;
    meters.get(glasses[stacked ? i : 0])!.set(stacked ? 0 : i, r.color, pct / 100);
    label.style.setProperty("--ink", r.color);
    label.children[0].textContent = r.name;
    label.children[1].textContent = pct > 0 && pct < 0.1 ? "<0,1 %" : percentFormat.format(pct) + " %";
    if (s.paintScoreMeters) label.children[2].textContent = areaFormat.format(r.area) + " m²";
  });
}
