import type {
	ExperienceModeProfile,
	ExperienceModesData,
	DeathActionButtonType,
	DeathScreenActionButton,
	DeathScreenElement,
} from "../types/experienceMode.types";
import {
	createDefaultExperienceModes,
	createDefaultDeathScreenElements,
	normalizeDeathScreenBackground,
	normalizeExperienceModesConfig,
	sanitizeImageUrl,
} from "../types/experienceMode.types";
import type { DeathScreenEditor } from "./DeathScreenEditor";
import { renderStudioIcon } from "./studio/StudioIcons";
import type { MotionComposition } from "./studio/ViperMotion";
import { resolveTrackStart, validateMotionJson } from "./studio/ViperMotion";
import { StudioBackgroundManager } from "./studio/StudioBackgroundManager";
import { CUBE_DEFAULTS } from "./studio/DeathCubeBackground";
import ultimaLuz from "./studio/presets/ultima-luz.json";
import protocoloFractura from "./studio/presets/protocolo-fractura.json";
import orbitaImpacto from "./studio/presets/orbita-impacto.json";
import puntoFinal from "./studio/presets/punto-final.json";
import eclipseOrbital from "./studio/presets/eclipse-orbital.json";
import eclipseTunnel from "./studio/presets/eclipse-tunnel.json";
import eclipseDispersion from "./studio/presets/eclipse-dispersion.json";
import colapsoOrbital from "./studio/presets/colapso-orbital.json";
import tunelCinetico from "./studio/presets/tunel-cinetico.json";
import reconstruccion from "./studio/presets/reconstruccion.json";
import { savePlatformMapForRoom } from "../platform/mapRuntime";
import { listScreenPresets, type PlatformScreenPreset } from "../platform/api";
import {
	normalizeMapScreensConfig,
	type MapScreensConfig,
	type ScreenPresetKind,
} from "../types/screenExperience.types";
import { SCREEN_TEMPLATES } from "./screens/ScreenTemplates";
import type { ScreenExperiencePlayer, ScreenPlaybackRole } from "../managers/screens/ScreenExperiencePlayer";
import type { ScreenPresetEditor } from "./screens/ScreenPresetEditor";

const MOTION_DEATH_TEMPLATES: Record<string, unknown> = {
	"ultima-luz": ultimaLuz,
	"protocolo-fractura": protocoloFractura,
	"orbita-impacto": orbitaImpacto,
	"punto-final": puntoFinal,
	"eclipse-orbital": eclipseOrbital,
	"eclipse-tunnel": eclipseTunnel,
	"eclipse-dispersion": eclipseDispersion,
	"colapso-orbital": colapsoOrbital,
	"tunel-cinetico": tunelCinetico,
	"reconstruccion": reconstruccion,
};

export class ExperienceModeEditor {
	private game: any;
	private gameConfigPanel: any;
	private container: HTMLElement | null = null;
	private selectedModeId: string | null = null;
	private previewState: "respawn" | "last_life" | "game_over" | "spectator" = "respawn";
	private visualEditor: DeathScreenEditor | null = null;
	private showVisualEditor = true;
	private hasUnsavedChanges = false;
	private editRevision = 0;
	private cachedScreenPresets: PlatformScreenPreset[] = [];
	private activeScreenEditor: ScreenPresetEditor | null = null;
	private activeScreenPreview: ScreenExperiencePlayer | null = null;
	private activeScreenPreviewCloseBtn: HTMLButtonElement | null = null;
	private screenSlotSelects: Array<{
		key: keyof MapScreensConfig;
		kind: ScreenPresetKind;
		select: HTMLSelectElement;
		testBtn: HTMLButtonElement;
	}> = [];

	constructor(game: any, gameConfigPanel: any) {
		this.game = game;
		this.gameConfigPanel = gameConfigPanel;
	}

	private get gameConfig(): any {
		return this.gameConfigPanel?.logicSystem?.gameConfig;
	}

	private ensureModesData(): ExperienceModesData {
		const raw = this.gameConfig;
		const normalized = normalizeExperienceModesConfig(raw);

		if (raw) {
			raw.experienceModes = normalized.modes;
			raw.activeExperienceModeId = normalized.activeModeId;
		}

		if (!this.selectedModeId || !normalized.modes.some((m) => m.id === this.selectedModeId)) {
			this.selectedModeId = normalized.activeModeId;
		}

		return normalized;
	}

	private sync(markModified = true) {
		const supportedStyle = new Set(["fontSize", "fontWeight", "fontFamily", "color", "textAlign", "textTransform", "letterSpacing", "lineHeight", "backgroundColor", "borderColor", "borderWidth", "borderRadius", "opacity", "padding", "boxShadow", "textShadow", "rotation", "scaleX", "scaleY", "gradient", "filter", "clipPath"]);
		for (const mode of this.gameConfig?.experienceModes || []) {
			const screen = mode.deathScreen;
			const motion = screen?.motion as MotionComposition | undefined;
			if (motion?.layers && Array.isArray(screen.elements)) {
				motion.layers = screen.elements.map((element) => ({ id: element.id, type: element.type, content: element.content, x: element.x, y: element.y, width: element.width, height: element.height, style: Object.fromEntries(Object.entries(element.style || {}).filter(([key]) => supportedStyle.has(key))), action: element.action }));
			}
		}
		if (markModified) {
			this.hasUnsavedChanges = true;
			this.editRevision += 1;
		}
		if (this.gameConfigPanel && typeof this.gameConfigPanel.syncConfig === "function") {
			this.gameConfigPanel.syncConfig();
		}
	}

	public render(container: HTMLElement) {
		this.visualEditor?.dispose();
		this.visualEditor = null;
		this.container = container;
		container.innerHTML = "";

		const modesData = this.ensureModesData();
		const currentMode = modesData.modes.find((m) => m.id === this.selectedModeId) || modesData.modes[0];
		this.selectedModeId = currentMode.id;

		const wrapper = document.createElement("div");
		wrapper.className = "game-config-scroll";
		wrapper.style.cssText = `
			display: flex;
			flex-direction: column;
			gap: 16px;
			padding: 12px;
			background: #18191f;
			border: 1px solid #333;
			border-radius: 8px;
			color: #eee;
			font-family: inherit;
			font-size: 13px;
			overflow-y: auto;
			max-height: 100%;
		`;

		// 1. Header & Mode Selection Bar
		wrapper.appendChild(this.createModeSelectorBar(modesData, currentMode));

		// 2. Basic Info (Name, Description)
		wrapper.appendChild(this.createBasicInfoSection(currentMode));

		// Start with the creator's death-screen workflow. Rules and advanced tools
		// are placed inside this section in the order they are needed.
		wrapper.appendChild(this.createDeathScreenSection(currentMode, modesData));

		// 8. Map Loading & Transition Screens (gameConfig.screens)
		wrapper.appendChild(this.createScreensSection());

		container.appendChild(wrapper);
	}

	private createModeSelectorBar(modesData: ExperienceModesData, currentMode: ExperienceModeProfile): HTMLElement {
		const bar = document.createElement("div");
		bar.style.cssText = `
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 10px;
			background: #22242c;
			padding: 12px;
			border-radius: 6px;
			border: 1px solid #3a3d4a;
		`;

		const label = document.createElement("strong");
		label.textContent = "Modo a editar:";
		label.style.color = "#fff";

		const select = document.createElement("select");
		select.style.cssText = "background: #111; color: #fff; border: 1px solid #555; padding: 6px 10px; border-radius: 4px; flex: 1; min-width: 150px;";
		modesData.modes.forEach((mode) => {
			const opt = document.createElement("option");
			opt.value = mode.id;
			opt.textContent = `${mode.name}${mode.id === modesData.activeModeId ? " [★ ACTIVO]" : ""}`;
			if (mode.id === currentMode.id) opt.selected = true;
			select.appendChild(opt);
		});
		select.onchange = () => {
			this.selectedModeId = select.value;
			if (this.container) this.render(this.container);
		};

		// Set as Active button
		const isActive = currentMode.id === modesData.activeModeId;
		const activeBtn = document.createElement("button");
		activeBtn.textContent = isActive ? "★ Modo Activo" : "Establecer como Activo";
		activeBtn.style.cssText = `
			background: ${isActive ? "#2a9d8f" : "#444"};
			color: white;
			border: none;
			padding: 6px 12px;
			border-radius: 4px;
			cursor: ${isActive ? "default" : "pointer"};
			font-weight: 600;
		`;
		if (!isActive) {
			activeBtn.onclick = () => {
				this.gameConfig.activeExperienceModeId = currentMode.id;
				this.sync();
				if (this.container) this.render(this.container);
			};
		}

		// New Mode button
		const newBtn = document.createElement("button");
		newBtn.textContent = "+ Nuevo Modo";
		newBtn.style.cssText = "background: #3a86ff; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-weight: 600;";
		newBtn.onclick = () => {
			const newId = `mode_${Date.now()}`;
			const newMode: ExperienceModeProfile = {
				id: newId,
				name: `Nuevo Modo ${modesData.modes.length + 1}`,
				description: "Descripción del modo personalizado",
				enabledCauses: { damage: true, fall: true, logic: true },
				respawnPolicy: "start",
				respawnDelay: 2.0,
				respawns: -1,
				explodeOnDeath: false,
				deathScreen: {
					enabled: true,
					title: "HAS MUERTO",
					message: "Reapareciendo...",
					backgroundColor: "rgba(13, 15, 23, 0.92)",
					accentColor: "#ff3b47",
					screenBlur: 12,
					buttons: [{ id: "btn_respawn", label: "Reaparecer", action: "respawn", isPrimary: true }],
				},
			};
			this.gameConfig.experienceModes.push(newMode);
			this.selectedModeId = newId;
			this.sync();
			if (this.container) this.render(this.container);
		};

		// Duplicate button
		const duplicateBtn = document.createElement("button");
		duplicateBtn.textContent = "Duplicar";
		duplicateBtn.style.cssText = "background: #555; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer;";
		duplicateBtn.onclick = () => {
			const cloneId = `mode_${Date.now()}`;
			const clone: ExperienceModeProfile = JSON.parse(JSON.stringify(currentMode));
			clone.id = cloneId;
			clone.name = `${currentMode.name} (Copia)`;
			this.gameConfig.experienceModes.push(clone);
			this.selectedModeId = cloneId;
			this.sync();
			if (this.container) this.render(this.container);
		};

		// Delete button
		const deleteBtn = document.createElement("button");
		deleteBtn.textContent = "Eliminar";
		deleteBtn.style.cssText = "background: #8b0000; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer;";
		if (modesData.modes.length <= 1) {
			deleteBtn.disabled = true;
			deleteBtn.style.opacity = "0.5";
			deleteBtn.style.cursor = "not-allowed";
		} else {
			deleteBtn.onclick = () => {
				if (confirm(`¿Eliminar el modo "${currentMode.name}"?`)) {
					const idx = this.gameConfig.experienceModes.findIndex((m: any) => m.id === currentMode.id);
					if (idx !== -1) {
						this.gameConfig.experienceModes.splice(idx, 1);
						if (this.gameConfig.activeExperienceModeId === currentMode.id) {
							this.gameConfig.activeExperienceModeId = this.gameConfig.experienceModes[0].id;
						}
						this.selectedModeId = this.gameConfig.experienceModes[0].id;
						this.sync();
						if (this.container) this.render(this.container);
					}
				}
			};
		}

		bar.append(label, select, activeBtn, newBtn, duplicateBtn, deleteBtn);
		return bar;
	}

