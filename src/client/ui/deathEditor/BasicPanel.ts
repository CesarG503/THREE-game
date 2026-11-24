/**
 * BasicPanel — the "Experiencia" tab: the few settings most people need,
 * edited through DeathExperienceStore (same data the full studio edits).
 *
 * Template, texts, color, tone, killer, stats, respawn, world effects and
 * buttons. Everything stays editable afterwards in the studio.
 */

import { DEATH_ACTION_TYPES, type DeathActionButtonType } from "../../types/experienceMode.types";
import { DEATH_BASIC_STATS, DEATH_EXPERIENCE_TONES, DEFAULT_DEATH_WORLD, type DeathExperienceTone } from "../../types/deathExperience.types";
import { StudioTokens } from "../studio/StudioTokens";
import { renderLandscapePicker } from "./LandscapePicker";
import { DEATH_SCREEN_TEMPLATES } from "../deathScreen/DeathScreenTemplates";
import { DEATH_ACTION_LABELS, DEATH_STAT_LABELS, type DeathExperienceStore } from "./DeathExperienceStore";

export interface BasicPanelHost {
	/** Called after each edit so the canvas and inspector redraw. */
	onChanged(): void;
	/** Opens the template gallery. */
	openTemplates(): void;
	/** Opens the immersive preview. */
	preview?(): void;
}

const TONE_LABELS: Record<DeathExperienceTone, string> = {
	neutral: "Neutro",
	dramatic: "Dramático",
	playful: "Divertido",
	tactical: "Táctico",
	horror: "Terror",
};

function section(title: string): { box: HTMLElement; body: HTMLElement } {
	const box = document.createElement("section");
	box.className = "studio-basic-section";
	box.style.cssText = `display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:7px;background:${StudioTokens.colors.surface2};`;
	const h = document.createElement("strong");
	h.textContent = title;
	h.style.cssText = `font-size:9px;letter-spacing:1.2px;color:${StudioTokens.colors.accent};`;
	box.appendChild(h);
	return { box, body: box };
}

function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
	const wrap = document.createElement("label");
	wrap.style.cssText = "display:flex;flex-direction:column;gap:4px;";
	const l = document.createElement("span");
	l.textContent = label;
	l.style.cssText = `font-size:10px;color:${StudioTokens.colors.textSecondary};`;
	wrap.append(l, control);
	if (hint) {
		const h = document.createElement("span");
		h.textContent = hint;
		h.style.cssText = `font-size:9px;color:${StudioTokens.colors.textMuted};line-height:1.35;`;
		wrap.appendChild(h);
	}
	return wrap;
}

const inputCss = () => `width:100%;box-sizing:border-box;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:4px;padding:5px 7px;font-size:11px;`;

function textInput(value: string, max: number, onCommit: (v: string) => void): HTMLInputElement {
	const input = document.createElement("input");
	input.type = "text";
	input.value = value;
	input.maxLength = max;
	input.style.cssText = inputCss();
	input.onchange = () => onCommit(input.value);
	return input;
}

function checkbox(label: string, checked: boolean, onChange: (v: boolean) => void, name?: string): HTMLElement {
	const wrap = document.createElement("label");
	wrap.style.cssText = `display:flex;align-items:center;gap:6px;font-size:11px;color:${StudioTokens.colors.textPrimary};cursor:pointer;`;
	const box = document.createElement("input");
	box.type = "checkbox";
	box.checked = checked;
	if (name) box.dataset.name = name;
	box.onchange = () => onChange(box.checked);
	const text = document.createElement("span");
	text.textContent = label;
	wrap.append(box, text);
	return wrap;
}

function slider(value: number, min: number, max: number, step: number, format: (v: number) => string, onCommit: (v: number) => void): HTMLElement {
	const wrap = document.createElement("div");
	wrap.style.cssText = "display:flex;align-items:center;gap:8px;";
	const input = document.createElement("input");
	input.type = "range";
	input.min = String(min);
	input.max = String(max);
	input.step = String(step);
	input.value = String(value);
	input.style.cssText = "flex:1;";
	const out = document.createElement("span");
	out.textContent = format(value);
	out.style.cssText = `min-width:42px;text-align:right;font-size:10px;color:${StudioTokens.colors.textMuted};font-variant-numeric:tabular-nums;`;
	input.oninput = () => { out.textContent = format(Number(input.value)); };
	input.onchange = () => onCommit(Number(input.value));
	wrap.append(input, out);
	return wrap;
}

