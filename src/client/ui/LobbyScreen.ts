import { createVpButton } from "@viper/ui-components";
import { createVpIcon, type VpIconName } from "@viper/ui-engine/core";
import * as THREE from "three";
import { Router } from "../routing/Router";
import { clearStoredAuth, getAuthDisplayName, getStoredAuth, type StoredAuthSession } from "../platform/auth";
import { createEmptyMapData } from "../platform/mapDefaults";
import { getGamesView, setGamesView, PUBLISH_NEW_MAPS_BY_DEFAULT, type GamesView } from "../platform/platformDefaults";
import { social } from "../platform/social";
import { fallbackSkin } from "../character/models/polygon/fallbackSkin";
import { createMap, deleteMap, listAssets, listMaps, uploadAsset, type PlatformAsset, type PlatformMap } from "../platform/api";
import { DEFAULT_POLYGON_SKIN_URL, getSelectedSkin, setSelectedSkin, type SelectedSkin } from "../platform/skinPreferences";
import { renderAuthScreen } from "./AuthScreen";
import { initials } from "./platform/avatar";
import { clampText, clear, createButton, createElement, formatRelativeDate } from "./platform/dom";
import { injectPlatformStyles } from "./platform/styles";
import { createCover } from "./discover/cards";
import { createDiscoverView, type DiscoverView } from "./discover/DiscoverView";
import { openGameSheet } from "./discover/GameSheet";
import { createViewSwitch } from "./discover/viewSwitch";
import { openIdentityDialog } from "./creator/IdentityDialog";
import { openInsightsDialog } from "./creator/InsightsDialog";
import { renderModeration } from "./creator/ModerationView";
import { renderPreferences } from "./creator/PreferencesView";
import { openSocialPanel } from "./social/SocialPanel";

const HIDDEN_IDS = [
	"loading",
	"crosshair",
	"inventory-container",
	"settings-panel",
	"overlay",
	"fuego-counter",
	"interaction-prompt",
	"button-interaction-prompt",
	"move-prompt-container"
];

type LobbyView = "home" | "discover" | "popular" | "create" | "library" | "profile" | "settings" | "moderation";
const GAME_VIEWS: readonly LobbyView[] = ["home", "discover", "popular"];