	private createBasicInfoSection(mode: ExperienceModeProfile): HTMLElement {
		const section = this.createSectionBox("Identificación del Modo");

		const row1 = document.createElement("div");
		row1.style.cssText = "display: flex; gap: 10px; align-items: center;";
		const nameLabel = document.createElement("label");
		nameLabel.textContent = "Nombre:";
		nameLabel.style.width = "70px";
		const nameInput = document.createElement("input");
		nameInput.type = "text";
		nameInput.value = mode.name;
		nameInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px; flex: 1;";
		nameInput.onchange = () => {
			mode.name = nameInput.value.trim() || "Modo Sin Nombre";
			this.sync();
			if (this.container) this.render(this.container);
		};
		row1.append(nameLabel, nameInput);

		const row2 = document.createElement("div");
		row2.style.cssText = "display: flex; gap: 10px; align-items: center;";
		const descLabel = document.createElement("label");
		descLabel.textContent = "Descripción:";
		descLabel.style.width = "70px";
		const descInput = document.createElement("input");
		descInput.type = "text";
		descInput.value = mode.description || "";
		descInput.placeholder = "Breve explicación de las reglas de este modo...";
		descInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px; flex: 1;";
		descInput.onchange = () => {
			mode.description = descInput.value.trim();
			this.sync();
		};
		row2.append(descLabel, descInput);

		section.append(row1, row2);
		return section;
	}

	private createCausesSection(mode: ExperienceModeProfile): HTMLElement {
		const section = this.createSectionBox("Causas de Muerte Habilitadas");

		const grid = document.createElement("div");
		grid.style.cssText = "display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px;";

		const causes: Array<{ key: "damage" | "fall" | "logic"; label: string; desc: string }> = [
			{ key: "damage", label: "Daño por Ataques / Armas", desc: "El jugador muere al llegar su vida a 0" },
			{ key: "fall", label: "Caída al Vacío", desc: "Muere si cae por debajo del límite de caída" },
			{ key: "logic", label: "Lógica / Trampas", desc: "Triggers y secuencias pueden provocar muerte" },
		];

		causes.forEach(({ key, label, desc }) => {
			const item = document.createElement("label");
			item.style.cssText = "display: flex; align-items: flex-start; gap: 8px; cursor: pointer; background: #22242c; padding: 8px; border-radius: 6px; border: 1px solid #333;";

			const cb = document.createElement("input");
			cb.type = "checkbox";
			cb.checked = mode.enabledCauses[key];
			cb.style.marginTop = "2px";
			cb.onchange = () => {
				mode.enabledCauses[key] = cb.checked;
				this.sync();
			};

			const textWrap = document.createElement("div");
			const title = document.createElement("div");
			title.textContent = label;
			title.style.fontWeight = "600";
			const subtitle = document.createElement("div");
			subtitle.textContent = desc;
			subtitle.style.fontSize = "11px";
			subtitle.style.color = "#888";

			textWrap.append(title, subtitle);
			item.append(cb, textWrap);
			grid.appendChild(item);
		});

		section.appendChild(grid);
		return section;
	}

