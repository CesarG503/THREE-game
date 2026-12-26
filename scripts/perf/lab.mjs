// Performance lab: same scenes, same camera path, same resolution, before and after a change.
// The page needs the game exposed: NODE_ENV=development npx vite build --mode development --outDir <folder>
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const DATA = process.env.VIPER_LAB_DATA ?? path.resolve(".viper-ai/qa");
mkdirSync(DATA, { recursive: true });
const accountFile = path.join(DATA, "accounts.json");

export async function api(base, route, { method = "GET", body, token } = {}) {
	const res = await fetch(`${base}/api${route}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
	const json = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(`${method} ${route}: ${res.status} ${JSON.stringify(json).slice(0, 200)}`);
	return json;
}

/** Local test accounts of this copy only. Kept outside the repository. */
export async function account(base, name = "lab_uno") {
	const saved = existsSync(accountFile) ? JSON.parse(readFileSync(accountFile, "utf8")) : {};
	const known = saved[name], input = known?.input ?? { email: `${name}@ejemplo.test`, username: name, password: `Lab-${crypto.randomUUID()}` };
	const auth = await api(base, known ? "/auth/login" : "/auth/register", { method: "POST", body: input });
	saved[name] = { input, auth };
	writeFileSync(accountFile, JSON.stringify(saved), { mode: 0o600 });
	return auth;
}

export const launch = () => chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=gl-egl", "--ignore-gpu-blocklist", "--enable-precise-memory-info", "--js-flags=--expose-gc"] });

export async function open(browser, base, route, { auth = null, width = 1280, height = 720, video = null, quiet = true } = {}) {
	const context = await browser.newContext({ viewport: { width, height }, locale: "es", ...(video ? { recordVideo: { dir: video, size: { width, height } } } : {}) });
	await context.addInitScript(([auth, quiet]) => {
		if (auth) localStorage.setItem("veta.auth", auth);
		if (quiet) console.log = () => {};
		window.__longTasks = [];
		try { new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__longTasks.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true }); } catch {}
	}, [auth && JSON.stringify({ user: auth.user, session: auth.session }), quiet]);
	const page = await context.newPage();
	page.errors = [];
	page.on("pageerror", (e) => page.errors.push(`PAGE ${e.message}`));
	page.on("console", (m) => { if (m.type() === "error") page.errors.push(m.text().slice(0, 240)); });
	const started = performance.now();
	await page.goto(base + route);
	await page.waitForFunction(() => window.__viperGame?.character && !document.documentElement.dataset.routeLoading, null, { timeout: 120000 });
	page.loadMs = Math.round(performance.now() - started);
	return page;
}

/** Runs inside the page. Measures a fixed camera path and says where each frame goes. */
export function probe({ seconds, warmup, path: route, scale }) {
	const game = window.__viperGame, renderer = game.sceneManager.renderer, gl = renderer.getContext();
	const sums = {}, undo = [];
	const wrap = (owner, key, label) => {
		if (typeof owner?.[key] !== "function") return;
		const had = Object.hasOwn(owner, key), original = owner[key];
		owner[key] = function (...args) { const t = performance.now(); try { return original.apply(this, args); } finally { if (sampling) sums[label] = (sums[label] ?? 0) + performance.now() - t; } };
		undo.push(() => { if (had) owner[key] = original; else delete owner[key]; });
	};
	let sampling = false;
	const sm = game.sceneManager;
	// The game lowers its resolution when it is slow. Fixed here, so that both sides draw the same pixels.
	const adaptive = sm.updateAdaptiveRenderScale; sm.updateAdaptiveRenderScale = () => {}; undo.push(() => { sm.updateAdaptiveRenderScale = adaptive; });
	renderer.setPixelRatio(scale); sm.cameraShaders.resize(innerWidth, innerHeight);
	wrap(game.world, "step", "fisica"); wrap(game, "updateMovementLogic", "movimiento"); wrap(game, "updateCollisionLogic", "zonas"); wrap(game, "updateButtonInteraction", "botones");
	wrap(game.actorSystem, "update", "actores"); wrap(game.character, "update", "personaje"); wrap(game.cameraController, "update", "camara"); wrap(game.constructionMenu?.logicSystem, "update", "logica"); wrap(sm.mapZones, "loadNearby", "texturas");
	wrap(game, "updateEnvironmentLighting", "luces"); wrap(sm.animatedTextures, "update", "texturasAnimadas"); wrap(renderer, "render", "dibujo");
	const update = sm.update; let clock = 0;
	sm.update = function (...args) {
		const c = sm.camera, k = (clock % 1) * (route.length - 1), i = Math.min(route.length - 2, Math.floor(k)), f = k - i, mix = (a, b) => a + (b - a) * f, A = route[i], B = route[i + 1];
		const keep = [c.position.clone(), c.quaternion.clone()];
		c.position.set(mix(A[0], B[0]), mix(A[1], B[1]), mix(A[2], B[2])); c.lookAt(mix(A[3], B[3]), mix(A[4], B[4]), mix(A[5], B[5])); c.updateMatrixWorld();
		const t = performance.now();
		try { return update.apply(this, args); } finally { if (sampling) sums.escena = (sums.escena ?? 0) + performance.now() - t; c.position.copy(keep[0]); c.quaternion.copy(keep[1]); c.updateMatrixWorld(); }
	};
	undo.push(() => { sm.update = update; });
	const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2"), queries = [], gpu = [];
	const frames = [], cpu = [], calls = [], triangles = [];
	const auto = renderer.info.autoReset; renderer.info.autoReset = false; undo.push(() => { renderer.info.autoReset = auto; });
	const animate = game.animate; let last = 0, begin = 0;
	return new Promise((resolve) => {
		game.animate = function (...args) {
			const now = performance.now(); begin ||= now;
			const elapsed = (now - begin) / 1000; // One full lap before measuring: shaders compile and textures arrive on the way.
			clock = elapsed < warmup ? elapsed / warmup : (elapsed - warmup) / seconds;
			if (elapsed > warmup && !sampling) { sampling = true; last = now; window.__longTasks.length = 0; }
			else if (sampling) { frames.push(now - last); last = now; }
			if (ext) while (queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) { const q = queries.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
			const q = ext && sampling && queries.length < 8 ? gl.createQuery() : null;
			if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
			renderer.info.reset();
			try { animate.apply(this, args); } finally { if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); queries.push(q); } }
			if (sampling) { cpu.push(performance.now() - now); calls.push(renderer.info.render.calls); triangles.push(renderer.info.render.triangles); }
			if (elapsed < warmup + seconds || (cpu.length < 40 && elapsed < warmup + 45)) return;
			for (const u of undo.reverse()) u(); game.animate = animate;
			const p = (list, at) => { const s = [...list].sort((a, b) => a - b); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * at))].toFixed(2) : null; };
			const mean = (list) => +(list.reduce((a, b) => a + b, 0) / list.length).toFixed(2), three = (list) => ({ media: mean(list), p50: p(list, .5), p95: p(list, .95), p99: p(list, .99), max: p(list, 1) });
			const materials = new Set(); let meshes = 0; sm.scene.traverse((o) => { if (o.isMesh) { meshes++; for (const m of [o.material].flat()) materials.add(m.uuid); } });
			const long = window.__longTasks.map((t) => t[1]);
			resolve({ fps: +(1000 / mean(frames)).toFixed(1), cuadros: frames.length, cuadroMs: three(frames), cpuMs: three(cpu), gpuMs: gpu.length ? three(gpu) : null, porCuadro: Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, +(v / cpu.length).toFixed(2)]).sort((a, b) => b[1] - a[1])), llamadas: three(calls), triangulos: Math.round(mean(triangles)), geometrias: renderer.info.memory.geometries, texturas: renderer.info.memory.textures, programas: renderer.info.programs.length, mallas: meshes, materiales: materials.size, cuerpos: game.world.bodies.len(), colisionadores: game.world.colliders.len(), memoriaMB: Math.round(performance.memory.usedJSHeapSize / 1048576), tareasLargas: { cantidad: long.length, totalMs: Math.round(long.reduce((a, b) => a + b, 0)), maxMs: Math.round(Math.max(0, ...long)) } });
		};
	});
}

export const machine = () => ({ fecha: new Date().toISOString(), cpu: os.cpus()[0].model, nucleos: os.cpus().length, ramMB: Math.round(os.totalmem() / 1048576), libreMB: Math.round(os.freemem() / 1048576), carga: os.loadavg().map((n) => +n.toFixed(1)), temperatura: (() => { try { return Number(readFileSync("/sys/class/thermal/thermal_zone0/temp", "utf8")) / 1000; } catch { return null; } })() });
/** Once around a building, looking at it, and ending inside. */
export const around = (radius, height, look = 3, inside = 1.7) => [...Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return [Math.sin(a) * radius, height, Math.cos(a) * radius, 0, look, 0]; }), [0, inside, radius * 0.45, 0, inside, 0], [0, inside, 1.5, 3, inside, -3]];
