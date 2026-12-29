import { animate, stagger } from "animejs";
import { trackEngine } from "../platform/telemetry";
import { wheelEmotes } from "../character/emotes/emoteConfig";
import { EMOTE_STYLES, type EmoteClip, type EmoteStyle } from "../character/emotes/emote.types";
import { createVpButton } from "@viper/ui-components";
import { emoteIconNode } from "../character/emotes/emoteIcons";

/** Radial menu (key B) to pick an emote and its motion style. */
export class EmoteWheel {
	private game: any;
	private root: HTMLDivElement;
	private items: HTMLButtonElement[] = [];
	private clips: EmoteClip[] = [];
	private ring: HTMLDivElement;
	private studioBtn: HTMLButtonElement;
	private chips = new Map<EmoteStyle | "auto", HTMLButtonElement>();
	private style: EmoteStyle | "auto" = "auto";
	private centerName: HTMLElement;
	private centerInfo: HTMLElement;
	private keyHandler = (e: KeyboardEvent) => this.onKey(e);
	isOpen = false;

	constructor(game: any) {
		this.game = game;
		this.root = document.createElement("div");
		this.root.id = "emote-wheel";
		this.root.addEventListener("mousedown", (e) => {
			if (e.target === this.root) this.close();
		});

		const hint = document.createElement("div");
		hint.className = "ew-hint";
		hint.textContent = "B o Esc para cerrar · números para elegir · moverte termina el emote";
		this.root.appendChild(hint);

		const ring = document.createElement("div");
		this.ring = ring;
		ring.className = "ew-ring";
		const center = document.createElement("div");
		center.className = "ew-center";
		this.centerName = document.createElement("b");
		this.centerName.textContent = "Emotes";
		this.centerInfo = document.createElement("span");
		this.centerInfo.textContent = "Elige uno";
		center.append(this.centerName, this.centerInfo);
		ring.appendChild(center);

		this.root.appendChild(ring);

		const styles = document.createElement("div");
		styles.className = "ew-styles";
		const options: { id: EmoteStyle | "auto"; label: string }[] = [{ id: "auto", label: "Estilo propio" }, ...EMOTE_STYLES];
		for (const option of options) {
			const chip = createVpButton({ label: option.label, size: "sm", className: "ew-chip" });
			chip.addEventListener("click", () => this.setStyle(option.id));
			styles.appendChild(chip);
			this.chips.set(option.id, chip);
		}
		this.root.appendChild(styles);
		this.setStyle("auto");

		// Creators (editor mode) can jump straight into the emote studio.
		this.studioBtn = createVpButton({
			label: "Crear o editar emotes", icon: "edit", variant: "primary", size: "sm", className: "ew-studio",
		});
		this.studioBtn.addEventListener("click", () => {
			this.close();
			import("./emotes/EmoteStudio")
				.then(({ openEmoteStudio }) => openEmoteStudio(this.game))
				.catch((err) => { console.error("[EmoteStudio] Error al abrir el estudio de emotes:", err); trackEngine("emotes", "load_failed"); });
		});
		this.root.appendChild(this.studioBtn);

		document.body.appendChild(this.root);
	}

	toggle() {
		if (this.isOpen) this.close();
		else this.open();
	}

	/** Rebuilds the buttons from the built-in and map emotes (the map can change while playing). */
	private buildItems() {
		for (const item of this.items) item.remove();
		this.items = [];
		this.clips = wheelEmotes(this.game);
		// Keep the item centers proportional when Vanilla shrinks the wheel.
		const radiusPercent = 100 * 150 / 420;
		const count = Math.max(1, this.clips.length);
		this.clips.forEach((clip, i) => {
			const angle = -Math.PI / 2 + (i / count) * Math.PI * 2;
			const btn = document.createElement("button");
			btn.type = "button";
			btn.className = "ew-item vp-card";
			btn.setAttribute("aria-label", clip.name);
			btn.style.left = `${50 + Math.cos(angle) * radiusPercent}%`;
			btn.style.top = `${50 + Math.sin(angle) * radiusPercent}%`;
			// Map emotes are creator content: text only, never HTML.
			const key = document.createElement("span");
			key.className = "ew-key";
			key.textContent = String((i + 1) % 10);
			const icon = emoteIconNode(clip.icon, 34);
			icon.classList.add("ew-icon");
			const name = document.createElement("span");
			name.className = "ew-name";
			name.textContent = clip.name;
			btn.append(key, icon, name);
			btn.addEventListener("mouseenter", () => this.showInfo(clip));
			btn.addEventListener("click", () => this.pick(clip));
			this.ring.appendChild(btn);
			this.items.push(btn);
		});
	}

	open() {
		if (this.isOpen) return;
		this.isOpen = true;
		this.buildItems();
		this.studioBtn.style.display = this.game?.gameMode === "editor" ? "" : "none";
		this.root.classList.add("open");
		document.exitPointerLock?.();
		this.game.activeEmoteOverlay = this;
		if (this.game.interaction) this.game.interaction.sync();
		else if (this.game.cameraController) this.game.cameraController.isUIOpen = true;
		document.addEventListener("keydown", this.keyHandler, true);
		this.showInfo(null);
		animate(this.items, {
			scale: [0, 1],
			opacity: [0, 1],
			duration: 420,
			delay: stagger(40),
			ease: "outBack",
		});
	}

	close() {
		if (!this.isOpen) return;
		this.isOpen = false;
		this.root.classList.remove("open");
		if (this.game.activeEmoteOverlay === this) this.game.activeEmoteOverlay = null;
		if (this.game.interaction) this.game.interaction.sync();
		else if (this.game.cameraController) this.game.cameraController.isUIOpen = false;
		document.removeEventListener("keydown", this.keyHandler, true);
	}

	/** Escape through InteractionCoordinator closes the wheel. */
	hide() {
		this.close();
	}

	dispose() {
		this.close();
		this.root.remove();
	}

	private setStyle(id: EmoteStyle | "auto") {
		this.style = id;
		for (const [key, chip] of this.chips) {
			chip.classList.toggle("on", key === id);
			chip.setAttribute("aria-pressed", String(key === id));
		}
	}

	private showInfo(clip: EmoteClip | null) {
		if (!clip) {
			this.centerName.textContent = "Emotes";
			this.centerInfo.textContent = "Elige uno";
			return;
		}
		const style = this.style === "auto" ? clip.style : this.style;
		const label = EMOTE_STYLES.find((s) => s.id === style)?.label ?? style;
		this.centerName.textContent = clip.name;
		this.centerInfo.textContent = `${clip.loop ? "En bucle" : `${clip.duration.toFixed(1)} s`} · ${label}`;
	}

	private pick(clip: EmoteClip) {
		const skin = this.game.character?.polygonModelSkin;
		skin?.emotePlayer?.play(clip, this.style === "auto" ? undefined : this.style);
		this.close();
	}

	private onKey(e: KeyboardEvent) {
		const key = e.key.toLowerCase();
		if (key === "escape" || key === "b") {
			e.preventDefault();
			e.stopImmediatePropagation();
			this.close();
			return;
		}
		if (/^[0-9]$/.test(key)) {
			const n = key === "0" ? 10 : Number(key);
			e.preventDefault();
			e.stopImmediatePropagation();
			if (n <= this.clips.length) this.pick(this.clips[n - 1]);
		}
	}
}
