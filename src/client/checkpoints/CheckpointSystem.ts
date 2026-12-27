import { teamWinId, teamAllId } from "../../../server/shared/circuitRace";
import type { RaceResume } from "../../../server/shared/circuitRace";
import { roadTestPose } from "../roads/RoadCircuitTest";
import { RaceCourse } from "./RaceCourse";
import { RaceGuidance } from "./RaceGuidance";
import type { RaceCard } from "../ui/modules/RaceHUD";
import { CircuitRecovery } from "./CircuitRecovery";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { getStoredAuth } from "../platform/auth";
import { circuits, requiredForLap, recoveryPoint, lapId, finishId, winId, lapTime, type Point } from "./CheckpointCircuit";

type EditorTest = { roadId: string; slot?: number; count?: number; testId?: string; remove?: () => void };

type Progress = {
    route: string;
    goal: number;
    session?: string;
    finishPlace?: number;
    laps: number;
    lapElapsedMs: number;
    lapTimesMs: number[];
    passedAt: number;
    lastPointId?: string;
    visited: string[];
    passes: Record<string, number>;
};

const zero = new THREE.Vector3();
const centerProbe = new RAPIER.Ball(0.001);
const validCount = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0;

function readProgress(value: any, points: Point[], route: string): Progress {
    const routePoints = points.filter(requiredForLap);
    const ids = routePoints.map(p => p.userData.uuid);
    const visited = value?.route === route && Array.isArray(value.visited) ? value.visited : [];
    const { ordered, lapsToWin: goal } = points[0]!.userData.logicProperties;
    const loop = routePoints[0]?.userData.logicProperties.startFinish;
    const valid = (visited.length < ids.length || (loop && visited.length === ids.length)) && new Set(visited).size === visited.length &&
        visited.every((id: string, index: number) => ordered ? ids[index] === id : ids.includes(id));
    const laps = validCount(value?.laps) ? value.laps : 0;
    const times = Array.isArray(value?.lapTimesMs) ? value.lapTimesMs : [];
    return {
        route, laps, goal,
        session: value?.session,
        finishPlace: goal && laps === goal && validCount(value?.finishPlace) && value.finishPlace > 0 ? value.finishPlace : undefined,
        lapElapsedMs: valid && Number.isFinite(value?.lapElapsedMs) && value.lapElapsedMs >= 0 ? value.lapElapsedMs : 0,
        lapTimesMs: times.length <= laps && times.every((t: number) => validCount(t) && t > 0) ? [...times] : [],
        lastPointId: value?.route === route && points.some(p => recoveryPoint(p) && p.userData.uuid === value?.lastPointId)
            ? value.lastPointId : undefined,
        passedAt: validCount(value?.passedAt) ? value.passedAt : 0,
        visited: valid ? [...visited] : [],
        passes: Object.fromEntries(ids.map(id => [id, validCount(value?.passes?.[id]) ? value.passes[id] : 0]))
    };
}

function routeKey(points: Point[]) {
    const { ordered, lapsToWin, reversed } = points[0]!.userData.logicProperties;
    const route = points.filter(requiredForLap);
    const key = JSON.stringify([ordered, ...route.map(p => p.userData.uuid), ...(route[0]?.userData.logicProperties.startFinish ? ["return"] : [])]);
    // Even one or two mandatory gates have the same IDs in both directions.
    return (reversed ? "reverse:" : "") + (lapsToWin ? `race:${lapsToWin}:${key}` : key);
}

/** Each client detects its own contacts. Remote reports never activate local player effects. */
export class CheckpointSystem extends EventTarget {
    private nextHud = 0;
    private local = new Map<string, Progress>();
    private remote = new Map<string, Map<string, Progress & { name?: string }>>();
    private pendingFinishes = new Map<string, ReturnType<typeof setTimeout>>();
    private inside = new Set<string>();
    private previous?: THREE.Vector3;
    private previousCollider?: RAPIER.Collider;
    private owner = "guest";
    private wasSimulating = false;
    private offlineSession = THREE.MathUtils.generateUUID();
    testing = new Set<string>();
    private roadTests = new Map<string, EditorTest>();

