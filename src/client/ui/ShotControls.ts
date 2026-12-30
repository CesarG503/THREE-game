import { createVpButton, syncVpRange } from "@viper/ui-components";
import { shotStyle, styleRanges, shotResources, type ShotResource } from "../../../server/shared/shotStyle";
import { preloadShotResource } from "../weapons/ShotVfx";
import type { GunItem } from "../items/GunItem";

export function shotControls(weapon: GunItem, expanded: boolean, onChange?: (key: string) => void) {
  const panel = document.createElement("details");
  panel.open = expanded;
  panel.className = "vp-shot-panel";
  const summary = document.createElement("summary");
  summary.className = "vp-shot-summary";
  summary.textContent = "Destello, bala y estelas";
  panel.append(summary);
  weapon.shotStyle = shotStyle(weapon.shotStyle);

  function row(label: string, key: string, type: string) {
    const wrapper = document.createElement("label");
    wrapper.className = "vp-shot-field";
    wrapper.textContent = label;
    const input = document.createElement("input");
    input.type = type;
    input.className = type === "checkbox" ? "vp-check" : type === "number" ? "vp-input" : "vp-" + type;
    input.dataset.key = key;
    input.setAttribute("aria-label", label);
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
    input.value = weapon.shotStyle[key];
    input.oninput = () => { weapon.shotStyle[key] = input.value; onChange?.(key); };
  }

  function slider(label: string, key: keyof typeof styleRanges, unit = "") {
    const input = row(label, key, "range");
    const [min, max, step] = styleRanges[key];
    Object.assign(input, { min, max, step, value: weapon.shotStyle[key] });
    syncVpRange(input);
    input.addEventListener("input", () => syncVpRange(input));
    const readout = document.createElement("output");
    readout.className = "vp-shot-value";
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
  hint.className = "vp-shot-hint";
  hint.textContent = "Con clic derecho, el anillo marca el primer contacto previsto hasta 250 m. La compensación ajusta el tiro a la cruceta si el objetivo está al alcance.";
  panel.append(hint);
  function section(title: string) {
    const heading = document.createElement("div");
    heading.className = "vp-shot-heading";
    heading.textContent = title;
    panel.append(heading);
  }
  function resource(label: string, key: "flashVfx" | "flightVfx", scale: "flashScale" | "flightScale") {
    section(label);
    const select = document.createElement("select");
    select.dataset.key = key;
    select.setAttribute("aria-label", label);
    select.className = "vp-select";
    for (const [id, title] of Object.entries(shotResources)) select.add(new Option(title, id));
    select.value = weapon.shotStyle[key];
    const bar = document.createElement("div");
    bar.className = "vp-shot-bar";
    const step = (direction: number) => {
      const button = createVpButton({
        variant: "icon", size: "xs", icon: direction < 0 ? "arrowLeft" : "arrowRight",
        ariaLabel: label + (direction < 0 ? " anterior" : " siguiente"),
      });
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