	private createRespawnRulesSection(mode: ExperienceModeProfile): HTMLElement {
		const section = this.createSectionBox("Reglas de Reaparición y Vidas");

		const grid = document.createElement("div");
		grid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 14px;";

		// Policy
		const policyCol = document.createElement("div");
		policyCol.style.cssText = "display: flex; flex-direction: column; gap: 6px;";
		const policyLabel = document.createElement("label");
		policyLabel.textContent = "Política de Reaparición:";
		policyLabel.style.fontWeight = "bold";

		const policySelect = document.createElement("select");
		policySelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px;";
		const policies: Array<{ v: string; t: string }> = [
			{ v: "start", t: "Punto de Inicio (Spawn original)" },
			{ v: "checkpoint", t: "Último Punto de Control (Checkpoint)" },
			{ v: "spectator", t: "Modo Espectador (Sin reaparición)" },
			{ v: "none", t: "Sin Reaparición (Fin de partida)" },
		];
		policies.forEach((p) => {
			const opt = document.createElement("option");
			opt.value = p.v;
			opt.textContent = p.t;
			if (mode.respawnPolicy === p.v) opt.selected = true;
			policySelect.appendChild(opt);
		});
		policySelect.onchange = () => {
			mode.respawnPolicy = policySelect.value as any;
			this.sync();
		};
		policyCol.append(policyLabel, policySelect);

		// Lives (respawns)
		const livesCol = document.createElement("div");
		livesCol.style.cssText = "display: flex; flex-direction: column; gap: 6px;";
		const livesLabel = document.createElement("label");
		livesLabel.textContent = "Número de Vidas:";
		livesLabel.style.fontWeight = "bold";

		const livesRow = document.createElement("div");
		livesRow.style.cssText = "display: flex; gap: 8px; align-items: center;";

		const livesSelect = document.createElement("select");
		livesSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px; flex: 1;";
		const livesOpts = [
			{ v: "inherit", t: "Heredar del perfil del jugador" },
			{ v: "-1", t: "Infinitas" },
			{ v: "0", t: "Muerte Permanente (0 vidas extras)" },
			{ v: "1", t: "1 Vida Extra" },
			{ v: "3", t: "3 Vidas Extras" },
			{ v: "5", t: "5 Vidas Extras" },
			{ v: "custom", t: "Personalizado" },
		];

		const customLivesInput = document.createElement("input");
		customLivesInput.type = "number";
		customLivesInput.min = "0";
		const currentLivesVal = (typeof mode.respawns === "number") ? mode.respawns : 3;
		customLivesInput.value = String(currentLivesVal > 0 ? currentLivesVal : 10);
		customLivesInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px; width: 70px; display: none;";

		let isCustomLives = false;
		if (mode.respawns === null || mode.respawns === undefined) {
			livesSelect.value = "inherit";
		} else if (["-1", "0", "1", "3", "5"].includes(String(mode.respawns))) {
			livesSelect.value = String(mode.respawns);
		} else {
			livesSelect.value = "custom";
			isCustomLives = true;
			customLivesInput.style.display = "block";
		}

		livesOpts.forEach((lo) => {
			const opt = document.createElement("option");
			opt.value = lo.v;
			opt.textContent = lo.t;
			if (livesSelect.value === lo.v) opt.selected = true;
			livesSelect.appendChild(opt);
		});

		livesSelect.onchange = () => {
			if (livesSelect.value === "inherit") {
				customLivesInput.style.display = "none";
				mode.respawns = null;
			} else if (livesSelect.value === "custom") {
				customLivesInput.style.display = "block";
				mode.respawns = parseInt(customLivesInput.value, 10) || 10;
			} else {
				customLivesInput.style.display = "none";
				mode.respawns = parseInt(livesSelect.value, 10);
			}
			this.sync();
		};

		customLivesInput.onchange = () => {
			mode.respawns = Math.max(0, parseInt(customLivesInput.value, 10) || 0);
			this.sync();
		};

		livesRow.append(livesSelect, customLivesInput);
		livesCol.append(livesLabel, livesRow);

		// Delay
		const delayCol = document.createElement("div");
		delayCol.style.cssText = "display: flex; flex-direction: column; gap: 6px; grid-column: span 2;";
		const delayRow = document.createElement("div");
		delayRow.style.cssText = "display: flex; justify-content: space-between; align-items: center;";
		const delayLabel = document.createElement("label");
		delayLabel.textContent = "Demora de Reaparición:";
		delayLabel.style.fontWeight = "bold";

		const delayVal = document.createElement("span");
		const isDelayInherited = mode.respawnDelay === null || mode.respawnDelay === undefined;
		delayVal.textContent = isDelayInherited
			? "(Heredado del perfil del jugador)"
			: `${Number(mode.respawnDelay).toFixed(1)} segundos ${mode.respawnDelay === 0 ? "(Inmediata)" : ""}`;
		delayVal.style.color = "#3a86ff";
		delayRow.append(delayLabel, delayVal);

		const delayControlsRow = document.createElement("div");
		delayControlsRow.style.cssText = "display: flex; gap: 10px; align-items: center;";

		const delaySelect = document.createElement("select");
		delaySelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px; width: 220px;";
		const delayOpts = [
			{ v: "inherit", t: "Heredar del perfil del jugador" },
			{ v: "custom", t: "Personalizada por este modo" },
		];
		delayOpts.forEach((o) => {
			const opt = document.createElement("option");
			opt.value = o.v;
			opt.textContent = o.t;
			if ((isDelayInherited && o.v === "inherit") || (!isDelayInherited && o.v === "custom")) {
				opt.selected = true;
			}
			delaySelect.appendChild(opt);
		});

		const delaySlider = document.createElement("input");
		delaySlider.type = "range";
		delaySlider.min = "0";
		delaySlider.max = "10";
		delaySlider.step = "0.1";
		delaySlider.value = String(typeof mode.respawnDelay === "number" ? mode.respawnDelay : 2.0);
		delaySlider.style.cssText = `flex: 1; cursor: pointer; display: ${isDelayInherited ? "none" : "block"};`;

		delaySlider.oninput = () => {
			const v = parseFloat(delaySlider.value);
			mode.respawnDelay = v;
			delayVal.textContent = `${v.toFixed(1)} segundos ${v === 0 ? "(Inmediata)" : ""}`;
			this.sync();
		};

		delaySelect.onchange = () => {
			if (delaySelect.value === "inherit") {
				mode.respawnDelay = null;
				delaySlider.style.display = "none";
				delayVal.textContent = "(Heredado del perfil del jugador)";
			} else {
				const v = parseFloat(delaySlider.value) || 2.0;
				mode.respawnDelay = v;
				delaySlider.style.display = "block";
				delayVal.textContent = `${v.toFixed(1)} segundos ${v === 0 ? "(Inmediata)" : ""}`;
			}
			this.sync();
		};

		delayControlsRow.append(delaySelect, delaySlider);

		// Behavior & skip controls
		const delayExtraRow = document.createElement("div");
		delayExtraRow.style.cssText = "display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-top: 6px;";

		const behaviorLabel = document.createElement("label");
		behaviorLabel.style.cssText = "display: flex; gap: 6px; align-items: center; color: #ddd; font-size: 12px;";
		behaviorLabel.textContent = "Al llegar a cero:";
		const behaviorSelect = document.createElement("select");
		behaviorSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 4px 8px; border-radius: 4px; font-size: 12px;";
		[
			["auto", "Reaparecer automáticamente"],
			["button", "Habilitar botón de reaparición"],
		].forEach(([v, t]) => {
			const opt = document.createElement("option");
			opt.value = v;
			opt.textContent = t;
			if ((mode.respawnDelayBehavior || "auto") === v) opt.selected = true;
			behaviorSelect.appendChild(opt);
		});
		behaviorSelect.onchange = () => {
			mode.respawnDelayBehavior = behaviorSelect.value as any;
			this.sync();
		};
		behaviorLabel.appendChild(behaviorSelect);

		const skipLabel = document.createElement("label");
		skipLabel.style.cssText = "display: flex; gap: 6px; align-items: center; color: #ddd; font-size: 12px; cursor: pointer;";
		const skipCheckbox = document.createElement("input");
		skipCheckbox.type = "checkbox";
		skipCheckbox.checked = mode.allowSkipRespawnDelay === true;
		skipCheckbox.onchange = () => {
			mode.allowSkipRespawnDelay = skipCheckbox.checked;
			this.sync();
		};
		skipLabel.append(skipCheckbox, document.createTextNode("Permitir saltar la espera (reaparición anticipada)"));

		delayExtraRow.append(behaviorLabel, skipLabel);
		delayCol.append(delayRow, delayControlsRow, delayExtraRow);

		// Explode
		const explodeCol = document.createElement("div");
		explodeCol.style.cssText = "display: flex; flex-direction: column; gap: 6px; grid-column: span 2;";
		const explodeLabel = document.createElement("label");
		explodeLabel.textContent = "Explosión de Partes del Cuerpo:";
		explodeLabel.style.fontWeight = "bold";

		const explodeSelect = document.createElement("select");
		explodeSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px;";
		const explodeOpts = [
			{ v: "inherit", t: "Heredar del perfil del jugador" },
			{ v: "true", t: "Activado explícitamente (Siempre explotar partes)" },
			{ v: "false", t: "Desactivado explícitamente (No explotar partes)" },
		];

		const currentExplodeVal = mode.explodeOnDeath === true ? "true" : (mode.explodeOnDeath === false ? "false" : "inherit");
		explodeOpts.forEach((eo) => {
			const opt = document.createElement("option");
			opt.value = eo.v;
			opt.textContent = eo.t;
			if (eo.v === currentExplodeVal) opt.selected = true;
			explodeSelect.appendChild(opt);
		});

		explodeSelect.onchange = () => {
			if (explodeSelect.value === "inherit") {
				mode.explodeOnDeath = null;
			} else if (explodeSelect.value === "true") {
				mode.explodeOnDeath = true;
			} else {
				mode.explodeOnDeath = false;
			}
			this.sync();
		};

		explodeCol.append(explodeLabel, explodeSelect);

		grid.append(policyCol, livesCol, delayCol, explodeCol);
		section.appendChild(grid);

		const protection = mode.respawnProtection ||= {
			enabled: false,
			duration: 3,
		type: "invulnerability",
			shieldPoints: 50,
			damageMultiplier: 0.25,
			showVisual: true,
		};
		const protectionBox = document.createElement("div");
		protectionBox.style.cssText = "display:flex;flex-direction:column;gap:10px;margin-top:12px;padding:12px;background:#20242f;border:1px solid #353c4e;border-radius:8px;min-width:0;";
		const protectionTitle = document.createElement("strong");
		protectionTitle.textContent = "Protección después de reaparecer";
		protectionTitle.style.color = "#68d9ff";
		const protectionHint = document.createElement("small");
		protectionHint.textContent = "Es independiente del tiempo de espera previo. La protección se aplica al daño recibido después del respawn.";
		protectionHint.style.cssText = "color:#aeb6c8;line-height:1.4;";
		const protectionEnabled = document.createElement("label");
		protectionEnabled.style.cssText = "display:flex;gap:8px;align-items:center;color:#eee;";
		const protectionCheckbox = document.createElement("input");
		protectionCheckbox.type = "checkbox";
		protectionCheckbox.checked = protection.enabled === true;
		protectionCheckbox.onchange = () => { protection.enabled = protectionCheckbox.checked; this.sync(); };
		protectionEnabled.append(protectionCheckbox, document.createTextNode("Activar protección temporal"));

		const protectionFields = document.createElement("div");
		protectionFields.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:10px;min-width:0;";
		const protectionModeLabel = document.createElement("label");
		protectionModeLabel.style.cssText = "display:flex;flex-direction:column;gap:5px;color:#ddd;min-width:0;";
		protectionModeLabel.appendChild(document.createTextNode("Tipo de protección"));
		const protectionMode = document.createElement("select");
		protectionMode.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:7px;border-radius:5px;max-width:100%;";
		[
			["invulnerability", "Invulnerabilidad"],
			["shield", "Escudo que absorbe daño"],
			["damage_reduction", "Reducción de daño"],
		].forEach(([value, label]) => {
			const option = document.createElement("option");
			option.value = value;
			option.textContent = label;
			protectionMode.appendChild(option);
		});
		protectionMode.value = protection.type || "invulnerability";
		protectionModeLabel.appendChild(protectionMode);

		const durationLabel = document.createElement("label");
		durationLabel.style.cssText = "display:flex;flex-direction:column;gap:5px;color:#ddd;min-width:0;";
		durationLabel.appendChild(document.createTextNode("Duración de la protección (segundos)"));
		const durationInput = document.createElement("input");
		durationInput.type = "number";
		durationInput.min = "0";
		durationInput.max = "30";
		durationInput.step = "0.5";
		durationInput.value = String(protection.duration ?? 3);
		durationInput.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:7px;border-radius:5px;max-width:100%;box-sizing:border-box;";
		durationInput.onchange = () => {
			protection.duration = Math.min(30, Math.max(0, Number(durationInput.value) || 0));
			durationInput.value = String(protection.duration);
			this.sync();
		};
		durationLabel.appendChild(durationInput);

		const shieldLabel = document.createElement("label");
		shieldLabel.style.cssText = "display:flex;flex-direction:column;gap:5px;color:#ddd;min-width:0;";
		shieldLabel.appendChild(document.createTextNode("Puntos que absorbe el escudo"));
		const shieldInput = document.createElement("input");
		shieldInput.type = "number";
		shieldInput.min = "1";
		shieldInput.max = "10000";
		shieldInput.step = "5";
		shieldInput.value = String(protection.shieldPoints ?? 50);
		shieldInput.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:7px;border-radius:5px;max-width:100%;box-sizing:border-box;";
		shieldInput.onchange = () => {
			protection.shieldPoints = Math.min(10000, Math.max(1, Number(shieldInput.value) || 1));
			shieldInput.value = String(protection.shieldPoints);
			this.sync();
		};
		shieldLabel.appendChild(shieldInput);

		const reductionLabel = document.createElement("label");
		reductionLabel.style.cssText = "display:flex;flex-direction:column;gap:5px;color:#ddd;min-width:0;";
		const reductionTitle = document.createElement("span");
		const reductionInput = document.createElement("input");
		reductionInput.type = "range";
		reductionInput.min = "0";
		reductionInput.max = "100";
		reductionInput.step = "5";
		reductionInput.value = String(Math.round((protection.damageMultiplier ?? 0.25) * 100));
		reductionInput.oninput = () => {
			const receivedPercent = Number(reductionInput.value);
			reductionTitle.textContent = `Daño recibido durante la protección: ${receivedPercent}%`;
			protection.damageMultiplier = receivedPercent / 100;
			this.sync();
		};
		reductionTitle.textContent = `Daño recibido durante la protección: ${reductionInput.value}%`;
		reductionLabel.append(reductionTitle, reductionInput);

		const visualLabel = document.createElement("label");
		visualLabel.style.cssText = "display:flex;gap:8px;align-items:center;color:#ddd;";
		const visualCheckbox = document.createElement("input");
		visualCheckbox.type = "checkbox";
		visualCheckbox.checked = protection.showVisual !== false;
		visualCheckbox.onchange = () => { protection.showVisual = visualCheckbox.checked; this.sync(); };
		visualLabel.append(visualCheckbox, document.createTextNode("Mostrar barrera visual mientras dure"));

		const cancelAttackLabel = document.createElement("label");
		cancelAttackLabel.style.cssText = "display:flex;gap:8px;align-items:center;color:#ddd;";
		const cancelAttackCheckbox = document.createElement("input");
		cancelAttackCheckbox.type = "checkbox";
		cancelAttackCheckbox.checked = protection.cancelOnAttack === true;
		cancelAttackCheckbox.onchange = () => { protection.cancelOnAttack = cancelAttackCheckbox.checked; this.sync(); };
		cancelAttackLabel.append(cancelAttackCheckbox, document.createTextNode("Cancelar protección al disparar/atacar"));

		const updateProtectionFields = () => {
			const active = protection.enabled === true;
			protectionFields.style.opacity = active ? "1" : "0.5";
			protectionMode.disabled = !active;
			durationInput.disabled = !active;
			visualCheckbox.disabled = !active;
			cancelAttackCheckbox.disabled = !active;
			shieldLabel.style.display = active && protectionMode.value === "shield" ? "flex" : "none";
			reductionLabel.style.display = active && protectionMode.value === "damage_reduction" ? "flex" : "none";
		};
		protectionCheckbox.addEventListener("change", updateProtectionFields);
		protectionMode.onchange = () => {
			protection.type = protectionMode.value as "invulnerability" | "shield" | "damage_reduction";
			updateProtectionFields();
			this.sync();
		};
		protectionFields.append(protectionModeLabel, durationLabel, shieldLabel, reductionLabel, visualLabel, cancelAttackLabel);
		updateProtectionFields();

		const protectionNotice = document.createElement("div");
		protectionNotice.style.cssText = "font-size: 11px; color: #8899aa; background: #181c25; padding: 6px 10px; border-radius: 4px; border-left: 3px solid #68d9ff; line-height: 1.4;";
		protectionNotice.textContent = "🛡️ La protección se activa únicamente al revivir en el mundo y cubre daños de proyectiles, trampas y vehículos. Las caídas al abismo fuera del mapa eliminan inmediatamente.";

		protectionBox.append(protectionTitle, protectionHint, protectionEnabled, protectionFields, protectionNotice);
		section.appendChild(protectionBox);
		return section;
	}

