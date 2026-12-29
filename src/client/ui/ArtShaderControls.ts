import { syncVpRange } from "@viper/ui-components";
import { artControls, artNames, normalizeArt, type ArtId, type ArtValues } from "../fx/ArtSettings";

const looks: Record<ArtId, Record<string, ArtValues>> = {
  vanGogh: {
    "Noche azul": { swirl: 1.25, pigment: 0.68, toning: 0.62, shadowTint: "#122682", lightTint: "#ffdc54", brushAngle: 52 },
    "Pincel fino": { strokeSize: 5, brushWidth: 0.29, flowScale: 68, contour: 1, toning: 0.12, impasto: 0.41 },
    "Espátula": { strokeSize: 18, brushWidth: 0.6, impasto: 0.8, canvasGrain: 0.08, swirl: 0.33 }
  },
  kuwahara: {
    "Acuarela": { radiusPx: 7, sharpness: 2, anisotropy: 0.48, sampleQuality: 1, detail: 0.14 },
    "Óleo definido": { radiusPx: 8, sharpness: 8, anisotropy: 0.82, sampleQuality: 1, detail: 0 }
  },
  halftone: {
    "Papel prensa": { spacingPx: 5, inkGain: 0.94, misprint: 0.15, paperColor: "#f4e5ce" },
    "Grabado": { patternMode: 1, spacingPx: 6, depthTurn: 12, rotationDeg: 20, misprint: 0, blackInk: 1 }
  },
  dither: {
    "Consola": { colorMode: 2, colorCount: 4, ink0: "#122c28", ink1: "#386549", ink2: "#8ba94e", ink3: "#e0ee9b", pixelSize: 3 },
    "Arcade": { colorMode: 2, pixelSize: 3, matrixIndex: 2 },
    "Monocromo": { colorMode: 1, levels: 4, matrixIndex: 2, pixelSize: 2 }
  }
};

function visible(id: ArtId, key: string, values: ArtValues) {
  if (key === "worldSize") return values.worldAnchor === 1;
  if (key === "strokeSize" || key === "animationSpeed") return values.worldAnchor !== 1;
  if (key === "anisotropy") return values.kernelMode === 1;
  if (id !== "dither") return true;
  if (key === "levels") return values.colorMode !== 2;
  if (key === "colorCount") return values.colorMode === 2;
  if (key.startsWith("ink")) return values.colorMode === 2 && Number(key.slice(3)) < Number(values.colorCount);
  return true;
}

export function artShaderControls(id: ArtId, values: ArtValues, apply: () => void) {
  const details = document.createElement("details");
  details.className = "art-settings";
  const summary = document.createElement("summary");
  summary.textContent = "Ajustes de " + artNames[id];
  const presets = document.createElement("div");
  presets.className = "shader-actions";
  const grid = document.createElement("div");
  grid.className = "art-grid";
  details.append(summary, presets, grid);
  const sync: (() => void)[] = [];

  function update() {
    for (const refresh of sync) refresh();
    apply();
  }

  for (const [name, preset] of Object.entries({ ...looks[id], Restablecer: {} })) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "vp-btn vp-btn--secondary vp-btn--sm";
    button.textContent = name;
    button.onclick = () => {
      const placement = id === "vanGogh" && name !== "Restablecer"
        ? { worldAnchor: values.worldAnchor, worldSize: values.worldSize } : {};
      Object.assign(values, normalizeArt(id, preset), placement);
      update();
    };
    presets.append(button);
  }

  for (const [key, field] of Object.entries(artControls[id])) {
    const row = document.createElement("div");
    row.className = "art-control art-" + field.type;
    const label = document.createElement("span");
    label.textContent = field.label;
    row.append(label);
    grid.append(row);
    sync.push(() => { row.hidden = !visible(id, key, values); });

    if (field.type === "toggle") {
      const toggle = document.createElement("input");
      toggle.type = "checkbox"; toggle.classList.add("vp-check");
      toggle.setAttribute("aria-label", field.label);
      toggle.onchange = () => { values[key] = Number(toggle.checked); update(); };
      const wrapper = document.createElement("label");
      wrapper.append(toggle, label);
      const hint = document.createElement("small");
      hint.textContent = "Usa la escala del mundo y pausa la animación del flujo.";
      row.append(wrapper, hint);
      sync.push(() => { toggle.checked = values[key] === 1; });
    } else if (field.type === "select") {
      const select = document.createElement("select");
      select.className = "vp-select";
      select.setAttribute("aria-label", field.label);
      field.options.forEach((text, i) => select.add(new Option(text, String(i))));
      select.onchange = () => { values[key] = Number(select.value); update(); };
      row.append(select);
      sync.push(() => { select.value = String(values[key]); });
    } else if (field.type === "color") {
      const input = document.createElement("input");
      input.type = "color"; input.classList.add("vp-color");
      input.setAttribute("aria-label", field.label);
      input.oninput = () => { values[key] = input.value; apply(); };
      row.append(input);
      sync.push(() => { input.value = String(values[key]); });
    } else {
      const slider = document.createElement("input");
      const number = document.createElement("input");
      slider.type = "range"; slider.classList.add("vp-range");
      number.type = "number"; number.classList.add("vp-input");
      for (const input of [slider, number]) {
        input.min = String(field.min);
        input.max = String(field.max);
        input.step = String(field.step);
        input.setAttribute("aria-label", field.label);
      }
      if (key === "flowScale") sync.push(() => {
        const title = values.worldAnchor === 1 ? "Escala del flujo (cm)" : field.label;
        label.textContent = title;
        for (const input of [slider, number]) input.setAttribute("aria-label", title);
      });
      slider.oninput = () => {
        values[key] = slider.valueAsNumber;
        number.value = slider.value;
        syncVpRange(slider);
        if (key === "colorCount") update();
        else apply();
      };
      number.onchange = () => {
        if (Number.isFinite(number.valueAsNumber)) {
          slider.value = number.value;
          values[key] = slider.valueAsNumber;
        }
        update();
      };
      row.append(slider, number);
      sync.push(() => { slider.value = number.value = String(values[key]); syncVpRange(slider); });
    }
  }
  for (const refresh of sync) refresh();
  return details;
}
