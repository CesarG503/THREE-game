import { ensureViperTheme } from "../viperTheme";
import { renderStudioIcon, type StudioIconName } from "../studio/StudioIcons";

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
	const node = document.createElement(tag);
	if (props.class) node.className = props.class;
	if (props.title) { node.title = props.title; if (!children.some((child) => typeof child === "string" && child)) node.setAttribute("aria-label", props.title); }
	if (props.key) node.dataset.key = props.key;
	if (props.disabled) (node as unknown as HTMLButtonElement).disabled = true;
	for (const [name, value] of Object.entries(props.attrs ?? {})) node.setAttribute(name, value);
	for (const [name, handler] of Object.entries(props.on ?? {})) node.addEventListener(name, handler as EventListener);
	for (const child of children) if (child) node.append(child);
	if (tag === "button" && !props.attrs?.type) node.setAttribute("type", "button");
	return node;
}

export function icon(name: StudioIconName, size = 16): HTMLSpanElement {
	const span = document.createElement("span");
	span.className = "va-icon";
	span.innerHTML = renderStudioIcon(name, size);
	return span;
}

export function button(label: string, onClick: () => void, options: Props & { icon?: StudioIconName; iconOnly?: boolean } = {}): HTMLButtonElement {
	const { icon: name, iconOnly, ...props } = options;
	return el("button", { ...props, class: `va-btn ${props.class ?? ""}`, title: iconOnly ? label : props.title, on: { click: onClick } },
		name && icon(name), !iconOnly && label);
}

export function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
	return el("label", { class: "va-field" }, el("span", { class: "va-label" }, label), control, hint && el("span", { class: "va-hint" }, hint));
}

