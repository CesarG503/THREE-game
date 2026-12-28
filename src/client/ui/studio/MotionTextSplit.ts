import { splitText, type TextSplitter } from "animejs/text";
import {
	MOTION_LIMITS,
	SPLIT_LAYER_TYPES,
	type MotionComposition,
	type MotionLayer,
} from "../../../../server/shared/viperMotionContract.ts";

export type MotionSegmentKind = "chars" | "words" | "lines";

export interface MotionSegmentIndex {
	/** Segmentos de esas capas, en orden de capa y luego de lectura. Una capa sin split devuelve su propio nodo (variante ligera). */
	segments(layerIds: string[], kind: MotionSegmentKind): HTMLElement[];
	/** Total real de segmentos creados. */
	readonly count: number;
	/** Revierte una capa dividida (no-op si no estaba dividida). */
	revertLayer(layerId: string): void;
	/** Vuelve a dividir una capa tras actualizar su texto (no-op si no lleva split). */
	resplit(layerId: string): void;
	/**
	 * Writes new text into the existing segments when it has the same shape (same words, same letters per word for chars),
	 * so a live value such as {percent} changes without restarting the layer's animation. False: resplit instead.
	 */
	updateInPlace(layerId: string, nextText: string): boolean;
	revert(): void;
}

const graphemes = (text: string): string[] => {
	const Seg = (Intl as unknown as { Segmenter?: new (l: string[], o: { granularity: string }) => { segment(t: string): Iterable<{ segment: string }> } }).Segmenter;
	return Seg ? Array.from(new Seg([], { granularity: "grapheme" }).segment(text), (s) => s.segment) : Array.from(text);
};
/** Whitespace-separated words: the shape check compares this against the splitter's own words before trusting it. */
const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean);

type CloneSide = "top" | "bottom" | "left" | "right";

interface SplitLayerEntry {
	by: MotionSegmentKind;
	node: HTMLElement;
	splitter: TextSplitter;
	segmentCount: number;
	savedHtml?: string;
	prevDisplay?: string;
	prevAlignContent?: string;
}

const AVAILABLE_KINDS: Record<MotionSegmentKind, readonly MotionSegmentKind[]> = {
	chars: ["chars", "words"],
	words: ["words"],
	lines: ["lines", "words"],
};

const CLONE_SIDES: ReadonlySet<string> = new Set(["top", "bottom", "left", "right"]);

/**
 * Explicit line breaks typed by the creator ("\n") become <br> before splitting: Anime.js keeps a <br> as a
 * break between words and characters and starts a new .vm-line after it, while a bare "\n" collapses to a space.
 * Built with DOM nodes only, never HTML strings.
 */
export function keepExplicitLineBreaks(node: HTMLElement): void {
	const text = node.textContent ?? "";
	if (!text.includes("\n")) return;
	const parts = text.split("\n");
	node.replaceChildren();
	parts.forEach((part, index) => {
		if (index > 0) node.appendChild(document.createElement("br"));
		if (part) node.appendChild(document.createTextNode(part));
	});
}

function hasOnlyTextChildren(node: HTMLElement): boolean {
	for (let child = node.firstChild; child; child = child.nextSibling) {
		if (child.nodeType !== 3 && (child as Element).tagName !== "BR") return false;
	}
	return true;
}

function getKindList(splitter: TextSplitter, kind: MotionSegmentKind): HTMLElement[] {
	const raw = kind === "chars" ? splitter.chars : kind === "words" ? splitter.words : splitter.lines;
	return Array.isArray(raw) ? (raw as HTMLElement[]) : [];
}

function revertEntry(entry: SplitLayerEntry): void {
	if (entry.savedHtml !== undefined) {
		entry.splitter.html = entry.savedHtml;
	}
	entry.splitter.revert();
	// Prevent any queued document.fonts.ready callback from re-splitting a reverted node.
	entry.splitter.html = "";
	if (entry.prevDisplay !== undefined) {
		entry.node.style.display = entry.prevDisplay;
		if (entry.prevAlignContent !== undefined) {
			entry.node.style.alignContent = entry.prevAlignContent;
		}
	}
}

