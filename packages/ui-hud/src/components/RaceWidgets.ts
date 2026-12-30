import {
  fitLength,
  type MountContext,
  type UIComponentDefinition,
  type UIComponentInstance,
} from "@viper/ui-engine/core";

export type RaceArrowState = "next" | "wrong" | "missing";

export interface RaceDirectionData {
  angle: number;
  next?: string;
  missing?: string;
  distance?: number;
}

export interface RaceCourseMap {
  path: string;
  width: number;
  height: number;
}

export interface RacerEntry {
  playerId: string;
  name: string;
  local: boolean;
  position: number;
  marker?: { x: number; y: number };
  skin?: HTMLImageElement;
}

export interface RaceNoticeState {
  title: string;
  lines: string[];
  accent?: string;
  position?: number;
  fieldSize?: number;
}

export interface RaceStandingsState {
  id?: string;
  racers: RacerEntry[];
  course?: RaceCourseMap;
  lap?: number;
  goal?: number;
  position?: number;
}

export interface RaceWidgetProps extends Record<string, unknown> {
  width: number;
  height: number;
}

export interface RaceDirectionProps extends RaceWidgetProps {
  arrowOnly: boolean;
  showMissing: boolean;
  alwaysShow: boolean;
  styles: Record<RaceArrowState, { color: string; size: number }>;
}

const ARROW_STATES: ReadonlyArray<{ id: RaceArrowState; label: string; color: string }> = [
  { id: "next", label: "Siguiente control", color: "#42e58b" },
  { id: "wrong", label: "Dirección equivocada", color: "#ff7968" },
  { id: "missing", label: "Falta un control", color: "#ffcc55" },
];

const SAMPLE_RACERS: RacerEntry[] = ["Alex", "Tú", "Sam", "Leo"].map((name, i) => ({
  name,
  playerId: name,
  position: i + 1,
  local: i === 1,
  marker: [
    { x: 83, y: 24 },
    { x: 57, y: 13 },
    { x: 17, y: 33 },
    { x: 15, y: 80 },
  ][i],
}));

const SAMPLE_COURSE: RaceCourseMap = {
  path: "M17 33Q28 4 57 13L83 24Q102 38 77 54L50 65Q41 69 41 80Q34 100 15 80Q4 67 17 33Z",
  width: 100,
  height: 100,
};

function createShell(
  tag: "div" | "aside",
  role: "status" | "label",
  label: string,
  props: RaceWidgetProps,
  container: HTMLElement,
): { el: HTMLElement; inner: HTMLDivElement } {
  const el = document.createElement(tag);
  el.style.visibility = "hidden";
  if (role === "status") el.setAttribute("role", "status");
  else el.setAttribute("aria-label", label);
  const inner = document.createElement("div");
  inner.style.cssText = `width:${fitLength(props.width, container, "x", 100)}px;height:${fitLength(props.height, container, "y", 42)}px;position:relative;container-type:size;overflow:hidden;box-sizing:border-box;`;
  el.appendChild(inner);
  return { el, inner };
}

function drawFace(canvas: HTMLCanvasElement, racer: RacerEntry): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 32, 32);
  if (racer.skin?.width && racer.skin.height) {
    const pixel = racer.skin.width / 64;
    for (const x of [8, 40]) {
      ctx.drawImage(racer.skin, x * pixel, 8 * pixel, 8 * pixel, 8 * pixel, 0, 0, 32, 32);
    }
    return;
  }
  const hue = Array.from(racer.playerId).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 0);
  ctx.fillStyle = `hsl(${hue} 52% 48%)`;
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = "#ffcf9b";
  ctx.fillRect(4, 8, 24, 20);
  ctx.fillStyle = "#262537";
  for (const x of [8, 20]) ctx.fillRect(x, 14, 4, 5);
  ctx.fillRect(12, 23, 8, 2);
}

const layoutSchema = [
  { key: "width", label: "Ancho", type: "number" as const, min: 100, max: 640, group: "layout" as const },
  { key: "height", label: "Alto", type: "number" as const, min: 42, max: 480, group: "layout" as const },
];

