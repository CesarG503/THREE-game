import { injectVpSystemStyles } from "@viper/ui-components";
import { readWorldMotionTexture, worldMotionTexturePath } from "../fx/WorldMotionTexture";
import { SCREEN_TEMPLATES } from "./screens/ScreenTemplates";
import { listScreenPresets } from "../platform/api";

/** Library screens a surface can show: loading and transition presets that carry a Viper Motion composition. */
export interface WorldMotionLibraryScreen { id: string; label: string }
let libraryCache: Promise<WorldMotionLibraryScreen[]> | null = null;
/** Published screens plus the creator's own, read once per session (data included only to tell which have Motion). */
export function worldMotionLibrary(): Promise<WorldMotionLibraryScreen[]> {
	libraryCache ??= listScreenPresets("all", undefined, true).then((presets) => presets
		.filter((p) => (p.kind === "LOADING" || p.kind === "TRANSITION") && Boolean((p.data as { motion?: unknown } | undefined)?.motion))
		.map((p, _i, all) => {
			// Copies keep their name: the date tells them apart.
			const repeated = all.filter((other) => other.name === p.name).length > 1;
			const name = repeated ? `${p.name} · ${new Date(p.updatedAt).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : p.name;
			return { id: p.id, label: p.isPublished ? name : `${name} (privada: solo tú la ves)` };
		}))
		.catch(() => { libraryCache = null; return []; });
	return libraryCache;
}

/**
 * "Pantalla Viper Motion" in the object inspector's textures: shows a screen's composed frame on the object's
 * surface (World Motion prototype). The map's own screens come first, then the built-in ones.
 */
export class WorldMotionPicker {
	readonly element = document.createElement("section");
	private select = document.createElement("select");
	/** The surface's current screen: kept so a library screen is shown once the library arrives. */
	private wanted = "";
	constructor(private apply: (path: string | null) => void, mapScreens: () => Array<{ id: string; label: string }>) {
		injectVpSystemStyles();
		this.element.className = "vp-card vp-oi-panel-box";
		const title = document.createElement("strong");
		title.className = "vp-field-label";
		title.textContent = "Pantalla Viper Motion";
		const hint = document.createElement("small");
		hint.className = "vp-field-hint";
		hint.textContent = "Muestra una pantalla en la superficie: las del mapa, tu biblioteca o las incluidas. Las que tienen bucle se animan; el HUD de la partida muestra los datos en vivo.";
		this.select.className = "vp-select";
		this.select.setAttribute("aria-label", "Pantalla Viper Motion en la superficie");
		const fill = () => {
			const previous = this.select.value;
			this.select.replaceChildren(new Option("Elegir pantalla", ""));
			const own = mapScreens().filter((screen) => readWorldMotionTexture(`motion:${screen.id}`));
			if (own.length) {
				const group = document.createElement("optgroup"); group.label = "Pantallas del mapa";
				for (const screen of own) group.append(new Option(screen.label, screen.id));
				this.select.append(group);
			}
			if (library.length) {
				const group = document.createElement("optgroup"); group.label = "Biblioteca Viper Motion";
				const taken = new Set(own.map((screen) => screen.id));
				for (const screen of library) if (!taken.has(screen.id)) group.append(new Option(screen.label, screen.id));
				if (group.childElementCount) this.select.append(group);
			}
			const builtIn = document.createElement("optgroup"); builtIn.label = "Pantallas incluidas";
			for (const template of SCREEN_TEMPLATES) builtIn.append(new Option(template.name, template.presetId));
			this.select.append(builtIn);
			this.select.value = previous || this.wanted;
		};
		let library: WorldMotionLibraryScreen[] = [];
		fill();
		void worldMotionLibrary().then((screens) => { library = screens; fill(); });
		this.select.onfocus = fill;
		this.select.onchange = () => { this.wanted = this.select.value; if (this.select.value) this.apply(worldMotionTexturePath(this.select.value)); };
		this.element.append(title, hint, this.select);
	}

	refresh(path: string | null): void {
		const id = readWorldMotionTexture(path);
		this.wanted = id ?? "";
		this.select.value = this.wanted;
	}
}
