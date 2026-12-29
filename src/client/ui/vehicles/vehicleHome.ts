import { VEHICLE_FAMILIES, type VehicleController, type VehicleDefinition } from "../../../../server/shared/vehicleContract";
import type { PlatformPrefabDto } from "../../editor/prefabs/PrefabTypes";
import { VEHICLE_TEMPLATES, type VehicleTemplate } from "../../vehicles/vehicleTemplates";
import { button, el, icon, segmented } from "../actors/actorUi";
import type { VehicleStudio } from "./VehicleStudio";

const GROUPS: Record<VehicleController, string> = { motorbike: "Motos", wheeled: "Terrestres", helicopter: "Helicópteros", boat: "Embarcaciones", plane: "Aviones", tracked: "Orugas", hover: "Flotantes", creature: "Criaturas" };
export const familyName = ({ controller, seats }: Pick<VehicleDefinition, "controller" | "seats">) => `${controller === "wheeled" ? "Terrestre" : VEHICLE_FAMILIES[controller].name}${seats.length ? ` · ${seats.length} ${seats.length === 1 ? "lugar" : "lugares"}` : ""}`;
/** One row of what is already there: the templates have to be in sight as well. */
const ROW = 5, PAGE = 15;

/** The first page: go on, open, start from something or bring a model. */
export class VehicleHome {
	private family: VehicleController | "all" = "all";
	private order: "recent" | "name" = "recent";
	private search = "";
	private shown = ROW;
	private publicSearch = "";
	private publicShown = ROW;
	constructor(private studio: VehicleStudio, private pickFile: () => void) {}

	private picture(element: HTMLElement) { element.append(icon("box", 20)); return element; }
	private card(name: string, detail: string | HTMLElement, art: HTMLElement, run: () => void, key: string, what: VehicleTemplate | PlatformPrefabDto) {
		const s = this.studio;
		return el("div", { class: "vh-slot" }, el("button", { class: "vh-card", key, title: `Editar ${name}`, on: { click: run } }, art, el("b", {}, name), typeof detail === "string" ? el("span", {}, detail) : detail),
			el("div", { class: "vh-quick" }, button("Ver", () => void s.peekAt(what), { icon: "eye", class: "small", key: `see-${key}`, title: `Ver ${name} en 3D` }), button("Probar", () => void s.tryOut(what), { icon: "play", class: "small primary", key: `try-${key}`, title: `Conducir ${name} ya` })));
	}
	private template(t: VehicleTemplate) {
		return this.card(t.name, t.hint, this.studio.picture(this.picture(el("i", { class: "vh-art" })), t), () => void this.studio.start(t.id), `template-${t.id}`, t);
	}
	/** Same name, same family: the moment it was saved tells them apart, and its number when not even that does. */
	private twins = new Map<string, PlatformPrefabDto[]>();
	private mine(p: PlatformPrefabDto, own = true) {
		const twins = this.twins.get(p.name.trim().toLowerCase()) ?? [], minute = (x: PlatformPrefabDto) => x.updatedAt.slice(0, 16), same = twins.length > 1 && twins.some((x) => x !== p && minute(x) === minute(p));
		const when = new Date(p.updatedAt), days = Math.floor((Date.now() - when.getTime()) / 86400000), ago = Number.isNaN(days) ? "" : days < 1 ? "hoy" : days === 1 ? "ayer" : days < 30 ? `hace ${days} días` : when.toLocaleDateString("es"), hour = twins.length > 1 && ago ? `, ${when.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}` : "", family = el("em", {}, "Vehículo"), detail = el("span", {}, family, el("small", {}, [ago && `Guardado ${ago}${hour}`, same ? `n.º ${p.id.slice(-4)}` : p.version > 1 && `versión ${p.version}`].filter(Boolean).join(" · ")));
		return this.card(p.name, detail, this.studio.savedPicture(this.picture(el("i", { class: "vh-art" })), p, (text) => { family.textContent = text; }), () => void this.studio.openPrefab(p), `${own ? "mine" : "public"}-${p.id}`, p);
	}

