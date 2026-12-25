import { teamColor } from "../../../server/shared/PaintGrid";
import type { GunItem } from "../items/GunItem";
import { bounceLimit, liquidRanges } from "../../../server/shared/shotLiquid";
import { drawPaintMask } from "../weapons/PaintMask";

export function liquidControls(weapon: GunItem, changed: () => void = () => {}, profile?:unknown) {
  const card = document.createElement("div");
  card.style.cssText = "font-size:12px;color:#dae8ef";
  const panel = () => {
    const el = document.createElement("div");
    el.style.cssText =
      "padding:10px;margin:6px 0 10px;background:#101c26;border:1px solid #52879988;border-radius:8px";
    card.append(el);
    return el;
  };
  function field(parent: HTMLElement, text: string, key: string, type: string) {
    const label = document.createElement("label");
    label.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:6px;margin:7px 0";
    const input = document.createElement("input");
    input.type = type;
    input.dataset.key = key;
    input.setAttribute("aria-label", text);
    input.style.cssText = "min-width:0;width:32%;accent-color:#42dfba;cursor:pointer";
    const title = document.createElement("span");
    title.textContent = text;
    title.style.flex = "1";
    label.append(title, input);
    parent.append(label);
    return input;
  }
  const bounce = panel();
  const limit = field(bounce, "Rebotes antes de desaparecer", "maxBounces", "number");
  Object.assign(limit, { min: "0", max: "100", step: "1", value: weapon.maxBounces });
  limit.style.cssText += ";background:#101419;color:white;border:1px solid #405162;border-radius:4px;padding:5px";
  const hint = document.createElement("div");
  hint.style.cssText = "font-size:11px;line-height:1.5;color:#a5b8cb";
  bounce.append(hint);
  const paint = panel();
  const top = document.createElement("div");
  top.style.cssText = "display:flex;align-items:center;gap:12px";
  const sample = document.createElement("canvas");
  sample.width = sample.height = 256;
  sample.style.cssText = "width:74px;height:74px;background:#202e3a;border-radius:6px";
  const summary = document.createElement("div");
  summary.style.cssText = "flex:1;font-size:11px;line-height:1.5;color:#a8c2d2";
  top.append(sample, summary);
  paint.append(top);
  const settings = weapon.liquid;
  const roleColor=field(paint,"Color del rol","liquidRoleColor","checkbox");
  roleColor.checked=settings.useRoleColor;
  roleColor.onchange=()=>{settings.useRoleColor=roleColor.checked;refresh();changed();};
  const color = field(paint, "Color de pintura", "liquidColor", "color");
  color.value = settings.color;
  const continuous = field(paint, "Chorro continuo", "liquidContinuous", "checkbox");
  continuous.checked = settings.continuous;
  const refresh = () => {
    bounce.hidden = !weapon.rebote;
    paint.hidden = weapon.projectileType !== "liquid";
    const n = weapon.maxBounces;
    hint.textContent = n
      ? "Desaparece en el contacto " + (n + 1) + " o al terminar el vuelo."
      : "0 mantiene los rebotes hasta el fin del vuelo.";
    if (paint.hidden) return;
    color.disabled=settings.useRoleColor;
    color.value=settings.useRoleColor?teamColor(profile):settings.color;
    color.parentElement!.style.opacity=settings.useRoleColor?".5":"1";
    const ctx = sample.getContext("2d")!;
    ctx.clearRect(0, 0, 256, 256);
    drawPaintMask(ctx, Math.round(settings.splatter * 3) / 3, true, color.value);
    summary.textContent =
      (settings.useRoleColor?"Usa el color base de quien dispara. ":"") + (settings.continuous
        ? "Mantén el disparo para pintar. El caudal controla la frecuencia."
        : "Un pulso por disparo.") +
      " Mancha de hasta " +
      Number((2 * settings.radius).toFixed(2)) +
      " m de diámetro.";
  };
  limit.oninput = () => {
    if (Number.isFinite(limit.valueAsNumber)) weapon.maxBounces = bounceLimit(limit.valueAsNumber);
    refresh();
    limit.dispatchEvent(new Event("bouncechange", { bubbles: true }));
  };
  limit.onchange = () => {
    limit.value = String(weapon.maxBounces);
  };
  color.oninput = () => {
    settings.color = color.value;
    refresh();
    changed();
  };
  continuous.onchange = () => {
    settings.continuous = continuous.checked;
    refresh();
    changed();
  };
  for (const [key, label, unit] of [
    ["flow", "Caudal", "/s"],
    ["width", "Grosor", " m"],
    ["spread", "Dispersión", "%"],
    ["radius", "Radio de mancha", " m"],
    ["splatter", "Salpicaduras del borde", "%"],
    ["droplets", "Gotas por impacto", ""],
    ["dropSize", "Tamaño de gotas", "×"],
    ["splashPower", "Fuerza de salida", "×"],
    ["duration", "Duración", " s"],
  ] as const) {
    const input = field(paint, label, "liquid" + key[0].toUpperCase() + key.slice(1), "range");
    const [min, max, step] = liquidRanges[key];
    Object.assign(input, { min, max, step, value: settings[key] });
    const output = document.createElement("output");
    output.style.cssText = "width:54px;text-align:right;color:#8ce7d0";
    input.after(output);
    const display = () => {
      output.textContent =
        key === "duration" && !settings.duration
          ? "Sesión"
          : Number((settings[key] * (unit === "%" ? 100 : 1)).toFixed(2)) + unit;
    };
    input.oninput = () => {
      settings[key] = input.valueAsNumber;
      display();
      refresh();
      changed();
    };
    display();
  }
  const note = document.createElement("small");
  note.style.cssText = "display:block;color:#a5b8cb;line-height:1.5";
  note.textContent = "La pintura del suelo se conserva por sala. Cada celda cuenta para un solo rol.";
  paint.append(note);
  refresh();
  return { card, refresh };
}
