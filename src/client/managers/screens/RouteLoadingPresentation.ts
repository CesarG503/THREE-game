/** Lightweight coverage before the map and its preset are available. No simulated progress. */
export function beginRouteLoading(): void {
	document.documentElement.dataset.routeLoading = "true";
	delete document.documentElement.dataset.routeCovered;
	const label = document.querySelector("#viper-route-loading [role=status]");
	if (label) label.textContent = "Preparando experiencia…";
}

export function endRouteLoading(): void {
	delete document.documentElement.dataset.routeLoading;
	delete document.documentElement.dataset.routeCovered;
}

export function failRouteLoading(): void {
	beginRouteLoading();
	document.documentElement.dataset.routeLoading = "error";
	setRouteLoadingStage("No se pudo cargar la experiencia.");
	const host = document.getElementById("viper-route-loading");
	if (host && !host.querySelector("a")) {
		const back = document.createElement("a");
		back.href = "/";
		back.textContent = "Volver al inicio";
		back.style.color = "#7dd3fc";
		host.appendChild(back);
	}
}

export function setRouteLoadingStage(stage: string): void {
	const label = document.querySelector("#viper-route-loading [role=status]");
	if (label) label.textContent = stage;
}
