export interface StudioAIContextInput {
	context: "death" | "loading" | "transition" | "hud";
	advanced: boolean;
	workspace: string;
	panels: { left: boolean; right: boolean; timeline: boolean; leftTab: string };
	playback: { playing: boolean; timeMs: number; durationMs: number | null };
	unsavedChanges: boolean;
	selection: string[];
	selectedTrackIndex: number | null;
	composition: unknown | null;
	validationErrors: string[];
	commands: Array<{ id: string; title: string; available: boolean; reason?: string | null }>;
}

const MAX_OUTPUT_CHARS = 12_000;
const MAX_STRING_CHARS = 2_000;
const MAX_LAYER_ROWS = 60;
const MAX_TRACK_ROWS = 80;
const MAX_UNAVAILABLE_COMMANDS = 10;

const SENSITIVE_KEY_RE = /token|password|secret|auth|cookie|apikey|credential/i;

const CONTEXT_LABELS: Record<StudioAIContextInput["context"], string> = {
	death: "Muerte",
	loading: "Carga",
	transition: "Transición",
	hud: "HUD en partida",
};

const OMITTED_COMPOSITION_NOTE = "(omitida por tamaño: usa «Copiar composición (Motion JSON)»)";

function clipString(value: string, maxLen = MAX_STRING_CHARS): string {
	if (value.length <= maxLen) return value;
	return `${value.slice(0, maxLen - 1)}…`;
}

function sanitizeCompositionValue(value: unknown, stack: WeakSet<object>): unknown {
	if (value === null || value === undefined) return value;
	if (typeof value === "string") return clipString(value);
	if (typeof value === "number" || typeof value === "boolean") return value;
	if (typeof value !== "object") return undefined;

	if (stack.has(value)) return "[circular]";
	stack.add(value);
	try {
		if (Array.isArray(value)) {
			return value.map((item) => sanitizeCompositionValue(item, stack));
		}
		const clean: Record<string, unknown> = {};
		for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
			if (SENSITIVE_KEY_RE.test(key)) continue;
			const sanitized = sanitizeCompositionValue(val, stack);
			if (sanitized !== undefined) {
				clean[key] = sanitized;
			}
		}
		return clean;
	} finally {
		stack.delete(value);
	}
}

function escapeCell(value: unknown, maxLen = 80): string {
	if (value === null || value === undefined) return "-";
	const raw = String(value).replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim();
	if (!raw) return "-";
	return clipString(raw, maxLen);
}

