import type { RaceDirection } from "../../checkpoints/RaceGuidance";
import { arrowStates, configureDirection, paintDirection } from "./RaceDirectionHUD";
import type { CourseMap } from "../../checkpoints/RaceCourse";
import type { HUDConfig } from "../../types";
import { fitLength } from "./HUDResponsiveUtils";

export const RACE_HUD_ITEMS = [
    { id: "raceNotice", label: "Carrera · Avisos", width: 360, height: 76, pos: { left: "50%", top: "4%", transform: "translateX(-50%)" } },
    { id: "raceDirection", label: "Carrera · Dirección", width: 316, height: 84, pos: { left: "50%", top: "34%", transform: "translateX(-50%)" } },
    { id: "raceStandings", label: "Carrera · Clasificación", width: 196, height: 248, pos: { left: "2%", top: "17%" } },
    { id: "racePosition", label: "Carrera · Mi puesto", width: 146, height: 94, pos: { left: "2%", top: "56%" } },
    { id: "raceMinimap", label: "Carrera · Minimapa", width: 220, height: 220, pos: { right: "2%", top: "12%" } },
    { id: "raceLaps", label: "Carrera · Vueltas", width: 142, height: 52, pos: { right: "3%", top: "4%" } }
] as const;

export type RaceHUDId = typeof RACE_HUD_ITEMS[number]["id"];
type Racer = {
    playerId: string; name: string; local: boolean; position: number;
    marker?: { x: number; y: number }; skin?: HTMLImageElement;
};
export type RaceCard = {
    direction?: RaceDirection;
    title: string; lines: string[]; accent?: string; localIndex?: number;
    id?: string; course?: CourseMap; racers?: Racer[]; lap?: number; goal?: number; position?: number; fieldSize?: number;
};
const sample: RaceCard = {
    title: "Circuito 1", lines: [], lap: 1, goal: 3, position: 2,
    course: { path: "M17 33Q28 4 57 13L83 24Q102 38 77 54L50 65Q41 69 41 80Q34 100 15 80Q4 67 17 33Z", width: 100, height: 100 },
    racers: ["Alex","Tú","Sam","Leo"].map((name,i) => ({ name, playerId:name, position:i+1, local:i===1,
        marker: [{x:83,y:24},{x:57,y:13},{x:17,y:33},{x:15,y:80}][i] }))
};
export const racePreview: Record<RaceHUDId, RaceCard> = {
    raceNotice: { title: "Vuelta 2 de 3 · Mejor vuelta", lines: ["01:12.360  ·  Puesto 1 de 3"] },
    raceDirection: { title: "", lines: [], direction: arrowStates[0].preview },
    raceStandings: sample, racePosition: sample, raceMinimap: sample, raceLaps: sample
};

export function isRaceHUDId(id: string): id is RaceHUDId {
    return RACE_HUD_ITEMS.some(item => item.id === id);
}

export function ensureRaceHUDDefaults(settings: HUDConfig) {
    const s = settings as any;
    s.raceDirectionMissing ??= true;
    s.raceDirectionArrowOnly ??= true;
    s.raceDirectionAlways ??= false;
    s.raceDirectionStyles ??= {};
    for (const { id, color } of arrowStates) {
        s.raceDirectionStyles[id] ??= { color, size: 80 };
    }
    s.layerOrder ??= ["health", "jump", "stamina", "inventory"];
    for (const item of RACE_HUD_ITEMS) {
        s["show" + item.id.charAt(0).toUpperCase() + item.id.slice(1)] ??= true;
        s[item.id + "Pos"] ??= { ...item.pos };
        s[item.id + "Width"] ??= item.width;
        s[item.id + "Height"] ??= item.height;
        if (!s.layerOrder.includes(item.id)) s.layerOrder.push(item.id);
    }
}