export function renderLobby(router: Router): () => void {
	injectPlatformStyles();

	const hiddenStates = new Map<string, string | null>();
	HIDDEN_IDS.forEach((id) => {
		const el = document.getElementById(id);
		if (!el) return;
		hiddenStates.set(id, el.style.display || "");
		el.style.display = "none";
	});

	const existing = document.getElementById("lobby-screen");
	if (existing) {
		return () => {
			existing.remove();
			cleanup(hiddenStates);
		};
	}

	let activeView: LobbyView = "home";
	let auth: StoredAuthSession | null = getStoredAuth();
	let publicMaps: PlatformMap[] = [];
	let myMaps: PlatformMap[] = [];
	let skinAssets: PlatformAsset[] = [];
	let selectedSkin: SelectedSkin = getSelectedSkin(auth);
	let query = "";
	// A shared link to a game or a search opens in Discover, without changing the saved preference.
	let gamesView: GamesView = window.location.search.length > 1 ? "discover" : getGamesView();
	let discover: DiscoverView | null = null;
	let ownView: { view: LobbyView; element: HTMLElement } | null = null;
	let isModerator = false;
	let unsubscribeSocial: () => void = () => {};
	let loading = true;
	let skinLoading = false;
	let status = "";
	let skinStatus = "";
	let cachedPublicMaps: PlatformMap[] | null = null;
	let publicMapsRequest: Promise<PlatformMap[]> | null = null;
	let authCleanup: (() => void) | null = null;
	let skinPreviewCleanup: (() => void) | null = null;
	let disposed = false;
	let unsubscribeRoute: () => void = () => {};

	const container = createElement("div", "vp-shell");
	container.id = "lobby-screen";
	document.body.appendChild(container);

	const disposeLobby = () => {
		if (disposed) return;
		disposed = true;
		if (authCleanup) authCleanup();
		if (skinPreviewCleanup) skinPreviewCleanup();
		unsubscribeRoute();
		unsubscribeSocial();
		discover?.dispose();
		container.remove();
		cleanup(hiddenStates);
	};

	const setStatus = (message: string) => {
		status = message;
		render();
	};

	const setSkinStatus = (message: string) => {
		skinStatus = message;
		render();
	};

	const loadPublicMaps = () => {
		if (cachedPublicMaps) return Promise.resolve(cachedPublicMaps);
		if (!publicMapsRequest) {
			publicMapsRequest = listMaps("public")
				.then((maps) => {
					cachedPublicMaps = maps;
					return maps;
				})
				.finally(() => {
					publicMapsRequest = null;
				});
		}
		return publicMapsRequest;
	};

	const refreshMaps = async (refreshPublic = false) => {
		loading = true;
		render();

		const [publicResult, mineResult] = await Promise.allSettled([
			refreshPublic ? listMaps("public").then((maps) => (cachedPublicMaps = maps)) : loadPublicMaps(),
			auth ? listMaps("mine") : Promise.resolve([]),
		]);

		if (disposed) return;

		publicMaps = publicResult.status === "fulfilled" ? publicResult.value : [];
		myMaps = mineResult.status === "fulfilled" ? mineResult.value : [];
		loading = false;

		if (publicResult.status === "rejected") {
			status = publicResult.reason instanceof Error
				? publicResult.reason.message
				: "No se pudo leer la base de datos";
		}

		render();
	};

	const refreshSkins = async () => {
		if (!auth) {
			skinAssets = [];
			selectedSkin = getSelectedSkin(auth);
			skinLoading = false;
			render();
			return;
		}

		skinLoading = true;
		render();

		try {
			skinAssets = await listAssets("mine", "CHARACTER_SKIN");
			selectedSkin = getSelectedSkin(auth);
			skinStatus = "";
		} catch (err) {
			skinStatus = err instanceof Error ? err.message : "No se pudo leer tus skins";
		} finally {
			skinLoading = false;
			if (!disposed) render();
		}
	};

	const openAuth = () => {
		if (authCleanup) authCleanup();
		authCleanup = renderAuthScreen((nextAuth) => {
			auth = nextAuth;
			selectedSkin = getSelectedSkin(auth);
			if (authCleanup) {
				authCleanup();
				authCleanup = null;
			}
			ownView = null;
			discover?.accountChanged();
			void refreshMaps();
			void refreshSkins();
		}, {
			subtitle: "Entrá para jugar con amigos y para crear y guardar tus mapas.",
			cancelText: "Volver",
			onCancel: () => {
				if (authCleanup) {
					authCleanup();
					authCleanup = null;
				}
			},
		});
	};

	const navigateToMap = (mode: "play" | "editor", map: PlatformMap) => {
		router.navigate(mode, map.slug);
	};

	const openFriends = () => openSocialPanel({ openAuth, play: (slug) => router.navigate("play", slug) });

	const ensureDiscover = () => (discover ??= createDiscoverView({
		getAuth: () => auth,
		openAuth,
		openFriends,
		openProfile: () => switchView("profile"),
		play: (slug) => router.navigate("play", slug),
		edit: (slug) => router.navigate("editor", slug),
		create: () => switchView("create"),
		useClassic: () => changeGamesView("classic"),
		onPlace: (place) => {
			if (!GAME_VIEWS.includes(activeView)) return;
			const view: LobbyView = place.page === "home" ? "home" : place.sort === "popular" && !place.q && !place.genre ? "popular" : "discover";
			if (view !== activeView) { activeView = view; paintSidebar(); }
		},
	}));

	/** Same section, same search and same session: only the presentation changes. */
	const changeGamesView = (view: GamesView) => {
		if (view === "classic") query = discover?.query ?? "";
		gamesView = view;
		setGamesView(view);
		if (view === "discover" && query) window.history.replaceState(null, "", `${window.location.pathname}?q=${encodeURIComponent(query)}`);
		if (view === "classic") window.history.replaceState(null, "", window.location.pathname);
		render();
		container.querySelector<HTMLElement>(".vd-switch [aria-pressed='true']")?.focus();
	};

	const openSheet = (map: PlatformMap) => {
		const sheet = openGameSheet({
			slug: map.slug,
			signedIn: Boolean(auth),
			play: (slug) => { sheet.close(); router.navigate("play", slug); },
			edit: (slug) => { sheet.close(); router.navigate("editor", slug); },
			openAuth: () => { sheet.close(); openAuth(); },
			onChanged: () => {},
			onClose: () => {},
		});
	};

	const switchView = (view: LobbyView) => {
		const wasGames = GAME_VIEWS.includes(activeView);
		activeView = view;
		if (view !== ownView?.view) ownView = null;
		if (gamesView === "discover" && GAME_VIEWS.includes(view)) {
			const go = () => ensureDiscover().go(view === "home" ? {} : view === "popular" ? { page: "browse", sort: "popular" } : { page: "browse" });
			if (!wasGames) render();
			go();
			paintSidebar();
			return;
		}
		// Each section has its own address, so a reload never opens a game sheet from before.
		if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
		render();
		if (view === "profile") void refreshSkins();
	};

	const activateSkin = (skin: SelectedSkin) => {
		selectedSkin = skin;
		setSelectedSkin(auth, skin);
		setSkinStatus("Skin activa actualizada");
	};

	const uploadProfileSkin = async (file: File) => {
		if (!auth) {
			openAuth();
			return;
		}

		skinLoading = true;
		skinStatus = "Subiendo skin...";
		render();

		try {
			const asset = await uploadAsset(file, {
				kind: "CHARACTER_SKIN",
				visibility: "UNLISTED",
				name: file.name,
				metadata: { source: "lobby-profile" },
			});
			const nextSkin = { assetId: asset.id, url: asset.fileUrl, name: asset.name };
			setSelectedSkin(auth, nextSkin);
			selectedSkin = nextSkin;
			skinStatus = "Skin subida y activada";
			await refreshSkins();
		} catch (err) {
			skinStatus = err instanceof Error ? err.message : "No se pudo subir la skin";
			skinLoading = false;
			render();
		}
	};

	const render = () => {
		if (disposed) return;
		if (router.getMode() !== "lobby") {
			disposeLobby();
			return;
		}
		if (skinPreviewCleanup) {
			skinPreviewCleanup();
			skinPreviewCleanup = null;
		}
		if (gamesView === "discover" && GAME_VIEWS.includes(activeView)) {
			const view = ensureDiscover();
			if (container.lastElementChild === view.element) { paintSidebar(); return; }
			container.replaceChildren(renderSidebar(activeView, switchView, auth, isModerator), view.element);
			view.shown();
			return;
		}
		clear(container);
		container.appendChild(renderSidebar(activeView, switchView, auth, isModerator));
		container.appendChild(renderMain());
	};

	const paintSidebar = () => container.firstElementChild?.replaceWith(renderSidebar(activeView, switchView, auth, isModerator));

	/** Settings and moderation keep their own state: repainting the lobby must not lose what is being typed. */
	const keepView = (view: LobbyView, build: () => HTMLElement) => {
		if (ownView?.view !== view) ownView = { view, element: build() };
		return ownView.element;
	};

	const renderMain = () => {
		const main = createElement("main", "vp-main");
		main.appendChild(renderTopbar());

		const content = createElement("div", "vp-content");
		const feed = createElement("section", "vp-feed");
		const rail = createElement("aside", "vp-rail");

		if (activeView === "create") {
			feed.appendChild(renderCreateView(router, auth, openAuth, setStatus));
		} else if (activeView === "library") {
			feed.appendChild(renderLibraryView(myMaps, auth, navigateToMap, handleDeleteMap, () => void refreshMaps(true)));
		} else if (activeView === "profile") {
			feed.appendChild(renderProfileView({
				auth,
				myMaps,
				openAuth,
				skinAssets,
				selectedSkin,
				skinLoading,
				skinStatus,
				onActivateSkin: activateSkin,
				onUploadSkin: uploadProfileSkin,
				registerPreviewCleanup: (cleanup) => {
					skinPreviewCleanup = cleanup;
				},
			}));
		} else if (activeView === "settings") {
			feed.appendChild(keepView("settings", () => titled("Configuración", renderPreferences({ auth, openAuth }))));
		} else if (activeView === "moderation") {
			feed.appendChild(keepView("moderation", () => titled("Moderación", renderModeration())));
		} else {
			feed.appendChild(renderHomeHero());
			feed.appendChild(renderContinueSection());
			feed.appendChild(renderMapSection(activeView));
		}

		rail.appendChild(renderActivityPanel(uniqueMaps([...myMaps, ...publicMaps])));
		rail.appendChild(renderRankingPanel(uniqueMaps([...myMaps, ...publicMaps])));
		rail.appendChild(renderStatusPanel());

		content.appendChild(feed);
		content.appendChild(rail);
		main.appendChild(content);
		return main;
	};

	const renderTopbar = () => {
		const topbar = createElement("header", "vp-topbar");

		const search = createElement("input", "vp-search") as HTMLInputElement;
		search.type = "search";
		search.placeholder = "Buscar mapas o creadores";
		search.value = query;
		search.oninput = () => {
			query = search.value;
			render();
			const nextSearch = document.querySelector<HTMLInputElement>(".vp-search");
			if (nextSearch) {
				nextSearch.focus();
				nextSearch.setSelectionRange(query.length, query.length);
			}
		};

		const actions = createElement("div", "vp-top-actions");
		const playNowButton = createVpButton({
			label: "Jugar ahora",
			variant: "primary",
			icon: "play",
			onClick: () => {
				const featured = getFeaturedMap();
				if (featured) {
					navigateToMap("play", featured);
				} else {
					router.navigate("play");
				}
			},
		});
		actions.appendChild(playNowButton);

		const avatar = createElement("button", "vp-avatar", auth ? initials(getAuthDisplayName(auth)) : "V");
		avatar.type = "button";
		avatar.setAttribute("aria-label", auth ? `Mi perfil, ${getAuthDisplayName(auth)}` : "Entrar a mi cuenta");
		avatar.onclick = auth ? () => switchView("profile") : openAuth;

		if (auth) {
			actions.appendChild(createVpButton({
				label: "Amigos",
				variant: "secondary",
				icon: "users",
				onClick: openFriends,
			}));
		}
		actions.appendChild(avatar);

		topbar.appendChild(search);
		if (GAME_VIEWS.includes(activeView)) topbar.appendChild(createViewSwitch("classic", changeGamesView));
		topbar.appendChild(actions);
		return topbar;
	};

	const renderHomeHero = () => {
		const featured = getFeaturedMap();
		const hero = createElement("section", "vp-hero");
		const body = createElement("div", "vp-hero-body");
		const badges = createElement("div", "vp-badge-row");
		badges.appendChild(createBadge(featured ? "star" : "sparkles", featured ? "Mapa destacado" : "Creá tu arena"));
		badges.appendChild(createBadge(featured?.isPublished ? "checkCircle" : "edit", featured?.isPublished ? "Publicado" : "Editor Studio", "dark"));

		const title = createElement("h1", "vp-hero-title", featured?.name || "VIPER ARENA");
		const copy = createElement(
			"p",
			"vp-hero-copy",
			featured
				? clampText(featured.description, "Listo para jugar.")
				: "Armá arenas, guardá versiones y volvé a editarlas desde tu biblioteca."
		);

		const meta = createElement("div", "vp-hero-meta");
		meta.appendChild(createMeta("package", countOf(featured?.objectCount ?? 0, "objeto")));
		meta.appendChild(createMeta("layers", `Versión ${featured?.version ?? 0}`));
		meta.appendChild(createMeta("clock", featured ? formatRelativeDate(featured.updatedAt) : "Listo para crear"));

		const actions = createElement("div", "vp-actions");
		if (featured) {
			actions.appendChild(createVpButton({ label: "Entrar ahora", variant: "primary", icon: "bolt", onClick: () => navigateToMap("play", featured) }));
			if (auth?.user.id === featured.ownerId) {
				actions.appendChild(createVpButton({ label: "Editar mapa", variant: "secondary", icon: "edit", onClick: () => navigateToMap("editor", featured) }));
			}
		} else {
			actions.appendChild(createVpButton({ label: "Crear mapa", variant: "primary", icon: "add", onClick: () => switchView("create") }));
			actions.appendChild(createVpButton({ label: "Jugar sala libre", variant: "secondary", icon: "gamepad", onClick: () => router.navigate("play") }));
		}

		body.appendChild(badges);
		body.appendChild(title);
		body.appendChild(copy);
		body.appendChild(meta);
		body.appendChild(actions);
		hero.appendChild(body);
		return hero;
	};

	const renderContinueSection = () => {
		const section = createElement("section");
		section.appendChild(createElement("h2", "vp-section-title", "Continuar editando"));

		const grid = createElement("div", "vp-card-grid");
		const maps = filterMaps(myMaps).slice(0, 2);
		if (!auth) {
			grid.appendChild(renderEmptyCard("Entrá para ver tus mapas guardados.", openAuth));
		} else if (!maps.length) {
			grid.appendChild(renderEmptyCard("Todavía no tenés mapas guardados.", () => switchView("create")));
		} else {
			maps.forEach((map, index) => grid.appendChild(renderSessionCard(map, index)));
		}
		section.appendChild(grid);
		return section;
	};

	const renderMapSection = (view: LobbyView) => {
		const section = createElement("section");
		const title = view === "popular" ? "Popular ahora" : view === "discover" ? "Descubrir mapas" : "Mapas destacados";
		section.appendChild(createElement("h2", "vp-section-title", title));

		const grid = createElement("div", "vp-card-grid");
		const maps = filterMaps(view === "popular" ? sortByObjects(publicMaps) : publicMaps).slice(0, 8);
		if (loading) {
			grid.appendChild(createElement("div", "vp-empty", "Cargando mapas…"));
		} else if (!maps.length) {
			grid.appendChild(renderEmptyCard("Todavía no hay mapas publicados.", () => switchView("create")));
		} else {
			maps.forEach((map, index) => grid.appendChild(renderMapCard(map, index)));
		}

		section.appendChild(grid);
		return section;
	};

	const renderSessionCard = (map: PlatformMap, index: number) => {
		const card = createElement("article", "vp-session-card");
		card.style.padding = "16px";
		card.style.display = "grid";
		card.style.gridTemplateColumns = "72px minmax(0, 1fr) auto";
		card.style.gap = "16px";
		card.style.alignItems = "center";

		const preview = mapCover(map);

		const body = createElement("div");
		body.style.minWidth = "0";
		body.style.overflowWrap = "anywhere";
		body.appendChild(createElement("h3", "vp-map-title", map.name));
		body.appendChild(createElement("div", "vp-muted", `${formatRelativeDate(map.updatedAt)} · v${map.version}`));

		const edit = createVpButton({ label: "Seguir", variant: "primary", size: "sm", icon: "play", onClick: () => navigateToMap("editor", map) });
		card.appendChild(preview);
		card.appendChild(body);
		card.appendChild(edit);
		return card;
	};

	const renderMapCard = (map: PlatformMap, index: number) => {
		const card = createElement("article", "vp-map-card");
		const preview = mapCover(map);
		preview.appendChild(createElement("span", "vp-map-pill", countOf(map.objectCount, "objeto")));

		const body = createElement("div", "vp-map-body");
		body.appendChild(createElement("h3", "vp-map-title", map.name));
		body.appendChild(createElement("div", "vp-map-copy", clampText(map.description, "Arena creada por la comunidad.")));

		const stats = createElement("div", "vp-map-stats");
		stats.appendChild(createMeta("layers", `v${map.version}`));
		stats.appendChild(createMeta("save", countOf(map.versionCount, "guardado")));
		stats.appendChild(createMeta("clock", formatRelativeDate(map.updatedAt)));

		const actions = createElement("div", "vp-card-actions");
		actions.appendChild(createVpButton({ label: "Jugar", variant: "primary", size: "sm", icon: "play", onClick: () => navigateToMap("play", map) }));
		if (auth?.user.id === map.ownerId) {
			actions.appendChild(createVpButton({ label: "Editar", variant: "secondary", size: "sm", icon: "edit", onClick: () => navigateToMap("editor", map) }));
		} else {
			actions.appendChild(createVpButton({ label: "Ver ficha", variant: "secondary", size: "sm", icon: "eye", onClick: () => openSheet(map) }));
		}

		body.appendChild(stats);
		body.appendChild(actions);
		card.appendChild(preview);
		card.appendChild(body);
		return card;
	};

	const renderStatusPanel = () => {
		const panel = createElement("section", "vp-panel");
		panel.appendChild(createElement("h3", "vp-panel-title", "Estado"));
		panel.appendChild(createElement("div", "vp-muted", auth ? `Cuenta: ${getAuthDisplayName(auth)}` : "Invitado"));
		panel.appendChild(createElement("div", "vp-muted", `${countOf(myMaps.length, "mapa")} en tu biblioteca · ${countOf(publicMaps.length, "publicado")} para jugar`));
		const toast = createElement("div", "vp-toast", status);
		panel.appendChild(toast);
		return panel;
	};

	const getFeaturedMap = () => filterMaps(publicMaps)[0] || filterMaps(myMaps)[0] || null;

	const filterMaps = (maps: PlatformMap[]) => {
		const normalizedQuery = query.trim().toLowerCase();
		if (!normalizedQuery) return maps;
		return maps.filter((map) => {
			const haystack = `${map.name} ${map.description || ""} ${map.owner?.username || ""}`.toLowerCase();
			return haystack.includes(normalizedQuery);
		});
	};

	const handleDeleteMap = async (map: PlatformMap) => {
		if (!window.confirm(`Eliminar "${map.name}"?`)) return;
		try {
			await deleteMap(map.slug);
			setStatus("Mapa eliminado");
			await refreshMaps(true);
		} catch (err) {
			setStatus(err instanceof Error ? err.message : "No se pudo eliminar el mapa");
		}
	};

	render();
	void refreshMaps();
	void refreshSkins();
	unsubscribeSocial = social.subscribe((state) => {
		const next = state.snapshot?.isModerator ?? false;
		if (next === isModerator) return;
		isModerator = next;
		paintSidebar();
	});

	unsubscribeRoute = router.onChange((route) => {
		if (route.mode !== "lobby") disposeLobby();
	});

	return disposeLobby;
}