    readonly recovery: CircuitRecovery;
    private guidance: RaceGuidance;

    constructor(private game: any) {
        super();
        this.recovery = new CircuitRecovery(game);
        this.guidance = new RaceGuidance(game);
        try {
            this.owner = getStoredAuth()?.user.id || "guest:" + (localStorage.getItem("playerName") || "local");
        } catch { /* Private browsing can disable storage. */ }
    }

    clear() {
        this.guidance.clear();
        this.recovery.clear();
        for (const timer of this.pendingFinishes.values()) clearTimeout(timer);
        this.pendingFinishes.clear();
        this.game.hud?.showRaceNotice?.();
        this.game.hud?.updateRaceStandings?.([]);
        this.local.clear();
        this.remote.clear();
        for (const test of this.roadTests.values()) test.remove?.();
        this.roadTests.clear();
        this.testing.clear();
        this.wasSimulating = false;
        this.clearContacts();
    }

    private clearContacts() {
        this.guidance.pause();
        this.previous = this.previousCollider = undefined;
        this.inside.clear();
    }

    private key(id: string) {
        const map = this.game.activePlatformMap?.id || this.game.roomId;
        const suffix = this.race(id) === undefined ? "" : "." + (this.game.networkManager?.playerId || "local");
        return "veta.checkpoints." + JSON.stringify([this.owner, map, this.game.gameMode === "editor", id]) + suffix;
    }

    private race(id: string): string | null | undefined {
        return this.game.roomDay?.raceSession?.(id);
    }

    private running(id: string) {
        const net = this.game.networkManager;
        if (net?.play && (!this.game.roomDay?.linked || !net.isConnected || net.awaitingMatch)) return false;
        const session = this.race(id);
        return session === undefined || !!session && this.game.roomDay.status === "playing";
    }

    testGrid(id: string) {
        const test = this.roadTests.get(id);
        if (!test) return;
        const road = this.game.resolveObject3D(test.roadId);
        if (road) return roadTestPose(road, test.slot ?? 0, test.count ?? 1);
    }

    // Resolve only at an incident. The lap cursor is authoritative even when
    // distance-based rescue is disabled or a death interrupted its animation.
    raceReturn() {
        const game = this.game;
        const editing = game.gameMode === "editor" && !game.constructionMenu?.logicSystem?.configRuntime?.isPlaying;
        if (game.playSession?.stage === "lobby" || (editing && !this.testing.size)) return;
        if (game.networkManager?.play && game.roomDay?.status !== "playing") return;
        const candidates: { point: Point; state: Progress; managed: boolean; atStart: boolean }[] = [];
        for (const [id, group] of circuits(game.sceneManager.scene)) {
            if ((editing && !this.testing.has(id)) || !this.running(id)) continue;
            const points = group.filter(p => p.userData.logicProperties.checkpointEnabled);
            const first = points.find(requiredForLap);
            if (!first) continue;
            const managed = !!this.race(id) || this.testing.has(id);
            if (!managed && !first.userData.logicProperties.lapsToWin) continue;
            const state = this.progress(points);
            if (state.goal && state.laps >= state.goal) continue;
            const last = points.find(p => p.userData.uuid === state.lastPointId && recoveryPoint(p));
            if (!last && !managed && !state.visited.length) continue;
            const point = last ?? first;
            if (!points.some(recoveryPoint)) continue;
            candidates.push({ point, state, managed, atStart: !last });
        }
        candidates.sort((a,b) => Number(b.managed) - Number(a.managed) || b.state.passedAt - a.state.passedAt);
        const best = candidates[0];
        if (best?.atStart && candidates[1]?.managed === best.managed && !best.state.passedAt) return;
        return best;
    }