	build(): (Node | null | false)[] {
		const s = this.studio, d = s.definition, unsaved = s.draft.dirty || s.draft.canUndo, families = [...new Set(VEHICLE_TEMPLATES.map((t) => t.definition.controller))], templates = VEHICLE_TEMPLATES.filter((t) => this.family === "all" || t.definition.controller === this.family);
		const found = s.library.filter((p) => p.name.toLowerCase().includes(this.search.toLowerCase())).sort((a, b) => this.order === "name" ? a.name.localeCompare(b.name, "es") : b.updatedAt.localeCompare(a.updatedAt)), again = () => s.refresh();
		const publicFound = s.publicLibrary.filter((p) => p.name.toLowerCase().includes(this.publicSearch.toLowerCase()));
		this.twins = new Map(); for (const p of s.library) { const key = p.name.trim().toLowerCase(), list = this.twins.get(key); if (list) list.push(p); else this.twins.set(key, [p]); }
		const finder = el("input", { key: "home-search", class: "va-input", attrs: { type: "search", placeholder: "Buscar entre tus vehículos", "aria-label": "Buscar entre tus vehículos" } }); finder.value = this.search; finder.addEventListener("input", () => { this.search = finder.value; this.shown = finder.value ? PAGE : ROW; again(); });
		const publicFinder = el("input", { key: "home-public-search", class: "va-input", attrs: { type: "search", placeholder: "Buscar vehículos publicados", "aria-label": "Buscar vehículos publicados" } }); publicFinder.value = this.publicSearch; publicFinder.addEventListener("input", () => { this.publicSearch = publicFinder.value; this.publicShown = this.publicSearch ? PAGE : ROW; again(); });
		const fresh = () => { document.querySelector("#viper-vehicle-studio .vh-new")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); document.querySelector<HTMLElement>("#viper-vehicle-studio .vh-new .vh-card")?.focus({ preventScroll: true }); };
		return [el("div", { class: "vh-in" },
			el("div", { class: "vh-head" }, el("h1", {}, "¿Qué vas a conducir hoy?"), el("div", { class: "vv-row" }, button("Importar modelo", this.pickFile, { icon: "upload", key: "import", title: "Un .glb de hasta 25 MB o un vehículo .viper.json. También podés soltarlo en la ventana." }), s.library.length > 0 && button("Nuevo vehículo", fresh, { icon: "plus", key: "new", class: "primary" }))),
			(unsaved || !!s.draft.document.prefabId || !!s.targetId) && el("section", { class: "vh-continue" }, s.draftPicture(this.picture(el("i", { class: "vh-art" }))), el("div", {}, el("small", {}, s.draft.dirty ? "Borrador con cambios sin guardar" : "Lo último que abriste"), el("b", {}, d.name), el("span", {}, familyName(d))), button("Continuar", () => s.showHome(false), { icon: "arrow-right", key: "continue", class: "" })),
			s.library.length > 0 && el("section", {}, el("div", { class: "vh-title" }, el("h2", {}, "Tus vehículos", el("small", {}, String(s.library.length))), found.length > this.shown && button(`Ver los ${found.length}`, () => { this.shown = Math.max(PAGE, this.shown + PAGE); again(); }, { key: "all", class: "ghost small" }), s.library.length > 6 && finder, s.library.length > 2 && segmented("Orden", this.order, [{ id: "recent", label: "Recientes" }, { id: "name", label: "A–Z" }], (id) => { this.order = id; again(); })),
				found.length ? el("div", { class: "vh-grid" }, ...found.slice(0, this.shown).map((p) => this.mine(p))) : el("p", { class: "vv-hint" }, "Ninguno se llama así."),
				this.shown > ROW && found.length > this.shown && button(`Ver ${Math.min(PAGE, found.length - this.shown)} más`, () => { this.shown += PAGE; again(); }, { key: "more", class: "ghost" })),
			s.publicLibrary.length > 0 && el("section", {}, el("div", { class: "vh-title" }, el("h2", {}, "Para elegir", el("small", {}, String(s.publicLibrary.length))), publicFinder, publicFound.length > this.publicShown && button(`Ver ${Math.min(PAGE, publicFound.length - this.publicShown)} más`, () => { this.publicShown += PAGE; again(); }, { key: "public-more", class: "ghost small" })),
				publicFound.length ? el("div", { class: "vh-grid" }, ...publicFound.slice(0, this.publicShown).map((p) => this.mine(p, false))) : el("p", { class: "vv-hint" }, "Ninguno se llama así.")),
			el("section", { class: "vh-new" }, el("div", { class: "vh-title" }, el("h2", {}, "Crear desde una plantilla"), families.length > 1 && segmented<VehicleController | "all">("Familia", this.family, [{ id: "all", label: "Todas" }, ...families.map((id) => ({ id, label: GROUPS[id] }))], (id) => { this.family = id; again(); })),
				el("div", { class: "vh-grid all" }, ...templates.map((t) => this.template(t)))),
			el("p", { class: "vh-foot" }, "¿Querés probar cómo se importa? ", button("Abrir la moto de VIPER como modelo GLB", () => void s.openGameModel("/assets/vehiculos/Motorbike.glb", "Moto importada"), { key: "sample", class: "link" })))];
	}
}