export function splitMotionLayers(
	resolveNode: (id: string) => HTMLElement | undefined,
	composition: MotionComposition,
): MotionSegmentIndex {
	const entries = new Map<string, SplitLayerEntry>();
	const splitLayers = new Map<string, MotionLayer>();
	let totalCount = 0;

	const canUseDomSplit = typeof document !== "undefined" && typeof ResizeObserver !== "undefined";

	const splitOne = (layer: MotionLayer): void => {
		if (!canUseDomSplit || !layer.split || !SPLIT_LAYER_TYPES.has(layer.type)) return;
		const by = layer.split.by;
		if (by !== "chars" && by !== "words" && by !== "lines") return;

		const node = resolveNode(layer.id);
		if (!node || !hasOnlyTextChildren(node) || !node.textContent?.trim()) return;
		keepExplicitLineBreaks(node);

		// Flex containers drop whitespace text nodes between word spans and lay out line spans horizontally.
		let prevDisplay: string | undefined;
		let prevAlignContent: string | undefined;
		if (node.style.display === "flex") {
			prevDisplay = node.style.display;
			prevAlignContent = node.style.alignContent;
			node.style.display = "block";
			if (!node.style.alignContent) node.style.alignContent = "center";
		} else if (node.style.display === "inline-flex") {
			prevDisplay = node.style.display;
			node.style.display = "inline-block";
		}

		const mask = layer.split.mask === true;
		const clone: CloneSide | false = typeof layer.split.clone === "string" && CLONE_SIDES.has(layer.split.clone)
			? (layer.split.clone as CloneSide)
			: false;

		// Fixed parameters only: never pass templates or HTML strings from the composition.
		const splitter = by === "chars"
			? splitText(node, {
				words: { class: "vm-word" },
				chars: { class: "vm-char", wrap: mask ? "clip" : false, clone },
				accessible: true,
			})
			: by === "words"
				? splitText(node, {
					words: { class: "vm-word", wrap: mask ? "clip" : false, clone },
					accessible: true,
				})
				: splitText(node, {
					lines: { class: "vm-line", wrap: mask ? "clip" : false },
					words: { class: "vm-word" },
					accessible: true,
				});

		let savedHtml: string | undefined;
		if (by === "lines" && !splitter.ready) {
			// Anime.js defers line splitting to document.fonts.ready even when fonts are already loaded.
			// Split synchronously when ready so tracks animate the real .vm-line nodes immediately.
			const fontsReady = !document.fonts || document.fonts.status !== "loading";
			if (fontsReady) {
				splitter.split();
				splitter.resizeObserver?.disconnect?.();
				savedHtml = splitter.html;
				splitter.html = "";
			}
		}

		const created = getKindList(splitter, by).length;
		const entry: SplitLayerEntry = {
			by,
			node,
			splitter,
			segmentCount: created,
			savedHtml,
			prevDisplay,
			prevAlignContent,
		};

		if (created === 0) {
			revertEntry(entry);
			return;
		}

		if (totalCount + created > MOTION_LIMITS.segments) {
			revertEntry(entry);
			console.info(
				`[Motion] Capa "${layer.id}" sin split (variante ligera): ${totalCount + created} segmentos superan el límite de ${MOTION_LIMITS.segments}.`,
			);
			return;
		}

		totalCount += created;
		entries.set(layer.id, entry);
	};

	for (const layer of composition.layers || []) {
		if (!layer.split || !SPLIT_LAYER_TYPES.has(layer.type)) continue;
		splitLayers.set(layer.id, layer);
		splitOne(layer);
	}

	const revertLayer = (layerId: string): void => {
		const entry = entries.get(layerId);
		if (!entry) return;
		entries.delete(layerId);
		totalCount = Math.max(0, totalCount - entry.segmentCount);
		revertEntry(entry);
	};

	const resplit = (layerId: string): void => {
		const layer = splitLayers.get(layerId);
		if (!layer) return;
		revertLayer(layerId);
		splitOne(layer);
	};

	return {
		segments(layerIds: string[], kind: MotionSegmentKind): HTMLElement[] {
			const out: HTMLElement[] = [];
			for (const id of layerIds) {
				const entry = entries.get(id);
				if (entry && AVAILABLE_KINDS[entry.by].includes(kind)) {
					const list = getKindList(entry.splitter, kind);
					if (list.length > 0) {
						out.push(...list);
						continue;
					}
				}
				const fallback = resolveNode(id);
				if (fallback) out.push(fallback);
			}
			return out;
		},
		get count(): number {
			return totalCount;
		},
		revertLayer,
		resplit,
		updateInPlace(layerId: string, nextText: string): boolean {
			const entry = entries.get(layerId);
			const layer = splitLayers.get(layerId);
			if (!entry || entry.by === "lines" || !layer || layer.split?.clone) return false;
			const words = getKindList(entry.splitter, "words");
			const nextWords = wordsOf(nextText);
			// The splitter may cut words differently (punctuation, scripts); only trust a shape we can reproduce.
			if (!words.length || words.length !== nextWords.length || words.some((w) => wordsOf(w.textContent ?? "").length !== 1)) return false;
			if (entry.by === "chars") {
				const charsPerWord = words.map((w) => Array.from(w.querySelectorAll<HTMLElement>(".vm-char")).filter((c) => !c.querySelector(".vm-char")));
				const nextChars = nextWords.map(graphemes);
				if (charsPerWord.some((chars, i) => chars.length !== nextChars[i]!.length || chars.map((c) => c.textContent).join("") !== words[i]!.textContent)) return false;
				charsPerWord.forEach((chars, i) => chars.forEach((c, j) => { if (c.textContent !== nextChars[i]![j]) c.textContent = nextChars[i]![j]!; }));
			} else {
				words.forEach((w, i) => { if (w.textContent !== nextWords[i]) w.textContent = nextWords[i]!; });
			}
			// Screen readers read the visually hidden copy the splitter keeps as the first child.
			const copy = entry.node.firstElementChild as HTMLElement | null;
			if (copy && copy.getAttribute("aria-hidden") !== "true" && copy.style.position === "absolute") copy.textContent = nextText;
			return true;
		},
		revert(): void {
			for (const entry of entries.values()) {
				revertEntry(entry);
			}
			entries.clear();
			totalCount = 0;
		},
	};
}