export function createRaceWidget(id: RaceHUDId, settings: HUDConfig, container: HTMLElement) {
    const el = document.createElement(id === "raceNotice" ? "div" : "aside");
    el.dataset.hudId = id;
    el.dataset.hudSuppressible = "true";
    el.style.cssText = "position:absolute;pointer-events:none;visibility:hidden";
    if (id === "raceDirection") configureDirection(el, settings);
    if (id === "raceNotice" || id === "raceDirection") el.setAttribute("role", "status");
    else el.setAttribute("aria-label", RACE_HUD_ITEMS.find(item => item.id === id)!.label);
    const inner = document.createElement("div");
    const width = fitLength(settings[id + "Width"], container, "x", 100);
    const height = fitLength(settings[id + "Height"], container, "y", 42);
    inner.style.cssText = `width:${width}px;height:${height}px;position:relative;container-type:size;overflow:auto;box-sizing:border-box;scrollbar-width:thin`;
    el.append(inner);
    return el;
}

export function paintRaceWidget(el: HTMLElement, data?: RaceCard[]) {
    const inner = el.firstElementChild as HTMLElement;
    const id = el.dataset.hudId as RaceHUDId;
    if (id === "raceDirection") return paintDirection(el, data?.[0]?.direction);
    if (id !== "raceNotice" && data?.[0]?.racers) {
        const card = data[0];
        el.style.visibility = id !== "raceMinimap" || card.course ? "visible" : "hidden";
        paintRaceDisplay(inner, id, card);
        return;
    }
    displays.delete(inner);
    if (id !== "raceStandings" && id !== "raceNotice") data = undefined;
    const previousScroll = inner.scrollTop;
    inner.style.overflow = "auto";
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
            line.textContent = notice && index === 0 && card.position && card.fieldSize
                ? `${text} · Puesto ${card.position} de ${card.fieldSize}` : text;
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

type Entry = {
    el: HTMLElement; face: HTMLCanvasElement; badge?: HTMLElement; name?: HTMLElement;
    leader?: HTMLElement;
    skin?: HTMLImageElement; position?: number;
};
type Display = {
    id?: string; stage: HTMLElement; entries: Map<string, Entry>; course?: CourseMap; label?: string;
};
const displays = new WeakMap<HTMLElement, Display>();
const textFont = "system-ui, sans-serif";
const gold = "#ffda57";
const mint = "#70ffd2";

function drawFace(entry: Entry, racer: Racer) {
    if (entry.position && entry.skin === racer.skin) return;
    const ctx = entry.face.getContext("2d");
    if (!ctx) return;
    const img = racer.skin;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 32, 32);
    if (img?.width && img.height) {
        // Same front UV squares as PolygonModelSkin, including the outer layer.
        const pixel = img.width / 64;
        for (const x of [8,40]) ctx.drawImage(img, x * pixel, 8 * pixel, 8 * pixel, 8 * pixel, 0, 0, 32, 32);
        entry.skin = img;
    } else {
        entry.skin = undefined;
        const hue = Array.from(racer.playerId).reduce((n,c) => (n * 31 + c.charCodeAt(0)) % 360, 0);
        ctx.fillStyle = 'hsl(' + hue + ' 52% 48%)';
        ctx.fillRect(0,0,32,32);
        ctx.fillStyle = "#ffcf9b";
        ctx.fillRect(4,8,24,20);
        ctx.fillStyle = "#262537";
        for (const x of [8,20]) ctx.fillRect(x,14,4,5);
        ctx.fillRect(12,23,8,2);
    }
}

