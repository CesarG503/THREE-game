import { MathUtils } from "three";
import { bankAt, bankProfile, checkBanks, type BankSection } from "./RoadBanking";
import { createRoadCurve } from "./RoadPathPlanner";
import type { RoadTrackSettings } from "./RoadTrackData";

type Point = { x: number; z: number };
type Drag = { pointer: number; anchor: number; section: BankSection; edge?: "start" | "end"; fresh: boolean };
const style = "border-radius:6px;border:1px solid #465562;background:#24303b;color:#e3eef6;padding:6px;min-width:0;font:12px system-ui";
const color = (angle: number) => Math.abs(angle) >= 360 ? "#fbbf67" : angle < 0 ? "#c4a0ff" : "#5eead4";
const degrees = (a: number) => (Math.round(a * 10) / 10) + "°";
const sorted = (banks: BankSection[]) => [...banks].sort((a, b) => a.start - b.start);

export class RoadBankPanel {
    brush = false;
    private drag?: Drag;
    private preview?: BankSection;
    private curve;
    private samples;
    private length;
    private bar: HTMLCanvasElement;

    constructor(private settings: RoadTrackSettings, private selected: string | undefined, timeline: HTMLElement,
        private commit: (banks: BankSection[], selected?: string) => void,
        private select: (id?: string) => void, private redraw: () => void, private message: (s: string) => void) {
        this.curve = createRoadCurve(settings);
        this.length = this.curve.getLength();
        this.samples = this.curve.getSpacedPoints(Math.min(6000, Math.max(50, Math.ceil(this.length / 0.5))));
        this.bar = document.createElement("canvas");
        this.bar.style.cssText = "display:block;width:100%;height:38px;cursor:crosshair;touch-action:none";
        this.bar.setAttribute("aria-label", "Peraltes por tramo");
        this.bar.title = "Arrastra en la banda para crear un peralte o mueve sus extremos";
        timeline.replaceChildren(this.bar);
        const uAt = (e: PointerEvent) => {
            const box = this.bar.getBoundingClientRect();
            return MathUtils.clamp((e.clientX - box.left) / box.width, 0, 1);
        };
        this.bar.onpointerdown = e => {
            if (e.button !== 0) return;
            e.preventDefault();
            this.bar.setPointerCapture(e.pointerId);
            this.begin(e.pointerId, uAt(e), 8 / this.bar.clientWidth);
        };
        this.bar.onpointermove = e => {
            const u = uAt(e);
            const item = this.hit(u, 8 / this.bar.clientWidth);
            this.bar.style.cursor = item.edge ? "ew-resize" : item.section ? "grab" : "crosshair";
            this.move(e.pointerId, u);
        };
        this.bar.onpointerup = e => this.end(e.pointerId);
        this.bar.onlostpointercapture = e => this.cancel(e.pointerId);
    }

    sync(settings: RoadTrackSettings) {
        this.settings = settings;
    }

    private get banks() { return this.settings.banks ?? []; }
    private get visible() {
        return this.preview ? sorted([...this.banks.filter(b => b.id !== this.preview!.id), this.preview]) : sorted(this.banks);
    }
    private save(item: BankSection) {
        const banks = sorted([...this.banks.filter(b => b.id !== item.id), item]);
        const error = checkBanks({ ...this.settings, banks }, this.length);
        if (error) {
            this.preview = undefined;
            this.select(this.selected);
            this.message(error);
        } else this.commit(banks, item.id);
    }

