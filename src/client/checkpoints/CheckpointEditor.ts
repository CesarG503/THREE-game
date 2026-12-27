import { editCheckpointSize, renameCheckpoint, type DimensionsPatch } from "./CheckpointEdit";
import { syncRaceFlow } from "../roads/RoadRaceFlow";
import { pointLabel, renderCheckpointRoles, renderCircuitDirection } from "./CheckpointRoles";
import { renderRecoveryPanel } from "./RecoveryPanel";
import * as THREE from "three";
import {
    CHECKPOINT, lapTime, normalizeLapGoal, selectedCheckpoints, requiredForLap, circuits,
    circuitSettings, reverseAfterStart, setCheckpointOrder, type Point, type CircuitSettings
} from "./CheckpointCircuit";
import type { CheckpointSystem } from "./CheckpointSystem";

const control = "min-width:0;background:#222a30;color:#e8f3f1;border:1px solid #455458;border-radius:5px;padding:6px;font:inherit;";
function row(parent: HTMLElement) {
    const el = document.createElement("div");
    el.style.cssText = "display:flex;align-items:center;gap:5px;min-width:0";
    parent.append(el);
    return el;
}

function button(parent: HTMLElement, title: string, action: () => void, active = false) {
    const el = document.createElement("button");
    el.type = "button";
    el.style.cssText = control + "cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" +
        (active ? "background:#105c50;border-color:#49d6b1;color:white;" : "");
    el.textContent = el.title = title;
    el.onclick = action;
    parent.append(el);
    return el;
}

function field(parent: HTMLElement, label: string, value: string, change: (v: string) => void, choices?: string[][]) {
    const wrapper = document.createElement("label");
    wrapper.style.cssText = "display:flex;flex-direction:column;gap:4px;flex:1;min-width:0;color:#bad0cc";
    wrapper.append(label);
    const el = choices ? document.createElement("select") : document.createElement("input");
    if (el instanceof HTMLSelectElement) {
        for (const [id, title] of choices!) el.add(new Option(title, id));
    } else el.maxLength = 64;
    el.style.cssText = control;
    el.value = value;
    el.onchange = () => change(el.value.trim());
    wrapper.append(el);
    parent.append(wrapper);
    return el;
}

function check(parent: HTMLElement, label: string, checked: boolean, change: (v: boolean) => void) {
    const wrap = document.createElement("label");
    wrap.style.cssText = "display:flex;align-items:center;gap:5px;cursor:pointer";
    const el = document.createElement("input");
    el.type = "checkbox";
    el.checked = checked;
    el.style.accentColor = "#47dcb0";
    el.onchange = () => change(el.checked);
    wrap.append(el, label);
    parent.append(wrap);
    return el;
}

export class CheckpointEditor {
    private overlay = new THREE.Group();
    private signature = "";
    private stats?: () => void;

    constructor(private game: any) {
        game.checkpointSystem?.addEventListener("change", () => this.stats?.());
    }

