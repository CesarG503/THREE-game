import * as THREE from "three";
import { checkLoops, loopPath, newRoadLoop, type RoadLoop } from "./RoadLoops";
import { createRoadCurve, evaluateRoadHeight } from "./RoadPathPlanner";
import type { RoadTrackSettings } from "./RoadTrackData";

type Project = (x: number, z: number) => { x: number; y: number };
const style = "color:#e4edf4;background:#26323c;border:1px solid #43505a;border-radius:6px;padding:7px;font:inherit";
const accent = "#ffb155";

export class RoadLoopPanel {
    private hover?: { u: number; valid: boolean };
    private moving = false;
    private curve: THREE.CatmullRomCurve3;
    private length: number;
    private loops: RoadLoop[];

    constructor(private settings: RoadTrackSettings, private selected: string | undefined, private project: Project,
        private commit: (loops: RoadLoop[], id?: string) => void, private message: (text: string) => void,
        private refresh: (id?: string) => void) {
        this.loops = settings.loops || [];
        this.curve = createRoadCurve(settings);
        this.length = settings.points.length >= 2 ? this.curve.getLength() : 0;
        if (!this.loops.some(l => l.id === this.selected)) this.selected = this.loops[0]?.id;
    }

    private save(loops: RoadLoop[], id?: string) {
        const error = checkLoops({ ...this.settings, loops });
        if (error) { this.refresh(this.selected); this.message(error); return; }
        this.commit(loops, id);
    }

    render(panel: HTMLElement) {
        const button = (text: string, run: () => void, active = false) => {
            const b = document.createElement("button");
            b.type = "button";
            b.style.cssText = style + ";cursor:pointer;" + (active ? "color:#ffe0aa;border-color:#f3a444;background:#47331d" : "");
            b.textContent = text;
            b.onclick = run;
            panel.append(b);
            return b;
        };
        if (!this.length) { panel.append("Dibuja una pista antes de añadir un loop."); return; }
        button(this.moving ? "Cancelar traslado" : "Pincel de loop 360°", () => this.refresh(this.selected), !this.moving);
        const help = document.createElement("span");
        help.style.cssText = "color:#bac6d3;font:12px/1.45 system-ui";
        const run = newRoadLoop(this.settings.width, 0).entry;
        help.textContent = this.moving ? "Toca otra recta para mover el loop seleccionado." :
            "Toca una recta para crear un loop. Deja unos " + run + " m libres a cada lado. Toca su número para editarlo.";
        panel.append(help);
        const ordered = [...this.loops].sort((a, b) => a.u - b.u);
        const l = ordered.find(item => item.id === this.selected);
        if (!l) return;
        const list = document.createElement("div");
        list.style.cssText = "display:grid;gap:5px;max-height:136px;overflow:auto;font:12px system-ui";
        panel.append(list);
        ordered.forEach((item, i) => {
            const b = button("Loop " + (i + 1) + "  ·  " + (item.u * this.length).toFixed(1) + " m  ·  R " + item.radius + " m",
                () => this.refresh(item.id), item.id === this.selected);
            list.append(b);
        });
        const canvas = document.createElement("canvas");
        canvas.width = 540; canvas.height = 280;
        canvas.style.cssText = "width:100%;background:#121b22;border-radius:9px";
        panel.append(canvas);
        const summary = document.createElement("div");
        summary.style.cssText = "font:12px/1.5 system-ui;color:#b9d4df";
        panel.append(summary);
        const replace = (next: RoadLoop) => ordered.map(item => item.id === l.id ? next : item);
        const preview = (next: RoadLoop) => {
            const settings = { ...this.settings, loops: replace(next) };
            const error = checkLoops(settings);
            if (error) { summary.textContent = error; return; }
            const h = evaluateRoadHeight(next.u, settings, this.length).height;
            summary.textContent = "Altura local de entrada " + h.toFixed(1) + " m · Salida " + (h + next.rise).toFixed(1) + " m";
            const path = loopPath(settings);
            const { start, end } = path.spans.find(f => f.loop.id === next.id)!;
            const ctx = canvas.getContext("2d")!;
            ctx.clearRect(0, 0, 540, 280);
            const dir = this.curve.getTangentAt(next.u);
            const origin = this.curve.getPointAt(next.u);
            const scale = Math.min(195 / (next.radius * 2 + Math.abs(next.rise)), 445 / (Math.max(next.entry, next.radius) + Math.max(next.exit, next.radius)));
            const x = 270 + (Math.max(next.entry, next.radius) - Math.max(next.exit, next.radius)) * scale / 2;
            const y = 230 + Math.min(0, next.rise) * scale;
            ctx.lineCap = "round";
            for (const [a, b, color] of [[start - next.entry, start, "#64e9b2"], [start, end, accent], [end, end + next.exit, "#70baff"]] as const) {
                ctx.beginPath();
                for (let i = 0; i <= 96; i++) {
                    const p = path.frame(THREE.MathUtils.lerp(a, b, i / 96) / path.length).center3D.sub(origin);
                    const side = (p.z * dir.x - p.x * dir.z) * scale;
                    ctx.lineTo(x + p.dot(dir) * scale + side * 0.32, y - (p.y - h) * scale + side * 0.22);
                }
                ctx.strokeStyle = color; ctx.lineWidth = 9; ctx.stroke();
            }
            ctx.font = "bold 21px system-ui";
            ctx.fillStyle = "#64e9b2"; ctx.fillText("Entrada", 16, 36);
            ctx.fillStyle = "#70baff"; ctx.fillText("Salida", 456, 36);
        };
        preview(l);
        const field = (key: "u" | "radius" | "entry" | "exit" | "gap" | "rise", title: string, min: number, max: number) => {
            const row = document.createElement("div");
            row.style.cssText = "display:grid;grid-template-columns:1fr 75px;align-items:center;gap:3px;color:#d3dee8;font:12px system-ui";
            const factor = key === "u" ? this.length : 1;
            const input = document.createElement("input"), range = document.createElement("input");
            input.type = "number"; range.type = "range";
            input.style.cssText = style + ";width:100%;box-sizing:border-box";
            range.style.cssText = "width:100%;grid-column:1 / -1;accent-color:#ffa846";
            input.setAttribute("aria-label", title);
            range.setAttribute("aria-label", "Ajustar " + title);
            for (const el of [input, range]) {
                el.min = String(min); el.max = String(max); el.step = "0.1";
                el.value = (l[key] * factor).toFixed(1);
                const draft = () => ({ ...l, [key]: el.valueAsNumber / factor });
                el.oninput = () => {
                    if (!Number.isFinite(el.valueAsNumber)) return;
                    (el === input ? range : input).value = el.value;
                    preview(draft());
                };
                el.onchange = () => this.save(replace(draft()), l.id);
            }
            row.append(title, input, range);
            panel.append(row);
        };
        const assist = document.createElement("label");
        assist.style.cssText = "font:12px system-ui;color:#d3dee8";
        const enabled = document.createElement("input");
        enabled.type = "checkbox"; enabled.checked = l.assist !== false;
        enabled.onchange = () => this.save(replace({ ...l, assist: enabled.checked }), l.id);
        assist.append(enabled, " Asistir con W · A/D para cambiar de carril");
        panel.append(assist);
        field("radius", "Radio (m)", 6, 80);
        field("rise", "Desnivel de salida (m)", -40, 40);
        field("exit", "Transición de salida (m)", 8, Math.min(300, this.length));
        field("entry", "Transición de entrada (m)", 8, Math.min(300, this.length));
        field("gap", "Separación lateral (m)", 0.5, 12);
        field("u", "Posición en el trazado (m)", 0, this.length);
        button("Salida a la " + (l.side > 0 ? "derecha" : "izquierda") + " · Invertir", () => this.save(replace({ ...l, side: l.side === 1 ? -1 : 1 }), l.id));
        button("Mover con el pincel", () => { this.moving = true; help.textContent = "Toca otra recta para mover el loop seleccionado."; });
        button("Eliminar este loop", () => this.save(this.loops.filter(item => item.id !== l.id))).style.color = "#ffa7a7";
    }