function renderSidebar(
	activeView: LobbyView,
	switchView: (view: LobbyView) => void,
	auth: StoredAuthSession | null,
	isModerator: boolean,
) {
	const sidebar = createElement("aside", "vp-sidebar");
	const brand = createElement("div", "vp-brand");
	const brandMark = createElement("span", "vp-brand-mark");
	brandMark.appendChild(createVpIcon("gamepad", { size: 20 }));
	brand.appendChild(brandMark);
	brand.appendChild(createElement("span", "vp-brand-text", "VIPERIO"));
	sidebar.appendChild(brand);

	const nav = createElement("nav", "vp-nav");
	nav.setAttribute("aria-label", "Explorar juegos");
	nav.appendChild(createElement("div", "vp-nav-group-label", "Jugar"));
	([
		["home", "home", "Inicio"],
		["discover", "map", "Descubrir"],
		["popular", "fire", "Popular"],
	] as Array<[LobbyView, VpIconName, string]>).forEach(([view, icon, label]) => {
		nav.appendChild(navButton(view, icon, label, activeView, switchView));
	});

	const secondary = createElement("nav", "vp-nav vp-nav-secondary");
	secondary.setAttribute("aria-label", "Crear y cuenta");
	secondary.appendChild(createElement("div", "vp-nav-group-label", "Crear y cuenta"));
	secondary.appendChild(navButton("create", "add", "Crear mapa", activeView, switchView, "is-create"));
	secondary.appendChild(navButton("library", "folder", "Biblioteca", activeView, switchView));
	secondary.appendChild(navButton("profile", "user", "Mi perfil", activeView, switchView));
	secondary.appendChild(navButton("settings", "settings", "Configuración", activeView, switchView));
	if (isModerator) secondary.appendChild(navButton("moderation", "shield", "Moderación", activeView, switchView));

	if (auth) {
		const logout = createButton("vp-nav-btn is-logout", "", () => {
			clearStoredAuth();
			window.location.reload();
		});
		const icon = createVpIcon("logout", { size: 18 });
		icon.classList.add("vp-nav-icon");
		logout.appendChild(icon);
		logout.appendChild(createElement("span", "vp-nav-label", "Salir"));
		secondary.appendChild(logout);
	}

	sidebar.appendChild(nav);
	sidebar.appendChild(secondary);
	return sidebar;
}

