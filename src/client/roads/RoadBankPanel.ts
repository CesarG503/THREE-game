import { createVpButton, syncVpRange } from "@viper/ui-components";
import { MathUtils } from "three";
import { bankAt, bankProfile, checkBanks, type BankSection } from "./RoadBanking";
import { RoadSectionBrush } from "./RoadSectionBrush";
import type { RoadTrackSettings } from "./RoadTrackData";

type Point = { x: number; z: number };
const color = (angle: number) => Math.abs(angle) >= 360 ? "#fbbf67" : angle < 0 ? "#c4a0ff" : "#5eead4";
const degrees = (a: number) => (Math.round(a * 10) / 10) + "°";
const sorted = (banks: BankSection[]) => [...banks].sort((a, b) => a.start - b.start);

export class RoadBankPanel extends RoadSectionBrush<BankSection> {
    constructor(settings: RoadTrackSettings, selected: string | undefined, timeline: HTMLElement,
        commit: (banks: BankSection[], selected?: string) => void, select: (id?: string) => void,
        redraw: () => void, message: (s: string) => void) {
        super(settings,selected,timeline,commit,select,redraw,message,"Peraltes por tramo",
            "Arrastra en la banda para crear un peralte o mueve sus extremos");
    }
    protected create(u: number) {
        return { id: MathUtils.generateUUID(), start:u, end:u, angle:30, hold:0.3, assist:true, lift:true };
    }
    protected get sections() { return this.settings.banks ?? []; }
    private get visible() {
        return this.preview ? sorted([...this.sections.filter(b => b.id !== this.preview!.id), this.preview]) : sorted(this.sections);
    }
    protected save(item: BankSection) {
        const banks = sorted([...this.sections.filter(b => b.id !== item.id), item]);
        const error = checkBanks({ ...this.settings, banks }, this.length);
        if (error) {
            this.preview = undefined;
            this.select(this.selected);
            this.message(error);
        } else this.commit(banks, item.id);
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
        box.className = "road-stack";
        panel.append(box);
        const title = document.createElement("strong");
        title.textContent = "Peralte por tramos";
        box.append(title);
        const button = (label: string, run: () => void, parent = box) => {
            const el = createVpButton({ label, size: "xs", onClick: run });
            parent.append(el);
            return el;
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

        };
        paintBrush();
        box.append("Arrastra sobre la pista con el pincel o dibuja en la banda bajo el perfil. Mueve un tramo por el centro o ajusta sus extremos.");
        const items = sorted(this.sections);
        const item = items.find(b => b.id === this.selected) ?? items[0];
        if (!item) return;
        this.selected = item.id;
        const list = document.createElement("div");
        list.className = "road-scroll"; box.append(list);
        items.forEach((b,i) => {
            const label = "Tramo " + (i+1) + " · " + (b.start * this.length).toFixed(1) + "–" + (b.end * this.length).toFixed(1) + " m · " + degrees(b.angle);
            const btn = button(label, () => this.select(b.id), list);
            btn.style.borderLeft = "4px solid " + color(b.angle);
            btn.setAttribute("aria-pressed", String(item.id === b.id));
        });
        const sketch = document.createElement("canvas");
        sketch.width = 540; sketch.height = 180;
        sketch.className = "road-sketch"; box.append(sketch);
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
            details.classList.toggle("road-error", !!error);
            details.textContent = error || ((b.end - b.start) * this.length).toFixed(1) + " m · " +
                (Math.abs(b.angle) >= 360 ? Math.trunc(Math.abs(b.angle)/360) + (Math.abs(b.angle) < 720 ? " vuelta · " : " vueltas · ") : "") +
                "Elevación adicional " + profile.lift.toFixed(1) + " m";
            if (!error && b !== item) { this.preview = b; this.redraw(); }
        };
        preview(item);
        const save = (patch: Partial<BankSection>) => this.save({ ...item, ...patch });
        const presets = document.createElement("div");
        presets.className = "road-three"; box.append(presets);
        for (const [label, angle] of [["Izq. −90°",-90],["Der. 90°",90],["Techo 180°",180],["Plano 0°",0],["Giro 360°",360],["Doble 720°",720]] as const)
            button(label, () => save({ angle }), presets);
        const number = (key: "start" | "end" | "angle" | "hold", name: string, min: number, max: number, factor = 1) => {
            const row = document.createElement("div");
            row.className = "road-field";
            const field = document.createElement("input"), slider = document.createElement("input");
            field.type = "number"; field.className = "vp-input";
            slider.type = "range"; slider.className = "vp-range";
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
                    syncVpRange(slider);
                    preview({ ...item, [key]: el.valueAsNumber / factor });
                };
                el.onchange = () => save({ [key]: el.valueAsNumber / factor });
            }
            syncVpRange(slider);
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
            check.type = "checkbox"; check.className = "vp-check"; check.checked = item[key]; check.onchange = () => save({ [key]: check.checked });
            row.append(check," " + label); box.append(row);
        }
        button("Eliminar peralte", () => this.commit(items.filter(b => b.id !== item.id))).classList.add("road-error");
    }
}
