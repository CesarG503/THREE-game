/**
 * PhaseList — ordered phases of the death experience, each with the rule that
 * ends it (time, button, map signal or server data) and an optional world
 * override. Rows drag to reorder, like the steps of the logic sequence editor.
 */

import { DEATH_EXPERIENCE_ACTIONS, type DeathPhase, type DeathPhaseAdvance, type DeathPhaseDataField, type DeathWorldConfig } from "../../types/deathExperience.types";
import { DEATH_LANDSCAPES, DEATH_SKY_MAP } from "../../types/deathLandscapes";
import { StudioTokens } from "../studio/StudioTokens";
import { DEATH_ACTION_LABELS, type DeathExperienceStore } from "./DeathExperienceStore";

export interface PhaseListHost {
	selectedPhaseId: string | null;
	selectPhase(id: string): void;
	/** Re-render after a structural change. */
	refresh(): void;
}

const ADVANCE_LABELS: Record<DeathPhaseAdvance["kind"], string> = {
	time: "Tiempo",
	input: "Botón del jugador",
	signal: "Señal del mapa",
	data: "Dato del servidor",
};

const DATA_LABELS: Record<DeathPhaseDataField, string> = {
	verified_kill: "Baja verificada",
	respawn_ready: "Reaparición disponible",
};

const inputCss = () => `box-sizing:border-box;width:100%;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:4px;padding:4px 6px;font-size:11px;`;

function select<T extends string>(options: Array<[T, string]>, value: T, onChange: (v: T) => void): HTMLSelectElement {
	const el = document.createElement("select");
	el.style.cssText = inputCss();
	for (const [v, label] of options) {
		const o = document.createElement("option");
		o.value = v;
		o.textContent = label;
		o.selected = v === value;
		el.appendChild(o);
	}
	el.onchange = () => onChange(el.value as T);
	return el;
}

function msInput(value: number | undefined, placeholder: string, onCommit: (v: number | undefined) => void): HTMLInputElement {
	const el = document.createElement("input");
	el.type = "number";
	el.min = "0";
	el.step = "100";
	el.placeholder = placeholder;
	el.value = value === undefined ? "" : String(value);
	el.style.cssText = inputCss();
	el.onchange = () => onCommit(el.value === "" ? undefined : Math.max(0, Number(el.value) || 0));
	return el;
}

/** A sensible rule when the user switches kinds. */
export function defaultAdvance(kind: DeathPhaseAdvance["kind"]): DeathPhaseAdvance {
	switch (kind) {
		case "input": return { kind: "input", action: "respawn" };
		case "signal": return { kind: "signal", signal: "mi_senal", timeoutMs: 5000 };
		case "data": return { kind: "data", field: "verified_kill", timeoutMs: 1500 };
		default: return { kind: "time", durationMs: 1500 };
	}
}

/** One-line summary shown on the row ("1.5 s", "Botón: Reaparecer", …). */
export function describeAdvance(a: DeathPhaseAdvance): string {
	const t = (ms?: number) => (ms ? ` · máx ${(ms / 1000).toFixed(1)} s` : "");
	switch (a.kind) {
		case "time": return a.durationMs === "respawn_delay" ? "Retardo de reaparición" : `${(a.durationMs / 1000).toFixed(1)} s`;
		case "input": return `Botón: ${DEATH_ACTION_LABELS[a.action]}${t(a.timeoutMs)}`;
		case "signal": return `Señal «${a.signal}»${t(a.timeoutMs)}`;
		case "data": return `${DATA_LABELS[a.field]}${t(a.timeoutMs)}`;
	}
}