function navButton(
	view: LobbyView,
	icon: VpIconName,
	label: string,
	activeView: LobbyView,
	switchView: (view: LobbyView) => void,
	extraClass = "",
) {
	const button = createButton(`vp-nav-btn ${activeView === view ? "is-active" : ""} ${extraClass}`, "", () => switchView(view));
	button.dataset.view = view;
	button.title = label;
	button.setAttribute("aria-label", label);
	if (activeView === view) button.setAttribute("aria-current", "page");
	const iconEl = createVpIcon(icon, { size: 18 });
	iconEl.classList.add("vp-nav-icon");
	button.appendChild(iconEl);
	button.appendChild(createElement("span", "vp-nav-label", label));
	return button;
}

function renderCreateView(
	router: Router,
	auth: StoredAuthSession | null,
	openAuth: () => void,
	setStatus: (message: string) => void,
) {
	const section = createElement("section");
	section.appendChild(createElement("h1", "vp-section-title", "Crear mapa"));

	if (!auth) {
		const empty = createElement("div", "vp-empty");
		empty.appendChild(createElement("h2", "vp-map-title", "Necesitás una cuenta"));
		empty.appendChild(createElement("p", "vp-muted", "Los mapas se guardan en tu cuenta."));
		empty.appendChild(createVpButton({ label: "Entrar", variant: "primary", icon: "login", onClick: openAuth }));
		section.appendChild(empty);
		return section;
	}

	const form = createElement("form", "vp-form") as HTMLFormElement;
	const fields = createElement("div", "vp-panel vp-fieldset");
	const side = createElement("aside", "vp-panel");

	const name = labeledInput("Nombre", "text", "Arena Neon Drift");
	const description = labeledTextarea("Descripción", "Modo, reglas o notas del mapa.");
	const publish = createElement("label", "vp-check-row");
	const publishCopy = createElement("span");
	publishCopy.appendChild(createElement("strong", "", "Publicar en descubrir"));
	publishCopy.appendChild(createElement("div", "vp-muted", "Otras personas podrán encontrarlo y jugarlo. Podés cambiarlo cuando quieras."));
	const publishInput = createElement("input", "vp-check");
	publishInput.type = "checkbox";
	publishInput.checked = PUBLISH_NEW_MAPS_BY_DEFAULT;
	publish.appendChild(publishCopy);
	publish.appendChild(publishInput);

	fields.appendChild(name.label);
	fields.appendChild(description.label);
	fields.appendChild(publish);

	side.appendChild(createElement("h3", "vp-panel-title", "Plantilla"));
	side.appendChild(createElement("div", "vp-muted", "Suelo 100x100 · punto de inicio del jugador · Skybox 04 · listo para editar y probar."));
	side.appendChild(createElement("div", "vp-toast"));
	side.appendChild(createVpButton({ label: "Crear y editar", variant: "primary", icon: "add", onClick: () => form.requestSubmit() }));

	form.onsubmit = async (event) => {
		event.preventDefault();
		const submit = form.querySelector("button") as HTMLButtonElement | null;
		if (submit) submit.disabled = true;
		try {
			const map = await createMap({
				name: name.input.value,
				description: description.input.value,
				isPublished: publishInput.checked,
				data: createEmptyMapData(),
			});
			router.navigate("editor", map.slug);
		} catch (err) {
			setStatus(err instanceof Error ? err.message : "No se pudo crear el mapa");
		} finally {
			if (submit) submit.disabled = false;
		}
	};

	form.appendChild(fields);
	form.appendChild(side);
	section.appendChild(form);
	return section;
}

