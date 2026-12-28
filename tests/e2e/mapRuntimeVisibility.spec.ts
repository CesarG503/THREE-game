import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const editorHtml = readFileSync("index.html", "utf8").replace(
	/<script[^>]*src="\/src\/client\/main.ts"[^>]*><\/script>/,
	`<script type="module">
		import { Game } from "/src/client/Game.ts";
		import { Router } from "/src/client/routing/Router.ts";
	window.__viperGame = new Game(new Router());
	</script>`,
);

test("shows Carreteras collision helpers and player without saving the map", async ({ page }) => {
	test.setTimeout(120_000);
	await page.route("**/editor/carreteras", route => route.fulfill({ contentType: "text/html", body: editorHtml }));
	await page.goto("/editor/carreteras", { waitUntil: "domcontentloaded" });
	await page.waitForFunction(() => {
		const game = (window as any).__viperGame;
		return !!game?.constructionMenu?.gameConfigPanel && game.activePlatformMap?.slug === "carreteras" &&
			game.sceneManager.scene.children.some((object: any) => object.userData?.mapObjectType === "road_track");
	}, { timeout: 90_000 });
	const diagnosis = await page.evaluate(() => {
		const game = (window as any).__viperGame;
		const scene = game.sceneManager.scene;
		const roots = scene.children.filter((object: any) => object.userData?.isEditableMapObject);
		const effectiveVisible = (object: any) => {
			for (let current = object; current; current = current.parent) if (!current.visible) return false;
			return true;
		};
		const typeRows = new Map<string, { count: number; rootsVisible: number; meshLeavesVisible: number; visibleEditorAids: number; zeroOpacityMeshes: number }>();
		for (const root of roots) {
			const type = root.userData.mapObjectType || "unknown";
			const row = typeRows.get(type) || { count: 0, rootsVisible: 0, meshLeavesVisible: 0, visibleEditorAids: 0, zeroOpacityMeshes: 0 };
			row.count++;
			if (effectiveVisible(root)) row.rootsVisible++;
			root.traverse((object: any) => {
				if (object.userData?.isEditorVisualAid && effectiveVisible(object)) row.visibleEditorAids++;
				if (!object.isMesh || !effectiveVisible(object)) return;
				const materials = Array.isArray(object.material) ? object.material : [object.material];
				if (materials.some((material: any) => material && (material.opacity ?? 1) > 0)) row.meshLeavesVisible++;
				else row.zeroOpacityMeshes++;
			});
			typeRows.set(type, row);
		}
		const character = game.character;
		const modelController = character?.currentType === "glb" ? character.glbModel
			: character?.currentType === "polygon" ? character.polygonModel : character?.polygonModelSkin;
		const model = modelController?.model;
		let visibleCharacterMeshes = 0;
		model?.traverse?.((object: any) => { if (object.isMesh && effectiveVisible(object)) visibleCharacterMeshes++; });
		const collisionRoots = roots.filter((object: any) => object.userData.mapObjectType === "interactive_collision");
		const checkpointRoots = roots.filter((object: any) => object.userData.mapObjectType === "checkpoint_collision");
		const traversableSolidColliders = [...collisionRoots, ...checkpointRoots].reduce((count: number, object: any) => {
			const body = object.userData.rigidBody;
			if (!body || object.userData.logicProperties?.isTraversable !== true) return count;
			for (let i = 0; i < body.numColliders(); i++) if (!body.collider(i).isSensor()) count++;
			return count;
		}, 0);
		return {
			map: game.activePlatformMap?.name,
			camera: game.sceneManager.camera.position.toArray(),
			objects: roots.length,
			types: Object.fromEntries(typeRows),
			character: { type: character?.currentType, position: character?.getPosition?.().toArray(), modelReady: !!model, modelVisible: model?.visible, visibleMeshes: visibleCharacterMeshes, hasRigidBody: !!character?.rigidBody },
			collision: collisionRoots.slice(0, 3).map((object: any) => ({ visible: object.visible, invisibleFlag: object.userData.invisible, meshType: object.type, meshVisible: effectiveVisible(object), children: object.children.map((child: any) => ({ type: child.type, visible: child.visible, aid: child.userData?.isEditorVisualAid })) })),
			traversableSolidColliders,
			render: { calls: game.sceneManager.renderer.info.render.calls, triangles: game.sceneManager.renderer.info.render.triangles },
		};
	});
	console.log("CARRETERAS_RUNTIME_DIAGNOSIS", JSON.stringify(diagnosis));
	await page.screenshot({ path: "work/creator-experience-revolution/carreteras-runtime-after.png", fullPage: false });
	expect(diagnosis.map).toBe("carreteras");
	expect(diagnosis.types.checkpoint_collision.rootsVisible).toBe(40);
	expect(diagnosis.types.checkpoint_collision.visibleEditorAids).toBe(40);
	expect(diagnosis.types.interactive_collision.rootsVisible).toBe(7);
	expect(diagnosis.character.modelReady).toBe(true);
	expect(diagnosis.character.visibleMeshes).toBeGreaterThan(0);
	expect(diagnosis.traversableSolidColliders).toBe(0);
	await page.evaluate(() => (window as any).__viperGame.dispose?.());
});
