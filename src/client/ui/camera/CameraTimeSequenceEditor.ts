import { applyVpConfigGroup, createVpButton, injectVpSystemStyles } from "@viper/ui-components";
import { normalizeCameraTimeSequence, type CameraTimeSequence } from "../../../../server/shared/cameraTimeSequence";
import type { CameraProfile } from "../../camera/cameraProfiles";

type Options = {
	config: Record<string, unknown>;
	profiles: CameraProfile[];
	onChange(sequence: CameraTimeSequence): void;
	onLoadCinematicSequence(): void;
	onSave(): Promise<void>;
};

export function createCameraTimeSequenceEditor({ config, profiles, onChange, onLoadCinematicSequence, onSave }: Options): HTMLElement {
	injectVpSystemStyles();
	let sequence = normalizeCameraTimeSequence(config.cameraTimeSequence, profiles);
	const section = document.createElement("section");
	section.className = "camera-time-sequence";
	const header = document.createElement("div");
	header.className = "camera-time-sequence-header";
	const heading = document.createElement("div");
	const title = document.createElement("h3"); title.textContent = "Cámaras por tiempo de carrera";
	applyVpConfigGroup(section, title, "clock", "var(--vp-amber)");
	const help = document.createElement("p");
	help.className = "vp-field-hint";
	help.textContent = "Elige una cámara y el segundo en que empieza cada fase. El tiempo se cuenta desde la salida; al terminar la carrera vuelve la cámara correspondiente al rol o vehículo.";
	heading.append(title, help);
	const enabledLabel = document.createElement("label");
	enabledLabel.className = "vp-check-row camera-time-sequence-toggle";
	const enabled = document.createElement("input");
	enabled.className = "vp-check";
	enabled.type = "checkbox";
	enabled.checked = sequence.enabled;
	const enabledText = document.createElement("span"); enabledText.textContent = "Activar secuencia en carreras";
	enabledLabel.append(enabled, enabledText);
	header.append(heading, enabledLabel);
	section.appendChild(header);
	const rows = document.createElement("div"); rows.className = "camera-time-sequence-rows";
	section.appendChild(rows);
	const footer = document.createElement("div"); footer.className = "camera-time-sequence-footer";
	const note = document.createElement("small"); note.className = "vp-field-hint camera-time-sequence-note";
	const add = createVpButton({ label: "＋ Añadir fase", variant: "secondary", size: "sm", icon: "add", disabled: profiles.length === 0 });
	const cinematic = createVpButton({
		label: "Crear secuencia recomendada",
		variant: "tinted",
		accent: "var(--vp-cyan)",
		size: "sm",
		icon: "sparkles",
		title: "Carga fases y perfiles de cámara recomendados para una carrera",
		className: "camera-sequence-cinematic",
		onClick: onLoadCinematicSequence,
	});
	const save = createVpButton({ label: "Guardar mapa", variant: "primary", size: "sm", icon: "save" });
	footer.append(note, add, cinematic, save); section.appendChild(footer);

	const commit = () => {
		sequence = normalizeCameraTimeSequence(sequence, profiles);
		config.cameraTimeSequence = sequence;
		onChange(sequence);
		renderRows();
	};
	const makeSelect = (selectedId: string, onSelect: (id: string) => void) => {
		const select = document.createElement("select");
		select.className = "vp-select";
		select.setAttribute("aria-label", "Cámara de esta fase");
		for (const profile of profiles) {
			const option = document.createElement("option"); option.value = profile.id;
			option.textContent = `${profile.name} · ${profile.style === "first-person" ? "Primera persona" : profile.style === "fixed" ? "Cámara fija" : profile.style === "top-down" ? "Vista superior" : "Tercera persona"}`;
			select.appendChild(option);
		}
		select.value = selectedId;
		select.onchange = () => onSelect(select.value);
		return select;
	};
	const renderRows = () => {
		rows.replaceChildren();
		sequence.phases.forEach((phase, index) => {
			const row = document.createElement("div"); row.className = "vp-card camera-time-sequence-row";
			const atLabel = document.createElement("label");
			atLabel.className = "vp-field-label";
			atLabel.textContent = `Fase ${index + 1} · desde`;
			const seconds = document.createElement("input");
			seconds.className = "vp-input";
			seconds.type = "number"; seconds.min = "0"; seconds.max = "3600"; seconds.step = "0.5"; seconds.value = String(phase.startSeconds); seconds.setAttribute("aria-label", `Inicio de fase ${index + 1}, en segundos`);
			const unit = document.createElement("span"); unit.className = "vp-field-hint"; unit.textContent = "s";
			const select = makeSelect(phase.profileId, id => { sequence.phases[index].profileId = id; commit(); });
			const remove = createVpButton({
				label: "Quitar",
				variant: "danger",
				size: "xs",
				icon: "delete",
				ariaLabel: `Quitar fase ${index + 1}`,
				disabled: sequence.phases.length <= 2,
				onClick: () => { sequence.phases.splice(index, 1); commit(); },
			});
			seconds.onchange = () => {
				const nextTime = Math.max(0, Math.min(3600, Number(seconds.value) || 0));
				if (sequence.phases.some((candidate, candidateIndex) => candidateIndex !== index && candidate.startSeconds === nextTime)) {
					seconds.value = String(phase.startSeconds);
					note.textContent = "Cada fase debe comenzar en un tiempo distinto.";
					return;
				}
				sequence.phases[index].startSeconds = nextTime;
				sequence.phases.sort((a, b) => a.startSeconds - b.startSeconds);
				commit();
			};
			row.append(atLabel, seconds, unit, select, remove); rows.appendChild(row);
		});
		note.textContent = sequence.enabled
			? `Activa · ${sequence.phases.length} fases. La última continúa hasta acabar la carrera.`
			: sequence.phases.length >= 2
				? "Preparada, todavía no activa."
				: "Carga la secuencia recomendada o crea primero varios perfiles.";
		enabled.checked = sequence.enabled;
	};
	enabled.onchange = () => { sequence.enabled = enabled.checked && sequence.phases.length >= 2; commit(); };
	add.onclick = () => {
		if (!profiles.length || sequence.phases.length >= 8) return;
		const startSeconds = sequence.phases.length ? sequence.phases[sequence.phases.length - 1].startSeconds + 10 : 0;
		sequence.phases.push({ startSeconds: Math.min(3600, startSeconds), profileId: profiles[0].id });
		sequence.phases.sort((a, b) => a.startSeconds - b.startSeconds);
		commit();
	};
	save.onclick = async () => {
		save.disabled = true;
		try { await onSave(); note.textContent = "Mapa guardado con la secuencia."; }
		catch (error) { note.textContent = error instanceof Error ? error.message : "No se pudo guardar el mapa."; }
		finally { save.disabled = false; }
	};
	renderRows();
	return section;
}
