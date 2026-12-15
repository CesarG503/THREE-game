import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
const [screens, deathCards, motion, recipes, supernovaPreset, fireworksPreset] = await Promise.all([
	vite.ssrLoadModule("/src/client/ui/screens/ScreenTemplates.ts"),
	vite.ssrLoadModule("/src/client/ui/screens/ScreenCards.ts"),
	vite.ssrLoadModule("/src/client/ui/studio/ViperMotion.ts"),
	vite.ssrLoadModule("/src/client/ui/deathScreen/DeathScreenTemplates.ts"),
	vite.ssrLoadModule("/src/client/ui/studio/presets/supernova-lluvia-estelar.json"),
	vite.ssrLoadModule("/src/client/ui/studio/presets/fuegos-artificiales.json"),
]);
after(() => vite.close());

test("las composiciones orbitales aparecen en los selectores existentes con su ciclo válido", () => {
	const loading = screens.createScreenTemplate("template:motion_rocket_launch");
	const transition = screens.createScreenTemplate("template:motion_planet_collision");
	assert.ok(loading);
	assert.ok(transition);
	assert.equal(screens.SCREEN_TEMPLATES.find(item => item.id === "motion_rocket_launch")?.kind, "LOADING");
	assert.equal(screens.SCREEN_TEMPLATES.find(item => item.id === "motion_planet_collision")?.kind, "TRANSITION");
	assert.equal(loading.progressBinding.enabled, true);
	assert.equal(loading.motion.layers.some(layer => layer.id === "cohete"), true);
	assert.equal(transition.motion.layers.filter(layer => layer.spatial).length, 3);
	assert.deepEqual(motion.validateMotionJson(loading.motion, { context: "loading" }).errors, []);
	assert.deepEqual(motion.validateMotionJson(transition.motion, { context: "transition" }).errors, []);

	const deathTemplate = deathCards.DEATH_TEMPLATE_CATALOG.find(item => item.id === "supernova_lluvia_estelar");
	assert.ok(deathTemplate);
	const composition = deathCards.buildDeathTemplateComposition(deathTemplate, {
		supernova_lluvia_estelar: supernovaPreset.default,
	});
	assert.ok(composition);
	assert.equal(composition.layers.some(layer => layer.id === "lluvia-fragmentos" && layer.spatial?.instances.count === 36), true);
	assert.equal(composition.timeline.some(track => track.target === "lluvia-fragmentos" && track.phase === "enter"), true);
	assert.deepEqual(motion.validateMotionJson(composition, { context: "death" }).errors, []);
	const fireworks = deathCards.DEATH_TEMPLATE_CATALOG.find(item => item.id === "fuegos_artificiales");
	assert.ok(fireworks);
	const legacyFireworks = recipes.createDeathScreenTemplate("fuegos_artificiales");
	assert.equal(legacyFireworks.templateId, "fuegos_artificiales");
	assert.ok(legacyFireworks.elements.some(element => element.action === "respawn"));
	const legacySupernova = recipes.createDeathScreenTemplate("supernova_lluvia_estelar");
	assert.equal(legacySupernova.templateId, "supernova_lluvia_estelar");
	assert.ok(legacySupernova.elements.some(element => element.action === "respawn"));
	const fireworksComposition = deathCards.buildDeathTemplateComposition(fireworks, {
		supernova_lluvia_estelar: supernovaPreset.default,
		fuegos_artificiales: fireworksPreset.default,
	});
	assert.ok(fireworksComposition);
	assert.equal(fireworksComposition.layers.filter(layer => layer.id.startsWith("estallido-")).length, 3);
	assert.equal(fireworksComposition.layers.find(layer => layer.id === "cubos-fuegos")?.spatial?.instances.count, 24);
	assert.deepEqual(motion.validateMotionJson(fireworksComposition, { context: "death" }).errors, []);
});
