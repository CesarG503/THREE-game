import { createVpButton, injectVpSystemStyles, type VpButtonSize, type VpButtonVariant } from "@viper/ui-components";
import type { VpIconName } from "@viper/ui-engine/core";
import { CameraShaderPanel } from "./CameraShaderPanel";
import { normalizeCameraLayers, cameraEffects } from "../fx/CameraShaderSettings";
import { chances, dayModes } from "../platform/dayCycle";
import {
  currentStateIndex, DEFAULT_DAY_NIGHT_TIMELINE, formatTimeOfDayHHMM, keyframeRange,
  normalizeTimeline, removeKeyframeFromTimeline, setKeyframeDuration, setKeyframeEndTime,
  setKeyframeStartTime, type TimelineKeyframe
} from "../platform/timelineDefaults";
import type { DayCycleMode, DayNightProfile, EnvironmentConfig } from "../types/game.types";

interface Host {
  config: () => EnvironmentConfig;
  change: (patch: Partial<EnvironmentConfig>) => void;
  refresh: () => void;
  pausePreview: () => void;
  addState: () => void;
  signals: (state: TimelineKeyframe, duration: number, save: (changes: Partial<TimelineKeyframe>) => void) => void;
  skyLabel: (type: string) => string;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

function stateIcon(k: TimelineKeyframe): VpIconName {
  if (k.skyType === "night" || k.icon === "🌙") return "moon";
  if (k.skyType === "sunset" || k.icon === "🌇") return "descent";
  if (k.icon === "🌅" || k.label.toLowerCase().includes("amanecer")) return "ascent";
  if (k.skyType === "cloudy" || k.skyType === "fog") return "clouds";
  return "sun";
}

function button(
  text: string,
  action: () => void,
  title = text,
  cls = "",
  opts: { icon?: VpIconName; variant?: VpButtonVariant; size?: VpButtonSize } = {},
) {
  const btn = createVpButton({
    label: text || undefined,
    icon: opts.icon,
    variant: opts.variant ?? "secondary",
    size: opts.size ?? "xs",
    title,
    ariaLabel: title,
    className: cls || undefined,
    onClick: action,
  });
  return btn;
}

function label(text: string, input: HTMLElement) {
  const result = el("label", text);
  result.append(input);
  return result;
}

function field(type: string, title: string, value: string, save: (v: string) => void) {
  const input = el("input", "", "vp-input");
  input.type = type;
  input.title = title;
  input.setAttribute("aria-label", title);
  input.value = value;
  input.onchange = () => save(input.value);
  return input;
}

function select(title: string, entries: Record<string,string>, value: string, save: (value: string) => void) {
  const input = el("select", "", "vp-select");
  input.setAttribute("aria-label", title);
  for (const [key, text] of Object.entries(entries)) input.add(new Option(text, key));
  input.value = value;
  input.onchange = () => save(input.value);
  return input;
}

function copyProfile(profiles: DayNightProfile[], source?: DayNightProfile): DayNightProfile {
  let n = 1;
  while (profiles.some(p => p.name === "Ciclo de Día " + n)) n++;
  return {
    ...source, id: "day_" + crypto.randomUUID(), isDefault: false,
    name: "Ciclo de Día " + n, enabled: true, weight: source?.weight ?? 1,
    timeline: normalizeTimeline(source?.timeline ?? DEFAULT_DAY_NIGHT_TIMELINE)
  };
}

const hour = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return h + m / 60;
};

export class DayCycleEditor {
  readonly element = el("div", "", "day-editor");
  readonly camera: CameraShaderPanel;
  private scope = el("div", "", "day-scope");
  private nav = el("div", "", "day-nav");
  private strip = el("div", "", "day-strip");
  private cursor = el("i");
  private cards = el("div", "", "day-cards");
  private notice = el("span", "", "day-notice");
  private lastTimeline?: TimelineKeyframe[];
  private lastState = "";
  private editOverride = false;

