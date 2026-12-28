import { animate, stagger } from "animejs";
import { trackEngine } from "../platform/telemetry";
import { wheelEmotes } from "../character/emotes/emoteConfig";
import { EMOTE_STYLES, type EmoteClip, type EmoteStyle } from "../character/emotes/emote.types";
import { ensureViperTheme } from "./viperTheme";
import { emoteIconNode } from "../character/emotes/emoteIcons";

const STYLE_ID = "emote-wheel-style";
const RADIUS = 150;

const CSS = `
#emote-wheel {
	position: fixed; inset: 0; z-index: 9000; display: none;
	align-items: center; justify-content: center;
	background: radial-gradient(circle at center, rgba(0,0,0,0.35), rgba(0,0,0,0.6));
	font-family: var(--viper-font-ui, system-ui, sans-serif); color: var(--viper-text, #f1f5f9);
	user-select: none;
}
#emote-wheel.open { display: flex; }
#emote-wheel .ew-ring { position: relative; width: ${RADIUS * 2 + 120}px; height: ${RADIUS * 2 + 120}px; }
#emote-wheel .ew-center {
	position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
	width: 130px; text-align: center; pointer-events: none;
}
#emote-wheel .ew-center b { display: block; font-family: var(--viper-font-display, inherit); font-size: 20px; letter-spacing: 0.12em; text-transform: uppercase; }
#emote-wheel .ew-center span { font-size: 12px; color: var(--viper-muted, rgba(241,245,249,0.65)); }
#emote-wheel .ew-item {
	position: absolute; width: 96px; height: 96px; margin: -48px 0 0 -48px;
	border-radius: 50%; border: 1px solid rgba(255,255,255,0.14);
	background: var(--viper-surface, rgba(8,13,22,0.88)); color: inherit; cursor: pointer;
	display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
	transition: border-color 150ms, box-shadow 150ms, background 150ms;
}
#emote-wheel .ew-item:hover, #emote-wheel .ew-item:focus-visible {
	border-color: var(--viper-accent, #00d2ff); box-shadow: var(--viper-glow, 0 0 24px rgba(0,210,255,0.35)); outline: none;
}
#emote-wheel .ew-icon { font-size: 34px; line-height: 1; }
#emote-wheel .ew-name { font-size: 12px; font-weight: 600; }
#emote-wheel .ew-key { position: absolute; top: 8px; right: 14px; font-size: 10px; color: var(--viper-muted, #aaa); }
#emote-wheel .ew-styles {
	position: absolute; left: 50%; bottom: 8%; transform: translateX(-50%);
	display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; max-width: 90vw;
}
#emote-wheel .ew-chip {
	padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
	border: 1px solid rgba(255,255,255,0.16); background: rgba(8,13,22,0.8); color: inherit;
}
#emote-wheel .ew-chip.on { border-color: var(--viper-accent, #00d2ff); color: var(--viper-accent, #00d2ff); }
#emote-wheel .ew-studio { position: absolute; right: 24px; bottom: 8%; padding: 8px 14px; border-radius: 10px; font-weight: 600; cursor: pointer;
	border: 1px solid var(--viper-accent, #00d2ff); background: rgba(8,13,22,0.85); color: var(--viper-accent, #00d2ff); }
#emote-wheel .ew-hint { position: absolute; left: 50%; top: 7%; transform: translateX(-50%); font-size: 12px; color: var(--viper-muted, #aaa); }
`;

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
		ensureViperTheme();
		if (!document.getElementById(STYLE_ID)) {
			const style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = CSS;
			document.head.appendChild(style);
		}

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
			const chip = document.createElement("button");
			chip.type = "button";
			chip.className = "ew-chip";
			chip.textContent = option.label;
			chip.addEventListener("click", () => this.setStyle(option.id));
			styles.appendChild(chip);
			this.chips.set(option.id, chip);
		}
		this.root.appendChild(styles);
		this.setStyle("auto");

		// Creators (editor mode) can jump straight into the emote studio.
		this.studioBtn = document.createElement("button");
		this.studioBtn.type = "button";
		this.studioBtn.className = "ew-studio";
		this.studioBtn.textContent = "✏️ Crear o editar emotes";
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
		const half = RADIUS + 60;
		const count = Math.max(1, this.clips.length);
		this.clips.forEach((clip, i) => {
			const angle = -Math.PI / 2 + (i / count) * Math.PI * 2;
			const btn = document.createElement("button");
			btn.type = "button";
			btn.className = "ew-item";
			btn.style.left = `${half + Math.cos(angle) * RADIUS}px`;
			btn.style.top = `${half + Math.sin(angle) * RADIUS}px`;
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
		for (const [key, chip] of this.chips) chip.classList.toggle("on", key === id);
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
