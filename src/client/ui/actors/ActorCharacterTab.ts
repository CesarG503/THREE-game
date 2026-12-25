import { ACTOR_PRESETS } from "./actorPresets";
import { ACTOR_LIMITS, type ActorAppearance } from "../../../../server/shared/actorContract";
import { getAssetFileUrl, listAssets, uploadAsset, type PlatformAsset } from "../../platform/api";
import { getStoredAuth } from "../../platform/auth";
import { fallbackSkin } from "../../character/models/polygon/fallbackSkin";
import { DEFAULT_POLYGON_SKIN_URL } from "../../platform/skinPreferences";
import { EMOTE_LIBRARY } from "../../character/emotes/EmoteLibrary";
import { getMapEmotes } from "../../character/emotes/emoteConfig";
import { emoteIconNode } from "../../character/emotes/emoteIcons";
import { button, el, field, icon, segmented, slider, textField } from "./actorUi";
import type { ActorPanelContext, ActorPanelTab } from "./ActorPanel";

/** Face of a 64x64 skin, with its hat layer. */
function faceThumb(url: string): HTMLCanvasElement {
	const canvas = el("canvas", { attrs: { width: "8", height: "8", "aria-hidden": "true" } });
	const image = new Image();
	image.crossOrigin = "anonymous";
	image.onload = () => {
		const ctx = canvas.getContext("2d")!, unit = image.width / 64;
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(image, 8 * unit, 8 * unit, 8 * unit, 8 * unit, 0, 0, 8, 8);
		ctx.drawImage(image, 40 * unit, 8 * unit, 8 * unit, 8 * unit, 0, 0, 8, 8);
	};
	image.onerror = () => canvas.getContext("2d")!.drawImage(fallbackSkin(), 8, 8, 8, 8, 0, 0, 8, 8);
	if (url) image.src = url; else image.onerror(new Event("error"));
	return canvas;
}

export function emotePicker(game: any, value: string | null, onPick: (id: string | null) => void, noneLabel?: string): HTMLElement {
	const clips = [...EMOTE_LIBRARY, ...getMapEmotes(game).clips];
	const tile = (id: string | null, name: string, picture: Node) => el("button", { key: `emote:${id}`, class: `va-tile${id === value ? " on" : ""}`, title: name, attrs: { "aria-pressed": String(id === value) }, on: { click: () => onPick(id) } }, picture, el("span", {}, name));
	return el("div", { class: "va-grid", key: "emote-grid" }, noneLabel ? tile(null, noneLabel, icon("user", 24)) : null, ...clips.map((clip) => tile(clip.id, clip.name, emoteIconNode(clip.icon, 26))));
}

export class ActorCharacterTab implements ActorPanelTab {
	readonly id = "character";
	readonly label = "Personaje";
	private assets: PlatformAsset[] = [];
	private loadState: "none" | "loading" | "ready" | "error" = "none";
	private uploadError = "";

	constructor(private ctx: ActorPanelContext) {}

	private async load() {
		if (this.loadState === "loading") return;
		if (!getStoredAuth()) { this.loadState = "ready"; return; }
		this.loadState = "loading";
		try {
			const lists = await Promise.all([listAssets("mine", "CHARACTER_SKIN"), listAssets("mine", "MODEL")]);
			this.assets = lists.flat();
			this.loadState = "ready";
		} catch { this.loadState = "error"; }
		this.ctx.refresh();
	}

	render(section?: string): (HTMLElement | null)[] {
		if (this.loadState === "none") void this.load();
		if (section === "character") return [this.presets(), this.size(), this.overhead()];
		if (section === "look") return [this.appearance()];
		if (section === "move") return [this.movement(), this.idle()];
		return [this.presets(), this.appearance(), this.size(), this.movement(), this.idle(), this.overhead()];
	}

	/** Only for a character that has no life yet, so a preset never replaces work. */
	private presets() {
		const { definition } = this.ctx;
		if (definition.routines.some((routine) => routine.points.length) || definition.conversations.length || definition.reactions.length) return null;
		return el("section", { class: "va-section" }, el("h3", { class: "va-h" }, "Empezá con una idea"),
			el("div", { class: "va-menu" }, ...ACTOR_PRESETS.map((preset) => el("button", { key: `preset:${preset.id}`, on: { click: () => {
				this.ctx.edit(`Preset: ${preset.label}`, preset.apply(definition));
				if (preset.id !== "greet") this.ctx.openTab("routine");
			} } }, el("b", {}, preset.label), el("small", {}, preset.hint)))));
	}