    pointer(x: number, z: number, zoom: number, down: boolean) {
        if (!this.length) return;
        this.hover = undefined;
        if (!this.moving) for (const l of this.loops) {
            const p = this.curve.getPointAt(l.u);
            if (Math.hypot(x - p.x, z - p.z) * zoom < 15) {
                if (down) this.refresh(l.id);
                return;
            }
        }
        const n = Math.min(8192, Math.ceil(this.length));
        let best = Infinity, u = 0;
        for (let i = 0; i <= n; i++) {
            const p = this.curve.getPointAt(i / n);
            const d = Math.hypot(x - p.x, z - p.z);
            if (d < best) { best = d; u = i / n; }
        }
        if (best > this.settings.width / 2 + 6 / zoom) {
            if (down) this.message("Toca una recta de la pista.");
            return;
        }
        const item = this.moving ? { ...this.loops.find(l => l.id === this.selected)!, u } : newRoadLoop(this.settings.width, u);
        const loops = [...this.loops.filter(l => l.id !== item.id), item];
        if (down) this.save(loops, item.id);
        else this.hover = { u, valid: !checkLoops({ ...this.settings, loops }) };
    }

    draw(ctx: CanvasRenderingContext2D) {
        if (!this.length) return;
        ctx.save();
        ctx.font = "bold 12px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        const dot = (u: number, label: string, color: string) => {
            const p = this.curve.getPointAt(u), pt = this.project(p.x, p.z);
            ctx.beginPath(); ctx.arc(pt.x, pt.y, 13, 0, Math.PI * 2);
            ctx.fillStyle = "#14212c"; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
            ctx.fillStyle = color; ctx.fillText(label, pt.x, pt.y);
        };
        [...this.loops].sort((a,b) => a.u - b.u).forEach((l,i) => dot(l.u, String(i + 1), l.id === this.selected ? accent : "#fff"));
        if (this.hover) dot(this.hover.u, this.moving ? "↔" : "+", this.hover.valid ? "#64e9b2" : "#ff7777");
        ctx.restore();
    }
}
