import { profileLabel } from "../platform/matchProfiles";
import { syncRaceFlow } from "./RoadRaceFlow";
import { pointLabel, renderCheckpointRoles, renderCircuitDirection } from "../checkpoints/CheckpointRoles";
import { loopLayout } from "./RoadLoops";
import { addRecoveryZone, recoveryZones, renderRecoveryPanel } from "../checkpoints/RecoveryPanel";
import { MathUtils, Vector3, type Scene } from "three";
import { linkedPoints, maxRoadGates, roadGateFrame, roadGates, type RoadCheckpointSettings } from "./RoadCheckpoints";
import type { RoadTrackObject } from "./RoadTrackObject";

type XY = { x: number; y: number };
const inputStyle = "border:1px solid #47515b;background:#20262b;color:#f1f5f9;border-radius:5px;padding:6px;font:inherit";

export class RoadCheckpointPanel {
    private placingZone = false;
    private drag?: { pointer: number; id: string; u: number };
    private markers: { id: string; pos: XY }[] = [];
    private get length(): number { return this.road.geometry.userData.roadLength || 0; }
    private get config() { return this.road.roadSettings.checkpoints; }

    constructor(private road: RoadTrackObject, private project: (x: number, z: number) => XY,
        private commit: (config: RoadCheckpointSettings) => void, private message: (text: string) => void) {}

