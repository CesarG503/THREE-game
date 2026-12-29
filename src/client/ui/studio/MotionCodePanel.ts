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
	details.classList.add("vp-card", "vp-motion-code");

	const summary = document.createElement("summary");
	summary.textContent = options.title ?? "Viper Motion · CSS y Anime.js";
	summary.classList.add("vp-motion-summary");
	details.appendChild(summary);

	const helpText = options.help ?? DEFAULT_HELP;
	if (helpText) {
		const help = document.createElement("p");
		help.textContent = helpText;
		help.classList.add("vp-motion-help");
		details.appendChild(help);
	}


	const css = document.createElement("textarea");
	css.setAttribute("aria-label", "CSS personalizado");
	css.value = initial.css || "";
	css.readOnly = readOnly;
	css.placeholder =
		options.context === "death"
			? '[data-element-id="death-title"] { color: #38bdf8 !important; }'
			: '[data-element-id="title"] { color: #38bdf8 !important; }';
	css.classList.add("vp-input", "vp-motion-css");
	details.appendChild(css);

	const json = document.createElement("textarea");
	json.setAttribute("aria-label", "Motion JSON");
	json.value = initial.composition ? JSON.stringify(initial.composition, null, 2) : "";
	json.readOnly = readOnly;
	json.placeholder = `{ "schemaVersion": 1, "name": "Mi composición", "compatibleTypes": ["${options.context}"], "durationMs": 1500, "layers": [], "timeline": [] }`;
	json.classList.add("vp-input", "vp-motion-json");
	details.appendChild(json);

	const status = document.createElement("p");
	status.setAttribute("role", "status");
	status.classList.add("vp-motion-result");
	details.appendChild(status);

	const row = document.createElement("div");
	row.classList.add("vp-motion-actions");

	const addButton = (label: string, action: () => void, disabled = false): HTMLButtonElement => {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.textContent = label;
		btn.disabled = disabled;
		btn.classList.add("vp-btn", "vp-btn--xs", "vp-btn--secondary");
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
		status.dataset.tone = errors.length ? "danger" : notes.length ? "warning" : "success";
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
				status.dataset.tone = "danger";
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
				status.dataset.tone = "danger";
			}
		},
		readOnly,
	);

	addButton("Exportar", () => {
		const payload = options.exportPayload ? options.exportPayload() : options.read().composition;
		if (!payload) {
			status.textContent = "No hay ninguna composición para exportar.";
			status.dataset.tone = "danger";
			return;
		}
		const checked = validateMotionJson(payload, { context: options.context });
		if (checked.errors.length) {
			status.textContent = checked.errors.join("\n");
			status.dataset.tone = "danger";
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
		status.dataset.tone = "textSecondary";
	});

	details.appendChild(row);
	return details;
}