	private appearance() {
		const { definition } = this.ctx;
		const pick = (appearance: ActorAppearance) => this.ctx.edit("Cambiar apariencia", { ...definition, appearance });
		const tile = (kind: ActorAppearance["kind"], assetId: string | null, name: string, picture: Node, note = "") => {
			const on = definition.appearance.kind === kind && definition.appearance.assetId === assetId;
			return el("button", { key: `look:${kind}:${assetId}`, class: `va-tile${on ? " on" : ""}`, title: note || name, disabled: !!note, attrs: { "aria-pressed": String(on) }, on: { click: () => pick({ kind, assetId }) } }, picture, el("span", {}, name));
		};
		const tiles = [
			tile("skin", null, "Base", faceThumb(DEFAULT_POLYGON_SKIN_URL)),
			...this.assets.map((asset) => {
				// Players load these files without the creator's session.
				const note = asset.visibility === "PRIVATE" ? `«${asset.name}» es privada: los jugadores no podrían verla` : "";
				return asset.kind === "MODEL" ? tile("glb", asset.id, asset.name, icon("box", 28), note) : tile("skin", asset.id, asset.name, faceThumb(getAssetFileUrl(asset.id)), note);
			}),
			tile("glb", null, "En 3D", icon("box", 28)),
		];
		const file = el("input", { attrs: { type: "file", accept: "image/png", hidden: "" } });
		file.addEventListener("change", () => void this.upload(file.files?.[0], "CHARACTER_SKIN"));
		const model = el("input", { attrs: { type: "file", accept: ".glb", hidden: "" } });
		model.addEventListener("change", () => void this.upload(model.files?.[0], "MODEL"));
		return el("section", { class: "va-section" }, el("h3", { class: "va-h" }, "Apariencia"),
			el("div", { class: "va-grid", key: "look-grid" }, ...tiles),
			this.loadState === "loading" && el("span", { class: "va-hint" }, "Cargando tus skins y modelos…"),
			this.loadState === "error" && el("div", { class: "va-note warn" }, "No se pudieron cargar tus skins. ", button("Reintentar", () => void this.load())),
			this.uploadError && el("div", { class: "va-note warn", attrs: { role: "alert" } }, this.uploadError),
			this.modelNote(),
			getStoredAuth() && el("div", { class: "va-row" },
				button("Subir una skin", () => file.click(), { icon: "upload", key: "upload", class: "wide" }),
				button("Subir un modelo", () => model.click(), { icon: "box", key: "upload-model", class: "wide" })),
			this.uploading && el("span", { class: "va-hint", attrs: { role: "status" } }, "Subiendo…"),
			el("span", { class: "va-hint" }, "Skins PNG de 64×64 o modelos GLB."), file, model);
	}
	private modelNote() {
		if (this.ctx.definition.appearance.kind !== "glb") return null;
		const { loading, failed, capabilities } = this.ctx.portrait;
		if (loading) return el("span", { class: "va-hint" }, "Cargando el modelo…");
		if (failed) return el("div", { class: "va-note warn" }, "No se pudo cargar este modelo. Mientras tanto se ve la skin base; elegí otro o volvé a subirlo.");
		const can = capabilities.emotes ? "Este modelo puede hacer emotes" : "Este modelo no puede hacer emotes";
		return el("div", { class: `va-note${capabilities.emotes ? "" : " warn"}` }, `${can}${capabilities.move ? " y camina con sus propias animaciones." : ". Se desplaza sin mover las piernas."}${this.assets.some((asset) => asset.kind === "MODEL") ? "" : " Es el personaje 3D de VIPER; con «Subir un modelo» podés usar el tuyo."}`);
	}
	private uploading = false;
	private async upload(file: File | undefined, kind: "CHARACTER_SKIN" | "MODEL") {
		if (!file) return;
		this.uploadError = "";
		this.uploading = true;
		this.ctx.refresh();
		const target = this.ctx.object.userData.uuid;
		try {
			if (kind === "CHARACTER_SKIN") {
				const bitmap = await createImageBitmap(file);
				const valid = bitmap.width === 64 && bitmap.height === 64;
				bitmap.close();
				if (!valid) throw new Error("La skin tiene que medir exactamente 64×64 píxeles.");
			}
			const asset = await uploadAsset(file, { kind, name: file.name.replace(/\.(png|glb)$/i, "") });
			this.assets.unshift(asset);
			if (this.ctx.object?.userData.uuid === target) this.ctx.edit("Cambiar apariencia", { ...this.ctx.definition, appearance: { kind: kind === "MODEL" ? "glb" : "skin", assetId: asset.id } });
		} catch (error) { this.uploadError = error instanceof Error ? error.message : "No se pudo subir el archivo."; }
		finally { this.uploading = false; this.ctx.refresh(); }
	}