function makeEntry(stage: HTMLElement, racer: Racer, map: boolean): Entry {
    const el = document.createElement("div");
    const face = document.createElement("canvas");
    face.width = face.height = 32;
    face.style.cssText = "height:100%;aspect-ratio:1;image-rendering:pixelated;box-sizing:border-box;border:2px solid " +
        (racer.local ? mint : "white") + ";border-radius:17%;background:#203140;box-shadow:0 2px 4px #0008";
    el.append(face);
    stage.append(el);
    const entry: Entry = { el, face };
    el.dataset.player = racer.playerId;
    if (map) {
        el.style.cssText = "position:absolute;width:13%;height:13%;transform:translate(-50%,-50%);transition:left 95ms linear,top 95ms linear";
        const leader = entry.leader = document.createElement("div");
        leader.style.cssText = "position:absolute;height:2px;background:white;box-shadow:0 0 0 1px #14202aa8;transform-origin:left center;border-radius:2px;transition:left 95ms linear,top 95ms linear";
        stage.insertBefore(leader, stage.querySelector("[data-player]"));
        if (racer.local) el.style.zIndex = "2";
    } else {
        el.style.cssText = "position:absolute;left:2%;width:96%;box-sizing:border-box;display:flex;align-items:center;gap:6%;border-radius:9px;padding:3px;background:linear-gradient(90deg," +
            (racer.local ? "#115449f2,#112a30c9" : "#111927e8,#131d2a91") + ");transition:top 300ms cubic-bezier(.2,.85,.3,1)";
        const badge = entry.badge = document.createElement("b");
        badge.style.cssText = "flex:0 0 15%;text-align:center;font-style:italic;font-weight:950";
        const name = entry.name = document.createElement("span");
        name.style.cssText = "white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:.79em;font-weight:750";
        el.prepend(badge);
        el.append(name);
    }
    return entry;
}