    // A new start has a unique session even when it repeats in the same graph.
    // Reconnect restores the server cursor, without replaying lap effects.
    installRaces(changed: string[], resume?: RaceResume[]) {
        if (changed.length) {
            this.clearContacts();
            this.guidance.clear();
            this.recovery.clear();
        }
        const groups = circuits(this.game.sceneManager.scene);
        for (const id of changed) {
            clearTimeout(this.pendingFinishes.get(id));
            this.pendingFinishes.delete(id);
            for (const reports of this.remote.values()) reports.delete(id);
            this.local.delete(id);
        }
        for (const row of resume ?? []) {
            const points = groups.get(row.id)?.filter(p => p.userData.logicProperties.checkpointEnabled);
            if (!points?.length) continue;
            const current = this.progress(points);
            if (row.laps === current.laps && row.finishPlace === current.finishPlace &&
                JSON.stringify(row.visited) === JSON.stringify(current.visited)) continue;
            clearTimeout(this.pendingFinishes.get(row.id));
            this.pendingFinishes.delete(row.id);
            const restored = readProgress({ ...current, ...row }, points, current.route);
            // A server resume can have a valid lap cursor but no browser cache.
            // A rejected mandatory crossing must not remain a respawn target.
            const last = points.find(p => p.userData.uuid === restored.lastPointId);
            if (!last || requiredForLap(last)) {
                const eligible = new Set(points.filter(recoveryPoint).map(p => p.userData.uuid));
                restored.lastPointId = [...restored.visited].reverse().find(key => eligible.has(key));
            }
            this.local.set(row.id, restored);
            this.persist(row.id, restored);
        }
        if (changed.length) {
            // One snapshot request for a late participant. Fresh sessions start empty.
            if (resume) this.sync();
            else this.refresh();
        }
    }

    private session(points: Point[]) {
        const session = this.race(points[0]!.userData.logicProperties.circuitId);
        if (session !== undefined) return session || "waiting";
        if (this.game.gameMode === "editor" || !points[0]!.userData.logicProperties.lapsToWin) return;
        return this.game.networkManager?.raceSession || this.offlineSession;
    }

    private progress(points: Point[]) {
        const id = points[0]!.userData.logicProperties.circuitId;
        const route = routeKey(points);
        let state = this.local.get(id);
        const session = this.session(points);
        if (state?.route === route && state.session === session) return state;
        if (!state || state.session !== session) {
            try { state = JSON.parse(localStorage.getItem(this.key(id)) || "null"); } catch { /* Use memory. */ }
        }
        const finite = points[0]!.userData.logicProperties.lapsToWin > 0;
        if (state && (state.session !== session || (state.route !== route && (finite || state.goal)))) state = undefined;
        clearTimeout(this.pendingFinishes.get(id));
        this.pendingFinishes.delete(id);
        const result = readProgress(state, points, route);
        result.session = session;
        this.local.set(id, result);
        return result;
    }

    private persist(id: string, state: Progress) {
        try { localStorage.setItem(this.key(id), JSON.stringify(state)); } catch { /* Use memory. */ }
    }

    private save(id: string, state: Progress, pointId?: string, completed = false) {
        this.persist(id, state);
        this.broadcast(id, state, { pointId, completed });
        this.refresh();
    }

    private broadcast(id: string, state: Progress, extra: { pointId?: string; completed?: boolean; request?: boolean } = {}) {
        const session = this.race(id);
        if (session !== undefined) {
            if (!session) return;
            if (extra.pointId && this.game.roomDay.localGate(id, session, extra.pointId, state.laps,
                (_completed: boolean, place?: number) => { state.finishPlace = place; })) {
                this.persist(id, state);
                return;
            }
        }
        const test = this.roadTests.get(id);
        if (test && !test.testId) return;
        this.game.networkManager?.sendPlayerAction?.("checkpointProgress", {
            testId: test?.testId,
            id, state, editor: this.game.gameMode === "editor", ...extra
        });
    }

    reset(points: Point[]) {
        this.guidance.clear();
        this.recovery.clear();
        const id = points[0]!.userData.logicProperties.circuitId;
        clearTimeout(this.pendingFinishes.get(id));
        this.pendingFinishes.delete(id);
        const state = readProgress(null, points, routeKey(points));
        state.session = this.session(points);
        this.local.set(id, state);
        this.save(id, state);
    }

