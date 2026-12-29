import type { VehicleController } from "../../../server/shared/vehicleContract";
import type { VehicleHudLayout } from "../../../server/shared/vehicleHud";

export interface DashData {
	hud?: VehicleHudLayout;
	speed: number; fuel: number; maxFuel: number; maxSpeed?: number;
	/** 0 to 1: what is left of the boost. Absent when it has none. */ turbo?: number; turboActive?: boolean;
	durability?: number; maxDurability?: number; durabilityEnabled?: boolean; jetpack?: boolean;
	family?: VehicleController; medium?: "land" | "air" | "water";
	/** Metres over what is below. */
	altitude?: number; climb?: number; /** 0 to 1. */ power?: number; /** Degrees, 0 is the -Z of the map. */ heading?: number; status?: string;
}
const CSS_TEXT = `
.vd-dash { display: flex; align-items: flex-end; gap: 18px; padding: 10px 16px 11px; border-radius: 14px; color: #f3f7fb; background: rgba(9,14,22,.72); font: 600 13px/1.2 var(--viper-font-ui, system-ui, sans-serif); font-variant-numeric: tabular-nums; pointer-events: none; }
.vd-dash [hidden] { display: none !important; }
.vd-speed { display: flex; align-items: baseline; gap: 5px; } .vd-speed b { min-width: 1.75em; text-align: right; font: 700 44px/.82 var(--viper-font-display, system-ui, sans-serif); } .vd-speed small { font-size: 13px; color: #b9c6d6; }
.vd-facts { display: flex; flex-direction: column; gap: 7px; min-width: 132px; } .vd-line { display: flex; align-items: center; justify-content: space-between; gap: 10px; } .vd-line > span { color: #b9c6d6; } .vd-line > b { font-weight: 700; }
.vd-bar { flex: none; width: 66px; height: 5px; border-radius: 3px; background: rgba(255,255,255,.2); overflow: hidden; } .vd-bar i { display: block; height: 100%; background: #43d9d0; transform-origin: left; } .vd-bar.low i { background: #ff8a5c; } .vd-bar.hot i { background: #ffb347; box-shadow: 0 0 6px #ffb347; }
.vd-status { position: absolute; right: 0; bottom: calc(100% + 6px); padding: 5px 11px; border-radius: 9px; background: rgba(9,14,22,.72); font-size: 13px; white-space: nowrap; } .vd-status.alert { background: #ff8a3c; color: #241300; }
`;
const COMPASS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
const ALERTS = new Set(["PÉRDIDA", "FUERA DEL AGUA", "AVERIADO"]);
const node = (tag: string, name = "", text = "") => { const n = document.createElement(tag); n.className = name; n.textContent = text; return n; };

/** The instruments of a vehicle in one line, the same in a map and in the test track. Only what the vehicle really has is shown. */
export class VehicleDash {
	readonly element = node("div", "vd-dash");
	private speed = node("b", "", "0");
	private rows: Record<"altitude" | "power" | "heading" | "fuel" | "turbo" | "durability", { row: HTMLElement; value: HTMLElement; bar?: HTMLElement }>;
	private status = node("span", "vd-status");
	private fuelLabel!: HTMLElement;
	private seen = new Map<HTMLElement, string>();

	constructor() {
		if (!document.getElementById("viper-vehicle-dash-style")) { const style = node("style"); style.id = "viper-vehicle-dash-style"; style.textContent = CSS_TEXT; document.head.append(style); }
		const speed = node("div", "vd-speed"), facts = node("div", "vd-facts"); speed.append(this.speed, node("small", "", "km/h"));
		const line = (label: string, bar = false) => { const row = node("div", "vd-line"), value = node(bar ? "i" : "b"), track = bar ? node("span", "vd-bar") : null; row.append(node("span", "", label), track ?? value); track?.append(value); facts.append(row); return { row, value, ...(track ? { bar: track } : {}) }; };
		this.rows = { altitude: line("Altura"), heading: line("Rumbo"), power: line("Potencia", true), fuel: line("Combustible", true), turbo: line("Turbo", true), durability: line("Estado", true) };
		this.fuelLabel = this.rows.fuel.row.firstElementChild as HTMLElement;
		this.element.style.position = "relative"; this.element.setAttribute("role", "status"); this.element.setAttribute("aria-live", "off");
		this.element.append(speed, facts, this.status);
	}
	private write(target: HTMLElement, text: string) { if (this.seen.get(target) !== text) { this.seen.set(target, text); target.textContent = text; } }
	private fill(key: "power" | "fuel" | "turbo" | "durability", part: number | undefined, warn = true) {
		const { row, value, bar } = this.rows[key]; row.hidden = part === undefined; if (part === undefined) return;
		const shown = `scaleX(${Math.min(1, Math.max(0, part)).toFixed(2)})`; if (this.seen.get(value) === shown) return;
		this.seen.set(value, shown); value.style.transform = shown; bar!.classList.toggle("low", warn && part <= 0.2);
	}
	update(d: DashData) {
		const air = d.medium === "air", water = d.medium === "water", broken = !!d.durabilityEnabled && (d.durability ?? 1) <= 0;
		this.write(this.speed, String(Math.round(Math.abs(d.speed))));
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
