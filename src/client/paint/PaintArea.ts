import * as THREE from "three";

const fields = new WeakMap<THREE.Mesh, unknown>();
export const PAINT_AREA = "paint_area";
export const defaultArea = {
  enabled: true,
  showBoundary: true,
  boundaryColor: "#30e7bc",
  boundaryWidth: 0.1,
  editorOnly: false,
  through: false,
};
const segments = 128;
export function areaMesh(size: any) {
  // A selectable perimeter, with an empty interior and no physics body.
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array((segments + 1) * 6), 3));
  const faces: number[] = [];
  for (let i = 0; i < segments * 2; i += 2) faces.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  geo.setIndex(faces);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: defaultArea.boundaryColor,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.userData.originalScale = size;
  mesh.renderOrder = 4;
  mesh.userData.ignorePlacementRaycast = true;
  updateAreaVisual(mesh);
  return mesh;
}

export function updateAreaVisual(mesh: any, game?: any) {
  const p = mesh.userData.logicProperties ?? defaultArea;
  const dims = mesh.userData.originalScale;
  const m = mesh.material;
  const visible = p.showBoundary !== false && (!p.editorOnly || game?.gameMode === "editor");
  m.transparent = true;
  m.opacity = visible ? (p.enabled === false ? 0.32 : 0.95) : 0;
  m.color.set(p.boundaryColor || defaultArea.boundaryColor);
  m.depthTest = p.through !== true;
  const width = Math.min(Math.max(Number(p.boundaryWidth) || 0.1, 0.03), 2, dims.x / 2, dims.z / 2);
  const terrain = game?.environmentConfig?.proceduralTerrain?.enabled ? game.proceduralTerrain : null;
  const key = [
    width,
    dims.x,
    dims.z,
    mesh.position.x,
    mesh.position.y,
    mesh.position.z,
    mesh.rotation.y,
    !!terrain,
  ].join("/");
  if (key === mesh.userData.areaKey && fields.get(mesh) === terrain?.field) return;
  fields.set(mesh, terrain?.field);
  mesh.userData.areaKey = key;
  mesh.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const attr = mesh.geometry.getAttribute("position");
  for (let i = 0; i <= segments; i++) {
    const t = i / (segments / 4),
      k = Math.min(3, Math.floor(t)),
      f = t - k;
    const a = [2 * f - 1, 1, 1 - 2 * f, -1][k],
      b = [-1, 2 * f - 1, 1, 1 - 2 * f][k];
    for (let j = 0; j < 2; j++) {
      const x = a * (dims.x / 2 - j * width),
        z = b * (dims.z / 2 - j * width);
      v.set(x, 0, z).applyMatrix4(mesh.matrixWorld);
      const y = terrain?.surfaceHeight(v.x, v.z) ?? 0;
      attr.setXYZ(2 * i + j, x, y + 0.035, z);
    }
  }
  attr.needsUpdate = true;
  mesh.geometry.computeBoundingBox();
  mesh.geometry.computeBoundingSphere();
}

export function drawArea(game: any, props: any, existing?: any) {
  game.constructionMenu.terrainPanel.worldEditor.start((a: THREE.Vector3, b: THREE.Vector3) => {
    const w = Math.abs(a.x - b.x),
      d = Math.abs(a.z - b.z);
    if (w < 0.25 || d < 0.25) return;
    const size = { x: w, y: 0.05, z: d },
      pos = { x: (a.x + b.x) / 2, y: 0, z: (a.z + b.z) / 2 };
    let area = existing;
    if (!area) {
      const uuid = THREE.MathUtils.generateUUID();
      game._loadSingleMapObject({
        type: PAINT_AREA,
        uuid,
        customName: props?.name || "Área de pintura",
        originalScale: size,
        pos,
        rot: { x: 0, y: 0, z: 0 },
        color: 0x30e7bc,
        logicProperties: { ...defaultArea, ...props },
      });
      area = game.resolveObject3D(uuid);
    } else {
      area.position.copy(pos);
      area.rotation.set(0, 0, 0);
      area.userData.originalScale = size;
    }
    if (!area) return;
    area.userData.customName = area.userData.logicProperties.name || "Área de pintura";
    updateAreaVisual(area, game);
    game.broadcastObjectUpdate(area);
    if (!game.editorExplorer.isVisible) game.editorExplorer.show();
    game.editorExplorer.switchTab("properties");
    game.editorSelection.selectSingle(area.userData.uuid, "paint_area");
    game.objectInspector.show(area);
    game.objectInspector.logicContainer.scrollIntoView({ block: "nearest" });
  });
}

export function areaControls(game: any, parent: HTMLElement, p: any, existing?: any) {
  const help = document.createElement("small");
  help.textContent =
    "Se cuentan el suelo y las caras expuestas de las construcciones a cualquier altura dentro del rectángulo. Las zonas superpuestas cuentan una sola vez. Se excluyen contactos y huecos de hasta 5 cm.";
  help.style.cssText = "display:block;font-size:12px;line-height:1.5;color:#b5d3e0;margin:6px 0";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = existing ? "Redibujar área en 3D" : "Dibujar área en 3D";
  button.style.cssText =
    "padding:10px;color:white;background:#096b61;border:1px solid #36d7bc;border-radius:6px;cursor:pointer";
  button.onclick = () => drawArea(game, p, existing);
  parent.append(help, button);
  for (const [key, title, type] of [
    ["enabled", "Contar esta área", "checkbox"],
    ["showBoundary", "Visualizar límite", "checkbox"],
    ["boundaryColor", "Color del límite", "color"],
    ["boundaryWidth", "Ancho del límite (m)", "number"],
    ["editorOnly", "Límite solo en el editor", "checkbox"],
    ["through", "Ver límite tras obstáculos", "checkbox"],
  ] as const) {
    const label = document.createElement("label");
    label.style.cssText =
      "display:flex;justify-content:space-between;align-items:center;gap:6px;color:white;font-size:12px;margin:5px 0";
    const input = document.createElement("input");
    input.type = type;
    input.style.cssText = "width:auto;max-width:74px;accent-color:#35d9be";
    const initial = p[key] ?? defaultArea[key];
    if (type === "checkbox") input.checked = initial;
    else input.value = String(initial);
    if (type === "number") Object.assign(input, { min: 0.03, max: 2, step: 0.01 });
    input.onchange = () => {
      p[key] =
        type === "checkbox"
          ? input.checked
          : type === "number"
            ? Math.min(2, Math.max(0.03, input.valueAsNumber || 0.1))
            : input.value;
      if (existing) {
        updateAreaVisual(existing, game);
        game.broadcastObjectUpdate(existing);
      }
    };
    label.append(title, input);
    parent.append(label);
  }
}