    render(container: HTMLElement, point: Point, inspector = false): HTMLElement | undefined {
        const game = this.game;
        const menu = game.constructionMenu;
        const system: CheckpointSystem = game.checkpointSystem;
        const scene = game.sceneManager.scene;
        const groups = circuits(scene);
        const props = point.userData.logicProperties;
        const id = props.circuitId;
        const points = groups.get(id);
        if (!points?.includes(point)) return;
        const index = points.indexOf(point);
        const active = points.filter(p => p.userData.logicProperties.checkpointEnabled);
        const box = document.createElement("section");
        box.setAttribute("aria-label", "Puntos de control");
        box.style.cssText = "display:flex;flex:none;flex-direction:column;gap:8px;color:#ebf6f3;font:12px/1.35 system-ui;text-align:left";
        container.append(box);

        const select = (p: Point, in3D = inspector) => {
            if (!in3D) return menu.selectLogicObject(p);
            if (menu.isVisible) menu.toggle();
            if (!game.editorExplorer.isVisible) game.editorExplorer.show();
            game.editorExplorer.switchTab("properties");
            game.editorSelection.selectSingle(p.userData.uuid, "checkpoint");
            if (!game.objectInspector.isVisible || game.objectInspector.selectedObject !== p) game.objectInspector.show(p);
            game.objectInspector.logicContainer.scrollIntoView({ block: "nearest" });
        };
        const redraw = () => {
            const next = this.render(container, point, inspector);
            if (next) box.replaceWith(next);
        };
        const commit = (list = [point]) => {
            list.forEach(p => game.broadcastObjectUpdate(p));
            menu.refreshLogicList();
            if (system.testing.size) system.refresh();
        };
        const shared = (patch: Partial<CircuitSettings>) => {
            for (const p of points) Object.assign(p.userData.logicProperties, patch);
            const cfg = settings?.checkpoints;
            if (cfg) {
                if (patch.lapsToWin != null) {
                    cfg.lapsToWin = patch.lapsToWin;
                    if (cfg.autoFlow) syncRaceFlow(game, props.roadId!, cfg);
                } else cfg.options = { ...cfg.options, ...patch };
                linkedRoad.syncTransformFromMesh(false);
                game.broadcastObjectUpdate(linkedRoad);
            }
            commit(points);
        };
        const move = (offset: number) => {
            points.splice(index, 1);
            points.splice(index + offset, 0, point);
            points.forEach((p, i) => p.userData.logicProperties.checkpointOrder = i + 1);
            commit(points);
            redraw();
        };
        const header = row(box);
        const title = document.createElement("strong");
        title.style.cssText = "flex:1;overflow-wrap:anywhere;color:#61e7c3";
        title.textContent = `${props.circuitName} · ${active.length} ${active.length === 1 ? "activo" : "activos"}`;
        header.append(title);
        const linkedRoad = props.roadId && game.resolveObject3D(props.roadId);
        if (linkedRoad) button(header, "Editar pista", () => menu.roadTrackEditor.openCheckpoints(linkedRoad), true);
        else button(header, "+ Punto", () => {
            const next = this.add(point, points);
            if (next) select(next, true);
        }, true);
        if (!inspector) button(header, "Editar en 3D", () => select(point, true));
        const list = document.createElement("div");
        list.style.cssText = "display:grid;gap:4px;max-height:154px;overflow:auto";
        box.append(list);
        points.forEach((p, i) => {
            const line = row(list);
            const name = button(line, pointLabel(p, i), () => select(p), p === point);
            name.style.cssText += "flex:1;text-align:left;";
            if (p !== point || linkedRoad) return;
            for (const [offset, label] of [[-1, "↑"], [1, "↓"]] as const) {
                const b = button(line, label, () => move(offset));
                b.disabled = !points[index + offset];
                b.title = offset < 0 ? "Adelantar punto" : "Atrasar punto";
                if (b.disabled) b.style.opacity = "0.35";
            }
        });
        requestAnimationFrame(() => { list.scrollTop = Math.max(0, index - 2) * 35; });
        const settings = linkedRoad?.roadSettings;
        renderCircuitDirection(box, !!props.reversed, !settings || (settings.closed && settings.points.length >= 3), reversed => {
            if (settings?.checkpoints) {
                // The road owns the order and must also reproduce it after a rebuild.
                settings.checkpoints.reversed = reversed;
                linkedRoad.syncTransformFromMesh();
                game.broadcastObjectUpdate(linkedRoad);
            } else {
                reverseAfterStart(points).forEach((p, i) => {
                    setCheckpointOrder(game, p, i + 1);
                    p.userData.logicProperties.reversed = reversed;
                });
            }
            commit(points);
            redraw();
        });
        const tabs = row(box);
        const content = document.createElement("div");
        content.style.cssText = "display:flex;flex-direction:column;gap:8px";
        box.append(content);
        const drawPoint = () => {
            const updateRace = () => {
                if (settings?.checkpoints?.autoFlow) syncRaceFlow(game, props.roadId!, settings.checkpoints);
            };
            const targets = inspector ? selectedCheckpoints(game, point) : [point];
            const apply = (patch: Partial<Point["userData"]["logicProperties"]>) => {
                for (const target of targets) Object.assign(target.userData.logicProperties, patch);
                commit(targets);
            };
            const fields = row(content);
            const name = field(fields, "Nombre del punto", props.name, value => {
                for (const target of targets) renameCheckpoint(game, target, value);
                commit(targets);
                game.editorExplorer?.renderTree();
                redraw();
            });
            if (name instanceof HTMLInputElement && targets.some(t => t.userData.logicProperties.name !== props.name)) {
                name.value = "";
                name.placeholder = "Varios nombres";
            }
            const detection = field(fields, "Detección", props.detection, value => {
                apply({ detection: value === "center" ? "center" : "touch" });
            }, [["touch", "Al tocar"], ["center", "Al entrar el centro"]]);
            if (targets.some(t => t.userData.logicProperties.detection !== props.detection)) detection.value = "";
            const checks = row(content);
            const enabled = check(checks, "Activo", props.checkpointEnabled, v => { apply({ checkpointEnabled: v }); updateRace(); redraw(); });
            const respawn = check(checks, "Usar para reaparecer", props.isCheckpoint, v => { apply({ isCheckpoint: v }); });
            enabled.indeterminate = targets.some(t => t.userData.logicProperties.checkpointEnabled !== props.checkpointEnabled);
            respawn.indeterminate = targets.some(t => t.userData.logicProperties.isCheckpoint !== props.isCheckpoint);
            renderCheckpointRoles(content, targets, () => { commit(targets); updateRace(); redraw(); });
            const signal = field(content, "Señal adicional al pasar", props.pointSignal, v => apply({ pointSignal: v }));
            if (signal instanceof HTMLInputElement && targets.some(t => t.userData.logicProperties.pointSignal !== props.pointSignal)) {
                signal.value = "";
                signal.placeholder = "Varias señales";
            }
            const dims = point.userData.originalScale;
            const sizes = row(content);
            sizes.style.cssText += ";display:grid;grid-template-columns:repeat(3,minmax(0,1fr))";
            const sync = (patch: DimensionsPatch, shape?: string) => {
                for (const target of targets) editCheckpointSize(game, target, patch, shape);
                if (game.objectInspector.selectedObject === point) {
                    game.objectInspector.syncTransformInputs();
                    game.objectInspector.updateGizmo();
                }
                commit(targets);
            };
            const shape = field(sizes, "Forma", dims.shapeType || "box", v => {
                sync({}, v);
                redraw();
            }, [["wall", "Pared"], ["box", "Caja"], ["sphere", "Esfera"]]);
            shape.parentElement!.style.gridColumn = "1 / -1";
            if (targets.some(t => t.userData.originalScale.shapeType !== dims.shapeType)) shape.value = "";
            const sphere = dims.shapeType === "sphere";
            for (const axis of sphere ? ["x"] : ["x", "y", "z"]) {
                const input = field(sizes, sphere ? "Radio (m)" : axis.toUpperCase() + " (m)", String(sphere ? dims.radius : dims[axis]), v => {
                    const size = Math.max(0.1, Math.min(10000, Number(v) || 0.1));
                    input.value = String(size);
                    sync({ [axis]: sphere ? size * 2 : size });
                });
                if (sphere) input.parentElement!.style.gridColumn = "1 / -1";
                input.dataset.checkpointSize = sphere ? "radius" : axis;
                if (input instanceof HTMLInputElement) {
                    input.type = "number";
                    input.step = input.min = "0.1";
                    input.placeholder = "Varios";
                    if (targets.some(t => Math.abs(t.userData.originalScale[axis] - dims[axis]) > 1e-6)) input.value = "";
                }
            }
            if (linkedRoad) {
                content.append("La pista define la posición y el orden. El ancho sigue la calzada hasta que lo edites.");
                const hasSphere = targets.some(t => t.userData.shapeType === "sphere");
                button(content, hasSphere ? "Usar paredes ajustadas a la pista" : "Recuperar ancho y giro de la pista", () => {
                    for (const target of targets) {
                        const logic = target.userData.logicProperties;
                        if (target.userData.shapeType === "sphere") {
                            target.userData.shapeType = logic.shapeType = "wall";
                        }
                        delete logic.roadWidth;
                        delete logic.roadRotationOffset;
                    }
                    linkedRoad.syncTransformFromMesh();
                    game.objectInspector.syncTransformInputs();
                    game.objectInspector.updateGizmo();
                    commit(targets);
                    redraw();
                });
                return;
            }
            const options = [...groups].map(([key, group]) => [key, group[0]!.userData.logicProperties.circuitName]);
            options.push(["new", "+ Crear otro circuito"]);
            field(content, targets.length > 1 ? "Mover puntos a" : "Mover este punto a", id, key => {
                const target = groups.get(key);
                let n = 1;
                while (options.some(option => option[1] === `Circuito ${n}`)) n++;
                const destination = circuitSettings(target?.[0]?.userData.logicProperties || { circuitName: `Circuito ${n}` });
                let order = target?.at(-1)?.userData.logicProperties.checkpointOrder || 0;
                for (const p of points) {
                    if (!targets.includes(p)) continue;
                    Object.assign(p.userData.logicProperties, destination);
                    setCheckpointOrder(game, p, ++order);
                }
                commit(targets);
                if (inspector) return game.objectInspector.show(point);
                redraw();
            }, options);
            button(content, "Eliminar este punto", () => {
                if (!confirm(`¿Eliminar ${props.name} del mapa?`)) return;
                game.deleteObjectByUuid(point.userData.uuid);
                game.networkManager?.sendEditorRemove(point.userData.uuid);
                const next = points[index + 1] || points[index - 1];
                if (next) select(next);
                else {
                    game.editorSelection.clear("checkpoint");
                    menu.selectedLogicObject = null;
                    menu.logicPropertiesPanel.replaceChildren();
                    menu.refreshLogicList();
            if (system.testing.size) system.refresh();
                }
            }).style.color = "#ff9f95";
        };
        const drawCircuit = () => {
            const circuitInput = field(content, "Nombre del circuito", props.circuitName, v => {
                if ([...groups].some(([key, group]) => key !== id && group[0]!.userData.logicProperties.circuitName === v)) {
                    game.showToast("Ese nombre ya está en uso", "warning");
                } else if (v) {
                    shared({ circuitName: v });
                    title.textContent = `${props.circuitName} · ${active.length} ${active.length === 1 ? "activo" : "activos"}`;
                }
                circuitInput.value = props.circuitName;
            });
            const goal = field(content, "Vueltas para ganar (0 = sin límite)", String(props.lapsToWin), value => {
                const lapsToWin = normalizeLapGoal(value);
                goal.value = String(lapsToWin);
                if (lapsToWin === props.lapsToWin) return;
                shared({ lapsToWin });
            }) as HTMLInputElement;
            goal.type = "number";
            goal.min = "0";
            goal.max = "9999";
            goal.step = "1";
            check(content, "Exigir el orden de la lista", props.ordered, v => shared({ ordered: v }));
            check(content, "Mostrar avisos al jugador", props.showProgress, v => shared({ showProgress: v }));
            check(content, "Mostrar vueltas de todos en partida", props.showStandings, v => shared({ showStandings: v }));
            field(content, "Señal adicional al completar la vuelta", props.lapSignal, v => shared({ lapSignal: v }));
            renderRecoveryPanel(content, game, [point, ...points.filter(p => p !== point)]);
            content.append("Solo cuentan los controles obligatorios. Si la salida automática es obligatoria, vuelve a cruzarla después de pasar por los demás controles obligatorios. Cambiar la meta inicia un registro nuevo. Ajusta los avisos en el HUD de cada rol.");
        };
        const drawPlayers = () => {
            if (!active.length) return content.append("Activa al menos un punto.");
            const results = document.createElement("div");
            results.style.cssText = "display:grid;gap:6px;overflow-wrap:anywhere";
            content.append(results);
            const actions = row(content);
            const toggle = button(actions, "", () => system.toggleTest(id), true);
            const expanded = new Set<string>();
            const refresh = () => {
                toggle.textContent = system.testing.has(id) ? "Detener prueba" : "Probar circuito";
                results.replaceChildren();
                const required = active.filter(requiredForLap);
                if (!required.length) {
                    results.textContent = "Sin puntos obligatorios no se cuentan vueltas. Puedes probar la recuperación.";
                    return;
                }
                for (const player of system.standings(active).sort((a, b) => a.position - b.position)) {
                    const line = document.createElement("div");
                    line.textContent = `${player.position}.º · ${player.name} · ${player.laps} ${player.laps === 1 ? "vuelta" : "vueltas"} · ${player.finished ? (player.position === 1 ? "Victoria" : "Meta") : player.visited.length + "/" + required.length + " puntos"}`;
                    const detail = document.createElement("small");
                    detail.style.cssText = "display:block;color:#9ddacc";
                    detail.textContent = required.map(p => `${p.userData.logicProperties.name} × ${player.passes[p.userData.uuid]}`).join(" · ");
                    line.append(detail);
                    if (player.lapTimesMs.length) {
                        const history = document.createElement("details");
                        const summary = document.createElement("summary");
                        summary.textContent = `Mejor ${lapTime(player.bestLapMs)} · Ver tiempos`;
                        history.open = expanded.has(player.playerId);
                        history.ontoggle = () => {
                            if (history.open) expanded.add(player.playerId);
                            else expanded.delete(player.playerId);
                        };
                        history.append(summary);
                        const start = player.laps - player.lapTimesMs.length + 1;
                        player.lapTimesMs.forEach((ms, i) => {
                            const time = document.createElement("div");
                            time.textContent = `Vuelta ${i + start} · ${lapTime(ms)}`;
                            history.append(time);
                        });
                        line.append(history);
                    }
                    results.append(line);
                }
            };
            this.stats = () => { if (results.isConnected && point.parent === scene) refresh(); };
            refresh();
            button(actions, "Reiniciar mi progreso", () => {
                if (confirm("¿Borrar tus vueltas y pasos de prueba de este circuito?")) system.reset(active);
            });
            content.append("Los registros del editor se guardan por separado en este navegador. En partida el conteo es automático.");
        };
        const pages = [drawPoint, drawCircuit, drawPlayers];
        const buttons = ["Punto", "Circuito", "Jugadores"].map((name, i) => {
            const b = button(tabs, name, () => {
                buttons.forEach(item => item.style.background = item === b ? "#105c50" : "#222a30");
                content.replaceChildren();
                pages[i]!();
            }, i === 0);
            b.style.flex = "1";
            return b;
        });
        drawPoint();
        return box;
    }

