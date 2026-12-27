import type { Point } from "./CheckpointCircuit";

export function renderCircuitDirection(parent: HTMLElement, reversed: boolean, closed: boolean, change: (reverse: boolean) => void) {
    const label = document.createElement("label");
    label.style.cssText = "display:grid;grid-template-columns:auto 1fr;gap:3px 7px;align-items:center;padding:8px;background:#182329;border-radius:6px";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = closed && reversed;
    input.disabled = !closed;
    input.style.accentColor = "#47dcb0";
    input.setAttribute("aria-label", "Invertir sentido de carrera");
    input.onchange = () => change(input.checked);
    const hint = document.createElement("small");
    hint.style.cssText = "grid-column:2;color:#a9c6ca";
    hint.textContent = closed ? "El punto 1 se mantiene. El último pasa a ser el 2 y el 2 pasa al final."
        : "Cierra la pista para invertir el sentido sin mover la salida.";
    label.append(input, "Invertir sentido de carrera", hint);
    parent.append(label);
}

export function pointLabel(point: Point, index: number) {
    const props = point.userData.logicProperties;
    const role = !props.checkpointEnabled ? "inactivo"
        : props.requiredForLap === false ? (props.recoveryPoint === false ? "sin vuelta ni recuperación" : "solo recuperación")
        : props.recoveryPoint === false ? "solo vuelta" : "";
    return `${index + 1} · ${props.name}${role ? " (" + role + ")" : ""}`;
}

export function renderCheckpointRoles(parent: HTMLElement, targets: Point[], commit: () => void) {
    const box = document.createElement("div");
    box.style.cssText = "display:grid;gap:6px;padding:9px;background:#182329;border:1px solid #37494e;border-radius:6px";
    const title = document.createElement("strong");
    title.textContent = targets.length > 1 ? `Funciones de los ${targets.length} puntos` : "Funciones del punto";
    box.append(title);
    for (const [key, text] of [
        ["requiredForLap", "Obligatorio para la vuelta"],
        ["recoveryPoint", "Usar para recuperación"]
    ] as const) {
        const label = document.createElement("label");
        label.style.cssText = "display:flex;align-items:center;gap:6px;cursor:pointer";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.style.accentColor = "#47dcb0";
        const enabled = targets.filter(p => p.userData.logicProperties[key] !== false).length;
        input.checked = enabled === targets.length;
        input.indeterminate = enabled > 0 && enabled < targets.length;
        input.onchange = () => {
            for (const p of targets) p.userData.logicProperties[key] = input.checked;
            commit();
        };
        label.append(input, text);
        box.append(label);
    }
    const hint = document.createElement("small");
    hint.style.color = "#a9c6ca";
    hint.textContent = "En carrera, «Usar para recuperación» permite volver al último control válido al morir o perder la moto. «Usar para reaparecer» guarda el punto para la regla general de la partida.";
    box.append(hint);
    parent.append(box);
}