    standings(points: Point[]) {
        const id = points[0]!.userData.logicProperties.circuitId;
        const network = this.game.networkManager;
        const state = this.progress(points);
        const localId = network?.playerId || "local";
        const rows = [{ playerId: localId, name: "Tú", ...state }];
        for (const [playerId, reports] of this.remote) {
            const report = reports.get(id);
            if (report?.route === state.route) {
                rows.push({ ...report, playerId, name: network?.remotePlayers?.get(playerId)?.playerName || report.name || playerId });
            }
        }
        const { lapsToWin: goal, roadId, ordered, reversed } = points[0]!.userData.logicProperties;
        const road = roadId && this.game.resolveObject3D?.(roadId);
        const course = road?.geometry?.userData.roadRings > 1 ? RaceCourse.for(road) : undefined;
        const route = points.filter(requiredForLap);
        const racers = rows.map(row => {
            const local = row.playerId === localId;
            const actor = local ? this.game.character : network?.remotePlayers?.get(row.playerId);
            const position = local ? this.game.vehicleSystem?.mounted?.position ?? actor?.getPosition?.() : actor?.currentPosition;
            const marker = course && position ? course.project(position) : undefined;
            const skin = actor?.polygonModelSkin?.head?.material?.map?.image;
            // Checkpoint count and official finish order have priority. Compare
            // remaining road distance only between racers on the same leg.
            let remaining = 0;
            if (marker && ordered && row.visited.length && (!goal || row.laps < goal)) {
                const next = route[row.visited.length] ?? route[0]!;
                remaining = course!.project(next.position).u - marker.u;
                if (reversed) remaining = -remaining;
                if (road.roadSettings.closed && remaining < -0.001) remaining += 1;
            }
            return { ...row, local, skin, marker, remaining, course: course?.map };
        });
        // Keep the local player first for consumers, independent of their race position.
        const pending = (row: typeof racers[number]) => row.playerId === localId && this.pendingFinishes.has(id);
        const sorted = [...racers].sort((a, b) => b.laps - a.laps || b.visited.length - a.visited.length ||
            (a.finishPlace ?? Infinity) - (b.finishPlace ?? Infinity) ||
            Number(pending(a)) - Number(pending(b)) ||
            a.remaining - b.remaining || a.passedAt - b.passedAt || a.playerId.localeCompare(b.playerId));
        // An earlier finisher may already have left when we joined the room.
        let lastPlace = 0;
        const places = new Map(sorted.map(row => {
            lastPlace = row.finishPlace || lastPlace + 1;
            return [row.playerId, lastPlace];
        }));
        return racers.map(row => ({
            ...row, position: places.get(row.playerId)!, finished: goal > 0 && row.laps >= goal && !pending(row),
            bestLapMs: row.lapTimesMs.reduce((best, time) => best ? Math.min(best, time) : time, 0)
        }));
    }

    // Exchange a snapshot when the map or socket becomes ready. No replay of triggers.
    sync() {
        this.remote.clear();
        for (const [id, group] of circuits(this.game.sceneManager.scene)) {
            const points = group.filter(p => p.userData.logicProperties.checkpointEnabled);
            if (!points.length || this.race(id) === null) continue;
            const progress = this.progress(points);
            const previous = points.find(p => p.userData.uuid === progress.lastPointId);
            if (previous) this.recovery.remember(previous);
            if (points.some(requiredForLap)) this.broadcast(id, progress, { request: true });
        }
        this.refresh();
    }

    leave(playerId: string) {
        const reports = this.remote.get(playerId);
        if (!reports) return;
        // A finished racer's place must not be awarded again on disconnect.
        const groups = circuits(this.game.sceneManager.scene);
        for (const [id, report] of reports) {
            const goal = groups.get(id)?.[0]?.userData.logicProperties.lapsToWin;
            if (!goal || report.laps !== goal) reports.delete(id);
        }
        if (!reports.size) this.remote.delete(playerId);
        this.refresh();
    }