/* ---- race.notice ---- */
function mountRaceNotice(
  ctx: MountContext<RaceWidgetProps>,
): UIComponentInstance<RaceNoticeState | null, RaceWidgetProps> {
  const props: RaceWidgetProps = { ...ctx.props };
  const { el, inner } = createShell("div", "status", "Carrera · Avisos", props, ctx.container);
  inner.style.overflow = "auto";

  const paint = (data: RaceNoticeState | null) => {
    inner.replaceChildren();
    el.style.visibility = data ? "visible" : "hidden";
    if (!data) return;
    const panel = document.createElement("div");
    const color = data.accent || "#6fface";
    panel.style.cssText = `color:var(--vp-text,#fffdf5);background:var(--vp-panel,#283059);border:3px solid var(--vp-ink,#101429);border-left:7px solid ${color};border-radius:var(--vp-radius-md,18px);box-shadow:inset 0 2px 0 rgba(255,255,255,0.16),0 5px 0 var(--vp-ink,#101429);padding:9px 14px;box-sizing:border-box;font:800 clamp(10.5px,4.1cqw,16px)/1.38 var(--vp-font-display,system-ui);font-variant-numeric:tabular-nums;overflow-wrap:anywhere;text-align:center;`;
    const title = document.createElement("strong");
    title.style.cssText = `display:block;color:${color};font-size:1.15em;margin-bottom:3px;paint-order:stroke fill;-webkit-text-stroke:2.5px var(--vp-ink,#101429);`;
    title.textContent = data.title;
    panel.appendChild(title);
    data.lines.forEach((lineText, idx) => {
      const line = document.createElement("div");
      line.textContent =
        idx === 0 && data.position && data.fieldSize
          ? `${lineText} · Puesto ${data.position} de ${data.fieldSize}`
          : lineText;
      panel.appendChild(line);
    });
    inner.appendChild(panel);
  };

  return {
    element: el,
    update: paint,
    configure(patch) {
      Object.assign(props, patch);
      inner.style.width = `${fitLength(props.width, ctx.container, "x", 100)}px`;
      inner.style.height = `${fitLength(props.height, ctx.container, "y", 42)}px`;
    },
    setVisible(visible) {
      el.style.visibility = visible ? "visible" : "hidden";
    },
    destroy() {
      el.remove();
    },
  };
}