export function segmented<T extends string>(label: string, value: T, options: { id: T; label: string }[], onPick: (id: T) => void): HTMLElement {
	return el("div", { class: "va-segmented", attrs: { role: "radiogroup", "aria-label": label } },
		...options.map((option) => el("button", {
			key: `${label}:${option.id}`,
			class: option.id === value ? "on" : "",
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
	const input = el("input", { key: options.label, attrs: { type: "range", min: String(options.min), max: String(options.max), step: String(options.step), "aria-label": options.label } });
	input.value = String(options.value);
	const describe = () => { output.textContent = options.format(Number(input.value)); input.setAttribute("aria-valuetext", output.textContent); };
	describe();
	input.addEventListener("input", () => { describe(); options.onInput(Number(input.value)); });
	input.addEventListener("change", () => options.onCommit(Number(input.value)));
	// A focused slider counts as typing and would keep the scene blocked after the mouse lets go.
	input.addEventListener("pointerup", () => input.blur());
	return el("div", { class: "va-field" }, el("div", { class: "va-row" }, el("span", { class: "va-label" }, options.label), output), input);
}

/** One edit per pause: commits on leaving the field, on Enter, or after 800 ms without typing. */
export function textField(options: { label: string; key: string; value: string; max: number; multiline?: boolean; placeholder?: string; onCommit(value: string): void }): HTMLInputElement | HTMLTextAreaElement {
	const input = el(options.multiline ? "textarea" : "input", { key: options.key, class: "va-input", attrs: { maxlength: String(options.max), "aria-label": options.label, placeholder: options.placeholder ?? "" } }) as HTMLInputElement | HTMLTextAreaElement;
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

export function select(options: { label: string; key: string; value: string; choices: { value: string; label: string; group?: string }[]; onPick(value: string): void }): HTMLSelectElement {
	const node = el("select", { key: options.key, class: "va-input", attrs: { "aria-label": options.label } });
	let host: HTMLElement = node, group = "";
	for (const choice of options.choices) { if ((choice.group ?? "") !== group) { group = choice.group ?? ""; host = node; if (group) node.append(host = el("optgroup", { attrs: { label: group } })); } host.append(el("option", { attrs: { value: choice.value } }, choice.label)); }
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

const CSS_TEXT = `
#viper-actor-panel { --va-line: rgba(148,163,184,.16); --va-line-2: rgba(148,163,184,.32); --va-card: #111a26; --va-soft: color-mix(in srgb, var(--viper-accent) 15%, transparent); --va-muted: #a3b0c2;
	position: fixed; z-index: 1200; top: 12px; right: 12px; bottom: 12px; width: min(372px, calc(100vw - 24px)); display: none; flex-direction: column; overflow: hidden;
	color: var(--viper-text); background: rgba(9,13,20,.95); border: 1px solid var(--va-line-2); border-radius: 16px; box-shadow: 0 18px 50px rgba(0,0,0,.5); font: 14px/1.4 var(--viper-font-ui); }
#viper-actor-panel.open { display: flex; }
#viper-actor-panel * { box-sizing: border-box; }
#viper-actor-panel button, #viper-actor-panel input, #viper-actor-panel select, #viper-actor-panel textarea { font: inherit; color: inherit; }
#viper-actor-panel button { cursor: pointer; }
#viper-actor-panel button:disabled { opacity: .4; cursor: default; }
#viper-actor-panel :focus-visible { outline: 2px solid var(--viper-accent); outline-offset: 2px; }
#viper-actor-panel ::-webkit-scrollbar { width: 8px; } #viper-actor-panel ::-webkit-scrollbar-thumb { background: #2a3a50; border-radius: 8px; }
.va-head[hidden] { display: none; } .va-warnings { display: flex; flex-direction: column; gap: 6px; padding: 0 12px; flex-shrink: 0; } .va-warnings > * { margin-bottom: 8px; } .va-card > .va-fields { padding-top: 11px; } #viper-actor-panel summary { cursor: pointer; min-height: 32px; font-weight: 600; }
body.viper-actor-open #viper-editor-quick { right: calc(var(--va-panel, 0px) + 16px) !important; } body.viper-actor-picking #viper-editor-quick, body.viper-actor-behind :is(#viper-actor-panel, #viper-actor-overlay, #viper-actor-overlay *, #viper-editor-quick) { visibility: hidden; } body.viper-actor-open #chat-hint { visibility: hidden; } body.viper-actor-open #viper-gizmo-mode-badge { bottom: 112px !important; }
@media (min-width: 761px) { body.viper-actor-open #inventory-container { left: calc((100vw - var(--va-panel, 0px)) / 2) !important; transform: translateX(-50%) !important; } body.viper-actor-open .va-hintbar { left: calc((100vw - var(--va-panel, 0px)) / 2); max-width: calc(100vw - var(--va-panel, 0px) - 26px); } }
.va-icon { display: inline-flex; line-height: 0; flex-shrink: 0; }
.va-head { position: relative; flex-shrink: 0; height: 196px; background: radial-gradient(120% 90% at 50% 100%, #1b2b40 0%, #0c121b 70%); border-bottom: 1px solid var(--va-line); }
.va-head canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: grab; }
.va-head .va-name { position: absolute; left: 12px; bottom: 10px; width: 176px; min-height: 36px; font: 700 18px/1.2 var(--viper-font-display) !important; background: rgba(9,13,20,.6); }
.va-status { position: absolute; left: 12px; top: 12px; max-width: calc(100% - 68px); display: flex; align-items: center; gap: 7px; padding: 4px 11px; border-radius: 99px; font-size: 13px; background: rgba(9,13,20,.78); border: 1px solid var(--va-line-2); }
.va-status i { width: 8px; height: 8px; border-radius: 50%; background: #7d8ca1; flex-shrink: 0; } .va-status span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.va-status[data-state=playing] i { background: #34d399; box-shadow: 0 0 8px #34d399; } .va-status[data-state=paused] i, .va-status[data-state=warn] i { background: #fbbf24; }
.va-close, .va-expand, .va-collapse { position: absolute; top: 10px; }
.va-close { right: 10px; } .va-collapse { right: 50px; } .va-expand { right: 90px; }
.va-status { max-width: calc(100% - 150px); }
.va-head .va-studio-open { position: absolute; left: 12px; top: 50px; min-height: 30px; padding: 0 11px; border-radius: 99px; font-size: 13px; }
#viper-actor-panel[data-size=collapsed] .va-studio-open { display: none; } @media (max-width: 900px) { .va-head .va-studio-open { display: none; } }
#viper-actor-panel[data-size=expanded] { width: min(620px, 48vw); }
#viper-actor-panel[data-size=expanded] .va-head { height: 92px; }
#viper-actor-panel[data-size=expanded] textarea.va-input { min-height: 110px; }
@media (min-width: 1240px) { #viper-actor-panel[data-size=expanded] .va-body:has(> .va-card) { display: grid; grid-template-columns: repeat(2, minmax(260px, 1fr)); align-content: start; align-items: start; } #viper-actor-panel[data-size=expanded] .va-body:has(> .va-card) > :not(.va-card) { grid-column: 1 / -1; } #viper-actor-panel[data-size=expanded] .va-section:has(> .va-card) { display: grid; grid-template-columns: repeat(2, minmax(280px, 1fr)); } #viper-actor-panel[data-size=expanded] .va-section:has(> .va-card) > :not(.va-card) { grid-column: 1 / -1; } }
#viper-actor-panel[data-size=collapsed] { width: 216px; bottom: auto; }
#viper-actor-panel[data-size=collapsed] .va-head { height: 145px; }
#viper-actor-panel[data-size=collapsed] .va-head canvas, #viper-actor-panel[data-size=collapsed] .va-expand, #viper-actor-panel[data-size=collapsed] .va-close, #viper-actor-panel[data-size=collapsed] .va-tabs, #viper-actor-panel[data-size=collapsed] .va-body, #viper-actor-panel[data-size=collapsed] .va-warnings { display: none; }
#viper-actor-panel[data-size=collapsed] .va-status { left: 8px; top: 8px; max-width: calc(100% - 16px); }
#viper-actor-panel[data-size=collapsed] .va-name { left: 8px; bottom: 52px; width: calc(100% - 16px); }
#viper-actor-panel[data-size=collapsed] .va-collapse { top: auto; bottom: 6px; right: 8px; width: calc(100% - 16px); background: #22344d; }
#viper-actor-panel[data-size=collapsed] .va-collapse::after { content: "Abrir panel"; margin-left: 6px; } #viper-actor-panel[data-size=collapsed] .va-collapse .va-icon { transform: scaleX(-1); }
#viper-actor-panel[data-size=collapsed] .va-foot { flex-wrap: nowrap; gap: 4px; padding: 8px; }
#viper-actor-panel[data-size=collapsed] .va-foot .va-spacer { display: none; } @media (min-width: 761px) { #viper-actor-panel[data-size=collapsed] .va-foot [data-key=play-isolated] { display: none; } }
.va-tabs { display: flex; gap: 4px; padding: 8px 12px 0; flex-shrink: 0; border-bottom: 1px solid var(--va-line); }
.va-tabs button { flex: 1; height: 42px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--va-muted); font-weight: 600; }
.va-tabs button:hover { color: var(--viper-text); } .va-tabs button.on { color: var(--viper-text); border-color: var(--viper-accent); }
.va-body { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 12px 20px; display: flex; flex-direction: column; gap: 16px; }
.va-foot { flex-shrink: 0; display: flex; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--va-line); background: #0b111a; }
.va-foot .va-spacer { flex: 1; }
.va-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 38px; min-width: 38px; padding: 0 12px; border-radius: 10px; background: #152031; border: 1px solid var(--va-line-2); font-weight: 600 !important; }
.va-btn:hover:not(:disabled) { border-color: var(--viper-accent); background: #1a2940; }
.va-btn.primary { background: var(--viper-accent); border-color: transparent; color: #04121a !important; } .va-btn.primary:hover:not(:disabled) { background: color-mix(in srgb, var(--viper-accent) 85%, #fff); }
.va-btn.ghost { background: transparent; border-color: transparent; color: var(--va-muted) !important; } .va-btn.wide { width: 100%; } .va-btn.danger:hover:not(:disabled) { border-color: var(--viper-danger); }
.va-btn.on { border-color: var(--viper-accent); background: var(--va-soft); }
.va-section { display: flex; flex-direction: column; gap: 9px; } .va-h { margin: 0; font: 700 15px/1.2 var(--viper-font-display); letter-spacing: .05em; }
.va-field { display: flex; flex-direction: column; gap: 5px; } .va-label { font-size: 13px; font-weight: 600; color: #c5d0de; } .va-hint { font-size: 13px; color: var(--va-muted); }
.va-row { display: flex; align-items: center; gap: 8px; } .va-row > .va-label { flex: 1; } .va-value { font-variant-numeric: tabular-nums; font-size: 13px; }
.va-input { width: 100%; min-height: 38px; padding: 8px 10px; border-radius: 9px; background: #0b121c; border: 1px solid var(--va-line-2); } textarea.va-input { resize: vertical; min-height: 62px; }
.va-input:focus { border-color: var(--viper-accent); outline: none; } #viper-actor-panel input[type=range] { width: 100%; height: 28px; accent-color: var(--viper-accent); }
.va-segmented { display: flex; gap: 3px; padding: 3px; border-radius: 11px; background: #0b121c; border: 1px solid var(--va-line); }
.va-segmented button { flex: 1; min-height: 36px; padding: 0 6px; border: 0; border-radius: 8px; background: none; color: var(--va-muted); font-weight: 600; } .va-segmented button:hover { color: var(--viper-text); }
.va-segmented button.on { color: var(--viper-text); background: #22344d; }
.va-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(98px, 1fr)); gap: 7px; max-height: 236px; overflow-y: auto; padding: 2px; }
.va-tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 74px; min-width: 0; padding: 8px 4px; border-radius: 11px; background: var(--va-card); border: 1px solid var(--va-line); font-size: 13px; }
.va-tile:hover { border-color: var(--va-line-2); } .va-tile.on { border-color: var(--viper-accent); background: var(--va-soft); }
.va-tile > span:last-child { max-width: 100%; overflow: hidden; overflow-wrap: anywhere; line-height: 1.2; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; } .va-tile canvas { width: 32px; height: 32px; image-rendering: pixelated; border-radius: 4px; }
.va-note { padding: 9px 11px; border-radius: 10px; font-size: 13px; background: #0f1926; border: 1px solid var(--va-line); color: #c5d0de; } .va-note.warn { background: rgba(251,191,36,.1); border-color: rgba(251,191,36,.45); color: #fde4a5; }
.va-preset { display: flex; align-items: center; gap: 11px; width: 100%; text-align: left; padding: 11px; border-radius: 12px; background: var(--va-card); border: 1px solid var(--va-line-2); }
.va-preset:hover { border-color: var(--viper-accent); } .va-preset b { display: block; } .va-preset small { font-size: 13px; color: var(--va-muted); }
.va-card { border-radius: 12px; background: var(--va-card); border: 1px solid var(--va-line); } .va-card.now { border-color: #34d399; box-shadow: 0 0 0 1px #34d399; } .va-card.sel { border-color: var(--viper-accent); }
.va-point-head { display: flex; align-items: center; gap: 9px; width: 100%; min-height: 48px; padding: 7px 10px; background: none; border: 0; text-align: left; } .va-point-head > div { flex: 1; min-width: 0; }
.va-point-head b, .va-point-head small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .va-point-head small { font-size: 13px; color: var(--va-muted); }
.va-num { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0; font-weight: 700; background: var(--viper-accent); color: #04121a; } .va-num.pass { background: none; color: var(--viper-accent); border: 2px solid var(--viper-accent); } .va-num.place { background: #ffd166; border-radius: 9px; } .va-num.bad { background: var(--viper-danger); color: #fff; }
.va-point-body { display: flex; flex-direction: column; gap: 9px; padding: 2px 10px 11px; }
.va-action { border-radius: 10px; background: #0c1420; border: 1px solid var(--va-line); } .va-action.now { border-color: #34d399; } .va-action.bad { border-color: rgba(251,191,36,.6); }
.va-action > .va-row { min-height: 40px; padding-left: 10px; gap: 2px; } .va-action > .va-row > button:first-child { flex: 1; min-width: 0; min-height: 40px; text-align: left; background: none; border: 0; padding: 4px 0; }
.va-action .va-btn.ghost { min-width: 32px; min-height: 36px; padding: 0 6px; } .va-fields { display: flex; flex-direction: column; gap: 9px; padding: 4px 10px 11px; }
.va-menu { display: flex; flex-direction: column; border-radius: 11px; border: 1px solid var(--va-line-2); background: #0c1420; overflow: hidden; } .va-menu button { display: block; text-align: left; padding: 9px 12px; background: none; border: 0; border-bottom: 1px solid var(--va-line); } .va-menu button:last-child { border: 0; } .va-menu button:hover { background: #17243a; } .va-menu b { display: block; } .va-menu small { font-size: 13px; color: var(--va-muted); }
#viper-actor-overlay { position: fixed; inset: 0; z-index: 1100; pointer-events: none; overflow: hidden; font: 700 14px/1 var(--viper-font-ui); }
.va-mark { position: absolute; left: 0; top: 0; min-width: 32px; height: 32px; padding: 0 9px; border-radius: 16px; border: 2px solid #04121a; background: var(--viper-accent); color: #04121a; font: inherit; pointer-events: auto; cursor: grab; touch-action: none; box-shadow: 0 2px 10px rgba(0,0,0,.55); white-space: nowrap; }
.va-mark:hover { filter: brightness(1.15); } .va-mark:active { cursor: grabbing; } .va-mark:focus-visible { outline: 2px solid #fff; outline-offset: 2px; } .va-mark.sel { box-shadow: 0 0 0 3px #fff, 0 2px 12px rgba(0,0,0,.6); }
.va-mark.pass { background: #0b2230; color: #8be9ff; border-color: var(--viper-accent); } .va-mark.place, .va-mark.use { background: #ffd166; border-radius: 9px; } .va-mark.target { background: #ffd166; opacity: .8; } .va-mark.target:is(:hover, :focus-visible) { opacity: 1; border-radius: 9px; z-index: 2; } .va-mark.target:is(:hover, :focus-visible)::after { content: attr(data-more); margin-left: 5px; } .va-mark.bad { background: var(--viper-danger); color: #fff; }
.va-mark.auto { min-width: 14px; width: 14px; height: 14px; padding: 0; border-radius: 50%; background: #0b2230; border-color: var(--viper-accent); }
.va-ghost-label { position: absolute; left: 0; top: 0; padding: 4px 8px; border-radius: 6px; background: rgba(9,13,20,.9); color: #dff9ff; font-size: 12px; font-weight: 600; white-space: nowrap; pointer-events: none; } .va-ghost-label.warn { background: var(--viper-danger); color: #fff; } .va-ghost-label[hidden] { display: none; }
.va-corners { padding-left: 14px; border-left: 2px dashed var(--viper-accent); margin-left: 14px; }
.va-mark.insert { min-width: 28px; height: 28px; padding: 0; background: rgba(9,13,20,.85); color: #fff; border-color: rgba(255,255,255,.55); cursor: pointer; }
.va-hintbar { position: fixed; z-index: 1300; top: 16px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; max-width: calc(100vw - 24px); padding: 8px 8px 8px 16px; border-radius: 14px; color: #f1f5f9; background: rgba(9,13,20,.94); border: 1px solid rgba(148,163,184,.4); font: 14px/1.35 var(--viper-font-ui); } .va-hintbar[hidden] { display: none; } .va-hintbar.warn { border-color: #fbbf24; color: #fde4a5; }
.va-hintbar .va-btn { font: inherit; border: 0; cursor: pointer; }
.va-hintbar { flex-direction: column; align-items: stretch; gap: 8px; } .va-hint-top { display: flex; align-items: center; justify-content: space-between; gap: 14px; } .va-hint-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-right: 0; } .va-hint-controls > * { flex: 0 0 auto; white-space: nowrap; } .va-hint-controls select { width: auto; } .va-hint-controls[hidden] { display: none; }
.va-hint-controls .va-btn, .va-hint-controls select { color: #f1f5f9; min-height: 36px; white-space: nowrap; } .va-hint-controls .va-segmented { flex: 0 0 auto; } .va-hint-controls .va-segmented button { white-space: nowrap; font: inherit; font-weight: 600; padding: 0 12px; }
body.viper-actor-directing :is(#game-hud-layer, #viper-editor-quick, #inventory-container, #crosshair, #viper-gizmo-mode-badge) { visibility: hidden !important; }
@media (max-width: 760px) { .va-hint-controls { overflow-x: auto; } }
@media (max-width: 760px) { .va-hintbar { left: 8px; right: 8px; top: 8px; transform: none; max-width: none; font-size: 13px; } .va-hint-controls { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; } #viper-actor-panel[data-size=expanded] { width: 100%; max-height: 88vh; } #viper-actor-panel[data-size=collapsed] { width: 100%; bottom: 0; } #viper-actor-panel[data-size=collapsed] .va-head { height: 92px; } #viper-actor-panel[data-size=collapsed] .va-name { width: 35%; bottom: 8px; } #viper-actor-panel[data-size=collapsed] .va-collapse { width: 42%; bottom: 8px; } #viper-actor-panel[data-size=collapsed] .va-foot { flex-wrap: nowrap; } body.viper-actor-open #viper-editor-quick { right: 18px !important; } body.viper-actor-open #inventory-container { visibility: hidden; } #viper-actor-panel { background: #0b121c; top: auto; left: 0; right: 0; bottom: 0; width: 100%; max-height: 58vh; border-radius: 16px 16px 0 0; } body.viper-actor-open #viper-gizmo-mode-badge { bottom: auto !important; top: 72px !important; } .va-head { height: 92px; } .va-status { top: 8px; } .va-body { padding-top: 10px; gap: 11px; } .va-segmented button { padding: 0 3px; font-size: 13px; } .va-foot { padding-bottom: max(10px, env(safe-area-inset-bottom)); } }
`;

export function ensureActorStyles() {
	ensureViperTheme();
	if (document.getElementById("viper-actor-style")) return;
	document.head.append(el("style", { attrs: { id: "viper-actor-style" } }, CSS_TEXT));
}
