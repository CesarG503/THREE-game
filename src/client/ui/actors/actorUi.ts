import { createVpButton, createVpIcon, syncVpRange } from "@viper/ui-components";
import type { VpIconName } from "@viper/ui-engine/core";

type Child = Node | string | null | false | undefined;
interface Props {
	class?: string;
	title?: string;
	/** Focus and scroll survive a re-render on the element with the same key. */
	key?: string;
	disabled?: boolean;
	attrs?: Record<string, string>;
	on?: Partial<Record<keyof HTMLElementEventMap, (event: any) => void>>;
}

/** Creator text always enters as a text node, never as markup. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
	return configure(document.createElement(tag), props, ...children);
}

function configure<T extends HTMLElement>(node: T, props: Props, ...children: Child[]): T {
	if (props.class) node.className = props.class;
	if (props.title) { node.title = props.title; if (!children.some((child) => typeof child === "string" && child)) node.setAttribute("aria-label", props.title); }
	if (props.key) node.dataset.key = props.key;
	if (props.disabled) (node as unknown as HTMLButtonElement).disabled = true;
	for (const [name, value] of Object.entries(props.attrs ?? {})) node.setAttribute(name, value);
	for (const [name, handler] of Object.entries(props.on ?? {})) node.addEventListener(name, handler as EventListener);
	for (const child of children) if (child) node.append(child);
	if (node.tagName === "BUTTON" && !props.attrs?.type) node.setAttribute("type", "button");
	return node;
}

export function icon(name: VpIconName, size = 16) {
	return createVpIcon(name, { size, className: "va-icon" });
}

export function button(label: string, onClick: () => void, options: Props & { icon?: VpIconName; iconOnly?: boolean } = {}): HTMLButtonElement {
	const { icon: name, iconOnly, class: classes = "", ...props } = options;
	const flags = classes.split(" ");
	const variant = flags.includes("primary") ? "accent" : flags.includes("danger") ? "danger"
		: flags.includes("ghost") ? "ghost" : iconOnly && name ? "icon" : "secondary";
	const node = createVpButton({
		className: `va-btn ${classes}`, variant, size: "sm", icon: name && icon(name),
		title: iconOnly ? label : props.title, ariaLabel: iconOnly ? label : undefined, onClick,
	});
	return configure(node, props, !iconOnly && label);
}

export function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
	return el("label", { class: "va-field" }, el("span", { class: "va-label" }, label), control, hint && el("span", { class: "va-hint" }, hint));
}

export function segmented<T extends string>(label: string, value: T, options: { id: T; label: string }[], onPick: (id: T) => void): HTMLElement {
	return el("div", { class: "va-segmented vp-tabs", attrs: { role: "radiogroup", "aria-label": label } },
		...options.map((option) => el("button", {
			key: `${label}:${option.id}`,
			class: option.id === value ? "vp-tab on is-active" : "vp-tab",
			attrs: { role: "radio", "aria-checked": String(option.id === value) },
			on: { click: () => { if (option.id !== value) onPick(option.id); } },
		}, option.label)));
}

export interface SliderOptions {
	label: string; min: number; max: number; step: number; value: number;
	format(value: number): string;
	/** Every movement. */
	onInput(value: number): void;
	/** Once, when the creator lets go. */
	onCommit(value: number): void;
}
export function slider(options: SliderOptions): HTMLElement {
	const output = el("output", { class: "va-value" }, options.format(options.value));
	const input = el("input", { key: options.label, class: "vp-range", attrs: { type: "range", min: String(options.min), max: String(options.max), step: String(options.step), "aria-label": options.label } });
	input.value = String(options.value);
	const describe = () => { syncVpRange(input); output.textContent = options.format(Number(input.value)); input.setAttribute("aria-valuetext", output.textContent); };
	describe();
	input.addEventListener("input", () => { describe(); options.onInput(Number(input.value)); });
	input.addEventListener("change", () => options.onCommit(Number(input.value)));
	// A focused slider counts as typing and would keep the scene blocked after the mouse lets go.
	input.addEventListener("pointerup", () => input.blur());
	return el("div", { class: "va-field" }, el("div", { class: "va-row" }, el("span", { class: "va-label" }, options.label), output), input);
}

/** One edit per pause: commits on leaving the field, on Enter, or after 800 ms without typing. */
export function textField(options: { label: string; key: string; value: string; max: number; multiline?: boolean; placeholder?: string; onCommit(value: string): void }): HTMLInputElement | HTMLTextAreaElement {
	const input = el(options.multiline ? "textarea" : "input", { key: options.key, class: "va-input vp-input", attrs: { maxlength: String(options.max), "aria-label": options.label, placeholder: options.placeholder ?? "" } }) as HTMLInputElement | HTMLTextAreaElement;
	input.value = options.value;
	let last = options.value, timer = 0;
	const commit = () => {
		clearTimeout(timer);
		if (input.value === last) return;
		last = input.value;
		options.onCommit(input.value);
	};
	input.addEventListener("input", () => { clearTimeout(timer); timer = window.setTimeout(commit, 800); });
	input.addEventListener("blur", commit);
	if (!options.multiline) input.addEventListener("keydown", (event) => { if ((event as KeyboardEvent).key === "Enter") input.blur(); });
	return input;
}

export function select(options: { label: string; key: string; value: string; choices: { value: string; label: string }[]; onPick(value: string): void }): HTMLSelectElement {
	const node = el("select", { key: options.key, class: "va-input vp-select", attrs: { "aria-label": options.label } });
	for (const choice of options.choices) node.append(el("option", { attrs: { value: choice.value } }, choice.label));
	// A broken reference stays visible instead of silently showing the first option.
	if (!options.choices.some((choice) => choice.value === options.value)) node.prepend(el("option", { attrs: { value: options.value } }, options.value ? "Ya no existe: elegí otra opción" : "Elegí una opción"));
	node.value = options.value;
	node.addEventListener("change", () => { const { value } = node; node.blur(); options.onPick(value); });
	return node;
}

/** Rebuilds `host` and puts focus, caret and scroll back where they were. */
export function rerender(host: HTMLElement, build: () => Child[]) {
	const active = document.activeElement as HTMLElement | null;
	const key = active && host.contains(active) ? active.dataset.key : undefined;
	const caret = key && "selectionStart" in active! ? (active as HTMLInputElement).selectionStart : null;
	const scroll = host.scrollTop;
	host.replaceChildren(...build().filter((child): child is Node | string => !!child));
	host.scrollTop = scroll;
	if (!key) return;
	const next = host.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
	next?.focus({ preventScroll: true });
	if (next && caret !== null && /^(text|textarea)$/.test((next as HTMLInputElement).type)) (next as HTMLInputElement).setSelectionRange(caret, caret);
}
