import { createVpButton, syncVpRange } from "@viper/ui-components";
import { environmentGroup } from "./environmentMenu";
import { artShaderControls } from "./ArtShaderControls";
import { isArtEffect } from "../fx/ArtSettings";
import {normalizeChromatic} from "../fx/ChromaticEffect";
import {normalizeToon} from "../fx/ToonEffect";
import { cameraEffects, cameraPresets, layer, normalizeCameraLayers, type CameraEffectId, type CameraLayer } from "../fx/CameraShaderSettings";
import "./CameraShaderPanel.css";

function button(label: string, action: () => void, description = label) {
  const icon = new Map([["↑", "arrowUp"], ["↓", "arrowDown"], ["×", "close"]]).get(label);
  return createVpButton({ label: icon ? undefined : label, icon, size: "sm",
    variant: icon ? "icon" : "secondary", title: description, ariaLabel: description, onClick: action });
}

export class CameraShaderPanel {
  readonly element = document.createElement("section");
  private layers: CameraLayer[] = [];
  private source: unknown;
  private collapsed = new Set<CameraEffectId>();
  private list = document.createElement("div");
  private picker = document.createElement("select");
  private add: HTMLButtonElement;

  constructor(private apply: (layers: CameraLayer[]) => CameraLayer[]) {
    this.element.className = "camera-shaders";
    this.element.setAttribute("aria-label", "Shaders de cámara");
    const title = document.createElement("h3");
    title.textContent = "Shaders de cámara";
    const presets = document.createElement("div");
    environmentGroup(this.element, title, "camera", "var(--vp-purple)");
    this.picker.className = "vp-select";
    presets.className = "shader-actions";
    const presetLabel = document.createElement("span");
    presetLabel.textContent = "Aplicar mezcla";
    presets.append(presetLabel);
    for (const preset of cameraPresets) {
      presets.append(button(preset.name, () => this.commit(normalizeCameraLayers(preset.layers))));
    }
    presets.append(button("Sin efectos", () => this.commit([])));
    const toolbar = document.createElement("div");
    toolbar.className = "shader-actions";
    this.picker.setAttribute("aria-label", "Efecto de cámara");
    this.add = button("Añadir efecto", () => this.commit([...this.layers, layer(this.picker.value as CameraEffectId)]));
    toolbar.append(this.picker, this.add);
    this.element.append(title, presets, this.list, toolbar, this.savedMixes());
    this.refresh([]);
  }

