import { StudioTokens } from "../studio/StudioTokens";
/**
 * ScreenBasicPanel — intuitive default editing mode for ScreenPresetEditor.
 *
 * Covers: preset name/description/visibility, kind (LOADING / TRANSITION),
 * title & message, accent/background colors & tone, drag-and-drop image/video/audio
 * upload reusing `uploadAsset` (MAP_IMAGE / VIDEO / SOUND), progress style, and
 * minimum duration. Every change updates `ScreenExperienceStore` so the live
 * preview reflects it immediately.
 */

import { DEATH_EXPERIENCE_TONES, type DeathExperienceTone } from "../../types/deathExperience.types";
import {
	SCREEN_EXPERIENCE_LIMITS,
	SCREEN_PROGRESS_MODES,
	type ScreenPresetKind,
	type ScreenProgressMode,
} from "../../types/screenExperience.types";
import {
	getAssetFileUrl,
	listAssets,
	uploadAsset,
	type AssetKind,
	type PlatformAsset,
} from "../../platform/api";
import { createVpIcon } from "@viper/ui-engine/core";
import { syncVpRange } from "@viper/ui-components";
import { MOTION_CONTEXT_VARIABLES, getMotionPhaseDuration, splitMotionTimeline } from "../studio/ViperMotion";
import type { MotionComposition, MotionLayer } from "../studio/ViperMotion";
import type { ScreenExperienceStore } from "./ScreenExperienceStore";

export interface ScreenBasicPanelHost {
	/** Called when a structural field changes (kind, assets, progress toggle) and the panel should re-render. */
	requestPanelRefresh(): void;
	/** Called to trigger an immediate live-preview refresh. */
	requestPreviewRefresh(): void;
}

const TONE_LABELS: Record<DeathExperienceTone, string> = {
	neutral: "Neutro",
	dramatic: "Dramático",
	playful: "Divertido",
	tactical: "Táctico",
	horror: "Terror",
};

const PROGRESS_MODE_LABELS: Record<ScreenProgressMode, string> = {
	none: "Ninguno",
	bar: "Barra de progreso",
	radial: "Anillo circular",
	text: "Solo texto / %",
	timeline: "Sincronizado con timeline",
};


function createSection(title: string): HTMLElement {
	const box = document.createElement("section");
	box.className = "screen-basic-section";
	box.classList.add("vp-card", "vp-sbp-box");
	const heading = document.createElement("strong");
	heading.textContent = title;
	heading.classList.add("vp-sbp-heading");
	box.appendChild(heading);
	return box;
}

function createField(label: string, control: HTMLElement, hint?: string): HTMLElement {
	const wrap = document.createElement("label");
	wrap.classList.add("vp-sbp-wrap");
	const lbl = document.createElement("span");
	lbl.textContent = label;
	lbl.classList.add("vp-sbp-lbl");
	wrap.append(lbl, control);
	if (hint) {
		const h = document.createElement("span");
		h.textContent = hint;
		h.classList.add("vp-sbp-h");
		wrap.appendChild(h);
	}
	return wrap;
}

function createDebouncedCommit(delayMs: number, fn: () => void): { trigger: () => void; flush: () => void } {
	let timer: ReturnType<typeof setTimeout> | null = null;
	const flush = () => {
		if (timer !== null) {
			clearTimeout(timer);
			timer = null;
		}
		fn();
	};
	const trigger = () => {
		if (timer !== null) clearTimeout(timer);
		timer = setTimeout(() => {
			timer = null;
			fn();
		}, delayMs);
	};
	return { trigger, flush };
}

function normalizeHexOrFallback(color: string, fallback: string): string {
	const trimmed = (color || "").trim();
	if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed;
	if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
		return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
	}
	return fallback;
}

/** Creates a readable label without exposing a layer's internal id. */
export function screenBasicLayerLabel(layer: Pick<MotionLayer, "id" | "editable"> & { name?: string; label?: string }): string {
	const named = layer.name?.trim() || layer.label?.trim() || layer.editable?.label?.trim();
	if (named) return named;
	const words = (layer.id ?? "capa").replace(/[-_]+/g, " ").trim();
	return words ? words[0].toLocaleUpperCase() + words.slice(1) : "Capa";
}

/** Finds the human-facing role for a palette color from its actual composition usage. */
export function screenBasicMotionColorLabel(motion: MotionComposition | undefined, hex: string): string {
	const target = hex.toLowerCase();
	const params = motion?.params;
	if (params && typeof params === "object") {
		for (const param of Object.values(params) as Array<{ value?: unknown; label?: unknown }>) {
			if (typeof param.value === "string" && param.value.toLowerCase() === target && typeof param.label === "string" && param.label.trim()) return param.label.trim();
		}
	}
	const roleFor = (key: string): string => {
		if (/background/i.test(key)) return "Fondo";
		if (/border|outline/i.test(key)) return "Borde";
		if (/shadow/i.test(key)) return "Sombra";
		if (/text|font|color/i.test(key)) return "Texto";
		if (/fill|stroke|accent/i.test(key)) return "Acento";
		return "";
	};
	for (const layer of motion?.layers ?? []) {
		for (const [key, value] of Object.entries(layer.style ?? {})) {
			if (typeof value === "string" && value.toLowerCase().includes(target)) {
				const role = roleFor(key);
				return role || `Color de ${screenBasicLayerLabel(layer)}`;
			}
		}
	}
	for (const track of motion?.timeline ?? []) {
		for (const key of ["color", "backgroundColor"] as const) {
			const values = track.properties?.[key];
			if (Array.isArray(values) && values.some((value) => typeof value === "string" && value.toLowerCase().includes(target))) {
				const layer = motion.layers.find((item) => item.id === track.target);
				return key === "backgroundColor" ? "Fondo" : layer ? `Color de ${screenBasicLayerLabel(layer)}` : "Texto";
			}
		}
	}
	if (motion?.backgroundScene?.colors?.some((value: unknown) => typeof value === "string" && value.toLowerCase() === target)) return "Fondo";
	return "Color de la composición";
}