    private add(point: Point, points: Point[]) {
        const game = this.game;
        const data = point.userData;
        const order = points.at(-1)!.userData.logicProperties.checkpointOrder + 1;
        const name = `Punto ${order}`;
        const uuid = THREE.MathUtils.generateUUID();
        const step = new THREE.Vector3(0, 0, -Math.max(5, data.originalScale.z + 2)).applyQuaternion(point.quaternion);
        const pos = point.position.clone().add(step);
        while (points.some(p => p.position.distanceTo(pos) < 1)) pos.add(step);
        const { x, y, z } = point.rotation;
        game._loadSingleMapObject({
            type: CHECKPOINT, uuid, customName: name, pos, rot: { x, y, z },
            originalScale: { ...data.originalScale }, color: data.color, opacity: data.opacity, textureSettings: data.textureSettings,
            logicProperties: { ...circuitSettings(data.logicProperties), name, checkpointOrder: order, detection: data.logicProperties.detection }
        });
        const next = game.resolveObject3D(uuid);
        if (next) game.broadcastObjectUpdate(next);
        game.constructionMenu.refreshLogicList();
        return next;
    }

    reset() {
        this.stats = undefined;
        this.clear();
        const { objectInspector, constructionMenu, editorSelection } = this.game;
        if (objectInspector?.selectedObject?.userData.mapObjectType === CHECKPOINT) {
            editorSelection?.clear("checkpoint");
            objectInspector.detachAndClear();
        }
        if (constructionMenu?.selectedLogicObject?.userData.mapObjectType === CHECKPOINT) {
            constructionMenu.selectedLogicObject = null;
            constructionMenu.logicPropertiesPanel.replaceChildren();
        }
    }

