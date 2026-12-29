import { animate } from "animejs";
import {
  fitLength,
  type MountContext,
  type UIComponentDefinition,
  type UIComponentInstance,
} from "@viper/ui-engine/core";

export interface SpeedGaugeState {
  speed: number;
  maxSpeed: number;
  status?: string;
  jetpack?: boolean;
  broken?: boolean;
}

export interface FuelGaugeState {
  fuel: number;
  maxFuel: number;
}

export interface DurabilityGaugeState {
  value: number;
  max: number;
  enabled: boolean;
  broken?: boolean;
}

export interface GaugeProps extends Record<string, unknown> {
  width: number;
  height: number;
  showText: boolean;
}

let nextGaugeUid = 0;
const point = (angle: number, radius: number) => {
  const x = 128 + Math.sin((angle * Math.PI) / 180) * radius;
  const y = 128 - Math.cos((angle * Math.PI) / 180) * radius;
  return `${x},${y}`;
};

function gaugeDefs(uid: string): string {
  return `<defs>
    <radialGradient id="${uid}-face" cx="50%" cy="35%" r="70%"><stop stop-color="#364075"/><stop offset="1" stop-color="#222a50"/></radialGradient>
    <linearGradient id="${uid}-rim" x2=".9" y2="1"><stop stop-color="#6ee4ff"/><stop offset=".5" stop-color="#33d6ff"/><stop offset="1" stop-color="#a27bff"/></linearGradient>
    <linearGradient id="${uid}-fuel" x2="0" y2="1"><stop stop-color="#9eff8a"/><stop offset=".5" stop-color="#38e59b"/><stop offset="1" stop-color="#33d6ff"/></linearGradient>
    <linearGradient id="${uid}-life"><stop stop-color="#ffe680"/><stop offset=".5" stop-color="#ffd447"/><stop offset="1" stop-color="#ff6eb4"/></linearGradient>
  </defs>`;
}

function shouldReduceMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function mountSpeedGauge(ctx: MountContext<GaugeProps>): UIComponentInstance<SpeedGaugeState, GaugeProps> {
  const el = document.createElement("div");
  const inner = document.createElement("div");
  const uid = `vp-gauge-${nextGaugeUid++}`;
  const props: GaugeProps = { ...ctx.props };
  const animState = { value: 0 };
  let target = NaN;
  let data: SpeedGaugeState = { speed: 0, maxSpeed: 240 };
  let transition: ReturnType<typeof animate> | undefined;
  let shown = ctx.mode === "preview";

  el.style.display = shown ? "" : "none";
  el.style.visibility = shown ? "visible" : "hidden";
  inner.style.cssText = `width:${fitLength(props.width, ctx.container, "x", 32)}px;height:${fitLength(props.height, ctx.container, "y", 24)}px;filter:drop-shadow(0 6px 0 #101429);`;
  el.appendChild(inner);

  const ticks = Array.from({ length: 25 }, (_, i) => {
    const angle = -135 + (i * 270) / 24;
    const p1 = point(angle, i % 2 ? 102 : 95).split(",");
    const p2 = point(angle, 110).split(",");
    return `<line x1="${p1[0]}" y1="${p1[1]}" x2="${p2[0]}" y2="${p2[1]}" stroke="#fffdf5" stroke-opacity="${i % 2 ? ".45" : ".95"}" stroke-width="${i % 2 ? 2.5 : 4}" stroke-linecap="round"/>`;
  }).join("");

  const labels = Array.from({ length: 13 }, (_, i) => {
    const p = point(-135 + i * 22.5, 81).split(",");
    return `<text data-tick="${i}" x="${p[0]}" y="${Number(p[1]) + 4}" text-anchor="middle" fill="#fffdf5" font-size="11.5" font-weight="900" paint-order="stroke fill" stroke="#101429" stroke-width="3">${i * 20}</text>`;
  }).join("");

  const startPoint = point(-135, 112);
  const endPoint = point(135, 112);
  inner.innerHTML = `<svg viewBox="0 0 256 256" width="100%" height="100%" font-family="var(--vp-font-display, system-ui, sans-serif)">
    ${gaugeDefs(uid)}
    <circle cx="128" cy="128" r="121" fill="url(#${uid}-face)" stroke="#101429" stroke-width="8"/>
    <circle cx="128" cy="128" r="115" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="3"/>
    <path d="M ${startPoint} A 112 112 0 1 1 ${endPoint}" fill="none" stroke="#101429" stroke-width="14" stroke-linecap="round"/>
    <path data-speed-glow d="M ${startPoint} A 112 112 0 1 1 ${endPoint}" fill="none" stroke="#33d6ff" stroke-width="12" stroke-linecap="round" opacity="0" stroke-dasharray="527.79 527.79" stroke-dashoffset="527.79"/>
    <path data-speed-bar d="M ${startPoint} A 112 112 0 1 1 ${endPoint}" fill="none" stroke="url(#${uid}-rim)" stroke-width="9" stroke-linecap="round" opacity="0" stroke-dasharray="527.79 527.79" stroke-dashoffset="527.79"/>
    ${ticks}${labels}
    <text x="128" y="96" fill="#c9d2f5" font-size="8.5" font-weight="800" letter-spacing="2" text-anchor="middle">MOTORBIKE</text>
    <g data-needle transform="rotate(-135 128 128)"><path d="M122 142 L128 38 L134 142 Z" fill="#ffd447" stroke="#101429" stroke-width="4" stroke-linejoin="round"/></g>
    <circle cx="128" cy="128" r="11" fill="#ff6eb4" stroke="#101429" stroke-width="4"/>
    <circle cx="125" cy="125" r="3" fill="#fffdf5" opacity=".8"/>
    <text data-value x="128" y="200" fill="#fffdf5" font-size="46" font-weight="900" paint-order="stroke fill" stroke="#101429" stroke-width="7" text-anchor="middle">0</text>
    <text x="128" y="219" fill="#ffd447" font-size="11" font-weight="900" letter-spacing="1.5" paint-order="stroke fill" stroke="#101429" stroke-width="3" text-anchor="middle">km/h</text>
    <text data-status x="128" y="236" fill="#38e59b" font-size="8" font-weight="900" letter-spacing="1.2" paint-order="stroke fill" stroke="#101429" stroke-width="3" text-anchor="middle">EN MARCHA</text>
  </svg>`;

  const valueEl = inner.querySelector<SVGTextElement>("[data-value]");
  const statusEl = inner.querySelector<SVGTextElement>("[data-status]");
  const needleEl = inner.querySelector<SVGGElement>("[data-needle]");
  const speedBar = inner.querySelector<SVGPathElement>("[data-speed-bar]");
  const speedGlow = inner.querySelector<SVGPathElement>("[data-speed-glow]");
  const tickEls = inner.querySelectorAll<SVGTextElement>("[data-tick]");

  const applyShowText = () => {
    if (!valueEl) return;
    if (props.showText) valueEl.removeAttribute("visibility");
    else valueEl.setAttribute("visibility", "hidden");
  };
  applyShowText();

  const paint = () => {
    const value = animState.value;
    const limit = Math.max(240, Math.ceil(data.maxSpeed / 40) * 40);
    const fraction = Math.min(Math.max(value / limit, 0), 1);
    needleEl?.setAttribute("transform", `rotate(${-135 + fraction * 270} 128 128)`);
    tickEls.forEach((node, i) => {
      node.textContent = String(Math.round((i * limit) / 12));
    });
    if (valueEl) valueEl.textContent = String(Math.round(value));
    if (statusEl) {
      statusEl.textContent =
        data.status ??
        (data.broken
          ? "AVERIADA"
          : data.jetpack
            ? "JETPACK ACTIVO"
            : value < 1
              ? "EN REPOSO"
              : "EN MARCHA");
    }
    const offset = ((1 - fraction) * 527.79).toFixed(2);
    if (speedBar) {
      speedBar.setAttribute("stroke-dashoffset", offset);
      speedBar.style.opacity = fraction <= 0.003 ? "0" : "1";
    }
    if (speedGlow) {
      speedGlow.setAttribute("stroke-dashoffset", offset);
      speedGlow.style.opacity = fraction <= 0.003 ? "0" : "0.35";
    }
    el.setAttribute("aria-label", `${Math.round(value)} kilómetros por hora`);
  };
  paint();

  return {
    element: el,
    update(next) {
      data = next;
      const goal = Math.round(Math.abs(next.speed));
      if (goal !== target) {
        target = goal;
        transition?.pause();
        if (ctx.mode === "live" && !shouldReduceMotion()) {
          transition = animate(animState, {
            value: goal,
            duration: 170,
            ease: "outQuad",
            onUpdate: paint,
          });
        } else {
          animState.value = goal;
        }
      }
      paint();
    },
    configure(patch) {
      Object.assign(props, patch);
      inner.style.width = `${fitLength(props.width, ctx.container, "x", 32)}px`;
      inner.style.height = `${fitLength(props.height, ctx.container, "y", 24)}px`;
      applyShowText();
      paint();
    },
    setVisible(visible) {
      if (visible === shown) return;
      shown = visible;
      el.style.display = visible ? "" : "none";
      el.style.visibility = visible ? "visible" : "hidden";
      if (!visible) {
        transition?.pause();
        target = NaN;
      }
    },
    destroy() {
      transition?.pause();
      el.remove();
    },
  };
}

