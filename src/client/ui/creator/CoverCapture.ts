import { injectVpSystemStyles } from "@viper/ui-components";
import { updateMap, uploadAsset, type PlatformMap } from "../../platform/api";
import { coverCrop, openCreatorAuth } from "../../platform/creator";
import { trackEngine } from "../../platform/telemetry";
import { dialogHeader, openDialog } from "../platform/dialog";
import { createButton, createElement } from "../platform/dom";

/** Everybody's body, so a cover can show the place instead of whoever is standing in it. */
function playerBodies(game: any): Array<{ visible: boolean }> {
	const people = [game.character, ...(game.networkManager?.remotePlayers?.values?.() ?? [])];
	return people.flatMap((person: any) => [person?.glbModel, person?.polygonModel, person?.polygonModelSkin].map((body) => body?.model)).filter((model) => model?.visible);
}

export async function captureCover(game: any, showPlayers = false): Promise<Blob> {
	const manager = game.sceneManager; const source: HTMLCanvasElement = manager.renderer.domElement;
	const crop = coverCrop(source.width, source.height); const canvas = document.createElement("canvas"); canvas.width = crop.outputWidth; canvas.height = crop.outputHeight;
	const context = canvas.getContext("2d"); if (!context) throw new Error("No se pudo capturar la portada.");
	const hidden = showPlayers ? [] : playerBodies(game);
	for (const body of hidden) body.visible = false;
	try {
		manager.renderer.render(manager.scene, manager.camera);
		context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
	} finally {
		for (const body of hidden) body.visible = true;
	}
	const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
	const webp = await encode("image/webp"); if (webp?.type === "image/webp") return webp;
	const jpeg = await encode("image/jpeg"); if (!jpeg) throw new Error("No se pudo crear la portada."); return jpeg;
}
export function openCoverDialog(game: any, map: PlatformMap, onSaved: (map: PlatformMap) => void): void {
	let url: string | null = null;
	let shot: Blob | null = null;
	let closed = false;
	injectVpSystemStyles();
	const dialog = openDialog({ label: "Portada", onClose: () => { closed = true; if (url) URL.revokeObjectURL(url); } });
	const body = createElement("div", "pf-dialog-body");
	const preview = createElement("img", "creator-preview");
	preview.alt = "Vista previa de la portada";
	preview.hidden = true;
	const status = createElement("p", "pf-muted");
	status.setAttribute("aria-live", "polite");
	const choice = createElement("label", "vp-check-row");
	const players = createElement("input", "vp-check");
	players.type = "checkbox";
	choice.append(createElement("span", "", "Mostrar a los jugadores"), players);
	const actions = createElement("div", "pf-row");
	const use = createButton("pf-btn is-primary", "Usar como portada", () => void save());
	const retry = createButton("pf-btn", "Reintentar", () => void capture());
	actions.append(use, retry, createButton("pf-btn", "Cancelar", () => dialog.close()));
	body.append(preview, choice, status, actions);
	dialog.panel.append(dialogHeader("Portada", () => dialog.close()), body);

	const fail = (error: unknown, fallback: string) => {
		trackEngine("preview", "cover_failed");
		status.textContent = error instanceof Error ? error.message : fallback;
	};
	async function capture() {
		status.textContent = "Capturando…";
		use.disabled = players.disabled = true;
		retry.hidden = true;
		try {
			const blob = await captureCover(game, players.checked);
			if (closed) return;
			if (url) URL.revokeObjectURL(url);
			shot = blob;
			url = URL.createObjectURL(blob);
			preview.src = url;
			preview.hidden = false;
			status.textContent = "";
			use.disabled = false;
		} catch (error) {
			fail(error, "No se pudo capturar la portada.");
			retry.hidden = false;
		} finally {
			players.disabled = false;
		}
	}
	async function save() {
		if (!shot) return;
		use.disabled = players.disabled = true;
		status.textContent = "Subiendo…";
		try {
			const file = new File([shot], shot.type === "image/webp" ? "portada.webp" : "portada.jpg", { type: shot.type });
			const asset = await uploadAsset(file, { kind: "MAP_IMAGE", visibility: "UNLISTED" });
			onSaved(await updateMap(map.id, { coverAssetId: asset.id }));
			dialog.close();
		} catch (error) {
			fail(error, "No se pudo guardar la portada. Probá de nuevo.");
			if ((error as { status?: number }).status === 401 && !actions.querySelector("[data-login]")) {
				const login = createButton("pf-btn", "Entrar", () => openCreatorAuth(() => { login.remove(); status.textContent = "Sesión iniciada. Probá guardar de nuevo."; }));
				login.dataset.login = "true";
				actions.append(login);
			}
		} finally {
			use.disabled = players.disabled = false;
		}
	}
	players.onchange = () => void capture();
	void capture();
}
