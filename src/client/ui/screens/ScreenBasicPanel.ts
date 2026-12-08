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
import { StudioTokens } from "../studio/StudioTokens";
import { renderStudioIcon } from "../studio/StudioIcons";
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

const inputCss = () =>
	`width:100%;box-sizing:border-box;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:5px;padding:6px 8px;font-size:12px;outline:none;`;

function createSection(title: string): HTMLElement {
	const box = document.createElement("section");
	box.className = "screen-basic-section";
	box.style.cssText = `display:flex;flex-direction:column;gap:9px;padding:11px;border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:8px;background:${StudioTokens.colors.surface2};`;
	const heading = document.createElement("strong");
	heading.textContent = title;
	heading.style.cssText = `font-size:10px;letter-spacing:1.1px;color:${StudioTokens.colors.accent};text-transform:uppercase;`;
	box.appendChild(heading);
	return box;
}

function createField(label: string, control: HTMLElement, hint?: string): HTMLElement {
	const wrap = document.createElement("label");
	wrap.style.cssText = "display:flex;flex-direction:column;gap:4px;min-width:0;";
	const lbl = document.createElement("span");
	lbl.textContent = label;
	lbl.style.cssText = `font-size:11px;font-weight:600;color:${StudioTokens.colors.textSecondary};`;
	wrap.append(lbl, control);
	if (hint) {
		const h = document.createElement("span");
		h.textContent = hint;
		h.style.cssText = `font-size:10px;color:${StudioTokens.colors.textMuted};line-height:1.35;`;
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
	root.style.cssText = "display:flex;flex-direction:column;gap:12px;padding:12px;overflow-y:auto;flex:1;min-height:0;";

	const disabled = store.readOnly;
	const exp = store.experience;

	// 1. Identity & Kind
	{
		const box = createSection("Identidad y tipo");

		const nameInput = document.createElement("input");
		nameInput.type = "text";
		nameInput.maxLength = 80;
		nameInput.value = store.name;
		nameInput.placeholder = "Ej. Carga Neón del Mapa";
		nameInput.disabled = disabled;
		nameInput.style.cssText = inputCss();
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
		descInput.style.cssText = inputCss();
		const commitDesc = createDebouncedCommit(200, () => store.setMetadata({ description: descInput.value }));
		descInput.oninput = () => commitDesc.trigger();
		descInput.onchange = () => commitDesc.flush();
		box.appendChild(createField("Descripción", descInput));

		// Kind segmented control
		const kindRow = document.createElement("div");
		kindRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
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
			btn.style.cssText = `
				display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:8px 10px;border-radius:6px;text-align:left;cursor:${disabled ? "not-allowed" : "pointer"};
				border:1px solid ${active ? StudioTokens.colors.accent : StudioTokens.colors.borderNormal};
				background:${active ? StudioTokens.colors.accentMuted : StudioTokens.colors.surface1};
				color:${StudioTokens.colors.textPrimary};
			`;
			const titleSpan = document.createElement("span");
			titleSpan.textContent = k.label;
			titleSpan.style.cssText = `font-size:11px;font-weight:700;color:${active ? StudioTokens.colors.accent : StudioTokens.colors.textPrimary};`;
			const descSpan = document.createElement("span");
			descSpan.textContent = k.desc;
			descSpan.style.cssText = `font-size:9.5px;color:${StudioTokens.colors.textMuted};line-height:1.25;`;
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
		pubLabel.style.cssText = `display:flex;align-items:center;gap:8px;font-size:11px;color:${StudioTokens.colors.textSecondary};cursor:${disabled ? "not-allowed" : "pointer"};`;
		const pubBox = document.createElement("input");
		pubBox.type = "checkbox";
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

		const titleInput = document.createElement("input");
		titleInput.type = "text";
		titleInput.maxLength = SCREEN_EXPERIENCE_LIMITS.titleMax;
		titleInput.value = exp.basic.title;
		titleInput.placeholder = exp.kind === "LOADING" ? "{map_name}" : "Opcional (vacío para transición limpia)";
		titleInput.disabled = disabled;
		titleInput.style.cssText = inputCss();
		const commitTitle = createDebouncedCommit(140, () => {
			store.setTexts({ title: titleInput.value });
			host.requestPreviewRefresh();
		});
		titleInput.oninput = () => commitTitle.trigger();
		titleInput.onchange = () => commitTitle.flush();
		box.appendChild(createField("Título", titleInput));

		const subInput = document.createElement("input");
		subInput.type = "text";
		subInput.maxLength = SCREEN_EXPERIENCE_LIMITS.subtitleMax;
		subInput.value = exp.basic.subtitle;
		subInput.placeholder = "Preparando la experiencia...";
		subInput.disabled = disabled;
		subInput.style.cssText = inputCss();
		const commitSub = createDebouncedCommit(140, () => {
			store.setTexts({ subtitle: subInput.value });
			host.requestPreviewRefresh();
		});
		subInput.oninput = () => commitSub.trigger();
		subInput.onchange = () => commitSub.flush();
		box.appendChild(createField("Mensaje / Subtítulo", subInput, "Tokens disponibles: {map_name}, {mode}, {room_id}."));

		// Colors grid
		const colorsGrid = document.createElement("div");
		colorsGrid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:10px;";

		const accentWrap = document.createElement("div");
		accentWrap.style.cssText = "display:flex;align-items:center;gap:6px;";
		const accentPicker = document.createElement("input");
		accentPicker.type = "color";
		accentPicker.value = normalizeHexOrFallback(exp.basic.palette.accent, "#00d2ff");
		accentPicker.disabled = disabled;
		accentPicker.style.cssText = "width:38px;height:28px;border:1px solid #334155;border-radius:4px;background:transparent;cursor:pointer;padding:0;";
		const accentHex = document.createElement("span");
		accentHex.textContent = exp.basic.palette.accent;
		accentHex.style.cssText = `font-size:11px;font-family:${StudioTokens.typography.fontMono};color:${StudioTokens.colors.textSecondary};`;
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
		colorsGrid.appendChild(createField("Color de acento", accentWrap));

		const isTransparent = exp.basic.palette.background.toLowerCase() === "transparent";
		const bgWrap = document.createElement("div");
		bgWrap.style.cssText = "display:flex;align-items:center;gap:6px;";
		const bgPicker = document.createElement("input");
		bgPicker.type = "color";
		bgPicker.value = normalizeHexOrFallback(exp.basic.palette.background, "#090b0e");
		bgPicker.disabled = disabled || isTransparent;
		bgPicker.style.cssText = `width:38px;height:28px;border:1px solid #334155;border-radius:4px;background:transparent;cursor:pointer;padding:0;opacity:${isTransparent ? "0.4" : "1"};`;
		const transpLabel = document.createElement("label");
		transpLabel.style.cssText = `display:flex;align-items:center;gap:4px;font-size:10.5px;color:${StudioTokens.colors.textSecondary};cursor:${disabled ? "not-allowed" : "pointer"};`;
		const transpCb = document.createElement("input");
		transpCb.type = "checkbox";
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
			bgPicker.style.opacity = transpCb.checked ? "0.4" : "1";
			store.setPalette({ background: nextBg });
			host.requestPreviewRefresh();
		};
		transpLabel.append(transpCb, document.createTextNode("Transparente"));
		bgWrap.append(bgPicker, transpLabel);
		colorsGrid.appendChild(createField("Color de fondo", bgWrap));

		box.appendChild(colorsGrid);

		const toneSelect = document.createElement("select");
		toneSelect.disabled = disabled;
		toneSelect.style.cssText = inputCss();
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
		statusEl.style.cssText = `font-size:11px;min-height:14px;color:${StudioTokens.colors.textSecondary};display:none;`;

		const setUploadStatus = (msg: string, tone: "info" | "success" | "error") => {
			statusEl.style.display = msg ? "block" : "none";
			statusEl.textContent = msg;
			statusEl.style.color =
				tone === "error"
					? StudioTokens.colors.danger
					: tone === "success"
						? StudioTokens.colors.success
						: StudioTokens.colors.accent;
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
		dropZone.style.cssText = `
			border:1.5px dashed ${StudioTokens.colors.borderStrong};
			border-radius:8px;
			padding:14px 12px;
			text-align:center;
			background:${StudioTokens.colors.surface1};
			color:${StudioTokens.colors.textSecondary};
			cursor:${disabled ? "not-allowed" : "pointer"};
			display:flex;flex-direction:column;align-items:center;gap:6px;
			transition:${StudioTokens.transitions.fast};
			opacity:${disabled ? "0.6" : "1"};
		`;
		const dropIcon = document.createElement("div");
		dropIcon.innerHTML = renderStudioIcon("upload", 20, StudioTokens.colors.accent);
		const dropTitle = document.createElement("span");
		dropTitle.textContent = "Arrastra aquí una imagen, video o audio";
		dropTitle.style.cssText = `font-size:11.5px;font-weight:700;color:${StudioTokens.colors.textPrimary};`;
		const dropHint = document.createElement("span");
		dropHint.textContent = "o haz clic para elegir un archivo (MAP_IMAGE · VIDEO · SOUND)";
		dropHint.style.cssText = `font-size:10px;color:${StudioTokens.colors.textMuted};`;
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
				dropZone.style.borderColor = StudioTokens.colors.accent;
				dropZone.style.background = StudioTokens.colors.accentMuted;
			};
			dropZone.ondragover = (e) => {
				e.preventDefault();
				if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
			};
			dropZone.ondragleave = () => {
				dropZone.style.borderColor = StudioTokens.colors.borderStrong;
				dropZone.style.background = StudioTokens.colors.surface1;
			};
			dropZone.ondrop = (e) => {
				e.preventDefault();
				dropZone.style.borderColor = StudioTokens.colors.borderStrong;
				dropZone.style.background = StudioTokens.colors.surface1;
				const file = e.dataTransfer?.files?.[0];
				if (file) void handleUploadFile(file);
			};
		}

		box.append(dropZone, hiddenInput, statusEl);

		// Current asset slots summary + library pickers
		const assetsList = document.createElement("div");
		assetsList.style.cssText = "display:flex;flex-direction:column;gap:6px;";

		const renderAssetSlotRow = (
			label: string,
			assetId: string | undefined,
			assetKind: AssetKind,
			slotKey: "backgroundImageAssetId" | "backgroundVideoAssetId" | "logoAssetId" | "musicAssetId",
			accept: string,
		) => {
			const row = document.createElement("div");
			row.style.cssText = `display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:6px;background:${StudioTokens.colors.surface1};border:1px solid ${StudioTokens.colors.borderSubtle};`;

			const left = document.createElement("div");
			left.style.cssText = "display:flex;align-items:center;gap:8px;min-width:0;flex:1;";

			if (assetId && assetKind === "MAP_IMAGE") {
				const thumb = document.createElement("img");
				thumb.src = getAssetFileUrl(assetId);
				thumb.alt = label;
				thumb.style.cssText = "width:28px;height:20px;object-fit:cover;border-radius:3px;border:1px solid #334155;flex-shrink:0;";
				thumb.onerror = () => { thumb.style.display = "none"; };
				left.appendChild(thumb);
			}

			const info = document.createElement("div");
			info.style.cssText = "display:flex;flex-direction:column;min-width:0;";
			const lbl = document.createElement("span");
			lbl.textContent = label;
			lbl.style.cssText = `font-size:10.5px;font-weight:700;color:${StudioTokens.colors.textPrimary};`;
			const val = document.createElement("span");
			val.textContent = assetId ? `Asset: ${assetId}` : "Sin asignar";
			val.style.cssText = `font-size:9.5px;color:${assetId ? StudioTokens.colors.accent : StudioTokens.colors.textMuted};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
			info.append(lbl, val);
			left.appendChild(info);

			const actions = document.createElement("div");
			actions.style.cssText = "display:flex;align-items:center;gap:4px;flex-shrink:0;";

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
			uploadBtn.style.cssText = `padding:3px 7px;border-radius:4px;border:1px solid ${StudioTokens.colors.borderNormal};background:${StudioTokens.colors.surface2};color:${StudioTokens.colors.textPrimary};font-size:10px;cursor:${disabled ? "not-allowed" : "pointer"};`;
			uploadBtn.onclick = () => fileInput.click();
			actions.append(uploadBtn, fileInput);

			const libBtn = document.createElement("button");
			libBtn.type = "button";
			libBtn.textContent = "Biblioteca";
			libBtn.disabled = disabled;
			libBtn.title = "Elegir de tus assets ya subidos";
			libBtn.style.cssText = `padding:3px 7px;border-radius:4px;border:1px solid ${StudioTokens.colors.borderNormal};background:${StudioTokens.colors.surface2};color:${StudioTokens.colors.textSecondary};font-size:10px;cursor:${disabled ? "not-allowed" : "pointer"};`;
			actions.appendChild(libBtn);

			if (assetId) {
				const clearBtn = document.createElement("button");
				clearBtn.type = "button";
				clearBtn.textContent = "Quitar";
				clearBtn.disabled = disabled;
				clearBtn.style.cssText = `padding:3px 7px;border-radius:4px;border:1px solid ${StudioTokens.colors.danger}66;background:${StudioTokens.colors.dangerBg};color:${StudioTokens.colors.danger};font-size:10px;cursor:${disabled ? "not-allowed" : "pointer"};`;
				clearBtn.onclick = () => {
					store.setAssets({ [slotKey]: null });
					host.requestPanelRefresh();
				};
				actions.appendChild(clearBtn);
			}

			row.append(left, actions);

			// Inline library selector drawer
			const pickerWrap = document.createElement("div");
			pickerWrap.style.cssText = "display:none;flex-direction:column;gap:4px;padding:6px 8px;background:#0b0f17;border:1px solid #232c3d;border-radius:6px;";
			libBtn.onclick = async () => {
				if (pickerWrap.style.display === "flex") {
					pickerWrap.style.display = "none";
					return;
				}
				pickerWrap.style.display = "flex";
				pickerWrap.replaceChildren();
				const loading = document.createElement("span");
				loading.textContent = "Cargando tus assets…";
				loading.style.cssText = `font-size:10px;color:${StudioTokens.colors.textMuted};`;
				pickerWrap.appendChild(loading);
				try {
					const items: PlatformAsset[] = await listAssets("mine", assetKind);
					pickerWrap.replaceChildren();
					if (items.length === 0) {
						const empty = document.createElement("span");
						empty.textContent = `No tienes assets de tipo ${assetKind} todavía.`;
						empty.style.cssText = `font-size:10px;color:${StudioTokens.colors.textMuted};`;
						pickerWrap.appendChild(empty);
						return;
					}
					for (const item of items.slice(0, 12)) {
						const optBtn = document.createElement("button");
						optBtn.type = "button";
						optBtn.textContent = item.name;
						optBtn.style.cssText = `text-align:left;padding:4px 6px;border-radius:4px;border:1px solid ${StudioTokens.colors.borderSubtle};background:${StudioTokens.colors.surface2};color:${StudioTokens.colors.textPrimary};font-size:10.5px;cursor:pointer;`;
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
					errSpan.style.cssText = `font-size:10px;color:${StudioTokens.colors.danger};`;
					pickerWrap.appendChild(errSpan);
				}
			};

			const wrap = document.createElement("div");
			wrap.style.cssText = "display:flex;flex-direction:column;gap:4px;";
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
		progToggleLabel.style.cssText = `display:flex;align-items:center;gap:8px;font-size:11.5px;font-weight:600;color:${StudioTokens.colors.textPrimary};cursor:${disabled ? "not-allowed" : "pointer"};`;
		const progToggle = document.createElement("input");
		progToggle.type = "checkbox";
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
			modeSelect.style.cssText = inputCss();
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
			tplInput.style.cssText = inputCss();
			const commitTpl = createDebouncedCommit(160, () => {
				store.setProgressBinding({ labelTemplate: tplInput.value });
				host.requestPreviewRefresh();
			});
			tplInput.oninput = () => commitTpl.trigger();
			tplInput.onchange = () => commitTpl.flush();
			box.appendChild(createField("Etiqueta de progreso", tplInput, "Usa {percent} para el porcentaje y {stage} para la etapa."));

			const checksRow = document.createElement("div");
			checksRow.style.cssText = "display:flex;gap:14px;flex-wrap:wrap;";

			const pctLbl = document.createElement("label");
			pctLbl.style.cssText = `display:flex;align-items:center;gap:6px;font-size:11px;color:${StudioTokens.colors.textSecondary};cursor:${disabled ? "not-allowed" : "pointer"};`;
			const pctCb = document.createElement("input");
			pctCb.type = "checkbox";
			pctCb.checked = exp.progressBinding.showPercent !== false;
			pctCb.disabled = disabled;
			pctCb.onchange = () => {
				store.setProgressBinding({ showPercent: pctCb.checked });
				host.requestPreviewRefresh();
			};
			pctLbl.append(pctCb, document.createTextNode("Mostrar %"));

			const stageLbl = document.createElement("label");
			stageLbl.style.cssText = `display:flex;align-items:center;gap:6px;font-size:11px;color:${StudioTokens.colors.textSecondary};cursor:${disabled ? "not-allowed" : "pointer"};`;
			const stageCb = document.createElement("input");
			stageCb.type = "checkbox";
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
		durRow.style.cssText = "display:grid;grid-template-columns:1fr 84px;gap:8px;align-items:center;";
		const durSlider = document.createElement("input");
		durSlider.type = "range";
		durSlider.min = "0";
		durSlider.max = "8000";
		durSlider.step = "50";
		durSlider.value = String(Math.min(8000, exp.minDurationMs));
		durSlider.disabled = disabled;
		durSlider.style.cssText = "width:100%;cursor:pointer;";

		const durNumber = document.createElement("input");
		durNumber.type = "number";
		durNumber.min = "0";
		durNumber.max = String(SCREEN_EXPERIENCE_LIMITS.maxMinDurationMs);
		durNumber.step = "50";
		durNumber.value = String(exp.minDurationMs);
		durNumber.disabled = disabled;
		durNumber.style.cssText = `${inputCss()}text-align:right;font-family:${StudioTokens.typography.fontMono};`;

		const commitDur = (ms: number) => {
			const clamped = Math.max(0, Math.min(SCREEN_EXPERIENCE_LIMITS.maxMinDurationMs, Math.round(ms) || 0));
			durNumber.value = String(clamped);
			durSlider.value = String(Math.min(8000, clamped));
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

		root.appendChild(box);
	}

	return root;
}
