import { createVpButton } from "@viper/ui-components";
import type { VpIconName } from "@viper/ui-engine/core";

export class FlightPad {
	readonly root = document.createElement("div");
	private buttons = new Map<string, HTMLButtonElement>();
	constructor(private press: (code: string, down: boolean) => void) {
		this.root.className = "viper-flight-pad vp-surface";
		this.root.setAttribute("role", "group");
		this.root.setAttribute("aria-label", "Vuelo");
		const keys: [string, string, VpIconName][] = [
			["W", "Avanzar", "arrowUp"], ["A", "Izquierda", "arrowLeft"],
			["S", "Retroceder", "arrowDown"], ["D", "Derecha", "arrowRight"],
			["E", "Subir", "ascent"], ["Q", "Bajar", "descent"],
		];
		for (const [letter, label, icon] of keys) {
			const code = `Key${letter}`, title = `${label} (${letter})`;
			const button = createVpButton({
				label: letter === "E" || letter === "Q" ? `${letter} ${label}` : letter,
				size: "xs", icon, title, ariaLabel: title,
			});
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