/** Infers the platform AssetKind from a dropped/selected File. */
export function inferScreenAssetKind(file: Pick<File, "name" | "type">): { kind: AssetKind; slot: "backgroundImageAssetId" | "backgroundVideoAssetId" | "musicAssetId" } | null {
	const mime = (file.type || "").toLowerCase();
	const name = (file.name || "").toLowerCase();
	if (mime.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv)$/i.test(name)) {
		return { kind: "VIDEO", slot: "backgroundVideoAssetId" };
	}
	if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(name)) {
		return { kind: "MAP_IMAGE", slot: "backgroundImageAssetId" };
	}
	if (mime.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(name)) {
		return { kind: "SOUND", slot: "musicAssetId" };
	}
	return null;
}

export function renderScreenBasicPanel(store: ScreenExperienceStore, host: ScreenBasicPanelHost): HTMLElement {
	const root = document.createElement("div");
	root.className = "screen-basic-panel custom-scrollbar";
	root.classList.add("vp-sbp-root");

	const disabled = store.readOnly;
	const exp = store.experience;

	// 0. Viper Motion quick customization (shown at top when a composition is active)
	const motion = store.motion;
	if (motion) {
		const box = createSection("Composición Viper Motion");

		// Summary: name, layer count, duration in seconds
		const summaryRow = document.createElement("div");
		summaryRow.classList.add("vp-sbp-summary-row");
		const compName = document.createElement("strong");
		compName.textContent = motion.name;
		compName.classList.add("vp-sbp-comp-name");
		const seconds = (motion.durationMs / 1000).toFixed(motion.durationMs % 1000 === 0 ? 0 : 1);
		const compStats = document.createElement("span");
		compStats.textContent = `${motion.layers.length} capas · ${seconds} s`;
		compStats.classList.add("vp-sbp-comp-stats");
		summaryRow.append(compName, compStats);
		box.appendChild(summaryRow);

		// Editable text layers (title, subtitle, text, badge)
		const editableLayerTypes = new Set(["title", "subtitle", "text", "badge"]);
		const textLayers = motion.layers.filter((layer) => editableLayerTypes.has(layer.type));
		const layerInputs: Array<{ layerId: string; input: HTMLInputElement }> = [];
		let lastFocusedEntry: { layerId: string; input: HTMLInputElement } | null = null;

		for (const layer of textLayers) {
			const input = document.createElement("input");
			input.type = "text";
			input.maxLength = 500;
			input.value = layer.content ?? "";
			input.disabled = disabled;
			input.classList.add("vp-input", "vp-sbp-input");
			const entry = { layerId: layer.id, input };
			layerInputs.push(entry);
			if (!lastFocusedEntry) lastFocusedEntry = entry;
			input.onfocus = () => {
				lastFocusedEntry = entry;
			};
			input.onchange = () => {
				if (disabled) return;
				const before = store.motion?.layers.find((item) => item.id === layer.id)?.content ?? "";
				store.setMotionLayerContent(layer.id, input.value);
				const after = store.motion?.layers.find((item) => item.id === layer.id)?.content ?? "";
				if (after !== input.value) {
					input.value = after;
				}
				if (after !== before) {
					host.requestPreviewRefresh();
				}
			};
			box.appendChild(createField(screenBasicLayerLabel(layer), input));
		}

		// Context variable chips
		const contextVars = Array.from(MOTION_CONTEXT_VARIABLES[store.motionContext()]);
		if (contextVars.length > 0 && layerInputs.length > 0) {
			const chipsWrap = document.createElement("div");
			chipsWrap.classList.add("vp-sbp-chips-wrap");
			for (const variable of contextVars) {
				const token = `{${variable}}`;
				const chip = document.createElement("button");
				chip.type = "button";
				chip.textContent = token;
				chip.disabled = disabled;
				chip.classList.add("vp-btn", "vp-btn--xs");
				chip.onclick = () => {
					if (disabled) return;
					const target = lastFocusedEntry ?? layerInputs[0];
					if (!target) return;
					const inp = target.input;
					const start = inp.selectionStart ?? inp.value.length;
					const end = inp.selectionEnd ?? inp.value.length;
					const nextVal = `${inp.value.slice(0, start)}${token}${inp.value.slice(end)}`.slice(0, 500);
					store.setMotionLayerContent(target.layerId, nextVal);
					const stored = store.motion?.layers.find((item) => item.id === target.layerId)?.content ?? nextVal;
					inp.value = stored;
					inp.focus();
					const caret = Math.min(start + token.length, stored.length);
					inp.setSelectionRange(caret, caret);
					host.requestPreviewRefresh();
				};
				chipsWrap.appendChild(chip);
			}
			box.appendChild(createField("Variables disponibles", chipsWrap));
		}

		// Color swatches from listMotionColors()
		const colors = store.listMotionColors();
		if (colors.length > 0) {
			const swatchesWrap = document.createElement("div");
			swatchesWrap.classList.add("vp-sbp-swatches-wrap");
			for (const hex of colors) {
				let currentHex = hex;
				const item = document.createElement("div");
				item.classList.add("vp-sbp-item");
				const picker = document.createElement("input");
				picker.type = "color";
				picker.value = normalizeHexOrFallback(hex, "#00d2ff");
				picker.disabled = disabled;
				picker.classList.add("vp-color");
				const hexLbl = document.createElement("span");
				hexLbl.textContent = `${screenBasicMotionColorLabel(motion, hex)} · ${hex}`;
				hexLbl.classList.add("vp-sbp-hex-lbl");
				picker.onchange = () => {
					if (disabled) return;
					const nextHex = picker.value.toLowerCase();
					store.replaceMotionColor(currentHex, nextHex);
					currentHex = nextHex;
					hexLbl.textContent = `${screenBasicMotionColorLabel(store.motion, nextHex)} · ${nextHex}`;
					host.requestPanelRefresh();
				};
				item.append(picker, hexLbl);
				swatchesWrap.appendChild(item);
			}
			box.appendChild(createField("Colores de la composición", swatchesWrap));
		}

		// Background preset selector
		const bgSelect = document.createElement("select");
		bgSelect.disabled = disabled;
		bgSelect.classList.add("vp-select", "vp-sbp-bg-select");
		const bgOptions: Array<{ value: "" | "bg_3d_vignette" | "bg_proc_competitivo" | "bg_voxel_cubes"; label: string }> = [
			{ value: "", label: "Ninguno" },
			{ value: "bg_3d_vignette", label: "Viñeta 3D" },
			{ value: "bg_proc_competitivo", label: "Competitivo" },
			{ value: "bg_voxel_cubes", label: "Cubos" },
		];
		const activeBg = motion.backgroundPreset ?? "";
		for (const option of bgOptions) {
			const opt = document.createElement("option");
			opt.value = option.value;
			opt.textContent = option.label;
			opt.selected = activeBg === option.value;
			bgSelect.appendChild(opt);
		}
		bgSelect.onchange = () => {
			if (disabled) return;
			const val = bgSelect.value as "" | "bg_3d_vignette" | "bg_proc_competitivo" | "bg_voxel_cubes";
			store.setMotionBackground(val === "" ? null : val);
			host.requestPanelRefresh();
		};
		box.appendChild(createField("Fondo de la composición", bgSelect));

		// Image / logo from the asset library (MinIO). Same upload as the basic background image.
		const imageLayer = motion.layers.find((layer) => layer.type === "image");
		const imageRow = document.createElement("div");
		imageRow.classList.add("vp-sbp-image-row");
		const imageStatus = document.createElement("span");
		imageStatus.setAttribute("role", "status");
		imageStatus.classList.add("vp-sbp-image-status");
		if (imageLayer?.assetId) {
			const thumb = document.createElement("img");
			thumb.src = getAssetFileUrl(imageLayer.assetId);
			thumb.alt = imageLayer.alt || "Imagen de la composición";
			thumb.classList.add("vp-sbp-thumb");
			imageRow.appendChild(thumb);
			imageStatus.textContent = imageLayer.alt ? `Imagen: ${imageLayer.alt}` : "Imagen elegida";
		} else {
			imageStatus.textContent = imageLayer ? "Esta composición tiene un hueco para una imagen." : "Sin imagen. Puedes añadir un logotipo arriba al centro.";
		}
		const imageInput = document.createElement("input");
		imageInput.type = "file";
		imageInput.accept = "image/png,image/jpeg,image/webp,image/gif,image/avif";
		imageInput.style.display = "none";
		const pickImage = document.createElement("button");
		pickImage.type = "button";
		pickImage.textContent = imageLayer?.assetId ? "Cambiar imagen…" : "Elegir imagen…";
		pickImage.disabled = disabled;
		pickImage.classList.add("vp-btn", "vp-btn--xs");
		pickImage.onclick = () => { if (!disabled) imageInput.click(); };
		imageInput.onchange = async () => {
			const file = imageInput.files?.[0];
			imageInput.value = "";
			if (!file || disabled) return;
			imageStatus.textContent = `Subiendo "${file.name}"…`;
			try {
				const asset = await uploadAsset(file, { kind: "MAP_IMAGE", visibility: "UNLISTED", name: file.name });
				const alt = file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim() || "Imagen";
				const errors = store.setMotionImage({ assetId: asset.id, alt });
				if (errors.length) {
					imageStatus.textContent = `No se pudo usar la imagen: ${errors[0]}`;
					imageStatus.dataset.tone = "error";
					return;
				}
				host.requestPreviewRefresh();
				host.requestPanelRefresh();
			} catch (err) {
				imageStatus.textContent = `Error al subir: ${err instanceof Error ? err.message : "inténtalo de nuevo"}`;
				imageStatus.dataset.tone = "error";
			}
		};
		imageRow.append(imageStatus, pickImage, imageInput);
		if (imageLayer?.assetId) {
			const removeImage = document.createElement("button");
			removeImage.type = "button";
			removeImage.textContent = "Quitar imagen";
			removeImage.disabled = disabled;
			removeImage.classList.add("vp-btn", "vp-btn--xs", "vp-btn--danger");
			removeImage.onclick = () => {
				if (disabled) return;
				store.setMotionImage(null);
				host.requestPreviewRefresh();
				host.requestPanelRefresh();
			};
			imageRow.appendChild(removeImage);
			const altInput = document.createElement("input");
			altInput.type = "text";
			altInput.maxLength = 500;
			altInput.value = imageLayer.alt ?? "";
			altInput.disabled = disabled;
			altInput.classList.add("vp-input", "vp-sbp-alt-input");
			altInput.onchange = () => {
				if (disabled || !imageLayer.assetId) return;
				store.setMotionImage({ assetId: imageLayer.assetId, alt: altInput.value });
				host.requestPreviewRefresh();
			};
			box.appendChild(createField("Imagen o logotipo", imageRow));
			box.appendChild(createField("Descripción de la imagen", altInput, "Se lee en voz alta y aparece si la imagen no carga."));
		} else {
			box.appendChild(createField("Imagen o logotipo", imageRow));
		}

		// Remove composition button
		const removeBtn = document.createElement("button");
		removeBtn.type = "button";
		removeBtn.textContent = "Quitar composición";
		removeBtn.disabled = disabled;
		removeBtn.classList.add("vp-btn", "vp-btn--xs", "vp-btn--danger", "vp-sbp-remove-btn");
		removeBtn.onclick = () => {
			if (disabled) return;
			if (typeof confirm === "function" && !confirm("¿Quitar la composición Viper Motion de esta pantalla?")) return;
			store.setMotion(null);
			host.requestPanelRefresh();
		};
		box.appendChild(removeBtn);

		// Fallback note
		const note = document.createElement("p");
		note.textContent = "Con una composición activa, el título y el subtítulo básicos solo se usan como respaldo si la composición falla.";
		note.classList.add("vp-sbp-note");
		box.appendChild(note);

		root.appendChild(box);
	}

	// 1. Identity & Kind
	{
		const box = createSection("Identidad y tipo");

		const nameInput = document.createElement("input");
		nameInput.type = "text";
		nameInput.maxLength = 80;
		nameInput.value = store.name;
		nameInput.placeholder = "Ej. Carga Neón del Mapa";
		nameInput.disabled = disabled;
		nameInput.classList.add("vp-input", "vp-sbp-name-input");
		const commitName = createDebouncedCommit(180, () => store.setMetadata({ name: nameInput.value }));
		nameInput.oninput = () => commitName.trigger();
		nameInput.onchange = () => commitName.flush();
		box.appendChild(createField("Nombre del preset", nameInput));

		const descInput = document.createElement("input");
		descInput.type = "text";
		descInput.maxLength = 240;
		descInput.value = store.description;
		descInput.placeholder = "Descripción breve (opcional)";
		descInput.disabled = disabled;
		descInput.classList.add("vp-input", "vp-sbp-desc-input");
		const commitDesc = createDebouncedCommit(200, () => store.setMetadata({ description: descInput.value }));
		descInput.oninput = () => commitDesc.trigger();
		descInput.onchange = () => commitDesc.flush();
		box.appendChild(createField("Descripción", descInput));

		// Kind segmented control
		const kindRow = document.createElement("div");
		kindRow.classList.add("vp-sbp-kind-row");
		const kinds: Array<{ id: ScreenPresetKind; label: string; desc: string }> = [
			{ id: "LOADING", label: "Pantalla de carga", desc: "Se mantiene mientras carga el mapa" },
			{ id: "TRANSITION", label: "Transición", desc: "Efecto rápido al entrar o salir" },
		];
		for (const k of kinds) {
			const active = exp.kind === k.id;
			const btn = document.createElement("button");
			btn.type = "button";
			btn.disabled = disabled;
			btn.dataset.screenKind = k.id;
			btn.classList.add("vp-btn", "vp-btn--xs", "vp-sbp-btn");
			btn.setAttribute("aria-pressed", String(active));
			const titleSpan = document.createElement("span");
			titleSpan.textContent = k.label;
			titleSpan.classList.add("vp-sbp-title-span");
			const descSpan = document.createElement("span");
			descSpan.textContent = k.desc;
			descSpan.classList.add("vp-sbp-desc-span");
			btn.append(titleSpan, descSpan);
			btn.onclick = () => {
				if (disabled || exp.kind === k.id) return;
				store.setKind(k.id);
				host.requestPanelRefresh();
			};
			kindRow.appendChild(btn);
		}
		box.appendChild(createField("Tipo de pantalla", kindRow));

		const pubLabel = document.createElement("label");
		pubLabel.classList.add("vp-sbp-pub-label");
		const pubBox = document.createElement("input");
		pubBox.type = "checkbox";
		pubBox.classList.add("vp-check");
		pubBox.checked = store.isPublished;
		pubBox.disabled = disabled;
		pubBox.onchange = () => store.setMetadata({ isPublished: pubBox.checked });
		pubLabel.append(pubBox, document.createTextNode("Preset público (visible para otros creadores)"));
		box.appendChild(pubLabel);

		root.appendChild(box);
	}

	// 2. Texts, Colors & Tone
	{
		const box = createSection("Textos y colores");
		let basicFields: HTMLElement = box;
		if (motion) {
			const fallback = document.createElement("details");
			fallback.style.cssText = `padding:8px 10px;border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:6px;background:${StudioTokens.colors.surface1};`;
			const summary = document.createElement("summary");
			summary.textContent = "Respaldo sin animación";
			summary.style.cssText = `font-size:11px;font-weight:700;color:${StudioTokens.colors.textSecondary};cursor:pointer;`;
			const fallbackContent = document.createElement("div");
			fallbackContent.style.cssText = "display:flex;flex-direction:column;gap:9px;margin-top:8px;";
			const explanation = document.createElement("p");
			explanation.textContent = "Estos valores se usan si la composición no puede mostrarse o cuando se quite.";
			explanation.style.cssText = `margin:0;font-size:10px;color:${StudioTokens.colors.textMuted};line-height:1.4;`;
			fallbackContent.appendChild(explanation);
			fallback.append(summary, fallbackContent);
			box.appendChild(fallback);
			basicFields = fallbackContent;
		}

		const titleInput = document.createElement("input");
		titleInput.type = "text";
		titleInput.maxLength = SCREEN_EXPERIENCE_LIMITS.titleMax;
		titleInput.value = exp.basic.title;
		titleInput.placeholder = exp.kind === "LOADING" ? "{map_name}" : "Opcional (vacío para transición limpia)";
		titleInput.disabled = disabled;
		titleInput.classList.add("vp-input", "vp-sbp-title-input");
		const commitTitle = createDebouncedCommit(140, () => {
			store.setTexts({ title: titleInput.value });
			host.requestPreviewRefresh();
		});
		titleInput.oninput = () => commitTitle.trigger();
		titleInput.onchange = () => commitTitle.flush();
		basicFields.appendChild(createField("Título", titleInput));

		const subInput = document.createElement("input");
		subInput.type = "text";
		subInput.maxLength = SCREEN_EXPERIENCE_LIMITS.subtitleMax;
		subInput.value = exp.basic.subtitle;
		subInput.placeholder = "Preparando la experiencia...";
		subInput.disabled = disabled;
		subInput.classList.add("vp-input", "vp-sbp-sub-input");
		const commitSub = createDebouncedCommit(140, () => {
			store.setTexts({ subtitle: subInput.value });
			host.requestPreviewRefresh();
		});
		subInput.oninput = () => commitSub.trigger();
		subInput.onchange = () => commitSub.flush();
		box.appendChild(createField("Mensaje / Subtítulo", subInput, "Tokens disponibles: {map_name}, {mode}, {room_id}."));

		// Colors grid
		const colorsGrid = document.createElement("div");
		colorsGrid.classList.add("vp-sbp-colors-grid");

		const accentWrap = document.createElement("div");
		accentWrap.classList.add("vp-sbp-accent-wrap");
		const accentPicker = document.createElement("input");
		accentPicker.type = "color";
		accentPicker.value = normalizeHexOrFallback(exp.basic.palette.accent, "#00d2ff");
		accentPicker.disabled = disabled;
		accentPicker.classList.add("vp-color");
		const accentHex = document.createElement("span");
		accentHex.textContent = exp.basic.palette.accent;
		accentHex.classList.add("vp-sbp-accent-hex");
		const commitAccent = createDebouncedCommit(80, () => {
			store.setPalette({ accent: accentPicker.value });
			host.requestPreviewRefresh();
		});
		accentPicker.oninput = () => {
			accentHex.textContent = accentPicker.value;
			commitAccent.trigger();
		};
		accentPicker.onchange = () => commitAccent.flush();
		accentWrap.append(accentPicker, accentHex);
		basicFields.appendChild(createField("Color de acento", accentWrap));

		const isTransparent = exp.basic.palette.background.toLowerCase() === "transparent";
		const bgWrap = document.createElement("div");
		bgWrap.classList.add("vp-sbp-bg-wrap");
		const bgPicker = document.createElement("input");
		bgPicker.type = "color";
		bgPicker.value = normalizeHexOrFallback(exp.basic.palette.background, "#090b0e");
		bgPicker.disabled = disabled || isTransparent;
		bgPicker.classList.add("vp-color");
		const transpLabel = document.createElement("label");
		transpLabel.classList.add("vp-sbp-transp-label");
		const transpCb = document.createElement("input");
		transpCb.type = "checkbox";
		transpCb.classList.add("vp-check");
		transpCb.checked = isTransparent;
		transpCb.disabled = disabled;
		const commitBg = createDebouncedCommit(80, () => {
			store.setPalette({ background: bgPicker.value });
			host.requestPreviewRefresh();
		});
		bgPicker.oninput = () => commitBg.trigger();
		bgPicker.onchange = () => commitBg.flush();
		transpCb.onchange = () => {
			const nextBg = transpCb.checked ? "transparent" : bgPicker.value;
			bgPicker.disabled = disabled || transpCb.checked;
			store.setPalette({ background: nextBg });
			host.requestPreviewRefresh();
		};
		transpLabel.append(transpCb, document.createTextNode("Transparente"));
		bgWrap.append(bgPicker, transpLabel);
		basicFields.appendChild(createField("Color de fondo", bgWrap));

		const toneSelect = document.createElement("select");
		toneSelect.disabled = disabled;
		toneSelect.classList.add("vp-select", "vp-sbp-tone-select");
		for (const tone of DEATH_EXPERIENCE_TONES) {
			const opt = document.createElement("option");
			opt.value = tone;
			opt.textContent = TONE_LABELS[tone];
			opt.selected = exp.basic.tone === tone;
			toneSelect.appendChild(opt);
		}
		toneSelect.onchange = () => {
			store.setTone(toneSelect.value as DeathExperienceTone);
			host.requestPreviewRefresh();
		};
		box.appendChild(createField("Tono visual", toneSelect));

		root.appendChild(box);
	}

	// 3. Background Media (Drag & Drop Asset Upload: MAP_IMAGE / VIDEO / SOUND)
	{
		const box = createSection("Fondo multimedia y audio");
		const statusEl = document.createElement("div");
		statusEl.classList.add("vp-sbp-status");

		const setUploadStatus = (msg: string, tone: "info" | "success" | "error") => {
			statusEl.style.display = msg ? "block" : "none";
			statusEl.textContent = msg;
			statusEl.dataset.tone = tone;
		};

		const handleUploadFile = async (
			file: File,
			forcedKind?: AssetKind,
			forcedSlot?: "backgroundImageAssetId" | "backgroundVideoAssetId" | "logoAssetId" | "musicAssetId",
		) => {
			if (disabled) return;
			const inferred = inferScreenAssetKind(file);
			const kind = forcedKind ?? inferred?.kind;
			const slot = forcedSlot ?? inferred?.slot;
			if (!kind || !slot) {
				setUploadStatus("Formato no soportado. Usa imagen (PNG/JPG/WebP), video (MP4/WebM) o audio (MP3/WAV/OGG).", "error");
				return;
			}
			setUploadStatus(`Subiendo "${file.name}"…`, "info");
			try {
				const asset = await uploadAsset(file, {
					kind,
					visibility: "UNLISTED",
					name: file.name,
				});
				if (slot === "backgroundImageAssetId") {
					store.setAssets({ backgroundImageAssetId: asset.id, backgroundVideoAssetId: null });
				} else if (slot === "backgroundVideoAssetId") {
					store.setAssets({ backgroundVideoAssetId: asset.id });
				} else if (slot === "logoAssetId") {
					store.setAssets({ logoAssetId: asset.id });
				} else if (slot === "musicAssetId") {
					store.setAssets({ musicAssetId: asset.id });
				}
				setUploadStatus(`Subido: ${asset.name}`, "success");
				host.requestPanelRefresh();
			} catch (err) {
				const message = err instanceof Error ? err.message : "No se pudo subir el archivo.";
				setUploadStatus(`Error al subir: ${message}`, "error");
			}
		};

		// Drag & Drop zone
		const dropZone = document.createElement("div");
		dropZone.className = "screen-asset-dropzone";
		dropZone.classList.add("vp-sbp-drop-zone");
		const dropIcon = document.createElement("div");
		dropIcon.replaceChildren(createVpIcon("upload", { size: 20 }));
		const dropTitle = document.createElement("span");
		dropTitle.textContent = "Arrastra aquí una imagen, video o audio";
		dropTitle.classList.add("vp-sbp-drop-title");
		const dropHint = document.createElement("span");
		dropHint.textContent = "o haz clic para elegir un archivo (MAP_IMAGE · VIDEO · SOUND)";
		dropHint.classList.add("vp-sbp-drop-hint");
		dropZone.append(dropIcon, dropTitle, dropHint);

		const hiddenInput = document.createElement("input");
		hiddenInput.type = "file";
		hiddenInput.accept = "image/*,video/*,audio/*";
		hiddenInput.disabled = disabled;
		hiddenInput.style.display = "none";
		hiddenInput.onchange = () => {
			const file = hiddenInput.files?.[0];
			hiddenInput.value = "";
			if (file) void handleUploadFile(file);
		};

		if (!disabled) {
			dropZone.onclick = () => hiddenInput.click();
			dropZone.ondragenter = (e) => {
				e.preventDefault();
				dropZone.classList.add("is-dragging");
			};
			dropZone.ondragover = (e) => {
				e.preventDefault();
				if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
			};
			dropZone.ondragleave = () => {
				dropZone.classList.remove("is-dragging");
			};
			dropZone.ondrop = (e) => {
				e.preventDefault();
				dropZone.classList.remove("is-dragging");
				const file = e.dataTransfer?.files?.[0];
				if (file) void handleUploadFile(file);
			};
		}

		box.append(dropZone, hiddenInput, statusEl);

		// Current asset slots summary + library pickers
		const assetsList = document.createElement("div");
		assetsList.classList.add("vp-sbp-assets-list");

		const renderAssetSlotRow = (
			label: string,
			assetId: string | undefined,
			assetKind: AssetKind,
			slotKey: "backgroundImageAssetId" | "backgroundVideoAssetId" | "logoAssetId" | "musicAssetId",
			accept: string,
		) => {
			const row = document.createElement("div");
			row.classList.add("vp-sbp-row");

			const left = document.createElement("div");
			left.classList.add("vp-sbp-left");

			if (assetId && assetKind === "MAP_IMAGE") {
				const thumb = document.createElement("img");
				thumb.src = getAssetFileUrl(assetId);
				thumb.alt = label;
				thumb.classList.add("vp-sbp-asset-thumb");
				thumb.onerror = () => { thumb.style.display = "none"; };
				left.appendChild(thumb);
			}

			const info = document.createElement("div");
			info.classList.add("vp-sbp-info");
			const lbl = document.createElement("span");
			lbl.textContent = label;
			lbl.classList.add("vp-sbp-asset-label");
			const val = document.createElement("span");
			val.textContent = assetId ? `Asset: ${assetId}` : "Sin asignar";
			val.classList.add("vp-sbp-val");
			info.append(lbl, val);
			left.appendChild(info);

			const actions = document.createElement("div");
			actions.classList.add("vp-sbp-actions");

			const fileInput = document.createElement("input");
			fileInput.type = "file";
			fileInput.accept = accept;
			fileInput.disabled = disabled;
			fileInput.style.display = "none";
			fileInput.onchange = () => {
				const f = fileInput.files?.[0];
				fileInput.value = "";
				if (f) void handleUploadFile(f, assetKind, slotKey);
			};

			const uploadBtn = document.createElement("button");
			uploadBtn.type = "button";
			uploadBtn.textContent = assetId ? "Cambiar" : "Subir";
			uploadBtn.disabled = disabled;
			uploadBtn.classList.add("vp-btn", "vp-btn--xs");
			uploadBtn.onclick = () => fileInput.click();
			actions.append(uploadBtn, fileInput);

			const libBtn = document.createElement("button");
			libBtn.type = "button";
			libBtn.textContent = "Biblioteca";
			libBtn.disabled = disabled;
			libBtn.title = "Elegir de tus assets ya subidos";
			libBtn.classList.add("vp-btn", "vp-btn--xs");
			actions.appendChild(libBtn);

			if (assetId) {
				const clearBtn = document.createElement("button");
				clearBtn.type = "button";
				clearBtn.textContent = "Quitar";
				clearBtn.disabled = disabled;
				clearBtn.classList.add("vp-btn", "vp-btn--xs", "vp-btn--danger");
				clearBtn.onclick = () => {
					store.setAssets({ [slotKey]: null });
					host.requestPanelRefresh();
				};
				actions.appendChild(clearBtn);
			}

			row.append(left, actions);

			// Inline library selector drawer
			const pickerWrap = document.createElement("div");
			pickerWrap.classList.add("vp-sbp-picker-wrap");
			libBtn.onclick = async () => {
				if (pickerWrap.style.display === "flex") {
					pickerWrap.style.display = "none";
					return;
				}
				pickerWrap.style.display = "flex";
				pickerWrap.replaceChildren();
				const loading = document.createElement("span");
				loading.textContent = "Cargando tus assets…";
				loading.classList.add("vp-sbp-loading");
				pickerWrap.appendChild(loading);
				try {
					const items: PlatformAsset[] = await listAssets("mine", assetKind);
					pickerWrap.replaceChildren();
					if (items.length === 0) {
						const empty = document.createElement("span");
						empty.textContent = `No tienes assets de tipo ${assetKind} todavía.`;
						empty.classList.add("vp-sbp-empty");
						pickerWrap.appendChild(empty);
						return;
					}
					for (const item of items.slice(0, 12)) {
						const optBtn = document.createElement("button");
						optBtn.type = "button";
						optBtn.textContent = item.name;
						optBtn.classList.add("vp-btn", "vp-btn--xs");
						optBtn.onclick = () => {
							store.setAssets({ [slotKey]: item.id });
							host.requestPanelRefresh();
						};
						pickerWrap.appendChild(optBtn);
					}
				} catch (err) {
					pickerWrap.replaceChildren();
					const errSpan = document.createElement("span");
					errSpan.textContent = err instanceof Error ? err.message : "No se pudieron cargar assets.";
					errSpan.classList.add("vp-sbp-err-span");
					pickerWrap.appendChild(errSpan);
				}
			};

			const wrap = document.createElement("div");
			wrap.classList.add("vp-sbp-asset-slot");
			wrap.append(row, pickerWrap);
			return wrap;
		};

		assetsList.append(
			renderAssetSlotRow("Imagen de fondo", exp.assets.backgroundImageAssetId, "MAP_IMAGE", "backgroundImageAssetId", "image/*"),
			renderAssetSlotRow("Video de fondo", exp.assets.backgroundVideoAssetId, "VIDEO", "backgroundVideoAssetId", "video/*"),
			renderAssetSlotRow("Logo", exp.assets.logoAssetId, "MAP_IMAGE", "logoAssetId", "image/*"),
			renderAssetSlotRow("Música / Audio", exp.assets.musicAssetId, "SOUND", "musicAssetId", "audio/*"),
		);

		box.appendChild(assetsList);
		root.appendChild(box);
	}

	// 4. Progress & Minimum Duration
	{
		const box = createSection("Progreso y duración mínima");

		const progToggleLabel = document.createElement("label");
		progToggleLabel.classList.add("vp-sbp-prog-toggle-label");
		const progToggle = document.createElement("input");
		progToggle.type = "checkbox";
		progToggle.classList.add("vp-check");
		progToggle.checked = exp.progressBinding.enabled;
		progToggle.disabled = disabled;
		progToggle.onchange = () => {
			store.setProgressBinding({
				enabled: progToggle.checked,
				mode: progToggle.checked && exp.progressBinding.mode === "none" ? "bar" : exp.progressBinding.mode,
			});
			host.requestPanelRefresh();
		};
		progToggleLabel.append(progToggle, document.createTextNode("Mostrar indicador de progreso real"));
		box.appendChild(progToggleLabel);

		if (exp.progressBinding.enabled) {
			const modeSelect = document.createElement("select");
			modeSelect.disabled = disabled;
			modeSelect.classList.add("vp-select", "vp-sbp-mode-select");
			for (const mode of SCREEN_PROGRESS_MODES) {
				const opt = document.createElement("option");
				opt.value = mode;
				opt.textContent = PROGRESS_MODE_LABELS[mode];
				opt.selected = exp.progressBinding.mode === mode;
				modeSelect.appendChild(opt);
			}
			modeSelect.onchange = () => {
				store.setProgressBinding({ mode: modeSelect.value as ScreenProgressMode });
				host.requestPreviewRefresh();
			};
			box.appendChild(createField("Estilo de progreso", modeSelect));

			const tplInput = document.createElement("input");
			tplInput.type = "text";
			tplInput.maxLength = SCREEN_EXPERIENCE_LIMITS.labelTemplateMax;
			tplInput.value = exp.progressBinding.labelTemplate ?? "";
			tplInput.placeholder = "Cargando... {percent}%";
			tplInput.disabled = disabled;
			tplInput.classList.add("vp-input", "vp-sbp-tpl-input");
			const commitTpl = createDebouncedCommit(160, () => {
				store.setProgressBinding({ labelTemplate: tplInput.value });
				host.requestPreviewRefresh();
			});
			tplInput.oninput = () => commitTpl.trigger();
			tplInput.onchange = () => commitTpl.flush();
			box.appendChild(createField("Etiqueta de progreso", tplInput, "Usa {percent} para el porcentaje y {stage} para la etapa."));

			const checksRow = document.createElement("div");
			checksRow.classList.add("vp-sbp-checks-row");

			const pctLbl = document.createElement("label");
			pctLbl.classList.add("vp-sbp-pct-lbl");
			const pctCb = document.createElement("input");
			pctCb.type = "checkbox";
			pctCb.classList.add("vp-check");
			pctCb.checked = exp.progressBinding.showPercent !== false;
			pctCb.disabled = disabled;
			pctCb.onchange = () => {
				store.setProgressBinding({ showPercent: pctCb.checked });
				host.requestPreviewRefresh();
			};
			pctLbl.append(pctCb, document.createTextNode("Mostrar %"));

			const stageLbl = document.createElement("label");
			stageLbl.classList.add("vp-sbp-stage-lbl");
			const stageCb = document.createElement("input");
			stageCb.type = "checkbox";
			stageCb.classList.add("vp-check");
			stageCb.checked = exp.progressBinding.showStage === true;
			stageCb.disabled = disabled;
			stageCb.onchange = () => {
				store.setProgressBinding({ showStage: stageCb.checked });
				host.requestPreviewRefresh();
			};
			stageLbl.append(stageCb, document.createTextNode("Mostrar etapa de carga"));

			checksRow.append(pctLbl, stageLbl);
			box.appendChild(checksRow);
		}

		// Minimum duration control (slider + numeric ms)
		const durRow = document.createElement("div");
		durRow.classList.add("vp-sbp-dur-row");
		const durSlider = document.createElement("input");
		durSlider.type = "range";
		durSlider.min = "0";
		durSlider.max = "8000";
		durSlider.step = "50";
		durSlider.value = String(Math.min(8000, exp.minDurationMs));
		syncVpRange(durSlider);
		durSlider.disabled = disabled;
		durSlider.classList.add("vp-range", "vp-sbp-dur-slider");
		durSlider.addEventListener("input", () => syncVpRange(durSlider));

		const durNumber = document.createElement("input");
		durNumber.type = "number";
		durNumber.min = "0";
		durNumber.max = String(SCREEN_EXPERIENCE_LIMITS.maxMinDurationMs);
		durNumber.step = "50";
		durNumber.value = String(exp.minDurationMs);
		durNumber.disabled = disabled;
		durNumber.classList.add("vp-input", "vp-sbp-dur-number");

		const commitDur = (ms: number) => {
			const clamped = Math.max(0, Math.min(SCREEN_EXPERIENCE_LIMITS.maxMinDurationMs, Math.round(ms) || 0));
			durNumber.value = String(clamped);
			durSlider.value = String(Math.min(8000, clamped));
			syncVpRange(durSlider);
			store.setMinDurationMs(clamped);
			host.requestPreviewRefresh();
		};
		durSlider.oninput = () => {
			durNumber.value = durSlider.value;
		};
		durSlider.onchange = () => commitDur(Number(durSlider.value));
		durNumber.onchange = () => commitDur(Number(durNumber.value));

		durRow.append(durSlider, durNumber);
		box.appendChild(createField("Duración mínima (ms)", durRow, "Tiempo mínimo visible en pantalla para evitar parpadeos."));
		// A Viper Motion entrance can be longer than the real load: offer to show it whole, or to end on load.
		if (exp.motion) {
			const motion = exp.motion;
			const enterMs = Math.round(getMotionPhaseDuration(splitMotionTimeline(motion.timeline || []).enter, motion.labels) / (motion.speed ?? 1));
			const capped = Math.min(enterMs, SCREEN_EXPERIENCE_LIMITS.maxMinDurationMs);
			const motionRow = document.createElement("div");
			motionRow.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;align-items:center;";
			const info = document.createElement("span");
			info.textContent = `La entrada de la animación dura ${(enterMs / 1000).toFixed(1)} s.`;
			info.style.cssText = "flex:1 1 100%;font-size:11px;opacity:.85;";
			const button = (label: string, ms: number, title: string) => {
				const b = document.createElement("button");
				b.type = "button"; b.textContent = label; b.title = title; b.disabled = disabled;
				b.classList.add("vp-btn");
				b.style.cssText = `width:auto;cursor:pointer;padding:4px 8px;`;
				b.onclick = () => commitDur(ms);
				return b;
			};
			motionRow.append(info,
				button(`Mostrar la entrada completa (${(capped / 1000).toFixed(1)} s)`, capped, "Los jugadores esperan a que termine la entrada aunque el mapa ya haya cargado."),
				button("Terminar al cargar", 600, "La pantalla se va en cuanto el mapa está listo; si carga rápido solo se ve el principio."));
			box.appendChild(createField("Animación y carga", motionRow, "La carga técnica no depende de la animación: decide si se espera a la entrada o no."));
		}

		root.appendChild(box);
	}

	return root;
}
