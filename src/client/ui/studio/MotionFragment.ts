import {
	MOTION_EFFECTS,
	validateMotionJson,
	type MotionComposition,
	type MotionEase,
	type MotionLayer,
	type MotionRuntimeContext,
	type MotionStagger,
	type MotionTrack,
	type MotionValue,
} from "./ViperMotion";

export interface LayerMotionFragment {
	capa: Omit<MotionLayer, "id">;
	animaciones: MotionTrack[];
}

export interface MergeLayerFragmentResult {
	composition?: MotionComposition;
	errors: string[];
}

const ROOT_KEYS = new Set(["capa", "animaciones"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * True when a track animates `layerId` and nothing else. Tracks shared with other layers (a `targets`
 * list with several ids, or a `group`) are not part of a layer's fragment: editing one layer's code
 * must never change or remove another layer's animation.
 */
export function isTrackForLayer(track: MotionTrack, layerId: string): boolean {
	if (track.group !== undefined) return false;
	if (Array.isArray(track.targets)) return track.target === undefined && track.targets.length === 1 && track.targets[0] === layerId;
	return track.target === layerId;
}

/** Extracts only the selected layer (without `id`) and its ordered animations. */
export function buildLayerFragment(comp: MotionComposition, layerId: string): LayerMotionFragment | null {
	const layer = (comp.layers || []).find((item) => item.id === layerId);
	if (!layer) return null;
	const clonedLayer = structuredClone(layer) as unknown as Record<string, unknown>;
	delete clonedLayer.id;
	const animaciones = (comp.timeline || [])
		.filter((track) => isTrackForLayer(track, layerId))
		.map((track) => structuredClone(track));
	return {
		capa: clonedLayer as Omit<MotionLayer, "id">,
		animaciones,
	};
}

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function translateValidationError(
	message: string,
	layerId: string,
	layerIndex: number,
	insertAt: number,
	insertedCount: number,
): string {
	const escapedId = escapeRegExp(layerId);
	const byIdPattern = new RegExp(`^layers\\.${escapedId}(?=[.:\\[\\s]|$)`);
	if (byIdPattern.test(message)) {
		return message.replace(byIdPattern, "capa");
	}
	const byIdxPattern = new RegExp(`^layers\\[${layerIndex}\\](?=[.:\\[\\s]|$)`);
	if (byIdxPattern.test(message)) {
		return message.replace(byIdxPattern, "capa");
	}
	const trackMatch = /^timeline\[(\d+)\](.*)$/.exec(message);
	if (trackMatch) {
		const idx = Number(trackMatch[1]);
		if (idx >= insertAt && idx < insertAt + insertedCount) {
			return `animaciones[${idx - insertAt}]${trackMatch[2]}`;
		}
	}
	return message;
}

/**
 * Merges a layer fragment into a deep clone of `comp`, validates the full composition,
 * and translates any validation error paths back to `capa.*` and `animaciones[k].*`.
 */
export function mergeLayerFragment(
	comp: MotionComposition,
	layerId: string,
	fragment: unknown,
	options?: { context?: MotionRuntimeContext },
): MergeLayerFragmentResult {
	const layerIndex = (comp.layers || []).findIndex((item) => item.id === layerId);
	if (layerIndex < 0) {
		return { errors: [`capa: no existe la capa «${layerId}» en la composición.`] };
	}

	if (!isPlainObject(fragment)) {
		return { errors: ["El fragmento debe ser un objeto JSON con «capa» y «animaciones»."] };
	}

	const errors: string[] = [];
	for (const key of Object.keys(fragment)) {
		if (FORBIDDEN_KEYS.has(key) || !ROOT_KEYS.has(key)) {
			errors.push(`${key}: clave desconocida en la raíz. Claves válidas: capa, animaciones.`);
		}
	}

	const originalLayer = comp.layers[layerIndex]!;
	const rawCapa = fragment.capa;
	let nextLayer: MotionLayer | null = null;
	if (!isPlainObject(rawCapa)) {
		errors.push("capa: debe ser un objeto con las propiedades de la capa.");
	} else {
		if (rawCapa.id !== undefined && rawCapa.id !== layerId) {
			errors.push(`capa.id: no se puede cambiar el identificador de la capa («${layerId}»).`);
		}
		if (rawCapa.type !== undefined && rawCapa.type !== originalLayer.type) {
			errors.push(`capa.type: no se puede cambiar el tipo de la capa («${originalLayer.type}» → «${String(rawCapa.type)}»).`);
		}
		const clonedCapa = structuredClone(rawCapa);
		nextLayer = {
			...clonedCapa,
			id: layerId,
			type: originalLayer.type,
		} as MotionLayer;
	}

	const rawAnims = fragment.animaciones;
	const normalizedTracks: MotionTrack[] = [];
	if (rawAnims !== undefined) {
		if (!Array.isArray(rawAnims)) {
			errors.push("animaciones: debe ser una lista de pistas.");
		} else {
			for (let i = 0; i < rawAnims.length; i++) {
				const item = rawAnims[i];
				if (!isPlainObject(item)) {
					errors.push(`animaciones[${i}]: cada animación debe ser un objeto.`);
					continue;
				}
				const clonedTrack = structuredClone(item) as unknown as MotionTrack;
				if (
					clonedTrack.target === undefined
					&& clonedTrack.targets === undefined
					&& clonedTrack.group === undefined
				) {
					clonedTrack.target = layerId;
				}
				// The fragment belongs to this layer only: no tracks aimed at other layers or groups.
				if (!isTrackForLayer(clonedTrack, layerId)) {
					errors.push(`animaciones[${i}]: en el código de una capa, cada animación solo puede animar esta capa. Las animaciones de grupo o de varias capas se editan desde su pista.`);
					continue;
				}
				normalizedTracks.push(clonedTrack);
			}
		}
	}

	if (errors.length > 0 || !nextLayer) {
		return { errors };
	}

	const clonedComp = structuredClone(comp);
	clonedComp.layers[layerIndex] = nextLayer;

	const prevTimeline = clonedComp.timeline || [];
	let firstRemovedIndex = -1;
	const remainingTimeline: MotionTrack[] = [];
	for (let i = 0; i < prevTimeline.length; i++) {
		const track = prevTimeline[i]!;
		if (isTrackForLayer(track, layerId)) {
			if (firstRemovedIndex < 0) firstRemovedIndex = i;
		} else {
			remainingTimeline.push(track);
		}
	}

	const insertAt = firstRemovedIndex >= 0 ? firstRemovedIndex : remainingTimeline.length;
	remainingTimeline.splice(insertAt, 0, ...normalizedTracks);
	clonedComp.timeline = remainingTimeline;

	const validation = validateMotionJson(clonedComp, options?.context ? { context: options.context } : {});
	if (!validation.composition || validation.errors.length > 0) {
		const translated = (validation.errors.length > 0
			? validation.errors
			: ["La composición resultante no cumple el contrato de Viper Motion."])
			.map((err) => translateValidationError(err, layerId, layerIndex, insertAt, normalizedTracks.length));
		return { errors: translated };
	}

	return {
		composition: clonedComp,
		errors: [],
	};
}

const ANIME_HEADER = "// Equivalente en Anime.js · solo lectura, no se ejecuta";

function formatAnimeTarget(comp: MotionComposition, track: MotionTrack): string {
	const segmentSuffix = track.segments === "chars"
		? " .vm-char"
		: track.segments === "words"
			? " .vm-word"
			: track.segments === "lines"
				? " .vm-line"
				: "";
	const shapeSuffix = track.shapes === "*"
		? " [data-shape-id]"
		: Array.isArray(track.shapes) && track.shapes.length > 0
			? track.shapes.map((id) => ` [data-shape-id="${id}"]`).join(", ")
			: "";

	if (track.target) {
		if (Array.isArray(track.shapes) && track.shapes.length > 1) {
			return JSON.stringify(track.shapes.map((id) => `[data-element-id="${track.target}"] [data-shape-id="${id}"]`).join(", "));
		}
		return JSON.stringify(`[data-element-id="${track.target}"]${segmentSuffix}${shapeSuffix}`);
	}
	if (Array.isArray(track.targets) && track.targets.length > 0) {
		const sel = track.targets.map((id) => `[data-element-id="${id}"]${segmentSuffix}`).join(", ");
		return JSON.stringify(sel);
	}
	if (track.group) {
		const ids = (comp.layers || []).filter((l) => l.group === track.group).map((l) => l.id);
		if (ids.length > 0) {
			return JSON.stringify(ids.map((id) => `[data-element-id="${id}"]${segmentSuffix}`).join(", "));
		}
		return JSON.stringify(`[data-group="${track.group}"]${segmentSuffix}`);
	}
	return "capa";
}

function formatAnimeValue(value: MotionValue): string {
	if (typeof value === "number") return String(value);
	if (typeof value === "string") return JSON.stringify(value);
	if (isPlainObject(value) && Array.isArray(value.spread)) {
		const [min, max] = value.spread;
		return `utils.random(${min}, ${max})`;
	}
	return JSON.stringify(value);
}

function formatAnimeEase(ease: MotionEase): string {
	if (typeof ease === "string") return `'${ease}'`;
	if (isPlainObject(ease)) {
		const obj = ease as Record<string, unknown>;
		if (obj.name === "spring") {
			const parts: string[] = [];
			if (typeof obj.bounce === "number") parts.push(`bounce: ${obj.bounce}`);
			if (typeof obj.duration === "number") parts.push(`duration: ${obj.duration}`);
			return `spring({ ${parts.join(", ")} })`;
		}
		if (obj.name === "cubicBezier") {
			if (Array.isArray(obj.points)) {
				return `cubicBezier(${obj.points.join(", ")})`;
			}
			if (
				typeof obj.x1 === "number"
				&& typeof obj.y1 === "number"
				&& typeof obj.x2 === "number"
				&& typeof obj.y2 === "number"
			) {
				return `cubicBezier(${obj.x1}, ${obj.y1}, ${obj.x2}, ${obj.y2})`;
			}
		}
		if (obj.name === "steps") {
			const count = typeof obj.count === "number" ? obj.count : typeof obj.steps === "number" ? obj.steps : null;
			if (count !== null) return `steps(${count})`;
		}
	}
	return JSON.stringify(ease);
}

function resolveAtMs(comp: MotionComposition, at: MotionTrack["at"]): number {
	if (typeof at === "number" && Number.isFinite(at)) return at;
	if (isPlainObject(at) && typeof at.label === "string") {
		const base = comp.labels?.[at.label] ?? 0;
		const offset = typeof at.offset === "number" && Number.isFinite(at.offset) ? at.offset : 0;
		return base + offset;
	}
	return 0;
}

function formatAnimeStagger(stagger: MotionStagger, baseDelay: number): string {
	const each = typeof stagger.each === "number" ? stagger.each : 0;
	const opts: string[] = [];
	const start = (typeof stagger.start === "number" ? stagger.start : 0) + baseDelay;
	if (start !== 0) opts.push(`start: ${start}`);
	if (stagger.from !== undefined && stagger.from !== "first") {
		opts.push(`from: ${typeof stagger.from === "number" ? stagger.from : `'${stagger.from}'`}`);
	}
	if (stagger.reversed) opts.push("reversed: true");
	if (stagger.axis) opts.push(`axis: '${stagger.axis}'`);
	if (stagger.grid) opts.push(`grid: ${JSON.stringify(stagger.grid)}`);
	if (stagger.ease) opts.push(`ease: '${stagger.ease}'`);
	return opts.length > 0 ? `stagger(${each}, { ${opts.join(", ")} })` : `stagger(${each})`;
}

function formatSingleAnimeCall(comp: MotionComposition, track: MotionTrack): string {
	const target = formatAnimeTarget(comp, track);
	const entries: string[] = [];

	if (isPlainObject(track.properties)) {
		for (const [prop, rawVal] of Object.entries(track.properties)) {
			if (Array.isArray(rawVal)) {
				const times = track.keyframeTimes?.[prop];
				const eases = track.segmentEases?.[prop];
				if (times?.length === rawVal.length) {
					entries.push(`${prop}: [${rawVal.map((item, index) => `{ to: ${formatAnimeValue(item as MotionValue)}, duration: ${index === 0 ? 0 : times[index]! - times[index - 1]!}${index > 0 && eases?.[index - 1] ? `, ease: ${formatAnimeEase(eases[index - 1]!)}` : ""} }`).join(", ")}]`);
				} else entries.push(`${prop}: [${rawVal.map((item) => formatAnimeValue(item as MotionValue)).join(", ")}]`);
			} else if (isPlainObject(rawVal) && "to" in rawVal && typeof rawVal.to === "string") {
				entries.push(`${prop}: svg.morphTo(${JSON.stringify(`[data-shape-id="${rawVal.to}"]`)})`);
			} else if (isPlainObject(rawVal) && "shape" in rawVal && typeof rawVal.shape === "string") {
				entries.push(`${prop}: svg.createMotionPath(${JSON.stringify(`[data-shape-id="${rawVal.shape}"]`)})`);
			} else {
				entries.push(`${prop}: ${JSON.stringify(rawVal)}`);
			}
		}
	}

	if (typeof track.duration === "number") {
		entries.push(`duration: ${track.duration}`);
	}

	const baseDelay = resolveAtMs(comp, track.at);
	if (track.stagger && isPlainObject(track.stagger)) {
		entries.push(`delay: ${formatAnimeStagger(track.stagger, baseDelay)}`);
	} else if (baseDelay > 0) {
		entries.push(`delay: ${baseDelay}`);
	}

	if (track.ease !== undefined) {
		entries.push(`ease: ${formatAnimeEase(track.ease)}`);
	}

	if (track.phase === "ambient" && track.loop === undefined) {
		entries.push("loop: true");
	} else if (typeof track.loop === "number") {
		entries.push(`loop: ${track.loop === 0 ? "true" : track.loop}`);
	}

	if (track.alternate) {
		entries.push("alternate: true");
	}

	return `animate(${target}, {\n  ${entries.join(",\n  ")}\n});`;
}

function formatTrackBody(comp: MotionComposition, track: MotionTrack): string {
	const lines: string[] = [];
	if (track.effect && MOTION_EFFECTS[track.effect]) {
		const spec = MOTION_EFFECTS[track.effect]!;
		const resolvedOpts: Record<string, unknown> = {};
		const summaryParts: string[] = [];
		for (const [optKey, optSpec] of Object.entries(spec.options)) {
			const val = track.options && track.options[optKey] !== undefined ? track.options[optKey] : optSpec.default;
			resolvedOpts[optKey] = val;
			const shortLabel = optSpec.label.replace(/\s*\([^)]*\)\s*/g, "").trim().toLowerCase();
			summaryParts.push(`${shortLabel} ${String(val)}`);
		}
		lines.push(`// efecto «${spec.label}»${summaryParts.length > 0 ? ` (${summaryParts.join(", ")})` : ""}`);
		const base: Omit<MotionTrack, "properties" | "effect" | "options"> = { ...track };
		delete (base as Record<string, unknown>).properties;
		delete (base as Record<string, unknown>).effect;
		delete (base as Record<string, unknown>).options;
		const expanded = spec.expand(base, resolvedOpts);
		for (const expandedTrack of expanded) {
			lines.push(formatSingleAnimeCall(comp, expandedTrack));
		}
		return lines.join("\n");
	}
	return formatSingleAnimeCall(comp, track);
}

/** Returns a read-only educational Anime.js snippet equivalent to `track`. */
export function animeEquivalent(comp: MotionComposition, track: MotionTrack): string {
	return `${ANIME_HEADER}\n\n${formatTrackBody(comp, track)}`;
}

/** Returns a read-only educational Anime.js snippet for all tracks targeting `layerId`. */
export function animeEquivalentForLayer(comp: MotionComposition, layerId: string): string {
	const tracks = (comp.timeline || []).filter((track) => isTrackForLayer(track, layerId));
	if (tracks.length === 0) {
		return `${ANIME_HEADER}\n\n// Esta capa aún no tiene animaciones.`;
	}
	const blocks = tracks.map((track) => formatTrackBody(comp, track));
	return `${ANIME_HEADER}\n\n${blocks.join("\n\n")}`;
}

const JSON_TOKEN_REGEX = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

/** Highlights JSON text inside `pre` using DOM nodes and `textContent` only (never `innerHTML`). */
export function highlightJsonInto(pre: HTMLElement, text: string): void {
	const doc = pre.ownerDocument;
	const fragment = doc.createDocumentFragment();
	let lastIndex = 0;

	JSON_TOKEN_REGEX.lastIndex = 0;
	let match: RegExpExecArray | null;
	while ((match = JSON_TOKEN_REGEX.exec(text)) !== null) {
		if (match.index > lastIndex) {
			fragment.appendChild(doc.createTextNode(text.slice(lastIndex, match.index)));
		}

		const [full, strToken, colonSuffix, boolOrNull] = match;
		if (strToken !== undefined && colonSuffix !== undefined) {
			const keySpan = doc.createElement("span");
			keySpan.className = "vm-json-key";
			keySpan.style.color = "#7dd3fc";
			keySpan.textContent = strToken;
			fragment.appendChild(keySpan);
			fragment.appendChild(doc.createTextNode(colonSuffix));
		} else if (strToken !== undefined) {
			const strSpan = doc.createElement("span");
			strSpan.className = "vm-json-string";
			strSpan.style.color = "#86efac";
			strSpan.textContent = strToken;
			fragment.appendChild(strSpan);
		} else if (boolOrNull !== undefined) {
			const boolSpan = doc.createElement("span");
			boolSpan.className = "vm-json-boolean";
			boolSpan.style.color = "#c4b5fd";
			boolSpan.textContent = boolOrNull;
			fragment.appendChild(boolSpan);
		} else {
			const numSpan = doc.createElement("span");
			numSpan.className = "vm-json-number";
			numSpan.style.color = "#fcd34d";
			numSpan.textContent = full;
			fragment.appendChild(numSpan);
		}

		lastIndex = match.index + full.length;
	}

	if (lastIndex < text.length) {
		fragment.appendChild(doc.createTextNode(text.slice(lastIndex)));
	}
	if (text.endsWith("\n")) {
		fragment.appendChild(doc.createTextNode(" "));
	}

	pre.replaceChildren(fragment);
}
