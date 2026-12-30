/**
 * TrackTimeline — the tracks of one phase on a time ruler. Each bar is a
 * module (camera move, effect, HUD, sound…): drag it to move, drag its right
 * edge to change the duration (snaps to 50 ms). The selected track's
 * parameters are edited below with ParamInspector.
 */

import type { ParamSchema } from "../../dev/death-lab/studio/DeathExperienceTypes";
import { StudioTokens } from "../studio/StudioTokens";
import { phaseContentMs, type DeathExperienceStore, type DeathModuleInfo } from "./DeathExperienceStore";
import { renderParamInspector } from "./ParamInspector";

export interface DeathModuleCatalogEntry extends DeathModuleInfo {
	description: string;
	paramSchema: ParamSchema[];
}

export interface TrackTimelineHost {
	selectedTrackId: string | null;
	selectTrack(id: string | null): void;
	refresh(): void;
}

const CATEGORY_LABELS: Record<string, string> = {
	camera: "Cámara",
	transition: "Transición",
	character: "Personaje",
	effect: "Efectos",
	hud: "HUD",
	audio: "Sonido",
};

const LANE_COLORS: Record<string, string> = {
	camera: "#38bdf8",
	character: "#f59e0b",
	world: "#a78bfa",
	hud: "#34d399",
	audio: "#f472b6",
};

const SNAP_MS = 50;
const snap = (ms: number) => Math.max(0, Math.round(ms / SNAP_MS) * SNAP_MS);

/** Visible span of the ruler: the phase's own time, its content, at least 2 s. */
export function timelineSpanMs(store: DeathExperienceStore, phaseId: string): number {
	const phase = store.phase(phaseId);
	if (!phase) return 2000;
	const own = phase.advance.kind === "time" && typeof phase.advance.durationMs === "number" ? phase.advance.durationMs : 0;
	return Math.max(2000, own, phaseContentMs(phase) + 500);
}