function advanceEditor(store: DeathExperienceStore, phase: DeathPhase): HTMLElement {
	const wrap = document.createElement("div");
	wrap.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
	const a = phase.advance;
	const set = (next: DeathPhaseAdvance) => store.updatePhase(phase.id, { advance: next });
	const kinds = (Object.keys(ADVANCE_LABELS) as Array<DeathPhaseAdvance["kind"]>).map((k) => [k, ADVANCE_LABELS[k]] as [DeathPhaseAdvance["kind"], string]);
	wrap.appendChild(select(kinds, a.kind, (k) => set(defaultAdvance(k))));

	if (a.kind === "time") {
		const delay = a.durationMs === "respawn_delay";
		wrap.appendChild(select<"fixed" | "respawn">([["fixed", "Fijo (ms)"], ["respawn", "Retardo de reaparición"]], delay ? "respawn" : "fixed", (v) =>
			set(v === "respawn" ? { kind: "time", durationMs: "respawn_delay" } : { kind: "time", durationMs: 1500 })));
		if (!delay) wrap.appendChild(msInput(a.durationMs as number, "ms", (v) => set({ kind: "time", durationMs: v ?? 0 })));
	} else if (a.kind === "input") {
		wrap.appendChild(select(DEATH_EXPERIENCE_ACTIONS.map((x) => [x, DEATH_ACTION_LABELS[x]] as [typeof x, string]), a.action, (v) => set({ ...a, action: v })));
		wrap.appendChild(msInput(a.timeoutMs, "Máx. ms (opcional)", (v) => set({ kind: "input", action: a.action, ...(v ? { timeoutMs: v } : {}) })));
	} else if (a.kind === "signal") {
		const sig = document.createElement("input");
		sig.type = "text";
		sig.maxLength = 48;
		sig.value = a.signal;
		sig.placeholder = "nombre de la señal";
		sig.title = "La misma señal que emite la lógica del mapa (emitir señal)";
		sig.style.cssText = inputCss();
		sig.onchange = () => set({ ...a, signal: sig.value });
		wrap.appendChild(sig);
		wrap.appendChild(msInput(a.timeoutMs, "Máx. ms (opcional)", (v) => set({ kind: "signal", signal: a.signal, ...(v ? { timeoutMs: v } : {}) })));
	} else {
		wrap.appendChild(select<DeathPhaseDataField>([["verified_kill", DATA_LABELS.verified_kill], ["respawn_ready", DATA_LABELS.respawn_ready]], a.field, (v) => set({ ...a, field: v })));
		wrap.appendChild(msInput(a.timeoutMs, "Máx. ms", (v) => set({ ...a, timeoutMs: v ?? 1000 })));
	}
	return wrap;
}

function worldEditor(store: DeathExperienceStore, phase: DeathPhase): HTMLElement {
	const wrap = document.createElement("div");
	wrap.style.cssText = "display:flex;flex-direction:column;gap:4px;";
	const toggle = document.createElement("label");
	toggle.style.cssText = `display:flex;align-items:center;gap:6px;font-size:10px;color:${StudioTokens.colors.textSecondary};`;
	const box = document.createElement("input");
	box.type = "checkbox";
	box.checked = phase.world !== undefined;
	box.onchange = () => store.updatePhase(phase.id, { world: box.checked ? { timeScale: 1, desaturate: 0 } : null });
	const t = document.createElement("span");
	t.textContent = "Mundo distinto en esta fase";
	toggle.append(box, t);
	wrap.appendChild(toggle);
	if (phase.world) {
		const grid = document.createElement("div");
		grid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
		const num = (label: string, value: number, min: number, max: number, step: number, onCommit: (v: number) => void) => {
			const l = document.createElement("label");
			l.style.cssText = `display:flex;flex-direction:column;gap:2px;font-size:9px;color:${StudioTokens.colors.textMuted};`;
			const s = document.createElement("span");
			s.textContent = label;
			const i = document.createElement("input");
			i.type = "number";
			i.min = String(min);
			i.max = String(max);
			i.step = String(step);
			i.value = String(value);
			i.style.cssText = inputCss();
			i.onchange = () => onCommit(Number(i.value));
			l.append(s, i);
			return l;
		};
		grid.appendChild(num("Velocidad (0–1)", phase.world.timeScale ?? 1, 0, 1, 0.05, (v) => store.updatePhase(phase.id, { world: { ...phase.world, timeScale: v } })));
		grid.appendChild(num("Gris (0–1)", phase.world.desaturate ?? 0, 0, 1, 0.05, (v) => store.updatePhase(phase.id, { world: { ...phase.world, desaturate: v } })));
		wrap.appendChild(grid);
		// Landscape for this phase only: "same as the experience" (none), the map's sky, or a viper.io sky.
		const skyLabel = document.createElement("label");
		skyLabel.style.cssText = `display:flex;flex-direction:column;gap:2px;font-size:9px;color:${StudioTokens.colors.textMuted};`;
		const skyText = document.createElement("span");
		skyText.textContent = "Paisaje en esta fase";
		const sky = document.createElement("select");
		sky.className = "death-phase-sky";
		sky.style.cssText = inputCss();
		const opt = (value: string, label: string) => {
			const o = document.createElement("option");
			o.value = value;
			o.textContent = label;
			sky.appendChild(o);
		};
		opt("", "Igual que la experiencia");
		opt(DEATH_SKY_MAP, "Cielo del mapa");
		for (const l of DEATH_LANDSCAPES) opt(l.id, l.name);
		sky.value = phase.world.sky ?? "";
		sky.onchange = () => {
			const next: Partial<DeathWorldConfig> = { ...phase.world };
			if (sky.value) next.sky = sky.value;
			else delete next.sky;
			store.updatePhase(phase.id, { world: next });
		};
		skyLabel.append(skyText, sky);
		wrap.appendChild(skyLabel);
	}
	return wrap;
}