function formatNumber(value: unknown): string {
	if (typeof value !== "number" || !Number.isFinite(value)) return "-";
	return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

function getLayerName(layer: Record<string, unknown>): string {
	if (typeof layer.name === "string" && layer.name.trim()) return layer.name.trim();
	const editable = layer.editable;
	if (editable && typeof editable === "object" && !Array.isArray(editable)) {
		const label = (editable as Record<string, unknown>).label;
		if (typeof label === "string" && label.trim()) return label.trim();
	}
	if (typeof layer.content === "string" && layer.content.trim()) return layer.content.trim();
	return "";
}

function formatTrackTarget(track: Record<string, unknown>): string {
	if (typeof track.target === "string" && track.target) return track.target;
	if (Array.isArray(track.targets) && track.targets.length > 0) {
		return track.targets.map((t) => String(t)).join(", ");
	}
	if (typeof track.group === "string" && track.group) return `group:${track.group}`;
	return "-";
}

function formatTrackAt(at: unknown): string {
	if (typeof at === "number" && Number.isFinite(at)) return `${at}ms`;
	if (at && typeof at === "object" && !Array.isArray(at)) {
		const rec = at as Record<string, unknown>;
		const label = typeof rec.label === "string" ? rec.label : "?";
		const offset = typeof rec.offset === "number" && Number.isFinite(rec.offset) ? rec.offset : 0;
		if (offset === 0) return label;
		return `${label}${offset > 0 ? `+${offset}` : offset}ms`;
	}
	return "-";
}

function formatTrackPropsOrEffect(track: Record<string, unknown>): string {
	const parts: string[] = [];
	if (typeof track.effect === "string" && track.effect.trim()) {
		parts.push(`efecto: ${track.effect.trim()}`);
	}
	if (track.properties && typeof track.properties === "object" && !Array.isArray(track.properties)) {
		const propKeys = Object.keys(track.properties as Record<string, unknown>);
		if (propKeys.length > 0) {
			parts.push(propKeys.join(", "));
		}
	}
	return parts.length > 0 ? parts.join(" · ") : "-";
}

function formatSeconds(ms: number): string {
	const safeMs = typeof ms === "number" && Number.isFinite(ms) ? Math.max(0, ms) : 0;
	return `${(safeMs / 1000).toFixed(1)}s`;
}

export function buildStudioAIContext(input: StudioAIContextInput): string {
	const sanitizedComposition =
		input.composition !== null && input.composition !== undefined
			? sanitizeCompositionValue(input.composition, new WeakSet())
			: null;

	const compObj =
		sanitizedComposition && typeof sanitizedComposition === "object" && !Array.isArray(sanitizedComposition)
			? (sanitizedComposition as Record<string, unknown>)
			: null;

	const rawLayers = Array.isArray(compObj?.layers)
		? compObj.layers.filter((l): l is Record<string, unknown> => Boolean(l) && typeof l === "object" && !Array.isArray(l))
		: [];

	const rawTracks = Array.isArray(compObj?.timeline)
		? compObj.timeline.filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === "object" && !Array.isArray(t))
		: [];

	const layersById = new Map<string, Record<string, unknown>>();
	for (const layer of rawLayers) {
		if (typeof layer.id === "string" && layer.id) {
			layersById.set(layer.id, layer);
		}
	}

	const sections: string[] = [];

	// 1. Cabecera fija
	sections.push(
		"# Contexto de Viper Motion Studio\n" +
		"La especificación del formato está en `VIPER_MOTION_SPEC.md` y la guía de uso en `VIPER_MOTION_AI_GUIDE.md`.",
	);

	// 2. Pantalla
	const contextLabel = CONTEXT_LABELS[input.context] ?? input.context;
	const modeLabel = input.advanced ? "avanzado" : "simple";
	const visiblePanels: string[] = [];
	if (input.panels.left) visiblePanels.push("izquierdo");
	if (input.panels.right) visiblePanels.push("inspector");
	if (input.panels.timeline) visiblePanels.push("línea de tiempo");
	const panelsSummary = visiblePanels.length > 0 ? visiblePanels.join(", ") : "ninguno";
	const playbackState = input.playback.playing ? "reproduciendo" : "pausado";
	const playbackTime =
		input.playback.durationMs !== null && Number.isFinite(input.playback.durationMs)
			? `${formatSeconds(input.playback.timeMs)} / ${formatSeconds(input.playback.durationMs)}`
			: formatSeconds(input.playback.timeMs);

	sections.push(
		"## Pantalla\n" +
		`- Tipo: ${contextLabel} (\`context: ${input.context}\`)\n` +
		`- Modo: ${modeLabel}\n` +
		`- Espacio de trabajo: ${clipString(String(input.workspace || "design"), 64)}\n` +
		`- Paneles visibles: ${panelsSummary} (pestaña izquierda: ${clipString(String(input.panels.leftTab || "home"), 64)})\n` +
		`- Reproducción: ${playbackState} (${playbackTime})\n` +
		`- Cambios sin guardar: ${input.unsavedChanges ? "sí" : "no"}`,
	);

	// 3. Selección
	const selectionLines: string[] = [];
	if (input.selection.length === 0) {
		selectionLines.push("- Ninguna capa seleccionada.");
	} else {
		for (const id of input.selection) {
			const layer = layersById.get(id);
			const type = layer && typeof layer.type === "string" ? layer.type : "desconocido";
			const name = layer ? getLayerName(layer) : "";
			selectionLines.push(
				`- \`${escapeCell(id, 80)}\` · tipo: ${escapeCell(type, 40)}${name ? ` · nombre: ${escapeCell(name, 80)}` : ""}`,
			);
		}
	}
	if (input.selectedTrackIndex !== null && Number.isFinite(input.selectedTrackIndex)) {
		selectionLines.push(`- Pista seleccionada: #${input.selectedTrackIndex}`);
	}
	sections.push(`## Selección\n${selectionLines.join("\n")}`);

	// 4. Capas
	if (rawLayers.length === 0) {
		sections.push("## Capas\n(sin capas)");
	} else {
		const layerRows = rawLayers.slice(0, MAX_LAYER_ROWS).map((layer) => {
			const id = escapeCell(layer.id, 60);
			const type = escapeCell(layer.type, 32);
			const name = escapeCell(getLayerName(layer), 60);
			const x = formatNumber(layer.x);
			const y = formatNumber(layer.y);
			const width = formatNumber(layer.width);
			const height = formatNumber(layer.height);
			const group = escapeCell(layer.group, 40);
			return `| ${id} | ${type} | ${name} | ${x} | ${y} | ${width} | ${height} | ${group} |`;
		});
		let layersBlock =
			"## Capas\n" +
			"| id | tipo | nombre | x | y | ancho | alto | grupo |\n" +
			"| --- | --- | --- | --- | --- | --- | --- | --- |\n" +
			layerRows.join("\n");
		if (rawLayers.length > MAX_LAYER_ROWS) {
			layersBlock += `\n… y ${rawLayers.length - MAX_LAYER_ROWS} más`;
		}
		sections.push(layersBlock);
	}

	// 5. Pistas
	if (rawTracks.length === 0) {
		sections.push("## Pistas\n(sin pistas)");
	} else {
		const trackRows = rawTracks.slice(0, MAX_TRACK_ROWS).map((track, index) => {
			const target = escapeCell(formatTrackTarget(track), 60);
			const phase = escapeCell(track.phase ?? "enter", 24);
			const at = escapeCell(formatTrackAt(track.at), 32);
			const duration =
				typeof track.duration === "number" && Number.isFinite(track.duration)
					? `${track.duration}ms`
					: "-";
			const details = escapeCell(formatTrackPropsOrEffect(track), 80);
			return `| ${index} | ${target} | ${phase} | ${at} | ${duration} | ${details} |`;
		});
		let tracksBlock =
			"## Pistas\n" +
			"| índice | target / targets / group | fase | at | duración | propiedades / efecto |\n" +
			"| --- | --- | --- | --- | --- | --- |\n" +
			trackRows.join("\n");
		if (rawTracks.length > MAX_TRACK_ROWS) {
			tracksBlock += `\n… y ${rawTracks.length - MAX_TRACK_ROWS} más`;
		}
		sections.push(tracksBlock);
	}

	// 6. Validación
	if (input.validationErrors.length === 0) {
		sections.push("## Validación\nSin errores");
	} else {
		const errLines = input.validationErrors.map((err) => `- ${clipString(String(err), 300)}`);
		sections.push(`## Validación\n${errLines.join("\n")}`);
	}

	// 7. Comandos disponibles
	const availableCmds = input.commands.filter((c) => c.available);
	const unavailableCmds = input.commands.filter((c) => !c.available);
	const availableLine =
		availableCmds.length > 0
			? availableCmds.map((c) => `${c.id} (${c.title})`).join(" · ")
			: "(ninguno)";
	const cmdLines = [availableLine];
	if (unavailableCmds.length > 0) {
		const shown = unavailableCmds.slice(0, MAX_UNAVAILABLE_COMMANDS);
		cmdLines.push("No disponibles:");
		for (const cmd of shown) {
			const reason = cmd.reason ? clipString(cmd.reason, 160) : "no disponible";
			cmdLines.push(`- ${cmd.id} (${cmd.title}): ${reason}`);
		}
		if (unavailableCmds.length > MAX_UNAVAILABLE_COMMANDS) {
			cmdLines.push(`… y ${unavailableCmds.length - MAX_UNAVAILABLE_COMMANDS} más`);
		}
	}
	sections.push(`## Comandos disponibles\n${cmdLines.join("\n")}`);

	// 8. Composición completa
	const baseText = sections.join("\n\n");
	let fullOutput: string;
	if (sanitizedComposition === null) {
		fullOutput = `${baseText}\n\n## Composición completa\n(ninguna composición activa)`;
	} else {
		const serialized = JSON.stringify(sanitizedComposition, null, 1);
		const withJson = `${baseText}\n\n## Composición completa\n\`\`\`json\n${serialized}\n\`\`\``;
		if (withJson.length <= MAX_OUTPUT_CHARS) {
			fullOutput = withJson;
		} else {
			fullOutput = `${baseText}\n\n## Composición completa\n${OMITTED_COMPOSITION_NOTE}`;
		}
	}

	if (fullOutput.length > MAX_OUTPUT_CHARS) {
		return `${fullOutput.slice(0, MAX_OUTPUT_CHARS - 1)}…`;
	}
	return fullOutput;
}
