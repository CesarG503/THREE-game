import type { VehicleController } from "../../../server/shared/vehicleContract";
import type { VehicleHudLayout } from "../../../server/shared/vehicleHud";

export interface DashData {
	hud?: VehicleHudLayout;
	speed: number; fuel: number; maxFuel: number; maxSpeed?: number;
	/** 0 to 1: what is left of the boost. Absent when it has none. */ turbo?: number; turboActive?: boolean;
	durability?: number; maxDurability?: number; durabilityEnabled?: boolean; jetpack?: boolean;
	family?: VehicleController; medium?: "land" | "air" | "water";
	/** Its gear as it is read, and the revs from 0 to 1 and in numbers. Absent when it has no gears. */ gear?: string; revs?: number; rpm?: number; /** Share of the revs where the red starts, and its last number. */ red?: number; redline?: number; /** The moment to change by hand. */ light?: "now" | "late" | "good";
	/** Metres over what is below. */
	altitude?: number; climb?: number; /** 0 to 1. */ power?: number; /** Degrees, 0 is the -Z of the map. */ heading?: number; status?: string;
}
const CSS_TEXT = `
.vd-dash { display: flex; align-items: flex-end; gap: 18px; padding: 10px 16px 11px; border-radius: 14px; color: #f3f7fb; background: rgba(9,14,22,.72); font: 600 13px/1.2 var(--viper-font-ui, system-ui, sans-serif); font-variant-numeric: tabular-nums; pointer-events: none; }
.vd-dash [hidden] { display: none !important; }
.vd-speed { display: flex; align-items: baseline; gap: 5px; } .vd-speed b { min-width: 1.75em; text-align: right; font: 700 44px/.82 var(--viper-font-display, system-ui, sans-serif); } .vd-speed small { font-size: 13px; color: #b9c6d6; }
.vd-facts { display: flex; flex-direction: column; gap: 7px; min-width: 132px; } .vd-line { display: flex; align-items: center; justify-content: space-between; gap: 10px; } .vd-line > span { color: #b9c6d6; } .vd-line > b { font-weight: 700; }
.vd-bar { flex: none; width: 66px; height: 5px; border-radius: 3px; background: rgba(255,255,255,.2); overflow: hidden; } .vd-bar i { display: block; height: 100%; background: #43d9d0; transform-origin: left; } .vd-bar.low i { background: #ff8a5c; } .vd-bar.hot i { background: #ffb347; box-shadow: 0 0 6px #ffb347; }
.vd-gear { position: relative; width: 118px; height: 100px; margin: -34px 0 -2px -4px; border-radius: 50%; background: radial-gradient(circle at 50% 56%, rgba(9,14,22,.95) 52%, rgba(9,14,22,0) 72%); } .vd-gear svg { position: absolute; inset: 0; width: 118px; height: 118px; overflow: visible; } .vd-gear b { position: absolute; left: 0; right: 0; top: 35px; text-align: center; font: 700 44px/1 var(--viper-font-display, system-ui, sans-serif); } .vd-gear small { position: absolute; left: 0; right: 0; top: 84px; text-align: center; font-size: 12px; color: #b9c6d6; white-space: nowrap; }
.vd-gear .vd-turn { stroke: #43d9d0; } .vd-gear.red .vd-turn { stroke: #ff5a4d; } .vd-gear[data-light="now"] b { color: #7dff9a; } .vd-gear[data-light="now"] .vd-turn { stroke: #7dff9a; } .vd-gear[data-light="late"] b { color: #ff5a4d; } .vd-gear[data-light="good"] b { color: #7dff9a; text-shadow: 0 0 14px #7dff9a; } .vd-gear[data-light="good"] small { color: #7dff9a; font-weight: 700; }
.vd-status { position: absolute; right: 0; bottom: calc(100% + 6px); padding: 5px 11px; border-radius: 9px; background: rgba(9,14,22,.72); font-size: 13px; white-space: nowrap; } .vd-status.alert { background: #ff8a3c; color: #241300; }
`;
const COMPASS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
const ALERTS = new Set(["PÉRDIDA", "FUERA DEL AGUA", "AVERIADO"]);
const drawing = (name: string, attrs: Record<string, string>) => { const n = document.createElementNS("http://www.w3.org/2000/svg", name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
const SWEEP = (radius: number) => 2 * Math.PI * radius * 0.75, RING = { cx: "59", cy: "59", r: "49", fill: "none", transform: "rotate(135 59 59)" };
const node = (tag: string, name = "", text = "") => { const n = document.createElement(tag); n.className = name; n.textContent = text; return n; };

/** The instruments of a vehicle in one line, the same in a map and in the test track. Only what the vehicle really has is shown. */
export class VehicleDash {
	readonly element = node("div", "vd-dash");
	private speed = node("b", "", "0");
	private rows: Record<"altitude" | "power" | "heading" | "fuel" | "turbo" | "durability", { row: HTMLElement; value: HTMLElement; bar?: HTMLElement }>;
	private status = node("span", "vd-status");
	private gear = { root: node("div", "vd-gear"), name: node("b", "", "N"), rpm: node("small"), art: drawing("svg", { viewBox: "0 0 118 118", "aria-hidden": "true" }), turn: drawing("circle", { ...RING, "stroke-width": "9", class: "vd-turn" }), red: drawing("circle", { ...RING, r: "57", "stroke-width": "3", stroke: "#ff5a4d" }), marks: drawing("g", {}) };
	private marked = "";
	private fuelLabel!: HTMLElement;
	private seen = new Map<HTMLElement, string>();

	constructor() {
		if (!document.getElementById("viper-vehicle-dash-style")) { const style = node("style"); style.id = "viper-vehicle-dash-style"; style.textContent = CSS_TEXT; document.head.append(style); }
		const speed = node("div", "vd-speed"), facts = node("div", "vd-facts"); speed.append(this.speed, node("small", "", "km/h"));
		const line = (label: string, bar = false) => { const row = node("div", "vd-line"), value = node(bar ? "i" : "b"), track = bar ? node("span", "vd-bar") : null; row.append(node("span", "", label), track ?? value); track?.append(value); facts.append(row); return { row, value, ...(track ? { bar: track } : {}) }; };
		this.rows = { altitude: line("Altura"), heading: line("Rumbo"), power: line("Potencia", true), fuel: line("Combustible", true), turbo: line("Turbo", true), durability: line("Estado", true) };
		this.fuelLabel = this.rows.fuel.row.firstElementChild as HTMLElement;
		this.element.style.position = "relative"; this.element.setAttribute("role", "status"); this.element.setAttribute("aria-live", "off");
		this.gear.art.append(drawing("circle", { ...RING, "stroke-width": "9", stroke: "rgba(255,255,255,.14)", "stroke-dasharray": `${SWEEP(49)} 999` }), this.gear.turn, this.gear.red, this.gear.marks); this.gear.root.append(this.gear.art, this.gear.name, this.gear.rpm); this.gear.root.hidden = true;
		this.element.append(this.gear.root, speed, facts, this.status);
	}
	private write(target: HTMLElement, text: string) { if (this.seen.get(target) !== text) { this.seen.set(target, text); target.textContent = text; } }
	private fill(key: "power" | "fuel" | "turbo" | "durability", part: number | undefined, warn = true) {
		const { row, value, bar } = this.rows[key]; row.hidden = part === undefined; if (part === undefined) return;
		const shown = `scaleX(${Math.min(1, Math.max(0, part)).toFixed(2)})`; if (this.seen.get(value) === shown) return;
		this.seen.set(value, shown); value.style.transform = shown; bar!.classList.toggle("low", warn && part <= 0.2);
	}
	private tach(revs: number, red: number, redline: number) {
		const shown = `${(SWEEP(49) * revs).toFixed(1)} 999`; if (this.seen.get(this.gear.root) !== shown) { this.seen.set(this.gear.root, shown); this.gear.turn.setAttribute("stroke-dasharray", shown); }
		const marks = `${red}|${redline}`; if (this.marked === marks) return; this.marked = marks;
		this.gear.red.setAttribute("stroke-dasharray", `0 ${(SWEEP(57) * red).toFixed(1)} ${(SWEEP(57) * (1 - red)).toFixed(1)} 999`);
		// A line each thousand, or each five hundred when it turns slowly.
		const each = redline > 4500 ? 1000 : 500; this.gear.marks.replaceChildren(...Array.from({ length: Math.floor(redline / each) + 1 }, (_, i) => drawing("line", { x1: "59", y1: "6", x2: "59", y2: i % 2 ? "10" : "14", stroke: i * each / redline >= red ? "#ff5a4d" : "rgba(255,255,255,.75)", "stroke-width": "1.6", transform: `rotate(${(-135 + 270 * i * each / redline).toFixed(1)} 59 59)` })));
	}
	update(d: DashData) {
		const air = d.medium === "air", water = d.medium === "water", broken = !!d.durabilityEnabled && (d.durability ?? 1) <= 0;
		this.write(this.speed, String(Math.round(Math.abs(d.speed))));
		this.gear.root.hidden = d.gear === undefined;
		if (d.gear !== undefined) { const revs = Math.min(1, Math.max(0, d.revs ?? 0)); this.write(this.gear.name, d.gear); this.write(this.gear.rpm, d.light === "good" ? "¡PERFECTO!" : `${Math.round((d.rpm ?? 0) / 100) * 100} RPM`); this.tach(revs, d.red ?? 0.9, d.redline ?? 7000);
			this.gear.root.classList.toggle("red", revs > (d.red ?? 0.9)); if (this.gear.root.dataset.light !== (d.light ?? "")) this.gear.root.dataset.light = d.light ?? ""; }
		this.write(this.fuelLabel, d.family === "creature" ? "Energía" : "Combustible");
		this.rows.altitude.row.hidden = !air || d.altitude === undefined; if (air && d.altitude !== undefined) this.write(this.rows.altitude.value, `${Math.round(d.altitude)} m${Math.abs(d.climb ?? 0) > 0.8 ? d.climb! > 0 ? " ▲" : " ▼" : ""}`);
		this.rows.heading.row.hidden = !(air || water) || d.heading === undefined; if (d.heading !== undefined) this.write(this.rows.heading.value, `${COMPASS[Math.round(d.heading / 45) % 8]} ${Math.round(d.heading) % 360}°`);
		this.fill("power", air || water ? d.power : undefined, false);
		this.fill("fuel", d.maxFuel > 0 ? d.fuel / d.maxFuel : undefined);
		this.fill("turbo", d.turbo); this.rows.turbo.bar!.classList.toggle("hot", !!d.turboActive);
		this.fill("durability", d.durabilityEnabled ? (d.durability ?? 0) / Math.max(1, d.maxDurability ?? 1) : undefined);
		const status = broken ? "AVERIADO" : d.fuel <= 0 ? (d.family === "creature" ? "SIN ENERGÍA" : "SIN COMBUSTIBLE") : d.status || (d.jetpack ? "PROPULSOR" : "");
		this.write(this.status, status); this.status.hidden = !status; this.status.classList.toggle("alert", ALERTS.has(status) || d.fuel <= 0);
	}
}
