import { createVpButton } from "@viper/ui-components";
import type { VpIconName } from "@viper/ui-engine/core";
import { EditorToolStrip } from "./EditorToolStrip";

export function setupEditorUI(this: any) {
	// The two panels where everything starts are named on screen, with their keys: nobody has to guess them.
	const quick = document.createElement("div");
	quick.id = "viper-editor-quick";
	quick.setAttribute("role", "group");
	quick.setAttribute("aria-label", "Accesos del editor");
	const action = (label: string, icon: VpIconName, key: string, title: string, run: () => void) => {
		const caption = key ? `${label} · ${key}` : label;
		const node = createVpButton({
			label: caption, icon, title, ariaLabel: caption, size: "sm",
			variant: icon === "save" ? "success" : icon === "eye" ? "accent" : "secondary",
		});
		if (key) node.setAttribute("aria-keyshortcuts", key);
		node.onpointerdown = (event) => event.preventDefault(); // the keys keep going to the scene
		node.onclick = run;
		quick.appendChild(node);
		return node;
	};
	action("Actors Studio", "users", "", "Abrir Actors Studio", () => this.actorStudio?.toggle());
	action("Catálogo", "widget", "E", "Objetos, personajes, ajustes y guardado", () => this.constructionMenu?.toggle());
	action("Escena", "layers", "H", "Lista de objetos y prefabricados", () => this.editorExplorer?.toggleVisibility());
	action("Prefabs", "package", "", "Abrir biblioteca de prefabs", () => this.editorExplorer?.togglePrefabLibrary());
	const fly = action("Cámara libre", "camera", "", "Volar por el mapa mientras editas", () => this.editorView?.toggle());
	fly.id = "viper-free-camera"; fly.setAttribute("aria-pressed", "false");
	action("Guardar", "save", "", "Guardar o cargar este mapa", () => { const menu = this.constructionMenu; if (!menu) return; if (!menu.isVisible) menu.toggle(); menu.switchTab("saveload"); });
	const observerButton = action("Observer", "eye", "", "Mirar el mapa volando o seguir a alguien", () => {
		if (!this.observerCamera?.openView()) this.showToast?.(this.actorStudio?.active ? "Cerrá primero Actors Studio" : "No tenés permiso para observar este mapa", "info");
	});
	observerButton.id = "viper-observer-open";
	observerButton.setAttribute("aria-label", "Abrir VIPER Observer");
	document.body.appendChild(quick);
	this.editorToolStrip = new EditorToolStrip(this, createVpButton);
	const aerialStatus = document.createElement("div");
	aerialStatus.id = "aerial-grid-status";
	aerialStatus.className = "vp-badge";
	aerialStatus.style.display = "none";
	aerialStatus.textContent = "G: Suelo No Fijado";
	document.body.appendChild(aerialStatus);
}
