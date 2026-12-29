/**
 * Studio UI for agents (WebMCP): the «Agente» popover (mode, status, recent activity, revoke)
 * and the approval dialog. DOM APIs only, no innerHTML.
 */
import { createVpRadio, injectVpSystemStyles } from "@viper/ui-components";
import { WEBMCP_MODES, type AgentActivity, type StudioWebMCP, type WebMCPMode } from "./StudioWebMCP";

export function agentModeLabel(mode: WebMCPMode): string {
	return WEBMCP_MODES.find((m) => m.id === mode)?.label ?? mode;
}

export interface AgentPopoverOptions {
	anchor: HTMLElement;
	mountIn: HTMLElement;
	webmcp: StudioWebMCP;
	activity: () => AgentActivity[];
	onClose?(): void;
}

/** Popover to choose what agents may do. Returns a close function. */
export function openAgentPopover(options: AgentPopoverOptions): () => void {
	injectVpSystemStyles();
	const { webmcp, anchor } = options;
	const pop = document.createElement("div");
	pop.className = "viper-agent-pop";
	pop.setAttribute("role", "dialog");
	pop.setAttribute("aria-label", "Agentes (WebMCP)");

	const close = () => {
		unsubscribe();
		document.removeEventListener("pointerdown", onOutside, true);
		pop.remove();
		anchor.setAttribute("aria-expanded", "false");
		options.onClose?.();
	};
	const onOutside = (e: Event) => {
		if (!pop.contains(e.target as Node) && !anchor.contains(e.target as Node)) close();
	};
	pop.addEventListener("keydown", (e) => {
		if (e.key === "Escape") {
			e.preventDefault();
			close();
			anchor.focus();
		}
	});

	const build = () => {
		pop.replaceChildren();
		const h = document.createElement("h3");
		h.textContent = "Agentes en el Studio (WebMCP)";
		const intro = document.createElement("p");
		intro.textContent = webmcp.supported
			? "Un agente de tu navegador puede usar las herramientas del Studio. Tú decides cuánto puede hacer; todo queda en el historial."
			: "Este navegador no expone WebMCP. En Chrome, activa chrome://flags/#enable-webmcp-testing y reinicia. El Studio funciona igual sin agentes.";
		pop.append(h, intro);
		const group = document.createElement("div");
		group.setAttribute("role", "radiogroup");
		group.setAttribute("aria-label", "Permisos del agente");
		group.className = "vap-modes";
		for (const m of WEBMCP_MODES) {
			const label = document.createElement("label");
			label.className = "vap-mode vp-radio-row";
			const radio = createVpRadio({
				name: "viper-agent-mode", value: m.id, checked: webmcp.mode === m.id,
				disabled: !webmcp.supported && m.id !== "off",
				onChange: () => void webmcp.setMode(m.id),
			});
			const text = document.createElement("span");
			text.className = "vap-mode-text";
			const t = document.createElement("strong");
			t.textContent = m.label;
			const d = document.createElement("span");
			d.className = "vap-sub";
			d.textContent = m.description;
			text.append(t, d);
			label.append(radio, text);
			group.appendChild(label);
		}
		pop.appendChild(group);

		const status = document.createElement("p");
		status.setAttribute("role", "status");
		status.textContent = webmcp.registered.length
			? `${webmcp.registered.length} herramientas publicadas para agentes.`
			: webmcp.mode === "off"
				? "Ninguna herramienta publicada."
				: webmcp.supported
					? "Publicando herramientas…"
					: "WebMCP no disponible en este navegador.";
		if (webmcp.lastError) status.textContent += ` Error: ${webmcp.lastError}`;
		pop.appendChild(status);

		const recent = options.activity().slice(-6).reverse();
		if (recent.length) {
			const title = document.createElement("strong");
			title.textContent = "Actividad reciente del agente";
			const ul = document.createElement("ul");
			for (const a of recent) {
				const li = document.createElement("li");
				li.textContent = `${a.ok ? "✓" : "✕"} ${a.summary}`;
				ul.appendChild(li);
			}
			pop.append(title, ul);
		}

		if (webmcp.mode !== "off") {
			const revoke = document.createElement("button");
			revoke.type = "button";
			revoke.className = "vap-danger";
			revoke.textContent = "Revocar acceso ahora";
			revoke.onclick = () => void webmcp.setMode("off");
			pop.appendChild(revoke);
		}
	};

	const unsubscribe = webmcp.onChange(build);
	build();
	options.mountIn.appendChild(pop);
	const r = anchor.getBoundingClientRect();
	pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 348, r.right - 340))}px`;
	pop.style.top = `${Math.min(window.innerHeight - 200, r.bottom + 6)}px`;
	anchor.setAttribute("aria-expanded", "true");
	document.addEventListener("pointerdown", onOutside, true);
	queueMicrotask(() => pop.querySelector<HTMLInputElement>("input:checked")?.focus());
	return close;
}

/**
 * Approval dialog for an agent's change. Resolves true only when the person presses «Aprobar».
 * Declining, Escape, revoking or the agent cancelling (signal) resolve false.
 */
export function askAgentApproval(mountIn: HTMLElement, request: { tool: string; summary: string }, signal?: AbortSignal): Promise<boolean> {
	injectVpSystemStyles();
	return new Promise((resolve) => {
		if (signal?.aborted) {
			resolve(false);
			return;
		}
		const previousFocus = document.activeElement as HTMLElement | null;
		const backdrop = document.createElement("div");
		backdrop.className = "viper-agent-confirm-backdrop";
		const box = document.createElement("div");
		box.className = "viper-agent-confirm";
		box.setAttribute("role", "alertdialog");
		box.setAttribute("aria-modal", "true");
		box.setAttribute("aria-labelledby", "viper-agent-confirm-title");
		const h = document.createElement("h3");
		h.id = "viper-agent-confirm-title";
		h.textContent = "Un agente quiere cambiar tu pantalla";
		const summary = document.createElement("div");
		summary.className = "vac-summary";
		summary.textContent = request.summary;
		const note = document.createElement("p");
		note.className = "vac-note";
		note.textContent = `Herramienta: ${request.tool}. Si apruebas, el cambio se valida y se puede deshacer con Ctrl+Z.`;
		const actions = document.createElement("div");
		actions.className = "vac-actions";
		const no = document.createElement("button");
		no.type = "button";
		no.textContent = "Rechazar";
		const ok = document.createElement("button");
		ok.type = "button";
		ok.className = "vac-ok";
		ok.textContent = "Aprobar";
		actions.append(no, ok);
		box.append(h, summary, note, actions);
		backdrop.appendChild(box);
		let done = false;
		const finish = (value: boolean) => {
			if (done) return;
			done = true;
			signal?.removeEventListener("abort", onAbort);
			backdrop.remove();
			previousFocus?.focus?.();
			resolve(value);
		};
		const onAbort = () => finish(false);
		signal?.addEventListener("abort", onAbort);
		ok.onclick = () => finish(true);
		no.onclick = () => finish(false);
		box.addEventListener("keydown", (e) => {
			if (e.key === "Escape") {
				e.preventDefault();
				finish(false);
			} else if (e.key === "Tab") {
				// keep focus inside the dialog
				const order = [no, ok];
				const i = order.indexOf(document.activeElement as HTMLButtonElement);
				e.preventDefault();
				order[(i + (e.shiftKey ? -1 : 1) + order.length) % order.length]!.focus();
			}
		});
		mountIn.appendChild(backdrop);
		no.focus();
	});
}
