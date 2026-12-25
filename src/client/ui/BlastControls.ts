import { blastRanges, shotBlast } from "../../../server/shared/shotBlast";
import { styleRanges } from "../../../server/shared/shotStyle";
import type { GunItem } from "../items/GunItem";

function field(parent: HTMLElement, title: string, key: string) {
  const row = document.createElement("label");
  row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;margin:9px 0;color:#d5dee8";
  row.textContent = title;
  const input = document.createElement("input");
  input.dataset.key = key;
  input.setAttribute("aria-label", title);
  input.style.cssText = "width:auto;min-width:0;accent-color:#58a6ff;margin:0;cursor:pointer";
  row.append(input);
  parent.append(row);
  return input;
}

export function blastControls(weapon: GunItem) {
  weapon.blast = shotBlast(weapon.blast);
  const settings = weapon.blast;
  const card = document.createElement("div");
  card.style.cssText = "border:1px solid #fcac514a;border-radius:7px;background:#251c13a6;padding:2px 10px;margin:6px 0 12px";
  const enabled = field(card, "Bomba al impactar", "blastEnabled");
  enabled.type = "checkbox";
  enabled.checked = settings.enabled;
  const controls = document.createElement("div");
  card.append(controls);
  const hint = document.createElement("div");
  hint.style.cssText = "color:#c4b9aa;line-height:1.4;font-size:11px;margin:6px 0";
  card.append(hint);
  controls.hidden = !settings.enabled;
  enabled.onchange = () => {
    settings.enabled = enabled.checked;
    controls.hidden = !settings.enabled;
    refresh();
  };

  const preview = document.createElement("div");
  preview.style.cssText = "display:flex;align-items:center;gap:12px;padding:8px;background:#10171f;border-radius:5px";
  const ring = document.createElement("div");
  ring.style.cssText = "flex:none;width:66px;height:66px;border-radius:50%;border:1px solid #ffb354;display:grid;place-items:center;color:#ffe6b5;font-size:12px;font-weight:600";
  const info = document.createElement("span");
  info.style.cssText = "font-size:12px;line-height:1.5;color:#ffd095";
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
    ring.style.background = settings.falloff ? "radial-gradient(#fa8d42a1, #fa8d4200 70%)" : "#fa8d4240";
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
    Object.assign(input, { type:"number", min, max, step, value:settings[key] });
    input.style.cssText += ";width:76px;background:#0c121b;border:1px solid #ffffff30;border-radius:4px;color:white;padding:5px";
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
  Object.assign(input, { type:"range", min, max, step, value:weapon.shotStyle[key] });
  input.style.width = "38%";
  const output = document.createElement("output");
  output.style.cssText = "color:#8ccaff;min-width:34px;text-align:right";
  input.after(output);
  const refresh = () => { output.textContent = input.value + "×"; };
  input.oninput = () => { weapon.shotStyle[key] = input.valueAsNumber; refresh(); };
  refresh();
  return parent;
}
