import * as THREE from "three";
import { recoveryFields, recoverySettings, type RecoverySettings } from "./RecoverySettings";
import type { Point } from "./CheckpointCircuit";

const control = "color:#e2eeef;background:#222d35;padding:6px;min-width:0;border:1px solid #455458;border-radius:5px;font:inherit";
export function recoveryZones(game: any, circuitId: string): THREE.Object3D[] {
    return game.sceneManager.scene.children.filter((o: THREE.Object3D) => o.userData.mapObjectType === "interactive_collision" &&
        o.userData.logicProperties?.recoveryCircuitId === circuitId);
}

export function addRecoveryZone(game: any, point: Point, position: THREE.Vector3, rotation: THREE.Quaternion) {
    const props = point.userData.logicProperties;
    const uuid = THREE.MathUtils.generateUUID();
    const name = "Recuperación · " + props.circuitName + " · " + (recoveryZones(game, props.circuitId).length + 1);
    const rot = new THREE.Euler().setFromQuaternion(rotation);
    game._loadSingleMapObject({
        type: "interactive_collision", uuid, customName: name, color: 0xff8844, opacity: 0.16,
        pos: position, rot: { x: rot.x, y: rot.y, z: rot.z },
        originalScale: { x: Math.max(6, point.userData.originalScale.x), y: 3, z: 6, shapeType: "box" },
        textureSettings: { border: { visible: true, width: 2, color: "#ff8844", opacity: 0.9 } },
        logicProperties: { name, recoveryCircuitId: props.circuitId, recoveryVehicle: "inherit", isTraversable: true }
    });
    const zone = game.resolveObject3D(uuid);
    if (zone) {
        zone.userData.customName = name;
        game.broadcastObjectUpdate(zone);
        game.constructionMenu?.refreshLogicList?.();
    }
    return zone;
}