export function renderPhaseList(store: DeathExperienceStore, host: PhaseListHost): HTMLElement {
	const root = document.createElement("div");
	root.className = "death-phase-list";
	root.style.cssText = "display:flex;flex-direction:column;gap:6px;";
	let dragId: string | null = null;

	store.phases.forEach((phase, index) => {
		const selected = phase.id === host.selectedPhaseId;
		const row = document.createElement("div");
		row.className = "death-phase-row";
		row.dataset.phaseId = phase.id;
		row.draggable = true;
		row.style.cssText = `display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:6px;border:1px solid ${selected ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};background:${selected ? StudioTokens.colors.surfaceActive : StudioTokens.colors.surface2};cursor:pointer;`;
		row.onclick = (e) => {
			if ((e.target as HTMLElement).closest("input,select,button")) return;
			host.selectPhase(phase.id);
		};
		row.ondragstart = (e) => {
			dragId = phase.id;
			e.dataTransfer?.setData("text/plain", phase.id);
		};
		row.ondragover = (e) => e.preventDefault();
		row.ondrop = (e) => {
			e.preventDefault();
			if (dragId && dragId !== phase.id) {
				store.movePhase(dragId, index);
				host.refresh();
			}
			dragId = null;
		};

		const head = document.createElement("div");
		head.style.cssText = "display:flex;align-items:center;gap:6px;";
		const grip = document.createElement("span");
		grip.textContent = "⋮⋮";
		grip.title = "Arrastra para reordenar";
		grip.style.cssText = `cursor:grab;color:${StudioTokens.colors.textMuted};font-size:11px;`;
		const num = document.createElement("span");
		num.textContent = String(index + 1);
		num.style.cssText = `min-width:16px;height:16px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:9px;font-weight:800;background:${StudioTokens.colors.accent};color:var(--vp-ink);`;
		const name = document.createElement("input");
		name.type = "text";
		name.maxLength = 32;
		name.value = phase.name;
		name.setAttribute("aria-label", "Nombre de la fase");
		name.style.cssText = `${inputCss()}flex:1;font-weight:700;`;
		name.onchange = () => {
			store.updatePhase(phase.id, { name: name.value });
			host.refresh();
		};
		const del = document.createElement("button");
		del.type = "button";
		del.textContent = "✕";
		del.title = "Eliminar fase";
		del.disabled = store.phases.length <= 1;
		del.style.cssText = `background:none;border:none;color:${StudioTokens.colors.textMuted};cursor:pointer;font-size:12px;`;
		del.onclick = () => {
			store.removePhase(phase.id);
			host.refresh();
		};
		head.append(grip, num, name, del);
		row.appendChild(head);

		const summary = document.createElement("span");
		summary.className = "death-phase-summary";
		summary.textContent = `Termina: ${describeAdvance(phase.advance)} · ${phase.tracks.length} pista${phase.tracks.length === 1 ? "" : "s"}`;
		summary.style.cssText = `font-size:9px;color:${StudioTokens.colors.textMuted};`;
		row.appendChild(summary);

		if (selected) {
			const adv = advanceEditor(store, phase);
			adv.addEventListener("change", () => queueMicrotask(() => host.refresh()));
			row.appendChild(adv);
			const world = worldEditor(store, phase);
			world.addEventListener("change", () => queueMicrotask(() => host.refresh()));
			row.appendChild(world);
		}
		root.appendChild(row);
	});

	const add = document.createElement("button");
	add.type = "button";
	add.textContent = "+ Añadir fase";
	add.disabled = store.phases.length >= 8;
	add.style.cssText = `padding:6px;border-radius:5px;border:1px dashed ${StudioTokens.colors.borderNormal};background:none;color:${StudioTokens.colors.textSecondary};cursor:pointer;font-size:10px;`;
	add.onclick = () => {
		const id = store.addPhase(host.selectedPhaseId ?? undefined);
		if (id) host.selectPhase(id);
	};
	root.appendChild(add);
	return root;
}