	private createRoleAndSpectatorSection(data: ExperienceModesData, mode: ExperienceModeProfile): HTMLElement {
		const section = this.createSectionBox("Reglas por rol y modo observador");
		mode.roleModeAssignments ||= {};
		mode.spectator ||= { enabled: true, allowFollow: true, allowedRoleIds: [], quality: "balanced" };
		const roles: any[] = this.game?.playerConfigManager?.profiles || [];
		const intro = document.createElement("p");
		intro.textContent = "Asigna a cada rol otro perfil de muerte; los roles sin asignación usan este modo. El perfil elegido incluye sus propias vidas, reaparición y pantalla.";
		intro.style.cssText = "margin:0 0 10px;color:#aaa;font-size:11px;";
		section.appendChild(intro);

		if (!roles.length) {
			const empty = document.createElement("div");
			empty.textContent = "Todavía no hay roles/perfiles de jugador definidos.";
			empty.style.color = "#888";
			section.appendChild(empty);
		} else {
			roles.forEach((role) => {
				const row = document.createElement("div");
			row.style.cssText = "display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:6px 0;min-width:0;";
				const label = document.createElement("label");
				label.textContent = role.name || role.id;
			label.style.cssText = "flex:1 1 120px;color:#ddd;min-width:0;";
				const select = document.createElement("select");
			select.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:6px;border-radius:4px;flex:1 1 170px;min-width:min(170px, 100%);max-width:100%;";
				const inherit = document.createElement("option");
				inherit.value = "";
				inherit.textContent = "Usar modo seleccionado";
				select.appendChild(inherit);
				data.modes.filter((candidate) => candidate.id !== mode.id).forEach((candidate) => {
					const option = document.createElement("option");
					option.value = candidate.id;
					option.textContent = candidate.name;
					select.appendChild(option);
				});
				select.value = mode.roleModeAssignments[role.id] || "";
				select.onchange = () => {
					if (select.value) mode.roleModeAssignments![role.id] = select.value;
					else delete mode.roleModeAssignments![role.id];
					this.sync();
				};
				row.append(label, select);
				section.appendChild(row);
			});
		}

		const options = document.createElement("div");
		options.style.cssText = "display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:12px;padding-top:10px;border-top:1px solid #383b45;";
		const enabledLabel = this.createInlineCheckbox("Permitir modo observador", mode.spectator.enabled !== false, (value) => { mode.spectator!.enabled = value; this.sync(); });
		const followLabel = this.createInlineCheckbox("Seguir jugadores", mode.spectator.allowFollow !== false, (value) => { mode.spectator!.allowFollow = value; this.sync(); });

		const perspectiveSelect = document.createElement("select");
		perspectiveSelect.title = "Perspectiva del observador";
		perspectiveSelect.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:6px;border-radius:4px;";
		[
			["third_person", "Tercera persona"],
			["first_person", "Primera persona"],
			["switchable", "Alternable (V: 1ª/3ª)"],
		].forEach(([value, label]) => {
			const option = document.createElement("option");
			option.value = value;
			option.textContent = label;
			perspectiveSelect.appendChild(option);
		});
		perspectiveSelect.value = mode.spectator.perspective || "third_person";
		perspectiveSelect.onchange = () => {
			mode.spectator!.perspective = perspectiveSelect.value as any;
			this.sync();
		};

		const quality = document.createElement("select");
		quality.title = "Rendimiento del modo observador";
		quality.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:6px;border-radius:4px;";
		[["full", "Calidad completa"], ["balanced", "Equilibrado"], ["low", "Máximo rendimiento"]].forEach(([value, label]) => {
			const option = document.createElement("option"); option.value = value; option.textContent = label; quality.appendChild(option);
		});
		quality.value = mode.spectator.quality || "balanced";
		quality.onchange = () => { mode.spectator!.quality = quality.value as "full" | "balanced" | "low"; this.sync(); };

		const transitionSelect = document.createElement("select");
		transitionSelect.title = "Transición de cámara al cambiar objetivo";
		transitionSelect.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:6px;border-radius:4px;";
		[
			["smooth", "Cámara suave (500ms)"],
			["cinematic", "Cámara cinemática (850ms)"],
			["instant", "Cámara instantánea"],
		].forEach(([value, label]) => {
			const option = document.createElement("option");
			option.value = value;
			option.textContent = label;
			transitionSelect.appendChild(option);
		});
		transitionSelect.value = mode.spectator.transition?.style || "smooth";
		transitionSelect.onchange = () => {
			mode.spectator!.transition ||= {};
			mode.spectator!.transition.style = transitionSelect.value as any;
			mode.spectator!.transition.enabled = transitionSelect.value !== "instant";
			this.sync();
		};

		options.append(enabledLabel, followLabel, perspectiveSelect, quality, transitionSelect);
		section.appendChild(options);
		if (roles.length) {
			const filterTitle = document.createElement("div");
			filterTitle.textContent = "Roles que se pueden observar (vacío = todos):";
			filterTitle.style.cssText = "margin-top:10px;color:#bbb;font-weight:600;";
			section.appendChild(filterTitle);
			const roleFilters = document.createElement("div");
			roleFilters.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;";
			roles.forEach((role) => {
				const allowed = mode.spectator!.allowedRoleIds || [];
				roleFilters.appendChild(this.createInlineCheckbox(role.name || role.id, allowed.includes(role.id), (checked) => {
					const next = new Set(mode.spectator!.allowedRoleIds || []);
					if (checked) next.add(role.id); else next.delete(role.id);
					mode.spectator!.allowedRoleIds = Array.from(next);
					this.sync();
				}));
			});
			section.appendChild(roleFilters);
		}
		const hint = document.createElement("small");
		hint.textContent = "En equilibrado y máximo rendimiento se omiten animaciones detalladas de jugadores lejanos; la interpolación y el jugador observado se mantienen.";
		hint.style.cssText = "display:block;margin-top:8px;color:#888;";
		section.appendChild(hint);
		return section;
	}

	private createInlineCheckbox(text: string, checked: boolean, onChange: (value: boolean) => void): HTMLLabelElement {
		const label = document.createElement("label");
		label.style.cssText = "display:flex;gap:6px;align-items:center;color:#ddd;cursor:pointer;";
		const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = checked;
		checkbox.onchange = () => onChange(checkbox.checked);
		label.append(checkbox, document.createTextNode(text));
		return label;
	}

