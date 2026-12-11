/**
 * Studio UI for agents (WebMCP): the «Agente» popover (mode, status, recent activity, revoke)
 * and the approval dialog. DOM APIs only, no innerHTML.
 */
import { WEBMCP_MODES, type AgentActivity, type StudioWebMCP, type WebMCPMode } from "./StudioWebMCP";

const CSS = `
.viper-agent-pop { position: fixed; z-index: 2500; width: 340px; background: #0f1217; border: 1px solid #1c222d; border-radius: 10px;
	box-shadow: 0 18px 48px rgba(0,0,0,.6); color: #f1f5f9; font-size: 12px; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.viper-agent-pop h3 { margin: 0; font-size: 13px; }
.viper-agent-pop p { margin: 0; color: #94a3b8; line-height: 1.4; }
.viper-agent-pop .vap-mode { display: flex; gap: 8px; align-items: flex-start; padding: 7px 8px; border: 1px solid #1c222d; border-radius: 8px; cursor: pointer; }
.viper-agent-pop .vap-mode:hover, .viper-agent-pop .vap-mode:focus-within { border-color: #2a3240; background: #161a22; }
.viper-agent-pop .vap-mode[data-active="true"] { border-color: rgba(0,210,255,.6); background: rgba(0,210,255,.06); }
.viper-agent-pop input[type=radio] { accent-color: #00d2ff; margin-top: 2px; }
.viper-agent-pop .vap-sub { color: #64748b; font-size: 11px; }
.viper-agent-pop ul { margin: 0; padding-left: 16px; max-height: 120px; overflow: auto; color: #94a3b8; }
.viper-agent-pop button, .viper-agent-confirm button { font: inherit; border-radius: 6px; cursor: pointer; padding: 6px 10px; border: 1px solid #2a3240; background: #161a22; color: #f1f5f9; }
.viper-agent-pop button:focus-visible, .viper-agent-confirm button:focus-visible { outline: 2px solid #00d2ff; outline-offset: 1px; }
.viper-agent-pop .vap-danger { border-color: rgba(239,68,68,.5); color: #fca5a5; }
.viper-agent-confirm-backdrop { position: fixed; inset: 0; z-index: 3000; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; }
.viper-agent-confirm { width: min(420px, calc(100vw - 32px)); background: #0f1217; border: 1px solid rgba(0,210,255,.45); border-radius: 12px; padding: 16px;
	color: #f1f5f9; font-size: 13px; display: flex; flex-direction: column; gap: 10px; box-shadow: 0 24px 60px rgba(0,0,0,.7); }
.viper-agent-confirm h3 { margin: 0; font-size: 14px; }
.viper-agent-confirm .vac-summary { padding: 8px 10px; background: #090b0e; border: 1px solid #1c222d; border-radius: 8px; font-family: ui-monospace, monospace; font-size: 12px; overflow-wrap: anywhere; }
.viper-agent-confirm .vac-actions { display: flex; gap: 8px; justify-content: flex-end; }
.viper-agent-confirm .vac-ok { background: #00d2ff; color: #031018; border-color: #00d2ff; font-weight: 700; }
`;

let injected = false;
function injectStyle(): void {
	if (injected || typeof document === "undefined") return;
	const style = document.createElement("style");
	style.dataset.viperAgentPanel = "1";
	style.textContent = CSS;
	document.head.appendChild(style);
	injected = true;
}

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
	injectStyle();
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
		group.style.cssText = "display:flex; flex-direction:column; gap:6px;";
		for (const m of WEBMCP_MODES) {
			const label = document.createElement("label");
			label.className = "vap-mode";
			label.dataset.active = String(webmcp.mode === m.id);
			const radio = document.createElement("input");
			radio.type = "radio";
			radio.name = "viper-agent-mode";
			radio.value = m.id;
			radio.checked = webmcp.mode === m.id;
			radio.disabled = !webmcp.supported && m.id !== "off";
			radio.onchange = () => void webmcp.setMode(m.id);
			const text = document.createElement("span");
			text.style.cssText = "display:flex; flex-direction:column; gap:2px;";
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
	injectStyle();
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
		note.style.cssText = "margin:0; color:#94a3b8; font-size:12px;";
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
