import { FEEDBACK_CHOICES, FEEDBACK_LABELS, INSIGHT_PERIODS, type GameInsights, type InsightPeriod } from "../../../../server/shared/platformContract";
import type { PlatformMap } from "../../platform/api";
import { fetchInsights, funnelPercent, openCreatorAuth, privateMetric } from "../../platform/creator";
import { dialogHeader, openDialog } from "../platform/dialog";
import { createButton, createElement } from "../platform/dom";
import "./creator.css";

export function openInsightsDialog(map: PlatformMap): void {
	const title = `Estadísticas de ${map.name}`; const dialog = openDialog({ label: title }); const body = createElement("div", "pf-dialog-body"); const controls = createElement("div", "pf-row"); const period = createElement("select", "pf-input creator-select"); period.setAttribute("aria-label", "Período"); for (const day of INSIGHT_PERIODS) period.add(new Option(`${day} días`, String(day))); period.value = "28"; const version = createElement("select", "pf-input creator-select"); version.setAttribute("aria-label", "Versión"); version.add(new Option("Todas las versiones", "")); controls.append(period, version); const results = createElement("div", "pf-stack"); results.setAttribute("aria-live", "polite"); body.append(controls, results); dialog.panel.append(dialogHeader(title, () => dialog.close()), body);
	let request = 0; const load = async () => { const current = ++request; results.replaceChildren(createElement("p", "pf-muted", "Cargando…")); try { const data = await fetchInsights(map.id, Number(period.value) as InsightPeriod, version.value ? Number(version.value) : null); if (current !== request) return; const selected = version.value; version.replaceChildren(new Option("Todas las versiones", ""), ...data.versions.map((v) => new Option(`Versión ${v}`, String(v)))); version.value = selected; show(data); } catch (err) { if (current !== request) return; const message = err instanceof Error ? err.message : "No se pudieron cargar las estadísticas."; results.replaceChildren(createElement("p", "pf-error", message), createButton("pf-btn", message.includes("Sesi") ? "Entrar" : "Reintentar", message.includes("Sesi") ? () => openCreatorAuth(() => void load()) : () => void load())); } };
	function show(data: GameInsights) {
		results.replaceChildren();
		const funnel = data.funnel;
		if (!funnel.impression && !funnel.join_ok) results.append(createElement("p", "", "Todavía no hay actividad en este período."));
		const steps: Array<[string, number]> = [["Se mostró", funnel.impression], ["Abrieron la ficha", funnel.open], ["Intentaron entrar", funnel.join_attempt], ["Entraron", funnel.join_ok]];
		const max = Math.max(1, ...steps.map((step) => step[1]));
		const list = createElement("div", "creator-steps");
		steps.forEach(([label, value], index) => {
			const before = index ? steps[index - 1]![1] : 0;
			const row = createElement("div", "creator-step");
			const bar = createElement("div", "creator-bar");
			const fill = createElement("div", "creator-bar-fill");
			fill.style.width = `${value / max * 100}%`;
			bar.append(fill);
			row.append(createElement("span", "", label), createElement("strong", "", before ? `${value} (${funnelPercent(value, before)})` : String(value)), bar);
			list.append(row);
		});
		const facts = createElement("dl", "creator-facts");
		const fact = (label: string, value: string) => { const item = createElement("div"); item.append(createElement("dt", "", label), createElement("dd", "", value)); facts.append(item); };
		if (data.uniquePlayers !== null) fact("Personas distintas", privateMetric(data.uniquePlayers));
		if (data.medianMinutes !== null) fact("Duración mediana", privateMetric(data.medianMinutes, " min"));
		fact("Favoritos", String(data.favorites));
		if (data.opinions !== null) fact("Opiniones", FEEDBACK_CHOICES.map((choice) => `${FEEDBACK_LABELS[choice]}: ${data.opinions![choice]}`).join(", "));
		results.append(list, facts);
		if (data.uniquePlayers === null || data.medianMinutes === null || data.opinions === null) results.append(createElement("p", "pf-muted", "Las personas distintas, la duración y las opiniones aparecen cuando hay al menos 5 personas."));
		for (const note of data.notes) results.append(createElement("p", "pf-muted", note)); results.append(createElement("p", "pf-muted", "Son sumas y no muestran a nadie en particular."));
		const heading = createElement("h3", "pf-subtitle", "Actividad diaria"); results.append(heading); if (!data.daily.length) { results.append(createElement("p", "pf-muted", "Todavía no hay datos diarios.")); return; }
		if (data.daily.length > 2) {
			const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("viewBox", "0 0 600 120"); svg.setAttribute("aria-hidden", "true"); svg.classList.add("creator-chart"); const peak = Math.max(1, ...data.daily.map((d) => Math.max(d.open, d.join_ok))); for (const [key, color] of [["open", "#8d63f5"], ["join_ok", "#5ce1e6"]] as const) { const line = document.createElementNS(svg.namespaceURI, "polyline"); line.setAttribute("points", data.daily.map((d, i) => `${data.daily.length === 1 ? 300 : i * 600 / (data.daily.length - 1)},${110 - d[key] / peak * 100}`).join(" ")); line.setAttribute("fill", "none"); line.setAttribute("stroke", color); line.setAttribute("stroke-width", "3"); svg.append(line); } results.append(svg);
		}
		const table = createElement("table", "creator-table"); const caption = createElement("caption", "", "Actividad diaria: fichas abiertas y cargas"); table.append(caption); const head = createElement("tr"); for (const text of ["Día", "Ficha abierta", "Cargó"]) head.append(createElement("th", "", text)); table.append(head); for (const day of data.daily) { const row = createElement("tr"); for (const value of [day.day, String(day.open), String(day.join_ok)]) row.append(createElement("td", "", value)); table.append(row); } results.append(table);
	} period.onchange = () => void load(); version.onchange = () => void load(); void load();
}
