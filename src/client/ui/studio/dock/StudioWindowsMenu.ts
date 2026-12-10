/**
 * «Ventanas» menu of the Studio: show/hide windows, switch, save and manage workspaces, and recover
 * lost windows. Built with DOM APIs only (textContent), no innerHTML.
 */
import { STUDIO_WINDOWS } from "./studioWindowCatalog";
import type { StudioDock } from "./StudioDock";

export interface StudioWindowsMenuOptions {
	anchor: HTMLElement;
	mountIn: HTMLElement;
	dock: StudioDock;
	notify?(message: string): void;
	onClose?(): void;
}

const MENU_CSS = `
.viper-windows-menu { position: fixed; z-index: 2500; width: 320px; max-height: min(640px, calc(100vh - 80px)); overflow: auto;
	background: #0f1217; border: 1px solid #1c222d; border-radius: 10px; box-shadow: 0 18px 48px rgba(0,0,0,.6);
	color: #f1f5f9; font-size: 12px; padding: 6px; display: flex; flex-direction: column; gap: 2px; }
.viper-windows-menu h3 { margin: 8px 8px 4px; font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; color: #64748b; font-weight: 700; }
.viper-windows-menu .vwm-row { display: flex; align-items: center; gap: 4px; }
.viper-windows-menu button { font: inherit; color: inherit; background: transparent; border: 1px solid transparent; border-radius: 6px; cursor: pointer; }
.viper-windows-menu .vwm-item { flex: 1; display: flex; align-items: center; gap: 8px; text-align: left; padding: 6px 8px; min-height: 28px; }
.viper-windows-menu .vwm-item:hover, .viper-windows-menu .vwm-item:focus-visible { background: #161a22; outline: none; border-color: #2a3240; }
.viper-windows-menu .vwm-mark { width: 14px; color: #00d2ff; font-weight: 800; text-align: center; }
.viper-windows-menu .vwm-sub { color: #64748b; font-size: 11px; }
.viper-windows-menu .vwm-mini { padding: 3px 6px; color: #94a3b8; font-size: 11px; }
.viper-windows-menu .vwm-mini:hover, .viper-windows-menu .vwm-mini:focus-visible { color: #f1f5f9; background: #161a22; outline: none; }
.viper-windows-menu .vwm-mini.danger:hover { color: #fca5a5; }
.viper-windows-menu input { flex: 1; min-width: 0; background: #090b0e; color: #f1f5f9; border: 1px solid #2a3240; border-radius: 6px; padding: 5px 7px; font: inherit; }
.viper-windows-menu input:focus { outline: 2px solid #00d2ff; outline-offset: -1px; }
.viper-windows-menu .vwm-primary { background: #00d2ff; color: #031018; font-weight: 700; padding: 5px 10px; }
.viper-windows-menu hr { border: none; border-top: 1px solid #1c222d; margin: 4px 2px; }
`;

let styleInjected = false;
function injectStyle(): void {
	if (styleInjected || typeof document === "undefined") return;
	const style = document.createElement("style");
	style.dataset.viperWindowsMenu = "1";
	style.textContent = MENU_CSS;
	document.head.appendChild(style);
	styleInjected = true;
}