    render(container: HTMLElement, playhead: () => number, select: (ids: string[]) => void, close: () => void, redraw: () => void) {
        const cfg: RoadCheckpointSettings = this.config ?? { enabled: false, count: Math.max(2, Math.min(64, Math.ceil(this.length / 50))), margin: 0.5, manual: [] };
        const panel = document.createElement("div");
        panel.style.cssText = "display:grid;gap:10px;color:#cbd5e1;font:12px/1.45 system-ui";
        container.append(panel);
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = cfg.enabled;
        checkbox.style.accentColor = "#49dcba";
        const label = document.createElement("label");
        label.style.cssText = "display:flex;align-items:center;gap:6px;font-weight:650;color:#7cedcf;cursor:pointer";
        label.append(checkbox, "Activar puntos de control");
        panel.append(label);
        const game = this.road.game;
        const roadId = this.road.userData.uuid;
        const existing = linkedPoints(this.road.parent as Scene, roadId);
        const goal = cfg.lapsToWin ?? existing[0]?.userData.logicProperties.lapsToWin ?? 1;
        const server = game.constructionMenu?.logicSystem?.gameConfig?.serverSettings;
        const profiles = server?.matchProfiles ?? [];
        checkbox.onchange = () => this.commit({ ...cfg, enabled: checkbox.checked,
            lapsToWin: cfg.lapsToWin ?? (goal || 1), autoFlow: cfg.autoFlow ?? true, victory: cfg.victory ?? "first" });
        if (!cfg.enabled) {
            panel.append("Distribuye paredes atravesables por toda la pista y añade controles manuales sobre el trazado.");
            return;
        }
        const number = (title: string, value: number, max: number, step: number, change: (n: number) => void) => {
            const row = document.createElement("label");
            row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:6px";
            const input = document.createElement("input");
            input.type = "number";
            input.style.cssText = inputStyle + ";width:68px";
            input.min = "0";
            input.max = String(max);
            input.step = String(step);
            input.value = String(value);
            input.onchange = () => {
                if (!Number.isFinite(input.valueAsNumber)) { input.value = String(value); return; }
                change(MathUtils.clamp(input.valueAsNumber, 0, max));
            };
            row.append(title, input);
            panel.append(row);
            return row;
        };
        const button = (text: string, click: () => void) => {
            const el = document.createElement("button");
            el.textContent = text;
            el.type = "button";
            el.style.cssText = inputStyle + ";cursor:pointer";
            el.onclick = click;
            return el;
        };
        const settings = this.road.roadSettings;
        const gates = roadGates(settings, this.length);
        const summary = document.createElement("strong");
        summary.textContent = gates.length + " controles · " + this.length.toFixed(0) + " m de pista";
        panel.append(summary);
        const race = document.createElement("section");
        race.style.cssText = "display:grid;gap:9px;padding:11px;border:1px solid #32615a;border-radius:9px;background:#112a2d";
        race.innerHTML = '<strong style="color:#74edd1;letter-spacing:1px;font-size:11px">CARRERA</strong>';
        panel.append(race);
        const laps = number("Vueltas para ganar", goal, 9999, 1, n => this.commit({ ...cfg, lapsToWin: Math.trunc(n) }));
        race.append(laps);
        const auto = document.createElement("input");
        auto.type = "checkbox";
        auto.checked = !!cfg.autoFlow;
        auto.style.accentColor = "#49dcba";
        auto.onchange = () => this.commit({ ...cfg, autoFlow:auto.checked,
            lapsToWin:auto.checked ? goal || 1 : goal, victory:cfg.victory ?? "first" });
        const row = document.createElement("label");
        row.style.cssText = label.style.cssText;
        row.append(auto, "Crear hilo automático en Play");
        race.append(row);
        const pick = (text:string, options:string[][], value:string, save:(v:string)=>void) => {
            const label = document.createElement("label");
            label.style.cssText = "display:grid;gap:3px;min-width:0";
            const el = document.createElement("select");
            el.style.cssText = inputStyle + ";min-width:0;width:100%";
            el.setAttribute("aria-label",text);
            for (const [key,title] of options) el.add(new Option(title,key));
            el.value = value;
            el.onchange = () => save(el.value);
            label.append(text,el);
            race.append(label);
        };
        const mode = cfg.victory ?? "first";
        if (cfg.autoFlow && goal) {
            pick("Victoria", [["first","Primer jugador en meta"],["team","Por rol · Primer piloto"],
                ["all","Por rol · Todos en meta"]], mode, v => this.commit({ ...cfg, victory:v as RoadCheckpointSettings["victory"] }));
            if (profiles.length || cfg.flowProfile) pick("Añadir hilo a", [["","Mapa principal"],["*","Todas las partidas"],
                ...profiles.map(p => [p.id,profileLabel(server,p)])], cfg.flowProfile ?? "", v => this.commit({ ...cfg, flowProfile:v }));
            const path = document.createElement("div");
            path.style.cssText = "padding:6px 4px;text-align:center;color:#a1dafe;background:#0a1b27;border-radius:5px;font-size:11px;font-weight:600";
            path.textContent = "▶ Inicio   →   " + (mode === "all" ? "Rol completo" : mode === "team" ? "Rol ganador" : "Victoria") + "   →   Fin";
            race.append(path);
        }
        const hint = document.createElement("span");
        hint.style.cssText = "color:#b3cdd1;font-size:11px";
        hint.textContent = !goal ? "0 vueltas permite correr sin límite y quita el hilo de victoria."
            : !cfg.autoFlow ? "Usa Emitir para iniciar esta pista desde tu propio flujo."
            : !gates.length ? "Añade al menos un control obligatorio para crear el hilo."
            : mode === "all" ? "Gana el primer rol cuyos integrantes presentes hayan completado todas las vueltas."
            : mode === "team" ? "El primer piloto que termina gana para todo su rol."
            : "Gana quien complete las vueltas y cruce la meta primero.";
        race.append(hint);
        const practice = document.createElement("small");
        practice.textContent = "Usa 0 vueltas para practicar sin límite.";
        if (goal) race.append(practice);
        const options = document.createElement("details");
        options.open = !!this.road.userData.raceOptionsOpen;
        options.ontoggle = () => { this.road.userData.raceOptionsOpen = options.open; };
        const heading = document.createElement("summary");
        heading.style.cssText = "color:#7cedcf;cursor:pointer;font-weight:600";
        heading.textContent = "Orden, avisos y señales";
        options.append(heading);
        const values = { ...existing[0]?.userData.logicProperties, ...cfg.options };
        for (const [key,text] of [["ordered","Exigir el orden de los puntos"],["showProgress","Mostrar avisos al jugador"],
            ["showStandings","Mostrar clasificación en partida"]] as const) {
            const label = document.createElement("label");
            label.style.cssText = "display:flex;gap:6px;align-items:center;margin:6px 0";
            const input = document.createElement("input");
            input.type = "checkbox";
            input.style.accentColor = "#49dcba";
            input.checked = values[key] ?? key !== "showStandings";
            input.onchange = () => this.commit({ ...cfg, options: { ...cfg.options, [key]:input.checked } });
            label.append(input,text);
            options.append(label);
        }
        const extra = document.createElement("label");
        extra.append("Señal adicional por vuelta");
        const signal = document.createElement("input");
        signal.style.cssText = inputStyle + ";box-sizing:border-box;width:100%;margin-top:4px";
        signal.maxLength = 64;
        signal.placeholder = "Opcional";
        signal.value = values.lapSignal || "";
        signal.onchange = () => this.commit({ ...cfg, options: { ...cfg.options, lapSignal:signal.value.trim() } });
        extra.append(signal);
        options.append(extra);
        race.append(options);
        renderCircuitDirection(panel, !!cfg.reversed, settings.closed && settings.points.length >= 3,
            reversed => this.commit({ ...cfg, reversed }));
        number("Cantidad automática", cfg.count, maxRoadGates, 1, n => this.commit({ ...cfg, count: Math.round(n) }));
        number("Margen por lado (m)", cfg.margin, 10, 0.1, n => this.commit({ ...cfg, margin: n }));
        const legend = document.createElement("div");
        legend.innerHTML = '<span style="color:#62f0cd">● Automático</span> &nbsp; <span style="color:#ffc16b">● Manual</span>';
        panel.append(legend);
        if (!this.length) panel.append("Dibuja primero el trazado de la pista.");
        else if (gates.length < cfg.count + cfg.manual.length) panel.append("Si coinciden controles, se conserva el manual salvo en la salida automática.");
        panel.append("Haz clic sobre la calzada para añadir un punto. Arrastra los naranjas para moverlos. Usa 0 automáticos para colocarlos todos a mano.");
        const add = button("Añadir en el cursor del perfil", () => {
            const settings = this.road.roadSettings;
            const extra = (settings.loops || []).reduce((s, l) => s + 2 * Math.PI * l.radius, 0);
            this.place(loopLayout(settings, this.length - extra).travelU(playhead()));
        });
        add.disabled = !this.length;
        panel.append(add);
        for (const item of [...cfg.manual].sort((a, b) => a.u - b.u)) {
            const row = number("Manual · distancia (m)", +(item.u * this.length).toFixed(2), this.length, 0.1, n => this.place(n / this.length, item.id));
            const remove = button("×", () => this.commit({ ...cfg, manual: cfg.manual.filter(m => m.id !== item.id) }));
            remove.setAttribute("aria-label", "Eliminar punto manual");
            row.append(remove);
        }
        const inspect = button("Editar todos en H", () => select(linkedPoints(this.road.parent as Scene, this.road.userData.uuid).map(p => p.userData.uuid)));
        inspect.style.background = "#15554c";
        inspect.disabled = !gates.length;
        panel.append(inspect);
        const points = existing
            .sort((a, b) => a.userData.logicProperties.checkpointOrder - b.userData.logicProperties.checkpointOrder);
        if (points.length) {
            const picker = document.createElement("select");
            picker.setAttribute("aria-label", "Editar punto de control");
            picker.style.cssText = inputStyle + ";width:100%";
            points.forEach((point, i) => picker.add(new Option(pointLabel(point, i), point.userData.uuid)));
            const roles = document.createElement("div");
            const showRoles = () => {
                const i = picker.selectedIndex;
                const point = points[i]!;
                roles.replaceChildren();
                renderCheckpointRoles(roles, [point], () => {
                    picker.options[i]!.text = pointLabel(point, i);
                    this.road.game.broadcastObjectUpdate(point);
                    if (cfg.autoFlow) syncRaceFlow(game, roadId, cfg);
                    this.road.game.checkpointSystem?.refresh();
                });
            };
            picker.onchange = showRoles;
            panel.append(picker, roles);
            showRoles();
        }
        renderRecoveryPanel(panel, this.road.game, points, {
            close, redraw, place: active => { this.placingZone = active; this.message(active ? "Haz clic donde quieras la zona. Ajusta su altura y tamaño en H." : ""); }
        });
    }

