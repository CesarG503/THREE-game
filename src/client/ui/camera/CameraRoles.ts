import { resolveRoleCamera, findAnchorCamera, roleInitialCameraPatch } from "../../camera/cameraProfiles";

export function cameraRoleStatus(profile: any, reason: string, anchorFound = true): string {
  if (!profile) return `Activa: cámara del motor · motivo: ${reason === "El rol no tiene un perfil de cámara asignado." ? "sin cámara asignada (cámara del motor)" : reason}`;
  if (profile.style === "fixed" && !anchorFound) return `Activa: cámara del motor · motivo: cámara del mapa no encontrada`;
  return `Activa: ${profile.name} · motivo: cámara inicial del rol`;
}

export function getCameraRoleLevelKeys(profile: any, preset: any): string[] {
  const essentials = preset?.essentials ?? ["distance", "height", "shoulder", "fov", "smoothing"];
  return essentials.filter((key: string) => key in profile);
}

export function renderCameraRoles(container: HTMLElement, options: {
  profiles: any[]; roles: any[]; getMapCameras: () => any[];
  onUpdate: (roleId: string, patch: any) => void;
  onSimulate: (role: any) => void; onStop: () => void; simulatingRoleId: string | null;
}): void {
  container.innerHTML = "";
  const title = document.createElement("h3"); title.textContent = "Cámaras por rol"; container.appendChild(title);
  const note = document.createElement("small"); note.textContent = 'La cámara inicial del rol prevalece sobre su “Modo predeterminado”.'; container.appendChild(note);
  options.roles.forEach((role) => {
    const row = document.createElement("section"); row.style.cssText = "display:flex;flex-direction:column;gap:6px;padding:10px;border:1px solid #444;border-radius:6px";
    const name = document.createElement("strong"); name.textContent = role.name || "Rol"; row.appendChild(name);
    const initialLabel = document.createElement("label"); initialLabel.textContent = "Cámara inicial";
    const initial = document.createElement("select"); initial.setAttribute("aria-label", `Cámara inicial de ${role.name || "rol"}`);
    const none = document.createElement("option"); none.value = ""; none.textContent = "Cámara del motor"; initial.appendChild(none);
    options.profiles.forEach((profile) => { const option = document.createElement("option"); option.value = profile.id; option.textContent = profile.name; initial.appendChild(option); });
    initial.value = role.cameraProfileId || ""; initial.onchange = () => options.onUpdate(role.id, roleInitialCameraPatch(role, initial.value)); initialLabel.appendChild(initial); row.appendChild(initialLabel);
    const allowedLabel = document.createElement("label"); allowedLabel.textContent = "Cámaras que puede elegir (Tab)"; row.appendChild(allowedLabel);
    options.profiles.forEach((profile) => { const label = document.createElement("label"); const input = document.createElement("input"); input.type = "checkbox"; input.checked = Array.isArray(role.allowedCameraProfileIds) && role.allowedCameraProfileIds.includes(profile.id); input.onchange = () => { const ids = new Set(Array.isArray(role.allowedCameraProfileIds) ? role.allowedCameraProfileIds : []); input.checked ? ids.add(profile.id) : ids.delete(profile.id); options.onUpdate(role.id, { allowedCameraProfileIds: [...ids] }); }; label.append(input, document.createTextNode(profile.name)); row.appendChild(label); });
    const vehicleLabel = document.createElement("label"); vehicleLabel.textContent = "En vehículo"; const vehicle = document.createElement("select"); vehicle.setAttribute("aria-label", `Cámara en vehículo de ${role.name || "rol"}`);
    const vehicleNone = document.createElement("option"); vehicleNone.value = ""; vehicleNone.textContent = "Cámara del motor"; vehicle.appendChild(vehicleNone);
    options.profiles.filter((profile) => profile.style === "third-person" || profile.style === "first-person").forEach((profile) => { const option = document.createElement("option"); option.value = profile.id; option.textContent = profile.name; vehicle.appendChild(option); });
    vehicle.value = role.vehicleCameraProfileId || ""; vehicle.onchange = () => options.onUpdate(role.id, { vehicleCameraProfileId: vehicle.value }); vehicleLabel.appendChild(vehicle); row.appendChild(vehicleLabel);
    const status = document.createElement("small"); status.dataset.roleStatus = "";
    { const resolved = resolveRoleCamera({ profiles: options.profiles, roleProfile: role }); const anchor = resolved.profile?.style === "fixed" ? findAnchorCamera(options.getMapCameras(), resolved.profile.anchorCameraId) : true; status.textContent = cameraRoleStatus(resolved.profile, resolved.reason || "", !!anchor); }
    row.appendChild(status);
    const simulate = document.createElement("button"); simulate.textContent = options.simulatingRoleId === role.id ? "Dejar de simular" : "Simular"; simulate.onclick = () => options.simulatingRoleId === role.id ? options.onStop() : options.onSimulate(role); row.appendChild(simulate);
    container.appendChild(row);
  });
}