    clear() {
        this.overlay.removeFromParent();
        for (const child of this.overlay.children) {
            if (child instanceof THREE.Line) child.geometry.dispose();
            if (child instanceof THREE.Sprite) child.material.map?.dispose();
            if (child instanceof THREE.Line || child instanceof THREE.Sprite) child.material.dispose();
        }
        this.overlay.clear();
        this.signature = "";
    }

    update() {
        const inspector = this.game.objectInspector;
        const selected = inspector?.isVisible && inspector.selectedObject;
        if (!selected?.parent || selected.userData.mapObjectType !== CHECKPOINT) {
            if (this.signature) this.clear();
            return;
        }
        const scene = this.game.sceneManager.scene;
        const points = circuits(scene).get(selected.userData.logicProperties.circuitId);
        if (!points?.length) return this.clear();
        const key = JSON.stringify(points.map(p => [p.uuid, p === selected, p.userData.logicProperties.name, p.userData.logicProperties.checkpointEnabled]));
        if (key !== this.signature) {
            this.clear();
            this.signature = key;
            const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points.map(p => p.position)),
                new THREE.LineBasicMaterial({ color: 0x51e3b7, depthTest: false, transparent: true, opacity: 0.75 }));
            line.raycast = () => {};
            this.overlay.add(line);
            points.forEach((p, i) => {
                const cfg = p.userData.logicProperties;
                const label = this.game.constructionMenu.logicSystem.createTextSprite(`${i + 1}\n${cfg.name.slice(0, 18)}`,
                    !cfg.checkpointEnabled ? "#aaaaaa" : p === selected ? "#ffce45" : "#65ffcc");
                label.raycast = () => {};
                this.overlay.add(label);
            });
            scene.add(this.overlay);
        }
        const path = this.overlay.children[0] as THREE.Line;
        const positions = path.geometry.getAttribute("position");
        points.forEach((p, i) => {
            positions.setXYZ(i, p.position.x, p.position.y, p.position.z);
            const label = this.overlay.children[i + 1]!;
            label.position.copy(p.position);
            label.position.y += p.userData.originalScale.y / 2 + 0.65;
        });
        positions.needsUpdate = true;
        path.geometry.computeBoundingSphere();
    }
}
