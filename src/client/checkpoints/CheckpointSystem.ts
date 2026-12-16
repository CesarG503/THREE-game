import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { getStoredAuth } from "../platform/auth";
import { circuits, lapId, type Point } from "./CheckpointCircuit";

type Progress = {
    route: string;
    laps: number;
    visited: string[];
    passes: Record<string, number>;
};

const zero = new THREE.Vector3();
const centerProbe = new RAPIER.Ball(0.001);
const validCount = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0;

function readProgress(value: any, points: Point[], route: string): Progress {
    const ids = points.map(p => p.userData.uuid);
    const visited = value?.route === route && Array.isArray(value.visited) ? value.visited : [];
    const ordered = points[0]!.userData.logicProperties.ordered;
    const valid = visited.length < ids.length && new Set(visited).size === visited.length &&
        visited.every((id: string, index: number) => ordered ? ids[index] === id : ids.includes(id));
    return {
        route, laps: validCount(value?.laps) ? value.laps : 0,
        visited: valid ? [...visited] : [],
        passes: Object.fromEntries(ids.map(id => [id, validCount(value?.passes?.[id]) ? value.passes[id] : 0]))
    };
}

function routeKey(points: Point[]) {
    return JSON.stringify([points[0]!.userData.logicProperties.ordered, ...points.map(p => p.userData.uuid)]);
}

/** Each client detects its own contacts. Remote reports never activate local player effects. */
export class CheckpointSystem extends EventTarget {
    private local = new Map<string, Progress>();
    private remote = new Map<string, Map<string, Progress>>();
    private scoreboard?: HTMLElement;
    private inside = new Set<string>();
    private previous?: THREE.Vector3;
    private previousCollider?: RAPIER.Collider;
    private owner = "guest";
    testing = new Set<string>();

    constructor(private game: any) {
        super();
        try {
            this.owner = getStoredAuth()?.user.id || "guest:" + (localStorage.getItem("playerName") || "local");
        } catch { /* Private browsing can disable storage. */ }
    }

    clear() {
        this.scoreboard?.remove();
        this.scoreboard = undefined;
        this.local.clear();
        this.remote.clear();
        this.testing.clear();
        this.clearContacts();
    }

    private clearContacts() {
        this.previous = this.previousCollider = undefined;
        this.inside.clear();
    }

    private key(id: string) {
        const map = this.game.activePlatformMap?.id || this.game.roomId;
        return "veta.checkpoints." + JSON.stringify([this.owner, map, this.game.gameMode === "editor", id]);
    }

    private progress(points: Point[]) {
        const id = points[0]!.userData.logicProperties.circuitId;
        const route = routeKey(points);
        let state = this.local.get(id);
        if (state?.route === route) return state;
        if (!state) {
            try { state = JSON.parse(localStorage.getItem(this.key(id)) || "null"); } catch { /* Use memory. */ }
        }
        const result = readProgress(state, points, route);
        this.local.set(id, result);
        return result;
    }

    private save(id: string, state: Progress, pointId?: string, completed = false) {
        try { localStorage.setItem(this.key(id), JSON.stringify(state)); } catch { /* Use memory. */ }
        this.broadcast(id, state, { pointId, completed });
        this.refresh();
    }

    private broadcast(id: string, state: Progress, extra: { pointId?: string; completed?: boolean; request?: boolean } = {}) {
        this.game.networkManager?.sendPlayerAction?.("checkpointProgress", {
            id, state, editor: this.game.gameMode === "editor", ...extra
        });
    }

    reset(points: Point[]) {
        const id = points[0]!.userData.logicProperties.circuitId;
        const state = readProgress(null, points, routeKey(points));
        this.local.set(id, state);
        this.save(id, state);
    }

    standings(points: Point[]) {
        const id = points[0]!.userData.logicProperties.circuitId;
        const network = this.game.networkManager;
        const state = this.progress(points);
        const rows = [{ playerId: network?.playerId || "local", name: "Tú", ...state }];
        for (const [playerId, reports] of this.remote) {
            const report = reports.get(id);
            if (report?.route === state.route) {
                rows.push({ playerId, name: network?.remotePlayers?.get(playerId)?.playerName || playerId, ...report });
            }
        }
        return rows;
    }

    // Exchange a snapshot when the map or socket becomes ready. No replay of triggers.
    sync() {
        this.remote.clear();
        for (const [id, group] of circuits(this.game.sceneManager.scene)) {
            const points = group.filter(p => p.userData.logicProperties.checkpointEnabled);
            if (points.length) this.broadcast(id, this.progress(points), { request: true });
        }
        this.refresh();
    }

    leave(playerId: string) {
        if (this.remote.delete(playerId)) this.refresh();
    }

    private refresh() {
        this.dispatchEvent(new Event("change"));
        if (this.game.gameMode === "editor" || typeof document === "undefined") return;
        const visible = [...circuits(this.game.sceneManager.scene).values()]
            .filter(group => group[0]!.userData.logicProperties.showStandings)
            .map(group => group.filter(p => p.userData.logicProperties.checkpointEnabled))
            .filter(group => group.length);
        if (!visible.length) return;
        if (!this.scoreboard) {
            this.scoreboard = document.createElement("aside");
            this.scoreboard.setAttribute("aria-label", "Vueltas por jugador");
            this.scoreboard.style.cssText = "position:fixed;right:16px;top:15%;z-index:90;background:#0c191ee6;padding:12px;border:1px solid #36585e;border-radius:10px;color:white;font:13px/1.6 system-ui;pointer-events:none;max-width:40vw;overflow-wrap:anywhere";
            document.body.append(this.scoreboard);
        }
        this.scoreboard.replaceChildren();
        for (const points of visible) {
            const title = document.createElement("strong");
            title.style.color = "#6effc5";
            title.textContent = points[0]!.userData.logicProperties.circuitName;
            this.scoreboard.append(title);
            const rows = this.standings(points).sort((a, b) => b.laps - a.laps || b.visited.length - a.visited.length);
            for (const row of rows) {
                const line = document.createElement("div");
                line.textContent = `${row.name} · ${row.laps} ${row.laps === 1 ? "vuelta" : "vueltas"} · ${row.visited.length}/${points.length}`;
                this.scoreboard.append(line);
            }
        }
    }