function mountFuelGauge(ctx: MountContext<GaugeProps>): UIComponentInstance<FuelGaugeState, GaugeProps> {
  const el = document.createElement("div");
  const inner = document.createElement("div");
  const uid = `vp-fuel-${nextGaugeUid++}`;
  const props: GaugeProps = { ...ctx.props };
  const animState = { value: 0 };
  let target = NaN;
  let transition: ReturnType<typeof animate> | undefined;

  const fuelShown = ctx.mode === "preview";
  el.style.display = fuelShown ? "" : "none";
  el.style.visibility = fuelShown ? "visible" : "hidden";
  inner.style.cssText = `width:${fitLength(props.width, ctx.container, "x", 32)}px;height:${fitLength(props.height, ctx.container, "y", 24)}px;filter:drop-shadow(0 5px 0 #101429);`;
  inner.innerHTML = `<svg viewBox="0 0 74 226" width="100%" height="100%" font-family="var(--vp-font-display, system-ui, sans-serif)">${gaugeDefs(uid)}
    <text x="37" y="13" text-anchor="middle" fill="#fffdf5" font-size="8" font-weight="900" paint-order="stroke fill" stroke="#101429" stroke-width="3">COMBUSTIBLE</text>
    <path d="M22 43 V25 H37 V43 M19 44 H40 M25 28 H34 V34 H25 Z M37 29 L43 35 V42 Q47 46 47 40 V31 L42 26" fill="#38e59b" stroke="#101429" stroke-width="3" stroke-linejoin="round"/>
    <rect x="15" y="51" width="33" height="153" rx="16.5" fill="#1f2648" stroke="#101429" stroke-width="5"/>
    <g data-fill transform="translate(0 199) scale(1 1) translate(0 -199)"><rect x="20" y="56" width="23" height="143" rx="11.5" fill="url(#${uid}-fuel)"/></g>
    <rect x="23" y="62" width="6" height="128" rx="3" fill="#ffffff" opacity=".28"/>
    <text x="56" y="65" fill="#fffdf5" font-size="11.5" font-weight="900" paint-order="stroke fill" stroke="#101429" stroke-width="3">F</text><text x="56" y="201" fill="#fffdf5" font-size="11.5" font-weight="900" paint-order="stroke fill" stroke="#101429" stroke-width="3">E</text>
    <text data-value x="33" y="220" text-anchor="middle" fill="#38e59b" font-size="12" font-weight="900" paint-order="stroke fill" stroke="#101429" stroke-width="3.5">100%</text>
  </svg>`;
  el.appendChild(inner);

  const fillEl = inner.querySelector<SVGGElement>("[data-fill]");
  const valueEl = inner.querySelector<SVGTextElement>("[data-value]");
  const paint = () => {
    const v = animState.value;
    fillEl?.setAttribute("transform", `translate(0 199) scale(1 ${v / 100}) translate(0 -199)`);
    if (valueEl) {
      valueEl.textContent = `${Math.round(v)}%`;
      valueEl.setAttribute("fill", v <= 20 ? "#ff986f" : "#b1ffd8");
      if (props.showText) valueEl.removeAttribute("visibility");
      else valueEl.setAttribute("visibility", "hidden");
    }
    el.setAttribute("aria-label", `Combustible: ${Math.round(v)}%`);
  };
  paint();

  return {
    element: el,
    update(next) {
      const pct = Math.round(Math.max(0, Math.min(1, next.fuel / Math.max(1, next.maxFuel))) * 100);
      if (pct !== target) {
        target = pct;
        transition?.pause();
        if (ctx.mode === "live" && !shouldReduceMotion()) {
          transition = animate(animState, { value: pct, duration: 170, ease: "outQuad", onUpdate: paint });
        } else {
          animState.value = pct;
        }
      }
      paint();
    },
    configure(patch) {
      Object.assign(props, patch);
      inner.style.width = `${fitLength(props.width, ctx.container, "x", 32)}px`;
      inner.style.height = `${fitLength(props.height, ctx.container, "y", 24)}px`;
      paint();
    },
    setVisible(visible) {
      el.style.display = visible ? "" : "none";
      el.style.visibility = visible ? "visible" : "hidden";
      if (!visible) { transition?.pause(); target = NaN; }
    },
    destroy() {
      transition?.pause();
      el.remove();
    },
  };
}