/** Opens the menu next to its anchor. Returns a function that closes it. */
export function openStudioWindowsMenu(options: StudioWindowsMenuOptions): () => void {
	injectStyle();
	const { dock, anchor } = options;
	const menu = document.createElement("div");
	menu.className = "viper-windows-menu";
	menu.setAttribute("role", "menu");
	menu.setAttribute("aria-label", "Ventanas y espacios de trabajo");
	menu.tabIndex = -1;
	menu.addEventListener("keydown", onKeyProxy);
	let editing: { kind: "save" } | { kind: "rename"; id: string } | null = null;

	const close = () => {
		document.removeEventListener("pointerdown", onOutside, true);
		window.removeEventListener("keydown", onKey, true);
		menu.remove();
		anchor.setAttribute("aria-expanded", "false");
		options.onClose?.();
	};
	const onOutside = (e: Event) => {
		if (!menu.contains(e.target as Node) && !anchor.contains(e.target as Node)) close();
	};
	const handled = new WeakSet<Event>();
	const onKey = (e: KeyboardEvent) => {
		if (handled.has(e)) return;
		handled.add(e);
		if (e.key === "Escape") {
			e.preventDefault();
			e.stopImmediatePropagation();
			if (editing) {
				editing = null;
				build();
			} else {
				close();
				anchor.focus();
			}
		} else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			const items = [...menu.querySelectorAll<HTMLElement>("button, input")];
			const i = items.indexOf(document.activeElement as HTMLElement);
			const next = items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length];
			if (next) {
				e.preventDefault();
				next.focus();
			}
		}
	};

	function onKeyProxy(e: KeyboardEvent) {
		onKey(e);
	}

	const itemButton = (label: string, sub: string, checked: boolean, role: string, onClick: () => void) => {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "vwm-item";
		btn.setAttribute("role", role);
		btn.setAttribute("aria-checked", String(checked));
		const mark = document.createElement("span");
		mark.className = "vwm-mark";
		mark.textContent = checked ? (role === "menuitemradio" ? "●" : "✓") : "";
		const text = document.createElement("span");
		text.style.cssText = "display:flex; flex-direction:column; min-width:0;";
		const main = document.createElement("span");
		main.textContent = label;
		text.appendChild(main);
		if (sub) {
			const s = document.createElement("span");
			s.className = "vwm-sub";
			s.textContent = sub;
			text.appendChild(s);
		}
		btn.append(mark, text);
		btn.onclick = onClick;
		return btn;
	};
	const mini = (label: string, aria: string, onClick: () => void, danger = false) => {
		const b = document.createElement("button");
		b.type = "button";
		b.className = `vwm-mini${danger ? " danger" : ""}`;
		b.textContent = label;
		b.setAttribute("aria-label", aria);
		b.title = aria;
		b.onclick = onClick;
		return b;
	};
	const heading = (text: string) => {
		const h = document.createElement("h3");
		h.textContent = text;
		return h;
	};
	const nameForm = (initial: string, submitLabel: string, onSubmit: (name: string) => void) => {
		const row = document.createElement("div");
		row.className = "vwm-row";
		row.style.padding = "4px 6px";
		const input = document.createElement("input");
		input.type = "text";
		input.maxLength = 40;
		input.value = initial;
		input.setAttribute("aria-label", "Nombre del espacio de trabajo");
		const ok = document.createElement("button");
		ok.type = "button";
		ok.className = "vwm-primary";
		ok.textContent = submitLabel;
		const submit = () => {
			const name = input.value.trim();
			if (!name) {
				input.focus();
				return;
			}
			onSubmit(name);
		};
		ok.onclick = submit;
		input.onkeydown = (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				submit();
			}
		};
		row.append(input, ok);
		queueMicrotask(() => {
			input.focus();
			input.select();
		});
		return row;
	};

	const build = () => {
		// Keep keyboard focus inside the menu across rebuilds (Escape and arrows keep working).
		const focusedLabel = menu.contains(document.activeElement) ? (document.activeElement as HTMLElement).textContent : null;
		queueMicrotask(() => {
			if (!menu.isConnected || menu.contains(document.activeElement)) return;
			const again = [...menu.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === focusedLabel);
			(again ?? menu).focus();
		});
		menu.replaceChildren();
		menu.appendChild(heading("Ventanas"));
		for (const w of STUDIO_WINDOWS) {
			const open = dock.isOpen(w.id);
			const row = document.createElement("div");
			row.className = "vwm-row";
			row.appendChild(itemButton(w.title, w.description, open, "menuitemcheckbox", () => {
				dock.toggle(w.id);
				build();
			}));
			if (open) {
				row.appendChild(mini("Flotar", `Sacar «${w.title}» como ventana flotante`, () => {
					dock.float(w.id);
					build();
				}));
			}
			menu.appendChild(row);
		}
		menu.appendChild(itemButton("Recuperar ventanas", "Trae de vuelta ventanas perdidas o fuera de la pantalla", false, "menuitem", () => {
			const moved = dock.recoverWindows();
			options.notify?.(moved ? `${moved} ventana${moved === 1 ? "" : "s"} recuperada${moved === 1 ? "" : "s"}.` : "Todas las ventanas están a la vista.");
			build();
		}));

		menu.appendChild(document.createElement("hr"));
		menu.appendChild(heading("Espacios de trabajo"));
		for (const ws of dock.listWorkspaces()) {
			if (editing?.kind === "rename" && editing.id === ws.id) {
				menu.appendChild(nameForm(ws.name, "Renombrar", (name) => {
					dock.renameWorkspace(ws.id, name);
					editing = null;
					build();
				}));
				continue;
			}
			const row = document.createElement("div");
			row.className = "vwm-row";
			row.appendChild(itemButton(ws.name, ws.description, ws.active, "menuitemradio", () => {
				if (!ws.active) {
					dock.setWorkspace(ws.id);
					options.notify?.(`Espacio de trabajo: ${ws.name}.`);
				}
				build();
			}));
			if (ws.custom) {
				row.appendChild(mini("Renombrar", `Renombrar «${ws.name}»`, () => {
					editing = { kind: "rename", id: ws.id };
					build();
				}));
				row.appendChild(mini("Borrar", `Borrar el espacio «${ws.name}»`, () => {
					dock.deleteWorkspace(ws.id);
					options.notify?.(`Espacio «${ws.name}» borrado.`);
					build();
				}, true));
			}
			menu.appendChild(row);
		}
		menu.appendChild(document.createElement("hr"));
		if (editing?.kind === "save") {
			menu.appendChild(nameForm("Mi espacio", "Guardar", (name) => {
				const id = dock.saveAsWorkspace(name);
				options.notify?.(id ? `Espacio «${name}» guardado.` : "No se pudo guardar (máximo 30 espacios propios).");
				editing = null;
				build();
			}));
		} else {
			menu.appendChild(itemButton("Guardar disposición como…", "Crea un espacio propio con las ventanas tal como están", false, "menuitem", () => {
				editing = { kind: "save" };
				build();
			}));
		}
		menu.appendChild(itemButton("Duplicar espacio actual", "Copia el espacio activo para variarlo sin perder el original", false, "menuitem", () => {
			const id = dock.duplicateWorkspace(dock.activeWorkspace);
			options.notify?.(id ? "Espacio duplicado." : "No se pudo duplicar.");
			build();
		}));
		menu.appendChild(itemButton("Restablecer espacio actual", "Vuelve a la disposición original del espacio activo", false, "menuitem", () => {
			dock.resetWorkspace();
			options.notify?.("Espacio restablecido.");
			build();
		}));
	};

	build();
	options.mountIn.appendChild(menu);
	const r = anchor.getBoundingClientRect();
	const left = Math.max(8, Math.min(window.innerWidth - 328, r.right - 320));
	menu.style.left = `${left}px`;
	menu.style.top = `${Math.min(window.innerHeight - 120, r.bottom + 6)}px`;
	anchor.setAttribute("aria-expanded", "true");
	document.addEventListener("pointerdown", onOutside, true);
	window.addEventListener("keydown", onKey, true);
	queueMicrotask(() => menu.querySelector<HTMLElement>("button")?.focus());
	return close;
}
