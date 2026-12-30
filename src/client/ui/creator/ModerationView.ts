import { applyVpConfigGroup, createVpBadge, createVpButton, injectVpSystemStyles } from "@viper/ui-components";
import { ENGINE_AREA_LABELS, INSIGHT_PERIODS, REPORT_REASON_LABELS, type InsightPeriod, type ReportDto } from "../../../../server/shared/platformContract";
import { fetchEngineHealth, fetchReports, openCreatorAuth, resolveReport } from "../../platform/creator";
import { createButton, createElement } from "../platform/dom";

export function renderModeration(): HTMLElement {
	injectVpSystemStyles();
	const root = createElement("div", "creator-view pf-stack");

	const reports = createElement("section", "pf-stack");
	reports.setAttribute("aria-live", "polite");
	const reportsHead = createElement("h2", "vp-config-group-head", "Reportes");
	reportsHead.tabIndex = -1;
	reports.append(reportsHead);
	applyVpConfigGroup(reports, reportsHead, "flag", "var(--vp-red)");

	const reportsList = createElement("div", "pf-stack");
	reports.append(reportsList);

	const health = createElement("section", "pf-stack");
	const healthHead = createElement("h2", "vp-config-group-head", "Salud del motor");
	health.append(healthHead);
	applyVpConfigGroup(health, healthHead, "sliders", "var(--vp-cyan)");

	const period = createElement("select", "vp-select creator-select");
	period.setAttribute("aria-label", "Período de salud del motor");
	for (const day of INSIGHT_PERIODS) period.add(new Option(`${day} días`, String(day)));
	period.value = "28";
	const healthResult = createElement("div", "pf-stack");
	healthResult.setAttribute("aria-live", "polite");
	health.append(period, healthResult);

	root.append(reports, health);

	let items: ReportDto[] = [];
	let cursor: string | null = null;
	const errorText = (error: unknown) => {
		const message = error instanceof Error ? error.message : "No se pudieron cargar los datos.";
		return /404|no tenés acceso|no encontrado/i.test(message) ? "No tenés acceso" : message;
	};

	const load = async (more = false) => {
		if (!more) reportsList.replaceChildren(createElement("p", "pf-muted", "Cargando…"));
		try {
			const page = await fetchReports(more ? cursor : null);
			items = more ? [...items, ...page.reports] : page.reports;
			cursor = page.nextCursor;
			render();
		} catch (error) {
			const message = errorText(error);
			reportsList.replaceChildren(createElement("p", "pf-error", message));
			if (message !== "No tenés acceso") {
				reportsList.append(
					createButton("pf-btn", message.includes("Sesi") ? "Entrar" : "Reintentar", message.includes("Sesi") ? () => openCreatorAuth(() => void load()) : () => void load(more)),
				);
			}
		}
	};

	function render() {
		const focused = (document.activeElement as HTMLElement | null)?.dataset.report;
		reportsList.replaceChildren();
		if (!items.length) reportsList.append(createElement("p", "pf-muted", "No hay reportes."));

		for (const item of items) {
			const row = createElement("article", "creator-report pf-stack");
			const headRow = createElement("div", "creator-report-head");
			headRow.append(
				createElement("h3", "pf-subtitle", REPORT_REASON_LABELS[item.reason]),
				createVpBadge({
					text: item.status === "OPEN" ? "Abierto" : item.status === "RESOLVED" ? "Resuelto" : "Descartado",
					tone: item.status === "OPEN" ? "warning" : item.status === "RESOLVED" ? "success" : "muted",
					size: "compact",
				}),
			);
			const target = item.targetSlug ? createElement("a", "", item.targetLabel) : createElement("span", "", item.targetLabel);
			target.dir = "auto";
			if (target instanceof HTMLAnchorElement) target.href = `/?juego=${encodeURIComponent(item.targetSlug!)}`;
			row.append(headRow, target);

			if (item.details) {
				const detail = createElement("p", "", item.details);
				detail.dir = "auto";
				row.append(detail);
			}
			const reporter = createElement("p", "pf-muted", `Reportó: ${item.reporter?.displayName || item.reporter?.username || "Sin indicar"}`);
			reporter.dir = "auto";
			row.append(reporter);
			if (item.resolution) {
				const resolution = createElement("p", "", `Nota: ${item.resolution}`);
				resolution.dir = "auto";
				row.append(resolution);
			}
			if (item.status === "OPEN") {
				const label = createElement("label", "vp-field");
				label.append(createElement("span", "vp-field-label", "Nota opcional"));
				const note = createElement("textarea", "vp-textarea");
				note.maxLength = 500;
				label.append(note);

				const actions = createElement("div", "pf-row");
				const message = createElement("p", "pf-error");
				message.hidden = true;
				const act = async (status: "RESOLVED" | "DISMISSED") => {
					for (const button of actions.querySelectorAll("button")) button.disabled = true;
					try {
						await resolveReport(item.id, status, note.value);
						item.status = status;
						item.resolution = note.value.trim() || null;
						render();
					} catch (error) {
						message.hidden = false;
						message.textContent = errorText(error);
						if (message.textContent.includes("Sesi") && !actions.querySelector("[data-login]")) {
							const login = createVpButton({
								label: "Entrar",
								variant: "secondary",
								size: "sm",
								icon: "login",
								onClick: () => openCreatorAuth(() => { login.remove(); message.textContent = "Sesión iniciada. Probá de nuevo."; }),
							});
							login.dataset.login = "true";
							actions.append(login);
						}
						for (const button of actions.querySelectorAll("button")) button.disabled = false;
					}
				};
				const resolve = createVpButton({
					label: "Resolver",
					variant: "success",
					size: "sm",
					icon: "check",
					onClick: () => void act("RESOLVED"),
				});
				resolve.dataset.report = item.id;
				actions.append(
					resolve,
					createVpButton({
						label: "Descartar",
						variant: "secondary",
						size: "sm",
						icon: "close",
						onClick: () => void act("DISMISSED"),
					}),
				);
				row.append(label, actions, message);
			}
			reportsList.append(row);
		}

		if (cursor) {
			const more = createVpButton({
				label: "Cargar más",
				variant: "secondary",
				size: "sm",
				onClick: () => void load(true),
			});
			more.dataset.report = "more";
			reportsList.append(more);
		}
		if (focused) (reportsList.querySelector<HTMLElement>(`[data-report="${CSS.escape(focused)}"]`) || reportsHead).focus();
	}

	const loadHealth = async () => {
		healthResult.replaceChildren(createElement("p", "pf-muted", "Cargando…"));
		try {
			const data = await fetchEngineHealth(Number(period.value) as InsightPeriod);
			healthResult.replaceChildren();
			if (!data.areas.length) {
				healthResult.append(createElement("p", "pf-muted", "No hay fallas registradas en este período."));
				return;
			}
			for (const area of data.areas) {
				const block = createElement("div", "creator-health-card pf-stack");
				block.append(createElement("h3", "pf-subtitle", `${ENGINE_AREA_LABELS[area.area]}: ${area.total}`));
				for (const code of area.codes) block.append(createElement("p", "pf-muted", `${code.code}: ${code.count}`));
				healthResult.append(block);
			}
		} catch (error) {
			const message = errorText(error);
			healthResult.replaceChildren(createElement("p", "pf-error", message));
			if (message !== "No tenés acceso") {
				healthResult.append(
					createButton("pf-btn", message.includes("Sesi") ? "Entrar" : "Reintentar", message.includes("Sesi") ? () => openCreatorAuth(() => void loadHealth()) : () => void loadHealth()),
				);
			}
		}
	};

	period.onchange = () => void loadHealth();
	void load();
	void loadHealth();
	return root;
}