    private hit(u: number, tolerance: number): { section?: BankSection; edge?: "start" | "end" } {
        for (const section of this.banks) {
            const edge = Math.abs(u - section.start) < Math.abs(u - section.end) ? "start" : "end";
            if (Math.abs(u - section[edge]) <= Math.min(tolerance, (section.end - section.start) * 0.3)) return { section, edge };
        }
        return { section: this.banks.find(b => u >= b.start && u <= b.end) };
    }
    private begin(pointer: number, u: number, tolerance: number) {
        this.message("");
        const { section, edge } = this.hit(u, tolerance);
        const item = section ?? { id: MathUtils.generateUUID(), start: u, end: u, angle: 30, hold: 0.3, assist: true, lift: true };
        this.drag = { pointer, anchor: u, section: item, edge, fresh: !section };
        this.preview = item;
        this.redraw();
    }
    private move(pointer: number, u: number) {
        const drag = this.drag;
        if (!drag || drag.pointer !== pointer) return;
        const { section, anchor, edge, fresh } = drag;
        const start = MathUtils.clamp(section.start + u - anchor, 0, 1 - (section.end - section.start));
        this.preview = fresh ? { ...section, start: Math.min(anchor, u), end: Math.max(anchor, u) }
            : edge ? { ...section, [edge]: edge === "start" ? Math.min(u, section.end) : Math.max(u, section.start) }
            : { ...section, start, end: Math.min(1, start + section.end - section.start) };
        this.redraw();
    }
    end(pointer: number) {
        const drag = this.drag, item = this.preview;
        if (!drag || drag.pointer !== pointer || !item) return;
        this.drag = undefined;
        if (!drag.fresh && Math.abs(item.start - drag.section.start) + Math.abs(item.end - drag.section.end) < 0.001)
            this.select(item.id);
        else this.save(item);
    }
    cancel(pointer: number) {
        if (this.drag?.pointer !== pointer) return;
        this.drag = this.preview = undefined;
        this.redraw();
    }

    onPlan(pointer: number, point: Point, zoom: number, down: boolean) {
        if (!this.brush || (!down && this.drag?.pointer !== pointer)) return false;
        let best = Infinity, u = 0;
        this.samples.forEach((p, i) => {
            const d = (p.x - point.x) ** 2 + (p.z - point.z) ** 2;
            if (d < best) { best = d; u = i / (this.samples.length - 1); }
        });
        if (down && Math.sqrt(best) > this.settings.width / 2 + 10 / zoom) {
            this.message("Empieza a arrastrar sobre la calzada.");
            return true;
        }
        if (down) this.begin(pointer, u, 9 / (zoom * this.length));
        else this.move(pointer, u);
        return true;
    }

