import { shotStyle, styleRanges } from "../../../server/shared/shotStyle";
import type { GunItem } from "../items/GunItem";

export function shotControls(weapon: GunItem, expanded: boolean, onChange?: () => void) {
  const panel = document.createElement("details");
  panel.open = expanded;
  panel.style.cssText = "background:#0c121b88;border:1px solid #ffffff20;border-radius:6px;padding:10px;margin:4px 0 14px;color:#d5dee8;font-size:12px";
  const summary = document.createElement("summary");
  summary.style.cssText = "cursor:pointer;color:#8ccaff;font-weight:600";
  summary.textContent = "Guía, trayectoria y humo";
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

  function toggle(label: string, key: "aimGuide" | "compensateDrop" | "flash") {
    const input = row(label, key, "checkbox");
    input.checked = key === "flash" ? weapon.shotStyle.flash : weapon[key];
    input.onchange = () => {
      if (key === "flash") weapon.shotStyle.flash = input.checked;
      else weapon[key] = input.checked;
      onChange?.();
    };
  }

  function color(label: string, key: "lineColor" | "smokeColor") {
    const input = row(label, key, "color");
    input.style.cssText += ";background:transparent;border:0;padding:0;width:64px;height:24px";
    input.value = weapon.shotStyle[key];
    input.oninput = () => { weapon.shotStyle[key] = input.value; onChange?.(); };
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
      onChange?.();
    };
  }

  toggle("Guía al apuntar", "aimGuide");
  toggle("Compensar caída", "compensateDrop");
  const hint = document.createElement("div");
  hint.style.cssText = "color:#a5b3c5;line-height:1.45;margin-bottom:12px";
  hint.textContent = "Con clic derecho, el anillo marca el primer contacto previsto hasta 250 m. La compensación ajusta el tiro a la cruceta si el objetivo está al alcance.";
  panel.append(hint);
  toggle("Destello de bala", "flash");
  color("Color de la línea", "lineColor");
  slider("Grosor", "lineWidth", " m");
  slider("Opacidad", "lineOpacity");
  slider("Duración", "lineLife", " s");
  slider("Fase", "phaseSpeed", " m/s");
  slider("Fresnel", "fresnel");
  color("Color del humo", "smokeColor");
  slider("Ancho", "smokeWidth", " m");
  slider("Densidad", "smokeOpacity");
  slider("Persistencia", "smokeLife", " s");
  slider("Ascenso", "smokeRise", " m/s");
  return panel;
}
