import * as THREE from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";

export interface MapBorder {
    visible: boolean;
    color: string;
    width: number;
    opacity: number;
}

const defaults: Record<string, string> = {
    random_placement_area: "#30e2bc", interactive_collision: "#00ffff", checkpoint_collision: "#63ffba", farming_zone: "#ffaa00"
};

function settings(obj: THREE.Object3D): MapBorder {
    const data = obj.userData;
    const stored = data.textureSettings?.border;
    const color = stored?.color ?? data.logicProperties?.borderColor;
    const base = defaults[data.mapObjectType];
    return {
        visible: stored?.visible ?? data.logicProperties?.borderVisible ?? !!base,
        color: /^#[0-9a-f]{6}$/i.test(color) ? color : base || "#ffffff",
        width: THREE.MathUtils.clamp(Number(stored?.width) || 1, 0.5, 20),
        opacity: THREE.MathUtils.clamp(Number(stored?.opacity ?? 1), 0, 1)
    };
}

function disposeLine(line: LineSegments2) {
    line.removeFromParent();
    line.geometry.dispose();
    line.material.dispose();
}

export function clearMapBorder(obj: THREE.Object3D) {
    const lines: LineSegments2[] = [];
    obj.traverse(child => { if (child.userData.isMapBorder) lines.push(child as LineSegments2); });
    lines.forEach(disposeLine);
}

// A wide line material keeps the width in screen pixels even on WebGL implementations
// where native line segments always render one pixel wide.
export function updateMapBorder(obj: THREE.Object3D) {
    const style = settings(obj);
    if (obj.userData.mapObjectType === "fuel_zone") return;
    if (!style.visible && !obj.userData.textureSettings?.border) return;
    const meshes: THREE.Mesh[] = [];
    const collect = (child: THREE.Object3D) => {
        if (child instanceof THREE.Mesh && !child.userData.isMapBorder && !child.userData.ignoreRaycast &&
            !child.userData.isSpike && child.geometry?.attributes.position) meshes.push(child);
    };
    if (obj instanceof THREE.Mesh) collect(obj);
    else obj.traverse(collect);
    for (const mesh of meshes) {
        let line = mesh.children.find(c => c.userData.isMapBorder) as LineSegments2 | undefined;
        if (line && (!style.visible || line.userData.sourceGeometry !== mesh.geometry.uuid)) {
            disposeLine(line);
            line = undefined;
        }
        if (!style.visible) continue;
        if (!line) {
            const edges = new THREE.EdgesGeometry(mesh.geometry);
            const geometry = new LineSegmentsGeometry().fromEdgesGeometry(edges);
            edges.dispose();
            line = new LineSegments2(geometry, new LineMaterial({ transparent: true, depthWrite: false }));
            line.userData = { isMapBorder: true, sourceGeometry: mesh.geometry.uuid, ignoreRaycast: true };
            line.raycast = () => {};
            line.renderOrder = mesh.renderOrder + 1;
            mesh.add(line);
        }
        line.material.color.set(style.color);
        line.material.linewidth = style.width;
        line.material.opacity = style.opacity;
    }
}

export function renderMapBorder(panel: HTMLElement, obj: THREE.Object3D, commit: () => void, targets: THREE.Object3D[] = [obj]) {
    const style = settings(obj);
    panel.style.cssText = "margin-top:10px;padding-top:8px;border-top:1px solid #444;display:grid;gap:8px;font-size:12px;color:#ccc";
    const visible = document.createElement("input");
    visible.type = "checkbox";
    visible.checked = style.visible;
    const label = document.createElement("label");
    label.style.cssText = "display:flex;align-items:center;gap:6px;font-weight:600";
    label.append(visible, "Mostrar borde");
    const controls = document.createElement("div");
    panel.append(label, controls);
    const apply = (key: keyof MapBorder) => {
        for (const target of targets) {
            const texture = target.userData.textureSettings ??= {};
            texture.border = { ...settings(target), [key]: style[key] };
            if (target.userData.isRoadTrack) target.userData.roadSettings.textureSettings = texture;
            updateMapBorder(target);
        }
    };
    const toggle = () => { controls.style.display = style.visible ? "grid" : "none"; };
    visible.onchange = () => { style.visible = visible.checked; toggle(); apply("visible"); commit(); };
    controls.style.gap = "6px";
    toggle();
    for (const [key, name] of [["color", "Color del borde"], ["width", "Grosor del borde"], ["opacity", "Opacidad del borde"]] as const) {
        const row = document.createElement("label");
        row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap";
        row.append(name);
        const input = document.createElement("input");
        input.setAttribute("aria-label", name);
        const output = document.createElement("span");
        if (key === "color") input.type = "color";
        else {
            input.type = "range";
            input.min = key === "width" ? "0.5" : "0";
            input.max = key === "width" ? "20" : "1";
            input.step = key === "width" ? "0.5" : "0.05";
            input.style.cssText = "flex:1;min-width:54px;width:64px;accent-color:#54deb0";
        }
        input.value = String(style[key]);
        const show = () => { output.textContent = key === "width" ? input.value + " px" : Math.round(input.valueAsNumber * 100) + "%"; };
        input.oninput = () => {
            if (key === "color") style.color = input.value;
            else { style[key] = input.valueAsNumber; show(); }
            apply(key);
        };
        input.onchange = commit;
        row.append(input);
        if (key !== "color") { show(); row.append(output); }
        controls.append(row);
    }
    const remove = document.createElement("button");
    remove.textContent = "Quitar borde";
    remove.style.cssText = "background:#343434;border:1px solid #555;padding:5px;border-radius:4px;cursor:pointer;color:#ffb4ab";
    remove.onclick = () => visible.click();
    controls.append(remove);
}