    drawPlan(ctx: CanvasRenderingContext2D, project: (x: number, z: number) => { x: number; y: number }) {
        ctx.save();
        ctx.font = "bold 11px system-ui";
        ctx.textAlign = "center";
        const at = (u: number) => {
            const p = this.curve.getPointAt(MathUtils.clamp(u, 0, 1));
            return project(p.x, p.z);
        };
        for (const [i, b] of this.visible.entries()) {
            const active = b.id === (this.preview?.id ?? this.selected);
            const count = Math.max(2, Math.ceil((b.end - b.start) * this.length));
            ctx.beginPath();
            for (let j = 0; j <= count; j++) {
                const p = at(MathUtils.lerp(b.start, b.end, j / count));
                ctx.lineTo(p.x, p.y);
            }
            ctx.strokeStyle = color(b.angle);
            ctx.lineWidth = active ? 5 : 2;
            ctx.stroke();
            ctx.fillStyle = "#10222c";
            ctx.lineWidth = 2;
            for (const u of [b.start, b.end]) {
                const p = at(u);
                ctx.beginPath(); ctx.arc(p.x, p.y, active ? 7 : 4, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
            }
            const mid = at((b.start + b.end) / 2);
            const text = (i + 1) + " · " + degrees(b.angle);
            const w = ctx.measureText(text).width + 14;
            ctx.fillRect(mid.x - w / 2, mid.y - 27, w, 20);
            ctx.fillStyle = color(b.angle); ctx.fillText(text, mid.x, mid.y - 13);
        }
        ctx.restore();
    }

    drawBar(playhead: number) {
        const bar = this.bar, w = bar.clientWidth;
        if (!w) return;
        bar.width = w * 2; bar.height = 76;
        const c = bar.getContext("2d")!;
        c.scale(2, 2);
        c.fillStyle = "#15212b"; c.fillRect(0, 0, w, 38);
        c.font = "11px system-ui"; c.fillStyle = "#adbdcc"; c.textAlign = "center";
        if (!this.visible.length) c.fillText("Arrastra aquí para crear un peralte", w / 2, 23);
        for (const [i, b] of this.visible.entries()) {
            const x = b.start * w, width = (b.end - b.start) * w;
            const active = b.id === (this.preview?.id ?? this.selected);
            const ink = color(b.angle);
            c.fillStyle = ink + (active ? "44" : "22"); c.fillRect(x, 2, width, 34);
            c.fillStyle = ink;
            for (const edge of [x, x + width - 4]) c.fillRect(edge, 2, 4, 34);
            const label = this.drag && active ? ((b.end - b.start) * this.length).toFixed(1) + " m" : (i + 1) + " · " + degrees(b.angle);
            if (width > 28) c.fillText(label, x + width / 2, 17, width - 10);
            c.strokeStyle = ink; c.beginPath();
            const previewSettings = { ...this.settings, banks: [b] };
            for (let j = 0; j <= 100; j++) {
                const angle = bankAt(b.start + (b.end - b.start) * j / 100, previewSettings).degrees;
                c.lineTo(x + width * j / 100, 27 - 6 * Math.sin(MathUtils.degToRad(angle)));
            }
            c.stroke();
        }
        c.fillStyle = "#60a5fa"; c.fillRect(playhead * w, 0, 2, 38);
    }

    render(panel: HTMLElement) {
        const box = document.createElement("div");
        box.style.cssText = "display:grid;gap:9px;color:#d4e1eb;font:12px/1.4 system-ui;border-top:1px solid #47505a;padding-top:12px";
        panel.append(box);
        const title = document.createElement("strong");
        title.textContent = "Peralte por tramos";
        box.append(title);
        const button = (label: string, run: () => void, parent = box) => {
            const el = document.createElement("button"); el.type = "button";
            el.style.cssText = style + ";cursor:pointer"; el.textContent = label;
            el.onclick = run; parent.append(el); return el;
        };
        const brush = button("Pincel de peralte", () => {
            this.brush = !this.brush;
            paintBrush();
            this.message("");
            this.redraw();
        });
        const paintBrush = () => {
            brush.setAttribute("aria-pressed", String(this.brush));
            brush.textContent = this.brush ? "Pincel activo · Desactivar" : "Pincel de peralte";
            brush.style.background = this.brush ? "#126852" : "#24303b";
        };
        paintBrush();
        box.append("Arrastra sobre la pista con el pincel o dibuja en la banda bajo el perfil. Mueve un tramo por el centro o ajusta sus extremos.");
        const items = sorted(this.banks);
        const item = items.find(b => b.id === this.selected) ?? items[0];
        if (!item) return;
        this.selected = item.id;
        const list = document.createElement("div");
        list.style.cssText = "display:grid;gap:4px;max-height:132px;overflow:auto"; box.append(list);
        items.forEach((b,i) => {
            const label = "Tramo " + (i+1) + " · " + (b.start * this.length).toFixed(1) + "–" + (b.end * this.length).toFixed(1) + " m · " + degrees(b.angle);
            const btn = button(label, () => this.select(b.id), list);
            btn.style.borderLeft = "4px solid " + color(b.angle);
            if (item.id === b.id) btn.style.background = "#395268";
        });
        const sketch = document.createElement("canvas");
        sketch.width = 540; sketch.height = 180;
        sketch.style.cssText = "width:100%;background:#111a22;border-radius:8px"; box.append(sketch);
        const details = document.createElement("div"); box.append(details);
        const preview = (b: BankSection) => {
            const profile = bankProfile(b, this.settings);
            const settings = { ...this.settings, banks: [b] };
            const ctx = sketch.getContext("2d")!;
            ctx.clearRect(0, 0, 540, 180);
            ctx.font = "bold 20px system-ui"; ctx.textAlign = "center";
            for (let i = 0; i < 5; i++) {
                const angle = bankAt(MathUtils.lerp(b.start,b.end,i/4),settings).degrees;
                ctx.save(); ctx.translate(54 + 108 * i, 70);
                ctx.strokeStyle = "#405464"; ctx.beginPath(); ctx.arc(0,0,45,0,Math.PI*2); ctx.stroke();
                ctx.fillStyle = "#d1e1ef"; ctx.fillText(degrees(angle),0,80,101);
                ctx.rotate(-MathUtils.degToRad(angle));
                ctx.fillStyle = "#647784"; ctx.fillRect(-39,0,78,9);
                ctx.fillStyle = color(b.angle); ctx.fillRect(-39,-4,78,5);
                ctx.beginPath(); ctx.moveTo(0,-32); ctx.lineTo(9,-14); ctx.lineTo(-9,-14); ctx.fill();
                ctx.restore();
            }
            const error = checkBanks(settings, this.length);
            details.style.color = error ? "#ffbe82" : "#bacfdb";
            details.textContent = error || ((b.end - b.start) * this.length).toFixed(1) + " m · " +
                (Math.abs(b.angle) >= 360 ? Math.trunc(Math.abs(b.angle)/360) + (Math.abs(b.angle) < 720 ? " vuelta · " : " vueltas · ") : "") +
                "Elevación adicional " + profile.lift.toFixed(1) + " m";
            if (!error && b !== item) { this.preview = b; this.redraw(); }
        };
        preview(item);
        const save = (patch: Partial<BankSection>) => this.save({ ...item, ...patch });
        const presets = document.createElement("div");
        presets.style.cssText = "display:grid;grid-template-columns:repeat(3,1fr);gap:4px"; box.append(presets);
        for (const [label, angle] of [["Izq. −90°",-90],["Der. 90°",90],["Techo 180°",180],["Plano 0°",0],["Giro 360°",360],["Doble 720°",720]] as const)
            button(label, () => save({ angle }), presets);
        const number = (key: "start" | "end" | "angle" | "hold", name: string, min: number, max: number, factor = 1) => {
            const row = document.createElement("div");
            row.style.cssText = "display:grid;grid-template-columns:1fr 82px;gap:4px;align-items:center";
            const field = document.createElement("input"), slider = document.createElement("input");
            field.type = "number"; field.style.cssText = style;
            slider.type = "range"; slider.style.cssText = "grid-column:1/-1;width:100%;accent-color:#62e8c8";
            for (const el of [field,slider]) {
                el.setAttribute("aria-label", (el === field ? "" : "Ajustar ") + name);
                el.step = key === "start" || key === "end" ? "0.1" : "1";
                const rangeLimit = Math.max(360, Math.abs(item.angle));
                el.min = String(el === slider && key === "angle" ? -rangeLimit : min);
                el.max = String(el === slider && key === "angle" ? rangeLimit : max);
                el.value = String(+(item[key] * factor).toFixed(1));
                el.oninput = () => {
                    if (!Number.isFinite(el.valueAsNumber)) return;
                    (el === field ? slider : field).value = el.value;
                    preview({ ...item, [key]: el.valueAsNumber / factor });
                };
                el.onchange = () => save({ [key]: el.valueAsNumber / factor });
            }
            row.append(name, field);
            if (key === "angle" || key === "hold") row.append(slider);
            box.append(row);
        };
        number("angle","Ángulo del tramo (°)",-3600,3600);
        box.append("Cada 360° completa una vuelta. El signo cambia el sentido. El tramo termina con el peralte global.");
        button("Invertir el giro", () => save({ angle: -item.angle }));
        if (!bankProfile(item,this.settings).spin) number("hold","Zona constante (%)",0,80,100);
        number("start","Desde (m)",0,this.length,this.length);
        number("end","Hasta (m)",0,this.length,this.length);
        for (const [key,label] of [["lift","Elevar para dejar espacio al girar"],["assist","Asistencia con W · A/D para cambiar de carril"]] as const) {
            const row = document.createElement("label"), check = document.createElement("input");
            check.type = "checkbox"; check.checked = item[key]; check.onchange = () => save({ [key]: check.checked });
            row.append(check," " + label); box.append(row);
        }
        button("Eliminar peralte", () => this.commit(items.filter(b => b.id !== item.id))).style.color = "#ffaaa7";
    }
}
