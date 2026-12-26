// node scripts/perf/profile.mjs <url> <insert id | none>: which functions take the time of an insertion, by self and by total time.
import { account, launch, open } from "./lab.mjs";
import { insert } from "./scenes.mjs";
const [base, id, slug = "lab-vacia"] = process.argv.slice(2), auth = await account(base), browser = await launch(), page = await open(browser, base, `/editor/${slug}`, { auth });
await page.evaluate(() => window.__viperGame.editorExplorer.loadLibraryPrefabs());
const cdp = await page.context().newCDPSession(page); await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 1000 }); await cdp.send("Profiler.start");
console.log(JSON.stringify(await insert(page, id, { x: 0, y: 0, z: 0 })));
const { profile } = await cdp.send("Profiler.stop"), nodes = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map(), total = new Map(), parent = new Map();
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const name = (n) => `${n.callFrame.functionName || "(anónima)"}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`;
profile.samples.forEach((s, i) => { const ms = profile.timeDeltas[i] / 1000, seen = new Set(); self.set(name(nodes.get(s)), (self.get(name(nodes.get(s))) ?? 0) + ms); for (let at = s; at; at = parent.get(at)) { const k = name(nodes.get(at)); if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) ?? 0) + ms); } } });
for (const [label, map] of [["PROPIO", self], ["TOTAL", total]]) { console.log(label); for (const [k, v] of [...map].sort((a, b) => b[1] - a[1]).slice(0, 26)) console.log("  ", Math.round(v), k); }
await browser.close();
