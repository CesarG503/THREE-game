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
	backdrop.style.cssText = `
		position: fixed;
		inset: 0;
		z-index: 2500;
		background: rgba(5, 7, 11, 0.56);
		display: flex;
		align-items: flex-start;
		justify-content: center;
		padding: 64px 16px 24px;
		font-family: ${StudioTokens.typography.fontFamily};
	`;

	const dialog = document.createElement("div");
	dialog.className = "studio-command-palette-dialog";
	dialog.setAttribute("role", "dialog");
	dialog.setAttribute("aria-modal", "true");
	dialog.setAttribute("aria-label", "Paleta de comandos");
	dialog.style.cssText = `
		width: min(620px, 100%);
		max-height: min(520px, calc(100vh - 96px));
		background: ${StudioTokens.colors.surface2};
		border: 1px solid ${StudioTokens.colors.borderStrong};
		border-radius: ${StudioTokens.radii.lg};
		box-shadow: ${StudioTokens.shadows.dropdown};
		display: flex;
		flex-direction: column;
		overflow: hidden;
		color: ${StudioTokens.colors.textPrimary};
	`;

	// Search header
	const searchWrap = document.createElement("div");
	searchWrap.style.cssText = `
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 12px 14px;
		border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};
		background: ${StudioTokens.colors.surface1};
	`;

	const searchIcon = document.createElement("span");
	searchIcon.style.cssText = "display: inline-flex; align-items: center; flex-shrink: 0;";
	searchIcon.innerHTML = renderStudioIcon("search", 15, StudioTokens.colors.textMuted);

	const input = document.createElement("input");
	input.type = "text";
	input.setAttribute("aria-label", "Buscar comando");
	input.setAttribute("role", "combobox");
	input.setAttribute("aria-autocomplete", "list");
	input.setAttribute("aria-expanded", "true");
	input.setAttribute("aria-controls", listboxId);
	input.placeholder = "Escribe una acción: añadir texto, código, timeline…";
	input.style.cssText = `
		flex: 1;
		min-width: 0;
		background: transparent;
		border: none;
		outline: none;
		color: ${StudioTokens.colors.textPrimary};
		font-family: ${StudioTokens.typography.fontFamily};
		font-size: ${StudioTokens.typography.sizeLg};
	`;

	const escHint = document.createElement("span");
	escHint.textContent = "Esc";
	escHint.style.cssText = `
		font-family: ${StudioTokens.typography.fontMono};
		font-size: ${StudioTokens.typography.sizeXs};
		color: ${StudioTokens.colors.textMuted};
		background: ${StudioTokens.colors.surface2};
		border: 1px solid ${StudioTokens.colors.borderSubtle};
		border-radius: ${StudioTokens.radii.sm};
		padding: 2px 6px;
		flex-shrink: 0;
	`;

	searchWrap.append(searchIcon, input, escHint);

	// Results listbox
	const listbox = document.createElement("div");
	listbox.id = listboxId;
	listbox.className = "custom-scrollbar";
	listbox.setAttribute("role", "listbox");
	listbox.setAttribute("aria-label", "Comandos disponibles");
	listbox.style.cssText = `
		flex: 1;
		overflow-y: auto;
		padding: 6px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	`;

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
			const isDisabled = opt.getAttribute("aria-disabled") === "true";
			opt.setAttribute("aria-selected", String(isActive));
			opt.style.background = isActive ? StudioTokens.colors.surfaceActive : "transparent";
			opt.style.borderColor = isActive
				? (isDisabled ? StudioTokens.colors.borderNormal : StudioTokens.colors.accentBorder)
				: "transparent";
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
			empty.textContent = "Sin comandos que coincidan";
			empty.style.cssText = `
				padding: 20px 12px;
				text-align: center;
				font-size: ${StudioTokens.typography.sizeMd};
				color: ${StudioTokens.colors.textMuted};
			`;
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
			row.setAttribute("role", "option");
			row.dataset.commandId = command.id;
			row.setAttribute("aria-selected", String(isActive));
			if (isUnavailable) {
				row.setAttribute("aria-disabled", "true");
			}
			row.style.cssText = `
				display: flex;
				flex-direction: column;
				gap: 3px;
				padding: 8px 10px;
				border-radius: ${StudioTokens.radii.md};
				border: 1px solid ${isActive ? (isUnavailable ? StudioTokens.colors.borderNormal : StudioTokens.colors.accentBorder) : "transparent"};
				background: ${isActive ? StudioTokens.colors.surfaceActive : "transparent"};
				opacity: ${isUnavailable ? "0.52" : "1"};
				cursor: ${isUnavailable ? "not-allowed" : "pointer"};
				transition: ${StudioTokens.transitions.fast};
			`;

			const mainLine = document.createElement("div");
			mainLine.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 10px;";

			const leftPart = document.createElement("div");
			leftPart.style.cssText = "display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1;";

			const titleEl = document.createElement("span");
			titleEl.textContent = command.title;
			titleEl.style.cssText = `
				font-size: ${StudioTokens.typography.sizeMd};
				font-weight: ${StudioTokens.typography.weightSemiBold};
				color: ${isUnavailable ? StudioTokens.colors.textSecondary : StudioTokens.colors.textPrimary};
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
			`;

			const categoryEl = document.createElement("span");
			categoryEl.textContent = command.category;
			categoryEl.style.cssText = `
				font-size: ${StudioTokens.typography.sizeXs};
				color: ${StudioTokens.colors.textSecondary};
				background: ${StudioTokens.colors.surface1};
				border: 1px solid ${StudioTokens.colors.borderSubtle};
				border-radius: ${StudioTokens.radii.pill};
				padding: 1px 7px;
				flex-shrink: 0;
			`;

			leftPart.append(titleEl, categoryEl);
			mainLine.appendChild(leftPart);

			if (command.shortcut) {
				const shortcutEl = document.createElement("span");
				shortcutEl.textContent = command.shortcut;
				shortcutEl.style.cssText = `
					font-family: ${StudioTokens.typography.fontMono};
					font-size: ${StudioTokens.typography.sizeXs};
					color: ${StudioTokens.colors.textMuted};
					background: ${StudioTokens.colors.surface1};
					border: 1px solid ${StudioTokens.colors.borderSubtle};
					border-radius: ${StudioTokens.radii.sm};
					padding: 2px 6px;
					flex-shrink: 0;
				`;
				mainLine.appendChild(shortcutEl);
			}

			row.appendChild(mainLine);

			if (isUnavailable) {
				const reasonEl = document.createElement("div");
				reasonEl.textContent = reason;
				reasonEl.style.cssText = `
					font-size: ${StudioTokens.typography.sizeSm};
					color: ${StudioTokens.colors.textMuted};
				`;
				row.appendChild(reasonEl);
			} else if (isConfirming) {
				const confirmBar = document.createElement("div");
				confirmBar.style.cssText = `
					display: flex;
					align-items: center;
					justify-content: space-between;
					gap: 8px;
					margin-top: 4px;
					padding: 5px 8px;
					border-radius: ${StudioTokens.radii.sm};
					background: ${StudioTokens.colors.dangerBg};
					border: 1px solid ${StudioTokens.colors.danger};
				`;

				const confirmText = document.createElement("span");
				confirmText.textContent = "¿Seguro? Enter confirma, Esc cancela";
				confirmText.style.cssText = `
					font-size: ${StudioTokens.typography.sizeSm};
					font-weight: ${StudioTokens.typography.weightSemiBold};
					color: ${StudioTokens.colors.danger};
				`;

				const actions = document.createElement("div");
				actions.style.cssText = "display: flex; align-items: center; gap: 6px;";

				const confirmBtn = document.createElement("button");
				confirmBtn.type = "button";
				confirmBtn.textContent = "Confirmar";
				confirmBtn.style.cssText = `
					background: ${StudioTokens.colors.danger};
					color: #ffffff;
					border: none;
					border-radius: ${StudioTokens.radii.xs};
					padding: 2px 8px;
					font-size: ${StudioTokens.typography.sizeXs};
					font-weight: ${StudioTokens.typography.weightBold};
					cursor: pointer;
				`;
				confirmBtn.onclick = (ev) => {
					ev.stopPropagation();
					close();
					command.run(host);
				};

				const cancelBtn = document.createElement("button");
				cancelBtn.type = "button";
				cancelBtn.textContent = "Cancelar";
				cancelBtn.style.cssText = `
					background: ${StudioTokens.colors.surface2};
					color: ${StudioTokens.colors.textSecondary};
					border: 1px solid ${StudioTokens.colors.borderNormal};
					border-radius: ${StudioTokens.radii.xs};
					padding: 2px 8px;
					font-size: ${StudioTokens.typography.sizeXs};
					cursor: pointer;
				`;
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