function renderLibraryView(
	myMaps: PlatformMap[],
	auth: StoredAuthSession | null,
	navigateToMap: (mode: "play" | "editor", map: PlatformMap) => void,
	onDelete: (map: PlatformMap) => void,
	onChanged: () => void,
) {
	const section = createElement("section");
	section.appendChild(createElement("h1", "vp-section-title", "Biblioteca"));

	if (!auth) {
		section.appendChild(createElement("div", "vp-empty", "Entrá para ver tus mapas guardados."));
		return section;
	}

	const grid = createElement("div", "vp-card-grid");
	if (!myMaps.length) {
		grid.appendChild(createElement("div", "vp-empty", "Todavía no hay mapas en tu biblioteca."));
	} else {
		myMaps.forEach((map) => {
			const card = createElement("article", "vp-map-card");
			const preview = mapCover(map);
			preview.appendChild(createElement("span", "vp-map-pill", map.isPublished ? "Publicado" : "Privado"));
			const body = createElement("div", "vp-map-body");
			body.appendChild(createElement("h3", "vp-map-title", map.name));
			body.appendChild(createElement("div", "vp-map-copy", clampText(map.description, "Sin descripción.")));
			body.appendChild(createElement("div", "vp-map-stats", `${countOf(map.objectCount, "objeto")} · v${map.version} · ${formatRelativeDate(map.updatedAt)}`));
			const actions = createElement("div", "vp-card-actions");
			actions.appendChild(createVpButton({ label: "Editar", variant: "primary", size: "sm", icon: "edit", onClick: () => navigateToMap("editor", map) }));
			actions.appendChild(createVpButton({ label: "Jugar", variant: "secondary", size: "sm", icon: "play", onClick: () => navigateToMap("play", map) }));
			const manage = createElement("div", "vp-card-manage");
			manage.append(
				createVpButton({ label: "Detalles", variant: "tinted", accent: "var(--vp-cyan)", size: "xs", icon: "document", onClick: () => openIdentityDialog(map, onChanged) }),
				createVpButton({ label: "Estadísticas", variant: "tinted", accent: "var(--vp-purple)", size: "xs", icon: "sliders", onClick: () => openInsightsDialog(map) }),
				createVpButton({ variant: "danger", size: "xs", icon: "delete", title: "Eliminar mapa", ariaLabel: `Eliminar ${map.name}`, className: "vp-card-delete", onClick: () => onDelete(map) }),
			);
			body.append(actions, manage);
			card.appendChild(preview);
			card.appendChild(body);
			grid.appendChild(card);
		});
	}

	section.appendChild(grid);
	return section;
}

