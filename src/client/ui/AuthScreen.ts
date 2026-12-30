import { createElement } from "@viper/ui-engine/core";
import {
	createVpButton,
	createVpField,
	createVpIcon,
	injectVpSystemStyles,
} from "@viper/ui-components";
import { setStoredAuth, type StoredAuthSession } from "../platform/auth";
import { submitAuth } from "../platform/api";
export { clearStoredAuth, getStoredAuth } from "../platform/auth";

export interface AuthScreenOptions {
	subtitle?: string;
	cancelText?: string;
	onCancel?: () => void;
}

const HIDDEN_GAME_IDS = [
	"loading",
	"crosshair",
	"inventory-container",
	"settings-panel",
	"overlay",
	"fuego-counter",
	"interaction-prompt",
	"button-interaction-prompt",
	"move-prompt-container",
];

const AUTH_STYLE_ID = "vp-auth-screen-styles";

function injectAuthScreenStyles(): void {
	injectVpSystemStyles();
	if (typeof document === "undefined" || !document.head) return;
	if (document.getElementById(AUTH_STYLE_ID)) return;

	const style = document.createElement("style");
	style.id = AUTH_STYLE_ID;
	style.textContent = `
		#auth-screen.vp-auth-overlay {
			z-index: 4000;
			background:
				radial-gradient(circle, rgba(255, 255, 255, 0.06) 1.5px, transparent 1.5px),
				radial-gradient(circle at 78% 16%, color-mix(in srgb, var(--vp-magenta) 26%, transparent), transparent 34%),
				radial-gradient(circle at 18% 84%, color-mix(in srgb, var(--vp-cyan) 22%, transparent), transparent 32%),
				var(--vp-bg);
			background-size: 26px 26px, 100% 100%, 100% 100%, 100% 100%;
			backdrop-filter: none;
		}

		#auth-screen .vp-auth-card {
			width: min(440px, 100%);
		}

		#auth-screen .vp-auth-header {
			gap: var(--vp-space-3);
			justify-content: flex-start;
		}

		#auth-screen .vp-auth-mark {
			width: 44px;
			height: 44px;
			flex-shrink: 0;
			display: grid;
			place-items: center;
			border-radius: var(--vp-radius-pill);
			background: linear-gradient(180deg, var(--vp-accent-hover), var(--vp-accent));
			border: 2.5px solid var(--vp-ink, var(--vp-border-strong));
			box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.5), 0 3px 0 var(--vp-ink, var(--vp-border-strong));
			color: var(--vp-ink, var(--vp-bg));
		}

		#auth-screen .vp-auth-body {
			display: flex;
			flex-direction: column;
			gap: var(--vp-space-3);
		}

		#auth-screen .vp-auth-status {
			min-height: 20px;
			font-family: var(--vp-font-display);
			font-size: var(--vp-text-lg);
			font-weight: 800;
			color: var(--vp-warning);
		}

		#auth-screen .vp-auth-status.is-error {
			color: var(--vp-danger);
		}

		#auth-screen .vp-auth-actions {
			display: flex;
			flex-direction: column;
			gap: var(--vp-space-2);
			margin-top: var(--vp-space-1);
		}

		#auth-screen .vp-auth-actions .vp-btn {
			width: 100%;
		}
	`;
	document.head.appendChild(style);
}

