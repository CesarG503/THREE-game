import { applyVpConfigGroup, createVpButton, injectVpSystemStyles } from "@viper/ui-components";
import { GENRES, GENRE_LABELS, type PlatformSettings } from "../../../../server/shared/platformContract";
import type { StoredAuthSession } from "../../platform/auth";
import { fetchSocial, saveSettings } from "../../platform/creator";
import { forgetPersonalization } from "../../platform/discover";
import { isTelemetryEnabled, setTelemetryEnabled } from "../../platform/telemetry";
import { createButton, createElement } from "../platform/dom";

export function renderPreferences({ auth, openAuth }: { auth: StoredAuthSession | null; openAuth: () => void }): HTMLElement {
	injectVpSystemStyles();
	const root = createElement("div", "creator-view pf-stack");

	const usage = createElement("section", "pf-stack");
	const usageHead = createElement("h2", "vp-config-group-head", "Datos de uso");
	usage.append(usageHead);
	applyVpConfigGroup(usage, usageHead, "info", "var(--vp-amber)");

	const usageLabel = createElement("label", "vp-check-row");
	usageLabel.append(createElement("span", "", "Compartir datos de uso"));
	const usageInput = createElement("input", "vp-check");
	usageInput.type = "checkbox";
	usageInput.checked = isTelemetryEnabled();
	const gpc = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
	usageInput.disabled = gpc;
	usageInput.onchange = () => setTelemetryEnabled(usageInput.checked);
	usageLabel.append(usageInput);
	usage.append(
		usageLabel,
		createElement("p", "pf-muted", "Se cuentan eventos de juegos y códigos de fallas del motor. No se envían nombres, mensajes ni detalles personales."),
	);
	if (gpc) usage.append(createElement("p", "pf-muted", "Los datos de uso están apagados por Global Privacy Control del navegador."));

	if (!auth) {
		const guestCard = createElement("section", "pf-stack");
		const guestHead = createElement("h2", "vp-config-group-head", "Preferencias y privacidad");
		guestCard.append(guestHead);
		applyVpConfigGroup(guestCard, guestHead, "shield", "var(--vp-cyan)");
		guestCard.append(
			createElement("p", "pf-muted", "Entrá para cambiar tus preferencias de sugerencias y privacidad."),
			createVpButton({ label: "Entrar", variant: "primary", icon: "login", onClick: openAuth }),
		);
		root.append(guestCard, usage);
		return root;
	}

	const content = createElement("div", "pf-stack");
	content.setAttribute("aria-live", "polite");
	root.append(content, usage);

	let settings: PlatformSettings;
	const load = async () => {
		content.replaceChildren(createElement("p", "pf-muted", "Cargando…"));
		try {
			settings = (await fetchSocial()).settings;
			render();
		} catch (error) {
			const message = error instanceof Error ? error.message : "No se pudieron cargar los ajustes.";
			content.replaceChildren(
				createElement("p", "pf-error", message),
				createButton("pf-btn", message.includes("Sesi") ? "Entrar" : "Reintentar", message.includes("Sesi") ? openAuth : () => void load()),
			);
		}
	};

	const save = async (patch: Partial<PlatformSettings>) => {
		try {
			settings = await saveSettings(patch);
			render();
		} catch (error) {
			const message = error instanceof Error ? error.message : "No se pudo guardar.";
			const old = content.querySelector(".creator-status");
			old?.remove();
			const status = createElement("div", "creator-status pf-stack");
			status.append(
				createElement("p", "pf-error", message),
				createButton("pf-btn", message.includes("Sesi") ? "Entrar" : "Reintentar", message.includes("Sesi") ? openAuth : () => void save(patch)),
			);
			content.prepend(status);
		}
	};

	function render() {
		const active = document.activeElement as HTMLElement | null;
		const focusKey = content.contains(active) ? active?.dataset.focus : undefined;
		content.replaceChildren();

		const toggle = (label: string, checked: boolean, key: string, change: (checked: boolean) => void) => {
			const row = createElement("label", "vp-check-row");
			row.append(createElement("span", "", label));
			const input = createElement("input", "vp-check");
			input.type = "checkbox";
			input.checked = checked;
			input.dataset.focus = key;
			input.onchange = () => change(input.checked);
			row.append(input);
			return row;
		};

		const suggestions = createElement("section", "pf-stack");
		const sugHead = createElement("h2", "vp-config-group-head", "Sugerencias");
		suggestions.append(sugHead);
		applyVpConfigGroup(suggestions, sugHead, "sparkles", "var(--vp-purple)");
		suggestions.append(
			toggle("Personalizar sugerencias", settings.personalization, "personalization", (value) => void save({ personalization: value })),
			createElement("p", "pf-muted", settings.personalization ? "Elegí los géneros que te gustan:" : "Al activarlo, Discover suma una fila «Para vos» según tus favoritos y los géneros que elijas. Los cambios se guardan solos."),
		);

		const chips = createElement("div", "pf-row");
		for (const genre of GENRES) {
			const chip = createButton("pf-chip", GENRE_LABELS[genre], () =>
				void save({
					likedGenres: settings.likedGenres.includes(genre)
						? settings.likedGenres.filter((g) => g !== genre)
						: [...settings.likedGenres, genre],
				}),
			);
			chip.dataset.focus = genre;
			chip.setAttribute("aria-pressed", String(settings.likedGenres.includes(genre)));
			chips.append(chip);
		}
		if (settings.personalization) suggestions.append(chips);

		const confirm = createElement("div", "pf-row creator-forget-confirm");
		confirm.hidden = true;
		const forget = createVpButton({
			label: "Olvidar mis preferencias",
			variant: "tinted",
			accent: "var(--vp-red)",
			size: "sm",
			icon: "delete",
			onClick: () => { confirm.hidden = false; },
		});
		confirm.append(
			createElement("span", "", "¿Olvidar tus preferencias?"),
			createVpButton({
				label: "Sí, olvidar",
				variant: "danger",
				size: "sm",
				onClick: async () => {
					try {
						await forgetPersonalization();
						await load();
					} catch (error) {
						confirm.append(createElement("p", "pf-error", error instanceof Error ? error.message : "No se pudo olvidar."));
					}
				},
			}),
			createVpButton({
				label: "Cancelar",
				variant: "secondary",
				size: "sm",
				onClick: () => { confirm.hidden = true; forget.focus(); },
			}),
		);
		const forgetRow = createElement("div", "pf-row");
		forgetRow.append(forget);
		suggestions.append(forgetRow, confirm);

		const privacy = createElement("section", "pf-stack");
		const privHead = createElement("h2", "vp-config-group-head", "Privacidad");
		privacy.append(privHead);
		applyVpConfigGroup(privacy, privHead, "shield", "var(--vp-cyan)");

		const presenceLabel = createElement("label", "vp-field");
		presenceLabel.append(createElement("span", "vp-field-label", "Presencia"));
		const presence = createElement("select", "vp-select creator-select");
		presence.dataset.focus = "presence";
		for (const [value, label] of [["ONLINE", "En línea"], ["DND", "No molestar"], ["INVISIBLE", "Invisible"]]) {
			presence.add(new Option(label, value));
		}
		presence.value = settings.presence;
		presence.onchange = () => void save({ presence: presence.value as PlatformSettings["presence"] });
		presenceLabel.append(presence);

		privacy.append(
			presenceLabel,
			toggle("Mostrar qué juego estoy jugando", settings.showGame, "showGame", (value) => void save({ showGame: value })),
			toggle("Permitir solicitudes de amistad", settings.allowRequests, "allowRequests", (value) => void save({ allowRequests: value })),
			toggle("Permitir invitaciones", settings.allowInvites, "allowInvites", (value) => void save({ allowInvites: value })),
		);

		content.append(suggestions, privacy);
		if (focusKey) content.querySelector<HTMLElement>(`[data-focus="${focusKey}"]`)?.focus();
	}

	void load();
	return root;
}
