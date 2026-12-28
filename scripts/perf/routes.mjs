// Times automatic routes on a saved world: node scripts/perf/routes.mjs <file> [reference folder of the repo to compare with]
import { readFileSync } from "node:fs";
import { createServer } from "vite";
const [, , file, root = "."] = process.argv;
const server = await createServer({ configFile: false, root, server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
const R = (await server.ssrLoadModule("@dimforge/rapier3d-compat")).default; await R.init();
const nav = await server.ssrLoadModule("/src/client/actors/actorNavigation.ts"), path = await server.ssrLoadModule("/src/client/actors/actorPath.ts"), THREE = await server.ssrLoadModule("three");
const world = R.World.restoreSnapshot(new Uint8Array(readFileSync(file))); world.step();
// Spots where someone fits, on every storey: the first floors found going down from the roof on a loose grid.
const spots = [];
for (let x = -7; x <= 7; x += 2) for (let z = -7; z <= 7; z += 2) for (let y = 14; y > 0.3; y -= 1.2) {
	const { point } = path.pickStandable(world, new THREE.Ray(new THREE.Vector3(x + 0.3, y, z + 0.2), new THREE.Vector3(0, -1, 0)), 1);
	if (point && !spots.some((s) => s.distanceTo(point) < 0.5)) spots.push(point);
}
let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = () => spots[Math.floor(random() * spots.length)];
const kinds = { "misma planta": [], "entre plantas": [] };
while (Object.values(kinds).some((l) => l.length < 12)) { const a = pick(), b = pick(), rise = Math.abs(a.y - b.y), kind = rise < 0.4 ? "misma planta" : rise > 2 ? "entre plantas" : null; if (kind && a !== b && kinds[kind].length < 12) kinds[kind].push([a, b]); }
console.log(`${spots.length} lugares`);
for (const [kind, pairs] of Object.entries(kinds)) {
	const rows = pairs.map(([a, b]) => { const t = performance.now(), plan = nav.planWalk(world, a, b, 1); return { ms: performance.now() - t, ok: plan.ok, reason: plan.reason, length: plan.length, rise: Math.abs(a.y - b.y) }; });
	const ms = rows.map((r) => r.ms).sort((x, y) => x - y);
	console.log(`${kind}: ${rows.filter((r) => r.ok).length}/${rows.length} con camino; ms p50 ${ms[6].toFixed(0)} máx ${ms.at(-1).toFixed(0)}`);
	console.log("  " + rows.map((r) => `${r.ms.toFixed(0)}ms/${r.ok ? r.length.toFixed(1) + "m" : r.reason}/${r.rise.toFixed(0)}`).join("  "));
}
await server.close();