export function renderAuthScreen(
	onAuthenticated: (auth: StoredAuthSession) => void,
	options: AuthScreenOptions = {},
): () => void {
	injectAuthScreenStyles();
	let mode: "login" | "register" = "login";
	const hiddenStates = new Map<string, string | null>();

	HIDDEN_GAME_IDS.forEach((id) => {
		const el = document.getElementById(id);
		if (!el) return;
		hiddenStates.set(id, el.style.display || "");
		el.style.display = "none";
	});

	const container = createElement("div", "vp-overlay vp-auth-overlay");
	container.id = "auth-screen";

	const panel = createElement("form", "vp-modal vp-auth-card");

	const header = createElement("div", "vp-modal-header vp-auth-header");
	const mark = createElement("div", "vp-auth-mark");
	mark.setAttribute("aria-hidden", "true");
	mark.appendChild(createVpIcon("gamepad", { size: 22 }));

	const titleGroup = createElement("div", "vp-modal-title-group");
	const title = createElement("h1", "vp-modal-title");
	const subtitle = createElement("p", "vp-modal-subtitle");
	titleGroup.append(title, subtitle);
	header.append(mark, titleGroup);

	const body = createElement("div", "vp-modal-body vp-auth-body");

	const usernameInput = createInput("Usuario", "text", "username");
	usernameInput.autocomplete = "username";
	const usernameField = createVpField({
		label: "Usuario",
		control: usernameInput,
		htmlFor: usernameInput.id,
	});
	usernameField.style.display = "none";

	const emailInput = createInput("Email", "email", "email");
	emailInput.autocomplete = "email";
	const emailField = createVpField({
		label: "Email o usuario",
		control: emailInput,
		htmlFor: emailInput.id,
	});
	const emailLabel = emailField.querySelector<HTMLLabelElement>(".vp-field-label");

	const passwordInput = createInput("Contrasena", "password", "password");
	passwordInput.autocomplete = "current-password";
	const passwordField = createVpField({
		label: "Contraseña",
		control: passwordInput,
		htmlFor: passwordInput.id,
	});

	const status = createElement("div", "vp-toast vp-auth-status");
	status.setAttribute("role", "status");
	status.setAttribute("aria-live", "polite");

	const actions = createElement("div", "vp-auth-actions");
	const submit = createVpButton({
		label: "Entrar",
		variant: "primary",
	});
	submit.type = "submit";

	const toggle = createVpButton({
		label: "Crear cuenta nueva",
		variant: "secondary",
	});

	const updateMode = () => {
		const isRegister = mode === "register";
		title.textContent = isRegister ? "Crear cuenta VIPERIO" : "Entrar a VIPERIO";
		subtitle.textContent = options.subtitle || (isRegister
			? "Registro preliminar para empezar a guardar datos del juego."
			: "Usa tu cuenta de prueba para continuar.");
		usernameField.style.display = isRegister ? "flex" : "none";
		usernameInput.required = isRegister;
		if (emailLabel) emailLabel.textContent = isRegister ? "Email" : "Email o usuario";
		emailInput.type = isRegister ? "email" : "text";
		emailInput.placeholder = isRegister ? "tu@email.com" : "Email o usuario";
		passwordInput.autocomplete = isRegister ? "new-password" : "current-password";
		submit.textContent = isRegister ? "Registrarme" : "Entrar";
		toggle.textContent = isRegister ? "Ya tengo cuenta" : "Crear cuenta nueva";
		status.classList.remove("is-error");
		status.textContent = "";
	};

	toggle.onclick = () => {
		mode = mode === "login" ? "register" : "login";
		updateMode();
	};

	panel.onsubmit = async (event) => {
		event.preventDefault();
		status.classList.remove("is-error");
		status.textContent = "Conectando...";
		submit.disabled = true;

		try {
			const auth = await submitAuth(mode, {
				email: emailInput.value,
				username: usernameInput.value,
				password: passwordInput.value,
			});
			setStoredAuth(auth);
			onAuthenticated(auth);
		} catch (err) {
			status.classList.add("is-error");
			status.textContent = err instanceof Error ? err.message : "No se pudo autenticar";
		} finally {
			submit.disabled = false;
		}
	};

	actions.append(submit, toggle);
	if (options.onCancel) {
		const cancel = createVpButton({
			label: options.cancelText || "Volver",
			variant: "ghost",
			size: "sm",
			icon: "arrowLeft",
			onClick: options.onCancel,
		});
		actions.appendChild(cancel);
	}

	body.append(usernameField, emailField, passwordField, status, actions);
	panel.append(header, body);
	container.appendChild(panel);
	document.body.appendChild(container);
	updateMode();

	return () => {
		container.remove();
		hiddenStates.forEach((display, id) => {
			const el = document.getElementById(id);
			if (el) el.style.display = display ?? "";
		});
	};
}

function createInput(placeholder: string, type: string, name: string): HTMLInputElement {
	const input = createElement("input", "vp-input");
	input.id = `vp-auth-${name}`;
	input.name = name;
	input.type = type;
	input.placeholder = placeholder;
	input.required = true;
	return input;
}
