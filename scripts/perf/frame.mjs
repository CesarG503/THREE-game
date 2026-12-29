// node scripts/perf/frame.mjs <url> <slug> [seconds]: where the CPU goes in each frame of a map being played, in ms per frame.
import { account, launch, open } from "./lab.mjs";
const [base, slug, seconds = "12"] = process.argv.slice(2), auth = await account(base), browser = await launch();
try {
	const page = await open(browser, base, `/play/${slug}`, { auth }); await page.waitForTimeout(12000);
	const cdp = await page.context().newCDPSession(page); await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 });
	const frames = () => page.evaluate(() => window.__viperGame.sceneManager.renderer.info.render.frame);
	const before = await frames(); await cdp.send("Profiler.start"); await page.waitForTimeout(Number(seconds) * 1000);
	const { profile } = await cdp.send("Profiler.stop"), count = Math.max(1, await page.evaluate(() => window.__viperGame.gameLoop?.frameCount ?? 0) || (await frames()) - before);
	const nodes = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map(), self = new Map(), total = new Map(); let busy = 0;
	for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
	const name = (n) => `${n.callFrame.functionName || "(anónima)"}:${n.callFrame.url.split("/").pop()}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`;
	profile.samples.forEach((s, i) => { const ms = profile.timeDeltas[i] / 1000, seen = new Set(), own = name(nodes.get(s)); if (!own.startsWith("(idle)")) busy += ms; self.set(own, (self.get(own) ?? 0) + ms); for (let at = s; at; at = parent.get(at)) { const k = name(nodes.get(at)); if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) ?? 0) + ms); } } });
	console.log(`${count} dibujos en ${seconds} s; ocupado ${(busy / Number(seconds) / 10).toFixed(0)} %`);
	for (const [label, map] of [["PROPIO", self], ["TOTAL", total]]) { console.log(label); for (const [k, v] of [...map].sort((a, b) => b[1] - a[1]).slice(0, 45)) console.log(`  ${(v / Number(seconds)).toFixed(1).padStart(6)} ms/s  ${k}`); }
} finally { await browser.close(); }