    refresh() {
        this.dispatchEvent(new Event("change"));
        if (this.game.hud?.updateRaceStandings) this.paintHud(circuits(this.game.sceneManager.scene));
    }

    private paintHud(groups: Map<string, Point[]>) {
        this.nextHud = performance.now() + 80;
        const cards: RaceCard[] = [];
        const editing = this.game.gameMode === "editor" && !this.game.constructionMenu?.logicSystem?.configRuntime?.isPlaying;
        for (const [id, group] of groups) {
            const { circuitName, lapsToWin, showStandings } = group[0]!.userData.logicProperties;
            if (this.race(id) === null || (editing ? !this.testing.has(id) : !showStandings)) continue;
            const points = group.filter(p => p.userData.logicProperties.checkpointEnabled);
            if (!points.some(requiredForLap)) continue;
            const rows = this.standings(points);
            const local = rows[0]!;
            const lap = Math.min(local.laps + 1, lapsToWin || Infinity);
            rows.sort((a,b) => a.position - b.position);
            const card: RaceCard = { id, title: circuitName, lines: [], lap, goal: lapsToWin,
                course: local.course, position: local.position, racers: rows, fieldSize: rows.at(-1)!.position };
            if (this.roadTests.has(id)) cards.unshift(card);
            else cards.push(card);
        }
        this.game.hud.updateRaceStandings(cards);
    }

    prepareTestTeleport(id: string) {
        this.guidance.clear();
        this.recovery.clear();
        this.clearContacts();
        for (const previous of this.roadTests.keys()) this.toggleTest(previous, false);
        for (const reports of this.remote.values()) reports.delete(id);
    }

    stopSharedTest(roadId: string, testId: string) {
        for (const [id, test] of this.roadTests) {
            if (testId && test.testId === testId && test.roadId === roadId) {
                this.toggleTest(id, false, undefined, true);
                return true;
            }
        }
        return false;
    }

    // Both H and the header control the same circuit, including its saved record.
    toggleTest(id: string, enabled = !this.testing.has(id), test?: EditorTest, remote = false) {
        if (enabled) {
            this.testing.add(id);
            if (test) {
                this.roadTests.set(id, test);
                const points = circuits(this.game.sceneManager.scene).get(id)?.filter(p => p.userData.logicProperties.checkpointEnabled);
                if (points?.some(requiredForLap)) this.broadcast(id, this.progress(points), { request: true });
            }
        } else {
            this.testing.delete(id);
            this.guidance.clear();
            const active = this.roadTests.get(id);
            this.roadTests.delete(id);
            active?.remove?.();
            if (active?.testId && !remote) {
                this.game.networkManager?.sendPlayerAction?.("editorCircuitTest", {
                    roadId: active.roadId, testId: active.testId, stop: true
                });
            }
            if (!this.testing.size) {
                this.clearContacts();
                this.recovery.clear();
            }
            this.game.hud?.showRaceNotice?.();
        }
        this.refresh();
    }

