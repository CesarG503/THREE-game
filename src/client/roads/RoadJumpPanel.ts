import { MathUtils } from "three";
import { RoadSectionBrush } from "./RoadSectionBrush";
import { checkJumps, newJump, type RoadJump, type RampTip } from "./RoadJumps";
import { evaluateRoadHeight, originalRoadHeight } from "./RoadPathPlanner";

type Side = "launch" | "landing";
type Metrics = { xForNorm(u: number): number; yForHeight(h: number): number; heightForY(y: number): number };
const sides = ["launch", "landing"] as const;
const edge = (side: Side) => (side === "launch" ? "start" : "end");
const colors = { launch: "#ffb64b", landing: "#56e4d3" };
const style =
    "background:#24303b;color:#edf4ff;border:1px solid #475867;border-radius:6px;min-width:0;padding:7px;font:12px system-ui";

export class RoadJumpPanel extends RoadSectionBrush<RoadJump> {
    side: Side = "launch";
    private estimate?: HTMLElement;
    private heightDrag?: { id: string; side: Side; pointer: number; y: number; rise: number };
    protected get sections() {
        return this.settings.jumps ?? [];
    }
    protected create(u: number) {
        return newJump(u, u, this.settings, this.length);
    }

    get current() {
        return this.sections.find((j) => j.id === this.selected) ?? this.sections[0];
    }
    get cursor() {
        return this.current?.[edge(this.side)];
    }
    setHeight(value: number) {
        const j = this.current;
        if (!j) return;
        const base = originalRoadHeight(j[edge(this.side)], this.settings, this.length).height;
        this.save({ ...j, [this.side]: { ...j[this.side], rise: value - base } });
    }

    // Ideal launch speed for the centre of the far lip under the bike's
    // 22 m/s² gravity. Steering, wheelbase and actual suspension can change it.
    private describe(j: RoadJump) {
        const a = this.curve.getPointAt(j.start),
            b = this.curve.getPointAt(j.end);
        const aim = this.curve.getTangentAt(j.start);
        const dx = b.x - a.x,
            dz = b.z - a.z,
            d = dx * aim.x + dz * aim.z;
        if (d <= 0 || Math.abs(dx * aim.z - dz * aim.x) > this.settings.width / 2)
            return "La salida apunta fuera de la recepción. Prueba con un tramo más recto.";
        const drop =
            originalRoadHeight(j.start, this.settings, this.length).height +
            j.launch.rise -
            originalRoadHeight(j.end, this.settings, this.length).height -
            j.landing.rise;
        const angle = MathUtils.degToRad(j.launch.angle);
        const height = drop + d * Math.tan(angle);
        if (height <= 0) return "Sube la salida o su ángulo para alcanzar la recepción.";
        const speed = (d * Math.sqrt(11 / height)) / Math.cos(angle);
        return "Velocidad de salida orientativa · " + speed.toFixed(1) + " m/s (" + Math.round(speed * 3.6) + " km/h)";
    }
    get visible() {
        const draft = this.preview;
        return draft
            ? [...this.sections.filter((j) => j.id !== draft.id), draft].sort((a, b) => a.start - b.start)
            : this.sections;
    }
    get profile() {
        return this.preview ? { ...this.settings, jumps: this.visible } : this.settings;
    }

    protected save(item: RoadJump) {
        if (!this.sections.some((j) => j.id === item.id)) {
            item = { ...newJump(item.start, item.end, this.settings, this.length), id: item.id };
        }
        const jumps = [...this.sections.filter((j) => j.id !== item.id), item].sort((a, b) => a.start - b.start);
        const error = checkJumps({ ...this.settings, jumps }, this.length);
        this.preview = undefined;
        if (error) {
            this.select(this.selected);
            this.message(error);
        } else this.commit(jumps, item.id);
    }