export function renderTrackTimeline(
	store: DeathExperienceStore,
	phaseId: string,
	catalog: readonly DeathModuleCatalogEntry[],
	host: TrackTimelineHost,
): HTMLElement {
	const root = document.createElement("div");
	root.className = "death-track-timeline";
	root.style.cssText = "display:flex;flex-direction:column;gap:6px;";
	const phase = store.phase(phaseId);
	if (!phase) return root;
	const span = timelineSpanMs(store, phaseId);

	// Ruler
	const ruler = document.createElement("div");
	ruler.style.cssText = `position:relative;height:14px;margin-left:92px;border-bottom:1px solid ${StudioTokens.colors.borderSubtle};font-size:8px;color:${StudioTokens.colors.textMuted};`;
	const step = span > 8000 ? 2000 : span > 4000 ? 1000 : 500;
	for (let t = 0; t <= span; t += step) {
		const tick = document.createElement("span");
		tick.textContent = `${(t / 1000).toFixed(t % 1000 ? 1 : 0)}s`;
		tick.style.cssText = `position:absolute;left:${(t / span) * 100}%;transform:translateX(-50%);`;
		ruler.appendChild(tick);
	}
	root.appendChild(ruler);

	if (phase.tracks.length === 0) {
		const empty = document.createElement("span");
		empty.textContent = "Sin pistas: añade una cámara, un efecto, HUD o sonido para esta fase.";
		empty.style.cssText = `font-size:10px;color:${StudioTokens.colors.textMuted};padding:6px 0;`;
		root.appendChild(empty);
	}

	for (const track of phase.tracks) {
		const selected = track.id === host.selectedTrackId;
		const row = document.createElement("div");
		row.className = "death-track-row";
		row.dataset.trackId = track.id;
		row.style.cssText = "display:grid;grid-template-columns:88px 1fr;gap:4px;align-items:center;";

		const label = document.createElement("label");
		label.style.cssText = `display:flex;align-items:center;gap:4px;min-width:0;font-size:10px;color:${track.enabled ? StudioTokens.colors.textPrimary : StudioTokens.colors.textMuted};`;
		const on = document.createElement("input");
		on.type = "checkbox";
		on.checked = track.enabled;
		on.title = "Activar / desactivar";
		on.onchange = () => {
			store.updateTrack(phaseId, track.id, { enabled: on.checked });
			host.refresh();
		};
		const name = document.createElement("span");
		name.textContent = track.name;
		name.title = track.moduleId;
		name.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;";
		name.onclick = () => host.selectTrack(track.id);
		label.append(on, name);

		const lane = document.createElement("div");
		lane.style.cssText = `position:relative;height:18px;background:${StudioTokens.colors.surface1};border-radius:3px;`;
		const color = LANE_COLORS[track.lane ?? "world"] ?? StudioTokens.colors.accent;
		const bar = document.createElement("div");
		bar.className = "death-track-bar";
		bar.title = `${(track.startTime / 1000).toFixed(2)} s → ${((track.startTime + track.duration) / 1000).toFixed(2)} s`;
		bar.style.cssText = `position:absolute;top:2px;bottom:2px;left:${(track.startTime / span) * 100}%;width:${Math.max(1, (track.duration / span) * 100)}%;background:color-mix(in srgb, ${color} ${track.enabled ? "80%" : "27%"}, transparent);border-radius:3px;cursor:grab;outline:${selected ? "2px solid var(--vp-text)" : "none"};touch-action:none;`;
		const handle = document.createElement("div");
		handle.title = "Arrastra para cambiar la duración";
		handle.style.cssText = "position:absolute;right:0;top:0;bottom:0;width:6px;cursor:ew-resize;background:color-mix(in srgb, var(--vp-text) 35%, transparent);border-radius:0 3px 3px 0;";
		bar.appendChild(handle);
		lane.appendChild(bar);

		// Drag: body moves, handle resizes. Applied on release (one undo step).
		const startDrag = (e: PointerEvent, mode: "move" | "resize") => {
			e.preventDefault();
			e.stopPropagation();
			const width = lane.getBoundingClientRect().width || 1;
			const x0 = e.clientX;
			let start = track.startTime;
			let duration = track.duration;
			const move = (ev: PointerEvent) => {
				const dt = ((ev.clientX - x0) / width) * span;
				if (mode === "move") start = snap(track.startTime + dt);
				else duration = Math.max(SNAP_MS, snap(track.duration + dt));
				bar.style.left = `${(start / span) * 100}%`;
				bar.style.width = `${Math.max(1, (duration / span) * 100)}%`;
			};
			const up = () => {
				window.removeEventListener("pointermove", move);
				window.removeEventListener("pointerup", up);
				if (start !== track.startTime || duration !== track.duration) {
					store.updateTrack(phaseId, track.id, { startTime: start, duration });
				}
				host.selectTrack(track.id);
			};
			window.addEventListener("pointermove", move);
			window.addEventListener("pointerup", up);
		};
		bar.addEventListener("pointerdown", (e) => { if (e.target !== handle) startDrag(e, "move"); });
		handle.addEventListener("pointerdown", (e) => startDrag(e, "resize"));

		row.append(label, lane);
		root.appendChild(row);
	}

	// Add a track
	const add = document.createElement("select");
	add.setAttribute("aria-label", "Añadir pista");
	add.style.cssText = `margin-top:4px;background:${StudioTokens.colors.surface2};color:${StudioTokens.colors.textPrimary};border:1px dashed ${StudioTokens.colors.borderNormal};border-radius:5px;padding:5px;font-size:10px;`;
	const first = document.createElement("option");
	first.value = "";
	first.textContent = "+ Añadir pista…";
	add.appendChild(first);
	const groups = new Map<string, DeathModuleCatalogEntry[]>();
	for (const m of catalog) groups.set(m.category, [...(groups.get(m.category) ?? []), m]);
	for (const [cat, mods] of groups) {
		const og = document.createElement("optgroup");
		og.label = CATEGORY_LABELS[cat] ?? cat;
		for (const m of mods) {
			const o = document.createElement("option");
			o.value = m.id;
			o.textContent = m.name;
			o.title = m.description;
			og.appendChild(o);
		}
		add.appendChild(og);
	}
	add.onchange = () => {
		const mod = catalog.find((m) => m.id === add.value);
		if (!mod) return;
		const id = store.addTrack(phaseId, mod);
		if (id) host.selectTrack(id);
	};
	root.appendChild(add);

	// Selected track details
	const track = host.selectedTrackId ? store.track(phaseId, host.selectedTrackId) : undefined;
	if (track) {
		const mod = catalog.find((m) => m.id === track.moduleId);
		const box = document.createElement("div");
		box.className = "death-track-inspector";
		box.style.cssText = `margin-top:6px;padding:8px;border-radius:6px;border:1px solid ${StudioTokens.colors.borderSubtle};background:${StudioTokens.colors.surface2};display:flex;flex-direction:column;gap:8px;`;
		const head = document.createElement("div");
		head.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:6px;";
		const title = document.createElement("strong");
		title.textContent = track.name;
		title.style.cssText = "font-size:11px;";
		const del = document.createElement("button");
		del.type = "button";
		del.textContent = "Eliminar pista";
		del.style.cssText = `background:none;border:1px solid ${StudioTokens.colors.borderNormal};color:${StudioTokens.colors.textSecondary};border-radius:4px;font-size:9px;padding:3px 6px;cursor:pointer;`;
		del.onclick = () => {
			store.removeTrack(phaseId, track.id);
			host.selectTrack(null);
		};
		head.append(title, del);
		box.appendChild(head);
		if (mod?.description) {
			const d = document.createElement("span");
			d.textContent = mod.description;
			d.style.cssText = `font-size:9px;color:${StudioTokens.colors.textMuted};line-height:1.4;`;
			box.appendChild(d);
		}
		const timing = document.createElement("div");
		timing.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
		const msField = (label: string, value: number, apply: (v: number) => void) => {
			const l = document.createElement("label");
			l.style.cssText = `display:flex;flex-direction:column;gap:2px;font-size:9px;color:${StudioTokens.colors.textMuted};`;
			const s = document.createElement("span");
			s.textContent = label;
			const i = document.createElement("input");
			i.type = "number";
			i.min = "0";
			i.step = "50";
			i.value = String(value);
			i.style.cssText = `box-sizing:border-box;width:100%;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:4px;padding:4px;font-size:11px;`;
			i.onchange = () => {
				apply(Math.max(0, Number(i.value) || 0));
				host.refresh();
			};
			l.append(s, i);
			return l;
		};
		timing.appendChild(msField("Empieza (ms)", track.startTime, (v) => store.updateTrack(phaseId, track.id, { startTime: v })));
		timing.appendChild(msField("Dura (ms)", track.duration, (v) => store.updateTrack(phaseId, track.id, { duration: v })));
		box.appendChild(timing);
		if (mod) {
			box.appendChild(renderParamInspector(mod.paramSchema, track.params, (key, value) => store.updateTrack(phaseId, track.id, { params: { [key]: value } })));
		} else {
			const missing = document.createElement("span");
			missing.textContent = `Módulo «${track.moduleId}» no disponible: la pista se conserva pero no se reproduce.`;
			missing.style.cssText = `font-size:10px;color:${StudioTokens.colors.warning};`;
			box.appendChild(missing);
		}
		root.appendChild(box);
	}
	return root;
}