  private savedMixes() {
    const storageKey = "editor.cameraShaderMixes.v1";
    const mixes = new Map<string, CameraLayer[]>();
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Mis mezclas";
    const actions = document.createElement("div");
    actions.className = "shader-actions";
    const name = document.createElement("input");
    name.className = "vp-input";
    name.placeholder = "Nombre de la mezcla";
    name.setAttribute("aria-label", name.placeholder);
    const saved = document.createElement("select");
    saved.className = "vp-select";
    saved.setAttribute("aria-label", "Mezclas guardadas en este navegador");
    const status = document.createElement("span");
    status.setAttribute("role", "status");
    try {
      const entries = JSON.parse(localStorage.getItem(storageKey) || "[]");
      for (const entry of entries) {
        if (Array.isArray(entry) && typeof entry[0] === "string") mixes.set(entry[0], normalizeCameraLayers(entry[1]));
      }
    } catch { status.textContent = "No se pudieron leer las mezclas guardadas."; }

    const persist = (next: Map<string, CameraLayer[]>) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify([...next]));
      } catch {
        status.textContent = "El navegador no pudo guardar el cambio.";
        return false;
      }
      mixes.clear();
      next.forEach((layers, key) => mixes.set(key, layers));
      return true;
    };
    const save = button("Guardar mezcla", () => {
      const key = name.value.trim();
      if (!key) { name.focus(); return; }
      if (!persist(new Map(mixes).set(key, normalizeCameraLayers(this.layers)))) return;
      refresh();
      saved.value = key;
      status.textContent = "Mezcla guardada en este navegador.";
    });
    const load = button("Aplicar", () => this.commit(normalizeCameraLayers(mixes.get(saved.value))));
    const remove = button("Eliminar", () => {
      const next = new Map(mixes);
      next.delete(saved.value);
      if (!persist(next)) return;
      refresh();
      status.textContent = "Mezcla eliminada.";
    });
    const refresh = () => {
      saved.replaceChildren(...Array.from(mixes.keys(), key => new Option(key, key)));
      saved.disabled = load.disabled = remove.disabled = !mixes.size;
    };
    refresh();
    actions.append(name, save, saved, load, remove, status);
    details.append(summary, actions);
    return details;
  }

  private commit(layers: CameraLayer[]) {
    this.refresh(this.apply(layers));
  }

  refresh(input: unknown) {
    if (input === this.source) return;
    this.source = input;
    this.layers = normalizeCameraLayers(input);
    this.list.replaceChildren();
    const options = Object.entries(cameraEffects).filter(([id]) => !this.layers.some(row => row.effect === id));
    this.picker.replaceChildren(...options.map(([id, label]) => new Option(label, id)));
    this.add.disabled = this.picker.disabled = !options.length;
    if (!this.layers.length) this.list.textContent = "Sin efectos de cámara activos.";
    this.layers.forEach((row, index) => {
      const name = cameraEffects[row.effect];
      const line = document.createElement("div");
      line.className = "shader-layer";
      const enabled = document.createElement("input");
      enabled.type = "checkbox"; enabled.classList.add("vp-check");
      enabled.checked = row.enabled;
      enabled.onchange = () => { row.enabled = enabled.checked; this.source = this.apply(this.layers); };
      const label = document.createElement("label");
      label.append(enabled, name);
      const range = document.createElement("input");
      range.type = "range"; range.classList.add("vp-range");
      range.min = "0";
      range.max = "100";
      range.value = String(Math.round(row.strength * 100));
      range.setAttribute("aria-label", "Intensidad de " + name);
      syncVpRange(range);
      const value = document.createElement("output");
      value.textContent = range.value + "%";
      range.oninput = () => {
        row.strength = Number(range.value) / 100;
        value.textContent = range.value + "%";
        syncVpRange(range);
        this.source = this.apply(this.layers);
      };
      const move = (offset: number) => {
        const next = this.layers.slice();
        next.splice(index + offset, 0, ...next.splice(index, 1));
        this.commit(next);
      };
      const up = button("↑", () => move(-1), "Subir " + name);
      const down = button("↓", () => move(1), "Bajar " + name);
      up.disabled = index === 0;
      down.disabled = index === this.layers.length - 1;
      line.append(label, range, value, up, down, button("×", () => this.commit(this.layers.filter(entry => entry !== row)), "Quitar " + name));
      const character = document.createElement("input");
      character.type = "checkbox"; character.classList.add("vp-check");
      character.checked = row.applyToCharacter !== false;
      character.onchange = () => {
        row.applyToCharacter = character.checked;
        this.source = this.apply(this.layers);
      };
      const characterLabel = document.createElement("label");
      characterLabel.className = "shader-character";
      characterLabel.title = "Desmarca para conservar el aspecto de tu personaje antes de esta capa.";
      characterLabel.append(character, "Aplicar al personaje");
      line.append(characterLabel);
      if (isArtEffect(row.effect)) {
        const controls = artShaderControls(row.effect, row[row.effect]!, () => {
          this.source = this.apply(this.layers);
        });
        controls.open = !this.collapsed.has(row.effect);
        controls.ontoggle = () => {
          if (controls.open) this.collapsed.delete(row.effect);
          else this.collapsed.add(row.effect);
        };
        line.append(controls);
      }
      if(row.effect==='toon'){
        row.toon=normalizeToon(row.toon);
        for(const [key,title,min,max,step] of [['toneSteps','Tone steps',2,12,1],['outlineWidth','Outline width (px)',0,6,0.25],['rimLight','Rim light',0,1,0.05],['hatching','Hatching',0,1,0.05]] as const){
          const label=document.createElement('label'),input=document.createElement('input');label.textContent=title;input.type='number'; input.classList.add("vp-input");input.min=String(min);input.max=String(max);input.step=String(step);input.value=String(row.toon[key]);input.setAttribute('aria-label',title);input.onchange=()=>{row.toon=normalizeToon({...row.toon,[key]:Number(input.value)});this.source=this.apply(this.layers);};label.append(input);line.append(label);
        }
        const color=document.createElement('input');color.type='color'; color.classList.add("vp-color");color.value=row.toon.outlineColor;color.setAttribute('aria-label','Outline color');color.oninput=()=>{row.toon!.outlineColor=color.value;this.source=this.apply(this.layers);};line.append(color);
      }
      if(row.effect==='chromatic'){
        row.chromatic=normalizeChromatic(row.chromatic);
        for(const [key,title,min,max,step] of [['strength','Strength',0,3,0.05],['centerX','Center X',-1,1,0.01],['centerY','Center Y',-1,1,0.01],['scale','Scale',0.5,2,0.01],['speed','Velocidad cromática',0,5,0.1]] as const){
          const label=document.createElement('label'),input=document.createElement('input');label.textContent=title;input.type='number'; input.classList.add("vp-input");input.min=String(min);input.max=String(max);input.step=String(step);input.value=String(row.chromatic[key]);input.setAttribute('aria-label',title);input.onchange=()=>{row.chromatic=normalizeChromatic({...row.chromatic,[key]:Number(input.value)});input.value=String(row.chromatic[key]);this.source=this.apply(this.layers);};label.append(input);line.append(label);
        }
        const label=document.createElement('label'),input=document.createElement('input');label.textContent='Animated';input.type='checkbox'; input.classList.add("vp-check");input.checked=row.chromatic.animated;input.onchange=()=>{row.chromatic!.animated=input.checked;this.source=this.apply(this.layers);};label.append(input);line.append(label);
      }
      this.list.append(line);
    });
  }
}
