import type { JoinRejection } from "../../../../server/shared/platformContract";
import { getStoredAuth } from "../../platform/auth";
import { openDialog, showNotice, stateBlock, type PlatformDialog } from "./dialog";
import { createButton, createElement } from "./dom";
import { injectPlatformStyles } from "./styles";

const REJECTIONS: Record<JoinRejection, [string, string]> = {
	private: ["Este juego es privado", "Solo quien lo creó puede entrar mientras no esté publicado."],
	full: ["La sala está llena", "No entra nadie más por ahora. Probá de nuevo en un rato o elegí otro juego."],
	unavailable: ["No pudimos confirmar tu entrada", "El servidor no respondió como esperábamos. Probá de nuevo."],
};

/**
 * What the platform adds to a running game: a clear message when the server refuses the room and, in the
 * pause panel, the way out, friends and the cover. It only touches its own row and its own callback.
 */
export function attachPlatformSession(game: any): { dispose(): void } {
	injectPlatformStyles();
	const leave = () => game.router.navigate("lobby");
	let rejection: PlatformDialog | null = null;
	let leaving = false;

	game.networkManager.onJoinRejected = (reason: JoinRejection) => {
		const [title, copy] = REJECTIONS[reason] ?? REJECTIONS.unavailable;
		document.exitPointerLock?.();
		rejection?.close();
		leaving = false;
		rejection = openDialog({ label: title, onClose: () => { if (!leaving) leave(); } });
		const body = createElement("div", "pf-dialog-body");
		const retry = createButton("pf-btn", "Reintentar", () => {
			leaving = true;
			rejection?.close();
			game.networkManager.connect(game.networkManager.serverUrl);
		});
		body.appendChild(stateBlock(title, copy, [createButton("pf-btn is-primary", "Volver a los juegos", () => rejection?.close()), ...(reason === "private" ? [] : [retry])]));
		rejection.panel.appendChild(body);
	};

	const panel = document.getElementById("settings-panel");
	const row = createElement("div", "pf-row pf-pause-actions");
	row.appendChild(createButton("pf-btn is-small", "Salir del juego", leave));
	const friends = createButton("pf-btn is-small", "Amigos", () => {
		void import("../social/SocialPanel").then(({ openSocialPanel }) => openSocialPanel({
			currentRoom: game.gameMode === "play" && game.activePlatformMap?.isPublished ? game.roomId : null,
			openAuth: leave,
			play: (slug) => {
				if (game.gameMode === "editor" && !window.confirm("Vas a salir del editor. Lo que no guardaste se pierde. ¿Salir igual?")) return;
				game.router.navigate("play", slug);
			},
		}));
	});
	const cover = createButton("pf-btn is-small", "Usar esta vista como portada", () => {
		void import("../creator/CoverCapture").then(({ openCoverDialog }) => openCoverDialog(game, game.activePlatformMap, (map) => {
			game.activePlatformMap = { ...game.activePlatformMap, coverAssetId: map.coverAssetId, coverAsset: map.coverAsset };
			showNotice("Portada actualizada");
		}));
	});
	row.append(friends, cover);
	const refresh = () => {
		const auth = getStoredAuth();
		friends.hidden = !auth;
		cover.hidden = !auth || !game.activePlatformMap || game.activePlatformMap.ownerId !== auth.user.id;
	};
	document.addEventListener("gamePauseChanged", refresh);
	refresh();
	panel?.querySelector("h2")?.after(row);

	return {
		dispose() {
			document.removeEventListener("gamePauseChanged", refresh);
			row.remove();
			leaving = true;
			rejection?.close();
			game.networkManager.onJoinRejected = null;
		},
	};
}
