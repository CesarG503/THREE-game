import {
	searchStudioCommands,
	type StudioCommand,
	type StudioCommandHost,
	type StudioCommandSearchResult,
} from "./StudioCommands";
import { renderStudioIcon } from "./StudioIcons";
import { StudioTokens } from "./StudioTokens";

const MAX_RESULTS = 50;

export interface StudioCommandPaletteHandle {
	close(): void;
	element: HTMLElement;
}

let paletteSeq = 0;

export function openStudioCommandPalette(
	root: HTMLElement,
	commands: StudioCommand[],
	host: StudioCommandHost,
	onClose?: () => void,
): StudioCommandPaletteHandle {
	const previousFocus =
		typeof document !== "undefined" && document.activeElement instanceof HTMLElement
			? document.activeElement
			: null;

	const listboxId = `viper-studio-command-listbox-${++paletteSeq}`;
	let closed = false;
	let activeIndex = 0;
	let pendingConfirmId: string | null = null;
	let currentResults: StudioCommandSearchResult[] = [];

	const backdrop = document.createElement("div");
	backdrop.className = "studio-command-palette-backdrop";

	const dialog = document.createElement("div");
	dialog.className = "studio-command-palette-dialog";
	dialog.setAttribute("role", "dialog");
	dialog.setAttribute("aria-modal", "true");
	dialog.setAttribute("aria-label", "Paleta de comandos");

	// Search header
	const searchWrap = document.createElement("div");
	searchWrap.className = "scp-search-wrap";

	const searchIcon = document.createElement("span");
	searchIcon.className = "scp-search-icon";
	searchIcon.innerHTML = renderStudioIcon("search", 15, StudioTokens.colors.textMuted);

	const input = document.createElement("input");
	input.type = "text";
	input.className = "scp-input";
	input.setAttribute("aria-label", "Buscar comando");
	input.setAttribute("role", "combobox");
	input.setAttribute("aria-autocomplete", "list");
	input.setAttribute("aria-expanded", "true");
	input.setAttribute("aria-controls", listboxId);
	input.placeholder = "Escribe una acción: añadir texto, código, timeline…";

	const escHint = document.createElement("span");
	escHint.textContent = "Esc";
	escHint.className = "scp-kbd";

	searchWrap.append(searchIcon, input, escHint);

	// Results listbox
	const listbox = document.createElement("div");
	listbox.id = listboxId;
	listbox.className = "custom-scrollbar scp-listbox";
	listbox.setAttribute("role", "listbox");
	listbox.setAttribute("aria-label", "Comandos disponibles");

	dialog.append(searchWrap, listbox);
	backdrop.appendChild(dialog);

	const close = () => {
		if (closed) return;
		closed = true;
		backdrop.remove();
		if (previousFocus && previousFocus.isConnected) {
			previousFocus.focus();
		}
		onClose?.();
	};

	const executeResult = (item: StudioCommandSearchResult) => {
		if (item.reason !== null) return;
		if (item.command.confirm && pendingConfirmId !== item.command.id) {
			pendingConfirmId = item.command.id;
			renderResults();
			return;
		}
		close();
		item.command.run(host);
	};

	const updateActiveHighlight = () => {
		const options = listbox.querySelectorAll<HTMLElement>('[role="option"]');
		let activeOptionId = "";
		options.forEach((opt, idx) => {
			const isActive = idx === activeIndex;
			opt.setAttribute("aria-selected", String(isActive));
			opt.classList.toggle("is-active", isActive);
			if (isActive) {
				activeOptionId = opt.id;
				if (typeof opt.scrollIntoView === "function") {
					opt.scrollIntoView({ block: "nearest" });
				}
			}
		});
		if (activeOptionId) {
			input.setAttribute("aria-activedescendant", activeOptionId);
		} else {
			input.removeAttribute("aria-activedescendant");
		}
	};

	const renderResults = () => {
		currentResults = searchStudioCommands(commands, host, input.value).slice(0, MAX_RESULTS);
		if (activeIndex >= currentResults.length) {
			activeIndex = Math.max(0, currentResults.length - 1);
		}
		if (pendingConfirmId && !currentResults.some((r) => r.command.id === pendingConfirmId)) {
			pendingConfirmId = null;
		}

		listbox.textContent = "";

		if (currentResults.length === 0) {
			const empty = document.createElement("div");
			empty.className = "scp-empty";
			empty.textContent = "Sin comandos que coincidan";
			listbox.appendChild(empty);
			input.removeAttribute("aria-activedescendant");
			return;
		}

		currentResults.forEach((item, idx) => {
			const { command, reason } = item;
			const isUnavailable = reason !== null;
			const isActive = idx === activeIndex;
			const isConfirming = !isUnavailable && pendingConfirmId === command.id;

			const row = document.createElement("div");
			row.id = `${listboxId}-opt-${idx}`;
			row.className = isActive ? "scp-row is-active" : "scp-row";
			row.setAttribute("role", "option");
			row.dataset.commandId = command.id;
			row.setAttribute("aria-selected", String(isActive));
			if (isUnavailable) {
				row.setAttribute("aria-disabled", "true");
			}

			const mainLine = document.createElement("div");
			mainLine.className = "scp-row-main";

			const leftPart = document.createElement("div");
			leftPart.className = "scp-row-left";

			const titleEl = document.createElement("span");
			titleEl.className = "scp-row-title";
			titleEl.textContent = command.title;

			const categoryEl = document.createElement("span");
			categoryEl.className = "scp-row-cat";
			categoryEl.textContent = command.category;

			leftPart.append(titleEl, categoryEl);
			mainLine.appendChild(leftPart);

			if (command.shortcut) {
				const shortcutEl = document.createElement("span");
				shortcutEl.className = "scp-row-shortcut";
				shortcutEl.textContent = command.shortcut;
				mainLine.appendChild(shortcutEl);
			}

			row.appendChild(mainLine);

			if (isUnavailable) {
				const reasonEl = document.createElement("div");
				reasonEl.className = "scp-row-reason";
				reasonEl.textContent = reason;
				row.appendChild(reasonEl);
			} else if (isConfirming) {
				const confirmBar = document.createElement("div");
				confirmBar.className = "scp-confirm-bar";

				const confirmText = document.createElement("span");
				confirmText.className = "scp-confirm-text";
				confirmText.textContent = "¿Seguro? Enter confirma, Esc cancela";

				const actions = document.createElement("div");
				actions.className = "scp-confirm-actions";

				const confirmBtn = document.createElement("button");
				confirmBtn.type = "button";
				confirmBtn.className = "scp-confirm-btn";
				confirmBtn.textContent = "Confirmar";
				confirmBtn.onclick = (ev) => {
					ev.stopPropagation();
					close();
					command.run(host);
				};

				const cancelBtn = document.createElement("button");
				cancelBtn.type = "button";
				cancelBtn.className = "scp-cancel-btn";
				cancelBtn.textContent = "Cancelar";
				cancelBtn.onclick = (ev) => {
					ev.stopPropagation();
					pendingConfirmId = null;
					renderResults();
					input.focus();
				};

				actions.append(confirmBtn, cancelBtn);
				confirmBar.append(confirmText, actions);
				row.appendChild(confirmBar);
			}

			row.onmouseenter = () => {
				if (activeIndex !== idx) {
					activeIndex = idx;
					updateActiveHighlight();
				}
			};
			row.onclick = () => {
				if (isUnavailable) return;
				activeIndex = idx;
				executeResult(item);
			};

			listbox.appendChild(row);
		});

		updateActiveHighlight();
	};

	input.addEventListener("input", () => {
		activeIndex = 0;
		pendingConfirmId = null;
		renderResults();
	});

	dialog.addEventListener("keydown", (e: KeyboardEvent) => {
		if (e.key === "ArrowDown") {
			e.preventDefault();
			e.stopPropagation();
			if (currentResults.length > 0) {
				activeIndex = (activeIndex + 1) % currentResults.length;
				if (pendingConfirmId && currentResults[activeIndex]?.command.id !== pendingConfirmId) {
					pendingConfirmId = null;
					renderResults();
				} else {
					updateActiveHighlight();
				}
			}
			return;
		}
		if (e.key === "ArrowUp") {
			e.preventDefault();
			e.stopPropagation();
			if (currentResults.length > 0) {
				activeIndex = (activeIndex - 1 + currentResults.length) % currentResults.length;
				if (pendingConfirmId && currentResults[activeIndex]?.command.id !== pendingConfirmId) {
					pendingConfirmId = null;
					renderResults();
				} else {
					updateActiveHighlight();
				}
			}
			return;
		}
		if (e.key === "Enter") {
			e.preventDefault();
			e.stopPropagation();
			const selected = currentResults[activeIndex];
			if (selected) executeResult(selected);
			return;
		}
		if (e.key === "Escape") {
			e.preventDefault();
			e.stopPropagation();
			if (pendingConfirmId !== null) {
				pendingConfirmId = null;
				renderResults();
				input.focus();
				return;
			}
			close();
		}
	});

	backdrop.addEventListener("mousedown", (e: MouseEvent) => {
		if (e.target === backdrop) {
			close();
		}
	});

	root.appendChild(backdrop);
	renderResults();
	input.focus();

	return {
		close,
		element: dialog,
	};
}