function paintRaceDisplay(inner: HTMLElement, id: RaceHUDId, card: RaceCard) {
    let display = displays.get(inner);
    const map = id === "raceMinimap";
    if (!display || display.id !== card.id || (map && display.course !== card.course)) {
        const stage = document.createElement("div");
        stage.style.cssText = "position:absolute;inset:0;margin:auto;color:white;font-family:" + textFont + ";text-shadow:0 2px 3px #000b;font-variant-numeric:tabular-nums";
        inner.replaceChildren(stage);
        inner.style.overflow = "hidden";
        displays.set(inner, display = { stage, id:card.id, course:card.course, entries:new Map() });
        if (map && card.course) {
            const { width, height, path } = card.course;
            stage.style.cssText += ";width:min(100cqw,100cqh);height:min(100cqw,100cqh);filter:drop-shadow(0 2px 3px #0009)";
            const ns = "http://www.w3.org/2000/svg";
            const svg = document.createElementNS(ns,"svg");
            svg.setAttribute("viewBox", "0 0 100 100");
            svg.setAttribute("width","100%");
            for (const [stroke, size] of [["#15202bc9","6.2"],["#fffffff2","3.9"]] as const) {
                const line = document.createElementNS(ns,"path");
                line.setAttribute("d", path);
                line.setAttribute("transform", "translate(" + (100-width)/2 + " " + (100-height)/2 + ")");
                line.setAttribute("fill", "none");
                line.setAttribute("stroke", stroke);
                line.setAttribute("stroke-width", size);
                line.setAttribute("stroke-linejoin", "round");
                line.setAttribute("stroke-linecap", "round");
                svg.append(line);
            }
            stage.append(svg);
        }
    }
    const { stage, entries } = display;
    if (id === "racePosition" || id === "raceLaps") {
        const rank = id === "racePosition";
        const value = rank ? String(card.position) : card.lap + " / " + (card.goal || "∞");
        if (display.label === value) return;
        display.label = value;
        stage.style.cssText += ";display:flex;align-items:center;justify-content:center;gap:5%;font-weight:950;font-style:italic";
        const number = document.createElement("span");
        number.textContent = value;
        if (rank) {
            stage.style.fontSize = "min(79cqh,47cqw)";
            stage.style.color = card.position === 1 ? gold : "white";
            stage.style.textShadow = "0 4px 0 #14202a,0 0 8px #000c";
            const suffix = document.createElement("small");
            suffix.style.fontSize = "0.44em";
            suffix.textContent = "º";
            stage.replaceChildren(number,suffix);
            stage.animate?.([{transform:"scale(.8)"},{transform:"scale(1.08)"},{transform:"scale(1)"}],{duration:280});
        } else {
            stage.style.cssText += ";font-size:min(55cqh,18cqw);background:#121c2bce;border:1px solid #fff6;border-radius:16cqh;box-shadow:inset 0 1px 4px #fff2";
            const flag = document.createElement("span");
            flag.style.cssText = "width:20%;height:42%;background:repeating-conic-gradient(#192337 0 25%,white 0 50%) 0 0 / 50% 66.67%;border-left:2px solid white;transform:skew(-10deg)";
            stage.replaceChildren(flag,number);
        }
        return;
    }
    const racers = card.racers!;
    if (map && !card.course) return;
    const first = Math.max(0, Math.min(racers.length - 6, racers.findIndex(r => r.local) - 2));
    const visible = map ? racers.filter(r => r.marker) : racers.slice(first,first + 6);
    // Keep the local marker on the course. Fan out overlapping portraits in
    // stable order at the grid, even when a pair exchanges positions.
    const placed: { x: number; y: number }[] = [];
    if (map) visible.sort((a,b) => Number(b.local) - Number(a.local) || a.playerId.localeCompare(b.playerId));
    const ids = new Set(visible.map(r => r.playerId));
    for (const [key, entry] of entries) if (!ids.has(key)) {
        entry.el.remove();
        entry.leader?.remove();
        entries.delete(key);
    }
    const row = 100 / Math.max(4, visible.length);
    for (const [index,racer] of visible.entries()) {
        let entry = entries.get(racer.playerId);
        if (!entry) {
            entry = makeEntry(stage,racer,map);
            entries.set(racer.playerId,entry);
        }
        drawFace(entry, racer);
        const el = entry.el;
        if (map) {
            const centerX = racer.marker!.x + (100 - card.course!.width)/2;
            const centerY = racer.marker!.y + (100 - card.course!.height)/2;
            let x = centerX, y = centerY;
            for (let i = 0; i < 8 && placed.some(p => Math.abs(p.x-x) < 11 && Math.abs(p.y-y) < 11); i++) {
                const angle = Math.PI * i / 4;
                x = Math.max(7, Math.min(93, centerX + Math.round(Math.cos(angle)) * 13));
                y = Math.max(7, Math.min(93, centerY + Math.round(Math.sin(angle)) * 13));
            }
            placed.push({ x, y });
            const leader = entry.leader!;
            leader.hidden = x === centerX && y === centerY;
            if (!leader.hidden) {
                leader.style.left = centerX + "%";
                leader.style.top = centerY + "%";
                leader.style.width = Math.hypot(x-centerX, y-centerY) + "%";
                leader.style.transform = "rotate(" + Math.atan2(y-centerY, x-centerX) + "rad)";
            }
            el.style.left = x + "%";
            el.style.top = y + "%";
        } else {
            el.style.height = (row - 1.3) + "%";
            el.style.top = index * row + "%";
            el.style.fontSize = "min(" + row * 0.41 + "cqh,11cqw)";
            if (entry.name!.textContent !== racer.name) entry.name!.textContent = racer.name;
            if (entry.position !== racer.position) {
                entry.badge!.textContent = String(racer.position);
                entry.badge!.style.color = racer.position === 1 ? gold : racer.local ? mint : "white";
                if (entry.position) {
                    const gain = racer.position < entry.position;
                    el.animate?.([{boxShadow:"inset 0 0 0 2px " + (gain ? mint : "#ff7863"),transform:"translateX(4%)"},
                        {boxShadow:"inset 0 0 0 0 transparent",transform:"translateX(0)"}], {duration:650});
                }
            }
        }
        entry.position = racer.position;
    }
}