	private createDeathScreenSection(mode: ExperienceModeProfile, modesData: ExperienceModesData): HTMLElement {
		const section = this.createSectionBox("Pantalla de muerte");
		const screen = mode.deathScreen;
		const templateHeading = document.createElement("strong");
		templateHeading.textContent = "1. Elige una plantilla";
		section.appendChild(templateHeading);
		const templateHint = document.createElement("small");
		templateHint.textContent = "Una base lista para jugar. Puedes cambiar cada elemento después.";
		section.appendChild(templateHint);
		const templateGrid = document.createElement("div");
		templateGrid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;";
		const templates = [
			{ id: "classic", name: "Cinemática VIPER", accent: "#00d2ff", description: "Mundo visible y jerarquía amplia" },
			{ id: "tactical", name: "Táctica", accent: "#ff4d5b", description: "Datos de combate y claridad" },
			{ id: "minimal", name: "Minimal", accent: "#ffffff", description: "Impacto directo y limpio" },
			{ id: "arcade", name: "Arcade", accent: "#ffc857", description: "Energía y color" },
			{ id: "racing", name: "Velocidad", accent: "#20d6ff", description: "Ritmo de competición" },
			{ id: "ultima-luz", name: "Última luz", accent: "#d9ad76", description: "Cinemática cálida y pausada" },
			{ id: "protocolo-fractura", name: "Protocolo fractura", accent: "#6ceaff", description: "Geometría y cubos 3D" },
			{ id: "orbita-impacto", name: "Órbita de impacto", accent: "#8ddaff", description: "Movimiento circular sobre el mundo" },
			{ id: "punto-final", name: "Punto final", accent: "#f4e8ce", description: "Editorial y tipografía cinética" },
			{ id: "eclipse-orbital", name: "Eclipse · Órbita", accent: "#f4be8d", description: "Círculo profundo y formación cálida" },
			{ id: "eclipse-tunnel", name: "Eclipse · Túnel", accent: "#78e9f7", description: "Perspectiva frontal y avance continuo" },
			{ id: "eclipse-dispersion", name: "Eclipse · Dispersión", accent: "#d86f61", description: "Fragmentos cercanos y lejanos" },
			{ id: "colapso-orbital", name: "Eclipse · Colapso orbital", accent: "#f5d3a7", description: "Forma, gira, colapsa y estalla" },
			{ id: "tunel-cinetico", name: "Eclipse · Túnel cinético", accent: "#8be7fb", description: "Viaje repetido por la profundidad" },
			{ id: "reconstruccion", name: "Eclipse · Reconstrucción", accent: "#a7efe2", description: "Fragmentos que se unen y desintegran" },
		] as const;
		templates.forEach((template) => {
			const button = document.createElement("button");
			button.type = "button";
			button.style.cssText = `min-height:92px;text-align:left;padding:12px;border-radius:8px;cursor:pointer;color:#fff;background:linear-gradient(145deg,${template.accent}2b,#0b0e17 62%);border:1px solid ${template.accent}66;display:flex;flex-direction:column;gap:5px;`;
			const name = document.createElement("strong"); name.textContent = template.name;
			const description = document.createElement("small"); description.textContent = template.description;
			button.append(name, description);
			button.setAttribute("aria-label", `Aplicar plantilla ${template.name}`);
			button.onclick = () => {
				const preset = MOTION_DEATH_TEMPLATES[template.id];
				if (preset) {
					const checked = validateMotionJson(preset);
					if (!checked.composition) return;
					const motion = structuredClone(checked.composition);
					screen.accentColor = template.accent;
					screen.motion = motion;
					screen.customCss = motion.css || "";
					screen.version = 2;
					screen.elements = motion.layers.map((layer) => ({
						id: layer.id, name: layer.id, type: layer.type, x: layer.x ?? 50, y: layer.y ?? 50,
						width: layer.width ?? 40, height: layer.height ?? 10, visible: true,
						content: layer.content || "", action: layer.action, style: layer.style || {},
						keyframes: motion.timeline.filter((track) => track.target === layer.id).flatMap((track) => [
							{ time: resolveTrackStart(track, motion.labels), ...Object.fromEntries(Object.entries(track.properties).map(([key, pair]) => [key, pair[0]])) },
							{ time: resolveTrackStart(track, motion.labels) + track.duration, ...Object.fromEntries(Object.entries(track.properties).map(([key, pair]) => [key, pair[1]])) },
						]),
					})) as DeathScreenElement[];
					const title = screen.elements.find((element) => element.type === "title");
					if (title) screen.title = title.content;
					const background = StudioBackgroundManager.PRESETS.find((item) => item.id === motion.backgroundPreset);
					if (background) {
						screen.backgroundImage = "";
						screen.background = normalizeDeathScreenBackground({ ...background.config, imageUrl: "" }, screen.backgroundColor);
					}
				} else {
					screen.motion = undefined;
					screen.customCss = "";
					screen.backgroundImage = "";
					screen.background = normalizeDeathScreenBackground({ type: "color", color: screen.backgroundColor, imageUrl: "", animation: { enabled: false, type: "none" } }, screen.backgroundColor);
					screen.elements = createDefaultDeathScreenElements(template.id as Parameters<typeof createDefaultDeathScreenElements>[0], screen.accentColor, screen.backgroundColor, screen.title, screen.message);
				}
				const actions = screen.elements.filter((element) => element.type === "action_button");
				if (!preset) actions.forEach((element) => {
					const existing = screen.buttons.find((button) => button.action === element.action);
					if (existing) { element.content = existing.label; element.isPrimary = existing.isPrimary; }
				});
				screen.buttons = actions.map((element) => ({ id: element.id, label: element.content || "Aceptar", action: element.action || "respawn", isPrimary: Boolean(element.isPrimary) }));
				this.sync();
				this.visualEditor?.setMode(mode);
				if (this.container) this.render(this.container);
			};
			templateGrid.appendChild(button);
		});
		section.appendChild(templateGrid);

		// Enabled toggle
		const toggleRow = document.createElement("label");
		toggleRow.style.cssText = "display: flex; align-items: center; gap: 8px; cursor: pointer; margin-bottom: 8px;";
		const enableCb = document.createElement("input");
		enableCb.type = "checkbox";
		enableCb.checked = screen.enabled !== false;
		enableCb.onchange = () => {
			screen.enabled = enableCb.checked;
			this.sync();
			if (this.container) this.render(this.container);
		};
		const toggleText = document.createElement("span");
		toggleText.textContent = "Activar pantalla de muerte para este modo";
		toggleText.style.fontWeight = "bold";
		toggleRow.append(enableCb, toggleText);
		section.appendChild(toggleRow);

		if (!screen.enabled) {
			const disabledNotice = document.createElement("div");
			disabledNotice.textContent = "La pantalla de muerte está desactivada. El jugador reaparecerá directamente según la política.";
			disabledNotice.style.cssText = "color: #888; font-style: italic;";
			section.appendChild(disabledNotice);
			return section;
		}

		// Header for Visual Designer
		const advancedPanel = document.createElement("div");
		advancedPanel.style.cssText = "display:flex;flex-direction:column;min-width:0;width:100%;";
		const visualHeader = document.createElement("div");
		visualHeader.style.cssText = "display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; align-items: center; margin: 4px 0 10px; min-width: 0;";
		const visualTitle = document.createElement("strong");
		visualTitle.innerHTML = `<span style="color:#00d2ff; font-weight:700;">VIPER STUDIO PREMIUM</span> <span style="font-size:10px; color:#888;">(Editor Visual)</span>`;
		visualTitle.style.color = "#00d2ff";

		const btnGroup = document.createElement("div");
		btnGroup.style.cssText = "display: flex; gap: 6px; align-items: center;";

		const expandStudioBtn = document.createElement("button");
		expandStudioBtn.type = "button";
		expandStudioBtn.innerHTML = `${renderStudioIcon("maximize", 12, "#00d2ff")} <span>Expandir Studio</span>`;
		expandStudioBtn.title = "Abrir el espacio de trabajo profesional a pantalla completa";
		expandStudioBtn.style.cssText = "background: #00d2ff1a; border: 1px solid #00d2ff66; color: #00d2ff; font-weight: bold; font-size: 11px; padding: 4px 10px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; gap: 5px;";
		expandStudioBtn.onclick = () => {
			if (this.visualEditor) {
				this.visualEditor.expandStudio();
			} else {
				this.showVisualEditor = true;
				if (this.container) this.render(this.container);
				setTimeout(() => {
					this.visualEditor?.expandStudio();
				}, 150);
			}
		};

		const toggleVisualBtn = document.createElement("button");
		toggleVisualBtn.type = "button";
		toggleVisualBtn.innerHTML = `${renderStudioIcon("layout", 12)} <span>${this.showVisualEditor ? "Ocultar Diseñador" : "Mostrar Diseñador"}</span>`;
		toggleVisualBtn.style.cssText = "background: #232734; border: 1px solid #3d445c; color: #eee; font-size: 11px; padding: 4px 10px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; gap: 5px;";
		toggleVisualBtn.onclick = () => {
			this.showVisualEditor = !this.showVisualEditor;
			if (this.container) this.render(this.container);
		};
		btnGroup.append(expandStudioBtn, toggleVisualBtn);
		visualHeader.append(visualTitle, btnGroup);
		// The full designer is appended after quick choices and sequence settings.

		if (this.showVisualEditor) {
			const editorContainer = document.createElement("div");
			editorContainer.style.cssText = "margin-bottom: 12px; width: 100%; max-width: 100%; min-width: 0;";
			editorContainer.textContent = "Cargando editor visual…";
			advancedPanel.appendChild(editorContainer);
			// Load the designer only when the creator opens this section, keeping it out of the initial editor bundle.
			import("./DeathScreenEditor").then(({ DeathScreenEditor: Editor }) => {
				if (!editorContainer.isConnected) return;
				const editor = new Editor({
					mode,
					initialSavedVersion: this.game?.activePlatformMap?.version ?? null,
					initiallyModified: this.hasUnsavedChanges,
					onPersist: async () => {
						const revision = this.editRevision;
						this.sync(false);
						const activeMap = this.game?.activePlatformMap;
						if (!activeMap?.id) {
							throw new Error("No hay un mapa persistido abierto. Abre un mapa desde Biblioteca o usa Construcción > Guardar Mapa (Descargar).");
						}
						if (typeof this.game?.saveMap !== "function") {
							throw new Error("No se pudo preparar el documento del mapa.");
						}
						const savedMap = await savePlatformMapForRoom(activeMap.id, this.game.saveMap());
						const version = savedMap?.currentVersion?.version;
						if (!savedMap?.currentVersionId || typeof version !== "number") {
							throw new Error("La plataforma no confirmó una nueva versión del mapa.");
						}
						if (this.game?.activePlatformMap?.id !== activeMap.id) {
							throw new Error("El mapa activo cambió durante el guardado. Vuelve a abrir Death Studio desde el mapa actual.");
						}
						this.game.activePlatformMap = savedMap;
						const hasPendingChanges = this.editRevision !== revision;
						if (!hasPendingChanges) this.hasUnsavedChanges = false;
						return { version, hasPendingChanges };
					},
					onSync: () => {
						// Synchronize primary title and action buttons
						const titleElem = mode.deathScreen.elements?.find((e) => e.type === "title");
						if (titleElem && titleElem.content) mode.deathScreen.title = titleElem.content;
						const btnElems = mode.deathScreen.elements?.filter((e) => e.type === "action_button") || [];
						if (btnElems.length > 0) {
							mode.deathScreen.buttons = btnElems.map((b, idx) => ({
								id: b.id || `btn_${idx}`,
								label: b.content || "Aceptar",
								action: b.action || "respawn",
								isPrimary: b.isPrimary,
							}));
						}
						this.sync();
						const quickBg = this.container?.querySelector<HTMLSelectElement>('select[data-death-background]');
						if (quickBg && mode.deathScreen.background?.animation?.type === "voxel_cubes") quickBg.value = "voxel_cubes";
						const quickTitleInput = this.container?.querySelector<HTMLInputElement>('input[data-death-title]');
						if (quickTitleInput) quickTitleInput.value = mode.deathScreen.title;
					},
					onPreviewFullscreen: (previewState) => {
						if (this.game?.deathManager?.deathScreen) this.game.deathManager.deathScreen.showPreview(mode, previewState);
					},
					onTestExperience: (testMode, done) => {
						const dm = this.game?.deathManager;
						if (typeof dm?.previewExperience === "function") dm.previewExperience(testMode, done);
						else done();
					},
					onTemplatePreview: (previewMode) => {
						if (this.game?.deathManager?.deathScreen) this.game.deathManager.deathScreen.showPreview(previewMode, this.previewState);
					},
				});
				this.visualEditor = editor;
				editor.render(editorContainer);
			}).catch((error) => {
				console.error("No se pudo cargar el editor visual de muerte:", error);
				if (editorContainer.isConnected) editorContainer.textContent = "No se pudo cargar el editor visual. Vuelve a abrir esta sección.";
			});
		}

		// Quick basic fields
		const quickTitle = document.createElement("div");
		quickTitle.textContent = "2. Personalización rápida";
		quickTitle.style.cssText = "font-size: 11px; color: #888; font-weight: 600; margin-top: 6px;";
		section.appendChild(quickTitle);

		const formGrid = document.createElement("div");
		formGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 12px;";

		// Title
		const titleCol = document.createElement("div");
		titleCol.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
		titleCol.innerHTML = "<label style='font-weight:600;'>Título Principal</label>";
		const titleInput = document.createElement("input");
		titleInput.type = "text";
		titleInput.value = screen.title || "HAS MUERTO";
		titleInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px;";
		titleInput.dataset.deathTitle = "";
		titleInput.onchange = () => {
			screen.title = titleInput.value.trim() || "HAS MUERTO";
			const titleElem = screen.elements?.find((e) => e.type === "title");
			if (titleElem) titleElem.content = screen.title;
			this.sync();
			if (this.visualEditor) this.visualEditor.setMode(mode);
		};
		titleCol.appendChild(titleInput);

		// Message
		const msgCol = document.createElement("div");
		msgCol.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
		msgCol.innerHTML = "<label style='font-weight:600;'>Mensaje / Subtítulo</label>";
		const msgInput = document.createElement("input");
		msgInput.type = "text";
		msgInput.value = screen.message || "";
		msgInput.placeholder = "ej. Fuera de pista, inténtalo de nuevo...";
		msgInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px;";
		msgInput.onchange = () => {
			screen.message = msgInput.value.trim();
			const subElem = screen.elements?.find((e) => e.type === "subtitle");
			if (subElem) subElem.content = screen.message;
			this.sync();
			if (this.visualEditor) this.visualEditor.setMode(mode);
		};
		msgCol.appendChild(msgInput);

		// Accent Color
		const colorCol1 = document.createElement("div");
		colorCol1.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
		colorCol1.innerHTML = "<label style='font-weight:600;'>Color de Acento</label>";
		const accentInput = document.createElement("input");
		accentInput.type = "color";
		accentInput.value = screen.accentColor || "#ff3b47";
		accentInput.style.cssText = "width: 100%; height: 34px; background: none; border: 1px solid #555; border-radius: 4px; cursor: pointer;";
		accentInput.onchange = () => {
			const previousAccent = screen.accentColor;
			screen.accentColor = accentInput.value;
			if (screen.motion && previousAccent) {
				for (const element of screen.elements || []) {
					for (const key of ["color", "backgroundColor", "borderColor"] as const) {
						const value = element.style?.[key];
						if (typeof value === "string" && value.toLowerCase().startsWith(previousAccent.toLowerCase())) {
							element.style[key] = accentInput.value + value.slice(previousAccent.length);
						}
					}
				}
				const motion = screen.motion as MotionComposition;
				motion.css = (motion.css || "").replaceAll(previousAccent, accentInput.value);
				screen.customCss = motion.css;
				if (motion.backgroundScene) {
					const colors = motion.backgroundScene.colors;
					const index = colors.findIndex((color) => color.toLowerCase() === previousAccent.toLowerCase());
					colors[index >= 0 ? index : 0] = accentInput.value;
				}
			}
			this.sync();
			if (this.visualEditor) this.visualEditor.setMode(mode);
		};
		colorCol1.appendChild(accentInput);

		// Background preset picker
		const bgCol = document.createElement("div");
		bgCol.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
		bgCol.innerHTML = "<label style='font-weight:600;'>Estilo de Fondo</label>";
		const bgSelect = document.createElement("select");
		bgSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px;";
		bgSelect.dataset.deathBackground = "";
		const bgOptions = [
			{ v: "voxel_cubes", t: "Cubos 3D VIPER (animado)" },
			{ v: "rgba(13, 15, 23, 0.92)", t: "Negro Obsidiana (Estándar)" },
			{ v: "rgba(35, 10, 15, 0.94)", t: "Rojo Carmesí (Dramático)" },
			{ v: "rgba(10, 24, 38, 0.92)", t: "Azul Cibernético (Sci-Fi)" },
			{ v: "rgba(18, 14, 28, 0.94)", t: "Púrpura Neón" },
			{ v: "rgba(5, 5, 5, 0.96)", t: "Negro Total" },
		];
		bgOptions.forEach((bo) => {
			const opt = document.createElement("option");
			opt.value = bo.v;
			opt.textContent = bo.t;
			if (bo.v === "voxel_cubes" ? screen.background?.animation?.type === "voxel_cubes" && screen.background.animation.enabled : screen.background?.animation?.type !== "voxel_cubes" && screen.backgroundColor === bo.v) opt.selected = true;
			bgSelect.appendChild(opt);
		});
		bgSelect.onchange = () => {
			if (screen.motion) (screen.motion as MotionComposition).backgroundPreset = bgSelect.value === "voxel_cubes" ? "bg_voxel_cubes" : undefined;
			if (bgSelect.value === "voxel_cubes") {
				screen.backgroundImage = "";
				screen.background = normalizeDeathScreenBackground({ ...screen.background, type: "animated", color: "#090b16", imageUrl: "", gradient: "radial-gradient(circle at 70% 50%, rgba(22, 30, 54, .6), #080b15 85%)", overlayOpacity: 0.48, backdropBlur: 0, animation: { enabled: true, type: "voxel_cubes" } }, screen.backgroundColor);
			} else {
				screen.backgroundColor = bgSelect.value;
				screen.backgroundImage = "";
				screen.background = normalizeDeathScreenBackground({ ...screen.background, type: "color", color: bgSelect.value, imageUrl: "", gradient: undefined, animation: { enabled: false, type: "none" } }, bgSelect.value);
			}
			this.sync();
			if (this.visualEditor) this.visualEditor.setMode(mode);
		};
		bgCol.appendChild(bgSelect);

		// Background Image URL quick field
		const bgImgCol = document.createElement("div");
		bgImgCol.style.cssText = "display: flex; flex-direction: column; gap: 4px; grid-column: span 2;";
		bgImgCol.innerHTML = "<label style='font-weight:600;'>Imagen de Fondo (URL o Ruta)</label>";
		const bgImgInput = document.createElement("input");
		bgImgInput.type = "text";
		bgImgInput.placeholder = "https://... o assets/... (opcional)";
		bgImgInput.value = screen.backgroundImage || "";
		bgImgInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px;";
		bgImgInput.onchange = () => {
			screen.backgroundImage = sanitizeImageUrl(bgImgInput.value) || "";
			screen.background = normalizeDeathScreenBackground({ ...screen.background, type: screen.backgroundImage ? "image" : "gradient", imageUrl: screen.backgroundImage || undefined, animation: { enabled: false, type: "none" } }, screen.backgroundColor, screen.backgroundImage);
			this.sync();
			if (this.visualEditor) this.visualEditor.setMode(mode);
		};
		bgImgCol.appendChild(bgImgInput);

		formGrid.append(titleCol, msgCol, colorCol1, bgCol, bgImgCol);
		if (screen.motion && (screen.motion as MotionComposition).backgroundPreset === "bg_voxel_cubes") {
			const motion = screen.motion as MotionComposition;
			const scene = motion.backgroundScene || (motion.backgroundScene = structuredClone(CUBE_DEFAULTS));
			const quickScene = document.createElement("div");
			quickScene.style.cssText = "grid-column:span 2;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;padding:10px;border:1px solid #444;border-radius:6px;";
			const fields: Array<[string, keyof typeof scene, number, number, number]> = [
				["Intensidad","intensity",0,1,.05],["Velocidad","speed",0,3,.1],["Profundidad","depth",0,1200,25],["Dispersión","spread",.1,2.5,.1],["Brillo","glow",0,1,.05],
			];
			for (const [label,key,min,max,step] of fields) {
				const wrap=document.createElement("label"); wrap.style.cssText="display:flex;flex-direction:column;gap:4px;font-size:11px"; wrap.textContent=label;
				const range=document.createElement("input");range.type="range";range.min=String(min);range.max=String(max);range.step=String(step);range.value=String(scene[key]);
				range.oninput=()=>{(scene as unknown as Record<string,unknown>)[key]=Number(range.value);this.sync();};
				wrap.appendChild(range);quickScene.appendChild(wrap);
			}
			const layoutWrap=document.createElement("label");layoutWrap.textContent="Estilo";layoutWrap.style.cssText="grid-column:span 5;display:flex;align-items:center;gap:10px;font-size:11px";
			const layoutSelect=document.createElement("select");
			for(const [value,label] of [["orbital","Órbita"],["tunnel","Túnel"],["scatter","Dispersión"]]){const option=document.createElement("option");option.value=value;option.textContent=label;layoutSelect.appendChild(option);}
			layoutSelect.value=scene.layout;layoutSelect.onchange=()=>{scene.layout=layoutSelect.value as typeof scene.layout;this.sync();};layoutWrap.appendChild(layoutSelect);quickScene.appendChild(layoutWrap);
			formGrid.appendChild(quickScene);
		}
		section.appendChild(formGrid);

		// Buttons configuration section
		const btnHeader = document.createElement("div");
		btnHeader.style.cssText = "display: flex; justify-content: space-between; align-items: center; margin-top: 14px;";
		const btnTitle = document.createElement("strong");
		btnTitle.textContent = "Botones de Acción en Pantalla";
		const addBtn = document.createElement("button");
		addBtn.type = "button";
		addBtn.textContent = "+ Añadir Botón";
		addBtn.style.cssText = "background: #2a9d8f; color: white; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer; font-size: 12px;";
		addBtn.onclick = () => {
			if (screen.buttons.length >= 3) {
				alert("Máximo 3 botones permitidos");
				return;
			}
				const newButton = {
				id: `btn_${Date.now()}`,
				label: "Nuevo Botón",
					action: "respawn" as DeathActionButtonType,
				isPrimary: false,
				};
				screen.buttons.push(newButton);
				screen.elements ||= [];
				screen.elements.push({ id: newButton.id, name: newButton.label, type: "action_button", x: 50, y: 78, width: 18, height: 7, anchor: "center", zIndex: 20, visible: true, content: newButton.label, action: newButton.action, isPrimary: false, style: { backgroundColor: "rgba(255,255,255,0.16)", color: "#fff", textAlign: "center", fontSize: 16, borderRadius: 6 } });
			this.sync();
			if (this.container) this.render(this.container);
		};
		btnHeader.append(btnTitle, addBtn);
		section.appendChild(btnHeader);

		const btnList = document.createElement("div");
		btnList.style.cssText = "display: flex; flex-direction: column; gap: 8px; margin-top: 8px;";

		screen.buttons.forEach((b: DeathScreenActionButton, bIdx: number) => {
			const bRow = document.createElement("div");
			bRow.style.cssText = "display: flex; gap: 8px; align-items: center; background: #22242c; padding: 6px 10px; border-radius: 4px; border: 1px solid #333;";

			// Label input
			const lInput = document.createElement("input");
			lInput.type = "text";
			lInput.value = b.label;
			lInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 4px 6px; border-radius: 4px; width: 120px;";
			lInput.onchange = () => {
				b.label = lInput.value.trim() || "Aceptar";
				const element = screen.elements?.find((item) => item.id === b.id) || screen.elements?.filter((item) => item.type === "action_button")[bIdx];
				if (element) element.content = b.label;
				this.sync();
				this.visualEditor?.setMode(mode);
			};

			// Action select
			const aSelect = document.createElement("select");
			aSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 4px 6px; border-radius: 4px; flex: 1;";
			const actions: Array<{ v: DeathActionButtonType; t: string }> = [
				{ v: "respawn", t: "Acción: Reaparecer" },
				{ v: "spectate", t: "Acción: Observar (Espectador)" },
				{ v: "restart", t: "Acción: Reiniciar Partida" },
				{ v: "lobby", t: "Acción: Volver al Lobby" },
				{ v: "spectate_killer", t: "Acción: Observar al Asesino" },
				{ v: "switch_loadout", t: "Acción: Cambiar Equipamiento (señal)" },
				{ v: "report", t: "Acción: Reportar (señal)" },
			];
			actions.forEach((act) => {
				const opt = document.createElement("option");
				opt.value = act.v;
				opt.textContent = act.t;
				if (b.action === act.v) opt.selected = true;
				aSelect.appendChild(opt);
			});
			aSelect.onchange = () => {
				b.action = aSelect.value as DeathActionButtonType;
				const element = screen.elements?.find((item) => item.id === b.id) || screen.elements?.filter((item) => item.type === "action_button")[bIdx];
				if (element) element.action = b.action;
				this.sync();
				this.visualEditor?.setMode(mode);
			};

			// Is primary checkbox
			const pLabel = document.createElement("label");
			pLabel.style.cssText = "display: flex; align-items: center; gap: 4px; font-size: 11px; cursor: pointer;";
			const pCb = document.createElement("input");
			pCb.type = "checkbox";
			pCb.checked = Boolean(b.isPrimary);
			pCb.onchange = () => {
				screen.buttons.forEach((other) => (other.isPrimary = false));
				screen.elements?.filter((item) => item.type === "action_button").forEach((item) => (item.isPrimary = false));
				b.isPrimary = pCb.checked;
				const element = screen.elements?.find((item) => item.id === b.id) || screen.elements?.filter((item) => item.type === "action_button")[bIdx];
				if (element) element.isPrimary = b.isPrimary;
				this.sync();
				if (this.container) this.render(this.container);
			};
			pLabel.append(pCb, document.createTextNode("Primario"));

			// Delete button
			const delBtn = document.createElement("button");
			delBtn.type = "button";
			delBtn.textContent = "✕";
			delBtn.title = "Eliminar botón";
			delBtn.style.cssText = "background: #8b0000; color: white; border: none; padding: 4px 8px; border-radius: 4px; cursor: pointer;";
			if (screen.buttons.length <= 1) {
				delBtn.disabled = true;
				delBtn.style.opacity = "0.4";
			} else {
				delBtn.onclick = () => {
					screen.buttons.splice(bIdx, 1);
					const element = screen.elements?.find((item) => item.id === b.id) || screen.elements?.filter((item) => item.type === "action_button")[bIdx];
					if (element) screen.elements = screen.elements?.filter((item) => item.id !== element.id);
					this.sync();
					if (this.container) this.render(this.container);
				};
			}

			bRow.append(lInput, aSelect, pLabel, delBtn);
			btnList.appendChild(bRow);
		});

		section.appendChild(btnList);
		const sequenceHeading = document.createElement("strong");
		sequenceHeading.textContent = "3. Secuencia de muerte";
		section.appendChild(sequenceHeading);
		section.appendChild(this.createPreviewSection(mode));
		section.appendChild(this.createCausesSection(mode));
		section.appendChild(this.createRespawnRulesSection(mode));
		section.appendChild(this.createRoleAndSpectatorSection(modesData, mode));
		const advancedHeading = document.createElement("strong");
		advancedHeading.textContent = "4. Editor avanzado completo";
		section.appendChild(advancedHeading);
		advancedPanel.prepend(visualHeader);
		section.appendChild(advancedPanel);
		return section;
	}

