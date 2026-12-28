import type { CameraPreset } from "../../camera/cameraPresets";
import type { CameraProfile } from "../../camera/cameraProfiles";

export function cameraDraftFromPreset(preset: CameraPreset): CameraProfile {
  return { ...preset.profile, id: `draft-${preset.id}`, name: preset.name } as CameraProfile;
}

export function cameraDraftValue(key: keyof CameraProfile, value: number): number {
  return key === "pitchMin" || key === "pitchMax" ? value * Math.PI / 180 : value;
}

export function cameraDraftDisplayValue(key: keyof CameraProfile, value: number): number {
  return key === "pitchMin" || key === "pitchMax" ? value * 180 / Math.PI : value;
}

export function resetCameraDraft(preset: CameraPreset, current: CameraProfile): CameraProfile {
  return { ...cameraDraftFromPreset(preset), anchorCameraId: current.anchorCameraId };
}

export const sliders: Record<string, [string, number, number, number]> = {
  distance: ["Distancia", 1.5, 20, .1], height: ["Altura", .5, 10, .1], shoulder: ["Desplazamiento lateral", -10, 10, .1],
  smoothing: ["Suavizado", 0, 1, .01], anticipationSeconds: ["Anticipación (s)", 0, 1, .02], fov: ["Campo de visión (zoom)", 30, 120, 1], yawLock: ["Ángulo fijo", -180, 180, 1], speedFov: ["Apertura con velocidad", 0, 30, 1],
  pitchMin: ["Inclinación mínima", -90, 90, 1], pitchMax: ["Inclinación máxima", -90, 90, 1], transitionSeconds: ["Duración de transición", 0, 5, .1],
};

function button(label: string, action: () => void): HTMLButtonElement {
  const el = document.createElement("button"); el.textContent = label; el.onclick = action; return el;
}

// Static drawings (no WebGL per card): camera (triangle) relative to the character (circle) for each preset.
const FIGURE = "<circle cx='50' cy='52' r='6' fill='#f59e0b' stroke='none'/>";
const THUMBS: Record<string, string> = {
  "standard": `${FIGURE}<path d='M58 72 50 86h16zM58 72 52 57'/><path d='M16 62h68' stroke='#475569'/>`,
  "classic-third": `${FIGURE}<path d='M50 76 42 90h16zM50 76V58'/><path d='M14 62h72' stroke='#475569'/>`,
  "over-shoulder": `${FIGURE}<path d='M62 70 54 84h16zM62 70 53 57'/><path d='M50 20v18' stroke='#38bdf8'/>`,
  "first-person": `<path d='M20 70 50 46 80 70' stroke='#475569'/><circle cx='50' cy='46' r='3'/><path d='M42 30h16M50 22v16'/>`,
  "chase": `<rect x='42' y='40' width='16' height='24' rx='4' fill='#f59e0b' stroke='none'/><path d='M50 80 42 92h16zM50 80V66'/><path d='M30 20v70M70 20v70' stroke='#475569'/>`,
  "isometric": `${FIGURE}<path d='M86 14 74 18l8 10zM80 20 56 46'/><path d='M20 62l30 14 30-14-30-14z' stroke='#475569'/>`,
  "strategy": `${FIGURE}<rect x='18' y='22' width='64' height='52' stroke='#475569'/><path d='M50 8 44 16h12z'/><circle cx='30' cy='34' r='3'/><circle cx='70' cy='64' r='3'/>`,
  "side-platformer": `${FIGURE}<path d='M10 70h30M48 62h20M74 50h18' stroke='#475569'/><path d='M50 90 42 82v16z' transform='rotate(-90 50 86)'/><path d='M40 40q10-16 20 0' stroke-dasharray='3 3'/>`,
  "fight-side": `<circle cx='34' cy='52' r='6' fill='#f59e0b' stroke='none'/><circle cx='66' cy='52' r='6' fill='#38bdf8' stroke='none'/><path d='M14 64h72' stroke='#475569'/><path d='M50 86 44 96h12zM50 86V66'/><path d='M28 40h44' stroke-dasharray='3 3'/>`,
  "fixed": `${FIGURE}<rect x='10' y='12' width='16' height='12'/><path d='M26 18 60 40M26 18l50 10' stroke-dasharray='3 3'/>`,
};