	/** Who this is, for whoever walks by. */
	private overhead() {
		const { definition } = this.ctx;
		return el("section", { class: "va-section" }, el("h3", { class: "va-h" }, "Sobre la cabeza"),
			segmented<"never" | "near" | "always">("Mostrar nombre", definition.nameplate ?? "never", [{ id: "never", label: "Nunca" }, { id: "near", label: "De cerca" }, { id: "always", label: "Siempre" }], (mode) => {
				const next = { ...this.ctx.definition };
				if (mode === "never") delete next.nameplate; else next.nameplate = mode;
				this.ctx.edit("Cambiar nombre sobre la cabeza", next);
			}),
			field("Título", textField({ label: "Título", key: "actor-title", value: definition.title ?? "", max: 40, placeholder: "Por ejemplo: Técnica de la red", onCommit: (value) => {
				const next = { ...this.ctx.definition }, title = value.trim();
				if (title) next.title = title; else delete next.title;
				this.ctx.edit("Cambiar título", next);
			} }), definition.nameplate ? undefined : "Se ve cuando el nombre está visible."));
	}
	private size() {
		const session = this.ctx.lazySession("Cambiar tamaño");
		return el("section", { class: "va-section" }, slider({
			label: "Tamaño", min: ACTOR_LIMITS.scaleMin, max: ACTOR_LIMITS.scaleMax, step: 0.05, value: this.ctx.definition.scale,
			format: (value) => `${(1.8 * value).toFixed(2).replace(".", ",")} m`,
			onInput: (scale) => session.preview({ ...this.ctx.definition, scale }),
			onCommit: () => session.commit(),
		}));
	}
	private movement() {
		const { definition } = this.ctx;
		const session = this.ctx.lazySession("Cambiar velocidad");
		return el("section", { class: "va-section" }, el("h3", { class: "va-h" }, "Movilidad"),
			segmented("Movilidad", definition.gait, [{ id: "still", label: "Quieto" }, { id: "walk", label: "Camina" }, { id: "run", label: "Corre" }],
				(gait) => this.ctx.edit("Cambiar movilidad", { ...definition, gait, speed: gait === "run" ? Math.max(4, definition.speed) : gait === "walk" ? Math.min(1.8, definition.speed) : definition.speed })),
			definition.gait !== "still" && slider({
				label: "Velocidad", min: ACTOR_LIMITS.speedMin, max: ACTOR_LIMITS.speedMax, step: 0.1, value: definition.speed,
				format: (value) => `${value.toFixed(1).replace(".", ",")} m/s`,
				onInput: (speed) => session.preview({ ...this.ctx.definition, speed }),
				onCommit: () => session.commit(),
			}));
	}
	private idle() {
		const { definition, portrait, game } = this.ctx;
		const unsupported = !portrait.loading && !portrait.capabilities.emotes;
		return el("section", { class: "va-section" }, el("h3", { class: "va-h" }, "Mientras espera"),
			unsupported ? el("div", { class: "va-note" }, "Con esta apariencia no se pueden usar emotes.")
				: emotePicker(game, definition.idleEmoteId, (idleEmoteId) => this.ctx.edit("Cambiar animación de espera", { ...definition, idleEmoteId }), "Nada"));
	}
}