	private createPreviewSection(mode: ExperienceModeProfile): HTMLElement {
		const section = this.createSectionBox("Previsualización en Pantalla Completa");

		const row = document.createElement("div");
		row.style.cssText = "display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between;";

		const stateSelectWrap = document.createElement("div");
		stateSelectWrap.style.cssText = "display: flex; align-items: center; gap: 8px;";
		const stateLabel = document.createElement("strong");
		stateLabel.textContent = "Estado a probar:";

		const stateSelect = document.createElement("select");
		stateSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px 10px; border-radius: 4px;";
		const states: Array<{ v: "respawn" | "last_life" | "game_over" | "spectator"; t: string }> = [
			{ v: "respawn", t: "Reaparición normal (con cuenta regresiva)" },
			{ v: "last_life", t: "Última vida restante" },
			{ v: "game_over", t: "Fin de partida (0 vidas restantes)" },
			{ v: "spectator", t: "Transición a modo observador" },
		];
		states.forEach((st) => {
			const opt = document.createElement("option");
			opt.value = st.v;
			opt.textContent = st.t;
			if (this.previewState === st.v) opt.selected = true;
			stateSelect.appendChild(opt);
		});
		stateSelect.onchange = () => {
			this.previewState = stateSelect.value as any;
		};
		stateSelectWrap.append(stateLabel, stateSelect);

		const previewBtn = document.createElement("button");
		previewBtn.type = "button";
		previewBtn.innerHTML = `${renderStudioIcon("play", 13, "white")} <span>Previsualizar Pantalla de Muerte</span>`;
		previewBtn.style.cssText = `
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
			background: linear-gradient(135deg, #e63946, #d90429);
			color: white;
			border: none;
			padding: 8px 18px;
			border-radius: 6px;
			cursor: pointer;
			font-weight: bold;
			font-size: 13px;
			box-shadow: 0 4px 12px rgba(230, 57, 70, 0.4);
			transition: transform 0.15s ease;
		`;
		previewBtn.onmouseenter = () => (previewBtn.style.transform = "scale(1.02)");
		previewBtn.onmouseleave = () => (previewBtn.style.transform = "scale(1)");
		previewBtn.onclick = () => {
			if (this.game?.deathManager?.deathScreen) {
				this.game.deathManager.deathScreen.showPreview(mode, this.previewState);
			}
		};

		row.append(stateSelectWrap, previewBtn);
		section.appendChild(row);
		return section;
	}

