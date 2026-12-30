import { syncVpRange } from "@viper/ui-components";
import { blastRanges, shotBlast } from "../../../server/shared/shotBlast";
import { styleRanges } from "../../../server/shared/shotStyle";
import type { GunItem } from "../items/GunItem";

function field(parent: HTMLElement, title: string, key: string) {
  const row = document.createElement("label");
  row.className = "vp-shot-field";
  row.textContent = title;
  const input = document.createElement("input");
  input.dataset.key = key;
  input.setAttribute("aria-label", title);
  row.append(input);
  parent.append(row);
  return input;
}

export function blastControls(weapon: GunItem) {
  weapon.blast = shotBlast(weapon.blast);
  const settings = weapon.blast;
  const card = document.createElement("div");
  card.className = "vp-shot-panel";
  const enabled = field(card, "Bomba al impactar", "blastEnabled");
  enabled.type = "checkbox";
  enabled.className = "vp-check";
  enabled.checked = settings.enabled;
  const controls = document.createElement("div");
  card.append(controls);
  const hint = document.createElement("div");
  hint.className = "vp-shot-hint";
  card.append(hint);
  controls.hidden = !settings.enabled;
  enabled.onchange = () => {
    settings.enabled = enabled.checked;
    controls.hidden = !settings.enabled;
    refresh();
  };

  const preview = document.createElement("div");
  preview.className = "vp-shot-preview";
  const ring = document.createElement("div");
  ring.className = "vp-shot-ring";
  const info = document.createElement("span");
  info.className = "vp-shot-info";
  preview.append(ring, info);
  controls.append(preview);
  let impacts: HTMLInputElement;
  const refresh = () => {
    hint.hidden = !settings.enabled && !weapon.rebote;
    hint.textContent = settings.enabled
      ? "El daño de área sustituye al directo. Los VFX de impacto y colisión usan el mismo límite. La estela continúa durante el vuelo."
      : "El efecto de impacto se reproduce solo en el primer choque. La estela continúa en los rebotes.";
    if (impacts) {
      impacts.disabled = !weapon.rebote;
      impacts.style.opacity = weapon.rebote ? "1" : ".55";
    }
    ring.classList.toggle("has-falloff", settings.falloff);
    ring.textContent = "Ø " + Number((2 * settings.radius).toFixed(2)) + " m";
    const damage = settings.falloff ? settings.damage + " → 0" : String(settings.damage);
    const limit = weapon.maxBounces ? Math.min(settings.impacts, weapon.maxBounces + 1) : settings.impacts;
    info.textContent = damage + " de daño por impacto. " +
      (!weapon.rebote || limit === 1 ? "Solo el primer impacto." : "Primeros " + limit + " impactos.");
  };
  for (const [key, title] of [["radius","Radio (m)"],["damage","Daño de área"],["impacts","Impactos con daño"]] as const) {
    const input = field(controls, title, "blast" + key[0].toUpperCase() + key.slice(1));
    if (key === "impacts") impacts = input;
    const [min, max, step] = blastRanges[key];
    input.className = "vp-input";
    Object.assign(input, { type:"number", min, max, step, value:settings[key] });
    input.oninput = () => {
      if (!Number.isFinite(input.valueAsNumber)) return;
      settings[key] = shotBlast({ ...settings, [key]: input.valueAsNumber })[key];
      refresh();
    };
    input.onchange = input.onblur = () => { input.value = String(settings[key]); };
  }
  for (const [key, title] of [["falloff","Menos daño hacia el borde"],["selfDamage","Afectar al tirador"]] as const) {
    const input = field(controls, title, key === "falloff" ? "blastFalloff" : "blastSelfDamage");
    input.type = "checkbox";
    input.className = "vp-check";
    input.checked = settings[key];
    input.onchange = () => { settings[key] = input.checked; refresh(); };
  }
  refresh();
  return { card, refresh };
}

export function effectScale(weapon: GunItem, key: "impactScale" | "tracerScale" | "collisionScale", label: string) {
  const parent = document.createElement("div");
  const input = field(parent, label, key);
  const [min, max, step] = styleRanges[key];
  input.className = "vp-range";
  Object.assign(input, { type:"range", min, max, step, value:weapon.shotStyle[key] });
  syncVpRange(input);
  input.addEventListener("input", () => syncVpRange(input));
  const output = document.createElement("output");
  output.className = "vp-shot-value";
  input.after(output);
  const refresh = () => { output.textContent = input.value + "×"; };
  input.oninput = () => { weapon.shotStyle[key] = input.valueAsNumber; refresh(); };
  refresh();
  return parent;
}
