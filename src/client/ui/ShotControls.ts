import { shotStyle, styleRanges, shotResources, type ShotResource } from "../../../server/shared/shotStyle";
import { preloadShotResource } from "../weapons/ShotVfx";
import type { GunItem } from "../items/GunItem";

export function shotControls(weapon: GunItem, expanded: boolean, onChange?: (key: string) => void) {
  const panel = document.createElement("details");
  panel.open = expanded;
  panel.style.cssText = "background:#0c121b88;border:1px solid #ffffff20;border-radius:6px;padding:10px;margin:4px 0 14px;color:#d5dee8;font-size:12px";
  const summary = document.createElement("summary");
  summary.style.cssText = "cursor:pointer;color:#8ccaff;font-weight:600";
  summary.textContent = "Destello, bala y estelas";
  panel.append(summary);
  weapon.shotStyle = shotStyle(weapon.shotStyle);

  function row(label: string, key: string, type: string) {
    const wrapper = document.createElement("label");
    wrapper.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:6px;margin:10px 0";
    wrapper.textContent = label;
    const input = document.createElement("input");
    input.type = type;
    input.dataset.key = key;
    input.setAttribute("aria-label", label);
    input.style.cssText = "accent-color:#58a6ff;cursor:pointer;margin:0;min-width:0";
    wrapper.append(input);
    panel.append(wrapper);
    return input;
  }

  function toggle(label: string, key: "aimGuide" | "compensateDrop") {
    const input = row(label, key, "checkbox");
    input.checked = weapon[key];
    input.onchange = () => {
      weapon[key] = input.checked;
      onChange?.(key);
    };
  }

  function color(label: string, key: "lineColor" | "smokeColor") {
    const input = row(label, key, "color");
    input.style.cssText += ";background:transparent;border:0;padding:0;width:64px;height:24px";
    input.value = weapon.shotStyle[key];
    input.oninput = () => { weapon.shotStyle[key] = input.value; onChange?.(key); };
  }

  function slider(label: string, key: keyof typeof styleRanges, unit = "") {
    const input = row(label, key, "range");
    input.style.width = "35%";
    const [min, max, step] = styleRanges[key];
    Object.assign(input, { min, max, step, value: weapon.shotStyle[key] });
    const readout = document.createElement("output");
    readout.style.cssText = "min-width:48px;color:#8ccaff;font-variant-numeric:tabular-nums;text-align:right";
    input.after(readout);
    const refresh = () => { readout.textContent = input.value + unit; };
    refresh();
    input.oninput = () => {
      weapon.shotStyle[key] = input.valueAsNumber;
      refresh();
      onChange?.(key);
    };
    return input;
  }

  toggle("Guía al apuntar", "aimGuide");
  toggle("Compensar caída", "compensateDrop");
  const hint = document.createElement("div");
  hint.style.cssText = "color:#a5b3c5;line-height:1.45;margin-bottom:12px";
  hint.textContent = "Con clic derecho, el anillo marca el primer contacto previsto hasta 250 m. La compensación ajusta el tiro a la cruceta si el objetivo está al alcance.";
  panel.append(hint);
  function section(title: string) {
    const heading = document.createElement("div");
    heading.style.cssText = "border-top:1px solid #ffffff24;padding-top:10px;color:#8ccaff;font-weight:600";
    heading.textContent = title;
    panel.append(heading);
  }
  function resource(label: string, key: "flashVfx" | "flightVfx", scale: "flashScale" | "flightScale") {
    section(label);
    const select = document.createElement("select");
    select.dataset.key = key;
    select.setAttribute("aria-label", label);
    select.style.cssText = "width:100%;min-width:0;color:#f2f6ff;background:#182432;border:1px solid #41556a;border-radius:5px;padding:7px 4px;font-size:12px;cursor:pointer";
    for (const [id, title] of Object.entries(shotResources)) select.add(new Option(title, id));
    select.value = weapon.shotStyle[key];
    const bar = document.createElement("div");
    bar.style.cssText = "display:flex;gap:4px;margin:8px 0";
    const step = (direction: number) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = direction < 0 ? "‹" : "›";
      button.setAttribute("aria-label", label + (direction < 0 ? " anterior" : " siguiente"));
      button.style.cssText = "flex:none;background:#20364c;color:#a8d7ff;border:0;border-radius:4px;font-size:20px;width:26px;cursor:pointer";
      button.onclick = () => {
        select.selectedIndex = (select.selectedIndex + direction + select.length) % select.length;
        select.dispatchEvent(new Event("change"));
      };
      return button;
    };
    bar.append(step(-1), select, step(1));
    panel.append(bar);
    const size = slider("Escala", scale, "×");
    size.setAttribute("aria-label", "Escala de " + label);
    size.disabled = select.value === "none";
    select.onchange = () => {
      weapon.shotStyle[key] = select.value as ShotResource;
      preloadShotResource(weapon.shotStyle[key]);
      size.disabled = select.value === "none";
      onChange?.(key);
    };
  }
  resource("VFX · Salida del cañón", "flashVfx", "flashScale");
  resource("VFX · Proyectil en vuelo", "flightVfx", "flightScale");
  section("Trayectoria");
  color("Color de la línea", "lineColor");
  slider("Grosor", "lineWidth", " m");
  slider("Opacidad", "lineOpacity");
  slider("Duración", "lineLife", " s");
  slider("Fase", "phaseSpeed", " m/s");
  slider("Fresnel", "fresnel");
  section("Humo");
  color("Color del humo", "smokeColor");
  slider("Ancho", "smokeWidth", " m");
  slider("Densidad", "smokeOpacity");
  slider("Persistencia", "smokeLife", " s");
  slider("Ascenso", "smokeRise", " m/s");
  return panel;
}
