import { createVpRadio, injectVpSystemStyles } from "@viper/ui-components";
import { REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason } from "../../../../server/shared/platformContract";
import { apiFetch } from "../../platform/api";
import { social } from "../../platform/social";
import { dialogHeader, openDialog } from "../platform/dialog";
import { createButton, createElement } from "../platform/dom";

export function openReportDialog({ type, id, label }: { type: "user" | "map"; id: string; label: string }): void {
	injectVpSystemStyles();
	const dialog = openDialog({ label: "Reportar" });
	const body = createElement("div", "pf-dialog-body social-report");
	dialog.panel.append(dialogHeader("Reportar", () => dialog.close()), body);
	const name = createElement("p", "", label); name.dir = "auto"; body.append(name);
	const form = createElement("form", "pf-stack");
	const fieldset = createElement("fieldset", "social-reasons pf-stack"); fieldset.append(createElement("legend", "pf-subtitle", "Elegí un motivo"));
	for (const reason of REPORT_REASONS.filter((value) => type === "map" ? value !== "harassment" && value !== "impersonation" : value !== "broken")) {
		const option = createElement("label", "vp-radio-row");
		const radio = createVpRadio({ name: "reason", value: reason });
		radio.required = true;
		option.append(radio, createElement("span", "", REPORT_REASON_LABELS[reason]));
		fieldset.append(option);
	}
	const field = createElement("label", "pf-field", "Detalle opcional"); const detail = createElement("textarea", "pf-input"); detail.maxLength = 500; const count = createElement("span", "pf-muted", "0 / 500"); detail.setAttribute("aria-describedby", "social-report-count"); count.id = "social-report-count"; detail.oninput = () => { count.textContent = `${detail.value.length} / 500`; }; field.append(detail, count);
	const result = createElement("p", "pf-error"); result.setAttribute("aria-live", "polite");
	const submit = createButton("pf-btn is-primary", "Enviar", () => {}); submit.type = "submit";
	form.append(fieldset, field, result, submit); body.append(form);
	form.onsubmit = (event) => {
		event.preventDefault(); const reason = new FormData(form).get("reason") as ReportReason | null; if (!reason) return;
		submit.disabled = true; result.textContent = "";
		void apiFetch("/reports", { method: "POST", body: JSON.stringify({ targetType: type, targetId: id, reason, details: detail.value }) }).then(() => {
			form.replaceChildren(); const thanks = createElement("p", "", "Gracias. El reporte quedó guardado para que lo revise el equipo."); thanks.setAttribute("role", "status"); form.append(thanks);
			if (type === "user") { const block = createButton("pf-btn", "Bloquear", () => { block.disabled = true; void social.block(id).then(() => { block.textContent = "Bloqueada"; }).catch((error: unknown) => { block.disabled = false; result.textContent = error instanceof Error ? error.message : "No se pudo bloquear."; }); }); form.append(block, result); }
		}).catch((error: unknown) => { result.textContent = error instanceof Error ? error.message : "No se pudo enviar. Reintentá."; submit.disabled = false; });
	};
}