interface ProfileViewOptions {
	auth: StoredAuthSession | null;
	myMaps: PlatformMap[];
	openAuth: () => void;
	skinAssets: PlatformAsset[];
	selectedSkin: SelectedSkin;
	skinLoading: boolean;
	skinStatus: string;
	onActivateSkin: (skin: SelectedSkin) => void;
	onUploadSkin: (file: File) => void;
	registerPreviewCleanup: (cleanup: () => void) => void;
}

function renderProfileView(options: ProfileViewOptions) {
	const {
		auth,
		myMaps,
		openAuth,
		skinAssets,
		selectedSkin,
		skinLoading,
		skinStatus,
		onActivateSkin,
		onUploadSkin,
		registerPreviewCleanup,
	} = options;
	const section = createElement("section");
	section.appendChild(createElement("h1", "vp-section-title", "Mi perfil"));

	if (!auth) {
		const panel = createElement("div", "vp-panel");
		panel.appendChild(createElement("div", "vp-muted", "Sesión de invitado"));
		panel.appendChild(createVpButton({ label: "Entrar", variant: "primary", icon: "login", onClick: openAuth }));
		section.appendChild(panel);
		return section;
	} else {
		const profileHeader = createElement("div", "vp-profile-header");
		const identity = createElement("div");
		identity.appendChild(createElement("h2", "vp-map-title", getAuthDisplayName(auth)));
		identity.appendChild(createElement("div", "vp-muted", auth.user.email));
		identity.appendChild(createElement("div", "vp-muted", `${countOf(myMaps.length, "mapa")} · ${countOf(skinAssets.length, "skin")}`));
		profileHeader.appendChild(identity);
		profileHeader.appendChild(createVpButton({
			label: "Cerrar sesión",
			variant: "danger",
			size: "sm",
			icon: "logout",
			onClick: () => {
				clearStoredAuth();
				window.location.reload();
			},
		}));
		section.appendChild(profileHeader);
	}

	const skinTitle = createElement("h2", "vp-section-title", "Tus skins");
	section.appendChild(skinTitle);

	const skinLayout = createElement("div", "vp-skin-layout");
	const previewPanel = createElement("article", "vp-panel vp-skin-preview-panel");
	previewPanel.appendChild(createElement("h3", "vp-panel-title", "Vista previa de skin"));
	const previewStage = createElement("div", "vp-skin-stage");
	previewPanel.appendChild(previewStage);
	const controls = createElement("div", "vp-skin-controls");
	const rotateLeft = createVpButton({ label: "Girar", variant: "secondary", size: "sm", icon: "rotateLeft", onClick: () => previewStage.dispatchEvent(new CustomEvent("skin-rotate", { detail: -0.35 })) });
	const rotateRight = createVpButton({ label: "Girar", variant: "secondary", size: "sm", icon: "rotateRight", onClick: () => previewStage.dispatchEvent(new CustomEvent("skin-rotate", { detail: 0.35 })) });
	const zoomIn = createVpButton({ label: "Zoom", variant: "secondary", size: "sm", icon: "zoomIn", onClick: () => previewStage.dispatchEvent(new CustomEvent("skin-zoom", { detail: -0.25 })) });
	const zoomOut = createVpButton({ label: "Zoom", variant: "secondary", size: "sm", icon: "zoomOut", onClick: () => previewStage.dispatchEvent(new CustomEvent("skin-zoom", { detail: 0.25 })) });
	controls.appendChild(rotateLeft);
	controls.appendChild(rotateRight);
	controls.appendChild(zoomIn);
	controls.appendChild(zoomOut);
	previewPanel.appendChild(controls);
	previewPanel.appendChild(createElement("div", "vp-muted", selectedSkin.name || "Skin activa"));

	const preview = new SkinPreviewController(previewStage, selectedSkin.url);
	registerPreviewCleanup(() => preview.dispose());

	const libraryPanel = createElement("article", "vp-panel vp-skin-library-panel");
	libraryPanel.appendChild(createElement("h3", "vp-panel-title", "Biblioteca de skins"));
	const skinGrid = createElement("div", "vp-skin-grid");
	skinGrid.appendChild(renderSkinTile({
		id: null,
		name: "Skin base",
		url: DEFAULT_POLYGON_SKIN_URL,
		active: selectedSkin.assetId === null,
		onActivate: () => onActivateSkin({ assetId: null, url: DEFAULT_POLYGON_SKIN_URL, name: "Skin base" }),
	}));

	skinAssets.forEach((asset) => {
		skinGrid.appendChild(renderSkinTile({
			id: asset.id,
			name: asset.name,
			url: asset.fileUrl,
			active: selectedSkin.assetId === asset.id,
			onActivate: () => onActivateSkin({ assetId: asset.id, url: asset.fileUrl, name: asset.name }),
		}));
	});

	if (skinLoading) {
		skinGrid.appendChild(createElement("div", "vp-skin-empty", "Cargando…"));
	} else if (!skinAssets.length) {
		skinGrid.appendChild(createElement("div", "vp-skin-empty", "Subí una skin PNG de 64x64."));
	}

	const fileInput = document.createElement("input");
	fileInput.type = "file";
	fileInput.accept = "image/png";
	fileInput.style.display = "none";
	fileInput.onchange = () => {
		const file = fileInput.files?.[0];
		if (!file) return;
		onUploadSkin(file);
		fileInput.value = "";
	};

	const uploadButton = createVpButton({
		label: skinLoading ? "Subiendo…" : "Subir tu skin",
		variant: "primary",
		icon: "cloudUpload",
		disabled: skinLoading,
		className: "vp-skin-upload-btn",
		onClick: () => fileInput.click(),
	});

	libraryPanel.appendChild(skinGrid);
	libraryPanel.appendChild(fileInput);
	libraryPanel.appendChild(uploadButton);
	if (skinStatus) libraryPanel.appendChild(createElement("div", "vp-toast", skinStatus));

	skinLayout.appendChild(previewPanel);
	skinLayout.appendChild(libraryPanel);
	section.appendChild(skinLayout);
	return section;
}