export function renderDeathBasicPanel(store: DeathExperienceStore, host: BasicPanelHost): HTMLElement {
	const root = document.createElement("div");
	root.className = "studio-basic-panel custom-scrollbar";
	root.style.cssText = "flex:1;min-height:0;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px;";
	const edit = (fn: () => void) => {
		fn();
		host.onChanged();
	};

	const intro = document.createElement("div");
	const kicker = document.createElement("span");
	kicker.textContent = "EXPERIENCIA DE MUERTE";
	kicker.style.cssText = `display:block;color:${StudioTokens.colors.accent};font-size:9px;font-weight:800;letter-spacing:1.4px;`;
	const lead = document.createElement("span");
	lead.textContent = "Lo esencial en un sitio. Todo sigue siendo editable en Diseño, Animar y Avanzado.";
	lead.style.cssText = `display:block;margin-top:4px;color:${StudioTokens.colors.textSecondary};font-size:10px;line-height:1.45;`;
	intro.append(kicker, lead);
	root.appendChild(intro);

	// Template ("based on")
	{
		const { box } = section("PLANTILLA");
		const based = DEATH_SCREEN_TEMPLATES.find((t) => t.id === store.screen.templateId);
		const line = document.createElement("span");
		line.textContent = based ? `Basada en «${based.name}» · personalizada libremente` : "Diseño propio";
		line.style.cssText = `font-size:11px;color:${StudioTokens.colors.textPrimary};`;
		const row = document.createElement("div");
		row.style.cssText = "display:flex;gap:6px;";
		const pick = document.createElement("button");
		pick.type = "button";
		pick.textContent = "Elegir plantilla";
		pick.onclick = () => host.openTemplates();
		row.appendChild(pick);
		if (host.preview) {
			const prev = document.createElement("button");
			prev.type = "button";
			prev.textContent = "Probar";
			prev.onclick = () => host.preview?.();
			row.appendChild(prev);
		}
		for (const b of row.querySelectorAll("button")) {
			(b as HTMLButtonElement).style.cssText = `flex:1;padding:6px;border-radius:5px;cursor:pointer;font-size:10px;font-weight:700;background:${StudioTokens.colors.surface3};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};`;
		}
		box.append(line, row);
		root.appendChild(box);
	}

	// Texts and look
	{
		const { box } = section("TEXTO Y ESTILO");
		box.appendChild(field("Título", textInput(store.screen.title, 60, (v) => edit(() => store.setTexts({ title: v })))));
		box.appendChild(field("Mensaje", textInput(store.screen.message ?? "", 160, (v) => edit(() => store.setTexts({ message: v }))), "Admite tokens como {killer_name}, {killer_weapon} o {cause}."));
		const color = document.createElement("input");
		color.type = "color";
		color.value = /^#[0-9a-f]{6}$/i.test(store.screen.accentColor) ? store.screen.accentColor : "#ff3b47";
		color.style.cssText = "width:100%;height:28px;border:none;background:transparent;cursor:pointer;";
		color.onchange = () => edit(() => store.setAccent(color.value));
		box.appendChild(field("Color de acento", color));
		const tone = document.createElement("select");
		tone.style.cssText = inputCss();
		for (const t of DEATH_EXPERIENCE_TONES) {
			const o = document.createElement("option");
			o.value = t;
			o.textContent = TONE_LABELS[t];
			o.selected = store.basic.tone === t;
			tone.appendChild(o);
		}
		tone.onchange = () => edit(() => store.setTone(tone.value as DeathExperienceTone));
		box.appendChild(field("Tono", tone, "Elige el estilo de entrada de los elementos."));
		root.appendChild(box);
	}

	// Information shown
	{
		const { box } = section("INFORMACIÓN");
		box.appendChild(checkbox("Mostrar quién te eliminó", store.basic.showKiller, (v) => edit(() => store.setShowKiller(v)), "killer"));
		const grid = document.createElement("div");
		grid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:5px;";
		for (const stat of DEATH_BASIC_STATS) {
			grid.appendChild(checkbox(DEATH_STAT_LABELS[stat], store.basic.stats.includes(stat), (v) => edit(() => store.setStat(stat, v)), `stat_${stat}`));
		}
		box.appendChild(field("Estadísticas (solo datos reales de la partida)", grid));
		root.appendChild(box);
	}

	// Respawn
	{
		const { box } = section("REAPARICIÓN");
		const delay = store.mode.respawnDelay ?? 3;
		box.appendChild(field("Retardo", slider(delay, 0, 15, 0.5, (v) => `${v.toFixed(1)} s`, (v) => edit(() => store.setRespawn({ delaySeconds: v })))));
		box.appendChild(checkbox("Esperar a que el jugador pulse Reaparecer", store.mode.respawnDelayBehavior === "button", (v) => edit(() => store.setRespawn({ waitForButton: v })), "wait_button"));
		root.appendChild(box);
	}

	// World
	{
		const { box } = section("MUNDO AL MORIR");
		const world = { ...DEFAULT_DEATH_WORLD, ...store.experience.world };
		box.appendChild(field("Cámara lenta", slider(world.timeScale, 0.1, 1, 0.05, (v) => (v >= 1 ? "Normal" : `×${v.toFixed(2)}`), (v) => edit(() => store.setWorld({ timeScale: v })))));
		box.appendChild(field("Congelar al impacto", slider(world.freezeMs, 0, 1500, 50, (v) => (v > 0 ? `${v} ms` : "No"), (v) => edit(() => store.setWorld({ freezeMs: v })))));
		box.appendChild(field("Gris", slider(Math.round(world.desaturate * 100), 0, 100, 5, (v) => `${v}%`, (v) => edit(() => store.setWorld({ desaturate: v / 100 }))), "Se aplican al mundo real del mapa; «reducir movimiento» desactiva cámara lenta y congelado."));
		box.appendChild(field("Paisaje", renderLandscapePicker(world.sky, (id) => edit(() => store.setWorld({ sky: id }))), "Cielo de viper.io que rodea la escena mientras dura la muerte; al reaparecer vuelve el del mapa."));
		root.appendChild(box);
	}

	// Buttons
	{
		const { box } = section("BOTONES");
		for (const action of DEATH_ACTION_TYPES as readonly DeathActionButtonType[]) {
			box.appendChild(checkbox(DEATH_ACTION_LABELS[action], store.hasAction(action), (v) => edit(() => store.setAction(action, v)), `action_${action}`));
		}
		root.appendChild(box);
	}

	return root;
}
