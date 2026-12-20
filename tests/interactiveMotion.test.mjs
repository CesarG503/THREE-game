import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "vite";

const vite = await createServer({
	server: { middlewareMode: true, hmr: false },
	appType: "custom",
	logLevel: "error",
});
const [contract, interactive] = await Promise.all([
	vite.ssrLoadModule("/server/shared/viperMotionContract.ts"),
	vite.ssrLoadModule("/src/client/ui/studio/InteractiveMotionRuntime.ts"),
]);
after(() => vite.close());

const { validateMotionComposition } = contract;
const { MotionStateMachineRunner, MotionDataBindingEvaluator } = interactive;

const wallInteractive = JSON.parse(
	readFileSync(new URL("../examples/viper-motion/the-wall-apertura-interactiva.json", import.meta.url), "utf8"),
);

test("Entrega 3: THE WALL apertura interactiva valida en el contrato compartido", () => {
	const res = validateMotionComposition(wallInteractive, { context: "loading" });
	assert.deepEqual(res.errors, [], `Errores inesperados: ${res.errors.join("; ")}`);
});

test("Entrega 3: validador rechaza eventos no autorizados, datos privados y estilos inseguros en stateMachine", () => {
	const badEvent = structuredClone(wallInteractive);
	badEvent.stateMachine.transitions.push({ from: "standby", to: "combat", onEvent: "server_admin_override" });
	assert.ok(validateMotionComposition(badEvent, { context: "loading" }).errors.some((e) => /evento no autorizado/i.test(e)));

	const badData = structuredClone(wallInteractive);
	badData.bindings.push({ id: "leak", source: "enemy_positions", targetLayerId: "timer_text", property: "text" });
	assert.ok(validateMotionComposition(badData, { context: "loading" }).errors.some((e) => /dato no autorizado/i.test(e)));

	const badStyle = structuredClone(wallInteractive);
	badStyle.stateMachine.states.standby.layerStyles.alert_banner = { color: "url(javascript:alert(1))" };
	assert.ok(validateMotionComposition(badStyle, { context: "loading" }).errors.some((e) => /inseguro/i.test(e)));
});

test("Entrega 3: MotionStateMachineRunner resuelve secuencia lógica de THE WALL y prioridad determinista", () => {
	const runner = new MotionStateMachineRunner(wallInteractive.stateMachine);
	assert.equal(runner.getState(), "standby");

	// Ignora señal desconocida
	assert.equal(runner.dispatch({ type: "logic_signal", signalName: "unrelated" }), null);
	assert.equal(runner.getState(), "standby");

	// Secuencia THE WALL: prep_warning -> wall_open -> combat_start
	const t1 = runner.dispatch({ type: "logic_signal", signalName: "prep_warning" });
	assert.equal(t1?.to, "warning");
	assert.equal(runner.getState(), "warning");

	const t2 = runner.dispatch({ type: "logic_signal", signalName: "wall_open" });
	assert.equal(t2?.to, "opening");

	const t3 = runner.dispatch({ type: "logic_signal", signalName: "combat_start" });
	assert.equal(t3?.to, "combat");

	// Condición de daño sin cruzar umbral (0.6 > 0.25) no dispara critical
	assert.equal(runner.dispatch({ type: "damage_taken" }, { health_ratio: 0.6 }), null);
	assert.equal(runner.getState(), "combat");

	// Daño bajo umbral (0.2 <= 0.25) dispara transición wildcard prioritaria a critical
	const t4 = runner.dispatch({ type: "damage_taken" }, { health_ratio: 0.2 });
	assert.equal(t4?.to, "critical");
	assert.equal(runner.getState(), "critical");

	runner.reset();
	assert.equal(runner.getState(), "standby");
	assert.equal(runner.getHistory().length, 0);
});

test("Entrega 3: MotionDataBindingEvaluator normaliza, suaviza, aplica fallback y cambia color por umbral", () => {
	const evaluator = new MotionDataBindingEvaluator(wallInteractive.bindings);

	const first = evaluator.evaluate({ time_remaining: 15, health_ratio: 0.8 });
	assert.equal(first.find((u) => u.property === "text")?.value, "APERTURA EN 15s");
	assert.equal(first.find((u) => u.property === "scaleX")?.value, 0.8);
	assert.equal(first.find((u) => u.property === "backgroundColor")?.value, "#10b981");

	// Smoothing (0.2) interpolates smoothly from 0.8 toward 0.2 -> 0.8 + (0.2 - 0.8) * 0.8 = 0.32
	const second = evaluator.evaluate({ time_remaining: 5, health_ratio: 0.2 });
	assert.equal(second.find((u) => u.property === "text")?.value, "APERTURA EN 5s");
	assert.equal(second.find((u) => u.property === "scaleX")?.value, 0.32);
	assert.equal(second.find((u) => u.property === "backgroundColor")?.value, "#ff3b47");

	// Missing / NaN data safely uses fallback without producing NaN
	const missing = evaluator.evaluate({});
	assert.equal(missing.find((u) => u.property === "text")?.value, "APERTURA EN 0s");
	assert.ok(Number.isFinite(Number(missing.find((u) => u.property === "scaleX")?.value)));
});