function renderSkinTile(input: { id: string | null; name: string; url: string; active: boolean; onActivate: () => void }) {
	const tile = createElement("button", `vp-skin-tile ${input.active ? "is-active" : ""}`) as HTMLButtonElement;
	tile.type = "button";
	tile.title = input.name;
	tile.onclick = input.onActivate;
	const preview = createElement("span", "vp-skin-tile-preview");
	preview.style.backgroundImage = `url("${input.url}")`;
	tile.appendChild(preview);
	if (input.active) tile.appendChild(createElement("span", "vp-skin-active", "Activa"));
	return tile;
}

class SkinPreviewController {
	private renderer: THREE.WebGLRenderer;
	private scene: THREE.Scene;
	private camera: THREE.PerspectiveCamera;
	private model: THREE.Group;
	private animationFrame = 0;
	private yaw = 0.45;
	private zoom = 4.1;
	private disposed = false;
	private resizeObserver: ResizeObserver;
	private rotateHandler: EventListener;
	private zoomHandler: EventListener;

	constructor(private mount: HTMLElement, skinUrl: string) {
		this.scene = new THREE.Scene();
		this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
		this.camera.position.set(0, 1.25, this.zoom);

		this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
		this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		this.renderer.outputColorSpace = THREE.SRGBColorSpace;
		this.renderer.domElement.className = "vp-skin-canvas";
		this.mount.appendChild(this.renderer.domElement);

		const ambient = new THREE.HemisphereLight(0xffffff, 0x1b2440, 2.1);
		const key = new THREE.DirectionalLight(0xffffff, 2.4);
		key.position.set(2.2, 3.4, 4);
		this.scene.add(ambient, key);

		this.model = this.createModel(skinUrl);
		this.model.rotation.y = this.yaw;
		this.scene.add(this.model);

		this.rotateHandler = (event) => {
			this.yaw += Number((event as CustomEvent<number>).detail || 0);
			this.model.rotation.y = this.yaw;
			this.renderFrame();
		};
		this.zoomHandler = (event) => {
			this.zoom = THREE.MathUtils.clamp(this.zoom + Number((event as CustomEvent<number>).detail || 0), 2.7, 5.5);
			this.camera.position.z = this.zoom;
			this.renderFrame();
		};
		this.mount.addEventListener("skin-rotate", this.rotateHandler);
		this.mount.addEventListener("skin-zoom", this.zoomHandler);

		this.resizeObserver = new ResizeObserver(() => this.resize());
		this.resizeObserver.observe(this.mount);
		this.resize();
		this.animate();
	}

	dispose() {
		if (this.disposed) return;
		this.disposed = true;
		cancelAnimationFrame(this.animationFrame);
		this.resizeObserver.disconnect();
		this.mount.removeEventListener("skin-rotate", this.rotateHandler);
		this.mount.removeEventListener("skin-zoom", this.zoomHandler);
		this.model.traverse((child: any) => {
			if (child.geometry) child.geometry.dispose();
			if (child.material) {
				const materials = Array.isArray(child.material) ? child.material : [child.material];
				materials.forEach((material: THREE.Material & { map?: THREE.Texture }) => {
					material.map?.dispose();
					material.dispose();
				});
			}
		});
		this.renderer.dispose();
		this.renderer.domElement.remove();
	}

	private resize() {
		const rect = this.mount.getBoundingClientRect();
		const width = Math.max(180, Math.floor(rect.width));
		const height = Math.max(260, Math.floor(rect.height));
		this.camera.aspect = width / height;
		this.camera.updateProjectionMatrix();
		this.renderer.setSize(width, height, false);
		this.renderFrame();
	}

	private animate = () => {
		if (this.disposed) return;
		this.model.rotation.y += 0.003;
		this.yaw = this.model.rotation.y;
		this.renderFrame();
		this.animationFrame = requestAnimationFrame(this.animate);
	};

	private renderFrame() {
		this.camera.lookAt(0, 0.95, 0);
		this.renderer.render(this.scene, this.camera);
	}

	private createModel(skinUrl: string) {
		const group = new THREE.Group();
		group.position.y = -0.1;

		const texture = new THREE.TextureLoader().load(skinUrl, undefined, undefined, () => {
			// The skin could not be downloaded (no connection, deleted file): our own one, never an invisible character.
			if (this.disposed) return;
			material.map = new THREE.CanvasTexture(fallbackSkin());
			material.map.magFilter = material.map.minFilter = THREE.NearestFilter;
			material.map.generateMipmaps = false;
			material.map.colorSpace = THREE.SRGBColorSpace;
			material.needsUpdate = true;
			this.mount.dataset.offline = "true";
		});
		texture.magFilter = THREE.NearestFilter;
		texture.minFilter = THREE.NearestFilter;
		texture.colorSpace = THREE.SRGBColorSpace;

		const material = new THREE.MeshStandardMaterial({
			map: texture,
			roughness: 0.92,
			metalness: 0,
			transparent: true,
			alphaTest: 0.5,
			side: THREE.DoubleSide,
		});

		const pixel = 0.055;
		const addPart = (name: string, w: number, h: number, d: number, u: number, v: number, x: number, y: number, z: number) => {
			const mesh = new THREE.Mesh(createSkinBoxGeometry(w, h, d, u, v), material);
			mesh.name = name;
			mesh.scale.set(pixel, pixel, pixel);
			mesh.position.set(x, y, z);
			group.add(mesh);
			return mesh;
		};

		addPart("head", 8, 8, 8, 0, 0, 0, 1.88, 0);
		addPart("body", 8, 12, 4, 16, 16, 0, 1.32, 0);
		addPart("rightArm", 4, 12, 4, 40, 16, 0.34, 1.32, 0);
		addPart("leftArm", 4, 12, 4, 32, 48, -0.34, 1.32, 0);
		addPart("rightLeg", 4, 12, 4, 0, 16, 0.12, 0.66, 0);
		addPart("leftLeg", 4, 12, 4, 16, 48, -0.12, 0.66, 0);
		return group;
	}
}

