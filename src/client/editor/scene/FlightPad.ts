import { renderStudioIcon, type StudioIconName } from "../../ui/studio/StudioIcons";

export class FlightPad {
	readonly root = document.createElement("div");
	private buttons = new Map<string, HTMLButtonElement>();
	constructor(private press: (code: string, down: boolean) => void) {
		if (!document.getElementById("viper-flight-pad-style")) {
			const style = document.createElement("style"); style.id = "viper-flight-pad-style";
			style.textContent = `.viper-flight-pad{display:grid;grid-template-columns:repeat(3,40px) auto;gap:4px;pointer-events:auto}.viper-flight-pad[hidden]{display:none}.viper-flight-pad button{min-width:40px;min-height:40px;background:#0e1622;color:#e5eef9;border:1px solid rgba(148,163,184,.3);border-radius:6px;display:flex;align-items:center;justify-content:center;gap:3px;padding:0 6px!important;white-space:nowrap}.viper-flight-pad button[data-down="true"]{background:var(--viper-accent);color:#07111a}.viper-flight-pad button:first-child{grid-column:2}.viper-flight-pad button:nth-child(2){grid-column:1;grid-row:2}.viper-flight-pad button:nth-child(3){grid-column:2;grid-row:2}.viper-flight-pad button:nth-child(4){grid-column:3;grid-row:2}.viper-flight-pad button:nth-child(5){grid-column:4;grid-row:1}.viper-flight-pad button:nth-child(6){grid-column:4;grid-row:2}`;
			document.head.append(style);
		}
		this.root.className = "viper-flight-pad";
		const keys: [string, string, StudioIconName][] = [["W", "Avanzar", "arrow-up"], ["A", "Izquierda", "arrow-left"], ["S", "Retroceder", "arrow-down"], ["D", "Derecha", "arrow-right"], ["E", "Subir", "arrow-up"], ["Q", "Bajar", "arrow-down"]];
		for (const [letter, label, icon] of keys) {
			const code = `Key${letter}`, button = document.createElement("button"); button.type = "button"; button.setAttribute("aria-label", `${label} (${letter})`); button.title = `${label} (${letter})`; button.innerHTML = `${renderStudioIcon(icon, 14)}<span>${letter}${letter === "E" || letter === "Q" ? ` ${label}` : ""}</span>`;
			let held = false; const set = (down: boolean) => { if (held === down) return; held = down; this.press(code, down); };
			button.addEventListener("pointerdown", event => { event.preventDefault(); set(true); button.setPointerCapture?.(event.pointerId); });
			for (const type of ["pointerup", "pointercancel", "pointerleave", "lostpointercapture"]) button.addEventListener(type, () => set(false));
			button.addEventListener("keydown", event => { if (event.code === "Enter" || event.code === "Space") { event.preventDefault(); set(true); } });
			button.addEventListener("keyup", event => { if (event.code === "Enter" || event.code === "Space") { event.preventDefault(); set(false); } });
			button.addEventListener("blur", () => set(false)); this.buttons.set(code, button); this.root.append(button);
		}
	}
	show(keys: Iterable<string>) { const pressed = new Set(keys); for (const [code, button] of this.buttons) button.dataset.down = String(pressed.has(code)); }
	dispose() { for (const code of this.buttons.keys()) this.press(code, false); this.root.remove(); }
}