    receive(playerId: string, data: any) {
        if (!playerId || !data?.state) return;
        if (data.editor !== (this.game.gameMode === "editor")) return;
        const test = this.roadTests.get(data.id);
        if ((test && !test.testId) || test?.testId !== data.testId) return;
        const points = circuits(this.game.sceneManager.scene).get(data.id)?.filter(p => p.userData.logicProperties.checkpointEnabled);
        if (!points?.some(requiredForLap) || data.state.route !== routeKey(points) || !validCount(data.state.laps)) return;
        const goal = points[0]!.userData.logicProperties.lapsToWin;
        if (goal && data.state.laps > goal) return;
        const session = this.game.networkManager?.raceSession;
        const managed = this.race(data.id);
        if (managed !== undefined && (!managed || data.state.session !== managed)) return;
        if (managed === undefined && goal && !data.editor && session && data.state.session !== session) return;
        const point = points.find(p => p.userData.uuid === data.pointId && requiredForLap(p));
        if (data.pointId && !point) return;
        if (playerId === this.game.networkManager?.playerId) {
            // The ordered socket echo provides the same arrival order to every participant.
            const local = this.local.get(data.id);
            if (!point || !local || !data.receipt || !validCount(data.state.passedAt) ||
                local.laps !== data.state.laps || local.visited.length !== data.state.visited?.length) return;
            local.passedAt = data.state.passedAt;
            if (goal && local.laps === goal && validCount(data.state.finishPlace) && data.state.finishPlace > 0) {
                local.finishPlace = data.state.finishPlace;
            }
            this.persist(data.id, local);
            if (this.pendingFinishes.has(data.id)) this.confirmFinish(points, point, local);
            else this.refresh();
            return;
        }
        const state = readProgress(data.state, points, data.state.route);
        if (state.finishPlace) {
            // Reconnection reuses the finishing place, but the socket has a new player ID.
            for (const [id, reports] of this.remote) {
                const prior = reports.get(data.id);
                if (id !== playerId && prior?.route === state.route && prior.finishPlace === state.finishPlace) reports.delete(data.id);
            }
        }
        if (!this.remote.has(playerId)) this.remote.set(playerId, new Map());
        this.remote.get(playerId)!.set(data.id, { ...state, name: this.game.networkManager?.remotePlayers?.get(playerId)?.playerName });
        this.refresh();
        if (data.request === true) {
            if (!this.pendingFinishes.has(data.id)) this.broadcast(data.id, this.progress(points));
            return;
        }
        if (point) this.notify(playerId, points, point, state, data.completed === true, false);
    }

    private confirmFinish(points: Point[], point: Point, state: Progress) {
        const id = point.userData.logicProperties.circuitId;
        clearTimeout(this.pendingFinishes.get(id));
        this.pendingFinishes.delete(id);
        if (state !== this.local.get(id)) return;
        this.refresh();
        this.notify(this.game.networkManager?.playerId || "local", points, point, state, true, true);
    }

    private teamVictory(id: string) {
        return this.game.roomDay?.activeBlocks?.find(b => b.autoCircuit === id &&
            (b.listen === teamWinId(id) || b.listen === teamAllId(id)))?.listen;
    }

    showTeamResult(signal: string, role: string) {
        const id = signal.slice(signal.indexOf(":") + 1);
        if (this.teamVictory(id) !== signal) return;
        const props = circuits(this.game.sceneManager.scene).get(id)?.[0]?.userData.logicProperties;
        if (!props?.showProgress) return;
        const name = this.game.playerConfigManager?.getProfile(role)?.name || role;
        const reason = signal === teamAllId(id) ? "Todo el equipo en meta" : "Primer piloto en meta";
        // Offline the room runs synchronously inside the gate contact.
        queueMicrotask(() => this.game.hud?.showRaceNotice?.({
            id, title: "Victoria · " + name, lines: [props.circuitName, reason], accent:"#ffdc72"
        }, 8000));
    }

