import type { MotionTrack } from "../../../../server/shared/viperMotionContract";
import { motionKeyframeTimes } from "./MotionKeyframeOps";
import { toAnimeEase } from "./MotionTimeline";

const SVG = "http://www.w3.org/2000/svg";
const WIDTH = 640;
const HEIGHT = 180;
const PAD = { left: 48, right: 18, top: 22, bottom: 31 };

/** Shows the same timed values and easing functions that MotionTimeline sends to Anime.js. */
export function renderMotionValueGraph(track: MotionTrack, property: string, selectedIndex: number | null, onSelect: (index: number) => void, visibleRange?: { start: number; end: number }): HTMLElement {
	const wrap = document.createElement("section");
	wrap.setAttribute("aria-label", `Value Graph ${property}`);
	wrap.style.cssText = "background:#13151d;border:1px solid #343948;border-radius:8px;padding:10px;color:#d8dfeb;font:11px system-ui,sans-serif";
	const heading = document.createElement("div");
	heading.textContent = `VALUE GRAPH · ${property}`;
	heading.style.cssText = "font-weight:700;letter-spacing:.08em;margin-bottom:6px;color:#90c9ff";
	wrap.appendChild(heading);
	const values = track.properties[property];
	const times = motionKeyframeTimes(track, property);
	if (!Array.isArray(values) || !times) {
		const empty = document.createElement("span");
		empty.textContent = "Selecciona una propiedad con fotogramas editables.";
		wrap.appendChild(empty);
		return wrap;
	}
	const parsed = values.map(value => {
		if (typeof value === "number") return { number: value, unit: "" };
		if (typeof value !== "string") return null;
		const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|%|cqw|cqh|deg)?$/.exec(value.trim());
		return match ? { number: Number(match[1]), unit: match[2] || "" } : null;
	});
	const unit = parsed[0]?.unit;
	if (parsed.some(value => !value || value.unit !== unit)) {
		const empty = document.createElement("span");
		empty.textContent = "El gráfico de valores requiere números con la misma unidad. La curva de interpolación sigue disponible abajo.";
		wrap.appendChild(empty);
		return wrap;
	}
	const numberValues = parsed.map(value => value!.number);
	const rangeStart = Math.max(0, Math.min(track.duration, visibleRange?.start ?? 0));
	const rangeEnd = Math.max(0, Math.min(track.duration, visibleRange?.end ?? track.duration));
	if (rangeEnd <= rangeStart) {
		const outside = document.createElement("span");
		outside.textContent = "Esta pista queda fuera de la ventana temporal actual; encuadra uno de sus fotogramas.";
		wrap.appendChild(outside);
		return wrap;
	}
	const samples: Array<{ time: number; value: number }> = [];
	for (let index = 1; index < times.length; index++) {
		const from = numberValues[index - 1]!;
		const to = numberValues[index]!;
		const start = times[index - 1]!;
		const end = times[index]!;
		const clippedStart = Math.max(start, rangeStart);
		const clippedEnd = Math.min(end, rangeEnd);
		if (clippedEnd < clippedStart) continue;
		const ease = toAnimeEase(track.segmentEases?.[property]?.[index - 1] ?? track.ease);
		for (let sample = 0; sample <= 24; sample++) {
			const time = clippedStart + (clippedEnd - clippedStart) * sample / 24;
			const progress = (time - start) / (end - start);
			const eased = typeof ease === "function" ? ease(progress) : progress;
			samples.push({ time, value: from + (to - from) * eased });
		}
	}
	const min = Math.min(...numberValues, ...samples.map(sample => sample.value));
	const max = Math.max(...numberValues, ...samples.map(sample => sample.value));
	const margin = Math.max((max - min) * .08, .05);
	const low = min - margin;
	const high = max + margin;
	const x = (time: number) => PAD.left + (time - rangeStart) / (rangeEnd - rangeStart) * (WIDTH - PAD.left - PAD.right);
	const y = (value: number) => PAD.top + (high - value) / (high - low) * (HEIGHT - PAD.top - PAD.bottom);
	const svg = document.createElementNS(SVG, "svg");
	svg.setAttribute("viewBox", `0 0 ${WIDTH} ${HEIGHT}`);
	svg.setAttribute("role", "img");
	svg.setAttribute("aria-label", `${property}: ${numberValues.map((value, index) => `${value}${unit} a ${times[index]} ms`).join(", ")}`);
	svg.style.cssText = "width:100%;height:auto;display:block";
	const add = (tag: string, attributes: Record<string, string>, content?: string) => {
		const node = document.createElementNS(SVG, tag);
		for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
		if (content) node.textContent = content;
		svg.appendChild(node);
		return node;
	};
	for (const [value, position] of [[high, PAD.top], [low, HEIGHT - PAD.bottom]] as const) {
		add("line", { x1: String(PAD.left), x2: String(WIDTH - PAD.right), y1: String(position), y2: String(position), stroke: "#343948", "stroke-width": "1" });
		add("text", { x: "4", y: String(position + 4), fill: "#9ba7bb", "font-size": "10" }, `${Number(value.toFixed(2))}${unit}`);
	}
	add("polyline", { points: samples.map(sample => `${x(sample.time)},${y(sample.value)}`).join(" "), fill: "none", stroke: "#72c6ff", "stroke-width": "2.5", "stroke-linecap": "round", "stroke-linejoin": "round" });
	for (const [index, time] of times.entries()) {
		if (time < rangeStart || time > rangeEnd) continue;
		const point = add("circle", { cx: String(x(time)), cy: String(y(numberValues[index]!)), r: index === selectedIndex ? "7" : "5", fill: index === selectedIndex ? "#fff" : "#72c6ff", stroke: "#16202e", "stroke-width": "2", role: "button", tabindex: "0", "aria-label": `${property} fotograma ${index + 1}, ${numberValues[index]}${unit}, ${time} ms` });
		point.style.cursor = "pointer";
		point.addEventListener("click", () => onSelect(index));
		point.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(index); } });
	}
	add("text", { x: String(PAD.left), y: String(HEIGHT - 8), fill: "#9ba7bb", "font-size": "10" }, `${Math.round(rangeStart)} ms`);
	add("text", { x: String(WIDTH - PAD.right), y: String(HEIGHT - 8), fill: "#9ba7bb", "font-size": "10", "text-anchor": "end" }, `${Math.round(rangeEnd)} ms`);
	wrap.appendChild(svg);
	return wrap;
}
