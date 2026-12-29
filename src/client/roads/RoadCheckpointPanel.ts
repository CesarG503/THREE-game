import { createVpButton } from "@viper/ui-components";
import { pointLabel, renderCheckpointRoles, renderCircuitDirection } from "../checkpoints/CheckpointRoles";
import { loopLayout } from "./RoadLoops";
import { addRecoveryZone, recoveryZones, renderRecoveryPanel } from "../checkpoints/RecoveryPanel";
import { MathUtils, Vector3, type Scene } from "three";
import { linkedPoints, maxRoadGates, roadGateFrame, roadGates, type RoadCheckpointSettings } from "./RoadCheckpoints";
import type { RoadTrackObject } from "./RoadTrackObject";

type XY = { x: number; y: number };

export class RoadCheckpointPanel {
    private placingZone = false;
    private drag?: { pointer: number; id: string; u: number };
    private markers: { id: string; pos: XY }[] = [];
    private get length(): number { return this.road.geometry.userData.roadLength || 0; }
    private get config() { return this.road.roadSettings.checkpoints; }

    constructor(private road: RoadTrackObject, private project: (x: number, z: number) => XY,
        private commit: (config: RoadCheckpointSettings) => void, private message: (text: string) => void) {}

    render(container: HTMLElement, playhead: () => number, select: (ids: string[]) => void, close: () => void, redraw: () => void) {
        const cfg = this.config ?? { enabled: false, count: Math.max(2, Math.min(64, Math.ceil(this.length / 50))), margin: 0.5, manual: [] };
        const panel = document.createElement("div");
        panel.className = "road-stack";
        container.append(panel);
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox"; checkbox.className = "vp-check";
        checkbox.checked = cfg.enabled;

        const label = document.createElement("label");
        label.className = "vp-check-row";
        label.append(checkbox, "Activar puntos de control");
        panel.append(label);
        checkbox.onchange = () => this.commit({ ...cfg, enabled: checkbox.checked });
        if (!cfg.enabled) {
            panel.append("Distribuye paredes atravesables por toda la pista y añade controles manuales sobre el trazado.");
            return;
        }
        const number = (title: string, value: number, max: number, step: number, change: (n: number) => void) => {
            const row = document.createElement("label");
            row.className = "road-field";
            const input = document.createElement("input");
            input.type = "number"; input.className = "vp-input";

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
        const button = (label: string, onClick: () => void) => createVpButton({ label, size: "xs", onClick });
        const settings = this.road.roadSettings;
        const gates = roadGates(settings, this.length);
        const summary = document.createElement("strong");
        summary.textContent = gates.length + " controles · " + this.length.toFixed(0) + " m de pista";
        panel.append(summary);
        renderCircuitDirection(panel, !!cfg.reversed, settings.closed && settings.points.length >= 3,
            reversed => this.commit({ ...cfg, reversed }));
        number("Cantidad automática", cfg.count, maxRoadGates, 1, n => this.commit({ ...cfg, count: Math.round(n) }));
        number("Margen por lado (m)", cfg.margin, 10, 0.1, n => this.commit({ ...cfg, margin: n }));
        const legend = document.createElement("div");
        legend.innerHTML = '<span class="road-auto">Automático</span> &nbsp; <span class="road-manual">Manual</span>';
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
            const remove = createVpButton({
                icon: "delete", variant: "danger", size: "xs", ariaLabel: "Eliminar punto manual",
                onClick: () => this.commit({ ...cfg, manual: cfg.manual.filter(m => m.id !== item.id) }),
            });
            row.append(remove);
        }
        const inspect = button("Editar todos en H", () => select(linkedPoints(this.road.parent as Scene, this.road.userData.uuid).map(p => p.userData.uuid)));
        inspect.classList.replace("vp-btn--secondary", "vp-btn--accent");
        inspect.disabled = !gates.length;
        panel.append(inspect);
        const points = linkedPoints(this.road.parent as Scene, this.road.userData.uuid)
            .sort((a, b) => a.userData.logicProperties.checkpointOrder - b.userData.logicProperties.checkpointOrder);
        if (points.length) {
            const picker = document.createElement("select");
            picker.setAttribute("aria-label", "Editar punto de control");
            picker.className = "vp-select";
            points.forEach((point, i) => picker.add(new Option(pointLabel(point, i), point.userData.uuid)));
            const roles = document.createElement("div");
            const showRoles = () => {
                const i = picker.selectedIndex;
                const point = points[i]!;
                roles.replaceChildren();
                renderCheckpointRoles(roles, [point], () => {
                    picker.options[i]!.text = pointLabel(point, i);
                    this.road.game.broadcastObjectUpdate(point);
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