	private getMapScreensConfig(): MapScreensConfig {
		return normalizeMapScreensConfig(this.gameConfig?.screens);
	}

	private setMapScreenSlot(key: keyof MapScreensConfig, presetId: string): void {
		const raw = this.gameConfig;
		if (!raw) return;
		const next = normalizeMapScreensConfig({
			...(raw.screens ?? {}),
			[key]: presetId || undefined,
		});
		if (Object.keys(next).length > 0) {
			raw.screens = next;
		} else {
			delete raw.screens;
		}
		if (this.game?.gameConfig && this.game.gameConfig !== raw) {
			if (Object.keys(next).length > 0) {
				this.game.gameConfig.screens = next;
			} else {
				delete this.game.gameConfig.screens;
			}
		}
		this.sync();
	}

	/** "Guardar y aplicar": the slot now uses the preset, and the map is saved as a new version. */
	private async applyScreenToSlotAndSave(key: keyof MapScreensConfig, presetId: string): Promise<string> {
		this.setMapScreenSlot(key, presetId);
		this.refreshAllScreenSelects();
		const activeMap = this.game?.activePlatformMap;
		if (!activeMap?.id || typeof this.game?.saveMap !== "function") {
			return "Aplicado. Guarda el mapa para conservarlo.";
		}
		const revision = this.editRevision;
		this.sync(false);
		const savedMap = await savePlatformMapForRoom(activeMap.id, this.game.saveMap());
		const version = savedMap?.currentVersion?.version;
		if (!savedMap?.currentVersionId || typeof version !== "number") throw new Error("La plataforma no confirmó la nueva versión del mapa.");
		if (this.game?.activePlatformMap?.id === activeMap.id) this.game.activePlatformMap = savedMap;
		if (this.editRevision === revision) this.hasUnsavedChanges = false;
		return `Aplicado al mapa · v${version}`;
	}

	private populateScreenSelect(select: HTMLSelectElement, kind: ScreenPresetKind, currentValue: string): void {
		select.replaceChildren();

		const noneOpt = document.createElement("option");
		noneOpt.value = "";
		noneOpt.textContent = "Ninguna (por defecto)";
		select.appendChild(noneOpt);

		const tplGroup = document.createElement("optgroup");
		tplGroup.label = "Plantillas integradas";
		const orderedTemplates = [
			...SCREEN_TEMPLATES.filter((t) => t.kind === kind),
			...SCREEN_TEMPLATES.filter((t) => t.kind !== kind),
		];
		for (const tpl of orderedTemplates) {
			const opt = document.createElement("option");
			opt.value = tpl.presetId;
			opt.textContent = `${tpl.name} (${tpl.kind === "LOADING" ? "Carga" : "Transición"})`;
			tplGroup.appendChild(opt);
		}
		select.appendChild(tplGroup);

		if (this.cachedScreenPresets.length > 0) {
			const presetGroup = document.createElement("optgroup");
			presetGroup.label = "Presets guardados";
			const orderedPresets = [
				...this.cachedScreenPresets.filter((p) => p.kind === kind),
				...this.cachedScreenPresets.filter((p) => p.kind !== kind),
			];
			for (const preset of orderedPresets) {
				const opt = document.createElement("option");
				opt.value = preset.id;
				opt.textContent = `${preset.name} (v${preset.version || 1} · ${preset.kind === "LOADING" ? "Carga" : "Transición"})`;
				presetGroup.appendChild(opt);
			}
			select.appendChild(presetGroup);
		}

		const hasValue = !currentValue || Array.from(select.options).some((o) => o.value === currentValue);
		if (!hasValue) {
			const customOpt = document.createElement("option");
			customOpt.value = currentValue;
			customOpt.textContent = `Preset guardado (${currentValue})`;
			select.appendChild(customOpt);
		}
		select.value = currentValue;
	}

