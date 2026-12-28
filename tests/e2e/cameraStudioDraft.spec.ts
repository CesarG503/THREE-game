import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const html = readFileSync("index.html", "utf8").replace(
	/<script[^>]*src="\/src\/client\/main.ts"[^>]*><\/script>/,
	`<script type="module">
		import { Game } from "/src/client/Game.ts";
		import { Router } from "/src/client/routing/Router.ts";
		const router = new Router(); router.currentRoute = { mode: "editor", roomId: "TEST1" };
		const init = Game.prototype.initGame;
		Game.prototype.initGame = function() { init.call(this); this.sceneManager.renderer.setPixelRatio(0.7); this.sceneManager.renderer.shadowMap.enabled = false; };
		window.game = new Game(router);
	</script>`,
);

test("a pending Camera Studio gallery capture cannot stop the detail preview", async ({ page }) => {
	test.setTimeout(120_000);
	const bootstrapErrors: string[] = [];
	page.on("pageerror", error => bootstrapErrors.push(error.message));
	page.on("console", message => { if (message.type() === "error") bootstrapErrors.push(message.text()); });
	await page.routeWebSocket("**/ws", socket => socket.send(JSON.stringify({ type: "connected" })));
	await page.route("**/api/**", route => route.fulfill({ json: { assets: [], prefabs: [], maps: [] } }));
	await page.route("**/editor/TEST1", route => route.fulfill({ contentType: "text/html", body: html }));
	await page.goto("/editor/TEST1", { waitUntil: "domcontentloaded" });
	await page.waitForFunction(() => !!(window as any).game?.constructionMenu?.gameConfigPanel, { timeout: 60_000 }).catch(() => {
		throw new Error(`editor bootstrap timed out; browser errors=${bootstrapErrors.join(" | ") || "none captured"}`);
	});
	await page.evaluate(() => {
		const game = (window as any).game;
		const studio = game.constructionMenu.gameConfigPanel;
		const renderThumbnails = studio.renderCameraGalleryThumbnails;
		studio.renderCameraGalleryThumbnails = function (...args: unknown[]) {
			const originalRAF = window.requestAnimationFrame;
			window.requestAnimationFrame = callback => {
				(window as any).releaseGalleryCapture = () => callback(performance.now());
				return 0;
			};
			try {
				return renderThumbnails.apply(this, args);
			} finally {
				window.requestAnimationFrame = originalRAF;
			}
		};
		document.querySelector("#viper-route-loading")?.remove();
		if (!game.constructionMenu.isVisible) game.constructionMenu.toggle();
	});
	await page.getByText("Config Partida", { exact: true }).click();
	await page.getByRole("button", { name: "Cámaras", exact: true }).click();
	await page.locator(".camera-gallery .camera-card").filter({ hasText: "Persecución dinámica" }).click();
	await expect(page.locator(".camera-detail [data-camera-preview-canvas]")).toBeVisible();
	const rendered = await page.evaluate(() => {
		const state = window as any;
		const stage = state.game.cameraPreviewStage;
		const { canvas, profile, frames } = stage;
		state.releaseGalleryCapture();
		if (stage.canvas !== canvas || stage.profile !== profile || !canvas.isConnected) {
			throw new Error("A cancelled gallery capture detached the detail preview");
		}
		stage.render(1 / 60);
		return stage.frames > frames;
	});
	expect(rendered).toBe(true);
	await page.locator(".camera-back").click();
	await expect(page.locator(".camera-gallery")).toBeVisible({ timeout: 10_000 });
	await expect(page.getByRole("button", { name: "Ver plantilla Cámara fija" })).toBeVisible();
	await page.evaluate(() => (window as any).game.dispose?.());
});

