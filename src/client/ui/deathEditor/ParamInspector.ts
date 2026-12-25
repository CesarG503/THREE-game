/**
 * ParamInspector — builds a form from a module's paramSchema, so every
 * module (and every module added later) is editable without custom UI.
 * Values go back through `onChange`; the store validates and clamps them.
 */

import type { ParamSchema } from "../../dev/death-lab/studio/DeathExperienceTypes";
import { StudioTokens } from "../studio/StudioTokens";

const EASINGS = ["linear", "inQuad", "outQuad", "inOutQuad", "outCubic", "inOutCubic", "outBack", "outElastic", "outBounce", "outExpo"];

const inputCss = () => `box-sizing:border-box;width:100%;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:4px;padding:4px 6px;font-size:11px;`;

/** 0xff3b47 ↔ "#ff3b47" (module colors are stored as numbers). */
export function colorToHex(value: unknown): string {
	if (typeof value === "number" && Number.isFinite(value)) return `#${(Math.max(0, Math.min(0xffffff, Math.round(value)))).toString(16).padStart(6, "0")}`;
	if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) return value;
	return "#ffffff";
}

export function hexToColor(hex: string, like: unknown): number | string {
	return typeof like === "string" ? hex : parseInt(hex.slice(1), 16);
}

function numberInput(value: number, schema: Pick<ParamSchema, "min" | "max" | "step">, onCommit: (v: number) => void): HTMLInputElement {
	const input = document.createElement("input");
	input.type = "number";
	input.value = String(value);
	if (schema.min !== undefined) input.min = String(schema.min);
	if (schema.max !== undefined) input.max = String(schema.max);
	input.step = String(schema.step ?? "any");
	input.style.cssText = inputCss();
	input.onchange = () => {
		let v = Number(input.value);
		if (!Number.isFinite(v)) return;
		if (schema.min !== undefined) v = Math.max(schema.min, v);
		if (schema.max !== undefined) v = Math.min(schema.max, v);
		input.value = String(v);
		onCommit(v);
	};
	return input;
}

function control(schema: ParamSchema, value: unknown, onChange: (v: unknown) => void): HTMLElement {
	switch (schema.type) {
		case "number": {
			const v = typeof value === "number" ? value : Number(schema.default) || 0;
			if (schema.min !== undefined && schema.max !== undefined) {
				const wrap = document.createElement("div");
				wrap.style.cssText = "display:grid;grid-template-columns:1fr 64px;gap:6px;align-items:center;";
				const range = document.createElement("input");
				range.type = "range";
				range.min = String(schema.min);
				range.max = String(schema.max);
				range.step = String(schema.step ?? (schema.max - schema.min) / 100);
				range.value = String(v);
				const num = numberInput(v, schema, (n) => {
					range.value = String(n);
					onChange(n);
				});
				range.oninput = () => { num.value = range.value; };
				range.onchange = () => onChange(Number(range.value));
				wrap.append(range, num);
				return wrap;
			}
			return numberInput(v, schema, onChange);
		}
		case "boolean": {
			const box = document.createElement("input");
			box.type = "checkbox";
			box.checked = value === true || (value === undefined && schema.default === true);
			box.onchange = () => onChange(box.checked);
			return box;
		}
		case "color": {
			const input = document.createElement("input");
			input.type = "color";
			input.value = colorToHex(value ?? schema.default);
			input.style.cssText = "width:100%;height:24px;border:none;background:transparent;cursor:pointer;";
			input.onchange = () => onChange(hexToColor(input.value, value ?? schema.default));
			return input;
		}
		case "select":
		case "easing": {
			const select = document.createElement("select");
			select.style.cssText = inputCss();
			const options = schema.type === "easing" ? EASINGS : schema.options ?? [];
			const current = String(value ?? schema.default ?? "");
			for (const opt of current && !options.includes(current) ? [current, ...options] : options) {
				const o = document.createElement("option");
				o.value = opt;
				o.textContent = opt;
				o.selected = opt === current;
				select.appendChild(o);
			}
			select.onchange = () => onChange(select.value);
			return select;
		}
		case "vec3": {
			const v = Array.isArray(value) && value.length === 3 ? (value as number[]) : Array.isArray(schema.default) ? (schema.default as number[]) : [0, 0, 0];
			const wrap = document.createElement("div");
			wrap.style.cssText = "display:grid;grid-template-columns:repeat(3,1fr);gap:4px;";
			const next = [...v];
			["x", "y", "z"].forEach((axis, i) => {
				const n = numberInput(next[i] ?? 0, { step: schema.step ?? 0.1 }, (val) => {
					next[i] = val;
					onChange([...next]);
				});
				n.title = axis;
				wrap.appendChild(n);
			});
			return wrap;
		}
		default: {
			const input = document.createElement("input");
			input.type = "text";
			input.maxLength = 120;
			input.value = typeof value === "string" ? value : String(schema.default ?? "");
			input.style.cssText = inputCss();
			input.onchange = () => onChange(input.value);
			return input;
		}
	}
}

/** Form for `schema`; `duration` is skipped because the timeline owns it. */
export function renderParamInspector(schema: readonly ParamSchema[], params: Record<string, unknown>, onChange: (key: string, value: unknown) => void): HTMLElement {
	const root = document.createElement("div");
	root.className = "death-param-inspector";
	root.style.cssText = "display:flex;flex-direction:column;gap:8px;";
	let group = "";
	for (const s of schema) {
		if (s.name === "duration") continue;
		if (s.group && s.group !== group) {
			group = s.group;
			const g = document.createElement("span");
			g.textContent = group.toUpperCase();
			g.style.cssText = `font-size:9px;letter-spacing:1px;color:${StudioTokens.colors.textMuted};margin-top:4px;`;
			root.appendChild(g);
		}
		const row = document.createElement("label");
		row.style.cssText = s.type === "boolean" ? "display:flex;align-items:center;justify-content:space-between;gap:8px;" : "display:flex;flex-direction:column;gap:3px;";
		const label = document.createElement("span");
		label.textContent = s.label;
		label.title = s.description ?? "";
		label.style.cssText = `font-size:10px;color:${StudioTokens.colors.textSecondary};`;
		row.append(label, control(s, params[s.name], (v) => onChange(s.name, v)));
		root.appendChild(row);
	}
	if (root.childElementCount === 0) {
		const none = document.createElement("span");
		none.textContent = "Este módulo no tiene ajustes.";
		none.style.cssText = `font-size:10px;color:${StudioTokens.colors.textMuted};`;
		root.appendChild(none);
	}
	return root;
}
