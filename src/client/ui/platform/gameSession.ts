import { createVpButton, injectVpSystemStyles } from "@viper/ui-components";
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
	injectVpSystemStyles();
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
	const actionsSlot = panel?.querySelector("#settings-platform-actions");
	const row = createElement("div", "vp-settings-actions");
	row.setAttribute("role", "group");
	row.setAttribute("aria-label", "Acciones de sesión");
	const friends = createVpButton({
		label: "Amigos",
		variant: "tinted",
		accent: "var(--vp-cyan)",
		size: "sm",
		icon: "users",
		onClick: () => {
			void import("../social/SocialPanel").then(({ openSocialPanel }) => openSocialPanel({
				currentRoom: game.gameMode === "play" && game.activePlatformMap?.isPublished ? game.roomId : null,
				openAuth: leave,
				play: (slug) => {
					if (game.gameMode === "editor" && !window.confirm("Vas a salir del editor. Lo que no guardaste se pierde. ¿Salir igual?")) return;
					game.router.navigate("play", slug);
				},
			}));
		},
	});
	const cover = createVpButton({
		label: "Usar esta vista como portada",
		variant: "tinted",
		accent: "var(--vp-amber)",
		size: "sm",
		icon: "camera",
		onClick: () => {
			void import("../creator/CoverCapture").then(({ openCoverDialog }) => openCoverDialog(game, game.activePlatformMap, (map) => {
				game.activePlatformMap = { ...game.activePlatformMap, coverAssetId: map.coverAssetId, coverAsset: map.coverAsset };
				showNotice("Portada actualizada");
			}));
		},
	});
	const leaveBtn = createVpButton({
		label: "Salir del juego",
		variant: "danger",
		size: "sm",
		icon: "logout",
		className: "vp-settings-leave",
		onClick: leave,
	});
	row.append(friends, cover, leaveBtn);
	const refresh = () => {
		const auth = getStoredAuth();
		friends.hidden = !auth;
		cover.hidden = !auth || !game.activePlatformMap || game.activePlatformMap.ownerId !== auth.user.id;
	};
	document.addEventListener("gamePauseChanged", refresh);
	refresh();
	if (actionsSlot) {
		actionsSlot.appendChild(row);
	} else {
		panel?.querySelector(".vp-modal-footer")?.prepend(row);
	}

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
