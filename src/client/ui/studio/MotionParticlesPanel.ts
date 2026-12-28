import type { MotionParticleEmitter } from "../../../../server/shared/viperMotionContract";
import { StudioTokens } from "./StudioTokens";

/** Starting points: a beginner picks one and adjusts a few sliders; the full emitter stays in Motion JSON. */
export const PARTICLE_PRESETS: Array<{ id: string; label: string; emitter: Omit<MotionParticleEmitter, "seed"> }> = [
	{ id: "sparks", label: "Chispas", emitter: { burst: 80, lifeMs: 900, speed: [40, 140], spread: 360, gravity: 120, size: [2, 4], colors: ["#ffd166", "#ff7a18"], shape: "spark", origin: "center" } },
	{ id: "confetti", label: "Confeti", emitter: { burst: 120, lifeMs: 2600, speed: [30, 90], angle: 0, spread: 70, gravity: 80, size: [4, 8], colors: ["#22d3ee", "#f472b6", "#facc15", "#a3e635"], shape: "square", origin: "bottom" } },
	{ id: "embers", label: "Brasas", emitter: { phase: "ambient", rate: 18, lifeMs: 2400, speed: [8, 25], angle: 0, spread: 40, gravity: -10, size: [2, 5], colors: ["#ff7a18", "#ffd166"], origin: "bottom" } },
	{ id: "stardust", label: "Polvo estelar", emitter: { phase: "ambient", rate: 12, lifeMs: 3000, speed: [2, 8], spread: 360, size: [1, 3], colors: ["#ffffff", "#7dd3fc"], origin: "area" } },
];

const newSeed = () => Math.floor(Math.random() * 999999);

/**
 * "Partículas" block of the layer inspector. Every change goes through `onChange`, which the editor applies with
 * its history and the contract validation (false: rejected, the previous emitter stays).
 */
export function createMotionParticlesPanel(options: { emitter: MotionParticleEmitter | undefined; onChange(next: MotionParticleEmitter | undefined): boolean }): HTMLElement {
	const box = document.createElement("details");
	box.setAttribute("aria-label", "Partículas");
	box.open = Boolean(options.emitter);
	box.style.cssText = `margin:8px 0;padding:8px 10px;border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:6px;font-size:11px;color:${StudioTokens.colors.textSecondary};`;
	const summary = document.createElement("summary");
	summary.textContent = "Partículas";
	summary.style.cssText = `cursor:pointer;font-weight:700;color:${StudioTokens.colors.textPrimary};`;
	box.appendChild(summary);
	const body = document.createElement("div");
	body.style.cssText = "display:flex;flex-direction:column;gap:6px;margin-top:8px;";
	const notice = document.createElement("div"); notice.setAttribute("role", "status"); notice.style.cssText = `font-size:10px;color:${StudioTokens.colors.danger};`;
	box.append(body, notice);
	let current = options.emitter;
	const emit = (next: MotionParticleEmitter | undefined) => {
		if (options.onChange(next)) { current = next; notice.textContent = ""; }
		else notice.textContent = "Ese ajuste supera los límites de partículas; se mantiene el anterior.";
		render();
	};
	const button = (label: string, onClick: () => void, pressed = false) => {
		const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.onclick = onClick;
		b.setAttribute("aria-pressed", String(pressed));
		b.style.cssText = `padding:4px 8px;border-radius:4px;cursor:pointer;font-size:11px;background:${pressed ? StudioTokens.colors.surfaceActive : StudioTokens.colors.surface2};color:${StudioTokens.colors.textPrimary};border:1px solid ${pressed ? StudioTokens.colors.accent : StudioTokens.colors.borderNormal};`;
		return b;
	};
	const slider = (label: string, value: number, min: number, max: number, step: number, apply: (value: number) => MotionParticleEmitter) => {
		const row = document.createElement("label");
		row.style.cssText = "display:grid;grid-template-columns:72px 1fr 38px;align-items:center;gap:6px;";
		const input = document.createElement("input"); input.type = "range"; input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(value);
		input.setAttribute("aria-label", label);
		const out = document.createElement("span"); out.textContent = String(value); out.style.textAlign = "right";
		input.oninput = () => { out.textContent = input.value; };
		input.onchange = () => emit(apply(Number(input.value)));
		row.append(label, input, out);
		return row;
	};
	const render = () => {
		body.replaceChildren();
		const presets = document.createElement("div"); presets.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;";
		for (const preset of PARTICLE_PRESETS) presets.appendChild(button(preset.label, () => emit({ ...structuredClone(preset.emitter), seed: current?.seed ?? newSeed() })));
		body.appendChild(presets);
		if (!current) {
			const hint = document.createElement("div"); hint.textContent = "Elige un efecto. Se ve al reproducir la línea de tiempo y en el juego.";
			hint.style.cssText = "font-size:10px;opacity:.8;"; body.appendChild(hint);
			return;
		}
		const e = current;
		const usesBurst = (e.burst ?? 0) > 0;
		body.append(
			usesBurst
				? slider("Cantidad", e.burst!, 1, 200, 1, (v) => ({ ...e, burst: v }))
				: slider("Por segundo", e.rate ?? 1, 1, 80, 1, (v) => ({ ...e, rate: v })),
			slider("Velocidad", e.speed[1], 1, 400, 1, (v) => ({ ...e, speed: [Math.min(e.speed[0], v), v] })),
			slider("Gravedad", e.gravity ?? 0, -400, 400, 5, (v) => ({ ...e, gravity: v })),
			slider("Vida (ms)", e.lifeMs, 200, 6000, 100, (v) => ({ ...e, lifeMs: v })),
			slider("Tamaño", e.size[1], 1, 64, 1, (v) => ({ ...e, size: [Math.min(e.size[0], v), v] })),
		);
		const colorRow = document.createElement("label");
		colorRow.style.cssText = "display:flex;align-items:center;gap:6px;";
		colorRow.append("Color principal");
		const color = document.createElement("input"); color.type = "color";
		color.value = /^#[0-9a-f]{6}$/i.test(e.colors[0] ?? "") ? e.colors[0]! : "#ffffff";
		color.onchange = () => emit({ ...e, colors: [color.value, ...e.colors.slice(1)] });
		colorRow.appendChild(color);
		const actions = document.createElement("div"); actions.style.cssText = "display:flex;gap:4px;";
		actions.append(button("Otra variación", () => emit({ ...e, seed: newSeed() })), button("Quitar partículas", () => emit(undefined)));
		body.append(colorRow, actions);
	};
	render();
	return box;
}