function mountDurabilityGauge(
  ctx: MountContext<GaugeProps>,
): UIComponentInstance<DurabilityGaugeState, GaugeProps> {
  const el = document.createElement("div");
  const inner = document.createElement("div");
  const uid = `vp-dura-${nextGaugeUid++}`;
  const props: GaugeProps = { ...ctx.props };
  const animState = { value: 100 };
  let data: DurabilityGaugeState = { value: 100, max: 100, enabled: true };
  let target = NaN;
  let transition: ReturnType<typeof animate> | undefined;

  const duraShown = ctx.mode === "preview";
  el.style.display = duraShown ? "" : "none";
  el.style.visibility = duraShown ? "visible" : "hidden";
  inner.style.cssText = `width:${fitLength(props.width, ctx.container, "x", 32)}px;height:${fitLength(props.height, ctx.container, "y", 24)}px;filter:drop-shadow(0 5px 0 #101429);`;
  inner.innerHTML = `<svg viewBox="0 0 326 68" width="100%" height="100%" font-family="var(--vp-font-display, system-ui, sans-serif)">${gaugeDefs(uid)}
    <text x="34" y="14" fill="#fffdf5" font-size="9.5" font-weight="900" letter-spacing=".8" paint-order="stroke fill" stroke="#101429" stroke-width="3">DURABILIDAD</text>
    <path d="M6 28 L21 43 M6 43 L21 28 M4 24 L5 31 L10 33 L13 30 L11 24 M18 39 L17 44 L22 47 L25 43 Z" fill="none" stroke="#ffd447" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="30" y="21" width="292" height="29" rx="14.5" fill="#1f2648" stroke="#101429" stroke-width="5"/>
    <g data-fill transform="translate(35 0) scale(1 1) translate(-35 0)"><rect x="35" y="26" width="282" height="19" rx="9.5" fill="url(#${uid}-life)"/></g>
    <rect x="40" y="28" width="272" height="5" rx="2.5" fill="#ffffff" opacity=".32"/>
    <text data-value x="176" y="40" fill="#fffdf5" font-size="11.5" font-weight="900" paint-order="stroke fill" stroke="#101429" stroke-width="3.5" text-anchor="middle">100 / 100</text>
    <text data-status x="34" y="63" fill="#ffd447" font-size="8.5" font-weight="900" letter-spacing=".8" paint-order="stroke fill" stroke="#101429" stroke-width="3">ESTADO ÓPTIMO</text>
    <text x="319" y="63" fill="#c9d2f5" font-size="8.5" font-weight="900" paint-order="stroke fill" stroke="#101429" stroke-width="3" text-anchor="end">MAX</text>
  </svg>`;
  el.appendChild(inner);

  const fillEl = inner.querySelector<SVGGElement>("[data-fill]");
  const valueEl = inner.querySelector<SVGTextElement>("[data-value]");
  const statusEl = inner.querySelector<SVGTextElement>("[data-status]");
  const paint = () => {
    const v = animState.value;
    fillEl?.setAttribute("transform", `translate(35 0) scale(${v / 100} 1) translate(-35 0)`);
    if (valueEl) {
      valueEl.textContent = data.enabled ? `${Math.ceil(data.value)} / ${data.max}` : "∞";
      valueEl.setAttribute("fill", "#fffdf5");
      if (props.showText) valueEl.removeAttribute("visibility");
      else valueEl.setAttribute("visibility", "hidden");
    }
    if (statusEl) {
      statusEl.textContent = !data.enabled
        ? "SIN DESGASTE"
        : data.broken || data.value <= 0
          ? "AVERIADA"
          : v <= 25
            ? "ESTADO CRÍTICO"
            : v <= 60
              ? "DAÑADA"
              : "ESTADO ÓPTIMO";
    }
  };
  paint();

  return {
    element: el,
    update(next) {
      data = next;
      const pct = next.enabled
        ? Math.round(Math.max(0, Math.min(1, next.value / Math.max(1, next.max))) * 100)
        : 100;
      if (pct !== target) {
        target = pct;
        transition?.pause();
        if (ctx.mode === "live" && !shouldReduceMotion()) {
          transition = animate(animState, { value: pct, duration: 170, ease: "outQuad", onUpdate: paint });
        } else {
          animState.value = pct;
        }
      }
      paint();
    },
    configure(patch) {
      Object.assign(props, patch);
      inner.style.width = `${fitLength(props.width, ctx.container, "x", 32)}px`;
      inner.style.height = `${fitLength(props.height, ctx.container, "y", 24)}px`;
      paint();
    },
    setVisible(visible) {
      el.style.display = visible ? "" : "none";
      el.style.visibility = visible ? "visible" : "hidden";
      if (!visible) { transition?.pause(); target = NaN; }
    },
    destroy() {
      transition?.pause();
      el.remove();
    },
  };
}