test("Camera Studio explores templates as drafts, previews edits, applies, assigns, saves and reloads", async ({ page }) => {
	test.setTimeout(240_000);
	// Isolate Vite live reload, just like the editor fixture.
	await page.routeWebSocket(/:\d+\/\?token=/, socket => socket.send(JSON.stringify({ type: "connected" })));
	await page.routeWebSocket("**/ws", socket => socket.send(JSON.stringify({ type: "connected" })));
	await page.route("**/api/**", route => route.fulfill({ json: { assets: [], prefabs: [], maps: [] } }));
	await page.route("**/api/maps/TEST1", route => route.fulfill({ json: { id: "TEST1", version: 2 } }));
	await page.route("**/editor/TEST1", route => route.fulfill({ contentType: "text/html", body: html }));
	const browserErrors: string[] = [];
	page.on("pageerror", error => browserErrors.push(error.message));
	page.on("console", message => {
		const text = message.text();
		if (message.type() === "error" && !text.startsWith("[vite] failed to connect to websocket.") && !text.includes("Failed to send error to Vite server")) browserErrors.push(`console: ${text}`);
	});
	page.on("requestfailed", request => {
		const reason = request.failure()?.errorText ?? "unknown";
		if (reason !== "net::ERR_ABORTED") browserErrors.push(`request failed: ${request.url()} (${reason})`);
	});
	await page.goto("/editor/TEST1", { waitUntil: "domcontentloaded" });
	try {
		await page.waitForFunction(() => !!(window as any).game?.constructionMenu?.gameConfigPanel, { timeout: 30_000 });
	} catch (error) {
		const state = await page.evaluate(() => ({ game: !!(window as any).game, rapier: !!(window as any).game?.world, init: !!(window as any).game?.sceneManager, veil: document.querySelector("#viper-route-loading")?.textContent }));
		throw new Error(`Editor bootstrap did not finish: ${JSON.stringify(state)}; browser errors: ${browserErrors.join(" | ")}; ${String(error)}`);
	}
	// This fixture boots the full editor without the platform experience service; its route-loading veil is unrelated to Camera Studio.
	await page.evaluate(() => document.querySelector("#viper-route-loading")?.remove());
	await page.evaluate(() => { const menu = (window as any).game.constructionMenu; if (!menu.isVisible) menu.toggle(); });
	await page.getByText("Config Partida", { exact: true }).click();
	await page.getByRole("button", { name: "Cámaras", exact: true }).click();
	const gallery = page.locator(".camera-gallery");
	await expect(gallery).toBeVisible();
	await page.getByRole("button", { name: "Carreras", exact: true }).click();
	await expect(gallery.getByRole("button", { name: "Ver plantilla Persecución dinámica" })).toBeVisible();
	await expect(gallery.getByRole("button", { name: "Ver plantilla Cámara fija" })).toHaveCount(0);
	await page.getByRole("button", { name: "Mis perfiles", exact: true }).click();
	await expect(gallery.getByRole("button", { name: "Crear perfil vacío" })).toBeVisible();
	await expect(gallery.getByRole("button", { name: "Ver plantilla Persecución dinámica" })).toHaveCount(0);
	await page.getByRole("button", { name: "Todas", exact: true }).click();
	await page.screenshot({ path: test.info().outputPath("camera-gallery.png") });
	const baseline = await page.evaluate(async () => {
		const g = (window as any).game;
		const { cameraConfigSnapshot } = await import("/src/client/camera/cameraState.ts");
		const config = g.constructionMenu.logicSystem.gameConfig;
		g.cameraSavedSnapshot = cameraConfigSnapshot(config, g.playerConfigManager.profiles);
		return { count: config.cameraProfiles.length, saved: g.cameraSavedSnapshot };
	});
	await gallery.locator(".camera-gallery-section").first().locator(".camera-card").filter({ hasText: "Persecución dinámica" }).click();
	const panel = page.locator(".camera-detail");
	await expect(panel.locator(".camera-stage-header")).toContainText("Plantilla · borrador");
	await page.waitForFunction(() => !!(window as any).game.cameraPreviewStage?.active);
	expect(await page.evaluate(() => (window as any).game.cameraPreviewStage.profile.style)).toBe("third-person");
	let current = await page.evaluate(() => {
		const g = (window as any).game;
		return { count: g.constructionMenu.logicSystem.gameConfig.cameraProfiles.length, fov: g.cameraPreviewStage.profile.fov,
			snapshot: g.cameraSavedSnapshot, playControls: document.querySelectorAll('[data-preview-control="play"]').length,
			canvasAspect: g.cameraPreviewStage.canvas.getBoundingClientRect().width / g.cameraPreviewStage.canvas.getBoundingClientRect().height };
	});
	expect(current).toMatchObject({ count: baseline.count, fov: 68, snapshot: baseline.saved, playControls: 1 });
	expect(current.canvasAspect).toBeCloseTo(16 / 9, 2);
	const driveFraming = await page.evaluate(async () => {
		const g = (window as any).game, stage = g.cameraPreviewStage;
		const THREE = await import("/node_modules/three/build/three.module.js" as string);
		const projected = stage.bike.position.clone().project(stage.camera);
		const bounds = new THREE.Box3().setFromObject(stage.bike), min = bounds.min, max = bounds.max;
		const corners = [new THREE.Vector3(min.x,min.y,min.z),new THREE.Vector3(min.x,min.y,max.z),new THREE.Vector3(min.x,max.y,min.z),new THREE.Vector3(min.x,max.y,max.z),new THREE.Vector3(max.x,min.y,min.z),new THREE.Vector3(max.x,min.y,max.z),new THREE.Vector3(max.x,max.y,min.z),new THREE.Vector3(max.x,max.y,max.z)].map(point => point.project(stage.camera));
		const frame = { minX: Math.min(...corners.map(p=>p.x)), maxX: Math.max(...corners.map(p=>p.x)), minY: Math.min(...corners.map(p=>p.y)), maxY: Math.max(...corners.map(p=>p.y)) };
		return { projected: projected.toArray(), collisionDistance: stage.controller.currentCollisionDistance,
			bikeLoaded: stage.bike.userData.motorbikeLoaded, ignoreRootIsBike: stage.controller.collisionIgnoreRoot === stage.bike, frame };
	});
	expect(driveFraming.bikeLoaded).toBe(true);
	expect(driveFraming.ignoreRootIsBike).toBe(true);
	// Track geometry may shorten the arm; the bike itself must be excluded from obstruction hits.
	expect(driveFraming.collisionDistance).toBeGreaterThan(2);
	expect(driveFraming.frame.maxY - driveFraming.frame.minY).toBeGreaterThan(0.12);
	expect(driveFraming.frame.maxY - driveFraming.frame.minY).toBeLessThan(0.85);
	expect(Math.abs(driveFraming.projected[0])).toBeLessThan(0.8);
	expect(Math.abs(driveFraming.projected[1])).toBeLessThan(0.8);
	const mountedPose = await page.evaluate(async () => {
		const g = (window as any).game;
		const THREE = await import("/node_modules/.vite/deps/three.js" as string);
		g.activePlatformMap = { id: "TEST1", name: "QA Neon Route", currentVersion: { data: { objects: [] } } };
		g.cameraPreviewOriginalMounted = g.vehicleSystem?.mounted ?? null;
		g.cameraPreviewTestVehicle = new THREE.Group();
		if (g.vehicleSystem) g.vehicleSystem.mounted = g.cameraPreviewTestVehicle;
		const pose = g.constructionMenu.gameConfigPanel.cameraPreviewRuntimePose();
		if (g.vehicleSystem) g.vehicleSystem.mounted = g.cameraPreviewOriginalMounted;
		return pose?.subjectRoot === g.cameraPreviewTestVehicle;
	});
	expect(mountedPose).toBe(true);
	const name = "Perspectiva de carrera QA";
	await panel.getByRole("textbox", { name: "Nombre del perfil de cámara" }).fill(name);
	await panel.getByRole("textbox", { name: "Nombre del perfil de cámara" }).press("Tab");
	await expect(panel.locator(".camera-stage-header strong")).toHaveText(name);
	await panel.locator(".camera-control").filter({ hasText: "Campo de visión" }).locator('input[type="number"]').fill("84");
	await panel.locator(".camera-control").filter({ hasText: "Campo de visión" }).locator('input[type="number"]').press("Tab");
	await expect.poll(() => page.evaluate(() => (window as any).game.cameraPreviewStage.profile.fov)).toBe(84);
	current = await page.evaluate(() => {
		const g = (window as any).game;
		return { count: g.constructionMenu.logicSystem.gameConfig.cameraProfiles.length,
			profileCountInPreview: !!g.cameraPreviewStage.profile, frames: g.cameraPreviewStage.frames,
			actionLabels: [...document.querySelectorAll(".camera-stage-actions button")].map((button: any) => button.textContent) };
	});
	expect(current.count).toBe(baseline.count);
	expect(current.profileCountInPreview).toBe(true);
	expect(current.actionLabels).toEqual(["Probar en mi mapa", "Configurar secuencia de carrera", "Crear perfil sin asignar", "Usar como cámara inicial", "Usar al conducir"]);
	await expect.poll(() => page.evaluate(() => (window as any).game.cameraPreviewStage.frames)).toBeGreaterThan(2);
	await page.screenshot({ path: test.info().outputPath("camera-studio-desktop.png") });
	await panel.getByRole("button", { name: "Probar en mi mapa" }).click();
	await expect(page.locator("[data-camera-test-bar]")).toBeVisible();
	await expect.poll(() => page.evaluate(() => (window as any).game.cameraController.activeProfileId)).toBe("camera-test");
	const appliedTemporarily = await page.evaluate(() => ({
		distance: (window as any).game.cameraController.thirdPersonDistance,
		profileCount: (window as any).game.constructionMenu.logicSystem.gameConfig.cameraProfiles.length,
	}));
	// The live gameplay camera pulls in against nearby map geometry. Keep a
	// useful follow distance while allowing the collision solver to clamp it.
	expect(appliedTemporarily.distance).toBeGreaterThanOrEqual(1.5);
	expect(appliedTemporarily.distance).toBeLessThanOrEqual(4.6);
	expect(appliedTemporarily.profileCount).toBe(baseline.count);
	const quickFov = page.locator("[data-camera-test-bar]").getByRole("slider", { name: "Campo de visión" });
	await quickFov.focus();
	await quickFov.press("ArrowRight");
	await expect(quickFov).toHaveValue("85");
	await page.locator("[data-camera-test-bar]").getByRole("button", { name: "Volver al panel" }).click();
	await expect(panel.locator(".camera-control").filter({ hasText: "Campo de visión" }).locator('input[type="number"]')).toHaveValue("85");
	await panel.locator(".camera-control").filter({ hasText: "Campo de visión" }).locator('input[type="number"]').fill("84");
	await panel.locator(".camera-control").filter({ hasText: "Campo de visión" }).locator('input[type="number"]').press("Tab");
	await panel.getByRole("button", { name: "Probar en mi mapa" }).click();
	await page.locator("[data-camera-test-bar]").getByRole("button", { name: /^Usar en mi rol:/ }).click();
	await expect(page.locator("[data-camera-test-bar]")).toHaveCount(0);
	await expect(panel.getByRole("button", { name: "Ya es la cámara inicial" })).toBeDisabled();
	await expect(page.locator(".camera-status")).toContainText("Asignado a:");
	await page.locator('.camera-status [data-camera-save-action="save"]').click();
	await expect(page.locator(".camera-status")).toContainText("Guardado en el servidor");
	await panel.locator(".camera-control").filter({ hasText: "Campo de visión" }).locator('input[type="number"]').fill("72");
	await panel.locator(".camera-control").filter({ hasText: "Campo de visión" }).locator('input[type="number"]').press("Tab");
	await panel.getByRole("button", { name: "Recargar guardado" }).click();
	await expect.poll(() => page.evaluate(() => (window as any).game.constructionMenu.logicSystem.gameConfig.cameraProfiles.at(-1).fov)).toBe(84);
	const roundTrip = await page.evaluate(() => {
		const g = (window as any).game;
		const saved = JSON.parse(JSON.stringify(g.saveMap()));
		const profile = saved.gameConfig.cameraProfiles.at(-1);
		const role = saved.playerConfig.profiles.find((item: any) => item.cameraProfileId === profile.id);
		g.loadMap(saved);
		return { profile, roleId: role?.id, reloadedProfile: g.constructionMenu.logicSystem.gameConfig.cameraProfiles.find((item: any) => item.id === profile.id),
			reloadedRole: g.playerConfigManager.profiles.find((item: any) => item.id === role?.id)?.cameraProfileId };
	});
	expect(roundTrip.profile.fov).toBe(84);
	expect(roundTrip.profile.name).toBe(name);
	expect(roundTrip.roleId).toBeTruthy();
	expect(roundTrip.reloadedProfile.fov).toBe(84);
	expect(roundTrip.reloadedRole).toBe(roundTrip.profile.id);
	await panel.getByRole("button", { name: "‹ Todas las cámaras" }).click();
	const galleryReturn = await page.evaluate(() => ({
		view: (window as any).game.constructionMenu.gameConfigPanel.cameraStudioView,
		rootCount: document.querySelectorAll(".camera-gallery").length,
		rootConnected: !!(window as any).game.constructionMenu.gameConfigPanel.cameraStudioRoot?.isConnected,
		buttons: Array.from(document.querySelectorAll(".camera-gallery button")).map((button: any) => button.getAttribute("aria-label") || button.textContent?.trim()).slice(0, 5),
	}));
	expect(galleryReturn, `gallery return failed; browser errors: ${browserErrors.join(" | ")}`).toMatchObject({ view: "gallery", rootCount: 1, rootConnected: true });
	await page.locator(".camera-gallery-filters").getByRole("button", { name: "Todas", exact: true }).click();
	await page.evaluate(async () => {
		const THREE = await import("/node_modules/.vite/deps/three.js" as string);
		const g = (window as any).game;
		const player = g.character.getPosition();
		const anchor = new THREE.Group();
		anchor.name = "QA Preview Anchor";
		anchor.userData.mapObjectType = "logic_camera";
		anchor.userData.uuid = "camera-studio-qa-anchor";
		anchor.userData.logicProperties = { mode: "fixed", fov: 55, far: 1000, eyeHeightOffset: 0 };
		anchor.position.copy(player).add(new THREE.Vector3(0, 2, -6));
		const cameraPose = new THREE.PerspectiveCamera();
		cameraPose.position.copy(anchor.position);
		cameraPose.lookAt(player.clone().add(new THREE.Vector3(0, 1, 0)));
		anchor.quaternion.copy(cameraPose.quaternion);
		g.sceneManager.scene.add(anchor);
	});
	await page.getByRole("button", { name: "Ver plantilla Cámara fija" }).dispatchEvent("click");
	await expect(panel.getByRole("combobox", { name: "Cámara del mapa para el encuadre" })).toBeVisible();
	await panel.getByRole("combobox", { name: "Cámara del mapa para el encuadre" }).selectOption("camera-studio-qa-anchor");
	await expect.poll(() => page.evaluate(() => {
		const g = (window as any).game;
		return g.cameraPreviewStage.usingRuntimeMapCamera && g.cameraPreviewStage.lastRenderScene === g.sceneManager.scene;
	})).toBe(true);
	expect(await page.evaluate(() => (window as any).game.cameraPreviewStage.profile.style)).toBe("fixed");
	const fixedSubject = await page.evaluate(async () => {
		const THREE = await import("/node_modules/.vite/deps/three.js" as string);
		const g = (window as any).game, stage = g.cameraPreviewStage;
		g.sceneManager.scene.updateMatrixWorld(true);
		stage.camera.updateMatrixWorld(true);
		const model = g.character.getActiveModelGroup();
		const bounds = new THREE.Box3().setFromObject(model);
		const projected = [bounds.min, bounds.max].map(point => point.clone().project(stage.camera));
		return {
			projectedCenter: projected[0].clone().add(projected[1]).multiplyScalar(0.5).toArray(),
			sourceMatchesActiveModel: stage.glbSource === (g.character.currentType === "glb" ? g.character.glbModel : null),
			skinMatchesPlayer: stage.skin?.skinUrl === g.character.polygonModelSkin?.skinUrl,
			cameraFov: stage.camera.fov,
			subjectVisible: !!model?.visible,
			staleBikeVisible: stage.bike?.visible,
			usingRuntimeMapCamera: stage.usingRuntimeMapCamera,
			previewUsesCurrentMap: stage.lastRenderScene === g.sceneManager.scene,
		};
	});
	expect(Math.abs(fixedSubject.projectedCenter[0])).toBeLessThan(0.8);
	expect(Math.abs(fixedSubject.projectedCenter[1])).toBeLessThan(0.8);
	expect(fixedSubject.sourceMatchesActiveModel).toBe(true);
	expect(fixedSubject.skinMatchesPlayer).toBe(true);
	expect(fixedSubject.cameraFov).toBe(55);
	expect(fixedSubject.subjectVisible).toBe(true);
	expect(fixedSubject.staleBikeVisible).toBe(false);
	expect(fixedSubject.usingRuntimeMapCamera).toBe(true);
	expect(fixedSubject.previewUsesCurrentMap).toBe(true);
	for (const [width, height] of [[1920, 1080], [1366, 768]] as const) {
		await page.setViewportSize({ width, height });
		const desktop = await page.locator(".camera-detail").evaluate(node => ({
			rootRight: node.getBoundingClientRect().right,
			rootBottom: node.getBoundingClientRect().bottom,
			stageWidth: node.querySelector(".camera-stage")!.getBoundingClientRect().width,
			previewWidth: node.querySelector<HTMLCanvasElement>("[data-camera-preview-canvas]")!.getBoundingClientRect().width,
			stageRight: node.querySelector(".camera-stage")!.getBoundingClientRect().right,
			stageBottom: node.querySelector(".camera-stage")!.getBoundingClientRect().bottom,
			inspectorLeft: node.querySelector(".camera-inspector")!.getBoundingClientRect().left,
			statusTop: node.querySelector(".camera-status")!.getBoundingClientRect().top,
			statusBottom: node.querySelector(".camera-status")!.getBoundingClientRect().bottom,
		}));
		console.log(`Camera Studio ${width}x${height}`, JSON.stringify(desktop));
		expect(desktop.rootRight).toBeLessThanOrEqual(width);
		expect(desktop.stageWidth).toBeGreaterThan(500);
		expect(desktop.previewWidth).toBeGreaterThan(Math.min(desktop.stageWidth * 0.72, 720));
		expect(desktop.inspectorLeft).toBeGreaterThan(desktop.stageRight - 1);
		expect(desktop.stageBottom).toBeLessThanOrEqual(desktop.statusTop + 1);
		expect(desktop.statusTop).toBeLessThanOrEqual(height + 1);
		expect(desktop.statusBottom).toBeLessThanOrEqual(desktop.rootBottom + 1);
		await page.screenshot({ path: test.info().outputPath(`camera-studio-${width}x${height}.png`), fullPage: true });
	}
	await page.setViewportSize({ width: 390, height: 844 });
	const mobile = await page.locator(".camera-detail").evaluate(node => ({
		display: getComputedStyle(node).display,
		stageWidth: node.querySelector(".camera-stage")!.getBoundingClientRect().width,
		previewWidth: node.querySelector<HTMLCanvasElement>("[data-camera-preview-canvas]")!.getBoundingClientRect().width,
		stageRight: node.querySelector(".camera-stage")!.getBoundingClientRect().right,
		essentialBottom: node.querySelector(".camera-control")!.getBoundingClientRect().bottom,
	}));
	expect(mobile.display).toBe("block");
	expect(mobile.stageWidth).toBeGreaterThan(250);
	expect(mobile.previewWidth).toBeGreaterThan(250);
	expect(mobile.stageRight).toBeLessThanOrEqual(390);
	expect(mobile.essentialBottom).toBeLessThanOrEqual(844);
	await page.screenshot({ path: test.info().outputPath("camera-studio-mobile.png"), fullPage: true });
	expect(browserErrors).toEqual([]);
});

