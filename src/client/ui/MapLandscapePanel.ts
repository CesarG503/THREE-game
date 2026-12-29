import { createVpButton, syncVpRange } from "@viper/ui-components";
import { environmentGroup } from "./environmentMenu";
/**
 * "Paisaje 3D" section of the construction menu's settings: edits
 * `environmentConfig.landscape3d` with a live preview in the world, then
 * Aplicar saves it into the map (and syncs it in collaborative mode).
 */

import { LANDSCAPE_KINDS } from "../procedural/landscapes/Landscape";
import { DEFAULT_MAP_LANDSCAPE, normalizeMapLandscape, type MapLandscapeConfig } from "../procedural/landscapes/MapLandscape";

interface PanelGame {
	environmentConfig?: { landscape3d?: unknown } & Record<string, unknown>;
	sceneManager?: { previewLandscape?(config: unknown): void; clearLandscapePreview?(): void };
	updateEnvironmentLighting?(): void;
	saveMap?(): unknown;
	networkManager?: { collaborativeMode?: boolean; broadcastMapSync?(map: unknown): void };
}

export interface MapLandscapePanel {
	readonly element: HTMLElement;
	/** Re-reads the saved config (keeps an unsaved draft unless the saved one changed). */
	refresh(): void;
	/** Drops an unsaved preview (back to the saved landscape); call when the panel is rebuilt or the menu closes. */
	dispose(): void;
}

const MODES: Array<[MapLandscapeConfig["mode"], string]> = [
	["horizon", "Horizonte (sigue a la cámara)"],
	["fixed", "Fijo (centrado en el mapa)"],
];
const DETAILS: Array<[MapLandscapeConfig["detail"], string]> = [
	["low", "Bajo"],
	["medium", "Medio"],
	["high", "Alto"],
];

function h<K extends keyof HTMLElementTagNameMap>(tag: K, style = "", text?: string): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (style) node.style.cssText = style;
	if (text !== undefined) node.textContent = text;
	return node;
}