function thumbnail(preset: CameraPreset): string {
  return `<svg viewBox="0 0 100 100" aria-hidden="true" style="width:100%;height:90px;background:#1a2230;border-radius:6px"><g fill="none" stroke="#9bc8ff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${THUMBS[preset.id] ?? FIGURE}</g></svg>`;
}

export function cameraPresetThumbnail(preset: CameraPreset): string {
  return thumbnail(preset);
}

export type GalleryOptions = {
  presets: readonly CameraPreset[]; profiles: CameraProfile[];
  onSelect: (preset: CameraPreset, draft: CameraProfile) => void;
  onDraft: (draft: CameraProfile) => void;
  onPreview: (preset: CameraPreset, host: HTMLElement, draft: CameraProfile) => void;
  onClose: () => void; onApply: (preset: CameraPreset, draft: CameraProfile) => void;
  onTest: (preset: CameraPreset, draft: CameraProfile) => void;
  onCreate: () => void; hasMapCamera: boolean;
  getMapCameras?: () => any[];
};

export function renderCameraGallery(container: HTMLElement, options: GalleryOptions): void {
  container.innerHTML = "";
  const title = document.createElement("h3"); title.textContent = "Galería de perspectivas"; container.appendChild(title);
  // The selected style opens above the cards so its preview is the first thing in view.
  const detail = document.createElement("section"); detail.dataset.cameraDetail = ""; detail.style.cssText = "display:none;padding:12px;border:1px solid #555;border-radius:8px"; container.appendChild(detail);
  const grid = document.createElement("div"); grid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px"; container.appendChild(grid);
  let selected: CameraPreset | null = null;
  const show = (preset: CameraPreset) => {
    selected = preset; detail.innerHTML = "";
    let draft = cameraDraftFromPreset(preset);
    const heading = document.createElement("h3"); heading.textContent = preset.name; detail.appendChild(heading);
    const desc = document.createElement("p"); desc.textContent = `${preset.description} · ${preset.experience}`; detail.appendChild(desc);
    const host = document.createElement("div"); host.dataset.cameraPreviewHost = ""; host.style.cssText = "aspect-ratio:16/9;background:#111;border-radius:8px"; detail.appendChild(host);
    options.onPreview(preset, host, draft);
    if (preset.needs === "map-camera") {
      const cameras = options.getMapCameras?.() ?? [];
      const label = document.createElement("label"); label.textContent = "Cámara del mapa";
      const select = document.createElement("select"); select.setAttribute("aria-label", "Cámara del mapa");
      (cameras ?? []).forEach((camera, i) => { const opt = document.createElement("option"); opt.value = camera.userData.uuid; opt.textContent = camera.userData.logicProperties?.name || `Cámara ${i + 1}`; select.appendChild(opt); });
      if (select.value) draft.anchorCameraId = select.value;
      select.onchange = () => { draft.anchorCameraId = select.value; options.onDraft(draft); };
      label.appendChild(select); detail.appendChild(label);
      if (!options.hasMapCamera) { const warning = document.createElement("p"); warning.dataset.fixedState = ""; warning.textContent = "Este mapa no tiene cámaras colocadas. Añade una desde Lógica Interactiva → Cámara para usar esta perspectiva."; detail.appendChild(warning); }

    }
    const editor = document.createElement("div"); editor.style.cssText = "display:grid;grid-template-columns:1fr;gap:6px"; detail.appendChild(editor);
    const addSlider = (key: keyof CameraProfile, creative = false) => {
      const spec = sliders[key]; if (!spec) return;
      const [label, min, max, step] = spec; const row = document.createElement("label"); row.textContent = label;
      const input = document.createElement("input"); input.type = "range"; input.min = String(min); input.max = String(max); input.step = String(step);
      const raw = Number((draft as any)[key] ?? 0); input.value = String(cameraDraftDisplayValue(key, raw));
      const value = document.createElement("span"); value.textContent = input.value;
      input.oninput = () => { (draft as any)[key] = cameraDraftValue(key, Number(input.value)); value.textContent = input.value; options.onDraft(draft); };
      row.append(input, value); editor.appendChild(row);
      if (creative) row.dataset.creative = "true";
    };
    preset.essentials.forEach((key) => addSlider(key));
    const level = document.createElement("select"); level.setAttribute("aria-label", "Nivel"); level.innerHTML = '<option value="essential">Esencial</option><option value="creative">Creativo</option>'; detail.appendChild(level);
    const creativeKeys: (keyof CameraProfile)[] = ["pitchMin", "pitchMax", "yawLock", "speedFov", "anticipationSeconds", "transitionSeconds"];
    creativeKeys.forEach((key) => addSlider(key, true));
    const transition = document.createElement("label"); transition.textContent = "Transición"; const transitionSelect = document.createElement("select"); transitionSelect.innerHTML = '<option value="smooth">Suave</option><option value="cut">Corte</option>'; transitionSelect.value = draft.transition ?? "smooth"; transition.dataset.creative = "true"; transitionSelect.onchange = () => { draft.transition = transitionSelect.value as any; options.onDraft(draft); }; transition.appendChild(transitionSelect); detail.appendChild(transition);
    const updateLevel = () => { detail.querySelectorAll<HTMLElement>("[data-creative]").forEach((el) => { el.style.display = level.value === "creative" ? "block" : "none"; }); }; level.onchange = updateLevel; updateLevel();
    const actions = document.createElement("div"); actions.style.cssText = "display:flex;gap:6px;flex-wrap:wrap";
    const blocked = preset.needs === "map-camera" && !options.hasMapCamera;
    const testButton = button("Probar en mi mapa", () => options.onTest(preset, draft)); testButton.disabled = blocked;
    actions.append(testButton);
    actions.append(button("Detener prueba", () => { options.onClose(); options.onSelect(preset, draft); }));
    actions.append(button("Restablecer", () => { draft = resetCameraDraft(preset, draft); options.onSelect(preset, draft); options.onPreview(preset, host, draft); detail.querySelectorAll<HTMLInputElement>("input[type=range]").forEach((input) => { const key = input.parentElement?.firstChild?.textContent; const entry = Object.entries(sliders).find(([, value]) => value[0] === key); if (entry) { input.value = String(cameraDraftDisplayValue(entry[0] as keyof CameraProfile, Number((draft as any)[entry[0]] ?? 0))); const shown = input.nextElementSibling; if (shown) shown.textContent = input.value; } }); options.onDraft(draft); }));
    const applyButton = button("Aplicar a mi rol", () => options.onApply(preset, draft)); applyButton.disabled = blocked; applyButton.title = "La crea en Mis cámaras y la pone como cámara inicial de tu rol ahora mismo. Para conservarla, pulsa Guardar en el mapa.";
    actions.append(applyButton);
    actions.append(button("Cerrar", () => { options.onClose(); detail.style.display = "none"; selected = null; grid.querySelectorAll("button").forEach((el) => el.removeAttribute("aria-pressed")); }));
    // Preview on the left, controls and actions on the right, so both are visible without scrolling.
    const left = document.createElement("div"); const right = document.createElement("div");
    right.style.cssText = "display:flex;flex-direction:column;gap:8px;max-height:420px;overflow-y:auto";
    [...detail.children].forEach((el, index) => (index < 3 ? left : right).appendChild(el));
    right.prepend(actions); detail.append(left, right);
    detail.style.cssText = "display:grid;grid-template-columns:minmax(0,1.3fr) minmax(240px,1fr);gap:14px;padding:12px;border:1px solid #555;border-radius:8px";
    grid.querySelectorAll<HTMLElement>("[data-camera-preset]").forEach((card) => { card.style.outline = card.dataset.cameraPreset === preset.id ? "2px solid #9bc8ff" : "none"; });
    detail.scrollIntoView?.({ block: "start" });
  };
  options.presets.forEach((preset) => {
    const card = document.createElement("article"); card.style.cssText = "padding:10px;border:1px solid #444;border-radius:8px";
    card.innerHTML = thumbnail(preset);
    const name = document.createElement("h4"); name.textContent = preset.name; card.appendChild(name);
    const desc = document.createElement("p"); desc.textContent = preset.description; card.appendChild(desc);
    const tag = document.createElement("small"); tag.textContent = preset.experience; card.appendChild(tag);
    card.dataset.cameraPreset = preset.id;
    card.append(button("Vista previa", () => show(preset)), button("Usar en mi rol", () => preset.needs ? show(preset) : options.onApply(preset, cameraDraftFromPreset(preset)))); grid.appendChild(card);
  });
  container.appendChild(button("Crear desde cero", options.onCreate));
  const mine = document.createElement("h3"); mine.textContent = "Mis cámaras"; container.appendChild(mine);
  const list = document.createElement("div"); list.dataset.cameraProfilesList = ""; container.appendChild(list);
}