export function renderRecoveryPanel(parent: HTMLElement, game: any, points: Point[], options: {
    place?: (active: boolean) => void; close?: () => void; redraw?: () => void
} = {}) {
    const point = points[0];
    if (!point) return;
    const props = point.userData.logicProperties;
    const cfg = recoverySettings(props.recovery);
    const box = document.createElement("div");
    box.style.cssText = "display:grid;gap:9px;font:12px/1.4 system-ui;border-top:1px solid #456;padding-top:10px;color:#cbd5e1";
    parent.append(box);
    const commit = (patch: Partial<RecoverySettings>) => {
        Object.assign(cfg, recoverySettings({ ...cfg, ...patch }));
        for (const p of points) {
            p.userData.logicProperties.recovery = { ...cfg };
            game.broadcastObjectUpdate(p);
        }
    };
    const refresh = () => {
        options.place?.(false);
        box.remove();
        renderRecoveryPanel(parent, game, points, options);
        options.redraw?.();
    };
    const row = (text: string, field: HTMLElement) => {
        const label = document.createElement("label");
        label.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:5px";
        label.append(text, field);
        box.append(label);
    };
    const check = (title: string, key: "enabled" | "helper" | "repair" | "onDeath" | "onBreak" | "onBoth") => {
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = cfg[key];
        input.style.accentColor = "#62f0cd";
        input.onchange = () => { commit({ [key]: input.checked }); refresh(); };
        row(title, input);
    };
    const button = (text: string, action: () => void) => {
        const b = document.createElement("button");
        b.type = "button";
        b.style.cssText = control + ";cursor:pointer";
        b.textContent = text;
        b.onclick = action;
        return b;
    };
    const mode = (title: string, initial: string, change: (v: string) => void, inherit = false) => {
        const select = document.createElement("select");
        select.setAttribute("aria-label", title);
        select.style.cssText = control + ";max-width:65%";
        if (inherit) select.add(new Option("Usar regla del circuito", "inherit"));
        select.add(new Option("Con moto si conduce", "carry"));
        select.add(new Option("Moto al lado", "beside"));
        select.add(new Option("Solo jugador", "player"));
        select.value = initial;
        select.onchange = () => change(select.value);
        row(title, select);
    };
    const heading = (text: string) => {
        const title = document.createElement("strong");
        title.style.color = "#72e6cd";
        title.textContent = text;
        box.append(title);
    };
    const numeric = ([key, title, min, max, step]: typeof recoveryFields[number]) => {
        const number = document.createElement("input");
        number.type = "number";
        number.min = String(min); number.max = String(max); number.step = String(step);
        number.value = String(cfg[key]);
        number.style.cssText = control + ";width:60px";
        number.onchange = () => {
            if (Number.isFinite(number.valueAsNumber)) commit({ [key]: number.valueAsNumber });
            number.value = String(cfg[key]);
        };
        row(title, number);
    };
    heading("Reaparición en carrera");
    box.append("Volver al último control válido cuando…");
    check("Solo muere el piloto", "onDeath");
    check("Solo se destruye la moto", "onBreak");
    check("Muere el piloto y se destruye la moto", "onBoth");
    const raceEnabled = cfg.onDeath || cfg.onBreak || cfg.onBoth;
    if (raceEnabled) {
        const ride = document.createElement("select");
        ride.style.cssText = control + ";max-width:70%";
        ride.setAttribute("aria-label", "Al volver en carrera");
        ride.add(new Option("Conducir la moto reparada", "ride"));
        ride.add(new Option("Moto reparada al lado", "beside"));
        ride.add(new Option("Solo jugador", "player"));
        ride.value = cfg.raceVehicle;
        ride.onchange = () => { commit({ raceVehicle: ride.value as RecoverySettings["raceVehicle"] }); refresh(); };
        row("Al volver", ride);
        box.append("Solo durante la carrera. Se conserva el progreso. Si mueres, se respetan las vidas y la espera de la partida.");
    }
    const showOffset = raceEnabled && cfg.raceVehicle === "beside";
    if (showOffset) numeric(recoveryFields.find(([key]) => key === "offset")!);
    heading("Salida de pista y zonas");
    check("Activar recuperación", "enabled");
    if (!cfg.enabled) return;
    box.append(props.roadId ? "Al salir verás «Regresa a la pista». Una caída o una zona inicia el rescate de inmediato. Usa 0 para desactivar distancia o tiempo."
        : "Usa zonas de recuperación para volver al último control. La distancia y las caídas automáticas requieren una pista vinculada.");
    mode("Traslado", cfg.vehicle, v => { commit({ vehicle: v as RecoverySettings["vehicle"] }); refresh(); });
    if (cfg.vehicle !== "player") check("Recuperar la moto perdida o averiada al lado", "repair");
    check("Mostrar asistente animado", "helper");
    for (const field of recoveryFields) {
        const key = field[0];
        if ((!props.roadId && ["warning", "distance", "delay", "drop"].includes(key)) ||
            (key === "scale" && !cfg.helper) || (key === "offset" && (cfg.vehicle === "player" || showOffset))) continue;
        numeric(field);
    }
    const title = document.createElement("strong");
    title.textContent = "Zonas de recuperación";
    title.style.color = "#ffbc83";
    box.append(title);
    const inspect = (zone: THREE.Object3D) => {
        options.close?.();
        if (game.constructionMenu?.isVisible) game.constructionMenu.toggle();
        game.editorExplorer.show();
        game.editorExplorer.switchTab("properties");
        game.editorSelection.selectSingle(zone.userData.uuid, "recovery");
    };
    if (options.place) {
        let placing = false;
        const add = button("Colocar zona en el plano", () => {
            placing = !placing;
            options.place!(placing);
            add.textContent = placing ? "Haz clic en el plano · Cancelar" : "Colocar zona en el plano";
        });
        box.append(add);
    }
    box.append(button("Añadir zona debajo del control en 3D", () => {
        const pos = point.position.clone().add(new THREE.Vector3(0, -6, 0).applyQuaternion(point.quaternion));
        const zone = addRecoveryZone(game, point, pos, point.quaternion);
        refresh();
        if (zone) inspect(zone);
    }));
    const zones = recoveryZones(game, props.circuitId);
    const choices = document.createElement("select");
    choices.style.cssText = control;
    choices.add(new Option("Vincular colisión interactiva…", ""));
    for (const obj of game.sceneManager.scene.children) {
        const data = obj.userData;
        if (data.mapObjectType === "interactive_collision" && data.logicProperties?.isTraversable && !data.logicProperties.recoveryCircuitId)
            choices.add(new Option(data.customName || data.logicProperties.name || data.uuid, data.uuid));
    }
    choices.onchange = () => {
        const zone = game.resolveObject3D(choices.value);
        if (!zone) return;
        zone.userData.logicProperties.recoveryCircuitId = props.circuitId;
        game.broadcastObjectUpdate(zone);
        refresh();
    };
    if (choices.length > 1) box.append(choices);
    for (const zone of zones) {
        const data = zone.userData;
        const logic = data.logicProperties;
        const tools = document.createElement("div");
        tools.style.cssText = "display:flex;gap:4px";
        const select = button(data.customName || logic.name || "Editar en 3D", () => inspect(zone));
        select.style.cssText += ";flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
        select.title = "Editar posición, giro y dimensiones en H";
        tools.append(select, button("Desvincular", () => {
            delete logic.recoveryCircuitId;
            delete logic.recoveryVehicle;
            game.broadcastObjectUpdate(zone);
            refresh();
        }), button("Borrar", () => {
            if (!confirm("¿Eliminar esta colisión del mapa?")) return;
            game.deleteObjectByUuid(data.uuid);
            game.networkManager?.sendEditorRemove(data.uuid);
            refresh();
        }));
        box.append(tools);
        mode("Al tocar", logic.recoveryVehicle || "inherit", v => { logic.recoveryVehicle = v; game.broadcastObjectUpdate(zone); }, true);
    }
}