    beginHeight(pointer: number, x: number, y: number, m: Metrics) {
        let nearest = 12;
        for (const j of this.sections)
            for (const side of sides) {
                const u = j[edge(side)];
                const d = Math.hypot(
                    x - m.xForNorm(u),
                    y - m.yForHeight(evaluateRoadHeight(u, this.settings, this.length).height),
                );
                if (d >= nearest) continue;
                nearest = d;
                this.heightDrag = { id: j.id, side, pointer, y, rise: j[side].rise };
                this.preview = j;
            }
        return !!this.heightDrag;
    }
    moveHeight(pointer: number, y: number, m: Metrics) {
        const drag = this.heightDrag;
        if (!drag || drag.pointer !== pointer) return false;
        const j = this.sections.find((j) => j.id === drag.id)!;
        const rise = Math.round((drag.rise + m.heightForY(y) - m.heightForY(drag.y)) * 10) / 10;
        this.preview = { ...j, [drag.side]: { ...j[drag.side], rise } };
        this.redraw();
        return true;
    }
    finishHeight(pointer: number, cancel = false) {
        if (this.heightDrag?.pointer !== pointer) return false;
        this.side = this.heightDrag.side;
        const j = this.preview!;
        this.heightDrag = this.preview = undefined;
        if (cancel) this.redraw();
        else if (this.sections.includes(j)) this.select(j.id);
        else this.save(j);
        return true;
    }
    drawPlan(c: CanvasRenderingContext2D, project: (x: number, z: number) => { x: number; y: number }) {
        c.save();
        c.font = "bold 11px system-ui";
        c.textAlign = "center";
        for (const [i, j] of this.visible.entries()) {
            const active = (this.preview?.id ?? this.selected) === j.id;
            const point = (u: number) => {
                const p = this.curve.getPointAt(MathUtils.clamp(u, 0, 1));
                return project(p.x, p.z);
            };
            const a = point(j.start),
                b = point(j.end);
            c.strokeStyle = "#ffc66e";
            c.lineWidth = 2;
            c.setLineDash([4, 5]);
            c.beginPath();
            c.moveTo(a.x, a.y);
            c.lineTo(b.x, b.y);
            c.stroke();
            c.setLineDash([]);
            for (const side of sides) {
                const p = side === "launch" ? a : b;
                c.fillStyle = colors[side];
                c.strokeStyle = "#10202c";
                c.beginPath();
                c.arc(p.x, p.y, active ? 7 : 5, 0, Math.PI * 2);
                c.fill();
                c.stroke();
            }
            const x = (a.x + b.x) / 2,
                y = (a.y + b.y) / 2 - 18;
            const label = "Corte " + (i + 1) + " · " + ((j.end - j.start) * this.length).toFixed(1) + " m";
            const w = c.measureText(label).width + 14;
            c.fillStyle = "#101c28ed";
            c.fillRect(x - w / 2, y - 13, w, 19);
            c.fillStyle = "#ffcf83";
            c.fillText(label, x, y);
        }
        c.restore();
    }
    drawBar(playhead: number) {
        const item = this.preview ?? this.current;
        if (item && this.estimate && item.end > item.start) this.estimate.textContent = this.describe(item);
        const w = this.bar.clientWidth;
        if (!w) return;
        this.bar.width = 2 * w;
        this.bar.height = 76;
        const c = this.bar.getContext("2d")!;
        c.scale(2, 2);
        c.fillStyle = "#111d27";
        c.fillRect(0, 0, w, 38);
        c.font = "bold 11px system-ui";
        c.textAlign = "center";
        c.fillStyle = "#bad0dd";
        if (!this.visible.length) c.fillText("Arrastra aquí para abrir un corte", w / 2, 23);
        for (const [i, j] of this.visible.entries()) {
            const x = j.start * w,
                width = (j.end - j.start) * w;
            c.fillStyle = (this.preview?.id ?? this.selected) === j.id ? "#854a28" : "#493629";
            c.fillRect(x, 3, width, 32);
            for (const side of sides) {
                const from = (side === "launch" ? j.start - j.launch.run / this.length : j.end) * w;
                c.fillStyle = colors[side] + "38";
                c.fillRect(from, 11, (j[side].run * w) / this.length, 16);
                c.fillStyle = colors[side];
                c.fillRect(j[edge(side)] * w - 2, 3, 4, 32);
            }
            c.fillStyle = "white";
            if (width > 17)
                c.fillText(
                    width > 57 ? ((j.end - j.start) * this.length).toFixed(1) + " m" : String(i + 1),
                    x + width / 2,
                    23,
                    width - 7,
                );
        }
        c.fillStyle = "#60a5fa";
        c.fillRect(playhead * w, 0, 2, 38);
    }
    render(panel: HTMLElement) {
        const box = document.createElement("div");
        box.style.cssText = "display:grid;gap:9px;color:#c6d5de;font:12px/1.5 system-ui";
        panel.append(box);
        const button = (parent: HTMLElement, label: string, run: () => void) => {
            const b = document.createElement("button");
            b.type = "button";
            b.style.cssText = style + ";cursor:pointer";
            b.textContent = label;
            b.onclick = run;
            parent.append(b);
            return b;
        };
        const brush = button(box, "Pincel de cortes", () => {
            this.brush = !this.brush;
            paint();
            this.redraw();
        });
        const paint = () => {
            brush.setAttribute("aria-pressed", String(this.brush));
            brush.style.background = this.brush ? "#905219" : "#24303b";
            brush.textContent = this.brush ? "Pincel de cortes · Activo" : "Pincel de cortes";
        };
        paint();
        box.append(
            "Arrastra en la pista o en la banda bajo el perfil. Mueve el centro del corte o sus extremos. En el perfil, sube o baja los puntos naranja y turquesa.",
        );
        const item = this.current;
        if (!item) return;
        this.selected = item.id;
        const list = document.createElement("div");
        list.style.cssText = "display:grid;gap:4px;max-height:116px;overflow:auto";
        box.append(list);
        for (const [i, j] of this.sections.entries()) {
            const label =
                "Corte " +
                (i + 1) +
                " · " +
                (j.start * this.length).toFixed(1) +
                "–" +
                (j.end * this.length).toFixed(1) +
                " m";
            const b = button(list, label, () => this.select(j.id));
            b.setAttribute("aria-pressed", String(item === j));
            if (item === j) b.style.borderColor = colors.launch;
        }
        this.estimate = document.createElement("div");
        this.estimate.style.cssText =
            "font-weight:600;border-left:3px solid #66d2e5;padding:5px 9px;background:#1c303a";
        box.append(this.estimate);
        const field = (
            parent: HTMLElement,
            label: string,
            value: number,
            min: number,
            max: number,
            patch: (n: number) => RoadJump,
            slider = false,
        ) => {
            const row = document.createElement("label");
            row.style.cssText = "display:grid;grid-template-columns:1fr 78px;gap:3px;align-items:center";
            row.append(label);
            const input = document.createElement("input"),
                range = document.createElement("input");
            for (const el of slider ? [input, range] : [input]) {
                el.type = el === input ? "number" : "range";
                el.setAttribute("aria-label", (el === input ? "" : "Ajustar ") + label);
                el.style.cssText =
                    el === input ? style : "grid-column:1/-1;width:100%;color:inherit;accent-color:currentColor";
                el.step = "0.1";
                el.min = String(min);
                el.max = String(max);
                el.value = value.toFixed(1);
                el.oninput = () => {
                    if (!Number.isFinite(el.valueAsNumber) || el.valueAsNumber < min || el.valueAsNumber > max) return;
                    (el === input ? range : input).value = el.value;
                    const draft = patch(el.valueAsNumber);
                    if (draft.end > draft.start) {
                        this.preview = draft;
                        this.redraw();
                    }
                };
                el.onchange = () => {
                    if (el.value === "" || el.valueAsNumber < min || el.valueAsNumber > max) {
                        this.select(item.id);
                        this.message("Introduce un valor entre " + min + " y " + max + ".");
                        return;
                    }
                    this.save(patch(el.valueAsNumber));
                };
                row.append(el);
            }
            parent.append(row);
        };
        field(box, "Inicio del corte (m)", item.start * this.length, 0, this.length, (n) => ({
            ...item,
            start: n / this.length,
        }));
        field(box, "Fin del corte (m)", item.end * this.length, 0, this.length, (n) => ({
            ...item,
            end: n / this.length,
        }));
        for (const side of sides) {
            const name = side === "launch" ? "salida" : "recepción";
            const tip = item[side],
                u = item[edge(side)];
            const group = document.createElement("div");
            group.style.cssText =
                "display:grid;gap:6px;padding:9px;border-radius:8px;background:#151f28;color:" + colors[side];
            const title = document.createElement("strong");
            title.textContent = side === "launch" ? "↗ Salida" : "↘ Recepción";
            group.append(title);
            box.append(group);
            const edit = (key: keyof RampTip, n: number) => {
                this.side = side;
                return { ...item, [side]: { ...tip, [key]: n } };
            };
            const base = originalRoadHeight(u, this.settings, this.length).height;
            field(group, "Altura de " + name + " (m)", base + tip.rise, -80, 120, (n) => edit("rise", n - base));
            field(group, "Ángulo de " + name + " (°)", tip.angle, -50, 50, (n) => edit("angle", n), true);
            field(group, "Rampa de " + name + " (m)", tip.run, 2, this.length, (n) => edit("run", n));
        }
        box.append(
            "Los ángulos positivos suben y los negativos bajan en el sentido de marcha. La altura se mide en el perfil de la pista.",
        );
        button(box, "Eliminar corte y restaurar pista", () =>
            this.commit(this.sections.filter((j) => j !== item)),
        ).style.color = "#ffaba4";
    }
}