    receive(playerId: string, data: any) {
        if (!playerId || playerId === this.game.networkManager?.playerId || !data?.state) return;
        if (data.editor !== (this.game.gameMode === "editor")) return;
        const points = circuits(this.game.sceneManager.scene).get(data.id)?.filter(p => p.userData.logicProperties.checkpointEnabled);
        if (!points?.length || data.state.route !== routeKey(points) || !validCount(data.state.laps)) return;
        const state = readProgress(data.state, points, data.state.route);
        if (!this.remote.has(playerId)) this.remote.set(playerId, new Map());
        this.remote.get(playerId)!.set(data.id, state);
        this.refresh();
        if (data.request === true) {
            this.broadcast(data.id, this.progress(points));
            return;
        }
        const point = points.find(p => p.userData.uuid === data.pointId);
        if (point) this.notify(playerId, point, state, data.completed === true, false);
    }

    private notify(playerId: string, point: Point, state: Progress, completed: boolean, local: boolean) {
        const { circuitId, pointSignal, lapSignal } = point.userData.logicProperties;
        const pointId = point.userData.uuid;
        const detail = { playerId, circuitId, pointId, local, laps: state.laps, passes: state.passes[pointId], completed };
        this.dispatchEvent(new CustomEvent("checkpoint", { detail }));
        if (completed) this.dispatchEvent(new CustomEvent("lap", { detail }));
        if (!local) return;
        const signals = new Set([pointId, pointSignal]);
        if (completed) {
            signals.add(lapId(circuitId));
            signals.add(lapSignal);
        }
        for (const signal of signals) if (signal) this.game.emitSignal(signal);
    }

    private enter(points: Point[], point: Point) {
        const props = point.userData.logicProperties;
        const id = point.userData.uuid;
        const state = this.progress(points);
        if (state.visited.includes(id)) return;
        const next = points[state.visited.length]!;
        if (props.ordered && next !== point) {
            if (props.showProgress) this.game.showToast?.(`Siguiente control · ${next.userData.logicProperties.name}`, "warning");
            return;
        }
        state.visited.push(id);
        state.passes[id] = (state.passes[id] || 0) + 1;
        const completed = state.visited.length === points.length;
        if (completed) {
            state.laps++;
            state.visited = [];
        }
        this.save(props.circuitId, state, id, completed);
        if (props.isCheckpoint) this.game.deathManager?.setCheckpoint(point.position.clone().add(new THREE.Vector3(0, 0.5, 0)));
        if (props.showProgress) {
            this.game.showToast?.(completed ? `${props.circuitName} · Vuelta ${state.laps} completada`
                : `${props.name} · ${state.visited.length}/${points.length} · Vuelta ${state.laps + 1}`, completed ? "success" : "info");
        }
        this.notify(this.game.networkManager?.playerId || "local", point, state, completed, true);
    }

    update(dt: number) {
        const game = this.game;
        const editing = game.gameMode === "editor" && !game.constructionMenu?.logicSystem?.configRuntime.isPlaying;
        if (game.character?.isDead || (editing && !this.testing.size)) {
            this.clearContacts();
            return;
        }
        const groups = circuits(game.sceneManager.scene);
        if (!groups.size) return this.clearContacts();
        const bike = game.vehicleSystem?.mounted?.userData.rigidBody;
        const player: RAPIER.Collider = bike?.numColliders() ? bike.collider(0) : game.character?.collider;
        if (!player?.isValid()) return this.clearContacts();
        const pos = new THREE.Vector3().copy(player.translation());
        const rot = player.rotation();
        const start = this.previousCollider === player && this.previous ? this.previous : pos;
        const delta = pos.clone().sub(start);
        // Sweep thin gates between frames, but don't trace across respawns and teleports.
        const sweep = delta.lengthSq() > 0 && delta.length() <= Math.max(5, dt * 250);
        const hits: { time: number; point: Point; points: Point[] }[] = [];
        const contacts = new Set<string>();
        for (const [id, group] of groups) {
            if (editing && !this.testing.has(id)) continue;
            const points = group.filter(p => p.userData.logicProperties.checkpointEnabled);
            for (const point of points) {
                const { uuid, originalScale: dims, rigidBody, logicProperties } = point.userData;
                const radius = Math.hypot(dims.x, dims.y, dims.z) / 2 + 4 + (sweep ? delta.length() : 0);
                if (point.position.distanceToSquared(pos) > radius * radius || !rigidBody?.isValid()) continue;
                const gate = rigidBody.collider(0).shape;
                const probe = logicProperties.detection === "center" ? centerProbe : player.shape;
                const touching = gate.intersectsShape(point.position, point.quaternion, probe, pos, rot);
                if (touching) contacts.add(uuid);
                if (this.inside.has(uuid)) continue;
                const crossing = sweep && probe.castShape(start, rot, delta, gate, point.position, point.quaternion, zero, 0, 1, true);
                if (touching || crossing) hits.push({ time: crossing ? crossing.time_of_impact : 1, point, points });
            }
        }
        this.previous = pos;
        this.previousCollider = player;
        this.inside = contacts;
        for (const hit of hits.sort((a, b) => a.time - b.time)) this.enter(hit.points, hit.point);
    }
}