function createSkinBoxGeometry(w: number, h: number, d: number, u: number, v: number) {
	const geometry = new THREE.BoxGeometry(w, h, d);
	const width = 64;
	const height = 64;

	const mapUV = (x: number, y: number, w1: number, h1: number) => {
		const u1 = x / width;
		const v1 = 1 - (y + h1) / height;
		const u2 = (x + w1) / width;
		const v2 = 1 - y / height;
		return [
			new THREE.Vector2(u2, v1),
			new THREE.Vector2(u2, v2),
			new THREE.Vector2(u1, v2),
			new THREE.Vector2(u1, v1),
		];
	};

	const order = [
		mapUV(u, v + d, d, h),
		mapUV(u + d + w, v + d, d, h),
		mapUV(u + d, v, w, d),
		mapUV(u + d + w, v, w, d),
		mapUV(u + d, v + d, w, h),
		mapUV(u + d + w + d, v + d, w, h),
	];
	const uvAttribute = geometry.attributes.uv;

	for (let i = 0; i < 6; i += 1) {
		const faceUVs = order[i];
		uvAttribute.setXY(i * 4 + 0, faceUVs[2].x, faceUVs[2].y);
		uvAttribute.setXY(i * 4 + 1, faceUVs[1].x, faceUVs[1].y);
		uvAttribute.setXY(i * 4 + 2, faceUVs[3].x, faceUVs[3].y);
		uvAttribute.setXY(i * 4 + 3, faceUVs[0].x, faceUVs[0].y);
	}

	geometry.attributes.uv.needsUpdate = true;
	return geometry;
}

function titled(title: string, content: HTMLElement) {
	const section = createElement("section");
	section.append(createElement("h1", "vp-section-title", title), content);
	return section;
}

/** The map's real cover, or its own drawing: never a texture that has nothing to do with it. */
function mapCover(map: PlatformMap) {
	return createCover({ id: map.id, name: map.name, coverUrl: map.coverAsset?.fileUrl ?? null });
}

function uniqueMaps(maps: PlatformMap[]) {
	return [...new Map(maps.map((map) => [map.id, map])).values()];
}

const countOf = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function renderActivityPanel(maps: PlatformMap[]) {
	const panel = createElement("section", "vp-panel");
	panel.appendChild(createElement("h3", "vp-panel-title", "Cambios recientes"));
	const list = createElement("div", "vp-activity-list");
	sortByDate(maps).slice(0, 4).forEach((map) => {
		const item = createElement("div", "vp-recent-item");
		const avatar = createElement("div", "vp-dot-avatar", initials(map.owner?.displayName || map.owner?.username || "V"));
		item.appendChild(avatar);
		const copy = createElement("div", "vp-activity-copy");
		const name = createElement("strong", "", map.name);
		name.title = map.name;
		copy.appendChild(name);
		const metaText = `${countOf(map.objectCount, "objeto")} · ${formatRelativeDate(map.updatedAt)}`;
		const meta = createElement("div", "vp-muted", metaText);
		meta.title = metaText;
		copy.appendChild(meta);
		item.appendChild(copy);
		list.appendChild(item);
	});
	if (!list.children.length) list.appendChild(createElement("div", "vp-muted", "Todavía no hay cambios."));
	panel.appendChild(list);
	return panel;
}

function renderRankingPanel(maps: PlatformMap[]) {
	const panel = createElement("section", "vp-panel");
	panel.appendChild(createElement("h3", "vp-panel-title", "Mapas con más objetos"));
	const list = createElement("div", "vp-rank-list");
	sortByObjects(maps).slice(0, 5).forEach((map, index) => {
		const item = createElement("div", "vp-rank-item");
		const rank = createElement("div", "vp-dot-avatar");
		rank.appendChild(createVpIcon(index === 0 ? "trophy" : "star", { size: 16 }));
		item.appendChild(rank);
		const copy = createElement("div", "vp-rank-copy");
		const name = createElement("strong", "", map.name);
		name.title = map.name;
		copy.appendChild(name);
		const metaText = `${countOf(map.objectCount, "objeto")} · v${map.version}`;
		const meta = createElement("div", "vp-muted", metaText);
		meta.title = metaText;
		copy.appendChild(meta);
		item.appendChild(copy);
		list.appendChild(item);
	});
	if (!list.children.length) list.appendChild(createElement("div", "vp-muted", "Publicá un mapa para aparecer acá."));
	panel.appendChild(list);
	return panel;
}

function renderEmptyCard(text: string, action: () => void) {
	const empty = createElement("div", "vp-empty");
	empty.appendChild(createElement("div", "", text));
	empty.appendChild(createVpButton({ label: "Continuar", variant: "secondary", size: "sm", icon: "arrowRight", onClick: action }));
	return empty;
}

function createBadge(icon: VpIconName, text: string, variant = "") {
	const badge = createElement("span", `vp-badge ${variant}`.trim());
	badge.appendChild(createVpIcon(icon, { size: 14 }));
	badge.appendChild(document.createTextNode(text));
	return badge;
}

function createMeta(icon: VpIconName, text: string) {
	const meta = createElement("span", "vp-meta-item");
	meta.appendChild(createVpIcon(icon, { size: 15 }));
	meta.appendChild(document.createTextNode(text));
	return meta;
}

function labeledInput(title: string, type: string, placeholder: string) {
	const label = createElement("label", "vp-label", title);
	const input = createElement("input", "vp-input") as HTMLInputElement;
	input.type = type;
	input.placeholder = placeholder;
	input.required = true;
	label.appendChild(input);
	return { label, input };
}

function labeledTextarea(title: string, placeholder: string) {
	const label = createElement("label", "vp-label", title);
	const input = createElement("textarea", "vp-textarea") as HTMLTextAreaElement;
	input.placeholder = placeholder;
	label.appendChild(input);
	return { label, input };
}

function sortByDate(maps: PlatformMap[]) {
	return [...maps].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

function sortByObjects(maps: PlatformMap[]) {
	return [...maps].sort((a, b) => b.objectCount - a.objectCount || new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

function getInitials(name: string) {
	return name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase() || "")
		.join("") || "V";
}

function cleanup(hiddenStates: Map<string, string | null>) {
	hiddenStates.forEach((display, id) => {
		const el = document.getElementById(id);
		if (!el) return;
		el.style.display = display ?? "";
	});
}
