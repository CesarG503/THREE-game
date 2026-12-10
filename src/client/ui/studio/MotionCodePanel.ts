import { StudioTokens } from "./StudioTokens";
import {
	validateMotionCss,
	validateMotionJson,
	type MotionComposition,
	type MotionRuntimeContext,
} from "./ViperMotion";

export interface MotionCodePanelOptions {
	context: MotionRuntimeContext;
	title?: string;
	help?: string;
	readOnly?: boolean;
	allowCssWithoutComposition?: boolean;
	open?: boolean;
	read(): { css: string; composition?: MotionComposition };
	apply(composition: MotionComposition | undefined, css: string): string[] | void;
	exportPayload?(): unknown;
	exportFileName?: string;
}

const VALID_MESSAGE_BY_CONTEXT: Record<MotionRuntimeContext, string> = {
	death: "Válido para pantalla de muerte.",
	loading: "Válido para pantalla de carga.",
	transition: "Válido para transición.",
};

const DEFAULT_HELP =
	'Opcional. Usa [data-element-id="id"] para CSS y pistas JSON para animar capas. El código se valida antes de aplicarse.';

export function renderMotionCodePanel(options: MotionCodePanelOptions): HTMLElement {
	const readOnly = options.readOnly === true;
	const allowCssWithoutComposition = options.allowCssWithoutComposition === true;
	const initial = options.read();

	const details = document.createElement("details");
	if (options.open) details.open = true;
	details.style.cssText = `border:1px solid ${StudioTokens.colors.borderNormal};border-radius:${StudioTokens.radii.md};padding:9px;background:${StudioTokens.colors.surface2};`;

	const summary = document.createElement("summary");
	summary.textContent = options.title ?? "Viper Motion · CSS y Anime.js";
	summary.style.cssText = `cursor:pointer;color:${StudioTokens.colors.accent};font-weight:${StudioTokens.typography.weightBold};font-size:${StudioTokens.typography.sizeMd};`;
	details.appendChild(summary);

	const helpText = options.help ?? DEFAULT_HELP;
	if (helpText) {
		const help = document.createElement("p");
		help.textContent = helpText;
		help.style.cssText = `font-size:${StudioTokens.typography.sizeSm};color:${StudioTokens.colors.textSecondary};line-height:1.5;margin:8px 0;`;
		details.appendChild(help);
	}

	const textareaBaseCss = `width:100%;box-sizing:border-box;background:${StudioTokens.colors.surfaceBase};color:${StudioTokens.colors.textPrimary};font:11px/1.5 ${StudioTokens.typography.fontMono};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:${StudioTokens.radii.sm};padding:6px 8px;resize:vertical;`;

	const css = document.createElement("textarea");
	css.setAttribute("aria-label", "CSS personalizado");
	css.value = initial.css || "";
	css.readOnly = readOnly;
	css.placeholder =
		options.context === "death"
			? '[data-element-id="death-title"] { color: #38bdf8 !important; }'
			: '[data-element-id="title"] { color: #38bdf8 !important; }';
	css.style.cssText = `${textareaBaseCss}height:130px;margin-bottom:6px;`;
	details.appendChild(css);

	const json = document.createElement("textarea");
	json.setAttribute("aria-label", "Motion JSON");
	json.value = initial.composition ? JSON.stringify(initial.composition, null, 2) : "";
	json.readOnly = readOnly;
	json.placeholder = `{ "schemaVersion": 1, "name": "Mi composición", "compatibleTypes": ["${options.context}"], "durationMs": 1500, "layers": [], "timeline": [] }`;
	json.style.cssText = `${textareaBaseCss}height:170px;`;
	details.appendChild(json);

	const status = document.createElement("p");
	status.setAttribute("role", "status");
	status.style.cssText = `font-size:${StudioTokens.typography.sizeSm};white-space:pre-wrap;color:${StudioTokens.colors.textSecondary};margin:6px 0;`;
	details.appendChild(status);

	const row = document.createElement("div");
	row.style.cssText = "display:flex;flex-wrap:wrap;gap:5px;";

	const addButton = (label: string, action: () => void, disabled = false): HTMLButtonElement => {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.textContent = label;
		btn.disabled = disabled;
		btn.style.cssText = `background:${StudioTokens.colors.surface3};color:${disabled ? StudioTokens.colors.textDisabled : StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderStrong};border-radius:${StudioTokens.radii.sm};padding:5px 8px;cursor:${disabled ? "not-allowed" : "pointer"};font-size:${StudioTokens.typography.sizeSm};opacity:${disabled ? "0.6" : "1"};`;
		btn.onclick = action;
		row.appendChild(btn);
		return btn;
	};

	const check = (): { errors: string[]; composition?: MotionComposition } => {
		const errors = [...validateMotionCss(css.value).errors];
		const parsed = json.value.trim()
			? validateMotionJson(json.value, { context: options.context })
			: { errors: [] as string[], composition: undefined };
		errors.push(...parsed.errors);
		// Legacy compositions play adapted (see adaptLegacyMotionComposition); the creator is told what changed.
		const notes = "notes" in parsed && Array.isArray(parsed.notes) ? parsed.notes : [];
		status.textContent = errors.length ? errors.join("\n") : [VALID_MESSAGE_BY_CONTEXT[options.context], ...notes].join("\n");
		status.style.color = errors.length ? StudioTokens.colors.danger : notes.length ? StudioTokens.colors.warning : StudioTokens.colors.success;
		return { errors, composition: parsed.composition };
	};

	addButton("Validar", () => {
		check();
	});

	addButton(
		"Aplicar",
		() => {
			if (readOnly) return;
			const { errors, composition } = check();
			if (errors.length) return;
			if (!composition && !allowCssWithoutComposition && css.value.trim()) {
				status.textContent = "El CSS necesita una composición.";
				status.style.color = StudioTokens.colors.danger;
				return;
			}
			if (composition) {
				// A pasted composition can carry its own css: keep it when the CSS field is empty, and show it there.
				if (!css.value.trim() && typeof composition.css === "string" && composition.css.trim()) {
					css.value = composition.css;
				} else {
					composition.css = css.value;
				}
			}
			const extraErrors = options.apply(composition, css.value);
			if (Array.isArray(extraErrors) && extraErrors.length > 0) {
				status.textContent = extraErrors.join("\n");
				status.style.color = StudioTokens.colors.danger;
			}
		},
		readOnly,
	);

	addButton("Exportar", () => {
		const payload = options.exportPayload ? options.exportPayload() : options.read().composition;
		if (!payload) {
			status.textContent = "No hay ninguna composición para exportar.";
			status.style.color = StudioTokens.colors.danger;
			return;
		}
		const checked = validateMotionJson(payload, { context: options.context });
		if (checked.errors.length) {
			status.textContent = checked.errors.join("\n");
			status.style.color = StudioTokens.colors.danger;
			return;
		}
		const a = document.createElement("a");
		a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
		a.download = options.exportFileName ?? "viper-motion.json";
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	});

	const fileInput = document.createElement("input");
	fileInput.type = "file";
	fileInput.accept = ".json,.css,application/json,text/css";
	fileInput.disabled = readOnly;
	fileInput.style.display = "none";
	fileInput.onchange = async () => {
		const file = fileInput.files?.[0];
		fileInput.value = "";
		if (!file || readOnly) return;
		const source = await file.text();
		if (file.name.toLowerCase().endsWith(".css")) {
			css.value = source;
		} else {
			json.value = source;
			const parsed = validateMotionJson(source, { context: options.context });
			if (parsed.composition?.css) css.value = parsed.composition.css;
		}
		check();
	};
	details.appendChild(fileInput);

	addButton(
		"Importar",
		() => {
			if (!readOnly) fileInput.click();
		},
		readOnly,
	);

	addButton("Restaurar", () => {
		const current = options.read();
		css.value = current.css || "";
		json.value = current.composition ? JSON.stringify(current.composition, null, 2) : "";
		status.textContent = "Última versión aplicada restaurada.";
		status.style.color = StudioTokens.colors.textSecondary;
	});

	details.appendChild(row);
	return details;
}