  constructor(private host: Host) {
    injectVpSystemStyles();
    this.notice.setAttribute("role", "status");
    this.element.append(this.nav, this.strip, this.cards, this.notice);
    this.camera = new CameraShaderPanel(layers => {
      const config = host.config();
      const state = this.selected();
      if (this.editOverride && state.cameraLayers) {
        this.patch(state, { cameraLayers: normalizeCameraLayers(layers) }, false);
        this.lastTimeline = config.dayNightTimeline;
        this.updateMixLabels();
        return this.selected().cameraLayers;
      }
      host.change({ cameraLayers: layers });
      this.updateMixLabels();
      return config.cameraLayers;
    });
    this.camera.element.querySelector("h3").after(this.scope);
  }

  private selected() {
    const config = this.host.config();
    return config.dayNightTimeline.find(k => k.id === config.selectedEnvironmentStateId) ?? config.dayNightTimeline[0];
  }

  private commit(timeline: TimelineKeyframe[], id: string, refresh = true) {
    const state = timeline.find(k => k.id === id) ?? timeline[0];
    this.host.change({ dayNightTimeline: timeline, timeOfDay: state.time, selectedEnvironmentStateId: state.id });
    if (refresh) this.host.refresh();
  }

  private patch(k: TimelineKeyframe, patch: Partial<TimelineKeyframe>, refresh = true) {
    this.commit(this.host.config().dayNightTimeline.map(row => row.id === k.id ? { ...row, ...patch } : row), k.id, refresh);
  }

  private activate(profiles: DayNightProfile[], active: DayNightProfile, mode: DayCycleMode) {
    const config = this.host.config();
    const keep = config.activeTimelineProfileId === active.id;
    this.host.change({
      dayNightProfiles: profiles, activeTimelineProfileId: active.id, dayCycleMode: mode,
      dayNightTimeline: active.timeline, selectedEnvironmentStateId: keep ? config.selectedEnvironmentStateId : active.timeline[0].id,
      timeOfDay: keep ? config.timeOfDay : active.timeline[0].time
    });
    this.host.refresh();
  }