/* ---- race.direction ---- */
function mountRaceDirection(
  ctx: MountContext<RaceDirectionProps>,
): UIComponentInstance<RaceDirectionData | null, RaceDirectionProps> {
  const props: RaceDirectionProps = { ...ctx.props };
  const { el, inner } = createShell("aside", "status", "Carrera · Dirección", props, ctx.container);
  let lastAngle = 0;
  let arrow: SVGGElement | null = null;
  let panel: HTMLDivElement | null = null;
  let titleEl: HTMLElement | null = null;
  let detailEl: HTMLDivElement | null = null;

  const applyColors = () => {
    for (const s of ARROW_STATES) {
      const style = props.styles[s.id];
      el.style.setProperty(
        `--${s.id}-color`,
        style?.color && /^#[0-9a-f]{6}$/i.test(style.color) ? style.color : s.color,
      );
      el.style.setProperty(
        `--${s.id}-scale`,
        String(Math.max(30, Math.min(100, Number(style?.size) || 80)) / 100),
      );
    }
  };

  const build = () => {
    applyColors();
    inner.replaceChildren();
    panel = document.createElement("div");
    panel.style.cssText = props.arrowOnly
      ? "height:100%;display:grid;place-items:center"
      : "box-sizing:border-box;height:100%;display:flex;align-items:center;gap:3cqw;padding:3cqh 4cqw 3cqh 2cqw;border-radius:9999px;background:var(--vp-panel,#283059);border:3px solid var(--vp-ink,#101429);box-shadow:inset 0 2px 0 rgba(255,255,255,0.16),0 5px 0 var(--vp-ink,#101429);font-family:var(--vp-font-display,system-ui);color:var(--vp-text,#fffdf5);text-align:left";

    const dial = document.createElement("div");
    dial.style.cssText = "aspect-ratio:1;flex:none;position:relative;transform:scale(var(--arrow-scale))";
    dial.style.width = props.arrowOnly ? "min(100cqh,100cqw)" : "min(94cqh,29cqw)";
    dial.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true" style="display:block;width:100%;height:100%">
      ${props.arrowOnly ? "" : `<ellipse cx="50" cy="54" rx="46" ry="37" fill="#1f2648" stroke="#101429" stroke-width="5"/>
      <ellipse cx="50" cy="54" rx="40" ry="31" fill="none" stroke="#c9d2f5" stroke-width="3" stroke-dasharray="2 7"/>
      <path d="M44 10L50 17L56 10Z" fill="#ffd447" stroke="#101429" stroke-width="2"/>`}
      <g transform="translate(50 50) scale(1 .78)">
        <g style="filter:drop-shadow(0 5px 0 #101429)">
          <g data-pointer="">
            <path d="M0 -44L34 10L13 4L13 36H-13V4L-34 10Z" fill="var(--tone)" stroke="#101429" stroke-linejoin="round" stroke-width="5"/>
            <path d="M0 -36L-24 4L0 -9Z" fill="#fff" opacity=".48"/>
          </g>
        </g>
      </g>
    </svg>`;
    arrow = dial.querySelector<SVGGElement>("[data-pointer]");

    const label = document.createElement("div");
    label.style.cssText = "flex:1;min-width:0;line-height:1.2";
    titleEl = document.createElement("strong");
    titleEl.style.cssText = "display:block;font-size:min(5.6cqw,25cqh);font-weight:850;color:var(--tone)";
    detailEl = document.createElement("div");
    detailEl.style.cssText = "margin-top:5cqh;font-size:min(4.5cqw,20cqh);font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
    label.append(titleEl, detailEl);
    panel.append(dial);
    if (!props.arrowOnly) panel.append(label);
    inner.append(panel);
  };
  build();

  return {
    element: el,
    update(data) {
      const shown = el.style.visibility === "visible";
      const hidden =
        !data ||
        (data.missing !== undefined && !props.showMissing) ||
        (data.next !== undefined && !props.alwaysShow && ctx.mode === "live");
      el.style.visibility = hidden ? "hidden" : "visible";
      if (hidden || !data || !panel || !arrow || !titleEl || !detailEl) return;

      const state: RaceArrowState =
        data.missing !== undefined ? "missing" : data.next !== undefined ? "next" : "wrong";
      const meta = ARROW_STATES.find((s) => s.id === state)!;
      const text =
        state === "wrong"
          ? "Sigue la flecha"
          : `${data.missing ?? data.next} · ${data.distance ?? 0} m`;
      panel.style.setProperty("--tone", `var(--${state}-color)`);
      panel.style.setProperty("--depth", "color-mix(in srgb, var(--tone) 55%, black)");
      panel.style.setProperty("--arrow-scale", `var(--${state}-scale)`);
      titleEl.textContent = meta.label;
      detailEl.textContent = text;
      if (props.arrowOnly) el.setAttribute("aria-label", `${meta.label}. ${text}`);

      const delta = data.angle - lastAngle;
      lastAngle = shown ? lastAngle + Math.atan2(Math.sin(delta), Math.cos(delta)) : data.angle;
      arrow.style.transition = shown ? "transform 90ms linear" : "none";
      arrow.style.transform = `rotate(${lastAngle}rad)`;
    },
    configure(patch) {
      Object.assign(props, patch);
      inner.style.width = `${fitLength(props.width, ctx.container, "x", 100)}px`;
      inner.style.height = `${fitLength(props.height, ctx.container, "y", 42)}px`;
      build();
    },
    setVisible(visible) {
      el.style.visibility = visible ? "visible" : "hidden";
    },
    destroy() {
      el.remove();
    },
  };
}

/* ---- race.position / race.laps ---- */
function mountRaceStat(
  kind: "position" | "laps",
  ctx: MountContext<RaceWidgetProps>,
): UIComponentInstance<RaceStandingsState | null, RaceWidgetProps> {
  const props: RaceWidgetProps = { ...ctx.props };
  const label = kind === "position" ? "Carrera · Mi puesto" : "Carrera · Vueltas";
  const { el, inner } = createShell("aside", "label", label, props, ctx.container);
  const stage = document.createElement("div");
  stage.style.cssText =
    "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:5%;color:var(--vp-text,#fff);font-family:var(--vp-font-display,system-ui);font-weight:950;font-style:italic;font-variant-numeric:tabular-nums;";
  inner.appendChild(stage);
  let lastText = "";

  return {
    element: el,
    update(data) {
      el.style.visibility = data ? "visible" : "hidden";
      if (!data) return;
      const value =
        kind === "position"
          ? String(data.position ?? 1)
          : `${data.lap ?? 1} / ${data.goal || "∞"}`;
      if (value === lastText) return;
      lastText = value;

      const num = document.createElement("span");
      num.textContent = value;
      if (kind === "position") {
        stage.style.fontSize = "min(82cqh,48cqw)";
        stage.style.color = data.position === 1 ? "#ffd447" : "var(--vp-text,#fffdf5)";
        stage.style.paintOrder = "stroke fill";
        stage.style.webkitTextStroke = "6px var(--vp-ink,#101429)";
        stage.style.filter = "drop-shadow(0 5px 0 var(--vp-ink,#101429))";
        const suffix = document.createElement("small");
        suffix.style.fontSize = "0.46em";
        suffix.textContent = "º";
        stage.replaceChildren(num, suffix);
      } else {
        stage.style.fontSize = "min(54cqh,18cqw)";
        stage.style.background = "var(--vp-panel,#283059)";
        stage.style.border = "3px solid var(--vp-ink,#101429)";
        stage.style.borderRadius = "9999px";
        stage.style.boxShadow = "inset 0 2px 0 rgba(255,255,255,0.18),0 4px 0 var(--vp-ink,#101429)";
        stage.style.paintOrder = "stroke fill";
        stage.style.webkitTextStroke = "2.5px var(--vp-ink,#101429)";
        const flag = document.createElement("span");
        flag.style.cssText =
          "width:20%;height:42%;border-radius:3px;border:2px solid #101429;background:repeating-conic-gradient(#101429 0 25%,#fffdf5 0 50%) 0 0 / 50% 66.67%;transform:skew(-10deg)";
        stage.replaceChildren(flag, num);
      }
    },
    configure(patch) {
      Object.assign(props, patch);
      inner.style.width = `${fitLength(props.width, ctx.container, "x", 100)}px`;
      inner.style.height = `${fitLength(props.height, ctx.container, "y", 42)}px`;
    },
    setVisible(visible) {
      el.style.visibility = visible ? "visible" : "hidden";
    },
    destroy() {
      el.remove();
    },
  };
}

/* ---- race.standings & race.minimap ---- */
function mountRaceBoard(
  kind: "standings" | "minimap",
  ctx: MountContext<RaceWidgetProps>,
): UIComponentInstance<RaceStandingsState | null, RaceWidgetProps> {
  const props: RaceWidgetProps = { ...ctx.props };
  const label = kind === "minimap" ? "Carrera · Minimapa" : "Carrera · Clasificación";
  const { el, inner } = createShell("aside", "label", label, props, ctx.container);
  const stage = document.createElement("div");
  stage.style.cssText =
    "position:absolute;inset:0;margin:auto;color:var(--vp-text,#fff);font-family:var(--vp-font,system-ui);text-shadow:0 2px 3px #000b;font-variant-numeric:tabular-nums;";
  inner.appendChild(stage);
  const entries = new Map<string, { el: HTMLElement; badge?: HTMLElement; name?: HTMLElement }>();
  let courseKey = "";

  return {
    element: el,
    update(data) {
      const visible = Boolean(data?.racers?.length && (kind !== "minimap" || data.course));
      el.style.visibility = visible ? "visible" : "hidden";
      if (!visible || !data) return;

      if (kind === "minimap" && data.course && courseKey !== data.course.path) {
        courseKey = data.course.path;
        stage.replaceChildren();
        entries.clear();
        stage.style.width = "min(100cqw,100cqh)";
        stage.style.height = "min(100cqw,100cqh)";
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", "0 0 100 100");
        svg.setAttribute("width", "100%");
        for (const [stroke, size] of [
          ["#101429", "9.5"],
          ["#fffdf5", "4.8"],
        ] as const) {
          const path = document.createElementNS(ns, "path");
          path.setAttribute("d", data.course.path);
          path.setAttribute(
            "transform",
            `translate(${(100 - data.course.width) / 2} ${(100 - data.course.height) / 2})`,
          );
          path.setAttribute("fill", "none");
          path.setAttribute("stroke", stroke);
          path.setAttribute("stroke-width", size);
          path.setAttribute("stroke-linejoin", "round");
          path.setAttribute("stroke-linecap", "round");
          svg.appendChild(path);
        }
        stage.appendChild(svg);
      }

      const list =
        kind === "minimap"
          ? data.racers.filter((r) => Boolean(r.marker))
          : data.racers.slice(0, 6);
      const ids = new Set(list.map((r) => r.playerId));
      for (const [id, entry] of entries) {
        if (!ids.has(id)) {
          entry.el.remove();
          entries.delete(id);
        }
      }

      const rowPct = 100 / Math.max(4, list.length);
      list.forEach((racer, index) => {
        let entry = entries.get(racer.playerId);
        if (!entry) {
          const row = document.createElement("div");
          const face = document.createElement("canvas");
          face.width = face.height = 32;
          face.style.cssText =
            "height:100%;aspect-ratio:1;image-rendering:pixelated;box-sizing:border-box;border:2.5px solid " +
            (racer.local ? "#ffd447" : "#101429") +
            ";border-radius:26%;background:#283059;box-shadow:0 2.5px 0 #101429";
          drawFace(face, racer);
          if (kind === "minimap") {
            row.style.cssText =
              "position:absolute;width:13%;height:13%;transform:translate(-50%,-50%);transition:left 95ms linear,top 95ms linear";
            if (racer.local) row.style.zIndex = "2";
            row.appendChild(face);
            entry = { el: row };
          } else {
            row.style.cssText =
              "position:absolute;left:2%;width:96%;box-sizing:border-box;display:flex;align-items:center;gap:6%;border:2.5px solid #101429;border-radius:14px;padding:3px 6px;box-shadow:inset 0 2px 0 rgba(255,255,255,0.16),0 3px 0 #101429;background:" +
              (racer.local ? "linear-gradient(180deg,#4af0aa,#38e59b);color:#101429;text-shadow:none" : "var(--vp-panel,#283059)") +
              ";transition:top 300ms cubic-bezier(.34,1.56,.64,1)";
            const badge = document.createElement("b");
            badge.style.cssText = "flex:0 0 15%;text-align:center;font-style:italic;font-weight:950";
            const name = document.createElement("span");
            name.style.cssText = "white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:.79em;font-weight:750";
            row.append(badge, face, name);
            entry = { el: row, badge, name };
          }
          stage.appendChild(row);
          entries.set(racer.playerId, entry);
        }

        if (kind === "minimap" && racer.marker && data.course) {
          entry.el.style.left = `${racer.marker.x + (100 - data.course.width) / 2}%`;
          entry.el.style.top = `${racer.marker.y + (100 - data.course.height) / 2}%`;
        } else {
          entry.el.style.height = `${rowPct - 1.3}%`;
          entry.el.style.top = `${index * rowPct}%`;
          entry.el.style.fontSize = `min(${rowPct * 0.41}cqh,11cqw)`;
          if (entry.badge) {
            entry.badge.textContent = String(racer.position);
            entry.badge.style.color =
              racer.position === 1
                ? racer.local ? "#101429" : "#ffd447"
                : racer.local ? "#101429" : "#fffdf5";
          }
          if (entry.name) entry.name.textContent = racer.name;
        }
      });
    },
    configure(patch) {
      Object.assign(props, patch);
      inner.style.width = `${fitLength(props.width, ctx.container, "x", 100)}px`;
      inner.style.height = `${fitLength(props.height, ctx.container, "y", 42)}px`;
    },
    setVisible(visible) {
      el.style.visibility = visible ? "visible" : "hidden";
    },
    destroy() {
      entries.clear();
      el.remove();
    },
  };
}

export const raceNoticeDefinition: UIComponentDefinition<RaceNoticeState | null, RaceWidgetProps> = {
  type: "race.notice",
  label: "Carrera · Avisos",
  category: "race",
  defaultProps: { width: 360, height: 76 },
  defaultSize: { width: 360, height: 76 },
  defaultLayout: { pos: { left: "50%", top: "4%", transform: "translateX(-50%)" } },
  previewState: {
    title: "Vuelta 2 de 3 · Mejor vuelta",
    lines: ["01:12.360"],
    position: 1,
    fieldSize: 3,
  },
  propsSchema: layoutSchema,
  mount: mountRaceNotice,
};

export const raceDirectionDefinition: UIComponentDefinition<
  RaceDirectionData | null,
  RaceDirectionProps
> = {
  type: "race.direction",
  label: "Carrera · Dirección",
  category: "race",
  defaultProps: {
    width: 316,
    height: 84,
    arrowOnly: true,
    showMissing: true,
    alwaysShow: false,
    styles: {
      next: { color: "#42e58b", size: 80 },
      wrong: { color: "#ff7968", size: 80 },
      missing: { color: "#ffcc55", size: 80 },
    },
  },
  defaultSize: { width: 316, height: 84 },
  defaultLayout: { pos: { left: "50%", top: "34%", transform: "translateX(-50%)" } },
  previewState: { angle: 0.35, next: "Punto 3", distance: 68 },
  propsSchema: [
    ...layoutSchema,
    { key: "arrowOnly", label: "Solo flecha", type: "boolean", group: "style" },
    { key: "showMissing", label: "Avisar control faltante", type: "boolean", group: "behavior" },
    { key: "alwaysShow", label: "Mostrar siempre", type: "boolean", group: "behavior" },
  ],
  mount: mountRaceDirection,
};

export const raceStandingsDefinition: UIComponentDefinition<
  RaceStandingsState | null,
  RaceWidgetProps
> = {
  type: "race.standings",
  label: "Carrera · Clasificación",
  category: "race",
  defaultProps: { width: 196, height: 248 },
  defaultSize: { width: 196, height: 248 },
  defaultLayout: { pos: { left: "2%", top: "17%" } },
  previewState: { racers: SAMPLE_RACERS, lap: 1, goal: 3, position: 2 },
  propsSchema: layoutSchema,
  mount: (ctx) => mountRaceBoard("standings", ctx),
};

export const raceMinimapDefinition: UIComponentDefinition<
  RaceStandingsState | null,
  RaceWidgetProps
> = {
  type: "race.minimap",
  label: "Carrera · Minimapa",
  category: "race",
  defaultProps: { width: 220, height: 220 },
  defaultSize: { width: 220, height: 220 },
  defaultLayout: { pos: { right: "2%", top: "12%" } },
  previewState: { id: "sample", racers: SAMPLE_RACERS, course: SAMPLE_COURSE },
  propsSchema: layoutSchema,
  mount: (ctx) => mountRaceBoard("minimap", ctx),
};

export const racePositionDefinition: UIComponentDefinition<
  RaceStandingsState | null,
  RaceWidgetProps
> = {
  type: "race.position",
  label: "Carrera · Mi puesto",
  category: "race",
  defaultProps: { width: 146, height: 94 },
  defaultSize: { width: 146, height: 94 },
  defaultLayout: { pos: { left: "2%", top: "56%" } },
  previewState: { racers: SAMPLE_RACERS, position: 2 },
  propsSchema: layoutSchema,
  mount: (ctx) => mountRaceStat("position", ctx),
};

export const raceLapsDefinition: UIComponentDefinition<
  RaceStandingsState | null,
  RaceWidgetProps
> = {
  type: "race.laps",
  label: "Carrera · Vueltas",
  category: "race",
  defaultProps: { width: 142, height: 52 },
  defaultSize: { width: 142, height: 52 },
  defaultLayout: { pos: { right: "3%", top: "4%" } },
  previewState: { racers: SAMPLE_RACERS, lap: 1, goal: 3 },
  propsSchema: layoutSchema,
  mount: (ctx) => mountRaceStat("laps", ctx),
};
