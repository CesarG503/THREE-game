import type { RaceDirection } from "../../checkpoints/RaceGuidance";
import type { HUDConfig, RaceArrowState } from "../../types";

export const arrowStates = [
    { id: "next", label: "Siguiente control", color: "#42e58b", preview: { angle: 0.35, next: "Punto 3", distance: 68 } },
    { id: "wrong", label: "Dirección equivocada", color: "#ff7968", preview: { angle: 2.35 } },
    { id: "missing", label: "Falta un control", color: "#ffcc55", preview: { angle: -1.9, missing: "Punto 2", distance: 40 } }
] as const;

export function configureDirection(el: HTMLElement, settings: HUDConfig) {
    if (settings.raceDirectionArrowOnly !== false) el.dataset.arrowOnly = "true";
    for (const { id, color } of arrowStates) {
        const style = settings.raceDirectionStyles?.[id];
        el.style.setProperty(`--${id}-color`, style?.color && /^#[0-9a-f]{6}$/i.test(style.color) ? style.color : color);
        el.style.setProperty(`--${id}-scale`, String(Math.max(30, Math.min(100, Number(style?.size) || 80)) / 100));
    }
}

function build(inner: HTMLElement, arrowOnly: boolean) {
    inner.style.overflow = "hidden";
    const panel = document.createElement("div");
    panel.style.cssText = arrowOnly ? "height:100%;display:grid;place-items:center"
        : "box-sizing:border-box;height:100%;display:flex;align-items:center;gap:3cqw;padding:3cqh 4cqw 3cqh 1cqw;border-radius:18cqh;background:linear-gradient(105deg,#101824fa,#182133ec);border:1px solid #ffffff36;border-bottom:3px solid var(--tone);font-family:system-ui;color:white;text-align:left";
    const dial = document.createElement("div");
    dial.style.cssText = "aspect-ratio:1;flex:none;position:relative";
    dial.style.width = arrowOnly ? "min(100cqh,100cqw)" : "min(94cqh,29cqw)";
    dial.style.transform = "scale(var(--arrow-scale))";
    // The arrow is a flat, foreshortened SVG with a fixed shadow and beveled
    // faces. Only the arrow turns, so the labels always remain readable.
    dial.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true" style="display:block;width:100%;height:100%">
        ${arrowOnly ? "" : `<ellipse cx="50" cy="54" rx="47" ry="37" fill="#080e19" stroke="#445065" stroke-width="1.5"/>
        <ellipse cx="50" cy="54" rx="42" ry="32" fill="none" stroke="#8190a7" stroke-width="3" stroke-dasharray="1.6 6.2"/>
        <path d="M45 10L50 15L55 10Z" fill="#fff"/>`}
        <g transform="translate(50 50) scale(1 .77)">
            <g style="filter:drop-shadow(0 5px 0 var(--depth)) drop-shadow(0 4px 3px #0009)">
                <g data-pointer="">
                    <path d="M0 -44L33 9L12 3L12 36H-12V3L-33 9Z" fill="var(--tone)" stroke="#fff9de" stroke-linejoin="round" stroke-width="2"/>
                    <path d="M0 -42L-31 8L0 -6Z" fill="#fff" opacity=".63"/>
                    <path d="M0 -42L31 8L0 -6Z" fill="#fff" opacity=".17"/>
                    <path d="M0 -6L11 1V35H0Z" fill="var(--depth)" opacity=".45"/>
                    <path d="M-11 1L0 -6V35H-11Z" fill="#fff" opacity=".2"/>
                </g>
            </g>
        </g>
    </svg>`;
    const arrow = dial.querySelector<SVGGElement>("[data-pointer]")!;
    const label = document.createElement("div");
    label.style.cssText = "flex:1;min-width:0;line-height:1.2";
    const title = document.createElement("strong");
    title.style.cssText = "display:block;font-size:min(5.6cqw,25cqh);font-weight:850;color:var(--tone);letter-spacing:-.025em";
    const detail = document.createElement("div");
    detail.style.cssText = "margin-top:5cqh;font-size:min(4.5cqw,20cqh);font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
    label.append(title, detail);
    panel.append(dial);
    if (!arrowOnly) panel.append(label);
    inner.append(panel);
    return { panel, arrow, title, detail, angle: 0 };
}

const widgets = new WeakMap<HTMLElement, ReturnType<typeof build>>();

export function paintDirection(el: HTMLElement, data?: RaceDirection) {
    const shown = el.style.visibility === "visible";
    el.style.visibility = data ? "visible" : "hidden";
    if (!data) return;
    let widget = widgets.get(el);
    if (!widget) {
        widget = build(el.firstElementChild as HTMLElement, el.dataset.arrowOnly === "true");
        widgets.set(el, widget);
    }
    const { panel, arrow, title, detail } = widget;
    const state: RaceArrowState = data.missing !== undefined ? "missing" : data.next !== undefined ? "next" : "wrong";
    const heading = arrowStates.find(s => s.id === state)!.label;
    const text = state === "wrong" ? "Sigue la flecha" : `${data.missing ?? data.next} · ${data.distance} m`;
    const changed = el.dataset.direction !== state;
    if (changed) {
        el.dataset.direction = state;
        panel.style.setProperty("--tone", `var(--${state}-color)`);
        panel.style.setProperty("--depth", "color-mix(in srgb, var(--tone) 55%, black)");
        panel.style.setProperty("--arrow-scale", `var(--${state}-scale)`);
        title.textContent = heading;
    }
    if (changed || detail.textContent !== text) {
        detail.textContent = text;
        if (el.dataset.arrowOnly) el.setAttribute("aria-label", heading + ". " + text);
    }
    // Use the short arc across the -π/π seam.
    const delta = data.angle - widget.angle;
    widget.angle = shown ? widget.angle + Math.atan2(Math.sin(delta), Math.cos(delta)) : data.angle;
    arrow.style.transition = shown ? "transform 90ms linear" : "none";
    arrow.style.transform = `rotate(${widget.angle}rad)`;
}
