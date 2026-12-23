import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { validateMotionComposition } = await server.ssrLoadModule("/server/shared/viperMotionContract.ts");
const { normalizeMapScreensConfig } = await server.ssrLoadModule("/src/client/types/screenExperience.types.ts");
const { MotionStateMachineRunner } = await server.ssrLoadModule("/src/client/ui/studio/InteractiveMotionRuntime.ts");
const { createRoundHudComposition, readRoundHudOptions, collectMapSignalNames } = await server.ssrLoadModule("/src/client/ui/screens/RoundHudTemplate.ts");

const hud = JSON.parse(fs.readFileSync(new URL("../examples/viper-motion/the-wall-hud.json", import.meta.url), "utf8"));

test("THE WALL HUD example is a valid hud composition", () => {
	const r = validateMotionComposition(hud, { context: "hud" });
	assert.deepEqual(r.errors, []);
});

test("hud context keeps death-only rules: no respawn actions in a HUD", () => {
	const bad = structuredClone(hud);
	bad.layers.push({ id: "respawn", type: "button", content: "Reaparecer", action: "respawn", x: 50, y: 50, width: 10, height: 5 });
	assert.ok(validateMotionComposition(bad, { context: "hud" }).errors.length > 0);
});

test("map screens keep a valid hudMotion and drop an invalid one", () => {
	assert.ok(normalizeMapScreensConfig({ hudMotion: hud }).hudMotion);
	assert.equal(normalizeMapScreensConfig({ hudMotion: { schemaVersion: 2, layers: "x" } }).hudMotion, undefined);
	assert.equal(normalizeMapScreensConfig({ loadingPresetId: "abc" }).hudMotion, undefined);
});

test("HUD state machine follows the real THE WALL signal order", () => {
	const runner = new MotionStateMachineRunner(validateMotionComposition(hud, { context: "hud" }).composition.stateMachine);
	const seen = [];
	for (const signalName of ["pared_cerrar", "pared_aviso", "pared_centro", "pared_media", "pared_extremos", "pared_cerrar"]) {
		const t = runner.dispatch({ type: "logic_signal", signalName }, {});
		seen.push(t ? t.to : null);
	}
	assert.deepEqual(seen, [null, "warning", "combat", null, null, "prep"]);
});

const THE_WALL_SEQUENCES = [
	{ type: "time_wait", duration: 45, signalStart: "pared_cerrar", signalEnd: "pared_centro", intervalSignals: [{ mode: "Activar al transcurrir", time: 40, signal: "pared_aviso" }] },
	{ type: "time_wait", duration: 180, signalEnd: "pared_cerrar", intervalSignals: [{ time: 1, signal: "pared_media" }, { time: 2, signal: "pared_extremos" }] },
	{ type: "emit_signal", signalName: "fin_ronda" },
	{ type: "loop_game" },
];

test("signals offered to creators are the ones the map really emits", () => {
	assert.deepEqual(
		collectMapSignalNames({ sequences: THE_WALL_SEQUENCES }, [{ signalId: "pared_extremos" }, { triggerSignal: "boton_rojo" }]),
		["boton_rojo", "fin_ronda", "pared_aviso", "pared_centro", "pared_cerrar", "pared_extremos", "pared_media"],
	);
});

test("round HUD template: valid, round-trips its options, and follows the chosen signals", () => {
	const options = { signals: { prep: "pared_cerrar", warning: "pared_aviso", combat: "pared_centro" }, texts: { prep: "PREPARACIÓN", warning: "¡LA PARED SE ABRE!", combat: "COMBATE" }, showTimer: true, showHealth: false };
	const hud = createRoundHudComposition(options);
	assert.deepEqual(validateMotionComposition(hud, { context: "hud" }).errors, []);
	assert.deepEqual(readRoundHudOptions(hud), options);
	const runner = new MotionStateMachineRunner(hud.stateMachine);
	const seen = ["pared_media", "pared_aviso", "pared_centro", "pared_cerrar"].map((signalName) => runner.dispatch({ type: "logic_signal", signalName }, {})?.to ?? null);
	assert.deepEqual(seen, [null, "warning", "combat", "prep"]);
	assert.equal(readRoundHudOptions(createRoundHudComposition()).signals.warning, "");
	assert.equal(readRoundHudOptions(hud.layers.length ? { ...hud, layers: hud.layers.filter((l) => l.id !== "label_warn") } : hud), null);
});