const gaugeSchema = [
  { key: "width", label: "Ancho", type: "number" as const, min: 32, max: 600, group: "layout" as const },
  { key: "height", label: "Alto", type: "number" as const, min: 24, max: 600, group: "layout" as const },
  { key: "showText", label: "Mostrar lectura", type: "boolean" as const, group: "style" as const },
];

export const speedGaugeDefinition: UIComponentDefinition<SpeedGaugeState, GaugeProps> = {
  type: "gauge.speed",
  label: "Moto · Velocímetro",
  category: "vehicle",
  defaultProps: { width: 260, height: 260, showText: true },
  defaultSize: { width: 260, height: 260 },
  defaultLayout: { pos: { right: "112px", bottom: "110px" } },
  previewState: { speed: 104, maxSpeed: 240 },
  propsSchema: gaugeSchema,
  mount: mountSpeedGauge,
};

export const fuelGaugeDefinition: UIComponentDefinition<FuelGaugeState, GaugeProps> = {
  type: "gauge.fuel",
  label: "Moto · Combustible",
  category: "vehicle",
  defaultProps: { width: 74, height: 226, showText: true },
  defaultSize: { width: 74, height: 226 },
  defaultLayout: { pos: { right: "28px", bottom: "117px" } },
  previewState: { fuel: 38, maxFuel: 60 },
  propsSchema: gaugeSchema,
  mount: mountFuelGauge,
};

export const durabilityGaugeDefinition: UIComponentDefinition<DurabilityGaugeState, GaugeProps> = {
  type: "gauge.durability",
  label: "Moto · Durabilidad",
  category: "vehicle",
  defaultProps: { width: 326, height: 68, showText: true },
  defaultSize: { width: 326, height: 68 },
  defaultLayout: { pos: { right: "28px", bottom: "36px" } },
  previewState: { value: 76, max: 100, enabled: true },
  propsSchema: gaugeSchema,
  mount: mountDurabilityGauge,
};
