import type { HUDConfig } from "../../types";
import { fitLength } from "./HUDResponsiveUtils";

export const RACE_HUD_ITEMS = [
    { id: "raceNotice", label: "Carrera · Avisos", width: 360, height: 76, pos: { left: "50%", top: "4%", transform: "translateX(-50%)" } },
    { id: "raceStandings", label: "Carrera · Clasificación", width: 320, height: 224, pos: { left: "2%", top: "18%" } }
] as const;

export type RaceHUDId = typeof RACE_HUD_ITEMS[number]["id"];
export type RaceCard = { title: string; lines: string[]; accent?: string; localIndex?: number };
export const racePreview: Record<RaceHUDId, RaceCard> = {
    raceNotice: { title: "Vuelta 2 de 3 · Mejor vuelta", lines: ["01:12.360  ·  Puesto 1 de 3"] },
    raceStandings: { title: "Circuito 1 · 3 vueltas", localIndex: 0, lines: ["1.º  Tú · 2 vueltas", "Última 01:12.360 · Mejor 01:12.360", "2.º  Alex · 1 vuelta", "Última 01:15.230 · Mejor 01:15.230"] }
};

export function isRaceHUDId(id: string): id is RaceHUDId {
    return id === "raceNotice" || id === "raceStandings";
}

export function ensureRaceHUDDefaults(settings: HUDConfig) {
    const s = settings as any;
    s.layerOrder ??= ["health", "jump", "stamina", "inventory"];
    for (const item of RACE_HUD_ITEMS) {
        s[item.id === "raceNotice" ? "showRaceNotice" : "showRaceStandings"] ??= true;
        s[item.id + "Pos"] ??= { ...item.pos };
        s[item.id + "Width"] ??= item.width;
        s[item.id + "Height"] ??= item.height;
        if (!s.layerOrder.includes(item.id)) s.layerOrder.push(item.id);
    }
}

export function createRaceWidget(id: RaceHUDId, settings: HUDConfig, container: HTMLElement) {
    const el = document.createElement(id === "raceNotice" ? "div" : "aside");
    el.dataset.hudId = id;
    el.style.cssText = "position:absolute;pointer-events:none;visibility:hidden";
    if (id === "raceNotice") el.setAttribute("role", "status");
    else el.setAttribute("aria-label", "Vueltas por jugador");
    const inner = document.createElement("div");
    const width = fitLength(settings[id + "Width"], container, "x", 100);
    const height = fitLength(settings[id + "Height"], container, "y", 42);
    inner.style.cssText = `width:${width}px;height:${height}px;container-type:inline-size;overflow:auto;box-sizing:border-box;scrollbar-width:thin`;
    el.append(inner);
    return el;
}

export function paintRaceWidget(el: HTMLElement, data?: RaceCard[]) {
    const inner = el.firstElementChild as HTMLElement;
    const previousScroll = inner.scrollTop;
    inner.replaceChildren();
    el.style.visibility = data?.length ? "visible" : "hidden";
    inner.style.pointerEvents = "";
    if (!data?.length) return;
    let localTime: HTMLElement | undefined;
    const notice = el.dataset.hudId === "raceNotice";
    for (const card of data) {
        const panel = document.createElement("div");
        const color = card.accent || "#6fface";
        panel.style.cssText = `color:#f1f8ff;background:linear-gradient(115deg,#101c2bf5,#101c24e3);border-left:3px solid ${color};border-radius:8px;padding:8px 12px;box-sizing:border-box;font:600 clamp(10px,4.1cqw,16px)/1.4 system-ui;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;text-align:${notice ? "center" : "left"};margin-bottom:3px`;
        const title = document.createElement("strong");
        title.style.cssText = `display:block;color:${color};font-size:1.13em;margin-bottom:3px`;
        title.textContent = card.title;
        panel.appendChild(title);
        card.lines.forEach((text, index) => {
            const line = document.createElement("div");
            if (!notice && index % 2) line.style.cssText = "font-size:.86em;color:#a8c4d7;margin-bottom:5px";
            line.textContent = text;
            if (!notice && Math.floor(index / 2) === card.localIndex) {
                if (index % 2) localTime ??= line;
                else line.style.color = color;
            }
            panel.append(line);
        });
        inner.append(panel);
    }
    if (!notice && inner.scrollHeight > inner.clientHeight) {
        inner.style.pointerEvents = "auto";
        inner.scrollTop = previousScroll;
        if (!previousScroll && localTime) {
            const overflow = localTime.getBoundingClientRect().bottom - inner.getBoundingClientRect().bottom;
            if (overflow > 0) inner.scrollTop = overflow + 8;
        }
    }
}
