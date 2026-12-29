/**
 * ProPanel — the "Fases" tab of the death studio: phase list, the selected
 * phase's track timeline and the selected track's parameters, plus "Probar"
 * (plays the real in-game player). Same store as the basic panel.
 */

import { StudioTokens } from "../studio/StudioTokens";
import type { DeathExperienceStore } from "./DeathExperienceStore";
import { renderPhaseList } from "./PhaseList";
import { renderTrackTimeline, type DeathModuleCatalogEntry } from "./TrackTimeline";

export interface ProPanelHost {
	/** Plays the experience in the game world; undefined when no game is available. */
	test?(): void;
	/** After each edit (canvas / inspector refresh). */
	onChanged(): void;
}

let catalogPromise: Promise<DeathModuleCatalogEntry[]> | null = null;

/** Module library, loaded on first use (keeps Anime.js and the modules out of the editor's first load). */
export function loadDeathModuleCatalog(): Promise<DeathModuleCatalogEntry[]> {
	catalogPromise ??= import("../../dev/death-lab/studio/BuiltinModules").then(({ ALL_BUILTIN_MODULES }) =>
		ALL_BUILTIN_MODULES.map((m) => ({ id: m.id, name: m.name, category: m.category, description: m.description, defaultParams: { ...m.defaultParams }, paramSchema: m.paramSchema })),
	);
	return catalogPromise;
}

export class DeathProPanel {
	readonly el: HTMLElement;
	private selectedPhaseId: string | null = null;
	private selectedTrackId: string | null = null;
	private catalog: DeathModuleCatalogEntry[] = [];
	private unsubscribe: () => void;

	constructor(private readonly store: DeathExperienceStore, private readonly host: ProPanelHost) {
		this.el = document.createElement("div");
		this.el.className = "studio-pro-panel custom-scrollbar";
		this.el.style.cssText = "flex:1;min-height:0;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px;";
		// Undo/redo or edits elsewhere replace phases: re-render when the store changes.
		this.unsubscribe = store.subscribe(() => this.render());
		loadDeathModuleCatalog()
			.then((catalog) => {
				this.catalog = catalog;
				this.render();
			})
			.catch((err) => console.error("[DeathProPanel] module library failed to load:", err));
		this.render();
	}

	dispose(): void {
		this.unsubscribe();
	}

	private render(): void {
		const scroll = this.el.scrollTop;
		const phases = this.store.phases;
		if (!phases.some((p) => p.id === this.selectedPhaseId)) {
			this.selectedPhaseId = phases[0]?.id ?? null;
			this.selectedTrackId = null;
		}
		if (this.selectedPhaseId && this.selectedTrackId && !this.store.track(this.selectedPhaseId, this.selectedTrackId)) this.selectedTrackId = null;
		this.el.replaceChildren();

		const head = document.createElement("div");
		head.style.cssText = "display:flex;align-items:flex-start;justify-content:space-between;gap:8px;";
		const intro = document.createElement("div");
		const k = document.createElement("span");
		k.textContent = "FASES DE LA EXPERIENCIA";
		k.style.cssText = `display:block;color:${StudioTokens.colors.accent};font-size:9px;font-weight:800;letter-spacing:1.4px;`;
		const lead = document.createElement("span");
		lead.textContent = "Cada fase reproduce sus pistas y termina por tiempo, botón, señal del mapa o dato del servidor.";
		lead.style.cssText = `display:block;margin-top:4px;color:${StudioTokens.colors.textSecondary};font-size:10px;line-height:1.45;`;
		intro.append(k, lead);
		head.appendChild(intro);
		if (this.host.test) {
			const test = document.createElement("button");
			test.type = "button";
			test.className = "studio-pro-test";
			test.textContent = "▶ Probar";
			test.title = "Reproduce la experiencia en el mundo, en tu personaje";
			test.style.cssText = `flex:0 0 auto;padding:6px 10px;border-radius:5px;border:none;background:${StudioTokens.colors.accent};color:var(--vp-ink);font-weight:800;font-size:10px;cursor:pointer;`;
			test.onclick = () => this.host.test?.();
			head.appendChild(test);
		}
		this.el.appendChild(head);

		this.el.appendChild(renderPhaseList(this.store, {
			selectedPhaseId: this.selectedPhaseId,
			selectPhase: (id) => {
				this.selectedPhaseId = id;
				this.selectedTrackId = null;
				this.render();
			},
			refresh: () => this.render(),
		}));

		if (this.selectedPhaseId) {
			const phase = this.store.phase(this.selectedPhaseId);
			const title = document.createElement("strong");
			title.textContent = `Pistas · ${phase?.name ?? ""}`;
			title.style.cssText = `font-size:9px;letter-spacing:1.2px;color:${StudioTokens.colors.accent};margin-top:4px;`;
			this.el.appendChild(title);
			if (this.catalog.length === 0) {
				const loading = document.createElement("span");
				loading.textContent = "Cargando biblioteca de módulos…";
				loading.style.cssText = `font-size:10px;color:${StudioTokens.colors.textMuted};`;
				this.el.appendChild(loading);
			}
			this.el.appendChild(renderTrackTimeline(this.store, this.selectedPhaseId, this.catalog, {
				selectedTrackId: this.selectedTrackId,
				selectTrack: (id) => {
					this.selectedTrackId = id;
					this.render();
				},
				refresh: () => this.render(),
			}));
		}
		this.el.scrollTop = scroll;
		this.host.onChanged();
	}
}
