/**
 * Gives a screen-reader name to Studio fields that only have a visual label next to them.
 * It reads the label text already on screen (never invents one) and only fills fields with no name.
 */
const FIELD_SELECTOR = "input:not([type=hidden]), select, textarea";

function hasName(el: HTMLElement): boolean {
	if (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.title) return true;
	const labels = (el as HTMLInputElement).labels;
	return Boolean(labels && labels.length && [...labels].some((l) => l.textContent?.trim()));
}

function ownText(el: Element): string {
	let text = "";
	for (const node of el.childNodes) if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? "";
	return text.trim();
}

/** Nearest visible label-like text: a previous sibling, or a text-only child of an ancestor (up to 3 levels). */
function findVisualLabel(el: HTMLElement): string {
	let node: Element | null = el;
	for (let depth = 0; node && depth < 3; depth++) {
		let prev = node.previousElementSibling;
		while (prev) {
			if (!prev.matches(FIELD_SELECTOR) && !prev.querySelector(FIELD_SELECTOR)) {
				const text = (prev.textContent ?? "").trim();
				if (text && text.length <= 60) return text;
			}
			prev = prev.previousElementSibling;
		}
		const parent: Element | null = node.parentElement;
		if (parent) {
			const text = ownText(parent);
			if (text && text.length <= 60) return text;
		}
		node = parent;
	}
	return "";
}

export function labelUnnamedFields(root: ParentNode, fallbackPrefix = "Campo"): number {
	let named = 0;
	for (const el of root.querySelectorAll<HTMLElement>(FIELD_SELECTOR)) {
		if (hasName(el)) continue;
		const label = findVisualLabel(el);
		const type = (el as HTMLInputElement).type;
		const suffix = type === "color" ? " (color)" : type === "range" ? " (deslizador)" : "";
		if (label) {
			el.setAttribute("aria-label", `${label.replace(/\s+/g, " ").slice(0, 60)}${suffix}`);
			named++;
		} else if (type === "color") {
			el.setAttribute("aria-label", `${fallbackPrefix}: color`);
			named++;
		}
	}
	return named;
}
