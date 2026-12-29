import "@viper/ui-theme-vanilla/install";
import "@viper/ui-theme-minimal/install";
import { Router } from "./routing/Router";
import { Game } from "./Game";
import { renderLobby } from "./ui/LobbyScreen";
import { getStoredAuth, renderAuthScreen } from "./ui/AuthScreen";
import type { GameMode } from "./types";
import { beginRouteLoading, endRouteLoading } from "./managers/screens/RouteLoadingPresentation";
import { prefetchPlatformMap } from "./platform/mapRuntime";
import { mountInvites } from "./ui/social/InviteToast";
import { closeAllDialogs } from "./ui/platform/dialog";
import {
	cancelDetachedScreenExits,
	holdScreenForHandoff,
	releaseHeldScreen,
	type ScreenExperiencePlayer,
} from "./managers/screens/ScreenExperiencePlayer";
//Cambio de diseño de UI
import { systemThemes } from "@viper/ui-engine/core";
//Coloca el nombre en el string de abajo
systemThemes.activate("vanilla");

const router = new Router();
let game: Game | null = null;
let activeGameKey: string | null = null;
let cleanupAuth: (() => void) | null = null;
let cleanupLobby: (() => void) | null = null;
let cleanupDeathLab: (() => void) | null = null;
let activeTransitionOut: ScreenExperiencePlayer | null = null;
let routeTransitionToken = 0;

const disposeTransitionOut = () => {
	cancelDetachedScreenExits();
	if (activeTransitionOut) {
		activeTransitionOut.dispose();
		activeTransitionOut = null;
	}
	void releaseHeldScreen({ withExit: false });
};

const willLoadPlatformMap = (mode: GameMode): boolean => {
	if (mode !== "play" && mode !== "editor") return false;
	if (mode === "editor" && !getStoredAuth()) return false;
	const roomId = router.getRoomId();
	return Boolean(roomId) && !/^[A-Z0-9]{5}$/.test(roomId);
};

const cleanupLobbyScreen = () => {
	if (cleanupLobby) {
		cleanupLobby();
		cleanupLobby = null;
	}
	document.getElementById("lobby-screen")?.remove();
};

const getGameKey = () => `${router.getMode()}:${router.getRoomId() || ""}`;

const stopGame = () => {
	if (cleanupDeathLab) {
		cleanupDeathLab();
		cleanupDeathLab = null;
	}
	if (game) {
		game.dispose();
		game = null;
	}
	activeGameKey = null;
};

const startGame = () => {
	cleanupLobbyScreen();
	const nextGameKey = getGameKey();
	if (game && activeGameKey === nextGameKey) return;

	stopGame();
	if (willLoadPlatformMap(router.getMode())) beginRouteLoading();
	else endRouteLoading();
	activeGameKey = nextGameKey;
	game = new Game(router);
	// Dev-only handle for console debugging (stripped from production builds).
	if (import.meta.env.DEV) (window as any).__viperGame = game;
};

const generateRoomId = () => Math.random().toString(36).substring(2, 7).toUpperCase();

const isLeavingActiveGame = (mode: GameMode): boolean => {
	if (!game) return false;
	if (mode === "death-lab" || mode === "lobby") return true;
	if (mode === "editor" && !getStoredAuth()) return true;
	if (!router.getRoomId()) return false;
	return getGameKey() !== activeGameKey;
};

const applyRoute = (mode: GameMode) => {
	if (cleanupAuth && mode !== "editor") {
		cleanupAuth();
		cleanupAuth = null;
	}

	if (mode === "death-lab") {
		stopGame();
		cleanupLobbyScreen();
		import("./dev/death-lab/DeathLabApp").then((module) => {
			cleanupDeathLab = module.startDeathLab(router);
		}).catch((err) => {
			console.error("[DeathLab] Failed to load DeathLabApp:", err);
		});
		return;
	}

	if (mode === "lobby") {
		stopGame();
		if (!cleanupLobby) cleanupLobby = renderLobby(router);
		return;
	}

	cleanupLobbyScreen();

	if (mode === "editor" && !getStoredAuth()) {
		stopGame();
		if (!cleanupAuth) {
			cleanupAuth = renderAuthScreen(() => {
				if (cleanupAuth) {
					cleanupAuth();
					cleanupAuth = null;
				}
				handleRoute(router.getMode());
			}, {
				subtitle: "Necesitas una cuenta para crear y guardar mapas. Puedes jugar sin cuenta.",
				cancelText: "Jugar sin cuenta",
				onCancel: () => {
					if (cleanupAuth) {
						cleanupAuth();
						cleanupAuth = null;
					}
					router.navigate("play");
				},
			});
		}
		return;
	}

	if (!router.getRoomId()) {
		router.navigate(mode, generateRoomId());
		return;
	}
	startGame();
};

const handleRoute = (mode: GameMode) => {
	const token = ++routeTransitionToken;
	disposeTransitionOut();
	if (!willLoadPlatformMap(mode)) endRouteLoading();

	const leavingGame = isLeavingActiveGame(mode) ? game : null;
	const transitionOutPresetId = leavingGame?.getScreensConfig?.()?.transitionOutPresetId;
	if (!transitionOutPresetId || !leavingGame) {
		applyRoute(mode);
		return;
	}

	const destinationMap = willLoadPlatformMap(mode) ? prefetchPlatformMap(router.getRoomId()) : null;
	const mapId = leavingGame.activePlatformMap?.id;
	const context = {
		mapId,
		mapName: leavingGame.activePlatformMap?.name,
		fromMapName: leavingGame.activePlatformMap?.name,
		// {to_map} is filled in when the destination's real name arrives (see prefetch below).
		mode: leavingGame.gameMode,
		roomId: leavingGame.roomId,
	};

	void (async () => {
		let handedOffMotion = false;
		try {
			const { ScreenExperiencePlayer: PlayerClass, resolveScreenPreset } = await import(
				"./managers/screens/ScreenExperiencePlayer"
			);
			if (token !== routeTransitionToken) return;
			const preset = await resolveScreenPreset(transitionOutPresetId, { mapId });
			if (token !== routeTransitionToken) return;
			if (preset) {
				const player = new PlayerClass(preset, {
					role: "transition_out",
					context,
					game: leavingGame,
				});
				activeTransitionOut = player;
				// The destination is fetched now (the next game reuses this request) so {to_map} shows its real name.
				void destinationMap?.then((map) => {
					if (map?.name && token === routeTransitionToken) player.updateContext({ toMapName: map.name });
				});
				if (player.experience.motion) {
					await player.play({ autoDispose: false });
					if (token !== routeTransitionToken) {
						player.dispose();
						return;
					}
					if (activeTransitionOut === player) activeTransitionOut = null;
					holdScreenForHandoff(player);
					handedOffMotion = true;
				} else {
					await player.play({ autoDispose: true });
					if (activeTransitionOut === player) activeTransitionOut = null;
				}
			}
		} catch (err) {
			console.warn("[Screens] Transition-out preset failed, continuing navigation:", err);
			disposeTransitionOut();
		}
		if (token !== routeTransitionToken) return;
		applyRoute(mode);
		if (handedOffMotion && !willLoadPlatformMap(mode)) {
			requestAnimationFrame(() => void releaseHeldScreen({ withExit: true }));
		}
	})();
};

if (typeof window !== "undefined") {
	window.addEventListener("platformMapLoaded", () => {
		void releaseHeldScreen({ withExit: true });
	});
}

handleRoute(router.getMode());
router.onChange((route) => handleRoute(route.mode));
mountInvites({ play: (slug) => { closeAllDialogs(); router.navigate("play", slug); } });
