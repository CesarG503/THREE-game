import type { MotionComposition } from "../../../../server/shared/viperMotionContract";
import { StudioTokens } from "../studio/StudioTokens";
import {
	DEFAULT_ROUND_HUD_OPTIONS,
	ROUND_HUD_STATES,
	ROUND_HUD_STATE_LABELS,
	createRoundHudComposition,
	readRoundHudOptions,
	type RoundHudOptions,
} from "./RoundHudTemplate";

export interface HudSettingsPanelOptions {
	/** Current `gameConfig.screens.hudMotion` (null when the map uses only the classic HUD). */
	composition: MotionComposition | null;
	/** Signals the map really emits (collectMapSignalNames). */
	signals: readonly string[];
	/** The HUD composition changed (null = back to the classic HUD only). Not persisted yet. */
	onChange: (composition: MotionComposition | null) => void;
	/** Persists the map; resolves with a short status ("Aplicado al mapa · v12"). */
	onSave: () => Promise<string>;
	/** Starts the round simulation so the creator sees the HUD react in the editor. */
	onTry: () => void;
}

/**
 * Inline settings for the map's in-game Motion HUD: on/off, which real map signal switches each state, the
 * text of each state, timer and health. Everything is written to the composition (single source of truth).
 */
export function createHudSettingsPanel(options: HudSettingsPanelOptions): HTMLElement {
	const panel = document.createElement("section");
	panel.className = "viper-em-hud-settings";
	panel.setAttribute("aria-label", "HUD en partida");
	panel.style.cssText = `margin-top:10px;padding:12px;border-radius:8px;background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.accentBorder};display:flex;flex-direction:column;gap:10px;font-size:12px;color:${StudioTokens.colors.textPrimary};`;

	let composition = options.composition;
	const status = document.createElement("span");
	status.setAttribute("role", "status");
	status.style.cssText = `font-size:11px;font-weight:600;color:${StudioTokens.colors.textSecondary};`;

	const render = () => {
		panel.replaceChildren();
		const head = document.createElement("div");
		head.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;";
		const title = document.createElement("strong");
		title.textContent = "HUD en partida";
		const toggle = document.createElement("label");
		toggle.style.cssText = "display:flex;align-items:center;gap:6px;cursor:pointer;";
		const box = document.createElement("input");
		box.type = "checkbox";
		box.checked = Boolean(composition);
		box.onchange = () => set(box.checked ? createRoundHudComposition() : null);
		toggle.append(box, document.createTextNode("Usar HUD animado"));
		head.append(title, toggle);
		const help = document.createElement("p");
		help.style.cssText = `margin:0;font-size:11px;line-height:1.45;color:${StudioTokens.colors.textSecondary};`;
		help.textContent = composition
			? "Se dibuja encima del juego. Cambia de estado con las señales de tus secuencias y objetos; el juego sigue decidiendo las reglas."
			: "Ahora el mapa usa solo el HUD clásico. Actívalo para mostrar estado de ronda, tiempo y salud animados.";
		panel.append(head, help);
		if (!composition) return;

		const current = readRoundHudOptions(composition);
		if (!current) {
			const custom = document.createElement("div");
			custom.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;";
			custom.append(document.createTextNode(`HUD personalizado: «${composition.name}».`));
			const replace = button("Reemplazar por HUD de ronda", false);
			replace.onclick = () => set(createRoundHudComposition());
			custom.appendChild(replace);
			panel.appendChild(custom);
		} else {
			panel.appendChild(statesTable(current));
			const extras = document.createElement("div");
			extras.style.cssText = "display:flex;gap:14px;font-size:11px;";
			extras.append(
				check("Tiempo del bloque de secuencia", current.showTimer, (v) => set(createRoundHudComposition({ ...current, showTimer: v }))),
				check("Barra de salud", current.showHealth, (v) => set(createRoundHudComposition({ ...current, showHealth: v }))),
			);
			panel.appendChild(extras);
		}

		const actions = document.createElement("div");
		actions.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap;";
		const tryBtn = button("Probar en el editor", false);
		tryBtn.title = "Inicia la simulación de la secuencia (▶) para ver el HUD reaccionar";
		tryBtn.onclick = () => options.onTry();
		const save = button("Guardar en el mapa", true);
		save.onclick = () => {
			save.disabled = true;
			status.textContent = "Guardando…";
			options.onSave()
				.then((text) => { status.textContent = text; status.style.color = StudioTokens.colors.success; })
				.catch((err: unknown) => { status.textContent = err instanceof Error ? err.message : "No se pudo guardar el mapa."; status.style.color = StudioTokens.colors.danger; })
				.finally(() => { save.disabled = false; });
		};
		actions.append(tryBtn, save, status);
		panel.appendChild(actions);
	};

	const statesTable = (current: RoundHudOptions) => {
		const table = document.createElement("div");
		table.style.cssText = "display:grid;grid-template-columns:auto 1fr 1fr;gap:6px 10px;align-items:center;font-size:11px;";
		for (const h of ["Estado", "Se activa con la señal", "Texto"]) {
			const cell = document.createElement("span");
			cell.textContent = h;
			cell.style.cssText = `font-weight:700;color:${StudioTokens.colors.textMuted};font-size:10px;text-transform:uppercase;letter-spacing:.5px;`;
			table.appendChild(cell);
		}
		for (const state of ROUND_HUD_STATES) {
			const name = document.createElement("span");
			name.textContent = ROUND_HUD_STATE_LABELS[state] + (state === "prep" ? " (al empezar)" : "");
			const select = document.createElement("select");
			select.setAttribute("aria-label", `Señal para ${ROUND_HUD_STATE_LABELS[state]}`);
			const choices = new Set(options.signals);
			const value = current.signals[state];
			select.append(new Option("— ninguna —", ""));
			for (const signal of choices) select.append(new Option(signal, signal));
			if (value && !choices.has(value)) select.append(new Option(`${value} (no la emite este mapa)`, value));
			select.value = value;
			select.onchange = () => set(createRoundHudComposition({ ...current, signals: { ...current.signals, [state]: select.value } }));
			const text = document.createElement("input");
			text.type = "text";
			text.maxLength = 40;
			text.value = current.texts[state];
			text.placeholder = DEFAULT_ROUND_HUD_OPTIONS.texts[state];
			text.setAttribute("aria-label", `Texto para ${ROUND_HUD_STATE_LABELS[state]}`);
			text.onchange = () => set(createRoundHudComposition({ ...current, texts: { ...current.texts, [state]: text.value } }));
			for (const input of [select, text]) input.style.cssText = `min-width:0;padding:4px 6px;border-radius:4px;border:1px solid ${StudioTokens.colors.borderNormal};background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};font-size:11px;`;
			table.append(name, select, text);
		}
		if (options.signals.length === 0) {
			const none = document.createElement("span");
			none.style.cssText = `grid-column:1 / -1;color:${StudioTokens.colors.textSecondary};`;
			none.textContent = "Este mapa todavía no emite señales. Créalas en Secuencias Lógicas (señal de inicio, de fin o por intervalo).";
			table.appendChild(none);
		}
		return table;
	};

	const set = (next: MotionComposition | null) => {
		composition = next;
		status.textContent = "Sin guardar";
		status.style.color = StudioTokens.colors.textSecondary;
		options.onChange(next);
		render();
	};

	render();
	return panel;
}

function button(text: string, primary: boolean): HTMLButtonElement {
	const btn = document.createElement("button");
	btn.type = "button";
	btn.textContent = text;
	btn.style.cssText = primary
		? `padding:6px 12px;border-radius:6px;border:none;background:${StudioTokens.colors.accent};color:#06090f;font-size:11.5px;font-weight:800;cursor:pointer;`
		: `padding:6px 10px;border-radius:6px;border:1px solid ${StudioTokens.colors.borderStrong};background:transparent;color:${StudioTokens.colors.textPrimary};font-size:11.5px;font-weight:600;cursor:pointer;`;
	return btn;
}

function check(text: string, checked: boolean, onChange: (value: boolean) => void): HTMLLabelElement {
	const label = document.createElement("label");
	label.style.cssText = "display:flex;align-items:center;gap:5px;cursor:pointer;";
	const box = document.createElement("input");
	box.type = "checkbox";
	box.checked = checked;
	box.onchange = () => onChange(box.checked);
	label.append(box, document.createTextNode(text));
	return label;
}