    private notify(playerId: string, points: Point[], point: Point, state: Progress, completed: boolean, local: boolean) {
        const { circuitId, circuitName, pointSignal, lapSignal, lapsToWin, showProgress, name } = point.userData.logicProperties;
        const pointId = point.userData.uuid;
        const rows = this.standings(points);
        const player = rows.find(row => row.playerId === playerId);
        if (!player) return;
        const { position, finished, bestLapMs } = player;
        const won = finished && position === 1;
        const lastLapMs = state.lapTimesMs.at(-1);
        const detail = { playerId, circuitId, pointId, local, laps: state.laps, passes: state.passes[pointId], completed,
            position, finished, won, lastLapMs, bestLapMs };
        this.dispatchEvent(new CustomEvent("checkpoint", { detail }));
        if (completed) this.dispatchEvent(new CustomEvent("lap", { detail }));
        if (finished) this.dispatchEvent(new CustomEvent("finish", { detail }));
        if (won) this.dispatchEvent(new CustomEvent("win", { detail }));
        const individual = won && !this.teamVictory(circuitId);
        if (showProgress && !local && individual && !rows[0]!.finished) {
            this.game.hud?.showRaceNotice?.({ title: `${player.name} ganó · ${circuitName}`, lines: [`Mejor vuelta ${lapTime(bestLapMs)}`] });
        }
        if (!local) return;
        if (showProgress) {
            const lap = `Vuelta ${state.laps + (completed ? 0 : 1)}${lapsToWin ? " de " + lapsToWin : ""}`;
            const title = finished ? (individual ? "¡Victoria!" : "¡Meta!") + " · " + lap
                : completed ? lap + (lastLapMs === bestLapMs ? " · Mejor vuelta" : " completada")
                : `${name} · ${state.visited.length}/${points.filter(requiredForLap).length} puntos`;
            const time = completed ? `${lapTime(lastLapMs)} · Mejor ${lapTime(bestLapMs)}` : lap;
            this.game.hud?.showRaceNotice?.({
                id: circuitId, title, lines: [time], position, fieldSize: Math.max(...rows.map(row => row.position)),
                accent: individual ? "#ffdc72" : undefined
            }, finished ? 8000 : 3200);
        }
        const signals = new Set([pointId, pointSignal]);
        const managed = this.race(circuitId) !== undefined;
        if (completed) {
            if (!managed) signals.add(lapId(circuitId));
            signals.add(lapSignal);
        }
        if (!managed && finished) signals.add(finishId(circuitId));
        if (!managed && won) signals.add(winId(circuitId));
        for (const signal of signals) {
            if (signal && !(managed && this.game.roomDay.listens(signal))) this.game.emitSignal(signal);
        }
    }

    private enter(points: Point[], point: Point, remainingMs: number, movement?: THREE.Vector3) {
        const props = point.userData.logicProperties;
        const id = point.userData.uuid;
        const state = this.progress(points);
        // A recovery-only contact is local, even when it comes before the
        // start or out of order. It never changes race times, ranking or signals.
        if (!requiredForLap(point)) {
            if (recoveryPoint(point)) {
                this.recovery.passed(point);
                state.lastPointId = id;
                this.persist(props.circuitId, state);
            }
            if (props.isCheckpoint) this.game.deathManager?.setCheckpoint(point.position.clone().add(new THREE.Vector3(0, 0.5, 0)));
            return;
        }
        const route = points.filter(requiredForLap);
        const loop = route[0]!.userData.logicProperties.startFinish;
        const returning = loop && state.visited.length === route.length && point === route[0];
        if (props.lapsToWin && state.laps >= props.lapsToWin) return;
        // Crossing back over the start while driving the wrong way is not
        // a failed lap attempt. Keep the travel warning in that case.
        const backwards = props.roadId && movement &&
            movement.dot(new THREE.Vector3(0, 0, props.reversed ? 1 : -1).applyQuaternion(point.quaternion)) < -0.001;
        if (backwards && this.race(props.circuitId)) return;
        if (!returning && state.visited.includes(id)) {
            // Re-crossing the stripe with an incomplete lap used to be silent.
            if (!backwards && loop && point === route[0]) {
                this.guidance.contact(point, state, route.find(p => !state.visited.includes(p.userData.uuid)));
            }
            return;
        }
        const next = route[state.visited.length] ?? route[0]!;
        if ((props.ordered || (loop && !state.visited.length)) && next !== point) {
            if (!backwards) this.guidance.contact(point, state, next);
            if (props.showProgress) this.game.hud?.showRaceNotice?.({ title: "Siguiente control", lines: [next.userData.logicProperties.name], accent: "#ffbf68" });
            return;
        }
        if (recoveryPoint(point)) {
            this.recovery.passed(point);
            state.lastPointId = id;
        }
        state.passedAt = Date.now();
        if (loop && !state.visited.length) state.lapElapsedMs = remainingMs;
        if (!returning) state.visited.push(id);
        state.passes[id] = (state.passes[id] || 0) + 1;
        const completed = loop ? !!returning : state.visited.length === route.length;
        if (completed) {
            state.laps++;
            state.lapTimesMs.push(Math.max(1, Math.round(state.lapElapsedMs - remainingMs)));
            state.lapElapsedMs = remainingMs;
            state.visited = loop && state.laps !== props.lapsToWin ? [id] : [];
        }
        this.guidance.contact(point, state);
        const waitForServer = (!this.roadTests.has(props.circuitId) || this.roadTests.get(props.circuitId)?.testId) && completed && state.laps === props.lapsToWin && this.game.networkManager?.isConnected && this.game.networkManager.playerId;
        if (waitForServer) {
            // A linked race never awards a provisional win on a network timeout.
            const managed = this.race(props.circuitId);
            this.pendingFinishes.set(props.circuitId, setTimeout(() => {
                if (!managed) this.confirmFinish(points, point, state);
                else if (managed === this.race(props.circuitId) && !this.game.networkManager.awaitingMatch)
                    this.game.networkManager.syncMatch(false);
            }, 2000));
        }
        this.save(props.circuitId, state, id, completed);
        if (props.isCheckpoint) this.game.deathManager?.setCheckpoint(point.position.clone().add(new THREE.Vector3(0, 0.5, 0)));
        if (!waitForServer) this.notify(this.game.networkManager?.playerId || "local", points, point, state, completed, true);
    }