    private place(u: number, id: string = MathUtils.generateUUID()) {
        const cfg = this.config;
        if (!cfg?.enabled || !this.length || !Number.isFinite(u)) return;
        const manual = cfg.manual.filter(item => item.id !== id);
        if (manual.length >= maxRoadGates || manual.some(item => {
            const d = Math.abs(item.u - u);
            return (this.road.roadSettings.closed ? Math.min(d, 1 - d) : d) * this.length < 1;
        })) {
            this.message("Deja al menos 1 m entre puntos manuales. El máximo es de 128 controles.");
            return;
        }
        this.commit({ ...cfg, manual: [...manual, { id, u }] });
    }

    draw(ctx: CanvasRenderingContext2D) {
        this.markers = [];
        const cfg = this.config;
        if (!cfg?.enabled || !this.length) return;
        const settings = this.road.roadSettings;
        const center = this.road.userData.trackCenter;
        const manual = cfg.manual.map(m => m.id === this.drag?.id ? { ...m, u: this.drag.u } : m);
        const gates = roadGates({ ...settings, checkpoints: { ...cfg, manual } }, this.length);
        ctx.save();
        const zones = recoveryZones(this.road.game, "road:" + this.road.userData.uuid);
        for (const zone of zones) {
            const size = zone.userData.originalScale;
            ctx.beginPath();
            for (const [x, z] of [[-1,-1],[1,-1],[1,1],[-1,1]] as const) {
                const local = this.road.worldToLocal(zone.localToWorld(new Vector3(x * size.x / 2, 0, z * size.z / 2)));
                const p = this.project(local.x + center.x, local.z + center.z);
                ctx.lineTo(p.x, p.y);
            }
            ctx.closePath();
            ctx.fillStyle = "#ff88444d"; ctx.fill();
            ctx.strokeStyle = "#ff8844"; ctx.stroke();
        }
        ctx.font = "bold 11px system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const [i, gate] of gates.entries()) {
            const frame = roadGateFrame(this.road, gate.u);
            const at = (offset: number) => this.project(center.x + frame.center.x + offset * frame.across.x,
                center.z + frame.center.z + offset * frame.across.z);
            const half = frame.width / 2 + cfg.margin;
            const a = at(-half), b = at(half), pos = at(0);
            if (gate.manual) this.markers.push({ id: gate.slot.slice(7), pos });
            ctx.strokeStyle = gate.manual ? "#ffc16b" : "#62f0cd";
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
            ctx.fillStyle = "#101b22";
            ctx.beginPath(); ctx.arc(pos.x, pos.y, gates.length >= 100 ? 13 : 10, 0, Math.PI * 2); ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.fillStyle = ctx.strokeStyle;
            ctx.fillText(String(i + 1), pos.x, pos.y);
            if (i === 0 && settings.closed && settings.points.length >= 3) {
                const dir = new Vector3(0, 0, cfg.reversed ? 1 : -1).applyQuaternion(frame.rotation);
                const ahead = this.project(center.x + frame.center.x + dir.x, center.z + frame.center.z + dir.z);
                ctx.save();
                ctx.translate(pos.x, pos.y);
                ctx.rotate(Math.atan2(ahead.y - pos.y, ahead.x - pos.x));
                ctx.beginPath();
                ctx.moveTo(32, 0); ctx.lineTo(15, -8); ctx.lineTo(18, 0); ctx.lineTo(15, 8);
                ctx.closePath();
                ctx.strokeStyle = "#101b22"; ctx.lineWidth = 3; ctx.stroke();
                ctx.fillStyle = "#fff"; ctx.fill();
                ctx.restore();
            }
        }
        ctx.restore();
    }

    private nearest(x: number, z: number) {
        const center = this.road.userData.trackCenter;
        const positions = this.road.geometry.getAttribute("position");
        const last = (this.road.geometry.userData.roadRings ?? positions.count / 4) - 1;
        let best = Infinity, u = 0, ax = 0, az = 0;
        for (let i = 0; i <= last; i++) {
            const bx = center.x + (positions.getX(i * 4) + positions.getX(i * 4 + 1)) / 2;
            const bz = center.z + (positions.getZ(i * 4) + positions.getZ(i * 4 + 1)) / 2;
            if (i) {
                const dx = bx - ax, dz = bz - az;
                const t = MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
                const distance = Math.hypot(x - ax - dx * t, z - az - dz * t);
                if (distance < best) { best = distance; u = (i - 1 + t) / last; }
            }
            ax = bx; az = bz;
        }
        return { u, distance: best };
    }

    down(e: PointerEvent, pos: XY, world: { x: number; z: number }, zoom: number) {
        if (!this.config?.enabled || !this.length || e.button !== 0) return;
        if (this.placingZone) {
            const center = this.road.userData.trackCenter;
            const { u } = this.nearest(world.x, world.z);
            const frame = roadGateFrame(this.road, u);
            const pos = this.road.localToWorld(new Vector3(world.x - center.x, frame.center.y + 1, world.z - center.z));
            const point = linkedPoints(this.road.parent as Scene, this.road.userData.uuid)[0];
            if (point) addRecoveryZone(this.road.game, point, pos, this.road.quaternion.clone().multiply(frame.rotation));
            this.placingZone = false;
            this.commit(this.config);
            return;
        }
        const marker = this.markers.find(m => Math.hypot(m.pos.x - pos.x, m.pos.y - pos.y) <= 12);
        if (marker) {
            const item = this.config.manual.find(m => m.id === marker.id)!;
            this.drag = { pointer: e.pointerId, ...item };
            (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
        } else {
            const hit = this.nearest(world.x, world.z);
            if (hit.distance <= this.road.roadSettings.width / 2 + 5 / zoom) this.place(hit.u);
            else this.message("Haz clic sobre la calzada o usa el cursor del perfil.");
        }
    }

    move(pointer: number, world: { x: number; z: number }) {
        if (this.drag?.pointer !== pointer) return false;
        this.drag.u = this.nearest(world.x, world.z).u;
        return true;
    }

    end(pointer: number, save: boolean) {
        if (this.drag?.pointer !== pointer) return;
        const { id, u } = this.drag;
        this.drag = undefined;
        if (save) this.place(u, id);
    }
}