  private renderNav() {
    const { dayNightProfiles: profiles, activeTimelineProfileId: active, dayCycleMode: mode } = this.host.config();
    const tabs = el("div", "", "day-tabs");
    const add = (source?: DayNightProfile) => {
      const copy = copyProfile(profiles, source);
      this.activate([...profiles, copy], copy, mode);
    };
    for (const p of profiles) {
      const group = el("div", "", "day-tab");
      group.dataset.active = String(p.id === active);
      const duplicate = button("", () => add(this.host.config().dayNightProfiles.find(row => row.id === p.id)), "Duplicar ciclo · " + p.name, "day-duplicate", { icon: "copy", variant: "secondary" });
      group.append(button(p.name, () => this.activate(profiles, p, mode), p.name, "", { variant: p.id === active ? "accent" : "secondary" }), duplicate);
      tabs.append(group);
    }
    const actions = el("div", "", "day-actions");
    actions.append(
      button("Ciclo", () => add(), "Agregar Nueva Configuración de Ciclo", "", { icon: "add" }),
      button("Todos los ciclos (" + profiles.length + ")", () => this.openPlanner(), "Ver todos los ciclos", "day-primary", { icon: "layers", variant: "accent" }),
      el("span", dayModes[mode]),
      button("Agregar Estado", this.host.addState, "Agregar Nuevo Estado / Hora al Día", "", { icon: "add", variant: "success" }),
    );
    this.nav.replaceChildren(actions, tabs);
    const current = tabs.querySelector<HTMLElement>('[data-active="true"]');
    if (current) tabs.scrollLeft = current.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - current.offsetWidth) / 2;
  }

  private openPlanner() {
    this.host.pausePreview();
    const config = this.host.config();
    const profiles = structuredClone(config.dayNightProfiles);
    let mode = config.dayCycleMode;
    let active = config.activeTimelineProfileId;
    const dialog = el("dialog", "", "day-planner");
    dialog.setAttribute("aria-label", "Todos los ciclos");
    const rows = el("div", "", "day-rows");
    const note = el("p");
    const choice = select("Reproducción de días", dayModes, mode, v => { mode = v as DayCycleMode; draw(); });
    const header = el("div", "", "day-actions");
    header.append(el("h2", "Todos los ciclos"), choice);
    const footer = el("div", "", "day-actions");
    const save = button("Guardar cambios", () => {
      this.activate(profiles, profiles.find(p => p.id === active) ?? profiles[0], mode);
      dialog.close();
    }, "Guardar cambios", "day-primary");
    footer.append(button("+ Nuevo ciclo", () => {
      profiles.push(copyProfile(profiles));
      draw();
      rows.scrollTop = rows.scrollHeight;
    }), button("Cancelar", () => dialog.close()), save);
    const updateOdds = () => {
      const odds = chances(profiles, mode, active);
      const none = !profiles.some(p => p.enabled);
      const zero = !profiles.some(p => p.enabled && p.weight > 0);
      save.disabled = mode !== "single" && (none || (mode === "weighted" && zero));
      note.textContent = save.disabled ? "Incluye al menos un día con probabilidad positiva."
        : mode === "single" ? "El ciclo seleccionado se repite cada día. Puedes cambiarlo desde las pestañas."
        : mode === "ordered" ? "Al llegar a medianoche se reproduce el siguiente día marcado. Después del último se vuelve al primero."
        : mode === "random" ? "Cada día marcado tiene la misma probabilidad. El sorteo se repite a medianoche."
        : "Introduce porcentajes. Si la suma difiere de 100, se ajustan proporcionalmente. A la derecha ves la probabilidad real.";
      rows.querySelectorAll("output").forEach((output, i) => {
        output.textContent = save.disabled ? "—" : (100 * odds[i]).toLocaleString("es", { maximumFractionDigits: 2 }) + " %";
      });
    };
    const draw = () => {
      const scroll = rows.scrollTop;
      rows.replaceChildren();
      profiles.forEach((p, i) => {
        const row = el("div", "", "day-plan-row");
        const top = el("div", "", "day-actions");
        const check = el("input");
        check.type = mode === "single" ? "radio" : "checkbox";
        check.name = "day-selection";
        check.checked = mode === "single" ? p.id === active : p.enabled;
        check.setAttribute("aria-label", "Incluir " + p.name);
        check.onchange = () => {
          if (mode === "single") active = p.id;
          else p.enabled = check.checked;
          updateOdds();
        };
        const title = field("text", "Nombre del ciclo " + (i + 1), p.name, value => {
          p.name = value.trim() || p.name;
          title.value = p.name;
        });
        top.append(check, el("strong", String(i + 1).padStart(2, "0")), title, el("small", p.timeline.length + " estados"));
        if (mode === "weighted") {
          const weight = field("number", "Porcentaje de " + p.name, String(p.weight), () => {});
          weight.min = "0"; weight.max = "100"; weight.step = "0.01";
          weight.oninput = () => { p.weight = Math.max(0, Math.min(100, Number(weight.value))); updateOdds(); };
          weight.onchange = () => { weight.value = String(p.weight); };
          top.append(weight, "%");
        }
        if (mode === "random" || mode === "weighted") top.append(el("output"));
        for (const step of [-1, 1]) {
          const move = button("", () => {
            profiles.splice(i + step, 0, ...profiles.splice(i, 1));
            draw();
          }, (step < 0 ? "Subir " : "Bajar ") + p.name, "", { icon: step < 0 ? "arrowUp" : "arrowDown", variant: "icon" });
          move.disabled = !profiles[i + step];
          top.append(move);
        }
        top.append(button("", () => {
          profiles.splice(i + 1, 0, copyProfile(profiles, p));
          draw();
        }, "Duplicar ciclo · " + p.name, "", { icon: "copy", variant: "icon" }));
        const remove = button("", () => {
          profiles.splice(i, 1);
          if (active === p.id) active = profiles[0].id;
          draw();
        }, "Eliminar " + p.name, "", { icon: "delete", variant: "danger" });
        remove.disabled = profiles.length < 2 || p.isDefault;
        top.append(remove);
        const signals = el("div", "", "day-actions");
        signals.append(label("Señal al iniciar", field("text", "Señal al iniciar " + p.name, p.signalStart ?? "", v => p.signalStart = v.trim())),
          label("Señal al finalizar", field("text", "Señal al finalizar " + p.name, p.signalEnd ?? "", v => p.signalEnd = v.trim())));
        row.append(top, signals);
        rows.append(row);
      });
      rows.scrollTop = scroll;
      updateOdds();
    };
    dialog.append(header, note, rows, footer);
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
    draw();
  }

  private updateMixLabels() {
    const config = this.host.config();
    this.cards.querySelectorAll("article").forEach((card, index) => {
      const k = config.dayNightTimeline[index];
      const mix = card.querySelector("button.day-mix");
      if (!mix || !k) return;
      const layers = (k.cameraLayers ?? config.cameraLayers ?? []).filter(l => l.enabled && l.strength);
      const names = layers.map(l => cameraEffects[l.effect]);
      const label = (k.cameraLayers ? "Propio" : "Global") + " · " + (layers.length ? names.map(n => n.split(" ")[0]).join(" + ") : "Sin efectos");
      if (mix.textContent !== label) mix.textContent = label;
    });
  }

  private renderCards() {
    const config = this.host.config();
    const states = this.lastTimeline = config.dayNightTimeline;
    this.strip.replaceChildren(this.cursor);
    this.cards.replaceChildren();
    const segments = states[0].time === 0 ? states : [states[states.length - 1], ...states];
    segments.forEach((state, i) => {
      const start = i === 0 ? 0 : state.time;
      const end = segments[i + 1]?.time ?? 24;
      const segment = button(state.label, () => this.commit(this.host.config().dayNightTimeline, state.id),
        state.label + " · " + formatTimeOfDayHHMM(start) + " – " + formatTimeOfDayHHMM(end));
      segment.style.width = ((end - start) / 24 * 100) + "%";
      segment.style.background = "linear-gradient(110deg," + state.ambientColor + "," + state.sunColor + ")";
      if (state.cameraLayers) segment.className = "day-custom";
      this.strip.append(segment);
    });

    states.forEach((k, index) => {
      const info = keyframeRange(states, index);
      const card = el("article");
      card.dataset.id = k.id;
      const title = el("div", "", "day-actions");
      const selectState = () => this.commit(config.dayNightTimeline, k.id);
      title.append(
        button(k.label, selectState, "Seleccionar " + k.label, "day-title", { icon: stateIcon(k), variant: "ghost" }),
        button("", () => {
          const text = prompt("Nombre del estado", k.label)?.trim();
          if (text) this.patch(k, { label: text });
        }, "Renombrar " + k.label, "", { icon: "edit", variant: "icon" }),
      );
      if (states.length > 1) title.append(button("", () => {
        this.commit(removeKeyframeFromTimeline(config.dayNightTimeline, k.id), config.selectedEnvironmentStateId);
      }, "Eliminar " + k.label, "", { icon: "close", variant: "danger" }));
      const times = el("div", "", "day-times");
      const changeTime = (kind: "Inicio" | "Fin" | "Duración", v: string) => {
        const states = config.dayNightTimeline;
        const next = kind === "Inicio" ? setKeyframeStartTime(states, k.id, hour(v))
          : kind === "Fin" ? setKeyframeEndTime(states, k.id, hour(v))
          : setKeyframeDuration(states, k.id, Number(v) / 60);
        if (!v || next.every((row, i) => row.time === states[i].time && row.id === states[i].id)) {
          this.notice.textContent = "Elige una hora libre. El fin debe quedar antes del siguiente cambio.";
          this.renderCards();
          return;
        }
        this.notice.textContent = "";
        this.commit(next, k.id);
      };
      const start = field("time", "Inicio de " + k.label, formatTimeOfDayHHMM(k.time), v => changeTime("Inicio", v));
      const end = field("time", "Fin de " + k.label, formatTimeOfDayHHMM(info.endTime), v => changeTime("Fin", v));
      const duration = field("number", "Duración de " + k.label + " en minutos", String(Math.round(info.duration * 60)), v => changeTime("Duración", v));
      duration.min = "1"; duration.max = "1439";
      duration.disabled = end.disabled = states.length === 1;
      times.append(label("Inicio", start), label("Fin", end), label("Minutos", duration));
      const visibility = el("div", "", "day-visibility");
      for (const [key, text] of [["enableSunLight", "Sol"], ["enableAmbientLight", "Ambiente"], ["enableStars", "Estrellas"], ["enableSkyboxFog", "Niebla"]] as const) {
        const toggle = button(text, () => this.patch(k, { [key]: !k[key] }), text + " · " + k.label);
        toggle.setAttribute("aria-pressed", String(!!k[key]));
        visibility.append(toggle);
      }
      const changes = el("div", "", "day-actions");
      const transition = select("Cambio de " + k.label, { procedural: "Suave", instant: "Instantáneo" }, k.transitionMode, v =>
        this.patch(k, { transitionMode: v === "instant" ? "instant" : "procedural" }));
      const count = Number(!!k.signalStart) + Number(!!k.signalEnd) + (k.intervalSignals?.length ?? 0);
      changes.append(transition, button("Señales · " + count, () => this.host.signals(structuredClone(config.dayNightTimeline.find(row => row.id === k.id)), Math.round(info.duration * 3600),
        patch => this.patch(k, patch)), "Señales de " + k.label));
      const mix = button("", () => {
        if (!k.cameraLayers) this.patch(k, { cameraLayers: normalizeCameraLayers(config.cameraLayers) });
        else selectState();
        this.editOverride = true;
        this.refreshScope();
        this.camera.element.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }, "Editar shader de " + k.label, k.cameraLayers ? "day-mix day-custom" : "day-mix");
      card.append(title, el("small", this.host.skyLabel(k.skyType) + " · " + Math.floor(info.duration) + "h " + Math.round(info.duration * 60) % 60 + "m"), times, visibility, changes, mix);
      card.onclick = event => { if (!(event.target as HTMLElement).closest("button, input, label, select")) selectState(); };
      this.cards.append(card);
    });
    this.updateMixLabels();
    this.clock();
  }

  private refreshScope() {
    const state = this.selected();
    const global = this.host.config().cameraLayers;
    if (!state.cameraLayers) this.editOverride = false;
    const general = button("Todo el día", () => { this.editOverride = false; this.refreshScope(); });
    general.setAttribute("aria-pressed", String(!this.editOverride));
    const local = button("Solo " + state.label, () => {
      if (!state.cameraLayers) this.patch(state, { cameraLayers: normalizeCameraLayers(this.host.config().cameraLayers) });
      this.editOverride = true;
      this.refreshScope();
    });
    local.setAttribute("aria-pressed", String(this.editOverride));
    this.scope.replaceChildren(general, local);
    if (state.cameraLayers) this.scope.append(button("Volver a global", () => this.patch(state, { cameraLayers: undefined })));
    this.scope.append(el("small", this.editOverride ? "Mezcla independiente para " + state.label + "."
      : "Se aplica a todos los estados que usan la mezcla global."));
    const fade = field("number", "Minutos de transición de cámara", String(state.cameraFadeMinutes ?? 0),
      v => this.patch(state, { cameraFadeMinutes: Number(v) || undefined }));
    fade.min = "0"; fade.max = "1440";
    fade.disabled = state.transitionMode === "instant";
    this.scope.append(label("Transición desde " + state.label + " (min)", fade),
      el("small", fade.disabled ? "Cambio instantáneo" : "0 usa toda la duración. Otro valor limita la mezcla a los últimos minutos."));
    this.camera.refresh(this.editOverride ? state.cameraLayers : global);
  }

  clock() {
    const config = this.host.config();
    const time = config.timeOfDay ?? 12;
    const states = config.dayNightTimeline;
    this.cursor.style.left = (time / 24 * 100) + "%";
    const active = states[currentStateIndex(states, time)];
    this.cards.querySelectorAll("article").forEach(card => {
      card.dataset.active = String(card.dataset.id === config.selectedEnvironmentStateId);
      card.dataset.live = String(card.dataset.id === active.id);
    });
  }

  refresh() {
    const config = this.host.config();
    if (!config.dayNightTimeline?.length) return;
    const changed = this.lastTimeline !== config.dayNightTimeline;
    if (changed) {
      this.renderNav();
      this.renderCards();
    }
    const state = this.selected();
    const key = config.activeTimelineProfileId + "/" + state.id;
    if (key !== this.lastState) this.editOverride = !!state.cameraLayers;
    this.lastState = key;
    this.refreshScope();
    this.clock();
  }
}