test("assigning a draft to another player role keeps the editor role and vehicle camera unchanged", async ({ page }) => {
	test.setTimeout(120_000);
	let savedMap: any;
	await page.routeWebSocket("**/ws", socket => socket.send(JSON.stringify({ type: "connected" })));
	await page.route("**/api/**", route => route.fulfill({ json: { assets: [], prefabs: [], maps: [] } }));
	await page.route("**/api/maps/TEST1", route => {
		if (route.request().method() === "PUT") savedMap = route.request().postDataJSON().data;
		return route.fulfill({ json: { id: "TEST1", version: 2 } });
	});
	await page.route("**/editor/TEST1", route => route.fulfill({ contentType: "text/html", body: html }));
	await page.goto("/editor/TEST1", { waitUntil: "domcontentloaded" });
	await page.waitForFunction(() => !!(window as any).game?.constructionMenu?.gameConfigPanel);
	const setup = await page.evaluate(async () => {
		const game = (window as any).game;
		const menu = game.constructionMenu;
		const manager = game.playerConfigManager;
		const current = manager.getCurrentProfile();
		const other = manager.profiles.find((role: any) => role.id !== current.id);
		const { cameraConfigSnapshot } = await import("/src/client/camera/cameraState.ts");
		const { createProfileFromPreset } = await import("/src/client/camera/cameraPresets.ts");
		const preset = (await import("/src/client/camera/cameraPresets.ts")).CAMERA_PRESETS.find(item => item.demo === "drive")!;
		const config = menu.logicSystem.gameConfig;
		const vehicle = createProfileFromPreset(preset.id, config.cameraProfiles, { name: "Vista al montar" }, "qa-vehicle")!;
		config.cameraProfiles = [...(config.cameraProfiles ?? []), vehicle];
		manager.updateProfile(other.id, { allowedCameraProfileIds: [], vehicleCameraProfileId: vehicle.id });
		game.cameraSavedSnapshot = cameraConfigSnapshot(config, manager.profiles);
		document.querySelector("#viper-route-loading")?.remove();
		if (!menu.isVisible) menu.toggle();
		return { currentId: current.id, currentCameraId: current.cameraProfileId, otherId: other.id, vehicleId: vehicle.id };
	});
	await page.getByText("Config Partida", { exact: true }).click();
	await page.getByRole("button", { name: "Cámaras", exact: true }).click();
	await page.getByRole("button", { name: "Ver plantilla Persecución dinámica" }).click();
	const panel = page.locator(".camera-detail");
	const target = panel.getByRole("combobox", { name: "Rol del jugador" });
	await expect(target).toHaveValue(setup.currentId);
	await target.selectOption(setup.otherId);
	const summary = panel.locator("[data-camera-target-summary]");
	await expect(summary).toContainText("En vehículo: Vista al montar");
	await panel.getByRole("textbox", { name: "Nombre del perfil de cámara" }).fill("Inicio del corredor");
	await panel.getByRole("button", { name: "Usar como cámara inicial" }).click();
	await expect(summary).toHaveText("Al empezar: Inicio del corredor · En vehículo: Vista al montar");
	await expect(panel.getByRole("button", { name: "Ya es la cámara inicial" })).toBeDisabled();
	await expect(panel.locator("[data-camera-save-state]")).toHaveText("Cambios sin guardar");
	for (const [width, height] of [[1920, 1080], [1366, 768], [390, 844]]) {
		await page.setViewportSize({ width, height });
		await target.scrollIntoViewIfNeeded();
		const transport = await panel.locator(".camera-transport").boundingBox();
		const status = await panel.locator(".camera-status").boundingBox();
		expect(transport!.y + transport!.height).toBeLessThanOrEqual(status!.y);
		await page.screenshot({ path: test.info().outputPath(`assignment-${width}.png`) });
	}
	await panel.getByRole("button", { name: "Guardar mapa" }).click();
	await expect(panel.locator("[data-camera-save-state]")).toHaveText("Guardado en servidor");
	const camera = savedMap.gameConfig.cameraProfiles.find((item: any) => item.name === "Inicio del corredor");
	const otherRole = savedMap.playerConfig.profiles.find((item: any) => item.id === setup.otherId);
	expect(otherRole).toMatchObject({
		cameraProfileId: camera.id,
		allowedCameraProfileIds: [camera.id],
		vehicleCameraProfileId: setup.vehicleId,
	});
	expect(savedMap.playerConfig.profiles.find((item: any) => item.id === setup.currentId).cameraProfileId).toBe(setup.currentCameraId);
	await page.evaluate(map => (window as any).game.loadMap(map), savedMap);
	await panel.getByRole("button", { name: "‹ Todas las cámaras" }).click();
	await page.getByRole("button", { name: "Mis perfiles", exact: true }).click();
	await page.getByRole("button", { name: "Editar perfil Inicio del corredor" }).click();
	await expect(target).toHaveValue(setup.otherId);
	await expect(summary).toHaveText("Al empezar: Inicio del corredor · En vehículo: Vista al montar");
	await panel.getByRole("button", { name: "Usar al conducir" }).click();
	await expect(panel.getByRole("button", { name: "Ya es la cámara de vehículo" })).toBeDisabled();
	await expect(panel.locator("[data-camera-save-state]")).toHaveText("Cambios sin guardar");
	await panel.getByRole("button", { name: "Guardar mapa" }).click();
	await expect(panel.locator("[data-camera-save-state]")).toHaveText("Guardado en servidor");
	expect(savedMap.playerConfig.profiles.find((item: any) => item.id === setup.otherId).vehicleCameraProfileId).toBe(camera.id);
	await panel.getByRole("button", { name: "Configurar secuencia de carrera" }).click();
	await expect(page.getByRole("heading", { name: "Cámaras por tiempo de carrera" })).toBeVisible();
	await expect(page.getByRole("checkbox", { name: "Activar secuencia en carreras" })).toBeVisible();
});