export function createMapLandscapePanel(game: PanelGame): MapLandscapePanel {
	const saved = () => normalizeMapLandscape(game.environmentConfig?.landscape3d);
	let savedSignature = JSON.stringify(saved());
	let enabled = saved() !== null;
	let draft: MapLandscapeConfig = { ...(saved() ?? DEFAULT_MAP_LANDSCAPE) };
	let dirty = false;

	const root = h("div");
	const title = h("h3", "", "Paisaje 3D del horizonte");
	environmentGroup(root, title, "mountains", "var(--vp-green)");
	root.appendChild(title);
	root.appendChild(
		h("div", "font-size:var(--vp-text-xs); color:var(--vp-muted);", "Montañas, ciudad neón, islas… generadas por código alrededor del mapa. No tienen colisión ni se pueden seleccionar."),
	);

	const body = h("div", "display:flex; flex-direction:column; gap:8px; padding:12px; background:var(--vp-panel-3); border:2px solid var(--vp-ink); border-radius:var(--vp-radius-sm); box-shadow:inset 0 2px 0 rgba(16,20,41,0.35);");
	const rowStyle = "display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:13px; color:var(--vp-text);";
	const controls: Array<() => void> = []; // sync functions: draft → inputs

	const row = (label: string, ...nodes: HTMLElement[]) => {
		const r = h("div", rowStyle);
		r.appendChild(h("span", "", label));
		const right = h("div", "display:flex; align-items:center; gap:6px;");
		nodes.forEach((n) => right.appendChild(n));
		r.appendChild(right);
		body.appendChild(r);
		return r;
	};

	const status = h("span", "font-size:12px; color:var(--vp-muted);");
	const setStatus = () => {
		status.textContent = dirty ? "Vista previa (sin aplicar)" : enabled ? "Aplicado al mapa" : "Sin paisaje 3D";
		status.style.color = dirty ? "var(--vp-amber)" : "var(--vp-muted)";
	};
	const preview = () => {
		dirty = true;
		game.sceneManager?.previewLandscape?.(enabled ? draft : null);
		setStatus();
	};

	// Enable
	const enable = h("input");
	enable.type = "checkbox"; enable.classList.add("vp-check");

	enable.addEventListener("change", () => {
		enabled = enable.checked;
		body.style.opacity = enabled ? "1" : "0.45";
		preview();
	});
	controls.push(() => {
		enable.checked = enabled;
		body.style.opacity = enabled ? "1" : "0.45";
	});
	const enableRow = h("label", "cursor:pointer;");
	enableRow.className = "vp-check-row";
	enableRow.append(enable, h("span", "", "Mostrar paisaje 3D"));
	root.appendChild(enableRow);

	const select = <T extends string>(options: Array<[T, string]>, key: keyof MapLandscapeConfig) => {
		const s = h("select");
		s.className = "vp-select";
		for (const [value, text] of options) s.add(new Option(text, value));
		s.addEventListener("change", () => {
			(draft as unknown as Record<string, unknown>)[key] = s.value;
			preview();
		});
		controls.push(() => (s.value = String(draft[key])));
		return s;
	};
	const slider = (key: keyof MapLandscapeConfig, min: number, max: number, step: number, unit = "") => {
		const r = h("input", "width:140px;");
		r.type = "range"; r.classList.add("vp-range");
		r.min = String(min);
		r.max = String(max);
		r.step = String(step);
		const out = h("span", "min-width:52px; text-align:right; font-variant-numeric:tabular-nums;");
		const show = () => (out.textContent = `${Number(draft[key]).toFixed(step < 1 ? 1 : 0)}${unit}`);
		r.addEventListener("input", () => {
			(draft as unknown as Record<string, unknown>)[key] = Number(r.value);
			syncVpRange(r);
			show();
			preview();
		});
		controls.push(() => {
			r.value = String(draft[key]);
			syncVpRange(r);
			show();
		});
		return [r, out] as const;
	};

	row("Paisaje", select(LANDSCAPE_KINDS.map((k) => [k.id, k.name] as [string, string]), "kind"));
	row("Modo", select(MODES, "mode"));

	const seed = h("input");
	seed.type = "number"; seed.classList.add("vp-input");
	seed.min = "1";
	seed.max = "99999";
	seed.addEventListener("change", () => {
		draft.seed = Math.max(1, Math.min(99999, Math.round(Number(seed.value) || 1)));
		preview();
	});
	const dice = createVpButton({ icon: "shuffle", ariaLabel: "Semilla aleatoria", size: "sm" });
	dice.title = "Nueva semilla";
	dice.addEventListener("click", () => {
		draft.seed = Math.floor(Math.random() * 99999) + 1;
		seed.value = String(draft.seed);
		preview();
	});
	controls.push(() => (seed.value = String(draft.seed)));
	row("Semilla", seed, dice);

	row("Distancia (m)", ...slider("radius", 60, 900, 10, " m"));
	row("Zona libre (m)", ...slider("innerRadius", 10, 800, 5, " m"));
	row("Altura", ...slider("height", 0.2, 4, 0.1, "×"));
	row("Densidad", ...slider("density", 0.1, 2, 0.1, "×"));
	row("Brillo de luces", ...slider("glow", 0, 2, 0.1));
	row("Desnivel (m)", ...slider("offsetY", -50, 50, 0.5, " m"));
	row("Detalle", select(DETAILS, "detail"));

	// Colours: "" means the landscape's own palette.
	const ownColors = h("input");
	ownColors.type = "checkbox"; ownColors.classList.add("vp-check");
	const colorIn = h("input");
	colorIn.type = "color"; colorIn.classList.add("vp-color");
	const accentIn = h("input");
	accentIn.type = "color"; accentIn.classList.add("vp-color");
	const syncColorInputs = () => {
		colorIn.disabled = accentIn.disabled = !ownColors.checked;
	};
	ownColors.addEventListener("change", () => {
		draft.color = ownColors.checked ? colorIn.value : "";
		draft.accent = ownColors.checked ? accentIn.value : "";
		syncColorInputs();
		preview();
	});
	colorIn.addEventListener("input", () => {
		draft.color = colorIn.value;
		preview();
	});
	accentIn.addEventListener("input", () => {
		draft.accent = accentIn.value;
		preview();
	});
	controls.push(() => {
		ownColors.checked = !!(draft.color || draft.accent);
		colorIn.value = draft.color || "#535c6c";
		accentIn.value = draft.accent || "#08d9ff";
		syncColorInputs();
	});
	row("Colores propios", ownColors, colorIn, accentIn);
	root.appendChild(body);

	// Apply / discard
	const actions = h("div", "display:flex; align-items:center; gap:8px; flex-wrap:wrap;");
	const apply = createVpButton({ label: "Aplicar", icon: "check", variant: "success", size: "sm" });
	const discard = createVpButton({ label: "Descartar", icon: "undo", size: "sm" });
	actions.append(apply, discard, status);
	root.appendChild(actions);

	const syncInputs = () => controls.forEach((fn) => fn());
	const loadSaved = () => {
		const s = saved();
		enabled = s !== null;
		draft = { ...(s ?? DEFAULT_MAP_LANDSCAPE) };
		dirty = false;
		savedSignature = JSON.stringify(s);
		game.sceneManager?.clearLandscapePreview?.();
		syncInputs();
		setStatus();
	};

	apply.addEventListener("click", () => {
		if (!game.environmentConfig) return;
		game.environmentConfig.landscape3d = enabled ? normalizeMapLandscape(draft) : null;
		game.sceneManager?.clearLandscapePreview?.();
		game.updateEnvironmentLighting?.();
		loadSaved();
		if (game.networkManager?.collaborativeMode && game.saveMap) game.networkManager.broadcastMapSync?.(game.saveMap());
	});
	discard.addEventListener("click", loadSaved);

	syncInputs();
	setStatus();

	return {
		element: root,
		refresh() {
			// refreshSettings runs every frame while the day cycle plays: keep the draft
			// unless the saved landscape really changed (map load, remote sync…).
			if (JSON.stringify(saved()) !== savedSignature) loadSaved();
		},
		dispose() {
			if (dirty) loadSaved();
		},
	};
}
