// What does the graphics card spend a frame on? Same page and view, one thing off at a time, in turns. node scripts/perf/gpu.mjs <url> <slug>
import { account, launch, open } from "./lab.mjs";
const [, , url, slug] = process.argv;
const auth = await account(process.env.VIPER_LAB_API ?? "http://127.0.0.1:8130"), browser = await launch();
try {
	const page = await open(browser, url, `/play/${slug}`, { auth });
	await page.waitForTimeout(9000);
	console.log(JSON.stringify(await page.evaluate(async () => {
		const game = window.__viperGame, sm = game.sceneManager, r = sm.renderer, gl = r.getContext(), ext = gl.getExtension("EXT_disjoint_timer_query_webgl2"), out = {};
		sm.updateAdaptiveRenderScale = () => {}; r.setPixelRatio(0.6); sm.cameraShaders.resize(innerWidth, innerHeight);
		const zones = sm.mapZones, render = zones.render; let view = null;
		zones.render = function (camera, ...rest) { const p = camera.position.clone(), q = camera.quaternion.clone(); camera.position.set(...view[0]); camera.lookAt(...view[1]); camera.updateMatrixWorld(true); try { return render.call(this, camera, ...rest); } finally { camera.position.copy(p); camera.quaternion.copy(q); camera.updateMatrixWorld(true); } };
		let Basic = null; sm.scene.traverse((o) => { if (o.material?.type === "MeshBasicMaterial") Basic ??= o.material.constructor; });
		const Still = zones.still?.constructor, lights = []; sm.scene.traverse((o) => { if (o.isPointLight || o.isSpotLight) lights.push(o); });
		const see = []; sm.scene.traverse((o) => { if (o.isMesh && o.material?.transparent && o.userData.isEditableMapObject && o.visible) see.push(o); });
		const cases = {
			completo: () => () => {},
			"sombras sin redibujar": () => { r.shadowMap.autoUpdate = false; return () => { r.shadowMap.autoUpdate = true; }; },
			"sin agrupar": () => { if (Still) Still.enabled = false; return () => { if (Still) Still.enabled = true; }; },
			"sin lamparas": () => { const on = lights.filter((l) => l.visible); on.forEach((l) => (l.visible = false)); return () => on.forEach((l) => (l.visible = true)); },
			"sin transparentes": () => { see.forEach((o) => (o.visible = false)); return () => see.forEach((o) => (o.visible = true)); },
			"sol sin redibujar": () => { const sh = sm.dirLight.shadow; sh.autoUpdate = false; return () => { sh.autoUpdate = true; }; },
			"lamparas sin redibujar": () => { const own = lights.filter((l) => l.shadow); own.forEach((l) => (l.shadow.autoUpdate = false)); return () => own.forEach((l) => (l.shadow.autoUpdate = true)); },
			// Depth of the batches first, so what another wall covers is never shaded. The twin shares every buffer with its batch.
			"profundidad primero": () => {
				const twins = [], flat = new Basic({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
				for (const batch of zones.still?.batches?.values() ?? []) { const twin = Object.create(batch.mesh); Object.defineProperties(twin, { material: { value: flat, writable: true }, renderOrder: { value: -1000, writable: true }, castShadow: { value: false, writable: true }, parent: { value: sm.scene, writable: true }, visible: { get: () => batch.mesh.visible, set() {} } }); sm.scene.children.push(twin); twins.push(twin); }
				return () => { for (const t of twins) sm.scene.children.splice(sm.scene.children.indexOf(t), 1); flat.dispose(); };
			},
			"sin cielo": () => { const sky = sm.sunMoonVisual.atmosphere, was = sky.visible, layer = sky.layers.mask; sky.layers.mask = 0; return () => { sky.layers.mask = layer; sky.visible = was; }; },
			// The same again: how far it falls from the first says how much to trust the rest.
			"completo otra vez": () => () => {},
			"mitad de pixeles": () => { r.setPixelRatio(0.42); sm.cameraShaders.resize(innerWidth, innerHeight); return () => { r.setPixelRatio(0.6); sm.cameraShaders.resize(innerWidth, innerHeight); }; },
		};
		const animate = game.animate; let sink = null;
		game.animate = function (...a) { if (!sink) return animate.apply(this, a); const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); try { animate.apply(this, a); } finally { gl.endQuery(ext.TIME_ELAPSED_EXT); sink.push(q); } };
		const wait = (n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step(); });
		const median = (l) => l.sort((a, b) => a - b)[l.length >> 1];
		for (const [name, v] of Object.entries({ fuera: [[20, 10, 20], [0, 5, 0]], dentro: [[3, 1.7, 3], [-3, 1.5, -2]] })) {
			view = v; await wait(20); const seen = {};
			for (let round = 0; round < 3; round++) for (const [label, set] of Object.entries(cases)) {
				const undo = set(); await wait(5); sink = []; await wait(9); const qs = sink; sink = null; await wait(4);
				for (const q of qs) if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) (seen[label] ??= []).push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
				undo(); if (label === "mitad de pixeles") await wait(25);
			}
			out[name] = Object.fromEntries(Object.entries(seen).map(([k, l]) => [k, +median(l).toFixed(1)]));
		}
		return { ...out, lamparas: lights.map((l) => [l.type, l.distance, l.castShadow, l.shadow?.mapSize.x]), sol: sm.dirLight.shadow.mapSize.x, lotes: zones.still?.batches?.size, transparentes: see.length };
	}), null, 1), page.errors.slice(0, 3));
} finally { await browser.close(); }