    update(dt: number) {
        const game = this.game;
        const simulating = game.gameMode === "editor" && !!game.constructionMenu?.logicSystem?.configRuntime?.isPlaying;
        if (simulating !== this.wasSimulating) {
            this.guidance.clear();
            this.wasSimulating = simulating;
            if (!simulating) game.hud?.showRaceNotice?.();
            this.refresh();
        }
        const editing = game.gameMode === "editor" && !simulating;
        if (game.character?.isDead || (editing && !this.testing.size)) {
            this.clearContacts();
            return;
        }
        const groups = circuits(game.sceneManager.scene);
        for (const id of groups.keys()) if (!this.running(id)) groups.delete(id);
        if (game.hud?.updateRaceStandings && performance.now() >= this.nextHud &&
            (this.testing.size || this.game.gameMode !== "editor" || simulating)) this.paintHud(groups);
        if (this.recovery.suppressHits || game.vehicleSystem?.passengerRecovery) {
            this.clearContacts();
            for (const [id, group] of groups) {
                if (editing && !this.testing.has(id)) continue;
                const active = group.filter(p => p.userData.logicProperties.checkpointEnabled);
                if (!active.length) continue;
                const state = this.progress(active);
                if (active.some(requiredForLap) && (!state.goal || state.laps < state.goal)) state.lapElapsedMs += Math.max(0, dt * 1000);
                const body = game.vehicleSystem?.mounted?.userData.rigidBody;
                const collider = body?.numColliders() ? body.collider(0) : game.character.collider;
                if (!this.recovery.active && collider?.isValid()) {
                    for (const p of active) {
                        const gate = p.userData.rigidBody;
                        if (gate?.isValid() && gate.collider(0).shape.intersectsShape(p.position, p.quaternion,
                            collider.shape, collider.translation(), collider.rotation())) this.inside.add(p.userData.uuid);
                    }
                }
            }
            return;
        }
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
            if (!points.length) continue;
            const progress = this.progress(points);
            const goal = points[0]!.userData.logicProperties.lapsToWin;
            if (goal && progress.laps >= goal) continue;
            if (points.some(requiredForLap)) progress.lapElapsedMs += Math.max(0, dt * 1000);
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
        for (const hit of hits.sort((a, b) => a.time - b.time)) {
            this.enter(hit.points, hit.point, Math.max(0, (1 - hit.time) * dt * 1000), sweep ? delta : undefined);
        }
        this.guidance.update(dt, pos, groups, this.local, editing ? this.testing : undefined);
    }
}
