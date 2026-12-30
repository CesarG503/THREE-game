import { injectVpSystemStyles } from "@viper/ui-components";
import { createVpIcon } from "@viper/ui-engine/core";

const DEFAULT_STAGE = "Preparando experiencia…";
const DEFAULT_SUB = "Cargando el mundo, ya casi entramos.";
const ERROR_SUB = "Revisá tu conexión o volvé al inicio para probar de nuevo.";

/** Lightweight coverage before the map and its preset are available. No simulated progress. */
export function beginRouteLoading(): void {
	document.documentElement.dataset.routeLoading = "true";
	delete document.documentElement.dataset.routeCovered;
	const label = document.querySelector("#viper-route-loading [role=status]");
	if (label) label.textContent = DEFAULT_STAGE;
	const sub = document.querySelector("#viper-route-loading .loading-sub");
	if (sub) sub.textContent = DEFAULT_SUB;
	const action = document.querySelector("#viper-route-loading .loading-action");
	action?.remove();
}

export function endRouteLoading(): void {
	delete document.documentElement.dataset.routeLoading;
	delete document.documentElement.dataset.routeCovered;
}

export function failRouteLoading(): void {
	injectVpSystemStyles();
	beginRouteLoading();
	document.documentElement.dataset.routeLoading = "error";
	setRouteLoadingStage("No se pudo cargar la experiencia.");
	const sub = document.querySelector("#viper-route-loading .loading-sub");
	if (sub) sub.textContent = ERROR_SUB;
	const host = document.querySelector("#viper-route-loading .loading-card") ?? document.getElementById("viper-route-loading");
	if (host && !host.querySelector("a")) {
		const back = document.createElement("a");
		back.href = "/";
		back.className = "vp-btn vp-btn--primary loading-action";
		back.append(createVpIcon("home", { size: 16 }), document.createTextNode("Volver al inicio"));
		host.appendChild(back);
	}
}

export function setRouteLoadingStage(stage: string): void {
	const label = document.querySelector("#viper-route-loading [role=status]");
	if (label) label.textContent = stage;
}
