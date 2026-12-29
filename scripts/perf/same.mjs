// The real game from fixed viewpoints, pieces loose and joined: how many pixels change? node scripts/perf/same.mjs <url> <slug> <folder>
import { mkdirSync, writeFileSync } from "node:fs";
import { account, launch, open } from "./lab.mjs";
const [, , url, slug, out, only] = process.argv;
mkdirSync(out, { recursive: true });
const auth = await account(process.env.VIPER_LAB_API ?? "http://127.0.0.1:8130"), browser = await launch();
const views = [[[26, 14, 26], [0, 5, 0]], [[0, 3, 14], [0, 4, 0]], [[-26, 20, 12], [0, 5, 0]], [[3, 1.7, 3], [-3, 1.5, -2]], [[1, 5, 3], [-4, 4.5, -3]]];
try {
	const page = await open(browser, url, `/play/${slug}`, { auth });
	await page.addStyleTag({ content: "body > *:not(#game-container), #game-container > *:not(canvas) { visibility: hidden !important }" });
	await page.waitForTimeout(12000);
	await page.evaluate(() => {
		const sm = window.__viperGame.sceneManager; sm.updateAdaptiveRenderScale = () => {}; sm.renderer.setPixelRatio(0.6); sm.cameraShaders.resize(innerWidth, innerHeight);
		const zones = sm.mapZones, render = zones.render;
		window.__lab = { eye: null, look: null, frames: 0, calls: 0 };
		zones.render = function (camera, ...rest) {
			const lab = window.__lab, was = [camera.position.clone(), camera.quaternion.clone()];
			if (lab.eye) { camera.position.set(...lab.eye); camera.lookAt(...lab.look); camera.updateMatrixWorld(true); }
			try { return render.call(this, camera, ...rest); } finally { lab.frames++; lab.calls = window.__viperGame.sceneManager.renderer.info.render.calls; camera.position.copy(was[0]); camera.quaternion.copy(was[1]); camera.updateMatrixWorld(true); }
		};
	});
	const shot = async (joined, view, wait = 2) => {
		await page.evaluate(([joined, [eye, look]]) => { window.__viperGame.sceneManager.mapZones.still.constructor.enabled = joined; Object.assign(window.__lab, { eye, look, frames: 0 }); }, [joined, view]);
		await page.waitForFunction((n) => window.__lab.frames > n, wait, { timeout: 20000 });
		return [(await page.screenshot()).toString("base64"), await page.evaluate(() => window.__lab.calls)];
	};
	const compare = (a, b) => page.evaluate(async ([a, b]) => {
		const read = async (s) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext("2d"); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; };
		const [p, q] = [await read(a), await read(b)]; let n = 0, worst = 0;
		for (let i = 0; i < p.length; i += 4) { const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])); if (d > 8) n++; worst = Math.max(worst, d); }
		return `${(n / (p.length / 4) * 100).toFixed(3)} % (máx ${worst})`;
	}, [a, b]);
	for (const [i, view] of views.entries()) {
		if (only && !only.split(",").includes(String(i))) continue;
		await shot(false, view, 4); // Textures of what just came into view.
		const [loose, before] = await shot(false, view), [joined, after] = await shot(true, view), [again] = await shot(false, view);
		writeFileSync(`${out}/${slug}-${i}-suelto.png`, Buffer.from(loose, "base64")); writeFileSync(`${out}/${slug}-${i}-junto.png`, Buffer.from(joined, "base64"));
		console.log(`vista ${i}: junto ${await compare(loose, joined)}; control ${await compare(loose, again)}; órdenes ${before} -> ${after}`);
	}
	console.log("errores:", page.errors.slice(0, 5));
} finally { await browser.close(); }