	private refreshAllScreenSelects(): void {
		const screens = this.getMapScreensConfig();
		for (const entry of this.screenSlotSelects) {
			const current = screens[entry.key] || "";
			this.populateScreenSelect(entry.select, entry.kind, current);
			entry.testBtn.disabled = !current;
			entry.testBtn.style.opacity = current ? "1" : "0.45";
		}
	}

	private stopScreenPreview(): void {
		if (this.activeScreenPreview) {
			this.activeScreenPreview.dispose();
			this.activeScreenPreview = null;
		}
		if (this.activeScreenPreviewCloseBtn) {
			this.activeScreenPreviewCloseBtn.remove();
			this.activeScreenPreviewCloseBtn = null;
		}
	}

	private async openScreenEditorForSlot(slotKey: keyof MapScreensConfig | null, preferredKind: ScreenPresetKind): Promise<void> {
		const currentId = slotKey ? (this.getMapScreensConfig()[slotKey] || null) : null;
		this.activeScreenEditor?.dispose();
		this.activeScreenEditor = null;

		try {
			const { openScreenPresetEditor } = await import("./screens/ScreenPresetEditor");
			this.activeScreenEditor = openScreenPresetEditor({
				initialPresetId: currentId,
				initialKind: preferredKind,
				startInGallery: !currentId,
				previewContext: {
					mapName: this.game?.activePlatformMap?.name,
					mode: this.game?.gameMode,
					roomId: this.game?.roomId,
				},
				game: this.game,
				onSaved: (saved) => {
					const idx = this.cachedScreenPresets.findIndex((p) => p.id === saved.id);
					if (idx >= 0) this.cachedScreenPresets[idx] = saved;
					else this.cachedScreenPresets = [saved, ...this.cachedScreenPresets];
					if (slotKey && !this.getMapScreensConfig()[slotKey]) {
						this.setMapScreenSlot(slotKey, saved.id);
					}
					this.refreshAllScreenSelects();
				},
				onSelect: (presetId) => {
					if (slotKey) {
						this.setMapScreenSlot(slotKey, presetId);
						this.refreshAllScreenSelects();
					}
				},
				copyTemplatesOnOpen: Boolean(slotKey),
				onSaveAndApply: slotKey ? (presetId) => this.applyScreenToSlotAndSave(slotKey, presetId) : undefined,
				onClose: () => {
					this.activeScreenEditor = null;
					// The panel may have been rebuilt while editing: return focus to this slot's "Editar".
					if (slotKey && !(document.activeElement instanceof HTMLElement && document.activeElement !== document.body)) {
						document.querySelector<HTMLElement>(`.map-screen-slot-${slotKey} button`)?.focus();
					}
				},
			});
		} catch (err) {
			console.error("[Screens] No se pudo cargar ScreenPresetEditor:", err);
			this.game?.showToast?.("No se pudo abrir el editor de pantallas.", "warning");
		}
	}

	private async testMapScreenSlot(presetId: string, role: ScreenPlaybackRole): Promise<void> {
		if (!presetId) return;
		this.stopScreenPreview();

		try {
			const { ScreenExperiencePlayer: PlayerClass, resolveScreenPreset } = await import(
				"../managers/screens/ScreenExperiencePlayer"
			);
			const mapId = this.game?.activePlatformMap?.id;
			const experience = await resolveScreenPreset(presetId, { mapId });
			if (!experience) {
				this.game?.showToast?.("No se pudo cargar la pantalla seleccionada.", "warning");
				return;
			}

			const player = new PlayerClass(experience, {
				role,
				context: {
					mapName: this.game?.activePlatformMap?.name || "Mi Mapa",
					mode: this.game?.gameMode || "editor",
					roomId: this.game?.roomId || "",
				},
				game: role === "loading" ? undefined : this.game,
			});
			this.activeScreenPreview = player;

			const closeBtn = document.createElement("button");
			closeBtn.type = "button";
			closeBtn.textContent = "✕ Cerrar prueba";
			closeBtn.style.cssText = `
				position:fixed;top:18px;right:18px;z-index:10060;
				padding:8px 14px;border-radius:8px;border:1px solid rgba(255,255,255,0.28);
				background:rgba(9,11,14,0.88);color:#fff;font-size:12px;font-weight:700;cursor:pointer;
			`;
			closeBtn.onclick = () => this.stopScreenPreview();
			document.body.appendChild(closeBtn);
			this.activeScreenPreviewCloseBtn = closeBtn;

			if (experience.kind === "LOADING") {
				player.start();
				const steps = [0.2, 0.5, 0.82, 1];
				const stages = ["Entorno del mapa", "Jerarquía", "Cargando objetos", "Mapa listo"];
				for (let i = 0; i < steps.length; i++) {
					if (this.activeScreenPreview !== player) return;
					player.setProgress({ progress: steps[i], stage: stages[i] });
					await new Promise<void>((r) => setTimeout(r, 340));
				}
				if (this.activeScreenPreview !== player) return;
				await player.finish({ autoDispose: true });
			} else {
				await player.play({ autoDispose: true });
			}

			if (this.activeScreenPreview === player) {
				this.stopScreenPreview();
			}
		} catch (err) {
			console.error("[Screens] Error al probar pantalla:", err);
			this.stopScreenPreview();
			this.game?.showToast?.("Error al reproducir la pantalla.", "warning");
		}
	}

	private createScreensSection(): HTMLElement {
		const section = this.createSectionBox("Pantallas");
		this.screenSlotSelects = [];

		const headerRow = document.createElement("div");
		headerRow.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;";
		const intro = document.createElement("p");
		intro.textContent = "Elige las pantallas de carga y transición de este mapa. Los cambios se guardan en gameConfig.screens junto con el mapa.";
		intro.style.cssText = "margin:0;color:#aaa;font-size:11.5px;line-height:1.4;flex:1;min-width:200px;";

		const galleryBtn = document.createElement("button");
		galleryBtn.type = "button";
		galleryBtn.innerHTML = `${renderStudioIcon("grid", 12, "#00d2ff")} <span>Galería de pantallas</span>`;
		galleryBtn.style.cssText = "background:#00d2ff1a;border:1px solid #00d2ff66;color:#00d2ff;font-weight:700;font-size:11px;padding:5px 10px;border-radius:5px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;";
		galleryBtn.onclick = () => {
			void this.openScreenEditorForSlot(null, "LOADING");
		};
		headerRow.append(intro, galleryBtn);
		section.appendChild(headerRow);

		const slots: Array<{
			key: keyof MapScreensConfig;
			label: string;
			kind: ScreenPresetKind;
			role: ScreenPlaybackRole;
		}> = [
			{ key: "loadingPresetId", label: "Pantalla de carga", kind: "LOADING", role: "loading" },
			{ key: "transitionInPresetId", label: "Transición de entrada", kind: "TRANSITION", role: "transition_in" },
			{ key: "transitionOutPresetId", label: "Transición de salida", kind: "TRANSITION", role: "transition_out" },
		];

		const currentScreens = this.getMapScreensConfig();
		const list = document.createElement("div");
		list.style.cssText = "display:flex;flex-direction:column;gap:8px;";

		for (const slot of slots) {
			const row = document.createElement("div");
			row.className = `map-screen-slot map-screen-slot-${slot.key}`;
			row.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:8px;background:#22242c;padding:8px 10px;border-radius:6px;border:1px solid #333;";

			const label = document.createElement("label");
			label.textContent = slot.label;
			label.style.cssText = "min-width:155px;font-weight:600;color:#e2e8f0;font-size:12px;";

			const select = document.createElement("select");
			select.setAttribute("aria-label", slot.label);
			select.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:6px 8px;border-radius:4px;flex:1;min-width:180px;";

			const editBtn = document.createElement("button");
			editBtn.type = "button";
			editBtn.innerHTML = `${renderStudioIcon("edit", 12, "#00d2ff")} <span>Editar</span>`;
			editBtn.style.cssText = "background:#162231;border:1px solid #00d2ff66;color:#00d2ff;font-weight:700;font-size:11px;padding:6px 10px;border-radius:4px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;";
			editBtn.onclick = () => {
				void this.openScreenEditorForSlot(slot.key, slot.kind);
			};

			const testBtn = document.createElement("button");
			testBtn.type = "button";
			testBtn.innerHTML = `${renderStudioIcon("play", 11, "#fff")} <span>Probar</span>`;
			testBtn.style.cssText = "background:#2a9d8f;border:none;color:#fff;font-weight:700;font-size:11px;padding:6px 10px;border-radius:4px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;";

			const initialValue = currentScreens[slot.key] || "";
			this.populateScreenSelect(select, slot.kind, initialValue);
			testBtn.disabled = !initialValue;
			testBtn.style.opacity = initialValue ? "1" : "0.45";

			select.onchange = () => {
				const value = select.value;
				this.setMapScreenSlot(slot.key, value);
				testBtn.disabled = !value;
				testBtn.style.opacity = value ? "1" : "0.45";
			};
			testBtn.onclick = () => {
				if (select.value) void this.testMapScreenSlot(select.value, slot.role);
			};

			this.screenSlotSelects.push({ key: slot.key, kind: slot.kind, select, testBtn });
			row.append(label, select, editBtn, testBtn);
			list.appendChild(row);
		}

		section.appendChild(list);

		// Load saved presets asynchronously so selectors list both built-in templates and user presets
		void listScreenPresets("all", undefined, false)
			.then((presets) => {
				this.cachedScreenPresets = presets;
				if (section.isConnected) {
					this.refreshAllScreenSelects();
				}
			})
			.catch((err) => {
				console.warn("[Screens] No se pudieron cargar los presets de pantalla:", err);
			});

		return section;
	}

	private createSectionBox(titleText: string): HTMLElement {
		const box = document.createElement("div");
		box.style.cssText = `
			display: flex;
			flex-direction: column;
			gap: 10px;
			background: #1e2027;
			padding: 12px;
			border-radius: 6px;
			border: 1px solid #2d303b;
		`;
		const heading = document.createElement("h4");
		heading.textContent = titleText;
		heading.style.margin = "0 0 4px 0";
		heading.style.color = "#00d2ff";
		heading.style.fontSize = "14px";
		box.appendChild(heading);
		return box;
	}
}
