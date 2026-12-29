/**
 * «Ventanas» menu of the Studio: show/hide windows, switch, save and manage workspaces, and recover
 * lost windows. Built with DOM APIs only (textContent), no innerHTML.
 */
import { injectVpSystemStyles } from "@viper/ui-components";
import { STUDIO_WINDOWS } from "./studioWindowCatalog";
import type { StudioDock } from "./StudioDock";

export interface StudioWindowsMenuOptions {
	anchor: HTMLElement;
	mountIn: HTMLElement;
	dock: StudioDock;
	notify?(message: string): void;
	onClose?(): void;
}

/** Opens the menu next to its anchor. Returns a function that closes it. */
export function openStudioWindowsMenu(options: StudioWindowsMenuOptions): () => void {
	injectVpSystemStyles();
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
		mark.setAttribute("aria-hidden", "true");
		mark.className = role === "menuitemradio" ? "vp-radio" : "vwm-mark";
		if (role !== "menuitemradio" && checked) mark.textContent = "✓";
		const text = document.createElement("span");
		text.className = "vwm-text";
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
		row.className = "vwm-row vwm-form-row";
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
